ccObjectLifecycleCaseNames = () => ['r7-legacy-prefab-plan'];

runCCObjectLifecycleCase = function (cc, caseName) {
    cc.director.pause();
    const marker = Symbol('legacy prefab plan failure');
    const trace = [];
    const root = new cc.Node('legacy-template');
    const child = new cc.Node('legacy-child');
    root.addChild(child);
    root.addComponent(cc.UIOpacity).opacity = 73;
    child.addComponent(cc.UITransform).setContentSize(40, 60);

    const prefab = new cc.Prefab();
    prefab.data = root;
    const info = new (cc.cclegacy || globalThis.cc)._PrefabInfo();
    info.root = root;
    info.asset = prefab;
    root._prefab = info;
    prefab.optimizationPolicy = cc.Prefab.OptimizationPolicy.MULTI_INSTANCE;
    const nativeFirst = nativePrefabPlanClaim('instantiatePrefab', prefab);
    const nativeCache = typeof prefab._createFunction === 'function';
    prefab.compileCreateFunction();
    const compiled = prefab._createFunction;
    const checkGraph = node => node !== root && node.getComponent(cc.UIOpacity).opacity === 73
        && node.children.length === 1 && node.children[0].name === child.name
        && node.children[0].getComponent(cc.UITransform).height === 60
        && node.children[0].parent === node;
    const first = prefab._doInstantiate();
    const states = {
        nativeCache,
        nativeGraph: checkGraph(nativeFirst),
        compiledPlan: typeof compiled === 'function',
        firstGraph: checkGraph(first),
    };
    const cloning = cc.game._isCloning;
    let fail = true;
    Object.defineProperty(prefab, '_createFunction', {
        configurable: true,
        get () {
            trace.push('read');
            return function (redirect) {
                trace.push('invoke');
                if (fail) throw marker;
                return compiled.call(this, redirect);
            };
        },
    });
    try {
        prefab._doInstantiate();
    } catch (error) {
        states.originalError = error === marker;
    }
    states.cloningRestored = cc.game._isCloning === cloning;
    fail = false;
    const recovered = prefab._doInstantiate();
    states.recoveredGraph = checkGraph(recovered) && recovered !== first;
    states.retryOrder = trace.join(',') === 'read,read,invoke,read,read,invoke';
    if (!Object.values(states).every(Boolean) || !states.originalError) {
        throw Error(JSON.stringify({ states, trace }));
    }
    for (const node of [root, nativeFirst, first, recovered]) node.destroy();
    prefab.destroy();
    (cc.Object || globalThis.cc.Object)._deferredDestroy();
    return { case: caseName, status: 'observed', trace, states };
};
