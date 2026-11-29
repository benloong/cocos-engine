function installDirectorStateFixture(cc, mode) {
    const { director, Director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load;
        director.runSceneImmediate(new cc.Scene('Native Director state'), unloaded, launched);
        setTimeout(() => run().catch(fail), 250);
        return true;
    };
    function fail(error) { console.error('DIRECTOR_STATE_FAILED ' + error.stack); cc.game.end(); }
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const equal = (value, expected, message) => check(JSON.stringify(value) === JSON.stringify(expected), message);
        const observations = [], driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const attempt = (name, action) => { driver.action = action; observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const replace = (owner, key, value, action) => { const previous = Object.getOwnPropertyDescriptor(owner, key); Object.defineProperty(owner, key, { configurable: true, writable: true, value }); try { return action(); } finally { if (previous) Object.defineProperty(owner, key, previous); else delete owner[key]; } };
        const source = value => typeof value === 'function' && Function.prototype.toString.call(value).includes('[native code]');
        const descriptor = Object.getOwnPropertyDescriptor(director, '_loadingScene'), native = source(descriptor.get) && source(descriptor.set);
        check(native === (mode === 'ON'), 'selected Native loading-state owner');
        check(descriptor.configurable && descriptor.enumerable, 'existing field visibility');
        check(!Object.hasOwn(descriptor, 'value') === native, 'native state has no VM backing value');
        check(!jsb.Director || (!('getLoadingScene' in jsb.Director.prototype) && !('setLoadingScene' in jsb.Director.prototype)), 'no additional script exports');
        check(director._loadingScene === '', 'fresh loading state after startup/VM restart');
        const names = ['', 'demo', '场景/😀', 'scene\0tail', '\uD800', '\uDFFF', '\uD800\uDC00', 'x'.repeat(8193)];
        for (const [index, name] of names.entries()) call('state-roundtrip-' + index, () => {
            director._loadingScene = name;
            check(director._loadingScene === name, 'lossless scene identifier ' + index);
        });
        if (native) {
            for (const [index, value] of [null, undefined, 17, Symbol('private field'), { toString() { throw Error('must not coerce'); } }].entries()) {
                const failed = attempt('state-invalid-' + index, () => { director._loadingScene = value; });
                check(failed.threw && failed.error instanceof TypeError && director._loadingScene === names.at(-1), 'invalid internal write does not corrupt typed state');
            }
        }
        director._loadingScene = '';
        const name = '场景\0\uD800😀', trace = [], cache = cc.assetManager.bundles, loaded = {}, sentinel = Symbol('load failure');
        let completion, result, before, after;
        const bundle = { loadScene(actual, callback) { check(actual === name && this === bundle, 'bundle contract'); completion = callback; trace.push('bundle'); } };
        const onLoading = actual => { check(actual === name && director._loadingScene === '', 'before-loading sees idle state'); trace.push('event'); };
        director.on(E.BEFORE_SCENE_LOADING, onLoading);
        try {
            replace(cache, 'find', () => bundle, () => replace(console, 'time', actual => { check(actual === 'LoadScene ' + name, 'timer identifier'); trace.push('time'); }, () => replace(console, 'timeEnd', actual => { check(actual === 'LoadScene ' + name, 'timer end identifier'); trace.push('end'); }, () => replace(director, 'runSceneImmediate', function (value, unloaded, launched) {
                check(this === director && value === loaded && unloaded === before && launched === after && director._loadingScene === '', 'clear state before scene launch'); trace.push('launch');
            }, () => {
                before = () => {}; after = () => {};
                check(call('state-load-begin', () => director.loadScene(name, after, before)) === true && director._loadingScene === name, 'canonical load owns busy state');
                equal(trace.splice(0), ['event', 'time', 'bundle'], 'load order');
                check(call('state-load-busy', () => director.loadScene('blocked')) === false && director._loadingScene === name, 'busy load rejected');
                call('state-load-complete', () => completion(null, loaded)); completion = null;
                equal(trace.splice(0), ['end', 'launch'], 'clear/launch order');
                const failure = 'expected load failure';
                after = error => { check(director._loadingScene === '', 'failure callback sees idle'); result = error; trace.push('failed'); };
                call('state-error-begin', () => director.loadScene(name, after)); trace.length = 0;
                call('state-error-complete', () => completion(failure)); completion = null;
                check(result === failure && director._loadingScene === '', 'failed load clears native state'); equal(trace.splice(0), ['end', 'failed'], 'error callback order');
                replace(bundle, 'loadScene', () => { throw sentinel; }, () => {
                    const failed = attempt('state-sync-error', () => director.loadScene(name));
                    check(failed.threw && failed.error === sentinel && director._loadingScene === name, 'synchronous error keeps original partial state');
                });
                trace.length = 0; director._loadingScene = '';
            }))));
        } finally { director.off(E.BEFORE_SCENE_LOADING, onLoading); }
        replace(cache, 'find', () => undefined, () => check(call('state-load-missing', () => director.loadScene('missing')) === false && director._loadingScene === '', 'missing scene stays idle'));
        const borrowed = { _loadingScene: 'borrowed busy' };
        check(call('state-borrowed-busy', () => Director.prototype.loadScene.call(borrowed, 'blocked')) === false && borrowed._loadingScene === 'borrowed busy' && director._loadingScene === '', 'borrowed receiver does not mutate singleton');
        driver.action = driver.result = null;
        const marker = jsb.fileUtils.getWritablePath() + 'director-state-restarted', restarted = jsb.fileUtils.isFileExist(marker), id = restarted ? 1 : 0;
        const report = { mode, native, losslessNames: names.length, invalidWrites: native ? 5 : 0, behavior: true, observations };
        jsb.fileUtils.writeStringToFile(JSON.stringify(report), marker + '.' + id + '.json'); console.log('DIRECTOR_STATE ' + JSON.stringify({ id }));
        if (mode === 'ON' && !restarted) {
            director._loadingScene = 'unfinished before VM shutdown';
            jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM());
        } else cc.game.end();
    }
}
