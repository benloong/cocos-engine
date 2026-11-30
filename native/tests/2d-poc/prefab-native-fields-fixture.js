function installPrefabNativeFieldsFixture(cc, verifyFailureRetirement) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Prefab native fields'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('PREFAB_NATIVE_FIELDS_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const marker = jsb.fileUtils.getWritablePath() + 'prefab-native-fields-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const observations = [], results = [], objects = [], assets = [], trace = [], raw = Symbol('native fields');
        const check = (value, message) => { if (!value) throw Error(message); };
        const layer = Object.getOwnPropertyDescriptor(cc.Node.prototype, '_layer');
        let mode = '', recording = false, current = null, constructors = 0;
        const overrideLayer = node => Object.defineProperty(node, '_layer', { configurable: true, get() { return layer.get.call(this); }, set(value) { if (recording) trace.push('layer:' + value); if (mode === 'assign-error') throw raw; layer.set.call(this, value); } });
        class Root extends cc.Node {
            constructor() {
                super(); objects.push(this); this.alias = null; this._static = false; this._skewType = 0; this._skewX = this._skewY = 0;
                if (!recording) return;
                current = this; trace.push('root');
                if (mode === 'own-layer' || mode === 'assign-error') overrideLayer(this);
                if (mode === 'data-skew') Object.defineProperty(this, '_skewX', { configurable: true, writable: true, value: 0 });
                if (mode === 'buffer-getter' || mode === 'buffer-error') { const view = this._sharedUint32Arr; Object.defineProperty(this, '_sharedUint32Arr', { configurable: true, get() { if (recording) trace.push('view:get'); if (mode === 'buffer-error') throw raw; return view; } }); }
                if (mode === 'foreign-buffer') this._sharedUint32Arr = new Uint32Array(this._sharedUint32Arr);
                if (mode === 'offset-buffer') this._sharedUint32Arr = new Uint32Array(this._sharedUint32Arr.buffer, 4, 2);
                if (mode === 'proxy-buffer') this._sharedUint32Arr = new Proxy(this._sharedUint32Arr, { get(target, name) { if (recording && name === '1') trace.push('view:get:1'); return Reflect.get(target, name, target); }, set(target, name, value) { if (recording) trace.push('view:set:' + name + ':' + value); return Reflect.set(target, name, value, target); } });
            }
        }
        class User extends cc.Component {
            constructor() { super(); objects.push(this); this.peer = null; if (recording) { ++constructors; trace.push('user'); if (mode === 'late-layer') overrideLayer(current); if (mode === 'gc') jsb.garbageCollect(); if (mode === 'construct-error') throw raw; } }
        }
        for (const name of ['alias', '_static', '_skewType', '_skewX', '_skewY']) cc._decorator.property()(Root.prototype, name);
        cc._decorator.property()(User.prototype, 'peer');
        cc._decorator.ccclass('PrefabNativeFieldsRoot')(Root); cc._decorator.ccclass('PrefabNativeFieldsUser')(User);
        for (const axis of ['X', 'Y']) Object.defineProperty(Root.prototype, '_skew' + axis, { configurable: true, get: cc.Node.prototype['_getSkew' + axis], set: cc.Node.prototype['_setSkew' + axis] });
        const source = new Root(); source.active = false; source._layer = 7; source._static = true; source._skewType = 257; source._skewX = 3.25; source._skewY = -7.5; source.alias = source;
        source.addComponent(User).peer = source;
        const prefab = new cc.Prefab(); assets.push(prefab); prefab.data = source;
        const info = new cc.cclegacy._PrefabInfo(); info.root = source; info.asset = prefab; source._prefab = info;
        const driver = { invoke() { this.action(); } }, call = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); };
        director.pause(); call('compile', () => prefab.compileCreateFunction());
        for (mode of ['normal', 'own-layer', 'buffer-getter', 'foreign-buffer', 'offset-buffer', 'proxy-buffer', 'late-layer', 'data-skew', 'gc', 'construct-error', 'assign-error', 'buffer-error', 'recover']) {
            call(mode, () => {
                trace.length = 0; constructors = 0; recording = true; let node, thrown;
                try { node = prefab._createFunction(); } catch (error) { thrown = error; } finally { recording = false; }
                check(thrown === (mode.endsWith('-error') ? raw : undefined), 'original exception identity');
                if (verifyFailureRetirement && mode === 'buffer-error') check(!current._static && current._skewType === 0 && current._skewX === 0 && current._skewY === 0, 'native accessor exception stops every subsequent field write');
                if (node) {
                    check(node instanceof Root && node.alias === node && node._prefab.root === node && node._prefab.asset === prefab, 'actual native Node identity and root references');
                    const user = node.getComponent(User); check(user && user.peer === node && user.node === node && constructors === 1, 'actual unique ScriptComponent constructor and remapping');
                    check(!node.active && node._layer === 7 && node._static && node._skewType === 1 && node._skewX === 3.25 && node._skewY === -7.5, 'native scalar state matches projected fields');
                }
                results.push({ mode, trace: trace.slice(), constructors, failed: !!thrown });
            });
        }
        current = driver.action = null; for (const object of objects.reverse()) object._destroyImmediate(); for (const asset of assets) asset.destroy(); director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'sample-2.json' : 'sample-1.json'); jsb.fileUtils.writeStringToFile(JSON.stringify({ restarted, observations, results }), sampleFile); console.log('PREFAB_NATIVE_FIELDS ' + JSON.stringify({ sampleFile }));
        if (!restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
