function installBuiltinForwardObserver(variant) {
    const original = jsb.Node._installNativeShell, state = globalThis.__builtinForward = { lookupCalls: 0 };
    if (original?.length !== 5) return;
    const wrapped = function (...args) {
        const result = Reflect.apply(original, this, args);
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
                }
                if (values[0] !== 'Builtin' || variant !== 'loader') return Reflect.apply(target, receiver, values);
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
function installBuiltinForwardFixture(cc, mode, variant) {
    'use strict';
    const { director } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; const scene = new cc.Scene('Builtin render'); director.runSceneImmediate(scene, unloaded, launched);
        setTimeout(() => run(scene).catch(error => { console.error('BUILTIN_FORWARD_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run(scene) {
        const check = (value, message) => { if (!value) throw Error(message); }, equal = (a, b, message) => check(JSON.stringify(a) === JSON.stringify(b), message + ': ' + JSON.stringify(a));
        const nativeSource = value => Function.prototype.toString.call(value).includes('[native code]');
        const state = globalThis.__builtinForward; state.done = true;
        const builder = cc.rendering.getCustomPipeline('Builtin'), proto = Object.getPrototypeOf(builder), original = state.original || Object.getOwnPropertyDescriptors(proto), ui = builder._uiPass, originalUi = state.ui || Object.getOwnPropertyDescriptors(Object.getPrototypeOf(ui));
        const native = mode === 'ON' && variant !== 'unknown', cases = { simple: nativeSource(proto._buildSimplePipeline), forward: nativeSource(proto._buildForwardPipeline), ui: nativeSource(ui.setup), bridge: nativeSource(jsb.buildRenderPipeline) };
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
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const sceneGetter = Object.getOwnPropertyDescriptor(jsb.RenderScene.prototype, 'mainLight').get;
        check(nativeSource(sceneGetter) === (mode === 'ON'), 'RenderScene getter selection');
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
            rendering = { pixels, after, black, white, draws: true, effectReady: true, materialName, customFixtureBuilder: true, actualDefaultBuiltinSimple: true, forward, forwardBlack, forwardWhite, forwardConfiguration, actualDefaultBuiltinForward: true, fullBuiltinSetupAccepted: false };
        } finally { cc.macro.CUSTOM_PIPELINE_NAME = previousName; cc.rendering.setCustomPipeline('NativeSimpleRenderFixture', {}); canvasNode.destroy(); cameraNode.destroy(); await nextFrame(); target.destroy(); }
        const result = { mode, variant, cases, forwardCases, observations, rendering, lookupCalls: state.lookupCalls, fullForwardPassesAccepted: false }; state.original = state.ui = state.forward = state.lighting = state.post = null;
        const marker = jsb.fileUtils.getWritablePath() + 'builtin-forward-restarted', restarted = jsb.fileUtils.isFileExist(marker), id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify(result), marker + '.' + id + '.json'); console.log('BUILTIN_FORWARD ' + JSON.stringify({ id }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
