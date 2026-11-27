function installSourceMethodsObserver(mode, override, getterOverride) {
    const setup = jsb.Director?._installPointerSources;
    const state = globalThis.__sourceMethodsState = { early: [], override: false, getterReads: 0 };
    if (setup?.length !== 4 && setup?.length !== 5 && setup?.length !== 6 && setup?.length !== 7 && setup?.length !== 8 && setup?.length !== 9) return;
    const wrapped = function (...args) {
        if (args.length === 2 && typeof args[1] === 'boolean') {
            state.early.push(args[1]);
            if (override && !args[1]) {
                const selectedEarlyOn = function (type, callback, receiver) {
                    const target = this._ccprivate$_eventTarget; target.on(type, callback, receiver);
                };
                Object.defineProperty(args[0].prototype, 'on', getterOverride ? { configurable: true, get() { ++state.getterReads; return selectedEarlyOn; } } : { value: selectedEarlyOn });
                state.selected = selectedEarlyOn; state.prototype = args[0].prototype;
            }
        }
        const before = state.getterReads, descriptor = Object.getOwnPropertyDescriptor(Object.prototype, 'value'); let answer;
        try {
            if (args.length === 2 && getterOverride) Object.defineProperty(Object.prototype, 'value', { configurable: true, get() { throw Error('inherited descriptor value was probed'); } });
            answer = Reflect.apply(setup, this, args);
        } finally {
            if (args.length === 2 && getterOverride) { if (descriptor) Object.defineProperty(Object.prototype, 'value', descriptor); else delete Object.prototype.value; }
        }
        if (args.length === 2 && typeof args[1] === 'boolean' && getterOverride && !args[1]) state.probedGetter = state.getterReads !== before;
        return answer;
    };
    Object.defineProperty(wrapped, 'length', { value: setup.length }); jsb.Director._installPointerSources = wrapped;
}
function installSourceMethodsFixture(cc, mode, override, getterOverride) {
    const { director, input } = cc, native = mode === 'ON', restart = ['ON', 'OLD'].includes(mode);
    const check = (ok, why) => { if (!ok) throw Error(why); };
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Source methods'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('SOURCE_METHODS_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause(); const marker = jsb.fileUtils.getWritablePath() + 'source-methods-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const cases = {}, observations = [], signatures = []; let result;
        const driver = { invoke() { try { result = { value: Reflect.apply(this.method, this.owner, this.args) }; } catch (error) { result = { threw: true, error }; } } };
        const attempt = (name, owner, method, args = []) => { driver.owner = owner; driver.method = method; driver.args = args; observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return result; };
        const call = (name, owner, method, args = []) => { const answer = attempt(name, owner, method, args); if (answer.threw) throw answer.error; return answer.value; };
        const state = globalThis.__sourceMethodsState;
        check(state.early.length === (native ? 2 : 0), 'import-time metadata');
        const hidden = !('_installPointerSources' in jsb.Director); if (native) check(hidden, 'bootstrap entry deletion');
        if (override) { check(state.prototype.on === state.selected && (!getterOverride || state.probedGetter === false), 'preinstall user method/getter overwritten or probed'); state.override = true; }
        const prototypes = [Object.getPrototypeOf(input._mouseInput), Object.getPrototypeOf(input._touchInput)];
        const names = ['on', '_ccprivate$_createEventCacheCallback', '_ccprivate$_registerEvent', 'dispatchEventsInCache', 'dispatchMouseDownEvent', 'dispatchMouseMoveEvent', 'dispatchMouseUpEvent', 'dispatchScrollEvent'];
        const payload = Symbol('payload'), event = Symbol('event'), receiver = {}, sentinel = Symbol('error'), callback = () => {}, alien = {};
        for (let touch = 0; touch < 2; ++touch) {
            const proto = prototypes[touch], flags = names.slice(0, touch ? 4 : 8).map(name => { const value = Object.getOwnPropertyDescriptor(proto, name).value; return typeof value === 'function' && Function.prototype.toString.call(value).includes('[native code]'); });
            flags.forEach((flag, index) => check(flag === (native && !(override && !touch && index === 0)), 'native source prototype')); signatures.push(flags);
            let targetReads = 0, selected;
            const target = { on(...args) { selected = [this, args]; return sentinel; } }, owner = { get _ccprivate$_eventTarget() { ++targetReads; return target; } };
            check(call('on', owner, proto.on, [event, callback, receiver]) === undefined && targetReads === 1 && selected[0] === target && selected[1].length === 3 && selected[1][0] === event && selected[1][1] === callback && selected[1][2] === receiver, 'on receiver/arguments/return');
            let cacheReads = 0, pushThis, pushArgs;
            const cache = { push(...args) { pushThis = this; pushArgs = args; return sentinel; } }, holder = { get _ccprivate$_cache() { ++cacheReads; return cache; } };
            const cached = call('createCallback', holder, proto._ccprivate$_createEventCacheCallback, [event]);
            check(cacheReads === 0 && cached.length === (touch ? 2 : 1) && !Object.hasOwn(cached, 'prototype'), 'callback allocation shape');
            check(call('cacheCallback', alien, cached, [payload, 19n, 'extra']) === undefined && pushThis === cache && pushArgs.length === (touch ? 3 : 2) && pushArgs[0] === event && pushArgs[1] === payload && (!touch || pushArgs[2] === 19n), 'captured callback owner and raw values');
            const nullCallback = call('captureNull', null, proto._ccprivate$_createEventCacheCallback, [event]);
            check(attempt('invokeNull', alien, nullCallback).error instanceof TypeError, 'lexical null capture');
            const throwing = call('captureGetter', { get _ccprivate$_cache() { throw sentinel; } }, proto._ccprivate$_createEventCacheCallback, [event]);
            check(attempt('callbackError', undefined, throwing, [payload]).error === sentinel, 'raw callback getter error');
            const previous = Object.getOwnPropertyDescriptor(Number.prototype, '_ccprivate$_cache'); let rawThis;
            try {
                Object.defineProperty(Number.prototype, '_ccprivate$_cache', { configurable: true, get() { 'use strict'; rawThis = this; return cache; } });
                const primitive = call('capturePrimitive', 23, proto._ccprivate$_createEventCacheCallback, [event]); call('primitiveCallback', undefined, primitive, [payload]);
                check(rawThis === 23, 'primitive accessor receiver');
            } finally { if (previous) Object.defineProperty(Number.prototype, '_ccprivate$_cache', previous); else delete Number.prototype._ccprivate$_cache; }
            const order = [], source = {}, originalJSB = Object.getOwnPropertyDescriptor(globalThis, 'jsb'); let namespaces = 0, pointer;
            const ns = new Proxy({}, { set(owner, name, value) { order.push('set:' + name); owner[name] = value; if (name === 'onPointerlockChange') pointer = value; return true; } });
            const fields = ['_ccprivate$_handleMouseDown', '_ccprivate$_handleMouseMove', '_ccprivate$_handleMouseUp', '_ccprivate$_handleMouseWheel', '_ccprivate$_handleWindowLeave', '_ccprivate$_handleWindowEnter'];
            fields.forEach((name, index) => Object.defineProperty(source, name, { get() { order.push('get:' + index); return payload; } }));
            source._ccprivate$_createEventCacheCallback = function (type) { check(this === source, 'touch registration receiver'); order.push('create:' + type); return payload; };
            try {
                Object.defineProperty(globalThis, 'jsb', { configurable: true, get() { ++namespaces; return ns; } });
                check(call('register', source, proto._ccprivate$_registerEvent) === undefined && namespaces === (touch ? 4 : 7), 'global namespace reads');
            } finally { Object.defineProperty(globalThis, 'jsb', originalJSB); }
            if (!touch) { check(call('pointerLock', alien, pointer, [event]) === undefined && source._ccprivate$_pointLocked === event, 'captured pointer lock value'); }
            cases['registration' + touch] = order;
            const trace = []; let dispatchOwner, dispatchArgs, visitorReturn, clearCalls = 0, entryReads = 0;
            const captured = function (...args) { dispatchOwner = this; dispatchArgs = args; trace.push('dispatch'); return sentinel; };
            const selectedName = '_ccprivate$_dispatchEvent', sourceCache = { clear() { ++clearCalls; trace.push('clear'); return payload; }, forEach(visitor) {
                trace.push('forEach'); visitorReturn = Reflect.apply(visitor, alien, [entry]); owner2._ccprivate$_cache = {}; return sentinel;
            } }, owner2 = { _ccprivate$_cache: sourceCache };
            Object.defineProperty(owner2, selectedName, { configurable: true, get() { trace.push('callee'); return captured; } });
            const entry = { get type() { ++entryReads; trace.push('type'); return touch || entryReads === 2 ? event : 'custom'; }, get mouseEvent() { trace.push('payload'); return payload; },
                get changedTouches() { trace.push('payload'); return payload; }, get windowId() { trace.push('window'); return 29n; } };
            check(call('dispatchCache', owner2, proto.dispatchEventsInCache) === undefined && visitorReturn === undefined && dispatchOwner === owner2 && dispatchArgs[0] === event && dispatchArgs[1] === payload && dispatchArgs.length === (touch ? 3 : 2) && (!touch || dispatchArgs[2] === 29n) && clearCalls === 1, 'cache callee/arguments/void/captured cache');
            cases['cache' + touch] = trace;
            let cleaned = false; const bad = { _ccprivate$_cache: { forEach() { throw sentinel; }, clear() { cleaned = true; } } };
            check(attempt('forEachError', bad, proto.dispatchEventsInCache).error === sentinel && !cleaned, 'cache exception must not clear');
            const constructorAttempt = () => Reflect.construct(proto.on, []);
            check(attempt('methodConstruct', undefined, constructorAttempt).error instanceof TypeError, 'class method constructible');
            cases['family' + touch] = { on: true, captured: true, primitive: true, cache: true, error: true };
        }
        const convenience = [];
        for (let i = 0; i < 4; ++i) {
            const fields = ['_ccprivate$_handleMouseDown', '_ccprivate$_handleMouseMove', '_ccprivate$_handleMouseUp', '_ccprivate$_handleMouseWheel']; let actual;
            const source = { [fields[i]](...args) { actual = [this, args]; return sentinel; } };
            check(call('convenience', source, prototypes[0][names[4 + i]], [event, payload]) === undefined && actual[0] === source && actual[1].length === 1 && actual[1][0] === event, 'convenience callee/return'); convenience.push(true);
        }
        cases.convenience = convenience;
        const branches = [];
        for (const [type, method] of [['mouse-wheel', '_ccprivate$_dispatchMouseWheel'], ['mouse-leave-window', '_ccprivate$_dispatchWindowLeave'], ['mouse-enter-window', '_ccprivate$_dispatchWindowEnter']]) {
            let read = 0, args, actual;
            const source = { [method](...supplied) { actual = this; args = supplied; return payload; } };
            source._ccprivate$_cache = { forEach(visitor) { check(visitor({ get type() { ++read; return type; }, mouseEvent: payload }) === undefined, 'visitor return'); }, clear() {} };
            call('cacheBranch', source, prototypes[0].dispatchEventsInCache);
            check(actual === source && read === 1 && args.length === (type === 'mouse-wheel' ? 1 : 0) && (type !== 'mouse-wheel' || args[0] === payload), 'cache switch evaluation'); branches.push(true);
        }
        cases.branches = branches;
        const previousCache = Object.getOwnPropertyDescriptor(Number.prototype, '_ccprivate$_cache'), previousDispatch = Object.getOwnPropertyDescriptor(Number.prototype, '_ccprivate$_dispatchEvent'); let primitiveReceiver;
        try {
            const cache = { forEach(visitor) { visitor({ type: 'custom', mouseEvent: payload }); }, clear() {} };
            Object.defineProperty(Number.prototype, '_ccprivate$_cache', { configurable: true, get() { 'use strict'; check(this === 37, 'primitive cache this'); return cache; } });
            Object.defineProperty(Number.prototype, '_ccprivate$_dispatchEvent', { configurable: true, get() { 'use strict'; check(this === 37, 'primitive dispatch getter this'); return function selectedPrimitive(type) { 'use strict'; primitiveReceiver = this; check(type === 'custom', 'primitive type'); }; } });
            call('primitiveCache', 37, prototypes[0].dispatchEventsInCache); check(primitiveReceiver === 37, 'primitive dispatch call this');
        } finally {
            if (previousCache) Object.defineProperty(Number.prototype, '_ccprivate$_cache', previousCache); else delete Number.prototype._ccprivate$_cache;
            if (previousDispatch) Object.defineProperty(Number.prototype, '_ccprivate$_dispatchEvent', previousDispatch); else delete Number.prototype._ccprivate$_dispatchEvent;
        }
        cases.primitiveCache = true;
        let weakOwner, weakCallback;
        (function () { const owner = {}, callback = prototypes[0]._ccprivate$_createEventCacheCallback.call(owner, event); owner.callback = callback; weakOwner = new WeakRef(owner); weakCallback = new WeakRef(callback); })();
        for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve)); jsb.garbageCollect(); }
        check(!weakOwner.deref() && !weakCallback.deref(), 'source callback cycle'); cases.collected = true;
        const id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, override, getterOverride, signatures, cases, observations, early: state.early, preserved: state.override, getterNotProbed: !state.probedGetter, hidden }), marker + '.' + id + '.json'); console.log('SOURCE_METHODS ' + JSON.stringify({ id }));
        if (restart && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
