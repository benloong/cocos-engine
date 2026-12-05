ccObjectLifecycleCaseNames = () => ['r6-director-purge', 'r6-director-end', 'r6-director-reset'];

runCCObjectLifecycleCase = function (cc, caseName) {
    const { director, Director, Scene, Node, UIOpacity, TextAsset, assetManager } = cc;
    const CCObject = cc.Object || globalThis.cc.Object;
    const trace = [];
    const source = new Scene('R6 teardown source');
    const child = new Node('R6 native UI');
    source.addChild(child);
    const opacity = child.addComponent(UIOpacity);
    const persistent = new Node('R6 persistent UI');
    source.addChild(persistent);
    persistent.addComponent(UIOpacity);
    director.runSceneImmediate(source);
    director.addPersistRootNode(persistent);
    const scheduler = director.getScheduler();
    const target = { id: 'R6 teardown timer' };
    const timer = () => trace.push(['old-timer']);
    scheduler.schedule(timer, target, 1);
    const cached = new TextAsset();
    cached._uuid = 'r6-director-teardown-asset';
    assetManager.assets.add(cached._uuid, cached);

    const sample = (name) => trace.push([
        name, director.getScene()?.name ?? null, cc.isValid(source), cc.isValid(source, true),
        opacity.enabledInHierarchy, director.isPersistRootNode(persistent), scheduler.isScheduled(timer, target),
        assetManager.assets.has(cached._uuid), cc.isValid(cached, true),
    ]);
    sample('before');
    if (caseName === 'r6-director-end') {
        director.once(Director.EVENT_END_FRAME, () => sample('before-end-listener'));
        director.end();
        director.once(Director.EVENT_END_FRAME, () => sample('after-end-listener'));
        sample('end-requested');
        const frame = director.getTotalFrames();
        director.tick(1 / 60);
        trace.push(['end-frame-advance', director.getTotalFrames() - frame]);
    } else if (caseName === 'r6-director-reset') {
        director.once(Director.EVENT_RESET, () => sample('reset-event'));
        director.reset();
    } else {
        director.purgeDirector();
    }
    sample('after');
    CCObject._deferredDestroy();
    sample('destroy-flush');
    const next = new Scene('R6 teardown replacement');
    const nextChild = new Node('R6 replacement UI');
    next.addChild(nextChild);
    const nextOpacity = nextChild.addComponent(UIOpacity);
    director.runSceneImmediate(next);
    const frame = director.getTotalFrames();
    director.tick(1 / 60);
    return {
        case: caseName,
        status: 'observed',
        trace,
        states: { recovered: director.getScene() === next, nextComponentActive: nextOpacity.enabledInHierarchy,
            replacementFrameAdvance: director.getTotalFrames() - frame, originalChildValid: cc.isValid(child),
            originalComponentValid: cc.isValid(opacity), cachedAssetValid: cc.isValid(cached) },
    };
};
