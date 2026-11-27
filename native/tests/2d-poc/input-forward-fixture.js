function installInputForwardFixture(cc, native) {
    const { input, systemEvent, SystemEvent, director, Node, Camera, UITransform } = cc;
    const check = (ok, message) => { if (!ok) throw Error(message); };
    check(native === (typeof jsb.Director._inputForward === 'function'), 'forward configuration');
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Input forwarding'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('INPUT_FORWARD_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const marker = jsb.fileUtils.getWritablePath() + 'input-forward-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        director.pause(); const scene = director.getScene(), cameraNode = new Node('camera'); scene.addChild(cameraNode); cameraNode.setPosition(0, 0, 1000);
        const camera = cameraNode.addComponent(Camera); camera.projection = Camera.ProjectionType.ORTHO;
        camera.orthoHeight = 40; camera.near = .1; camera.far = 10000; camera.visibility = cc.Layers.Enum.UI_2D;
        const node = new Node('target'); node.layer = cc.Layers.Enum.UI_2D; scene.addChild(node); node.addComponent(UITransform).setContentSize(20, 20);
        const frame = () => new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve)); await frame(); await frame();
        const counts = {}, cases = {}, trace = [], type = 'mouse-down';
        const sample = (name, eventType = type) => {
            if (native) {
                const result = runNativeInputDispatch(node, eventType, 0, 0).split(',').map(Number); counts[name] = result[1];
                check(result[0] === 1, 'native forwarding failed: ' + name); return;
            }
            let event;
            if (eventType.startsWith('touch-')) { const touch = new cc.Touch(0, 0, 71); event = new cc.EventTouch([touch], false, eventType, [touch]); event.touch = touch; }
            else event = new cc.EventMouse(eventType, false, undefined, 1);
            input._emitEvent(event);
        };
        sample('defaultMouse'); sample('defaultTouch', 'touch-start');
        const owner = {}, listener = function (event) {
            check(this === owner && arguments.length === 5 && event instanceof cc.EventMouse, 'compatibility callback payload'); trace.push('system');
        };
        const global = () => trace.push('input');
        systemEvent.on(type, listener, owner); input.on(type, global); sample('selected');
        check(trace.join() === 'system,input', 'forward registration order'); cases.ordered = trace.slice();
        input.off(type, global); systemEvent.off(type, listener, owner); sample('afterOff');
        check(systemEvent._callbackTable[type].containCanceled === false, 'empty list cleanup flag'); cases.emptyCleanup = true;
        let once = 0; systemEvent.once(type, () => { ++once; input._emitEvent(new cc.EventMouse(type, false, undefined, 1)); }); sample('once'); sample('afterOnce');
        check(once === 1, 'once forwarding reentry'); cases.once = once;
        const extra = new SystemEvent(); sample('extraInstance');
        const second = event => { check(event instanceof cc.EventMouse, 'additional instance payload'); trace.push('extra'); };
        extra.on(type, second); trace.length = 0; sample('extraSelected'); check(trace.join() === 'extra', 'additional instance registration'); extra.off(type, second); cases.additional = true;
        const touches = [], touchListener = (touch, event) => { check(touch === event.touch && event instanceof cc.EventTouch, 'touch forwarding identity'); touches.push(touch.getID()); };
        systemEvent.on('touch-start', touchListener); sample('touchSelected', 'touch-start'); systemEvent.off('touch-start', touchListener);
        check(touches.join() === '71', 'native touch payload'); cases.touch = true;
        const dispatchers = input._eventDispatcherList; input._eventDispatcherList = [input._inputEventDispatcher];
        let reads = 0; const sentinel = {}, token = {}, fake = { type: 'touch-start', get touch() { ++reads; return token; } };
        const capture = (touch, event) => check(touch === token && event === fake, 'script touch getter payload');
        systemEvent.on('touch-start', capture); input._emitEvent(fake); systemEvent.off('touch-start', capture);
        check(reads === 2, 'live touch getter per forwarding instance'); input._emitEvent(fake); check(reads === 4, 'empty touch getter must remain observable'); cases.touchGetter = reads;
        let caught; try { input._emitEvent({ type: 'touch-start', get touch() { throw sentinel; } }); } catch (error) { caught = error; }
        check(caught === sentinel, 'touch getter exception identity'); cases.touchError = true; input._eventDispatcherList = dispatchers;
        let key; systemEvent.on('keydown', event => { key = event; }); const keyboard = { type: 'key-pressing' }; input._emitEvent(keyboard);
        check(key === keyboard, 'key pressing maps to legacy keydown'); systemEvent.off('keydown'); cases.keyMapping = true;
        const emit = extra.emit; let overrides = 0;
        extra.emit = function (eventType, event) { check(this === extra && eventType === type && arguments.length === 2, 'override receiver/args'); ++overrides; };
        sample('override'); check(overrides === 1, 'empty target emit override'); extra.emit = emit; cases.override = overrides;
        let emitReads = 0;
        Object.defineProperty(extra, 'emit', { configurable: true, get() { ++emitReads; throw sentinel; } }); caught = undefined;
        try { input._emitEvent({ type }); } catch (error) { caught = error; }
        check(emitReads === 1 && caught === sentinel, 'emit getter error'); delete extra.emit; cases.emitGetter = emitReads;
        const descriptor = Object.getOwnPropertyDescriptor(extra, '_callbackTable'), storedTable = extra._callbackTable; let storageReads = 0;
        Object.defineProperty(extra, '_callbackTable', { configurable: true, get() { ++storageReads; return storedTable; } });
        sample('storageGetter'); check(storageReads === 2, 'storage getter evaluation count: ' + storageReads); Object.defineProperty(extra, '_callbackTable', descriptor); cases.storageGetter = storageReads;
        const list = systemEvent._callbackTable[type], purge = list.purgeCanceled; let purges = 0;
        list.purgeCanceled = function () { ++purges; return purge.call(this); };
        systemEvent.on(type, listener, owner); systemEvent.off(type, listener, owner); sample('purgeOverride');
        check(purges === 1 && !list.containCanceled, 'purge override'); delete list.purgeCanceled; cases.purgeOverride = purges;
        systemEvent.once(type, () => { throw sentinel; });
        if (native) {
            const errors = [], originalThrow = globalThis.cc._throw; globalThis.cc._throw = error => errors.push(error);
            try {
                const result = runNativeInputDispatch(node, type, 0, 0).split(',').map(Number); counts.selectedError = result[1];
                check(result[0] === 0 && errors.length === 1 && errors[0] === sentinel, 'native selected callback error identity');
            } finally { globalThis.cc._throw = originalThrow; }
        } else {
            caught = undefined; try { sample('selectedError'); } catch (error) { caught = error; }
            check(caught === sentinel, 'script selected callback error identity');
        }
        cases.selectedError = true;
        input.off(type); trace.length = 0; systemEvent.on(type, listener, owner); sample('inputOff');
        check(!trace.length, 'input off must remove forward registration'); systemEvent.off(type, listener, owner); cases.inputOff = true;
        let weak;
        (function () { const transient = new SystemEvent(); transient.self = transient; weak = new WeakRef(transient); })();
        const collect = async () => { for (let i = 0; i < 3; ++i) { await frame(); jsb.garbageCollect(); } };
        await collect(); check(weak.deref(), 'active forward receiver collected');
        input._eventTarget.clear(); await collect(); check(!weak.deref(), 'forward receiver cycle remains rooted after clear'); cases.gc = true;
        if (native) for (const name of ['defaultMouse', 'defaultTouch', 'afterOff', 'extraInstance', 'afterOnce']) check(counts[name] === 0, 'unexpected API entry ' + name + ':' + counts[name]);
        node._destroyImmediate(); cameraNode._destroyImmediate(); console.log('INPUT_FORWARD ' + JSON.stringify({ native, cases, counts }));
        if (native && !restarted) {
            // Leave a receiver, self cycle and failing listener alive at VM
            // teardown. The next VM's first raw mouse must not visit it.
            const retained = new SystemEvent(); retained.self = retained;
            retained.on(type, () => { throw Error('stale VM input forward'); });
            jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM());
        } else cc.game.end();
    }
}
