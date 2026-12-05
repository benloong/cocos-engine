function installNodeMouseFixture(cc, native) {
    const { director, input, Node, UITransform, Camera, EventMouse, Vec3 } = cc;
    const check = (value, message) => { if (!value) throw Error(message); };
    check(native === (typeof jsb.Director._installNodePointerMethods === 'function'), 'node mouse configuration');
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load;
        director.runSceneImmediate(new cc.Scene('Native node mouse'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('NODE_MOUSE_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const marker = jsb.fileUtils.getWritablePath() + 'node-mouse-restarted';
        const restarted = jsb.fileUtils.isFileExist(marker), cases = {}, counts = {}, trace = [];
        director.pause();
        const scene = director.getScene(), cameraNode = new Node('mouse camera'); scene.addChild(cameraNode);
        cameraNode.setPosition(0, 0, 1000);
        const camera = cameraNode.addComponent(Camera); camera.projection = Camera.ProjectionType.ORTHO;
        camera.orthoHeight = 40; camera.near = .1; camera.far = 10000; camera.visibility = cc.Layers.Enum.UI_2D;
        const make = (name, x) => {
            const node = new Node(name); node.layer = cc.Layers.Enum.UI_2D; scene.addChild(node); node.setPosition(x, 0, 0);
            node.addComponent(UITransform).setContentSize(20, 20); return node;
        };
        const a = make('a', 0), b = make('b', 30);
        const frame = () => new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve));
        await frame(); await frame();
        const send = (name, type, x = 0, y = 0) => {
            if (native) {
                const result = runNativeNodeMouse(a, type, x, y).split(',').map(Number);
                check(result[0] === 1, 'native pointer operation failed: ' + name); counts[name] = result[2]; return;
            }
            if (type === 'cleanup') { a.eventProcessor.destroy(); return; }
            const point = camera.camera.worldToScreen(new Vec3(), new Vec3(x, y, 0));
            const event = new EventMouse(type, false, { x: point.x - 2, y: point.y - 3 }, camera.camera.getSystemWindowId?.() ?? 1);
            event.setLocation(point.x, point.y); event.setButton(0); event.movementX = 2; event.movementY = 3; event.setScrollData(120, -240);
            input._dispatchEventMouse(event);
        };
        const fail = () => check(false, 'non-hit listener ran'); a.on('mouse-down', fail);
        send('miss', 'mouse-down', 10000); a.off('mouse-down', fail); cases.miss = true;
        const events = [];
        const record = node => event => {
            check(event instanceof EventMouse && event.target === node && event.currentTarget === node, 'mouse event class/identity');
            const point = event.getLocation();
            check(Number.isFinite(point.x) && Number.isFinite(point.y) && event.getButton() === 0 && event.windowId === 1, 'mouse scalar payload');
            trace.push(node.name + ':' + event.type); events.push(event);
        };
        const onA = record(a), onB = record(b);
        for (const type of ['mouse-enter', 'mouse-move', 'mouse-leave', 'mouse-down', 'mouse-up', 'mouse-wheel']) { a.on(type, onA); b.on(type, onB); }
        send('enterMove', 'mouse-move'); check(trace.join() === 'a:mouse-enter,a:mouse-move' && events[0] === events[1], 'shared enter/move event');
        check(events[0].eventType === 'mouse-move' && events[0].propagationStopped, 'retained event final state/source type');
        trace.length = events.length = 0; send('switchHover', 'mouse-move', 30);
        check(trace.join() === 'a:mouse-leave,b:mouse-enter,b:mouse-move' && events.every(event => event === events[0]), 'hover switch object/order');
        cases.hover = trace.slice();
        trace.length = events.length = 0; send('outside', 'mouse-move', 10000); check(trace.join() === 'b:mouse-leave', 'outside leave');
        send('windowLeave', 'mouse-leave-window'); trace.length = 0;
        send('blocked', 'mouse-move'); check(!trace.length, 'move after window leave was dispatched');
        send('windowEnter', 'mouse-enter-window'); send('reenter', 'mouse-move');
        check(trace.join() === 'a:mouse-enter,a:mouse-move', 'window enter restoration');
        cases.window = trace.slice();
        trace.length = events.length = 0;
        send('down', 'mouse-down'); send('up', 'mouse-up'); send('wheel', 'mouse-wheel');
        check(trace.join() === 'a:mouse-down,a:mouse-up,a:mouse-wheel' && events[2].getScrollY() === -240, 'buttons/wheel payload');
        cases.buttons = trace.slice();

        // The real native mask chain is exercised; there is no hit-test stub.
        const maskNode = make('mask', 0); maskNode.getComponent(UITransform).setContentSize(1, 1);
        const mask = maskNode.addComponent(cc.Mask); mask.type = cc.Mask.Type.GRAPHICS_RECT; a.parent = maskNode;
        trace.length = 0; send('masked', 'mouse-down', 5); check(!trace.length, 'native ancestor Mask was bypassed');
        mask.enabled = false; send('maskDisabled', 'mouse-down', 5); check(trace.join() === 'a:mouse-down', 'mask enable state stale');
        cases.mask = true; a.parent = scene; maskNode._destroyImmediate();

        b.setPosition(0, 0, 0); b.setSiblingIndex(scene.children.length - 1);
        const outside = camera.camera.worldToScreen(new Vec3(), new Vec3(10000, 0, 0));
        const relocate = event => { event.setLocation(outside.x, outside.y); event.preventSwallow = true; };
        b.on('mouse-down', relocate); trace.length = 0;
        send('coordinateMutation', 'mouse-down');
        check(trace.join() === 'b:mouse-down', 'lower node did not use changed event coordinates: ' + trace.join());
        b.off('mouse-down', relocate); b.setPosition(30, 0, 0); cases.coordinateMutation = true;

        const dispatch = a.dispatchEvent; let overrides = 0;
        a.dispatchEvent = function (event) { ++overrides; return dispatch.call(this, event); };
        send('dispatchOverride', 'mouse-down'); check(overrides === 1, 'node dispatch override lost'); a.dispatchEvent = dispatch;
        const mouse = a.eventProcessor._handleEventMouse;
        a.eventProcessor._handleEventMouse = function (event) { ++overrides; return mouse.call(this, event); };
        send('handlerOverride', 'mouse-down'); a.eventProcessor._handleEventMouse = mouse;
        check(overrides === 2 && events[events.length - 1].propagationStopped, 'processor override/final state lost'); cases.overrides = overrides;

        // Explicitly select the script-origin entry as well, to cover the raw
        // payload adapter without allowing it to stand in for native origin.
        trace.length = 0;
        const point = camera.camera.worldToScreen(new Vec3(), new Vec3(0, 0, 0)), scripted = new EventMouse('mouse-down', false, undefined, 1);
        scripted.setLocation(point.x, point.y); scripted.setButton(0); input._dispatchEventMouse(scripted);
        check(trace.join() === 'a:mouse-down' && scripted.propagationStopped, 'script-origin facade state'); cases.scriptOrigin = true;

        const sentinel = {}, errors = [], originalThrow = globalThis.cc._throw;
        const failed = () => { throw sentinel; }; a.on('mouse-down', failed);
        let caught;
        globalThis.cc._throw = error => errors.push(error);
        try {
            if (native) {
                const result = runNativeInputDispatch(a, 'mouse-down', 0, 0).split(',').map(Number);
                check(result[0] === 0, 'native user error was ignored'); counts.failure = result[1];
            } else send('failure', 'mouse-down');
        } catch (error) { caught = error; }
        finally { globalThis.cc._throw = originalThrow; a.off('mouse-down', failed); }
        check(native ? errors.length === 1 && errors[0] === sentinel : caught === sentinel, 'mouse error identity');
        trace.length = 0; send('recovery', 'mouse-down'); check(trace.join() === 'a:mouse-down', 'dispatch did not recover'); cases.failure = true;

        const adapted = new EventMouse('mouse-down', false, undefined, 1);
        Object.defineProperty(adapted, '_x', { get() { throw sentinel; } }); caught = undefined;
        try { input._dispatchEventMouse(adapted); } catch (error) { caught = error; }
        check(caught === sentinel, 'default coordinate getter error identity'); cases.locationFailure = true;

        const custom = make('custom cleanup', 60); custom.on('mouse-down', () => {});
        const adapter = custom.eventProcessor.bubblingTarget, clear = adapter.clear; let cleared = 0;
        adapter.clear = function () { ++cleared; return clear.call(this); };
        custom.eventProcessor.destroy(); check(cleared === 1, 'custom listener cleanup was bypassed');
        custom._destroyImmediate(); cases.cleanupOverride = true;
        send('cleanup', 'cleanup');
        const cleanupMouseFlag = a.eventProcessor.shouldHandleEventMouse;
        check(!a.hasEventListener('mouse-down') && (!native || !cleanupMouseFlag), 'native mouse processor cleanup');
        cases.cleanup = true;
        if (native) for (const name of ['miss', 'masked', 'blocked', 'windowEnter', 'cleanup']) check(counts[name] === 0, 'unexpected API entry ' + name + ':' + counts[name]);
        a._destroyImmediate(); b._destroyImmediate(); cameraNode._destroyImmediate();
        console.log('NODE_MOUSE ' + JSON.stringify({ native, cases, counts, cleanupMouseFlag }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
