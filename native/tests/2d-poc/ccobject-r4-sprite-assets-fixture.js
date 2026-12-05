ccObjectLifecycleCaseNames = () => ['asset-sprite-atlas-sharing', 'asset-sprite-frame-unpack', 'asset-sprite-immediate-release'];

runCCObjectLifecycleCase = function (cc, caseName) {
    const CCObject = cc.Object || globalThis.cc?.Object;
    cc.director.pause();
    CCObject._deferredDestroy();
    const trace = [], states = {};
    const pixels = {
        _data: new Uint8Array(4 * 4 * 4).fill(255), _compressed: false, width: 4, height: 4,
        format: cc.Texture2D.PixelFormat.RGBA8888,
    };
    let source = pixels;
    if (typeof globalThis.jsb === 'undefined' && caseName === 'asset-sprite-frame-unpack') {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 4;
        canvas.getContext('2d').fillRect(0, 0, 4, 4);
        source = canvas;
    }
    const image = new cc.ImageAsset(source);
    const texture = new cc.Texture2D();
    texture.image = image;
    const makeFrame = (x) => {
        const frame = new cc.SpriteFrame();
        frame.texture = texture;
        frame.rect = new cc.Rect(x, 0, 2, 2);
        return frame;
    };
    const first = makeFrame(0), second = makeFrame(1);
    if (caseName === 'asset-sprite-atlas-sharing') {
        const atlas = new cc.SpriteAtlas(), other = new cc.SpriteAtlas();
        atlas.spriteFrames = { first, alias: first, second };
        other.spriteFrames = { first, second };
        const slots = atlas.spriteFrames;
        const retained = atlas.getSpriteFrames();
        trace.push(['initial', retained.length, retained[0] === retained[1], retained[2] === second,
            atlas.getTexture() === texture, other.getSpriteFrame('first') === first]);
        atlas._onPreDestroy = () => {
            trace.push(['atlas-hook', atlas.spriteFrames === slots, atlas.getSpriteFrame('alias') === first,
                atlas.getTexture() === texture, cc.isValid(first)]);
        };
        trace.push(['atlas-request', atlas.destroy(), atlas.destroy(), atlas.spriteFrames === slots,
            atlas.getSpriteFrame('first') === first, cc.isValid(atlas), cc.isValid(atlas, true)]);
        atlas.spriteFrames.added = second;
        trace.push(['pending-slot', slots.added === second, atlas.getSpriteFrame('added') === second]);
        CCObject._deferredDestroy();
        trace.push(['atlas-commit', cc.isValid(atlas), atlas.spriteFrames == null, slots.first === first,
            other.getSpriteFrame('first') === first, cc.isValid(first), first.texture === texture]);
        first._onPreDestroy = () => { trace.push(['frame-hook', first.texture === texture, cc.isValid(texture)]); };
        trace.push(['frame-request', first.destroy(), first.texture === texture, other.getSpriteFrame('first') === first]);
        CCObject._deferredDestroy();
        trace.push(['frame-commit', cc.isValid(first), first.texture == null, other.getSpriteFrame('first') === first,
            other.getTexture() == null, second.texture === texture, cc.isValid(texture)]);
        if (globalThis.jsb && atlas.getSpriteFrameNames().length !== 0) throw Error('Native atlas still owns frame slots');
        other.destroy();
        second.destroy();
    } else if (caseName === 'asset-sprite-frame-unpack') {
        const manager = cc.dynamicAtlasManager || cc.internal?.dynamicAtlasManager || globalThis.cc?.internal?.dynamicAtlasManager;
        manager.reset();
        // Native runtime packing is disabled. Use the real manager and Atlas
        // implementation directly to exercise the asset's detach path.
        const enabled = manager._enabled;
        manager._enabled = true;
        manager.packToDynamicAtlas(null, first);
        manager.packToDynamicAtlas(null, second);
        const packed = first.texture;
        if (packed === texture || second.texture !== packed || manager.atlasCount !== 1) throw Error('Shared dynamic atlas was not populated');
        const beforeDetach = manager.deleteAtlasSpriteFrame;
        manager.deleteAtlasSpriteFrame = function (frame) {
            if (frame === first) trace.push(['detach', cc.isValid(frame, true), frame.original?._texture === texture, manager.atlasCount]);
            return beforeDetach.call(this, frame);
        };
        first._onPreDestroy = () => {
            trace.push(['frame-hook', first.texture === packed, first.original?._texture === texture, cc.isValid(packed)]);
        };
        trace.push(['request', first.destroy(), first.texture === packed, first.original?._texture === texture,
            second.texture === texture, second.original == null, second.rect.x, manager.atlasCount, cc.isValid(packed, true)]);
        trace.push(['duplicate', first.destroy(), manager.atlasCount]);
        CCObject._deferredDestroy();
        trace.push(['commit', first.texture == null, first.original == null, cc.isValid(first), cc.isValid(packed),
            second.texture === texture, cc.isValid(texture)]);
        manager.deleteAtlasSpriteFrame = beforeDetach;
        manager._enabled = enabled;
        second.destroy();
    } else {
        const atlas = new cc.SpriteAtlas();
        atlas.spriteFrames = { first, second };
        atlas._destroyImmediate();
        first._destroyImmediate();
        trace.push(['immediate', cc.isValid(atlas), cc.isValid(first), first.texture == null, cc.isValid(second),
            second.texture === texture, cc.isValid(texture)]);
        if (globalThis.jsb && atlas.getSpriteFrameNames().length !== 0) throw Error('Native atlas still owns frame slots');
        second.destroy();
    }
    texture.destroy();
    image.destroy();
    CCObject._deferredDestroy();
    return { case: caseName, status: 'observed', trace, states };
};
