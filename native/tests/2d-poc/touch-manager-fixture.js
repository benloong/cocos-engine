/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
function installTouchManagerFixture(cc, native) {
    const { director, input, Node, UITransform, Camera, Touch, Vec3 } = cc;
    const check = (value, message) => { if (!value) throw Error(message); };
    const mapGetter = Object.getOwnPropertyDescriptor(globalThis.__touchManager, '_ccprivate$_touchMap')?.get;
    check(native === (typeof mapGetter === 'function' && Function.prototype.toString.call(mapGetter).includes('[native code]')), 'native touch manager storage');
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Native touch manager'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('TOUCH_MANAGER_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause(); const scene = director.getScene(), cameraNode = new Node('manager camera'); scene.addChild(cameraNode);
        cameraNode.setPosition(0, 0, 1000); const camera = cameraNode.addComponent(Camera); camera.projection = Camera.ProjectionType.ORTHO;
        camera.orthoHeight = 40; camera.near = .1; camera.far = 10000; camera.visibility = cc.Layers.Enum.UI_2D;
        const a = new Node('manager node'); a.layer = cc.Layers.Enum.UI_2D; scene.addChild(a); a.addComponent(UITransform).setContentSize(20, 20);
        const frame = () => new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve)); await frame(); await frame();
        const marker = jsb.fileUtils.getWritablePath() + 'touch-manager-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const counts = {}, cases = {};
        const collect = async () => { for (let i = 0; i < 3; ++i) { await frame(); jsb.garbageCollect(); } };
        // Observe the actual singleton through the public Input API. PAL's
        // source dispatch invokes the same getOrCreate/release/all methods.
        const manager = globalThis.__touchManager;
        check(manager && input.getTouchCount() === 0, 'new VM must have an empty touch table');
        const send = (name, type, contacts) => {
            if (native) {
                const result = runNativePointerInput(a, type, contacts).split(',').map(Number);
                check(result[0] === 1, 'packet operation failed: ' + name); counts[name] = result[1]; return result[2];
            }
            const height = jsb.ISystemWindowManager.getInstance().getWindow(1).getViewSize().height, dpr = jsb.device.getDevicePixelRatio() || 1;
            const raw = contacts.map(([id, x, y]) => { const p = camera.camera.worldToScreen(new Vec3(), new Vec3(x, y, 0)); return { identifier: id, clientX: p.x / dpr, clientY: (height - p.y) / dpr }; });
            input._touchInput._ccprivate$_dispatchEvent(type, raw, 1); return input.getTouchCount();
        };
        if (!native && !input._touchInput._ccprivate$_eventTarget.hasEventListener('touch-start')) {
            for (const type of ['touch-start', 'touch-move', 'touch-end', 'touch-cancel']) input._touchInput.on(type, event => input._dispatchEventTouch(event));
        }
        send('coldStart', 'touch-start', [[1, 0, 0], [2, 3, 0]]);
        check(input.getTouchCount() === 2 && input.getTouch(1) instanceof Touch && input.getAllTouches().map(touch => touch.getID()).join() === '1,2', 'Input and native packets use different tables');
        // Keep only script state on an active touch, then collect all query
        // arrays/temporary wrappers before the next packet.
        (function () { input.getTouch(1).userState = { value: 77 }; })();
        jsb.garbageCollect(); jsb.garbageCollect();
        send('heldMove', 'touch-move', [[1, 1, 0], [2, 4, 0]]);
        check(input.getTouch(1).userState.value === 77, 'map-owned touch lost its script fields');
        const first = input.getTouch(1); check(first === input.getAllTouches()[0], 'public query identity');
        send('heldEnd', 'touch-end', [[1, 1, 0], [2, 4, 0]]);
        check(input.getTouchCount() === 0 && input.getTouch(1) === undefined, 'release is not visible to Input'); cases.queries = true;
        // Event delivery after map removal must still use the peer from start.
        let endState;
        a.on('touch-start', event => { event.touch.onlyOnTouch = 91; });
        a.on('touch-end', event => { endState = event.touch.onlyOnTouch; check(input.getTouchCount() === 0, 'end map visibility'); });
        send('peerStart', 'touch-start', [[3, 0, 0]]); jsb.garbageCollect(); send('peerEnd', 'touch-end', [[3, 0, 0]]);
        a.off('touch-start'); a.off('touch-end'); check(endState === 91, 'end changed touch lost the retired peer'); cases.retired = true;
        // The compatibility Map is real, retains identity, and accepts native
        // Map intrinsics without a second independent authoritative table.
        const view = manager._ccprivate$_touchMap; check(view instanceof Map && view === manager._ccprivate$_touchMap, 'Map view identity');
        send('viewStart', 'touch-start', [[4, 0, 0]]);
        check(view.size === 1 && Map.prototype.get.call(view, 4) === input.getTouch(4), 'native changes not reflected in Map');
        const inserted = new Touch(11, 12, 8); Map.prototype.set.call(view, 8, inserted);
        check(input.getTouch(8) === inserted && input.getTouchCount() === 2, 'Map intrinsics not adopted');
        Map.prototype.delete.call(view, 4); check(input.getTouch(4) === undefined, 'Map delete not adopted');
        manager.releaseTouch(8); check(input.getTouchCount() === 0 && view.size === 0, 'public release does not update the view');
        send('viewSecondStart', 'touch-start', [[5, 0, 0]]); send('viewEnd', 'touch-end', [[5, 0, 0]]); cases.map = true;
        const foreign = new Map([[10, inserted]]); manager._ccprivate$_touchMap = foreign;
        check(input.getTouch(10) === inserted && input.getTouchCount() === 1, 'replacement Map not used');
        manager.releaseTouch(10); check(foreign.size === 0, 'replacement Map release'); manager._ccprivate$_touchMap = view;
        const fake = { getID: () => 13, getLocation: out => out.set(0, 0), setPrevPoint() {}, setPoint() {} };
        view.set(13, fake); check(input.getTouch(13) === fake && input.getAllTouches()[0] === fake, 'explicit script Map value not preserved');
        manager.releaseTouch(13); check(input.getTouchCount() === 0, 'legacy Map entry removal'); cases.overrides = true;
        const mapDescriptor = Object.getOwnPropertyDescriptor(manager, '_ccprivate$_touchMap');
        const descriptorMap = new Map([[14, inserted]]);
        Object.defineProperty(manager, '_ccprivate$_touchMap', { configurable: true, value: descriptorMap });
        check(input.getTouch(14) === inserted, 'data descriptor override bypassed'); manager.releaseTouch(14);
        const descriptorSentinel = {};
        Object.defineProperty(manager, '_ccprivate$_touchMap', { configurable: true, get() { throw descriptorSentinel; } });
        let descriptorCaught; try { input.getTouch(14); } catch (error) { descriptorCaught = error; }
        check(descriptorCaught === descriptorSentinel, 'Map getter exception identity');
        Object.defineProperty(manager, '_ccprivate$_touchMap', mapDescriptor); cases.descriptors = true;
        const value = manager.getOrCreateTouch(21, 10.5, -11.5); check(value === input.getTouch(21), 'PAL and public query identity');
        let pointCalls = 0; const setPoint = value.setPoint;
        value.setPoint = function (...args) { ++pointCalls; return setPoint.apply(this, args); };
        manager.getOrCreateTouch(21, 15.5, -16.5); value.setPoint = setPoint;
        check(pointCalls === 1 && value.getLocationX() === 15.5 && value.getPreviousLocation().x === 10.5, 'Touch method override bypassed');
        const sentinel = {}; const update = manager._ccprivate$_updateTouch;
        manager._ccprivate$_updateTouch = () => { throw sentinel; }; let caught;
        try { manager.getOrCreateTouch(21, 1, 2); } catch (error) { caught = error; }
        manager._ccprivate$_updateTouch = update; check(caught === sentinel, 'manager helper error identity');
        Object.defineProperty(value, '_point', { configurable: true, value: { x: 37, y: 38 } });
        manager.getOrCreateTouch(21, 1, 2); check(value.getPreviousLocation().x === 37, 'point accessor/view override bypassed');
        delete value._point; manager.releaseTouch(21); cases.methods = true;
        const numeric = manager.getOrCreateTouch(22, Number.NaN, -0);
        check(numeric.getLocationX() === 0 && !Object.is(numeric.getLocationY(), -0), 'numeric normalization'); manager.releaseTouch(22);
        // forEach must retain Map's ordinary mutation semantics while release
        // removes the current key, including an already visited survivor.
        const visit = [];
        for (const id of [31, 32, 33]) manager.getOrCreateTouch(id, 0, 0);
        view.forEach((touch, id) => { visit.push(id); if (id === 32) manager.releaseTouch(id); });
        check(visit.join() === '31,32,33', 'Map iteration revisited surviving entries');
        manager.releaseTouch(31); manager.releaseTouch(33); cases.iteration = true;
        for (const id of [34, 35, 36]) manager.getOrCreateTouch(id, 0, 0);
        const iterator = view.keys(); check(iterator.next().value === 34, 'Map iterator initial key');
        manager.releaseTouch(35); check(iterator.next().value === 36, 'Map iterator revisited earlier survivors');
        manager.releaseTouch(34); manager.releaseTouch(36);
        // Existing touches never inspect admission/timeout configuration.
        const multi = Object.getOwnPropertyDescriptor(cc.macro, 'ENABLE_MULTI_TOUCH');
        const timeout = Object.getOwnPropertyDescriptor(cc.macro, 'TOUCH_TIMEOUT');
        let admissions = 0, timeouts = 0;
        manager.getOrCreateTouch(42, 0, 0);
        Object.defineProperty(cc.macro, 'ENABLE_MULTI_TOUCH', { configurable: true, get() { ++admissions; return true; } });
        Object.defineProperty(cc.macro, 'TOUCH_TIMEOUT', { configurable: true, get() { ++timeouts; return 5000; } });
        manager.getOrCreateTouch(42, 1, 2); check(admissions === 0 && timeouts === 0, 'existing touch read admission settings');
        manager.getOrCreateTouch(43, 0, 0); check(admissions === 1 && timeouts === 0, 'new touch admission getter timing');
        Object.defineProperty(cc.macro, 'ENABLE_MULTI_TOUCH', multi); Object.defineProperty(cc.macro, 'TOUCH_TIMEOUT', timeout);
        manager.releaseTouch(42); manager.releaseTouch(43); cases.settings = true;
        const get = view.get; let gets = 0;
        view.get = function (id) { ++gets; return get.call(this, id); };
        input.getTouch(99); view.get = get; check(gets === 1, 'Map method override bypassed'); cases.mapMethods = true;
        const borrowed = { _ccprivate$_touchMap: new Map([[7, inserted]]) };
        check(manager.getTouch.call(borrowed, 7) === inserted && manager.getTouchCount.call(borrowed) === 1, 'borrowed receiver semantics');
        cases.borrowed = true;
        let weak;
        (function () { const touch = manager.getOrCreateTouch(41, 0, 0); touch.self = touch; weak = new WeakRef(touch); })();
        await collect(); check(weak.deref(), 'active touch peer was collected');
        manager.releaseTouch(41); await collect(); check(!weak.deref(), 'released touch peer cycle remains rooted'); cases.gc = true;
        if (native) {
            // Explicit PAL injection and native packets must update the same
            // touch, even on Windows profiles without physical touch support.
            if (!input._touchInput._ccprivate$_eventTarget.hasEventListener('touch-start')) {
                for (const type of ['touch-start', 'touch-move', 'touch-end', 'touch-cancel']) input._touchInput.on(type, event => input._dispatchEventTouch(event));
            }
            send('mixedStart', 'touch-start', [[51, 0, 0]]); const peer = input.getTouch(51); peer.mixedState = 19;
            const height = jsb.ISystemWindowManager.getInstance().getWindow(1).getViewSize().height, dpr = jsb.device.getDevicePixelRatio() || 1;
            const point = camera.camera.worldToScreen(new Vec3(), new Vec3(2, 0, 0));
            input._touchInput._ccprivate$_dispatchEvent('touch-move', [{ identifier: 51, clientX: point.x / dpr, clientY: (height - point.y) / dpr }], 1);
            check(input.getTouch(51) === peer && peer.mixedState === 19 && peer.getLocationX() === point.x, 'PAL/native mixed origin split touch state');
            send('mixedEnd', 'touch-end', [[51, 2, 0]]); check(!input.getTouchCount(), 'mixed origin release');
        }
        if (native) {
            for (const name of ['coldStart', 'heldMove', 'heldEnd', 'viewStart', 'viewSecondStart']) check(counts[name] === 0, name + ' entered V8: ' + counts[name]);
            // V8 Map::Delete enters its native builtin once. Coverage must be
            // empty (verified by the runner); preserve ordinary Map iterators.
            check(counts.viewEnd === 1, 'unexpected Map deletion API maintenance count');
        }
        // Deliberately leave a map-owned script cycle alive at VM teardown.
        // The next VM's initial empty-table assertion proves native reset.
        send('restartActive', 'touch-start', [[99, 0, 0]]);
        (function () { const touch = input.getTouch(99); touch.vmCycle = touch; })();
        check(input.getTouchCount() === 1, 'active teardown setup'); cases.activeTeardown = true;
        a._destroyImmediate(); cameraNode._destroyImmediate();
        console.log('TOUCH_MANAGER ' + JSON.stringify({ native, cases, counts }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
