function installPoolOperationsFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Pool operations'), unloaded, launched);
        setTimeout(() => run().catch(fail), 250); return true;
    };
    function fail(error) { console.error('POOL_OPERATIONS_FAILED ' + (error?.stack || String(error))); cc.game.end(); }
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const equal = (value, expected, message) => check(JSON.stringify(value) === JSON.stringify(expected), message + ': ' + JSON.stringify(value));
        const observations = [], results = [], driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations[observations.length] = name; driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const proto = cc.Pool.prototype, alloc = proto.alloc, free = proto.free, freeArray = proto.freeArray;
        const native = Function.prototype.toString.call(alloc).includes('[native code]');
        check(native === (mode === 'ON'), 'selected pool operations');
        for (const [name, length] of [['alloc', 0], ['free', 1], ['freeArray', 1]]) {
            const descriptor = Object.getOwnPropertyDescriptor(proto, name);
            check(descriptor.writable && descriptor.configurable && !descriptor.enumerable && descriptor.value.length === length && !Object.hasOwn(descriptor.value, 'prototype'), 'class method descriptor');
        }
        const pools = []; let created = 0, pool;
        pool = new cc.Pool(function fixtureFactory() { 'use strict'; check(this === (created < 2 ? undefined : pool), 'initial/refill factory receiver'); return { id: created++ }; }, 2); pools.push(pool);
        check(call('alloc-initial-last', () => pool.alloc()).id === 1, 'initial LIFO');
        check(call('alloc-initial-first', () => pool.alloc()).id === 0, 'initial LIFO second');
        const refill = call('alloc-refill', () => pool.alloc()); check(refill.id === 3 && created === 4, 'refill batch');
        call('free-one', () => pool.free(refill)); check(call('alloc-freed', () => pool.alloc()) === refill, 'returned identity');
        call('free-array', () => pool.freeArray([{ id: 7 }, { id: 8 }]));
        check(call('alloc-array-last', () => pool.alloc()).id === 8, 'batch return order');
        results.push({ created, free: pool._nextAvail, ids: pool._freePool.map(value => value.id) });
        {
            const trace = [], storage = { get 2() { trace.push('slot'); return 'selected'; } };
            const borrowed = { get _nextAvail() { trace.push('index'); return { valueOf() { trace.push('number'); return 2; } }; },
                set _nextAvail(value) { trace.push('write:' + value); }, get _freePool() { trace.push('storage'); return storage; } };
            check(call('alloc-live-getters', () => alloc.call(borrowed)) === 'selected', 'borrowed alloc');
            equal(trace, ['index', 'number', 'storage', 'index', 'number', 'write:1', 'slot'], 'postfix and property order'); results.push(trace);
        }
        {
            const value = {}, borrowed = { _nextAvail: -1n, _freePool: {} };
            call('free-bigint', () => free.call(borrowed, value)); check(borrowed._nextAvail === 0n && borrowed._freePool[0] === value, 'BigInt prefix increment');
            check(call('alloc-bigint', () => alloc.call(borrowed)) === value && borrowed._nextAvail === -1n, 'BigInt postfix decrement');
            results.push({ bigint: String(borrowed._nextAvail) });
        }
        {
            const first = [], second = ['replacement'], trace = []; let current = first, fake;
            fake = { _nextAvail: -1, _elementsPerBatch: 2, get _freePool() { trace.push('storage'); return current; },
                _ctor() { check(this === fake, 'factory receiver'); trace.push('factory'); current = second; this._elementsPerBatch = 1; return 'created'; } };
            check(call('alloc-factory-storage-mutation', () => alloc.call(fake)) === 'replacement', 'live final storage');
            check(first.length === 2 && first[0] === 'created' && second.length === 1 && fake._nextAvail === -1, 'assignment keeps original target');
            equal(trace, ['storage', 'storage', 'factory', 'storage'], 'factory mutation evaluation'); results.push(trace);
        }
        {
            const value = {}; let calls = 0;
            const fake = { _nextAvail: -1, _elementsPerBatch: 1, _freePool: [], _ctor() { return ++calls === 1 ? alloc.call(this) : value; } };
            check(call('alloc-factory-reentry', () => alloc.call(fake)) === value && calls === 2 && fake._nextAvail === -1, 'reentrant refill'); results.push({ reentry: calls });
        }
        {
            const raw = Symbol('factory failure'), old = ['old0', 'old1']; let count = 0;
            const fake = { _nextAvail: -1, _elementsPerBatch: 2, _freePool: old, _ctor() { if (++count === 2) throw raw; return 'new0'; } };
            const result = attempt('alloc-partial-factory-failure', () => alloc.call(fake));
            check(result.threw && result.error === raw && fake._nextAvail === -1, 'raw factory failure'); equal(old, ['new0', 'old1'], 'partial refill retains later slot');
            fake._ctor = () => 'retry'; check(call('alloc-factory-retry', () => alloc.call(fake)) === 'retry' && fake._nextAvail === 0, 'retry refills complete batch'); results.push({ partialFailure: true });
        }
        {
            const raw = Symbol('index setter'), trace = [], storage = [];
            const fake = { get _freePool() { trace.push('storage'); return storage; }, get _nextAvail() { trace.push('index'); return 0; }, set _nextAvail(value) { trace.push('write:' + value); throw raw; } };
            const result = attempt('free-index-setter-failure', () => free.call(fake, 1));
            check(result.threw && result.error === raw && storage.length === 0, 'failed index setter stops assignment'); equal(trace, ['storage', 'index', 'write:1'], 'free prefix order'); results.push(trace);
        }
        {
            const raw = Symbol('slot failure'), fake = { _nextAvail: 0, _freePool: { get 0() { throw raw; } } };
            const result = attempt('alloc-slot-failure', () => alloc.call(fake));
            check(result.threw && result.error === raw && fake._nextAvail === -1, 'index decremented before slot getter'); results.push({ slotFailure: true });
        }
        {
            const fake = { _nextAvail: 1, _freePool: [1, 2, 3] };
            call('free-array-self-alias', () => freeArray.call(fake, fake._freePool));
            equal(fake._freePool, [1, 2, 1, 2], 'self alias snapshots truncated source'); check(fake._nextAvail === 5, 'live source length after push'); results.push({ aliasEndpoint: fake._nextAvail });
        }
        {
            const original = Object.getOwnPropertyDescriptor(Array.prototype, 'push'), trace = [], item = {}, fake = { _nextAvail: -1, _freePool: [1, 2] };
            const source = { get length() { trace[trace.length] = 'source-length'; fake._nextAvail = 77; return 2; } };
            function customPush() { throw Error('custom apply should handle call'); }
            Object.defineProperty(customPush, 'apply', { get() { trace[trace.length] = 'apply-get'; return function customApply(storage, actual) {
                check(this === customPush && arguments.length === 2 && storage === fake._freePool && actual === source && storage.length === 0, 'actual push.apply receiver/arguments');
                trace[trace.length] = 'apply-call'; storage[0] = item; fake._nextAvail = 4;
            }; } });
            try { Object.defineProperty(Array.prototype, 'push', { ...original, value: customPush }); call('free-array-custom-apply', () => freeArray.call(fake, source)); }
            finally { Object.defineProperty(Array.prototype, 'push', original); }
            equal(trace, ['apply-get', 'apply-call', 'source-length'], 'actual dynamic push.apply');
            check(fake._freePool[0] === item && fake._nextAvail === 6, 'compound assignment retains pre-RHS endpoint'); results.push(trace);
        }
        {
            const raw = Symbol('array source failure'), fake = { _nextAvail: -1, _freePool: [1, 2] }, source = { length: 2, 0: 7, get 1() { throw raw; } };
            const result = attempt('free-array-source-failure', () => freeArray.call(fake, source));
            check(result.threw && result.error === raw && fake._freePool.length === 0 && fake._nextAvail === -1, 'apply arguments fail after trim before push'); results.push({ sourceFailure: true });
        }
        {
            const raw = Symbol('array length failure'), fake = { _nextAvail: -1, _freePool: [] }; let reads = 0;
            const source = { 0: 7, get length() { if (++reads === 2) throw raw; return 1; } };
            const result = attempt('free-array-final-length-failure', () => freeArray.call(fake, source));
            check(result.threw && result.error === raw && reads === 2 && fake._nextAvail === -1, 'length failure retains endpoint'); equal(fake._freePool, [7], 'push happens before final length read'); results.push({ lengthFailure: true });
        }
        for (const [name, action] of [['free-symbol-index', () => free.call({ _nextAvail: Symbol(), _freePool: [] }, 1)], ['free-array-bigint-mix', () => freeArray.call({ _nextAvail: 0n, _freePool: [] }, [])], ['alloc-null-receiver', () => alloc.call(null)]]) {
            const result = attempt(name, action); check(result.threw && result.error instanceof TypeError, name); results.push({ typeError: name });
        }
        {
            const descriptor = Object.getOwnPropertyDescriptor(proto, 'alloc'); let reads = 0, calls = 0;
            try {
                Object.defineProperty(proto, 'alloc', { configurable: true, get() { ++reads; return function userAlloc() { ++calls; return Reflect.apply(descriptor.value, this, arguments); }; } });
                const custom = new cc.Pool(() => 'custom', 1); pools.push(custom);
                check(reads === 0, 'registration does not probe a user method getter');
                check(call('user-alloc-getter', () => custom.alloc()) === 'custom' && reads === 1 && calls === 1, 'actual user method override');
                results.push({ userGetter: reads, userMethod: calls });
            } finally { Object.defineProperty(proto, 'alloc', descriptor); }
        }
        for (const value of pools) value.destroy(); driver.action = driver.result = null;
        const marker = jsb.fileUtils.getWritablePath() + 'pool-operations-restarted', restarted = jsb.fileUtils.isFileExist(marker), id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, native, behavior: true, observations, results }), marker + '.' + id + '.json');
        console.log('POOL_OPERATIONS ' + JSON.stringify({ id }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
