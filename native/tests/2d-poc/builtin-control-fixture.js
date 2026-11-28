function installBuiltinControlObserver() {
    const original = jsb.Node._installNativeShell, state = globalThis.__builtinControl = {};
    if (original?.length !== 5) return;
    const wrapped = function (...args) {
        const metadata = args[1];
        if (metadata?.mathViews) state.math = metadata.mathViews;
        if (metadata?.renderPipelineNamespace) state.namespace = metadata.renderPipelineNamespace;
        const result = Reflect.apply(original, this, args);
        if (metadata?.renderPipelineServices) {
            const set = result.setBuilder;
            result.setBuilder = new Proxy(set, { apply(target, receiver, values) {
                if (values[0] === 'Builtin' && !state.done) {
                    const prototype = Object.getPrototypeOf(values[1]);
                    state.original = { setup: prototype.setup, init: prototype._initMaterials };
                }
                return Reflect.apply(target, receiver, values);
            } });
        }
        return result;
    };
    Object.defineProperty(wrapped, 'length', { value: original.length }); jsb.Node._installNativeShell = wrapped;
}
function installBuiltinControlFixture(cc, mode, variant) {
    const { director } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Builtin control'), unloaded, launched);
        setTimeout(() => { try { run(); } catch (error) { console.error('BUILTIN_CONTROL_FAILED ' + error.stack); cc.game.end(); } }, 250); return true;
    };
    function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const equal = (a, b, message) => check(JSON.stringify(a) === JSON.stringify(b), message + ': ' + JSON.stringify(a));
        const nativeSource = value => Function.prototype.toString.call(value).includes('[native code]');
        const state = globalThis.__builtinControl; state.done = true;
        const expectedNative = mode === 'ON', expectedBuiltin = expectedNative && variant !== 'unknown';
        const builder = cc.rendering.getCustomPipeline('Builtin'), prototype = Object.getPrototypeOf(builder);
        const original = state.original || { setup: prototype.setup, init: prototype._initMaterials };
        const cases = { setup: nativeSource(prototype.setup), init: nativeSource(prototype._initMaterials), vec2: nativeSource(cc.Vec2.prototype.set) };
        check(cases.setup === expectedBuiltin && cases.init === expectedBuiltin && cases.vec2 === expectedNative, 'selection');
        check(cc.InstancedBuffer === nr.InstancedBuffer && cc.PipelineStateManager === nr.PipelineStateManager, 'Native rendering exports preserved');
        const observations = [], driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const actual = attempt('actualDirectorBuild', () => director.buildRenderPipeline()); check(!actual.threw && actual.value === undefined, 'actual Director build');
        const raw = Symbol('raw'), order = [];
        const legacySet = state.math?.vec2Descriptors.set.value || cc.Vec2.prototype.set;
        for (const [index, values] of [[undefined], [0, -0], [NaN, false], ['value', raw], [1n, 2n], [function x() {}, 9]].entries()) {
            const a = {}, b = {}; legacySet.apply(a, values); check(call('vec2-' + index, () => cc.Vec2.prototype.set.apply(b, values)) === b, 'set receiver');
            check(Object.is(a.x, b.x) && Object.is(a.y, b.y), 'raw Vec2 set values');
        }
        const destination = { set x(value) { order.push(['write-x', value]); }, set y(value) { order.push(['write-y', value]); } };
        const input = { get x() { order.push('read-x'); return 7; }, get y() { order.push('read-y'); throw raw; } };
        const failure = attempt('vec2-partial', () => cc.Vec2.prototype.set.call(destination, input));
        check(failure.threw && failure.error === raw, 'raw getter error'); equal(order.splice(0), ['read-x', ['write-x', 7], 'read-y'], 'partial writes');
        check(attempt('vec2-null', () => cc.Vec2.prototype.set.call({}, null)).error instanceof TypeError, 'null input');
        check(attempt('vec2-construct', () => Reflect.construct(cc.Vec2.prototype.set, [])).error instanceof TypeError, 'class method not constructible');
        for (const [type, fields] of [['Vec2', ['x', 'y']], ['Vec3', ['x', 'y', 'z']], ['Vec4', ['x', 'y', 'z', 'w']], ['Quat', ['x', 'y', 'z', 'w']], ['Mat3', Array.from({ length: 9 }, (_, i) => 'm0' + i)], ['Mat4', Array.from({ length: 16 }, (_, i) => 'm' + String(i).padStart(2, '0'))]]) {
            const proto = jsb[type].prototype, value = new jsb[type]();
            check(nativeSource(proto._data) === expectedNative, type + ' data selection');
            const data = call(type + '-data', () => proto._data.call(value)); check(data === value._data(), 'cached view');
            for (let i = 0; i < fields.length; ++i) {
                const field = fields[i], descriptor = Object.getOwnPropertyDescriptor(proto, field);
                check(nativeSource(descriptor.get) === expectedNative && descriptor.enumerable && descriptor.configurable, 'field descriptor');
                call(type + '-' + field, () => { descriptor.set.call(value, i + 0.5); check(descriptor.get.call(value) === i + 0.5 && data[i] === i + 0.5, 'buffer offset'); });
            }
            const object = { _data() { return { 0: raw }; } }; check(call(type + '-override', () => Object.getOwnPropertyDescriptor(proto, fields[0]).get.call(object)) === raw, 'custom view method');
        }
        const dataMethod = jsb.Vec2.prototype._data, float = Object.getOwnPropertyDescriptor(globalThis, 'Float32Array');
        let cache = 0; const object = { get __data() { order.push('cache-get'); return cache; }, set __data(value) { order.push('cache-set'); cache = value; }, get underlyingData() { order.push('buffer-method'); return function () { order.push('buffer-call'); return raw; }; } };
        try {
            Object.defineProperty(globalThis, 'Float32Array', { configurable: true, get() { order.push('type-get'); return function (arg) { check(new.target && arg === raw, 'constructor arguments'); order.push('construct'); }; } });
            call('math-cold-order', () => dataMethod.call(object)); equal(order.splice(0), ['cache-get', 'type-get', 'buffer-method', 'buffer-call', 'construct', 'cache-set', 'cache-get'], 'cold view order');
            call('math-hot-order', () => dataMethod.call(object)); equal(order.splice(0), ['cache-get', 'cache-get'], 'cached view order');
        } finally { Object.defineProperty(globalThis, 'Float32Array', float); }
        if (state.namespace) {
            const source = state.namespace.source, target = cc.pipeline;
            equal(Reflect.ownKeys(source), Reflect.ownKeys(target), 'namespace keys'); check(Object.getPrototypeOf(source) === Object.getPrototypeOf(target) && Object.isExtensible(source) === Object.isExtensible(target), 'namespace shape');
            for (const key of Reflect.ownKeys(source)) {
                const a = Object.getOwnPropertyDescriptor(source, key), b = Object.getOwnPropertyDescriptor(target, key);
                check(a.enumerable === b.enumerable && a.configurable === b.configurable && a.writable === b.writable && ('value' in a) === ('value' in b), 'namespace descriptor');
                if (key !== 'supportsR32FloatTexture') check(source[key] === target[key], 'namespace export identity');
            }
        }
        function makePipeline(ready, feature = 3) {
            const trace = [], configs = { shadowMapSize: new cc.Vec2(), platform: new cc.Vec4() };
            const material = { effectAsset: ready, initialize(info) { trace.push(['initialize', info.effectName]); } };
            const device = { gfxAPI: 0, getFormatFeatures(format) { trace.push(['format', format]); return feature; }, capabilities: { screenSpaceSignY: -1, clipSpaceSignY: 1 } };
            const pipeline = { device, getMacroBool(value) { trace.push(value); return true; }, pipelineSceneData: { isHDR: true, postSettings: { toneMappingType: 2 }, shadows: { enabled: true, type: 0, size: { x: 128, y: 64 } } } };
            const receiver = { _initialized: false, _configs: configs, _copyAndTonemapMaterial: material };
            return { receiver, pipeline, configs, trace, material };
        }
        for (const ready of [false, true]) {
            const before = makePipeline(ready), after = makePipeline(ready);
            const expected = original.init.call(before.receiver, before.pipeline);
            const result = call('material-' + ready, () => prototype._initMaterials.call(after.receiver, after.pipeline));
            equal({ value: result, configs: after.configs, trace: after.trace, initialized: after.receiver._initialized, uuid: after.material._uuid }, { value: expected, configs: before.configs, trace: before.trace, initialized: before.receiver._initialized, uuid: before.material._uuid }, 'configuration and material parity');
        }
        function instrument(value, trace, prefix, cache = new WeakMap()) {
            if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return value;
            if (cache.has(value)) return cache.get(value);
            const proxy = new Proxy(value, {
                get(target, field, receiver) { trace.push('get:' + prefix + '.' + String(field)); return instrument(Reflect.get(target, field, receiver), trace, prefix + '.' + String(field), cache); },
                set(target, field, next, receiver) { trace.push('set:' + prefix + '.' + String(field)); return Reflect.set(target, field, next, receiver); },
            }); cache.set(value, proxy); return proxy;
        }
        const getterBefore = makePipeline(true), getterAfter = makePipeline(true), expectedReads = [], actualReads = [];
        original.init.call(instrument(getterBefore.receiver, expectedReads, 'builder'), instrument(getterBefore.pipeline, expectedReads, 'pipeline'));
        call('material-getter-order', () => prototype._initMaterials.call(instrument(getterAfter.receiver, actualReads, 'builder'), instrument(getterAfter.pipeline, actualReads, 'pipeline')));
        equal(actualReads, expectedReads, 'configuration repeated getter/setter order');
        check(call('material-initialized', () => prototype._initMaterials.call({ _initialized: raw }, null)) === 0, 'initialized skips work');
        const initError = makePipeline(false); initError.material.initialize = () => { throw raw; };
        const initFailure = attempt('material-failure', () => prototype._initMaterials.call(initError.receiver, initError.pipeline)); check(initFailure.threw && initFailure.error === raw && !initError.receiver._initialized, 'material partial failure');
        const featureValues = [0, 1, 2, 3, 0x80000003, NaN, 3n, -1n, (1n << 100n) | 3n, { valueOf() { return 3; } }];
        for (const [index, feature] of featureValues.entries()) {
            const before = makePipeline(false, feature), after = makePipeline(false, feature); let expected, expectedError;
            try { expected = original.init.call(before.receiver, before.pipeline); } catch (error) { expectedError = error; }
            const result = attempt('feature-' + index, () => prototype._initMaterials.call(after.receiver, after.pipeline));
            check(Boolean(result.threw) === Boolean(expectedError), 'numeric kind parity');
            if (expectedError) check(result.error.constructor === expectedError.constructor, 'numeric error class');
            else { check(result.value === expected, 'numeric result'); equal(after.configs, before.configs, 'numeric configuration'); }
        }
        if (state.namespace) {
            const features = state.namespace.types.features, sampled = features.SAMPLED_TEXTURE, linear = features.LINEAR_FILTER;
            try {
                for (const [index, [a, b, available]] of [[1n, 2n, 3n], [-1n, 2n, -1n], [1n << 100n, 2n, (1n << 100n) | 2n], [1n << 100n, 2n, 2n], [1n, 2, 3n]].entries()) {
                    features.SAMPLED_TEXTURE = a; features.LINEAR_FILTER = b;
                    const before = makePipeline(false), after = makePipeline(false);
                    for (const value of [before, after]) { let calls = 0; value.pipeline.device.getFormatFeatures = () => ++calls === 1 ? 3 : available; }
                    let expectedError, expected; try { expected = original.init.call(before.receiver, before.pipeline); } catch (error) { expectedError = error; }
                    const result = attempt('feature-bigint-' + index, () => prototype._initMaterials.call(after.receiver, after.pipeline));
                    check(Boolean(result.threw) === Boolean(expectedError), 'BigInt combination parity');
                    if (expectedError) check(result.error.constructor === expectedError.constructor, 'BigInt mixed type error');
                    else { check(result.value === expected, 'BigInt result'); equal(after.configs, before.configs, 'signed and wide BigInt configuration'); }
                }
            } finally { features.SAMPLED_TEXTURE = sampled; features.LINEAR_FILTER = linear; }
        }
        function setupCase(method, fail) {
            const trace = [], pipeline = {}, camera = { scene: {}, window: {}, full: true }, simple = { scene: {}, window: {}, full: false };
            const receiver = { _configs: {}, _cameraConfigs: {}, _passBuilders: raw,
                _initMaterials(ppl) { check(ppl === pipeline, 'init arguments'); trace.push('init'); return 0; },
                _setupCameraConfigs(ppl, selected, configs, cameraConfigs) { check(this === receiver && ppl === pipeline && configs === receiver._configs && cameraConfigs === receiver._cameraConfigs, 'camera config arguments'); trace.push('config'); cameraConfigs.enableFullPipeline = selected.full; },
                _pipelineEvent: { emit(type, selected) { trace.push(type); check(selected === camera || selected === simple, 'camera event'); } },
                _buildForwardPipeline(ppl, selected, scene, passes) { check(this === receiver && ppl === pipeline && selected === camera && scene === camera.scene && passes === raw, 'forward arguments'); trace.push('forward'); if (fail) throw raw; },
                _buildSimplePipeline(ppl, selected) { check(this === receiver && ppl === pipeline && selected === simple, 'simple arguments'); trace.push('simple'); } };
            const cameras = { *[Symbol.iterator]() { try { yield { scene: null }; yield { scene: {}, window: null }; yield camera; yield simple; } finally { trace.push('close'); } } };
            let value, error; try { value = method.call(receiver, cameras, pipeline); } catch (thrown) { error = thrown; }
            return { trace, returned: value === undefined, error };
        }
        for (const fail of [false, true]) {
            const expected = setupCase(original.setup, fail), result = call('setup-ready-' + fail, () => setupCase(prototype.setup, fail));
            equal(result.trace, expected.trace, 'ready camera order'); check(result.returned && result.error === expected.error && result.trace.includes('forward'), 'ready work and raw failure');
            if (!fail) check(result.trace.includes('simple'), 'simple branch executed');
        }
        const early = { _initMaterials() { return raw; } };
        call('setup-not-ready', () => prototype.setup.call(early, { get [Symbol.iterator]() { throw Error('must skip cameras'); } }, null));
        if (globalThis.__sameScriptBuiltin) {
            const candidate = globalThis.__sameScriptBuiltin, setup = candidate.setup, init = candidate._initMaterials;
            call('user-builder', () => cc.rendering.setCustomPipeline('Builtin', candidate));
            check(candidate.setup === setup && candidate._initMaterials === init && !nativeSource(setup), 'user method bodies in same script stay script');
            cc.rendering.setCustomPipeline('Builtin', builder); delete globalThis.__sameScriptBuiltin;
        }
        const result = { mode, variant, cases, observations, readyCameraBranches: true, actualDirectorBuild: true, fullPipelineAccepted: false };
        state.math = state.namespace = state.original = null;
        const marker = jsb.fileUtils.getWritablePath() + 'builtin-control-restarted', restarted = jsb.fileUtils.isFileExist(marker), id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify(result), marker + '.' + id + '.json'); console.log('BUILTIN_CONTROL ' + JSON.stringify({ id }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
