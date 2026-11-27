function installTouchServicesObserver(getterOverride) {
    const setup = jsb.Director?._installNativeTouchManager;
    const state = globalThis.__touchServicesState = { early: 0, reads: 0, probed: false };
    if (setup?.length !== 2) return;
    const wrapped = function (...args) {
        if (args.length !== 1) return Reflect.apply(setup, this, args);
        ++state.early; state.metadata = args[0];
        if (getterOverride) {
            const original = args[0].methods[6];
            state.selected = function (...values) { return Reflect.apply(original, this, values); };
            Object.defineProperty(args[0].prototype, '_ccprivate$_updateTouch', { configurable: true, get() { ++state.reads; return state.selected; } });
        }
        const before = state.reads, saved = Object.getOwnPropertyDescriptor(Object.prototype, 'value');
        try {
            if (getterOverride) Object.defineProperty(Object.prototype, 'value', { configurable: true, get() { throw Error('descriptor inherited value was read'); } });
            return Reflect.apply(setup, this, args);
        } finally {
            state.probed = state.reads !== before;
            if (getterOverride) { if (saved) Object.defineProperty(Object.prototype, 'value', saved); else delete Object.prototype.value; }
        }
    };
    Object.defineProperty(wrapped, 'length', { value: setup.length }); jsb.Director._installNativeTouchManager = wrapped;
}
function installTouchServicesFixture(cc, mode, getterOverride) {
    const { director, macro, Touch } = cc, native = mode === 'ON', restart = ['ON', 'OLD'].includes(mode);
    const check = (ok, why) => { if (!ok) throw Error(why); }, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Touch services'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('TOUCH_SERVICES_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause(); const marker = jsb.fileUtils.getWritablePath() + 'touch-services-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const manager = globalThis.__touchManager, proto = Object.getPrototypeOf(manager), state = globalThis.__touchServicesState;
        const names = ['getTouch', 'getAllTouches', 'getTouchCount', 'releaseTouch', 'getOrCreateTouch', '_ccprivate$_createTouch', '_ccprivate$_updateTouch', '_ccprivate$_checkTouchMapSizeMoreThanMax'];
        const methods = names.map(name => proto[name]), lengths = [1, 0, 0, 1, 3, 3, 3, 1];
        const signatures = methods.map((fn, index) => { const flag = Function.prototype.toString.call(fn).includes('[native code]'); check(flag === (native && !(getterOverride && index === 6)), 'method implementation ' + index); if (!getterOverride || index !== 6) check(fn.length === lengths[index] && fn.name === names[index], 'method metadata'); return flag; });
        check(state.early === (native ? 1 : 0) && !state.probed, 'early metadata/getter');
        const hidden = !('_touchManager' in (jsb.Director || {})) && !('_installNativeTouchManager' in (jsb.Director || {})); if (native) check(hidden, 'bootstrap entries retained');
        if (getterOverride) check(proto._ccprivate$_updateTouch === state.selected, 'user getter replaced');
        const cases = {}, observations = [], sentinel = Symbol('error'), symbol = Symbol('id'), big = (1n << 233n) + 19n, payload = Symbol('touch'); let result;
        const driver = { invoke() { try { result = { value: Reflect.apply(this.method, this.owner, this.args) }; } catch (error) { result = { threw: true, error }; } } };
        const attempt = (name, owner, method, args = []) => { Object.assign(driver, { owner, method, args }); observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return result; };
        const call = (name, owner, method, args = []) => { const value = attempt(name, owner, method, args); if (value.threw) throw value.error; return value.value; };
        const trace = [], map = new Map([[symbol, payload], [big, 73]]), owner = { _ccprivate$_touchMap: map };
        check(call('rawSymbolGet', owner, methods[0], [symbol]) === payload && call('rawBigintGet', owner, methods[0], [big]) === 73, 'raw Map keys');
        check(call('rawCount', { _ccprivate$_touchMap: { get size() { return payload; } } }, methods[2]) === payload, 'raw size result');
        const previous = Object.getOwnPropertyDescriptor(Number.prototype, '_ccprivate$_touchMap'); let primitiveThis;
        try { Object.defineProperty(Number.prototype, '_ccprivate$_touchMap', { configurable: true, get() { 'use strict'; primitiveThis = this; return map; } }); check(call('primitiveGet', 37, methods[0], [symbol]) === payload && primitiveThis === 37, 'strict primitive receiver'); }
        finally { if (previous) Object.defineProperty(Number.prototype, '_ccprivate$_touchMap', previous); else delete Number.prototype._ccprivate$_touchMap; }
        check(attempt('nullReceiver', null, methods[0], [symbol]).error instanceof TypeError, 'null receiver');
        check(attempt('rawGetterError', { get _ccprivate$_touchMap() { throw sentinel; } }, methods[0], [symbol]).error === sentinel, 'getter raw exception');
        const getDescriptor = Object.getOwnPropertyDescriptor(Map.prototype, 'get'); let mapCalls = 0;
        try {
            Map.prototype.get = function selectedMapGet(id) { if (id === 902) { ++mapCalls; return payload; } return Reflect.apply(getDescriptor.value, this, [id]); };
            check(call('singletonMapOverride', manager, methods[0], [902]) === payload && mapCalls === 1, 'unexposed map prototype override');
        } finally { Object.defineProperty(Map.prototype, 'get', getDescriptor); }
        const singletonMap = manager._ccprivate$_touchMap;
        check(singletonMap.size === 0, 'singleton initial map'); singletonMap.set(symbol, payload);
        check(call('singletonRawGet', manager, methods[0], [symbol]) === payload, 'singleton raw key');
        const publicRawPreserved = cc.input.getTouch(symbol) === payload;
        check(publicRawPreserved === (native || mode === 'OFF'), 'public raw query calibration');
        check(call('singletonRawCount', manager, methods[2]) === 1, 'singleton raw count');
        const singletonAll = call('singletonRawAll', manager, methods[1]); check(singletonAll.length === 1 && singletonAll[0] === payload, 'singleton raw enumeration');
        check(call('singletonRawRelease', manager, methods[3], [symbol]) === undefined && cc.input.getTouchCount() === 0, 'singleton raw release and native state'); cases.singletonRaw = true;
        const nativeTouch = manager.getOrCreateTouch(717, 11, 13), pushDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'push'); let pushes = 0;
        try {
            Array.prototype.push = function selectedArrayPush(...values) { if (values[0] === nativeTouch) ++pushes; return Reflect.apply(pushDescriptor.value, this, values); };
            const all = call('singletonArrayPush', manager, methods[1]); check(all.length === 1 && all[0] === nativeTouch && pushes === 1, 'singleton uses actual push');
        } finally { Object.defineProperty(Array.prototype, 'push', pushDescriptor); }
        const indexDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, '0'); let inheritedOwner, inheritedValue, indexCalls = 0;
        try {
            Object.defineProperty(Array.prototype, '0', { configurable: true, get() { return this === inheritedOwner ? inheritedValue : undefined; }, set(value) { if (value === nativeTouch) { inheritedOwner = this; inheritedValue = value; ++indexCalls; } else Object.defineProperty(this, '0', { configurable: true, enumerable: true, writable: true, value }); } });
            const all = call('singletonArrayIndex', manager, methods[1]); check(all.length === 1 && all[0] === nativeTouch && !Object.hasOwn(all, '0') && indexCalls === 1, 'inherited index setter ' + JSON.stringify([all.length, all[0] === nativeTouch, Object.hasOwn(all, '0'), indexCalls]));
        } finally { if (indexDescriptor) Object.defineProperty(Array.prototype, '0', indexDescriptor); else delete Array.prototype[0]; manager.releaseTouch(717); }
        let reads = 0;
        const releaseOwner = { get _ccprivate$_touchMap() { trace.push('map:' + ++reads); return { get has() { trace.push('has:callee'); return function (id) { trace.push('has'); check(id === symbol, 'has key'); return payload; }; }, get delete() { trace.push('delete:callee'); return function (id) { trace.push('delete'); check(id === symbol, 'delete key'); return payload; }; } }; } };
        check(call('releaseOrder', releaseOwner, methods[3], [symbol]) === undefined, 'release void'); cases.release = trace.splice(0);
        check(call('releaseAbsent', { _ccprivate$_touchMap: { has() { return false; }, get delete() { throw sentinel; } } }, methods[3], [symbol]) === undefined, 'absent release short circuit');
        let capturedVisitor, visitorReturn;
        const collectOwner = { _ccprivate$_touchMap: { forEach(visitor) { capturedVisitor = visitor; visitorReturn = visitor.call(null, payload); visitor(false); visitor(0); return sentinel; } } };
        const collected = call('getAll', collectOwner, methods[1]);
        check(collected.length === 1 && collected[0] === payload && visitorReturn === undefined && capturedVisitor.length === 1 && !Object.hasOwn(capturedVisitor, 'prototype'), 'getAll callback');
        call('savedCollectVisitor', {}, capturedVisitor, [big]); check(collected[1] === big, 'visitor lexical capture'); cases.getAll = true;
        const selected = { get getTouch() { trace.push('get:callee'); return function (id) { trace.push('get'); check(this === selected && id === symbol, 'get actual receiver'); return payload; }; }, get _ccprivate$_updateTouch() { trace.push('update:callee'); return function (touch, x, y) { trace.push('update'); check(this === selected && touch === payload && x === big && y === symbol, 'update raw values'); return sentinel; }; } };
        check(call('existingTouch', selected, methods[4], [symbol, big, symbol]) === payload, 'existing raw touch result'); cases.existing = trace.splice(0);
        const createOwner = { getTouch() { return null; }, _ccprivate$_createTouch(id, x, y) { check(this === createOwner && id === symbol && x === big && y === payload, 'create arguments'); return payload; } };
        check(call('createSelected', createOwner, methods[4], [symbol, big, payload]) === payload, 'create selected result');
        let temp, laterPoint;
        const touch = { getLocation(point) { trace.push('location'); temp = point; this.setPrevPoint = function (value) { trace.push('previous'); check(value === temp, 'temporary vector identity'); this.setPoint = function (x, y) { trace.push('point'); check(x === big && y === symbol, 'point raw args'); laterPoint = value; return payload; }; }; return sentinel; } };
        check(call('updateSequence', {}, methods[6], [touch, big, symbol]) === undefined && laterPoint === temp, 'update void/sequence'); cases.update = trace.splice(0);
        check(attempt('updateError', {}, methods[6], [{ getLocation() { throw sentinel; } }, 1, 2]).error === sentinel, 'update raw exception');
        let created;
        const createMap = { has(id) { trace.push('has'); return false; }, set(id, value) { trace.push('set'); check(id === 77 && value instanceof Touch, 'new Touch identity'); created = value; return sentinel; } };
        const creating = { _ccprivate$_touchMap: createMap, _ccprivate$_checkTouchMapSizeMoreThanMax(id) { trace.push('capacity'); check(id === 77, 'capacity key'); return false; }, _ccprivate$_updateTouch(value, x, y) { trace.push('update'); check(value === created && x === 11 && y === 13, 'created touch update'); } };
        check(call('createBody', creating, methods[5], [77, 11, 13]) === created && created.getID() === 77, 'create body'); cases.create = trace.splice(0);
        const multi = Object.getOwnPropertyDescriptor(macro, 'ENABLE_MULTI_TOUCH'), timeout = Object.getOwnPropertyDescriptor(macro, 'TOUCH_TIMEOUT'), clock = Object.getOwnPropertyDescriptor(performance, 'now');
        try {
            Object.defineProperty(macro, 'ENABLE_MULTI_TOUCH', { configurable: true, value: true }); Object.defineProperty(macro, 'TOUCH_TIMEOUT', { configurable: true, value: 50 });
            const below = { _ccprivate$_touchMap: { has() { return false; }, size: '2' }, _ccprivate$_maxTouches: '4' };
            check(call('capacityBelow', below, methods[7], [symbol]) === false, 'string relational comparison');
            check(call('capacityExisting', { _ccprivate$_touchMap: { has() { return payload; } }, get _ccprivate$_maxTouches() { throw sentinel; } }, methods[7], [symbol]) === false, 'capacity existing');
            let now = 100, releases = 0, idReads = 0; performance.now = function selectedClock() { trace.push('clock'); return now; };
            const expires = { get lastModified() { trace.push('modified'); return 10; }, getID() { trace.push('id'); return ++idReads; } };
            const live = { lastModified: 200, getID() { throw sentinel; } };
            const expiryOwner = { _ccprivate$_maxTouches: 2, _ccprivate$_touchMap: { has() { return false; }, get size() { trace.push('size'); return 2; }, forEach(visitor) { trace.push('forEach'); visitor(expires); visitor(live); } }, releaseTouch(id) { trace.push('release:' + id); check(id === 2, 'second getID result'); ++releases; } };
            check(call('capacityExpiry', expiryOwner, methods[7], [symbol]) === true && releases === 1 && idReads === 2, 'expiry and existing return rule'); cases.expiry = trace.splice(0);
            now = undefined; idReads = releases = 0;
            check(call('undefinedClock', expiryOwner, methods[7], [symbol]) === true && releases === 0, 'undefined clock remains expiry visitor'); cases.undefinedClock = trace.splice(0);
            now = 100;
            const failed = { _ccprivate$_maxTouches: 1, _ccprivate$_touchMap: { has() { return false; }, size: 2, forEach(visitor) { visitor({ get lastModified() { throw sentinel; } }); } } };
            check(attempt('expiryError', failed, methods[7], [symbol]).error === sentinel, 'expiry raw error'); trace.length = 0;
            check(attempt('capacitySymbol', { _ccprivate$_touchMap: { has() { return false; }, size: 1 }, _ccprivate$_maxTouches: symbol }, methods[7], [symbol]).error instanceof TypeError, 'capacity Symbol comparison');
        } finally { Object.defineProperty(macro, 'ENABLE_MULTI_TOUCH', multi); Object.defineProperty(macro, 'TOUCH_TIMEOUT', timeout); if (clock) Object.defineProperty(performance, 'now', clock); else delete performance.now; }
        for (const fn of methods) check(attempt('nonconstructible', null, function () { return Reflect.construct(fn, []); }).error instanceof TypeError, 'class method construction');
        let weakOwner, weakCallback;
        (function () { const owner = { _ccprivate$_maxTouches: 0, _ccprivate$_touchMap: { size: 1, has() { return false; }, forEach(visitor) { owner.callback = visitor; } } }; methods[7].call(owner, symbol); weakOwner = new WeakRef(owner); weakCallback = new WeakRef(owner.callback); })();
        for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve)); jsb.garbageCollect(); }
        check(!weakOwner.deref() && !weakCallback.deref(), 'visitor cycle'); cases.collected = true;
        const id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, getterOverride, signatures, cases, observations, publicRawPreserved, early: state.early, getterNotProbed: !state.probed, hidden }), marker + '.' + id + '.json'); console.log('TOUCH_SERVICES ' + JSON.stringify({ id }));
        if (restart && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
