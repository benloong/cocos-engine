function installScreenServicesObserver(getterOverride) {
    const setup = jsb.Director?._installPointerSources;
    const state = globalThis.__screenServicesState = { early: 0, reads: 0, probed: false };
    if (setup?.length !== 5 && setup?.length !== 6 && setup?.length !== 7 && setup?.length !== 8 && setup?.length !== 9) return;
    const wrapped = function (...args) {
        if (args.length !== 2 || args[1] !== 'screen') return Reflect.apply(setup, this, args);
        ++state.early;
        if (getterOverride) {
            const original = args[0].descriptors.devicePixelRatio.get;
            state.selected = function () { ++state.reads; return Reflect.apply(original, this, []); };
            Object.defineProperty(args[0].prototype, 'devicePixelRatio', { configurable: true, get: state.selected });
        }
        const before = state.reads, saved = Object.getOwnPropertyDescriptor(Object.prototype, 'value');
        try {
            if (getterOverride) Object.defineProperty(Object.prototype, 'value', { configurable: true, get() { throw Error('inherited descriptor value'); } });
            return Reflect.apply(setup, this, args);
        } finally {
            state.probed = state.reads !== before;
            if (getterOverride) { if (saved) Object.defineProperty(Object.prototype, 'value', saved); else delete Object.prototype.value; }
        }
    };
    Object.defineProperty(wrapped, 'length', { value: setup.length }); jsb.Director._installPointerSources = wrapped;
}
function installScreenServicesFixture(cc, mode, getterOverride, withoutInstaller) {
    const { director, Size } = cc, native = mode === 'ON', restart = ['ON', 'OLD'].includes(mode);
    if (withoutInstaller && getterOverride) {
        const prototype = Object.getPrototypeOf(globalThis.__screenAdapter);
        const original = Object.getOwnPropertyDescriptor(prototype, 'devicePixelRatio').get;
        Object.defineProperty(prototype, 'devicePixelRatio', {
            configurable: true,
            get() { ++globalThis.__screenServicesState.reads; return Reflect.apply(original, this, []); },
        });
    }
    const check = (ok, why) => { if (!ok) throw Error(why); }, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Screen services'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('SCREEN_SERVICES_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause(); const marker = jsb.fileUtils.getWritablePath() + 'screen-services-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const adapter = globalThis.__screenAdapter, proto = Object.getPrototypeOf(adapter), state = globalThis.__screenServicesState;
        const entries = [['supportFullScreen','get',0],['isFullScreen','get',0],['devicePixelRatio','get',0],['windowSize','get',0],['windowSize','set',1],['resolution','get',0],['resolutionScale','get',0],['resolutionScale','set',1],['orientation','get',0],['orientation','set',1],['safeAreaEdge','get',0],['isProportionalToFrame','get',0],['isProportionalToFrame','set',1],['init','value',2],['requestFullScreen','value',0],['exitFullScreen','value',0],['_ccprivate$_registerEvent','value',0]];
        const methods = entries.map(([name, part]) => Object.getOwnPropertyDescriptor(proto, name)[part]);
        const signatures = methods.map((fn, index) => { const flag = Function.prototype.toString.call(fn).includes('[native code]'); check(flag === (native && !withoutInstaller && !(getterOverride && index === 2)), 'implementation ' + index); if (!getterOverride || index !== 2) check(fn.length === entries[index][2] && fn.name === (entries[index][1] === 'value' ? entries[index][0] : entries[index][1] + ' ' + entries[index][0]), 'method metadata'); return flag; });
        check(state.early === (native && !withoutInstaller ? 1 : 0) && !state.probed, 'early metadata/getter');
        const cases = {}, observations = [], sentinel = Symbol('error'), symbol = Symbol('raw'), large = (1n << 259n) + 17n, trace = []; let answer;
        const driver = { invoke() { try { answer = { value: Reflect.apply(this.method, this.owner, this.args) }; } catch (error) { answer = { threw: true, error }; } } };
        const attempt = (name, owner, method, args = []) => { Object.assign(driver, { owner, method, args }); observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return answer; };
        const call = (name, owner, method, args = []) => { const result = attempt(name, owner, method, args); if (result.threw) throw result.error; return result.value; };
        check(call('support', null, methods[0]) === false && call('fullScreen', symbol, methods[1]) === false, 'support flags');
        const originalJSB = Object.getOwnPropertyDescriptor(globalThis, 'jsb'), nativeJSB = jsb;
        const fakeDevice = { get getDevicePixelRatio() { trace.push('ratio:callee'); return function () { check(this === fakeDevice && arguments.length === 0, 'device callee'); trace.push('ratio:call'); return symbol; }; } };
        try {
            Object.defineProperty(globalThis, 'jsb', { configurable: true, get() { trace.push('jsb'); return { get device() { trace.push('device'); return fakeDevice; } }; } });
            check(call('pixelRatioOrder', null, methods[2]) === symbol, 'raw ratio'); cases.ratioOrder = trace.splice(0);
        } finally { Object.defineProperty(globalThis, 'jsb', originalJSB); }
        const ratioDescriptor = Object.getOwnPropertyDescriptor(jsb.device, 'getDevicePixelRatio'); let ratio;
        try {
            jsb.device.getDevicePixelRatio = function selectedRatio() { return ratio; };
            call('pixelRatioValues', null, function () { for (ratio of [0, -0, NaN, undefined, null, false, '', symbol, large, true, {}, () => {}]) check(Reflect.apply(methods[2], null, []) === (ratio || 1), 'ratio truthiness'); });
            cases.ratioValues = true;
        } finally { Object.defineProperty(jsb.device, 'getDevicePixelRatio', ratioDescriptor); }
        const roundDescriptor = Object.getOwnPropertyDescriptor(Math, 'round'), widthValue = {}, heightValue = {}, windowOwner = { get devicePixelRatio() { trace.push('dpr'); return 2; } };
        const fakeWindow = { get innerWidth() { trace.push('width'); return widthValue; }, get innerHeight() { trace.push('height'); return heightValue; } }; let rounds = 0;
        try {
            Object.defineProperty(globalThis, 'jsb', { configurable: true, get() { trace.push('jsb'); return { get window() { trace.push('window'); return fakeWindow; } }; } });
            Object.defineProperty(Math, 'round', { configurable: true, get() { trace.push('round:callee'); return function (value) { check(this === Math && value === (rounds ? heightValue : widthValue), 'round args'); trace.push('round:call'); return ++rounds === 1 ? 13 : 29; }; } });
            const value = call('windowSizeOrder', windowOwner, methods[3]); check(value instanceof Size && value.width === 26 && value.height === 58, 'window size'); cases.windowSize = trace.splice(0);
        } finally { Object.defineProperty(globalThis, 'jsb', originalJSB); Object.defineProperty(Math, 'round', roundDescriptor); }
        const scaleOwner = { get windowSize() { trace.push('window'); return { get width() { trace.push('width'); return large; }, get height() { trace.push('height'); return -large; } }; }, get resolutionScale() { trace.push('scale'); return -large; } };
        const resolution = call('resolutionBigint', scaleOwner, methods[5]); check(resolution.width === -large * large && resolution.height === large * large, 'BigInt resolution'); cases.resolution = [String(resolution.width), String(resolution.height), trace.splice(0)];
        const savedWidth = Object.getOwnPropertyDescriptor(Size.prototype, 'width');
        let sizeReceiver, assignedWidth;
        try {
            Object.defineProperty(Size.prototype, 'width', { configurable: true, set(value) { sizeReceiver = this; assignedWidth = value; } });
            const value = call('sizeInheritedSetter', { windowSize: { width: 2, height: 3 }, resolutionScale: 4 }, methods[5]);
            check(sizeReceiver === value && assignedWidth === 8 && value.height === 12
                && !Object.hasOwn(value, 'width'), 'Size inherited setter and receiver');
            cases.sizeInheritedSetter = true;
        } finally {
            if (savedWidth) Object.defineProperty(Size.prototype, 'width', savedWidth);
            else delete Size.prototype.width;
        }
        const parent = Object.getPrototypeOf(Size);
        function selectedSizeBase() { check(new.target === Size && arguments.length === 0, 'Size super'); trace.push('super'); return new Proxy({}, { set(owner, name, value) { trace.push('set:' + name); owner[name] = value; return true; } }); }
        try { Object.setPrototypeOf(Size, selectedSizeBase); const value = call('sizeSuper', { windowSize: { width: 2, height: 3 }, resolutionScale: 4 }, methods[5]); check(value.width === 8 && value.height === 12, 'parent return'); cases.sizeSuper = trace.splice(0); }
        finally { Object.setPrototypeOf(Size, parent); }
        const previousScale = Object.getOwnPropertyDescriptor(Number.prototype, '_ccprivate$_resolutionScale'); let primitiveThis;
        try { Object.defineProperty(Number.prototype, '_ccprivate$_resolutionScale', { configurable: true, get() { 'use strict'; primitiveThis = this; return large; } }); check(call('primitiveScale', 37, methods[6]) === large && primitiveThis === 37, 'strict receiver'); }
        finally { if (previousScale) Object.defineProperty(Number.prototype, '_ccprivate$_resolutionScale', previousScale); else delete Number.prototype._ccprivate$_resolutionScale; }
        let scale = 1, callbackCalls = 0;
        const cb = function () { throw sentinel; }, owner = { get _ccprivate$_resolutionScale() { trace.push('scale:get'); return scale; }, set _ccprivate$_resolutionScale(value) { trace.push('scale:set'); scale = value; }, get _ccprivate$_cbToUpdateFrameBuffer() { trace.push('callback'); return cb; } };
        Object.defineProperty(cb, 'call', { get() { trace.push('call:callee'); return function (receiver) { check(this === cb && receiver === owner && arguments.length === 1, 'lowered call receiver'); trace.push('call'); ++callbackCalls; return sentinel; }; } });
        check(call('scaleSet', owner, methods[7], [symbol]) === undefined && scale === symbol && callbackCalls === 1, 'scale assignment'); cases.scaleSet = trace.splice(0);
        call('scaleSame', owner, methods[7], [symbol]); check(callbackCalls === 1, 'strict equal skip'); cases.scaleSame = trace.splice(0);
        call('scaleNaN', owner, methods[7], [NaN]); call('scaleNaNAgain', owner, methods[7], [NaN]); check(callbackCalls === 3, 'NaN never equal'); trace.length = 0;
        check(call('scaleNullCallback', { _ccprivate$_resolutionScale: 0, _ccprivate$_cbToUpdateFrameBuffer: null }, methods[7], [large]) === undefined, 'optional call null');
        const frozenResult = attempt('frozenScale', Object.freeze({ _ccprivate$_resolutionScale: 0 }), methods[7], [1]); check(frozenResult.error instanceof TypeError, 'frozen write ' + JSON.stringify({ threw: frozenResult.threw, error: frozenResult.error?.message, value: frozenResult.value }));
        check(attempt('scaleRawError', { get _ccprivate$_resolutionScale() { throw sentinel; } }, methods[7], [1]).error === sentinel, 'raw scale error');
        const orientationDescriptor = Object.getOwnPropertyDescriptor(jsb.device, 'getDeviceOrientation');
        try { jsb.device.getDeviceOrientation = () => ({ [Symbol.toPrimitive](hint) { check(hint === 'string', 'orientation key hint'); trace.push('key'); return '90'; } }); cases.orientation = [call('orientation', null, methods[8]), trace.splice(0)]; }
        finally { Object.defineProperty(jsb.device, 'getDeviceOrientation', orientationDescriptor); }
        const safeDescriptor = Object.getOwnPropertyDescriptor(jsb.device, 'getSafeAreaEdge');
        try { jsb.device.getSafeAreaEdge = function selectedSafeArea() { trace.push('area'); return new Proxy({ x: 2n, z: 3n, y: 5n, w: 7n }, { get(owner, name) { trace.push(name); return owner[name]; } }); }; const area = call('safeArea', { get devicePixelRatio() { trace.push('dpr'); return large; } }, methods[10]); check(area.top === 2n * large && area.bottom === 3n * large && area.left === 5n * large && area.right === 7n * large, 'safe edges'); cases.safeArea = [Object.keys(area), trace.splice(0)]; }
        finally { Object.defineProperty(jsb.device, 'getSafeAreaEdge', safeDescriptor); }
        check(call('proportionalGet', { _ccprivate$_isProportionalToFrame: symbol }, methods[11]) === symbol && call('proportionalSet', null, methods[12], [symbol]) === undefined, 'proportional accessors');
        const initializing = { set _ccprivate$_cbToUpdateFrameBuffer(value) { trace.push('set'); Object.defineProperty(this, '_ccprivate$_cbToUpdateFrameBuffer', { configurable: true, get() { trace.push('get'); return value; } }); } };
        check(call('init', initializing, methods[13], [{}, function () { check(this === initializing, 'init callback owner'); trace.push('callback'); return sentinel; }]) === undefined, 'init void'); cases.init = trace.splice(0);
        check(attempt('initError', {}, methods[13], [{}, function () { throw sentinel; }]).error === sentinel, 'init raw error');
        for (const [name, index] of [['request',14],['exit',15]]) {
            const promiseDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'Promise'), errorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'Error');
            const error = {}, promise = { get reject() { trace.push('reject:callee'); return function (value) { check(this === promise && value === error && arguments.length === 1, 'reject receiver'); trace.push('reject'); return symbol; }; } };
            function selectedError(message) { trace.push('error'); check(new.target === selectedError && typeof message === 'string', 'Error construction'); Object.defineProperty(promise, 'reject', { value() { throw sentinel; } }); return error; }
            try { Object.defineProperty(globalThis, 'Promise', { configurable: true, value: promise }); Object.defineProperty(globalThis, 'Error', { configurable: true, value: selectedError }); check(call(name + 'Order', null, methods[index]) === symbol, 'reject raw result'); cases[name] = trace.splice(0); }
            finally { Object.defineProperty(globalThis, 'Promise', promiseDescriptor); Object.defineProperty(globalThis, 'Error', errorDescriptor); }
        }
        let resizeCallback, orientationCallback, namespaces = 0;
        const registered = new Proxy({}, { set(owner, name, value) { trace.push(name); owner[name] = value; if (name === 'onResize') resizeCallback = value; else orientationCallback = value; return true; } });
        const callbackOwner = { get devicePixelRatio() { trace.push('ratio'); return 2; }, get orientation() { trace.push('orientation'); return symbol; }, get emit() { trace.push('emit:callee'); return function (...args) { check(this === callbackOwner, 'emit owner'); trace.push('emit'); emitted = args; return sentinel; }; } }; let emitted;
        try { Object.defineProperty(globalThis, 'jsb', { configurable: true, get() { ++namespaces; return registered; } }); check(call('register', callbackOwner, methods[16]) === undefined && namespaces === 2, 'namespace registration'); cases.register = trace.splice(0); }
        finally { Object.defineProperty(globalThis, 'jsb', originalJSB); }
        check(resizeCallback.length === 1 && orientationCallback.length === 1 && !Object.hasOwn(resizeCallback, 'prototype'), 'closure shape');
        const resizeDescriptor = Object.getOwnPropertyDescriptor(window, 'resize'); let widthReads = 0, heightReads = 0, resizeArgs;
        try {
            Object.defineProperty(window, 'resize', { configurable: true, get() { trace.push('resize:callee'); return function (...args) { check(this === window, 'window receiver'); trace.push('resize'); resizeArgs = args; return sentinel; }; } });
            const event = { get width() { trace.push('width'); return 10 + ++widthReads * 2; }, get height() { trace.push('height'); return 20 + ++heightReads * 2; }, get windowId() { trace.push('id'); return symbol; } };
            check(call('resize', null, resizeCallback, [event]) === undefined && resizeArgs[0] === 7 && resizeArgs[1] === 12 && emitted[0] === 'window-resize' && emitted[1] === 16 && emitted[2] === 26 && emitted[3] === symbol, 'resize reads/arguments'); cases.resize = trace.splice(0);
            call('resizeZero', null, resizeCallback, [{ width: -0, get height() { throw sentinel; } }]); check(trace.length === 0, 'zero width short circuit');
            check(attempt('resizeError', null, resizeCallback, [{ get width() { throw sentinel; } }]).error === sentinel, 'resize raw error');
            check(call('orientationCallback', {}, orientationCallback, []) === undefined && emitted[0] === 'orientation-change' && emitted[1] === symbol, 'orientation callback'); cases.orientationCallback = trace.splice(0);
        } finally { Object.defineProperty(window, 'resize', resizeDescriptor); }
        call('windowWarning', null, methods[4], [symbol]); call('orientationWarning', null, methods[9], [symbol]);
        for (const [index, method] of methods.entries()) if (!(getterOverride && index === 2)) check(attempt('nonconstructible', null, function () { return Reflect.construct(method, []); }).error instanceof TypeError, 'method construction');
        let ingress;
        if (getterOverride && withoutInstaller) {
            const before = state.reads;
            const expected = Math.round(jsb.window.innerWidth) * (jsb.device.getDevicePixelRatio() || 1);
            const { width } = cc.screen.windowSize;
            ingress = { read: state.reads > before, x: width };
            check(ingress.read && width === expected, 'explicit window query skipped the getter');
        } else if (getterOverride) {
            const before = state.reads, source = cc.input._mouseInput, target = source._ccprivate$_eventTarget; let seen;
            const listen = event => { seen = event._x; }; target.on('mouse-move', listen);
            jsb.onMouseMove({ x: 3, y: 5, button: 0, windowId: 1, xDelta: 0, yDelta: 0 }); check(runNativeInputFrame(), 'preinstalled getter input'); target.off('mouse-move', listen);
            ingress = { read: state.reads > before, x: seen }; check(ingress.read && seen === 3 * (jsb.device.getDevicePixelRatio() || 1), 'fast path skipped user getter');
        }
        let weakOwner, weakCallback;
        (function () { const ns = {}, saved = Object.getOwnPropertyDescriptor(globalThis, 'jsb'); try { Object.defineProperty(globalThis, 'jsb', { configurable: true, value: ns }); const owner = {}; methods[16].call(owner); owner.callback = ns.onResize; weakOwner = new WeakRef(owner); weakCallback = new WeakRef(ns.onResize); } finally { Object.defineProperty(globalThis, 'jsb', saved); } })();
        for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve)); jsb.garbageCollect(); }
        check(!weakOwner.deref() && !weakCallback.deref(), 'screen callback cycle'); cases.collected = true;
        const rejection = await call('requestPromise', null, methods[14]).then(() => { throw Error('unexpected fullscreen'); }, error => error.message); check(rejection.startsWith('request fullscreen'), 'real rejected promise'); cases.promise = true;
        const id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, getterOverride, signatures, cases, observations, ingress, early: state.early, getterNotProbed: !state.probed, hidden: !('_installPointerSources' in (jsb.Director || {})) }), marker + '.' + id + '.json'); console.log('SCREEN_SERVICES ' + JSON.stringify({ id }));
        if (restart && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
