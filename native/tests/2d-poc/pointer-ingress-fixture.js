function installPointerIngressFixture(cc, native) {
    const { director, input } = cc;
    const check = (ok, message) => { if (!ok) throw Error(message); };
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Native pointer ingress'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('POINTER_INGRESS_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause(); const marker = jsb.fileUtils.getWritablePath() + 'pointer-ingress-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const mouse = input._mouseInput, touch = input._touchInput, mc = mouse._ccprivate$_cache, tc = touch._ccprivate$_cache;
        const measure = typeof jsb.Director._installInputFrame === 'function';
        const counts = {}, cases = {}, observations = [];
        const ratio = jsb.device.getDevicePixelRatio() || 1, height = jsb.ISystemWindowManager.getInstance().getWindow(1).getViewSize().height;
        let osDelivered = 0;
        const selectedOSMouse = event => { if (event.windowId === 1 && event.getLocationX() === 217 * ratio && event.getLocationY() === height - 223 * ratio) ++osDelivered; };
        input.on('mouse-move', selectedOSMouse);
        check(runNativePointerOS(true), 'post real Windows mouse message');
        for (let attempts = 0; (!runNativePointerOS(false) || !osDelivered) && attempts < 10; ++attempts) await new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve));
        input.off('mouse-move', selectedOSMouse);
        check(runNativePointerOS(false) === 1 && osDelivered === 1, 'Windows/SDL packet must be consumed once in input phase'); cases.osMouse = osDelivered;
        const record = (name, kind, action) => {
            if (kind === 'input' && !measure) { action(); return; }
            observations.push({ name, kind }); beginComponentPerf(true); action(); counts[name] = Number(endComponentPerf().split(',')[5]);
        };
        const ingress = (name, isTouch, type, x = 11, y = 13, window = 1) => record(name, 'ingress', () => check(runNativePointerIngress(isTouch, type, x, y, window), name));
        const pump = name => record(name, 'input', () => { if (measure) check(runNativeInputFrame(), name); else input._frameDispatchEvents(); });
        ingress('coldDown', false, 0); ingress('coldMove', false, 2, 17, 19); ingress('coldWheel', false, 3, 2, -3);
        ingress('coldUp', false, 1, 23, 29); ingress('coldEnter', false, 4); ingress('coldLeave', false, 5);
        ingress('coldTouchStart', true, 0); ingress('coldTouchMove', true, 1, 31, 37); ingress('coldTouchEnd', true, 2, 41, 43);
        check(mc._ccprivate$_length === 6 && tc._ccprivate$_length === 3, 'producer queues'); pump('coldPackets');
        check(!mc._ccprivate$_length && !tc._ccprivate$_length && !input.getTouch(81), 'native ingress drain');
        const microtasks = [];
        Promise.resolve().then(() => microtasks.push('promise'));
        ingress('reentrantProducer', false, 2, 47, 53); microtasks.push('returned');
        check(microtasks.join() === 'returned', 'producer must not run microtasks inside a JS caller'); pump('reentrantPacket');
        await Promise.resolve(); check(microtasks.join() === 'returned,promise', 'pending producer Promise'); cases.microtasks = microtasks;
        // Expose the same queue after native bus production and mix an explicit
        // jsb producer between two bus packets. Neither may replay or reorder.
        ingress('viewDown', false, 0, 59, 61);
        jsb.onMouseMove({ x: 67, y: 71, windowId: 1 });
        ingress('viewWheel', false, 3, 5, -7);
        ingress('viewTouchStart', true, 0, 73, 79);
        const rows = mc._ccprivate$_events, contacts = tc._ccprivate$_events;
        check(rows[0].mouseEvent.x === 59 && rows[1].mouseEvent.x === 67 && rows[2].mouseEvent.x === 59
            && rows[2].mouseEvent.y === 61 && rows[2].mouseEvent.wheelDeltaY === -7 && rows[2].mouseEvent.button === 2, 'shared OS mouse state and separate explicit producer');
        check(contacts[0].changedTouches[0].pageX === 73 && contacts[0].windowId === 1, 'OS touch raw fields');
        cases.order = rows.slice(0, mc._ccprivate$_length).map(row => [row.type, row.mouseEvent.x, row.mouseEvent.y, row.mouseEvent.windowId]);
        pump('viewPackets');
        ingress('projectedMove', false, 2, 83, 89); ingress('projectedTouchEnd', true, 2, 97, 101); pump('projectedPackets');
        const originalMove = jsb.onMouseMove, originalDown = jsb.onMouseDown; let shared;
        jsb.onMouseDown = function selectedRawCallback(raw) { shared = raw; };
        ingress('selectedRaw', false, 0, 103, 107); check(shared.x === 103 && !mc._ccprivate$_length, 'selected raw callback');
        jsb.onMouseDown = originalDown;
        ingress('retainedRaw', false, 2, 109, 113); check(shared.x === 109 && shared.y === 113 && shared.xDelta === 2, 'retained shared raw object'); pump('retainedPacket');
        const entryDescriptor = Object.getOwnPropertyDescriptor(jsb, 'onMouseMove'), trace = [];
        Object.defineProperty(jsb, 'onMouseMove', { configurable: true, get() { trace.push('entry:' + shared.x); return originalMove; } });
        ingress('entryGetter', false, 2, 127, 131); Object.defineProperty(jsb, 'onMouseMove', entryDescriptor);
        check(trace.join() === 'entry:127', 'entry getter after raw object update'); pump('entryPacket');
        const sourceDescriptor = Object.getOwnPropertyDescriptor(mouse, '_ccprivate$_cache');
        Object.defineProperty(mouse, '_ccprivate$_cache', { configurable: true, get() { trace.push('cache:' + shared.x); return mc; } });
        ingress('cacheGetter', false, 2, 137, 139); Object.defineProperty(mouse, '_ccprivate$_cache', sourceDescriptor);
        check(trace.join() === 'entry:127,cache:137', 'source cache getter once'); pump('cachePacket');
        const pushDescriptor = Object.getOwnPropertyDescriptor(mc, 'push'), push = mc.push;
        Object.defineProperty(mc, 'push', { configurable: true, get() { trace.push('push:' + shared.x); return push; } });
        ingress('pushGetter', false, 2, 149, 151); if (pushDescriptor) Object.defineProperty(mc, 'push', pushDescriptor); else delete mc.push;
        check(trace.join() === 'entry:127,cache:137,push:149', 'push getter once'); pump('pushPacket');
        const extension = Symbol('raw extension'); shared[extension] = 157;
        ingress('rawSymbol', false, 2, 163, 167); check(rows[0].mouseEvent[extension] === 157, 'raw Symbol copy');
        delete shared[extension]; delete rows[0].mouseEvent[extension]; pump('symbolPacket');
        let read = 0;
        Object.defineProperty(shared, 'extension', { enumerable: true, configurable: true, get() { ++read; return shared.x; } });
        ingress('rawGetter', false, 2, 173, 179); check(read === 1 && rows[0].mouseEvent.extension === 173, 'raw getter copy once');
        delete shared.extension; delete rows[0].mouseEvent.extension; pump('rawGetterPacket');
        const rawX = Object.getOwnPropertyDescriptor(shared, 'x'); let storedX = shared.x;
        Object.defineProperty(shared, 'x', { configurable: true, enumerable: true,
            set(value) { trace.push('raw-set:' + value); storedX = value; }, get() { trace.push('raw-get'); return storedX; } });
        ingress('rawSetter', false, 2, 181, 191);
        check(trace.slice(-2).join() === 'raw-set:181,raw-get' && rows[0].mouseEvent.x === 181, 'retained raw accessor writes and copy order');
        Object.defineProperty(shared, 'x', rawX); pump('rawSetterPacket');
        Object.defineProperty(shared, 'x', { ...rawX, writable: false });
        ingress('rawReadonly', false, 2, 193, 197); check(shared.x === rawX.value && rows[0].mouseEvent.x === rawX.value, 'readonly raw field preserves previous value');
        Object.defineProperty(shared, 'x', rawX); pump('rawReadonlyPacket');
        const assign = Object.assign; let assignments = 0;
        Object.assign = function selectedAssign(target, source) { ++assignments; return assign(target, source); };
        try { ingress('assignOverride', false, 2, 223, 227); } finally { Object.assign = assign; }
        check(assignments === 1, 'Object.assign override must be selected once'); pump('assignPacket');
        const previousTouches = tc._ccprivate$_events, pages = [];
        tc._ccprivate$_events = [];
        Object.defineProperty(Object.prototype, 'pageY', { configurable: true, set(value) { pages.push(value); } });
        try { ingress('touchPrototype', true, 0, 239, 241); } finally { delete Object.prototype.pageY; }
        check(pages.join() === '241', 'fresh touch destination must preserve inherited setter'); pump('touchPrototypePacket');
        tc._ccprivate$_events = previousTouches; cases.copyOverrides = { assignments, pages };
        cases.overrides = { trace, read, shared: [shared.x, shared.y, shared.button, shared.xDelta, shared.yDelta] };
        ingress('afterOverrides', false, 1, 199, 211); pump('afterOverridePacket');
        const originalStart = jsb.onTouchStart; let sharedTouches;
        jsb.onTouchStart = function selectedRawTouch(raw, window) { check(window === 1, 'raw touch window'); sharedTouches = raw; };
        ingress('selectedTouchRaw', true, 0, 223, 227); const sharedContact = sharedTouches[0]; jsb.onTouchStart = originalStart;
        ingress('retainedTouchRaw', true, 1, 229, 233);
        check(sharedTouches[0] === sharedContact && sharedContact.clientX === 229 && sharedContact.pageY === 233, 'retained raw touch array/pool'); pump('retainedTouchPacket');
        cases.touchRaw = [sharedTouches.length, sharedContact.identifier, sharedContact.clientX, sharedContact.pageY];
        ingress('cancelStart', true, 0, 193, 197); ingress('cancel', true, 3, 199, 211); pump('cancelPackets');
        if (native) for (const name of ['coldDown', 'coldMove', 'coldWheel', 'coldUp', 'coldEnter', 'coldLeave', 'coldTouchStart', 'coldTouchMove', 'coldTouchEnd', 'coldPackets', 'reentrantProducer', 'reentrantPacket', 'viewDown', 'viewWheel', 'viewTouchStart', 'viewPackets', 'projectedPackets', 'retainedPacket', 'entryPacket', 'cachePacket', 'pushPacket', 'symbolPacket', 'rawGetterPacket', 'afterOverridePacket', 'cancelPackets']) check(counts[name] === 0, name + ':' + counts[name]);
        console.log('POINTER_INGRESS ' + JSON.stringify({ native, counts, cases, observations }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
