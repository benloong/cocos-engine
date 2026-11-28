function installBuiltinPostDrawObserver(variant) {
    const original = jsb.Node._installNativeShell, state = globalThis.__builtinPostDraw = { lookupCalls: 0, sqrtCalls: 0, sqrtGetterCalls: 0, sqrtProbeCalls: 0, sourceProbeCalls: 0 };
    if (variant === 'intrinsics') { const sqrt = Math.sqrt; Math.sqrt = function sqrtOverride(value) { ++state.sqrtCalls; return Reflect.apply(sqrt, undefined, [value]); }; Math.sqrt.toString = function () { ++state.sourceProbeCalls; throw Error('custom toString must not be called'); }; }
    if (variant === 'getter') { const sqrt = Math.sqrt; Object.defineProperty(Math, 'sqrt', { configurable: true, get() { ++state.sqrtGetterCalls; return sqrt; } }); }
    if (original?.length !== 5) return;
    const wrapped = function (...args) {
        const result = Reflect.apply(original, this, args);
        if (args[1]?.rootAssetView) state.legacy = args[1].rootAssetView.legacy;
        if (args[1]?.renderSceneView) state.sceneGetter = args[1].renderSceneView.descriptors.mainLight.get;
        if (args[1]?.renderPipelineServices) {
            const set = result.setBuilder;
            result.setBuilder = new Proxy(set, { apply(target, receiver, values) {
                if (values[0] === 'Builtin' && !state.done) {
                    state.original = Object.getOwnPropertyDescriptors(Object.getPrototypeOf(values[1]));
                    state.ui = Object.getOwnPropertyDescriptors(Object.getPrototypeOf(values[1]._uiPass));
                    state.forward = Object.getOwnPropertyDescriptors(Object.getPrototypeOf(values[1]._forwardPass));
                    state.lighting = Object.getOwnPropertyDescriptors(Object.getPrototypeOf(values[1]._forwardPass.forwardLighting));
                    state.post = Object.fromEntries(['_toneMappingPass', '_fxaaPass', '_fsrPass'].map(name => [name, Object.getOwnPropertyDescriptors(Object.getPrototypeOf(values[1][name]))]));
                    const geometry = state.legacy.geometry;
                    state.geometry = { sphere: Object.getOwnPropertyDescriptors(geometry.Sphere), spherePrototype: Object.getOwnPropertyDescriptors(geometry.Sphere.prototype), box: Object.getOwnPropertyDescriptors(geometry.AABB), boxPrototype: Object.getOwnPropertyDescriptors(geometry.AABB.prototype), vector: Object.getOwnPropertyDescriptors(state.legacy.Vec3), vectorPrototype: Object.getOwnPropertyDescriptors(state.legacy.Vec3.prototype), intersect: Object.getOwnPropertyDescriptors(geometry.intersect) };
                }
                if (values[0] !== 'Builtin' || variant !== 'loader') { const before = state.sqrtGetterCalls; try { return Reflect.apply(target, receiver, values); } finally { state.sqrtProbeCalls += state.sqrtGetterCalls - before; } }
                const descriptor = Object.getOwnPropertyDescriptor(System, 'get'), get = System.get;
                try {
                    Object.defineProperty(System, 'get', { configurable: true, value(...args) { ++state.lookupCalls; return Reflect.apply(get, this, args); } });
                    return Reflect.apply(target, receiver, values);
                } finally { if (descriptor) Object.defineProperty(System, 'get', descriptor); else delete System.get; }
            } });
        }
        return result;
    };
    Object.defineProperty(wrapped, 'length', { value: original.length }); jsb.Node._installNativeShell = wrapped;
}
function installBuiltinPostDrawFixture(cc, mode, variant) {
    'use strict';
    const { director } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; const scene = new cc.Scene('Builtin render'); director.runSceneImmediate(scene, unloaded, launched);
        setTimeout(() => run(scene).catch(error => { console.error('BUILTIN_POST_DRAW_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run(scene) {
        const check = (value, message) => { if (!value) throw Error(message); }, equal = (a, b, message) => check(JSON.stringify(a) === JSON.stringify(b), message + ': ' + JSON.stringify(a));
        const nativeSource = value => Function.prototype.toString.call(value).includes('[native code]');
        const state = globalThis.__builtinPostDraw; state.done = true;
        const builder = cc.rendering.getCustomPipeline('Builtin'), proto = Object.getPrototypeOf(builder), original = state.original || Object.getOwnPropertyDescriptors(proto), ui = builder._uiPass, originalUi = state.ui || Object.getOwnPropertyDescriptors(Object.getPrototypeOf(ui));
        const native = ['ON', 'BEFORE', 'OLD'].includes(mode) && variant !== 'unknown', cases = { simple: nativeSource(proto._buildSimplePipeline), forward: nativeSource(proto._buildForwardPipeline), ui: nativeSource(ui.setup), bridge: nativeSource(jsb.buildRenderPipeline) };
        const previousNative = ['ON', 'BEFORE', 'OLD'].includes(mode);
        check(['simple', 'forward', 'ui'].every(name => cases[name] === (previousNative && variant !== 'unknown')) && cases.bridge === previousNative, 'render implementation selection');
        check(state.lookupCalls === 0, 'unknown loader lookup executed');
        const raw = Symbol('render'), observations = [], driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const forwardPass = builder._forwardPass, lighting = forwardPass.forwardLighting;
        const originalForward = state.forward || Object.getOwnPropertyDescriptors(Object.getPrototypeOf(forwardPass));
        const originalLighting = state.lighting || Object.getOwnPropertyDescriptors(Object.getPrototypeOf(lighting));
        const originalPost = state.post || Object.fromEntries(['_toneMappingPass', '_fxaaPass', '_fsrPass'].map(name => [name, Object.getOwnPropertyDescriptors(Object.getPrototypeOf(builder[name]))]));
        const forwardCases = { setup: nativeSource(forwardPass.setup), radiance: nativeSource(forwardPass._addForwardRadiancePasses), main: nativeSource(forwardPass._buildForwardMainLightPass), single: nativeSource(forwardPass._addForwardSingleRadiancePass), multiple: nativeSource(forwardPass._addForwardMultipleRadiancePasses), planar: nativeSource(forwardPass._addPlanarShadowQueue), probes: nativeSource(forwardPass._tryAddReflectionProbePasses), lighting: Object.keys(originalLighting).filter(name => name !== 'constructor').map(name => [name, nativeSource(lighting[name])]), post: Object.keys(originalPost).map(name => [name, nativeSource(builder[name].setup)]) };
        check(Object.values(forwardCases).slice(0, 7).every(value => value === native) && forwardCases.lighting.every(([, value]) => value === native) && forwardCases.post.every(([, value]) => value === native), 'Forward/light/post implementation selection: ' + JSON.stringify(forwardCases));
        const lightTypes = [cc.renderer.scene.LightType.SPHERE, cc.renderer.scene.LightType.SPOT, cc.renderer.scene.LightType.POINT, cc.renderer.scene.LightType.RANGED_DIRECTIONAL, -1];
        const geometryNative = ['ON', 'BEFORE'].includes(mode) && !['unknown', 'sdk', 'intrinsics', 'getter'].includes(variant), geometry = cc.geometry;
        const geometryOwners = { sphere: geometry.Sphere, spherePrototype: geometry.Sphere.prototype, box: geometry.AABB, boxPrototype: geometry.AABB.prototype, vector: cc.Vec3, vectorPrototype: cc.Vec3.prototype, intersect: geometry.intersect };
        const originalGeometry = state.geometry || Object.fromEntries(Object.entries(geometryOwners).map(([name, value]) => [name, Object.getOwnPropertyDescriptors(value)]));
        const geometryMethods = [['sphere', 'set'], ['spherePrototype', 'center', 'get'], ['spherePrototype', 'center', 'set'], ['spherePrototype', 'radius', 'get'], ['spherePrototype', 'radius', 'set'], ['vector', 'dot'], ['vector', 'squaredDistance'], ['vector', 'transformMat4'], ['vector', 'transformMat3'], ['vectorPrototype', 'length'], ['box', 'transform'], ['boxPrototype', 'transform'], ['intersect', 'aabbPlane'], ['intersect', 'spherePlane'], ['intersect', 'aabbFrustum'], ['intersect', 'sphereFrustum']];
        const geometryCases = Object.fromEntries(geometryMethods.map(([owner, name, slot = 'value']) => [owner + '.' + name + '.' + slot, nativeSource(Object.getOwnPropertyDescriptor(geometryOwners[owner], name)[slot])]));
        check(Object.values(geometryCases).every(value => value === geometryNative), 'geometry implementation selection: ' + JSON.stringify(geometryCases));
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const sceneGetter = Object.getOwnPropertyDescriptor(jsb.RenderScene.prototype, 'mainLight').get;
        check(nativeSource(sceneGetter) === previousNative, 'RenderScene getter selection');
        function sceneRead(getter, fail) {
            const trace = [], owner = { get getMainLight() { trace.push('get'); if (fail) throw raw; return function (...args) { check(this === owner && args.length === 0, 'main light receiver/arguments'); trace.push('call'); return raw; }; } };
            let returned, error; try { returned = Reflect.apply(getter, owner, []); } catch (value) { error = value; } return { trace, returned: returned === raw, failed: error === raw };
        }
        for (const failed of [false, true]) equal(call('scene-light-' + failed, () => sceneRead(sceneGetter, failed)), sceneRead(state.sceneGetter || sceneGetter, failed), 'scene main light getter/callback/raw exception');
        const buildDescriptor = Object.getOwnPropertyDescriptor(director, 'buildRenderPipeline'), bridgeOrder = [];
        try {
            Object.defineProperty(director, 'buildRenderPipeline', { configurable: true, get() { bridgeOrder.push('get'); return function (...args) { check(this === director && args.length === 0, 'actual Director callback receiver/arguments'); bridgeOrder.push('call'); return raw; }; } });
            check(call('bridge-override', () => jsb.buildRenderPipeline.call({})) === undefined, 'bridge ignores callback result'); equal(bridgeOrder, ['get', 'call'], 'actual callback lookup');
            Object.defineProperty(director, 'buildRenderPipeline', { configurable: true, get() { throw raw; } });
            const failed = attempt('bridge-failure', () => jsb.buildRenderPipeline()); check(failed.threw && failed.error === raw, 'bridge raw getter failure');
        } finally { if (buildDescriptor) Object.defineProperty(director, 'buildRenderPipeline', buildDescriptor); else delete director.buildRenderPipeline; }
        function simple(method, flag, profiler, instrumented, fail) {
            const trace = [], reads = [], configs = { colorName: 'color', depthStencilName: 'depth', enableProfiler: profiler }, view = {}, color = {};
            const camera = { window: { width: 100.9, height: 60.3 }, viewport: { x: -0.01, y: 0.25, width: 0.5, height: 0.75, get z() { throw raw; }, get w() { throw raw; } }, clearFlag: flag, clearDepth: 0.25, clearStencil: 3, clearColor: { x: 0.2, y: 0.3, z: 0.4, w: 1 } };
            const receiver = { _cameraConfigs: configs, _viewport: view, _clearColor: color };
            const normalized = arg => arg === camera ? 'camera' : arg === view ? { ...view } : arg === color ? { ...color } : arg;
            const queue = { addScene(...args) { check(this === queue, 'scene receiver'); trace.push(['scene', ...args.map(normalized)]); return raw; } };
            const pass = { addRenderTarget(...args) { check(this === pass, 'target receiver'); trace.push(['target', ...args.map(normalized)]); if (fail) throw raw; }, addDepthStencil(...args) { trace.push(['depth', ...args]); }, setViewport(value) { check(value === view, 'viewport identity'); trace.push(['viewport', { ...value }]); }, addQueue(...args) { trace.push(['queue', ...args]); return queue; } };
            const pipeline = { addRenderPass(...args) { check(this === pipeline, 'pipeline receiver'); trace.push(['pass', ...args]); return pass; } };
            const wrap = (value, prefix, seen = new WeakSet()) => {
                if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype || seen.has(value)) return value;
                seen.add(value);
                for (const field of Reflect.ownKeys(value)) {
                    const descriptor = Object.getOwnPropertyDescriptor(value, field); if (!('value' in descriptor)) continue;
                    let current = descriptor.value; wrap(current, prefix + '.' + String(field), seen);
                    Object.defineProperty(value, field, { configurable: descriptor.configurable, enumerable: descriptor.enumerable, get() { reads.push('get:' + prefix + '.' + String(field)); return current; }, set(next) { reads.push('set:' + prefix + '.' + String(field)); current = next; } });
                }
                return value;
            };
            let value, error;
            try {
                if (instrumented) {
                    for (const name of ['left', 'top', 'width', 'height']) view[name] = undefined;
                    for (const name of ['x', 'y', 'z', 'w']) color[name] = undefined;
                    value = method.call(wrap(receiver, 'owner'), pipeline, wrap(camera, 'camera'));
                } else value = method.call(receiver, pipeline, camera);
            } catch (thrown) { error = thrown; }
            return { trace, reads, view, color, statistics: pass.showStatistics, returned: value === undefined, error };
        }
        for (const [index, flag] of [0, 1, 2, 4, 7, 8, NaN, '7', 1n, raw].entries()) {
            const before = simple(original._buildSimplePipeline.value, flag, true), after = call('simple-flags-' + index, () => simple(proto._buildSimplePipeline, flag, true));
            check(Boolean(before.error) === Boolean(after.error), 'clear mask error parity');
            if (before.error) check(before.error.constructor === after.error.constructor, 'clear mask error type');
            equal({ ...after, error: undefined }, { ...before, error: undefined }, 'pass/queue/scene and clear flags');
        }
        const partialBefore = simple(original._buildSimplePipeline.value, 7, false, false, true), partialAfter = call('simple-partial-failure', () => simple(proto._buildSimplePipeline, 7, false, false, true));
        check(partialAfter.error === raw && partialBefore.error === raw, 'raw render target error'); equal(partialAfter.trace, partialBefore.trace, 'failed target prevents later work');
        const getterBefore = simple(original._buildSimplePipeline.value, 0, false, true), getterAfter = call('simple-getter-order', () => simple(proto._buildSimplePipeline, 0, false, true));
        equal(getterAfter.reads, getterBefore.reads, 'actual receiver and camera getter order'); check(!getterAfter.error && !getterBefore.error, 'getter callbacks completed');
        const mathDescriptors = Object.fromEntries(['max', 'floor', 'round'].map(name => [name, Object.getOwnPropertyDescriptor(Math, name)]));
        function mathOrder(method) {
            const trace = []; try { for (const name of ['max', 'floor', 'round']) Object.defineProperty(Math, name, { configurable: true, get() { trace.push(name); return function (...values) { trace.push(name + '-call'); return mathDescriptors[name].value(...values); }; } }); simple(method, 0, false); } finally { for (const name of Object.keys(mathDescriptors)) Object.defineProperty(Math, name, mathDescriptors[name]); } return trace;
        }
        equal(call('simple-math-order', () => mathOrder(proto._buildSimplePipeline)), mathOrder(original._buildSimplePipeline.value), 'Math receiver lookup/call order');
        function forward(method, fail) {
            const trace = [], contextValues = [], camera = {}, pipeline = {}, configs = {}, cameraConfigs = { remainingPasses: 0 }, receiver = { _configs: configs, _cameraConfigs: cameraConfigs };
            const first = { getRenderOrder() { trace.push('first-order'); return 1; }, get setup() { trace.push('first-get'); return function (p, c, s, selected, context, previous) { check(this === first && p === pipeline && c === configs && s === cameraConfigs && selected === camera && previous === undefined, 'first setup arguments'); check(Reflect.ownKeys(context).join() === 'colorName,depthStencilName' && context.colorName === '' && context.depthStencilName === '', 'fresh pipeline context'); contextValues.push(context); context.colorName = 'rendered'; trace.push('first'); if (fail) throw raw; return raw; }; } };
            const second = { getRenderOrder() { trace.push('second-order'); return 2; }, setup(p, c, s, selected, context, previous) { check(context === contextValues[0] && context.colorName === 'rendered' && previous === raw, 'context and previous pass identity'); trace.push('second'); return false; } };
            let error, value; try { value = method.call(receiver, pipeline, camera, {}, [second, first]); } catch (thrown) { error = thrown; }
            return { trace, returned: value === undefined, error };
        }
        for (const failed of [false, true]) {
            const before = forward(original._buildForwardPipeline.value, failed), after = call('forward-' + failed, () => forward(proto._buildForwardPipeline, failed)); equal(after.trace, before.trace, 'forward stable order and setup getters'); check(after.error === before.error && after.returned, 'forward result/raw error');
        }
        const iteratorTrace = [], iterable = { sort(compare) { check(compare.length === 2 && compare.name === '' && !Object.hasOwn(compare, 'prototype'), 'render comparator shape'); let rejected = false; try { Reflect.construct(compare, []); } catch (error) { rejected = error instanceof TypeError; } check(rejected, 'render comparator not constructible'); }, *[Symbol.iterator]() { try { yield { setup() { throw raw; } }; } finally { iteratorTrace.push('close'); } } };
        const failedIteration = attempt('forward-iterator-close', () => proto._buildForwardPipeline.call({ _configs: {}, _cameraConfigs: { remainingPasses: 0 } }, {}, {}, {}, iterable)); check(failedIteration.threw && failedIteration.error === raw && iteratorTrace.join() === 'close', 'render IteratorClose');
        for (const enabled of [false, true]) {
            function invoke(method) { const trace = [], camera = {}, queue = { addScene(selected, flags) { check(selected === camera, 'UI camera'); trace.push(['scene', flags]); } }, pass = { addQueue(...args) { check(this === pass, 'UI pass receiver'); trace.push(['queue', ...args]); return queue; } }; const returned = method.call(ui, {}, {}, { enableProfiler: enabled }, camera, {}, pass); check(returned === pass, 'UI previous pass return'); return { trace, statistics: pass.showStatistics }; }
            equal(call('ui-' + enabled, () => invoke(ui.setup)), invoke(originalUi.setup.value), 'UI queues and statistics');
        }
        function createHarness() {
            const trace = [], reads = [], identities = new WeakMap(); let count = 0;
            const identify = (value, name) => { identities.set(value, name); return value; };
            const encode = value => value && typeof value === 'object' ? identities.get(value) || JSON.parse(JSON.stringify(value)) : typeof value === 'symbol' ? 'raw' : value;
            function pass() {
                const selected = identify({}, 'pass' + count++), queue = identify({}, 'queue' + count++);
                for (const name of ['addScene', 'addFullscreenQuad', 'useLightFrustum', 'setViewport']) queue[name] = function (...args) { trace.push([identities.get(queue), name, ...args.map(encode)]); return queue; };
                for (const name of ['addRenderTarget', 'addDepthStencil', 'setViewport', 'addTexture', 'setVec2', 'setVec4', 'setFloat', 'resolveRenderTarget']) selected[name] = function (...args) { check(this === selected, name + ' pass receiver'); trace.push([identities.get(selected), name, ...args.map(encode)]); };
                selected.addQueue = function (...args) { trace.push([identities.get(selected), 'addQueue', ...args.map(encode)]); return queue; };
                let name; Object.defineProperty(selected, 'name', { configurable: true, get() { return name; }, set(value) { name = value; trace.push(['name', value]); } }); return selected;
            }
            const pipeline = identify({ setVec4(...args) { trace.push(['setVec4', ...args.map(encode)]); }, addRenderPass(...args) { trace.push(['addRenderPass', ...args.map(encode)]); return pass(); }, addMultisampleRenderPass(...args) { trace.push(['addMultisampleRenderPass', ...args.map(encode)]); return pass(); } }, 'pipeline');
            const instrument = (object, prefix, seen = new WeakSet()) => {
                if (!object || typeof object !== 'object' || Object.getPrototypeOf(object) !== Object.prototype || seen.has(object)) return object;
                seen.add(object);
                for (const name of Reflect.ownKeys(object)) {
                    const descriptor = Object.getOwnPropertyDescriptor(object, name); if (!('value' in descriptor)) continue;
                    let current = descriptor.value; instrument(current, prefix + '.' + String(name), seen);
                    Object.defineProperty(object, name, { configurable: true, enumerable: descriptor.enumerable, get() { reads.push('get:' + prefix + '.' + String(name)); return current; }, set(value) { reads.push('set:' + prefix + '.' + String(name)); current = value; } });
                }
                return object;
            };
            return { trace, reads, identify, encode, pass, pipeline, instrument };
        }
        function setupTrace(method, scaled, remaining, instrumented, failed) {
            const h = createHarness(), platform = h.identify({}, 'platform'), light = h.identify({}, 'light'), camera = h.identify({ window: { renderWindowId: 7 }, scene: { mainLight: light }, frustum: {} }, 'camera');
            const settings = { platform, mobileMaxSpotLightShadowMaps: 2 }, configs = { remainingPasses: remaining, enableMainLightShadowMap: true, enableSingleForwardPass: true, enableShadingScale: scaled, enableMSAA: false, enableStoreSceneDepth: false, colorName: 'color', depthStencilName: 'depth', width: 100, height: 60, nativeWidth: 200, nativeHeight: 120, copyAndTonemapMaterial: h.identify({}, 'material') }, context = { colorName: '', depthStencilName: '' };
            const owner = { forwardLighting: { cullLights(...args) { h.trace.push(['cull', ...args.map(h.encode)]); if (failed) throw raw; }, addSpotlightShadowPasses(...args) { h.trace.push(['spot', ...args.map(h.encode)]); } }, _addCascadedShadowMapPass(...args) { h.trace.push(['csm', ...args.map(h.encode)]); }, _tryAddReflectionProbePasses(...args) { h.trace.push(['probes', ...args.map(h.encode)]); }, _addForwardRadiancePasses(...args) { h.trace.push(['radiance', ...args.map(h.encode)]); return h.pass(); } };
            if (instrumented) { h.instrument(owner, 'owner'); h.instrument(settings, 'settings'); h.instrument(configs, 'configs'); h.instrument(camera, 'camera'); h.instrument(context, 'context'); }
            let returned, error; try { returned = method.call(owner, h.pipeline, settings, configs, camera, context); } catch (value) { error = value; }
            const reads = h.reads.slice(); return { trace: h.trace, reads, context: { ...context }, remaining: configs.remainingPasses, returned: h.encode(returned), rawError: error === raw, failed: Boolean(error) };
        }
        for (const [index, values] of [[false, 1, false, false], [true, 1, false, false], [false, 2, false, false], [true, 2, true, false], [false, 1, true, true]].entries()) {
            const before = setupTrace(originalForward.setup.value, ...values), after = call('forward-setup-' + index, () => setupTrace(forwardPass.setup, ...values)); equal(after, before, 'Forward setup context/callback/getter/error order');
        }
        function radianceTrace(methods, single, msaa, instrumented) {
            const h = createHarness(), light = h.identify({}, 'light'), camera = h.identify({ clearColor: { x: 0.1, y: 0.2, z: 0.3, w: 1 }, viewport: { x: 0.1, y: 0.2, width: 0.5, height: 0.75, get z() { throw raw; }, get w() { throw raw; } }, clearFlag: 7, clearDepth: 0.25, clearStencil: 3, geometryRenderer: true }, 'camera');
            const settings = { mobileMaxSpotLightShadowMaps: 2 }, configs = { enableSingleForwardPass: single, enableMSAA: msaa, settings: { msaa: { sampleCount: 4 } }, enableMainLightPlanarShadowMap: true, enableMainLightShadowMap: true, colorName: 'color', depthStencilName: 'depth' };
            const owner = { _viewport: { left: 0, top: 0, width: 0, height: 0 }, _clearColor: { x: 0, y: 0, z: 0, w: 0 }, forwardLighting: { addLightQueues(...args) { h.trace.push(['lights', ...args.map(h.encode)]); }, isMultipleLightPassesNeeded() { h.trace.push(['multiple']); return true; }, addLightPasses(...args) { h.trace.push(['passes', ...args.map(h.encode)]); return args[9]; } } };
            for (const name of ['_addForwardRadiancePasses', '_addForwardSingleRadiancePass', '_addForwardMultipleRadiancePasses', '_buildForwardMainLightPass', '_addPlanarShadowQueue']) owner[name] = methods[name];
            if (instrumented) { h.instrument(owner, 'owner'); h.instrument(configs, 'configs'); h.instrument(settings, 'settings'); h.instrument(camera, 'camera'); }
            const returned = owner._addForwardRadiancePasses(h.pipeline, settings, configs, 7, camera, 100, 60, light, 'color', 'depth', !msaa, cc.gfx.StoreOp.STORE);
            const reads = h.reads.slice(); return { trace: h.trace, reads, viewport: { ...owner._viewport }, color: { ...owner._clearColor }, returned: h.encode(returned) };
        }
        for (const [index, values] of [[false, false, false], [true, false, false], [true, true, false], [false, false, true], [true, true, true]].entries()) {
            const names = ['_addForwardRadiancePasses', '_addForwardSingleRadiancePass', '_addForwardMultipleRadiancePasses', '_buildForwardMainLightPass', '_addPlanarShadowQueue'];
            equal(call('forward-radiance-' + index, () => radianceTrace(Object.fromEntries(names.map(name => [name, forwardPass[name]])), ...values)), radianceTrace(Object.fromEntries(names.map(name => [name, originalForward[name].value])), ...values), 'actual radiance/MSAA/queue/viewport/getter composition');
        }
        function postTrace(method, name, enabled, remaining, scaled, instrumented) {
            const h = createHarness(), material = h.identify({}, 'material'), context = { colorName: scaled ? 'ScaledLdrColor0_7' : 'LdrColor0_7', depthStencilName: 'depth' };
            const settings = { fxaa: { material }, fsr: { material } }, configs = { settings, enableToneMapping: enabled, enableFXAA: enabled, enableFSR: enabled, remainingPasses: remaining, renderWindowId: 7, enableShadingScale: scaled, width: 100, height: 60, nativeWidth: 100, nativeHeight: 60, colorName: 'color', copyAndTonemapMaterial: material };
            const owner = {};
            for (const helper of ['_addCopyAndTonemapPass', '_addFxaaPass', '_addFsrPass']) owner[helper] = function (...args) { h.trace.push([helper, ...args.map(h.encode)]); return h.pass(); };
            if (instrumented) { h.instrument(owner, 'owner'); h.instrument(configs, 'configs'); h.instrument(context, 'context'); }
            const returned = method.call(owner, h.pipeline, {}, configs, {}, context, raw), reads = h.reads.slice();
            return { trace: h.trace, reads, context: { ...context }, remaining: configs.remainingPasses, returned: h.encode(returned) };
        }
        for (const name of ['_toneMappingPass', '_fxaaPass', '_fsrPass']) for (const [index, values] of [[false, 1, false, false], [true, 1, false, false], [true, 1, true, false], [true, 2, false, true], [true, 2, true, true]].entries()) {
            equal(call('post-' + name + '-' + index, () => postTrace(builder[name].setup, name, ...values)), postTrace(originalPost[name].setup.value, name, ...values), 'post setup counter/context/helper/getter order');
        }
        function lightingTrace(methods, name, count, limit, instrumented) {
            const h = createHarness(), camera = h.identify({}, 'camera'), lights = Array.from({ length: count }, (_, index) => h.identify({ type: lightTypes[index] }, 'light' + index));
            const owner = { lights, shadowEnabledSpotLights: lights, ...methods }, pipeline = h.pipeline; pipeline.pipelineSceneData = { shadows: { size: { x: 128, y: 256 } } };
            const pass = h.pass(), viewport = {};
            if (instrumented) { h.instrument(owner, 'owner'); h.instrument(pipeline.pipelineSceneData, 'sceneData'); }
            const args = name === '_addLightQueues' ? [camera, pass] : name === 'addLightQueues' ? [pass, camera, limit] : name === 'addSpotlightShadowPasses' ? [pipeline, camera, limit] : ['color', 'depth', cc.gfx.StoreOp.DISCARD, 7, 100, 60, camera, viewport, pipeline, pass];
            const returned = owner[name](...args); return { trace: h.trace, reads: h.reads.slice(), returned: h.encode(returned) };
        }
        const lightNames = ['_addLightQueues', 'addLightQueues', 'addSpotlightShadowPasses', 'addLightPasses'];
        for (const name of lightNames) for (const [index, values] of [[0, 1, false], [3, 1, false], [5, 0, true], [3, 2, true]].entries()) {
            equal(call('lighting-' + name + '-' + index, () => lightingTrace(Object.fromEntries(lightNames.map(field => [field, lighting[field]])), name, ...values)), lightingTrace(Object.fromEntries(lightNames.map(field => [field, originalLighting[field].value])), name, ...values), 'light queue/shadow/pass/limit/getter order');
        }
        const colorPrototype = Object.getPrototypeOf(forwardPass._clearColor), colorX = Object.getOwnPropertyDescriptor(colorPrototype, 'x');
        function colorSetterTrace(methods) {
            const writes = [];
            try {
                Object.defineProperty(colorPrototype, 'x', { configurable: true, get() { return this.__testX; }, set(value) { writes.push(value); Object.defineProperty(this, '__testX', { value, writable: true, configurable: true }); } });
                const result = lightingTrace(methods, 'addSpotlightShadowPasses', 1, 1, false);
                return { writes, ...result };
            } finally { if (colorX) Object.defineProperty(colorPrototype, 'x', colorX); else delete colorPrototype.x; }
        }
        const nativeColor = call('color-prototype-setter', () => colorSetterTrace(Object.fromEntries(lightNames.map(field => [field, lighting[field]])))), previousColor = colorSetterTrace(Object.fromEntries(lightNames.map(field => [field, originalLighting[field].value])));
        const boundaries = { colorParity: JSON.stringify(nativeColor) === JSON.stringify(previousColor) };
        check(boundaries.colorParity, 'shadow Color constructor setter calibration');
        function defaultParameterTrace(method) {
            const h = createHarness(), trace = [], enumeration = cc.gfx.StoreOp, discard = Object.getOwnPropertyDescriptor(enumeration, 'DISCARD'), renderingNamespace = cc.cclegacy.rendering, queueHint = Object.getOwnPropertyDescriptor(renderingNamespace, 'QueueHint');
            const owner = { _viewport: {}, _clearColor: {}, _addForwardMultipleRadiancePasses() { trace.push('pass'); return h.pass(); } }, camera = { get clearColor() { trace.push('clearColor'); return { x: 0, y: 0, z: 0, w: 1 }; }, viewport: { x: 0, y: 0, width: 1, height: 1 } };
            try {
                Object.defineProperty(enumeration, 'DISCARD', { configurable: true, get() { trace.push('discard'); return discard.value; } });
                if (queueHint.configurable) Object.defineProperty(renderingNamespace, 'QueueHint', { configurable: true, get() { trace.push('queueHint'); return queueHint.get ? queueHint.get.call(renderingNamespace) : queueHint.value; } });
                method.call(owner, h.pipeline, {}, { enableMSAA: false, enableSingleForwardPass: false }, 7, camera, 100, 60, null, 'color', 'depth');
                return { trace, queueHooked: queueHint.configurable };
            } finally { Object.defineProperty(enumeration, 'DISCARD', discard); if (queueHint.configurable) Object.defineProperty(renderingNamespace, 'QueueHint', queueHint); }
        }
        const previousDefault = defaultParameterTrace(originalForward._addForwardRadiancePasses.value), nativeDefault = call('default-store-order', () => defaultParameterTrace(forwardPass._addForwardRadiancePasses));
        boundaries.queueHooked = previousDefault.queueHooked; boundaries.defaultParity = JSON.stringify(previousDefault) === JSON.stringify(nativeDefault); boundaries.defaultBefore = previousDefault.trace; boundaries.defaultAfter = nativeDefault.trace;
        check(boundaries.defaultParity || mode === 'BEFORE', 'default StoreOp parameter order');
        function prepareCull(method, sorted, allBaked, fail) {
            const h = createHarness(), owner = { lights: [], shadowEnabledSpotLights: [], _sphere: cc.geometry.Sphere.create(0, 0, 0, 1), _boundingBox: new cc.geometry.AABB(), _rangedDirLightBoundingBox: new cc.geometry.AABB(0, 0, 0, 0.5, 0.5, 0.5) };
            const frustum = new cc.geometry.Frustum(), matrix = new cc.Mat4(), scene = { spotLights: [], sphereLights: [], pointLights: [], rangedDirLights: [] };
            for (const field of ['spotLights', 'sphereLights', 'pointLights']) for (let i = 0; i < 3; ++i) {
                const light = h.identify({ baked: allBaked || i === 2, position: { x: 3 - i, y: 0, z: 0 }, range: 100, shadowEnabled: i < 2 }, field + i); scene[field].push(light);
            }
            if (!allBaked) scene.rangedDirLights.push(h.identify({ node: { getWorldMatrix() { return matrix; } } }, 'ranged'));
            if (fail) Object.defineProperty(scene.spotLights[0], 'position', { get() { throw raw; } });
            const position = sorted ? { x: 0, y: 0, z: 0 } : undefined;
            if (sorted) owner.shadowEnabledSpotLights.sort = function (compare) { check(compare.length === 2 && compare.name === '' && !Object.hasOwn(compare, 'prototype'), 'light comparator shape'); return Array.prototype.sort.call(this, compare); };
            return () => { let error; try { method.call(owner, scene, frustum, position); } catch (value) { error = value; } return { lights: owner.lights.map(h.encode), shadows: owner.shadowEnabledSpotLights.map(h.encode), error: error === raw, failed: Boolean(error) }; };
        }
        for (const [index, values] of [[false, true, false], [false, false, false], [true, false, false], [false, false, true]].entries()) {
            const before = prepareCull(originalLighting.cullLights.value, ...values), after = prepareCull(lighting.cullLights, ...values); equal(call('cull-' + index, after), before(), 'light culling/partition/sort/raw error');
        }
        const probeType = cc.renderer.scene.ProbeType.PLANAR, internal = cc.cclegacy.internal, managerDescriptor = Object.getOwnPropertyDescriptor(internal, 'reflectionProbeManager');
        function probeTrace(method, enabled, fail) {
            const h = createHarness(), reads = [], configs = { enablePlanarReflectionProbe: enabled, radianceFormat: cc.gfx.Format.RGBA8 }, sourceCamera = h.identify({}, 'source-camera');
            const probes = Array.from({ length: 7 }, (_, i) => h.identify({ needRender: i !== 0, renderArea() { h.trace.push(['area', i]); return { x: 32.5, y: 16.5 }; }, probeType, camera: h.identify({}, 'probe-camera' + i), realtimePlanarTexture: { window: h.identify({}, 'window' + i) } }, 'probe' + i));
            const iterable = { *[Symbol.iterator]() { try { yield* probes; } finally { h.trace.push(['close']); } } };
            const manager = { getProbes() { check(this === manager, 'probe manager receiver'); h.trace.push(['getProbes']); return iterable; } };
            h.pipeline.addRenderWindow = (...args) => h.trace.push(['window', ...args.map(h.encode)]); h.pipeline.addDepthStencil = (...args) => h.trace.push(['depth', ...args.map(h.encode)]);
            const owner = { _buildReflectionProbePass(...args) { h.trace.push(['reflection', ...args.map(h.encode)]); if (fail) throw raw; } };
            Object.defineProperty(internal, 'reflectionProbeManager', { configurable: true, value: manager });
            let error; try { method.call(owner, h.pipeline, configs, 7, null, {}, sourceCamera); } catch (value) { error = value; } finally { if (managerDescriptor) Object.defineProperty(internal, 'reflectionProbeManager', managerDescriptor); else delete internal.reflectionProbeManager; }
            return { trace: h.trace, rawError: error === raw, failed: Boolean(error) };
        }
        for (const [index, values] of [[false, false], [true, false], [true, true]].entries()) equal(call('probes-' + index, () => probeTrace(forwardPass._tryAddReflectionProbePasses, ...values)), probeTrace(originalForward._tryAddReflectionProbePasses.value, ...values), 'reflection resources/limit/IteratorClose/raw error');
        const nextFrame = () => new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve));
        const originalMethod = (owner, name, slot = 'value') => originalGeometry[owner][name][slot];
        const exact = (a, b, message) => {
            if (typeof a === 'number' || typeof a === 'bigint' || typeof a === 'symbol' || a === null || typeof a !== 'object') { check(Object.is(a, b), message); return; }
            check(b && typeof b === 'object', message); equal(Reflect.ownKeys(a), Reflect.ownKeys(b), message + ' keys');
            for (const key of Reflect.ownKeys(a)) exact(a[key], b[key], message + '.' + String(key));
        };
        let seed = 0x61c88647;
        const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return seed / 0x10000000; };
        const vectors = Array.from({ length: 96 }, () => ({ a: { x: random(), y: random(), z: random() }, b: { x: random(), y: random(), z: random() }, matrix: Object.fromEntries(Array.from({ length: 16 }, (_, i) => ['m' + String(i).padStart(2, '0'), random()])) }));
        vectors.push(...[0, -0, Infinity, -Infinity, NaN, 1e-300, 1e300, '2', null, undefined, 2n].map(value => ({ a: { x: value, y: value, z: value }, b: { x: value, y: value, z: value }, matrix: Object.fromEntries(Array.from({ length: 16 }, (_, i) => ['m' + String(i).padStart(2, '0'), i % 5 === 0 ? 1 : 0])) })));
        function numericResult(action) { try { return { value: action() }; } catch (error) { return { error: error === raw ? 'raw' : error.constructor.name }; } }
        const vectorSweep = native => vectors.map(({ a, b, matrix }) => {
            const selected = (owner, name) => native ? geometryOwners[owner][name] : originalMethod(owner, name);
            return [numericResult(() => selected('vector', 'dot')(a, b)), numericResult(() => selected('vector', 'squaredDistance')(a, b)), numericResult(() => selected('vectorPrototype', 'length').call(a)), ...[3, 4].map(size => numericResult(() => { const out = {}; check(selected('vector', 'transformMat' + size)(out, a, matrix) === out, 'vector transform identity'); return out; }))];
        });
        const referenceVectors = vectorSweep(false); exact(call('geometry-vector-sweep', () => vectorSweep(true)), referenceVectors, 'vector exact arithmetic/nonfinite/raw errors');
        function matrixTrace(method, size, failed) {
            const trace = [], values = {}, input = {}, matrix = {}, out = {}, selected = {};
            for (const [index, axis] of ['x', 'y', 'z'].entries()) {
                const value = { [Symbol.toPrimitive](hint) { trace.push(['number', axis, hint]); return index + 0.25; } };
                Object.defineProperty(input, axis, { get() { trace.push(['get', axis]); return value; } });
                Object.defineProperty(out, axis, { set(value) { trace.push(['set', axis]); values[axis] = value; if (failed && axis === 'y') throw raw; } });
            }
            for (let i = 0; i < (size === 4 ? 16 : 9); ++i) Object.defineProperty(matrix, 'm' + String(i).padStart(2, '0'), { get() { trace.push(['matrix', i]); return i + 0.5; } });
            const returned = numericResult(() => method(out, input, matrix));
            return { trace, values, error: returned.error, identity: returned.value === out };
        }
        for (const size of [3, 4]) for (const failed of [false, true]) exact(call('geometry-matrix-' + size + '-' + failed, () => matrixTrace(cc.Vec3['transformMat' + size], size, failed)), matrixTrace(originalMethod('vector', 'transformMat' + size), size, failed), 'matrix getter/coercion/partial-write order');
        const shapeCases = vectors.slice(0, 96).map(({ a, b }) => ({ sphere: { _center: a, _radius: Math.abs(b.x) }, box: { center: a, halfExtents: { x: Math.abs(b.x), y: Math.abs(b.y), z: Math.abs(b.z) } }, plane: { n: new cc.Vec3(b.x, b.y, b.z), d: b.x - b.z } }));
        function shapeSweep(native) {
            const selected = (owner, name) => native ? geometryOwners[owner][name] : originalMethod(owner, name);
            return shapeCases.map(({ sphere, box, plane }) => {
                const s = Object.create(geometry.Sphere.prototype); s._center = sphere._center; s._radius = sphere._radius;
                return ['spherePlane', 'aabbPlane', 'sphereFrustum', 'aabbFrustum'].map(name => selected('intersect', name)(name.startsWith('sphere') ? s : box, name.endsWith('Frustum') ? { planes: [plane, { n: plane.n, d: -plane.d }] } : plane));
            });
        }
        const referenceShapes = shapeSweep(false); exact(call('geometry-shape-sweep', () => shapeSweep(true)), referenceShapes, 'sphere/AABB/frustum classification');
        function boxSweep(native) {
            return vectors.slice(0, 96).map(({ a, b, matrix }) => {
                const box = { center: { ...a }, halfExtents: { ...b } }, output = { center: {}, halfExtents: {} }, second = { center: {}, halfExtents: {} };
                const method = native ? geometry.AABB.transform : originalMethod('box', 'transform'); check(method(output, box, matrix) === output, 'AABB static return identity');
                const member = native ? geometry.AABB.prototype.transform : originalMethod('boxPrototype', 'transform'); check(member.call(box, matrix, {}, {}, {}, second) === undefined, 'AABB member return');
                return { output, second };
            });
        }
        const referenceBoxes = boxSweep(false); exact(call('geometry-box-sweep', () => boxSweep(true)), referenceBoxes, 'AABB transformed centers/extents');
        const geometryValidation = { vectorCases: vectors.length, matrixOrderCases: 4, shapeCases: shapeCases.length, boxCases: 96 };
        const drawNames = { _toneMappingPass: '_addCopyAndTonemapPass', _fxaaPass: '_addFxaaPass', _fsrPass: '_addFsrPass' };
        const postDrawNative = mode === 'ON' && !['unknown', 'sdk'].includes(variant), postDrawCases = Object.fromEntries(Object.entries(drawNames).map(([field, name]) => [field, nativeSource(builder[field][name])]));
        check(Object.values(postDrawCases).every(value => value === postDrawNative), 'post draw selection: ' + JSON.stringify(postDrawCases));
        function drawTrace(field, name, option) {
            const h = createHarness(), material = h.identify({}, 'material'), lut = { width: option.square ? 64 : 256, height: 64 };
            const owner = { _colorGradingTexSize: { x: 0, y: 0 }, _fxaaParams: { x: 0, y: 0, z: 0, w: 0 }, _fsrTexSize: { x: 0, y: 0, z: 0, w: 0 }, _fsrParams: { x: 0, y: 0, z: 0, w: 0 } };
            const settings = { colorGrading: { material, colorGradingMap: lut, contribute: 0.4 }, toneMapping: { material: option.custom ? material : null }, fsr: { sharpness: option.sharpness } };
            const configs = { settings, enableColorGrading: option.grading, copyAndTonemapMaterial: material };
            const add = h.pipeline.addRenderPass;
            h.pipeline.addRenderPass = function (...args) {
                const selected = Reflect.apply(add, this, args), queue = selected.addQueue;
                selected.addQueue = function (...args) { const value = Reflect.apply(queue, this, args); return option.instrumented ? h.instrument(value, 'queue') : value; };
                if (option.failure) Object.defineProperty(selected, option.failure, { configurable: true, get() { h.trace.push(['failure', option.failure]); throw raw; } });
                return option.instrumented ? h.instrument(selected, 'pass') : selected;
            };
            if (option.instrumented) { h.instrument(owner, 'owner'); h.instrument(configs, 'configs'); h.instrument(h.pipeline, 'pipeline'); }
            const args = field === '_toneMappingPass' ? [h.pipeline, {}, configs, 100, 60, 'input', 'output'] : field === '_fxaaPass' ? [h.pipeline, {}, material, 100, 60, 'input', 'output'] : [h.pipeline, {}, configs, settings, material, 7, 100, 60, 'input', 200, 120, option.output || 'output'];
            let returned, error; try { returned = name.apply(owner, args); } catch (value) { error = value; }
            const reads = h.reads.slice(); return { trace: h.trace, reads, returned: h.encode(returned), owner: { ...owner }, failed: Boolean(error), rawError: error === raw };
        }
        const drawOptions = [
            { custom: false }, { custom: true }, { grading: true, square: true }, { grading: true, square: false },
            ...[-10, 0, 0.5, 1, 10, NaN, Infinity, -Infinity].map(sharpness => ({ sharpness })),
            { custom: true, grading: true, square: true, sharpness: 0.25, instrumented: true },
            { sharpness: 0.7, instrumented: true, output: 'UiColor0_7' },
            ...['addRenderTarget', 'addTexture', 'addQueue', 'setVec4'].map(failure => ({ failure, sharpness: 0.3, instrumented: true })),
        ];
        for (const [field, name] of Object.entries(drawNames)) for (const [index, option] of drawOptions.entries()) {
            exact(call('post-draw-' + field + '-' + index, () => drawTrace(field, builder[field][name], option)), drawTrace(field, originalPost[field][name].value, option), 'post draw parameter/write/getter/error order');
        }
        function sphereTrace(method) {
            const trace = [], values = {}, center = {};
            for (const axis of ['x', 'y', 'z']) Object.defineProperty(center, axis, { set(value) { trace.push(['set', axis, value]); values[axis] = value; } });
            const owner = { get center() { trace.push(['center']); return center; }, set radius(value) { trace.push(['radius', value]); values.radius = value; } };
            check(method(owner, 1, 2, 3, 4) === owner, 'Sphere.set return identity'); return { trace, values };
        }
        exact(call('geometry-sphere-write-order', () => sphereTrace(geometry.Sphere.set)), sphereTrace(originalMethod('sphere', 'set')), 'Sphere getter/write order');
        for (const name of ['aabb', 'sphere']) {
            const privateName = name + 'Plane', original = Object.getOwnPropertyDescriptor(geometry.intersect, privateName), method = geometry.intersect[name + 'Frustum'];
            const sphere = new geometry.Sphere(0, 0, 0, 1), box = new geometry.AABB(0, 0, 0, 1, 1, 1), shape = name === 'aabb' ? box : sphere, frustum = { planes: [{ n: new cc.Vec3(1, 0, 0), d: 0 }] };
            try { Object.defineProperty(geometry.intersect, privateName, { ...original, value() { throw raw; } }); check(call('geometry-private-' + name, () => method(shape, frustum)) === originalMethod('intersect', name + 'Frustum')(shape, frustum), 'frustum uses original lexical plane function'); }
            finally { Object.defineProperty(geometry.intersect, privateName, original); }
        }
        function frustumTrace(method) {
            const trace = [], shape = { center: { x: 0, y: 0, z: 0 }, halfExtents: { x: 1, y: 1, z: 1 } }, plane = { n: { x: 1, y: 0, z: 0 }, d: 100 }, planes = {};
            Object.defineProperty(planes, 'length', { get() { trace.push('length'); return { [Symbol.toPrimitive](hint) { trace.push(hint); return 3; } }; } });
            Object.defineProperty(planes, '0', { get() { trace.push('plane'); return plane; } }); Object.defineProperty(planes, '1', { get() { throw raw; } });
            return { returned: method(shape, { planes }), trace };
        }
        exact(call('geometry-frustum-early-return', () => frustumTrace(geometry.intersect.aabbFrustum)), frustumTrace(originalMethod('intersect', 'aabbFrustum')), 'frustum length conversion and early return');
        const prefab = await new Promise((resolve, reject) => cc.resources.load('M6StaticAtlas/AtlasSprite', cc.Prefab, (error, value) => error ? reject(error) : resolve(value)));
        const canvasNode = new cc.Node('Render canvas'); canvasNode.layer = cc.Layers.Enum.UI_2D; canvasNode.parent = scene; canvasNode.addComponent(cc.UITransform).setContentSize(64, 64);
        const canvas = canvasNode.addComponent(cc.Canvas); canvas.alignCanvasWithScreen = false;
        const cameraNode = new cc.Node('Render camera'); cameraNode.parent = scene; cameraNode.setPosition(0, 0, 1000); const camera = cameraNode.addComponent(cc.Camera);
        camera.projection = cc.Camera.ProjectionType.ORTHO; camera.orthoHeight = 32; camera.near = 0.1; camera.far = 2000; camera.visibility = cc.Layers.Enum.UI_2D; camera.clearFlags = 7; camera.clearColor = new cc.Color(0, 0, 0, 255);
        const target = new cc.RenderTexture(); target.reset({ width: 64, height: 64 }); camera.targetTexture = target; canvas.cameraComponent = camera;
        const spriteNode = cc.instantiate(prefab); spriteNode.parent = canvasNode; spriteNode.layer = cc.Layers.Enum.UI_2D; spriteNode.setPosition(0, 0, 0); spriteNode.getComponent(cc.UITransform).setContentSize(16, 16);
        const sprite = spriteNode.getComponent(cc.Sprite); check(sprite.spriteFrame && sprite.spriteFrame.texture, 'actual Sprite asset ready');
        const previousName = cc.macro.CUSTOM_PIPELINE_NAME; let draws = 0;
        const fixtureBuilder = { windowResize(...args) { return builder.windowResize(...args); }, setup(cameras, pipeline) { for (const selected of cameras) { if (!selected.scene || !selected.window) continue; builder._setupCameraConfigs(pipeline, selected, builder._configs, builder._cameraConfigs); builder._buildSimplePipeline(pipeline, selected); ++draws; } } };
        cc.rendering.setCustomPipeline('NativeSimpleRenderFixture', fixtureBuilder); cc.macro.CUSTOM_PIPELINE_NAME = 'NativeSimpleRenderFixture';
        let rendering;
        try {
            await nextFrame(); await nextFrame(); await nextFrame();
            const material = sprite.getRenderMaterial(0); check(material?.effectAsset, 'actual Sprite effect ready');
            const read = () => { const bytes = target.readPixels(); let ink = 0; for (let i = 0; i < bytes.length; i += 4) if (Math.max(bytes[i], bytes[i + 1], bytes[i + 2]) > 100) ++ink; return ink; };
            const pixels = read(); check(pixels > 0 && draws > 0, 'actual Simple pass produced no pixels');
            call('actual-simple-frame', () => director.tick(0.016)); const after = read(); check(after === pixels, 'actual rendered frame changed unexpectedly');
            check(call('actual-default-material', () => builder._initMaterials(director.root.customPipeline)) === 0 && builder._initialized && builder._copyAndTonemapMaterial.effectAsset, 'actual default material did not become ready');
            const materialName = builder._copyAndTonemapMaterial.effectAsset.name;
            cc.macro.CUSTOM_PIPELINE_NAME = previousName; cc.rendering.forceResizeAllWindows();
            await nextFrame(); await nextFrame();
            check(read() === pixels, 'default Builtin Simple did not render ready assets');
            sprite.color = new cc.Color(0, 0, 0, 255);
            call('actual-default-black', () => director.tick(0.016)); const black = read(); check(black === 0, 'default Builtin Simple did not update black geometry');
            sprite.color = new cc.Color(255, 255, 255, 255);
            call('actual-default-white', () => director.tick(0.016)); const white = read(); check(white === pixels, 'default Builtin Simple did not submit changed Sprite geometry');
            camera.visibility = cc.Layers.Enum.UI_2D | cc.Layers.Enum.DEFAULT; cc.rendering.forceResizeAllWindows();
            await nextFrame(); await nextFrame();
            builder._setupCameraConfigs(director.root.customPipeline, camera.camera, builder._configs, builder._cameraConfigs);
            check(builder._cameraConfigs.enableFullPipeline, 'real Camera did not select Forward');
            const forwardConfiguration = { hdr: builder._cameraConfigs.enableHDR, single: builder._cameraConfigs.enableSingleForwardPass, msaa: builder._cameraConfigs.enableMSAA };
            call('actual-forward-frame', () => director.tick(0.016)); const forward = read(); check(forward === pixels, 'actual default Forward lost Sprite pixels');
            sprite.color = new cc.Color(0, 0, 0, 255); call('actual-forward-black', () => director.tick(0.016)); const forwardBlack = read(); check(forwardBlack === 0, 'actual Forward black geometry');
            sprite.color = new cc.Color(255, 255, 255, 255); call('actual-forward-white', () => director.tick(0.016)); const forwardWhite = read(); check(forwardWhite === pixels, 'actual Forward white geometry');
            const pipeline = director.root.customPipeline, oldFloat = pipeline.getMacroBool('CC_USE_FLOAT_OUTPUT');
            let hdr;
            try {
                pipeline.setMacroBool('CC_USE_FLOAT_OUTPUT', true); director.root.onGlobalPipelineStateChanged(); cc.rendering.forceResizeAllWindows(); await nextFrame(); await nextFrame();
                for (const pass of builder._copyAndTonemapMaterial.passes) check(pass.tryCompile(), 'actual HDR shader compilation');
                const toneShader = builder._copyAndTonemapMaterial.passes[0].getShaderVariant().name;
                check(toneShader.includes('CC_USE_FLOAT_OUTPUT1'), 'actual tone mapping shader macro: ' + toneShader);
                builder._setupCameraConfigs(pipeline, camera.camera, builder._configs, builder._cameraConfigs); check(builder._cameraConfigs.enableHDR && builder._cameraConfigs.enableToneMapping, 'actual HDR/tone mapping branch inactive');
                call('actual-hdr-frame', () => director.tick(0.016)); const first = read(), corner = Array.from(target.readPixels().slice(0, 4)), previousBug = mode === 'BEFORE';
                check(first === (previousBug ? 4096 : pixels), 'HDR UI pixels: ' + first + ' expected ' + pixels + ' rgba=' + corner.join());
                equal(corner, previousBug ? [255, 0, 0, 255] : [0, 0, 0, 255], 'HDR background');
                sprite.color = new cc.Color(0, 0, 0, 255); call('actual-hdr-black', () => director.tick(0.016)); const dark = read(); check(dark === 0, 'HDR black geometry: ' + dark);
                sprite.color = new cc.Color(255, 255, 255, 255); call('actual-hdr-white', () => director.tick(0.016)); const restored = read(); check(restored === (previousBug ? 4096 : pixels), 'HDR white geometry');
                hdr = { selected: true, toneMapping: true, first, dark, restored, corner, previousBug, toneShader };
            } finally { pipeline.setMacroBool('CC_USE_FLOAT_OUTPUT', oldFloat); director.root.onGlobalPipelineStateChanged(); cc.rendering.forceResizeAllWindows(); }
            let directUI = null;
            if (mode !== 'BEFORE') {
                cc.rendering.setCustomPipeline('NativeDraw2DFixture', { windowResize(...args) { return builder.windowResize(...args); }, setup(cameras, selected) {
                    for (const current of cameras) {
                        if (!current.scene || !current.window) continue;
                        const pass = selected.addRenderPass(current.window.width, current.window.height, 'default');
                        pass.addRenderTarget(current.window.colorName, cc.gfx.LoadOp.CLEAR, cc.gfx.StoreOp.STORE, { x: 0, y: 0, z: 0, w: 1 });
                        pass.addDepthStencil(current.window.depthStencilName, cc.gfx.LoadOp.CLEAR, cc.gfx.StoreOp.DISCARD, 1, 0, 6);
                        pass.addQueue(cc.rendering.QueueHint.BLEND).addDraw2D(current);
                    }
                } });
                cc.macro.CUSTOM_PIPELINE_NAME = 'NativeDraw2DFixture'; cc.rendering.forceResizeAllWindows(); await nextFrame(); await nextFrame();
                call('actual-direct-ui-white', () => director.tick(0.016)); const first = read(); check(first === pixels, 'direct Draw2D white geometry: ' + first);
                sprite.color = new cc.Color(0, 0, 0, 255); call('actual-direct-ui-black', () => director.tick(0.016)); const dark = read(); check(dark === 0, 'direct Draw2D black geometry');
                sprite.color = new cc.Color(255, 255, 255, 255); call('actual-direct-ui-restored', () => director.tick(0.016)); const restored = read(); check(restored === pixels, 'direct Draw2D restored geometry');
                directUI = { first, dark, restored };
            }
            rendering = { pixels, after, black, white, draws: true, effectReady: true, materialName, customFixtureBuilder: true, actualDefaultBuiltinSimple: true, forward, forwardBlack, forwardWhite, forwardConfiguration, hdr, directUI, actualDefaultBuiltinForward: true, fullBuiltinSetupAccepted: false };
        } finally { cc.macro.CUSTOM_PIPELINE_NAME = previousName; cc.rendering.setCustomPipeline('NativeSimpleRenderFixture', {}); cc.rendering.setCustomPipeline('NativeDraw2DFixture', {}); canvasNode.destroy(); cameraNode.destroy(); await nextFrame(); target.destroy(); }
        check(variant !== 'intrinsics' || state.sqrtCalls > 0, 'custom sqrt was not called');
        check(state.sqrtProbeCalls === 0 && state.sourceProbeCalls === 0, 'geometry selection called user getter/toString');
        const result = { mode, variant, cases, forwardCases, geometryCases, geometryValidation, observations, rendering, boundaries, postDrawCases, postDrawValidation: { methods: 3, options: drawOptions.length, total: drawOptions.length * 3 }, intrinsicOverride: variant === 'intrinsics', intrinsicObserved: state.sqrtCalls > 0, intrinsicGetter: variant === 'getter', getterObserved: state.sqrtGetterCalls > 0, sqrtProbeCalls: state.sqrtProbeCalls, sourceProbeCalls: state.sourceProbeCalls, lookupCalls: state.lookupCalls, fullForwardPassesAccepted: false }; state.original = state.ui = state.forward = state.lighting = state.post = state.geometry = state.legacy = null;
        const marker = jsb.fileUtils.getWritablePath() + 'builtin-post-draw-restarted', restarted = jsb.fileUtils.isFileExist(marker), id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify(result), marker + '.' + id + '.json'); console.log('BUILTIN_POST_DRAW ' + JSON.stringify({ id }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
