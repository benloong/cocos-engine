function installReleaseRuntimeObserver(override) {
    const original = jsb.Node._installNativeShell;
    const state = globalThis.__releaseRuntimeState = { reads: 0, probed: false };
    if (original?.length !== 5) return;
    const wrapped = function (...args) {
        const setup = args[1]?.assetManagement;
        if (setup) {
            state.setup = setup;
            if (override) {
                const value = setup.release._toDelete;
                Object.defineProperty(setup.release, '_toDelete', { configurable: true,
                    get() { ++state.reads; return value; },
                });
            }
        }
        const reads = state.reads, result = Reflect.apply(original, this, args);
        state.probed ||= reads !== state.reads;
        return result;
    };
    Object.defineProperty(wrapped, 'length', { value: original.length });
    jsb.Node._installNativeShell = wrapped;
}
function installReleaseRuntimeFixture(cc, mode, override) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load;
        director.runSceneImmediate(new cc.Scene('Release runtime'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('RELEASE_RUNTIME_FAILED ' + error.stack); cc.game.end(); }), 250);
        return true;
    };
    async function run() {
        director.pause();
        const state = globalThis.__releaseRuntimeState, setup = state.setup;
        const marker = jsb.fileUtils.getWritablePath() + 'release-runtime-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const check = (value, message) => { if (!value) throw Error(message); };
        const equal = (actual, expected, message) => check(JSON.stringify(actual) === JSON.stringify(expected), message);
        const observations = [], cases = {}, weak = [], source = value => Function.prototype.toString.call(value).includes('[native code]');
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { driver.action = action; observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const value = attempt(name, action); if (value.threw) throw value.error; return value.value; };
        const manager = cc.assetManager, release = manager.getReleaseManager(), proto = Object.getPrototypeOf(release);
        const cacheProto = Object.getPrototypeOf(manager.assets), sentinel = Symbol('raw error');
        cases.native = source(proto.tryRelease);
        check(cases.native === (mode === 'ON'), 'release implementation signature');
        const cache = () => Object.assign(Object.create(cacheProto), { _map: Object.create(null), _count: 0 });
        const owner = () => Object.assign(Object.create(proto), { _toDelete: cache(), _persistNodeDeps: cache(), _dontDestroyAssets: [], _eventListener: false });
        const c = cache();
        check(call('cacheAdd', () => c.add('a', 1)) === 1 && c.count === 1, 'cache add');
        check(call('cacheReplace', () => c.add('a', 2)) === 2 && c.count === 1, 'cache replace');
        const symbol = Symbol('key'); call('cacheSymbol', () => c.add(symbol, 3));
        const keys = []; call('cacheForEach', () => c.forEach((value, key) => keys.push([key, value])));
        equal(keys, [['a', 2]], 'for-in omits symbols');
        check(call('cacheFind', () => c.find((value, key) => { c._map[key] = value + 1; return true; })) === 3, 'find rereads selected value');
        check(call('cacheRemove', () => c.remove('a')) === 3 && c.count === 1, 'cache remove');
        const inherited = Object.create({ inherited: 7 }); c._map = inherited; c._count = 1;
        check(call('cacheInheritedRemove', () => c.remove('inherited')) === 7 && c.count === 0 && c._map.inherited === 7, 'inherited remove semantics');
        call('cacheEmptyClear', () => c.clear()); check(c._map === inherited, 'empty clear does not replace map');
        c._count = 2; call('cacheClear', () => c.clear()); check(c.count === 0 && Object.getPrototypeOf(c._map) === null, 'cache clear dictionary');
        const rawKey = { [Symbol.toPrimitive]() { throw sentinel; } };
        let failure = attempt('cacheKeyError', () => c.add(rawKey, 1)); check(failure.threw && failure.error === sentinel && c.count === 0, 'raw key exception');
        const locked = {}; Object.defineProperty(locked, 'a', { configurable: false, value: 4 }); c._map = locked; c._count = 1;
        failure = attempt('cacheDeleteError', () => c.remove('a')); check(failure.threw && failure.error instanceof TypeError && c.count === 1, 'delete error leaves count');
        cases.cache = true;
        check(call('managerView', () => manager.getReleaseManager()) === release, 'release manager identity');
        const local = owner();
        call('releaseInvalid', () => local.tryRelease({ _uuid: 'unrelated' }, true)); check(local._toDelete.count === 0, 'non Asset ignored');
        const ignoredAsset = new cc.Asset(); ignoredAsset._uuid = 'release-ignored';
        call('releaseIgnore', () => local.addIgnoredAsset(ignoredAsset)); manager.assets.add(ignoredAsset._uuid, ignoredAsset);
        call('releaseIgnoredFree', () => local.tryRelease(ignoredAsset, true)); check(manager.assets.get(ignoredAsset._uuid) === ignoredAsset && ignoredAsset.isValid, 'ignored asset retained');
        local._dontDestroyAssets.length = 0;
        call('releaseForce', () => local.tryRelease(ignoredAsset, true)); check(!manager.assets.has(ignoredAsset._uuid) && !cc.isValid(ignoredAsset, true), 'force release destroys');
        weak.push(new WeakRef(ignoredAsset));
        const dependencies = manager.dependUtil, allocated = [];
        const asset = (id, refs, deps) => {
            const value = new cc.Asset(); value._uuid = id; value._ref = refs;
            manager.assets.add(id, value); dependencies._depends.add(id, { deps }); allocated.push(id); weak.push(new WeakRef(value));
            return value;
        };
        const a = asset('release-cycle-a', 1, ['release-cycle-b']), b = asset('release-cycle-b', 1, ['release-cycle-a']);
        call('releaseCircular', () => local._free(a)); check(!manager.assets.has(a._uuid) && !manager.assets.has(b._uuid), 'internal reference cycle released');
        check(!dependencies._depends.has(a._uuid) && !dependencies._depends.has(b._uuid), 'dependencies removed after destroy');
        const externalA = asset('release-external-a', 2, ['release-external-b']), externalB = asset('release-external-b', 1, ['release-external-a']);
        call('releaseExternal', () => local._free(externalA)); check(manager.assets.has(externalA._uuid) && manager.assets.has(externalB._uuid), 'external reference retains cycle');
        call('releaseExternalForce', () => local._free(externalA, true)); check(!manager.assets.has(externalA._uuid) && !manager.assets.has(externalB._uuid), 'forced root releases dependent cycle');
        const invalid = asset('release-invalid', 0, []); invalid._objFlags |= 4; local._toDelete.add(invalid._uuid, invalid);
        call('releaseInvalidObject', () => local._free(invalid)); check(manager.assets.has(invalid._uuid) && !local._toDelete.has(invalid._uuid), 'invalid entry removed only from pending');
        invalid._objFlags &= ~4; call('releaseInvalidCleanup', () => local._free(invalid, true));
        const failAsset = asset('release-error', 0, []); const originalDestroy = failAsset.destroy;
        failAsset.destroy = function () { throw sentinel; };
        failure = attempt('releaseDestroyError', () => local._free(failAsset));
        check(failure.threw && failure.error === sentinel && !manager.assets.has(failAsset._uuid) && dependencies._depends.has(failAsset._uuid), 'destroy error partial state');
        failAsset.destroy = originalDestroy; call('releaseErrorCleanup', () => local._free(failAsset, true));
        local._toDelete.add('pending', {}); local._persistNodeDeps.add('persist', []); local._eventListener = true;
        call('releaseInit', () => local.init()); check(local._toDelete.count === 0 && local._persistNodeDeps.count === 0 && local._eventListener, 'init preserves event flag');
        cases.references = true;
        if (setup) {
            const originalRAF = Object.getOwnPropertyDescriptor(globalThis, 'requestAnimationFrame'), originalNow = Object.getOwnPropertyDescriptor(performance, 'now');
            const scheduled = [], realFree = proto._free;
            let now = 0, frees = [];
            Object.defineProperty(globalThis, 'requestAnimationFrame', { configurable: true, value(callback) { scheduled.push(callback); return 13; } });
            Object.defineProperty(performance, 'now', { configurable: true, value() { return now; } });
            const deferred = owner(), value = asset('release-deferred', 0, []);
            try {
                call('releaseSchedule', () => deferred.tryRelease(value)); call('releaseDuplicate', () => deferred.tryRelease(value));
                check(scheduled.length === 1 && deferred._toDelete.count === 1 && deferred._eventListener, 'deduplicated scheduling');
                const pending = scheduled.shift(); weak.push(new WeakRef(pending));
                call('releaseScheduledCallback', () => pending());
                check(!deferred._eventListener && deferred._toDelete.count === 0 && !manager.assets.has(value._uuid), 'native scheduled commit while paused');
                deferred._free = function (value) { frees.push(value._uuid); };
                call('releaseOverrideSchedule', () => deferred.tryRelease(value));
                call('releaseOverrideCallback', () => scheduled.shift()()); equal(frees, ['release-deferred'], 'actual free override');
                deferred._free = realFree;
                call('releaseReschedule', () => deferred.tryRelease(value));
                now = -1; call('releaseBeforeDeadline', () => scheduled.shift()());
                check(scheduled.length === 1 && deferred._eventListener, 'RAF repeats before deadline');
                now = 1; call('releaseAtDeadline', () => scheduled.shift()());
                check(scheduled.length === 0 && !deferred._eventListener, 'RAF completes at deadline');
                const timeout = Object.getOwnPropertyDescriptor(globalThis, 'setTimeout');
                Object.defineProperty(globalThis, 'setTimeout', { configurable: true, value(callback, delay) { check(delay === 0, 'timeout delay'); scheduled.push(callback); return 17; } });
                Object.defineProperty(globalThis, 'requestAnimationFrame', { configurable: true, value: undefined });
                try {
                    call('releaseTimerFallback', () => deferred.tryRelease(value));
                    check(scheduled.length === 1, 'timer fallback scheduled');
                    call('releaseTimerCallback', () => scheduled.shift()());
                    check(!deferred._eventListener, 'timer fallback committed');
                } finally {
                    Object.defineProperty(globalThis, 'setTimeout', timeout);
                    Object.defineProperty(globalThis, 'requestAnimationFrame', { configurable: true, value(callback) { scheduled.push(callback); return 13; } });
                }
                const error = Object.getOwnPropertyDescriptor(globalThis, 'requestAnimationFrame');
                delete globalThis.requestAnimationFrame;
                failure = attempt('releaseMissingGlobal', () => deferred.tryRelease(value));
                check(failure.threw && failure.error instanceof ReferenceError && deferred._eventListener, 'missing RAF error after flag');
                Object.defineProperty(globalThis, 'requestAnimationFrame', error);
            } finally {
                Object.defineProperty(globalThis, 'requestAnimationFrame', originalRAF);
                if (originalNow) Object.defineProperty(performance, 'now', originalNow); else delete performance.now;
            }
            const actualDeferred = owner(), actualAsset = asset('release-actual-frame', 0, []);
            weak.push(new WeakRef(actualDeferred));
            call('releaseActualFrameSchedule', () => actualDeferred.tryRelease(actualAsset));
            check(actualDeferred._eventListener, 'actual host queue scheduled');
            for (let i = 0; i < 2; ++i) await new Promise(resolve => director.once(E.END_FRAME, resolve));
            check(!manager.assets.has(actualAsset._uuid) && !actualDeferred._eventListener, 'actual host queue release while paused');
            // Exercise the unmodified, customizable transform pipeline as well as native Bundle/Config lookup.
            const info = { uuid: 'release-url' }, config = Object.assign(Object.create(setup.configPrototype), { name: 'release-bundle', assetInfos: cache() });
            config.assetInfos.add(info.uuid, info);
            const bundle = Object.assign(Object.create(setup.bundlePrototype), { _config: config });
            check(call('bundleInfo', () => bundle.getAssetInfo(info.uuid)) === info && call('bundleConfig', () => bundle.config) === config && call('bundleName', () => bundle.name) === config.name, 'bundle/config views');
            check(call('configMissing', () => config.getAssetInfo('missing')) === null, 'config missing info');
            const fake = { _nativeUrl: '', _native: '.png', _uuid: 'release-url' };
            const assetProto = Object.getPrototypeOf(cc.Asset.prototype), url = Object.getOwnPropertyDescriptor(cc.Asset.prototype, 'nativeUrl') || Object.getOwnPropertyDescriptor(assetProto, 'nativeUrl');
            check(typeof call('releaseNamedURL', () => url.get.call(fake)) === 'string', 'actual URL pipeline');
            config.base = '/release/'; config.nativeBase = 'native'; config.importBase = 'import'; info.nativeVer = 'v1';
            manager.bundles.add(config.name, bundle);
            try {
                fake._nativeUrl = ''; const first = call('releaseBundleURL', () => url.get.call(fake));
                check(first.includes('/release/native/') && first.includes('.v1.png'), 'bundle base/version');
                info.nativeVer = 'v2'; fake._nativeUrl = ''; const second = call('releaseBundleVersion', () => url.get.call(fake));
                check(second.includes('.v2.png') && second !== first, 'current config version');
                const pipe = manager.transformPipeline, oldPipes = pipe.pipes.slice();
                pipe.append(task => { task.output = task.input; for (const item of task.output) item.url += '?custom'; });
                try { fake._nativeUrl = ''; check(call('releaseURLCustomPipeline', () => url.get.call(fake)).endsWith('?custom'), 'custom pipeline executes'); }
                finally { pipe.pipes.length = 0; pipe.pipes.push(...oldPipes); }
            } finally { manager.bundles.remove(config.name); }
            cases.scheduling = true; cases.bundle = true;
        }
        for (const id of allocated) { manager.assets.remove(id); dependencies.remove(id); }
        call('releaseFlush', () => jsb.Node._requestDestruction?.());
        check(!state.probed, 'setup metadata not probed');
        if (override && setup) { call('releaseGetter', () => release._freeAssets()); check(state.reads > 0, 'actual pending getter'); }
        driver.action = driver.result = null;
        director.resume();
        // Collection is verified in a separate turn after locals in run() have left scope.
        const result = { mode, override, cases, observations, getterNotProbed: !state.probed };
        finish(result, weak, marker, restarted);
    }
    function finish(result, weak, marker, restarted) {
        setTimeout(async () => {
            try {
                for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
                const retained = weak.filter(value => value.deref());
                if (retained.length) throw Error('released assets and scheduled callbacks collect: ' + retained.map(value => value.deref()._uuid || typeof value.deref()).join(','));
                result.collected = true; const id = restarted ? 1 : 0;
                jsb.fileUtils.writeStringToFile(JSON.stringify(result), marker + '.' + id + '.json');
                console.log('RELEASE_RUNTIME ' + JSON.stringify({ id }));
                if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
            } catch (error) { console.error('RELEASE_RUNTIME_FAILED ' + error.stack); cc.game.end(); }
        }, 0);
    }
}
