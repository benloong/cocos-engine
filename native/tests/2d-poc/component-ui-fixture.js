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
    clone.destroy();
    destination.destroy();
    prefab.data.destroy();
    console.log('COMPONENT_UI ' + JSON.stringify({ full, faded, native }));
}
