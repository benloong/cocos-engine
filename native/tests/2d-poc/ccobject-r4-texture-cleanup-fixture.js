ccObjectLifecycleCaseNames = () => ['asset-texture-cleanup-order'];

runCCObjectLifecycleCase = function (cc, caseName) {
    const CCObject = cc.Object || globalThis.cc?.Object;
    cc.director.pause();
    CCObject._deferredDestroy();
    const batcher = cc.director.root.batcher2D;
    const name = '_releaseDescriptorSetCache';
    const previous = Object.getOwnPropertyDescriptor(batcher, name);
    const release = batcher[name];
    const trace = [];
    const states = {};
    const sample = texture => [cc.isValid(texture), cc.isValid(texture, true), !!texture.getGFXTexture()];
    let current;
    try {
        Object.defineProperty(batcher, name, { configurable: true, value(...args) {
            trace.push(['descriptor-release', current.constructor.name, ...sample(current)]);
            return Reflect.apply(release, this, args);
        } });
        for (const Type of [cc.Texture2D, cc.TextureCube, cc.RenderTexture]) {
            current = new Type();
            current.reset({ width: 4, height: 4, mipmapLevel: 1 });
            const initial = sample(current);
            if (!initial[2]) throw Error(Type.name + ' did not allocate a GPU texture');
            trace.push(['initial', Type.name, ...initial]);
            let requested;
            if (typeof globalThis.probeTextureDescriptorCache === 'function') {
                const [accepted, cleanupSignals, cachedDuringCleanup, gpuCleared, reentryRejected, evicted] =
                    globalThis.probeTextureDescriptorCache(current, () => current.destroy());
                states[Type.name] = { accepted, cleanupSignals, cachedDuringCleanup, gpuCleared, reentryRejected, evicted };
                requested = accepted;
            } else requested = current.destroy();
            trace.push(['destroy', Type.name, requested, ...sample(current)]);
            trace.push(['repeat', Type.name, current.destroy(), ...sample(current)]);
            if (states[Type.name]) {
                // A second bridge call can see a freshly allocated GPU resource
                // while the original script-owned destruction is still queued.
                current.reset({ width: 4, height: 4, mipmapLevel: 1 });
                const [accepted, cleanupSignals, cachedDuringCleanup, gpuCleared, reentryRejected, evicted] =
                    globalThis.probeTextureDescriptorCache(current, () => current._destroy());
                states[Type.name].duplicateBridge = { accepted, cleanupSignals, cachedDuringCleanup, gpuCleared, reentryRejected, evicted };
            }
            CCObject._deferredDestroy();
            trace.push(['committed', Type.name, ...sample(current)]);
        }
    } finally {
        if (previous) Object.defineProperty(batcher, name, previous);
        else delete batcher[name];
    }
    return { case: caseName, status: 'observed', trace, states };
};
