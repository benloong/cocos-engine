function installEventBridgeFixture(cc, mode) {
    const { director } = cc, check = (value, message) => { if (!value) throw Error(message); };
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Native event bridge'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('EVENT_BRIDGE_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause();
        const marker = jsb.fileUtils.getWritablePath() + 'event-bridge-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const captured = globalThis.__eventBridgeCapture, context = captured?.context || { reporter: cc };
        const native = typeof captured?.bridge?.eventIdentity === 'function';
        check(native === (mode === 'ON' || mode === 'OLD'), 'bridge capability');
        const bridge = native ? captured.bridge : referenceBridge(context);
        const { eventIdentity: identity, invokeScriptEvent: invoke, callNativeEvent: call } = bridge;
        const observations = [], cases = {};
        const observe = (name, method, args) => {
            observations.push(name); check(runNativePointerCallback(bridge, method, args, undefined), name + ' call failed');
        };
        const objects = [{}, Object.freeze({}), Object.seal({}), Object.preventExtensions({}), [], function selectedIdentityFunction() {}];
        let traps = 0;
        const handler = new Proxy({}, { get() { ++traps; throw Error('identity must not inspect a Proxy handler'); } });
        const proxy = new Proxy({}, handler), revocable = Proxy.revocable({}, {});
        revocable.revoke(); objects.push(proxy, revocable.proxy);
        const snapshots = objects.slice(0, 6).map(value => Reflect.ownKeys(value));
        const ids = objects.map(value => identity(value));
        check(new Set(ids).size === objects.length && ids.every(Number.isSafeInteger), 'distinct object identities');
        for (let i = 0; i < objects.length; ++i) check(identity(objects[i]) === ids[i], 'stable identity ' + i);
        for (let i = 0; i < snapshots.length; ++i) check(JSON.stringify(Reflect.ownKeys(objects[i])) === JSON.stringify(snapshots[i]), 'private identity exposed');
        check(traps === 0 && identity(Object.create(objects[0])) !== ids[0], 'own identity without Proxy traps');
        const large = (9007199254740993n << 32n) + 7n, symbol = Symbol('bridge'), values = [undefined, null, false, true, 0, '', NaN, 0n, symbol, large];
        const primitiveIds = values.map(value => identity(value));
        check(new Set([...ids, ...primitiveIds]).size === ids.length + values.length, 'primitive identity collisions');
        for (let i = 0; i < values.length; ++i) check(identity(values[i]) === primitiveIds[i], 'stable primitive identity ' + i);
        check(identity(-0) === identity(0) && identity(NaN) === identity(Number('nan')) && identity(Symbol('bridge')) !== identity(symbol)
            && identity(large + 1n) !== identity(large), 'Map SameValueZero / raw scalar identities');
        for (const name of ['eventIdentity', 'invokeScriptEvent', 'callNativeEvent']) {
            check(bridge[name].name === name && bridge[name].length === 1, 'bridge function reflection ' + name);
            if (native) { let threw = false; try { Reflect.construct(bridge[name], []); } catch (error) { threw = error instanceof TypeError; } check(threw, 'internal helper must not construct ' + name); }
        }
        observe('identityObject', 'eventIdentity', [objects[1]]); observe('identityProxy', 'eventIdentity', [proxy]);
        observe('identitySymbol', 'eventIdentity', [symbol]); observe('identityBigInt', 'eventIdentity', [large]);
        cases.identities = { objects: objects.length, primitives: values.length, traps, private: true };
        const reports = [], originalThrow = context.reporter._throw;
        context.reporter._throw = function selectedBridgeReporter(error) { check(this === context.reporter, 'reporter this'); reports.push(error); };
        const previous = context.caller, sentinel = {}; context.caller = sentinel;
        try {
            let callbackThis, argc;
            const success = function selectedBridgeSuccess() { 'use strict'; callbackThis = this; argc = arguments.length; return 17; };
            check(invoke(success) === true && callbackThis === undefined && argc === 0, 'invoke success');
            check(call(success) === undefined && context.caller === sentinel, 'call success and restore');
            observe('invokeSuccess', 'invokeScriptEvent', [success]); observe('callSuccess', 'callNativeEvent', [success]);
            const errors = [undefined, null, false, 0, NaN, -0, symbol, large, {}];
            for (const [i, value] of errors.entries()) {
                const throwing = function selectedBridgeThrow() { throw value; };
                delete sentinel.error;
                check(invoke(throwing) === false && Object.hasOwn(sentinel, 'error') && Object.is(sentinel.error, value), 'invoke raw error ' + i);
                let caught = false, error;
                try { call(() => { invoke(throwing); }); } catch (value) { caught = true; error = value; }
                check(caught && Object.is(error, value) && context.caller === sentinel, 'call raw error and restore ' + i);
                caught = false;
                try { call(throwing); } catch (value) { caught = true; error = value; }
                check(caught && Object.is(error, value) && context.caller === sentinel, 'direct error and restore ' + i);
            }
            observe('invokeError', 'invokeScriptEvent', [function selectedBridgeMeasuredThrow() { throw large; }]);
            if (native) {
                const caller = Object.getOwnPropertyDescriptor(context, 'caller');
                const written = [];
                const receiver = new Proxy({}, {
                    defineProperty(target, name, descriptor) {
                        written.push(name);
                        check(name === 'error' && Object.is(descriptor.value, large) && descriptor.writable &&
                            descriptor.enumerable && descriptor.configurable, 'raw error data descriptor');
                        return Reflect.defineProperty(target, name, descriptor);
                    },
                });
                let reads = 0;
                Object.defineProperty(context, 'caller', { configurable: true, get() {
                    check(this === context, 'event caller lookup receiver'); ++reads; return receiver;
                } });
                try {
                    observe('invokeErrorWithCallerGetter', 'invokeScriptEvent', [function selectedBridgeRawError() { throw large; }]);
                    check(reads === 1 && written.join() === 'error' && receiver.error === large, 'caller selection and raw error write');
                } finally {
                    Object.defineProperty(context, 'caller', caller);
                }
                const oldGet = Object.getOwnPropertyDescriptor(Object.prototype, 'get');
                try {
                    Object.defineProperty(Object.prototype, 'get', { configurable: true, value() {} });
                    check(invoke(() => { throw symbol; }) === false && sentinel.error === symbol, 'data descriptor ignores inherited getter');
                } finally {
                    if (oldGet) Object.defineProperty(Object.prototype, 'get', oldGet); else delete Object.prototype.get;
                }
            }
            const trace = [];
            call(function selectedBridgeOuter() {
                const outer = context.caller;
                try { call(function selectedBridgeInner() { trace.push('inner'); invoke(() => { throw symbol; }); }); }
                catch (error) { check(error === symbol && context.caller === outer, 'nested scope restore'); trace.push('caught'); }
                check(!Object.hasOwn(outer, 'error'), 'nested error escaped into handled outer scope'); trace.push('outer');
            });
            check(trace.join() === 'inner,caught,outer' && context.caller === sentinel, 'nested order');
            let winner;
            try { call(() => { invoke(() => { throw symbol; }); throw large; }); } catch (error) { winner = error; }
            check(winner === large, 'direct throw must take precedence over deferred error');
            context.caller = undefined;
            check(invoke(() => { throw large; }) === false && reports.length === 1 && reports[0] === large, 'standalone reporter');
            context.reporter._throw = function selectedBridgeReporterThrow() { throw symbol; };
            let propagated = false; try { invoke(() => { throw large; }); } catch (error) { propagated = error === symbol; }
            check(propagated, 'reporter error must propagate');
            context.reporter._throw = originalThrow;
            context.caller = sentinel;
            for (const bad of [undefined, null, 3, {}]) {
                check(invoke(bad) === false && sentinel.error instanceof TypeError, 'invalid callback invoke');
                let threw = false; try { call(bad); } catch (error) { threw = error instanceof TypeError; }
                check(threw && context.caller === sentinel, 'invalid callback call');
            }
            cases.scopes = { rawErrors: errors.length, nested: trace, directPrecedence: true, reporter: true, invalid: 4 };
        } finally { context.caller = previous; context.reporter._throw = originalThrow; }
        let weak, errorWeak;
        (function () { const temporary = {}; temporary.self = temporary; identity(temporary); weak = new WeakRef(temporary); })();
        (function () {
            const error = {}; error.self = error; errorWeak = new WeakRef(error);
            try { call(() => { invoke(() => { throw error; }); }); } catch (caught) { check(caught === error, 'temporary scope error'); }
        })();
        for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve)); jsb.garbageCollect(); }
        check(!weak.deref() && !errorWeak.deref(), 'identity/scope must not root objects'); cases.gc = true;
        console.log('EVENT_BRIDGE ' + JSON.stringify({ mode, native, observations, cases }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
    function referenceBridge(context) {
        const objects = new WeakMap(), primitives = new Map(); let next = 0;
        return {
            eventIdentity(value) { const table = value !== null && (typeof value === 'object' || typeof value === 'function') ? objects : primitives; let id = table.get(value); if (id === undefined) { id = ++next; table.set(value, id); } return id; },
            invokeScriptEvent(callback) { try { callback(); return true; } catch (error) { if (context.caller) context.caller.error = error; else context.reporter._throw(error); return false; } },
            callNativeEvent(callback) { const previous = context.caller, result = {}; context.caller = result; try { callback(); if ('error' in result) throw result.error; } finally { context.caller = previous; } },
        };
    }
}
