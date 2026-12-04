ccObjectLifecycleCaseNames = () => ['asset-ref-contract', 'asset-shared-2d-dependencies'];

runCCObjectLifecycleCase = function (cc, caseName) {
    const CCObject = cc.Object || globalThis.cc?.Object;
    cc.director.pause();
    CCObject._deferredDestroy();
    const trace = [], states = {};
    const snapshot = asset => [asset.refCount, cc.isValid(asset), cc.isValid(asset, true)];

    if (caseName === 'asset-ref-contract') {
        const asset = new cc.Asset();
        const manager = cc.assetManager.getReleaseManager();
        const previous = Object.getOwnPropertyDescriptor(manager, 'tryRelease');
        try {
            Object.defineProperty(manager, 'tryRelease', { configurable: true, value(value) {
                trace.push(['tryRelease', this === manager, value === asset, ...snapshot(value)]);
            } });
            trace.push(['initial', ...snapshot(asset)]);
            trace.push(['add', asset.addRef() === asset, ...snapshot(asset)]);
            trace.push(['add', asset.addRef() === asset, ...snapshot(asset)]);
            trace.push(['dec-manual', asset.decRef(false) === asset, ...snapshot(asset)]);
            trace.push(['dec-default', asset.decRef() === asset, ...snapshot(asset)]);
            trace.push(['dec-zero', asset.decRef(true) === asset, ...snapshot(asset)]);
            asset.addRef();
            trace.push(['destroy', asset.destroy(), ...snapshot(asset)]);
            trace.push(['repeat', asset.destroy(), ...snapshot(asset)]);
            CCObject._deferredDestroy();
            trace.push(['commit', ...snapshot(asset)]);
        } finally {
            if (previous) Object.defineProperty(manager, 'tryRelease', previous);
            else delete manager.tryRelease;
        }

        const nativeProbe = new cc.Asset();
        if (typeof nativeProbe.addAssetRef === 'function') {
            nativeProbe.addAssetRef();
            states.nativeLedgerAfterIncrement = [nativeProbe.refCount, nativeProbe.getAssetRefCount()];
            nativeProbe.decRef(false);
            states.nativeLedgerAfterDecrement = [nativeProbe.refCount, nativeProbe.getAssetRefCount()];
        }
        nativeProbe.destroy();
        CCObject._deferredDestroy();
    } else {
        const texture = new cc.Texture2D();
        const frame = new cc.SpriteFrame();
        frame.texture = texture;
        const first = new cc.Node('first'), second = new cc.Node('second');
        first.addComponent(cc.Sprite).spriteFrame = frame;
        second.addComponent(cc.Sprite).spriteFrame = frame;
        frame.addRef();
        texture.addRef();
        trace.push(['shared', ...snapshot(frame), ...snapshot(texture)]);
        first.destroy();
        CCObject._deferredDestroy();
        trace.push(['one-left', second.getComponent(cc.Sprite).spriteFrame === frame, frame.texture === texture,
            ...snapshot(frame), ...snapshot(texture)]);
        second.destroy();
        CCObject._deferredDestroy();
        trace.push(['no-owners', ...snapshot(frame), ...snapshot(texture)]);
        frame.decRef(false);
        texture.decRef(false);
        frame.destroy();
        CCObject._deferredDestroy();
        trace.push(['frame-destroyed', ...snapshot(frame), ...snapshot(texture)]);
        texture.destroy();
        CCObject._deferredDestroy();
        trace.push(['texture-destroyed', ...snapshot(texture)]);
    }
    return { case: caseName, status: 'observed', trace, states };
};
