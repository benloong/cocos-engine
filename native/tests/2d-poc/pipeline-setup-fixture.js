function installPipelineSetupObserver(override) {
    const original = jsb.Node._installNativeShell, state = globalThis.__pipelineSetup = { observations: [], reads: 0, probed: false, nativeSetter: jsb.Root.prototype.setRenderPipeline };
    if (original?.length !== 5) return;
    const wrapped = function (...args) {
        const metadata = args[1], root = metadata?.rootAssetView, before = state.reads;
        const result = Reflect.apply(original, this, args); state.probed ||= before !== state.reads;
        if (!state.done && metadata?.diagnosticsRuntime) state.diagnostics = metadata.diagnosticsRuntime.state;
        if (!state.done && metadata?.renderPipelineFactory) state.factoryNamespace = metadata.renderPipelineFactory.namespace;
        if (root?.prototype === jsb.Root.prototype) {
            state.generatedRoot = !root.pipelineSetup && typeof root.prototype._borrowBatcher2D === 'function';
            if (state.generatedRoot && Object.hasOwn(root.descriptors, 'batcher2D')) throw Error('legacy Root batcher installation');
            observe(root.prototype, 'setRenderPipeline', 'actualSetRenderPipeline');
        }
        if (metadata?.directorScheduler) observe(metadata.directorScheduler.prototype, 'init', 'actualDirectorInit');
        return result;
    };
    function observe(prototype, name, role) {
        const method = prototype[name];
        prototype[name] = new Proxy(method, { apply(target, receiver, values) {
            const restores = [];
            if (override && role === 'actualSetRenderPipeline') {
                for (const [owner, field] of [[prototype, '_createBatcher2D'], [prototype, '_getNativeBatcher2D'], [state.cc.macro, 'CUSTOM_PIPELINE_NAME']]) {
                    const descriptor = Object.getOwnPropertyDescriptor(owner, field), value = owner[field];
                    Object.defineProperty(owner, field, { configurable: true, get() { ++state.reads; return value; } });
                    restores.push(() => { if (descriptor) Object.defineProperty(owner, field, descriptor); else delete owner[field]; });
                }
            }
            const driver = { invoke() { this.value = Reflect.apply(target, receiver, values); } };
            try {
                state.observations.push(role); if (!runNativePointerCallback(driver, 'invoke', [], driver)) throw Error('Actual pipeline observation failed');
                return driver.value;
            } finally { prototype[name] = method; if (role === 'actualSetRenderPipeline') state.done = true; for (const restore of restores) restore(); }
        } });
    }
    Object.defineProperty(wrapped, 'length', { value: original.length }); jsb.Node._installNativeShell = wrapped;
}
function installPipelineSetupFixture(cc, mode, override) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene; globalThis.__pipelineSetup.cc = cc;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Pipeline setup'), unloaded, launched);
        setTimeout(() => { try { run(); } catch (error) { console.error('PIPELINE_SETUP_FAILED ' + error.stack); cc.game.end(); } }, 250); return true;
    };
    function run() {
        const check = (value, message) => { if (!value) throw Error(message); }, equal = (value, expected, message) => check(JSON.stringify(value) === JSON.stringify(expected), message);
        const source = value => Function.prototype.toString.call(value).includes('[native code]'), state = globalThis.__pipelineSetup, proto = cc.Root.prototype, native = mode === 'ON';
        const cases = { rootNative: source(proto.setRenderPipeline), batcherNative: source(proto._createBatcher2D), factoryNative: source(cc.rendering.createCustomPipeline), debugNative: source(cc.debug), logNative: source(cc.log) };
        const nativeRoot = native && !state.generatedRoot;
        check(cases.rootNative === nativeRoot && cases.batcherNative === nativeRoot &&
            cases.factoryNative === native && cases.debugNative === native && cases.logNative === native, 'selected pipeline/diagnostic implementation');
        if (state.generatedRoot) {
            check(source(proto._borrowBatcher2D) && !source(Object.getOwnPropertyDescriptor(proto, 'batcher2D').get),
                'generated borrowed getter with a thin public property');
        }
        equal(state.observations, ['ON', 'BEFORE', 'OLD'].includes(mode) ? ['actualDirectorInit', 'actualSetRenderPipeline'] : [], 'startup order');
        check(!state.probed, 'no metadata getter probes'); if (override && state.observations.length) check(state.reads >= 4, 'actual startup repeated getters');
        const observations = state.observations.slice(), weak = [], driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { driver.action = action; observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const raw = Symbol('pipeline value'), order = [], legacy = globalThis.cc, originalRendering = Object.getOwnPropertyDescriptor(legacy, 'rendering'), originalLegacy = Object.getOwnPropertyDescriptor(legacy, 'legacy_rendering'), originalName = Object.getOwnPropertyDescriptor(cc.macro, 'CUSTOM_PIPELINE_NAME');
        const oldCall = Object.getOwnPropertyDescriptor(state.nativeSetter, 'call');
        const receiver = { get _createBatcher2D() { order.push('batcher-get'); return function () { check(this === receiver && arguments.length === 0, 'batcher call'); order.push('batcher'); return raw; }; } };
        const custom = { get createCustomPipeline() { order.push('factory-get'); return function () { check(this === custom && arguments.length === 0, 'custom factory call'); order.push('factory'); return raw; }; } };
        try {
            Object.defineProperty(state.nativeSetter, 'call', { configurable: true, get() { order.push('call-get'); return function (owner, pipeline) { check(this === state.nativeSetter && owner === receiver && arguments.length === 2, 'actual Function.call receiver/arity'); order.push(pipeline === null ? 'native-custom' : 'native-legacy'); return raw; }; } });
            Object.defineProperty(legacy, 'rendering', { configurable: true, get() { order.push('rendering'); return custom; } });
            Object.defineProperty(cc.macro, 'CUSTOM_PIPELINE_NAME', { configurable: true, get() { order.push('name'); return { [Symbol.toPrimitive](hint) { check(hint === 'string', 'template string hint'); order.push('string'); return 'fixture'; } }; } });
            check(call('setCustomPipeline', () => proto.setRenderPipeline.call(receiver, {})) === raw, 'raw native result');
            equal(order.splice(0), ['rendering', 'factory-get', 'factory', 'call-get', 'native-custom', 'name', 'string', 'batcher-get', 'batcher'], 'custom setup evaluation order');
            Object.defineProperty(cc.macro, 'CUSTOM_PIPELINE_NAME', { configurable: true, value: raw });
            const failed = attempt('pipelineNameSymbol', () => proto.setRenderPipeline.call(receiver, true)); check(failed.threw && failed.error instanceof TypeError, 'template symbol rejects');
            equal(order.splice(0), ['rendering', 'factory-get', 'factory', 'call-get', 'native-custom'], 'name failure after installation before batcher');
            const pipeline = { get init() { order.push('init-get'); return function () { check(this === pipeline && arguments.length === 0, 'legacy init receiver/arity'); order.push('init'); return false; }; } };
            const traditional = { createDefaultPipeline() { check(this === traditional && arguments.length === 0, 'legacy factory'); order.push('legacy-factory'); return pipeline; } };
            Object.defineProperty(legacy, 'legacy_rendering', { configurable: true, get() { order.push('legacy'); return traditional; } });
            check(call('setLegacyPipeline', () => proto.setRenderPipeline.call(receiver, 0)) === raw, 'legacy raw result');
            equal(order.splice(0), ['legacy', 'legacy', 'legacy-factory', 'init-get', 'init', 'call-get', 'native-legacy', 'batcher-get', 'batcher'], 'legacy repeats and ignored init false');
            Object.defineProperty(legacy, 'legacy_rendering', { configurable: true, value: null });
            check(call('setMissingPipeline', () => proto.setRenderPipeline.call(receiver, false)) === undefined, 'missing pipeline undefined result');
            equal(order.splice(0), ['batcher-get', 'batcher'], 'missing pipeline still creates batcher');
            Object.defineProperty(legacy, 'rendering', { configurable: true, get() { throw raw; } });
            const broken = attempt('pipelineFactoryFailure', () => proto.setRenderPipeline.call(receiver, true)); check(broken.threw && broken.error === raw, 'factory getter raw failure');
        } finally {
            if (oldCall) Object.defineProperty(state.nativeSetter, 'call', oldCall); else delete state.nativeSetter.call;
            Object.defineProperty(cc.macro, 'CUSTOM_PIPELINE_NAME', originalName);
            if (originalRendering) Object.defineProperty(legacy, 'rendering', originalRendering); else delete legacy.rendering;
            if (originalLegacy) Object.defineProperty(legacy, 'legacy_rendering', originalLegacy); else delete legacy.legacy_rendering;
        }
        let backendReads = 0;
        const direct = { get _getNativeBatcher2D() { ++backendReads; return function () { check(this === direct, 'native batcher receiver'); return raw; }; } };
        check(call('nativeBatcher', () => proto._createBatcher2D.call(direct)) === undefined && direct._batcher === raw && backendReads === 2, 'batcher repeats and assignment');
        call('existingBatcher', () => proto._createBatcher2D.call({ _batcher: {} }));
        const internal = legacy.internal, oldBatcher = Object.getOwnPropertyDescriptor(internal, 'Batcher2D'), batch = { _screens: [], _screenSort: (a, b) => a - b };
        let additions = 0, sorts = 0;
        batch.initialize = function () { check(this === batch && arguments.length === 0, 'batcher init'); return true; };
        batch.addScreen = function (screen) { check(this === batch, 'captured add receiver'); ++additions; batch._screens.push(screen); return raw; };
        const nativeBatch = { sortRootNodes() { check(this === nativeBatch && arguments.length === 0, 'native sort'); ++sorts; } };
        const fallback = { getBatcher2D() { return nativeBatch; } };
        try {
            Object.defineProperty(internal, 'Batcher2D', { configurable: true, value: function (root) { check(new.target && arguments.length === 1 && root === fallback, 'fallback constructor'); return batch; } });
            call('fallbackBatcher', () => proto._createBatcher2D.call(fallback)); check(fallback._batcher === batch && batch._nativeObj === nativeBatch, 'fallback initialized eagerly');
            call('batcherAdd', () => { check(batch.addScreen(3) === undefined, 'add result ignored'); batch.addScreen(3); batch.addScreen(1); }); check(additions === 2, 'includes deduplicates');
            call('batcherSort', () => batch.sortScreens()); equal(batch._screens, [1, 3], 'screens sorted'); check(sorts === 1, 'native roots sorted');
            const invalid = attempt('batcherStrictReceiver', () => batch.addScreen.call(null, 2)); check(invalid.threw && invalid.error instanceof TypeError, 'strict adapter receiver');
            const failedRoot = { destroy() { check(this === failedRoot, 'failed root destroy'); order.push('destroy'); } };
            Object.defineProperty(internal, 'Batcher2D', { configurable: true, value: function () { return { initialize() { return false; } }; } });
            call('batcherInitializeFalse', () => proto._createBatcher2D.call(failedRoot)); check(failedRoot._batcher === null && order.pop() === 'destroy', 'failed batcher cleared/destroyed');
        } finally { if (oldBatcher) Object.defineProperty(internal, 'Batcher2D', oldBatcher); else delete internal.Batcher2D; }
        weak.push(new WeakRef(batch), new WeakRef(batch.addScreen), new WeakRef(batch.sortScreens));
        const namespace = { get Factory() { order.push('Factory'); return { createPipeline() { check(arguments.length === 0, 'factory zero args'); order.push('created'); return raw; } }; } };
        const packet = jsb.Node._installNativeShell?.length === 5 ? jsb.Node._installNativeShell(undefined, { renderPipelineFactory: { namespace } }) : undefined;
        let last;
        const create = packet?.create || function createCustomPipeline() { last = namespace.Factory.createPipeline(); return last; };
        cases.factoryCapability = source(create); check(cases.factoryCapability === (native || mode === 'OLD'), 'factory capability separate from selected module');
        order.length = 0; check(call('privatePipelineFactory', () => create.call({})) === raw, 'factory raw return'); equal(order.splice(0), ['Factory', 'created'], 'actual namespace/factory lookup');
        // Last factory value stays alive until replacement and is released with
        // its private factory, matching the old module-local pipeline variable.
        const lifeNamespace = { Factory: { createPipeline() { return {}; } } }, lifetime = jsb.Node._installNativeShell?.length === 5 ? jsb.Node._installNativeShell(undefined, { renderPipelineFactory: { namespace: lifeNamespace } }) : undefined;
        let previous; const lifeCreate = lifetime?.create || function () { previous = lifeNamespace.Factory.createPipeline(); return previous; };
        const first = lifeCreate(); weak.push(new WeakRef(first), new WeakRef(lifeCreate));
        const diagnosticState = { ccDebug: function () { 'use strict'; check(this === undefined && arguments.length === 2 && arguments[0] === raw && arguments[1] === 2, 'diagnostic receiver/raw arguments'); return raw; }, ccLog: function () { return raw; } };
        function debug(...args) { return (0, diagnosticState.ccDebug)(...args); } function log(...args) { return (0, diagnosticState.ccLog)(...args); }
        if (jsb.Node._installNativeShell?.length === 5) jsb.Node._installNativeShell(undefined, { diagnosticsRuntime: { state: diagnosticState, debug, log } });
        const diagnosticPacket = jsb.Node._installNativeShell?.length === 5 ? jsb.Node._installNativeShell(undefined, { diagnosticsExports: { debug, log } }) : undefined;
        const actualDebug = diagnosticPacket?.debug || debug, actualLog = diagnosticPacket?.log || log;
        check(call('diagnosticDebug', () => actualDebug.call({}, raw, 2)) === raw && call('diagnosticLog', () => actualLog(raw)) === raw, 'diagnostic raw results');
        const savedIterator = Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator);
        call('diagnosticSpread', () => {
            Object.defineProperty(Array.prototype, Symbol.iterator, { configurable: true, value: function* () { order.push('iterator'); yield raw; } });
            diagnosticState.ccDebug = function (value) { check(arguments.length === 1 && value === raw, 'actual rest-array spread'); order.push('backend'); return raw; };
            try { check(actualDebug('original') === raw, 'spread result'); } finally { Object.defineProperty(Array.prototype, Symbol.iterator, savedIterator); }
        }); equal(order.splice(0), ['iterator', 'backend'], 'rest iterator before backend call');
        call('diagnosticSpreadFailure', () => {
            Object.defineProperty(diagnosticState, 'ccDebug', { configurable: true, get() { order.push('backend-get'); return function () { throw Error('unreachable backend'); }; } });
            Object.defineProperty(Array.prototype, Symbol.iterator, { configurable: true, get() { order.push('iterator-get'); throw raw; } });
            try { let caught; try { actualDebug(); } catch (error) { caught = error; } check(caught === raw, 'raw spread iterator getter failure'); }
            finally { Object.defineProperty(Array.prototype, Symbol.iterator, savedIterator); }
        }); equal(order.splice(0), ['backend-get', 'iterator-get'], 'backend selected before spread evaluation');
        Object.defineProperty(diagnosticState, 'ccDebug', { configurable: true, get() { throw raw; } });
        const failDiagnostic = attempt('diagnosticGetterFailure', () => actualDebug()); check(failDiagnostic.threw && failDiagnostic.error === raw, 'diagnostic getter exception');
        weak.push(new WeakRef(diagnosticState), new WeakRef(actualDebug), new WeakRef(actualLog));
        driver.action = driver.result = null; cases.behavior = true; finish({ mode, override, cases, observations }, weak, { factory: lifeCreate, first: new WeakRef(first) });
    }
    function finish(result, weak, lifetime) {
        setTimeout(async () => {
            try {
                for (let i = 0; i < 3; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
                if (!lifetime.first.deref()) throw Error('last factory value released before replacement'); result.factoryValueRetained = true;
                lifetime.factory(); lifetime.factory = null;
                for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
                const retained = weak.flatMap((value, index) => value.deref() ? [index] : []); if (retained.length) throw Error('pipeline adapters retained indexes=' + retained.join()); result.collected = true;
                const marker = jsb.fileUtils.getWritablePath() + 'pipeline-setup-restarted', restarted = jsb.fileUtils.isFileExist(marker), id = restarted ? 1 : 0;
                jsb.fileUtils.writeStringToFile(JSON.stringify(result), marker + '.' + id + '.json'); console.log('PIPELINE_SETUP ' + JSON.stringify({ id }));
                if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
            } catch (error) { console.error('PIPELINE_SETUP_FAILED ' + error.stack); cc.game.end(); }
        }, 0);
    }
}

