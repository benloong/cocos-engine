ccObjectLifecycleCaseNames = () => ['r5-prefab-nested', 'r5-prefab-override-failure', 'r5-prefab-target-failure'];

runCCObjectLifecycleCase = function (cc, caseName) {
    const { Prefab, Node, UITransform, UIOpacity, Sprite, SpriteFrame, Texture2D, director } = cc;
    const U = Prefab._utils;
    const ObjectType = cc.Object || globalThis.cc?.Object;
    const trace = [], states = {};
    director.pause();
    const info = (node, asset, fileId) => {
        const value = new U.PrefabInfo();
        value.asset = asset;
        value.root = node;
        value.fileId = fileId;
        node._prefab = value;
        return value;
    };
    const target = (...localID) => Object.assign(new U.TargetInfo(), { localID });
    const template = new Node('inner-template'), inner = new Prefab();
    inner.data = template;
    info(template, inner, 'inner');
    const child = new Node('original');
    child.addComponent(UITransform);
    template.addChild(child);
    info(child, inner, 'leaf');
    const opacity = child.addComponent(UIOpacity);
    opacity.opacity = 90;
    opacity.__prefab = Object.assign(new U.CompPrefabInfo(), { fileId: 'opacity' });
    const texture = new Texture2D();
    const frame = new SpriteFrame();
    frame.texture = texture;
    child.addComponent(Sprite).spriteFrame = frame;

    const root = new Node('outer'), outer = new Prefab();
    outer.data = root;
    const outerInfo = info(root, outer, 'outer');
    const instance = new Node('instance');
    root.addChild(instance);
    const instanceInfo = info(instance, inner, 'inner');
    const record = instanceInfo.instance = new U.PrefabInstance();
    record.fileId = 'embedded';
    outerInfo.nestedPrefabInstanceRoots = [instance];
    const added = new Node('added');
    info(added, outer, 'added');
    record.mountedChildren = [{ targetInfo: target('leaf'), nodes: [added] }];
    const mountedOpacity = new UIOpacity();
    record.mountedComponents = [{ targetInfo: target('inner'), components: [mountedOpacity] }];
    record.propertyOverrides = [
        { targetInfo: target('leaf'), propertyPath: ['name'], value: 'overridden' },
        { targetInfo: target('leaf'), propertyPath: ['position'], value: new cc.Vec3(2, 3, 0) },
        { targetInfo: target('opacity'), propertyPath: ['opacity'], value: 125 },
    ];
    const link = { source: instance, propertyPath: ['linkedLeaf'], target: instance, targetInfo: target('leaf') };
    outerInfo.targetOverrides = [link];
    const initialID = instance.uuid;
    const initialMap = record.targetMap;
    const failureState = (originalError, captured) => ({
        originalError, unexpanded: !record.expanded, targetMapRestored: record.targetMap === initialMap,
        rootStillAttached: instance.parent === root && instance.uuid === initialID, rootName: instance.name,
        childCount: instance.children.length, mountedChildDetached: added.parent == null,
        mountedComponentDetached: mountedOpacity.node == null && instance.getComponent(UIOpacity) == null,
        cloneStillValid: !!captured && cc.isValid(captured, true),
    });
    if (caseName === 'r5-prefab-override-failure') {
        const reason = Symbol('override failure');
        let captured;
        const failing = {
            targetInfo: target('opacity'), propertyPath: ['opacity'],
            get value() {
                captured = instance.children[0];
                throw reason;
            },
        };
        const override = record.propertyOverrides[2];
        record.propertyOverrides[2] = failing;
        let originalError = false;
        try { outer.onLoaded(); } catch (error) { originalError = error === reason; }
        states.failedAttempt = failureState(originalError, captured);
        record.propertyOverrides[2] = override;
    } else if (caseName === 'r5-prefab-target-failure') {
        const sibling = new Node('sibling');
        root.addChild(sibling);
        const siblingRecord = info(sibling, inner, 'inner').instance = new U.PrefabInstance();
        siblingRecord.fileId = 'embedded-sibling';
        const siblingInitialMap = siblingRecord.targetMap;
        outerInfo.nestedPrefabInstanceRoots.push(sibling);
        const reason = Symbol('target link failure');
        let captured, capturedSibling;
        Object.defineProperty(root, 'brokenReference', {
            set () {
                captured = instance.children[0];
                capturedSibling = sibling.children[0];
                throw reason;
            },
        });
        outerInfo.targetOverrides.push({ ...link, source: root, propertyPath: ['brokenReference'] });
        let originalError = false;
        try { outer.onLoaded(); } catch (error) { originalError = error === reason; }
        states.failedAttempt = {
            ...failureState(originalError, captured),
            targetLinkUnpublished: !Object.hasOwn(instance, 'linkedLeaf'),
            siblingUnexpanded: !siblingRecord.expanded, siblingMapRestored: siblingRecord.targetMap === siblingInitialMap,
            siblingChildCount: sibling.children.length, siblingCloneStillValid: !!capturedSibling && cc.isValid(capturedSibling, true),
        };
        outerInfo.targetOverrides.pop();
    }
    outer.onLoaded();
    const leaf = instance.children[0], leafOpacity = leaf.getComponent(UIOpacity);
    trace.push(['prepared', record.expanded === true, instance.parent === root, instance.uuid === initialID,
        record.targetMap.inner === instance, record.targetMap.leaf === leaf, record.targetMap.opacity === leafOpacity,
        leaf.name, leafOpacity.opacity, leaf.position.x, leaf.position.y, instance.linkedLeaf === leaf, leaf.parent === instance, added.parent === leaf,
        leaf.children.filter(node => node === added).length, leaf.getComponent(Sprite).spriteFrame === frame,
        leaf.activeInHierarchy, child.name, opacity.opacity,
        instance.getComponent(UIOpacity) === mountedOpacity, mountedOpacity.node === instance, mountedOpacity.opacity]);
    const previousMap = record.targetMap;
    outer.onLoaded();
    trace.push(['repeat', record.targetMap === previousMap, instance.children[0] === leaf]);
    director.getScene().addChild(root);
    trace.push(['attached', leaf.activeInHierarchy, leafOpacity.enabledInHierarchy]);
    root.destroy();
    template.destroy();
    if (!added.parent) added.destroy();
    outer.destroy();
    inner.destroy();
    frame.destroy();
    texture.destroy();
    ObjectType._deferredDestroy();
    return { case: caseName, status: 'observed', trace, states };
};
