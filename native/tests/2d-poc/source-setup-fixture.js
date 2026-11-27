function installSourceSetupObserver(mode) {
    const state = globalThis.__sourceSetupObservation = { arity: 0, probes: [0, 0], calls: 0, observations: [] };
    const original = jsb.Director?._installPointerSources;
    if (typeof original !== 'function') return;
    const wrapped = function (...args) {
        if (args.length === 2 && (typeof args[1] === 'boolean' || args[1] === 'screen' || args[1] === 'screen-facade' || args[1] === 'view' || args[1] === 'eventify' || args[1] === 'callbacks-invoker')) return Reflect.apply(original, this, args);
        ++state.calls; state.arity = args.length;
        const input = args.length === 3 ? args[0] : args[0].input;
        const caches = [input._mouseInput._ccprivate$_cache, input._touchInput._ccprivate$_cache];
        state.caches = caches;
        // Seed real old-format elements before the handoff, outside its probe.
        caches[0].push('mouse-move', { x: 7, y: 11, button: 0, windowId: 1 });
        caches[1].push('touch-move', [{ identifier: 83, clientX: 13, clientY: 17 }], 1);
        state.seeds = caches.map(cache => cache._ccprivate$_events[0]);
        state.payloads = [state.seeds[0].mouseEvent, state.seeds[1].changedTouches];
        state.customPrototype = { constructor: new Proxy(function MouseEventElement() {}, {}) };
        state.custom = Object.assign(Object.create(state.customPrototype), { type: null, mouseEvent: {} });
        state.dictionary = Object.assign(Object.create(null), { type: null, mouseEvent: {} });
        caches[0]._ccprivate$_events.push(state.custom, state.dictionary);
        caches.forEach((cache, index) => {
            const push = cache.push;
            cache.push = function (...values) { ++state.probes[index]; return Reflect.apply(push, this, values); };
        });
        let result; const driver = { invoke() { result = Reflect.apply(original, jsb.Director, args); } };
        state.observations.push('bootstrap');
        if (!runNativePointerCallback(driver, 'invoke', [], driver)) throw Error('native source setup failed');
        if (args.length === 3 && result !== true) throw Error('native setup result');
        caches.forEach(cache => cache.clear());
        return result;
    };
    Object.defineProperty(wrapped, 'length', { value: original.length });
    jsb.Director._installPointerSources = wrapped;
}
function installSourceSetupFixture(cc, mode) {
    const { director, input } = cc, migrated = mode === 'ON', restart = ['ON', 'OLD'].includes(mode);
    const check = (ok, why) => { if (!ok) throw Error(why); };
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Source setup'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('SOURCE_SETUP_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause(); const marker = jsb.fileUtils.getWritablePath() + 'source-setup-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const state = globalThis.__sourceSetupObservation, native = mode !== 'OFF';
        check(state.calls === Number(native) && state.arity === (migrated ? 3 : native ? 2 : 0), 'handoff protocol');
        const hidden = !('_installPointerSources' in jsb.Director) && !('_installPointerCaches' in jsb.Director);
        check(hidden === (migrated || !native), 'private entry points');
        check(state.probes.every(count => count === (native && !migrated ? 1 : 0)), 'bootstrap must not probe old cache push');
        const cases = {}, migration = { hidden, arity: state.arity, probes: state.probes, calls: state.calls };
        if (native) {
            check(state.seeds[0] === state.caches[0]._ccprivate$_events[0] && state.seeds[1] === state.caches[1]._ccprivate$_events[0], 'queued element identity');
            check(state.seeds[0].mouseEvent === state.payloads[0] && state.seeds[1].changedTouches === state.payloads[1], 'queued payload identity');
            check(Object.getPrototypeOf(state.custom) === state.customPrototype && Object.getPrototypeOf(state.dictionary) === null, 'custom prototype preservation');
            migration.privateConstructors = state.caches.every(cache => cache.constructor === Object) && state.seeds.every(row => row.constructor === Object);
            check(migration.privateConstructors === migrated, 'private cache/element constructors');
            cases.seedIdentity = true; cases.customPrototype = true;
        }
        const calls = []; const listener = event => calls.push({ type: event.type, x: event.getLocationX(), window: event.windowId });
        input._mouseInput._ccprivate$_cache.clear(); input._touchInput._ccprivate$_cache.clear();
        input.on('mouse-move', listener);
        jsb.onMouseMove({ x: 23, y: 29, xDelta: 2, yDelta: 3, button: 0, windowId: 1 });
        if (native) check(runNativeInputFrame(), 'native input delivery'); else input._frameDispatchEvents();
        input.off('mouse-move', listener);
        check(calls.length === 1 && calls[0].type === 'mouse-move' && calls[0].x === 23 * (jsb.device.getDevicePixelRatio() || 1) && calls[0].window === 1, 'source delivery after setup'); cases.calls = calls;
        check(!('NativePointerSetup' in cc) && !('NativePointerSetup' in jsb), 'implementation type exported'); cases.publicSurface = true;
        const id = restarted ? 1 : 0;
        check(jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, cases, migration, observations: state.observations }), marker + '.' + id + '.json'), 'setup result file'); console.log('SOURCE_SETUP ' + JSON.stringify({ id }));
        if (restart && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
