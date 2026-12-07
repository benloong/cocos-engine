ccObjectLifecycleCaseNames = () => ['r5-scene-asset-handoff', 'r5-scene-asset-deserialize'];

runCCObjectLifecycleCase = function (cc, caseName) {
    const { Scene, SceneAsset, Node, UITransform, director } = cc;
    const CCObject = cc.Object || globalThis.cc?.Object;
    const trace = [];
    const active = director.getScene();
    const fromSerialized = caseName === 'r5-scene-asset-deserialize';
    const asset = fromSerialized ? cc.deserialize([
        { __type__: 'cc.SceneAsset', _name: 'Prepared asset', scene: { __id__: 1 } },
        { __type__: 'cc.Scene', _name: 'Prepared' },
    ]) : new SceneAsset();
    const prepared = fromSerialized ? asset.scene : new Scene('Prepared');
    if (!(asset instanceof SceneAsset) || !(prepared instanceof Scene)) throw Error('SceneAsset did not produce a Scene');
    const child = new Node('Prepared child');
    const transform = child.addComponent(UITransform);
    prepared.addChild(child);
    trace.push(['initial', asset.scene == null, asset.validate(), director.getScene() === active]);
    if (!fromSerialized) asset.scene = prepared;
    trace.push(['prepared', asset.scene === prepared, asset.scene === asset.scene, child.parent === prepared,
        transform.node === child, child.activeInHierarchy, director.getScene() === active]);
    director.runSceneImmediate(asset);
    trace.push(['published', director.getScene() === prepared, child.activeInHierarchy, cc.isValid(active)]);
    asset.destroy();
    trace.push(['asset-pending', asset.scene === prepared, director.getScene() === prepared]);
    CCObject._deferredDestroy();
    trace.push(['asset-committed', asset.scene == null, asset.validate(), cc.isValid(asset), director.getScene() === prepared,
        child.activeInHierarchy, cc.isValid(prepared)]);

    const states = {};
    if (globalThis.jsb && !fromSerialized) {
        if (child.getComponent(UITransform) !== transform || prepared.getComponentInChildren('cc.UITransform') !== transform ||
            prepared.getComponentsInChildren(UITransform)[0] !== transform || prepared.getComponent(UITransform) !== null) {
            throw Error('Generated component queries did not preserve native component identity');
        }
        const renderScene = prepared.renderScene;
        const light = new jsb.DirectionalLight();
        renderScene.setMainLight(light);
        if (renderScene.mainLight !== light || renderScene.getMainLight() !== light) throw Error('RenderScene mainLight did not read the native light');
        renderScene.setMainLight(null);
        if (renderScene.mainLight != null) throw Error('RenderScene mainLight did not clear');
        const probe = new SceneAsset();
        const replacement = new Scene('Replacement');
        probe.scene = prepared;
        states.generatedReadsAfterNativeWrite = probe.scene === prepared;
        probe.setScene(replacement);
        states.generatedReadsAfterNativeWrite = states.generatedReadsAfterNativeWrite && probe.scene === replacement;
        const unrelated = new Node('Unrelated');
        probe.scene = {};
        const preservedAfterPlainObject = probe.scene === replacement;
        probe.scene = unrelated;
        states.assetRetainsSceneAfterBadAssignment = preservedAfterPlainObject && probe.scene === replacement;
        states.scriptSceneSlot = Object.hasOwn(probe, '_scene');
        states.bindingSceneCache = Object.getOwnPropertyNames(probe).some(name => name.startsWith('__cachejs_cc_SceneAsset_'));
        probe.setScene(null);
        states.generatedReadsClearedSlot = probe.scene == null;
        probe.destroy();
        replacement.destroy();
        unrelated.destroy();
        CCObject._deferredDestroy();
    }
    return { case: caseName, status: 'observed', trace, states };
};
