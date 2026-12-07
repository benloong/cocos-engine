function installRootFactoryFixture(cc, mode, profile) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load;
        director.runSceneImmediate(new cc.Scene('Root factories'), unloaded, launched);
        setTimeout(() => run().catch(fail), 250);
        return true;
    };
    function fail(error) { console.error('ROOT_FACTORY_FAILED ' + error.stack); cc.game.end(); }
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const root = director.root, observations = [], driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const call = (name, action) => {
            driver.action = action; observations.push(name);
            check(runNativePointerCallback(driver, 'invoke', [], driver), name);
            if (driver.result.threw) throw driver.result.error;
            return driver.result.value;
        };
        const nativeSource = method => Function.prototype.toString.call(method).includes('[native code]');
        const native = nativeSource(root.createModel) ||
            (typeof root._checkoutModel === 'function' && nativeSource(root._checkoutModel) && !Object.hasOwn(root, '_modelPools'));
        check(native === (mode === 'ON'), 'native factory selected');
        if (profile === '--generated-root') {
            check(['_checkoutModel', '_checkoutLight', '_returnModel', '_returnLight'].every(name => nativeSource(root[name])),
                'SWIG pool operations');
            check(['createModel', 'createLight', 'destroyModel', 'destroyLight', 'recycleLight'].every(name => !nativeSource(root[name])),
                'no native legacy factory dispatch installed on the thin shell');
        }
        const types = [jsb.Model, jsb.DirectionalLight, jsb.SphereLight, jsb.SpotLight, jsb.PointLight, jsb.RangedDirectionalLight];
        check(types.every(type => typeof type === 'function'), 'existing public constructors');
        let model = call('model-create', () => root.createModel(types[0]));
        model.__factoryMarker = { value: 17 };
        const originalDevice = model._device, customDevice = {};
        if (profile === '--registered') {
            check(jsb.Model.prototype._ctor.name === 'initializeModelFixture', 'rewritten registered Model constructor');
            const direct = call('model-direct-construct', () => new jsb.Model());
            check(originalDevice && direct._device === originalDevice, 'registered direct constructor device identity');
            call('model-direct-destroy', () => direct.destroy());
        }
        if (profile === '--registered-custom-ctor') {
            const before = globalThis.__modelCtorCalls;
            const direct = call('model-custom-direct-construct', () => new jsb.Model());
            check(direct.projectModel === before + 1 && direct._device === originalDevice, 'custom direct Model constructor');
            call('model-custom-direct-destroy', () => direct.destroy());
            const freshRoot = new cc.Root(root.device);
            const first = call('model-custom-pool-first', () => freshRoot.createModel(types[0]));
            check(first.projectModel > before + 1 && globalThis.__modelCtorCalls === before + 11, 'custom Model pool construction batch');
            call('model-custom-pool-return', () => freshRoot.destroyModel(first));
            check(call('model-custom-pool-reuse', () => freshRoot.createModel(types[0])) === first &&
                globalThis.__modelCtorCalls === before + 11, 'custom Model pool reuse does not rerun construction');
            call('model-custom-pool-return-again', () => freshRoot.destroyModel(first));
        }
        model._device = customDevice;
        const modelWeak = new WeakRef(model), markerWeak = new WeakRef(model.__factoryMarker);
        call('model-return', () => root.destroyModel(model));
        driver.action = driver.result = null; model = null;
        for (let i = 0; i < 4; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
        model = call('model-reuse', () => root.createModel(types[0]));
        check(model === modelWeak.deref() && model.__factoryMarker === markerWeak.deref(), 'pool preserves script identity and metadata');
        check(model._device === customDevice, 'reuse does not rerun thin constructor');
        model._device = originalDevice;
        call('model-return-again', () => root.destroyModel(model));
        for (const [index, Type] of types.entries()) {
            if (index === 0) continue;
            const light = call('light-create-' + index, () => root.createLight(Type));
            light.__factoryMarker = index;
            call('light-recycle-' + index, () => root.recycleLight(light));
            check(call('light-reuse-' + index, () => root.createLight(Type)) === light && light.__factoryMarker === index, 'light LIFO identity');
            call('light-destroy-' + index, () => root.destroyLight(light));
            const other = call('light-create-after-destroy-' + index, () => root.createLight(Type));
            check(other !== light, 'destroy does not recycle a light');
            call('light-recycle-other-' + index, () => root.recycleLight(other));
        }
        const initialize = model.initialize, destroy = model.destroy, calls = [], raw = {};
        try {
            model.initialize = function () { calls.push('initialize'); return Reflect.apply(initialize, this, []); };
            check(call('model-user-initialize', () => root.createModel(types[0])) === model, 'user initialize identity');
            model.destroy = function () { calls.push('destroy'); return Reflect.apply(destroy, this, []); };
            call('model-user-destroy', () => root.destroyModel(model));
            model.initialize = function () { throw raw; };
            try { call('model-initialize-throws', () => root.createModel(types[0])); throw Error('missing exception'); }
            catch (error) { check(error === raw, 'raw initialize exception'); }
            check(JSON.stringify(calls) === JSON.stringify(['initialize', 'destroy']), 'user callback order and count');
        } finally { delete model.initialize; delete model.destroy; }
        call('model-return-after-throw', () => root.destroyModel(model));
        if (native) check(!Object.hasOwn(root, '_modelPools') && !Object.hasOwn(root, '_lightPools'), 'builtins have no VM pool tables');
        driver.action = driver.result = null;
        const marker = jsb.fileUtils.getWritablePath() + 'root-factory-restarted', restarted = jsb.fileUtils.isFileExist(marker), id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, native, behavior: true, observations }), marker + '.' + id + '.json');
        console.log('ROOT_FACTORY ' + JSON.stringify({ id }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
