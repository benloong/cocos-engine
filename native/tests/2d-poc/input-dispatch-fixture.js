function installInputDispatchFixture(cc, native) {
    const { director, input, Node, Camera, UITransform } = cc;
    const check = (ok, message) => { if (!ok) throw Error(message); };
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Input dispatch'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('INPUT_DISPATCH_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const marker = jsb.fileUtils.getWritablePath() + 'input-dispatch-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        director.pause();
        const scene = director.getScene(), cameraNode = new Node('camera'); scene.addChild(cameraNode); cameraNode.setPosition(0, 0, 1000);
        const camera = cameraNode.addComponent(Camera); camera.projection = Camera.ProjectionType.ORTHO;
        camera.orthoHeight = 40; camera.near = .1; camera.far = 10000; camera.visibility = cc.Layers.Enum.UI_2D;
        const node = new Node('target'); node.layer = cc.Layers.Enum.UI_2D; scene.addChild(node); node.addComponent(UITransform).setContentSize(20, 20);
        await new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve));
        await new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve));
        const list = input._eventDispatcherList, descriptors = Object.getOwnPropertyDescriptors(input), counts = {}, cases = {};
        const target = input._eventTarget, trace = [], type = 'mouse-down';
        const send = (name, x = 0) => {
            if (native) {
                const result = runNativeInputDispatch(node, type, x, 0).split(',').map(Number); counts[name] = result[1];
                check(result[0] === 1, 'native dispatch failed: ' + name); return;
            }
            const point = camera.camera.worldToScreen(new cc.Vec3(), new cc.Vec3(x, 0, 0));
            const event = new cc.EventMouse(type, false, undefined, 1); event.setLocation(point.x, point.y); event.setButton(0); input._emitEvent(event);
        };
        // Keep the default compatibility forwarding cost visible. Isolate the
        // Input table below; SystemEvent migration is a separate ingress gate.
        send('defaultAdapters'); input.off(type); send('empty');
        const miss = () => check(false, 'miss callback'); node.on(type, miss); send('miss', 10000); node.off(type, miss);
        let received;
        const global = function (event) { check(this === owner && arguments.length === 5 && event instanceof cc.EventMouse, 'global receiver/arguments/class'); received = event; trace.push('global'); };
        const owner = {}; input.on(type, global, owner); input.on(type, global, owner);
        send('global'); check(trace.join() === 'global' && received.windowId === 1, 'global delivery/duplicate'); cases.global = true;
        let local;
        const stop = event => { local = event; trace.push('node'); };
        node.on(type, stop); trace.length = 0; send('swallowed'); check(trace.join() === 'node', 'node swallow');
        const pass = event => { local = event; event.preventSwallow = true; trace.push('node'); };
        node.off(type, stop); node.on(type, pass); trace.length = 0; send('shared');
        check(trace.join() === 'node', 'preventSwallow must not enable global delivery'); node.off(type, pass);
        input._eventDispatcherList = [{ dispatchEvent(event) { local = event; trace.push('custom'); return true; } }, ...list];
        trace.length = 0; send('sharedCustom');
        check(trace.join() === 'custom,global' && local === received, 'custom/global shared view'); input._eventDispatcherList = list; cases.shared = true;
        input.off(type, global, owner); send('afterOff');
        const invalid = new Node('invalid target'); input.on(type, miss, invalid); invalid._destroyImmediate(); send('invalidTarget'); cases.invalid = true;
        let once = 0; const one = () => { ++once; input._emitEvent({ type: 'once-fixture' }); };
        input.once('once-fixture', one); input._emitEvent({ type: 'once-fixture' }); check(once === 1, 'once reentry'); cases.once = once;
        const event = { type: 'fixture' };
        let nested = false;
        const a = () => { trace.push('a'); if (!nested) { nested = true; target.off('fixture', b); target.on('fixture', c); input._emitEvent(event); } };
        const b = () => trace.push('b'), c = () => trace.push('c');
        input.on('fixture', a); input.on('fixture', b); trace.length = 0; input._emitEvent(event);
        check(trace.join() === 'a,a,c', 'listener snapshot/reentry: ' + trace); input.off('fixture'); cases.reentry = trace.slice();
        const dispatcher = (name, next = true) => ({ dispatchEvent(value) { check(value === event && this.name === name, 'custom receiver/event'); trace.push(name); return next; }, name, onThrowException() { trace.push('recover:' + name); } });
        trace.length = 0;
        const first = dispatcher('first'); first.dispatchEvent = function () { trace.push('first'); input._eventDispatcherList = [this, dispatcher('replacement')]; return {}; };
        input._eventDispatcherList = [first, dispatcher('old')]; input._emitEvent(event);
        check(trace.join() === 'first,replacement', 'live dispatcher list'); cases.liveList = trace.slice();
        trace.length = 0; input._eventDispatcherList = [dispatcher('stop', 0), dispatcher('later')]; input._emitEvent(event); check(trace.join() === 'stop', 'truthy dispatch return'); cases.shortCircuit = true;
        let coercions = 0; trace.length = 0;
        input._eventDispatcherList = { 0: dispatcher('coerce'), length: { valueOf() { ++coercions; return 1; } } };
        input._emitEvent(event); check(coercions === 2, 'length conversion count'); cases.coercions = coercions;
        const sentinel = {}, cleanupError = {}, recoverError = {}, clear = input._clearEvents;
        const expect = (label, configure, expected, expectedTrace) => {
            trace.length = 0; input._clearEvents = function () { trace.push('clear'); clear.call(this); };
            input._eventDispatcherList = [{ dispatchEvent() { trace.push('dispatch'); throw sentinel; }, onThrowException() { trace.push('recover'); } }];
            configure(); let caught, threw = false; try { input._emitEvent(event); } catch (error) { caught = error; threw = true; }
            check(threw && caught === expected && trace.join() === expectedTrace, 'error identity/order: ' + label + ':' + trace); cases[label] = trace.slice();
        };
        expect('error', () => {}, sentinel, 'dispatch,clear,recover');
        expect('clearError', () => { input._clearEvents = () => { trace.push('clear'); throw cleanupError; }; }, cleanupError, 'dispatch,clear');
        expect('recoverError', () => { input._eventDispatcherList[0].onThrowException = () => { trace.push('recover'); throw recoverError; }; }, recoverError, 'dispatch,clear,recover');
        expect('methodGetterError', () => { Object.defineProperty(input._eventDispatcherList[0], 'dispatchEvent', { get() { trace.push('get'); throw sentinel; } }); }, sentinel, 'get,clear,recover');
        for (const value of [undefined, null, 0, false]) expect('falsyError:' + String(value), () => {
            input._eventDispatcherList[0].dispatchEvent = () => { trace.push('dispatch'); throw value; };
        }, value, 'dispatch,clear,recover');
        trace.length = 0; input._eventDispatcherList = { get 0() { trace.push('entry'); throw sentinel; }, length: 1 };
        let caught; try { input._emitEvent(event); } catch (error) { caught = error; }
        check(caught === sentinel && trace.join() === 'entry', 'entry getter outside recovery'); cases.entryError = true;
        Object.defineProperties(input, descriptors); input._eventDispatcherList = list;
        const failingNode = () => { throw sentinel; }; node.on(type, failingNode);
        if (native) {
            const errors = [], originalThrow = globalThis.cc._throw; globalThis.cc._throw = error => errors.push(error);
            try {
                const result = runNativeInputDispatch(node, type, 0, 0).split(',').map(Number); counts.nodeError = result[1];
                check(result[0] === 0 && errors.length === 1 && errors[0] === sentinel, 'native node error identity');
            } finally { globalThis.cc._throw = originalThrow; node.off(type, failingNode); }
        } else {
            let caught; try { send('nodeError'); } catch (error) { caught = error; } finally { node.off(type, failingNode); }
            check(caught === sentinel, 'script node error identity');
        }
        send('afterNodeError'); cases.nodeError = true;
        let typeError;
        try { input._emitEvent({ get type() { throw sentinel; } }); } catch (error) { typeError = error; }
        check(typeError === sentinel, 'event type getter error'); cases.typeError = true;
        if (native) {
            const errors = [], originalThrow = globalThis.cc._throw;
            Object.defineProperty(input, '_emitEvent', { configurable: true, get() { throw sentinel; } });
            globalThis.cc._throw = error => errors.push(error);
            try {
                const result = runNativeInputDispatch(node, type, 0, 0).split(',').map(Number); counts.emitGetterError = result[1];
                check(result[0] === 0 && errors.length === 1 && errors[0] === sentinel, 'native emit getter error identity');
            } finally { globalThis.cc._throw = originalThrow; Object.defineProperties(input, descriptors); input._eventDispatcherList = list; }
        }
        let hook = 0; target._registerOffCallback(() => ++hook);
        input.once('hook', () => trace.push('once')); input._emitEvent({ type: 'hook' }); check(hook === 1, 'off hook once');
        target._registerOffCallback(undefined); cases.offHook = hook;
        trace.length = 0; input.on('promise', () => { trace.push('callback'); Promise.resolve().then(() => trace.push('promise')); });
        input._emitEvent({ type: 'promise' }); trace.push('return'); check(trace.join() === 'callback,return', 'early microtask');
        await Promise.resolve(); check(trace.join() === 'callback,return,promise', 'microtask order'); input.off('promise'); cases.microtask = true;
        if (native) for (const name of ['empty', 'miss', 'afterOff', 'invalidTarget']) check(counts[name] === 0, 'unexpected API entry ' + name + ':' + counts[name]);
        node._destroyImmediate(); cameraNode._destroyImmediate();
        console.log('INPUT_DISPATCH ' + JSON.stringify({ native, cases, counts }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
