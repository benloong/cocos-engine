function installPoolLifecycleFixture(cc, mode) {
    const manager = globalThis.__poolLifecycleManager;
    delete globalThis.__poolLifecycleManager;
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load;
        director.runSceneImmediate(new cc.Scene('Pool lifecycle'), unloaded, launched);
        setTimeout(() => run().catch(fail), 250);
        return true;
    };
    function fail(error) { console.error('POOL_LIFECYCLE_FAILED ' + error.stack); cc.game.end(); }
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const equal = (a, b, message) => check(JSON.stringify(a) === JSON.stringify(b), message + ': ' + JSON.stringify(a));
        const observations = [], results = [], driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const native = Function.prototype.toString.call(cc.Pool.prototype.destroy).includes('[native code]');
        check(native === (mode === 'ON'), 'native pool lifecycle selection');
        const seen = [];
        const pool = new cc.Pool(() => ({ id: seen.length }), 3, function strictDestructor(value) { 'use strict'; check(this === undefined && arguments.length === 1, 'unbound destructor receiver/arity'); seen.push(value); });
        check(call('destroy-basic', () => pool.destroy()) === undefined, 'destroy result');
        check(seen.length === 3 && pool._freePool.length === 0 && pool._nextAvail === -1 && pool._poolHandle === -1 && !manager._pools.includes(pool), 'clear and unregister');
        call('destroy-repeat', () => pool.destroy()); check(seen.length === 3, 'idempotent empty destroy');
        results.push({ basic: seen.length });

        const order = [], data = [{ id: 0 }, { id: 1 }, { id: 2 }]; let endpoint = 2;
        const borrowed = { _poolHandle: -1, _dtor(value) { order.push('d' + value.id); endpoint = 0; },
            get _freePool() { order.push('storage'); return data; },
            get _nextAvail() { order.push('end'); return endpoint; },
            set _nextAvail(value) { check(data.length === 0 && value === -1, 'storage cleared before endpoint'); order.push('clear'); endpoint = value; } };
        call('destroy-live-endpoint', () => cc.Pool.prototype.destroy.call(borrowed));
        equal(order, ['end', 'storage', 'd0', 'end', 'storage', 'clear'], 'live endpoint and storage read order');
        results.push({ liveEndpoint: order.slice() });

        const raw = Symbol('pool destroy failure'), failure = new cc.Pool(() => ({}), 2, function failingDestructor() { throw raw; });
        const failed = attempt('destroy-raw-failure', () => failure.destroy());
        check(failed.threw && failed.error === raw && failure._nextAvail === 1 && failure._freePool.length === 2 && failure._poolHandle !== -1, 'raw exception stops before clearing/unregister');
        failure._dtor = null; call('destroy-retry', () => failure.destroy());
        results.push({ rawIdentity: true });

        const base = Object.getPrototypeOf(cc.Pool.prototype), original = Object.getOwnPropertyDescriptor(base, 'destroy'), custom = [];
        try {
            Object.defineProperty(base, 'destroy', { ...original, value: function customBaseDestroy() { custom.push(this); } });
            const fake = { _freePool: [1], _nextAvail: 0, _dtor: null };
            call('destroy-super-override', () => cc.Pool.prototype.destroy.call(fake));
            check(custom.length === 1 && custom[0] === fake && fake._freePool.length === 0 && fake._nextAvail === -1, 'actual super method and receiver');
        } finally { Object.defineProperty(base, 'destroy', original); }
        results.push({ superOverride: true });

        const managerProto = Object.getPrototypeOf(manager), events = [], entry = { _poolHandle: -1 };
        const fakeManager = { _pools: [] };
        call('borrow-add', () => managerProto.addContainer.call(fakeManager, entry));
        call('borrow-add-repeat', () => managerProto.addContainer.call(fakeManager, entry));
        check(fakeManager._pools.length === 1 && entry._poolHandle === 0, 'borrowed manager add');
        call('borrow-remove', () => managerProto.removeContainer.call(fakeManager, entry));
        check(fakeManager._pools.length === 0 && entry._poolHandle === -1, 'borrowed manager remove');
        const a = { _poolHandle: 0 }, b = { _poolHandle: 1 }, list = [a, b];
        const dynamicManager = { get _pools() { events.push('list'); return list; } };
        call('remove-live-list', () => managerProto.removeContainer.call(dynamicManager, a));
        equal(events, ['list', 'list', 'list'], 'manager list reread order');
        check(list.length === 1 && list[0] === b && b._poolHandle === 0 && a._poolHandle === -1, 'fast removal and handles');
        results.push({ managerReads: events.length });

        driver.action = driver.result = null;
        const marker = jsb.fileUtils.getWritablePath() + 'pool-lifecycle-restarted', restarted = jsb.fileUtils.isFileExist(marker), id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, native, behavior: true, observations, results }), marker + '.' + id + '.json');
        console.log('POOL_LIFECYCLE ' + JSON.stringify({ id }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
