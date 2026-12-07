ccObjectLifecycleCaseNames = () => ['r7-component-entrypoints', 'r7-reject-old-scene', 'r7-reject-old-prefab'];

runCCObjectLifecycleCase = function (cc, caseName) {
    const { Node, Component, UIOpacity, director } = cc;
    const ObjectType = cc.Object || globalThis.cc.Object;
    const trace = [];
    const states = {};
    const check = (condition, message) => { if (!condition) throw Error(message); };
    const rejected = (action, pattern) => {
        try { action(); } catch (error) {
            check(pattern.test(String(error.message)), String(error));
            return true;
        }
        throw Error('operation unexpectedly succeeded');
    };
    director.pause();
    class LegacyUserComponent extends Component {}
    const id = 'a3AsW2jP9K02legacyUserComponent';
    if (caseName === 'r7-component-entrypoints') {
        const owner = new Node('entrypoints');
        LegacyUserComponent._requireComponent = UIOpacity;
        states.constructRejected = rejected(() => new LegacyUserComponent(), /User-defined components/);
        states.decorateRejected = rejected(() => cc._decorator.ccclass('LegacyUserComponent')(LegacyUserComponent), /Cannot register/);
        states.registerRejected = rejected(() => cc.js._setClassId(id, LegacyUserComponent), /Cannot register/);
        states.unregistered = cc.js.getClassById(id) === undefined;
        let allocated;
        try { allocated = jsb.Node._createScriptComponent(id, 0); } catch { /* old bindings may throw */ }
        states.privateFactoryClosed = allocated === undefined;
        states.addRejected = rejected(() => owner.addComponent(LegacyUserComponent), /User-defined or unsupported/);
        states.noDependencyAttached = owner.components.length === 0;
        states.boundMountRejected = owner._mountComponent(Object.create(LegacyUserComponent.prototype), 255) === false;
        class RegularData {}
        cc._decorator.ccclass('RegularData')(RegularData);
        states.ordinaryRegistration = cc.js.getClassByName('RegularData') === RegularData;
        const opacity = owner.addComponent(UIOpacity);
        opacity.opacity = 83;
        states.publicAPI = owner.getComponent(UIOpacity) === opacity && owner.components[0].opacity === 83;
        const sprite = owner.addComponent(cc.Sprite);
        states.spriteBindingConstructor = owner.getComponent(cc.Sprite) === sprite;
        let hookReads = 0;
        const hookNames = ['__preload', 'onLoad', 'onEnable', 'onDisable', 'onDestroy', 'start', 'update', 'lateUpdate',
            'internalStart', 'internalUpdate', 'internalLateUpdate', 'internalOnDestroy'];
        for (const name of hookNames) {
            Object.defineProperty(opacity, name, { configurable: true, get () {
                ++hookReads;
                throw Error('Native component read a script lifecycle hook: ' + name);
            } });
        }
        director.getScene().addChild(owner);
        opacity.enabled = false;
        opacity.enabled = true;
        owner.destroy();
        ObjectType._deferredDestroy();
        states.noScriptHookQueries = hookReads === 0;
    } else {
        const current = director.getScene();
        const originalChildren = [...current.children];
        const wasCloning = cc.game._isCloning;
        const scene = caseName === 'r7-reject-old-scene';
        const oldGraph = (withUser) => [
            scene
                ? { __type__: 'cc.SceneAsset', _name: 'old-scene', scene: { __id__: 1 } }
                : { __type__: 'cc.Prefab', _name: 'old-prefab', data: { __id__: 1 } },
            {
                __type__: scene ? 'cc.Scene' : 'cc.Node',
                _name: 'old-root', _children: [],
                _components: withUser ? [{ __id__: 2 }, { __id__: 3 }] : [{ __id__: 2 }],
            },
            { __type__: 'cc.UIOpacity', node: { __id__: 1 }, _opacity: 94 },
            ...(withUser ? [{ __type__: id, node: { __id__: 1 } }] : []),
        ];
        const parse = (data) => {
            let result;
            cc.assetManager.parser.parseImport(data, {}, (error, asset) => { result = { error, asset }; });
            check(result, 'import parser did not respond');
            return result;
        };
        const pattern = new RegExp(id);
        states.publicDeserializeRejected = rejected(() => cc.deserialize(JSON.stringify(oldGraph(true))), pattern);
        const failed = parse(oldGraph(true));
        states.assetImportRejected = pattern.test(failed.error?.message) && failed.asset == null;
        if (scene) {
            const config = JSON.parse(jsb.fileUtils.getStringFromFile('assets/main/cc.config.json'));
            const exportedId = Object.values(config.scenes)[0];
            const path = 'assets/main/import/' + exportedId.slice(0, 2) + '/' + exportedId + '.json';
            const compiled = JSON.parse(jsb.fileUtils.getStringFromFile(path));
            const exportedComponentId = '2768fg9y79HRb2uMwJMsTuZ';
            check(compiled[3].some(layout => layout[0] === exportedComponentId), 'legacy exported scene component ID');
            const exported = parse(compiled);
            states.exportedSceneRejected = exported.error?.message.includes(exportedComponentId) && exported.asset == null;
        }
        // An older script registry may still resolve the ID. The component
        // must be rejected before its constructor can run.
        let userConstructed = false;
        class RegisteredLegacyComponent extends Component {
            constructor () {
                userConstructed = true;
                super();
            }
        }
        states.legacyClassFinderRejected = rejected(() => cc.deserialize(oldGraph(true), undefined, {
            classFinder: type => type === id ? RegisteredLegacyComponent : cc.js.getClassById(type),
        }), pattern);
        states.userConstructorSkipped = !userConstructed;
        states.sceneUnchanged = director.getScene() === current && originalChildren.every((node, i) => current.children[i] === node)
            && originalChildren.length === current.children.length;
        states.cloningRestored = cc.game._isCloning === wasCloning;
        const recovered = parse(oldGraph(false));
        check(!recovered.error, String(recovered.error));
        const graph = scene ? recovered.asset.scene : recovered.asset.data;
        const opacity = graph.getComponent(UIOpacity);
        states.recoveredObjectGraph = graph.components.length === 1 && opacity.node === graph && opacity.opacity === 94;
        if (!scene) {
            const instance = cc.instantiate(recovered.asset);
            states.recoveredPrefabInstance = instance !== graph && instance.getComponent(UIOpacity).opacity === 94;
            instance.destroy();
        }
        graph.destroy();
        recovered.asset.destroy();
        ObjectType._deferredDestroy();
    }
    for (const [name, passed] of Object.entries(states)) check(passed === true, name);
    return { case: caseName, status: 'observed', trace, states };
};
