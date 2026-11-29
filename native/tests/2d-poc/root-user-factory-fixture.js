function installRootUserFactoryFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Root user factories'), unloaded, launched);
        setTimeout(() => run().catch(fail), 250); return true;
    };
    function fail(error) { console.error('ROOT_USER_FACTORY_FAILED ' + error.stack); cc.game.end(); }
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const root = director.root, observations = [], results = [], driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const counts = { a: 0, b: 0, light: 0, initialize: 0, destroy: 0, partial: 0, outer: 0, inner: 0 };
        class A extends jsb.Model {
            constructor() { super(); this.userID = ++counts.a; }
            initialize() { ++counts.initialize; return super.initialize(); }
            destroy() { ++counts.destroy; return super.destroy(); }
        }
        class B extends jsb.Model { constructor() { super(); this.userID = ++counts.b; } }
        class L extends jsb.PointLight { constructor() { super(); this.userID = ++counts.light; } }
        let a = call('user-model-a', () => root.createModel(A));
        const b = call('user-model-b', () => root.createModel(B));
        check(a instanceof A && b instanceof B && a.userID === 10 && b.userID === 10 && a._device === root.device, 'class identity, device adaptation and distinct cohorts');
        a.userMetadata = { id: 7 }; const weak = new WeakRef(a), metadata = new WeakRef(a.userMetadata);
        call('user-model-return', () => root.destroyModel(a));
        driver.action = driver.result = null; a = null;
        for (let i = 0; i < 4; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
        a = call('user-model-reuse', () => root.createModel(A));
        check(a === weak.deref() && a.userMetadata === metadata.deref() && counts.a === 10 && counts.initialize === 2 && counts.destroy === 1, 'reuse, metadata and callback order');
        call('user-model-return-again', () => root.destroyModel(a));
        const light = call('user-light', () => root.createLight(L));
        check(light instanceof L && light.userID === 4, 'light cohort and class identity');
        call('user-light-recycle', () => root.recycleLight(light));
        check(call('user-light-reuse', () => root.createLight(L)) === light && counts.light === 4, 'light reuse');
        call('user-light-return', () => root.recycleLight(light));

        const raw = Symbol('user constructor failure'); let failOnce = true;
        class Partial extends jsb.Model { constructor() { super(); if (++counts.partial === 3 && failOnce) throw raw; } }
        const partial = attempt('user-constructor-fails', () => root.createModel(Partial));
        check(partial.threw && partial.error === raw && counts.partial === 3, 'partial construction raw exception');
        failOnce = false;
        check(call('user-constructor-retry', () => root.createModel(Partial)) instanceof Partial && counts.partial === 13, 'failed initial pool is not published');

        let nested = false;
        class Reentrant extends jsb.Model {
            constructor() { super(); if (nested) ++counts.inner; else { ++counts.outer; if (counts.outer === 1) { nested = true; root.createModel(Reentrant); nested = false; } } }
        }
        check(call('user-constructor-reentry', () => root.createModel(Reentrant)) instanceof Reentrant && counts.outer === 10 && counts.inner === 10, 'same-key constructor reentry');
        const getter = Object.getOwnPropertyDescriptor(A.prototype, 'constructor'); let reads = 0;
        Object.defineProperty(a, 'constructor', { configurable: true, get() { ++reads; return A; } });
        // A is currently free; check the dynamic constructor on a checked-out view.
        check(call('user-model-checkout', () => root.createModel(A)) === a, 'checkout before getter return');
        call('user-constructor-getter', () => root.destroyModel(a));
        check(reads === 1, 'constructor getter evaluated once'); delete a.constructor;
        let ProxyCtor, proxyConstructs = 0, proxyPrototypes = 0;
        class P extends jsb.Model { constructor() { super(); this.constructor = ProxyCtor; } }
        ProxyCtor = new Proxy(P, { construct(target, args, newTarget) { ++proxyConstructs; return Reflect.construct(target, args, newTarget); }, get(target, name, receiver) { if (name === 'prototype') ++proxyPrototypes; return Reflect.get(target, name, receiver); } });
        const proxied = call('user-proxy-constructor', () => root.createModel(ProxyCtor));
        call('user-proxy-return', () => root.destroyModel(proxied));
        check(call('user-proxy-reuse', () => root.createModel(ProxyCtor)) === proxied && proxyConstructs === 10, 'proxy constructor identity and reuse');
        results.push({ proxyConstructs, proxyPrototypes });
        results.push({ counts: { ...counts }, constructorReads: reads, metadata: true, rawIdentity: true, constructorDescriptor: Boolean(getter) });
        if (mode === 'ON') check(!Object.hasOwn(root, '_modelPools') && !Object.hasOwn(root, '_lightPools'), 'no user VM pool tables');
        driver.action = driver.result = null;
        function createCycle() {
            let temporary = new cc.Root(root.device);
            const capturedRoot = temporary;
            class Cycle extends jsb.Model { constructor() { super(); this.owner = capturedRoot; } }
            temporary.createModel(Cycle);
            return [new WeakRef(temporary), new WeakRef(Cycle)];
        }
        const [cycleRoot, cycleCtor] = createCycle();
        for (let i = 0; i < 8; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
        const cycleCollected = cycleRoot.deref() === undefined && cycleCtor.deref() === undefined;
        if (mode === 'ON') check(cycleCollected, 'Root/factory/view cycle is collectible');
        const marker = jsb.fileUtils.getWritablePath() + 'root-user-factory-restarted', restarted = jsb.fileUtils.isFileExist(marker), id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, behavior: true, observations, results, cycleCollected }), marker + '.' + id + '.json');
        console.log('ROOT_USER_FACTORY ' + JSON.stringify({ id }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
