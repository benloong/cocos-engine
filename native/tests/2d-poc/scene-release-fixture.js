function installSceneReleaseObserver(override) {
    const original = jsb.Node._installNativeShell, state = globalThis.__sceneReleaseState = { reads: 0, probed: false };
    if (original?.length !== 5) return;
    const wrapped = function (...args) {
        const setup = args[1]?.assetManagement;
        if (setup) {
            state.setup = setup;
            if (override) {
                const cache = setup.release._persistNodeDeps;
                Object.defineProperty(setup.release, '_persistNodeDeps', { configurable: true, get() { ++state.reads; return cache; } });
            }
        }
        const reads = state.reads, value = Reflect.apply(original, this, args);
        state.probed ||= state.reads !== reads;
        return value;
    };
    Object.defineProperty(wrapped, 'length', { value: original.length }); jsb.Node._installNativeShell = wrapped;
}
function installSceneReleaseFixture(cc, mode, override) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Scene release'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('SCENE_RELEASE_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause();
        const state = globalThis.__sceneReleaseState, setup = state.setup, manager = cc.assetManager, release = manager.getReleaseManager();
        const proto = Object.getPrototypeOf(release), cacheProto = Object.getPrototypeOf(manager.assets), depends = manager.dependUtil;
        const check = (value, message) => { if (!value) throw Error(message); };
        const equal = (value, expected, message) => check(JSON.stringify(value) === JSON.stringify(expected), message);
        const source = value => Function.prototype.toString.call(value).includes('[native code]');
        const observations = [], cases = {}, allocated = [], weak = [], sentinel = Symbol('original failure');
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { driver.action = action; observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const cache = () => Object.assign(Object.create(cacheProto), { _map: Object.create(null), _count: 0 });
        const owner = Object.assign(Object.create(proto), { _persistNodeDeps: cache() });
        const asset = id => { const value = new cc.Asset(); value._uuid = id; for (let i = 0; i < 10; ++i) value.addRef(); manager.assets.add(id, value); allocated.push(value); weak.push(new WeakRef(value)); return value; };
        const a = asset('scene-release-a'), b = asset('scene-release-b'), c = asset('scene-release-c'), generated = new cc.Asset(); generated._uuid = '';
        cases.native = source(proto._autoRelease); check(cases.native === (mode === 'ON'), 'native scene release signature');
        const component = Object.assign(Object.create({ inherited: c }), { direct: a, list: [a, b, , [c]], bag: { p: b, generated },
            nested: { other: { c } }, node: c, __eventTargets: [c], nothing: null, callable() {}, [Symbol('hidden')]: c });
        const node = { uuid: 'persist-raw', _components: [component], _children: [{ _components: [{ direct: c }], _children: [] }] };
        call('persistCollect', () => owner._addPersistNodeRef(node));
        equal(owner._persistNodeDeps.get(node.uuid), [a._uuid, a._uuid, b._uuid, b._uuid, c._uuid], 'own fields, one-level containers and child nodes');
        equal([a.refCount, b.refCount, c.refCount], [12, 12, 11], 'duplicate references counted');
        call('persistRemove', () => owner._removePersistNodeRef(node));
        equal([a.refCount, b.refCount, c.refCount], [10, 10, 10], 'remove balances references');
        call('persistRemoveMissing', () => owner._removePersistNodeRef(node));
        const throws = { uuid: 'persist-throws', _components: [{ get field() { throw sentinel; } }], _children: [] };
        let failure = attempt('persistTraversalError', () => owner._addPersistNodeRef(throws)); check(failure.threw && failure.error === sentinel && !owner._persistNodeDeps.has(throws.uuid), 'traversal failure before increments');
        const order = [], dynamic = { uuid: 'persist-dynamic', _components: [{ first: a }], _children: [] };
        const originalAdd = a.addRef;
        a.addRef = function () { order.push('add'); return originalAdd.call(this); };
        try { call('persistAddOverride', () => owner._addPersistNodeRef(dynamic)); } finally { a.addRef = originalAdd; }
        equal(order, ['add'], 'actual addRef override');
        const missing = { uuid: 'missing-cache', _components: [], _children: [] };
        owner._persistNodeDeps.add(missing.uuid, ['not-loaded', a._uuid]); call('persistMissingAsset', () => owner._removePersistNodeRef(missing));
        const oldScene = { uuid: 'old-imported', autoReleaseAssets: false }, nextScene = { uuid: 'next-runtime' };
        depends._depends.add(oldScene.uuid, { deps: [a._uuid, 'not-loaded'], persistDeps: [b._uuid] });
        owner._persistNodeDeps.add(node.uuid, [a._uuid, a._uuid, b._uuid]);
        const before = [a.refCount, b.refCount];
        call('sceneAutoRelease', () => owner._autoRelease(oldScene, nextScene, { [node.uuid]: node }));
        equal([a.refCount, b.refCount], [before[0] + 1, before[1]], 'old decrement and duplicate persistent transfer');
        check(!depends._depends.has(oldScene.uuid), 'old importer record removed');
        equal(depends._depends.get(nextScene.uuid), { deps: [], persistDeps: [a._uuid, a._uuid, b._uuid] }, 'runtime scene importer record created');
        call('sceneSameUUID', () => owner._autoRelease(nextScene, { uuid: nextScene.uuid }, {}));
        equal(depends._depends.get(nextScene.uuid).persistDeps, [], 'same UUID record retained and reset');
        const calls = [], originalDec = a.decRef;
        a.decRef = function (flag) { calls.push(flag); return this; };
        depends._depends.add('scene-policy', { deps: [a._uuid, a._uuid] });
        try { call('sceneReleasePolicy', () => owner._autoRelease({ uuid: 'scene-policy', autoReleaseAssets: sentinel }, { uuid: 'scene-policy' }, {})); }
        finally { a.decRef = originalDec; }
        check(calls.length === 2 && calls.every(value => value === sentinel), 'raw release policy forwarded');
        const inherited = Object.create({ inherited: node }); inherited.empty = { uuid: 'empty-node' }; owner._persistNodeDeps.add('empty-node', []);
        call('sceneInheritedPersist', () => owner._autoRelease(null, { uuid: 'scene-inherited' }, inherited));
        equal(depends._depends.get('scene-inherited').persistDeps, [a._uuid, a._uuid, b._uuid], 'inherited persist map keys');
        failure = attempt('sceneMissingPersistError', () => owner._autoRelease(null, { uuid: 'scene-failure' }, { bad: { uuid: 'not-registered' } }));
        check(failure.threw && failure.error instanceof TypeError && !depends._depends.has('scene-failure'), 'missing persist record error');
        const iterable = [a._uuid, b._uuid], iteratorCalls = [];
        iterable[Symbol.iterator] = function* () { iteratorCalls.push('iterate'); yield a._uuid; };
        owner._persistNodeDeps.add('iterable-node', iterable);
        call('sceneActualIterators', () => owner._autoRelease(null, { uuid: 'scene-iterators' }, { key: { uuid: 'iterable-node' } }));
        equal(iteratorCalls, ['iterate', 'iterate'], 'reference and push use separate actual iterators');
        equal(depends._depends.get('scene-iterators').persistDeps, [a._uuid], 'actual spread results');
        cases.traversal = true; cases.transfer = true;
        if (setup) {
            check(source(release._autoRelease) === (mode === 'ON'), 'default compatibility wrapper signature');
            if (setup.loader) {
                const settings = setup.loader._autoReleaseSetting, originalTry = release.tryRelease, requested = [];
                setup.loader._autoReleaseSetting = { [a._uuid]: true, [b._uuid]: 1 };
                release.tryRelease = function (...args) { requested.push(args); };
                try { call('sceneDefaultSettings', () => release._autoRelease(null, { uuid: 'scene-settings' }, {})); }
                finally { setup.loader._autoReleaseSetting = settings; release.tryRelease = originalTry; }
                check(requested.length === 1 && requested[0].length === 1 && requested[0][0] === a, 'strict true default settings and actual release override');
            }
            const native = jsb.Director.getInstance(), real = new cc.Node('Persistent script'), child = new cc.Node('Persistent child'); child.parent = real;
            class AssetScript extends cc.Component { constructor() { super(); this.asset = a; } }
            real.addComponent(AssetScript); child.addComponent(cc.Sprite); real.active = false;
            director.getScene().addChild(real); const originalScene = director.getScene().uuid;
            const before = a.refCount;
            call('directorPersistAdd', () => native.addPersistRootNode(real)); check(real._originalSceneId === originalScene && a.refCount === before + 1, 'native ownership adapter collects script fields');
            const target = new cc.Scene('Target'); target.autoReleaseAssets = false;
            call('directorTransition', () => native._runSceneImmediate(target, undefined, undefined));
            check(director.getScene() === target && real.parent === target && a.refCount === before + 2, 'scene transfer through native adapter');
            call('directorPersistRemove', () => native.removePersistRootNode(real)); check(real._originalSceneId === '' && a.refCount === before + 1, 'native ownership adapter remove');
            let argument;
            const original = release._addPersistNodeRef; release._addPersistNodeRef = function (value) { argument = value; throw sentinel; };
            let caught;
            try { call('directorOwnershipError', () => { try { director.addPersistRootNode(real); } catch (error) { caught = error; } }); }
            finally { release._addPersistNodeRef = original; }
            check(caught === sentinel && argument === real && native.getPersistRootNodes().includes(real), 'raw ownership error and partial registration');
            native.removePersistRootNode(real);
            real.destroy(); weak.push(new WeakRef(real), new WeakRef(child));
            cases.director = true;
        }
        const doomed = asset('scene-release-all');
        const savedMap = manager.assets._map, savedCount = manager.assets._count;
        manager.assets._map = { [doomed._uuid]: doomed }; manager.assets._count = 1;
        try { call('managerReleaseAll', () => manager.releaseAll()); check(manager.assets.count === 0 && !cc.isValid(doomed, true), 'releaseAll forces cached assets'); }
        finally { manager.assets._map = savedMap; manager.assets._count = savedCount; }
        if (setup) {
            const native = jsb.Director.getInstance(), purgeAsset = asset('scene-release-purge'), originalMap = manager.assets._map, originalCount = manager.assets._count;
            manager.assets._map = { [purgeAsset._uuid]: purgeAsset }; manager.assets._count = 1;
            try { check(call('directorPurge', () => native.purgeDirector()) === true && director.getScene() === null && !cc.isValid(purgeAsset, true), 'native purge releases actual cache'); }
            finally { manager.assets._map = originalMap; manager.assets._count = originalCount; native.startAnimation(); }
        }
        for (const value of allocated) { release.tryRelease(value, true); manager.assets.remove(value._uuid); }
        generated.destroy(); weak.push(new WeakRef(generated));
        for (const uuid of ['next-runtime', 'scene-policy', 'scene-inherited', 'scene-iterators']) depends.remove(uuid);
        call('sceneReleaseFlush', () => { release._freeAssets(); jsb.Node._requestDestruction?.(); });
        if (override && setup) check(state.reads > 0, 'actual persistent cache getter'); check(!state.probed, 'metadata not probed');
        driver.action = driver.result = null; director.resume();
        const marker = jsb.fileUtils.getWritablePath() + 'scene-release-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        finish({ mode, override, cases, observations, getterNotProbed: !state.probed }, weak, marker, restarted);
    }
    function finish(result, weak, marker, restarted) {
        setTimeout(async () => {
            try {
                for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
                const retained = weak.filter(value => value.deref()); if (retained.length) throw Error('collected: ' + retained.map(value => value.deref().name || value.deref()._uuid).join(','));
                result.collected = true; const id = restarted ? 1 : 0;
                jsb.fileUtils.writeStringToFile(JSON.stringify(result), marker + '.' + id + '.json'); console.log('SCENE_RELEASE ' + JSON.stringify({ id }));
                if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
            } catch (error) { console.error('SCENE_RELEASE_FAILED ' + error.stack); cc.game.end(); }
        }, 0);
    }
}
