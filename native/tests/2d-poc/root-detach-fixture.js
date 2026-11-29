function installRootDetachFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Root detach semantics'), unloaded, launched);
        setTimeout(() => run().catch(fail), 250); return true;
    };
    function fail(error) { console.error('ROOT_DETACH_FAILED ' + (error?.stack || String(error))); cc.game.end(); }
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const equal = (value, expected, message) => check(JSON.stringify(value) === JSON.stringify(expected), message + ': ' + JSON.stringify(value));
        const observations = [], results = [], driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        let root = new cc.Root(director.root.device);
        const proto = jsb.PointLight.prototype, init = Object.getOwnPropertyDescriptor(proto, 'initialize');
        const lights = [], models = [], methods = ['removeDirectionalLight', 'removeSphereLight', 'removeSpotLight', 'removePointLight', 'removeRangedDirLight'];
        try {
            Object.defineProperty(proto, 'initialize', { configurable: true, writable: true, value: function fixtureInitialize() {} });
            const makeLight = () => { const light = root.createLight(jsb.PointLight); lights.push(light); return light; };
            const arm = (object, method, type, failAt) => {
                const trace = []; let reads = 0, ctorReads = 0;
                const raw = Symbol('detach callback failure');
                const scene = { [method](value) { check(this === scene && value === object, 'actual scene receiver/argument'); trace.push(method); } };
                Object.defineProperty(object, 'scene', { configurable: true, get() {
                    trace.push('scene' + ++reads);
                    if (failAt === reads) throw raw;
                    return reads === 1 ? {} : scene;
                } });
                if (type !== undefined) Object.defineProperty(object, 'type', { configurable: true, get() { trace.push('type'); if (failAt === 'type') throw raw; return type; } });
                if (object instanceof jsb.Model) {
                    Object.defineProperty(object, 'constructor', { configurable: true, get() { ++ctorReads; return jsb.Model; } });
                } else {
                    Object.defineProperty(object, 'constructor', { configurable: true, get() { ++ctorReads; throw Error('destroyLight unexpectedly read constructor'); } });
                }
                object.destroy = function fixtureDestroy() { check(this === object, 'destroy receiver'); trace.push('destroy'); };
                return { trace, raw, ctorReads: () => ctorReads };
            };
            for (let type = 0; type < methods.length; ++type) {
                const light = makeLight(), state = arm(light, methods[type], type);
                check(call('destroy-light-' + type, () => root.destroyLight(light)) === undefined, 'destroy light result');
                equal(state.trace, ['scene1', 'type', 'scene2', methods[type], 'destroy'], 'light scene evaluation order');
                check(state.ctorReads() === 0, 'destroyLight never reads constructor'); results.push(state.trace.slice());
            }
            {
                const light = makeLight(), state = arm(light, methods[3], 3);
                Object.defineProperty(light, 'scene', { configurable: true, get() { state.trace.push('scene'); return null; } });
                call('destroy-light-without-scene', () => root.destroyLight(light));
                equal(state.trace, ['scene', 'destroy'], 'missing scene skips type and removal');
                check(state.ctorReads() === 0, 'missing scene does not inspect constructor'); results.push(state.trace.slice());
            }
            {
                const light = new jsb.PointLight(); lights.push(light);
                const state = arm(light, methods[3], 3);
                call('destroy-unpooled-light', () => root.destroyLight(light));
                equal(state.trace, ['scene1', 'type', 'scene2', methods[3], 'destroy'], 'destruction does not require a pool');
                check(state.ctorReads() === 0, 'unpooled destruction never reads constructor'); results.push(state.trace.slice());
            }
            {
                const light = makeLight(), state = arm(light, 'unused', 999);
                call('destroy-light-unknown-type', () => root.destroyLight(light));
                equal(state.trace, ['scene1', 'type', 'destroy'], 'unknown type has no second scene read');
                check(state.ctorReads() === 0, 'unknown type does not inspect constructor'); results.push(state.trace.slice());
            }
            for (const failAt of [1, 'type', 2]) {
                const light = makeLight(), state = arm(light, methods[3], 3, failAt);
                const result = attempt('destroy-light-fail-' + failAt, () => root.destroyLight(light));
                check(result.threw && result.error === state.raw && state.ctorReads() === 0, 'raw getter exception identity');
                equal(state.trace, failAt === 1 ? ['scene1'] : failAt === 'type' ? ['scene1', 'type'] : ['scene1', 'type', 'scene2'], 'exception stops before detach/destroy');
                results.push(state.trace.slice());
            }
            {
                const model = root.createModel(jsb.Model); models.push(model);
                const state = arm(model, 'removeModel');
                call('destroy-model-scene-getters', () => root.destroyModel(model));
                equal(state.trace, ['scene1', 'scene2', 'removeModel', 'destroy'], 'model scene evaluation order');
                check(state.ctorReads() === 1, 'model return reads constructor once'); results.push(state.trace.slice());
            }
            {
                const light = makeLight(), state = arm(light, methods[3], 3);
                Object.defineProperty(light, 'constructor', { configurable: true, value: jsb.PointLight });
                call('recycle-light-scene-getters', () => root.recycleLight(light));
                equal(state.trace, ['scene1', 'type', 'scene2', methods[3]], 'recycle detaches without destroy'); results.push(state.trace.slice());
            }
        } finally {
            for (const object of [...lights, ...models]) for (const field of ['scene', 'type', 'constructor', 'destroy']) delete object[field];
            if (init) Object.defineProperty(proto, 'initialize', init); else delete proto.initialize;
            root.destroy(); root = null; driver.action = driver.result = null; jsb.garbageCollect();
        }
        const marker = jsb.fileUtils.getWritablePath() + 'root-detach-restarted', restarted = jsb.fileUtils.isFileExist(marker), id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, behavior: true, observations, results }), marker + '.' + id + '.json');
        console.log('ROOT_DETACH ' + JSON.stringify({ id }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
