function installPrefabViewsFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Prefab accessors'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('PREFAB_VIEWS_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const mark = jsb.fileUtils.getWritablePath() + 'prefab-views-restarted', restarted = jsb.fileUtils.isFileExist(mark);
        const observations = [], results = [], trace = [], failure = Symbol('view failure'), proto = cc.Node.prototype; director.pause();
        const components = Object.getOwnPropertyDescriptor(proto, 'components'), id = Object.getOwnPropertyDescriptor(proto, 'id'), sibling = Object.getOwnPropertyDescriptor(proto, 'siblingIndex');
        const shapes = [components, id, sibling].map(d => [d.configurable, d.enumerable, d.get?.name, d.get?.length, d.set?.name, d.set?.length, d.get && Object.hasOwn(d.get, 'prototype'), d.set && Object.hasOwn(d.set, 'prototype')]);
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const test = (name, action, verify, expected) => {
            trace.length = 0; const result = attempt(name, action), observed = trace.slice();
            if (expected) check(result.threw && (expected === true || result.error === expected), name + ' error'); else { if (result.threw) throw result.error; if (verify) verify(result.value); }
            results.push({ name, error: result.threw ? result.error === failure ? 'symbol' : result.error.name : null, trace: observed }); return result;
        };
        const get = receiver => components.get.call(receiver), source = [{ value: 1 }], owner = { _components: source };
        let first;
        test('first-view', () => get(owner), value => { first = value; check(value !== source && value[0] === source[0] && Object.isFrozen(value), 'frozen copy'); });
        test('same-snapshot-view-identity', () => get(owner), value => check(value === first, 'same view identity'));
        source.push({ value: 2 }); test('cache-keeps-first-copy', () => get(owner), value => check(value === first && value.length === 1, 'view cache keys snapshot identity'));
        owner._components = source.slice(); test('new-snapshot-new-view', () => get(owner), value => check(value !== first && value.length === 2, 'new snapshot has new view'));
        const frozen = get(owner); check(test('readonly-view-rejects-push', () => frozen.push(null), null, true).error instanceof TypeError, 'frozen view mutation throws');
        check(test('null-view-receiver', () => get(null), null, true).error instanceof TypeError, 'null strict receiver');
        check(test('primitive-snapshot-cache-key', () => get({ _components: 'abc' }), null, true).error instanceof TypeError, 'weak key error');
        const originalGet = WeakMap.prototype.get, originalSet = WeakMap.prototype.set;
        WeakMap.prototype.get = function (key) { trace.push('cache-get'); return Reflect.apply(originalGet, this, [key]); };
        WeakMap.prototype.set = function (key, value) { trace.push('cache-set'); return Reflect.apply(originalSet, this, [key, value]); };
        try { test('dynamic-cache-methods', () => get({ _components: [] })); }
        finally { WeakMap.prototype.get = originalGet; WeakMap.prototype.set = originalSet; }
        WeakMap.prototype.get = function () { trace.push('custom-cache-hit'); return failure; };
        try { test('custom-cache-truthy-hit', () => get({ _components: [] }), value => check(value === failure, 'custom hit result')); }
        finally { WeakMap.prototype.get = originalGet; }
        const freezeDescriptor = Object.getOwnPropertyDescriptor(Object, 'freeze');
        const selectedFreeze = function (value) { trace.push('selected-freeze:' + (this === Object)); return value; };
        Object.defineProperty(Object, 'freeze', { configurable: true, get() { trace.push('freeze-get'); return selectedFreeze; } });
        const customSnapshot = { get slice() { trace.push('slice-get'); Object.defineProperty(Object, 'freeze', { configurable: true, value() { throw Error('must use earlier freeze'); } }); return function () { trace.push('slice-call:' + (this === customSnapshot)); return ['custom']; }; } };
        try { test('freeze-selected-before-slice', () => get({ _components: customSnapshot }), value => check(value[0] === 'custom', 'selected freeze used')); }
        finally { Object.defineProperty(Object, 'freeze', freezeDescriptor); }
        Object.defineProperty(Object, 'freeze', { configurable: true, value() { trace.push('freeze-error'); throw failure; } });
        try { test('freeze-raw-error', () => get({ _components: [] }), null, failure); }
        finally { Object.defineProperty(Object, 'freeze', freezeDescriptor); }
        const badSlice = { slice() { trace.push('slice-error'); throw failure; } }; test('slice-raw-error', () => get({ _components: badSlice }), null, failure);
        const rawId = { set _id(value) { trace.push('id-write:' + value); } };
        test('borrowed-id-setter', () => id.set.call(rawId, 'raw-id'), value => check(value === undefined, 'id setter returns undefined'));
        check(test('null-id-receiver', () => id.set.call(null, 'id'), null, true).error instanceof TypeError, 'id setter strict receiver');
        test('id-write-raw-error', () => id.set.call({ set _id(_) { throw failure; } }, 'id'), null, failure);
        const buffer = { set 0(value) { trace.push('buffer-value:' + value); }, get 0() { trace.push('buffer-read'); return 17; } }, rawBuffer = { get _sharedInt32Arr() { trace.push('buffer-get'); return buffer; } };
        test('borrowed-sibling-get', () => sibling.get.call(rawBuffer), value => check(value === 17, 'sibling getter'));
        test('borrowed-sibling-set', () => sibling.set.call(rawBuffer, 19));
        const typed = { _sharedInt32Arr: new Int32Array(1) };
        for (const [index, value] of [1.75, NaN, Infinity, -0, 4294967297, 1n, Symbol('value')].entries()) {
            const result = test('typed-sibling-' + index, () => sibling.set.call(typed, value), null, typeof value === 'bigint' || typeof value === 'symbol' ? true : undefined);
            if (!result.threw) results.push({ name: 'typed-result-' + index, value: typed._sharedInt32Arr[0] });
        }
        test('sibling-buffer-getter-error', () => sibling.set.call({ get _sharedInt32Arr() { throw failure; } }, 1), null, failure);
        const node = new cc.Node('views'), oldId = node.uuid;
        test('real-node-id', () => { node.id = 'native-view-id'; }, () => check(node.uuid === 'native-view-id' && node.id === undefined, 'id alias preserves setter-only descriptor')); node.id = oldId;
        const initial = node.components;
        class User extends cc.Component {} cc._decorator.ccclass('PrefabViewsUser')(User);
        const component = node.addComponent(User);
        test('real-component-view-version', () => node.components, value => check(value !== initial && value.includes(component) && Object.isFrozen(value), 'native component array snapshot'));
        const U = cc.Prefab._utils, info = new U.CompPrefabInfo(); info.fileId = 'component-id';
        test('record-clone-constructor', () => cc.instantiate(info), value => check(value !== info && value.constructor === U.CompPrefabInfo && value.fileId === info.fileId, 'record identity and value'));
        const descriptor = Object.getOwnPropertyDescriptor(U.CompPrefabInfo.prototype, 'fileId');
        Object.defineProperty(U.CompPrefabInfo.prototype, 'fileId', { configurable: true, set(value) { trace.push('record-set:' + value); Object.defineProperty(this, 'fileId', { configurable: true, writable: true, enumerable: true, value }); } });
        try { test('record-prototype-setter', () => cc.instantiate(info)); }
        finally { if (descriptor) Object.defineProperty(U.CompPrefabInfo.prototype, 'fileId', descriptor); else delete U.CompPrefabInfo.prototype.fileId; }
        Object.defineProperty(U.CompPrefabInfo.prototype, 'fileId', { configurable: true, set() { throw failure; } });
        try { test('record-setter-raw-error', () => cc.instantiate(info), null, failure); }
        finally { if (descriptor) Object.defineProperty(U.CompPrefabInfo.prototype, 'fileId', descriptor); else delete U.CompPrefabInfo.prototype.fileId; }
        const returned = {}, proxied = new U.CompPrefabInfo(); proxied.fileId = 'proxy-id';
        const proxy = new Proxy(U.CompPrefabInfo, { construct(_target, args, target) { trace.push('proxy-constructor:' + args.length + ':' + (target === proxy)); return returned; } });
        Object.defineProperty(proxied, 'constructor', { configurable: true, value: proxy });
        test('record-user-proxy-constructor', () => cc.instantiate(proxied), value => check(value === returned && value.fileId === 'proxy-id', 'actual user constructor retained'));
        function cachedCycle() { const snapshot = [], marker = { snapshot }; snapshot.push(marker); const value = get({ _components: snapshot }); return [new WeakRef(snapshot), new WeakRef(value)]; }
        const cycle = cachedCycle(); driver.action = driver.result = null;
        for (let index = 0; index < 8; ++index) { await new Promise(resolve => setTimeout(resolve, 0)); jsb.garbageCollect(); }
        const cacheCollected = cycle.every(value => !value.deref()); check(cacheCollected, 'weak cache ephemeron cycle collects');
        test('view-after-gc', () => node.components, value => check(value.includes(component), 'live native view survives GC'));
        node._destroyImmediate(); director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'restarted.json' : 'first.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ restarted, observations, results, shapes, cacheCollected }), sampleFile); console.log('PREFAB_VIEWS ' + JSON.stringify({ sampleFile }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', mark); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
