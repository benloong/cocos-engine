function installPipelineBuildObserver(override) {
    const original = jsb.Node._installNativeShell, state = globalThis.__pipelineBuild = {
        override, nativeState: jsb.Root.prototype.onGlobalPipelineStateChanged,
        generatedRoot: typeof jsb.Root.prototype._borrowBatcher2D === 'function',
    };
    if (original?.length !== 5) return;
    const wrapped = function (...args) {
        const metadata = args[1], result = Reflect.apply(original, this, args);
        if (!state.done && metadata?.renderFramework) state.framework = metadata.renderFramework;
        if (!state.done && metadata?.windowResizeState) {
            state.resizeState = metadata.windowResizeState.state;
            state.resizeMark = metadata.windowResizeState.mark;
        }
        if (!state.done && metadata?.rootAssetView) {
            const root = metadata.rootAssetView;
            state.generatedRoot = !root.pipelineSetup && typeof root.prototype._borrowBatcher2D === 'function';
            if (!state.generatedRoot) state.nativeState = root.pipelineSetup?.stateChanged;
        }
        return result;
    };
    Object.defineProperty(wrapped, 'length', { value: original.length }); jsb.Node._installNativeShell = wrapped;
}
function installPipelineBuildFixture(cc, mode, override) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Pipeline builder'), unloaded, launched);
        setTimeout(() => { try { run(); } catch (error) { console.error('PIPELINE_BUILD_FAILED ' + error.stack); cc.game.end(); } }, 250); return true;
    };
    function run() {
        const check = (value, message) => { if (!value) throw Error(message); }, equal = (value, expected, message) => check(JSON.stringify(value) === JSON.stringify(expected), message + ': ' + JSON.stringify(value));
        const source = value => Function.prototype.toString.call(value).includes('[native code]'), state = globalThis.__pipelineBuild; state.done = true;
        const observations = [], native = mode === 'ON', cases = { directorNative: source(cc.Director.prototype.buildRenderPipeline), rootNative: source(cc.Root.prototype.onGlobalPipelineStateChanged), frameworkNative: ['setEditorPipelineSettings', 'getEditorPipelineSettings', 'defaultWindowResize', 'dispatchResizeEvents'].every(name => source(cc.rendering[name])) };
        const generated = native && Object.getOwnPropertyDescriptor(director, '_root').get === jsb.Director?._getRenderRoot;
        check(cases.directorNative === ((native && !generated) || mode === 'OLD') &&
            cases.rootNative === (native && !state.generatedRoot) && cases.frameworkNative === native, 'public implementation selection');
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const resizeState = state.resizeState;
        if (resizeState) {
            const descriptor = Object.getOwnPropertyDescriptor(resizeState, 'force'), { get, set } = descriptor;
            check(descriptor.configurable && descriptor.enumerable && get.name === 'get' && get.length === 0 && set.name === 'set' && set.length === 1, 'stock resize accessor descriptor');
            const originalForce = get();
            try {
                const { forceResize } = jsb.Node._installNativeShell(undefined, { windowResizeFunction: true });
                check(source(forceResize) && forceResize.name === 'forceResizeAllWindows' && forceResize.length === 0, 'legacy resize callback shape');
                set(false);
                check(forceResize.call(Symbol()) === undefined && get(), 'legacy resize callback ignores its receiver');
                set(false);
                check(new forceResize() instanceof forceResize && get(), 'legacy resize callback remains constructible');
                set(false);
                const framework = { ...state.framework, force: state.resizeMark };
                const packet = jsb.Node._installNativeShell(undefined, { renderFramework: framework });
                check(packet.forceResize() === undefined && get(), 'legacy marker resolves its resize request state');
                check(!jsb.Node._installNativeShell(undefined, { renderFramework: { ...framework, force() {} } }),
                    'unregistered marker supplies no framework state');
                for (const value of [undefined, false, NaN, '', 0n, Symbol(), 1n << 100n, {}]) {
                    check(set.call(null, value) === undefined && get.call(null) === Boolean(value), 'stock resize state truthiness');
                }
                const writes = [], override = new Proxy(resizeState, { set(target, key, value, receiver) {
                    writes.push([target, key, value, receiver]); return Reflect.set(target, key, value, receiver);
                } });
                override.force = 0n;
                check(!resizeState.force && writes.length === 1 && writes[0][0] === resizeState &&
                    writes[0][1] === 'force' && writes[0][2] === 0n && writes[0][3] === override, 'resize state Proxy receiver');
                Object.defineProperty(resizeState, 'force', { configurable: true, get, set(value) { writes.push([this, value]); } });
                cc.rendering.forceResizeAllWindows();
                check(writes.length === 2 && writes[1][0] === resizeState && writes[1][1] === true && !get(), 'framework honors overridden setter');
            } finally {
                Object.defineProperty(resizeState, 'force', descriptor);
                set(originalForce);
            }
        }
        const actual = {}, restores = []; let actualReads = 0;
        if (override) for (const [owner, field] of [[director, '_root'], [director.root, 'customPipeline'], [director.root, 'cameraList'], [cc.macro, 'CUSTOM_PIPELINE_NAME']]) {
            const descriptor = Object.getOwnPropertyDescriptor(owner, field), value = owner[field];
            Object.defineProperty(owner, field, { configurable: true, get() { ++actualReads; return value; } });
            restores.push(() => { if (descriptor) Object.defineProperty(owner, field, descriptor); else delete owner[field]; });
        }
        try {
            for (const [name, action] of [['actualDirectorBuild', () => director.buildRenderPipeline()], ['actualRootState', () => director.root.onGlobalPipelineStateChanged()]]) {
                const result = attempt(name, action); actual[name] = result.threw ? { error: result.error.name } : { returned: result.value === undefined };
            }
        } finally { for (const restore of restores) restore(); }
        if (override) check(actualReads >= 6, 'actual getters observed');
        const raw = Symbol('pipeline'), order = [], legacy = globalThis.cc, savedRendering = Object.getOwnPropertyDescriptor(legacy, 'rendering'), savedName = Object.getOwnPropertyDescriptor(cc.macro, 'CUSTOM_PIPELINE_NAME');
        const pipeline = { beginSetup() { check(this === pipeline && arguments.length === 0, 'begin receiver'); order.push('begin'); return raw; }, endSetup() { order.push('end'); return raw; } }, cameras = [];
        const builder = { setup(...args) { check(this === builder && args[0] === cameras && args[1] === pipeline && args.length === 2, 'builder arguments'); order.push('setup'); return raw; }, onGlobalPipelineStateChanged() { check(this === builder && arguments.length === 0, 'global callback receiver'); order.push('changed'); return raw; } };
        const rendering = { getCustomPipeline(name) { check(this === rendering && name === raw && arguments.length === 1, 'builder lookup'); order.push('lookup'); return builder; }, dispatchResizeEvents(...args) { check(this === rendering && args[0] === cameras && args[1] === builder && args[2] === pipeline && args.length === 3, 'dispatch args'); order.push('dispatch'); return raw; }, forceResizeAllWindows() { check(this === rendering, 'force receiver'); order.push('force'); return raw; } };
        const root = { get customPipeline() { order.push('pipeline'); return pipeline; }, get cameraList() { order.push('cameras'); return cameras; } }, receiver = { get _root() { order.push('root'); return root; } };
        try {
            Object.defineProperty(legacy, 'rendering', { configurable: true, get() { order.push('rendering'); return rendering; } });
            Object.defineProperty(cc.macro, 'CUSTOM_PIPELINE_NAME', { configurable: true, get() { order.push('name'); return raw; } });
            check(call('directorBuild', () => cc.Director.prototype.buildRenderPipeline.call(receiver)) === undefined, 'build return');
            equal(order.splice(0), ['root', 'root', 'pipeline', 'root', 'cameras', 'begin', 'rendering', 'name', 'lookup', 'rendering', 'dispatch', 'setup', 'end'], 'build order and repeats');
            call('directorNoRoot', () => cc.Director.prototype.buildRenderPipeline.call({ _root: null })); equal(order.splice(0), [], 'no-root early return');
            const setup = Object.getOwnPropertyDescriptor(builder, 'setup');
            Object.defineProperty(builder, 'setup', { configurable: true, get() { order.push('setup-get'); throw raw; } });
            const failed = attempt('directorBuildFailure', () => cc.Director.prototype.buildRenderPipeline.call(receiver)); check(failed.threw && failed.error === raw && !order.includes('end'), 'failed setup does not end'); order.length = 0; Object.defineProperty(builder, 'setup', setup);
            if (state.nativeState) {
                const previous = Object.getOwnPropertyDescriptor(state.nativeState, 'call');
                try {
                    Object.defineProperty(state.nativeState, 'call', { configurable: true, get() { order.push('call-get'); return function (value) { check(this === state.nativeState && value === receiver && arguments.length === 1, 'actual Function.call'); order.push('native'); return raw; }; } });
                    call('rootState', () => cc.Root.prototype.onGlobalPipelineStateChanged.call(receiver)); equal(order.splice(0), ['call-get', 'native', 'rendering', 'name', 'lookup', 'changed', 'rendering', 'force'], 'root state order');
                    Object.defineProperty(builder, 'onGlobalPipelineStateChanged', { configurable: true, get() { order.push('changed-get'); return 1; } });
                    call('rootNonCallable', () => cc.Root.prototype.onGlobalPipelineStateChanged.call(receiver)); equal(order.splice(0), ['call-get', 'native', 'rendering', 'name', 'lookup', 'changed-get', 'rendering', 'force'], 'non-callable skips callback but forces');
                    rendering.getCustomPipeline = function () { order.push('missing'); return 0; };
                    call('rootMissingBuilder', () => cc.Root.prototype.onGlobalPipelineStateChanged.call(receiver)); equal(order.splice(0), ['call-get', 'native', 'rendering', 'name', 'missing'], 'missing builder no force');
                } finally { if (previous) Object.defineProperty(state.nativeState, 'call', previous); else delete state.nativeState.call; }
            } else for (const name of ['rootState', 'rootNonCallable', 'rootMissingBuilder']) call(name, () => {});
        } finally { Object.defineProperty(cc.macro, 'CUSTOM_PIPELINE_NAME', savedName); if (savedRendering) Object.defineProperty(legacy, 'rendering', savedRendering); else delete legacy.rendering; }
        const format = state.framework?.format || { BGRA8: 9, DEPTH_STENCIL: 10, R32F: 11, RGBA8: 12 }, force = { force: false };
        const support = state.framework?.support || (device => (device.getFormatFeatures(format.R32F) & 3) === 3 && device.gfxAPI !== 1);
        const config = { state: force, format, support }, api = jsb.Node._installNativeShell?.length === 5 && jsb.Node._installNativeShell(undefined, { renderFramework: config }) || legacyFramework(config);
        cases.frameworkCapability = source(api.dispatchResize); check(cases.frameworkCapability === (native || mode === 'OLD'), 'private framework capability');
        check(call('editorInitial', () => api.getEditor()) === null, 'initial editor state');
        check(call('editorSet', () => api.setEditor(raw)) === undefined && force.force && call('editorGet', () => api.getEditor()) === raw, 'raw editor state'); force.force = false;
        call('frameworkForce', () => api.forceResize()); check(force.force, 'force state'); force.force = false;
        const windows = [0, 1, 2].map(index => ({ width: 10.9 + index, height: 0.4, isRenderWindowResized() { order.push('resized-' + index); return index === 0; }, setRenderWindowResizeHandled() { order.push('handled-' + index); } }));
        const cameraValues = windows.map(window => ({ get window() { order.push('window-' + windows.indexOf(window)); return window; } }));
        const resizeBuilder = { get windowResize() { order.push('callback-get'); return function (ppl, window, camera, width, height) { check(this === resizeBuilder && ppl === raw && cameraValues.includes(camera) && window === windows[cameraValues.indexOf(camera)], 'resize arguments'); order.push(['resize', width, height]); return raw; }; } };
        call('dispatchSkip', () => api.dispatchResize(cameraValues, {}, raw)); equal(order.splice(0), [], 'missing callback no iteration');
        call('dispatchNormal', () => api.dispatchResize(cameraValues, resizeBuilder, raw));
        equal(order.splice(0), ['callback-get', 'window-0', 'resized-0', 'window-0', 'window-0', 'callback-get', 'window-0', ['resize', 10, 1], 'window-0', 'window-1', 'resized-1', 'window-2', 'resized-2', 'handled-0'], 'normal resize order');
        force.force = true; call('dispatchForced', () => api.dispatchResize(cameraValues, resizeBuilder, raw)); check(!force.force && order.filter(value => Array.isArray(value)).length === 3, 'forced all windows and clears flag'); order.length = 0;
        const max = Object.getOwnPropertyDescriptor(Math, 'max'), floor = Object.getOwnPropertyDescriptor(Math, 'floor');
        try {
            Object.defineProperty(Math, 'max', { configurable: true, get() { order.push('max-get'); return function (value, minimum) { check(this === Math && minimum === 1, 'Math.max receiver'); order.push('max'); return value; }; } });
            Object.defineProperty(Math, 'floor', { configurable: true, get() { order.push('floor-get'); return function (value) { check(this === Math, 'Math.floor receiver'); order.push('floor'); return value; }; } });
            call('dispatchMathOverride', () => api.dispatchResize([cameraValues[0]], resizeBuilder, raw));
            check(order.indexOf('max-get') < order.indexOf('floor-get') && order.indexOf('floor') < order.indexOf('max') && order.some(value => Array.isArray(value) && value[1] === 10.9 && value[2] === 0.4), 'actual Math methods/order'); order.length = 0;
        } finally { Object.defineProperty(Math, 'max', max); Object.defineProperty(Math, 'floor', floor); }
        let closed = 0, resizing = 0;
        const iterable = { [Symbol.iterator]() { let index = 0; return { next() { return index < 2 ? { value: cameraValues[index++], done: false } : { done: true }; }, return() { ++closed; return {}; } }; } };
        force.force = true;
        const throwing = { windowResize() { if (++resizing === 2) throw raw; } }, failed = attempt('dispatchPartialFailure', () => api.dispatchResize(iterable, throwing, raw));
        check(failed.threw && failed.error === raw && closed === 1 && force.force && !order.includes('handled-0'), 'iterator close, queued window and force survive callback failure'); order.length = 0;
        call('dispatchPendingRecovery', () => api.dispatchResize([], throwing, raw)); equal(order.splice(0), ['handled-0'], 'pending windows survive failure'); check(!force.force, 'recovery clears force');
        const failingWindow = { ...windows[0], setRenderWindowResizeHandled() { throw raw; } };
        const failedReset = attempt('dispatchResetFailure', () => api.dispatchResize([{ window: failingWindow }], { windowResize() {} }, raw)); check(failedReset.threw && failedReset.error === raw, 'reset failure');
        failingWindow.setRenderWindowResizeHandled = function () { order.push('recovered-reset'); };
        call('dispatchResetRecovery', () => api.dispatchResize([], { windowResize() {} }, raw)); check(order.includes('recovered-reset'), 'queue persists across reset error'); order.length = 0;
        let entered = false, nested = 0;
        const reentrant = { windowResize() { if (!entered) { entered = true; api.dispatchResize([cameraValues[0]], { windowResize() { ++nested; } }, raw); } } };
        call('dispatchReentrant', () => api.dispatchResize([cameraValues[0]], reentrant, raw)); check(nested === 1 && order.filter(value => value === 'handled-0').length === 2, 'nested dispatch shares queue'); order.length = 0;
        const size = { get x() { order.push('x'); return raw; }, get y() { order.push('y'); return null; } }, device = { getFormatFeatures(value) { check(value === format.R32F, 'format query'); order.push('features'); return 3; }, gfxAPI: 999 };
        const window = { colorName: raw, depthStencilName: null, get renderWindowId() { order.push('id'); return { [Symbol.toPrimitive](hint) { check(hint === 'string', 'shadow name hint'); order.push('string'); return '7'; } }; } };
        let expectedWindow = window; const targets = [], ppl = { device, pipelineSceneData: { shadows: { size } }, get addRenderWindow() { order.push('addWindow-get'); return function (...args) { check(this === ppl && args[0] === raw && args[1] === format.BGRA8 && args[2] === raw && args[3] === null && args[4] === expectedWindow && args.length === 5, 'render window arguments'); order.push('addWindow'); }; }, addDepthStencil(...args) { check(this === ppl && args[1] === format.DEPTH_STENCIL && args.length === 4, 'depth arguments'); order.push(args[0] === null ? 'depth' : args[0]); }, get addRenderTarget() { order.push('target-get'); return function (...args) { check(this === ppl && args[2] === raw && args[3] === null, 'shadow arguments'); targets.push(args); order.push(args[0]); }; } };
        check(call('defaultWindowResize', () => api.defaultResize(ppl, window, raw, null)) === undefined, 'default resize return');
        equal(order.splice(0), ['addWindow-get', 'addWindow', 'depth', 'id', 'features', 'target-get', 'string', 'x', 'y', 'ShadowMap7', 'string', 'x', 'y', 'ShadowDepth7'], 'default resize order'); check(targets[0][1] === format.R32F, 'float shadow target');
        window.renderWindowId; const symbolWindow = { ...window, renderWindowId: raw }; order.length = 0;
        expectedWindow = symbolWindow; const symbolFailure = attempt('shadowNameSymbol', () => api.defaultResize(ppl, symbolWindow, raw, null)); check(symbolFailure.threw && symbolFailure.error instanceof TypeError, 'symbol template rejects'); order.length = 0;
        cases.floatSupport = Boolean(state.framework?.supportIdentity);
        const values = [0, 1, 2, 3, 7, -1, 2 ** 32 + 3, NaN, Infinity, { [Symbol.toPrimitive](hint) { check(hint === 'number', 'feature numeric hint'); return 3; } }];
        if (cases.floatSupport) {
            for (const [index, available] of values.entries()) {
                device.getFormatFeatures = () => available; targets.length = 0; expectedWindow = { colorName: raw, depthStencilName: null, renderWindowId: 1 };
                call('floatAvailable-' + index, () => api.defaultResize(ppl, expectedWindow, raw, null));
                check(targets[0][1] === (((available & 3) === 3) ? format.R32F : format.RGBA8), 'feature result ' + index); order.length = 0;
            }
            for (const [name, value] of [['floatBigInt', 3n], ['floatSymbol', raw]]) {
                device.getFormatFeatures = () => value; expectedWindow = { colorName: raw, depthStencilName: null, renderWindowId: 1 };
                const failed = attempt(name, () => api.defaultResize(ppl, expectedWindow, raw, null)); check(failed.threw && failed.error instanceof TypeError, name); order.length = 0;
            }
            device.getFormatFeatures = () => { throw raw; }; expectedWindow = { colorName: raw, depthStencilName: null, renderWindowId: 1 };
            const failed = attempt('floatRawFailure', () => api.defaultResize(ppl, expectedWindow, raw, null)); check(failed.threw && failed.error === raw, 'raw device failure');
        } else for (const name of [...values.map((_, i) => 'floatAvailable-' + i), 'floatBigInt', 'floatSymbol', 'floatRawFailure']) call(name, () => {});
        driver.action = driver.result = null;
        const lifeConfig = { state: { force: false }, format, support() { return true; } }, life = jsb.Node._installNativeShell?.length === 5 && jsb.Node._installNativeShell(undefined, { renderFramework: lifeConfig }) || legacyFramework(lifeConfig), resource = {};
        life.setEditor(resource);
        finish({ mode, override, cases, actual, observations, actualReads }, [new WeakRef(resource), new WeakRef(life.getEditor)], { reader: life.getEditor });
    }
    function finish(result, weak, lifetime) {
        setTimeout(async () => {
            try {
                for (let i = 0; i < 3; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
                if (!weak[0].deref()) throw Error('editor state released while reader alive'); result.editorRetained = true; lifetime.reader = null;
                for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
                if (weak.some(value => value.deref())) throw Error('private framework state retained'); result.collected = true;
                const marker = jsb.fileUtils.getWritablePath() + 'pipeline-build-restarted', restarted = jsb.fileUtils.isFileExist(marker), id = restarted ? 1 : 0;
                jsb.fileUtils.writeStringToFile(JSON.stringify(result), marker + '.' + id + '.json'); console.log('PIPELINE_BUILD ' + JSON.stringify({ id }));
                if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
            } catch (error) { console.error('PIPELINE_BUILD_FAILED ' + error.stack); cc.game.end(); }
        }, 0);
    }
}
