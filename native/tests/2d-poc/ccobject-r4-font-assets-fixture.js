ccObjectLifecycleCaseNames = () => ['asset-bitmap-font-sharing', 'asset-ttf-pending', 'asset-font-shared-rendering'];

runCCObjectLifecycleCase = function (cc, caseName) {
    if (caseName === 'asset-font-shared-rendering') return renderSharedFonts(cc, caseName);
    const CCObject = cc.Object || globalThis.cc?.Object;
    const trace = [];
    cc.director.pause();
    CCObject._deferredDestroy();
    if (caseName === 'asset-bitmap-font-sharing') {
        const texture = new cc.Texture2D();
        const frame = new cc.SpriteFrame();
        frame.texture = texture;
        const configure = font => {
            font.spriteFrame = frame;
            font.fontSize = 8;
            font.fntDataStr = 'font data';
            font.fntConfig = { fontSize: 8, commonHeight: 8, kerningDict: {},
                fontDefDictionary: { 65: { rect: { x: 0, y: 0, width: 8, height: 8 }, xAdvance: 8 } } };
            font.onLoaded();
            return font;
        };
        const first = configure(new cc.BitmapFont());
        const second = configure(new cc.LabelAtlas());
        const firstAtlas = first.fontDefDictionary, secondAtlas = second.fontDefDictionary;
        first._onPreDestroy = () => {
            trace.push(['pre-destroy', first.spriteFrame === frame, first.fntConfig?.fontSize, first.fontSize,
                first.fontDefDictionary === firstAtlas, cc.isValid(frame)]);
        };
        trace.push(['loaded', firstAtlas.getTexture() === texture, secondAtlas.getTexture() === texture, texture.refCount,
            firstAtlas.getLetter('65')?.w, secondAtlas.getLetter('65')?.w]);
        trace.push(['request', first.destroy(), first.destroy(), first.spriteFrame === frame, first.fntConfig?.fontSize,
            first.fontSize, first.fontDefDictionary === firstAtlas, cc.isValid(texture, true)]);
        CCObject._deferredDestroy();
        trace.push(['commit', first.spriteFrame == null, first.fntConfig == null, first.fontDefDictionary == null,
            firstAtlas.getTexture() === texture, second.spriteFrame === frame, second.fontDefDictionary === secondAtlas,
            frame.texture === texture, cc.isValid(frame, true), cc.isValid(texture, true)]);
        second.destroy();
        CCObject._deferredDestroy();
        trace.push(['second-commit', second.spriteFrame == null, second.fontDefDictionary == null,
            secondAtlas.getTexture() === texture, cc.isValid(frame, true), cc.isValid(texture, true)]);
        firstAtlas.texture = null;
        trace.push(['atlas-unlink', texture.refCount, cc.isValid(texture, true)]);
        secondAtlas.texture = null;
        trace.push(['last-unlink', texture.refCount, cc.isValid(texture, true)]);
        frame.destroy();
        if (cc.isValid(texture, true)) texture.destroy();
    } else {
        const font = new cc.TTFFont();
        const peer = new cc.TTFFont();
        const native = typeof globalThis.jsb !== 'undefined';
        const source = 'assets/m6-ttf/native/74/748bb085-20ec-4ee9-8792-c41c97d006ee/M6BundledThonburi.ttf';
        if (native) {
            const path = jsb.fileUtils.fullPathForFilename(source);
            if (!font.loadFontData(path, 'R4Family') || !peer.loadFontData(path, 'R4Peer')) throw Error('Could not load the bundled TTF twice');
        } else {
            font._nativeAsset = 'R4Family';
            peer._nativeAsset = 'R4Peer';
        }
        const residentBytes = native ? font.getFontDataSize() : 0;
        if (native && (residentBytes === 0 || peer.getFontDataSize() !== residentBytes)) throw Error('Shared font source was not retained');
        font._onPreDestroy = () => {
            if (native && font.getFontDataSize() !== residentBytes) throw Error('TTF bytes released before commit');
            trace.push(['pre-destroy', font._nativeAsset, cc.isValid(font)]);
        };
        trace.push(['request', font.destroy(), font.destroy(), font._nativeAsset, cc.isValid(font), cc.isValid(font, true)]);
        CCObject._deferredDestroy();
        if (native && (font.getFontDataSize() !== 0 || peer.getFontDataSize() !== residentBytes)) throw Error('TTF commit did not release only its own data');
        trace.push(['commit', font._nativeAsset, cc.isValid(font), peer._nativeAsset, cc.isValid(peer)]);
        peer.destroy();
        CCObject._deferredDestroy();
        if (native && peer.getFontDataSize() !== 0) throw Error('Peer TTF data survived destruction');
    }
    CCObject._deferredDestroy();
    return { case: caseName, status: 'observed', trace, states: {} };
};

