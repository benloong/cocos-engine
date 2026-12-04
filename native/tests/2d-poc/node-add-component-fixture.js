function observeNodeAddComponent() {
    for (const name of ['_dispatchComponentAddition', '_dispatchActiveSetter']) {
        if (name in jsb.Node || name in jsb.Node.prototype) {
            throw Error(`NODE_ADD_COMPONENT_FAILED internal callback ${name} is exposed before SDK initialization`);
        }
    }
    const setup = jsb.Node._installNativeShell;
    if (setup?.length !== 5) return;
    const wrapped = function (...args) {
        if (args[1]?.nodeViews?.addition) globalThis.__nodeAdditionDiagnostics = args[1].nodeViews.addition;
        return Reflect.apply(setup, this, args);
    };
    Object.defineProperty(wrapped, 'length', { value: setup.length });
    jsb.Node._installNativeShell = wrapped;
}

function installNodeAddComponentFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Native addComponent'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('NODE_ADD_COMPONENT_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const native = mode === 'ON', observations = [], results = [], trace = [], nodes = [];
        const marker = jsb.fileUtils.getWritablePath() + 'node-add-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const check = (value, message) => { if (!value) throw Error(message); }, raw = Symbol('user add error'); director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const value = attempt(name, action); if (value.threw) throw value.error; return value.value; };
        const node = name => { const value = new cc.Node(name); value.active = false; nodes.push(value); return value; };
        const sample = name => { results.push({ name, trace: trace.splice(0) }); };
        class User extends cc.Component {
            constructor() { super(); trace.push('construct'); }
            onLoad() { trace.push('load'); }
            onEnable() { trace.push('enable'); }
        }
        cc._decorator.ccclass('NativeAddUser')(User);
        class Dependency extends cc.Component { constructor() { super(); trace.push('dependency'); } }
        cc._decorator.ccclass('NativeAddDependency')(Dependency);
        const host = node('inactive');
        host.on(cc.Node.EventType.COMPONENT_ADDED, component => {
            check(component.node === host && host.getComponents(cc.Component).includes(component), 'notification observes mounted identity'); trace.push('added');
        });
        trace.length = 0;
        const first = call('registered', () => host.addComponent(User));
        check(first instanceof User && trace.join() === 'construct,added', 'inactive construction, mount and notification'); sample('registered');
        call('registered-name', () => host.addComponent('NativeAddUser')); sample('registered-name');
        const rawName = 'NativeAdd\uD800', replacementName = 'NativeAdd\uFFFD';
        class RawName extends cc.Component {}
        class ReplacementName extends cc.Component {}
        cc._decorator.ccclass(rawName)(RawName);
        cc._decorator.ccclass(replacementName)(ReplacementName);
        check(call('registered-raw-name', () => host.addComponent(rawName)) instanceof RawName, 'raw class registry key');
        check(call('registered-replacement-name', () => host.addComponent(replacementName)) instanceof ReplacementName, 'distinct replacement character key');
        class Anonymous extends cc.Component {}
        const anonymous = call('anonymous', () => host.addComponent(Anonymous));
        check(anonymous.node === host && host.getComponent(Anonymous) === anonymous, 'anonymous query'); sample('anonymous');
        class Derived extends User {}
        cc._decorator.ccclass('NativeAddDerived')(Derived); trace.length = 0;
        call('derived', () => host.addComponent(Derived)); sample('derived');
        class Required extends User {}
        Required._requireComponent = Dependency;
        cc._decorator.ccclass('NativeAddRequired')(Required); trace.length = 0;
        const required = node('required');
        call('required-single', () => required.addComponent(Required));
        check(required.getComponents(Dependency).length === 1 && trace.join() === 'dependency,construct', 'dependency before requested construction'); sample('required-single');
        call('required-existing', () => required.addComponent(Required));
        check(required.getComponents(Dependency).length === 1 && trace.join() === 'construct', 'existing requirement reused'); sample('required-existing');
        class Many extends User {}
        Many._requireComponent = [Dependency, , Dependency, cc.UITransform];
        cc._decorator.ccclass('NativeAddMany')(Many); trace.length = 0;
        const many = node('many');
        call('required-array', () => many.addComponent(Many));
        check(many.getComponents(Dependency).length === 1 && many.getComponent(cc.UITransform), 'sparse and duplicate requirements'); sample('required-array');
        let saved;
        const requested = [Dependency];
        requested.forEach = function (callback) { trace.push('forEach'); saved = callback; callback(Dependency); };
        class Custom extends User {}
        Custom._requireComponent = requested;
        cc._decorator.ccclass('NativeAddCustom')(Custom); trace.length = 0;
        const custom = node('custom');
        call('required-override', () => custom.addComponent(Custom)); sample('required-override');
        call('retained-required-callback', () => saved(cc.UITransform));
        check(custom.getComponent(cc.UITransform), 'retained requirement callback remains valid'); sample('retained-required-callback');
        const wide = 1n << 198n;
        const previousGet = Object.getOwnPropertyDescriptor(custom, 'getComponent');
        try {
            Object.defineProperty(custom, 'getComponent', {
                configurable: true,
                value(type) { check(this === custom && arguments.length === 1 && type === wide, 'retained callback preserves raw argument'); return true; },
            });
            call('retained-raw-requirement', () => saved(wide));
        } finally {
            if (previousGet) Object.defineProperty(custom, 'getComponent', previousGet);
            else Reflect.deleteProperty(custom, 'getComponent');
            saved = null;
        }
        class Failed extends cc.Component { constructor() { super(); throw raw; } }
        cc._decorator.ccclass('NativeAddFailed')(Failed);
        check(attempt('constructor-error', () => host.addComponent(Failed)).error === raw && !host.getComponent(Failed), 'original constructor failure before mount'); sample('constructor-error');
        class BadRequirement extends User {}
        Object.defineProperty(BadRequirement, '_requireComponent', { configurable: true, get() { throw raw; } });
        check(attempt('requirement-getter-error', () => host.addComponent(BadRequirement)).error === raw, 'original requirement getter failure'); sample('requirement-getter-error');
        class Partial extends User {}
        Partial._requireComponent = [Dependency, Failed];
        const partial = node('partial');
        check(attempt('partial-requirements', () => partial.addComponent(Partial)).error === raw && partial.getComponent(Dependency) && !partial.getComponent(Partial), 'successful earlier dependencies survive failure'); sample('partial-requirements');
        const active = node('active'); active.active = true; director.getScene().addChild(active);
        let reentered = false;
        active.on(cc.Node.EventType.COMPONENT_ADDED, component => {
            trace.push(component instanceof Dependency ? 'dependency-added' : 'user-added');
            if (component instanceof User && !reentered) { reentered = true; active.addComponent(Dependency); }
        });
        trace.length = 0;
        call('active-and-reentrant', () => active.addComponent(User));
        check(trace.join() === 'construct,user-added,dependency,dependency-added,load,enable', 'notification, reentry then load/enable'); sample('active-and-reentrant');
        if (native) {
            const activeDescriptor = Object.getOwnPropertyDescriptor(cc.Node.prototype, 'active');
            const activeSetter = activeDescriptor.set;
            check(activeDescriptor.configurable && activeDescriptor.enumerable && activeDescriptor.get === cc.Node.prototype.isActive &&
                activeSetter.name === 'set' && activeSetter.length === 1, 'Node.active accessor shape');
            const activeReceiver = { get setActive() {
                check(this === activeReceiver, 'active method getter receiver');
                trace.push('lookup');
                return function (enabled) {
                    check(this === activeReceiver && arguments.length === 1, 'active method call receiver and arity');
                    trace.push(enabled);
                    return raw;
                };
            } };
            const nativeBoolean = globalThis.Boolean;
            try {
                globalThis.Boolean = () => { throw raw; };
                call('node-active-raw-coercion', () => {
                    for (const value of [undefined, null, 0, -0, NaN, 0n, '', raw, wide, { valueOf() { throw raw; } }]) {
                        check(Reflect.apply(activeSetter, activeReceiver, [value, 'ignored']) === undefined, 'active setter discards method result');
                    }
                    check(Reflect.apply(activeSetter, activeReceiver, []) === undefined, 'active setter default input');
                });
                check(trace.filter(value => value === 'lookup').length === 11 &&
                    JSON.stringify(trace.filter(value => value !== 'lookup')) === JSON.stringify([false, false, false, false, false, false, false, true, true, true, false]),
                'Node.active uses ECMAScript ToBoolean without calling the global Boolean');
                sample('node-active-raw-coercion');
            } finally {
                globalThis.Boolean = nativeBoolean;
            }
            const primitiveMethod = Object.getOwnPropertyDescriptor(Symbol.prototype, 'setActive');
            try {
                Object.defineProperty(Symbol.prototype, 'setActive', { configurable: true, get() {
                    'use strict';
                    check(this === raw, 'active primitive getter receiver');
                    trace.push('primitive lookup');
                    return function (enabled) {
                        'use strict';
                        check(this === raw && !enabled && arguments.length === 1, 'active primitive call receiver and arity');
                        trace.push('primitive call');
                    };
                } });
                call('node-active-primitive-receiver', () => Reflect.apply(activeSetter, raw, [0n]));
                check(trace.join() === 'primitive lookup,primitive call', 'Node.active preserves a borrowed Symbol receiver');
                sample('node-active-primitive-receiver');
            } finally {
                if (primitiveMethod) Object.defineProperty(Symbol.prototype, 'setActive', primitiveMethod);
                else delete Symbol.prototype.setActive;
            }
            check(attempt('node-active-method-getter-error', () => Reflect.apply(activeSetter, { get setActive() { throw raw; } }, [true])).error === raw,
                'Node.active propagates the original method getter error');
            for (const [name, receiver, message] of [
                ['node-active-null-receiver', null, "Cannot read properties of null (reading 'setActive')"],
                ['node-active-undefined-receiver', undefined, "Cannot read properties of undefined (reading 'setActive')"],
                ['node-active-invalid-method', { setActive: raw }, 'this.setActive is not a function'],
            ]) {
                const rejected = attempt(name, () => Reflect.apply(activeSetter, receiver, [true]));
                check(rejected.error instanceof TypeError && rejected.error.message === message, name);
                results.push({ name, error: rejected.error.message });
            }
            const actualNode = node('node active method replacement');
            Object.defineProperty(actualNode, 'setActive', { configurable: true, get() {
                check(this === actualNode, 'Node override lookup receiver');
                trace.push('node lookup');
                return function (enabled) {
                    check(this === actualNode && enabled === true && arguments.length === 1, 'Node override call receiver');
                    trace.push('node override');
                };
            } });
            call('node-active-replaced-native-method', () => { actualNode.active = true; });
            check(!actualNode.active && trace.join() === 'node lookup,node override', 'Node.active uses the live override');
            delete actualNode.setActive;
            call('node-active-original-native-method', () => { actualNode.active = true; });
            check(actualNode.active, 'Node.active uses the original method after removing the override');
            sample('node-active-replaced-native-method');
            const setActive = cc.Node.prototype.setActive;
            const activeScene = new cc.Scene('direct setActive');
            nodes.push(activeScene);
            call('node-set-active-direct', () => {
                for (const receiver of [actualNode, activeScene]) {
                    check(setActive.call(receiver, false) === undefined && !receiver.active, 'direct setActive deactivates');
                    check(setActive.call(receiver, true) === undefined && receiver.active, 'direct setActive activates');
                }
            });
            sample('node-set-active-direct');
            const activationHost = node('activation hook');
            activationHost.active = true;
            director.getScene().addChild(activationHost);
            class ActivationHook extends cc.Component {
                onLoad() { trace.push('load'); throw raw; }
                onEnable() { trace.push('unexpected enable'); }
            }
            check(attempt('activation-hook-error', () => activationHost.addComponent(ActivationHook)).error === raw &&
                trace.join() === 'load', 'direct activation retains the hook error and stops before enable');
            sample('activation-hook-error');
            const errorDescriptor = Object.getOwnPropertyDescriptor(Object.prototype, 'error');
            const replacement = Symbol('activation error setter');
            try {
                Object.defineProperty(Object.prototype, 'error', { configurable: true, set(error) {
                    check(error === raw, 'activation error setter gets the original error');
                    trace.push('error setter');
                    throw replacement;
                } });
                check(attempt('activation-hook-error-setter', () => activationHost.addComponent(ActivationHook)).error === replacement &&
                    trace.join() === 'load,error setter', 'activation error setter runs before propagation');
                sample('activation-hook-error-setter');
                Object.defineProperty(Object.prototype, 'error', { configurable: true, get() { return undefined; }, set: undefined });
                const readonly = attempt('activation-hook-error-readonly', () => activationHost.addComponent(ActivationHook));
                check(readonly.error instanceof TypeError && readonly.error.message.includes('which has only a getter') &&
                    trace.join() === 'load', 'activation preserves a strict error assignment failure');
                results.push({ name: 'activation-hook-error-readonly', error: readonly.error.message });
                sample('activation-hook-error-readonly');
            } finally {
                if (errorDescriptor) Object.defineProperty(Object.prototype, 'error', errorDescriptor);
                else delete Object.prototype.error;
            }
            const overwrite = member => { member.onLoad = null; };
            activationHost.on(cc.Node.EventType.COMPONENT_ADDED, overwrite);
            try {
                const changed = attempt('activation-hook-replaced', () => activationHost.addComponent(ActivationHook));
                check(changed.error instanceof TypeError && changed.error.message === 'receiver.onLoad is not a function' && !trace.length,
                    'activation uses the value installed by the mount notification');
                sample('activation-hook-replaced');
            } finally {
                activationHost.off(cc.Node.EventType.COMPONENT_ADDED, overwrite);
            }
            class BatchHook extends cc.Component {
                __preload() { trace.push('preload'); throw raw; }
                onLoad() { trace.push('load'); throw raw; }
                onEnable() { trace.push('enable'); }
            }
            const batchHost = node('batch hooks');
            director.getScene().addChild(batchHost);
            batchHost.addComponent(BatchHook);
            const reportActivation = cc.cclegacy._throw;
            try {
                cc.cclegacy._throw = function (error) {
                    check(this === cc.cclegacy && error === raw, 'batch reports the original hook error');
                    trace.push('reported');
                };
                call('activation-hook-batch-report', () => { batchHost.active = true; });
                check(trace.join() === 'preload,reported,load,reported,enable', 'batch reports each failure before continuing');
                sample('activation-hook-batch-report');
                const failedBatch = node('failed batch reporter');
                director.getScene().addChild(failedBatch);
                failedBatch.addComponent(BatchHook);
                cc.cclegacy._throw = function (error) {
                    check(this === cc.cclegacy && error === raw, 'failing reporter sees the original hook error');
                    trace.push('reporter throws');
                    throw replacement;
                };
                check(attempt('activation-hook-reporter-error', () => { failedBatch.active = true; }).error === replacement &&
                    trace.join() === 'preload,reporter throws', 'throwing reporter stops the batch with its own error');
                sample('activation-hook-reporter-error');
            } finally {
                cc.cclegacy._throw = reportActivation;
            }
            class DestroyHook extends cc.Component {
                onDestroy() { throw Error('the live internal hook must be selected'); }
            }
            const destroyable = activationHost.addComponent(DestroyHook);
            let destroyFails = true;
            Object.defineProperty(destroyable, 'internalOnDestroy', { configurable: true, get() {
                trace.push('destroy lookup');
                return function () {
                    check(this === destroyable && arguments.length === 0, 'destroy hook receiver and arity');
                    trace.push('destroy');
                    if (destroyFails) throw raw;
                };
            } });
            check(attempt('activation-hook-destroy-error', () => destroyable._destroyImmediate()).error === raw &&
                trace.join() === 'destroy lookup,destroy lookup,destroy', 'destroy selects the method after the optional check and propagates failure');
            sample('activation-hook-destroy-error');
            destroyFails = false;
            call('activation-hook-destroy-retry', () => destroyable._destroyImmediate());
            check(trace.join() === 'destroy lookup,destroy lookup,destroy', 'destroy retry uses the live method');
            sample('activation-hook-destroy-retry');
            const frameHost = node('frame hook query');
            frameHost.active = true;
            director.getScene().addChild(frameHost);
            class FrameGetter extends cc.Component {
                get internalStart() { trace.push('start getter'); return undefined; }
                get internalUpdate() { trace.push('update getter'); return undefined; }
                get internalLateUpdate() { trace.push('lateUpdate getter'); return undefined; }
            }
            call('frame-hook-custom-getters', () => frameHost.addComponent(FrameGetter));
            check(trace.join() === 'start getter,update getter,lateUpdate getter', 'custom frame getters run once in order');
            sample('frame-hook-custom-getters');
            class FrameGetterError extends cc.Component {
                get internalStart() { trace.push('failing start getter'); throw raw; }
                get internalUpdate() { throw Error('query should stop'); }
            }
            const report = cc.cclegacy._throw;
            try {
                cc.cclegacy._throw = function (error) {
                    check(this === cc.cclegacy && error === raw, 'frame getter retains the original error');
                    trace.push('reported');
                };
                call('frame-hook-getter-error', () => frameHost.addComponent(FrameGetterError));
                check(trace.join() === 'failing start getter,reported', 'frame query stops and reports the failure once');
                sample('frame-hook-getter-error');
            } finally {
                cc.cclegacy._throw = report;
            }
        }
        const builtin = node('builtin');
        call('builtin-transform', () => builtin.addComponent(cc.UITransform));
        call('builtin-sprite', () => builtin.addComponent(cc.Sprite));
        const canvas = call('builtin-canvas', () => builtin.addComponent(cc.Canvas));
        check(canvas.node === builtin && builtin.getComponent(cc.RenderRoot2D), 'Canvas render root dependency'); sample('builtins');
        if (native) {
            const restoreHost = node('restore callback');
            const prototype = cc.Sprite.prototype, name = '_restoreNativeProperties';
            const savedRestore = Object.getOwnPropertyDescriptor(prototype, name);
            const restore = function () { throw Error('restoration must use the selected .call'); };
            Object.defineProperty(restore, 'call', { configurable: true, get () {
                check(this === restore, 'restore .call getter receiver');
                trace.push('restore-call');
                return function (component) {
                    check(this === restore && arguments.length === 1 && component instanceof cc.Sprite,
                        'restore invoker receives the new component');
                    trace.push('restore-invoke');
                    throw raw;
                };
            } });
            try {
                Object.defineProperty(prototype, name, { configurable: true, get () {
                    check(this === prototype, 'restore declaration lookup receiver');
                    trace.push('restore-read');
                    return restore;
                } });
                check(attempt('restore-invoker-error', () => restoreHost.addComponent(cc.Sprite)).error === raw &&
                    !restoreHost.getComponent(cc.Sprite), 'restoration failure precedes attachment');
                check(trace.join() === 'restore-read,restore-call,restore-invoke', 'restoration invokes selected method in order');
                sample('restore-invoker-error');
            } finally {
                if (savedRestore) Object.defineProperty(prototype, name, savedRestore);
                else Reflect.deleteProperty(prototype, name);
            }
            check(call('restore-invoker-retry', () => restoreHost.addComponent(cc.Sprite)).node === restoreHost, 'node can retry restored mount');
        }
        for (const [name, value] of [['nil', null], ['undefined', undefined], ['zero', 0], ['zero-bigint', 0n],
            ['wide-bigint', wide], ['symbol', raw], ['not-constructor', {}], ['unrelated', class {}], ['empty-name', ''], ['unknown-name', 'MissingNativeAddClass']]) {
            const previousJoin = Array.prototype.join;
            if (name === 'unknown-name') {
                Array.prototype.join = function (...args) {
                    if (this.length === 1 && this[0] === value) return { [Symbol.toPrimitive](hint) { trace.push(hint); return 'user argument'; } };
                    return previousJoin.apply(this, args);
                };
            }
            let outcome;
            try { outcome = attempt(name, () => host.addComponent(value)); } finally { Array.prototype.join = previousJoin; }
            check(outcome.error instanceof TypeError, name + ' rejected'); results.push({ name, error: outcome.error.message });
            if (name === 'zero-bigint') check(outcome.error.message === results.find(entry => entry.name === 'zero').error, 'falsy BigInt diagnostic');
            if (name === 'not-constructor') {
                check(results.find(entry => entry.name === 'wide-bigint').error === outcome.error.message &&
                    results.find(entry => entry.name === 'symbol').error === outcome.error.message, 'truthy raw values receive non-constructor diagnostic');
            }
            if (name === 'unknown-name') { check(trace.join() === 'string', 'release error argument uses string coercion'); sample('error-argument'); }
        }
        const badPrototype = new Proxy(User, { get(target, name, receiver) { if (name === 'prototype') throw raw; return Reflect.get(target, name, receiver); } });
        check(attempt('prototype-error', () => host.addComponent(badPrototype)).error === raw, 'original prototype getter error'); sample('prototype-error');
        class Wrong extends cc.Component { constructor() { super(); return {}; } }
        const wrong = attempt('wrong-return', () => host.addComponent(Wrong));
        check(wrong.error instanceof TypeError && wrong.error.message === 'Component constructor returned a different type', 'wrong returned type rejected'); sample('wrong-return');
        const previous = globalThis.TypeError;
        const wrongResult = {};
        const errorFactory = new Proxy(previous, {
            construct(_target, args, newTarget) {
                trace.push(['construct', args[0], args.length, newTarget === errorFactory]);
                return wrongResult;
            },
        });
        const beforeWrong = host.getComponents(cc.Component);
        const errorProperty = Object.getOwnPropertyDescriptor(globalThis, 'TypeError');
        try {
            globalThis.TypeError = errorFactory;
            check(attempt('wrong-return-error-constructor', () => host.addComponent(Wrong)).error === wrongResult, 'wrong return throws the constructed object');
            check(JSON.stringify(trace) === JSON.stringify([['construct', 'Component constructor returned a different type', 1, true]]),
                'wrong return constructs the current TypeError with one argument');
            sample('wrong-return-error-constructor');
            Object.defineProperty(globalThis, 'TypeError', { configurable: true, get() { trace.push('factory lookup'); throw raw; } });
            check(attempt('wrong-return-error-lookup', () => host.addComponent(Wrong)).error === raw && trace.join() === 'factory lookup',
                'wrong return propagates the original TypeError lookup failure');
            sample('wrong-return-error-lookup');
        } finally {
            Object.defineProperty(globalThis, 'TypeError', errorProperty);
        }
        const afterWrong = host.getComponents(cc.Component);
        check(afterWrong.length === beforeWrong.length && afterWrong.every((item, index) => item === beforeWrong[index]),
            'wrong return leaves the mounted components unchanged');
        globalThis.TypeError = function () { trace.push(new.target ? 'construct-error' : 'call-error'); return raw; };
        let factory;
        try { factory = attempt('error-factory', () => host.addComponent(null)); } finally { globalThis.TypeError = previous; }
        check(factory.error === raw && trace.join() === 'call-error', 'error factory call and original returned exception'); sample('error-factory');
        const diagnostics = globalThis.__nodeAdditionDiagnostics;
        if (native && diagnostics) {
            const { version, debug, debugInfos, errorID } = diagnostics;
            const missing = 'Missing\u0000Component';
            const legacy = cc.cclegacy;
            const { peek } = legacy._RF;
            const { formatStr } = legacy.js;
            try {
                diagnostics.version = { [Symbol.toPrimitive](hint) { trace.push(hint); return 'Version\u0000Id'; } };
                const release = attempt('diagnostic-raw-release-string', () => host.addComponent(missing));
                check(release.error.message.includes('/Version\u0000Id/EngineErrorMap.md#3807') && release.error.message.endsWith(missing) &&
                    trace.join() === 'string', 'release diagnostic preserves the full version and name');
                results.push({ name: 'diagnostic-raw-release-string', error: release.error.message });
                sample('diagnostic-raw-release-string');
                diagnostics.version = { [Symbol.toPrimitive]() { throw raw; } };
                check(attempt('diagnostic-release-coercion-error', () => host.addComponent(missing)).error === raw,
                    'version coercion throws the original script value');
                diagnostics.version = version;

                diagnostics.debug = true;
                diagnostics.debugInfos = { 3807: 'Unknown %s in scene', 3804: '' };
                const formatted = attempt('diagnostic-debug-format', () => host.addComponent(missing));
                check(formatted.error.message === `Unknown ${missing} in scene`, 'debug placeholder retains the raw name');
                results.push({ name: 'diagnostic-debug-format', error: formatted.error.message });
                const noMessage = attempt('diagnostic-debug-unknown-id', () => host.addComponent(null));
                check(noMessage.error.message === 'unknown id', 'debug empty text falls back to unknown id');
                diagnostics.debugInfos[3807] = { [Symbol.toPrimitive](hint) { trace.push(hint); return 'Unregistered'; } };
                const appended = attempt('diagnostic-debug-append', () => host.addComponent(missing));
                check(appended.error.message === `Unregistered ${missing}` && trace.join() === 'string,default',
                    'debug fallback tests string form before appending with JavaScript addition');
                results.push({ name: 'diagnostic-debug-append', error: appended.error.message });
                sample('diagnostic-debug-append');

                for (const value of [null, wide, raw]) {
                    diagnostics.debugInfos[3807] = { [Symbol.toPrimitive](hint) {
                        trace.push(hint);
                        return hint === 'string' ? 'Unregistered' : value;
                    } };
                    const coercion = attempt('diagnostic-debug-append-' + typeof value, () => host.addComponent(missing));
                    if (typeof value === 'symbol') {
                        check(coercion.error instanceof TypeError && /Symbol/.test(coercion.error.message), 'addition rejects a Symbol');
                    } else {
                        check(coercion.error.message === `${value} ${missing}`, 'addition preserves the primitive text');
                    }
                    check(trace.join() === 'string,default', 'addition retains the two different coercion hints');
                    results.push({ name: 'diagnostic-debug-append-' + typeof value, error: coercion.error.message });
                    sample('diagnostic-debug-append-' + typeof value);
                }

                legacy._RF.peek = function () { check(this === legacy._RF, 'RF receiver'); trace.push('peek'); return true; };
                diagnostics.errorID = function (code, name) {
                    'use strict';
                    check(this === undefined && code === 3808 && name === missing, 'RF diagnostic arguments');
                    trace.push('warn');
                };
                diagnostics.debugInfos[3807] = 'Raw message';
                const formatter = function () { throw Error('must use the replacement apply'); };
                formatter.apply = function (receiver, args) {
                    check(this === formatter && receiver === null && args[0] === 'Raw message' && args[1] === missing, 'formatter apply and raw arguments');
                    trace.push('format');
                    return wide;
                };
                legacy.js.formatStr = formatter;
                globalThis.TypeError = function (message) {
                    check(message === wide && !new.target, 'diagnostic factory sees the raw formatter result');
                    trace.push('factory');
                    return raw;
                };
                const custom = attempt('diagnostic-debug-replaced-formatter', () => host.addComponent(missing));
                check(custom.error === raw && trace.join() === 'peek,warn,format,factory', 'warning precedes formatting and the original error is thrown');
                sample('diagnostic-debug-replaced-formatter');
            } finally {
                globalThis.TypeError = previous;
                legacy._RF.peek = peek;
                legacy.js.formatStr = formatStr;
                Object.assign(diagnostics, { version, debug, debugInfos, errorID });
            }

            const { editor, editorAPI, editorNotInPreview } = diagnostics;
            let editorNode = node('editor component');
            class EditorUser extends cc.Component {
                constructor() { super(); trace.push('construct'); }
                resetInEditor() { trace.push('reset'); }
            }
            EditorUser._disallowMultiple = true;
            const checkMultiple = function (type) {
                check(this === editorNode && type === EditorUser && !this.getComponent(type), 'Editor multiple-component check before construction');
                trace.push('multiple');
            };
            editorNode._checkMultipleComp = checkMultiple;
            editorNode.on(cc.Node.EventType.COMPONENT_ADDED, component => {
                check(component.node === editorNode && editorNode.getComponent(EditorUser) === component, 'Editor event observes mounted component');
                trace.push('event');
            });
            let failRegistration = false;
            const editorNodeAPI = { getNode(id) {
                check(this === editorNodeAPI && id === editorNode._id, 'Editor Node registration receiver and ID');
                trace.push('getNode');
                return editorNode;
            } };
            const editorComponentAPI = { add(id, component) {
                check(this === editorComponentAPI && id === component._id && component.node === editorNode, 'Editor registration sees the mounted component');
                trace.push('add');
                if (failRegistration) throw raw;
            } };
            try {
                diagnostics.editor = true;
                diagnostics.editorNotInPreview = true;
                diagnostics.editorAPI = { Node: editorNodeAPI, Component: editorComponentAPI };
                const savedError = globalThis.Error;
                try {
                    globalThis.Error = function (message) {
                        check(!new.target && message === 'isDestroying', 'Editor destruction calls the Error factory');
                        trace.push('error');
                        return raw;
                    };
                    const destroying = { get _objFlags() {
                        trace.push('flags');
                        return { [Symbol.toPrimitive](hint) { trace.push(hint); return 1 << 7; } };
                    } };
                    const failure = attempt('editor-destroying-node', () => Reflect.apply(editorNode.addComponent, destroying, [EditorUser]));
                    check(failure.error === raw && trace.join() === 'flags,number,error', 'Editor rejects destruction before resolving the component');
                    sample('editor-destroying-node');
                } finally {
                    globalThis.Error = savedError;
                }
                const bigintFlags = attempt('editor-bigint-flags', () => Reflect.apply(editorNode.addComponent, { _objFlags: wide }, [EditorUser]));
                check(bigintFlags.error instanceof TypeError && trace.length === 0, 'Editor flag coercion rejects BigInt');
                results.push({ name: 'editor-bigint-flags', error: bigintFlags.error.message });

                const editorInstance = call('editor-mount-order', () => editorNode.addComponent(EditorUser));
                check(editorInstance.node === editorNode && trace.join() === 'multiple,construct,getNode,add,event,reset', 'Editor registration and event order');
                sample('editor-mount-order');
                editorNode = node('editor registration failure');
                editorNode._checkMultipleComp = checkMultiple;
                editorNode.on(cc.Node.EventType.COMPONENT_ADDED, () => trace.push('event'));
                failRegistration = true;
                const registration = attempt('editor-registration-error', () => editorNode.addComponent(EditorUser));
                check(registration.error === raw && editorNode.getComponent(EditorUser)?.node === editorNode && trace.join() === 'multiple,construct,getNode,add',
                    'Editor registration failure keeps the mounted component and stops later notification');
                sample('editor-registration-error');
            } finally {
                Object.assign(diagnostics, { editor, editorAPI, editorNotInPreview });
            }
        }
        check(host.getComponent(User) === first, 'source identities survive errors');
        driver.action = driver.result = null;
        for (const item of nodes.reverse()) item._destroyImmediate();
        director.resume();
        const { value, writable, enumerable, configurable } = Object.getOwnPropertyDescriptor(cc.Node.prototype, 'addComponent');
        const surface = {
            constructor: Object.getOwnPropertyNames(jsb.Node).sort(),
            prototype: Object.getOwnPropertyNames(cc.Node.prototype).sort(),
            addComponent: { name: value.name, length: value.length, writable, enumerable, configurable },
        };
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'sample-2.json' : 'sample-1.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ native, restarted, observations, results, surface }), sampleFile);
        console.log('NODE_ADD_COMPONENT ' + JSON.stringify({ sampleFile }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
