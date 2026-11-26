// Exercises the public components inside the exported player, with the P5 offscreen camera.
async function verifyRendererComponents(cc, canvas, target, native, nextFrame, check) {
    const loadPrefab = (bundle, name) => new Promise((resolve, reject) =>
        bundle.load(name, cc.Prefab, (error, asset) => error ? reject(error) : resolve(asset)));
    const ink = async () => {
        await nextFrame();
        await nextFrame();
        const pixels = target.readPixels();
        let count = 0;
        for (let i = 0; i < pixels.length; i += 4) {
            if (Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) > 16) ++count;
        }
        return count;
    };
    function verifyBinding(name, component) {
        const type = cc[name], node = component.node;
        check((type === n2d[name]) === native && cc.js.getClassByName('cc.' + name) === type, name + ' registration');
        check(component instanceof cc.UIRenderer && component instanceof cc.Component
            && node.getComponent(cc.UIRenderer) === component && node.getComponent('cc.' + name) === component, name + ' lookup');
        if (native) {
            check(jsb.Node._componentBindingInfo(component).id === component.uuid, name + ' native identity');
            class Derived extends type {}
            for (const attempt of [() => new Derived(), () => node.addComponent(Derived),
                () => cc.js.setClassName('Derived' + name, Derived), () => cc._decorator.ccclass('Derived' + name)(Derived)]) {
                let rejected = false;
                try { attempt(); } catch (e) { rejected = e instanceof TypeError && e.message.includes('cc.' + name); }
                check(rejected, name + ' accepted a derived class');
            }
        }
    }

    const holder = new cc.Node('Renderer host');
    canvas.addChild(holder);
    const graphicsPrefab = cc.deserialize([
        { __type__: 'cc.Prefab', data: { __id__: 1 } },
        { __type__: 'cc.Node', _name: 'P6 Graphics', _active: false, _components: [{ __id__: 2 }, { __id__: 3 }] },
        { __type__: 'cc.UITransform', node: { __id__: 1 } },
        { __type__: 'cc.Graphics', node: { __id__: 1 }, _lineWidth: 7, _lineJoin: cc.Graphics.LineJoin.ROUND,
            _miterLimit: 6, _fillColor: { __type__: 'cc.Color', r: 120, g: 40, b: 0, a: 255 } },
    ]);
    const node = cc.instantiate(graphicsPrefab);
    node.layer = canvas.layer;
    holder.addChild(node);
    const g = node.getComponent(cc.Graphics);
    check(g !== graphicsPrefab.data.getComponent(cc.Graphics) && g.lineWidth === 7 && g.miterLimit === 6
        && g.lineJoin === cc.Graphics.LineJoin.ROUND && g.fillColor.r === 120, 'restored Graphics styles');
    graphicsPrefab.data.destroy();
    verifyBinding('Graphics', g);
    g.fillColor = new cc.Color(255, 0, 0, 255);
    g.fillRect(-8, -4, 16, 8);
    node.active = true;
    const rect = await ink();
    check(rect === 128, 'Graphics fill area ' + rect);
    holder.active = false;
    check(await ink() === 0, 'inactive parent still draws');
    g.enabled = false;
    holder.active = true;
    check(await ink() === 0, 'disabled Graphics still draws');
    g.enabled = true;
    check(await ink() === rect, 'Graphics lost its path');
    g.clear();
    g.lineWidth = 3;
    if (native) {
        g._native.setLineWidth(5);
        check(g.lineWidth === 5 && g._lineWidth === 5, 'native stroke width missing from API or serializer');
        g._lineWidth = 3;
        check(g._native.getLineWidth() === 3 && !('setNode' in g), 'Graphics serialization or API surface');
    }
    g.strokeColor = cc.Color.GREEN;
    g.moveTo(-8, 0);
    g.lineTo(8, 0);
    g.stroke();
    const stroke = await ink();
    check(stroke > 0 && stroke < rect, 'Graphics stroke area ' + stroke);
    g.destroy();
    check(await ink() === 0 && !node.getComponent(cc.Graphics), 'Graphics unload');
    const ttfBundle = await new Promise((resolve, reject) =>
        cc.assetManager.loadBundle('m6-ttf', (error, bundle) => error ? reject(error) : resolve(bundle)));
    const fonts = {};
    for (const [type, bundle, path, text] of [
        ['TTFFont', ttfBundle, 'BundledTTFLabel', 'Atlas 123'],
        ['BitmapFont', cc.resources, 'M3BitmapFont/LegacyBitmapLabel', 'AV 20'],
        ['LabelAtlas', cc.resources, 'M6LabelAtlas/LabelAtlasDigits', '1076'],
    ]) {
        const prefab = await loadPrefab(bundle, path);
        const source = prefab.data.getComponent(cc.Label);
        const clone = cc.instantiate(prefab);
        clone.setPosition(0, 0, 0);
        holder.addChild(clone);
        const label = clone.getComponent(cc.Label);
        verifyBinding('Label', label);
        check(label !== source && label.font === source.font && label.font instanceof cc[type]
            && label.string === text && !label.useSystemFont, type + ' imported Label');
        if (native) {
            label._native.setString('native text');
            check(label.string === 'native text' && label.text === label._string, 'native text visibility');
            label._string = text;
            check(label._native.getString() === text && !('setNode' in label), 'Label serialization or API surface');
        }
        label.updateRenderData(true);
        if (type !== 'TTFFont') check(label.spriteFrame === label.font.spriteFrame && label.spriteFrame, type + ' atlas frame');
        const width = clone.getComponent(cc.UITransform).width;
        const pixels = await ink();
        check(width > 0 && pixels > 0, type + ' lost text geometry ' + JSON.stringify([width, pixels]));
        label.enabled = false;
        check(await ink() === 0, type + ' disable');
        label.enabled = true;
        check(await ink() === pixels, type + ' enable');
        fonts[type] = { width, pixels };
        clone.destroy();
        check(await ink() === 0, type + ' destroy');
    }
    const makeUI = name => {
        const child = new cc.Node(name);
        child.layer = canvas.layer;
        holder.addChild(child);
        child.addComponent(cc.UITransform).setContentSize(32, 32);
        return child;
    };
    const maskNode = makeUI('P6 stencil');
    const mask = maskNode.addComponent(cc.Mask);
    mask.type = cc.Mask.Type.GRAPHICS_STENCIL;
    const path = mask.graphics;
    path.clear();
    path.fillRect(-4, -4, 8, 8);
    const underMask = makeUI('P6 masked shape');
    maskNode.addChild(underMask);
    underMask.addComponent(cc.Graphics).fillRect(-16, -16, 32, 32);
    const masked = await ink();
    check(masked === 64, 'Mask did not borrow the Graphics geometry: ' + masked);
    maskNode.destroy();
    check(await ink() === 0, 'Mask cleanup');

    const richNode = makeUI('P6 mixed text');
    const rich = richNode.addComponent(cc.RichText);
    rich.fontSize = 16;
    rich.lineHeight = 20;
    rich.string = '<b>A</b>B';
    const mixed = await ink();
    check(mixed > 0, 'RichText lost its borrowed Label segments');
    rich.string = '';
    check(await ink() === 0, 'RichText retained old segment pixels');
    rich.string = '<b>A</b>B';
    check(await ink() === mixed, 'RichText pooled segment redraw');
    richNode.destroy();

    const chars = [makeUI('CHAR A'), makeUI('CHAR B')].map(child => {
        const label = child.addComponent(cc.Label);
        label.string = 'A';
        label.cacheMode = cc.Label.CacheMode.CHAR;
        return label;
    });
    const letter = chars[0].spriteFrame;
    check(letter && letter === chars[1].spriteFrame, 'shared CHAR texture identity');
    chars[0].node.destroy();
    check(await ink() > 0 && chars[1].spriteFrame === letter && cc.isValid(letter), 'surviving CHAR label');
    chars[1].node.destroy();
    await ink();
    if (typeof verifyCompositeComponents === 'function') await verifyCompositeComponents(cc, holder, makeUI, ink, native, check);
    const nativeBase = typeof jsb.Director?._installNativeUIQueue === 'function';
    check((cc.UIRenderer === n2d.UIRenderer) === nativeBase, 'UIRenderer public binding capability');
    check(cc.js.getClassByName('cc.UIRenderer') === cc.UIRenderer && cc.js._getClassById('cc.UIRenderer') === cc.UIRenderer,
        'UIRenderer class name/serialization ID registry');
    const baseNode = new cc.Node('Public UIRenderer base'); baseNode.layer = canvas.layer;
    holder.addChild(baseNode);
    const base = baseNode.addComponent(cc.UIRenderer);
    check(baseNode.getComponent(cc.UIRenderer) === base && base instanceof cc.Component && baseNode.getComponent(cc.UITransform), 'UIRenderer identity/dependency');
    check(cc.UIRenderer.__props__.includes('_materials') && cc.UIRenderer.__props__.includes('_color'), 'UIRenderer serialization metadata');
    check(!cc.UIRenderer.__values__.includes('_materials') && cc.UIRenderer.__values__.includes('_customMaterial')
        && cc.UIRenderer.__values__.includes('_color'), 'UIRenderer serialized material/color fields: ' + cc.UIRenderer.__values__);
    const color = base.color;
    if (nativeBase) {
        check(Object.getPrototypeOf(cc.UIRenderer.prototype) === cc.Component.prototype, 'native UIRenderer parent is not Component');
        class Derived extends cc.UIRenderer {}
        for (const [index, attempt] of [() => new Derived(), () => baseNode.addComponent(Derived),
            () => cc.js.setClassName('DerivedUIRenderer', Derived), () => cc._decorator.ccclass('DerivedUIRenderer')(Derived)].entries()) {
            let rejected = false;
            try { attempt(); } catch (error) { rejected = error instanceof TypeError && error.message.includes('cc.UIRenderer'); }
            check(rejected, 'UIRenderer accepted script inheritance attempt ' + index);
        }
        for (const name of ['UIStaticBatch', 'UIMeshRenderer', 'SpriteRenderer', 'ModelRenderer']) {
            if (typeof cc[name] !== 'function') continue;
            let rejected = false;
            try { new cc[name](); } catch (error) { rejected = error instanceof TypeError; }
            check(rejected, 'excluded renderer constructed: ' + name);
        }
        color.set(11.5, 22.5, 33.5, 44.5);
        check(base._native.getColorBits() === cc.Color.toUint32(color), 'Color.set clamping did not reach native');
        cc.Color.fromVec4(new cc.Vec4(1, 0, 0, 0.5), color);
        check(color.r === 255 && color.g === 0 && color.a === 128 && color.clone().equals(color), 'Color bulk writes/clone');
        base._native.setColorRGBA(7, 8, 9, 10);
        check(color.r === 7 && color.a === 10 && cc.Color.toVec4(color).y === 8 / 255, 'native color not visible through Color API');
        base.color = cc.Color.WHITE;
        check(base.color === color, 'native Color view identity');
    }
    const material = cc.builtinResMgr.get('ui-base-material');
    base.color = new cc.Color(17, 41, 93, 127);
    base.customMaterial = material;
    const decodedNode = cc.deserialize([
        { __type__: 'cc.Node', _name: 'Decoded UIRenderer', _active: false, _components: [{ __id__: 1 }, { __id__: 2 }] },
        { __type__: 'cc.UITransform', node: { __id__: 0 } },
        { __type__: 'cc.UIRenderer', node: { __id__: 0 }, _color: { __type__: 'cc.Color', r: 17, g: 41, b: 93, a: 127 } },
    ]);
    const decoded = decodedNode.getComponent(cc.UIRenderer);
    check(decoded && decoded.color.equals(color), 'UIRenderer color deserialization');
    decoded.node._destroyImmediate();
    const restoredNode = cc.instantiate(baseNode);
    holder.addChild(restoredNode);
    const restored = restoredNode.getComponent(cc.UIRenderer);
    check(restored && restored.getSharedMaterial(0) === material && restored.color.equals(color), 'UIRenderer material/color clone');
    restored.node._destroyImmediate();
    base.color = cc.Color.WHITE;
    const shape = new cc.Node('base renderer child'); shape.layer = canvas.layer; baseNode.addChild(shape);
    const sourceFrame = canvas.getComponentsInChildren(cc.Sprite).find(component => component.spriteFrame)?.spriteFrame;
    check(sourceFrame, 'missing imported SpriteFrame for base renderer alpha');
    const childSprite = shape.addComponent(cc.Sprite);
    childSprite.spriteFrame = sourceFrame; childSprite.sizeMode = cc.Sprite.SizeMode.CUSTOM;
    shape.getComponent(cc.UITransform).setContentSize(8, 8);
    check(await ink() === 64, 'base UIRenderer hid child geometry');
    base.color = new cc.Color(255, 255, 255, 128);
    await ink();
    const pixels = target.readPixels();
    let maxColor = 0;
    for (let i = 0; i < pixels.length; i += 4) maxColor = Math.max(maxColor, pixels[i], pixels[i + 1], pixels[i + 2]);
    check(maxColor >= 126 && maxColor <= 129, 'base renderer inherited alpha: ' + maxColor
        + (typeof readNativeRenderState === 'function' ? ' root=' + readNativeRenderState(baseNode) + ' child=' + readNativeRenderState(shape) : ''));
    base.enabled = false; await ink(); base.enabled = true; await ink();
    baseNode._destroyImmediate();
    color.set(1, 2, 3, 4);
    check(color.r === 1 && color.a === 4, 'retained Color view not detached at destruction');
    check(await ink() === 0, 'base renderer teardown');
    holder.destroy();
    console.log('COMPONENT_RENDERERS ' + JSON.stringify({ rect, stroke, fonts, masked, mixed,
        base: { identity: true, metadata: true, serialization: true, childAlpha: maxColor, detachedColor: true } }));
}
