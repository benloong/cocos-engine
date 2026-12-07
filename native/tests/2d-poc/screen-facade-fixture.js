function installScreenFacadeObserver(override) {
    const setup = jsb.Director?._installPointerSources;
    const state = globalThis.__screenFacadeState = { early: 0, reads: 0, probed: false };
    if (setup?.length !== 6 && setup?.length !== 7 && setup?.length !== 8 && setup?.length !== 9) return;
    const wrapped = function (...args) {
        if (args.length !== 2 || args[1] !== 'screen-facade') return Reflect.apply(setup, this, args);
        ++state.early;
        if (override) { const original = args[0].descriptors.devicePixelRatio.get; state.selected = function () { ++state.reads; return Reflect.apply(original, this, []); }; Object.defineProperty(args[0].prototype, 'devicePixelRatio', { configurable: true, get: state.selected }); }
        const before = state.reads, saved = Object.getOwnPropertyDescriptor(Object.prototype, 'value');
        try { if (override) Object.defineProperty(Object.prototype, 'value', { configurable: true, get() { throw Error('inherited descriptor value'); } }); return Reflect.apply(setup, this, args); }
        finally { state.probed = state.reads !== before; if (override) { if (saved) Object.defineProperty(Object.prototype, 'value', saved); else delete Object.prototype.value; } }
    };
    Object.defineProperty(wrapped, 'length', { value: setup.length }); jsb.Director._installPointerSources = wrapped;
}
function installScreenFacadeFixture(cc, mode, override, withoutInstaller) {
    const { director, screen, settings } = cc, native = mode === 'ON', restart = ['ON', 'OLD'].includes(mode), load = director.loadScene;
    if (withoutInstaller && override) {
        const prototype = Object.getPrototypeOf(screen);
        const original = Object.getOwnPropertyDescriptor(prototype, 'devicePixelRatio').get;
        Object.defineProperty(prototype, 'devicePixelRatio', { configurable: true, get() { return Reflect.apply(original, this, []); } });
    }
    const check = (ok, why) => { if (!ok) throw Error(why); };
    director.loadScene = function (_name, launched, unloaded) { director.loadScene = load; director.runSceneImmediate(new cc.Scene('Public Screen'), unloaded, launched); setTimeout(() => run().catch(error => { console.error('SCREEN_FACADE_FAILED ' + error.stack); cc.game.end(); }), 250); return true; };
    async function run() {
        director.pause(); const marker = jsb.fileUtils.getWritablePath() + 'screen-facade-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const adapter = globalThis.__screenAdapter, legacy = globalThis.__screenLegacy, proto = Object.getPrototypeOf(screen), state = globalThis.__screenFacadeState;
        const entries = [['init','value',0],['devicePixelRatio','get',0],['windowSize','get',0],['windowSize','set',1],['resolution','get',0],['supportsFullScreen','get',0],['fullScreen','value',0],['requestFullScreen','value',3],['exitFullScreen','value',0],['autoFullScreen','value',2],['disableAutoFullScreen','value',1],['on','value',3],['once','value',3],['off','value',3]];
        const methods = entries.map(([name, part]) => Object.getOwnPropertyDescriptor(proto, name)[part]);
        const signatures = methods.map((fn, i) => { const flag = Function.prototype.toString.call(fn).includes('[native code]'); check(flag === (native && !withoutInstaller && !(override && i === 1)), 'method implementation'); if (!(override && i === 1)) check(fn.length === entries[i][2] && fn.name === (entries[i][1] === 'value' ? entries[i][0] : entries[i][1] + ' ' + entries[i][0]), 'method metadata'); return flag; });
        check(state.early === (native && !withoutInstaller ? 1 : 0) && !state.probed, 'metadata/getter');
        const cases = {}, observations = [], trace = [], symbol = Symbol('value'), sentinel = Symbol('error'), large = (1n << 231n) + 17n; let result;
        const driver = { invoke() { try { result = { value: Reflect.apply(this.method, this.owner, this.args) }; } catch (error) { result = { threw: true, error }; } } };
        const attempt = (name, owner, method, args = []) => { Object.assign(driver, { owner, method, args }); observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return result; };
        const call = (name, owner, method, args = []) => { const value = attempt(name, owner, method, args); if (value.threw) throw value.error; return value.value; };
        const saved = new Map(), patch = (owner, name, descriptor) => { let fields = saved.get(owner); if (!fields) saved.set(owner, fields = new Map()); if (!fields.has(name)) fields.set(name, Object.getOwnPropertyDescriptor(owner, name)); Object.defineProperty(owner, name, { configurable: true, ...descriptor }); };
        const restore = () => { for (const [owner, fields] of saved) for (const [name, descriptor] of fields) { if (descriptor) Object.defineProperty(owner, name, descriptor); else delete owner[name]; } saved.clear(); };
        try {
            for (const [index, property] of [[1,'devicePixelRatio'],[2,'windowSize'],[4,'resolution'],[5,'supportFullScreen'],[6,'isFullScreen']]) { patch(adapter, property, { get() { trace.push(property); return symbol; } }); check(call('get:' + property, null, methods[index]) === symbol, 'raw forwarding'); }
            cases.getters = trace.splice(0); patch(adapter, 'windowSize', { set(value) { check(this === adapter && value === large, 'window setter'); trace.push('set'); } }); check(call('windowSet', null, methods[3], [large]) === undefined, 'setter void'); cases.windowSet = trace.splice(0);
            for (const [index, property] of [[11,'on'],[12,'once'],[13,'off']]) { patch(adapter, property, { get() { trace.push('callee:' + property); return function (...args) { check(this === adapter && args.length === 3 && args[0] === symbol && args[1] === large && args[2] === undefined, 'event forwarding'); trace.push(property); return sentinel; }; } }); check(call(property, 37, methods[index], [symbol, large]) === undefined, 'event void'); }
            cases.events = trace.splice(0); patch(adapter, 'off', { get() { throw sentinel; } }); check(attempt('eventError', null, methods[13], []).error === sentinel, 'event raw error');
            patch(adapter, 'exitFullScreen', { value() { check(this === adapter && arguments.length === 0, 'exit receiver'); return symbol; } }); check(call('exit', symbol, methods[8], [large]) === symbol, 'exit raw result');
        } finally { restore(); }
        let callback, maximum = null, options;
        try {
            patch(settings, 'querySettings', { get() { trace.push('query:callee'); return function (category, name) { check(this === settings, 'settings receiver'); trace.push(category + ':' + name); return name === 'maxDevicePixelRatio' ? maximum : name === 'exactFitScreen' ? 0 : name === 'orientation' ? symbol : 3; }; } });
            patch(adapter, 'init', { get() { trace.push('init:callee'); return function (value, cb) { check(this === adapter && arguments.length === 2, 'PAL init'); trace.push('init'); options = value; callback = cb; return sentinel; }; } });
            check(call('initOptions', null, methods[0]) === undefined && options.exactFitScreen === 0 && options.configOrientation === symbol && options.isHeadlessMode === true && !Object.hasOwn(options, 'maxDevicePixelRatio'), 'init options/defaults'); cases.init = [Object.keys(options), trace.splice(0)];
            maximum = large; patch(adapter, 'maxDevicePixelRatio', { get() { trace.push('cap'); return maximum; } }); call('initCapability', null, methods[0]); check(options.maxDevicePixelRatio === large, 'raw maximum option'); cases.capability = trace.splice(0);
            patch(adapter, 'maxDevicePixelRatio', { value: -1 }); const mismatch = attempt('initMismatch', null, methods[0]); check(mismatch.error instanceof Error && mismatch.error.message.includes('9205'), 'cap mismatch'); trace.length = 0;
            patch(settings, 'querySettings', { value() { throw sentinel; } }); check(attempt('settingsError', null, methods[0]).error === sentinel, 'settings raw error');
            let roots = 0;
            const pipeline = new Proxy({}, { set(owner, name, value) { trace.push('set:' + name); check(name === 'shadingScale' && value === symbol, 'shading assignment'); return true; } });
            patch(legacy, 'director', { get() { trace.push('director'); return { get root() { trace.push('root:' + ++roots); return { get pipeline() { trace.push('pipeline'); return pipeline; } }; } }; } });
            patch(adapter, 'resolutionScale', { get() { trace.push('scale'); return symbol; } }); check(call('shadingCallback', {}, callback) === undefined && roots === 2, 'shading callback'); cases.shading = trace.splice(0);
            patch(legacy, 'director', { value: { root: null } }); call('shadingMissing', null, callback); trace.length = 0;
            patch(legacy, 'director', { value: { get root() { throw sentinel; } } }); check(attempt('shadingError', null, callback).error === sentinel, 'shading raw error');
        } finally { restore(); }
        let changeCallback, errorCallback;
        const documentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document'), documentValue = {}, change = function () { throw sentinel; }, failed = function () { throw sentinel; };
        Object.defineProperty(change, 'call', { get() { trace.push('change:call'); return function (value) { check(this === change && value === documentValue, 'change .call'); trace.push('change'); return symbol; }; } });
        Object.defineProperty(failed, 'call', { get() { trace.push('error:call'); return function (value) { check(this === failed && value === documentValue, 'error .call'); trace.push('error'); return symbol; }; } });
        try {
            const second = { get catch() { trace.push('catch:callee'); return function (cb) { check(this === second && arguments.length === 1, 'catch receiver'); errorCallback = cb; trace.push('catch'); return symbol; }; } };
            const first = { get then() { trace.push('then:callee'); return function (cb) { check(this === first && arguments.length === 1, 'then receiver'); changeCallback = cb; trace.push('then'); return second; }; } };
            patch(adapter, 'requestFullScreen', { get() { trace.push('request:callee'); return function () { check(this === adapter && arguments.length === 0, 'request receiver'); trace.push('request'); return first; }; } });
            check(call('requestChain', null, methods[7], [undefined, change, failed]) === symbol, 'request result'); cases.request = trace.splice(0);
            check(changeCallback.length === 0 && errorCallback.length === 1 && !Object.hasOwn(changeCallback, 'prototype'), 'callback metadata');
            Object.defineProperty(globalThis, 'document', { configurable: true, get() { trace.push('document'); return documentValue; } });
            check(call('changeCallback', {}, changeCallback) === undefined, 'change callback void'); cases.change = trace.splice(0);
            check(call('errorCallback', {}, errorCallback, [symbol]) === undefined, 'error callback void'); cases.error = trace.splice(0);
            patch(adapter, 'requestFullScreen', { value() { throw sentinel; } }); check(attempt('requestError', null, methods[7]).error === sentinel, 'request raw error');
            let automatic;
            const owner = { requestFullScreen(...args) { check(this === owner && args.length === 2 && args[0] === symbol && args[1] === change, 'auto request'); return { get catch() { trace.push('auto:callee'); return function (cb) { automatic = cb; trace.push('auto'); return symbol; }; } }; } };
            check(call('auto', owner, methods[9], [symbol, change]) === undefined, 'auto void'); cases.auto = trace.splice(0); call('autoFailure', null, automatic, [symbol]);
            check(call('autoNullish', { requestFullScreen() { return null; } }, methods[9]) === undefined, 'auto nullish'); check(call('disable', null, methods[10], [symbol]) === undefined, 'disable no-op');
        } finally { restore(); if (documentDescriptor) Object.defineProperty(globalThis, 'document', documentDescriptor); else delete globalThis.document; }
        for (const [i, method] of methods.entries()) if (!(override && i === 1)) check(attempt('nonconstructible', null, function () { return Reflect.construct(method, []); }).error instanceof TypeError, 'class method construct');
        changeCallback = errorCallback = null; driver.owner = null; driver.args = [];
        const real = await call('realRequest', screen, methods[7]); check(real === undefined, 'request rejection swallowed'); cases.realPromise = true;
        let weakCallback, weakUser;
        (function () { const user = function () {}; try { patch(adapter, 'requestFullScreen', { value() { return { then(cb) { user.callback = cb; return { catch() {} }; } }; } }); methods[7].call(null, undefined, user); weakUser = new WeakRef(user); weakCallback = new WeakRef(user.callback); } finally { restore(); } })();
        for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve)); jsb.garbageCollect(); }
        check(!weakUser.deref() && !weakCallback.deref(), 'promise callback cycle'); cases.collected = true;
        const id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, override, signatures, cases, observations, early: state.early, getterNotProbed: !state.probed, hidden: !('_installPointerSources' in (jsb.Director || {})) }), marker + '.' + id + '.json'); console.log('SCREEN_FACADE ' + JSON.stringify({ id }));
        if (restart && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
