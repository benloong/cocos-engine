function installComponentStateObserver(override) {
    const setup = jsb.Node._installNativeShell, state = globalThis.__componentState = { probed: false, writes: 0, reads: 0 };
    if (setup?.length !== 5) return;
    const wrapped = function (...args) {
        if (args[1]?.componentState) {
            state.map = args[1].componentState.restoredNodes;
            state.activation = args[1].componentState.activationState;
            if (override) args[1].componentState.nativeFlagAccessors = false;
            if (override) {
                const proto = args[1].componentState.nativeNamespace.Component.prototype, selected = proto.isEnabled;
                const namespace = args[1].componentState.nativeNamespace;
                args[1].componentState.nativeNamespace = new Proxy(namespace, {
                    get(target, key, receiver) {
                        if (key === 'Component' && state.borrowedPrototype !== undefined) return { prototype: state.borrowedPrototype };
                        return Reflect.get(target, key, receiver);
                    },
                });
                Object.defineProperty(proto, 'isEnabled', { configurable: true, writable: true, value: function (...values) {
                    ++state.reads; return Reflect.apply(selected, this, values);
                } });
            }
        }
        if (override && args[1]?.componentCleanup) {
            const proto = args[1].componentCleanup.prototype;
            state.preDestroy = function () { ++state.writes; };
            Object.defineProperty(proto, '_onPreDestroy', {
                configurable: true, get() { ++state.writes; return state.preDestroy; },
                set(value) { ++state.writes; Object.defineProperty(this, '_onPreDestroy', { configurable: true, enumerable: true, writable: true, value }); },
            });
        }
        const writes = state.writes, result = Reflect.apply(setup, this, args);
        if (result?.installBoundState) state.helpers = result;
        state.probed ||= state.writes !== writes;
        return result;
    };
    Object.defineProperty(wrapped, 'length', { value: setup.length }); jsb.Node._installNativeShell = wrapped;
}
function installComponentStateFixture(cc, mode, override, accessorsOnly) {
    const { director, DirectorEvent: E } = cc, native = mode === 'ON', restart = ['ON', 'OLD'].includes(mode), load = director.loadScene;
    const check = (value, name) => { if (!value) throw Error(name); };
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Component state'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('COMPONENT_STATE_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause();
        const marker = jsb.fileUtils.getWritablePath() + 'component-state-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const observations = [], cases = {}, nodes = [], symbol = Symbol('value'), sentinel = Symbol('error'), large = (1n << 211n) + 19n;
        const state = globalThis.__componentState, descriptor = Object.getOwnPropertyDescriptor, define = Object.defineProperty;
        const bound = typeof jsb.Node._createScriptComponent === 'function', helpers = !!state.helpers;
        const finish = (collected) => {
            const id = restarted ? 1 : 0;
            jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, override, bound, helpers, cases, collected, observations, getterNotProbed: !state.probed }), marker + '.' + id + '.json');
            console.log('COMPONENT_STATE ' + JSON.stringify({ id }));
            if (restart && !restarted) {
                jsb.fileUtils.writeStringToFile('1', marker);
                director.once(E.END_FRAME, () => __restartVM());
            } else cc.game.end();
        };
        check(helpers === native, 'installer capability'); check(!state.probed, 'metadata not probed');
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { driver.action = action; observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const fresh = () => { const node = new cc.Node('state probe'); node.active = false; nodes.push(node); return node; };
        class Probe extends cc.Component { constructor() { super(); this.text = 'value'; this.payload = {}; } }
        cc._decorator.ccclass('ComponentStateProbe')(Probe);
        const host = fresh(), standalone = bound ? new Probe() : host.addComponent(Probe);
        if (bound) {
            const types = ['Sprite', 'Label', 'Graphics', 'Mask', 'RichText', 'UIOpacity', 'Camera', 'RenderRoot2D', 'Canvas', 'Widget'];
            cases.nativeTypes = [];
            for (const name of types) {
                const owner = fresh(), value = owner.addComponent(cc[name]);
                const shape = ['node', '_enabled', 'enabled'].map(key => Function.prototype.toString.call(descriptor(value, key).get).includes('[native code]'));
                check(shape.every(value => value === native), name + ' state shape');
                check(call('node:' + name, () => value.node) === owner && call('enabled:' + name, () => value.enabled) === true, name + ' state values');
                cases.nativeTypes.push(name);
            }
            check(call('unattachedNode', () => standalone.node) === null, 'unattached node');
            call('restoreNode', () => { standalone.node = host; }); check(call('restoredNode', () => standalone.node) === host, 'staged node');
            call('clearNode', () => { standalone.node = null; });
            call('localDisable', () => { standalone._enabled = false; }); check(call('localRead', () => standalone._enabled) === false, 'local disable');
            call('enable', () => { standalone.enabled = true; }); check(call('enabledRead', () => standalone.enabled) === true, 'effective enabled');
            const flags = call('flags', () => standalone._objFlags); call('flagsSet', () => { standalone._objFlags = flags; });
            if (native && override) {
                const nodeType = jsb.Node;
                const entry = descriptor(nodeType, '_componentFlags');
                const flagProperty = descriptor(standalone, '_objFlags');
                const trace = [];
                let selected, rejectLookup = false;
                try {
                    define(nodeType, '_componentFlags', { configurable: true, get() {
                        check(this === nodeType, 'legacy flags lookup receiver');
                        trace.push('lookup');
                        if (rejectLookup) throw sentinel;
                        return selected;
                    } });
                    selected = function (target, value) {
                        check(this === nodeType && target === standalone, 'legacy flags call receiver');
                        if (arguments.length === 1) { trace.push('read'); return large; }
                        check(arguments.length === 2 && value === symbol, 'legacy flags raw argument');
                        trace.push('write');
                        throw sentinel;
                    };
                    check(call('legacyFlagsWideRead', () => standalone._objFlags) === large, 'legacy flags raw result');
                    check(attempt('legacyFlagsRawWrite', () => { standalone._objFlags = symbol; }).error === sentinel, 'legacy flags write error');
                    selected = function (target) {
                        check(this === nodeType && target !== symbol && target.valueOf() === symbol && arguments.length === 1, 'legacy flags boxed receiver');
                        trace.push('borrowed');
                        return symbol;
                    };
                    check(call('legacyFlagsBorrowedRead', () => flagProperty.get.call(symbol)) === symbol, 'legacy flags borrowed raw result');
                    selected = null;
                    const invalid = attempt('legacyFlagsNotCallable', () => standalone._objFlags).error;
                    check(invalid instanceof TypeError && invalid.message === 'Node runtime method is not callable', 'legacy flags callable check');
                    rejectLookup = true;
                    check(attempt('legacyFlagsLookupError', () => standalone._objFlags).error === sentinel, 'legacy flags lookup error');
                    check(trace.join() === 'lookup,read,lookup,write,lookup,borrowed,lookup,lookup', 'legacy flags lookup order');
                    cases.legacyFlagCalls = trace;
                } finally {
                    define(nodeType, '_componentFlags', entry);
                }
                const defineOne = descriptor(Object, 'defineProperty');
                const defineMany = descriptor(Object, 'defineProperties');
                const primitiveEnabled = descriptor(BigInt.prototype, '_enabled');
                const installation = [];
                try {
                    define(BigInt.prototype, '_enabled', { configurable: true,
                        get() { 'use strict'; check(this === large, 'borrowed initial receiver'); installation.push('read'); return false; },
                        set(value) { 'use strict'; check(this === large && value === false, 'borrowed restore receiver'); installation.push('restore'); },
                    });
                    define(Object, 'defineProperties', { ...defineMany, value(target, properties) {
                        if (target !== large) return Reflect.apply(defineMany.value, this, [target, properties]);
                        check(this === Object && Object.keys(properties).join() === 'node,_enabled' &&
                            Object.keys(properties.node).join() === 'configurable,enumerable,get,set', 'legacy flags primitive initial state');
                        installation.push('initial');
                        return target;
                    } });
                    define(Object, 'defineProperty', { ...defineOne, value(target, key, property) {
                        if (target !== large) return Reflect.apply(defineOne.value, this, [target, key, property]);
                        check(this === Object && property.configurable && typeof property.get === 'function' &&
                            typeof property.set === 'function', 'legacy flags primitive descriptor');
                        installation.push(key);
                        return target;
                    } });
                    call('legacyFlagsPrimitiveInstall', () => state.helpers.installBoundState(large));
                    check(installation.join() === 'read,initial,_objFlags,enabled,restore', 'legacy flags primitive installation order');
                    cases.legacyFlagInstall = installation;
                    define(Object, 'defineProperties', { configurable: true, get() { throw sentinel; } });
                    check(attempt('primitiveInstallDefinitionError', () => state.helpers.installBoundState(large)).error === sentinel, 'borrowed definition lookup error');
                    check(installation.pop() === 'read', 'borrowed lookup failure order');
                } finally {
                    define(Object, 'defineProperty', defineOne);
                    define(Object, 'defineProperties', defineMany);
                    if (primitiveEnabled) define(BigInt.prototype, '_enabled', primitiveEnabled);
                    else delete BigInt.prototype._enabled;
                }
                const absent = attempt('primitiveInstallNullReceiver', () => state.helpers.installBoundState(null)).error;
                check(absent instanceof TypeError && absent.message === 'Cannot convert undefined or null to object', 'null borrowed installer receiver');
                const receiver = {}, key = Symbol('borrowed method'), argument = large + 1n;
                const restore = [];
                let descriptors, owner = symbol;
                const replace = (object, name, property) => {
                    const previous = descriptor(object, name);
                    restore.push(() => {
                        if (previous) define(object, name, previous);
                        else Reflect.deleteProperty(object, name);
                    });
                    define(object, name, { configurable: true, ...property });
                };
                try {
                    replace(state, 'borrowedPrototype', { value: large });
                    replace(Object, 'defineProperties', { value(target, props) {
                        if (target !== argument) return Reflect.apply(defineMany.value, this, [target, props]);
                        descriptors = props;
                        return target;
                    } });
                    replace(Object, 'defineProperty', { value(target, name, prop) {
                        return target === argument ? target : Reflect.apply(defineOne.value, this, [target, name, prop]);
                    } });
                    replace(BigInt.prototype, 'getNode', { get() {
                        'use strict';
                        check(this === large, 'raw native prototype receiver');
                        return function () { check(this === receiver, 'borrowed node method receiver'); return owner; };
                    } });
                    replace(BigInt.prototype, 'isEnabled', { get() {
                        'use strict';
                        check(this === large, 'raw enabled prototype receiver');
                        return key;
                    } });
                    replace(Symbol.prototype, 'call', { get() {
                        'use strict';
                        check(this === key, 'raw method .call lookup receiver');
                        return function (target) {
                            'use strict';
                            check(this === key && target === receiver && arguments.length === 1, 'raw method .call invocation');
                            return large;
                        };
                    } });
                    replace(BigInt.prototype, 'setEnabled', { get() {
                        'use strict';
                        check(this === large, 'raw setter prototype receiver');
                        return function (value) {
                            check(this === receiver && value === large && arguments.length === 1, 'raw coerced enable payload');
                        };
                    } });
                    call('compatAccessorsInstall', () => state.helpers.installBoundState(argument));
                    check(descriptors && descriptors.node && descriptors._enabled, 'compat descriptors installed');
                    check(call('compatNodeGet', () => descriptors.node.get.call(receiver)) === symbol, 'compat raw node result');
                    call('compatNodeSet', () => descriptors.node.set.call(receiver, symbol));
                    const conflict = attempt('compatNodeConflict', () => descriptors.node.set.call(receiver, large)).error;
                    check(conflict instanceof Error && conflict.message === 'Cannot reassign a mounted Component.node', 'compat node conflict');
                    owner = null;
                    check(call('compatNodeRestoredGet', () => descriptors.node.get.call(receiver)) === symbol, 'compat restored node result');
                    check(call('compatEnabledGet', () => descriptors._enabled.get.call(receiver)) === large, 'compat raw enabled result');
                    replace(globalThis, 'Boolean', { value(value) {
                        check(value === symbol, 'compat raw Boolean argument');
                        return large;
                    } });
                    call('compatEnabledSet', () => descriptors._enabled.set.call(receiver, symbol));
                    cases.compatAccessors = true;
                } finally {
                    while (restore.length) restore.pop()();
                }
            }
            const activation = jsb.Node._componentActivation;
            try {
                jsb.Node._componentActivation = function (target, enabled, local) { check(target === standalone && !enabled && local, 'activation args'); throw sentinel; };
                check(attempt('activationError', () => { standalone.enabled = false; }).error === sentinel, 'raw activation error');
            } finally { jsb.Node._componentActivation = activation; }
            if (state.activation) {
                const inherited = descriptor(Object.prototype, 'error'), order = [];
                try {
                    jsb.Node._componentActivation = () => true;
                    define(Object.prototype, 'error', { configurable: true, get() { order.push('inherited'); return large; } });
                    check(attempt('inheritedActivationError', () => { standalone.enabled = false; }).error === large, 'inherited activation error');
                } finally {
                    if (inherited) define(Object.prototype, 'error', inherited); else delete Object.prototype.error;
                    jsb.Node._componentActivation = activation;
                }
                check(order.join() === 'inherited', 'inherited error getter timing'); order.length = 0;
                try {
                    jsb.Node._componentActivation = () => {
                        Object.setPrototypeOf(state.activation.caller, new Proxy({}, {
                            has(_target, key) { check(key === 'error', 'proxy has key'); order.push('has'); return true; },
                            get(_target, key) { check(key === 'error', 'proxy get key'); order.push('get'); return sentinel; },
                            getOwnPropertyDescriptor() { check(false, 'unexpected proxy descriptor'); },
                            getPrototypeOf() { check(false, 'unexpected proxy prototype'); },
                        })); return true;
                    };
                    check(attempt('proxyActivationError', () => { standalone.enabled = false; }).error === sentinel, 'proxy activation error');
                } finally { jsb.Node._componentActivation = activation; }
                check(order.join() === 'has,get', 'proxy error lookup order');
                if (override) {
                    class ThrowingProbe extends Probe {
                        onDisable() { this.failDisable?.(); }
                    }
                    cases.activationCaller = [];
                    for (const mode of ['caller', 'missing', 'setter', 'primitive']) {
                        const owner = fresh();
                        owner.parent = director.getScene();
                        owner.active = true;
                        const component = owner.addComponent(ThrowingProbe);
                        const savedCaller = descriptor(state.activation, 'caller');
                        const savedPrimitiveError = descriptor(BigInt.prototype, 'error');
                        const sequence = [];
                        let reported;
                        const replacement = Symbol('replacement error');
                        component.failDisable = function () {
                            const envelope = state.activation.caller;
                            define(state.activation, 'caller', {
                                configurable: true,
                                get() {
                                    check(this === state.activation, 'activation caller getter receiver');
                                    sequence.push('get');
                                    if (mode === 'missing') return 0n;
                                    if (sequence.length === 1) return 1n << 211n;
                                    if (mode === 'primitive') return large;
                                    return envelope;
                                },
                                set() { sequence.push('restore'); },
                            });
                            if (mode === 'setter') {
                                define(envelope, 'error', { set(value) {
                                    check(this === envelope && value === large, 'error setter original value and receiver');
                                    sequence.push('set');
                                    throw replacement;
                                } });
                            }
                            throw large;
                        };
                        try {
                            if (mode === 'primitive') {
                                define(BigInt.prototype, 'error', { configurable: true, set(value) {
                                    'use strict';
                                    check(this === large && value === large, 'primitive error setter original receiver and value');
                                    sequence.push('set');
                                    reported = value;
                                } });
                            }
                            const result = attempt('activationHookError:' + mode, () => { component.enabled = false; });
                            const expected = mode === 'setter' ? replacement : large;
                            check(mode === 'primitive' ? reported === large : result.threw && result.error === expected,
                                'activation hook error ' + mode + ' (' + sequence.join() + '): ' + String(result.error));
                            check(sequence.join() === (mode === 'missing' ? 'get,restore' :
                                mode === 'caller' ? 'get,get,restore' : 'get,get,set,restore'), 'activation caller lookup order ' + mode);
                            cases.activationCaller.push({ mode, sequence, threw: !!result.threw, error: String(result.error) });
                        } finally {
                            define(state.activation, 'caller', savedCaller);
                            if (savedPrimitiveError) define(BigInt.prototype, 'error', savedPrimitiveError);
                            else delete BigInt.prototype.error;
                            component.failDisable = undefined;
                        }
                    }
                }
            }
            if (helpers) {
                const install = state.helpers.installBoundState;
                const clear = state.helpers.clearRestoredNode;
                for (const [helper, name] of [[install, 'installBoundState'], [clear, 'clearRestoredNode']]) {
                    const prototype = descriptor(helper, 'prototype');
                    check(helper.name === name && helper.length === 1 && prototype.writable && !prototype.enumerable &&
                        !prototype.configurable && prototype.value.constructor === helper, name + ' function shape');
                    check(Function.prototype.toString.call(helper).includes('[native code]'), name + ' native shape');
                }
                console.log('COMPONENT_STATE_HELPER_SOURCE ' + JSON.stringify([install, clear].map(
                    helper => Function.prototype.toString.call(helper),
                )));
                standalone._enabled = false;
                check(call('installState', () => Reflect.apply(install, { unused: true }, [standalone, large])) === undefined &&
                    !standalone._enabled, 'reinstall disabled state');
                const allocated = call('constructInstallState', () => Reflect.construct(install, [standalone]));
                check(Object.getPrototypeOf(allocated) === install.prototype && !standalone._enabled, 'construct installer');
                standalone.node = host;
                check(call('clearRestoredState', () => clear(standalone)) === undefined && standalone.node === null, 'native clear helper');
                const deletion = descriptor(state.map, 'delete');
                const visits = [];
                try {
                    define(state.map, 'delete', { configurable: true, value(value) {
                        check(this === state.map && arguments.length === 1, 'clear helper receiver and arity');
                        visits.push(value);
                        if (value === symbol) throw sentinel;
                        return large;
                    } });
                    check(call('clearRestoredWide', () => Reflect.apply(clear, symbol, [large, 'ignored'])) === undefined &&
                        call('clearRestoredNoArgument', () => clear()) === undefined, 'clear helper discard result');
                    const prototype = {};
                    const newTarget = new Proxy(function StateHelperTarget() {}, {
                        get(target, key, receiver) {
                            if (key !== 'prototype') return Reflect.get(target, key, receiver);
                            visits.push('prototype');
                            return prototype;
                        },
                    });
                    const cleared = call('constructClearRestored', () => Reflect.construct(clear, [large], newTarget));
                    check(Object.getPrototypeOf(cleared) === prototype, 'clear helper construct prototype');
                    check(attempt('clearRestoredRawError', () => clear(symbol)).error === sentinel, 'clear helper raw error');
                    check(visits.length === 5 && visits[0] === large && visits[1] === undefined &&
                        visits[2] === 'prototype' && visits[3] === large && visits[4] === symbol, 'clear helper effect order');
                    cases.helpers = true;
                } finally {
                    if (deletion) define(state.map, 'delete', deletion);
                    else delete state.map.delete;
                }
                standalone._enabled = true;
            }
            if (accessorsOnly) {
                cases.state = true;
                nodes.reverse().forEach(value => value._destroyImmediate());
                finish();
                return;
            }
            const trace = [], errors = [], report = globalThis.cc._throw;
            const member = host.addComponent(Probe); member._onPreDestroy = () => trace.push('pre'); member._destruct = () => trace.push('fields');
            host.on(cc.Node.EventType.COMPONENT_REMOVED, value => { check(value === member, 'component removed identity'); trace.push('removed'); });
            call('customCleanup', () => member._destroyImmediate());
            check(trace.join() === 'pre,removed,fields', 'cleanup order'); host.off(cc.Node.EventType.COMPONENT_REMOVED); cases.cleanupOrder = trace.splice(0);
            const failed = host.addComponent(Probe); failed._onPreDestroy = () => { trace.push('pre'); throw sentinel; }; failed._destruct = () => trace.push('fields');
            globalThis.cc._throw = error => errors.push(error);
            try { call('preDestroyError', () => failed._destroyImmediate()); }
            finally { globalThis.cc._throw = report; }
            check(errors.length === 1 && errors.pop() === sentinel && trace.join() === 'pre,fields', 'preDestroy error continuation'); trace.length = 0;
            const released = host.addComponent(Probe), emit = descriptor(host, 'emit');
            released._onPreDestroy = () => {}; released._destruct = () => trace.push('fields');
            define(host, 'emit', { configurable: true, get() { trace.push('emit'); throw sentinel; } });
            globalThis.cc._throw = error => errors.push(error);
            try { call('releaseError', () => released._destroyImmediate()); }
            finally { if (emit) define(host, 'emit', emit); else delete host.emit; globalThis.cc._throw = report; }
            check(errors.length === 1 && errors.pop() === sentinel && trace.join() === 'emit,fields', 'release finally'); trace.length = 0;
            const both = host.addComponent(Probe); both._onPreDestroy = () => {};
            define(both, '_destruct', { configurable: true, get() { trace.push('fields'); throw large; } });
            define(host, 'emit', { configurable: true, get() { trace.push('emit'); throw sentinel; } });
            globalThis.cc._throw = error => errors.push(error);
            try { call('finallyError', () => both._destroyImmediate()); }
            finally { if (emit) define(host, 'emit', emit); else delete host.emit; globalThis.cc._throw = report; }
            check(errors.length === 1 && errors.pop() === large && trace.join() === 'emit,fields', 'finally error precedence');
            const ordinary = host.addComponent(Probe), id = ordinary.uuid;
            call('defaultFieldCleanup', () => ordinary._destroyImmediate());
            check(ordinary.text === '' && ordinary.payload === null && ordinary.uuid === id && !cc.isValid(ordinary), 'default field cleanup');
            cases.defaultCleanupSource = Function.prototype.toString.call(Probe.__destruct__);
            const deferred = host.addComponent(Probe); deferred._onPreDestroy = deferred._destruct = () => {};
            check(call('requestDestroy', () => deferred.destroy()) === true && call('requestDuplicate', () => deferred.destroy()) === false, 'destroy request');
            call('flushDestroy', () => jsb.Node._requestDestruction()); check(!cc.isValid(deferred), 'deferred destruction');
            standalone._onPreDestroy = standalone._destruct = () => {};
            call('standaloneDestroy', () => standalone._destroyImmediate());
            cases.state = cases.errors = cases.fields = true;
        } else {
            call('portableEnabled', () => { standalone.enabled = false; }); check(!call('portableRead', () => standalone.enabled), 'portable enabled');
            standalone._destroyImmediate(); cases.state = true;
        }
        nodes.reverse().forEach(value => value._destroyImmediate()); nodes.length = 0;
        driver.action = driver.result = null;
        let weak;
        (() => { const value = new Probe(); weak = new WeakRef(value); })();
        for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
        const collected = !weak.deref(); check(collected, 'unmounted component collection');
        if (override) check(state.writes > 0 && state.reads > 0, 'actual preDestroy getter and bootstrap native override');
        finish(collected);
    }
}
