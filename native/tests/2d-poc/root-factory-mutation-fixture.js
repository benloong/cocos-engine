function installRootFactoryMutationFixture(cc, mode) {
    const devices = mode === 'OFF' ? cc.gfx.deviceManager : globalThis.__rootFactoryMutationDevices;
    delete globalThis.__rootFactoryMutationDevices;
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Root factory mutations'), unloaded, launched);
        setTimeout(() => run().catch(fail), 250); return true;
    };
    function fail(error) { console.error('ROOT_FACTORY_MUTATION_FAILED ' + error.stack); cc.game.end(); }
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const observations = [], results = [], driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const call = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); if (driver.result.threw) throw driver.result.error; return driver.result.value; };
        const modelProto = jsb.Model.prototype, ctorDescriptor = Object.getOwnPropertyDescriptor(modelProto, '_ctor'), constructorDescriptor = Object.getOwnPropertyDescriptor(modelProto, 'constructor');
        let root = new cc.Root(director.root.device), models = [], ctorCalls = 0;
        try {
            const first = call('cache-initial-model', () => root.createModel(jsb.Model)); first.marker = 17;
            call('cache-initial-return', () => root.destroyModel(first));
            modelProto._ctor = function changedModelCtor() { ++ctorCalls; };
            check(call('cached-ctor-reuse', () => root.createModel(jsb.Model)) === first, 'cache mutation keeps LIFO');
            models.push(first);
            for (let i = 0; i < 10; ++i) models.push(call('cached-ctor-expand-' + i, () => root.createModel(jsb.Model)));
            check(ctorCalls === 0 && first.marker === 17, 'actual cached default ctor ignores later prototype replacement');
            Object.defineProperty(modelProto, 'constructor', { ...constructorDescriptor, value: function AlternateConstructor() {} });
            const changed = call('constructor-property-create', () => root.createModel(jsb.Model));
            check(changed instanceof jsb.Model, 'creation does not read prototype constructor alias'); models.push(changed);
        } finally {
            Object.defineProperty(modelProto, '_ctor', ctorDescriptor); Object.defineProperty(modelProto, 'constructor', constructorDescriptor);
            for (const model of models) root.destroyModel(model);
            root.destroy(); root = null; models = []; driver.action = driver.result = null; jsb.garbageCollect();
        }
        results.push({ cachedCtorCalls: ctorCalls, constructorAlias: true });

        const deviceProto = Object.getPrototypeOf(devices), deviceDescriptor = Object.getOwnPropertyDescriptor(deviceProto, 'gfxDevice');
        root = new cc.Root(director.root.device); let deviceReads = 0;
        try {
            const first = call('device-initial-model', () => root.createModel(jsb.Model)); first.marker = 'same pool';
            call('device-initial-return', () => root.destroyModel(first));
            Object.defineProperty(deviceProto, 'gfxDevice', { ...deviceDescriptor, get() { ++deviceReads; return deviceDescriptor.get.call(this); } });
            const reused = call('device-getter-reuse', () => root.createModel(jsb.Model));
            check(reused === first && reused.marker === 'same pool' && deviceReads === 0, 'existing objects do not rerun constructor getter');
            models.push(reused);
            for (let i = 0; i < 10; ++i) models.push(call('device-getter-expand-' + i, () => root.createModel(jsb.Model)));
            check(deviceReads === 10, 'one new batch runs actual getter ten times');
            Object.defineProperty(deviceProto, 'gfxDevice', deviceDescriptor);
            for (const model of models) root.destroyModel(model);
            models = [];
            check(call('device-restored-reuse', () => root.createModel(jsb.Model)) instanceof jsb.Model, 'restored getter retains constructor pool');
            if (mode === 'ON') check(!Object.hasOwn(root, '_modelPools'), 'no VM pool table on mutation path');
        } finally {
            Object.defineProperty(deviceProto, 'gfxDevice', deviceDescriptor);
            root.destroy(); root = null; models = []; driver.action = driver.result = null; jsb.garbageCollect();
        }
        results.push({ deviceReads, samePool: true });
        const lightProto = jsb.PointLight.prototype, lightCtor = Object.getOwnPropertyDescriptor(lightProto, '_ctor'), lightInit = Object.getOwnPropertyDescriptor(lightProto, 'initialize');
        root = new cc.Root(director.root.device); let lightCtorCalls = 0;
        try {
            Object.defineProperty(lightProto, 'initialize', { configurable: true, writable: true, value: function fixtureInitialize() {} });
            const first = call('light-cache-initial', () => root.createLight(jsb.PointLight));
            call('light-cache-return', () => root.recycleLight(first));
            Object.defineProperty(lightProto, '_ctor', { configurable: true, writable: true, value: function changedLightCtor() { ++lightCtorCalls; } });
            check(call('light-null-cache-reuse', () => root.createLight(jsb.PointLight)) === first, 'cached null ctor keeps light pool');
            for (let i = 0; i < 4; ++i) call('light-null-cache-expand-' + i, () => root.createLight(jsb.PointLight));
            check(lightCtorCalls === 0, 'cached null ctor ignores later prototype hook');
        } finally {
            if (lightCtor) Object.defineProperty(lightProto, '_ctor', lightCtor); else delete lightProto._ctor;
            if (lightInit) Object.defineProperty(lightProto, 'initialize', lightInit); else delete lightProto.initialize;
            root.destroy(); root = null; driver.action = driver.result = null; jsb.garbageCollect();
        }
        results.push({ lightCtorCalls });
        const spotProto = jsb.SpotLight.prototype, spotCtor = Object.getOwnPropertyDescriptor(spotProto, '_ctor'), spotInit = Object.getOwnPropertyDescriptor(spotProto, 'initialize');
        let customCalls = 0;
        try {
            Object.defineProperty(spotProto, 'initialize', { configurable: true, writable: true, value: function fixtureSpotInitialize() {} });
            Object.defineProperty(spotProto, '_ctor', { configurable: true, writable: true, value: function firstCustomLightCtor() { ++customCalls; this.customMarker = true; } });
            root = new cc.Root(director.root.device);
            const first = call('first-custom-light', () => root.createLight(jsb.SpotLight));
            check(first.customMarker && customCalls === 4, 'custom first constructor batch');
            call('first-custom-light-return', () => root.recycleLight(first));
            check(call('first-custom-light-reuse', () => root.createLight(jsb.SpotLight)) === first && customCalls === 4, 'custom constructor pool reuse');
            root.destroy(); root = null; driver.action = driver.result = null; jsb.garbageCollect();
            if (spotCtor) Object.defineProperty(spotProto, '_ctor', spotCtor); else delete spotProto._ctor;
            root = new cc.Root(director.root.device);
            check(call('cached-custom-light-after-restore', () => root.createLight(jsb.SpotLight)).customMarker && customCalls === 8, 'actual custom constructor cache survives prototype restore');
            if (mode === 'ON') check(!Object.hasOwn(root, '_lightPools'), 'no VM pool table for cached custom constructor');
        } finally {
            if (spotCtor) Object.defineProperty(spotProto, '_ctor', spotCtor); else delete spotProto._ctor;
            if (spotInit) Object.defineProperty(spotProto, 'initialize', spotInit); else delete spotProto.initialize;
            if (root) root.destroy(); root = null; driver.action = driver.result = null; jsb.garbageCollect();
        }
        results.push({ customCalls });
        const marker = jsb.fileUtils.getWritablePath() + 'root-factory-mutation-restarted', restarted = jsb.fileUtils.isFileExist(marker), id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, behavior: true, observations, results }), marker + '.' + id + '.json');
        console.log('ROOT_FACTORY_MUTATION ' + JSON.stringify({ id }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
