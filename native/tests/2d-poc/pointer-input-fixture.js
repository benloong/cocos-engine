/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
function installPointerInputFixture(cc, native) {
    const { director, Node, UITransform, Camera, EventMouse, EventTouch, Touch, Vec3, input } = cc;
    const check = (value, message) => { if (!value) throw Error(message); };
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Native pointer packets'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('POINTER_INPUT_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause(); const scene = director.getScene(), cameraNode = new Node('packet camera'); scene.addChild(cameraNode);
        cameraNode.setPosition(0, 0, 1000); const camera = cameraNode.addComponent(Camera);
        camera.projection = Camera.ProjectionType.ORTHO; camera.orthoHeight = 40; camera.near = .1; camera.far = 10000; camera.visibility = cc.Layers.Enum.UI_2D;
        const a = new Node('packet node'); a.layer = cc.Layers.Enum.UI_2D; scene.addChild(a); a.addComponent(UITransform).setContentSize(20, 20);
        const frame = () => new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve)); await frame(); await frame();
        const marker = jsb.fileUtils.getWritablePath() + 'pointer-input-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const counts = {}, cases = {}, trace = [], events = [];
        // Windows can report no physical touch capability. Select the PAL
        // conversion explicitly for this reference, without changing feature
        // flags or treating injected packets as real Windows touch messages.
        if (!native && !input._touchInput._ccprivate$_eventTarget.hasEventListener('touch-start')) {
            for (const type of ['touch-start', 'touch-move', 'touch-end', 'touch-cancel']) {
                input._touchInput.on(type, event => input._dispatchEventTouch(event));
            }
        }
        const send = (name, type, contacts) => {
            if (native) {
                const result = runNativePointerInput(a, type, contacts).split(',').map(Number);
                check(result[0] === 1, 'packet operation failed: ' + name); counts[name] = result[1]; return result[2];
            }
            const height = jsb.ISystemWindowManager.getInstance().getWindow(1).getViewSize().height;
            const dpr = jsb.device.getDevicePixelRatio() || 1;
            const raw = contacts.map(([id, x, y]) => { const point = camera.camera.worldToScreen(new Vec3(), new Vec3(x, y, 0));
                return { identifier: id, clientX: point.x / dpr, clientY: (height - point.y) / dpr }; });
            input._touchInput._ccprivate$_dispatchEvent(type, raw, 1); return input.getTouchCount();
        };
        check(send('silentStart', 'touch-start', [[61, 0, 0], [62, 3, 0]]) === 2, 'silent map insertion');
        const touches = input.getAllTouches();
        check(input.getTouchCount() === 2 && touches.length === 2 && touches[0] instanceof Touch &&
            touches[0] === input.getTouch(61) && touches[1] === input.getTouch(62), 'public touch queries share active peers in packet order');
        check(send('silentEnd', 'touch-end', [[61, 0, 0], [62, 3, 0]]) === 0, 'silent map release');
        check(input.getTouchCount() === 0 && input.getAllTouches().length === 0 && input.getTouch(61) === undefined,
            'public queries release completed contacts');
        cases.silent = true;
        const record = event => {
            check(event instanceof EventTouch && event.touch instanceof Touch && event.getTouches().length === 2, 'native batch event class/list');
            check(event.getTouches()[0].getID() === 71 && event.getTouches()[1].getID() === 72, 'batch order');
            check(event.getAllTouches().length === (event.getEventCode() === 'touch-end' ? 0 : 2), 'allTouches snapshot');
            trace.push([event.type, event.touch.getID()]); events.push(event);
        };
        a.on('touch-start', record); a.on('touch-move', record); a.on('touch-end', record);
        check(send('batchStart', 'touch-start', [[71, 0, 0], [72, 3, 0]]) === 2, 'batch start map');
        check(trace.length === 2 && events[0] === events[1] && events[0].touch.getID() === 72, 'one event across changed touches: ' + JSON.stringify(trace));
        const first = events[0].getTouches()[0], second = events[0].getTouches()[1]; first.userField = 8;
        events.length = trace.length = 0; jsb.garbageCollect();
        send('batchMove', 'touch-move', [[71, 1, 0], [72, 4, 0]]);
        check(events[0] === events[1] && events[0].getTouches()[0] === first && events[0].getTouches()[1] === second && first.userField === 8, 'touch identity/history');
        events.length = trace.length = 0; send('batchEnd', 'touch-end', [[71, 1, 0], [72, 4, 0]]);
        check(events[0] === events[1] && events[0].getTouches()[0] === first && events[0].getAllTouches().length === 0
            && !a.eventProcessor.claimedTouchIdList.length && !a.eventProcessor._dispatchingTouch, 'end shared event/map/claim cleanup'); cases.batch = true;
        a.off('touch-start', record); a.off('touch-move', record); a.off('touch-end', record);
        // The original array is captured once; replacing _touches during the
        // first callback must not replace the second iteration's source.
        const replaced = [];
        const replace = event => {
            replaced.push(event.touch.getID());
            if (replaced.length === 1) event._touches = [];
        };
        a.on('touch-start', replace); send('replaceList', 'touch-start', [[81, 0, 0], [82, 3, 0]]); a.off('touch-start', replace);
        check(replaced.join() === '81,82', 'captured array was replaced'); cases.replace = replaced;
        a.on('touch-cancel', () => {}); send('replaceCancel', 'touch-cancel', [[81, 0, 0], [82, 3, 0]]); a.off('touch-cancel');
        const fakeSeen = []; let fake;
        const fakeEntry = event => {
            fakeSeen.push(event.touch.getID());
            if (fakeSeen.length === 1) {
                const touch = event.getTouches()[1]; fake = { getID: () => 86, getLocation: out => touch.getLocation(out) };
                event.getTouches()[1] = fake;
            } else check(event.touch === fake, 'fake changed touch entry identity');
        };
        a.on('touch-start', fakeEntry); send('fakeEntry', 'touch-start', [[85, 0, 0], [86, 3, 0]]); a.off('touch-start', fakeEntry);
        check(fakeSeen.join() === '85,86', 'live changed touch entries lost'); cases.fakeEntry = true;
        a.on('touch-cancel', () => {}); send('fakeCancel', 'touch-cancel', [[85, 0, 0], [86, 3, 0]]); a.off('touch-cancel');
        const duplicate = [];
        a.on('touch-start', event => { check(event.getTouches()[0] === event.getTouches()[1], 'duplicate ID object identity'); duplicate.push(event.touch.getLocation().x); });
        send('duplicate', 'touch-start', [[91, 0, 0], [91, 2, 0]]); a.off('touch-start');
        check(duplicate.length === 2 && duplicate[0] === duplicate[1], 'duplicate coordinates not updated before dispatch'); cases.duplicate = true;
        a.on('touch-cancel', () => {}); send('duplicateCancel', 'touch-cancel', [[91, 2, 0]]); a.off('touch-cancel');
        const dispatchOrder = [];
        const addDispatcher = (priority, name) => ({
            priority,
            dispatchEvent () { dispatchOrder.push(name); return true; },
            onThrowException () {},
        });
        const high = addDispatcher(2, 'high');
        const same = addDispatcher(1, 'same');
        const observeNode = () => dispatchOrder.push('node');
        const observeGlobal = () => dispatchOrder.push('global');
        const sendMouse = (x) => {
            const point = camera.camera.worldToScreen(new Vec3(), new Vec3(x, 0, 0));
            const event = new EventMouse('mouse-down', true, undefined, 1);
            event.setLocation(point.x, point.y);
            input._emitEvent(event);
        };
        input._registerEventDispatcher(high);
        input._registerEventDispatcher(same);
        input.on('mouse-down', observeGlobal);
        a.on('mouse-down', observeNode);
        sendMouse(0);
        check(dispatchOrder.join() === 'high,node', 'native UI priority and swallow');
        a.off('mouse-down', observeNode);
        dispatchOrder.length = 0;
        sendMouse(0);
        check(dispatchOrder.join() === 'high,same,global', 'dispatcher order after removing the Node listener');
        const failure = Symbol('original pointer failure');
        const fail = () => { throw failure; };
        a.once('mouse-down', fail);
        let caught;
        try { sendMouse(0); } catch (error) { caught = error; }
        check(caught === failure, 'pointer route changed the original exception');
        dispatchOrder.length = 0;
        sendMouse(0);
        check(dispatchOrder.join() === 'high,same,global', 'pointer dispatch did not recover after failure');
        input.off('mouse-down', observeGlobal);
        for (const dispatcher of [high, same]) {
            input._eventDispatcherList.splice(input._eventDispatcherList.indexOf(dispatcher), 1);
        }
        cases.dispatchOrder = true;
        if (native) {
            const deviceQueues = [
                '_eventHMDList', '_eventHandheldList', '_eventKeyboardList',
                '_eventAccelerationList', '_eventGamepadList', '_eventHandleList',
            ];
            const routed = [];
            for (const name of deviceQueues) {
                input.on(name, () => routed.push(name));
                input[name].push(new cc.Event(name, false));
            }
            check(runNativeInputFrame(false) && routed.join() === deviceQueues.join(), 'non-pointer queue delivery order');
            for (const name of deviceQueues) {
                input.off(name);
                check(input[name].length === (name === '_eventHandheldList' ? 1 : 0), 'non-pointer queue clear ' + name);
                input[name].length = 0;
            }
            cases.deviceQueueOrder = true;
        }
        if (native) for (const name of ['silentStart', 'silentEnd']) check(counts[name] === 0, name + ' entered JS');
        a._destroyImmediate(); cameraNode._destroyImmediate();
        console.log('POINTER_INPUT ' + JSON.stringify({ native, cases, counts }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
