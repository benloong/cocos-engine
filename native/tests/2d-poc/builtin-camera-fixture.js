function installBuiltinCameraObserver(variant) {
    const original = jsb.Node._installNativeShell, state = globalThis.__builtinCamera = { lookupCalls: 0 };
    if (original?.length !== 5) return;
    const wrapped = function (...args) {
        const metadata = args[1], result = Reflect.apply(original, this, args);
        if (metadata?.renderPipelineNamespace) state.namespace = metadata.renderPipelineNamespace;
        if (metadata?.diagnosticsRuntime) state.diagnostics = metadata.diagnosticsRuntime.state;
        if (metadata?.renderPipelineServices) {
            const set = result.setBuilder;
            result.setBuilder = new Proxy(set, { apply(target, receiver, values) {
                if (values[0] === 'Builtin' && !state.done) {
                    state.original = Object.getOwnPropertyDescriptors(Object.getPrototypeOf(values[1])); state.passes = {};
                    for (const field of ['_forwardPass', '_bloomPass', '_toneMappingPass', '_fxaaPass', '_fsrPass', '_uiPass']) {
                        const pass = values[1][field]; state.passes[field] = { descriptors: Object.getOwnPropertyDescriptors(Object.getPrototypeOf(pass)), constructor: pass.constructor };
                    }
                }
                if (values[0] !== 'Builtin' || variant !== 'loader') return Reflect.apply(target, receiver, values);
                const descriptor = Object.getOwnPropertyDescriptor(System, 'get'), get = System.get;
                try {
                    Object.defineProperty(System, 'get', { configurable: true, writable: true, value(...args) { ++state.lookupCalls; return Reflect.apply(get, this, args); } });
                    return Reflect.apply(target, receiver, values);
                } finally { if (descriptor) Object.defineProperty(System, 'get', descriptor); else delete System.get; }
            } });
        }
        return result;
    };
    Object.defineProperty(wrapped, 'length', { value: original.length }); jsb.Node._installNativeShell = wrapped;
}
function installBuiltinCameraFixture(cc, mode, variant) {
    'use strict';
    const { director } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; const scene = new cc.Scene('Builtin camera'); director.runSceneImmediate(scene, unloaded, launched);
        setTimeout(() => { try { run(scene); } catch (error) { console.error('BUILTIN_CAMERA_FAILED ' + error.stack); cc.game.end(); } }, 250); return true;
    };
    function run(scene) {
        const check = (value, message) => { if (!value) throw Error(message); };
        const equal = (a, b, message) => check(JSON.stringify(a) === JSON.stringify(b), message + ': ' + JSON.stringify(a));
        const isNative = value => Function.prototype.toString.call(value).includes('[native code]');
        const state = globalThis.__builtinCamera; state.done = true;
        const builder = cc.rendering.getCustomPipeline('Builtin'), proto = Object.getPrototypeOf(builder), descriptors = state.original || Object.getOwnPropertyDescriptors(proto);
        const fields = ['_forwardPass', '_bloomPass', '_toneMappingPass', '_fxaaPass', '_fsrPass', '_uiPass'];
        const methods = ['_setupPipelinePreview', '_preparePipelinePasses', '_setupBuiltinCameraConfigs', '_setupCameraConfigs', 'windowResize'];
        const native = mode === 'ON' && variant !== 'unknown', cases = Object.fromEntries(methods.map(name => [name, isNative(proto[name])]));
        for (const name of methods) check(cases[name] === native, 'camera selection: ' + name);
        check(state.lookupCalls === 0, 'unknown loader method was invoked');
        const raw = Symbol('camera failure'), observations = [], driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        if (state.diagnostics) {
            const saved = Object.getOwnPropertyDescriptor(state.diagnostics, 'ccAssert'), calls = [];
            try {
                Object.defineProperty(state.diagnostics, 'ccAssert', { configurable: true, get() { calls.push('get'); return function (...args) { check(this === undefined, 'assert backend receiver'); calls.push(args); return raw; }; } });
                check(call('assert-empty', () => cc.assert()) === raw, 'assert return'); equal(calls.splice(0).map(value => Array.isArray(value) ? value.length : value), ['get', 2], 'assert missing formals');
                check(call('assert-values', () => cc.assert(0, raw, 1, 2)) === raw, 'assert raw values'); check(calls[1][0] === 0 && calls[1][1] === raw && calls[1][2] === 1 && calls[1][3] === 2, 'assert arguments'); calls.length = 0;
                const iterator = Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator);
                try {
                    Object.defineProperty(Array.prototype, Symbol.iterator, { configurable: true, value: function* () { yield raw; } });
                    check(call('assert-rest-iterator', () => cc.assert(1, raw, 11, 12)) === raw, 'assert iterator result');
                } finally { Object.defineProperty(Array.prototype, Symbol.iterator, iterator); }
                check(calls[1].length === 3 && calls[1][2] === raw, 'actual rest iterator used'); calls.length = 0;
                Object.defineProperty(state.diagnostics, 'ccAssert', { configurable: true, value() { throw raw; } });
                const failed = attempt('assert-raw-error', () => cc.assert(false)); check(failed.threw && failed.error === raw, 'raw assert failure');
            } finally { Object.defineProperty(state.diagnostics, 'ccAssert', saved); }
        }
        const defaultAssertion = attempt('assert-default-failure', () => cc.assert(false, 'native camera assertion'));
        check(defaultAssertion.threw && defaultAssertion.error instanceof Error && defaultAssertion.error.message === 'native camera assertion', 'original assertion diagnostic error');
        const usage = cc.renderer.scene.CameraUsage, defaults = builder._cameraConfigs.settings;
        for (const [index, camera] of [{ cameraUsage: usage.GAME }, { cameraUsage: usage.PREVIEW }, { cameraUsage: usage.SCENE_VIEW }, { cameraUsage: usage.GAME, pipelineSettings: raw }].entries()) {
            const expected = {}, actual = {}; descriptors._setupPipelinePreview.value.call(builder, camera, expected);
            call('preview-' + index, () => proto._setupPipelinePreview.call(builder, camera, actual)); check(actual.settings === expected.settings, 'settings identity');
        }
        const order = []; let reads = 0;
        const changing = { cameraUsage: usage.GAME, get pipelineSettings() { order.push('settings'); return ++reads === 1 ? raw : 0; } }, selected = {};
        call('preview-repeated', () => proto._setupPipelinePreview.call(builder, changing, selected)); check(selected.settings === 0 && reads === 2, 'second settings value retained'); order.length = 0;
        const savedEditor = cc.rendering.getEditorPipelineSettings();
        try {
            cc.rendering.setEditorPipelineSettings(raw); const selected = {};
            call('preview-editor', () => proto._setupPipelinePreview.call(builder, { cameraUsage: usage.PREVIEW, get pipelineSettings() { throw raw; } }, selected)); check(selected.settings === raw, 'editor settings');
        } finally { cc.rendering.setEditorPipelineSettings(savedEditor); }
        const settings = (scale = 1) => ({ shadingScale: scale, enableShadingScale: scale !== 1, bloom: { enabled: false }, colorGrading: { enabled: false }, msaa: { enabled: false }, fxaa: { enabled: false }, fsr: { enabled: false } });
        const cameraValue = (scale = 1) => ({ cameraUsage: usage.GAME, visibility: cc.Layers.Enum.DEFAULT, pipelineSettings: settings(scale), window: { renderWindowId: 7, colorName: 'Color7', depthStencilName: 'Depth7', width: 111.9, height: 61.2, swapchain: {} }, scene: { mainLight: { shadowEnabled: true } } });
        const pipeline = { profiler: true }, pipelineConfigs = { useFloatOutput: true, shadowEnabled: true, usePlanarShadow: false, isWebGL1: false, isWebGL2: false, isMobile: false, shadowMapFormat: 100, shadowMapSize: { x: 64, y: 32 }, mobileMaxSpotLightShadowMaps: 1 };
        for (const [index, scale] of [1, 0.5, 2, 0, '0.5', NaN].entries()) {
            const camera = cameraValue(scale), expected = { settings: camera.pipelineSettings }, actual = { settings: camera.pipelineSettings };
            descriptors._setupBuiltinCameraConfigs.value.call(builder, pipeline, camera, pipelineConfigs, expected);
            call('camera-config-' + index, () => proto._setupBuiltinCameraConfigs.call(builder, pipeline, camera, pipelineConfigs, actual)); equal(actual, expected, 'camera fields');
        }
        function instrument(value, trace, prefix, cache = new WeakMap()) {
            if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return value;
            if (cache.has(value)) return cache.get(value);
            const proxy = new Proxy(value, { get(target, field, receiver) { trace.push('get:' + prefix + '.' + String(field)); return instrument(Reflect.get(target, field, receiver), trace, prefix + '.' + String(field), cache); }, set(target, field, next, receiver) { trace.push('set:' + prefix + '.' + String(field)); return Reflect.set(target, field, next, receiver); } }); cache.set(value, proxy); return proxy;
        }
        const expectedReads = [], actualReads = [], a = cameraValue(0.5), b = cameraValue(0.5);
        descriptors._setupBuiltinCameraConfigs.value.call(builder, instrument(pipeline, expectedReads, 'pipeline'), instrument(a, expectedReads, 'camera'), instrument(pipelineConfigs, expectedReads, 'pipelineConfigs'), instrument({ settings: a.pipelineSettings }, expectedReads, 'configs'));
        call('camera-getter-order', () => proto._setupBuiltinCameraConfigs.call(builder, instrument(pipeline, actualReads, 'pipeline'), instrument(b, actualReads, 'camera'), instrument(pipelineConfigs, actualReads, 'pipelineConfigs'), instrument({ settings: b.pipelineSettings }, actualReads, 'configs')));
        equal(actualReads, expectedReads, 'camera repeated getter order');
        const math = { max: Object.getOwnPropertyDescriptor(Math, 'max'), floor: Object.getOwnPropertyDescriptor(Math, 'floor') };
        const sequence = method => { const trace = [], target = { settings: settings(0.5) }; try { for (const name of ['max', 'floor']) Object.defineProperty(Math, name, { configurable: true, get() { trace.push(name); return function (value, other) { trace.push(name + '-call'); return name === 'floor' ? 20 : value > other ? value : other; }; } }); method.call(builder, pipeline, cameraValue(0.5), pipelineConfigs, target); } finally { for (const name of ['max', 'floor']) Object.defineProperty(Math, name, math[name]); } return trace; };
        const expectedMath = sequence(descriptors._setupBuiltinCameraConfigs.value); equal(call('camera-math-order', () => sequence(proto._setupBuiltinCameraConfigs)), expectedMath, 'actual Math lookup/call order');
        for (const [index, field] of fields.entries()) {
            const pass = builder[field], original = state.passes?.[field]?.descriptors || Object.getOwnPropertyDescriptors(Object.getPrototypeOf(pass));
            for (const name of ['getConfigOrder', 'getRenderOrder']) {
                check(isNative(pass[name]) === native, field + ' order selection'); const expected = original[name].value.call(pass);
                check(call(field + '-' + name, () => pass[name]()) === expected, 'order result');
            }
            if (!original.configCamera) continue;
            for (const enabled of [false, true]) {
                const camera = cameraValue(0.5), before = { settings: settings(0.5), isMainGameWindow: false, enableHDR: true, enableShadingScale: true, shadingScale: 0.5, remainingPasses: 0 }, after = { ...before, settings: settings(0.5) };
                for (const config of [before, after]) { config.settings.msaa.enabled = enabled; config.settings.colorGrading = { enabled, material: {}, colorGradingMap: {} }; config.settings.fxaa = { enabled, material: {} }; config.settings.fsr = { enabled, material: {} }; }
                original.configCamera.value.call(pass, camera, pipelineConfigs, before);
                call(field + '-config-' + enabled, () => pass.configCamera(camera, pipelineConfigs, after)); equal(after, before, 'pass camera config');
                check(isNative(pass.configCamera) === (native && (field !== '_bloomPass' || variant !== 'loader')), 'builtin config selection');
            }
        }
        const bloom = builder._bloomPass, bloomMethods = state.passes?._bloomPass?.descriptors || Object.getOwnPropertyDescriptors(Object.getPrototypeOf(bloom));
        const bloomTypes = System.get('chunks:///_virtual/builtin-pipeline-types.js').BloomType;
        for (const [index, type] of [bloomTypes.KawaseDualFilter, bloomTypes.MipmapFilter, 1000].entries()) {
            const before = { settings: { bloom: { enabled: true, type, kawaseFilterMaterial: {}, mipmapFilterMaterial: {} } }, remainingPasses: 3 }, after = { settings: before.settings, remainingPasses: 3 };
            bloomMethods.configCamera.value.call(bloom, {}, {}, before); call('bloom-config-' + index, () => bloom.configCamera({}, {}, after)); equal(after, before, 'actual Bloom enum and material selection');
        }
        function prepare(method, enabled) {
            const passSettings = settings(); passSettings.bloom.enabled = enabled; passSettings.fxaa.enabled = enabled; passSettings.fsr.enabled = enabled;
            passSettings._passes = [{ name: 'user-a' }, { name: 'user-b' }]; const receiver = { _passBuilders: [raw] };
            for (const field of fields) receiver[field] = builder[field]; method.call(receiver, { settings: passSettings }); return receiver._passBuilders;
        }
        for (const enabled of [false, true]) {
            const expected = prepare(descriptors._preparePipelinePasses.value, enabled), actual = call('passes-' + enabled, () => prepare(proto._preparePipelinePasses, enabled));
            equal(actual.map(pass => fields.find(field => builder[field] === pass) || pass.name), expected.map(pass => fields.find(field => builder[field] === pass) || pass.name), 'pass append order');
        }
        function setup(method) {
            const trace = [], one = { getConfigOrder() { trace.push('one-order'); return 0; }, get configCamera() { trace.push('one-get'); return function (camera, p, c) { check(this === one && p === pipelineConfigs && c === configs, 'custom config arguments'); trace.push('one-config'); }; } }, two = { getConfigOrder() { trace.push('two-order'); return 0; }, configCamera() { trace.push('two-config'); } }, configs = {}, receiver = { _passBuilders: [one, two], _setupPipelinePreview() { trace.push('preview'); }, _preparePipelinePasses() { trace.push('prepare'); }, _setupBuiltinCameraConfigs() { trace.push('builtin'); } };
            method.call(receiver, pipeline, {}, pipelineConfigs, configs); return trace;
        }
        equal(call('setup-order', () => setup(proto._setupCameraConfigs)), setup(descriptors._setupCameraConfigs.value), 'stable custom pass sorting and callbacks');
        const comparatorReceiver = { _passBuilders: { sort(compare) { check(compare.length === 2 && compare.name === '' && !Object.hasOwn(compare, 'prototype'), 'comparator shape'); let rejected = false; try { Reflect.construct(compare, []); } catch (error) { rejected = error instanceof TypeError; } check(rejected, 'comparator cannot construct'); return []; }, *[Symbol.iterator]() {} }, _setupPipelinePreview() {}, _preparePipelinePasses() {}, _setupBuiltinCameraConfigs() {} };
        call('setup-comparator', () => proto._setupCameraConfigs.call(comparatorReceiver, {}, {}, {}, {}));
        const invalid = { _passBuilders: [{ getConfigOrder() { throw raw; } }, { getConfigOrder() { return 1; } }], _setupPipelinePreview() {}, _preparePipelinePasses() {}, _setupBuiltinCameraConfigs() { throw Error('must not configure'); } };
        const failed = attempt('setup-failure', () => proto._setupCameraConfigs.call(invalid, {}, {}, {}, {})); check(failed.threw && failed.error === raw, 'sort failure propagated');
        function resizePipeline(trace) {
            return { device: { gfxAPI: 0, getFormatFeatures() { return 3; }, capabilities: { screenSpaceSignY: -1, clipSpaceSignY: 1 } }, pipelineSceneData: { isHDR: true, postSettings: { toneMappingType: 0 }, shadows: { enabled: true, type: 0, size: { x: 64, y: 32 } } }, getMacroBool() { return true; },
                addRenderWindow(...args) { trace.push(['window', ...args]); }, addDepthStencil(...args) { trace.push(['depth', ...args]); }, addRenderTarget(...args) { trace.push(['target', ...args]); }, addTexture(...args) { trace.push(['texture', ...args]); } };
        }
        function resize(method, scaled) {
            const trace = [], ppl = resizePipeline(trace), configs = { shadowMapSize: { set(value) { this.x = value.x; this.y = value.y; } }, platform: {} }, cameraConfigs = { width: 56, height: 31, colorName: 'color', depthStencilName: 'depth', enableShadingScale: scaled, radianceFormat: 17 }, window = { renderWindowId: 3 }, camera = {}, receiver = { _configs: configs, _cameraConfigs: cameraConfigs, _setupCameraConfigs() { trace.push('config'); }, _passBuilders: [{ windowResize(...args) { check(args[0] === ppl && args[1] === configs && args[2] ===cameraConfigs && args[3] === window && args[4] === camera && args[5] === 112 && args[6] === 62, 'custom resize arguments'); trace.push('custom'); } }] };
            method.call(receiver, ppl, window, camera, 112, 62); return trace;
        }
        for (const scaled of [false, true]) equal(call('resize-' + scaled, () => resize(proto.windowResize, scaled)), resize(descriptors.windowResize.value, scaled), 'window resources and callback order');
        for (const field of ['_forwardPass', '_toneMappingPass']) {
            const pass = builder[field], original = state.passes?.[field]?.descriptors.windowResize.value || pass.windowResize;
            check(isNative(pass.windowResize) === native, 'pass resize selection');
            for (const msaa of [false, true]) {
                const execute = method => { const trace = [], ppl = resizePipeline(trace), configs = { settings: { msaa: { sampleCount: 4 }, colorGrading: { material: { setProperty(...args) { trace.push(['property', ...args]); } }, colorGradingMap: 'map' } }, enableMSAA: msaa, enableHDR: msaa, enableShadingScale: true, shadingScale: 0.5, enableSingleForwardPass: true, enableColorGrading: true, radianceFormat: 17 }; method.call(pass, ppl, pipelineConfigs, configs, { renderWindowId: 4 }, {}, 112, 62); return trace; };
                const expected = execute(original); equal(call(field + '-resize-' + msaa, () => execute(pass.windowResize)), expected, 'pass resource order');
            }
        }
        for (const [typeIndex, type] of [bloomTypes.KawaseDualFilter, bloomTypes.MipmapFilter].entries()) for (const iterations of [0, 1, 3]) {
            const execute = (method, textureMethod) => {
                const trace = [], ppl = resizePipeline(trace), receiver = { _bloomDownSampleTexDescs: [], _bloomUpSampleTexDescs: [], createTexture: textureMethod }, config = { enableBloom: true, width: 129.9, height: 65.1, radianceFormat: 17, settings: { bloom: { type, iterations } } };
                method.call(receiver, ppl, {}, config, { renderWindowId: 9 }); return { trace, down: receiver._bloomDownSampleTexDescs, up: receiver._bloomUpSampleTexDescs, original: receiver._originalColorDesc, prefilter: receiver._prefilterTexDesc };
            };
            const expected = execute(bloomMethods.windowResize.value, bloomMethods.createTexture.value);
            equal(call('bloom-resize-' + typeIndex + '-' + iterations, () => execute(bloom.windowResize, bloom.createTexture)), expected, 'Bloom targets and descriptor arrays');
        }
        const cameraNode = new cc.Node('Actual camera'); cameraNode.parent = scene; const cameraComponent = cameraNode.addComponent(cc.Camera), actualCamera = cameraComponent.camera;
        check(actualCamera && actualCamera.window, 'actual native camera/window');
        const actualPipeline = director.root.customPipeline; check(actualPipeline, 'actual pipeline');
        const actualConfig = attempt('actual-camera-config', () => proto._setupCameraConfigs.call(builder, actualPipeline, actualCamera, builder._configs, builder._cameraConfigs)); check(!actualConfig.threw, 'actual camera config: ' + actualConfig.error);
        check(builder._cameraConfigs.colorName === actualCamera.window.colorName, 'actual native window identity');
        const actualWindow = actualCamera.window;
        const resized = attempt('actual-window-resize', () => { actualPipeline.beginSetup(); proto.windowResize.call(builder, actualPipeline, actualWindow, actualCamera, actualWindow.width, actualWindow.height); actualPipeline.endSetup(); });
        check(!resized.threw, 'actual window resize: ' + resized.error);
        const targets = [actualWindow.colorName, actualWindow.depthStencilName, 'SceneDepth_' + actualWindow.renderWindowId, 'Radiance0_' + actualWindow.renderWindowId, 'Radiance1_' + actualWindow.renderWindowId, 'UiColor0_' + actualWindow.renderWindowId, 'UiColor1_' + actualWindow.renderWindowId];
        for (const target of targets) check(actualPipeline.containsResource(target), 'actual resource registered: ' + target);
        const actual = { cameraConfig: true, windowIdentity: true, resourceCount: targets.length, width: builder._cameraConfigs.width, height: builder._cameraConfigs.height };
        cameraNode.destroy();
        const result = { mode, variant, cases, observations, actual, bloomNative: isNative(bloom.configCamera) && isNative(bloom.windowResize), nativeAssert: isNative(cc.assert), lookupCalls: state.lookupCalls, fullRenderAccepted: false }; state.namespace = state.original = state.passes = state.diagnostics = null;
        const marker = jsb.fileUtils.getWritablePath() + 'builtin-camera-restarted', restarted = jsb.fileUtils.isFileExist(marker), id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify(result), marker + '.' + id + '.json'); console.log('BUILTIN_CAMERA ' + JSON.stringify({ id }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
