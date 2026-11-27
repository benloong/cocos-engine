function installInputCallbackFixture(cc, mode) {
    const { director, input } = cc;
    const check = (ok, message) => { if (!ok) throw Error(message); };
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Native input callbacks'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('INPUT_CALLBACK_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause(); const marker = jsb.fileUtils.getWritablePath() + 'input-callback-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const scene = director.getScene(), cameraNode = new cc.Node('callback camera'); scene.addChild(cameraNode); cameraNode.setPosition(0, 0, 1000);
        const camera = cameraNode.addComponent(cc.Camera); camera.projection = cc.Camera.ProjectionType.ORTHO;
        camera.orthoHeight = 40; camera.near = .1; camera.far = 10000; camera.visibility = cc.Layers.Enum.UI_2D;
        const node = new cc.Node('callback node'); node.layer = cc.Layers.Enum.UI_2D; scene.addChild(node); node.addComponent(cc.UITransform).setContentSize(20, 20);
        await new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve)); await new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve));
        const measured = typeof jsb.Director._installInputDispatch === 'function', native = mode === 'ON';
        const target = input._eventTarget, type = 'mouse-move', counts = {}, observations = [], cases = {}, fidelity = {}, trace = [];
        const send = (name, expected = true, eventType = type) => {
            if (measured) { observations.push(name); const result = runNativeInputDispatch(node, eventType, 0, 0).split(',').map(Number); counts[name] = result[1]; check(!!result[0] === expected, 'dispatch result ' + name); }
            else {
                const point = camera.camera.worldToScreen(new cc.Vec3(), new cc.Vec3());
                const event = new cc.EventMouse(eventType, false, undefined, 1); event.setLocation(point.x, point.y); event.setButton(0);
                let ok = true; try { input._emitEvent(event); } catch (error) { ok = false; if (!expected) errors.push(error); else throw error; }
                check(ok === expected, 'legacy dispatch result ' + name);
            }
        };
        send('empty');
        const owner = {}, token = {};
        const selected = function selectedInputCallback(event) { check(this === owner && arguments.length === 5 && event.windowId === 1, 'callback receiver and five arguments'); event.callbackToken = token; trace.push('selected'); return 17n; };
        const second = function selectedSecondCallback(event) { check(event.callbackToken === token && arguments.length === 5, 'shared event view'); trace.push('second'); };
        input.on(type, selected, owner); input.on(type, second); send('selected');
        check(trace.join() === 'selected,second', 'global callback order'); input.off(type, selected, owner); input.off(type, second); cases.selected = trace.slice(); send('afterOff');
        const receivers = [undefined, null, false, 0, '', NaN, 0n, Symbol('receiver'), (9007199254740993n << 32n) + 7n];
        let primitives = 0;
        for (const [index, receiver] of receivers.entries()) {
            const callback = function selectedPrimitiveReceiver() { 'use strict'; check(this === (receiver || undefined), 'primitive receiver ' + index); ++primitives; };
            const eventType = 'input-receiver-' + index;
            input.on(eventType, callback, receiver); send('receiver' + index, true, eventType); input.off(eventType, callback, receiver); target.removeAll(eventType);
        }
        cases.primitives = primitives;
        let proxyReads = 0;
        const proxy = new Proxy({}, { getPrototypeOf(value) { ++proxyReads; return Reflect.getPrototypeOf(value); } });
        const proxyCallback = function selectedProxyReceiver() { check(this === proxy, 'proxy receiver identity'); };
        input.on(type, proxyCallback, proxy); const beforeProxy = proxyReads; send('proxyReceiver'); input.off(type, proxyCallback, proxy);
        check(proxyReads - beforeProxy === 1, 'live receiver instanceof hook'); cases.proxyReceiver = proxyReads - beforeProxy;
        trace.length = 0; const nodeTarget = new cc.Node('receiver');
        const selectedNode = function selectedNodeReceiver() { check(this === nodeTarget, 'native CCObject receiver'); trace.push('node-receiver'); };
        input.on(type, selectedNode, nodeTarget); send('nodeReceiver'); input.off(type, selectedNode, nodeTarget); nodeTarget._destroyImmediate(); cases.nodeReceiver = trace.slice();
        class CallbackScript extends cc.Component {}
        cc._decorator.ccclass('NativeInputCallbackScript')(CallbackScript);
        const scriptNode = new cc.Node('script receiver'), component = scriptNode.addComponent(CallbackScript); let scriptCalls = 0;
        const scriptCallback = function selectedScriptReceiver() { check(this === component, 'ScriptComponent receiver identity'); ++scriptCalls; };
        input.on(type, scriptCallback, component); send('scriptReceiver'); input.off(type, scriptCallback, component);
        const flags = component._objFlags, flagsDescriptor = Object.getOwnPropertyDescriptor(component, '_objFlags'); let flagReads = 0;
        const restoreFlags = () => { if (flagsDescriptor) Object.defineProperty(component, '_objFlags', flagsDescriptor); else delete component._objFlags; };
        Object.defineProperty(component, '_objFlags', { configurable: true, get() { ++flagReads; return flags; } });
        input.on(type, scriptCallback, component); flagReads = 0; send('scriptFlagsOverride'); const validReads = flagReads;
        restoreFlags(); input.off(type, scriptCallback, component);
        Object.defineProperty(component, '_objFlags', { configurable: true, get() { ++flagReads; return flags | (1 << 2); } });
        input.on(type, scriptCallback, component); flagReads = 0; send('scriptFlagsInvalid'); const invalidReads = flagReads;
        restoreFlags();
        check(!target.hasEventListener(type, scriptCallback, component) && scriptCalls === 2 && validReads === 1 && invalidReads === 1, 'live ScriptComponent validity override/auto-off');
        if (typeof jsb.Node._componentFlags === 'function') {
            const other = scriptNode.addComponent(CallbackScript), before = other._objFlags;
            flagsDescriptor.set.call(other, before | (1 << 3)); check(other._objFlags === (before | (1 << 3)), 'flags accessor must use actual this');
            check(flagsDescriptor.get.call(other, 0) === other._objFlags && component._objFlags === flags, 'flags getter ignores arguments and preserves owner');
            flagsDescriptor.set.call(other, before | (1 << 2)); check(other._objFlags === before, 'script must not overwrite native destruction bits');
        }
        scriptNode._destroyImmediate(); cases.scriptReceiver = { calls: scriptCalls, validReads, invalidReads };
        trace.length = 0;
        target._registerOffCallback(function selectedOffHook() { check(this === target, 'off-hook receiver'); trace.push('hook'); });
        const once = function selectedOnce() { trace.push('once'); };
        input.once(type, once); send('once'); check(trace.join() === 'hook,once', 'once off-hook before callback');
        target._registerOffCallback(undefined); send('afterOnce'); cases.once = trace.slice();
        const offDescriptor = Object.getOwnPropertyDescriptor(target, '_offCallback'); let reads = 0;
        Object.defineProperty(target, '_offCallback', { configurable: true, get() { ++reads; return function selectedGetterHook() { trace.push('getter-hook'); }; } });
        input.once(type, once); send('hookGetter'); Object.defineProperty(target, '_offCallback', offDescriptor);
        check(reads === 1, 'once off-hook getter count'); cases.hookGetter = reads;
        trace.length = 0;
        const applied = function selectedAppliedCallback() { check(this === owner, 'apply receiver'); trace.push('body'); };
        applied.apply = function selectedApplyOverride(receiver, args) { check(this === applied && receiver === owner && args.length === 5, 'apply override arguments'); trace.push('apply'); return Reflect.apply(applied, receiver, args); };
        input.on(type, applied, owner); send('applyOverride'); delete applied.apply; send('afterApply'); input.off(type, applied, owner);
        check(trace.join() === (measured ? 'apply,body,body' : 'body,body'), 'callback.apply override'); cases.apply = trace.filter(value => value === 'body');
        const large = (9007199254740993n << 32n) + 7n, symbol = Symbol('error'), object = {};
        const values = [undefined, null, false, 0, NaN, -0, symbol, large, object];
        const errors = [], originalThrow = globalThis.cc._throw;
        globalThis.cc._throw = function selectedErrorReporter(error) { check(this === globalThis.cc, 'error reporter receiver'); errors.push(error); };
        try {
            for (const [index, value] of values.entries()) {
                const failing = function selectedThrowingCallback() { throw value; }; input.on(type, failing);
                errors.length = 0; send('error' + index, false); input.off(type, failing);
                fidelity['native' + index] = errors.length === 1 && Object.is(errors[0], value);
                if (mode !== 'BEFORE') check(fidelity['native' + index], 'native exception fidelity ' + index);
                input.on(type, failing); let caught, didThrow = false;
                try { input._emitEvent({ type }); } catch (error) { didThrow = true; caught = error; }
                input.off(type, failing); fidelity['script' + index] = didThrow && Object.is(caught, value);
                if (mode !== 'BEFORE') check(fidelity['script' + index], 'script exception fidelity ' + index);
            }
            const invalidApply = function selectedApplyGetterTarget() { throw Error('should not enter callback'); };
            Object.defineProperty(invalidApply, measured ? 'apply' : 'call', { configurable: true, get() { throw symbol; } });
            input.on(type, invalidApply, owner); errors.length = 0; send('applyGetterError', false); input.off(type, invalidApply, owner);
            fidelity.applyGetter = errors.length === 1 && errors[0] === symbol; if (mode !== 'BEFORE') check(fidelity.applyGetter, 'apply getter exception identity');
            const badNode = function selectedNodeThrow() { throw large; }; node.on(type, badNode); errors.length = 0;
            send('nodeError', false); node.off(type, badNode); fidelity.node = errors.length === 1 && errors[0] === large;
            if (mode !== 'BEFORE') check(fidelity.node, 'node exception fidelity');
            const mouse = input._mouseInput, cache = mouse._ccprivate$_cache, original = mouse._ccprivate$_getLocation;
            mouse._ccprivate$_getLocation = function selectedSourceThrow() { throw symbol; }; jsb.onMouseMove({ x: 1, y: 2, windowId: 1 }); errors.length = 0;
            try { if (measured) check(runNativeInputFrame(false) === false, 'source failure result'); else try { input._frameDispatchEvents(); } catch (error) { errors.push(error); } }
            finally { mouse._ccprivate$_getLocation = original; cache.clear(); }
            fidelity.source = errors.length === 1 && errors[0] === symbol; if (mode !== 'BEFORE') check(fidelity.source, 'source exception fidelity');
            const methodDescriptor = Object.getOwnPropertyDescriptor(mouse, '_ccprivate$_dispatchEvent');
            Object.defineProperty(mouse, '_ccprivate$_dispatchEvent', { configurable: true, get() { throw large; } });
            jsb.onMouseMove({ x: 1, y: 2, windowId: 1 }); errors.length = 0;
            try { if (measured) check(runNativeInputFrame(false) === false, 'frame getter failure result'); else try { input._frameDispatchEvents(); } catch (error) { errors.push(error); } }
            finally { if (methodDescriptor) Object.defineProperty(mouse, '_ccprivate$_dispatchEvent', methodDescriptor); else delete mouse._ccprivate$_dispatchEvent; cache.clear(); }
            fidelity.frameGetter = errors.length === 1 && errors[0] === large; if (mode !== 'BEFORE') check(fidelity.frameGetter, 'frame getter exception fidelity');
        } finally { globalThis.cc._throw = originalThrow; }
        send('afterErrors');
        const order = []; let nested = false;
        const mutate = function selectedMutatingCallback() { order.push('a'); if (!nested) { nested = true; input.off(type, removed); input.on(type, added); input._emitEvent({ type }); } };
        const removed = () => order.push('b'), added = () => order.push('c');
        input.on(type, mutate); input.on(type, removed); send('reentry'); input.off(type, mutate); input.off(type, added);
        check(order.join() === 'a,a,c', 'snapshot/reentry order'); cases.reentry = order;
        const microtasks = [], promise = function selectedPromiseCallback() { microtasks.push('callback'); Promise.resolve().then(() => microtasks.push('promise')); };
        input.on(type, promise); send('microtasks'); microtasks.push('returned'); check(microtasks.join() === 'callback,returned', 'early microtask'); await Promise.resolve(); input.off(type, promise); cases.microtasks = microtasks;
        send('afterDrain');
        if (native) for (const name of ['empty', 'afterOff', 'afterOnce', 'afterErrors', 'afterDrain']) check(counts[name] === 0, name + ':' + counts[name]);
        node._destroyImmediate(); cameraNode._destroyImmediate();
        console.log('INPUT_CALLBACK ' + JSON.stringify({ mode, counts, observations, cases, fidelity, callStyle: measured ? 'apply' : 'call' }));
        if (['ON', 'OLD'].includes(mode) && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
