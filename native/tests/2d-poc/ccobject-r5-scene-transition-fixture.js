ccObjectLifecycleCaseNames = () => [
    'r5-scene-persistent-order', 'r5-scene-persistent-registration-reentry', 'r5-scene-load-failure',
    'r5-scene-persist-failure', 'r5-scene-persist-attach-failure', 'r5-scene-before-reentry', 'r5-scene-launched-reentry',
    'r5-scene-launch-failures', 'r5-scene-frame-queue', 'r5-scene-prefab-load', 'r5-scene-bundle-retry',
];

runCCObjectLifecycleCase = function (cc, caseName) {
    const { Scene, SceneAsset, Node, UIOpacity, director, Director, NodeEventType } = cc;
    const BEFORE = Director.EVENT_BEFORE_SCENE_LAUNCH;
    const AFTER = Director.EVENT_AFTER_SCENE_LAUNCH;
    const END = Director.EVENT_END_FRAME;
    const PERSIST = NodeEventType.SCENE_CHANGED_FOR_PERSISTS;
    const DONT_SAVE = (cc.CCObject || globalThis.cc.Object).Flags.DontSave;
    const trace = [];
    const state = () => director.getScene()?.name ?? null;
    const makeScene = (name) => {
        const scene = new Scene(name);
        const child = new Node(name + '-child');
        const opacity = child.addComponent(UIOpacity);
        scene.addChild(child);
        return { scene, child, opacity };
    };
    const source = makeScene('source');
    director.runSceneImmediate(source.scene);
    director.pause();
    const next = makeScene('next');
    const inner = makeScene('inner');
    const before = (scene) => trace.push(['before', scene.name, state(), cc.isValid(source.scene)]);
    const after = (scene) => trace.push(['after', scene.name, state(), cc.isValid(scene)]);
    const launch = ({ scene, opacity }, unload) => director.runSceneImmediate(scene, unload,
        (error, launched) => trace.push(['launched', error === null, launched === scene, state(), opacity.enabledInHierarchy]));
    director.on(BEFORE, before);
    director.on(AFTER, after);
    const fail = (operation) => {
        const failure = Symbol('transition failure');
        let caught = false;
        try { operation(failure); } catch (error) { caught = error === failure; }
        trace.push(['caught', caught, state(), cc.isValid(source.scene), next.opacity.enabledInHierarchy]);
    };

    if (caseName.startsWith('r5-scene-persistent-')) {
        const persistent = new Node('persistent');
        const opacity = persistent.addComponent(UIOpacity);
        source.scene.addChild(persistent);
        director.addPersistRootNode(persistent);
        next.scene._id = source.scene.uuid;
        const duplicate = new Node('duplicate');
        duplicate._id = persistent.uuid;
        duplicate.hideFlags |= DONT_SAVE;
        next.scene.insertChild(duplicate, 0);
        persistent.on(PERSIST, (renderScene) => {
            trace.push(['persist', state(), persistent.parent === source.scene, opacity.enabledInHierarchy, renderScene === next.scene.renderScene]);
            if (caseName.endsWith('reentry')) director.removePersistRootNode(persistent);
        });
        const asset = new SceneAsset();
        asset.scene = next.scene;
        director.runSceneImmediate(asset, () => trace.push(['unload', state(), cc.isValid(source.scene),
            cc.isValid(duplicate), persistent.parent === next.scene, opacity.enabledInHierarchy,
            source.opacity.enabledInHierarchy, next.opacity.enabledInHierarchy]),
        (error, launched) => trace.push(['launch', error === null, launched === next.scene, state()]));
        trace.push(['migrated', persistent.siblingIndex, duplicate.isValid, !!(persistent.hideFlags & DONT_SAVE),
            director.isPersistRootNode(persistent), opacity.enabledInHierarchy, next.scene.children.map((child) => child.name)]);
    } else if (caseName === 'r5-scene-load-failure') {
        const originalLoad = next.scene._load;
        fail((failure) => {
            next.scene._load = () => { throw failure; };
            launch(next);
        });
        next.scene._load = originalLoad;
        launch(next);
    } else if (caseName === 'r5-scene-persist-failure') {
        const first = new Node('first'), second = new Node('second');
        const firstOpacity = first.addComponent(UIOpacity), secondOpacity = second.addComponent(UIOpacity);
        source.scene.addChild(first);
        source.scene.addChild(second);
        director.addPersistRootNode(first);
        director.addPersistRootNode(second);
        fail((failure) => {
            second.once(PERSIST, () => { throw failure; });
            launch(next);
        });
        trace.push(['partial-move', first.parent === next.scene, second.parent === source.scene,
            firstOpacity.enabledInHierarchy, secondOpacity.enabledInHierarchy]);
        launch(next);
        trace.push(['retry-move', first.parent === next.scene, second.parent === next.scene,
            firstOpacity.enabledInHierarchy, secondOpacity.enabledInHierarchy]);
    } else if (caseName === 'r5-scene-persist-attach-failure') {
        const persistent = new Node('persistent');
        const opacity = persistent.addComponent(UIOpacity);
        source.scene.addChild(persistent);
        director.addPersistRootNode(persistent);
        fail((failure) => {
            next.scene.once(NodeEventType.CHILD_ADDED, () => { throw failure; });
            launch(next);
        });
        trace.push(['partial-attachment', persistent.parent === next.scene,
            next.scene.children.includes(persistent), opacity.enabledInHierarchy]);
        launch(next);
        trace.push(['retry-attachment', director.getScene() === next.scene, opacity.enabledInHierarchy]);
    } else if (caseName === 'r5-scene-before-reentry') {
        launch(next, () => {
            trace.push(['outer-unload', state()]);
            launch(inner);
            trace.push(['inner-return', state()]);
        });
        trace.push(['outer-return', state(), inner.opacity.enabledInHierarchy, cc.isValid(inner.scene)]);
    } else if (caseName === 'r5-scene-launched-reentry') {
        director.runSceneImmediate(next.scene, undefined, () => {
            trace.push(['outer-launched', state()]);
            launch(inner);
            trace.push(['inner-return', state()]);
        });
        trace.push(['outer-return', state(), cc.isValid(next.scene)]);
    } else if (caseName === 'r5-scene-launch-failures') {
        fail((failure) => launch(next, () => { throw failure; }));
        fail((failure) => director.runSceneImmediate(next.scene, undefined, () => { throw failure; }));
        launch(inner);
    } else if (caseName === 'r5-scene-frame-queue') {
        director.on(END, () => trace.push(['earlier-end-frame', state()]));
        director.runScene(next.scene, undefined, () => {
            trace.push(['first-queued', state()]);
            director.runScene(inner.scene, undefined, () => trace.push(['next-frame-queued', state()]));
        });
        director.on(END, () => trace.push(['later-end-frame', state()]));
        trace.push(['queued', state()]);
        director.tick(1 / 60);
        trace.push(['first-frame', state()]);
        director.tick(1 / 60);
        trace.push(['second-frame', state()]);
    } else if (caseName === 'r5-scene-prefab-load') {
        const { Prefab } = cc;
        const U = Prefab._utils;
        const template = new Node('template'), child = new Node('leaf');
        const prefab = new Prefab();
        prefab.data = template;
        template.addChild(child);
        child.addComponent(UIOpacity).opacity = 100;
        const info = (node, root, asset, fileId) => {
            const value = Object.assign(new U.PrefabInfo(), { root, asset, fileId });
            node._prefab = value;
            return value;
        };
        info(template, template, prefab, 'root');
        info(child, template, prefab, 'leaf');
        const placeholder = new Node('placeholder');
        next.scene.addChild(placeholder);
        const instance = info(placeholder, placeholder, prefab, 'root').instance = new U.PrefabInstance();
        instance.fileId = 'embedded';
        info(next.scene, next.scene, null, 'scene').nestedPrefabInstanceRoots = [placeholder];
        next.scene._inited = false;
        const prepare = next.scene._load;
        next.scene._load = function () {
            prepare.call(this);
            const expanded = placeholder.children[0];
            trace.push(['prepared', state(), instance.expanded, expanded.getComponent(UIOpacity).opacity,
                expanded.getComponent(UIOpacity).enabledInHierarchy]);
        };
        launch(next);
        trace.push(['active', state(), placeholder.children[0].getComponent(UIOpacity).enabledInHierarchy]);
    } else if (caseName === 'r5-scene-bundle-retry') {
        const name = 'R5 scene fixture';
        const asset = new SceneAsset();
        asset.scene = next.scene;
        let complete;
        const bundle = {
            getSceneInfo: (value) => value === name ? { uuid: 'r5-fixture' } : null,
            loadScene: (_value, callback) => { complete = callback; },
        };
        cc.assetManager.bundles.add(name, bundle);
        const reason = new Error('fixture bundle load failed');
        trace.push(['request', director.loadScene(name, (error) => trace.push(['load-error', error === reason, state()]))]);
        trace.push(['busy', director.loadScene(name), state()]);
        complete(reason);
        trace.push(['retry', director.loadScene(name,
            (error, scene) => trace.push(['bundle-launched', error === null, scene === next.scene, state(), next.opacity.enabledInHierarchy]),
            () => trace.push(['bundle-unload', state()]))]);
        complete(null, asset);
        cc.assetManager.bundles.remove(name);
    }
    return { case: caseName, status: 'observed', trace, states: {} };
};
