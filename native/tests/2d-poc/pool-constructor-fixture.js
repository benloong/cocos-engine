function installPoolConstructorFixture(cc, mode) {
    const state = globalThis.__poolConstructor;
    delete globalThis.__poolConstructor;
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Pool native constructor'), unloaded, launched);
        setTimeout(() => run().catch(fail), 250); return true;
    };
    function fail(error) { console.error('POOL_CONSTRUCTOR_FAILED ' + (error?.stack || String(error))); cc.game.end(); }
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const equal = (value, expected, message) => check(JSON.stringify(value) === JSON.stringify(expected), message + ': ' + JSON.stringify(value));
        const observations = [], results = [], driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const native = Function.prototype.toString.call(cc.Pool).includes('[native code]'); check(native === (mode === 'ON'), 'selected Pool constructor');
        check(cc.Pool.name === 'Pool' && cc.Pool.length === 4 && Object.getPrototypeOf(cc.Pool) === state.parent, 'constructor name/length/parent');
        const descriptor = Object.getOwnPropertyDescriptor(cc.Pool.prototype, 'constructor');
        check(descriptor.value === cc.Pool && descriptor.writable && descriptor.configurable && !descriptor.enumerable, 'constructor identity/descriptor');
        const manager = state.manager, add = manager.addContainer;
        let registered = [], last, trace = [], throwRegistration = false;
        const raw = Symbol('constructor failure');
        manager.addContainer = function registrationObserver(value) {
            check(this === manager && arguments.length === 1, 'registration receiver/arity');
            trace.push('register'); registered.push(value); last = value;
            check(!Object.hasOwn(value, '_freePool') && !Object.hasOwn(value, '_ctor'), 'registration before Pool fields');
            if (throwRegistration) throw raw;
            return Reflect.apply(add, this, [value]);
        };
        try {
            let made = 0;
            const pool = call('constructor-basic', () => new cc.Pool(function allocator() { 'use strict'; check(this === undefined && arguments.length === 0, 'initial factory is unbound'); return { id: made++ }; }, 2));
            check(pool instanceof cc.Pool && pool.constructor === cc.Pool && pool._freePool.length === 2 && pool._nextAvail === 1, 'basic identity and batch');
            equal(pool._freePool.map(value => value.id), [0, 1], 'initial allocation order'); results.push({ made, batch: pool._elementsPerBatch, threshold: pool._shrinkThreshold });
            for (const [batch, threshold] of [[-2, undefined], [2.5, 2.75], [2, -3], [2, 0], [2, NaN]]) {
                let count = 0;
                const value = call('constructor-bounds-' + batch + '-' + String(threshold), () => new cc.Pool(() => ++count, batch, null, threshold));
                check(count === (batch === 2.5 ? 3 : batch < 1 ? 1 : 2), 'fractional/clamped batch iteration');
                results.push({ batch: value._elementsPerBatch, threshold: value._shrinkThreshold, end: value._nextAvail, count });
            }
            const missing = call('constructor-no-arguments', () => new cc.Pool());
            check(Number.isNaN(missing._elementsPerBatch) && Number.isNaN(missing._nextAvail) && missing._freePool.length === 0, 'missing arguments preserve NaN and no allocation');
            {
                const descriptor = Object.getOwnPropertyDescriptor(Array.prototype, '0'); let reads = 0;
                trace = ['before'];
                try {
                    Object.defineProperty(Array.prototype, '0', { configurable: true, get() { ++reads; throw raw; } });
                    const value = call('constructor-missing-argument-prototype', () => new cc.Pool());
                    check(Number.isNaN(value._nextAvail) && reads === 0, 'missing parameters do not read inherited argument slots');
                } finally { if (descriptor) Object.defineProperty(Array.prototype, '0', descriptor); else delete Array.prototype[0]; }
                results.push({ missingArgumentReads: reads });
            }
            const noNew = attempt('constructor-without-new', () => cc.Pool(() => 0, 1)); check(noNew.threw && noNew.error instanceof TypeError, 'class requires new');
            class UserPool extends cc.Pool { constructor() { super(() => 17, 1); this.marker = 'user'; } }
            const child = call('constructor-user-subclass', () => new UserPool());
            check(child instanceof UserPool && child instanceof cc.Pool && child.constructor === UserPool && child.marker === 'user', 'subclass/newTarget'); results.push({ subclass: true });
            {
                const expected = {}; let prototypes = 0;
                function Target() { throw Error('newTarget body must not execute'); }
                Target.prototype = expected;
                const proxy = new Proxy(Target, { get(target, name, receiver) { if (name === 'prototype') ++prototypes; return Reflect.get(target, name, receiver); } });
                const value = call('constructor-proxy-new-target', () => Reflect.construct(cc.Pool, [() => 1, 1], proxy));
                check(Object.getPrototypeOf(value) === expected && prototypes === 1 && value._freePool[0] === 1, 'actual newTarget prototype once'); results.push({ prototypes });
            }
            {
                trace = []; let count = 0;
                const result = attempt('constructor-partial-factory-failure', () => new cc.Pool(() => { trace.push('factory:' + count); if (++count === 2) throw raw; return 'first'; }, 3));
                check(result.threw && result.error === raw && last._nextAvail === 2 && last._freePool.length === 1 && last._freePool[0] === 'first', 'partial registered pool retains fields');
                equal(trace, ['register', 'factory:0', 'factory:1'], 'registration/failure order'); results.push(trace.slice());
            }
            {
                trace = []; throwRegistration = true;
                const result = attempt('constructor-registration-failure', () => new cc.Pool(() => { throw Error('factory after registration failure'); }, 1));
                throwRegistration = false;
                check(result.threw && result.error === raw && last._poolHandle === -1 && !Object.hasOwn(last, '_freePool'), 'base failure precedes Pool fields'); results.push(trace.slice());
            }
            {
                let conversions = 0;
                const threshold = { valueOf() { ++conversions; return 3; } };
                const value = call('constructor-threshold-conversions', () => new cc.Pool(() => 0, 1, undefined, threshold));
                check(conversions === 3 && value._shrinkThreshold === 3, 'bit maximum preserves repeated coercions'); results.push({ conversions });
                const failThreshold = { valueOf() { throw raw; } };
                const result = attempt('constructor-threshold-failure', () => new cc.Pool(() => 0, 1, undefined, failThreshold));
                check(result.threw && result.error === raw && last._freePool.length === 0 && !Object.hasOwn(last, '_nextAvail'), 'threshold failure partial fields');
            }
            {
                const descriptor = Object.getOwnPropertyDescriptor(Math, 'max');
                try {
                    Object.defineProperty(Math, 'max', { configurable: true, get() { throw raw; } });
                    const result = attempt('constructor-math-getter-failure', () => new cc.Pool(() => 0, 1));
                    check(result.threw && result.error === raw && last._freePool.length === 0 && !Object.hasOwn(last, '_elementsPerBatch'), 'Math getter failure after early fields');
                } finally { Object.defineProperty(Math, 'max', descriptor); }
            }
            {
                trace = []; const second = [];
                call('constructor-storage-mutation', () => new cc.Pool(() => {
                    trace.push('factory'); last._freePool = second; last._elementsPerBatch = 1; return 'first-target';
                }, 2));
                // The active storage is replaced after its push was read.
                check(last._freePool === second && second.length === 0 && last._nextAvail === 1, 'constructor keeps evaluated push target'); results.push({ storageMutation: true });
            }
            {
                const previous = Object.getPrototypeOf(cc.Pool), returned = { fromParent: true }; let calls = 0;
                function CustomParent() { check(arguments.length === 0 && new.target === cc.Pool, 'actual dynamic parent/newTarget'); ++calls; return returned; }
                try {
                    Object.setPrototypeOf(cc.Pool, CustomParent);
                    const value = call('constructor-dynamic-parent', () => new cc.Pool(() => 9, 1));
                    check(value === returned && value._freePool[0] === 9 && !Object.hasOwn(value, '_poolHandle') && calls === 1, 'alternate super object'); results.push({ parentCalls: calls });
                } finally { Object.setPrototypeOf(cc.Pool, previous); }
            }
            {
                trace = []; const values = {};
                function Target() {}
                for (const field of ['_poolHandle', '_freePool', '_ctor', '_dtor', '_elementsPerBatch', '_shrinkThreshold', '_nextAvail']) Object.defineProperty(Target.prototype, field, { configurable: true,
                    get() { trace.push('get:' + field); return values[field]; }, set(value) { trace.push('set:' + field); values[field] = value; } });
                const value = call('constructor-inherited-setters', () => Reflect.construct(cc.Pool, [() => 1, 1], Target));
                check(values._freePool.length === 1 && !Object.hasOwn(value, '_freePool'), 'constructor assignment uses inherited setters'); results.push(trace.slice());
            }
            for (const [name, factory, batch] of [['bad-factory', 17, 1], ['symbol-batch', () => 0, Symbol()]]) {
                const result = attempt('constructor-' + name, () => new cc.Pool(factory, batch)); check(result.threw && result.error instanceof TypeError, 'constructor TypeError:' + name); results.push({ typeError: name });
            }
        } finally {
            manager.addContainer = add;
            for (const value of registered) if (typeof value._poolHandle === 'number' && value._poolHandle >= 0) manager.removeContainer(value);
            registered = []; last = null; driver.action = driver.result = null;
        }
        function makeCycle() {
            let value; const factory = () => ({ owner: value });
            value = new cc.Pool(factory, 1); value._freePool[0].owner = value; value.destroy();
            return [new WeakRef(value), new WeakRef(factory)];
        }
        const weak = makeCycle();
        for (let i = 0; i < 8; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
        const cycleCollected = weak.every(reference => reference.deref() === undefined); check(cycleCollected, 'destroyed Pool/factory cycle is collectible');
        const marker = jsb.fileUtils.getWritablePath() + 'pool-constructor-restarted', restarted = jsb.fileUtils.isFileExist(marker), id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, native, behavior: true, observations, results, cycleCollected }), marker + '.' + id + '.json');
        console.log('POOL_CONSTRUCTOR ' + JSON.stringify({ id }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
