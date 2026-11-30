function installPrefabPlanOwnershipFixture(cc) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Prefab plan ownership'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('PREFAB_PLAN_OWNERSHIP_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const marker = jsb.fileUtils.getWritablePath() + 'prefab-plan-ownership-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const check = (value, message) => { if (!value) throw Error(message); };
        const collect = async () => { for (let i = 0; i < 8; ++i) { await new Promise(resolve => setTimeout(resolve, 0)); jsb.garbageCollect(); } };
        const results = [], instances = [], raw = Symbol('cached constructor'), gone = refs => refs.every(ref => !ref.deref());
        let constructors = 0, fail = false, collectInConstructor = false;
        class User extends cc.Component {
            constructor() { super(); instances.push(new WeakRef(this)); ++constructors; this.number = 0; this.peer = null; this.bag = null; if (collectInConstructor) jsb.garbageCollect(); if (fail) throw raw; }
        }
        for (const name of ['number', 'peer', 'bag']) cc._decorator.property()(User.prototype, name);
        cc._decorator.ccclass('PrefabPlanOwnershipUser')(User);
        director.pause();
        if (restarted) {
            const previous = JSON.parse(jsb.fileUtils.getStringFromFile(marker));
            check(nativePrefabPlanClaim('count', previous.claim) === 1 && nativePrefabPlanClaim('invoke', previous.claim) === false, 'previous VM metadata is invalidated while native cache remains safe');
            nativePrefabPlanClaim('release', previous.claim);
        }
        function make(action) {
            const node = new cc.Node('snapshot'), user = node.addComponent(User), prefab = new cc.Prefab();
            node.active = false; prefab.data = node;
            user.number = 17; user.peer = node; user.bag = { value: 19 }; user.bag.self = user.bag;
            const info = new cc.cclegacy._PrefabInfo(); info.root = node; info.asset = prefab; node._prefab = info;
            const before = constructors; prefab.compileCreateFunction(); check(constructors === before, 'capture never invokes actual user constructor');
            const fn = prefab._createFunction, claim = action ? nativePrefabPlanClaim(action, fn) : null;
            user.number = 31; user.bag.value = 37; prefab.data = null;
            return { claim, refs: [prefab, node, user, fn].map(value => new WeakRef(value)) };
        }
        function invoke(claim) {
            const before = constructors, node = nativePrefabPlanClaim('invoke', claim), user = node.getComponent(User);
            check(constructors === before + 1 && user.node === node && user.number === 17 && user.peer === node && user.bag.value === 19 && user.bag.self === user.bag, 'actual script identity, snapshot values and remapped references');
            node._destroyImmediate();
        }
        const abandoned = make(null); await collect(); check(gone(abandoned.refs), 'cache and script graph cycle collects'); results.push('cycle');
        const held = make('retain'); await collect();
        check(held.refs[0].deref() && !held.refs[1].deref() && !held.refs[2].deref() && held.refs[3].deref() && nativePrefabPlanClaim('count', held.claim) === 2, 'raw native Cache claim preserves function and captured assets without original template');
        invoke(held.claim); results.push('native-retain');
        fail = true;
        try { nativePrefabPlanClaim('invoke', held.claim); check(false, 'missing original exception'); } catch (error) { check(error === raw, 'original user exception identity'); }
        fail = false; check(nativePrefabPlanClaim('count', held.claim) === 2, 'failed invocation releases in-flight claim');
        collectInConstructor = true; invoke(held.claim); collectInConstructor = false;
        check(nativePrefabPlanClaim('count', held.claim) === 2, 'GC during constructor balances in-flight claim'); results.push('exception-and-reentrant-gc');
        await collect(); check(gone(instances), 'retained cache does not retain successful or failed user instances');
        nativePrefabPlanClaim('release', held.claim); await collect(); check(gone(held.refs), 'native release makes complete script/cache cycle collectible'); results.push('native-release');
        let across = null;
        if (!restarted) { across = make('retainAcrossVM'); await collect(); check(nativePrefabPlanClaim('count', across.claim) === 2, 'native cache retained until VM cleanup'); }
        director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'sample-2.json' : 'sample-1.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ restarted, results, previousVMExpired: restarted }), sampleFile); console.log('PREFAB_PLAN_OWNERSHIP ' + JSON.stringify({ sampleFile }));
        if (!restarted) { jsb.fileUtils.writeStringToFile(JSON.stringify({ claim: across.claim }), marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
