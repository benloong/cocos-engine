// Runs in the exported player after the renderer fixtures have released the offscreen target.
async function verifyCompositeComponents(cc, holder, makeUI, ink, native, check) {
    const { Mask, RichText, Sprite, Graphics, Component, Node } = cc;
    function identity(name, component) {
        const node = component.node, type = cc[name];
        check((type === n2d[name]) === native && cc.js.getClassByName('cc.' + name) === type, name + ' registration');
        check(component instanceof Component && node.getComponent(type) === component && node.getComponent('cc.' + name) === component, name + ' query');
        if (!native) return;
        check(jsb.Node._componentBindingInfo(component).id === component.uuid, name + ' native identity');
        class Forbidden extends type {}
        for (const use of [() => new Forbidden(), () => node.addComponent(Forbidden),
            () => cc._decorator.ccclass('Derived' + name)(Forbidden), () => cc.js.setClassName('Derived' + name, Forbidden)]) {
            let rejected = false;
            try { use(); } catch (err) { rejected = err instanceof TypeError && err.message.includes('cc.' + name); }
            check(rejected, name + ' allowed subclass');
        }
    }

    const load = (path, type) => new Promise((resolve, reject) =>
        cc.resources.load(path, type, (e, a) => e ? reject(e) : resolve(a)));
    const atlas = await load('M6StaticAtlas/colors', cc.SpriteAtlas);
    const frame = atlas.getSpriteFrame('left');
    const stencilHost = makeUI('P6 composite stencil');
    const mask = stencilHost.addComponent(Mask);
    identity('Mask', mask);
    if (native) check(stencilHost.getComponent(cc.UIRenderer) === mask, 'Mask renderer base');
    const content = makeUI('P6 composite ink');
    stencilHost.addChild(content);
    content.addComponent(Graphics).fillRect(-16, -16, 32, 32);
    mask.type = Mask.Type.GRAPHICS_STENCIL;
    const path = mask.subComp, pathHost = path.node;
    check(native ? pathHost === stencilHost : pathHost.parent === stencilHost, 'custom stencil source owner');
    check(path === mask.graphics && path === pathHost.getComponent(Graphics) && !path.enabled, 'public path identity');
    path.fillRect(-4, -4, 8, 8);
    const inside = await ink();
    mask.inverted = true;
    const outside = await ink();
    check(inside === 64 && outside === 1024 - inside, 'inverted stencil ' + JSON.stringify([inside,outside]));
    mask.enabled = false;
    check(await ink() === 1024, 'disabled Mask');
    mask.enabled = true;
    mask.inverted = false;
    mask.spriteFrame = frame;
    mask.type = Mask.Type.SPRITE_STENCIL;
    const sprite = mask.subComp;
    check(sprite instanceof Sprite && sprite === stencilHost.getComponent(Sprite)
        && sprite.spriteFrame === frame && mask.spriteFrame === frame && sprite.sizeMode === Sprite.SizeMode.CUSTOM, 'Sprite stencil frame or identity');
    const spriteInk = await ink();
    check(spriteInk > 0, 'empty Sprite stencil');
    mask.enabled = false;
    check(!sprite.enabled, 'stencil sibling stayed enabled');
    mask.enabled = true;
    check(sprite.enabled && await ink() === spriteInk, 'stencil sibling lost after enable');
    mask.type = Mask.Type.GRAPHICS_STENCIL;
    check(mask.subComp === path && !cc.isValid(sprite) && await ink() === inside, 'stencil type round trip');
    const nestedPrefab = cc.deserialize([
        { __type__: 'cc.Prefab', data: { __id__: 1 } },
        { __type__: 'cc.Node', _active: false, _components: [{ __id__: 2 }, { __id__: 3 }] },
        { __type__: 'cc.UITransform', node: { __id__: 1 }, _contentSize: { __type__: 'cc.Size', width: 4, height: 16 } },
        { __type__: 'cc.Mask', node: { __id__: 1 }, _type: Mask.Type.GRAPHICS_RECT, _segments: 12, _alphaThreshold: 0.25 },
    ]);
    const nestedNode = cc.instantiate(nestedPrefab);
    nestedNode.layer = stencilHost.layer;
    stencilHost.addChild(nestedNode);
    const nestedMask = nestedNode.getComponent(Mask);
    check(nestedMask !== nestedPrefab.data.getComponent(Mask) && nestedMask.segments === 12 && nestedMask.alphaThreshold === 0.25,
        'inactive Mask prefab restoration');
    nestedPrefab.data.destroy();
    nestedNode.active = true;
    nestedNode.addChild(content);
    const nested = await ink();
    check(nested === 32, 'intersection of nested stencils ' + nested);
    if (native) {
        check(mask.destroy(), 'destroy stencil component');
        await ink();
        check(!cc.isValid(mask) && cc.isValid(path) && stencilHost.getComponent(Graphics) === path,
            'destroying Mask keeps its Graphics on the node');
    }
    stencilHost.destroy();
    check(await ink() === 0 && !cc.isValid(pathHost) && !cc.isValid(path), 'path helper lifetime');

    const prefab = cc.deserialize([
        { __type__: 'cc.Prefab', data: { __id__: 1 } },
        { __type__: 'cc.Node', _active: false, _components: [{ __id__: 2 }, { __id__: 3 }] },
        { __type__: 'cc.UITransform', node: { __id__: 1 } },
        { __type__: 'cc.RichText', node: { __id__: 1 }, _fontSize: 16, _lineHeight: 20, _string: '<b>A</b>',
            _handleTouchEvent: false },
    ]);
    const bundle = cc.assetManager.getBundle('m6-ttf');
    const font = await new Promise((resolve, reject) => bundle.load('M6BundledThonburi', cc.TTFFont, (e, a) => e ? reject(e) : resolve(a)));
    const template = prefab.data.getComponent(RichText);
    template.font = font;
    template.imageAtlas = atlas;
    const clone = cc.instantiate(prefab);
    clone.name = 'P6 composite text';
    clone.layer = holder.parent.layer;
    holder.addChild(clone);
    const rich = clone.getComponent(RichText);
    identity('RichText', rich);
    check(rich !== prefab.data.getComponent(RichText) && rich.fontSize === 16 && !rich.handleTouchEvent
        && rich.string === '<b>A</b>' && rich.font === font && rich.imageAtlas === atlas && !clone.children.length, 'inactive RichText restoration');
    let clicks = 0;
    class ClickReceiver extends Component {
        tap(event, param) { check(param === 'hello', 'RichText click param'); ++clicks; }
    }
    clone.addComponent(ClickReceiver);
    const markup = '<b click="tap" param="hello">A</b><img src="left" width=8 height=8/>';
    rich.string = markup;
    clone.active = true;
    const mixed = await ink();
    const segments = clone.children.slice();
    check(mixed > 0 && segments.length === 2 && !rich._listening, 'mixed segment layout');
    const point = segments[0].worldPosition;
    const tap = () => clone.emit(Node.EventType.TOUCH_END, { _hitTestWorldPoint: new cc.Vec2(point.x + 1, point.y + 1) });
    tap();
    rich.handleTouchEvent = true;
    tap();
    check(clicks === 1, 'RichText listener or hit result');
    clone.active = false;
    tap();
    check(!rich._listening && clicks === 1 && await ink() === 0, 'inactive RichText received touch or drew');
    clone.active = true;
    tap();
    check(clicks === 2 && await ink() === mixed, 'RichText reactivation');
    rich.string = '';
    check(!clone.children.length, 'segments still attached');
    jsb.garbageCollect();
    rich.string = markup;
    check(segments.every((s,i) => s === clone.children[i]) && await ink() === mixed, 'pooled segment reuse');
    rich.destroy();
    await ink();
    check(!clone.children.length && segments.every(s => !cc.isValid(s)) && !clone.getComponent(RichText), 'retained segment cleanup');
    clone.destroy();
    prefab.data.destroy();
    console.log('COMPONENT_COMPOSITE ' + JSON.stringify({ inside, outside, nested, spriteInk, mixed, clicks }));
}

// Keep JS references to both active and pooled helpers while the real Director replaces the scene.
function captureCompositeScene(cc, canvas, check) {
    const host = new cc.Node('P6 retired mask');
    canvas.addChild(host);
    const mask = host.addComponent(cc.Mask);
    const source = mask.graphics;
    const text = new cc.Node('P6 retired RichText');
    canvas.addChild(text);
    const rich = text.addComponent(cc.RichText);
    rich.string = '<b>A</b>B';
    const segments = text.children.slice();
    rich.string = 'C';
    check(segments.length === 2 && text.children.length === 1, 'scene transition setup');
    const objects = [host, mask, source, text, rich, ...segments];
    const names = ['mask host', 'mask', 'public path', 'text host', 'text', 'active text segment', 'pooled text segment'];
    return () => {
        const remaining = names.filter((_, i) => cc.isValid(objects[i]));
        check(!remaining.length, 'scene retained ' + remaining.join(', '));
    };
}
