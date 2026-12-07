function installBuiltinRenderObserver(variant) {
    const original = jsb.Node._installNativeShell, state = globalThis.__builtinRender = { lookupCalls: 0 };
    if (variant === 'generated-director-ui-queue') {
        for (const name of ['_installNativeUIQueue', '_uiRendererQueue']) {
            if (Object.hasOwn(jsb.Director, name)) throw Error('removed UI queue binding is still exported: ' + name);
            Object.defineProperty(jsb.Director, name, { configurable: true, get() {
                throw Error('current SDK accessed the legacy UI queue binding ' + name);
            } });
        }
    }
    if (variant.startsWith('generated-director')) {
        const register = jsb.Director._registerRenderPipeline;
        state.generatedRegistration = Function.prototype.toString.call(register).includes('[native code]');
        jsb.Director._registerRenderPipeline = function (forward) {
            if (variant === 'generated-director-override') {
                const originalForward = jsb.buildRenderPipeline;
                state.projectForwarderCalls = 0;
                state.projectForwarder = jsb.buildRenderPipeline = function () {
                    ++state.projectForwarderCalls;
                    return Reflect.apply(originalForward, this, []);
                };
            }
            return Reflect.apply(register, this, [forward]);
        };
    }
    if (original?.length !== 5) return;
    const wrapped = function (...args) {
        const scene = args[1]?.renderSceneView;
        if (scene && variant.includes('main-light')) {
            const originalDescriptor = scene.descriptors.mainLight;
            if (variant === 'legacy-main-light') {
                if (Object.hasOwn(scene, 'mainLightDefault')) throw Error('expected an old RenderScene packet');
                Object.setPrototypeOf(scene, Object.create(Object.getPrototypeOf(scene), {
                    mainLightDefault: { get() { throw Error('inherited mainLight registration getter ran'); } },
                }));
            } else {
                if (scene.mainLightDefault !== originalDescriptor.get ||
                    !Function.prototype.toString.call(scene.mainLightDefault).includes('Reflect.apply')) throw Error('expected rewritten RenderScene registration');
                if (variant === 'registered-main-light-override') {
                    const replacement = { get() { return this.getMainLight(); } }.get;
                    Object.defineProperty(scene.prototype, 'mainLight', { ...originalDescriptor, get: replacement });
                    scene.descriptors.mainLight = Object.getOwnPropertyDescriptor(scene.prototype, 'mainLight');
                    state.mainLightOverride = replacement;
                }
            }
            state.mainLightDescriptor = originalDescriptor;
        }
        const root = args[1]?.rootAssetView;
        if (variant.startsWith('generated-director')) {
            if (root && Object.hasOwn(root, 'pipelineBuildOwner')) throw Error('current Root uses legacy forwarder metadata');
            if (args[1]?.directorScheduler?.initialization) throw Error('current Director uses legacy rendering metadata');
        }
        if (root?.pipelineBuildDefault && variant.startsWith('registered-forwarder')) {
            if (root.pipelineBuildDefault.name !== 'pipelineForwarderFixture' ||
                root.pipelineBuildDescriptor.value !== root.pipelineBuildDefault) throw Error('missing rewritten registration');
            state.forwarderRegistered = true;
            if (variant === 'registered-forwarder-override') {
                const override = function projectForwarder() {
                    ++state.projectForwarderCalls;
                    const director = root.legacy.director;
                    director.buildRenderPipeline();
                };
                Object.defineProperty(root.pipelineBuildOwner, 'buildRenderPipeline', { ...root.pipelineBuildDescriptor, value: override });
                root.pipelineBuildDescriptor = Object.getOwnPropertyDescriptor(root.pipelineBuildOwner, 'buildRenderPipeline');
                state.projectForwarder = override;
                state.projectForwarderCalls = 0;
            }
        }
        let result;
        if (variant === 'normal' && root && !Object.hasOwn(root, 'pipelineBuildDefault')) {
            const prototype = Object.getPrototypeOf(root);
            Object.setPrototypeOf(root, Object.create(prototype, {
                pipelineBuildDefault: { get() { throw Error('legacy metadata registration getter ran'); } },
            }));
            try { result = Reflect.apply(original, this, args); }
            finally { Object.setPrototypeOf(root, prototype); }
        } else result = Reflect.apply(original, this, args);
        if (args[1]?.renderPipelineServices) {
            const set = result.setBuilder;
            result.setBuilder = new Proxy(set, { apply(target, receiver, values) {
                if (values[0] === 'Builtin' && !state.done) {
                    state.original = Object.getOwnPropertyDescriptors(Object.getPrototypeOf(values[1]));
                    state.ui = Object.getOwnPropertyDescriptors(Object.getPrototypeOf(values[1]._uiPass));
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
function installBuiltinRenderFixture(cc, mode, variant) {
    'use strict';
    const { director } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; const scene = new cc.Scene('Builtin render'); director.runSceneImmediate(scene, unloaded, launched);
        setTimeout(() => run(scene).catch(error => { console.error('BUILTIN_RENDER_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run(scene) {
        const check = (value, message) => { if (!value) throw Error(message); }, equal = (a, b, message) => check(JSON.stringify(a) === JSON.stringify(b), message + ': ' + JSON.stringify(a));
        const nativeSource = value => Function.prototype.toString.call(value).includes('[native code]');
        const state = globalThis.__builtinRender; state.done = true;
        const builder = cc.rendering.getCustomPipeline('Builtin'), proto = Object.getPrototypeOf(builder), original = state.original || Object.getOwnPropertyDescriptors(proto), ui = builder._uiPass, originalUi = state.ui || Object.getOwnPropertyDescriptors(Object.getPrototypeOf(ui));
        const generated = variant.startsWith('generated-director');
        const registered = variant.startsWith('registered-forwarder');
        const customForwarder = variant === 'registered-forwarder-override' || variant === 'generated-director-override';
        const native = mode === 'ON' && variant !== 'unknown' && !registered && !generated && !variant.startsWith('registered-main-light');
        const cases = { simple: nativeSource(proto._buildSimplePipeline), forward: nativeSource(proto._buildForwardPipeline), ui: nativeSource(ui.setup), bridge: nativeSource(jsb.buildRenderPipeline) };
        check(['simple', 'forward', 'ui'].every(name => cases[name] === native) &&
            cases.bridge === (mode === 'ON' && !customForwarder && !generated), 'render implementation selection ' + JSON.stringify(cases));
        if (generated) check(state.generatedRegistration, 'generated Director registration');
        if (registered) {
            check(state.forwarderRegistered, 'expected explicit forwarder registration');
            cases.projectForwarderPreserved = customForwarder && jsb.buildRenderPipeline === state.projectForwarder;
            if (customForwarder) check(cases.projectForwarderPreserved, 'project forwarder survives installation');
        }
        if (customForwarder) check(jsb.buildRenderPipeline === state.projectForwarder, 'project forwarder survives registration');
        check(state.lookupCalls === 0, 'unknown loader lookup executed');
        const raw = Symbol('render'), observations = [], driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        if (state.mainLightDescriptor) {
            const getter = Object.getOwnPropertyDescriptor(jsb.RenderScene.prototype, 'mainLight');
            const originalDescriptor = state.mainLightDescriptor;
            cases.mainLightNative = nativeSource(getter.get);
            cases.mainLightOverridePreserved = getter.get === state.mainLightOverride;
            check(cases.mainLightNative === !state.mainLightOverride, 'RenderScene getter selection');
            if (state.mainLightOverride) check(cases.mainLightOverridePreserved, 'project mainLight getter survives installation');
            check(getter.enumerable === originalDescriptor.enumerable && getter.configurable === originalDescriptor.configurable &&
                getter.set === originalDescriptor.set && getter.get.name === originalDescriptor.get.name &&
                getter.get.length === originalDescriptor.get.length, 'mainLight descriptor contract');
            check(call('main-light-render-scene', () => scene.renderScene.mainLight === scene.renderScene.getMainLight()), 'native RenderScene getter result');
            const trace = [];
            const receiver = { get getMainLight() {
                trace.push('get');
                return function (...args) {
                    check(this === receiver && args.length === 0, 'mainLight receiver and argument count');
                    trace.push('call');
                    return raw;
                };
            } };
            check(call('main-light-borrowed', () => Reflect.apply(getter.get, receiver, [])) === raw, 'mainLight raw return');
            equal(trace, ['get', 'call'], 'mainLight dynamic lookup');
            const failure = attempt('main-light-error', () => Reflect.apply(getter.get, { get getMainLight() { throw raw; } }, []));
            check(failure.threw && failure.error === raw, 'mainLight raw getter failure');
        }
        const buildDescriptor = Object.getOwnPropertyDescriptor(director, 'buildRenderPipeline'), bridgeOrder = [];
        try {
            Object.defineProperty(director, 'buildRenderPipeline', { configurable: true, get() { bridgeOrder.push('get'); return function (...args) { check(this === director && args.length === 0, 'actual Director callback receiver/arguments'); bridgeOrder.push('call'); return raw; }; } });
            check(call('bridge-override', () => jsb.buildRenderPipeline.call({})) === undefined, 'bridge ignores callback result'); equal(bridgeOrder, ['get', 'call'], 'actual callback lookup');
            Object.defineProperty(director, 'buildRenderPipeline', { configurable: true, get() { throw raw; } });
            const failed = attempt('bridge-failure', () => jsb.buildRenderPipeline()); check(failed.threw && failed.error === raw, 'bridge raw getter failure');
        } finally { if (buildDescriptor) Object.defineProperty(director, 'buildRenderPipeline', buildDescriptor); else delete director.buildRenderPipeline; }
        if (customForwarder) state.projectForwarderCalls = 0;
        function simple(method, flag, profiler, instrumented, fail, viewport, windowSize) {
            const trace = [], reads = [], configs = { colorName: 'color', depthStencilName: 'depth', enableProfiler: profiler }, view = {}, color = {};
            const camera = { window: { width: 100.9, height: 60.3 }, viewport: { x: -0.01, y: 0.25, width: 0.5, height: 0.75, get z() { throw raw; }, get w() { throw raw; } }, clearFlag: flag, clearDepth: 0.25, clearStencil: 3, clearColor: { x: 0.2, y: 0.3, z: 0.4, w: 1 } };
            Object.assign(camera.viewport, viewport);
            Object.assign(camera.window, windowSize);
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
        for (const [index, value] of [-0, -0.5, -0.5000000000000001, 0.49999999999999994, 0.5, Infinity, -Infinity, NaN].entries()) {
            const viewport = { x: value, y: value, width: value, height: value };
            const run = method => simple(method, 0, false, false, false, viewport, { width: 1, height: 1 });
            const expected = run(original._buildSimplePipeline.value);
            const actual = call('simple-math-number-' + index, () => run(proto._buildSimplePipeline));
            check(!expected.error && !actual.error, 'number math succeeds');
            for (const field of ['left', 'top', 'width', 'height']) {
                check(Object.is(actual.view[field], expected.view[field]), 'number math parity for ' + field);
            }
        }
        function objectWidth(method) {
            let conversions = 0;
            const width = { valueOf() { ++conversions; return 120.5; } };
            const sample = simple(method, 0, false, false, false, undefined, { width });
            check(!sample.error && conversions === 1 && sample.trace[0][1] === 120, 'window width coercion');
        }
        call('simple-math-coercion', () => objectWidth(proto._buildSimplePipeline));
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
        const nextFrame = () => new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve));
        const prefab = await new Promise((resolve, reject) => cc.resources.load('M6StaticAtlas/AtlasSprite', cc.Prefab, (error, value) => error ? reject(error) : resolve(value)));
        const canvasNode = new cc.Node('Render canvas'); canvasNode.layer = cc.Layers.Enum.UI_2D; canvasNode.parent = scene; canvasNode.addComponent(cc.UITransform).setContentSize(64, 64);
        const canvas = canvasNode.addComponent(cc.Canvas); canvas.alignCanvasWithScreen = false;
        const cameraNode = new cc.Node('Render camera'); cameraNode.parent = scene; cameraNode.setPosition(0, 0, 1000); const camera = cameraNode.addComponent(cc.Camera);
        camera.projection = cc.Camera.ProjectionType.ORTHO; camera.orthoHeight = 32; camera.near = 0.1; camera.far = 2000; camera.visibility = cc.Layers.Enum.UI_2D; camera.clearFlags = 7; camera.clearColor = new cc.Color(0, 0, 0, 255);
        const target = new cc.RenderTexture(); target.reset({ width: 64, height: 64 }); camera.targetTexture = target; canvas.cameraComponent = camera;
        const spriteNode = cc.instantiate(prefab); spriteNode.parent = canvasNode; spriteNode.layer = cc.Layers.Enum.UI_2D; spriteNode.setPosition(0, 0, 0); spriteNode.getComponent(cc.UITransform).setContentSize(16, 16);
        const sprite = spriteNode.getComponent(cc.Sprite); check(sprite.spriteFrame && sprite.spriteFrame.texture, 'actual Sprite asset ready');
        if (variant === 'generated-director-ui-queue') {
            const bindings = jsb.Director;
            cases.nativeUIQueue = ['_enableNativeUIQueue', '_addUIRenderer', '_removeUIRenderer',
                '_markUIRendererDirty', '_flushUIRenderers'].every(name => nativeSource(bindings[name]));
            check(cases.nativeUIQueue, 'generated UI queue methods');
            call('generated-UI-queue', () => {
                check(!bindings._addUIRenderer(spriteNode) && !bindings._removeUIRenderer(null) &&
                    !bindings._markUIRendererDirty(spriteNode.getComponent(cc.UITransform)), 'reject non-renderers');
                check(bindings._removeUIRenderer(sprite) && bindings._addUIRenderer(sprite) &&
                    bindings._markUIRendererDirty(sprite), 'native Sprite queue operations');
                check(bindings._flushUIRenderers() === undefined, 'native queue flush');
                const baseNode = new cc.Node('Native UIRenderer queue capability');
                baseNode.parent = canvasNode;
                try {
                    const renderer = baseNode.addComponent(cc.UIRenderer);
                    check(baseNode.getComponent(cc.UIRenderer) === renderer && renderer instanceof cc.Component,
                        'native base UIRenderer declaration with legacy queue disabled');
                } finally {
                    baseNode.destroy();
                }
            });
        }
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

            const events = director.root.pipelineEvent;
            const begin = 'render-camera-begin', end = 'render-camera-end';
            const cameraEvents = [];
            const onEnd = selected => { if (selected === camera.camera) cameraEvents.push('end'); };
            const onBegin = selected => {
                if (selected !== camera.camera) return;
                cameraEvents.push('begin');
                events.on(end, onEnd);
            };
            try {
                events.on(begin, onBegin);
                call('actual-default-camera-events', () => director.tick(0.016));
                equal(cameraEvents, ['begin', 'end'], 'begin can install a subscriber for the same camera end');
            } finally {
                events.off(begin, onBegin);
                events.off(end, onEnd);
            }

            let customCameraConfig = 0;
            const renderCamera = camera.camera;
            const settingsBinding = Object.getOwnPropertyDescriptor(jsb.Camera.prototype, 'pipelineSettings');
            check(!Object.hasOwn(jsb.Camera.prototype, 'hasScriptPipelineSettings') &&
                !Object.hasOwn(jsb.Camera.prototype, 'setHasScriptPipelineSettings'), 'camera settings state is internal');
            if (settingsBinding) {
                check(nativeSource(settingsBinding.get) && nativeSource(settingsBinding.set), 'generated settings accessor');
            }
            const oldSettings = renderCamera.pipelineSettings;
            try {
                const cameraSettings = {
                    ...builder._cameraConfigs.settings,
                    _passes: [{
                        getConfigOrder: () => 0,
                        configCamera(selected) { if (selected === renderCamera) ++customCameraConfig; },
                    }],
                };
                renderCamera.pipelineSettings = cameraSettings;
                check(renderCamera.pipelineSettings === cameraSettings, 'camera settings preserve object identity');
                call('actual-default-camera-settings', () => director.tick(0.016));
                check(customCameraConfig === 1 && read() === pixels, 'camera-specific pass configuration and drawing');
            } finally {
                renderCamera.pipelineSettings = oldSettings;
            }

            const secondNode = new cc.Node('Second render camera');
            const secondTarget = new cc.RenderTexture();
            secondTarget.reset({ width: 64, height: 64 });
            secondNode.parent = scene;
            secondNode.setPosition(0, 0, 1000);
            const secondCamera = secondNode.addComponent(cc.Camera);
            secondCamera.projection = cc.Camera.ProjectionType.ORTHO;
            secondCamera.orthoHeight = 32;
            secondCamera.near = 0.1;
            secondCamera.far = 2000;
            secondCamera.priority = camera.priority + 1;
            secondCamera.visibility = camera.visibility;
            secondCamera.clearFlags = 7;
            secondCamera.clearColor = new cc.Color(0, 0, 255, 255);
            secondCamera.targetTexture = secondTarget;
            const secondRenderCamera = secondCamera.camera;
            const secondSettings = secondRenderCamera.pipelineSettings;
            let secondPrepared = 0;
            try {
                await nextFrame();
                const secondBefore = secondTarget.readPixels();
                check(secondBefore.some((byte, index) => index % 4 === 0 && byte > 100), 'second camera draws into its own target');
                secondRenderCamera.pipelineSettings = {
                    ...builder._cameraConfigs.settings,
                    _passes: [{
                        getConfigOrder: () => 0,
                        configCamera (selected) { if (selected === secondRenderCamera) ++secondPrepared; },
                    }],
                };
                call('actual-secondary-camera-settings', () => director.tick(0.016));
                const secondAfter = secondTarget.readPixels();
                check(secondPrepared === 1 && read() === pixels && secondAfter.every((byte, index) => byte === secondBefore[index]),
                    'secondary camera settings select compatibility rendering without changing either target');
            } finally {
                secondRenderCamera.pipelineSettings = secondSettings;
                secondNode.destroy();
                await nextFrame();
                secondTarget.destroy();
            }

            const fullViewportPixels = target.readPixels();
            camera.rect = new cc.Rect(0.25, 0.125, 0.5, 0.75);
            call('actual-default-partial-viewport', () => director.tick(0.016));
            const nativeViewportPixels = target.readPixels();
            cc.macro.CUSTOM_PIPELINE_NAME = 'NativeSimpleRenderFixture';
            call('actual-custom-partial-viewport', () => director.tick(0.016));
            const customViewportPixels = target.readPixels();
            check(nativeViewportPixels.some((byte, i) => byte !== fullViewportPixels[i]), 'partial viewport changes the image');
            check(nativeViewportPixels.every((byte, i) => byte === customViewportPixels[i]), 'partial viewport matches the custom builder');

            const activePipeline = director.root.customPipeline;
            const renderWindow = renderCamera.window;
            const frameMethods = [];
            const overrides = [
                [activePipeline, 'beginSetup'],
                [renderWindow, 'isRenderWindowResized'],
                [renderWindow, 'setRenderWindowResizeHandled'],
                [activePipeline, 'endSetup'],
            ];
            const descriptors = overrides.map(([owner, name]) => Object.getOwnPropertyDescriptor(owner, name));
            try {
                for (const [owner, name] of overrides) {
                    const method = owner[name];
                    Object.defineProperty(owner, name, {
                        configurable: true,
                        get() {
                            frameMethods.push('get:' + name);
                            return function (...args) {
                                check(this === owner, 'render frame method receiver');
                                frameMethods.push(name);
                                return Reflect.apply(method, this, args);
                            };
                        },
                    });
                }
                cc.rendering.forceResizeAllWindows();
                call('actual-render-frame-method-overrides', () => director.tick(0.016));
                equal(frameMethods, overrides.flatMap(([, name]) => ['get:' + name, name]), 'render frame method lookup and order');
            } finally {
                for (const [index, [owner, name]] of overrides.entries()) {
                    if (descriptors[index]) Object.defineProperty(owner, name, descriptors[index]);
                    else delete owner[name];
                }
            }
            cc.macro.CUSTOM_PIPELINE_NAME = previousName;
            await nextFrame();
            const root = director.root;
            const listDescriptor = Object.getOwnPropertyDescriptor(root, 'cameraList');
            let cameraIterations = 0;
            try {
                const cameras = root.cameraList;
                const values = Array.prototype[Symbol.iterator];
                Object.defineProperty(cameras, Symbol.iterator, {
                    value() {
                        check(this === cameras, 'camera iterator receiver');
                        ++cameraIterations;
                        return Reflect.apply(values, this, []);
                    },
                });
                Object.defineProperty(root, 'cameraList', { configurable: true, get() { return cameras; } });
                call('actual-render-camera-iterator-override', () => director.tick(0.016));
                const defaultIterations = cameraIterations;
                cameraIterations = 0;
                cc.rendering.forceResizeAllWindows();
                call('actual-render-camera-iterator-on-resize', () => director.tick(0.016));
                check(cameraIterations === 2, 'explicit resize and graph setup observe the compatibility iterator');
                cameraIterations = defaultIterations;
            } finally {
                if (listDescriptor) Object.defineProperty(root, 'cameraList', listDescriptor);
                else delete root.cameraList;
            }
            const builderMap = cc.rendering.customPipelineBuilderMap;
            const originalBuiltin = builderMap.get('Builtin');
            const beforeRegistryOverride = draws;
            try {
                cc.rendering.setCustomPipeline('Builtin', fixtureBuilder);
                call('actual-render-official-builder-replacement', () => director.tick(0.016));
                check(draws > beforeRegistryOverride, 'registering a replacement changes the active builder');
            } finally {
                cc.rendering.setCustomPipeline('Builtin', originalBuiltin);
            }
            await nextFrame();
            const mapGetDescriptor = Object.getOwnPropertyDescriptor(builderMap, 'get');
            const getBuilder = builderMap.get;
            let registryLookups = 0;
            try {
                Object.defineProperty(builderMap, 'get', {
                    configurable: true,
                    value(name) {
                        check(this === builderMap, 'builder map lookup receiver');
                        if (name === 'Builtin') ++registryLookups;
                        return Reflect.apply(getBuilder, this, [name]);
                    },
                });
                call('actual-render-builder-map-get-override', () => director.tick(0.016));
                const tracked = typeof Object.getOwnPropertyDescriptor(cc.macro, 'CUSTOM_PIPELINE_NAME').set === 'function';
                check(registryLookups === (tracked ? 0 : 1), `default render uses the registered builder entry (${tracked}, ${registryLookups})`);
                const frameLookups = registryLookups;
                check(cc.rendering.getCustomPipeline('Builtin') === originalBuiltin && registryLookups === frameLookups + 1,
                    'explicit builder lookup retains its receiver and override');
                registryLookups = frameLookups;
            } finally {
                if (mapGetDescriptor) Object.defineProperty(builderMap, 'get', mapGetDescriptor);
                else delete builderMap.get;
            }
            rendering = { pixels, after, black, white, draws: true, effectReady: true, materialName, customFixtureBuilder: true, actualDefaultBuiltinSimple: true, cameraEvents, customCameraConfig, partialViewportMatchesCustom: true, frameMethods, cameraIterations, registryLookups, fullBuiltinSetupAccepted: false };
        } finally { cc.macro.CUSTOM_PIPELINE_NAME = previousName; cc.rendering.setCustomPipeline('NativeSimpleRenderFixture', {}); canvasNode.destroy(); cameraNode.destroy(); await nextFrame(); target.destroy(); }
        if (customForwarder) {
            cases.projectForwarderInvoked = state.projectForwarderCalls > 0;
            check(cases.projectForwarderInvoked, 'project forwarder invoked by the render path');
        }
        const result = { mode, variant, cases, observations, rendering, lookupCalls: state.lookupCalls, fullForwardPassesAccepted: false }; state.original = state.ui = null;
        const marker = jsb.fileUtils.getWritablePath() + 'builtin-render-restarted', restarted = jsb.fileUtils.isFileExist(marker), id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify(result), marker + '.' + id + '.json'); console.log('BUILTIN_RENDER ' + JSON.stringify({ id }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
