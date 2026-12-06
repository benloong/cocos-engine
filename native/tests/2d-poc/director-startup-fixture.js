function installDirectorStartupObserver(override, unknownCanvas, widthOverride) {
    const original = jsb.Node._installNativeShell, state = globalThis.__directorStartup = { observations: [], reads: 0, canvasReads: 0, toStringReads: 0, probed: false };
    const canvasProto = globalThis.HTMLCanvasElement.prototype;
    // A player override installed before engine module evaluation must survive.
    if (override || widthOverride) for (const name of (widthOverride ? ['width'] : ['width', 'height'])) {
        const descriptor = Object.getOwnPropertyDescriptor(canvasProto, name), getter = function () { ++state.canvasReads; return this['_' + name]; };
        Object.defineProperty(canvasProto, name, { ...descriptor, get: getter });
        if (widthOverride) state.widthGetter = getter;
    }
    if (original?.length !== 5) return;
    const wrapped = function (...args) {
        const metadata = args[1], widget = metadata?.widgetBootstrap, root = metadata?.rootAssetView;
        const startupWidget = widget && !state.manager && !state.startupDone;
        const startupRoot = root && root.prototype === jsb.Root.prototype;
        const restores = [];
        if (startupWidget) {
            state.manager = widget.manager;
            if (override) {
                const descriptor = Object.getOwnPropertyDescriptor(widget.manager, 'init');
                Object.defineProperty(widget.manager, 'init', { configurable: true, get() { ++state.reads; throw Error('Eager widget init getter'); } });
                restores.push(() => Object.defineProperty(widget.manager, 'init', descriptor));
            }
        }
        if (metadata?.dynamicAtlasStartup) state.atlas = { prototype: metadata.dynamicAtlasStartup.prototype, macro: metadata.dynamicAtlasStartup.macro };
        if (startupRoot) {
            state.canvasSetters = ['width', 'height'].map(name => Object.getOwnPropertyDescriptor(canvasProto, name).set);
            if (!override) for (const name of ['width', 'height']) {
                const getter = Object.getOwnPropertyDescriptor(canvasProto, name).get;
                Object.defineProperty(getter, 'toString', { configurable: true, get() { ++state.toStringReads; throw Error('User toString during canvas recognition'); } });
                restores.push(() => delete getter.toString);
            }
        }
        const reads = state.reads + state.canvasReads + state.toStringReads; let result;
        try { result = Reflect.apply(original, this, args); state.probed ||= state.reads + state.canvasReads + state.toStringReads !== reads; }
        finally { for (const restore of restores) restore(); }
        if (startupWidget) state.listener = result?.listener;
        const director = metadata?.directorScheduler;
        if (director) observe(director.prototype, 'init', 'actualDirectorInit');
        if (startupRoot) observe(root.prototype, 'setRenderPipeline', 'actualSetRenderPipeline');
        return result;
    };
    function observe(prototype, name, role) {
        const method = prototype[name];
        prototype[name] = new Proxy(method, { apply(target, receiver, values) {
            const restores = [];
            if (override && role === 'actualDirectorInit' && state.manager) {
                const descriptor = Object.getOwnPropertyDescriptor(state.manager, 'init');
                Object.defineProperty(state.manager, 'init', { configurable: true, get() { ++state.reads; return descriptor.value; } });
                restores.push(() => Object.defineProperty(state.manager, 'init', descriptor));
                const cleanup = Object.getOwnPropertyDescriptor(state.atlas.macro, 'CLEANUP_IMAGE_CACHE');
                Object.defineProperty(state.atlas.macro, 'CLEANUP_IMAGE_CACHE', { configurable: true, get() { ++state.reads; return cleanup.value; } });
                restores.push(() => Object.defineProperty(state.atlas.macro, 'CLEANUP_IMAGE_CACHE', cleanup));
            }
            const driver = { invoke() { this.value = Reflect.apply(target, receiver, values); } };
            try {
                state.observations.push(role);
                if (!runNativePointerCallback(driver, 'invoke', [], driver)) throw Error('Actual startup observation failed');
                return driver.value;
            } finally { prototype[name] = method; if (role === 'actualDirectorInit') state.startupDone = true; for (const restore of restores) restore(); }
        } });
    }
    Object.defineProperty(wrapped, 'length', { value: original.length }); jsb.Node._installNativeShell = wrapped;
}
function installDirectorStartupFixture(cc, mode, override, unknownCanvas, widthOverride) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Director startup'), unloaded, launched);
        setTimeout(() => { try { run(); } catch (error) { console.error('DIRECTOR_STARTUP_FAILED ' + error.stack); cc.game.end(); } }, 250); return true;
    };
    function run() {
        const check = (value, message) => { if (!value) throw Error(message); }, equal = (value, expected, message) => check(JSON.stringify(value) === JSON.stringify(expected), message);
        const state = globalThis.__directorStartup, source = value => Function.prototype.toString.call(value).includes('[native code]');
        const native = mode === 'ON', atlas = cc.DynamicAtlasManager.instance, atlasProto = Object.getPrototypeOf(atlas), canvasProto = globalThis.HTMLCanvasElement.prototype;
        const cases = { native: source(atlasProto.init), setterNative: source(Object.getOwnPropertyDescriptor(atlasProto, 'enabled').set), canvasNative: ['width', 'height'].every(name => source(Object.getOwnPropertyDescriptor(canvasProto, name).get)) };
        check(cases.native === native && cases.setterNative === native && cases.canvasNative === (native && !override && !unknownCanvas && !widthOverride), 'selected startup implementations');
        if (widthOverride) {
            cases.widthOverridePreserved = Object.getOwnPropertyDescriptor(canvasProto, 'width').get === state.widthGetter;
            cases.heightNative = source(Object.getOwnPropertyDescriptor(canvasProto, 'height').get);
            check(cases.widthOverridePreserved && cases.heightNative, 'independent Canvas getter selection');
        }
        check(!state.probed && state.toStringReads === 0, 'no eager metadata reads or user toString');
        const observed = mode === 'ON' || mode === 'BEFORE' || mode === 'OLD';
        equal(state.observations, observed ? ['actualDirectorInit', 'actualSetRenderPipeline'] : [], 'actual startup order');
        if (override && state.atlas) check(state.reads === 2 && state.canvasReads >= 2, 'actual startup getters and preserved player canvas overrides');
        const observations = state.observations.slice(), weak = [], driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { driver.action = action; observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const sentinel = Symbol('startup failure'), order = [];
        const enabled = Object.getOwnPropertyDescriptor(atlasProto, 'enabled');
        check(call('atlasEnabledGet', () => enabled.get.call({ _enabled: sentinel })) === sentinel, 'raw enabled query');
        check(call('atlasEnabledSet', () => enabled.set.call(null, { [Symbol.toPrimitive]() { throw Error('no setter coercion'); } })) === undefined, 'native setter is empty before receiver/coercion');
        const receiver = { set enabled(value) { check(value === !cc.macro.CLEANUP_IMAGE_CACHE, 'actual cleanup flag'); order.push(value); } };
        check(call('atlasInit', () => atlasProto.init.call(receiver)) === undefined && order.length === 1, 'init actual setter once');
        const failed = attempt('atlasInitSetterFailure', () => atlasProto.init.call({ set enabled(value) { throw sentinel; } })); check(failed.threw && failed.error === sentinel, 'raw setter failure');
        const originalFlag = Object.getOwnPropertyDescriptor(cc.macro, 'CLEANUP_IMAGE_CACHE');
        try {
            Object.defineProperty(cc.macro, 'CLEANUP_IMAGE_CACHE', { configurable: true, get() { throw sentinel; } });
            const broken = attempt('atlasInitFlagFailure', () => atlasProto.init.call(receiver)); check(broken.threw && broken.error === sentinel, 'raw flag getter failure');
        } finally { Object.defineProperty(cc.macro, 'CLEANUP_IMAGE_CACHE', originalFlag); }
        const raw = { _width: sentinel, _height: sentinel };
        for (const name of ['width', 'height']) {
            const descriptor = Object.getOwnPropertyDescriptor(canvasProto, name);
            check(call('canvas-' + name, () => descriptor.get.call(raw)) === sentinel, 'canvas raw borrowed query');
            if (state.canvasSetters) check(descriptor.set === state.canvasSetters[name === 'width' ? 0 : 1], 'canvas setter identity unchanged');
        }
        let canvasTypeReads = 0;
        const userCanvas = new Proxy(function () {}, { get(target, property, receiver) { if (property === 'prototype') { ++canvasTypeReads; throw sentinel; } return Reflect.get(target, property, receiver); } });
        call('canvasUnknownType', () => {
            if (jsb.Node._installNativeShell?.length === 5) jsb.Node._installNativeShell(undefined, { rootAssetView: { prototype: {}, descriptors: {}, canvasType: userCanvas } });
        });
        check(canvasTypeReads === 0, 'unknown player type does not probe its prototype');
        const target = { get init() { order.push('get'); return function () { check(this === target && arguments.length === 0, 'widget init receiver/arity'); order.push('init'); return sentinel; }; } };
        const packet = jsb.Node._installNativeShell?.length === 5 ? jsb.Node._installNativeShell(undefined, { widgetBootstrap: { manager: target } }) : undefined;
        const listener = packet?.listener || (() => { target.init(); });
        cases.callbackNative = source(listener); check(cases.callbackNative === (native || mode === 'OLD'), 'private callback capability is independent of bundle selection');
        order.length = 0; check(call('widgetInitCallback', () => listener.call({}, 'ignored', sentinel)) === undefined, 'widget result ignored'); equal(order.splice(0), ['get', 'init'], 'widget actual getter and order');
        const cannotConstruct = attempt('widgetCallbackConstruct', () => Reflect.construct(listener, [])); check(cannotConstruct.threw && cannotConstruct.error instanceof TypeError, 'arrow callback cannot construct');
        Object.defineProperty(target, 'init', { configurable: true, get() { throw sentinel; } });
        const failedWidget = attempt('widgetInitFailure', () => listener()); check(failedWidget.threw && failedWidget.error === sentinel, 'raw widget getter failure');
        check(listener.length === 0, 'callback length'); weak.push(new WeakRef(target), new WeakRef(listener));
        driver.action = driver.result = null; cases.behavior = true;
        finish({ mode, override, unknownCanvas, cases, observations, startupGetterReads: state.reads, playerCanvasOverridePreserved: override, toStringReads: state.toStringReads }, weak);
    }
    function finish(result, weak) {
        setTimeout(async () => {
            try {
                for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
                const retained = weak.flatMap((value, index) => value.deref() ? [index] : []);
                if (retained.length) throw Error('private widget callback retained indexes=' + retained.join()); result.collected = true;
                const marker = jsb.fileUtils.getWritablePath() + 'director-startup-restarted', restarted = jsb.fileUtils.isFileExist(marker), id = restarted ? 1 : 0;
                jsb.fileUtils.writeStringToFile(JSON.stringify(result), marker + '.' + id + '.json'); console.log('DIRECTOR_STARTUP ' + JSON.stringify({ id }));
                if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
            } catch (error) { console.error('DIRECTOR_STARTUP_FAILED ' + error.stack); cc.game.end(); }
        }, 0);
    }
}
