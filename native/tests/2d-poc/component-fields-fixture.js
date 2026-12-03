function installComponentFieldsObserver(override, nonJit) {
    const setup = jsb.Node._installNativeShell, state = globalThis.__componentFields = { reads: 0, probed: false };
    if (setup?.length !== 5) return;
    const wrapped = function (...args) {
        if (args[1]?.fieldCleanup) {
            if (nonJit) args[1] = { ...args[1], fieldCleanup: { ...args[1].fieldCleanup, jit: false } };
            state.metadata = args[1].fieldCleanup;
            if (override) {
                const classes = args[1].fieldCleanup.classes;
                state.selected = function (ctor) { return ctor?.hasOwnProperty?.('__ctors__'); };
                Object.defineProperty(classes, '_isCCClass', { configurable: true,
                    get() { ++state.reads; return state.selected; },
                    set(value) { Object.defineProperty(this, '_isCCClass', { configurable: true, writable: true, value }); },
                });
            }
        }
        const before = state.reads, result = Reflect.apply(setup, this, args);
        state.probed ||= before !== state.reads;
        return result;
    };
    Object.defineProperty(wrapped, 'length', { value: setup.length }); jsb.Node._installNativeShell = wrapped;
}
function installComponentFieldsFixture(cc, mode, override, nonJit) {
    const { director, DirectorEvent: E } = cc, native = mode === 'ON', restart = ['ON', 'OLD'].includes(mode), load = director.loadScene;
    const check = (value, name) => { if (!value) throw Error(name); };
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Component fields'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('COMPONENT_FIELDS_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause();
        const marker = jsb.fileUtils.getWritablePath() + 'component-fields-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const observations = [], cases = {}, symbol = Symbol('key'), sentinel = Symbol('error'), large = (1n << 211n) + 19n;
        const state = globalThis.__componentFields, define = Object.defineProperty, descriptor = Object.getOwnPropertyDescriptor;
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { driver.action = action; observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const selected = cc.Component.prototype._destruct;
        check(Function.prototype.toString.call(selected).includes('[native code]') === native, 'native field method');
        check(!state.probed, 'metadata getter not probed');
        if (nonJit) check(state.metadata?.jit === false, 'forced non-JIT field cleanup');
        const destruct = value => Reflect.apply(selected, value, []);
        const make = (name, fields = {}) => { const ctor = { [name]: function () {} }[name]; return Object.assign(Object.create(ctor.prototype), fields); };
        const first = make('FieldKinds', { text: 'text', payload: {}, action() {}, nil: null, number: 7, flag: true, absent: undefined, wide: large, token: sentinel });
        first[symbol] = {}; define(first, 'hidden', { value: {}, writable: true });
        call('firstRules', () => destruct(first));
        check(first.text === '' && first.payload === null && first.action === null && first.nil === null && first.number === 7 && first.flag === true && first.absent === undefined && first.wide === large && first.token === sentinel && first[symbol] !== null && first.hidden !== null, 'field categories');
        const cached = Object.assign(Object.create(first.constructor.prototype), { text: 'again', payload: {}, action() {}, added: {} });
        call('cachedRules', () => destruct(cached)); check(cached.text === '' && cached.payload === null && cached.action === null && cached.added !== null, 'constructor rule cache');
        const cache = descriptor(first.constructor, '__destruct__');
        check(cache.configurable && cache.writable && !cache.enumerable && cache.value.length === 1, 'cache descriptor');
        cases.cacheNative = Function.prototype.toString.call(cache.value).includes('[native code]');
        if (native && state.metadata?.jit) {
            const key = '\uD800', victim = make('RawFieldPlan', { [key]: 'value' });
            call('compileRawFieldPlan', () => destruct(victim));
            const execute = victim.constructor.__destruct__;
            check(execute.name === 'anonymous' && execute.length === 1 && execute.prototype.constructor === execute, 'compiled plan shape');
            const previous = descriptor(Symbol.prototype, key);
            let writes = 0;
            try {
                define(Symbol.prototype, key, { configurable: true, set(value) {
                    'use strict';
                    check(this === symbol && value === '', 'raw receiver and field value reach the setter');
                    ++writes;
                } });
                call('compiledRawReceiver', () => check(execute(symbol) === undefined && writes === 1, 'compiled raw invocation'));
                const target = { [key]: 'constructor value' };
                call('compiledConstructor', () => {
                    const instance = Reflect.construct(execute, [target]);
                    check(Object.getPrototypeOf(instance) === execute.prototype && target[key] === '', 'compiled constructor and UTF-16 key');
                });
            } finally {
                if (previous) define(Symbol.prototype, key, previous); else delete Symbol.prototype[key];
            }
        }
        const readonly = make('ReadonlyFields');
        define(readonly, 'fixed', { enumerable: true, value: 'keep' }); define(readonly, 'getter', { enumerable: true, get() { return symbol; } });
        if (nonJit) {
            const error = attempt('readonly', () => destruct(readonly)).error;
            check(error instanceof TypeError && error.message === 'Readonly Node runtime field', 'strict non-JIT write');
        } else {
            call('readonly', () => destruct(readonly));
        }
        check(readonly.fixed === 'keep' && readonly.getter === symbol, 'readonly values preserved');
        if (nonJit) {
            const name = '\uD800', value = make('EnumeratedFieldRules', { [name]: {} });
            call('enumeratedRulesCompile', () => destruct(value));
            check(value[name] === null && value.constructor.__destruct__.name === '' &&
                !Object.hasOwn(value.constructor.__destruct__, 'prototype'), 'non-JIT raw key and function shape');
            const rule = 'lateFieldCleanupRule', oldRule = descriptor(Object.prototype, rule);
            try {
                define(Object.prototype, rule, { configurable: true, writable: true, enumerable: true, value: 'late' });
                define(value, rule, { configurable: true, value: 'untouched', writable: true });
                call('enumeratedRulesCached', () => destruct(value));
                check(value[rule] === 'late', 'non-JIT cached cleanup reads inherited rules at execution');
            } finally {
                if (oldRule) define(Object.prototype, rule, oldRule); else delete Object.prototype[rule];
            }
        }
        const order = [], access = make('AccessorFields');
        define(access, 'value', { enumerable: true, get() { order.push('get'); return {}; }, set(value) { check(value === null, 'accessor reset'); order.push('set'); } });
        call('accessorFirst', () => destruct(access)); call('accessorCached', () => destruct(access)); check(order.join() === 'get,set,set', 'accessor/cache order'); cases.accessorOrder = order.splice(0);
        const throwing = make('SetterFailure', { text: 'value' });
        define(throwing, 'value', { enumerable: true, get() { return {}; }, set() { throw sentinel; } });
        check(attempt('setterError', () => destruct(throwing)).error === sentinel && throwing.text === '' && Object.hasOwn(throwing.constructor, '__destruct__'), 'cached before setter error');
        const failedCtor = function GetterFailure() {}, getFailure = Object.create(failedCtor.prototype);
        define(getFailure, 'value', { enumerable: true, get() { throw sentinel; } });
        check(attempt('getterError', () => destruct(getFailure)).error === sentinel && !Object.hasOwn(failedCtor, '__destruct__'), 'compile failure leaves no cache');
        const custom = make('CustomCache', { text: 'keep' }), customCtor = custom.constructor;
        let ownThis;
        define(customCtor, '__destruct__', { configurable: true, get() { order.push('get'); return function (value) { 'use strict'; ownThis = this; check(value === custom, 'custom cache target'); order.push('call'); }; } });
        call('customCache', () => destruct(custom)); check(ownThis === undefined && custom.text === 'keep' && order.join() === 'get,call', 'actual cache function and receiver'); order.length = 0;
        if (native) {
            const hasOwn = Object.prototype.hasOwnProperty, originalCall = descriptor(hasOwn, 'call');
            try {
                define(hasOwn, 'call', { configurable: true, value(receiver, key) {
                    check(this === hasOwn && receiver === customCtor && key === '__destruct__', 'dynamic own-check call arguments');
                    order.push('own-call');
                    return Reflect.apply(hasOwn, receiver, [key]);
                } });
                call('customCacheOwnCall', () => destruct(custom));
                check(order.join() === 'own-call,get,call', 'dynamic own check precedes cache read and invocation');
                cases.ownCacheOrder = order.splice(0);
            } finally {
                if (originalCall) define(hasOwn, 'call', originalCall); else delete hasOwn.call;
            }
        }
        const attrs = make('AttributeFields', { text: 7, payload: 'wrong', missing: 'wrong', number: 8, _id: 'plain-id' }), attrCtor = attrs.constructor;
        attrCtor.__ctors__ = true; attrCtor.__props__ = ['text', 'payload', 'missing', 'number', '_id'];
        attrCtor.__attrs__ = Object.assign(Object.create({ payload: null }), { text: '', missing: undefined, number: 0, _id: '' });
        call('classAttributes', () => destruct(attrs)); check(attrs.text === '' && attrs.payload === null && attrs.missing === undefined && attrs.number === 8 && attrs._id === '', 'attribute rules and plain id');
        const keyObject = { [Symbol.toPrimitive](hint) { order.push(hint); return 'value'; } }, keyCase = make('AttributeKey');
        keyCase.constructor.__ctors__ = true; keyCase.constructor.__props__ = [keyObject]; keyCase.constructor.__attrs__ = { value: null };
        call('attributeKey', () => destruct(keyCase)); check(keyCase.value === null && order.join() === 'string,string', 'attribute key conversions'); order.length = 0;
        const ordinaryKey = {
            toString() { order.push('toString'); return 'value'; },
            valueOf() { throw new Error('string hint skipped toString'); },
        };
        const ordinary = make('OrdinaryAttributeKey');
        ordinary.constructor.__ctors__ = true;
        ordinary.constructor.__props__ = [ordinaryKey];
        ordinary.constructor.__attrs__ = { value: null };
        call('ordinaryAttributeKey', () => destruct(ordinary));
        check(ordinary.value === null && order.join() === 'toString,toString', 'ordinary string hint'); order.length = 0;
        const missing = make('MissingAttributes', { text: 'value' }); missing.constructor.__ctors__ = true; missing.constructor.__props__ = [];
        call('createAttributes', () => destruct(missing)); check(Object.hasOwn(missing.constructor, '__attrs__') && missing.text === '', 'missing attributes creation');
        class AttributeParent {} class AttributeChild extends AttributeParent {}
        AttributeChild.__ctors__ = true; AttributeChild.__props__ = [];
        const derivedAttrs = Object.assign(Object.create(AttributeChild.prototype), { text: 'value' });
        call('inheritedAttributes', () => destruct(derivedAttrs));
        check(Object.hasOwn(AttributeParent, '__attrs__') && Object.getPrototypeOf(AttributeChild.__attrs__) === AttributeParent.__attrs__ && derivedAttrs.text === '', 'attribute inheritance creation');
        const classTest = descriptor(globalThis.cc.Class, '_isCCClass'), alternate = make('CustomClassTest', { value: 7 });
        alternate.constructor.__ctors__ = true; alternate.constructor.__props__ = ['value']; alternate.constructor.__attrs__ = { value: null };
        try {
            define(globalThis.cc.Class, '_isCCClass', { configurable: true, writable: true, value(ctor) { check(this === globalThis.cc.Class && ctor === alternate.constructor, 'actual class test'); order.push('class'); return false; } });
            call('actualClassTest', () => destruct(alternate)); check(alternate.value === 7 && order.join() === 'class', 'class test override'); order.length = 0;
        } finally { define(globalThis.cc.Class, '_isCCClass', classTest); }
        const classes = globalThis.cc.Class;
        const oldInheritance = descriptor(classes, 'getInheritanceChain'), oldAttr = descriptor(classes, 'Attr');
        const overridden = make('OverriddenInheritance'), overriddenCtor = overridden.constructor;
        overriddenCtor.__ctors__ = true; overriddenCtor.__props__ = ['payload'];
        try {
            define(classes, 'getInheritanceChain', { ...oldInheritance, value(ctor) {
                check(this === classes && ctor === overriddenCtor, 'actual inheritance receiver and arguments');
                order.push('inheritance');
                return [{ __attrs__: { payload: null } }];
            } });
            call('actualInheritance', () => destruct(overridden));
            check(overridden.payload === null && order.join() === 'inheritance', 'inheritance override'); order.length = 0;
            const failure = make('OverriddenGetAttrs'), ctor = failure.constructor;
            ctor.__ctors__ = true; ctor.__props__ = [];
            const attrAPI = { getClassAttrs(value) {
                check(this === attrAPI && value === ctor, 'actual getClassAttrs receiver and arguments');
                throw sentinel;
            } };
            define(classes, 'Attr', { ...oldAttr, value: attrAPI });
            check(attempt('actualGetAttrsFailure', () => destruct(failure)).error === sentinel &&
                !Object.hasOwn(ctor, '__destruct__'), 'attribute error leaves no cache');
        } finally {
            define(classes, 'getInheritanceChain', oldInheritance);
            define(classes, 'Attr', oldAttr);
        }
        if (native) {
            const oldNode = descriptor(cc.Node, Symbol.hasInstance);
            const matched = make('CustomCleanupInstance', { _id: 'retained', payload: {} });
            try {
                define(cc.Node, Symbol.hasInstance, { configurable: true, get() {
                    order.push('get');
                    return function (target) {
                        check(this === cc.Node && target === matched, 'instance predicate receiver and argument');
                        order.push('match');
                        return large;
                    };
                } });
                call('actualCleanupInstance', () => destruct(matched));
                check(matched._id === 'retained' && matched.payload === null && order.join() === 'get,match', 'instance override');
                order.length = 0;
                define(cc.Node, Symbol.hasInstance, { configurable: true, value: 7 });
                const invalid = make('InvalidCleanupInstance');
                const error = attempt('invalidCleanupInstance', () => destruct(invalid)).error;
                check(error instanceof TypeError && !Object.hasOwn(invalid.constructor, '__destruct__'), 'invalid matcher leaves no cache');
            } finally {
                if (oldNode) define(cc.Node, Symbol.hasInstance, oldNode); else delete cc.Node[Symbol.hasInstance];
            }
        }
        const inherited = make('InheritedEnumeration', { own: {} }); inherited.constructor.prototype.inherited = {};
        define(inherited, 'shadow', { value: {}, enumerable: false, writable: true }); inherited.constructor.prototype.shadow = {};
        call('enumeration', () => destruct(inherited)); check(inherited.own === null && !Object.hasOwn(inherited, 'inherited') && inherited.shadow !== null, 'own filter and shadow');
        const ownOverride = make('OwnOverride', { own: {} }); ownOverride.constructor.prototype.extra = {};
        ownOverride.hasOwnProperty = function (name) { return name === 'extra' || Object.prototype.hasOwnProperty.call(this, name); };
        call('actualOwnFilter', () => destruct(ownOverride)); check(ownOverride.own === null && Object.hasOwn(ownOverride, 'extra') && ownOverride.extra === null, 'actual own filter');
        const emptyProtoCtor = function NullPrototype() {}, emptyProto = Object.assign(Object.create(null), { constructor: emptyProtoCtor, value: {} });
        emptyProto.hasOwnProperty = function (name) { return Object.prototype.hasOwnProperty.call(this, name); };
        call('nullPrototype', () => destruct(emptyProto)); check(emptyProto.value === null && emptyProto.constructor === null, 'null prototype cleanup');
        const deletion = make('DeletedEnumeration', { first: {}, second: {} });
        define(deletion, 'first', { enumerable: true, configurable: true, get() { delete this.second; return {}; }, set() {} });
        call('deletedKey', () => destruct(deletion)); check(!Object.hasOwn(deletion, 'second'), 'deleted key skipped');
        const inheritedAfterDelete = make('InheritedAfterDelete', { first: {}, second: {} });
        inheritedAfterDelete.constructor.prototype.second = {};
        inheritedAfterDelete.hasOwnProperty = function (name) {
            return name === 'second' || Reflect.apply(Object.prototype.hasOwnProperty, this, [name]);
        };
        define(inheritedAfterDelete, 'first', { enumerable: true, configurable: true,
            get() { delete this.second; return {}; }, set() {},
        });
        call('deletedKeyExposesAncestor', () => destruct(inheritedAfterDelete));
        check(Object.hasOwn(inheritedAfterDelete, 'second') && inheritedAfterDelete.second === null, 'deleted key does not shadow its ancestor');
        const distinctKeys = make('DistinctUTF16Fields', { ['\uD800']: 'one', ['\uFFFD']: {} });
        call('distinctUTF16Keys', () => destruct(distinctKeys));
        check(distinctKeys['\uD800'] === '' && distinctKeys['\uFFFD'] === null, 'enumeration keeps both raw UTF-16 keys');
        const protoName = make('ProtoRule', { text: 'value' }); define(protoName, '__proto__', { enumerable: true, writable: true, value: {} });
        call('protoKey', () => destruct(protoName)); check(protoName.text === '' && protoName.__proto__ !== null, 'rule object proto setter semantics');
        const base = {}, proxyTarget = make('ProxyFields', { value: {} }); Object.setPrototypeOf(proxyTarget.constructor.prototype, base);
        const proxy = new Proxy(proxyTarget, {
            ownKeys(target) { order.push('keys'); return Reflect.ownKeys(target); },
            getOwnPropertyDescriptor(target, key) { if (key === 'value') order.push('descriptor'); return Reflect.getOwnPropertyDescriptor(target, key); },
            get(target, key, receiver) { if (key === 'value') order.push('get'); return Reflect.get(target, key, receiver); },
            set(target, key, value, receiver) { if (key === 'value') order.push('set'); return Reflect.set(target, key, value, receiver); },
        });
        call('proxyFields', () => destruct(proxy)); check(proxy.value === null, 'proxy fields'); cases.proxyOrder = order.splice(0);
        class Probe extends cc.Component { constructor() { super(); this.text = 'value'; this.payload = {}; } }
        cc._decorator.ccclass('NativeComponentFieldsProbe')(Probe);
        const host = new cc.Node('Field owner'); host.active = false; const component = host.addComponent(Probe), id = component.uuid;
        call('componentDestroy', () => component._destroyImmediate()); check(component.text === '' && component.payload === null && component.uuid === id && !cc.isValid(component), 'real component cleanup');
        host._destroyImmediate(); driver.action = driver.result = null;
        let weak;
        (() => { const value = make('CleanupCycle', { payload: {} }); destruct(value); weak = new WeakRef(value); })();
        for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
        const collected = !weak.deref(); check(collected, 'cleanup object collection');
        if (override) check(state.reads > 0, 'actual field getter');
        cases.fields = cases.attributes = cases.errors = true;
        const idRun = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, override, cases, collected, observations, getterNotProbed: !state.probed }), marker + '.' + idRun + '.json'); console.log('COMPONENT_FIELDS ' + JSON.stringify({ id: idRun }));
        if (restart && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
