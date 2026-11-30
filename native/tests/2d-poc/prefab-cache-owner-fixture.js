function installPrefabCacheOwnerFixture(cc) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Prefab cache owner'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('PREFAB_CACHE_OWNER_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const marker = jsb.fileUtils.getWritablePath() + 'prefab-cache-owner-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const results = [], nodes = [], assets = [], check = (value, message) => { if (!value) throw Error(message); };
        let fail = false; const raw = Symbol('cache owner constructor');
        class User extends cc.Component { constructor() { super(); this.number = 0; this.peer = null; if (fail) throw raw; } }
        for (const name of ['number','peer']) cc._decorator.property()(User.prototype,name); cc._decorator.ccclass('PrefabCacheOwnerUser')(User);
        const collect = async () => { for(let i=0;i<8;++i){await new Promise(resolve=>setTimeout(resolve,0));jsb.garbageCollect();} };
        const make = name => {
            const root = new cc.Node(name); root.active = false; nodes.push(root);
            root.addComponent(User).number = 17; root.getComponent(User).peer = root; root.setPosition(5,6,7);
            const child = new cc.Node('child'); root.addChild(child); child.addComponent(cc.UIOpacity).opacity = 73;
            const prefab = new cc.Prefab(); assets.push(prefab); prefab.data = root; prefab.optimizationPolicy = cc.Prefab.OptimizationPolicy.MULTI_INSTANCE;
            const info = new cc.cclegacy._PrefabInfo(); info.root = root; info.asset = prefab; root._prefab = info;
            prefab.compileCreateFunction(); return {root,prefab};
        };
        director.pause();
        const first = make('compiled'); check(nativePrefabPlanClaim('prefabCache',first.prefab), 'creating function and C++ Prefab own the same Cache');
        const claim = nativePrefabPlanClaim('retain', first.prefab._createFunction);
        check(nativePrefabPlanClaim('owners',claim) === 1 && nativePrefabPlanClaim('count',claim) === 2, 'asset ownership does not masquerade as an external root');
        first.root.name = 'changed'; first.root.getComponent(User).number = 31; first.root.setPosition(9,9,9);
        const inspect = node => { nodes.push(node); const user=node.getComponent(User); check(node.name==='compiled' && user.number===17 && user.peer===node && user.node===node && node.children.length===1 && node.children[0].getComponent(cc.UIOpacity).opacity===73 && node.position.x===5, 'C++ entry executes snapshot, actual script, native topology and configuration'); };
        inspect(nativePrefabPlanClaim('instantiatePrefab',first.prefab)); check(first.prefab._instantiatedTimes===1,'C++ successful count');
        fail=true; try { nativePrefabPlanClaim('instantiatePrefab',first.prefab); check(false,'missing constructor error'); } catch(error) { check(error===raw,'C++ entry preserves original constructor exception'); } finally {fail=false;}
        check(first.prefab._instantiatedTimes===1,'C++ failed call does not advance count'); results.push('cpp-entry');
        const second=make('second'); second.prefab._createFunction=first.prefab._createFunction;
        check(nativePrefabPlanClaim('prefabCache',second.prefab) && nativePrefabPlanClaim('owners',claim)===2,'shared creating function has two native asset owners');
        second.prefab._createFunction=null; await collect(); check(nativePrefabPlanClaim('owners',claim)===1,'ordinary assignment detaches old owner');
        first.prefab._createFunction=null; await collect(); check(nativePrefabPlanClaim('owners',claim)===0,'null detaches last graph owner');
        inspect(nativePrefabPlanClaim('invoke',claim)); results.push('shared-and-detached');
        first.prefab._createFunction = 1; first.prefab.compileCreateFunction(); check(nativePrefabPlanClaim('prefabCache',first.prefab),'recompile replaces opaque state');
        const currentClaim=nativePrefabPlanClaim('retain',first.prefab._createFunction);
        let gets=0; Object.defineProperty(first.prefab,'_createFunction',{configurable:true,get(){++gets;return null;}});
        await collect(); check(gets===0 && nativePrefabPlanClaim('owners',currentClaim)===0,'GC descriptor synchronization never invokes a user getter');
        delete first.prefab._createFunction;
        nativePrefabPlanClaim('release',currentClaim); nativePrefabPlanClaim('release',claim); results.push('descriptor-override');
        function nativeAsset(){const root=new cc.Node('native asset'),user=root.addComponent(User),prefab=new cc.Prefab();root.active=false;prefab.data=root;user.peer=root;const info=new cc.cclegacy._PrefabInfo();info.root=root;info.asset=prefab;root._prefab=info;prefab.compileCreateFunction();return {claim:nativeOwnershipClaim('retain',prefab),refs:[root,user,prefab,prefab._createFunction].map(value=>new WeakRef(value))};}
        const held=nativeAsset();await collect();check(held.refs.every(ref=>ref.deref()),'independent native asset preserves its creating function without an external cache claim');
        let heldNode=held.refs[3].deref()();check(heldNode.getComponent(User).peer===heldNode,'native asset retained plan remains callable');heldNode._destroyImmediate();heldNode=null;
        nativeOwnershipClaim('release',held.claim);await collect();check(held.refs.every(ref=>!ref.deref()),'releasing native asset retires full cache cycle');results.push('native-asset-owner');
        // A cache-only cycle must remain collectible even while its asset has
        // a native cache claim. Independent raw handles are tested separately.
        function cycle(){const root=new cc.Node('cycle'), user=root.addComponent(User), prefab=new cc.Prefab();prefab.data=root;user.peer=root;const info=new cc.cclegacy._PrefabInfo();info.root=root;info.asset=prefab;root._prefab=info;prefab.compileCreateFunction();return [root,user,prefab,prefab._createFunction].map(value=>new WeakRef(value));}
        const refs=cycle(); await collect(); check(refs.every(ref=>!ref.deref()),'complete asset/function/script cycle collects'); results.push('cycle');
        for(const node of nodes.reverse())node._destroyImmediate(); for(const prefab of assets)prefab.destroy();
        director.resume(); const sampleFile=jsb.fileUtils.getWritablePath()+(restarted?'sample-2.json':'sample-1.json');jsb.fileUtils.writeStringToFile(JSON.stringify({restarted,results}),sampleFile);console.log('PREFAB_CACHE_OWNER '+JSON.stringify({sampleFile}));
        if(!restarted){jsb.fileUtils.writeStringToFile('1',marker);director.once(E.END_FRAME,()=>__restartVM());}else cc.game.end();
    }
}
