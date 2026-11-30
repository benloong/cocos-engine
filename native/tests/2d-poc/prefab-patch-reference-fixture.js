function installPrefabPatchReferenceFixture(cc) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Prefab patch reference'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('PREFAB_PATCH_REFERENCE_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const marker = jsb.fileUtils.getWritablePath() + 'prefab-patch-reference-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const observations = [], results = [], nodes = [], assets = [], check = (value, message) => { if (!value) throw Error(message); };
        let modified = false, nodeConstructors = 0, scriptConstructors = 0;
        class UserNode extends cc.Node {
            constructor() {
                super(); ++nodeConstructors; if (!modified) this.name = '';
                if (modified) { this.name = 'constructor'; this.active = false; this.layer = 1 << 24; this.setPosition(13, 17, 19); this.setScale(2, 3, 4); this.setRotation(0.1, 0.2, 0.3, 0.9); this.addChild(new cc.Node('constructor child')); this.addComponent(cc.UITransform)._name = 'constructor component'; }
            }
        }
        class User extends cc.Component { constructor() { super(); ++scriptConstructors; if (modified) { this.enabled = false; this._name = 'constructor component'; } } }
        cc._decorator.ccclass('PrefabPatchReferenceNode')(UserNode); cc._decorator.ccclass('PrefabPatchReferenceUser')(User);
        const driver = { invoke() { this.action(); } }, call = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); };
        director.pause();
        const source = new UserNode(); nodes.push(source); source.setPosition(0.0000005, 0, 0);
        function prefab(node) { const asset = new cc.Prefab(); assets.push(asset); asset.data = node; asset.optimizationPolicy = cc.Prefab.OptimizationPolicy.MULTI_INSTANCE; const info = new cc.cclegacy._PrefabInfo(); info.root = node; info.asset = asset; node._prefab = info; return asset; }
        const asset = prefab(source), before = nodeConstructors;
        call('default-compile', () => asset.compileCreateFunction()); check(nodeConstructors === before, 'compile never invokes user Node constructor');
        modified = true;
        call('default-copy', () => {
            const node = cc.instantiate(asset); nodes.push(node);
            check(nodeConstructors === before + 1 && node.name === 'constructor' && !node.active && node.layer === (1 << 24), 'default scalar omission');
            check(node.position.x === 13 && node.position.y === 17 && node.position.z === 19 && node.scale.y === 3, 'default tuple omission');
            check(node.children.length === 1 && node.children[0].name === 'constructor child' && node.components.length === 1 && node.getComponent(cc.UITransform)._name === 'constructor component', 'empty array omission');
        }); results.push('default-state-and-topology');
        source.name = 'stored'; source.active = false; source.layer = 7; source.setPosition(5, 0.0000005, 0); source.setScale(7, 1, 1); source.setRotation(2, 0, 0, 1);
        source.addChild(new cc.Node('stored child')); source.addComponent(cc.UITransform)._name = 'stored component';
        call('nondefault-compile', () => asset.compileCreateFunction());
        call('nondefault-copy', () => {
            const node = cc.instantiate(asset); nodes.push(node);
            check(node.name === 'stored' && !node.active && node.layer === 7 && node.position.x === 5 && Math.abs(node.position.y - 0.0000005) < 1e-10 && node.position.z === 19 && node.scale.x === 7 && node.scale.y === 3 && node.scale.z === 4, 'non-default scalar and component patches');
            check(node.rotation.x === 2 && Math.abs(node.rotation.y - 0.2) < 1e-5 && Math.abs(node.rotation.w - 0.9) < 1e-5, 'quaternion component patch');
            check(node.children.length === 1 && node.children[0].name === 'stored child' && node.components.length === 1 && node.getComponent(cc.UITransform)._name === 'stored component', 'nonempty arrays replace constructor topology');
        }); results.push('nondefault-patches');
        const parent = new cc.Node('existing parent'), redirect = new cc.Node('existing root'), oldChild = new cc.Node('old child'); nodes.push(parent, redirect, oldChild); parent.addChild(redirect); redirect.addChild(oldChild); redirect.active = false; redirect.setPosition(8, 9, 10);
        const redirectConstructors = nodeConstructors;
        call('redirect', () => {
            check(asset._doInstantiate(redirect) === redirect && nodeConstructors === redirectConstructors, 'redirect reuses identity and skips root constructor');
            check(redirect.parent === parent && redirect.position.x === 5 && redirect.position.z === 10 && redirect.children.length === 1 && redirect.children[0].name === 'stored child' && redirect.getComponent(cc.UITransform)._name === 'stored component', 'redirected parent, component patches and topology');
            check(redirect._prefab.root === redirect && redirect._prefab.asset === asset, 'redirected native graph metadata');
        }); results.push('redirected-root');
        modified = false; const scriptNode = new cc.Node('script'); nodes.push(scriptNode); scriptNode.addComponent(User); const scriptAsset = prefab(scriptNode), scriptBefore = scriptConstructors;
        call('script-compile', () => scriptAsset.compileCreateFunction()); check(scriptConstructors === scriptBefore, 'compile never invokes user script constructor'); modified = true;
        call('script-copy', () => { const node = cc.instantiate(scriptAsset); nodes.push(node); check(scriptConstructors === scriptBefore + 1 && !node.getComponent(User).enabled && node.getComponent(User)._name === 'constructor component', 'script default base fields preserve actual constructor state'); }); results.push('script-base-fields');
        driver.action = null; for (const node of nodes.reverse()) node._destroyImmediate(); for (const asset of assets) asset.destroy(); director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'sample-2.json' : 'sample-1.json'); jsb.fileUtils.writeStringToFile(JSON.stringify({ restarted, observations, results }), sampleFile); console.log('PREFAB_PATCH_REFERENCE ' + JSON.stringify({ sampleFile }));
        if (!restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
