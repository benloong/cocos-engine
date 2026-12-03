function installScriptComponentConstructorFixture(cc, mode, legacyConstructor = false) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Script constructor'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('SCRIPT_COMPONENT_CONSTRUCTOR_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const native = mode === 'ON', observations = [], results = [], objects = [], nodes = [], trace = [];
        const check = (value, message) => { if (!value) throw Error(message); };
        if (legacyConstructor) check(globalThis.__scriptConstructorOperationsRemoved, 'legacy constructor metadata');
        const marker = jsb.fileUtils.getWritablePath() + 'script-constructor-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const raw = Symbol('user constructor error'); director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const outcome = attempt(name, action); if (outcome.threw) throw outcome.error; return outcome.value; };
        const remember = value => { objects.push(value); return value; };
        const base = remember(call('base', () => new cc.Component()));
        check(base.constructor === cc.Component && base.node === null && base.enabled && base._objFlags === 0, 'base native identity and state');
        check(cc.Component === cc.cclegacy.Component && cc.js.getClassByName('cc.Component') === cc.Component
            && cc.js.getClassById('cc.Component') === cc.Component, 'one public constructor and registration');
        const publicConstructor = Object.getOwnPropertyDescriptor(cc.Component.prototype, 'constructor');
        check(publicConstructor.value === cc.Component && publicConstructor.configurable && publicConstructor.writable
            && !publicConstructor.enumerable, 'public constructor descriptor');
        results.push({ name: 'base' });
        class User extends cc.Component {
            constructor() { super(); trace.push('user'); this.value = 17; this.peer = null; }
        }
        cc._decorator.property()(User.prototype, 'value'); cc._decorator.property(cc.Node)(User.prototype, 'peer');
        cc._decorator.ccclass('NativeScriptConstructorUser')(User);
        trace.length = 0;
        const user = remember(call('registered', () => new User()));
        check(trace.join() === 'user' && user instanceof User && user instanceof cc.Component && user.value === 17, 'registered user executes once'); trace.length = 0;
        class Derived extends User { constructor() { super(); trace.push('derived'); this.extra = 23; } }
        cc._decorator.ccclass('NativeScriptConstructorDerived')(Derived);
        trace.length = 0;
        const derived = remember(call('derived', () => new Derived()));
        check(trace.join() === 'user,derived' && derived.extra === 23 && derived instanceof User, 'derived user order'); trace.length = 0;
        class Anonymous extends cc.Component {}
        const anonymous = remember(call('anonymous', () => new Anonymous()));
        const another = remember(call('anonymous-again', () => new Anonymous()));
        check(anonymous instanceof Anonymous && anonymous.uuid !== another.uuid, 'anonymous identities');
        class Alternative extends cc.Component { constructor() { super(); throw raw; } }
        cc._decorator.ccclass('NativeScriptConstructorAlternative')(Alternative);
        const alternative = remember(call('new-target', () => Reflect.construct(cc.Component, [], Alternative)));
        check(alternative.constructor === Alternative && alternative instanceof Alternative && alternative.node === null, 'actual newTarget without invoking its body');
        class IdTrap extends cc.Component { set _id(_value) { throw raw; } get _id() { return 'inherited'; } }
        const trapped = remember(call('id-setter', () => new IdTrap()));
        const id = Object.getOwnPropertyDescriptor(trapped, '_id');
        check(id && typeof id.value === 'string' && id.value !== 'inherited' && id.writable && id.enumerable && id.configurable, 'native id shadows inherited setter');
        let orderReads = 0;
        class Ordered extends cc.Component {}
        cc._decorator.ccclass('NativeScriptConstructorOrdered')(Ordered);
        Object.defineProperty(Ordered, '_executionOrder', { configurable: true, get() { ++orderReads; return -17; } });
        remember(call('execution-order', () => new Ordered()));
        check(orderReads === 1, 'execution order evaluated once');
        const badTarget = new Proxy(function () {}, { get(target, name, receiver) { if (name === 'prototype') throw raw; return Reflect.get(target, name, receiver); } });
        check(attempt('prototype-error', () => Reflect.construct(cc.Component, [], badTarget)).error === raw, 'original prototype error');
        Object.defineProperty(Ordered, '_executionOrder', { configurable: true, get() { throw raw; } });
        check(attempt('order-error', () => new Ordered()).error === raw, 'original order error');
        const failed = [];
        class Failed extends cc.Component { constructor() { super(); failed.push(new WeakRef(this)); throw raw; } }
        cc._decorator.ccclass('NativeScriptConstructorFailure')(Failed);
        check(attempt('constructor-error', () => new Failed()).error === raw, 'original user constructor error');
        const recovered = remember(call('recovery', () => new User()));
        check(recovered.node === null && recovered.uuid !== user.uuid, 'recovery and fresh native identity');
        if (native) {
            const wide = (1n << 217n) + 11n;
            const previous = Object.getPrototypeOf(cc.Component);
            const marker = {};
            function Replacement() {
                check(new.target === Alternative, 'replacement receives the original newTarget');
                return marker;
            }
            try {
                Object.setPrototypeOf(cc.Component, Replacement);
                check(call('replacement-super', () => Reflect.construct(cc.Component, [wide, raw], Alternative)) === marker,
                    'replacement constructor result and newTarget');
            } finally {
                Object.setPrototypeOf(cc.Component, previous);
            }

            class RawId extends cc.Component {}
            Object.defineProperty(RawId.prototype, '__cid__', { configurable: true, get() { return raw; } });
            Object.defineProperty(RawId, '_executionOrder', { configurable: true, get() { return wide; } });
            const node = jsb.Node, previousFactory = Object.getOwnPropertyDescriptor(node, '_createScriptComponent');
            try {
                Object.defineProperty(node, '_createScriptComponent', { ...previousFactory, value(id, order) {
                    check(this === node && arguments.length === 2 && id === raw && order === wide, 'allocation sees raw ID and execution order');
                    throw raw;
                } });
                check(attempt('raw-allocation-error', () => new RawId()).error === raw, 'allocation failure preserves raw error');
            } finally {
                Object.defineProperty(node, '_createScriptComponent', previousFactory);
            }
        }
        const host = new cc.Node('constructor host'); host.active = false; nodes.push(host);
        const mounted = call('mounted', () => host.addComponent(User));
        check(mounted.node === host && host.getComponent(User) === mounted && host.getComponents(User).length === 1, 'single actual identity in native array');
        call('default-fields', () => {
            for (const object of objects) {
                check(object.node === null && object._enabled === true && object.__prefab === null && object._sceneGetter === null && object._name === '', 'default component fields');
                if (native) check(jsb.Node._componentBindingInfo(object).id === object.uuid, 'native UUID authority');
            }
        });
        const noNew = attempt('no-new', () => cc.Component()).error;
        check(noNew instanceof TypeError && noNew.message === "Class constructor Component cannot be invoked without 'new'", 'class requires new');
        if (legacyConstructor) {
            class Excluded extends cc.Component {}
            const excluded = globalThis.__scriptConstructorExcluded;
            let coerced = 0;
            Object.defineProperty(Excluded, 'name', { configurable: true, value: {
                [Symbol.toPrimitive](hint) { check(hint === 'default', 'excluded name conversion hint'); ++coerced; return 'Excluded'; },
            } });
            excluded.add(Excluded);
            const errorType = Object.getOwnPropertyDescriptor(globalThis, 'TypeError');
            try {
                const error = attempt('excluded-error', () => new Excluded()).error;
                check(error instanceof TypeError && error.message === 'Excluded is excluded from the native frame runtime',
                    'excluded class error');
                Object.defineProperty(globalThis, 'TypeError', { ...errorType, value: function ReplacementError(message) {
                    check(new.target === ReplacementError && message === error.message, 'dynamic TypeError target and message');
                    throw raw;
                } });
                check(attempt('excluded-replacement-type-error', () => new Excluded()).error === raw && coerced === 2,
                    'excluded constructor preserves the replacement exception');
            } finally {
                Object.defineProperty(globalThis, 'TypeError', errorType);
                excluded.delete(Excluded);
            }
        }
        const control = new WeakRef({});
        driver.action = driver.result = null;
        for (let i = 0; i < 5; ++i) { await new Promise(resolve => setTimeout(resolve, 0)); jsb.garbageCollect(); }
        check(!control.deref() && failed.every(value => !value.deref()), 'failed constructor wrapper released');
        for (const object of objects) object._destroyImmediate();
        for (const node of nodes) node._destroyImmediate();
        results.push({ name: 'constructors', operations: observations.length, failedCollected: failed.length });
        director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'sample-2.json' : 'sample-1.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ native, restarted, observations, results }), sampleFile);
        console.log('SCRIPT_COMPONENT_CONSTRUCTOR ' + JSON.stringify({ sampleFile }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