function installPipelineFactoryFixture(cc, mode) {
    const { director, DirectorEvent } = cc;
    const loadScene = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = loadScene;
        director.runSceneImmediate(new cc.Scene('Native pipeline factory'), unloaded, launched);
        setTimeout(() => run().catch(error => {
            console.error('PIPELINE_SETUP_FAILED ' + error.stack);
            cc.game.end();
        }), 250);
        return true;
    };
    const check = (condition, message) => {
        if (!condition) throw Error(message);
    };
    async function run() {
        const marker = jsb.fileUtils.getWritablePath() + 'pipeline-setup-restarted';
        const restarted = jsb.fileUtils.isFileExist(marker);
        const { Factory } = render;
        const descriptor = Object.getOwnPropertyDescriptor(Factory, 'createPipeline');
        const { createCustomPipeline } = cc.rendering;
        check(descriptor && Function.prototype.toString.call(descriptor.value).includes('[native code]'), 'generated Factory binding');
        const pipeline = createCustomPipeline();
        check(pipeline && pipeline === createCustomPipeline(), 'stable native pipeline wrapper');

        const withFactory = callback => {
            Object.defineProperty(Factory, 'createPipeline', { configurable: true, value: callback });
            try { return createCustomPipeline(); }
            finally { Object.defineProperty(Factory, 'createPipeline', descriptor); }
        };
        const sentinel = Symbol('factory failure');
        let probe;
        try { withFactory(() => { throw sentinel; }); }
        catch (error) { probe = error; }
        check(probe === sentinel, 'propagate the original factory failure');

        const weak = new WeakRef(withFactory(function () {
            check(this === Factory && arguments.length === 0, 'factory call receiver and arity');
            return {};
        }));
        const collect = async () => {
            for (let i = 0; i < 5; ++i) {
                await new Promise(resolve => director.once(DirectorEvent.END_FRAME, resolve));
                jsb.garbageCollect();
            }
        };
        await collect();
        check(weak.deref(), 'last pipeline wrapper is retained until replacement');
        check(createCustomPipeline() === pipeline, 'restore the actual Native factory');
        await collect();
        check(!weak.deref(), 'replaced result can be collected');

        const id = restarted ? 1 : 0;
        const sample = { mode, cases: { stablePipeline: true, rawFactoryError: true, wrapperRetention: true }, observations: [] };
        jsb.fileUtils.writeStringToFile(JSON.stringify(sample), marker + '.' + id + '.json');
        console.log('PIPELINE_SETUP ' + JSON.stringify({ id }));
        if (mode === 'ON' && !restarted) {
            jsb.fileUtils.writeStringToFile('1', marker);
            director.once(DirectorEvent.END_FRAME, () => __restartVM());
        } else {
            cc.game.end();
        }
    }
}
