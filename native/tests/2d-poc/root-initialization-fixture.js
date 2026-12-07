function installRootInitializationObserver(override) {
    const original = jsb.Node._installNativeShell, state = globalThis.__rootInitialization = { observations: [], reads: 0, probed: false };
    if (original?.length !== 5) return;
    const wrapped = function (...args) {
        const setup = args[1]?.rootAssetView;
        if (args[1]?.directorScheduler?.initialization) state.devices = args[1].directorScheduler.initialization.devices;
        const internal = override && setup?.legacy?.internal, pool = internal && Object.getOwnPropertyDescriptor(internal, 'DataPoolManager');
        if (internal) Object.defineProperty(internal, 'DataPoolManager', { configurable: true, get() { ++state.reads; throw Error('Eager data pool getter'); } });
        const reads = state.reads; let result;
        try { result = Reflect.apply(original, this, args); state.probed ||= state.reads !== reads; }
        finally { if (internal) { if (pool) Object.defineProperty(internal, 'DataPoolManager', pool); else delete internal.DataPoolManager; } }
        if (setup) {
            state.runtime = { pipeline: setup.pipeline, devices: setup.devices };
            for (const [name, role] of [['_ctor', 'actualRootCtor'], ['initialize', 'actualRootInitialize']]) {
                const method = setup.prototype[name];
                setup.prototype[name] = new Proxy(method, { apply(target, receiver, values) {
                    const driver = { invoke() { this.value = Reflect.apply(target, receiver, values); } };
                    const restorations = [];
                    // Limit prototype overrides to this synchronous scope:
                    // other engine modules may assign inherited event methods.
                    if (override && setup.pipeline) {
                        const entries = name === '_ctor'
                            ? [[setup.prototype, '_registerListeners'], [Object.getPrototypeOf(setup.pipeline.prototype), 'on'], [Object.getPrototypeOf(setup.pipeline.prototype), 'once']]
                            : [[setup.settingsPrototype, 'querySettings'], [setup.devicePrototype, 'swapchain']];
                        for (const [prototype, member] of entries) {
                            const descriptor = Object.getOwnPropertyDescriptor(prototype, member);
                            Object.defineProperty(prototype, member, { configurable: true, get() {
                                ++state.reads; if (this === prototype) throw Error('Eager startup getter');
                                return descriptor.get ? Reflect.apply(descriptor.get, this, []) : descriptor.value;
                            } });
                            restorations.push(() => Object.defineProperty(prototype, member, descriptor));
                        }
                    }
                    try {
                        state.observations.push(role);
                        if (!runNativePointerCallback(driver, 'invoke', [], driver)) throw Error('Root startup observation failed');
                        if (driver.value !== undefined) throw Error('Root startup result');
                        return driver.value;
                    } finally {
                        setup.prototype[name] = method;
                        for (const restore of restorations) restore();
                    }
                } });
            }
        }
        return result;
    };
    Object.defineProperty(wrapped, 'length', { value: original.length }); jsb.Node._installNativeShell = wrapped;
}
function installRootInitializationFixture(cc, mode, override) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Root initialization'), unloaded, launched);
        setTimeout(() => { try { run(); } catch (error) { console.error('ROOT_INITIALIZATION_FAILED ' + error.stack); cc.game.end(); } }, 250); return true;
    };
    function run() {
        const check = (value, message) => { if (!value) throw Error(message); }, equal = (value, expected, message) => check(JSON.stringify(value) === JSON.stringify(expected), message);
        const state = globalThis.__rootInitialization, proto = cc.Root.prototype, source = value => Function.prototype.toString.call(value).includes('[native code]');
        const generated = !source(proto._ctor) && typeof proto._configurePools === 'function';
        if (generated) {
            check(source(proto._configurePools) && source(proto._registerListeners) && source(proto._initialize) &&
                !source(proto.initialize) && !source(proto.createModel) && !Object.hasOwn(director.root, '_modelPools'),
            'generated Root registration with untouched thin-shell methods');
        }
        const cases = { native: generated || source(proto._ctor), initNative: generated || source(proto.initialize), settingsNative: source(cc.settings.querySettings) };
        for (const value of Object.values(cases)) check(value === (mode === 'ON'), 'selected implementations');
        check(!state.probed, 'no metadata getter probes'); if (override && state.runtime?.pipeline) check(state.reads === 5, 'actual startup getter count');
        const observations = state.observations.slice(), weak = [], driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { driver.action = action; observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const makeRoot = () => ({ _registerListeners() { check(arguments.length === 0, 'listener registration arity'); } });
        const device = Symbol('device'), receiver = makeRoot();
        check(call('rootCtor', () => proto._ctor.call(receiver, device)) === undefined, 'Root ctor ignored return');
        check(receiver._device === device && receiver._modelPools instanceof Map && receiver._lightPools instanceof Map && receiver._modelPools !== receiver._lightPools && receiver._batcher === null, 'complete independent fields');
        const pipeline = receiver._pipelineEvent, pipelineProto = Object.getPrototypeOf(pipeline), parentProto = Object.getPrototypeOf(pipelineProto), type = pipeline.constructor;
        check(type === director.root.pipelineEvent.constructor && pipeline.eventTargetOn === parentProto.on && pipeline.eventTargetOnce === parentProto.once, 'pipeline identity and eager super methods');
        const descriptors = Object.getOwnPropertyDescriptors(proto), raw = Symbol('raw view');
        equal(call('rootViews', () => [descriptors.dataPoolManager.get.call({ _dataPoolMgr: raw }) === raw, descriptors.pipelineEvent.get.call({ _pipelineEvent: raw }) === raw]), [true, true], 'borrowed views');
        const order = [], internal = globalThis.cc.internal, oldPool = Object.getOwnPropertyDescriptor(internal, 'DataPoolManager'), oldMap = Object.getOwnPropertyDescriptor(globalThis, 'Map');
        let reads = 0, registered = 0;
        const poolValue = { pool: true }, fields = {}, observed = { get _registerListeners() { order.push('listeners-get'); return function () { check(this === observed && arguments.length === 0, 'actual listeners receiver'); ++registered; order.push('listeners'); return raw; }; } };
        for (const field of ['_device', '_dataPoolMgr', '_modelPools', '_lightPools', '_batcher', '_pipelineEvent']) Object.defineProperty(observed, field, { configurable: true, get() { return fields[field]; }, set(value) { order.push(field); fields[field] = value; } });
        try {
            Object.defineProperty(internal, 'DataPoolManager', { configurable: true, get() { order.push('pool-get'); if (++reads === 1) return true; return function (value) { check(value === device && arguments.length === 1 && new.target, 'actual data pool construction'); order.push('pool-new'); return poolValue; }; } });
            Object.defineProperty(globalThis, 'Map', { configurable: true, get() { order.push('Map'); return oldMap.value; } });
            call('rootCtorOrder', () => proto._ctor.call(observed, device));
            check(fields._dataPoolMgr === poolValue && registered === 1, 'constructed pool assigned');
            equal(order.splice(0), ['_device', 'pool-get', 'pool-get', 'pool-new', '_dataPoolMgr', 'Map', '_modelPools', 'Map', '_lightPools', '_batcher', '_pipelineEvent', 'listeners-get', 'listeners'], 'ctor evaluation order');
            Object.defineProperty(internal, 'DataPoolManager', { configurable: true, value: 0 });
            const falsy = makeRoot(); call('rootCtorFalsyPool', () => proto._ctor.call(falsy, device)); check(falsy._dataPoolMgr === 0, 'raw falsy pool value');
            const broken = { set _modelPools(value) { throw raw; } };
            const failed = attempt('rootCtorPartialFailure', () => proto._ctor.call(broken, device));
            check(failed.threw && failed.error === raw && broken._device === device && broken._dataPoolMgr === 0 && !Object.hasOwn(broken, '_lightPools'), 'ctor partial writes and original error');
            const superType = Object.getPrototypeOf(type), replacement = {};
            try {
                const customSuper = function () { check(arguments.length === 0 && new.target === type, 'pipeline actual super/newTarget'); return replacement; };
                if (mode === 'ON') weak.push(new WeakRef(customSuper));
                Object.setPrototypeOf(type, customSuper);
                const custom = makeRoot(); call('rootPipelineSuper', () => proto._ctor.call(custom, device));
                check(custom._pipelineEvent === replacement && replacement.eventTargetOn === parentProto.on && replacement.eventTargetOnce === parentProto.once, 'replacement object and lexical super methods');
            } finally { Object.setPrototypeOf(type, superType); }
            call('rootPipelineResetSuper', () => proto._ctor.call(makeRoot(), device));
            const alias = Object.getOwnPropertyDescriptor(pipelineProto, 'eventTargetOn'), firstBase = Object.create(parentProto), secondBase = Object.create(parentProto);
            const lexicalOrder = [];
            Object.defineProperty(firstBase, 'on', { get() { lexicalOrder.push('on'); return raw; } });
            Object.defineProperty(secondBase, 'once', { get() { lexicalOrder.push('once'); return device; } });
            try {
                Object.setPrototypeOf(pipelineProto, firstBase);
                Object.defineProperty(pipelineProto, 'eventTargetOn', { configurable: true, set(value) {
                    lexicalOrder.push('set'); check(value === raw, 'first lexical super value');
                    Object.defineProperty(this, 'eventTargetOn', { configurable: true, writable: true, value });
                    Object.setPrototypeOf(pipelineProto, secondBase);
                } });
                const changed = makeRoot(); call('rootPipelineLexicalSuper', () => proto._ctor.call(changed, device));
                check(changed._pipelineEvent.eventTargetOnce === device, 'super.once must reread the mutated home prototype');
                equal(lexicalOrder, ['on', 'set', 'once'], 'lexical super lookup after setter');
            } finally {
                Object.setPrototypeOf(pipelineProto, parentProto);
                if (alias) Object.defineProperty(pipelineProto, 'eventTargetOn', alias); else delete pipelineProto.eventTargetOn;
            }
        } finally { Object.defineProperty(globalThis, 'Map', oldMap); if (oldPool) Object.defineProperty(internal, 'DataPoolManager', oldPool); else delete internal.DataPoolManager; }
        const callback = function (value) { check(this === pipeline && value === raw, 'pipeline callback receiver/argument'); ++registered; };
        call('pipelineOn', () => pipeline.on('root-event', callback, pipeline));
        call('pipelineEmit', () => pipeline.emit('root-event', raw)); check(registered === 2, 'pipeline event delivered once');
        call('pipelineOff', () => pipeline.off('root-event', callback, pipeline));
        call('pipelineOnce', () => pipeline.once('root-event', callback, pipeline));
        call('pipelineEmitOnce', () => { pipeline.emit('root-event', raw); pipeline.emit('root-event', raw); }); check(registered === 3, 'pipeline once');
        const forward = { get eventTargetOn() { order.push('on'); return function (...args) { check(this === forward && args.length === 4 && args[0] === raw && args[1] === callback && args[2] === undefined && args[3] === undefined, 'on forwarding contract'); return raw; }; }, eventTargetOnce(...args) { check(this === forward && args.length === 3, 'once forwarding contract'); return raw; } };
        check(call('pipelineBorrowedOn', () => pipelineProto.on.call(forward, raw, callback)) === raw && call('pipelineBorrowedOnce', () => pipelineProto.once.call(forward, raw, callback)) === raw, 'raw listener results'); order.length = 0;
        const query = cc.settings.querySettings, symbol = Symbol('category'), key = Symbol('name');
        check(call('settingsOverrideUndefined', () => query.call({ _override: { [symbol]: { [key]: undefined } }, get _settings() { throw Error('unreachable fallback'); } }, symbol, key)) === undefined, 'undefined override blocks fallback');
        check(call('settingsInherited', () => query.call({ _override: {}, _settings: Object.create({ category: Object.create({ name: raw }) }) }, 'category', 'name')) === raw, 'inherited category/name');
        check(call('settingsNull', () => query.call({ _override: { category: null }, _settings: {} }, 'category', 'name')) === null, 'null fallback');
        const category = { [Symbol.toPrimitive](hint) { order.push('key:' + hint); return 'category'; } }, map = new Proxy({ category: { name: raw } }, { has(target, property) { order.push('has:' + property); return Reflect.has(target, property); }, get(target, property) { order.push('get:' + property); return Reflect.get(target, property); } });
        const settingsReceiver = { get _override() { order.push('override'); return map; }, get _settings() { throw Error('unreachable'); } };
        check(call('settingsReadOrder', () => query.call(settingsReceiver, category, 'name')) === raw, 'query raw value'); equal(order.splice(0), ['override', 'key:string', 'has:category', 'override', 'key:string', 'get:category'], 'query coercion and repeated field reads');
        const failedSettings = attempt('settingsHasFailure', () => query.call({ _override: new Proxy({}, { has() { throw raw; } }) }, 'x', 'y')); check(failedSettings.threw && failedSettings.error === raw, 'query raw has exception');
        const primitive = attempt('settingsPrimitiveCategory', () => query.call({ _override: { x: 'truthy' } }, 'x', 'y')); check(primitive.threw && primitive.error instanceof TypeError, 'in requires object');
        const devices = state.runtime?.devices || state.devices || cc.gfx.deviceManager, deviceProto = Object.getPrototypeOf(devices), deviceDescriptors = Object.getOwnPropertyDescriptors(deviceProto);
        check(call('deviceViews', () => deviceDescriptors.gfxDevice.get.call({ _gfxDevice: raw })) === raw && call('swapchainView', () => deviceDescriptors.swapchain.get.call({ _swapchain: raw })) === raw, 'borrowed device views');
        const settings = cc.settings, previousOverride = settings._override, previousSettings = settings._settings, layouts = {}, supplied = [];
        const initializing = { get _initialize() { order.push('initialize-get'); return function (value) { check(this === initializing && arguments.length === 1 && value === devices.swapchain, 'native initialize receiver/swapchain'); order.push('initialize'); return raw; }; }, get _dataPoolMgr() { order.push('pool'); return { get jointTexturePool() { order.push('texture'); return { registerCustomTextureLayouts(value) { check(arguments.length === 1, 'layout registration arity'); supplied.push(value); order.push('register'); return raw; } }; } }; } };
        try {
            settings._override = { animation: { customJointTextureLayouts: layouts } }; settings._settings = {};
            check(call('rootInitialize', () => proto.initialize.call(initializing, raw)) === undefined && supplied[0] === layouts, 'Root init ignores input/results and forwards raw layouts');
            equal(order.splice(0), ['initialize-get', 'initialize', 'pool', 'texture', 'register'], 'initialize call order');
            settings._override.animation.customJointTextureLayouts = 0;
            call('rootInitializeFallback', () => proto.initialize.call(initializing)); call('rootInitializeFreshFallback', () => proto.initialize.call(initializing));
            check(Array.isArray(supplied[1]) && supplied[1].length === 0 && Array.isArray(supplied[2]) && supplied[1] !== supplied[2], 'fresh falsy-layout fallback'); order.length = 0;
            call('rootInitializeNullPool', () => proto.initialize.call({ _initialize() {}, _dataPoolMgr: null }));
            const failed = attempt('rootInitializeFalsyPool', () => proto.initialize.call({ _initialize() {}, _dataPoolMgr: 0 })); check(failed.threw && failed.error instanceof TypeError, 'optional chain only skips nullish pool');
            const broken = attempt('rootInitializeFailure', () => proto.initialize.call({ _initialize() { throw raw; }, get _dataPoolMgr() { throw Error('unreachable'); } })); check(broken.threw && broken.error === raw, 'raw initialization exception');
        } finally { settings._override = previousOverride; settings._settings = previousSettings; }
        // A self-referencing pipeline event cycle must not become a global root.
        const cycle = makeRoot(); proto._ctor.call(cycle, device); const target = cycle._pipelineEvent;
        target.on('cycle', function () { return target; }, target); if (mode !== 'ON') target.removeAll('cycle'); weak.push(new WeakRef(target));
        driver.action = driver.result = null; cases.behavior = true;
        finish({ mode, override, cases, observations, getterCalls: state.reads, actualStartupObserved: state.observations.length === 2 }, weak);
    }
    function finish(result, weak) {
        setTimeout(async () => {
            try {
                for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
                if (weak.some(value => value.deref())) throw Error('pipeline event cycle retained'); result.collected = true;
                const marker = jsb.fileUtils.getWritablePath() + 'root-initialization-restarted', restarted = jsb.fileUtils.isFileExist(marker), id = restarted ? 1 : 0;
                jsb.fileUtils.writeStringToFile(JSON.stringify(result), marker + '.' + id + '.json'); console.log('ROOT_INITIALIZATION ' + JSON.stringify({ id }));
                if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
            } catch (error) { console.error('ROOT_INITIALIZATION_FAILED ' + error.stack); cc.game.end(); }
        }, 0);
    }
}
