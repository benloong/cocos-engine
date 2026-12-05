/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
function installNodeTouchFixture(cc, native) {
    const { director, input, Node, UITransform, Camera, EventTouch, Touch, Vec3, Vec2 } = cc;
    const check = (value, message) => { if (!value) throw Error(message); };
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load;
        director.runSceneImmediate(new cc.Scene('Native node touch'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('NODE_TOUCH_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const marker = jsb.fileUtils.getWritablePath() + 'node-touch-restarted';
        const restarted = jsb.fileUtils.isFileExist(marker), cases = {}, counts = {}, trace = [];
        director.pause(); const scene = director.getScene(), cameraNode = new Node('touch camera'); scene.addChild(cameraNode);
        cameraNode.setPosition(0, 0, 1000);
        const camera = cameraNode.addComponent(Camera); camera.projection = Camera.ProjectionType.ORTHO;
        camera.orthoHeight = 40; camera.near = .1; camera.far = 10000; camera.visibility = cc.Layers.Enum.UI_2D;
        const make = name => { const node = new Node(name); node.layer = cc.Layers.Enum.UI_2D; scene.addChild(node); node.addComponent(UITransform).setContentSize(20, 20); return node; };
        const a = make('a'), cold = make('cold'), ancestor = make('ancestor'); a.parent = ancestor;
        const frame = () => new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve)); await frame(); await frame();
        const point = (x, y) => camera.camera.worldToScreen(new Vec3(), new Vec3(x, y, 0));
        const scriptEvent = (type, x = 0, y = 0, id = 71) => {
            const p = point(x, y), touch = new Touch(p.x, p.y, id), event = new EventTouch([touch], false, type);
            event.touch = touch; event.windowId = 1; return event;
        };
        const dispatch = event => input._dispatchEventTouch(event);
        const send = (name, type, x = 0, y = 0, id = 71, node = a) => {
            if (!native) {
                if (type === 'cleanup') { node.eventProcessor.destroy(); return; }
                return dispatch(scriptEvent(type, x, y, id));
            }
            const result = runNativeNodeTouch(node, type, x, y, id).split(',').map(Number);
            check(result[0] === 1, 'native operation failed: ' + name); counts[name] = result[2];
        };
        const fail = () => check(false, 'miss listener ran'); a.on('touch-start', fail);
        send('miss', 'touch-start', 10000); a.off('touch-start', fail);
        if (native) { send('nativeOnly', 'native-only', 0, 0, 71, cold); send('cleanupNativeActive', 'native-cancel', 0, 0, 71, cold); send('cleanupEmpty', 'cleanup', 0, 0, 71, cold); }
        cases.miss = true;
        const events = [];
        let fromInputHost = false;
        const record = event => {
            check(event instanceof EventTouch && event.touch instanceof Touch && event.target === a && event.currentTarget === a, 'touch class/identity');
            const all = event.getAllTouches();
            check(event.getTouches()[0] === event.touch && (fromInputHost ? all.length === 1 && all[0] === event.touch : all.length === 0)
                && event.simulate === false && event.bubbles, 'touch arrays/defaults');
            if (event.type === 'touch-end') check(event._hitTestWorldPoint instanceof Vec2 && Number.isFinite(event._hitTestWorldPoint.x), 'end world point');
            trace.push(event.type); events.push(event);
        };
        for (const type of ['touch-start', 'touch-move', 'touch-end', 'touch-cancel']) a.on(type, record);
        send('start', 'touch-start'); const peer = a.eventProcessor._dispatchingTouch; peer.userState = 9; jsb.garbageCollect();
        check(a.eventProcessor._dispatchingTouch === peer && peer.userState === 9, 'active touch peer lost');
        send('moveOutside', 'touch-move', 10000); send('endMiss', 'touch-end', 10000);
        check(trace.join() === 'touch-start,touch-move,touch-cancel' && !a.eventProcessor._dispatchingTouch && !a.eventProcessor.claimedTouchIdList.length, 'claimed move/end miss');
        check(events[2].getEventCode() === 'touch-end' && events[2]._hitTestWorldPoint === undefined, 'end source type/restoration'); cases.claimed = trace.slice();
        trace.length = events.length = 0; send('startHit', 'touch-start'); send('endHit', 'touch-end');
        check(trace.join() === 'touch-start,touch-end' && events[1]._hitTestWorldPoint === undefined, 'end hit restoration'); cases.hit = true;
        trace.length = 0; send('cancelStart', 'touch-start'); send('cancel', 'touch-cancel');
        check(trace.join() === 'touch-start,touch-cancel' && !a.eventProcessor._dispatchingTouch, 'cancel state'); cases.cancel = true;

        // Captured touch IDs remain live, while callbacks can replace event.touch.
        const original = scriptEvent('touch-start'), replacement = scriptEvent('touch-start', 0, 0, 99).touch;
        const mutate = event => { event.touch.setTouchInfo(87, point(0, 0).x, point(0, 0).y); event.touch = replacement; };
        a.on('touch-start', mutate); dispatch(original); a.off('touch-start', mutate);
        check(a.eventProcessor.claimedTouchIdList[0] === 87 && a.eventProcessor._dispatchingTouch !== replacement, 'captured original touch/ID');
        dispatch(scriptEvent('touch-cancel', 0, 0, 87)); cases.liveID = true;

        let nodeOverrides = 0, processorOverrides = 0;
        const nodeDispatch = a.dispatchEvent, processorDispatch = a.eventProcessor.dispatchEvent;
        a.dispatchEvent = function (event) { ++nodeOverrides; return nodeDispatch.call(this, event); };
        a.eventProcessor.dispatchEvent = function (event) { ++processorOverrides; return processorDispatch.call(this, event); };
        send('overrideStart', 'touch-start'); send('overrideCancel', 'touch-cancel');
        check(nodeOverrides === 2 && processorOverrides === 2, 'dispatch overrides');
        a.dispatchEvent = nodeDispatch; a.eventProcessor.dispatchEvent = processorDispatch;
        const handler = a.eventProcessor._handleTouchStart; let handlerCalls = 0;
        a.eventProcessor._handleTouchStart = function (event) { ++handlerCalls; return handler.call(this, event); };
        send('hookStart', 'touch-start'); send('hookEnd', 'touch-end'); a.eventProcessor._handleTouchStart = handler;
        check(handlerCalls === 1, 'custom handler lost'); cases.overrides = true;

        // Cancellation on disable is a fresh processor event, bypassing Node.dispatchEvent.
        let cancels = 0; const ancestorCancel = event => {
            ++cancels; check(event instanceof EventTouch && event.getEventCode() === 'touch-cancel' && event.windowId === 0
                && event.getTouches()[0] === event.touch && event.getAllTouches().length === 0 && !event.simulate, 'synthetic cancellation payload');
        };
        ancestor.on('touch-cancel', ancestorCancel);
        const disable = () => { a.active = false; }; a.on('touch-start', disable);
        nodeOverrides = processorOverrides = 0;
        a.dispatchEvent = function (event) { ++nodeOverrides; return nodeDispatch.call(this, event); };
        a.eventProcessor.dispatchEvent = function (event) { ++processorOverrides; return processorDispatch.call(this, event); };
        send('disable', 'touch-start'); a.off('touch-start', disable); a.active = true;
        check(cancels === 1 && nodeOverrides === 1 && processorOverrides === 2 && !a.eventProcessor.claimedTouchIdList.length, 'disabled start cancellation order');
        a.dispatchEvent = nodeDispatch; a.eventProcessor.dispatchEvent = processorDispatch; cases.disable = true;
        ancestor.off('touch-cancel', ancestorCancel);

        const sentinel = {}, originalThrow = globalThis.cc._throw, errors = [];
        const failing = () => { throw sentinel; };
        const failSend = (name, type) => {
            let caught; globalThis.cc._throw = error => errors.push(error);
            fromInputHost = native;
            try {
                // The input host owns error reporting and dispatcher recovery.
                if (native) { const value = runNativeInputDispatch(a, type, 0, 0).split(',').map(Number); check(value[0] === 0, name + ' ignored'); counts[name] = value[1]; }
                else dispatch(scriptEvent(type));
            } catch (error) { caught = error; }
            finally { globalThis.cc._throw = originalThrow; fromInputHost = false; }
            check(native ? caught === undefined && errors.length === 1 && errors[0] === sentinel : caught === sentinel,
                name + ' identity; thrown=' + String(caught) + ', reported=' + errors.map(value => value === sentinel ? 'sentinel' : String(value)));
            errors.length = 0;
        };
        a.on('touch-start', failing); failSend('startFailure', 'touch-start'); a.off('touch-start', failing);
        check(a.eventProcessor._dispatchingTouch && !a.eventProcessor.claimedTouchIdList.length, 'start failure state');
        send('recoverStart', 'touch-start'); a.on('touch-end', failing); failSend('endFailure', 'touch-end'); a.off('touch-end', failing);
        check(!a.eventProcessor._dispatchingTouch && !a.eventProcessor.claimedTouchIdList.length, 'end failure finally'); cases.errors = true;
        const end = scriptEvent('touch-end'), previous = new Vec2(6, 7); end._hitTestWorldPoint = previous;
        dispatch(scriptEvent('touch-start')); dispatch(end); check(end._hitTestWorldPoint === previous, 'prior end world identity'); cases.world = true;
        const adapted = scriptEvent('touch-start'); let locations = 0; const location = adapted.getLocation;
        adapted.getLocation = function (out) { ++locations; return location.call(this, out); };
        dispatch(adapted); dispatch(scriptEvent('touch-cancel')); check(locations === 1, 'custom location bypassed'); cases.location = true;
        const badWorld = scriptEvent('touch-end'); let writes = 0;
        Object.defineProperty(badWorld, '_hitTestWorldPoint', { configurable: true, get() { return previous; },
            set() { if (++writes === 2) throw sentinel; } });
        dispatch(scriptEvent('touch-start')); let worldCaught;
        try { dispatch(badWorld); } catch (error) { worldCaught = error; }
        check(worldCaught === sentinel && writes === 2 && a.eventProcessor._dispatchingTouch && !a.eventProcessor.claimedTouchIdList.length, 'world restore failure ordering');
        cases.worldFailure = true;
        const restoreError = {}, touchOrder = [], bothFail = scriptEvent('touch-end');
        let stored = previous;
        Object.defineProperty(bothFail, '_hitTestWorldPoint', {
            get() { return stored; },
            set(value) {
                if (value === previous) { touchOrder.push('restore'); throw restoreError; }
                touchOrder.push('install'); stored = value;
            },
        });
        const rejectEnd = () => { touchOrder.push('listener'); throw sentinel; };
        dispatch(scriptEvent('touch-start'));
        a.on('touch-end', rejectEnd);
        let combinedError;
        try { dispatch(bothFail); } catch (error) { combinedError = error; }
        finally { a.off('touch-end', rejectEnd); }
        check(touchOrder.join() === 'install,listener,restore' && combinedError === restoreError, 'combined touch failure: ' + touchOrder);
        check(a.eventProcessor._dispatchingTouch && !a.eventProcessor.claimedTouchIdList.length, 'combined failure clears claims after restore');
        dispatch(scriptEvent('touch-start')); dispatch(scriptEvent('touch-end'));
        check(!a.eventProcessor._dispatchingTouch && !a.eventProcessor.claimedTouchIdList.length, 'retry after combined failure');
        cases.combinedFailure = touchOrder;
        if (native) {
            const mutateID = event => { event.touch.getID = () => 93; };
            a.on('touch-start', mutateID); send('nativeIDOverride', 'touch-start'); a.off('touch-start', mutateID);
            check(a.eventProcessor.claimedTouchIdList[0] === 93, 'native-origin ID override lost'); send('nativeIDCancel', 'touch-cancel', 0, 0, 93);
        }
        ancestor.off('touch-cancel', ancestorCancel);
        // Destruction clears own listeners before the ancestor receives cancellation.
        ancestor.on('touch-cancel', ancestorCancel); send('cleanupStart', 'touch-start'); const before = cancels;
        send('cleanupActive', 'cleanup'); check(cancels === before + 1 && !a.eventProcessor._dispatchingTouch && !a.hasEventListener('touch-start'), 'active cleanup');
        ancestor.off('touch-cancel', ancestorCancel); cases.cleanup = true;
        if (native) {
            const exposed = cold.eventProcessor;
            const destroy = exposed.destroy;
            let called = 0;
            exposed.destroy = function () { check(this === exposed, 'public processor receiver'); ++called; return destroy.call(this); };
            try {
                send('exposedCleanup', 'cleanup', 0, 0, 71, cold);
                cold._eventProcessor = { destroy() { throw Error('unregistered processor replaced cleanup'); } };
                try {
                    send('registeredCleanup', 'cleanup', 0, 0, 71, cold);
                } finally {
                    cold._eventProcessor = exposed;
                }
            } finally {
                delete exposed.destroy;
            }
            check(called === 2, 'registered processor retains its cleanup callback');
        }
        if (native) for (const name of ['miss', 'nativeOnly', 'cleanupNativeActive', 'cleanupEmpty']) check(counts[name] === 0, name + ' entered JS: ' + counts[name]);
        a._destroyImmediate(); ancestor._destroyImmediate(); cold._destroyImmediate(); cameraNode._destroyImmediate();
        console.log('NODE_TOUCH ' + JSON.stringify({ native, cases, counts }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