async function renderSharedFonts(cc, caseName) {
    const { Camera, Canvas, Color, DirectorEvent, Label, Layers, Node, RenderTexture, SpriteFrame,
        Texture2D, UITransform, director } = cc;
    const side = 64;
    const layer = Layers.Enum.UI_2D;
    const node = (parent, name) => {
        const result = new Node(name);
        result.layer = layer;
        result.parent = parent;
        result.addComponent(UITransform).setContentSize(side, side);
        return result;
    };
    const root = node(director.getScene(), 'Font lifecycle canvas');
    const view = node(root, 'Camera');
    view.setPosition(0, 0, 1000);
    const camera = view.addComponent(Camera);
    camera.projection = Camera.ProjectionType.ORTHO;
    camera.orthoHeight = side / 2;
    camera.far = 2000;
    camera.visibility = layer;
    camera.clearFlags = 7;
    camera.clearColor = new Color(0, 0, 0, 255);
    const target = new RenderTexture();
    target.reset({ width: side, height: side });
    camera.targetTexture = target;
    const canvas = root.addComponent(Canvas);
    canvas.alignCanvasWithScreen = false;
    canvas.cameraComponent = camera;
    const texture = new Texture2D();
    texture.reset({ width: 8, height: 8, format: Texture2D.PixelFormat.RGBA8888 });
    texture.uploadData(new Uint8Array(8 * 8 * 4).fill(255));
    const frame = new SpriteFrame();
    frame.texture = texture;
    frame.packable = false;
    const font = type => {
        const result = new type();
        result.fontSize = 8;
        result.spriteFrame = frame;
        result.fntConfig = { fontSize: 8, commonHeight: 8, kerningDict: {},
            fontDefDictionary: { 65: { rect: { x: 0, y: 0, width: 8, height: 8 }, xOffset: 0, yOffset: 0, xAdvance: 8 } } };
        result.onLoaded();
        return result;
    };
    const first = font(cc.BitmapFont), second = font(cc.LabelAtlas);
    const makeLabel = (x, color) => {
        const host = node(root, 'Glyph');
        host.setPosition(x, 0, 0);
        const label = host.addComponent(Label);
        label.font = first;
        label.fontSize = label.lineHeight = 8;
        label.string = 'A';
        label.color = color;
        return label;
    };
    const left = makeLabel(-15, new Color(255, 0, 0, 255));
    const right = makeLabel(15, new Color(0, 255, 0, 255));
    const trace = [], captures = {};
    const wait = () => new Promise(resolve => director.once(DirectorEvent.END_FRAME, resolve));
    async function capture(name, expectedRed) {
        await wait(); await wait();
        const bytes = target.readPixels();
        const words = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        let red = 0, green = 0;
        const pixels = [];
        for (let offset = 0; offset < bytes.length; offset += 4) {
            const color = words.getUint32(offset);
            if (color === 0xff0000ff) red++;
            if (color === 0x00ff00ff) green++;
            if (color !== 255) pixels.push(offset / 4, color);
        }
        if (red !== expectedRed || green !== 64) throw Error(name + ': red=' + red + ', green=' + green);
        trace.push([name, red, green]);
        captures[name] = pixels;
    }
    await capture('two-labels-one-font', 64);
    right.font = second;
    await capture('two-fonts-one-frame', 64);
    left.node.destroy();
    first.destroy();
    await capture('survivor-after-peer-destruction', 0);
    root.destroy();
    await wait();
    second.destroy();
    frame.destroy();
    texture.destroy();
    target.destroy();
    return { case: caseName, status: 'observed', trace, states: { side, captures } };
}
