function installBuiltinShadowObserver(profile) {
    const install = jsb.Node._installNativeShell, state = globalThis.__builtinShadow = { profile, sourceProbeCalls: 0, userReads: 0, loaderCalls: 0 };
    if (install?.length !== 5) return;
    function wrapped(...args) {
        const result = Reflect.apply(install, this, args);
        if (args[1]?.rootAssetView) state.legacy = args[1].rootAssetView.legacy;
        if (args[1]?.renderPipelineServices) {
            const set = result.setBuilder;
            result.setBuilder = function (...values) {
                if (values[0] !== 'Builtin' || state.original) return Reflect.apply(set, this, values);
                state.forward = Object.getOwnPropertyDescriptors(Object.getPrototypeOf(values[1]._forwardPass));
                state.vectorString = Object.getOwnPropertyDescriptor(state.legacy.Vec3.prototype, "toString");
                state.bloom = Object.getOwnPropertyDescriptors(Object.getPrototypeOf(values[1]._bloomPass));
                state.original = Object.fromEntries(['Line', 'Plane', 'Ray', 'Triangle', 'Sphere', 'AABB', 'Capsule', 'Frustum'].map(name => [name, Object.getOwnPropertyDescriptors(ns[name].prototype)]));
                let restore;
                if (profile === 'shadow-override') {
                    const owner = Object.getPrototypeOf(values[1]._forwardPass), descriptor = state.forward._addCascadedShadowMapPass;
                    const replacement = function (...args) { ++state.userReads; return Reflect.apply(descriptor.value, this, args); };
                    replacement.toString = () => { ++state.sourceProbeCalls; throw Error('shadow source probe'); };
                    Object.defineProperty(owner, '_addCascadedShadowMapPass', { ...descriptor, value: replacement });
                    restore = () => { state.shadowOverridePreserved = owner._addCascadedShadowMapPass === replacement; };
                }
                if (profile === 'bloom-override') {
                    const owner = Object.getPrototypeOf(values[1]._bloomPass), descriptor = state.bloom._addKawaseDualFilterBloomPasses;
                    const replacement = function (...args) { ++state.userReads; return Reflect.apply(descriptor.value, this, args); };
                    replacement.toString = () => { ++state.sourceProbeCalls; throw Error('Bloom source probe'); };
                    Object.defineProperty(owner, '_addKawaseDualFilterBloomPasses', { ...descriptor, value: replacement });
                    restore = () => { state.bloomOverridePreserved = owner._addKawaseDualFilterBloomPasses === replacement; };
                }
                if (profile === 'copied') {
                    const original = state.original.Frustum.planes, copied = state.original.Plane.n.get;
                    Object.defineProperty(ns.Frustum.prototype, 'planes', { ...original, get: copied });
                    restore = () => { state.copiedPreserved = Object.getOwnPropertyDescriptor(ns.Frustum.prototype, 'planes').get === copied; Object.defineProperty(ns.Frustum.prototype, 'planes', original); };
                }
                if (profile === 'override') {
                    const original = state.original.Plane.d, getter = function () { ++state.userReads; return Reflect.apply(original.get, this, []); };
                    getter.toString = () => { ++state.sourceProbeCalls; throw Error('custom source probe'); };
                    Object.defineProperty(ns.Plane.prototype, 'd', { ...original, get: getter });
                    restore = () => { state.overridePreserved = Object.getOwnPropertyDescriptor(ns.Plane.prototype, 'd').get === getter; };
                }
                if (profile === 'metadata') {
                    const original = ns.Plane.__nativeFields__.d, changed = { ...original };
                    Object.defineProperty(changed, 'fieldOffset', { get() { ++state.sourceProbeCalls; throw Error('metadata probe'); } });
                    ns.Plane.__nativeFields__.d = changed;
                    restore = () => { ns.Plane.__nativeFields__.d = original; };
                }
                if (profile === 'loader') {
                    const original = Object.getOwnPropertyDescriptor(System, 'get'), get = System.get;
                    Object.defineProperty(System, 'get', { configurable: true, value(...args) { ++state.loaderCalls; return Reflect.apply(get, this, args); } });
                    restore = () => { if (original) Object.defineProperty(System, 'get', original); else delete System.get; };
                }
                try { return Reflect.apply(set, this, values); } finally { restore?.(); }
            };
        }
        return result;
    }
    Object.defineProperty(wrapped, 'length', { value: install.length }); jsb.Node._installNativeShell = wrapped;
}
function installBuiltinShadowFixture(cc, mode, profile) {
    'use strict';
    const { director } = cc, loadScene = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = loadScene; const scene = new cc.Scene('Native post GPU'); director.runSceneImmediate(scene, unloaded, launched);
        setTimeout(() => run(scene).catch(error => { console.error('BUILTIN_SHADOW_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run(scene) {
        const check = (value, message) => { if (!value) throw Error(message); }, equal = (a, b, message) => check(JSON.stringify(a) === JSON.stringify(b), message);
        const nextFrame = () => new Promise(resolve => director.once(cc.DirectorEvent.AFTER_DRAW, resolve));
        const nativeSource = value => Function.prototype.toString.call(value).includes('[native code]');
        const builder = cc.rendering.getCustomPipeline('Builtin'), pipeline = director.root.customPipeline;
        const state = globalThis.__builtinShadow, known = !['sdk', 'unknown'].includes(profile), native = mode !== 'OFF' && known, raw = Symbol('geometry cache'); state.legacy ||= globalThis.cc || jsb.window?.cc;
        state.original ||= Object.fromEntries(['Line', 'Plane', 'Ray', 'Triangle', 'Sphere', 'AABB', 'Capsule', 'Frustum'].map(name => [name, Object.getOwnPropertyDescriptors(ns[name].prototype)]));
        const selection = Object.fromEntries([['_toneMappingPass', '_addCopyAndTonemapPass'], ['_fxaaPass', '_addFxaaPass'], ['_fsrPass', '_addFsrPass']].map(([owner, name]) => [owner, nativeSource(builder[owner][name])]));
        check(Object.values(selection).every(value => value === (mode !== 'OFF' && known)), 'post helper selection: ' + JSON.stringify(selection));
        check(profile !== 'copied' || state.copiedPreserved, 'copied getter overwritten'); check(profile !== 'override' || state.overridePreserved, 'user getter overwritten');
        const viewSelection = {};
        for (const [type, name] of [['Plane', 'n'], ['Plane', 'd'], ['Plane', '_arraybuffer'], ['Frustum', 'planes'], ['Capsule', 'radius'], ['Capsule', 'axis']]) {
            const descriptor = Object.getOwnPropertyDescriptor(ns[type].prototype, name), selected = nativeSource(descriptor.get || descriptor.value);
            viewSelection[type + '.' + name] = selected;
            check(selected === (native && !(type === 'Frustum' && name === 'planes' && profile === 'copied') && !(type === 'Plane' && name === 'd' && ['override', 'metadata'].includes(profile))), 'native geometry view: ' + type + '.' + name);
        }
        const observations = [], driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        function call(name, action) { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); if (driver.result.threw) throw driver.result.error; return driver.result.value; }
        function cacheTrace(descriptor, failed) {
            const trace = [], initial = {}, replacement = {}; let cached;
            const owner = {};
            Object.defineProperty(owner, '_$cache_n', { get() { trace.push('cache-get'); return cached; }, set(value) { trace.push('cache-set'); cached = value; } });
            Object.defineProperty(owner, '_$_n', { get() { trace.push('real-get'); if (failed) throw raw; return initial; }, set(value) { trace.push(value === replacement ? 'real-set' : 'wrong-set'); } });
            let error, first, second; try { first = descriptor.get.call(owner); descriptor.set.call(owner, replacement); second = descriptor.get.call(owner); } catch (value) { error = value; }
            return { trace, initial: first === initial && second === initial, raw: error === raw, failed: Boolean(error) };
        }
        for (const failed of [false, true]) equal(call('geometry-cache-' + failed, () => cacheTrace(Object.getOwnPropertyDescriptor(ns.Plane.prototype, 'n'), failed)), cacheTrace(state.original.Plane.n, failed), 'cached object identity/getter/setter/error order');
        function scalarTrace(descriptor, type, field, value, failed) {
            const trace = [], ctorName = field === 'axis' ? 'Int32Array' : 'Float32Array', ctor = globalThis[ctorName], ctorDescriptor = Object.getOwnPropertyDescriptor(globalThis, ctorName), fieldDescriptor = ns[type].__nativeFields__[field], offsetDescriptor = Object.getOwnPropertyDescriptor(fieldDescriptor, 'fieldOffset'), offset = fieldDescriptor.fieldOffset, buffer = new ArrayBuffer(128), owner = {}; let cached;
            Object.defineProperty(owner, '_$_' + field, { get() { trace.push('cache-get'); return cached; }, set(value) { trace.push('cache-set'); cached = value; } });
            Object.defineProperty(owner, '_arraybuffer', { get() { trace.push('buffer-get'); return function () { trace.push('buffer-call'); if (failed) throw raw; return buffer; }; } });
            let error, read;
            try {
                Object.defineProperty(globalThis, ctorName, { configurable: true, get() { trace.push('constructor-get'); return new Proxy(ctor, { construct(target, args, newTarget) { trace.push(['construct', args[1], args[2]]); return Reflect.construct(target, args, newTarget); } }); } });
                Object.defineProperty(fieldDescriptor, 'fieldOffset', { configurable: true, get() { trace.push('offset'); return offset; } });
                descriptor.set.call(owner, value); read = descriptor.get.call(owner);
            } catch (value) { error = value; }
            finally { Object.defineProperty(globalThis, ctorName, ctorDescriptor); Object.defineProperty(fieldDescriptor, 'fieldOffset', offsetDescriptor); }
            return { trace, read: Number.isNaN(read) ? 'NaN' : Object.is(read, -0) ? '-0' : read === Infinity ? '+Infinity' : read === -Infinity ? '-Infinity' : read, raw: error === raw, errorType: error && error !== raw ? error.constructor.name : null, cached: Boolean(cached) };
        }
        for (const [type, field] of [['Plane', 'd'], ['Sphere', '_radius'], ['Capsule', 'radius'], ['Capsule', 'halfHeight'], ['Capsule', 'axis']]) for (const [index, value] of [1.25, -0, NaN, Infinity, 2147483648, 1n, raw].entries()) {
            equal(call('geometry-scalar-' + type + '-' + field + '-' + index, () => scalarTrace(Object.getOwnPropertyDescriptor(ns[type].prototype, field), type, field, value, false)), scalarTrace(state.original[type][field], type, field, value, false), 'native scalar conversion/order');
        }
        equal(call('geometry-scalar-buffer-error', () => scalarTrace(Object.getOwnPropertyDescriptor(ns.Plane.prototype, 'd'), 'Plane', 'd', 1, true)), scalarTrace(state.original.Plane.d, 'Plane', 'd', 1, true), 'raw buffer failure');
        function bufferTrace(method, failed) {
            const trace = [], buffer = new ArrayBuffer(16), owner = {}; let data = 0, error, first, second;
            Object.defineProperty(owner, '__data', { get() { trace.push('cache-get'); return data; }, set(value) { trace.push('cache-set'); data = value; } });
            Object.defineProperty(owner, 'underlyingData', { get() { trace.push('underlying-get'); return function () { trace.push('underlying-call'); if (failed) throw raw; return buffer; }; } });
            try { first = method.call(owner); second = method.call(owner); } catch (value) { error = value; }
            return { trace, sameBuffer: first === buffer && second === buffer, failed: error === raw };
        }
        for (const failed of [false, true]) equal(call('geometry-buffer-' + failed, () => bufferTrace(ns.Plane.prototype._arraybuffer, failed)), bufferTrace(state.original.Plane._arraybuffer.value, failed), 'underlying buffer cache and raw failure');
        const bloom = builder._bloomPass, originalBloom = state.bloom || Object.getOwnPropertyDescriptors(Object.getPrototypeOf(bloom));
        const bloomNames = ['setup', '_addPass', '_addKawaseDualFilterBloomPasses', '_addMipmapFilterBloomPasses'];
        const bloomSelection = Object.fromEntries(bloomNames.map(name => [name, nativeSource(bloom[name])]));
        const nativeBloom = mode !== 'OFF' && !['sdk', 'unknown'].includes(profile);
        check(Object.entries(bloomSelection).every(([name, value]) => value === (nativeBloom && !(profile === 'bloom-override' && name === '_addKawaseDualFilterBloomPasses'))), 'Bloom implementation selection: ' + JSON.stringify(bloomSelection));
        function bloomTrace(name, options, legacy) {
            const trace = [], root = { _bloomWidths: [], _bloomHeights: [], _bloomTexNames: [], _bloomParams: { x: 0, y: 0, z: 0, w: 0 }, _bloomTexSize: { x: 0, y: 0, z: 0, w: 0 }, _clearColorTransparentBlack: { x: 0, y: 0, z: 0, w: 0 }, _prefilterTexDesc: { name: 'prefilter', width: 32, height: 16 }, _bloomDownSampleTexDescs: [{ name: 'down0', width: 16, height: 8 }, { name: 'down1', width: 8, height: 4 }], _bloomUpSampleTexDescs: [{ name: 'up0', width: 16, height: 8 }] };
            const objectNames = new WeakMap(), proxies = new WeakMap(); let serial = 0;
            function wrap(value, path) {
                if (!value || typeof value !== 'object') return value;
                if (proxies.has(value)) return proxies.get(value);
                objectNames.set(value, path);
                const proxy = new Proxy(value, { get(target, key, receiver) { trace.push('get:' + path + '.' + String(key)); if (options.fail === path + '.' + String(key)) throw raw; return wrap(Reflect.get(target, key, receiver), path + '.' + String(key)); }, set(target, key, value, receiver) { trace.push('set:' + path + '.' + String(key) + '=' + String(value)); return Reflect.set(target, key, value, receiver); } });
                proxies.set(value, proxy); objectNames.set(proxy, path); return proxy;
            }
            const describe = value => value && typeof value === 'object' ? objectNames.get(value) || 'object' : typeof value === 'symbol' ? 'symbol' : String(value);
            const pass = () => {
                const id = ++serial, result = {};
                for (const method of ['addRenderTarget', 'addTexture', 'setVec4']) result[method] = (...args) => { trace.push('call:pass' + id + '.' + method + '(' + args.map(describe).join(',') + ')'); if (options.throwMethod === method) throw raw; };
                result.addQueue = (...args) => { trace.push('call:pass' + id + '.addQueue(' + args.map(describe).join(',') + ')'); return wrap({ addFullscreenQuad(...args) { trace.push('call:quad(' + args.map(describe).join(',') + ')'); if (options.throwMethod === 'quad') throw raw; } }, 'queue' + id); };
                result.id = id; return wrap(result, 'pass' + id);
            };
            const ppl = wrap({ addRenderPass(...args) { trace.push('call:pass(' + args.map(describe).join(',') + ')'); return pass(); } }, 'pipeline');
            for (const key of bloomNames) root[key] = legacy ? originalBloom[key].value : bloom[key];
            const owner = wrap(root, 'owner'), settings = wrap({ bloom: { type: options.type ?? 0, iterations: options.coerceIterations ? { valueOf() { trace.push("iterations-convert"); return 2; } } : options.iterations ?? 2, threshold: options.threshold ?? 0.6, intensity: options.intensity ?? 0.8, enableAlphaMask: true, kawaseFilterMaterial: 'kawase', mipmapFilterMaterial: 'mipmap' } }, 'settings');
            const configs = wrap({ enableBloom: options.enabled !== false, remainingPasses: options.remaining ?? 2, settings, width: 65, height: 33, nativeWidth: 65, nativeHeight: 33, colorName: 'screen', copyAndTonemapMaterial: 'tone' }, 'configs');
            const pplConfigs = wrap({ useFloatOutput: options.hdr === true }, 'pplConfigs'), camera = wrap({ window: { renderWindowId: 7 } }, 'camera'), context = wrap({ colorName: 'radiance' }, 'context');
            let args = [ppl, pplConfigs, configs, settings, 'material', 7, 65, 33, 'radiance'];
            if (name === 'setup') args = [ppl, pplConfigs, configs, camera, context, 'previous'];
            if (name === '_addPass') args = [ppl, 65, 33, 'layout', 'radiance', 'material', 2, ...(options.explicit ? [cc.gfx.LoadOp.LOAD, 'clear', cc.rendering.QueueHint.BLEND] : [])];
            let output, error;
            try { output = Reflect.apply(legacy ? originalBloom[name].value : bloom[name], owner, args); } catch (value) { error = value; }
            return { trace, output: error ? null : describe(output), threwRaw: error === raw, error: error && error !== raw ? String(error) : null, widths: root._bloomWidths, heights: root._bloomHeights, names: root._bloomTexNames, params: root._bloomParams, texSize: root._bloomTexSize };
        }
        let parityCases = 0;
        const parity = (name, options) => { const expected = bloomTrace(name, options, true); equal(call('bloom-parity-' + parityCases++, () => bloomTrace(name, options, false)), expected, name + ':' + JSON.stringify(options)); };
        for (const name of bloomNames) for (const options of [{}, { hdr: true }, { remaining: 0 }, { throwMethod: 'addTexture' }, { throwMethod: 'quad' }]) parity(name, options);
        for (const type of [0, 1, -1]) for (const remaining of [1, 2]) parity('setup', { type, remaining });
        parity('setup', { enabled: false }); parity('_addPass', { explicit: true });
        parity('_addKawaseDualFilterBloomPasses', { coerceIterations: true });
        for (const name of ['_addKawaseDualFilterBloomPasses', '_addMipmapFilterBloomPasses']) parity(name, { remaining: 0, hdr: true });
        for (const iterations of [0, 1, 3]) parity('_addKawaseDualFilterBloomPasses', { iterations });
        for (const fail of ['owner._bloomParams', 'settings.bloom.threshold', 'owner._prefilterTexDesc', 'owner._bloomWidths', 'configs.width', 'pipeline.addRenderPass']) for (const name of bloomNames) parity(name, { fail });
        
        const forward = builder._forwardPass, originalForward = state.forward || Object.getOwnPropertyDescriptors(Object.getPrototypeOf(forward));
        const shadowNames = ['_addCascadedShadowMapPass', '_buildReflectionProbePass'];
        const shadowSelection = Object.fromEntries(shadowNames.map(name => [name, nativeSource(forward[name])]));
        const nativeShadow = mode === 'ON' && !['sdk', 'unknown'].includes(profile);
        check(Object.entries(shadowSelection).every(([name, value]) => value === (nativeShadow && !(profile === 'shadow-override' && name === '_addCascadedShadowMapPass'))), 'shadow/reflection selection:' + JSON.stringify(shadowSelection));
        function shadowTrace(name, options, legacy) {
            const trace = [], reads = [], identities = new WeakMap(); let serial = 0;
            const identify = (object, label) => { identities.set(object, label); return object; };
            const encode = value => value && typeof value === 'object' ? identities.get(value) || Object.fromEntries(['x','y','z','w'].filter(key => key in value).map(key => [key, Number.isNaN(value[key]) ? 'NaN' : Object.is(value[key], -0) ? '-0' : value[key]])) : typeof value === 'symbol' ? 'raw' : value;
            const queue = identify({}, 'queue');
            for (const method of ['setViewport', 'addScene', 'useLightFrustum']) queue[method] = function (...args) { trace.push([method, ...args.map(encode)]); if (options.throwMethod === method) throw raw; return queue; };
            queue.addSceneOfCamera = (camera, info, flags) => { trace.push(['addSceneOfCamera', encode(camera), { light: encode(info.light), probe: encode(info.probe), level: info.level, culledByLight: info.culledByLight, prototype: Object.getPrototypeOf(info) === cc.rendering.LightInfo.prototype, keys: Object.keys(info) }, flags]); if (options.throwMethod === 'addSceneOfCamera') throw raw; };
            const pass = identify({ addQueue(...args) { trace.push(['addQueue', ...args.map(encode)]); if (options.throwMethod === 'addQueue') throw raw; return queue; } }, 'pass');
            for (const method of ['addRenderTarget', 'addDepthStencil', 'addTexture']) pass[method] = (...args) => { trace.push([method, ...args.map(encode)]); if (options.throwMethod === method) throw raw; };
            Object.defineProperty(pass, 'name', { set(value) { trace.push(['name', value]); } });
            const pipeline = { pipelineSceneData: { shadows: { size: { x: options.width ?? 129.9, y: options.height ?? 65.1 } }, csmSupported: options.supported !== false }, addRenderPass(...args) { trace.push(['addRenderPass', ...args.map(encode)]); return pass; } };
            const light = identify({ shadowFixedArea: options.fixed === true, csmLevel: options.levels ?? 4 }, 'light'), camera = identify({ clearFlag: options.flags ?? 7, clearColor: { x: options.color?.[0] ?? 0.2, y: options.color?.[1] ?? 0.3, z: options.color?.[2] ?? 0.4, w: 1 }, clearDepth: 0.3, clearStencil: 2 }, 'camera'), probe = identify({}, 'probe');
            const viewport = {}, owner = { _viewport: viewport, _reflectionProbeClearColor: new cc.Vec3(), _clearColor: new cc.gfx.Color() }, configs = { screenSpaceSignY: options.sign ?? -1, isWebGPU: options.webgpu === true, enableMSAA: options.msaa === true, enableMainLightShadowMap: options.shadow === true };
            const instrument = (object, prefix, seen = new WeakSet()) => {
                if (!object || typeof object !== 'object' || Object.getPrototypeOf(object) !== Object.prototype || seen.has(object)) return;
                seen.add(object);
                for (const key of Reflect.ownKeys(object)) {
                    const descriptor = Object.getOwnPropertyDescriptor(object, key); if (!('value' in descriptor)) continue;
                    let current = descriptor.value; instrument(current, prefix + '.' + String(key), seen);
                    Object.defineProperty(object, key, { configurable: true, enumerable: descriptor.enumerable, get() { reads.push('get:' + prefix + '.' + String(key)); if (options.fail === prefix + '.' + String(key)) throw raw; return current; }, set(value) { reads.push('set:' + prefix + '.' + String(key)); current = value; } });
                }
            };
            if (options.instrument) for (const [value, label] of [[pipeline, 'pipeline'], [owner, 'owner'], [light, 'light'], [camera, 'camera'], [configs, 'configs'], [pass, 'pass']]) instrument(value, label);
            return function invokeShadow() {
            const mathDescriptors = {}, mathNames = options.math ? ['max','floor','trunc','log','ceil'] : [];
            for (const key of mathNames) { mathDescriptors[key] = Object.getOwnPropertyDescriptor(Math, key); Object.defineProperty(Math, key, { configurable: true, get() { reads.push('math:' + key); return function (...args) { reads.push('call:math:' + key); return Reflect.apply(mathDescriptors[key].value, this, args); }; } }); }
            const vectorDescriptor = Object.getOwnPropertyDescriptor(cc.Vec3.prototype, 'toString');
            if (legacy && state.vectorString) Object.defineProperty(cc.Vec3.prototype, 'toString', state.vectorString);
            let error, returned;
            try { returned = Reflect.apply(legacy ? originalForward[name].value : forward[name], owner, name === '_addCascadedShadowMapPass' ? [pipeline, configs, 7, light, camera] : [pass, configs, 7, camera, probe, 'color', 'depth', options.nullLight ? null : light]); }
            catch (value) { error = value; }
            finally { for (const key of mathNames) Object.defineProperty(Math, key, mathDescriptors[key]); Object.defineProperty(cc.Vec3.prototype, 'toString', vectorDescriptor); }
            options = { ...options, fail: undefined };
            return { trace, reads, viewport: { ...viewport }, probeColor: [owner._reflectionProbeClearColor.x,owner._reflectionProbeClearColor.y,owner._reflectionProbeClearColor.z].map(encode), color: [owner._clearColor.x,owner._clearColor.y,owner._clearColor.z,owner._clearColor.w].map(encode), rawError: error === raw, error: error && error !== raw ? String(error) : null, returnedUndefined: returned === undefined };
            };
        }
        let shadowParityCases = 0;
        const parityShadow = (name, options) => { const expected = shadowTrace(name, options, true)(), actual = call('shadow-parity-' + shadowParityCases++, shadowTrace(name, options, false)); equal(actual, expected, name + ':' + JSON.stringify(options) + '\n' + JSON.stringify(actual) + '\n' + JSON.stringify(expected)); };
        for (const levels of [1,2,4]) for (const sign of [-1,1]) for (const fixed of [false,true]) parityShadow('_addCascadedShadowMapPass', { levels, sign, fixed, instrument: true });
        for (const options of [{ supported:false }, { webgpu:true }, { math:true, instrument:true }, { width:0.5, height:-1 }, { throwMethod:'addRenderTarget' }, { throwMethod:'setViewport' }, { throwMethod:'useLightFrustum' }]) parityShadow('_addCascadedShadowMapPass', options);
        for (const flags of [0,1,6,7,128]) for (const msaa of [false,true]) for (const shadow of [false,true]) parityShadow('_buildReflectionProbePass', { flags, msaa, shadow, instrument:true });
        for (const color of [[0,0,0],[1,1,1],[0.00001,0.0001,0.001],[-1,0.5,2],[1000,0.2,0.3],[NaN,Infinity,-Infinity],[0.1,0.2,0.3]]) parityShadow('_buildReflectionProbePass', { color });
        for (const options of [{ nullLight:true }, { math:true, instrument:true }, { throwMethod:'addRenderTarget' }, { throwMethod:'addDepthStencil' }, { throwMethod:'addTexture', shadow:true }, { throwMethod:'addSceneOfCamera' }, { fail:'camera.clearColor', instrument:true }, { fail:'owner._reflectionProbeClearColor', instrument:true }]) parityShadow('_buildReflectionProbePass', options);
        
        const materials = {};
        for (const name of ['FXAA', 'FSR', 'BloomKawase', 'BloomMipmap', 'Lit']) materials[name] = await new Promise((resolve, reject) => cc.resources.load('NativePost/' + name, cc.Material, (error, value) => error ? reject(error) : resolve(value)));
        const assets = Object.fromEntries(Object.entries(materials).map(([name, material]) => [name, { effect: material.effectAsset.name, programs: material.passes.map(pass => pass.program) }]));
        check(assets.FXAA.effect.endsWith('fxaa-hq1') && assets.FSR.effect.endsWith('fsr1'), 'actual built-in pipeline effects');
        const cameraNode = new cc.Node('Post camera'); cameraNode.parent = scene; cameraNode.setPosition(0, 0, 1000);
        const camera = cameraNode.addComponent(cc.Camera); camera.projection = cc.Camera.ProjectionType.ORTHO; camera.orthoHeight = 32; camera.near = 0.1; camera.far = 2000;
        camera.visibility = cc.Layers.Enum.DEFAULT; camera.clearFlags = 7; camera.clearColor = new cc.Color(0, 0, 0, 255);
        const target = new cc.RenderTexture(); target.reset({ width: 64, height: 64 }); camera.targetTexture = target;
        const node = new cc.Node('Raw native Model'); node.parent = scene; node.layer = cc.Layers.Enum.DEFAULT;
        const mesh = jsb.MeshUtils.createMesh({ positions: [-8, -8, 0, 8, -8, 0, -8, 8, 0, 8, 8, 0], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], indices: [0, 1, 2, 2, 1, 3], minPos: new cc.Vec3(-8, -8, 0), maxPos: new cc.Vec3(8, 8, 0) });
        const material = new cc.Material(); material.initialize({ effectName: 'builtin-unlit', defines: { USE_TEXTURE: false, USE_INSTANCING: false } });
        const model = director.root.createModel(cc.renderer.scene.Model); model.node = model.transform = node; model.visFlags = cc.Layers.Enum.DEFAULT;
        model.createBoundingShape(new cc.Vec3(-8, -8, 0), new cc.Vec3(8, 8, 0)); model.initSubModel(0, mesh.renderingSubMeshes[0], material); model.enabled = true; scene.renderScene.addModel(model);
        const lightNodes = [], lights = [];
        for (const z of [20, 30]) {
            const lightNode = new cc.Node('Native point ' + z); lightNode.parent = scene; lightNode.setPosition(0, 0, z);
            const light = new cc.renderer.scene.PointLight(); light.initialize(); light.node = lightNode; light.range = 50; light.update(); scene.renderScene.addPointLight(light); lightNodes.push(lightNode); lights.push(light);
        }
        const passNames = [], addPass = pipeline.addRenderPass, addDescriptor = Object.getOwnPropertyDescriptor(pipeline, 'addRenderPass');
        pipeline.addRenderPass = function (...args) { passNames.push(args[2]); return Reflect.apply(addPass, this, args); };
        function pixels() {
            const bytes = Array.from(target.readPixels()); let count = 0;
            for (let index = 0; index < bytes.length; index += 4) if (Math.max(bytes[index], bytes[index + 1], bytes[index + 2]) > 100) ++count;
            return { count, corner: bytes.slice(0, 4), center: bytes.slice((32 * 64 + 32) * 4, (32 * 64 + 32) * 4 + 4), bytes };
        }
        const oldFloat = pipeline.getMacroBool('CC_USE_FLOAT_OUTPUT'), profiles = {}, lighting = {}, extraModels = [], extraNodes = [], extraMeshes = [], extraLights = [], extraProbes = [];
        try {
            material.setProperty('mainColor', new cc.Color(255, 255, 255, 255)); await nextFrame(); await nextFrame(); await nextFrame();
            const settings = builder._cameraConfigs.settings;
            camera.camera.pipelineSettings = { ...settings, fxaa: { ...settings.fxaa }, fsr: { ...settings.fsr }, bloom: { ...settings.bloom }, toneMapping: { ...settings.toneMapping }, colorGrading: { ...settings.colorGrading } };
            const selected = camera.camera.pipelineSettings;
            for (const [name, hdr, fxaa, fsr, bloomKind] of [['forward', false, false, false], ['fxaa', false, true, false], ['fsr', false, false, true], ['combined-hdr', true, true, true], ['kawase', false, false, false, 0], ['mipmap', false, false, false, 1], ['kawase-hdr', true, false, false, 0], ['mipmap-hdr', true, false, false, 1], ['kawase-combined', true, true, true, 0], ['mipmap-combined', true, true, true, 1]]) {
                selected.fxaa.enabled = fxaa; selected.fxaa.material = materials.FXAA; selected.fsr.enabled = fsr; selected.fsr.material = materials.FSR;
                selected.bloom.enabled = bloomKind !== undefined; selected.bloom.type = bloomKind; selected.bloom.iterations = 2; selected.bloom.threshold = 0.1; selected.bloom.intensity = 0.8; selected.bloom.enableAlphaMask = false;
                selected.bloom.kawaseFilterMaterial = materials.BloomKawase; selected.bloom.mipmapFilterMaterial = materials.BloomMipmap;
                selected.enableShadingScale = fsr; selected.shadingScale = fsr ? 0.5 : 1;
                pipeline.setMacroBool('CC_USE_FLOAT_OUTPUT', hdr); director.root.onGlobalPipelineStateChanged();
                for (const pass of material.passes) check(pass.tryCompile(), 'model shader compile');
                for (const pass of builder._copyAndTonemapMaterial.passes) check(pass.tryCompile(), 'tone shader compile');
                cc.rendering.forceResizeAllWindows(); await nextFrame(); await nextFrame(); await nextFrame();
                check((!fxaa || builder._cameraConfigs.enableFXAA) && (!fsr || builder._cameraConfigs.enableFSR) && Boolean(builder._cameraConfigs.enableHDR) === hdr, 'actual profile configuration: ' + name);
                passNames.length = 0; call(name + '-white', () => director.tick(0.016)); const first = pixels(), passes = passNames.slice();
                check(Boolean(builder._cameraConfigs.enableBloom) === (bloomKind !== undefined), 'actual Bloom configuration: ' + name);
                check(passes.some(value => value.startsWith('cc-bloom-')) === (bloomKind !== undefined), 'actual Bloom passes: ' + name);
                const lightCount = builder._forwardPass.forwardLighting.lights.length; check(lightCount === 2, 'real point-light culling: ' + lightCount);
                check(first.count > 0 && first.count < 4096, 'real Model white pixels: ' + name + ':' + first.count + ' center=' + first.center);
                check(first.corner[3] === 255, 'real Model background alpha: ' + name);
                check(passes.includes('cc-fxaa') === fxaa, 'real FXAA pass selection');
                check(passes.includes('cc-fsr-easu') === fsr && passes.includes('cc-fsr-rcas') === fsr, 'real FSR two-pass chain selection');
                if (hdr) check(passes.includes('cc-tone-mapping'), 'real HDR tone pass');
                material.setProperty('mainColor', new cc.Color(0, 0, 0, 255)); call(name + '-black', () => director.tick(0.016)); const dark = pixels(); check(dark.count === 0, 'real Model black pixels: ' + name + ':' + dark.count);
                material.setProperty('mainColor', new cc.Color(255, 255, 255, 255)); call(name + '-restored', () => director.tick(0.016)); const restored = pixels(); equal(restored.bytes, first.bytes, 'real Model restored pixels: ' + name);
                profiles[name] = { hdr, fxaa, fsr, bloomKind, passes, first, black: dark.count, restored: restored.count, lightCount };
            }

            selected.fxaa.enabled = false; selected.fsr.enabled = false; selected.bloom.enabled = false; selected.enableShadingScale = false; selected.shadingScale = 1;
            pipeline.setMacroBool('CC_USE_FLOAT_OUTPUT', false);
            const ambient = pipeline.pipelineSceneData.ambient; ambient.skyIllum = 0; ambient.skyColor = new cc.Vec4(0,0,0,1); ambient.groundAlbedo = new cc.Vec4(0,0,0,1);
            const lit = materials.Lit; check(lit.effectAsset.name === 'builtin-standard', 'real standard lighting effect');
            model.setSubModelMaterial(0, lit); model.receiveShadow = true; model.castShadow = false;
            director.root.onGlobalPipelineStateChanged(); for (const pass of lit.passes) check(pass.tryCompile(), 'standard effect shader compile');
            const intensity = (value) => { for (const light of lights) { light.luminanceLDR = value; light.luminanceHDR = value; light.update(); } };
            const energy = image => image.bytes.reduce((sum,value,index) => sum + (index % 4 === 3 ? 0 : value), 0);
            intensity(0); cc.rendering.forceResizeAllWindows(); await nextFrame(); await nextFrame(); await nextFrame();
            call('point-unlit', () => director.tick(0.016)); const pointDark = pixels();
            intensity(1000); call('point-lit', () => director.tick(0.016)); const pointLit = pixels();
            check(energy(pointLit) > energy(pointDark) + 1000, 'actual point light contribution: ' + energy(pointDark) + ' -> ' + energy(pointLit));
            intensity(0); call('point-removed', () => director.tick(0.016)); const pointRemoved = pixels(); equal(pointRemoved.bytes, pointDark.bytes, 'point removal restores dark output');
            intensity(1000); call('point-restored', () => director.tick(0.016)); const pointRestored = pixels(); equal(pointRestored.bytes, pointLit.bytes, 'point light restoration');
            lighting.point = { dark: pointDark, lit: pointLit, darkEnergy: energy(pointDark), litEnergy: energy(pointLit), removed: pointRemoved.count, restored: pointRestored.count, effect: lit.effectAsset.name, programs: lit.passes.map(pass => pass.program) };
            intensity(0);
            cameraNode.setPosition(0,0,50); camera.far = 100;
            const sunNode = new cc.Node('Native CSM sun'); sunNode.parent = scene; sunNode.setPosition(0,0,100); sunNode.setRotationFromEuler(-20,-25,0); extraNodes.push(sunNode);
            const sun = new cc.renderer.scene.DirectionalLight(); sun.initialize(); sun.node = sunNode; sun.illuminanceLDR = 1; sun.illuminanceHDR = 65000; sun.shadowEnabled = true; sun.shadowDistance = 100; sun.shadowFixedArea = false; sun.csmLevel = 4; sun.update(); scene.renderScene.addDirectionalLight(sun); scene.renderScene.setMainLight(sun); extraLights.push(sun);
            const shadows = pipeline.pipelineSceneData.shadows; shadows.size = new cc.Vec2(512,512); shadows.enabled = true; shadows.type = 1;
            const blockerNode = new cc.Node('Native shadow caster'); blockerNode.parent = scene; blockerNode.setPosition(-3,0,5); extraNodes.push(blockerNode);
            const boxPositions = [], boxNormals = [], boxIndices = [];
            for (const [normal, corners] of [[[0,0,1],[[-2,-2,2],[2,-2,2],[-2,2,2],[2,2,2]]],[[0,0,-1],[[-2,-2,-2],[-2,2,-2],[2,-2,-2],[2,2,-2]]],[[1,0,0],[[2,-2,-2],[2,2,-2],[2,-2,2],[2,2,2]]],[[-1,0,0],[[-2,-2,-2],[-2,-2,2],[-2,2,-2],[-2,2,2]]],[[0,1,0],[[-2,2,-2],[-2,2,2],[2,2,-2],[2,2,2]]],[[0,-1,0],[[-2,-2,-2],[2,-2,-2],[-2,-2,2],[2,-2,2]]]]) {
                const index = boxPositions.length / 3; for (const corner of corners) { boxPositions.push(...corner); boxNormals.push(...normal); } boxIndices.push(index,index+1,index+2,index+2,index+1,index+3);
            }
            const blockerMesh = jsb.MeshUtils.createMesh({ positions:boxPositions, normals:boxNormals, indices:boxIndices, minPos:new cc.Vec3(-2,-2,-2), maxPos:new cc.Vec3(2,2,2) }); extraMeshes.push(blockerMesh);
            const blocker = director.root.createModel(cc.renderer.scene.Model); blocker.node = blocker.transform = blockerNode; blocker.visFlags = cc.Layers.Enum.DEFAULT; blocker.createBoundingShape(new cc.Vec3(-2,-2,-2), new cc.Vec3(2,2,2)); blocker.initSubModel(0, blockerMesh.renderingSubMeshes[0], lit); blocker.enabled = true; blocker.receiveShadow = false; blocker.castShadow = false; scene.renderScene.addModel(blocker); extraModels.push(blocker);
            director.root.onGlobalPipelineStateChanged(); for (const pass of lit.passes) check(pass.tryCompile(), 'CSM standard shader compile'); cc.rendering.forceResizeAllWindows(); await nextFrame(); await nextFrame(); await nextFrame();
            passNames.length = 0; call('csm-no-caster', () => director.tick(0.016)); const shadowOff = pixels(), shadowPasses = passNames.slice();
            check(builder._cameraConfigs.enableMainLightShadowMap === true, 'actual CSM enabled'); check(shadowPasses.filter(name => name === 'default').length >= 2, 'actual CSM render pass');
            blocker.castShadow = true; call('csm-caster', () => director.tick(0.016)); const shadowOn = pixels();
            let difference = 0; for (let index = 0; index < shadowOn.bytes.length; ++index) if (shadowOn.bytes[index] !== shadowOff.bytes[index]) ++difference;
            check(difference > 0, 'actual caster changes shadow pixels: ' + JSON.stringify({off:energy(shadowOff),on:energy(shadowOn),count:shadowOff.count,csm:pipeline.pipelineSceneData.csmSupported,shadowType:shadows.type,macro:pipeline.getMacroInt('CC_SHADOW_TYPE'),receive:model.receiveShadow,cast:blocker.castShadow}));
            blocker.castShadow = false; call('csm-removed', () => director.tick(0.016)); const shadowRemoved = pixels(); equal(shadowRemoved.bytes, shadowOff.bytes, 'caster removal restores pixels');
            blocker.castShadow = true; call('csm-restored', () => director.tick(0.016)); const shadowRestored = pixels(); equal(shadowRestored.bytes, shadowOn.bytes, 'caster restoration');
            lighting.csm = { off: shadowOff, on: shadowOn, difference, passes: shadowPasses, csmSupported: pipeline.pipelineSceneData.csmSupported, levels: sun.csmLevel };

            cameraNode.setRotationFromEuler(-20,0,0); camera.camera.update(true);
            const probeNode = new cc.Node('Native planar probe'); probeNode.parent = scene; probeNode.setPosition(0,-10,0); extraNodes.push(probeNode);
            const probeCameraNode = new cc.Node('Native planar camera'); probeCameraNode.parent = scene; extraNodes.push(probeCameraNode);
            const probe = new cc.renderer.scene.ReflectionProbe(0); probe.initialize(probeNode, probeCameraNode); probe.probeType = 1; probe.visibility = cc.Layers.Enum.DEFAULT;
            probe.realtimePlanarTexture.resize(64,64); probe.camera.detachCamera(); probe.camera.window = probe.realtimePlanarTexture.window; probe.camera.attachToScene(scene.renderScene);
            camera.camera.cameraUsage = cc.renderer.scene.CameraUsage.GAME_VIEW;
            probe.camera.visibility = cc.Layers.Enum.DEFAULT;
            const projectionChecks = [], clipMin = director.root.device.capabilities.clipSpaceMinZ;
            const multiply = (a,b) => { const out = new cc.Mat4(); cc.Mat4.multiply(out,a,b); return out; };
            const matrixError = (a,b) => Math.max(...Array.from({length:16},(_,index) => Math.abs(a['m'+String(index).padStart(2,'0')]-b['m'+String(index).padStart(2,'0')])));
            const transform = (matrix,point) => Array.from({length:4},(_,row) => point.reduce((sum,value,col) => sum + matrix['m'+String(col*4+row).padStart(2,'0')]*value,0));
            for (const type of [cc.Camera.ProjectionType.ORTHO,cc.Camera.ProjectionType.PERSPECTIVE]) for (const [normal,point] of [[[0,0,-1,-2],[0,0,-2,1]],[[0,-1,-0.25,-10],[0,0,-40,1]],[[0.25,-0.5,-1,-3],[0,0,-3,1]]]) {
                probe.camera.projectionType = type; probe.camera.nearClip = 0.1; probe.camera.farClip = 100; probe.camera.orthoHeight = 32; probe.camera.update(true);
                const originalInverse = cc.Mat4.clone(probe.camera.matProjInv), plane = new cc.Vec4(...normal);
                call('oblique-' + type + '-' + projectionChecks.length, () => probe.camera.calculateObliqueMat(plane));
                const projection = cc.Mat4.clone(probe.camera.matProj), inverse = cc.Mat4.clone(probe.camera.matProjInv), combined = cc.Mat4.clone(probe.camera.matViewProj), combinedInverse = cc.Mat4.clone(probe.camera.matViewProjInv);
                const near = transform(projection,point), far = transform(projection,transform(originalInverse,[Math.sign(normal[0]),Math.sign(normal[1]),1,1]));
                const nearNdc = near[2]/near[3], farNdc = far[2]/far[3], inverseError = matrixError(multiply(projection,inverse),new cc.Mat4()), combinedError = matrixError(multiply(projection,probe.camera.matView),combined), combinedInverseError = matrixError(multiply(combined,combinedInverse),new cc.Mat4());
                const fixed = Math.abs(nearNdc-clipMin)<0.0001 && Math.abs(farNdc-1)<0.0001 && inverseError<0.0001 && combinedError<0.0001 && combinedInverseError<0.001;
                check(fixed === (mode !== 'BEFORE'), 'actual oblique near/far/cache invariants: ' + JSON.stringify({type,normal,nearNdc,farNdc,inverseError,combinedError,combinedInverseError}));
                projectionChecks.push({type,normal,nearNdc,farNdc,inverseError,combinedError,combinedInverseError,fixed,clipMin});
            }
            probe.renderPlanarReflection(camera.camera); probe.needRender = true;
            let manager = state.legacy.internal.reflectionProbeManager; const originalManager = Object.getOwnPropertyDescriptor(state.legacy.internal, 'reflectionProbeManager');
            const needsLegacyAdapter = mode !== 'ON' || profile === 'unknown'; probe.enable();
            const registration = { probe, manager, adapter:false, originalManager }; extraProbes.push(registration);
            passNames.length = 0; call('reflection-native-registry', () => director.tick(0.016)); const registryPasses = passNames.slice(), registryRendered = registryPasses.filter(name => name === 'default').length >= 3;
            check(registryRendered === !needsLegacyAdapter, 'native registry without legacy manager: ' + JSON.stringify({registryRendered,needsLegacyAdapter,passes:registryPasses}));
            if (!manager && needsLegacyAdapter) {
                manager = { _probes:[probe], getProbes() { return this._probes; } }; registration.adapter = true;
                Object.defineProperty(state.legacy.internal, 'reflectionProbeManager', { configurable:true, writable:true, value:manager });
            } else if (manager) manager.register(probe);
            registration.manager = manager;
            cc.rendering.forceResizeAllWindows(); await nextFrame(); await nextFrame(); await nextFrame();
            const reflectionPixels = () => { const bytes = Array.from(probe.realtimePlanarTexture.readPixels()); return { bytes, sum:bytes.reduce((sum,value,index) => sum + (index % 4 === 3 ? 0 : value),0) }; };
            passNames.length = 0; call('reflection-lit', () => director.tick(0.016)); const reflectionLit = reflectionPixels(), reflectionPasses = passNames.slice();
            check(builder._cameraConfigs.enablePlanarReflectionProbe === true, 'actual planar reflection enabled'); check(reflectionPasses.filter(name => name === 'default').length >= 3, 'actual reflection and CSM passes');
            lit.setProperty('mainColor', new cc.Color(0,0,0,255)); call('reflection-black', () => director.tick(0.016)); const reflectionBlack = reflectionPixels();
            const reflectionColorObserved = reflectionLit.bytes.some((value,index) => value !== reflectionBlack.bytes[index]);
            check(reflectionColorObserved === (mode !== 'BEFORE'), 'actual reflection target observes model color: ' + JSON.stringify({lit:reflectionLit.sum,black:reflectionBlack.sum,first:reflectionLit.bytes.slice(0,4),center:reflectionLit.bytes.slice((32*64+32)*4,(32*64+32)*4+4),position:[probeCameraNode.worldPosition.x,probeCameraNode.worldPosition.y,probeCameraNode.worldPosition.z],rotation:[probeCameraNode.worldRotation.x,probeCameraNode.worldRotation.y,probeCameraNode.worldRotation.z,probeCameraNode.worldRotation.w],forward:[probeCameraNode.forward.x,probeCameraNode.forward.y,probeCameraNode.forward.z],size:[probe.camera.width,probe.camera.height],programs:lit.passes.map(pass => pass.program),proj:probe.camera.projectionType,passes:reflectionPasses}));
            lit.setProperty('mainColor', new cc.Color(255,255,255,255)); call('reflection-restored', () => director.tick(0.016)); const reflectionRestored = reflectionPixels(); equal(reflectionRestored.bytes, reflectionLit.bytes, 'actual reflection restoration');
            lighting.reflection = { projectionChecks, reflectionColorObserved, lit:reflectionLit, black:reflectionBlack, passes:reflectionPasses, nativeProbe:true, cameraScene:probe.camera.scene === scene.renderScene, legacyAdapter:registration.adapter, managerAbsent:!manager, registryRendered, registryPasses, width:probe.realtimePlanarTexture.width, height:probe.realtimePlanarTexture.height };
        } finally {
            pipeline.setMacroBool('CC_USE_FLOAT_OUTPUT', oldFloat); if (addDescriptor) Object.defineProperty(pipeline, 'addRenderPass', addDescriptor); else delete pipeline.addRenderPass;
            for (const entry of extraProbes) { const {probe,manager} = entry; if (entry.adapter) { if (entry.originalManager) Object.defineProperty(state.legacy.internal,'reflectionProbeManager',entry.originalManager); else delete state.legacy.internal.reflectionProbeManager; } else if (manager) manager.unregister(probe); probe.disable(); probe.destroy(); }
            for (const value of extraModels) { scene.renderScene.removeModel(value); director.root.destroyModel(value); }
            for (const value of extraLights) { scene.renderScene.unsetMainLight(value); scene.renderScene.removeDirectionalLight(value); value.destroy(); }
            for (const value of extraNodes) value.destroy(); for (const value of extraMeshes) value.destroy();
            scene.renderScene.removeModel(model); director.root.destroyModel(model); node.destroy(); cameraNode.destroy(); await nextFrame(); mesh.destroy(); material.destroy(); target.destroy();
            for (const light of lights) { scene.renderScene.removePointLight(light); light.destroy(); } for (const lightNode of lightNodes) lightNode.destroy();
        }
        check(state.sourceProbeCalls === 0, 'unexpected user source/metadata probe');
        check(state.loaderCalls === 0, 'unexpected loader lookup');
        check(profile !== 'bloom-override' || state.bloomOverridePreserved && state.userReads > 0, 'user Bloom override preserved');
        check(profile !== 'shadow-override' || state.shadowOverridePreserved && state.userReads > 0, 'user shadow override preserved');
        const result = { mode, profile, shadowSelection, shadowParityCases, shadowOverridePreserved: state.shadowOverridePreserved === true, bloomOverridePreserved: state.bloomOverridePreserved === true, bloomSelection, parityCases, selection, viewSelection, assets, observations, profiles, lighting, sourceProbeCalls: state.sourceProbeCalls, loaderCalls: state.loaderCalls, copiedPreserved: state.copiedPreserved === true, overridePreserved: state.overridePreserved === true, userGetterObserved: state.userReads > 0, usesRawNativeModel: true, addsRendererComponents: false };
        const marker = jsb.fileUtils.getWritablePath() + 'builtin-shadow-restarted', restarted = jsb.fileUtils.isFileExist(marker), id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify(result), marker + '.' + id + '.json'); console.log('BUILTIN_SHADOW ' + JSON.stringify({ id }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
