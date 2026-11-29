function installPrefabScriptConstructionFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Prefab and script construction'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('PREFAB_SCRIPT_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const native = mode === 'ON', observations = [], results = [], trace = [], nodes = [], assets = [], inventory = [];
        const marker = jsb.fileUtils.getWritablePath() + 'prefab-script-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const raw = Symbol('user construction failure'); director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const save = name => results.push({ name, trace: trace.splice(0) });
        class UserScript extends cc.Component {
            constructor() { super(); trace.push('user-constructor'); this.payload = 17; this.peer = null; }
            onLoad() { trace.push('user-load'); }
            onEnable() { trace.push('user-enable'); }
            onDisable() { trace.push('user-disable'); }
            onDestroy() { trace.push('user-destroy'); }
        }
        cc._decorator.property()(UserScript.prototype, 'payload');
        cc._decorator.property(cc.Node)(UserScript.prototype, 'peer');
        cc._decorator.ccclass('PrefabScriptConstructionUser')(UserScript); trace.length = 0;
        const standalone = call('script-new', () => new UserScript());
        check(standalone instanceof UserScript && standalone instanceof cc.Component && standalone.node === null && standalone.payload === 17, 'standalone user component'); save('script-new');
        const host = new cc.Node('script-source'); host.active = false; nodes.push(host);
        const component = call('script-add', () => host.addComponent(UserScript));
        check(component.node === host && host.getComponent(UserScript) === component, 'mounted script identity'); save('script-add');
        component.payload = 23; component.peer = host;
        const clone = call('script-node-clone', () => cc.instantiate(host)); nodes.push(clone);
        const copied = clone.getComponent(UserScript);
        check(copied && copied !== component && copied.payload === 23 && copied.peer === clone && copied.node === clone, 'script clone fields and self reference'); save('script-clone');
        class AnonymousScript extends cc.Component {}
        const anonymous = call('script-anonymous-new', () => new AnonymousScript());
        check(anonymous instanceof AnonymousScript && typeof anonymous.uuid === 'string', 'anonymous component identity'); save('anonymous');
        class FailedScript extends cc.Component { constructor() { super(); trace.push('failed-user-constructor'); throw raw; } }
        cc._decorator.ccclass('PrefabScriptConstructionFailure')(FailedScript);
        check(attempt('script-user-constructor-error', () => new FailedScript()).error === raw, 'raw user constructor failure'); save('script-error');
        class DerivedScript extends UserScript { constructor() { super(); trace.push('derived-user-constructor'); } }
        cc._decorator.ccclass('PrefabScriptConstructionDerived')(DerivedScript);
        const derived = call('script-derived-new', () => new DerivedScript());
        check(derived instanceof DerivedScript && derived instanceof UserScript, 'derived script identity'); save('derived');
        const prefab = call('prefab-new', () => new cc.Prefab()); assets.push(prefab);
        prefab.data = host; prefab.name = 'runtime-prefab';
        const info = new cc.cclegacy._PrefabInfo(); info.asset = prefab; info.root = host; host._prefab = info;
        check(call('prefab-validate', () => prefab.validate()), 'prefab data validation'); save('prefab');
        let lastPrefab = prefab;
        for (const policy of ['SINGLE_INSTANCE', 'MULTI_INSTANCE', 'AUTO']) {
            const current = policy === 'SINGLE_INSTANCE' ? prefab : call('prefab-new-' + policy, () => new cc.Prefab());
            if (current !== prefab) assets.push(current);
            current.data = host; current.name = 'runtime-prefab'; current.optimizationPolicy = cc.Prefab.OptimizationPolicy[policy];
            info.asset = current;
            for (let index = 0; index < 4; ++index) {
                const value = call('prefab-' + policy + '-' + index, () => cc.instantiate(current)); nodes.push(value);
                const script = value.getComponent(UserScript);
                check(value !== host && value.parent === null && script.node === value && script.peer === value && script.payload === 23, 'prefab script/reference identity');
                save(policy);
            }
            // Existing private storage is diagnostic, not a script API contract.
            inventory.push({ policy, scriptCreateFunction: typeof current._createFunction === 'function' }); lastPrefab = current;
        }
        let delivered;
        call('prefab-create-node', () => lastPrefab.createNode((error, node) => { check(error === null, 'createNode error'); trace.push('create-node-callback'); delivered = node; }));
        check(delivered?.name === 'runtime-prefab' && delivered.getComponent(UserScript), 'createNode result/name'); nodes.push(delivered); save('create-node');
        const validate = cc.Prefab.prototype.validate;
        check(call('prefab-borrowed-validate', () => validate.call({ data: {} })) === true, 'borrowed validate truthiness');
        const dataError = { get data() { throw raw; } };
        check(attempt('prefab-data-getter-error', () => validate.call(dataError)).error === raw, 'raw data getter');
        driver.action = driver.result = null;
        for (const node of nodes.reverse()) if (cc.isValid(node)) node._destroyImmediate();
        // Unmounted script objects are released with this VM. The legacy
        // Component pre-destroy hook requires an owner Node.
        for (const asset of assets) asset.destroy(); director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'sample-2.json' : 'sample-1.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ native, restarted, observations, results, inventory }), sampleFile);
        console.log('PREFAB_SCRIPT ' + JSON.stringify({ sampleFile }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
