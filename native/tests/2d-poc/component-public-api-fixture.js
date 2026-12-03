function observeLegacyComponentCleanup() {
    const install = jsb.Node._installNativeShell;
    const observe = function (...args) {
        const metadata = args[1];
        if (metadata?.componentCleanup?.operations) {
            const { operations, ...cleanup } = metadata.componentCleanup;
            args[1] = { ...metadata, componentCleanup: cleanup };
            globalThis.__componentCleanupMetadataRemoved = !!operations;
        }
        return Reflect.apply(install, this, args);
    };
    Object.defineProperty(observe, 'length', { value: install.length });
    jsb.Node._installNativeShell = observe;
}

function installComponentPublicAPIFixture(cc, mode, legacyCleanup = false) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Component public API'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('COMPONENT_PUBLIC_API_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const native = mode === 'ON', observations = [], results = [], trace = [], proto = cc.Component.prototype;
        const marker = jsb.fileUtils.getWritablePath() + 'component-api-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const raw = Symbol('component API error'), token = {}, wide = (1n << 218n) + 29n; director.pause();
        const check = (value, message) => { if (!value) throw Error(message); };
        if (legacyCleanup) check(globalThis.__componentCleanupMetadataRemoved, 'forced legacy cleanup metadata');
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const outcome = attempt(name, action); if (outcome.threw) throw outcome.error; return outcome.value; };
        const save = name => results.push({ name, trace: trace.splice(0) });
        class User extends cc.Component {}
        cc._decorator.ccclass('Component.API.User')(User);
        const host = new cc.Node('component host'); host.active = false;
        const user = host.addComponent(User), sprite = host.addComponent(cc.Sprite), child = new cc.Node('child'); child.parent = host;
        const childSprite = child.addComponent(cc.Sprite), detached = new User();
        call('names', () => { check(user.name === 'component host<User>' && sprite.name === 'component host<Sprite>' && detached.name === 'User', 'default native/script names'); }); save('names');
        call('named', () => { user.name = 'explicit'; check(user.name === 'explicit', 'explicit component name'); user.name = ''; }); save('named');
        call('name-invalid-native', () => { user.name = token; check(user.name === 'component host<User>', 'native string field retains previous value for invalid input'); }); save('name-invalid-native');
        const getter = Object.getOwnPropertyDescriptor(proto, 'name').get;
        const setter = Object.getOwnPropertyDescriptor(proto, 'name').set;
        const uuid = Object.getOwnPropertyDescriptor(proto, 'uuid');
        check(getter.name === 'get name' && setter.name === 'set name' &&
            getter.length === 0 && setter.length === 1 && uuid.get.name === 'get uuid' && uuid.set === undefined,
        'name and uuid descriptor shape');
        call('name-borrowed-set', () => { const value = {}; setter.call(value, token); check(value._name === token && getter.call(value) === token, 'borrowed name remains uncoerced'); }); save('name-borrowed-set');
        let nameReads = 0;
        call('name-reread', () => { check(getter.call({ get _name() { ++nameReads; trace.push('name'); return nameReads === 1 ? token : 'second'; } }) === 'second', 'truthy name read twice'); }); save('name-reread');
        const receiver = { _name: '', constructor: User, get node() { trace.push('node'); return { get name() { trace.push('node-name'); return { [Symbol.toPrimitive](hint) { trace.push(hint); return 'coerced'; } }; } }; } };
        call('name-node-order', () => { check(getter.call(receiver) === 'coerced<User>', 'template string conversion'); });
        check(trace.join() === 'node,node,node-name,string', 'node reread and string hint'); save('name-node-order');
        check(attempt('name-error', () => getter.call({ get _name() { throw raw; } })).error === raw, 'original name getter exception'); save('name-error');
        call('uuid-raw', () => {
            check(typeof user.uuid === 'string' && user.uuid === user._id, 'actual uuid');
            check(uuid.get.call({ get _id() { return raw; } }) === raw, 'raw uuid result');
        }); save('uuid-raw');
        const namespaced = function () {};
        const className = {
            lastIndexOf(value) {
                check(this === className && value === '.', 'class delimiter');
                trace.push('lastIndexOf');
                return { [Symbol.toPrimitive](hint) { trace.push(hint); return hint === 'number' ? 0 : '4'; } };
            },
            get slice() {
                trace.push('slice');
                return function (offset) {
                    check(this === className && offset === '41', 'default coercion and raw offset');
                    trace.push('call'); return raw;
                };
            },
        };
        Object.defineProperty(namespaced.prototype, '__classname__', { value: className });
        call('name-raw-offset', () => {
            check(getter.call({ constructor: namespaced }) === raw, 'raw class name result');
        });
        check(trace.join() === 'lastIndexOf,number,slice,default,call', 'offset and slice lookup order'); save('name-raw-offset');
        const offsetClass = function () {};
        let rawOffset = -(1n << 218n);
        const offsetName = {
            lastIndexOf() { return rawOffset; },
            get slice() { trace.push('slice'); return () => { check(false, 'BigInt cannot be added to Number'); }; },
        };
        Object.defineProperty(offsetClass.prototype, '__classname__', { value: offsetName });
        call('name-negative-bigint-offset', () => {
            check(getter.call({ constructor: offsetClass }) === offsetName, 'wide negative index skips slice');
        });
        check(!trace.length, 'negative index skips the slice lookup'); save('name-negative-bigint-offset');
        rawOffset = -rawOffset;
        const offsetError = attempt('name-positive-bigint-offset', () => getter.call({ constructor: offsetClass })).error;
        check(offsetError instanceof TypeError && trace.join() === 'slice', 'positive BigInt reaches addition after slice lookup');
        trace.push(offsetError.message); save('name-positive-bigint-offset');
        call('name-surrogates', () => {
            check(getter.call({ constructor: User, node: { name: '\uD800' } }) === '\uD800<User>', 'name keeps the original UTF-16 code units');
        }); save('name-surrogates');
        const methods = ['addComponent', 'getComponent', 'getComponents', 'getComponentInChildren', 'getComponentsInChildren'];
        for (const name of methods) {
            const method = Object.getOwnPropertyDescriptor(proto, name);
            check(method.value.name === name && method.value.length === 1 && method.writable && method.configurable &&
                !method.enumerable && !Object.hasOwn(method.value, 'prototype'), 'forwarder shape ' + name);
            call(name, () => {
                const value = proto[name].call(user, name === 'addComponent' ? cc.UIOpacity : cc.Sprite, 'ignored');
                if (name === 'addComponent') check(value instanceof cc.UIOpacity && value.node === host, 'added native component');
                else if (name === 'getComponent') check(value === sprite, 'same first component');
                else if (name === 'getComponents') check(value.length === 1 && value[0] === sprite, 'ordered component array');
                else if (name === 'getComponentInChildren') check(value === childSprite, 'depth-first child component');
                else check(value.length === 2 && value[0] === sprite && value[1] === childSprite, 'depth-first components');
            }); save(name);
            let target;
            call(name + '-override', () => {
                target = { get [name]() { trace.push('method'); return function (...args) { trace.push('invoke'); check(this === target && args.length === 1 && args[0] === token, 'actual receiver and one argument'); return token; }; } };
                check(proto[name].call({ get node() { trace.push('node'); return target; } }, token, raw) === token, 'actual override result');
            }); check(trace.join() === 'node,method,invoke', 'forward lookup order'); save(name + '-override');
            check(attempt(name + '-error', () => proto[name].call({ node: { get [name]() { throw raw; } } }, token)).error === raw, 'original method getter exception'); save(name + '-error');
            call(name + '-raw', () => {
                const target = { [name](value) {
                    check(this === target && arguments.length === 1 && value === wide, 'raw argument and receiver');
                    return raw;
                } };
                check(proto[name].call({ node: target }, wide) === raw, 'raw result');
                const empty = { [name](value) { check(arguments.length === 1 && value === undefined, 'missing first argument'); return wide; } };
                check(proto[name].call({ node: empty }) === wide, 'wide result');
            }); save(name + '-raw');
        }
        const oldNode = Object.getOwnPropertyDescriptor(BigInt.prototype, 'node');
        const oldMethod = Object.getOwnPropertyDescriptor(Symbol.prototype, 'getComponent');
        try {
            Object.defineProperty(BigInt.prototype, 'node', { configurable: true, get() {
                'use strict';
                check(this === wide, 'borrowed receiver on node lookup'); trace.push('node'); return raw;
            } });
            Object.defineProperty(Symbol.prototype, 'getComponent', { configurable: true, get() {
                'use strict';
                check(this === raw, 'borrowed receiver on method lookup'); trace.push('lookup');
                return function (arg) {
                    'use strict';
                    check(this === raw && arg === wide && arguments.length === 1, 'borrowed receiver and argument');
                    trace.push('call'); return wide;
                };
            } });
            call('forward-primitive-receivers', () => {
                check(proto.getComponent.call(wide, wide) === wide, 'forward borrowed call preserves raw result');
            });
            check(trace.join() === 'node,lookup,call', 'primitive lookup and call order'); save('forward-primitive-receivers');
        } finally {
            if (oldNode) Object.defineProperty(BigInt.prototype, 'node', oldNode); else delete BigInt.prototype.node;
            if (oldMethod) Object.defineProperty(Symbol.prototype, 'getComponent', oldMethod); else delete Symbol.prototype.getComponent;
        }
        for (const [name, field] of [['internalUpdate', 'update'], ['internalLateUpdate', 'lateUpdate'], ['internalPreload', '__preload'], ['internalOnLoad', 'onLoad'], ['internalStart', 'start'], ['internalOnEnable', 'onEnable'], ['internalOnDisable', 'onDisable'], ['internalOnDestroy', 'onDestroy']]) {
            const read = Object.getOwnPropertyDescriptor(proto, name).get;
            call(name, () => {
                let reads = 0;
                check(read.call({ get [field]() { ++reads; return token; } }) === token && reads === 1, 'actual lifecycle property');
                check(read.call({}) === undefined, 'missing lifecycle property');
                try { read.call({ get [field]() { throw raw; } }); throw Error('missing getter error'); } catch (error) { check(error === raw, 'original lifecycle getter error'); }
            }); save(name);
        }
        const enabled = Object.getOwnPropertyDescriptor(proto, 'enabled');
        check(enabled.get.name === 'get enabled' && enabled.set.name === 'set enabled' &&
            enabled.get.length === 0 && enabled.set.length === 1 && enabled.configurable && !enabled.enumerable,
        'prototype enabled accessor shape');
        const local = { _enabled: true, get node() { trace.push('node'); return { get activeInHierarchy() { trace.push('active'); return false; } }; } };
        call('enabled-same', () => { check(enabled.set.call(local, true) === undefined && enabled.get.call(local), 'same enabled return and state'); }); check(!trace.length, 'same enabled short-circuit'); save('enabled-same');
        call('enabled-local', () => { check(enabled.set.call(local, token) === undefined && local._enabled === token, 'unmounted borrowed setter retains value'); }); check(trace.join() === 'node,active', 'enabled write before active read'); save('enabled-local');
        const scheduler = director._compScheduler, descriptors = Object.getOwnPropertyDescriptors(scheduler);
        Object.defineProperties(scheduler, {
            enableComp: { configurable: true, value(value) { trace.push('enable'); check(value === local, 'enabled target'); return token; } },
            disableComp: { configurable: true, value(value) { trace.push('disable'); check(value === local, 'disabled target'); return token; } },
        });
        Object.defineProperty(local, 'node', { configurable: true, value: { activeInHierarchy: true } });
        try {
            call('enabled-active', () => { check(enabled.set.call(local, false) === undefined && enabled.set.call(local, true) === undefined, 'setter returns undefined'); }); check(trace.join() === 'disable,enable', 'scheduler order'); save('enabled-active');
        } finally {
            for (const name of ['enableComp', 'disableComp']) { if (descriptors[name]) Object.defineProperty(scheduler, name, descriptors[name]); else delete scheduler[name]; }
        }
        call('enabled-raw-equality', () => {
            const wideZero = 1n << 220n;
            const value = { _enabled: 0n, get node() { trace.push('node'); return { activeInHierarchy: false }; } };
            check(enabled.set.call(value, wideZero, raw) === undefined && enabled.get.call(value) === wideZero, 'wide value differs from zero');
            check(enabled.set.call(value, wideZero) === undefined, 'identical wide value');
            value._enabled = -0;
            check(enabled.set.call(value, 0) === undefined && Object.is(value._enabled, -0), 'signed zero compares equal');
            value._enabled = NaN;
            check(enabled.set.call(value, NaN) === undefined && Number.isNaN(value._enabled), 'NaN still writes');
        });
        check(trace.join() === 'node,node', 'strict equality determines writes'); save('enabled-raw-equality');
        const priorEnabled = Object.getOwnPropertyDescriptor(Symbol.prototype, '_enabled');
        const priorNode = Object.getOwnPropertyDescriptor(Symbol.prototype, 'node');
        try {
            Object.defineProperty(Symbol.prototype, '_enabled', { configurable: true,
                get() { 'use strict'; check(this === raw, 'strict borrowed getter'); trace.push('get'); return false; },
                set(value) { 'use strict'; check(this === raw && value === wide, 'strict borrowed setter and value'); trace.push('set'); },
            });
            Object.defineProperty(Symbol.prototype, 'node', { configurable: true, get() {
                'use strict'; check(this === raw, 'strict borrowed node lookup'); trace.push('node'); return { activeInHierarchy: false };
            } });
            call('enabled-primitive', () => {
                check(enabled.get.call(raw) === false && enabled.set.call(raw, wide) === undefined, 'primitive enabled accessor');
            });
            check(trace.join() === 'get,get,set,node', 'borrowed setter before node lookup'); save('enabled-primitive');
        } finally {
            if (priorEnabled) Object.defineProperty(Symbol.prototype, '_enabled', priorEnabled); else delete Symbol.prototype._enabled;
            if (priorNode) Object.defineProperty(Symbol.prototype, 'node', priorNode); else delete Symbol.prototype.node;
        }
        const blocked = { get _enabled() { return false; }, get node() { check(false, 'readonly setter reads node'); } };
        const blockedError = attempt('enabled-readonly', () => enabled.set.call(blocked, true)).error;
        check(blockedError instanceof TypeError && blockedError.message === 'Readonly Node runtime field', 'strict readonly error');
        save('enabled-readonly');
        const flags = Object.getOwnPropertyDescriptor(proto, '_isOnLoadCalled').get;
        call('load-state', () => { check(flags.call({ _objFlags: { [Symbol.toPrimitive](hint) { trace.push(hint); return 0x4001; } } }) === 0x4000, 'load mask and coercion'); }); check(trace.join() === 'number', 'bitwise number hint'); save('load-state');
        const bigintError = attempt('load-state-error', () => flags.call({ _objFlags: 1n })).error;
        check(bigintError instanceof TypeError, 'mixed BigInt bitwise error'); trace.push(bigintError.message); save('load-state-error');
        call('load-state-wrap', () => {
            check(flags.call({ _objFlags: 2 ** 32 + 0x4000 + 0.75 }) === 0x4000 &&
                flags.call({ _objFlags: -0x4000 }) === 0x4000 &&
                flags.call({ _objFlags: Infinity }) === 0, 'ToInt32 wrapping and truncation');
        }); save('load-state-wrap');
        check(attempt('load-state-coercion-error', () => flags.call({ _objFlags: { valueOf() { throw raw; } } })).error === raw,
            'original conversion exception'); save('load-state-coercion-error');
        call('script-asset', () => { check(Object.getOwnPropertyDescriptor(proto, '__scriptAsset').get.call(null) === null, 'script asset placeholder'); }); save('script-asset');
        call('render-scene', () => { check(proto._getRenderScene.call({ node: { scene: { renderScene: token } } }) === token, 'node render scene'); }); save('render-scene');
        let reads = 0;
        const sceneReceiver = { get _sceneGetter() { ++reads; trace.push('scene-getter'); return function () { check(this === sceneReceiver, 'scene getter this'); return token; }; } };
        call('render-scene-override', () => { check(proto._getRenderScene.call(sceneReceiver) === token && reads === 2, 'scene override re-read'); }); save('render-scene-override');
        call('render-scene-raw', () => {
            const receiver = { _sceneGetter() { check(this === receiver && arguments.length === 0, 'render override receiver and arity'); return wide; } };
            check(proto._getRenderScene.call(receiver, raw) === wide, 'render override raw result');
            check(proto._getRenderScene.call({ node: { scene: { renderScene: raw } } }) === raw, 'render scene raw property');
        }); save('render-scene-raw');
        check(attempt('render-scene-error', () => proto._getRenderScene.call({ get _sceneGetter() { throw raw; } })).error === raw, 'original scene getter error'); save('render-scene-error');
        if (native) {
            const request = jsb.Node._requestDestruction;
            const descriptor = Object.getOwnPropertyDescriptor(jsb.Node, '_requestDestruction');
            check(descriptor.value === request && descriptor.writable && descriptor.configurable &&
                request.name === '' && request.length === 0 && request.prototype.constructor === request, 'native destruction entry shape');
            const deferred = new User(), immediate = new User();
            call('request-destruction', () => {
                check(request(deferred, false) === true && request(deferred, false) === false, 'deferred request and duplicate');
                check(cc.isValid(deferred) && !cc.isValid(deferred, true), 'deferred invalidation before flush');
                check(request() === undefined && !cc.isValid(deferred), 'zero-argument flush');
                check(request(immediate, true) === undefined && !cc.isValid(immediate), 'two-argument immediate request');
            }); save('request-destruction');
            const destroy = proto.destroy, destroyNow = proto._destroyImmediate;
            for (const fn of [destroy, destroyNow]) {
                check(fn.name === '' && fn.length === 0 && fn.prototype.constructor === fn, 'component destroy function shape');
            }
            let actual, immediateFlag, returnValue = wide;
            const nodeType = jsb.Node;
            try {
                Object.defineProperty(nodeType, '_requestDestruction', { configurable: true, get() {
                    check(this === nodeType, 'destruction lookup receiver');
                    trace.push('lookup');
                    return function (receiver, immediate) {
                        check(this === nodeType && arguments.length === 2, 'destruction call receiver and arity');
                        trace.push('call');
                        actual = receiver;
                        immediateFlag = immediate;
                        return returnValue;
                    };
                } });
                call('destruction-shell-primitive', () => {
                    check(destroy.call(wide, token) === wide && actual.valueOf() === wide && immediateFlag === false, 'boxed BigInt and wide result');
                    check(destroyNow.call(raw, token) === undefined && actual.valueOf() === raw && immediateFlag === true, 'boxed Symbol and discarded result');
                    returnValue = raw;
                    check(destroy.call(null) === raw && actual === globalThis && !immediateFlag, 'unbound receiver and raw result');
                });
                check(trace.join() === 'lookup,call,lookup,call,lookup,call', 'one lookup per shell call'); save('destruction-shell-primitive');
                call('destruction-shell-construct', () => {
                    function Target() {}
                    returnValue = token;
                    check(Reflect.construct(destroy, [wide], Target) === token && Object.getPrototypeOf(actual) === Target.prototype &&
                        !immediateFlag, 'constructor preserves object result and newTarget');
                    const returned = Reflect.construct(destroyNow, [wide], Target);
                    check(returned === actual && Object.getPrototypeOf(returned) === Target.prototype && immediateFlag, 'immediate constructor discards result');
                    returnValue = raw;
                    check(Reflect.construct(destroy, [], Target) === actual && Object.getPrototypeOf(actual) === Target.prototype,
                        'constructor ignores primitive result');
                });
                check(trace.join() === 'lookup,call,lookup,call,lookup,call', 'constructor forwards once'); save('destruction-shell-construct');
                Object.defineProperty(nodeType, '_requestDestruction', { configurable: true, value() { throw raw; } });
                check(attempt('destruction-shell-error', () => destroy.call(token)).error === raw &&
                    attempt('destruction-shell-immediate-error', () => destroyNow.call(token)).error === raw,
                'both shells preserve the thrown value');
                save('destruction-shell-error');
            } finally {
                Object.defineProperty(nodeType, '_requestDestruction', descriptor);
            }
            const nodeProto = cc.Node.prototype;
            const destroyNode = nodeProto.destroy, destroyNodeNow = nodeProto._destroyImmediate;
            const nodeEntry = nodeProto._destroyNode;
            results.push({ nodeDestroyShape: [destroyNode, destroyNodeNow, nodeEntry].map(fn => ({
                name: fn.name, length: fn.length, hasConstructor: fn.prototype?.constructor === fn,
            })) });
            const deferredNode = new cc.Node('deferred Node request');
            const immediateNode = new cc.Scene('immediate Scene request');
            call('node-destroy-binding', () => {
                check(nodeEntry.call(deferredNode, false) === true && nodeEntry.call(deferredNode, false) === false, 'Node queue and duplicate');
                check(cc.isValid(deferredNode) && !cc.isValid(deferredNode, true), 'Node remains until flush');
                check(request() === undefined && !cc.isValid(deferredNode), 'flush destroys the queued Node');
                check(nodeEntry.call(immediateNode, true) === undefined && !cc.isValid(immediateNode), 'Scene inherits Node immediate request');
            }); save('node-destroy-binding');
            const rawNode = Object.getOwnPropertyDescriptor(BigInt.prototype, '_destroyNode');
            let boxedNode = false;
            const checkNodeReceiver = receiver => boxedNode ? typeof receiver === 'object' && receiver.valueOf() === wide : receiver === wide;
            try {
                Object.defineProperty(BigInt.prototype, '_destroyNode', { configurable: true, get() {
                    'use strict';
                    check(checkNodeReceiver(this), 'node getter receives the expected receiver');
                    trace.push('get');
                    return function (immediate) {
                        'use strict';
                        check(checkNodeReceiver(this) && arguments.length === 1, 'node method receiver and arity');
                        trace.push(immediate ? 'immediate' : 'deferred');
                        return raw;
                    };
                } });
                call('node-destroy-borrowed', () => {
                    check(destroyNode.call(wide, token) === raw && destroyNodeNow.call(wide, token) === undefined,
                        'node destroy returns raw value and immediate discards it');
                });
                check(trace.join() === 'get,deferred,get,immediate', 'single lookup for each node destroy'); save('node-destroy-borrowed');
                boxedNode = true;
                call('node-destroy-constructor-alias', () => {
                    check(destroyNode.prototype.constructor.call(wide) === raw, 'underlying constructor call boxes its receiver');
                    check(destroyNodeNow.prototype.constructor.call(wide) === undefined, 'underlying immediate constructor ignores the result');
                });
                check(trace.join() === 'get,deferred,get,immediate', 'constructor aliases each make a single call');
                save('node-destroy-constructor-alias');
            } finally {
                if (rawNode) Object.defineProperty(BigInt.prototype, '_destroyNode', rawNode); else delete BigInt.prototype._destroyNode;
            }
            call('node-destroy-construct', () => {
                let constructed;
                function Target() {}
                Target.prototype._destroyNode = function (immediate) {
                    check(arguments.length === 1, 'constructed node destroy arity');
                    constructed = this;
                    return immediate ? raw : token;
                };
                check(Reflect.construct(destroyNode, [wide], Target) === token &&
                    Object.getPrototypeOf(constructed) === Target.prototype, 'node constructor honors object result and newTarget');
                check(Reflect.construct(destroyNodeNow, [wide], Target) === constructed &&
                    Object.getPrototypeOf(constructed) === Target.prototype, 'immediate node constructor returns the allocated receiver');
            }); save('node-destroy-construct');
            check(attempt('node-destroy-lookup-error', () => destroyNode.call({ get _destroyNode() { throw wide; } })).error === wide,
                'node destroy preserves the lookup exception'); save('node-destroy-lookup-error');
            const destroyChildren = Object.getOwnPropertyDescriptor(nodeProto, 'destroyAllChildren');
            check(destroyChildren.value.name === 'destroyAllChildren' && destroyChildren.value.length === 0 &&
                !Object.hasOwn(destroyChildren.value, 'prototype'), 'destroyAllChildren function shape');
            const parent = new cc.Node('destroy-all parent');
            const first = new cc.Node('first'), second = new cc.Node('second');
            first.parent = parent;
            second.parent = parent;
            call('node-destroy-children', () => {
                check(parent.destroyAllChildren() === undefined && cc.isValid(parent), 'only children are queued');
                check(cc.isValid(first) && cc.isValid(second) && !cc.isValid(first, true) && !cc.isValid(second, true),
                    'destroyAllChildren queues both children');
                request();
                check(!cc.isValid(first) && !cc.isValid(second) && parent.children.length === 0, 'flush commits child destruction');
            }); save('node-destroy-children');
            parent._destroyImmediate();

            const originalChildren = Object.getOwnPropertyDescriptor(BigInt.prototype, '_children');
            const originalDestroy = Object.getOwnPropertyDescriptor(Symbol.prototype, 'destroy');
            let conversions = 0;
            const list = {
                get length() {
                    trace.push('length');
                    return { [Symbol.toPrimitive](hint) { trace.push(hint); return ++conversions < 3 ? 2.5 : 1.5; } };
                },
                get 0() { trace.push('0'); return raw; },
                1: { destroy() { check(false, 'child replacement should be read live'); } },
                get 2() { check(false, 'current conversion prevents the third visit'); },
            };
            try {
                Object.defineProperty(BigInt.prototype, '_children', { configurable: true, get() {
                    'use strict';
                    check(this === wide, 'destroyAllChildren reads a borrowed raw receiver');
                    trace.push('children');
                    return list;
                } });
                Object.defineProperty(Symbol.prototype, 'destroy', { configurable: true, get() {
                    'use strict';
                    check(this === raw, 'child destroy lookup sees the original Symbol');
                    trace.push('lookup');
                    return function () {
                        'use strict';
                        check(this === raw && arguments.length === 0, 'child destroy receiver and arity');
                        trace.push('destroy');
                        list[1] = { destroy() {
                            check(this === list[1] && arguments.length === 0, 'live replacement child');
                            trace.push('replacement');
                            return wide;
                        } };
                        return raw;
                    };
                } });
                call('node-destroy-children-dynamic', () => {
                    check(destroyChildren.value.call(wide, token) === undefined, 'child destroy return values discarded');
                });
                check(trace.join() === 'children,length,number,0,lookup,destroy,number,replacement,number', 'length and child access order');
                save('node-destroy-children-dynamic');
            } finally {
                if (originalChildren) Object.defineProperty(BigInt.prototype, '_children', originalChildren); else delete BigInt.prototype._children;
                if (originalDestroy) Object.defineProperty(Symbol.prototype, 'destroy', originalDestroy); else delete Symbol.prototype.destroy;
            }
            for (const length of [wide, raw]) {
                const error = attempt('node-destroy-children-length-' + typeof length, () => destroyChildren.value.call({
                    _children: { length, get 0() { check(false, 'invalid length stops before child lookup'); } },
                })).error;
                check(error instanceof TypeError, 'original length conversion rejects ' + typeof length);
                trace.push(error.message); save('node-destroy-children-length-' + typeof length);
            }
            const failing = { _children: {
                length: 3,
                0: { destroy() { trace.push('first'); } },
                1: { get destroy() { trace.push('throw'); throw wide; } },
                get 2() { check(false, 'a child error stops later visits'); },
            } };
            check(attempt('node-destroy-children-stop', () => destroyChildren.value.call(failing)).error === wide &&
                trace.join() === 'first,throw', 'destroyAllChildren preserves the original error and stops');
            save('node-destroy-children-stop');
            if (legacyCleanup) {
                let flags = wide;
                const wrapper = {
                    get _objFlags() { trace.push('flags'); return flags; },
                    get _destroyImmediate() {
                        trace.push('lookup');
                        return function () {
                            check(this === wrapper && arguments.length === 0, 'legacy immediate receiver');
                            trace.push('call');
                        };
                    },
                };
                call('legacy-object-enqueue', () => { request(wrapper, false); }); save('legacy-object-enqueue');
                const flagError = attempt('legacy-object-flags-error', () => request()).error;
                check(flagError instanceof TypeError && trace.join() === 'flags', 'legacy conversion stops before immediate hook');
                trace.push(flagError.message); save('legacy-object-flags-error');
                flags = { [Symbol.toPrimitive](hint) { trace.push(hint); return 2 ** 32; } };
                call('legacy-object-flags-retry', () => request());
                check(trace.join() === 'flags,number,lookup,call', 'legacy conversion and immediate invocation order');
                save('legacy-object-flags-retry');
                const owner = new cc.Node('legacy cleanup owner');
                owner.parent = director.getScene();
                class RetryCleanup extends User {
                    onDisable() { trace.push('disable'); }
                    onDestroy() {
                        trace.push('destroy');
                        if (this.fail) throw wide;
                    }
                }
                const doomed = owner.addComponent(RetryCleanup);
                owner.on(cc.Node.EventType.COMPONENT_REMOVED, value => {
                    check(value === doomed && value.node === owner, 'cleanup notification sees the original owner');
                    trace.push('removed');
                });
                const destruct = doomed._destruct;
                doomed._destruct = function () {
                    check(this === doomed && this.node === owner, 'destruction has the restored owner');
                    trace.push('destruct');
                    return Reflect.apply(destruct, this, []);
                };
                doomed.fail = true;
                const failed = attempt('legacy-cleanup-error', () => doomed._destroyImmediate());
                check(failed.threw && failed.error === wide && cc.isValid(doomed), 'legacy cleanup preserves error and retries');
                check(trace.join() === 'disable,destroy', 'failure precedes removal and field cleanup'); save('legacy-cleanup-error');
                doomed.fail = false;
                call('legacy-cleanup-retry', () => doomed._destroyImmediate());
                check(!cc.isValid(doomed) && trace.join() === 'destroy,removed,destruct', 'retry completes removal and field cleanup');
                save('legacy-cleanup-retry');
                owner._destroyImmediate();
            }
        }
        detached._destroyImmediate(); host._destroyImmediate(); driver.action = driver.result = null; director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'sample-2.json' : 'sample-1.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ native, restarted, observations, results }), sampleFile);
        console.log('COMPONENT_PUBLIC_API ' + JSON.stringify({ sampleFile }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
