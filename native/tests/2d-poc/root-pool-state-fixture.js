function installRootPoolStateFixture(cc, mode) {
    const diagnostics = globalThis.__rootPoolStateDiagnostics;
    delete globalThis.__rootPoolStateDiagnostics;
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Root native pool state'), unloaded, launched);
        setTimeout(() => run().catch(fail), 250); return true;
    };
    function fail(error) { console.error('ROOT_POOL_STATE_FAILED ' + (error?.stack || String(error))); cc.game.end(); }
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const equal = (value, expected, message) => check(JSON.stringify(value) === JSON.stringify(expected), message + ': ' + JSON.stringify(value));
        const observations = [], results = [], warnings = [], driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        check(diagnostics && typeof diagnostics.ccWarn === 'function', 'actual diagnostic state');
        const warnDescriptor = Object.getOwnPropertyDescriptor(diagnostics, 'ccWarn'), rootProto = cc.Root.prototype;
        const fields = ['_modelPools', '_lightPools'], saved = fields.map(field => Object.getOwnPropertyDescriptor(rootProto, field));
        const objects = []; let root, tableAccesses = 0, absent;
        try {
            if (mode === 'ON') for (const field of fields) Object.defineProperty(rootProto, field, { configurable: true,
                get() { ++tableAccesses; throw Error('Native Root read a VM pool table'); },
                set() { ++tableAccesses; throw Error('Native Root wrote a VM pool table'); } });
            // Pool tables are private legacy state. Constructor/getter contracts
            // for borrowed ordinary receivers are covered by root-initialization.
            root = new cc.Root(director.root.device);
            absent = fields.every(field => !Object.hasOwn(root, field));
            check(absent === (mode === 'ON'), 'native pool table removal');
            let trace = [];
            diagnostics.ccWarn = function fixtureWarning(message) { 'use strict'; check(this === undefined && arguments.length === 1, 'warning backend receiver/arity'); trace.push('warn'); warnings.push(message); };
            cc.warnID(1300, 'FixtureModel'); const expected = warnings.pop(); trace = [];
            const makeModel = () => {
                const model = new jsb.Model(); objects.push(model);
                Object.defineProperty(model, 'scene', { configurable: true, get() { throw Error('missing pool must not read scene'); } });
                model.destroy = function fixtureDestroy() { trace.push('destroy'); };
                return model;
            };
            for (const profile of ['success', 'first-constructor', 'second-constructor', 'name-getter', 'name-conversion', 'backend', 'symbol-name']) {
                trace = []; warnings.length = 0;
                const model = makeModel(), raw = Symbol(profile); let reads = 0;
                const name = { toString() { trace.push('convert'); if (profile === 'name-conversion') throw raw; return 'FixtureModel'; } };
                const constructor = { get name() { trace.push('name'); if (profile === 'name-getter') throw raw; return profile === 'symbol-name' ? raw : name; } };
                Object.defineProperty(model, 'constructor', { configurable: true, get() {
                    trace.push('constructor' + ++reads);
                    if (profile === (reads === 1 ? 'first-constructor' : 'second-constructor')) throw raw;
                    return constructor;
                } });
                if (profile === 'backend') diagnostics.ccWarn = function failingWarning() { trace.push('warn'); throw raw; };
                const result = attempt('missing-model-' + profile, () => root.destroyModel(model));
                if (profile === 'success') {
                    check(!result.threw && result.value === undefined, 'warning then destroy result');
                    equal(trace, ['constructor1', 'constructor2', 'name', 'convert', 'warn', 'destroy'], 'missing model order');
                    equal(warnings, [expected], 'warning text matches actual warnID');
                } else {
                    check(result.threw && (profile === 'symbol-name' ? result.error instanceof TypeError : result.error === raw), 'raw warning-path exception');
                    const stop = { 'first-constructor': 1, 'second-constructor': 2, 'name-getter': 3, 'name-conversion': 4, backend: 5, 'symbol-name': 3 }[profile];
                    equal(trace, ['constructor1', 'constructor2', 'name', 'convert', 'warn'].slice(0, stop), 'exception stops subsequent operations');
                }
                results.push({ profile, trace: trace.slice() });
                if (profile === 'backend') Object.defineProperty(diagnostics, 'ccWarn', { ...warnDescriptor, value: function fixtureWarning(message) { 'use strict'; check(this === undefined && arguments.length === 1, 'warning backend receiver/arity'); trace.push('warn'); warnings.push(message); } });
            }
            for (const constructor of [jsb.PointLight, 17, undefined]) {
                trace = []; const light = new jsb.PointLight(); objects.push(light);
                Object.defineProperty(light, 'constructor', { configurable: true, get() { trace.push('constructor'); return constructor; } });
                Object.defineProperty(light, 'scene', { configurable: true, get() { throw Error('missing light pool read scene'); } });
                light.destroy = function fixtureLightDestroy() { throw Error('recycle destroys light'); };
                call('missing-light-' + (typeof constructor), () => root.recycleLight(light));
                equal(trace, ['constructor'], 'missing light pool stops after lookup'); results.push({ recycle: trace.slice() });
            }
            class UserModel extends jsb.Model {}
            const model = call('model-create-without-vm-table', () => root.createModel(UserModel)); objects.push(model);
            call('model-return-without-vm-table', () => root.destroyModel(model));
            check(call('model-reuse-without-vm-table', () => root.createModel(UserModel)) === model, 'native pool identity without VM table');
            check(tableAccesses === 0, 'native operations never access legacy pool tables');
        } finally {
            Object.defineProperty(diagnostics, 'ccWarn', warnDescriptor);
            for (const object of objects) for (const field of ['constructor', 'scene', 'destroy']) delete object[field];
            if (root) root.destroy(); root = null; driver.action = driver.result = null;
            for (let i = 0; i < fields.length; ++i) if (saved[i]) Object.defineProperty(rootProto, fields[i], saved[i]); else delete rootProto[fields[i]];
            jsb.garbageCollect();
        }
        const marker = jsb.fileUtils.getWritablePath() + 'root-pool-state-restarted', restarted = jsb.fileUtils.isFileExist(marker), id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, behavior: true, absent, tableAccesses, observations, results }), marker + '.' + id + '.json');
        console.log('ROOT_POOL_STATE ' + JSON.stringify({ id }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
