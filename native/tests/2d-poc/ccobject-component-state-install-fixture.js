ccObjectLifecycleCaseNames = () => ['component-state-install'];

runCCObjectLifecycleCase = function (cc, name) {
    class StateProbe extends cc.Component {}
    cc._decorator.ccclass('R3StateInstallProbe')(StateProbe);
    const host = new cc.Node(name);
    host.active = false;
    const describe = Object.getOwnPropertyDescriptor;
    const defineMany = Object.defineProperties;
    const defineOne = Object.defineProperty;
    const trace = [];
    const states = {};
    const sentinel = Symbol('descriptor failure');
    let fail = false;
    try {
        Object.defineProperties = function (target, descriptors) {
            if (target instanceof StateProbe && Object.hasOwn(descriptors, 'node')) {
                trace.push(['batch', this === Object, Object.keys(descriptors)]);
                if (fail) throw sentinel;
            }
            return Reflect.apply(defineMany, this, [target, descriptors]);
        };
        Object.defineProperty = function (target, key, descriptor) {
            if (target instanceof StateProbe && (key === '_objFlags' || key === 'enabled') && 'get' in descriptor) {
                trace.push([key, this === Object, Object.keys(descriptor)]);
            }
            return Reflect.apply(defineOne, this, [target, key, descriptor]);
        };
        fail = true;
        try {
            host.addComponent(StateProbe);
        } catch (error) {
            states.originalError = error === sentinel;
        }
        states.emptyBeforeRetry = host.getComponents(StateProbe).length === 0;
        fail = false;
        const member = host.addComponent(StateProbe);
        states.descriptors = ['node', '_enabled', '_objFlags', 'enabled'].map(key => {
            const { get, set, enumerable, configurable } = describe(member, key);
            return [key, get.name, get.length, set.name, set.length, enumerable, configurable];
        });
        states.owner = member.node === host && host.getComponent(StateProbe) === member;
        member.enabled = false;
        states.disabled = member._enabled === false && member.enabled === false;
        member.enabled = true;
        states.enabled = member._enabled === true && member.enabled === true;
        const native = n2d.Component.prototype;
        const method = describe(native, 'setEnabled');
        const builtinBoolean = Boolean;
        const raw = Symbol('enabled input');
        const primitive = Symbol('selected method');
        const coerced = (1n << 207n) + 13n;
        const alternate = function () { throw new Error('overridden call must be used'); };
        defineOne(alternate, 'call', { configurable: true, get () {
            trace.push(['call lookup', this === alternate]);
            return function (receiver, value) {
                trace.push(['call result', this === alternate, receiver === member, value === coerced]);
            };
        } });
        const setter = describe(member, '_enabled').set;
        const primitiveCall = describe(Symbol.prototype, 'call');
        try {
            defineOne(native, 'setEnabled', { ...method, value: alternate });
            globalThis.Boolean = function (value) {
                trace.push(['boolean', value === raw]);
                return coerced;
            };
            Reflect.apply(setter, member, [raw]);
            globalThis.Boolean = function () { throw sentinel; };
            try {
                Reflect.apply(setter, member, [raw]);
            } catch (error) {
                states.originalCoercionError = error === sentinel;
            }
            defineOne(Symbol.prototype, 'call', { configurable: true, get () {
                'use strict';
                trace.push(['primitive lookup', this === primitive]);
                return function (receiver, value) {
                    'use strict';
                    trace.push(['primitive call', this === primitive, receiver === member, value === true]);
                };
            } });
            globalThis.Boolean = builtinBoolean;
            defineOne(native, 'setEnabled', { ...method, value: primitive });
            Reflect.apply(setter, member, [raw]);
        } finally {
            globalThis.Boolean = builtinBoolean;
            defineOne(native, 'setEnabled', method);
            if (primitiveCall) defineOne(Symbol.prototype, 'call', primitiveCall);
            else Reflect.deleteProperty(Symbol.prototype, 'call');
        }
        const detached = new StateProbe();
        detached.node = raw;
        states.restoredSymbol = detached.node === raw;
        detached.node = coerced;
        states.restoredWideValue = detached.node === coerced;
        detached.node = null;
        states.restoredCleared = detached.node === null;
        member.node = host;
        states.mountedIdentity = member.node === host;
        const nativeNode = describe(native, 'getNode');
        try {
            defineOne(native, 'getNode', { ...nativeNode, value () { return coerced; } });
            states.nativeWideValue = member.node === coerced;
            member.node = coerced;
            try {
                member.node = 13n;
            } catch (error) {
                states.reassign = [error.name, error.message];
            }
            defineOne(native, 'getNode', { ...nativeNode, value () { throw sentinel; } });
            try {
                Reflect.get(member, 'node');
            } catch (error) {
                states.originalNodeError = error === sentinel;
            }
        } finally {
            defineOne(native, 'getNode', nativeNode);
        }
        const enabledMethod = describe(native, 'isEnabled');
        try {
            defineOne(native, 'isEnabled', { ...enabledMethod, value () { return coerced; } });
            states.rawLocalEnabled = member._enabled === coerced;
            states.rawEffectiveEnabled = member.enabled === coerced;
        } finally {
            defineOne(native, 'isEnabled', enabledMethod);
        }
        const localEnabled = describe(member, '_enabled');
        try {
            defineOne(member, '_enabled', { configurable: true, get () { return raw; } });
            states.replacementEnabled = member.enabled === raw;
        } finally {
            defineOne(member, '_enabled', localEnabled);
        }
        const hierarchy = describe(cc.Component.prototype, 'enabledInHierarchy').get;
        let reads = 0;
        const fake = {
            get _enabled () { trace.push('hierarchy enabled'); return true; },
            get node () {
                trace.push('hierarchy node');
                if (++reads === 1) return {};
                return { get activeInHierarchy () { trace.push('hierarchy active'); return raw; } };
            },
        };
        states.rawHierarchy = Reflect.apply(hierarchy, fake, []) === raw;
        states.falsyHierarchy = Object.is(Reflect.apply(hierarchy, { _enabled: -0 }, []), -0);
        try {
            Reflect.apply(hierarchy, { _enabled: true, get node () { throw sentinel; } }, []);
        } catch (error) {
            states.originalHierarchyError = error === sentinel;
        }
    } finally {
        Object.defineProperties = defineMany;
        Object.defineProperty = defineOne;
        cc.js.unregisterClass(StateProbe);
    }
    return { case: name, status: 'observed', states, trace };
};
