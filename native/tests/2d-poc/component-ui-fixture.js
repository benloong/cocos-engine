// Runs on the surviving imported Sprite in the P5 offscreen scene.
async function verifyUIComponents(cc, sprite, target, native, nextFrame, check) {
    const { Node, UITransform, UIOpacity, Component } = cc;
    const node = sprite.node;
    const transform = node.getComponent(UITransform);
    const size = transform.contentSize, anchor = transform.anchorPoint;
    const opacity = node.addComponent(UIOpacity);
    for (const [name, type, instance] of [['UITransform', UITransform, transform], ['UIOpacity', UIOpacity, opacity]]) {
        check((type === n2d[name]) === native && cc.js.getClassByName('cc.' + name) === type, name + ' binding');
        check(instance instanceof Component && node.getComponent('cc.' + name) === instance, name + ' query');
        if (native) {
            check(jsb.Node._componentBindingInfo(instance).id === instance.uuid, name + ' native id');
            class Forbidden extends type {}
            for (const attempt of [() => new Forbidden(), () => node.addComponent(Forbidden),
                () => cc.js.setClassName('Forbidden' + name, Forbidden), () => cc._decorator.ccclass('Forbidden' + name)(Forbidden)]) {
                let rejected = false;
                try { attempt(); } catch (e) { rejected = e instanceof TypeError && e.message.includes('cc.' + name); }
                check(rejected, name + ' subclass accepted');
            }
        }
    }
    let sizes = 0, anchors = 0;
    node.on(Node.EventType.SIZE_CHANGED, () => ++sizes);
    node.on(Node.EventType.ANCHOR_CHANGED, value => { if (value === anchor) ++anchors; });
    transform.setContentSize(12, 8);
    transform.setAnchorPoint(0.25, 0.5);
    if (native) transform.setContentSizeXY(16, 8);
    else transform.width = 16;
    check(size === transform.contentSize && size.width === 16 && anchor.x === 0.25 && sizes === 2 && anchors === 1,
        'live layout views and change events');
    check(transform.getBoundingBox().width === 16 && transform.getBoundingBox().height === 8, 'bounds');
    opacity.opacity = 300;
    check(opacity.opacity === 255, 'opacity clamp');
    const sample = async () => {
        await nextFrame();
        await nextFrame();
        const pixels = target.readPixels();
        let count = 0, max = 0;
        for (let i = 0; i < pixels.length; i += 4) {
            const color = Math.max(pixels[i], pixels[i + 1], pixels[i + 2]);
            if (color > 10) ++count;
            max = Math.max(max, color);
        }
        return [count, max];
    };
    const full = await sample();
    opacity.opacity = 128;
    const faded = await sample();
    check(full[0] === 128 && faded[0] === 128 && Math.abs(faded[1] / full[1] - 0.5) < 0.02,
        'resized and faded pixels: ' + JSON.stringify([full, faded]));
    opacity.enabled = false;
    opacity.opacity = 64;
    check(node._getLocalOpacity() === 1, 'disabled opacity write');
    opacity.enabled = true;
    check(Math.abs(node._getLocalOpacity() - 64 / 255) < 1e-6, 'opacity re-enable');
    opacity.destroy();
    await nextFrame();
    check(node._getLocalOpacity() === 1 && !node.getComponent(UIOpacity), 'opacity removal');

    const prefab = cc.deserialize([
        { __type__: 'cc.Prefab', data: { __id__: 1 } },
        { __type__: 'cc.Node', _active: false, _components: [{ __id__: 2 }, { __id__: 3 }] },
        { __type__: 'cc.UITransform', node: { __id__: 1 }, _contentSize: { __type__: 'cc.Size', width: 37, height: 19 },
            _anchorPoint: { __type__: 'cc.Vec2', x: 0.125, y: 0.75 } },
        { __type__: 'cc.UIOpacity', node: { __id__: 1 }, _opacity: 93 },
    ]);
    const clone = cc.instantiate(prefab);
    node.addChild(clone);
    const layout = clone.getComponent(UITransform), alpha = clone.getComponent(UIOpacity);
    check(layout !== prefab.data.getComponent(UITransform) && layout.width === 37 && layout.height === 19
        && layout.anchorX === 0.125 && layout.anchorY === 0.75 && alpha.opacity === 93, 'prefab clone fields');
    clone.active = true;
    check(clone._uiProps.uiTransformComp === layout && Math.abs(clone._getLocalOpacity() - 93 / 255) < 1e-6, 'clone activation');
    layout.destroy();
    await nextFrame();
    const replacement = clone.addComponent(UITransform);
    check(replacement !== layout && clone._uiProps.uiTransformComp === replacement, 'replacement identity');
    const sibling = new Node('UI priority');
    const siblingUI = sibling.addComponent(UITransform);
    const destination = new Node('Sorted siblings');
    node.addChild(destination);
    destination.addChild(clone);
    destination.addChild(sibling);
    siblingUI.priority = -1;
    await nextFrame();
    check(destination.children[0] === sibling && sibling.siblingIndex === 0, 'priority order after reparent');
    const { director, DirectorEvent: E } = cc;
    const nativeOrder = typeof jsb.Director?._installUISiblingOrder === 'function';
    const array = destination.children;
    const sameA = new Node('equalA'), sameB = new Node('equalB'), plain = new Node('plain');
    sameA.addComponent(UITransform).priority = 2;
    sameB.addComponent(UITransform).priority = 2;
    destination.addChild(sameA); destination.addChild(sameB); destination.addChild(plain);
    replacement.priority = -2;
    if (nativeOrder && typeof setNativeUIOrder === 'function') setNativeUIOrder(sibling, 2);
    else siblingUI.priority = 2;
    const order = () => destination.children.map(child => child.name + '#' + child.siblingIndex).join();
    const trace = [];
    const record = type => () => {
        check(destination.children === array, 'child array identity changed');
        if (typeof readNativeChildOrder === 'function') check(readNativeChildOrder(destination) === order(), 'C++ and JS child permutations differ');
        trace.push(type + ':' + order());
    };
    const indices = record('indices'), literal = record('literal');
    destination.on(Node.EventType.CHILDREN_ORDER_CHANGED, indices);
    destination.on('childrenSiblingOrderChanged', literal);
    director.once(E.AFTER_UPDATE, record('after'));
    await nextFrame();
    const expected = [clone, plain, sibling, sameA, sameB].map((child, index) => child.name + '#' + index).join();
    check(trace.join('|') === ['indices:', 'literal:', 'after:'].map(type => type + expected).join('|'), 'sorting/event order: ' + trace);
    destination.once('childrenSiblingOrderChanged', () => { replacement.priority = 5; });
    sameA.getComponent(UITransform).priority = -4;
    await nextFrame();
    check(destination.children[0] === sameA && destination.children[1] === clone, 'reentrant priority changed current batch');
    await nextFrame();
    check(destination.children[4] === clone, 'reentrant priority lost next batch');
    destination.off(Node.EventType.CHILDREN_ORDER_CHANGED, indices);
    destination.off('childrenSiblingOrderChanged', literal);
    const processor = destination.eventProcessor;
    const notifyOrder = processor.onUpdatingSiblingIndex;
    const expectedError = new Error('intentional sibling-order view exception');
    processor.onUpdatingSiblingIndex = () => { throw expectedError; };
    sameB.getComponent(UITransform).priority = -9;
    let orderError;
    try { director.emit(E.AFTER_UPDATE); } catch (error) { orderError = error; }
    finally { processor.onUpdatingSiblingIndex = notifyOrder; }
    check(orderError === expectedError, 'sorting exception identity was lost');
    sameB.getComponent(UITransform).priority = 2;
    await nextFrame();

    // Preserve pending-queue ownership of detached script metadata. Remove its
    // component/child roots so only the pending parent queue keeps it alive.
    director.pause();
    const weakParent = (() => {
        const parent = new Node('queued detached parent');
        parent.sortMetadata = { value: 73 };
        const child = new Node('queued detached child'); parent.addChild(child);
        child.addComponent(UITransform).priority = 7;
        child._destroyImmediate();
        return new WeakRef(parent);
    })();
    for (let i = 0; i < 3; ++i) { await nextFrame(); jsb.garbageCollect(); }
    check(weakParent.deref()?.sortMetadata.value === 73, 'pending parent metadata collected');
    director.resume();
    for (let i = 0; i < 5; ++i) { await nextFrame(); jsb.garbageCollect(); }
    check(!weakParent.deref(), 'drained parent queue leaked script metadata');
    if (nativeOrder) {
        check(typeof n2d.UITransform.installSiblingOrder === 'undefined' && typeof n2d.UITransform.applySiblingOrder === 'undefined'
            && typeof jsb.Node.prototype.sortChildren === 'undefined', 'runtime sorting internals exported publicly');
    }
    const layoutSignals = verifyUILayoutSignals(cc, node, native, check);
    clone.destroy();
    destination.destroy();
    prefab.data.destroy();
    console.log('COMPONENT_UI ' + JSON.stringify({ full, faded, native,
        sorting: { stable: true, indicesAndViews: true, events: true, reentrant: true, exception: true, pendingGC: true, drainedGC: true }, layoutSignals }));
}

