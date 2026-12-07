function installRootShrinkFixture(cc, mode) {
    const manager = globalThis.__rootShrinkManager;
    delete globalThis.__rootShrinkManager;
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load;
        director.runSceneImmediate(new cc.Scene('Root pool maintenance'), unloaded, launched);
        setTimeout(() => run().catch(fail), 250);
        return true;
    };
    function fail(error) { console.error('ROOT_SHRINK_FAILED ' + error.stack); cc.game.end(); }
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const equal = (a, b, message) => check(JSON.stringify(a) === JSON.stringify(b), message + ': ' + JSON.stringify(a));
        const native = Function.prototype.toString.call(director.root.createModel).includes('[native code]') ||
            (typeof director.root._checkoutModel === 'function' && !Object.hasOwn(director.root, '_modelPools'));
        check(native === (mode === 'ON'), 'native factory selection');
        const saved = { pools: manager._pools, elapsed: manager._lastShrinkPassed, interval: manager.shrinkTimeSpan };
        const samples = [], operations = [], trace = [];
        let root, models = [], lights = [], plain = [];
        const reset = () => { manager._pools = []; manager._lastShrinkPassed = 0; manager.shrinkTimeSpan = 5; trace.length = 0; };
        const makePlain = tag => {
            const pool = new cc.Pool(() => ({}), 2, function plainPoolDestroy(item) { trace.push(tag + item.id); });
            for (let i = 0; i < 6; ++i) pool.free({ id: i });
            plain.push(pool);
        };
        const makeModels = () => {
            for (let i = 0; i < 11; ++i) { const model = root.createModel(jsb.Model); model.__poolId = i; models.push(model); }
            for (const model of models) root.destroyModel(model);
            if (native) check(!Object.hasOwn(root, '_modelPools'), 'models have no VM pool table');
            for (const model of models) {
                const destroy = model.destroy;
                model.destroy = function modelPoolDestroy() { trace.push('M' + this.__poolId); return Reflect.apply(destroy, this, []); };
            }
        };
        const makeLights = () => {
            // This temporary Root intentionally has no pipeline. Actual light
            // initialization is covered by the default-factory/GPU fixtures.
            const prototype = jsb.PointLight.prototype, initialize = Object.getOwnPropertyDescriptor(prototype, 'initialize');
            Object.defineProperty(prototype, 'initialize', { configurable: true, writable: true, value: function fixtureLightInitialize() {} });
            try { for (let i = 0; i < 5; ++i) { const light = root.createLight(jsb.PointLight); light.__poolId = i; lights.push(light); } }
            finally { if (initialize) Object.defineProperty(prototype, 'initialize', initialize); else delete prototype.initialize; }
            for (const light of lights) root.recycleLight(light);
            if (native) check(!Object.hasOwn(root, '_lightPools'), 'lights have no VM pool table');
            for (const light of lights) {
                const destroy = light.destroy;
                light.destroy = function lightPoolDestroy() { trace.push('L' + this.__poolId); return Reflect.apply(destroy, this, []); };
            }
        };
        const tick = (operation, dt = 6) => {
            operations.push(operation);
            return mode === 'OFF' ? runNativePointerCallback(manager, 'update', [dt], manager) : runNativeFrameMaintenance(dt);
        };
        const cleanup = () => {
            for (const object of [...models, ...lights]) delete object.destroy;
            for (const pool of plain) pool.destroy();
            plain = []; models = []; lights = [];
            if (root) { root.destroy(); root = null; }
            jsb.garbageCollect();
        };
        try {
            root = new cc.Root(director.root.device); reset();
            makePlain('A'); makeModels(); makePlain('B'); makeLights(); makePlain('C');
            check(tick('mixed-registration-order'), 'mixed maintenance');
            const expected = [...[2, 3, 4, 5].map(i => 'A' + i), ...Array.from({ length: 10 }, (_, i) => 'M' + (i + 1)), ...[2, 3, 4, 5].map(i => 'B' + i), ...[1, 2, 3, 4].map(i => 'L' + i), ...[2, 3, 4, 5].map(i => 'C' + i)];
            equal(trace, expected, 'global registration and destructor order');
            samples.push({ operation: operations.at(-1), trace: trace.slice(), elapsed: manager._lastShrinkPassed }); cleanup();

            root = new cc.Root(director.root.device); reset();
            makePlain('A'); makeModels(); makePlain('B'); makeLights(); makePlain('C');
            const removeEarlier = models[1].destroy;
            models[1].destroy = function removeEarlierPool() { plain[0].destroy(); return Reflect.apply(removeEarlier, this, []); };
            check(tick('remove-earlier-container'), 'container removal during callback');
            equal(trace, [...[2, 3, 4, 5].map(i => 'A' + i), 'Aundefined', 'Aundefined', 'A0', 'A1', ...Array.from({ length: 10 }, (_, i) => 'M' + (i + 1)), ...[2, 3, 4, 5].map(i => 'B' + i), ...[1, 2, 3, 4].map(i => 'L' + i)], 'fast removal skips the moved container');
            samples.push({ operation: operations.at(-1), trace: trace.slice(), elapsed: manager._lastShrinkPassed }); cleanup();

            root = new cc.Root(director.root.device); reset(); makeModels();
            const raw = Symbol('Root shrink destructor failure'), original = models[1].destroy;
            models[1].destroy = function failingModelPoolDestroy() { trace.push('throw'); throw raw; };
            let caught;
            try { manager.update(6); } catch (error) { caught = error; }
            check(caught === raw, 'raw failure propagated from native maintenance: ' + String(caught)
                + ', trace=' + trace.join(',') + ', elapsed=' + manager._lastShrinkPassed);
            equal(trace, ['throw'], 'stop on first failed destructor');
            check(manager._lastShrinkPassed === 6, 'failed maintenance keeps clock before subtraction');
            models[1].destroy = original; trace.length = 0;
            check(tick('retry-after-failure', 0), 'retry succeeds');
            equal(trace, Array.from({ length: 10 }, (_, i) => 'M' + (i + 1)), 'failed shrink preserves free range');
            samples.push({ operation: 'destroy-raw-failure', rawIdentity: true, retry: trace.slice(), elapsed: manager._lastShrinkPassed }); cleanup();

            root = new cc.Root(director.root.device); reset(); makeModels();
            const allocate = models[1].destroy;
            models[1].destroy = function reentrantModelPoolDestroy() { trace.push('reenter'); root.createModel(jsb.Model); return Reflect.apply(allocate, this, []); };
            check(tick('reentrant-allocation'), 'reentrant allocation');
            equal(trace, ['reenter', ...Array.from({ length: 9 }, (_, i) => 'M' + (i + 1))], 'dynamic endpoint after allocation');
            samples.push({ operation: operations.at(-1), trace: trace.slice(), elapsed: manager._lastShrinkPassed }); cleanup();
        } finally {
            cleanup(); manager._pools = saved.pools; manager._lastShrinkPassed = saved.elapsed; manager.shrinkTimeSpan = saved.interval;
        }
        const marker = jsb.fileUtils.getWritablePath() + 'root-shrink-restarted', restarted = jsb.fileUtils.isFileExist(marker), id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, native, behavior: true, operations, samples }), marker + '.' + id + '.json');
        console.log('ROOT_SHRINK ' + JSON.stringify({ id }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
