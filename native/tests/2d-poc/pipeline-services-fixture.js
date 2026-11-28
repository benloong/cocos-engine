function installPipelineServicesObserver(override) {
    const original = jsb.Node._installNativeShell, state = globalThis.__pipelineServices = { observations: [], reads: 0 };
    if (original?.length !== 5) return;
    const wrapped = function (...args) {
        const metadata = args[1], result = Reflect.apply(original, this, args);
        if (!state.done && !state.setup && metadata?.renderPipelineServices) {
            state.setup = metadata.renderPipelineServices;
            if (result?.init) {
                const init = result.init;
                result.init = new Proxy(init, { apply(target, receiver, values) {
                    result.init = init;
                    const restores = [];
                    if (override) {
                        const factory = state.setup.namespace.Factory;
                        for (const [owner, name] of [[state.setup.namespace, 'Factory'], [factory, 'init']]) {
                            const descriptor = Object.getOwnPropertyDescriptor(owner, name), value = owner[name];
                            Object.defineProperty(owner, name, { configurable: true, get() { ++state.reads; return value; } });
                            restores.push(() => Object.defineProperty(owner, name, descriptor));
                        }
                    }
                    const driver = { invoke() { this.value = Reflect.apply(target, receiver, values); } };
                    try { state.observations.push('actualPipelineInit'); if (!runNativePointerCallback(driver, 'invoke', [], driver)) throw Error('pipeline init observation'); return driver.value; }
                    finally { for (const restore of restores.reverse()) restore(); }
                } });
            }
        }
        return result;
    };
    Object.defineProperty(wrapped, 'length', { value: original.length }); jsb.Node._installNativeShell = wrapped;
}
function installPipelineServicesFixture(cc, mode, override) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Pipeline services'), unloaded, launched);
        setTimeout(() => { try { run(); } catch (error) { console.error('PIPELINE_SERVICES_FAILED ' + error.stack); cc.game.end(); } }, 250); return true;
    };
    function run() {
        const check = (value, message) => { if (!value) throw Error(message); }, equal = (value, expected, message) => check(JSON.stringify(value) === JSON.stringify(expected), message + ": " + JSON.stringify(value));
        const state = globalThis.__pipelineServices; state.done = true;
        const observations = state.observations.slice(), native = mode === 'ON', capability = Boolean(jsb.Node._installNativeShell?.length === 5 && jsb.Node._installNativeShell(undefined, { renderPipelineServices: {} })?.init);
        const source = value => Function.prototype.toString.call(value).includes('[native code]');
        const cases = { capability, publicNative: ['init', 'destroy', 'getPassID', 'getSubpassID', 'getPhaseID', 'completePhaseName', 'getCustomPipeline', 'setCustomPipeline'].every(name => source(cc.rendering[name])) };
        check(cases.publicNative === native, 'public implementation selection');
        equal(observations, native ? ['actualPipelineInit'] : [], 'actual startup init once');
        if (native && override) check(state.reads === 2, 'actual getter overrides observed');
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const raw = Symbol('raw pipeline service value'), order = [], builders = new Map(), weak = [];
        let module = { getPassID(name) { check(this === module && arguments.length === 1, 'pass receiver/arity'); order.push(['pass', name]); return raw; },
            getSubpassID(pass, name) { check(this === module && arguments.length === 2 && pass === raw, 'subpass receiver/arity'); order.push(['subpass', name]); return raw; },
            getPhaseID(pass, name) { check(this === module && arguments.length === 2 && pass === raw, 'phase receiver/arity'); order.push(['phase', name]); return raw; } };
        let initData, nextModule = module, failInit = false;
        const factory = { get init() { order.push('init-get'); return function (device, data) { check(this === factory && device === raw && arguments.length === 2, 'init receiver/arity'); order.push('init'); initData = data; if (failInit) throw raw; return nextModule; }; },
            get destroy() { order.push('destroy-get'); return function (value) { check(this === factory && value === nextModule && arguments.length === 1, 'destroy raw module'); order.push('destroy'); return raw; }; } };
        const ns = { get Factory() { order.push('Factory'); return factory; } }, setup = { namespace: ns, zlib: state.setup?.zlib || { Inflate: function () { throw Error('missing codec'); } }, builders,
            resize() { 'use strict'; check(this === undefined && arguments.length === 0, 'resize receiver/arity'); order.push('resize'); return raw; } };
        const api = jsb.Node._installNativeShell?.length === 5 && jsb.Node._installNativeShell(undefined, { renderPipelineServices: setup }) || legacyPipelineServices(setup);
        check(source(api.init) === capability, 'isolated capability');
        const beforeInit = attempt('queryBeforeInit', () => api.pass()); check(beforeInit.threw && beforeInit.error instanceof TypeError, 'module starts undefined');
        const layout = new ArrayBuffer(12);
        check(call('initPlain', () => api.init(raw, layout)) === undefined && initData === layout, 'original plain buffer'); equal(order.splice(0), ['Factory', 'init-get', 'init'], 'plain init order');
        for (const [name, input] of [['initEmpty', null], ['initShort', new ArrayBuffer(7)], ['initFalsy', 0]]) {
            check(call(name, () => api.init(raw, input)) === undefined && initData instanceof ArrayBuffer && initData.byteLength === 0, name); equal(order.splice(0), ['Factory', 'init-get', 'init'], name + ' order');
        }
        check(call('queryPassDefault', () => api.pass()) === raw, 'default pass'); equal(order.splice(0), [['pass', 'default']], 'default pass arguments');
        check(call('queryPassRaw', () => api.pass(raw)) === raw, 'raw pass'); equal(order.splice(0), [['pass', raw]], 'raw pass arguments');
        check(call('querySubpass', () => api.subpass(raw, null)) === raw, 'raw subpass'); equal(order.splice(0), [['subpass', null]], 'subpass arguments');
        check(call('queryPhaseDefault', () => api.phase(raw)) === raw, 'default phase'); equal(order.splice(0), [['phase', 'default']], 'default phase arguments');
        const numberString = Object.getOwnPropertyDescriptor(Number.prototype, 'toString'), phase = Object.getOwnPropertyDescriptor(module, 'getPhaseID');
        try {
            Object.defineProperty(module, 'getPhaseID', { configurable: true, get() { order.push('phase-get'); return phase.value; } });
            Object.defineProperty(Number.prototype, 'toString', { configurable: true, get() { 'use strict'; check(Object.is(this, -0), 'numeric getter raw receiver'); order.push('number-get'); return function () { 'use strict'; check(Object.is(this, -0) && arguments.length === 0, 'numeric call receiver'); order.push('number-call'); return raw; }; } });
            check(call('queryPhaseNumeric', () => api.phase(raw, -0)) === raw, 'numeric raw conversion'); equal(order.splice(0), ['phase-get', 'number-get', 'number-call', ['phase', raw]], 'callee before numeric argument');
            check(call('completeNumeric', () => api.complete(-0)) === raw, 'complete preserves raw conversion'); equal(order.splice(0), ['number-get', 'number-call'], 'complete numeric order');
        } finally { Object.defineProperty(Number.prototype, 'toString', numberString); Object.defineProperty(module, 'getPhaseID', phase); }
        check(call('completeValues', () => [api.complete(''), api.complete(raw), api.complete(1n), api.complete(null)]).join('|') === '|default|default|default', 'complete value cases');
        call('setBuilder', () => { check(api.setBuilder(raw, 0) === undefined, 'set return'); }); equal(order.splice(0), ['resize'], 'set resizes');
        builders.set('Forward', module); check(call('getBuilderFallback', () => api.getBuilder(raw)) === module, 'false builder fallback');
        builders.set(raw, raw); check(call('getBuilderRaw', () => api.getBuilder(raw)) === raw, 'raw truthy builder');
        const oldGet = Object.getOwnPropertyDescriptor(builders, 'get');
        Object.defineProperty(builders, 'get', { configurable: true, get() { order.push('map-get'); return function (key) { check(this === builders, 'map dynamic receiver'); order.push(key === raw ? 'requested' : key); return key === raw ? false : raw; }; } });
        check(call('getBuilderDynamic', () => api.getBuilder(raw)) === raw, 'map fallback result'); equal(order.splice(0), ['map-get', 'requested', 'map-get', 'Forward'], 'map repeated dynamic lookup');
        if (oldGet) Object.defineProperty(builders, 'get', oldGet); else delete builders.get;
        failInit = true; const failed = attempt('initFailure', () => api.init(raw, layout)); check(failed.threw && failed.error === raw, 'factory raw failure'); order.length = 0; failInit = false;
        check(call('queryAfterFailure', () => api.pass()) === raw, 'module survives init failure'); order.length = 0;
        check(call('destroy', () => api.destroy()) === undefined, 'destroy ignores raw backend result'); equal(order.splice(0), ['Factory', 'destroy-get', 'destroy'], 'destroy order');
        check(call('queryAfterDestroy', () => api.pass()) === raw, 'destroy retains module slot'); order.length = 0;
        const arrayType = Object.getOwnPropertyDescriptor(globalThis, 'ArrayBuffer');
        try {
            Object.defineProperty(globalThis, 'ArrayBuffer', { configurable: true, get() { order.push('ArrayBuffer'); return arrayType.value; } });
            call('initEmptyOrder', () => api.init(raw, null)); equal(order.splice(0), ['Factory', 'init-get', 'ArrayBuffer', 'init'], 'empty argument after callee lookup');
        } finally { Object.defineProperty(globalThis, 'ArrayBuffer', arrayType); }
        const dataType = Object.getOwnPropertyDescriptor(globalThis, 'DataView');
        try {
            Object.defineProperty(globalThis, 'DataView', { configurable: true, value: function (data, offset, size) { check(data === layout && offset === 0 && size === 8, 'DataView constructor args'); order.push('DataView'); return { getUint32(value) { check(value === 0 && arguments.length === 1, 'header args'); order.push('header'); return 0; } }; } });
            const exotic = { get byteLength() { order.push('byteLength'); return { [Symbol.toPrimitive](hint) { check(hint === 'number', 'length compare number hint'); order.push('length-number'); return 8n; } }; } };
            globalThis.DataView = function (data) { check(data === exotic, 'exotic buffer preserved'); order.push('DataView'); return { getUint32() { order.push('header'); return 0; } }; };
            call('initCoercion', () => api.init(raw, exotic)); equal(order.splice(0), ['byteLength', 'length-number', 'DataView', 'header', 'Factory', 'init-get', 'init'], 'length coercion order');
        } finally { Object.defineProperty(globalThis, 'DataView', dataType); }
        // The default legacy codec remains an explicit residual in this batch.
        const compressed = new Uint8Array(12); compressed.fill(255, 0, 4); compressed.set([120, 156, 3, 0], 8);
        call('initCompressed', () => { if (state.setup) { api.init(raw, compressed.buffer); check(initData.byteLength === 32768, 'legacy padded backing buffer'); order.length = 0; } });
        const typedInput = {}, uint8 = Object.getOwnPropertyDescriptor(globalThis, 'Uint8Array'), compressedResult = { get buffer() { order.push('decoded-buffer'); return layout; } };
        const customSetup = { ...setup, zlib: { get Inflate() { order.push('Inflate-get'); return function (input) { check(input === typedInput, 'inflater receives typed input'); order.push('Inflate'); return { get decompress() { order.push('decompress-get'); return function () { order.push('decompress'); return compressedResult; }; } }; }; } } };
        const custom = jsb.Node._installNativeShell?.length === 5 && jsb.Node._installNativeShell(undefined, { renderPipelineServices: customSetup }) || legacyPipelineServices(customSetup);
        try {
            Object.defineProperty(globalThis, 'Uint8Array', { configurable: true, get() { order.push('Uint8Array-get'); return function (data, offset) { check(data === compressed.buffer && offset === 8, 'compressed view args'); order.push('Uint8Array'); return typedInput; }; } });
            call('initCompressedCustom', () => custom.init(raw, compressed.buffer)); check(initData === layout, 'decoded raw buffer');
            equal(order.splice(0), ['Inflate-get', 'Uint8Array-get', 'Uint8Array', 'Inflate', 'decompress-get', 'decompress', 'Factory', 'init-get', 'decoded-buffer', 'init'], 'compressed order');
        } finally { Object.defineProperty(globalThis, 'Uint8Array', uint8); }
        const lifeSetup = { ...setup, namespace: { Factory: { init() { return {}; }, destroy() {} } } }, life = jsb.Node._installNativeShell?.length === 5 && jsb.Node._installNativeShell(undefined, { renderPipelineServices: lifeSetup }) || legacyPipelineServices(lifeSetup);
        const lifeModule = {}; let lastModule = lifeModule;
        lifeSetup.namespace.Factory.init = () => lastModule; life.init(raw, null); weak.push(new WeakRef(lifeModule), new WeakRef(life.init), new WeakRef(lifeSetup));
        lastModule = null; driver.action = driver.result = null; cases.behavior = true;
        finish({ mode, override, cases, observations }, weak, { init: life.init });
    }
    function finish(result, weak, lifetime) {
        setTimeout(async () => {
            try {
                for (let i = 0; i < 3; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
                if (!weak[0].deref()) throw Error('module released while service alive'); result.moduleRetained = true;
                lifetime.init = null;
                for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
                const retained = weak.flatMap((value, index) => value.deref() ? [index] : []); if (retained.length) throw Error('pipeline services retained ' + retained); result.collected = true;
                const marker = jsb.fileUtils.getWritablePath() + 'pipeline-services-restarted', restarted = jsb.fileUtils.isFileExist(marker), id = restarted ? 1 : 0;
                jsb.fileUtils.writeStringToFile(JSON.stringify(result), marker + '.' + id + '.json'); console.log('PIPELINE_SERVICES ' + JSON.stringify({ id }));
                if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
            } catch (error) { console.error('PIPELINE_SERVICES_FAILED ' + error.stack); cc.game.end(); }
        }, 0);
    }
}
