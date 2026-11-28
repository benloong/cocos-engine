function installBuiltinPostGPUObserver(profile) {
    const install = jsb.Node._installNativeShell, state = globalThis.__postGPU = { profile, sourceProbeCalls: 0, userReads: 0, loaderCalls: 0 };
    if (install?.length !== 5) return;
    function wrapped(...args) {
        const result = Reflect.apply(install, this, args);
        if (args[1]?.renderPipelineServices) {
            const set = result.setBuilder;
            result.setBuilder = function (...values) {
                if (values[0] !== 'Builtin' || state.original) return Reflect.apply(set, this, values);
                state.original = Object.fromEntries(['Line', 'Plane', 'Ray', 'Triangle', 'Sphere', 'AABB', 'Capsule', 'Frustum'].map(name => [name, Object.getOwnPropertyDescriptors(ns[name].prototype)]));
                let restore;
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
function installBuiltinPostGPUFixture(cc, mode, profile) {
    'use strict';
    const { director } = cc, loadScene = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = loadScene; const scene = new cc.Scene('Native post GPU'); director.runSceneImmediate(scene, unloaded, launched);
        setTimeout(() => run(scene).catch(error => { console.error('BUILTIN_POST_GPU_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run(scene) {
        const check = (value, message) => { if (!value) throw Error(message); }, equal = (a, b, message) => check(JSON.stringify(a) === JSON.stringify(b), message);
        const nextFrame = () => new Promise(resolve => director.once(cc.DirectorEvent.AFTER_DRAW, resolve));
        const nativeSource = value => Function.prototype.toString.call(value).includes('[native code]');
        const builder = cc.rendering.getCustomPipeline('Builtin'), pipeline = director.root.customPipeline;
        const state = globalThis.__postGPU, known = !['sdk', 'unknown'].includes(profile), native = mode === 'ON' && known, raw = Symbol('geometry cache');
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
        const materials = {};
        for (const name of ['FXAA', 'FSR', 'BloomKawase', 'BloomMipmap']) materials[name] = await new Promise((resolve, reject) => cc.resources.load('NativePost/' + name, cc.Material, (error, value) => error ? reject(error) : resolve(value)));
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
        const oldFloat = pipeline.getMacroBool('CC_USE_FLOAT_OUTPUT'), profiles = {};
        try {
            material.setProperty('mainColor', new cc.Color(255, 255, 255, 255)); await nextFrame(); await nextFrame(); await nextFrame();
            const settings = builder._cameraConfigs.settings;
            camera.camera.pipelineSettings = { ...settings, fxaa: { ...settings.fxaa }, fsr: { ...settings.fsr }, bloom: { ...settings.bloom }, toneMapping: { ...settings.toneMapping }, colorGrading: { ...settings.colorGrading } };
            const selected = camera.camera.pipelineSettings;
            for (const [name, hdr, fxaa, fsr] of [['forward', false, false, false], ['fxaa', false, true, false], ['fsr', false, false, true], ['combined-hdr', true, true, true]]) {
                selected.fxaa.enabled = fxaa; selected.fxaa.material = materials.FXAA; selected.fsr.enabled = fsr; selected.fsr.material = materials.FSR;
                selected.enableShadingScale = fsr; selected.shadingScale = fsr ? 0.5 : 1;
                pipeline.setMacroBool('CC_USE_FLOAT_OUTPUT', hdr); director.root.onGlobalPipelineStateChanged();
                for (const pass of material.passes) check(pass.tryCompile(), 'model shader compile');
                for (const pass of builder._copyAndTonemapMaterial.passes) check(pass.tryCompile(), 'tone shader compile');
                cc.rendering.forceResizeAllWindows(); await nextFrame(); await nextFrame(); await nextFrame();
                check((!fxaa || builder._cameraConfigs.enableFXAA) && (!fsr || builder._cameraConfigs.enableFSR) && Boolean(builder._cameraConfigs.enableHDR) === hdr, 'actual profile configuration: ' + name);
                passNames.length = 0; call(name + '-white', () => director.tick(0.016)); const first = pixels(), passes = passNames.slice();
                const lightCount = builder._forwardPass.forwardLighting.lights.length; check(lightCount === 2, 'real point-light culling: ' + lightCount);
                check(first.count >= 128 && first.count <= 512, 'real Model white pixels: ' + name + ':' + first.count + ' center=' + first.center);
                equal(first.corner, [0, 0, 0, 255], 'real Model background: ' + name);
                check(passes.includes('cc-fxaa') === fxaa, 'real FXAA pass selection');
                check(passes.includes('cc-fsr-easu') === fsr && passes.includes('cc-fsr-rcas') === fsr, 'real FSR two-pass chain selection');
                if (hdr) check(passes.includes('cc-tone-mapping'), 'real HDR tone pass');
                material.setProperty('mainColor', new cc.Color(0, 0, 0, 255)); call(name + '-black', () => director.tick(0.016)); const dark = pixels(); check(dark.count === 0, 'real Model black pixels: ' + name + ':' + dark.count);
                material.setProperty('mainColor', new cc.Color(255, 255, 255, 255)); call(name + '-restored', () => director.tick(0.016)); const restored = pixels(); equal(restored.bytes, first.bytes, 'real Model restored pixels: ' + name);
                profiles[name] = { hdr, fxaa, fsr, passes, first, black: dark.count, restored: restored.count, lightCount };
            }
        } finally {
            pipeline.setMacroBool('CC_USE_FLOAT_OUTPUT', oldFloat); if (addDescriptor) Object.defineProperty(pipeline, 'addRenderPass', addDescriptor); else delete pipeline.addRenderPass;
            scene.renderScene.removeModel(model); director.root.destroyModel(model); node.destroy(); cameraNode.destroy(); await nextFrame(); mesh.destroy(); material.destroy(); target.destroy();
            for (const light of lights) { scene.renderScene.removePointLight(light); light.destroy(); } for (const lightNode of lightNodes) lightNode.destroy();
        }
        check(state.sourceProbeCalls === 0, 'unexpected user source/metadata probe');
        check(state.loaderCalls === 0, 'unexpected loader lookup');
        const result = { mode, profile, selection, viewSelection, assets, observations, profiles, sourceProbeCalls: state.sourceProbeCalls, loaderCalls: state.loaderCalls, copiedPreserved: state.copiedPreserved === true, overridePreserved: state.overridePreserved === true, userGetterObserved: state.userReads > 0, usesRawNativeModel: true, addsRendererComponents: false };
        const marker = jsb.fileUtils.getWritablePath() + 'builtin-post-gpu-restarted', restarted = jsb.fileUtils.isFileExist(marker), id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify(result), marker + '.' + id + '.json'); console.log('BUILTIN_POST_GPU ' + JSON.stringify({ id }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
