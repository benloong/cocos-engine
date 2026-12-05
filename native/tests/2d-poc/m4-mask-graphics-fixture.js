ccObjectLifecycleCaseNames = () => ['m4-mask', 'm4-graphics', 'm4-sprite-label'];

runCCObjectLifecycleCase = async function (cc, caseName) {
    const { BitmapFont, Camera, Canvas, Color, DirectorEvent, Graphics, Label, Layers, Mask, Node, RenderTexture, Sprite,
        SpriteFrame, Texture2D, UITransform, Vec2, director } = cc;
    const side = 96;
    const layer = Layers.Enum.UI_2D;
    const makeNode = (parent, name, width = side, height = side) => {
        const n = new Node(name);
        n.layer = layer;
        n.parent = parent;
        n.addComponent(UITransform).setContentSize(width, height);
        return n;
    };
    const canvasNode = makeNode(director.getScene(), 'M4 canvas');
    const cameraNode = makeNode(canvasNode, 'M4 camera');
    cameraNode.setPosition(0, 0, 1000);
    const camera = cameraNode.addComponent(Camera);
    camera.projection = Camera.ProjectionType.ORTHO;
    camera.orthoHeight = side / 2;
    camera.far = 2000;
    camera.visibility = layer;
    camera.clearFlags = 7;
    camera.clearColor = new Color(0, 0, 0, 255);
    const target = new RenderTexture();
    target.reset({ width: side, height: side });
    camera.targetTexture = target;
    const canvas = canvasNode.addComponent(Canvas);
    canvas.alignCanvasWithScreen = false;
    canvas.cameraComponent = camera;

    const red = new Color(255, 0, 0, 255);
    const green = new Color(0, 255, 0, 255);
    const events = [];
    const captures = {};
    const wait = () => new Promise(resolve => director.once(DirectorEvent.END_FRAME, resolve));
    async function capture(name, check) {
        await wait(); await wait();
        const pixels = target.readPixels();
        if (!pixels || pixels.length !== side * side * 4) throw Error('Invalid capture: ' + name);
        const view = new DataView(pixels.buffer, pixels.byteOffset, pixels.byteLength);
        const runs = [];
        let redCount = 0, greenCount = 0, previous = view.getUint32(0), length = 0;
        for (let i = 0; i < pixels.length; i += 4) {
            const rgba = view.getUint32(i);
            if (rgba === 0xff0000ff) redCount++;
            if (rgba === 0x00ff00ff) greenCount++;
            if (rgba !== previous) {
                runs.push(previous, length);
                previous = rgba;
                length = 0;
            }
            length++;
        }
        runs.push(previous, length);
        if (!check(redCount, greenCount)) throw Error(name + ': red=' + redCount + ', green=' + greenCount);
        events.push([name, redCount, greenCount]);
        captures[name] = runs;
    }
    function drawRect(parent, color, x, y, width, height) {
        const g = makeNode(parent, 'rect').addComponent(Graphics);
        g.fillColor = color;
        g.fillRect(x, y, width, height);
    }
    function makeFrame(halfTransparent) {
        const texture = new Texture2D();
        texture.reset({ width: 8, height: 8, format: Texture2D.PixelFormat.RGBA8888 });
        texture.setFilters(Texture2D.Filter.NEAREST, Texture2D.Filter.NEAREST);
        const data = new Uint8Array(8 * 8 * 4).fill(255);
        if (halfTransparent) {
            for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) data[(y * 8 + x) * 4 + 3] = 0;
        }
        texture.uploadData(data);
        const frame = new SpriteFrame();
        frame.texture = texture;
        frame.packable = false;
        return frame;
    }
    const assets = [];
    if (caseName === 'm4-mask') {
        for (const hasLayout of [false, true]) {
            const n = new Node('hit test');
            n.parent = canvasNode;
            n.setPosition(200, 180, 0);
            const layout = hasLayout ? n.addComponent(UITransform) : null;
            if (layout) layout.setContentSize(120, 60);
            const mask = n.addComponent(Mask);
            const attached = n.getComponents(UITransform);
            if (attached.length !== 1 || (layout && (attached[0] !== layout || layout.width !== 120 || layout.height !== 60))) {
                throw Error('Mask UITransform dependency was not preserved');
            }
            if (!mask.isHit(new Vec2(200, 180)) || mask.isHit(new Vec2(400, 380))) throw Error('Default Mask world hit test failed');
            events.push(['world-hit-' + (hasLayout ? 'existing-layout' : 'empty-host')]);
            n.destroy();
        }
        const host = makeNode(canvasNode, 'outer stencil', 48, 48);
        const outer = host.addComponent(Mask);
        const child = makeNode(host, 'inner stencil', 24, 24);
        const inner = child.addComponent(Mask);
        inner.enabled = false;
        drawRect(child, red, -48, -48, side, side);
        drawRect(canvasNode, green, 40, 40, 8, 8);
        await capture('rect', (r, g) => r === 2304 && g === 64);
        outer.inverted = true;
        await capture('rect-inverted', (r, g) => r === side * side - 2304 - 64 && g === 64);
        outer.inverted = false;
        inner.enabled = true;
        await capture('nested-rect', (r, g) => r === 576 && g === 64);
        inner.enabled = false;
        outer.type = Mask.Type.GRAPHICS_ELLIPSE;
        outer.segments = 32;
        await capture('ellipse', (r, g) => r >= 1760 && r <= 1850 && g === 64);
        outer.type = Mask.Type.GRAPHICS_STENCIL;
        const stencil = outer.subComp;
        if (!(stencil instanceof Graphics)) throw Error('Mask did not expose a Graphics stencil');
        stencil.clear();
        stencil.impl.rect(-12, -8, 24, 16);
        stencil.fill();
        await capture('graphics-stencil', (r, g) => r === 384 && g === 64);
        stencil.clear();
        await capture('graphics-stencil-empty', (r, g) => r === side * side - 64 && g === 64);
        outer.type = Mask.Type.SPRITE_STENCIL;
        const sprite = outer.subComp;
        if (!(sprite instanceof Sprite) || host.getComponent(Sprite) !== sprite) throw Error('Mask did not reuse the host Sprite');
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        const frame = makeFrame(true);
        assets.push(frame, frame.texture);
        sprite.spriteFrame = frame;
        outer.alphaThreshold = 0.5;
        await capture('sprite-stencil', (r, g) => r === 1152 && g === 64);
        outer.destroy();
        await capture('mask-destroy-restores-rendering', (r, g) => r === side * side - 64 && g === 64);
    } else if (caseName === 'm4-graphics') {
        const n = makeNode(canvasNode, 'graphics');
        const g = n.addComponent(Graphics);
        g.fillColor = red;
        g.strokeColor = red;
        g.fillRect(-16, -12, 32, 24);
        await capture('fill-rect', r => r === 768);
        const impl = g.impl;
        if (!impl || g.impl !== impl) throw Error('Graphics.impl identity changed');
        g.clear();
        await capture('clear', r => r === 0);
        g.roundRect(-36, 8, 30, 24, 6);
        g.ellipse(18, 21, 14, 9);
        g.fill();
        g.lineWidth = 4;
        g.arc(0, -17, 11, 0, Math.PI, false);
        g.stroke();
        await capture('round-rect-ellipse-arc', r => r > 950);
        for (let cap = 0; cap < 3; cap++) {
            for (let join = 0; join < 3; join++) {
                g.clear();
                g.lineCap = cap;
                g.lineJoin = join;
                g.lineWidth = 8;
                g.miterLimit = 2;
                g.moveTo(-24, -12);
                g.lineTo(-4, 19);
                g.quadraticCurveTo(5, -22, 16, -13);
                g.bezierCurveTo(26, -4, 12, 9, 27, 13);
                g.stroke();
                await capture('stroke-' + cap + '-' + join, r => r > 430);
            }
        }
        g.destroy();
        await capture('graphics-destroy', r => r === 0);
    } else {
        const frame = makeFrame(false);
        const font = new BitmapFont();
        assets.push(font, frame, frame.texture);
        font.fontSize = 8;
        font.spriteFrame = frame;
        font.fntConfig = { fontSize: 8, commonHeight: 8, atlasName: 'memory', kerningDict: {},
            fontDefDictionary: { 65: { rect: { x: 0, y: 0, width: 8, height: 8 }, xOffset: 0, yOffset: 0, xAdvance: 8 } } };
        font.onLoaded();
        const spriteNode = makeNode(canvasNode, 'sprite', 16, 16);
        spriteNode.setPosition(-20, 0, 0);
        const sprite = spriteNode.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.spriteFrame = frame;
        sprite.color = red;
        const labelNode = makeNode(canvasNode, 'bitmap label');
        labelNode.setPosition(20, 0, 0);
        const label = labelNode.addComponent(Label);
        label.font = font;
        label.useSystemFont = false;
        label.fontSize = 8;
        label.lineHeight = 8;
        label.string = 'A';
        label.color = green;
        await capture('sprite-and-bitmap-label', (r, g) => r === 256 && g === 64);
        spriteNode.destroy();
        await capture('bitmap-label-retains-shared-frame', (r, g) => r === 0 && g === 64);
    }
    canvasNode.destroy();
    await wait();
    for (const asset of assets) asset.destroy();
    target.destroy();
    return { case: caseName, status: 'observed', trace: events, states: { width: side, height: side, captures } };
};
