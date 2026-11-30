function installPrefabBindingFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Prefab binding'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('PREFAB_BINDING_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const native = mode === 'ON', bound = cc.Prefab === jsb.Prefab, observations = [], results = [], trace = [], nodes = [], assets = [];
        const marker = jsb.fileUtils.getWritablePath() + 'prefab-binding-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const raw = Symbol('prefab error'), token = {}, proto = cc.Prefab.prototype; director.pause();
        const check = (value, message) => { if (!value) throw Error(message); };
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const outcome = attempt(name, action); if (outcome.threw) throw outcome.error; return outcome.value; };
        const save = name => results.push({ name, trace: trace.splice(0) });
        const asset = call('new', () => new cc.Prefab()); assets.push(asset);
        check(asset instanceof cc.Asset && asset instanceof cc.Prefab && asset.constructor === cc.Prefab, 'public inheritance and identity');
        check(cc.Prefab === cc.cclegacy.Prefab && cc.js.getClassByName('cc.Prefab') === cc.Prefab && cc.js.getClassById('cc.Prefab') === cc.Prefab, 'canonical registration');
        check(asset.data === null && asset.optimizationPolicy === 0 && asset.persistent === false && asset._instantiatedTimes === 0 && asset._createFunction === null, 'defaults'); save('new');
        check(attempt('no-new', () => cc.Prefab()).error instanceof TypeError, 'class requires new'); save('no-new');
        class DerivedPrefab extends cc.Prefab { constructor() { super(); trace.push('derived'); this.custom = 17; } }
        const derived = call('derived', () => new DerivedPrefab()); assets.push(derived);
        check(derived instanceof DerivedPrefab && derived instanceof cc.Prefab && derived.custom === 17 && derived.data === null, 'actual derived prototype and constructor'); save('derived');
        check(['getData', 'setData', 'getOptimizationPolicy', 'setOptimizationPolicy', 'isPersistent', 'setPersistent', 'setDataChangedCallback', 'NodeCloneContext'].every(name => !(name in proto)), 'implementation entry points stay hidden');
        call('data', () => { const node = new cc.Node('template'); nodes.push(node); asset.data = node; check(asset.data === node && asset.validate(), 'same template wrapper'); }); save('data');
        call('data-values', () => { for (const value of [undefined, token, 0, '', null]) { asset.data = value; check(asset.data === value && asset.validate() === Boolean(value), 'raw non-Node compatibility'); } }); save('data-values');
        call('policy', () => { asset.optimizationPolicy = 2; asset.persistent = true; check(asset.optimizationPolicy === 2 && asset.persistent, 'native policy and persistence'); }); save('policy');
        call('init-default', () => asset.initDefault('prefab-binding-default'));
        check(asset._uuid === 'prefab-binding-default' && asset.isDefault && asset.data.name === '(Missing Node)' && asset.data._prefab.asset === asset && asset.data._prefab.root === asset.data, 'default metadata'); nodes.push(asset.data); save('init-default');
        call('on-loaded', () => asset.onLoaded()); check(asset.data._prefab.asset === asset, 'loading preserves template links'); save('on-loaded');
        const parent = cc.Asset.prototype, descriptor = Object.getOwnPropertyDescriptor(parent, 'initDefault');
        Object.defineProperty(parent, 'initDefault', { configurable: true, value() { trace.push('parent-error'); throw raw; } });
        try { check(attempt('init-error', () => asset.initDefault('failed')).error === raw, 'actual parent override error'); save('init-error'); }
        finally { Object.defineProperty(parent, 'initDefault', descriptor); }
        check(call('borrowed-validate', () => proto.validate.call({ data: token })), 'borrowed truthiness'); save('borrowed-validate');
        check(attempt('validate-error', () => proto.validate.call({ get data() { throw raw; } })).error === raw, 'original data getter error'); save('validate-error');
        const fakeData = { _instantiate(...args) { trace.push('node:' + args.length); check(this === fakeData, 'node method receiver'); return token; } };
        const fake = { data: fakeData, optimizationPolicy: 1, _instantiatedTimes: 0 };
        call('single-control', () => { check(proto._instantiate.call(fake) === token && fake._instantiatedTimes === 1, 'single result and counter'); }); save('single-control');
        fake.optimizationPolicy = 0; fake._instantiatedTimes = '1'; fake._doInstantiate = function () { trace.push('compiled'); check(this === fake, 'compiled receiver'); return token; };
        call('auto-control', () => { check(proto._instantiate.call(fake) === token && fake._instantiatedTimes === 2, 'addition then numeric increment'); }); check(trace.join() === 'compiled,node:1', 'cached branch and restoration'); save('auto-control');
        fake._doInstantiate = () => { throw raw; }; fake.optimizationPolicy = 2;
        check(attempt('instantiate-error', () => proto._instantiate.call(fake)).error === raw && fake._instantiatedTimes === 2, 'failure does not advance count'); save('instantiate-error');
        const restored = call('deserialize', () => cc.deserialize([
            { __type__: 'cc.Prefab', _name: 'restored', data: { __id__: 1 }, optimizationPolicy: 1, persistent: true },
            { __type__: 'cc.Node', _name: 'restored-node', _children: [], _components: [] },
        ])); assets.push(restored); nodes.push(restored.data);
        check(restored instanceof cc.Prefab && restored.name === 'restored' && restored.data instanceof cc.Node && restored.data.name === 'restored-node' && restored.persistent, 'thin shell serialization metadata'); save('deserialize');
        class User extends cc.Component { constructor() { super(); this.peer = null; } }
        cc._decorator.property(cc.Node)(User.prototype, 'peer'); cc._decorator.ccclass('PrefabBindingUser')(User);
        const collect = async () => { driver.action = driver.result = null; for (let i = 0; i < 7; ++i) { await new Promise(resolve => setTimeout(resolve, 0)); jsb.garbageCollect(); } };
        const key = 'prefab-binding-cache';
        function cachedTemplate() {
            const prefab = new cc.Prefab(), node = new cc.Node('cache-held'); node.payload = token; prefab.data = node;
            cc.assetManager.assets.add(key, prefab); return [new WeakRef(prefab), new WeakRef(node)];
        }
        const cached = cachedTemplate(); await collect();
        check(cached.every(ref => ref.deref()) && cc.assetManager.assets.get(key).data.payload === token, 'native cache keeps asset and template fields');
        cc.assetManager.assets.get(key).data = null; cc.assetManager.assets.remove(key); await collect();
        check(cached.every(ref => !ref.deref()), 'cache removal and data detach release wrappers');
        function cycle(script) {
            const prefab = new cc.Prefab(), node = new cc.Node('cycle'); prefab.data = node;
            const info = new cc.cclegacy._PrefabInfo(); info.asset = prefab; info.root = node; node._prefab = info;
            if (script) node.addComponent(User).peer = node;
            return [new WeakRef(prefab), new WeakRef(node)];
        }
        const plain = cycle(false); await collect(); check(plain.every(ref => !ref.deref()), 'plain asset/template cycle is collectible');
        const scripted = cycle(true); await collect();
        const scriptedCycleRetained = scripted.some(ref => ref.deref());
        if (scriptedCycleRetained) { scripted[1].deref()?._destroyImmediate(); scripted[0].deref()?.destroy(); }
        for (const node of nodes) if (cc.isValid(node)) node._destroyImmediate();
        for (const prefab of assets) prefab.destroy(); director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'sample-2.json' : 'sample-1.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ native, restarted, observations, results, diagnostics: { bound, scriptedCycleRetained } }), sampleFile);
        console.log('PREFAB_BINDING ' + JSON.stringify({ sampleFile }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
