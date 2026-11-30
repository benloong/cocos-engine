function installPrefabDefaultsFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Prefab defaults'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('PREFAB_DEFAULTS_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const marker = jsb.fileUtils.getWritablePath() + 'prefab-defaults-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const observations = [], results = [], trace = [], nodes = [], assets = [];
        const check = (value, message) => { if (!value) throw Error(message); };
        const raw = Symbol('default failure'); director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const value = attempt(name, action); if (value.threw) throw value.error; return value.value; };
        const save = name => results.push({ name, trace: trace.splice(0) });
        const node = new cc.Node('defaults'); node.active = false; node.setPosition(13, 17, 19); nodes.push(node);
        const prefab = new cc.Prefab(); prefab.data = node; assets.push(prefab);
        const info = new cc.cclegacy._PrefabInfo(); info.root = node; info.asset = prefab; node._prefab = info;
        const attrs = cc.cclegacy.Class.Attr.getClassAttrs(cc.Node);
        const arrayDefault = attrs['_children$_$default'], vectorDefault = attrs['_lpos$_$default'];
        const compile = name => { call(name, () => prefab.compileCreateFunction()); save(name); };
        compile('default-compile');
        call('default-copy', () => { const clone = prefab._doInstantiate(); nodes.push(clone); check(clone.position.equals(node.position) && clone._prefab.root === clone && clone._prefab.asset === prefab && clone._prefab.fileId === '', 'default math and PrefabInfo'); }); save('default-copy');
        attrs['_children$_$default'] = () => { trace.push('array-factory'); return []; };
        try { compile('array-override'); } finally { attrs['_children$_$default'] = arrayDefault; }
        attrs['_lpos$_$default'] = () => { trace.push('vector-factory'); return new cc.Vec3(); };
        try { compile('vector-override'); } finally { attrs['_lpos$_$default'] = vectorDefault; }
        attrs['_lpos$_$default'] = () => { trace.push('factory-error'); throw raw; };
        try { check(attempt('factory-error', () => prefab.compileCreateFunction()).error === raw, 'original factory exception'); save('factory-error'); } finally { attrs['_lpos$_$default'] = vectorDefault; }
        const equals = Object.getOwnPropertyDescriptor(cc.Vec3.prototype, 'equals'), staticEquals = Object.getOwnPropertyDescriptor(cc.Vec3, 'equals');
        Object.defineProperty(cc.Vec3, 'equals', { ...staticEquals, value(...args) { trace.push('static:' + args.length + ':' + (this === cc.Vec3)); return false; } });
        try { compile('static-equals-override'); } finally { Object.defineProperty(cc.Vec3, 'equals', staticEquals); }
        Object.defineProperty(cc.Vec3.prototype, 'equals', { ...equals, value(...args) { trace.push('instance:' + args.length + ':' + this.x); return false; } });
        try { compile('instance-equals-override'); } finally { Object.defineProperty(cc.Vec3.prototype, 'equals', equals); }
        attrs['_lpos$_$default'] = () => { trace.push('getter-factory'); const value = new cc.Vec3(); for (const name of ['x', 'y', 'z']) Object.defineProperty(value, name, { get() { trace.push(name); return 0; } }); return value; };
        try { compile('coordinate-getter-order'); } finally { attrs['_lpos$_$default'] = vectorDefault; }
        const base = Object.getPrototypeOf(cc.Vec3);
        Object.setPrototypeOf(cc.Vec3, function Parent() { trace.push('actual-parent'); });
        try { compile('constructor-parent-override'); } finally { Object.setPrototypeOf(cc.Vec3, base); }
        const recordType = cc.cclegacy._PrefabInfo, fileId = Object.getOwnPropertyDescriptor(recordType.prototype, 'fileId'), storage = new WeakMap();
        Object.defineProperty(recordType.prototype, 'fileId', { configurable: true, get() { return storage.get(this) || ''; }, set(value) { trace.push('fileId:' + value); storage.set(this, value); } });
        try { compile('record-setter-compile'); call('record-setter-copy', () => { const clone = prefab._doInstantiate(); nodes.push(clone); check(clone._prefab instanceof recordType, 'record prototype'); }); save('record-setter-copy'); }
        finally { if (fileId) Object.defineProperty(recordType.prototype, 'fileId', fileId); else delete recordType.prototype.fileId; }
        cc.cclegacy._PrefabInfo = class UserInfo { constructor() { trace.push('actual-record-constructor'); this.custom = 7; } };
        try { call('record-constructor-override', () => { const asset = new cc.Prefab(); assets.push(asset); asset.initDefault('override'); nodes.push(asset.data); check(asset.data._prefab.custom === 7, 'actual record constructor'); }); save('record-constructor-override'); }
        finally { cc.cclegacy._PrefabInfo = recordType; }
        class MathRecord { constructor() { this.vector = new cc.Vec2(1, 2); } }
        cc._decorator.property(cc.Vec2)(MathRecord.prototype, 'vector'); cc._decorator.ccclass('PrefabDefaultsMathRecord')(MathRecord);
        const mathAsset = new cc.Prefab(); assets.push(mathAsset); mathAsset.data = new MathRecord(); mathAsset.data.vector.set(7, 8);
        const vec2Static = Object.getOwnPropertyDescriptor(cc.Vec2, 'equals');
        Object.defineProperty(cc.Vec2, 'equals', { ...vec2Static, value(...args) { trace.push('vec2-static:' + args.length + ':' + (this === cc.Vec2)); return false; } });
        try { call('vec2-static-override', () => mathAsset.compileCreateFunction()); save('vec2-static-override'); }
        finally { Object.defineProperty(cc.Vec2, 'equals', vec2Static); }
        const mathAttrs = cc.cclegacy.Class.Attr.getClassAttrs(MathRecord), originalVector = mathAttrs['vector$_$default'];
        mathAttrs['vector$_$default'] = () => { trace.push('vec2-factory'); const value = new cc.Vec2(); for (const name of ['x', 'y']) Object.defineProperty(value, name, { get() { trace.push('vec2-' + name); return 0; } }); return value; };
        try { call('vec2-coordinate-order', () => mathAsset.compileCreateFunction()); save('vec2-coordinate-order'); }
        finally { mathAttrs['vector$_$default'] = originalVector; }
        Object.defineProperty(cc.Vec2, 'equals', { configurable: true, get() { trace.push('vec2-getter:' + (this === cc.Vec2)); return (...args) => { trace.push('vec2-call:' + args.length); return false; }; } });
        try { call('vec2-static-getter', () => mathAsset.compileCreateFunction()); save('vec2-static-getter'); }
        finally { Object.defineProperty(cc.Vec2, 'equals', vec2Static); }
        class VectorRecord { constructor() { this.vector = new cc.Vec3(); } }
        cc._decorator.property(cc.Vec3)(VectorRecord.prototype, 'vector'); cc._decorator.ccclass('PrefabDefaultsVectorRecord')(VectorRecord);
        const vectorAsset = new cc.Prefab(); assets.push(vectorAsset); vectorAsset.data = new VectorRecord();
        const coordinate = () => { throw Error('coordinate must not be invoked'); }; vectorAsset.data.vector.x = coordinate;
        const vectorAttrs = cc.cclegacy.Class.Attr.getClassAttrs(VectorRecord), vectorDefinition = vectorAttrs['vector$_$default'];
        vectorAttrs['vector$_$default'] = null;
        try { call('callable-coordinate-compile', () => vectorAsset.compileCreateFunction()); save('callable-coordinate-compile'); }
        finally { vectorAttrs['vector$_$default'] = vectorDefinition; }
        call('callable-coordinate-copy', () => { const clone = vectorAsset._doInstantiate(); check(clone.vector.x === coordinate && clone.vector.y === 0 && clone.vector.z === 0, 'function coordinate uses scalar constructor overload'); }); save('callable-coordinate-copy');
        driver.action = driver.result = null;
        for (const node of nodes.reverse()) if (cc.isValid(node)) node._destroyImmediate();
        for (const asset of assets) asset.destroy(); director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'sample-2.json' : 'sample-1.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ restarted, observations, results }), sampleFile); console.log('PREFAB_DEFAULTS ' + JSON.stringify({ sampleFile }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
