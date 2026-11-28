function installNativeBootstrapObserver(override) {
    const original = jsb.Node._installNativeShell, state = globalThis.__nativeBootstrap = {
        roles: [], native: {}, created: {}, initial: {}, randomGets: 0, methodGets: 0, probed: false, override,
    };
    if (original?.length !== 5) return;
    const nativeSource = value => Function.prototype.toString.call(value).includes('[native code]');
    function observe(role, target, receiver, args, newTarget) {
        state.roles.push(role);
        const driver = { invoke() { this.value = newTarget ? Reflect.construct(target, args, newTarget) : Reflect.apply(target, receiver, args); } };
        const random = Object.getOwnPropertyDescriptor(Math, 'random');
        if (override && role === 'idGlobal') Object.defineProperty(Math, 'random', { configurable: true, get() { ++state.randomGets; return random.value; } });
        try {
            if (!runNativePointerCallback(driver, 'invoke', [], driver)) throw Error('Bootstrap observation failed: ' + role);
            const value = state.created[role] = driver.value;
            if (role === 'idGlobal') state.initial[role] = { id: value.id, prefix: value.prefix };
            else {
                const comp = Object.getOwnPropertyDescriptor(value, '_compScheduler').value;
                const activator = Object.getOwnPropertyDescriptor(value, '_nodeActivator').value;
                state.initial[role] = { invalid: value._invalid, paused: value._paused, root: value._root, scene: value._scene,
                    loading: value._loadingScene, frames: value._totalFrames, systems: value._systems.length,
                    persist: Object.keys(value._persistRootNodes).length, deferred: comp._deferredComps.length,
                    updating: comp._updating, stack: activator._activatingStack.length,
                    invokers: ['startInvoker', 'updateInvoker', 'lateUpdateInvoker'].map(name => ['_zero', '_neg', '_pos'].map(field => {
                        const item = Object.getOwnPropertyDescriptor(comp[name], field).value;
                        return { i: item.i, length: item.array.length };
                    })),
                    scale: value._scheduler._timeScale,
                };
            }
            return value;
        } finally { Object.defineProperty(Math, 'random', random); }
    }
    const wrapped = function (...args) {
        const metadata = args[1], bootstrap = metadata?.directorBootstrap;
        const restorations = [];
        if (bootstrap && override) for (const [prototype, name, descriptor] of [
            [bootstrap.component.prototype, 'unscheduleAll', bootstrap.componentReset],
            [bootstrap.activator.prototype, 'reset', bootstrap.activatorReset],
        ]) {
            const old = Object.getOwnPropertyDescriptor(prototype, name); restorations.push(() => Object.defineProperty(prototype, name, old));
            Object.defineProperty(prototype, name, { configurable: true, get() { ++state.methodGets; if (this === prototype) throw Error('Eager bootstrap getter'); return descriptor.value; } });
        }
        const reads = state.randomGets + state.methodGets, result = Reflect.apply(original, this, args);
        state.probed ||= state.randomGets + state.methodGets !== reads;
        if (metadata?.idGeneratorBootstrap) {
            const target = result?.create;
            state.native.idGlobal = typeof target === 'function' && nativeSource(target);
            const packet = result || {};
            packet.create = new Proxy(target || function (type, category) { return Reflect.construct(type, [category], type); }, {
                apply(target, receiver, values) { return observe('idGlobal', target, receiver, values); },
            });
            return packet;
        }
        if (bootstrap) {
            const target = result?.director || bootstrap.type;
            state.native.director = nativeSource(target);
            const packet = result || {};
            packet.director = new Proxy(target, {
                construct(target, values, newTarget) {
                    try { return observe('director', target, undefined, values, newTarget); }
                    finally { for (const restore of restorations) restore(); }
                },
            });
            return packet;
        }
        return result;
    };
    Object.defineProperty(wrapped, 'length', { value: original.length }); jsb.Node._installNativeShell = wrapped;
}
function installNativeBootstrapFixture(cc, mode, override) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Native bootstrap'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('NATIVE_BOOTSTRAP_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const state = globalThis.__nativeBootstrap, check = (value, message) => { if (!value) throw Error(message); };
        const observed = mode === 'ON' || mode === 'BEFORE';
        check(JSON.stringify(state.roles) === JSON.stringify(observed ? ['idGlobal', 'director'] : []), 'construction order and count');
        if (observed) {
            check(state.native.idGlobal === (mode === 'ON') && state.native.director === (mode === 'ON'), 'bootstrap implementation');
            check(state.created.idGlobal === cc.js.IDGenerator.global && state.created.director === director, 'bootstrap identity preserved');
            const initial = state.initial;
            check(initial.idGlobal.prefix === 'global.' && Number.isInteger(initial.idGlobal.id) && initial.idGlobal.id >= 0 && initial.idGlobal.id <= 997, 'global generator initialized once');
            check(cc.js.IDGenerator.global.id >= initial.idGlobal.id, 'global counter not replaced or rewound');
            const value = initial.director;
            check(value.invalid === false && value.paused === false && value.root === null && value.scene === null && value.loading === '' && value.frames === 0, 'initial Director fields');
            check(value.systems === 0 && value.persist === 0 && value.deferred === 0 && value.updating === false && value.stack === 0 && value.scale === 1, 'initial private services');
            check(value.invokers.length === 3 && value.invokers.every(group => group.length === 3 && group.every(iterator => iterator.i === 0 && iterator.length === 0)), 'eager complete invoker state');
        }
        check(director === cc.Director.instance && director.constructor === cc.Director && globalThis.cc.Director === cc.Director, 'public Director identity');
        check(cc.js.IDGenerator.global instanceof cc.js.IDGenerator && cc.js.IDGenerator.global.constructor === cc.js.IDGenerator, 'public generator identity');
        check(!state.probed, 'no eager metadata probes'); if (override) check(state.randomGets === 1 && state.methodGets === 2, 'actual bootstrap getters');
        const global = cc.js.IDGenerator.global, id = global.id, prefix = global.prefix;
        check(global.getNewId() === prefix + (id + 1) && global.id === id + 1, 'global continuation'); global.id = id;
        const marker = jsb.fileUtils.getWritablePath() + 'native-bootstrap-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const result = { mode, override, cases: { native: mode === 'ON', behavior: true }, observations: state.roles, getterCalls: { random: state.randomGets, methods: state.methodGets } };
        for (let i = 0; i < 3; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
        const number = restarted ? 1 : 0; jsb.fileUtils.writeStringToFile(JSON.stringify(result), marker + '.' + number + '.json'); console.log('NATIVE_BOOTSTRAP ' + JSON.stringify({ id: number }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
