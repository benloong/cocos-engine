function installPoolShrinkFixture(cc, mode) {
    const diagnostics = globalThis.__poolShrinkDiagnostics, manager = globalThis.__poolShrinkManager;
    delete globalThis.__poolShrinkDiagnostics; delete globalThis.__poolShrinkManager;
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Pool shrink and destructor'), unloaded, launched);
        setTimeout(() => run().catch(fail), 250); return true;
    };
    function fail(error) { console.error('POOL_SHRINK_FAILED ' + (error?.stack || String(error))); cc.game.end(); }
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const equal = (value, expected, message) => check(JSON.stringify(value) === JSON.stringify(expected), message + ': ' + JSON.stringify(value));
        const observations = [], results = [], driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const proto = cc.Pool.prototype, shrink = proto.tryShrink, destroy = proto.destroy;
        const native = Function.prototype.toString.call(shrink).includes('[native code]'); check(native === (mode === 'ON'), 'selected public shrink');
        const managerNative = Function.prototype.toString.call(manager.update).includes('[native code]') && Function.prototype.toString.call(manager.tryShrink).includes('[native code]');
        check(managerNative === (mode === 'ON'), 'selected maintenance adapters');
        const pools = [], warnDescriptor = Object.getOwnPropertyDescriptor(diagnostics, 'ccWarn');
        try {
            {
                let pool; const seen = [];
                pool = new cc.Pool(() => ({}), 2, function shrinkDestructor(value) { check(this === pool && arguments.length === 1, 'shrink destructor receiver/arity'); seen.push(value); }); pools.push(pool);
                pool.freeArray([0, 1, 2, 3, 4, 5]);
                call('shrink-half', () => pool.tryShrink()); equal(seen, [2, 3, 4, 5], 'half shrink range'); check(pool._nextAvail === 3 && pool._freePool.length === 4, 'half endpoint');
                call('shrink-half-again', () => pool.tryShrink()); check(seen.length === 6 && pool._freePool.length === 2, 'second half');
                call('shrink-at-threshold', () => pool.tryShrink()); check(seen.length === 6, 'threshold no-op'); results.push({ half: seen.slice(), end: pool._nextAvail }); pool._dtor = null;
            }
            for (const threshold of [3, 1, '3']) {
                const trace = []; let next = 4, reads = 0, dtorReads = 0;
                const fake = { _freePool: [0, 1, 2, 3, 4], get _nextAvail() { trace.push('index'); return next; }, set _nextAvail(value) { trace.push('write:' + value); next = value; },
                    get _shrinkThreshold() { trace.push('threshold'); ++reads; return threshold; },
                    get _dtor() { trace.push('dtor'); ++dtorReads; return function dynamicDestructor(value) { check(this === fake, 'borrowed destructor receiver'); trace.push('destroy:' + value); }; } };
                call('shrink-live-threshold-' + typeof threshold + '-' + threshold, () => shrink.call(fake));
                check(reads === (threshold === 1 ? 2 : 3) && dtorReads === (threshold === 1 ? 3 : 2), 'live threshold/destructor reads');
                check(next === (threshold === 1 ? 2 : 3), 'rounding count'); results.push({ threshold: String(threshold), trace, end: next, storage: fake._freePool.slice() });
            }
            {
                const trace = [], fake = { _nextAvail: 7, _shrinkThreshold: 2, _freePool: [0, 1, 2, 3, 4, 5, 6, 7], _dtor(value) { trace.push(value); this._nextAvail = 4; } };
                call('shrink-endpoint-mutation', () => shrink.call(fake));
                equal(trace, [4], 'live endpoint stops loop'); check(fake._nextAvail === 0 && fake._freePool.length === 1, 'subtract count from changed endpoint'); results.push({ endpoint: trace, end: fake._nextAvail });
            }
            {
                const raw = Symbol('shrink destructor'), fake = { _nextAvail: 5, _shrinkThreshold: 2, _freePool: [0, 1, 2, 3, 4, 5], _dtor() { throw raw; } };
                const result = attempt('shrink-raw-destructor', () => shrink.call(fake));
                check(result.threw && result.error === raw && fake._nextAvail === 5 && fake._freePool.length === 6, 'raw destructor failure preserves range');
                fake._dtor = null; call('shrink-retry', () => shrink.call(fake)); check(fake._nextAvail === 2 && fake._freePool.length === 3, 'retry'); results.push({ rawShrink: true });
            }
            {
                const descriptor = Object.getOwnPropertyDescriptor(Math, 'floor'), trace = [], raw = Symbol('custom floor');
                const fake = { _nextAvail: 4, _shrinkThreshold: 3, _freePool: [0, 1, 2, 3, 4], _dtor: null };
                try {
                    Object.defineProperty(Math, 'floor', { configurable: true, get() { trace.push('floor-get'); return function customFloor(value) { check(this === Math && value === 1.5, 'actual floor receiver/argument'); trace.push('floor-call'); return 2; }; } });
                    call('shrink-custom-floor', () => shrink.call(fake)); check(fake._nextAvail === 2, 'actual custom floor result');
                    fake._nextAvail = 4; fake._freePool.length = 5;
                    Object.defineProperty(Math, 'floor', { configurable: true, get() { throw raw; } });
                    const result = attempt('shrink-floor-getter-failure', () => shrink.call(fake)); check(result.threw && result.error === raw && fake._nextAvail === 4, 'raw floor getter failure');
                } finally { Object.defineProperty(Math, 'floor', descriptor); }
                equal(trace, ['floor-get', 'floor-call'], 'floor getter/call order'); results.push(trace);
            }
            for (const [profile, fake] of [
                ['bigint', { _nextAvail: 2n, _shrinkThreshold: 1, _freePool: [], _dtor: null }],
                ['symbol', { _nextAvail: Symbol(), _shrinkThreshold: 1, _freePool: [], _dtor: null }],
                ['bad-destructor', { _nextAvail: 3, _shrinkThreshold: 1, _freePool: [0, 1, 2, 3], _dtor: 17 }],
            ]) {
                const result = attempt('shrink-invalid-' + profile, () => shrink.call(fake)); check(result.threw && result.error instanceof TypeError, 'shrink TypeError:' + profile); results.push({ typeError: profile });
            }
            {
                const saved = { pools: manager._pools, elapsed: manager._lastShrinkPassed, interval: manager.shrinkTimeSpan }; let pool;
                const trace = [];
                try {
                    manager._pools = []; manager._lastShrinkPassed = 0; manager.shrinkTimeSpan = 5;
                    pool = new cc.Pool(() => 0, 2, function frameDestructor(value) { check(this === pool, 'maintenance receiver'); trace.push(value); });
                    pool.freeArray([1, 2, 3, 4, 5, 6]);
                    if (mode === 'OFF') manager.update(6);
                    else check(runNativeFrameMaintenance(6), 'native maintenance boundary');
                    equal(trace, [3, 4, 5, 6], 'public shrink in actual maintenance'); results.push({ maintenance: trace });
                    const raw = Symbol('maintenance shrink failure');
                    manager._lastShrinkPassed = 0; pool._dtor = function failingFrameDestructor() { throw raw; };
                    const failed = attempt('shrink-maintenance-raw-failure', () => manager.update(6));
                    check(failed.threw && failed.error === raw && pool._nextAvail === 3 && manager._lastShrinkPassed === 6, 'maintenance preserves raw failure and clock');
                    pool._dtor = null;
                    call('shrink-maintenance-retry', () => manager.update(0));
                    check(pool._nextAvail === 1 && manager._lastShrinkPassed === 1, 'maintenance retry completes original interval'); results.push({ maintenanceRawIdentity: true });
                } finally { if (pool) { pool._dtor = null; pool.destroy(); } manager._pools = saved.pools; manager._lastShrinkPassed = saved.elapsed; manager.shrinkTimeSpan = saved.interval; }
            }
            if (mode !== 'OFF') {
                const descriptor = Object.getOwnPropertyDescriptor(jsb.Director, '_frameMaintenance'), trace = [], token = Symbol('raw maintenance argument/result');
                const elapsed = manager._lastShrinkPassed, interval = manager.shrinkTimeSpan;
                manager._lastShrinkPassed = 0; manager.shrinkTimeSpan = 1000;
                try {
                    Object.defineProperty(jsb.Director, '_frameMaintenance', { configurable: true, get() { trace.push('get'); return function customMaintenance(operation, value) {
                        check(this === jsb.Director, 'actual FFI receiver'); trace.push('call:' + operation + ':' + arguments.length);
                        if (operation === 1) throw token;
                        check(value === token, 'raw FFI argument'); return token;
                    }; } });
                    check(runNativeFrameMaintenance(0), 'default frame fast path'); equal(trace, [], 'default frame does not reenter the FFI adapter');
                    check(call('maintenance-user-ffi', () => manager.update.call({}, token)) === undefined, 'raw argument, ignored FFI result and lexical manager');
                    const result = attempt('maintenance-user-ffi-failure', () => manager.tryShrink()); check(result.threw && result.error === token, 'raw FFI exception');
                } finally { Object.defineProperty(jsb.Director, '_frameMaintenance', descriptor); manager._lastShrinkPassed = elapsed; manager.shrinkTimeSpan = interval; }
                equal(trace, ['get', 'call:0:2', 'get', 'call:1:1'], 'actual FFI getter/call order'); results.push(trace);
            }
            const messages = []; let trace = [], failWarning = false;
            const raw = Symbol('explicit destructor failure');
            diagnostics.ccWarn = function warningBackend(message) { 'use strict'; check(this === undefined && arguments.length === 1, 'warning receiver/arity'); trace.push('warn'); messages.push(message); if (failWarning) throw raw; };
            cc.warnID(14100); const expectedWarning = messages.pop(); trace = [];
            for (const profile of ['success', 'warning-failure', 'destructor-failure', 'noncallable', 'empty-noncallable', 'falsy']) {
                trace = []; messages.length = 0; failWarning = profile === 'warning-failure'; let cachedReads = 0;
                const fake = { _poolHandle: -1, _nextAvail: profile === 'empty-noncallable' ? -1 : 1, _freePool: [0, 1], get _dtor() { ++cachedReads; return null; } };
                const callback = function explicitDestructor(value) { 'use strict'; check(this === undefined && arguments.length === 1, 'explicit destructor remains unbound'); trace.push('destroy:' + value); if (profile === 'destructor-failure') throw raw; };
                const explicit = profile === 'falsy' ? 0 : profile.includes('noncallable') ? 17 : callback;
                const result = attempt('destroy-explicit-' + profile, () => destroy.call(fake, explicit));
                if (['warning-failure', 'destructor-failure', 'noncallable'].includes(profile)) {
                    check(result.threw && (profile === 'noncallable' ? result.error instanceof TypeError : result.error === raw), 'explicit failure identity');
                    check(fake._nextAvail === 1 && fake._freePool.length === 2, 'failed explicit destroy preserves storage');
                } else check(!result.threw && fake._nextAvail === -1 && fake._freePool.length === 0, 'explicit destroy success');
                check(cachedReads === (profile === 'falsy' ? 1 : 0), 'explicit truthy destructor skips cached getter');
                if (profile === 'falsy') check(messages.length === 0, 'falsy overload has no warning'); else equal(messages, [expectedWarning], 'warning text');
                results.push({ profile, trace: trace.slice(), cachedReads });
            }
            const descriptor = Object.getOwnPropertyDescriptor(proto, 'tryShrink'); let reads = 0;
            try {
                Object.defineProperty(proto, 'tryShrink', { configurable: true, get() { ++reads; return function userShrink() { return Reflect.apply(descriptor.value, this, arguments); }; } });
                const pool = new cc.Pool(() => 0, 1); pools.push(pool); check(reads === 0, 'registration does not probe shrink getter');
                call('shrink-user-getter', () => pool.tryShrink()); check(reads === 1, 'actual shrink getter'); results.push({ userGetter: reads });
            } finally { Object.defineProperty(proto, 'tryShrink', descriptor); }
        } finally {
            Object.defineProperty(diagnostics, 'ccWarn', warnDescriptor);
            for (const pool of pools) { pool._dtor = null; pool.destroy(); }
            driver.action = driver.result = null;
        }
        const marker = jsb.fileUtils.getWritablePath() + 'pool-shrink-restarted', restarted = jsb.fileUtils.isFileExist(marker), id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, native, managerNative, behavior: true, observations, results }), marker + '.' + id + '.json');
        console.log('POOL_SHRINK ' + JSON.stringify({ id }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
