ccObjectLifecycleCaseNames = () => ['asset-shared-image-ownership', 'asset-mipmap-data-views'];

runCCObjectLifecycleCase = function (cc, caseName) {
    const CCObject = cc.Object || globalThis.cc?.Object;
    cc.director.pause();
    CCObject._deferredDestroy();
    const trace = [], states = {};
    const source = (data, width, height, sizes = []) => ({
        _data: data, _compressed: sizes.length > 0, width, height,
        format: cc.Texture2D.PixelFormat.RGBA8888, mipmapLevelDataSize: sizes,
    });
    const bytes = image => ArrayBuffer.isView(image.data) ? [...image.data] : null;
    if (caseName === 'asset-shared-image-ownership') {
        const pixels = new Uint8Array([25, 50, 75, 255]);
        const image = new cc.ImageAsset(source(pixels, 1, 1));
        const first = new cc.Texture2D(), second = new cc.Texture2D(), cube = new cc.TextureCube();
        first.image = image;
        second.image = image;
        cube.mipmaps = [{ front: image, back: image, left: image, right: image, top: image, bottom: image }];
        const secondView = second.getGFXTexture(), cubeView = cube.getGFXTexture();
        trace.push(['initial', first.image === image, second.image === image, image.data === pixels,
            image.extractMipmap0() === image, image.extractMipmaps()[0] === image, !!secondView, !!cubeView,
            first.getGFXTexture() !== secondView, cube.mipmaps[0].front === image]);
        trace.push(['first-request', first.destroy(), first.mipmaps?.length, !!first.getGFXTexture(), cc.isValid(image), second.image === image]);
        CCObject._deferredDestroy();
        trace.push(['first-commit', cc.isValid(first), cc.isValid(image), second.image === image, bytes(image),
            second.getGFXTexture() === secondView, cube.getGFXTexture() === cubeView]);
        trace.push(['second-request', second.destroy(), second.mipmaps?.length, !!second.getGFXTexture(), cc.isValid(image)]);
        CCObject._deferredDestroy();
        trace.push(['cube-request', cube.destroy(), cube.mipmaps?.length, !!cube.getGFXTexture(), cc.isValid(image)]);
        CCObject._deferredDestroy();
        trace.push(['image-request', image.destroy(), cc.isValid(image, true), bytes(image)]);
        CCObject._deferredDestroy();
        trace.push(['image-commit', cc.isValid(image), image.data == null, [...pixels]]);
    } else {
        const pixels = new Uint8Array([11, 22, 33, 44, 55, 66, 77, 88]);
        const image = new cc.ImageAsset(source(new Uint8Array(pixels.buffer, 2), 4, 2, [4, 2, 2]));
        const top = image.extractMipmap0(), levels = image.extractMipmaps();
        trace.push(['levels', levels.map(level => [level.width, level.height, bytes(level)])]);
        trace.push(['top', top !== image, bytes(top), top.data?.buffer === pixels.buffer]);
        pixels[1] = 91;
        trace.push(['alias', bytes(top), bytes(levels[0])]);
        image.reset(source(new Uint8Array([9, 8, 7, 6]), 1, 1));
        trace.push(['reset', bytes(image), bytes(top), bytes(levels[2])]);
        image.destroy();
        CCObject._deferredDestroy();
        trace.push(['owner-commit', image.data == null, cc.isValid(top), bytes(top), bytes(levels[1])]);
        top.destroy();
        CCObject._deferredDestroy();
        trace.push(['view-commit', top.data == null, cc.isValid(levels[0]), bytes(levels[0])]);
        for (const level of levels) level.destroy();
        CCObject._deferredDestroy();
        if (typeof globalThis.probeOwnedImageMipmaps === 'function') states.nativePixelOwnership = globalThis.probeOwnedImageMipmaps();
    }
    return { case: caseName, status: 'observed', trace, states };
};
