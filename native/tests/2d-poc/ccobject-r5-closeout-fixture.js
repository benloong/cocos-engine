ccObjectLifecycleCaseNames = () => [
    'r5-closeout-prefab-construction', 'r5-closeout-prefab-remove', 'r5-closeout-prefab-deep',
    'r5-closeout-bundle-load-only', 'r5-closeout-scene-assembly-error',
    'r5-closeout-queued-cancel', 'r5-closeout-scene-deactivate-error',
];

runCCObjectLifecycleCase = async function (cc, caseName) {
    const { AssetManager, assetManager, Director, Node, NodeEventType, Prefab, Scene, SceneAsset, UIOpacity, director } = cc;
    const trace = [], states = {};
    const failure = Symbol('R5 preparation failure');
    const result = () => ({ case: caseName, status: 'observed', trace, states });
    const catchesOriginal = (operation) => {
        try { operation(); } catch (error) { return error === failure; }
        return false;
    };
    director.pause();

    if (caseName === 'r5-closeout-prefab-deep') {
        const prefab = new Prefab(), root = prefab.data = new Node('root');
        let tail = root;
        for (let i = 1; i <= 128; ++i) {
            const child = new Node(String(i));
            tail.addChild(child);
            tail = child;
        }
        tail.addComponent(UIOpacity).opacity = 180;
        const clone = cc.instantiate(prefab);
        let depth = 0, owned = true, copied = clone;
        while (copied.children.length) {
            const child = copied.children[0];
            owned &&= child.parent === copied;
            copied = child;
            ++depth;
        }
        const opacity = copied.getComponent(UIOpacity);
        trace.push(['clone', depth, owned, copied !== tail, copied.name, opacity.node === copied, opacity.opacity, !opacity.enabledInHierarchy]);
        director.getScene().addChild(clone);
        trace.push(['attached', opacity.enabledInHierarchy]);
        clone.destroy();
        (cc.Object || globalThis.cc.Object)._deferredDestroy();
        trace.push(['destroyed', !cc.isValid(clone), !cc.isValid(copied), !cc.isValid(opacity), cc.isValid(tail)]);
        prefab.optimizationPolicy = Prefab.OptimizationPolicy.MULTI_INSTANCE;
        const cached = cc.instantiate(prefab);
        const cachedAgain = cc.instantiate(prefab);
        let end = cached, again = cachedAgain;
        for (let i = 0; i < depth; ++i) {
            end = end.children[0];
            again = again.children[0];
        }
        trace.push(['cached', end !== again && end !== tail, end.getComponent(UIOpacity).opacity, again.getComponent(UIOpacity).opacity]);
        return result();
    }

    if (caseName.startsWith('r5-closeout-prefab-')) {
        const U = Prefab._utils;
        const info = (node, asset, fileId) => {
            const value = Object.assign(new U.PrefabInfo(), { asset, root: node, fileId });
            node._prefab = value;
            return value;
        };
        const inner = new Prefab(), outer = new Prefab();
        const template = inner.data = new Node('template');
        const leaf = new Node('leaf');
        template.addChild(leaf);
        info(template, inner, 'template');
        info(leaf, inner, 'leaf');
        leaf.addComponent(UIOpacity).__prefab = Object.assign(new U.CompPrefabInfo(), { fileId: 'removed' });
        const outerRoot = outer.data = new Node('outer');
        const placeholder = new Node('placeholder');
        outerRoot.addChild(placeholder);
        info(outerRoot, outer, 'outer').nestedPrefabInstanceRoots = [placeholder];
        const record = info(placeholder, inner, 'template').instance = new U.PrefabInstance();
        record.fileId = 'nested';
        const initialMap = record.targetMap;
        let clone, removed, errorUnchanged;
        if (caseName.endsWith('construction')) {
            const original = inner._doInstantiate;
            const wasCloning = cc.game._isCloning;
            inner._doInstantiate = function (root) {
                original.call(this, root);
                clone = root.children[0];
                throw failure;
            };
            errorUnchanged = catchesOriginal(() => outer.onLoaded());
            states.cloningRestored = cc.game._isCloning === wasCloning;
            cc.game._isCloning = wasCloning;
            inner._doInstantiate = original;
        } else {
            record.removedComponents = [Object.assign(new U.TargetInfo(), { localID: ['removed'] })];
            record.propertyOverrides = [{
                targetInfo: Object.assign(new U.TargetInfo(), { localID: ['leaf'] }),
                propertyPath: ['name'],
                get value() {
                    clone = placeholder.children[0];
                    removed = record.targetMap.removed;
                    states.removedBeforeOverride = !clone.getComponent(UIOpacity);
                    throw failure;
                },
            }];
            errorUnchanged = catchesOriginal(() => outer.onLoaded());
            record.propertyOverrides.length = 0;
        }
        states.failedAttempt = {
            errorUnchanged, unexpanded: !record.expanded, mapRestored: record.targetMap === initialMap,
            intactPlaceholder: placeholder.name === 'placeholder' && placeholder.parent === outerRoot && placeholder.children.length === 0,
            cloneDestroyed: !!clone && !cc.isValid(clone), ...(removed && { removedDestroyed: !cc.isValid(removed) }),
        };
        outer.onLoaded();
        const recreated = placeholder.children[0], opacity = recreated.getComponent(UIOpacity);
        trace.push(['retry', record.expanded, placeholder.name, recreated.name, recreated.parent === placeholder,
            !!opacity, !recreated.activeInHierarchy, leaf.getComponent(UIOpacity) !== null]);
        director.getScene().addChild(outerRoot);
        trace.push(['attached', recreated.activeInHierarchy, opacity?.enabledInHierarchy ?? null]);
        return result();
    }

    const initial = director.getScene();
    const launches = [];
    director.on(Director.EVENT_BEFORE_SCENE_LAUNCH, (scene) => launches.push(scene.name));
    if (caseName === 'r5-closeout-scene-assembly-error') {
        const U = Prefab._utils;
        const scene = new Scene('prepared');
        const prefab = new Prefab(), template = prefab.data = new Node('template'), leaf = new Node('leaf');
        template.addChild(leaf);
        leaf.addComponent(UIOpacity).opacity = 106;
        template._prefab = Object.assign(new U.PrefabInfo(), { root: template, asset: prefab, fileId: 'template' });
        leaf._prefab = Object.assign(new U.PrefabInfo(), { root: template, asset: prefab, fileId: 'leaf' });
        const placeholder = new Node('placeholder');
        scene.addChild(placeholder);
        const instance = new U.PrefabInstance();
        instance.fileId = 'embedded';
        placeholder._prefab = Object.assign(new U.PrefabInfo(), { root: placeholder, asset: prefab, fileId: 'template', instance });
        scene._prefab = Object.assign(new U.PrefabInfo(), { root: scene, nestedPrefabInstanceRoots: [placeholder] });
        scene._inited = false;
        let temporary;
        instance.propertyOverrides = [{
            targetInfo: Object.assign(new U.TargetInfo(), { localID: ['leaf'] }),
            propertyPath: ['name'],
            get value() { temporary = placeholder.children[0]; throw failure; },
        }];
        const originalError = catchesOriginal(() => director.runSceneImmediate(scene));
        trace.push(['before-commit', originalError, director.getScene() === initial, !scene.activeInHierarchy, !scene._inited, launches.length]);
        states.assemblyRestored = placeholder.name === 'placeholder' && placeholder.children.length === 0 && !instance.expanded;
        states.temporaryDestroyed = !!temporary && !cc.isValid(temporary);
        instance.propertyOverrides.length = 0;
        director.runSceneImmediate(scene);
        const opacity = placeholder.children[0].getComponent(UIOpacity);
        trace.push(['retried', director.getScene() === scene, opacity.enabledInHierarchy, opacity.opacity, launches]);
        return result();
    }
    if (caseName === 'r5-closeout-bundle-load-only') {
        const name = 'r5-closeout';
        const id = '2d4b8ccb-1828-4c99-9894-43aace55f4a8';
        const bundle = new AssetManager.Bundle();
        bundle.init({
            name, base: name + '/', importBase: 'import', nativeBase: 'native', deps: [], uuids: [id],
            scenes: { 'db://assets/scenes/prepared.scene': id }, paths: {}, packs: {}, redirect: [],
            versions: { import: [], native: [] }, debug: true, types: [], extensionMap: {},
        });
        let downloads = 0;
        assetManager.downloader.register('.json', (url, _options, complete) => {
            if (!url.includes(id)) return complete(Error('Unexpected fixture download ' + url));
            ++downloads;
            complete(null, [
                { __type__: 'cc.SceneAsset', _name: 'Disk format scene', scene: { __id__: 1 } },
                { __type__: 'cc.Scene', _name: 'prepared', _children: [{ __id__: 2 }] },
                { __type__: 'cc.Node', _name: 'leaf', _parent: { __id__: 1 }, _components: [{ __id__: 3 }] },
                { __type__: 'cc.UIOpacity', node: { __id__: 2 }, _opacity: 143 },
            ]);
        });
        await new Promise((resolve, reject) => director.preloadScene('prepared', null, (error) => error ? reject(error) : resolve()));
        trace.push(['preloaded', downloads === 1, director.getScene() === initial, launches.length]);
        const asset = await new Promise((resolve, reject) => bundle.loadScene('prepared', (error, value) => error ? reject(error) : resolve(value)));
        const scene = asset.scene, child = scene.children[0], opacity = child.getComponent(UIOpacity);
        trace.push(['loaded', asset instanceof SceneAsset, child.parent === scene, opacity.node === child, opacity.opacity, downloads === 1,
            director.getScene() === initial, launches.length, !opacity.enabledInHierarchy]);
        director.runSceneImmediate(asset);
        trace.push(['published', director.getScene() === scene, launches.slice(), opacity.enabledInHierarchy]);
        return result();
    }

    const addScene = (name) => {
        const scene = new Scene(name);
        const child = new Node('leaf');
        const opacity = child.addComponent(UIOpacity);
        scene.addChild(child);
        return { scene, child, opacity };
    };
    if (caseName === 'r5-closeout-queued-cancel') {
        director.stopAnimation();
        let cancel;
        const once = director.once;
        director.once = function (event, callback, target) {
            if (event === Director.EVENT_END_FRAME) cancel = callback;
            return once.call(this, event, callback, target);
        };
        const weak = (() => {
            const { scene } = addScene('cancelled');
            scene._load = () => trace.push(['unexpected-load']);
            director.runScene(scene, undefined, () => trace.push(['unexpected-launch']));
            return new WeakRef(scene);
        })();
        director.once = once;
        if (globalThis.jsb) {
            await new Promise(resolve => setTimeout(resolve, 0));
            jsb.garbageCollect();
        }
        trace.push(['queued', !!weak.deref(), !!cancel && director.hasEventListener(Director.EVENT_END_FRAME, cancel), director.getScene() === initial]);
        director.off(Director.EVENT_END_FRAME, cancel);
        cancel = undefined;
        director.startAnimation();
        director.tick(1 / 60);
        trace.push(['cancelled', director.getScene() === initial, launches.length]);
        director.runScene(addScene('replacement').scene);
        director.tick(1 / 60);
        trace.push(['replacement', director.getScene().name, launches]);
        if (globalThis.jsb) {
            for (let i = 0; i < 5; ++i) {
                await new Promise(resolve => setTimeout(resolve, 0));
                jsb.garbageCollect();
            }
            states.cancelledReceiverCollected = !weak.deref();
        }
        return result();
    }

    const source = addScene('source'), next = addScene('next');
    director.runSceneImmediate(source.scene);
    launches.length = 0;
    const onDeactivate = () => {
        source.child.off(NodeEventType.ACTIVE_CHANGED, onDeactivate);
        throw failure;
    };
    source.child.on(NodeEventType.ACTIVE_CHANGED, onDeactivate);
    const originalError = catchesOriginal(() => director.runSceneImmediate(next.scene));
    trace.push(['deactivation-error', originalError, director.getScene()?.name, cc.isValid(source.scene),
        cc.isValid(source.scene, true), next.opacity.enabledInHierarchy, launches.slice()]);
    director.runSceneImmediate(next.scene);
    trace.push(['retried', director.getScene() === next.scene, cc.isValid(source.scene), next.opacity.enabledInHierarchy, launches.slice()]);
    return result();
};