function verifyUILayoutSignals(cc, parent, native, check) {
    const node = new cc.Node('Layout signal source'); parent.addChild(node);
    const layout = node.addComponent(cc.UITransform);
    const anchor = layout.anchorPoint, size = layout.contentSize, owner = {};
    const trace = [];
    function onSize(value) {
        check(this === owner && arguments.length === 5 && value === undefined, 'size event receiver/arity/arguments');
        check(layout.contentSize === size, 'size API view identity'); trace.push('size');
    }
    function onAnchor(value) {
        check(this === owner && arguments.length === 5 && value === anchor, 'anchor event receiver/arity/identity'); trace.push('anchor');
    }
    node.on(cc.Node.EventType.SIZE_CHANGED, onSize, owner);
    node.on(cc.Node.EventType.ANCHOR_CHANGED, onAnchor, owner);
    layout.setContentSize(17, 23); layout.setAnchorPoint(0.125, 0.75);
    layout.setContentSize(17, 23); layout.setAnchorPoint(0.125, 0.75);
    check(trace.join() === 'size,anchor', 'layout event dedup/order: ' + trace);
    node.targetOff(owner);
    const counters = {};
    if (native && typeof mutateNativeUILayout === 'function') {
        const sample = step => {
            beginComponentPerf(true); mutateNativeUILayout(node, step);
            return endComponentPerf().split(',').map(Number)[5];
        };
        counters.empty = sample(1);
        node.once(cc.Node.EventType.SIZE_CHANGED, onSize, owner);
        node.once(cc.Node.EventType.ANCHOR_CHANGED, onAnchor, owner);
        counters.once = sample(2); counters.after = sample(3);
        const invalid = new cc.Node('invalid layout listener'); invalid._destroyImmediate();
        const fail = () => check(false, 'invalid layout listener ran');
        node.on(cc.Node.EventType.SIZE_CHANGED, fail, invalid);
        node.on(cc.Node.EventType.ANCHOR_CHANGED, fail, invalid);
        counters.invalid = sample(4); node.targetOff(invalid);
        if (typeof jsb.Node._installUITransformSignals === 'function') {
            // User once callbacks can enter native identity/error helpers;
            // their API entries do not represent additional callback delivery.
            // Native CallbacksInvoker.emit adds two counted API calls from
            // the existing JSB once-removal wrapper, one for each signal.
            // Native pointer-service cleanup removes the two command bridges.
            check(['0,2,0,0', '0,4,0,0', '0,6,0,0', '0,8,0,0'].includes([counters.empty, counters.once, counters.after, counters.invalid].join()),
                'extra native layout bridge: ' + JSON.stringify(counters));
        }
    }
    const reentrant = [];
    node.once(cc.Node.EventType.ANCHOR_CHANGED, value => {
        check(value === anchor, 'reentrant anchor identity'); reentrant.push('first'); layout.setAnchorPoint(0.75, 0.25);
    });
    node.on(cc.Node.EventType.ANCHOR_CHANGED, value => {
        check(value === anchor && value.x === 0.75 && value.y === 0.25, 'live anchor after reentry'); reentrant.push('later');
    });
    layout.setAnchorPoint(0.25, 0.5);
    check(reentrant.join() === 'first,later,later', 'anchor reentrant sequence ' + reentrant);
    node._destroyImmediate();

    const removing = new cc.Node('Layout destroyed during callback'); parent.addChild(removing);
    let source = removing.addComponent(cc.UITransform);
    source.setAnchorPoint(0.25, 0.75);
    const retained = source.anchorPoint;
    let calls = 0;
    removing.once(cc.Node.EventType.ANCHOR_CHANGED, value => {
        check(value === retained, 'anchor identity before destruction');
        source._destroyImmediate(); source = null; removing.getComponents(cc.Component); jsb.garbageCollect(); ++calls;
    });
    removing.once(cc.Node.EventType.ANCHOR_CHANGED, value => {
        check(value === retained && value.x === 0.5 && value.y === 0.5, 'anchor value/identity after destruction and GC'); ++calls;
    });
    source.setAnchorPoint(0.5, 0.5);
    check(calls === 2, 'layout destruction callback count ' + calls);
    removing._destroyImmediate();
    return { direct: typeof jsb.Node._installUITransformSignals === 'function', parameters: true, dedup: true, reentrant: true, destructionGC: true, counters };
}
