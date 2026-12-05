ccObjectLifecycleCaseNames = () => ['r5-closeout-vm-rebuild'];

runCCObjectLifecycleCase = function (cc, caseName) {
    const { Director, Prefab, Scene, UIOpacity, director } = cc;
    const file = jsb.fileUtils.getWritablePath() + 'r5-scene-vm.json';
    const restarted = jsb.fileUtils.isFileExist(file);
    const data = [
        { sceneAsset: { __id__: 1 }, prefab: { __id__: 3 }, globals: { __id__: 7 } },
        { __type__: 'cc.SceneAsset', _name: 'VM fixture', scene: { __id__: 2 } },
        { __type__: 'cc.Scene', _name: 'recreated', _globals: { __id__: 7 } },
        { __type__: 'cc.Prefab', data: { __id__: 4 } },
        { __type__: 'cc.Node', _name: 'clone', _components: [{ __id__: 5 }], _prefab: { __id__: 6 } },
        { __type__: 'cc.UIOpacity', node: { __id__: 4 }, _opacity: 101 },
        { __type__: 'cc.PrefabInfo', root: { __id__: 4 }, asset: { __id__: 3 }, fileId: 'root' },
        { __type__: 'cc.SceneGlobals', fog: { __id__: 8 } },
        { __type__: 'cc.FogInfo', _fogDensity: 0.375, _fogColor: { __type__: 'cc.Color', r: 35, g: 50, b: 65, a: 255 } },
    ];
    const graph = cc.deserialize(data);
    const { sceneAsset, prefab, globals } = graph;
    const scene = sceneAsset.scene, node = cc.instantiate(prefab), opacity = node.getComponent(UIOpacity);
    scene.addChild(node);
    const before = [prefab instanceof Prefab, scene.globals === globals, prefab.data._prefab.asset === prefab,
        prefab.data._prefab.root === prefab.data, node !== prefab.data, opacity.node === node,
        opacity.opacity, globals.fog.fogColor.r, !opacity.enabledInHierarchy];
    director.runSceneImmediate(sceneAsset);
    const activated = director.getScene() === scene && opacity.enabledInHierarchy;
    director.runSceneImmediate(new Scene('after rebuild'));
    const destroyed = !cc.isValid(scene) && !cc.isValid(node) && !cc.isValid(opacity);
    const current = { before, activated, destroyed };
    if (restarted) {
        const first = JSON.parse(jsb.fileUtils.getStringFromFile(file));
        return { case: caseName, status: 'observed', trace: [first, current], states: { restarted: true } };
    }
    if (!jsb.fileUtils.writeStringToFile(JSON.stringify(current), file)) throw Error('Cannot write VM restart checkpoint');
    director.once(Director.EVENT_END_FRAME, () => __restartVM());
    return new Promise(() => {});
};
