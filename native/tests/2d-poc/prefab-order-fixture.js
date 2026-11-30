function installPrefabOrderFixture(cc) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Prefab instruction order'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('PREFAB_ORDER_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const marker = jsb.fileUtils.getWritablePath() + 'prefab-order-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const observations = [], results = [], objects = [], assets = [], trace = [], raw = Symbol('ordered failure');
        const check = (value, message) => { if (!value) throw Error(message); };
        let recording = false, failure = '', nested = false, created = 0;
        class Leaf extends cc.Component {
            constructor() {
                super(); objects.push(this); this.value = 0; this.back = null;
                if (recording) { trace.push('leaf'); ++created; if (failure === 'construct') throw raw; if (failure === 'gc') jsb.garbageCollect(); }
            }
        }
        class Root extends cc.Component {
            constructor() { super(); objects.push(this); this.first = null; this.pair = new cc.Vec2(); this.alias = null; this.last = 0; if (recording) trace.push('root'); }
        }
        for (const name of ['value', 'back']) cc._decorator.property()(Leaf.prototype, name);
        for (const name of ['first', 'pair', 'alias', 'last']) cc._decorator.property()(Root.prototype, name);
        cc._decorator.ccclass('PrefabOrderLeaf')(Leaf); cc._decorator.ccclass('PrefabOrderRoot')(Root);
        const source = new Root(), child = new Leaf(); child.value = 17; child.back = source; source.first = source.alias = child; source.last = 23; source.pair.x = 5;
        const prefab = new cc.Prefab(); assets.push(prefab); prefab.data = source;
        const driver = { invoke() { this.action(); } }, call = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); };
        director.pause();
        call('compile', () => prefab.compileCreateFunction());
        for (const name of ['first', 'pair', 'alias', 'last']) {
            Object.defineProperty(Root.prototype, name, {
                configurable: true,
                get() { if (recording) trace.push('get:' + name); return this['$' + name]; },
                set(value) { if (recording) { trace.push('set:' + name + (name === 'first' && value ? ':' + value.value : '')); if (failure === 'assign' && name === 'last' && value === 23) throw raw; } this['$' + name] = value; }
            });
        }
        function instantiate() {
            trace.length = 0; created = 0; recording = true;
            try { return prefab._createFunction(); } finally { recording = false; }
        }
        for (const test of ['normal', 'gc', 'construct', 'assign', 'recover']) {
            failure = test === 'recover' || test === 'normal' ? '' : test;
            call(test, () => {
                let value, thrown; try { value = instantiate(); } catch (error) { thrown = error; }
                check(thrown === (test === 'construct' || test === 'assign' ? raw : undefined), 'original exception identity');
                if (value) {
                    check(value.first === value.alias && value.first.back === value && value.first.value === 17 && value.last === 23 && value.pair.x === 5, 'cycles, aliases and final configuration');
                    check(created === 1 && trace.indexOf('leaf') < trace.indexOf('set:first:17'), 'child fully configured before root assignment');
                }
                results.push({ test, trace: trace.slice(), created, failed: !!thrown });
            });
        }
        failure = '';
        let rerun = false;
        class Reentrant extends cc.Component {
            constructor() { super(); objects.push(this); this.value = 0; if (recording && !nested) { nested = true; try { const inner = prefab._createFunction(); check(inner.first.back === inner, 'nested execution uses its own value table'); rerun = true; } finally { nested = false; } } }
        }
        cc._decorator.property()(Reentrant.prototype, 'value'); cc._decorator.ccclass('PrefabOrderReentrant')(Reentrant);
        const second = new Reentrant(), other = new cc.Prefab(); assets.push(other); other.data = { first: second };
        call('reentrant-compile', () => other.compileCreateFunction());
        call('reentrant', () => { recording = true; try { check(other._createFunction().first.value === 0 && rerun, 'reentrant execution finishes'); } finally { recording = false; } });
        results.push({ test: 'reentrant', success: rerun });
        driver.action = null; for (const object of objects.reverse()) object._destroyImmediate(); for (const asset of assets) asset.destroy(); director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'sample-2.json' : 'sample-1.json'); jsb.fileUtils.writeStringToFile(JSON.stringify({ restarted, observations, results }), sampleFile); console.log('PREFAB_ORDER ' + JSON.stringify({ sampleFile }));
        if (!restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
