function installPointerSourceFixture(cc, native, touchProfile) {
    const { director, input } = cc;
    const check = (ok, message) => { if (!ok) throw Error(message); };
    const getter = Object.getOwnPropertyDescriptor(input._mouseInput._ccprivate$_preMousePos, 'x')?.get;
    check(native === (typeof getter === 'function' && Function.prototype.toString.call(getter).includes('[native code]')), 'pointer source capability');
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Native pointer sources'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('POINTER_SOURCE_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause(); const marker = jsb.fileUtils.getWritablePath() + 'pointer-source-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const scene = director.getScene(), cameraNode = new cc.Node('source camera'); scene.addChild(cameraNode); cameraNode.setPosition(0, 0, 1000);
        const camera = cameraNode.addComponent(cc.Camera); camera.projection = cc.Camera.ProjectionType.ORTHO;
        camera.orthoHeight = 40; camera.near = .1; camera.far = 10000; camera.visibility = cc.Layers.Enum.UI_2D;
        const node = new cc.Node('source node'); node.layer = cc.Layers.Enum.UI_2D; scene.addChild(node); node.addComponent(cc.UITransform).setContentSize(20, 20);
        const frame = () => new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve)); await frame(); await frame();
        const mouse = input._mouseInput, touch = input._touchInput, mc = mouse._ccprivate$_cache, tc = touch._ccprivate$_cache;
        const measure = typeof jsb.Director._installInputFrame === 'function';
        const counts = {}, cases = {}, trace = [];
        const pump = name => {
            if (!measure) { input._frameDispatchEvents(); return; }
            beginComponentPerf(true); const ok = runNativeInputFrame(); counts[name] = Number(endComponentPerf().split(',')[5]); check(ok, 'source pump failed: ' + name);
        };
        const raw = (x, y, button = 0) => ({ x, y, xDelta: 2, yDelta: 3, button, windowId: 1, wheelDeltaX: 1, wheelDeltaY: -2 });
        jsb.onMouseDown(raw(13, 17)); jsb.onMouseMove(raw(19, 23)); jsb.onMouseUp(raw(19, 23)); jsb.onMouseWheel(raw(29, 31)); pump('coldMouse');
        check(!mouse._ccprivate$_isPressed && !input._needSimulateTouchMoveEvent && input.getTouchCount() === 0, 'native mouse/touch state after batch');
        const dpr = jsb.device.getDevicePixelRatio() || 1, height = jsb.ISystemWindowManager.getInstance().getWindow(1).getViewSize().height;
        check(mouse._ccprivate$_preMousePos.x === 29 * dpr && mouse._ccprivate$_preMousePos.y === height - 31 * dpr, 'shared previous location'); cases.sharedState = true;
        jsb.onMouseMove(raw(35, 37, 2)); pump('idleMove');
        const events = [], record = event => {
            if (event instanceof cc.EventMouse) events.push({ type: event.type, x: event.getLocationX(), y: event.getLocationY(), px: event.getPreviousLocation().x,
                py: event.getPreviousLocation().y, button: event.getButton(), dx: event.movementX, dy: event.movementY, sx: event.getScrollX(), sy: event.getScrollY() });
            else events.push({ type: event.type, id: event.touch.getID(), x: event.touch.getLocationX(), y: event.touch.getLocationY(), changed: event.getTouches().length, all: event.getAllTouches().length });
        };
        const types = ['mouse-down', 'mouse-move', 'mouse-up', 'mouse-wheel', 'touch-start', 'touch-move', 'touch-end'];
        for (const type of types) input.on(type, record);
        jsb.onMouseDown(raw(41, 43, 2)); jsb.onMouseMove(raw(47, 53, 2)); jsb.onMouseUp(raw(59, 61, 2)); jsb.onMouseWheel(raw(67, 71)); pump('selected');
        const simulate = !touchProfile && !cc.sys.hasFeature(cc.sys.Feature.INPUT_TOUCH);
        check(events.map(row => row.type).join() === (simulate ? 'touch-start,mouse-down,touch-move,mouse-move,touch-end,mouse-up,mouse-wheel' : 'mouse-down,mouse-move,mouse-up,mouse-wheel'), 'simulation/source order');
        cases.events = events.slice(); events.length = 0;
        const list = mouse._ccprivate$_eventTarget._callbackTable['mouse-down'];
        let sourceCallbacks = 0, added = false;
        const extra = () => { ++sourceCallbacks; trace.push('source'); };
        const add = () => { check(list.isInvoking, 'source invocation scope missing'); trace.push('input'); if (!added) { added = true; mouse.on('mouse-down', extra); } };
        input.on('mouse-down', add); jsb.onMouseDown(raw(1, 2)); jsb.onMouseDown(raw(3, 4)); pump('sourceMutation');
        check(trace.join() === 'input,input,source' && sourceCallbacks === 1, 'source callback snapshot/order');
        input.off('mouse-down', add); mouse._ccprivate$_eventTarget.off('mouse-down', extra); cases.sourceMutation = trace.slice();
        for (const type of types) input.off(type, record);
        jsb.onMouseDown(raw(5, 6)); jsb.onMouseUp(raw(5, 6)); pump('afterSourceOff'); check(!list.isInvoking && !list.containCanceled, 'source cleanup flags');
        tc.push('touch-start', [{ identifier: 31, clientX: 2, clientY: 3 }, { identifier: 32, clientX: 4, clientY: 5 }], 1);
        tc.push('touch-end', [{ identifier: 31, clientX: 6, clientY: 7 }, { identifier: 32, clientX: 8, clientY: 9 }], 1); pump('emptyTouch');
        check(input.getTouchCount() === 0, 'source touch storage'); cases.emptyTouch = true;
        if (touchProfile) {
            const history = [], views = [], peers = [];
            const changed = event => {
                const starting = event.type !== 'touch-end';
                check(touch._ccprivate$_eventTarget._callbackTable[starting ? 'touch-start' : 'touch-end'].isInvoking, 'touch source invocation scope');
                history.push({ type: event.type, id: event.touch.getID(), changed: event.getTouches().length, all: event.getAllTouches().map(value => value.getID()),
                    stopped: event.propagationStopped, active: !!input.getTouch(event.touch.getID()), tag: event.touch.tag });
                views.push(event); peers.push(event.touch);
                if (history.length === 1) { event.touch.tag = 23; event.type = 'touch-move'; event._touches = []; event.propagationStopped = true; }
            };
            for (const type of ['touch-start', 'touch-move', 'touch-end']) input.on(type, changed);
            tc.push('touch-start', [{ identifier: 81, clientX: 13, clientY: 17 }, { identifier: 82, clientX: 19, clientY: 23 }], 1);
            tc.push('touch-end', [{ identifier: 81, clientX: 29, clientY: 31 }, { identifier: 82, clientX: 37, clientY: 41 }], 1); pump('selectedTouch');
            check(history.map(row => row.type + ':' + row.id).join() === 'touch-start:81,touch-move:82,touch-end:81,touch-end:82', 'touch batch type/list edits');
            check(views[0] === views[1] && views[2] === views[3] && views[0] !== views[2] && peers[0] === peers[2] && peers[1] === peers[3]
                && !history[1].stopped && history[2].tag === 23 && !history[2].active, 'touch batch identity/retired peer/state');
            for (const type of ['touch-start', 'touch-move', 'touch-end']) input.off(type, changed);
            cases.touchBatch = history;
        }
        const originalMouse = input._dispatchEventMouse; let mouseOverrides = 0;
        const change = () => { input._dispatchEventMouse = function (event) { ++mouseOverrides; return originalMouse.call(this, event); }; };
        input.once('touch-start', change); jsb.onMouseDown(raw(11, 13)); pump('midPacketOverride');
        check(mouseOverrides === (simulate ? 1 : 0), 'mouse method changed during synthetic touch'); input._dispatchEventMouse = originalMouse; input.off('touch-start', change); cases.midPacketOverride = true;
        jsb.onMouseUp(raw(17, 19)); pump('afterOverride');
        const point = mouse._ccprivate$_preMousePos; point.x = 'legacy'; let previous;
        input.once('mouse-wheel', event => { previous = event.getPreviousLocation().x; }); jsb.onMouseWheel(raw(23, 29)); pump('opaqueState');
        check(previous === 'legacy' && typeof point.x === 'number', 'opaque state adapter/coercion'); cases.opaqueState = true;
        trace.length = 0;
        const promise = event => { trace.push(event.type); Promise.resolve().then(() => trace.push('promise:' + event.type)); };
        input.on('mouse-down', promise); input.on('mouse-up', promise);
        jsb.onMouseDown(raw(31, 37)); jsb.onMouseUp(raw(41, 43)); pump('microtasks'); trace.push('return');
        check(trace.join() === 'mouse-down,mouse-up,return', 'input slot ran microtasks early'); await Promise.resolve();
        check(trace.join() === 'mouse-down,mouse-up,return,promise:mouse-down,promise:mouse-up', 'input microtask order'); cases.microtasks = trace.slice();
        trace.length = 0; jsb.onMouseDown(raw(47, 53)); jsb.onMouseUp(raw(59, 61)); director.tick(0); trace.push('manual-return');
        check(trace.join() === 'mouse-down,mouse-up,manual-return', 'manual tick ran input microtasks early'); await Promise.resolve();
        check(trace.join() === 'mouse-down,mouse-up,manual-return,promise:mouse-down,promise:mouse-up', 'manual tick microtask order'); cases.manualTick = trace.slice();
        input.off('mouse-down', promise); input.off('mouse-up', promise);
        trace.length = 0;
        const nestedRecord = event => trace.push(event.type);
        const nested = () => { trace.push('nested'); if (measure) check(runNativeInputFrame(false), 'nested source frame'); else input._frameDispatchEvents(); };
        input.on('mouse-down', nestedRecord); input.on('mouse-up', nestedRecord); input.once('mouse-down', nested);
        jsb.onMouseDown(raw(67, 71)); jsb.onMouseUp(raw(73, 79)); pump('reentry');
        check(trace.join() === 'mouse-down,nested,mouse-down,mouse-up,mouse-up', 'reentrant cache/source scope'); cases.reentry = trace.slice();
        input.off('mouse-down', nestedRecord); input.off('mouse-up', nestedRecord);
        const screen = camera.camera.worldToScreen(new cc.Vec3(), new cc.Vec3());
        const hit = raw(screen.x / dpr, (height - screen.y) / dpr);
        let local = 0, global = 0;
        const localMouse = event => { check(event.target === node && event instanceof cc.EventMouse && list.isInvoking, 'native source/node mouse payload/scope'); ++local; };
        const globalMouse = () => ++global;
        node.on('mouse-down', localMouse); input.on('mouse-down', globalMouse);
        jsb.onMouseDown(hit); jsb.onMouseUp(hit); pump('nodeMouse');
        check(local === 1 && global === 0, 'node mouse hit/swallow through source cache'); node.off('mouse-down', localMouse); input.off('mouse-down', globalMouse); cases.nodeMouse = true;
        let nodeTouches = 0;
        const localTouch = event => { check(event.target === node && event instanceof cc.EventTouch && event.touch.getID() === 91, 'native source/node touch payload'); ++nodeTouches; };
        node.on('touch-start', localTouch);
        tc.push('touch-start', [{ identifier: 91, clientX: hit.x, clientY: hit.y }], 1);
        tc.push('touch-end', [{ identifier: 91, clientX: hit.x, clientY: hit.y }], 1); pump('nodeTouch');
        check(nodeTouches === (touchProfile ? 1 : 0) && !input.getTouch(91), 'node touch source feature/claim/release'); node.off('touch-start', localTouch); cases.nodeTouch = nodeTouches;
        const originalDispatch = mouse._ccprivate$_dispatchEvent, entries = mc._ccprivate$_events;
        let capturedCalls = 0;
        mouse._ccprivate$_dispatchEvent = function capturedSourceMethod(type, event) { ++capturedCalls; return originalDispatch.call(this, type, event); };
        mc._ccprivate$_events = [{ type: 'mouse-move', get mouseEvent() { mouse._ccprivate$_dispatchEvent = originalDispatch; return raw(83, 89); } }];
        mc._ccprivate$_length = 1; pump('capturedMethod'); check(capturedCalls === 1, 'captured callee changed while evaluating arguments'); cases.capturedMethod = capturedCalls;
        let typeReads = 0, wheel;
        input.once('mouse-wheel', event => { wheel = [event.getScrollX(), event.getScrollY(), event.movementX, event.movementY]; });
        mc._ccprivate$_events = [{ get type() { return ++typeReads === 1 ? 'mouse-move' : 'mouse-wheel'; }, mouseEvent: raw(97, 101) }];
        mc._ccprivate$_length = 1; pump('typeGetter'); check(typeReads === 2 && wheel.join() === [0, 0, 2 * dpr, 3 * dpr].join(), 'cache action/type evaluation order');
        cases.typeGetter = { reads: typeReads, wheel }; mc._ccprivate$_events = entries;
        const location = cc.EventMouse.prototype.setLocation; let eventMethods = 0;
        cc.EventMouse.prototype.setLocation = function sourceEventLocation(x, y) { ++eventMethods; return location.call(this, x, y); };
        jsb.onMouseMove(raw(103, 107)); pump('eventMethod'); cc.EventMouse.prototype.setLocation = location;
        check(eventMethods === 1, 'event public method override'); cases.eventMethod = eventMethods;
        let typeWrites = 0;
        Object.defineProperty(cc.EventMouse.prototype, 'type', { configurable: true, get() { return this.sourceType; }, set(value) { ++typeWrites; this.sourceType = value; } });
        jsb.onMouseMove(raw(109, 113)); pump('eventProperty'); delete cc.EventMouse.prototype.type;
        check(typeWrites === 1, 'event constructor property hook'); cases.eventProperty = typeWrites;
        const parent = Object.getPrototypeOf(cc.EventMouse); let constructors = 0;
        class SourceEventParent extends parent { constructor(...args) { super(...args); ++constructors; } }
        Object.setPrototypeOf(cc.EventMouse, SourceEventParent); jsb.onMouseMove(raw(127, 131)); pump('eventParent'); Object.setPrototypeOf(cc.EventMouse, parent);
        check(constructors === 1, 'event constructor parent override'); cases.eventParent = constructors;
        const missing = cc.EventMouse.BUTTON_MISSING; let button;
        cc.EventMouse.BUTTON_MISSING = 17; input.once('mouse-move', event => { button = event.getButton(); }); jsb.onMouseMove(raw(137, 139)); pump('eventConstant'); cc.EventMouse.BUTTON_MISSING = missing;
        check(button === 17, 'event default button override'); cases.eventConstant = button;
        jsb.onMouseMove(raw(149, 151)); pump('afterEventPrototype');
        const admitted = [], capacity = event => admitted.push(event.touch.getID()); input.on('touch-start', capacity);
        const many = Array.from({ length: 32 }, (_, index) => ({ identifier: 101 + index, clientX: index + 1, clientY: index + 2 }));
        tc.push('touch-start', many, 1); pump('capacityAdapter');
        const active = input.getTouchCount(); check(active > 0 && active < many.length && admitted.length === (touchProfile ? active : 0), 'source capacity admission/forwarding');
        input.off('touch-start', capacity); tc.push('touch-end', many, 1); pump('afterCapacity'); check(input.getTouchCount() === 0, 'source capacity cleanup');
        cases.capacity = { active, admitted };
        const sentinel = {}, originalLocation = mouse._ccprivate$_getLocation;
        mouse._ccprivate$_getLocation = function sourceLocationFailure() { throw sentinel; }; jsb.onMouseMove(raw(1, 2));
        const errors = [], originalThrow = globalThis.cc._throw; globalThis.cc._throw = error => errors.push(error);
        try { if (measure) { beginComponentPerf(true); const ok = runNativeInputFrame(); counts.getterFailure = Number(endComponentPerf().split(',')[5]); check(!ok, 'source error ignored'); }
            else try { input._frameDispatchEvents(); } catch (error) { errors.push(error); } }
        finally { globalThis.cc._throw = originalThrow; mouse._ccprivate$_getLocation = originalLocation; mc.clear(); }
        check(errors.length === 1 && errors[0] === sentinel, 'source override exception identity'); cases.failure = true;
        pump('afterDrain');
        if (native) {
            for (const name of ['coldMouse', 'idleMove', 'afterSourceOff', 'emptyTouch', 'afterOverride', 'afterEventPrototype', 'afterDrain']) check(counts[name] === 0, 'unexpected API entry ' + name + ':' + counts[name]);
            check(counts.afterCapacity === many.length, 'materialized Map deletion maintenance');
        }
        node._destroyImmediate(); cameraNode._destroyImmediate();
        console.log('POINTER_SOURCE ' + JSON.stringify({ native, counts, cases }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
