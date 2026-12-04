function installTransitionDispatchObserver(override) {
    const original = jsb.Node._installNativeShell, state = globalThis.__transitionDispatch = { reads: 0, probed: false };
    if (original?.length !== 5) return;
    const wrapped = function (...args) {
        const metadata = args[1];
        if (metadata?.componentState) {
            state.legacy = metadata.componentState.legacy;
            state.activation = metadata.componentState.activationState;
        }
        if (metadata?.windowResizeState) state.resize = metadata.windowResizeState.state;
        if (metadata?.directorScheduler) state.native = metadata.directorScheduler.native;
        if (metadata?.directorEvents && override) {
            const native = metadata.directorEvents.native, method = native._emit;
            Object.defineProperty(native, '_emit', { configurable: true, get() { ++state.reads; return method; } });
        }
        const reads = state.reads, result = Reflect.apply(original, this, args);
        state.probed ||= state.reads !== reads;
        if (metadata?.windowResizeFunction && result?.forceResize) state.force = result.forceResize;
        return result;
    };
    Object.defineProperty(wrapped, 'length', { value: original.length }); jsb.Node._installNativeShell = wrapped;
}
function installTransitionDispatchFixture(cc, mode, override) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    class Lifecycle extends cc.Component {
        __preload() { this.trace.push('preload'); }
        onLoad() { this.trace.push('load'); }
        onEnable() { this.trace.push('enable'); }
        onDisable() { this.trace.push('disable'); }
        onDestroy() { this.trace.push('destroy'); }
    }
    cc._decorator.ccclass('TransitionDispatchLifecycle')(Lifecycle);
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Transition dispatch'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('TRANSITION_DISPATCH_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause();
        const check = (value, message) => { if (!value) throw Error(message); }, equal = (a, b, message) => check(JSON.stringify(a) === JSON.stringify(b), message + ' actual=' + JSON.stringify(a) + ' expected=' + JSON.stringify(b));
        const observations = [], cases = {}, weak = [], state = globalThis.__transitionDispatch, sentinel = Symbol('dispatch error'), trace = [];
        const source = value => Function.prototype.toString.call(value).includes('[native code]');
        cases.native = source(director.emit); check(cases.native === (mode === 'ON'), 'native event facade');
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { driver.action = action; observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const replace = (owner, key, value, action) => { const old = Object.getOwnPropertyDescriptor(owner, key); Object.defineProperty(owner, key, { configurable: true, value }); try { return action(); } finally { if (old) Object.defineProperty(owner, key, old); else delete owner[key]; } };
        const event = 'transition-dispatch-test', target = {};
        function callback(...args) { check(this === target && args.length === 5 && args[0] === 1 && args[4] === 5, 'target and five arguments'); trace.push('callback'); }
        call('eventRegister', () => { check(director.on(event, callback, target) === callback, 'on result'); director.on(event, callback, target); check(director.hasEventListener(event, callback, target), 'has listener'); });
        call('eventEmit', () => director.emit(event, 1, 2, 3, 4, 5, 6)); equal(trace.splice(0), ['callback'], 'duplicate and truncate');
        call('eventRemove', () => { director.off(event, callback, target); director.emit(event); check(!director.hasEventListener(event), 'off'); });
        function added() { trace.push('added'); }
        function once() { trace.push('once'); director.on(event, added); director.emit(event); }
        call('eventReentrant', () => { director.on(event, once, undefined, true); director.emit(event); director.removeAll(event); }); equal(trace.splice(0), ['once', 'added'], 'once removed before nested delivery');
        function custom() { check(this === target && arguments.length === 5, 'portable callback receiver'); trace.push('body'); }
        custom.apply = function (receiver, args) { check(this === custom && receiver === target && args.length === 5, 'actual apply'); trace.push('apply'); };
        call('eventActualApply', () => { director.on(event, custom, target); director.emit(event); director.removeAll(target); }); equal(trace.splice(0), [typeof jsb.Director?._installFrameStages === 'function' ? 'apply' : 'body'], 'apply override');
        const failure = () => { throw sentinel; }; director.on(event, failure);
        const failed = attempt('eventError', () => director.emit(event)); check(failed.threw && failed.error === sentinel, 'raw callback exception'); director.off(event, failure);
        const targetNode = new cc.Node('Invalid event target'); director.on(event, () => { throw Error('invalid receiver entered'); }, targetNode); targetNode.destroy(); director.tick(0);
        call('eventInvalidTarget', () => { director.emit(event); check(!director.hasEventListener(event), 'invalid target unregisters'); }); weak.push(new WeakRef(targetNode));
        let conversions = 0;
        const type = { toString() { ++conversions; return event; } };
        call('eventTypeConversion', () => { director.on(type, added); director.off(type, added); }); check(typeof jsb.Director?._installFrameStages === 'function' ? conversions === 4 : conversions > 0, 'type conversion order');
        const borrowed = {};
        replace(cc.Director.prototype, 'on', function (type, callback) { check(this === borrowed && type === event && callback === added, 'actual borrowed method'); return callback; }, () => call('eventBorrowedOn', () => check(director.on.call(borrowed, event, added) === added, 'borrowed on result')));
        if (cases.native) {
            const big = 1234567890123456789012345678901234567890n, raw = [sentinel, big, target, undefined, null];
            function payload(...args) { check(args.length === 5 && args.every((value, index) => value === raw[index]), 'raw payload identity'); }
            call('eventRawPayload', () => { director.on(event, payload); director.emit(event, ...raw, 'truncated'); director.off(event, payload); });
            const iterator = Array.prototype[Symbol.iterator];
            director.on(event, function (value) { check(value === sentinel, 'spread iterator payload'); });
            replace(Array.prototype, Symbol.iterator, function* () { if (this.length === 1 && this[0] === 'iterated') yield sentinel; else yield* iterator.call(this); }, () => call('eventActualIterator', () => director.emit(event, 'iterated'))); director.removeAll(event);
            const clear = director.clear; let rejected = false; try { new clear(); } catch (error) { rejected = error instanceof TypeError; } check(rejected, 'clear arrow constructor semantics');
            const native = state.native, oldEmit = Object.getOwnPropertyDescriptor(native, '_emit'); let actual = false;
            replace(native, '_emit', function (name, value) { check(this === native && name === event && value === sentinel, 'actual native override'); actual = true; }, () => call('eventNativeOverride', () => director.emit(event, sentinel))); check(actual, 'override called');
            check(Object.getOwnPropertyDescriptor(native, '_emit')?.get === oldEmit?.get, 'getter restored');
            check(source(state.force), 'native resize function'); state.resize.force = false;
            call('windowForce', () => state.force()); check(state.resize.force === true, 'native force set');
            call('windowReset', () => { state.resize.force = 0; check(state.resize.force === false, 'native force reset'); state.resize.force = {}; check(state.resize.force === true, 'force truth conversion'); state.resize.force = false; });
        }
        const parent = new cc.Node('Parent view'), child = new cc.Node('Child view'); child.parent = parent;
        call('nodeRuntimeViews', () => { child.active = false; check(child.active === false, 'active bool view'); child.active = true; check(child.active === true, 'active restored'); child._parent = parent; check(child._parent === parent && child._parentRef === parent, 'native parent view'); child._siblingIndex = 7; check(child._siblingIndex === 7, 'sibling view'); child._prefab = target; check(child.prefab === target, 'prefab metadata view'); child._prefab = null; const activeSetter = Object.getOwnPropertyDescriptor(cc.Node.prototype, 'active').set; const borrowedActive = { setActive(value) { check(this === borrowedActive && value === true, 'actual setActive override'); return sentinel; } }; check(activeSetter.call(borrowedActive, {}) === undefined, 'active setter ignores return'); }); child.destroy(); parent.destroy(); director.tick(0); weak.push(new WeakRef(child), new WeakRef(parent));
        const node = new cc.Node('Lifecycle'); node.active = false; node.parent = director.getScene(); const component = node.addComponent(Lifecycle); component.trace = trace;
        call('componentActivation', () => { node.active = true; component.enabled = false; component.enabled = true; node.active = false; }); equal(trace.splice(0), ['preload', 'load', 'enable', 'disable', 'enable', 'disable'], 'activation order');
        component.enabled = false; node.active = true;
        let read = 0; Object.defineProperty(component, 'onEnable', { configurable: true, get() { ++read; return function () { check(this === component, 'actual lifecycle receiver'); throw sentinel; }; } });
        let reported;
        const activationError = replace(globalThis.cc, '_throw', error => { reported = error; }, () => attempt('componentActivationError', () => { component.enabled = true; }));
        check(read > 0 && (activationError.threw ? activationError.error === sentinel : reported === sentinel), 'actual getter error'); delete component.onEnable; node.active = false; trace.length = 0;
        call('componentDestroy', () => { node.destroy(); node._destroyImmediate(); }); equal(trace.splice(0), ['destroy'], 'internal destroy getter'); weak.push(new WeakRef(node), new WeakRef(component));
        if (cases.native) {
            const activationOrder = [];
            let fail = true;
            const failingNode = new cc.Node('Direct activation retry');
            failingNode.active = false;
            failingNode.parent = director.getScene();
            const failing = failingNode.addComponent(Lifecycle);
            failing.trace = trace;
            failing.enabled = false;
            failingNode.active = true;
            Object.defineProperty(failing, 'onEnable', { configurable: true, get() {
                activationOrder.push('get');
                return function () {
                    check(this === failing, 'direct activation receiver');
                    activationOrder.push('call');
                    if (fail) throw sentinel;
                };
            } });
            const directFailure = attempt('directComponentActivationError', () => jsb.Node._componentActivation(failing, true, true));
            check(directFailure.threw && directFailure.error === sentinel, 'direct activation keeps pending exception');
            const savedCaller = Object.getOwnPropertyDescriptor(state.activation, 'caller');
            const envelope = {};
            Object.defineProperty(state.activation, 'caller', { configurable: true, get() {
                activationOrder.push('caller');
                return envelope;
            } });
            try {
                const result = call('componentActivationCallerError', () => jsb.Node._componentActivation(failing, true, false));
                check(result === false && envelope.error === sentinel, 'compatibility caller receives original error');
            } finally {
                Object.defineProperty(state.activation, 'caller', savedCaller);
            }
            const enableHook = Object.getOwnPropertyDescriptor(failing, 'onEnable');
            Object.defineProperty(failing, 'onEnable', { configurable: true, value: 1 });
            const notCallable = attempt('directComponentActivationTypeError', () => jsb.Node._componentActivation(failing, true, false));
            check(notCallable.threw && notCallable.error instanceof TypeError &&
                notCallable.error.message === 'receiver.onEnable is not a function', 'direct activation type error');
            Object.defineProperty(failing, 'onEnable', enableHook);
            fail = false;
            check(call('directComponentActivationRetry', () => jsb.Node._componentActivation(failing, true, false)), 'retry unfinished activation');
            equal(activationOrder, ['get', 'call', 'get', 'call', 'caller', 'caller', 'get', 'call'], 'direct activation hook order');
            failingNode.destroy();
            failingNode._destroyImmediate();
            trace.length = 0;
            const batchNode = new cc.Node('Batch load error'); batchNode.active = false; batchNode.parent = director.getScene();
            const batchComponent = batchNode.addComponent(Lifecycle); batchComponent.trace = trace; let reports = 0;
            Object.defineProperty(batchComponent, 'onLoad', { configurable: true, get() { return function () { throw sentinel; }; } });
            replace(state.legacy, '_throw', error => { check(error === sentinel, 'batch raw error'); ++reports; }, () => call('componentBatchReport', () => { batchNode.active = true; }));
            check(reports === 1, 'batch report once'); equal(trace.splice(0), ['preload', 'enable'], 'batch continues after load report');
            let destroyReads = 0;
            Object.defineProperty(batchComponent, 'internalOnDestroy', { configurable: true, get() {
                // Web tests the hook, then reads the method again for the call.
                if (++destroyReads === 1) return () => { throw Error('destroy hook used the first lookup'); };
                return function () { check(this === batchComponent, 'destroy override receiver'); trace.push('override-destroy'); };
            } });
            call('componentDestroyOverride', () => { batchNode.destroy(); batchNode._destroyImmediate(); });
            check(destroyReads === 2, 'actual destroy getter is read twice'); equal(trace.splice(0), ['disable', 'override-destroy'], 'destroy override order'); weak.push(new WeakRef(batchNode), new WeakRef(batchComponent));
        }
        (() => { const held = new cc.Node('Listener collection'); director.on(event, function () { return this; }, held); director.removeAll(held); held.destroy(); director.tick(0); weak.push(new WeakRef(held)); })();
        check(!state.probed, 'no eager native getter'); if (override && cases.native) check(state.reads > 0, 'actual native getter');
        cases.behavior = true; driver.action = driver.result = null; director.resume();
        const marker = jsb.fileUtils.getWritablePath() + 'transition-dispatch-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        finish({ mode, override, cases, observations }, weak, marker, restarted);
    }
    function finish(result, weak, marker, restarted) {
        setTimeout(async () => {
            try {
                for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
                const retained = weak.flatMap((value, index) => value.deref() ? [index] : []); if (retained.length) throw Error('callback collection indexes=' + retained.join());
                result.collected = true; const id = restarted ? 1 : 0;
                jsb.fileUtils.writeStringToFile(JSON.stringify(result), marker + '.' + id + '.json'); console.log('TRANSITION_DISPATCH ' + JSON.stringify({ id }));
                if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
            } catch (error) { console.error('TRANSITION_DISPATCH_FAILED ' + error.stack); cc.game.end(); }
        }, 0);
    }
}
