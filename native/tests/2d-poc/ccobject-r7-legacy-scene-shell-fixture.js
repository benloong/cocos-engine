ccObjectLifecycleCaseNames = () => ['r7-legacy-scene-shell'];

runCCObjectLifecycleCase = function (cc, caseName) {
    cc.director.pause();
    const trace = [];
    const marker = {};
    let fail = true;
    let preservedError = false;
    let retryable = false;
    const { Scene, Node } = cc;
    const prototype = Scene.prototype;
    const scene = new Scene('legacy-shell');
    const child = new Node('child');
    scene.addChild(child);
    const globals = scene.globals;
    const wrapBatch = child._onBatchCreated;
    child._onBatchCreated = function (fromEditor) {
        trace.push(['batch', this === child, fromEditor, this._siblingIndex]);
        return wrapBatch.call(this, fromEditor);
    };
    jsb.Node._installNativeShell(undefined, {
        scene: {
            prototype,
            descriptors: Object.getOwnPropertyDescriptors(prototype),
            node: Node,
            loading: {
                editor: false,
                test: false,
                expand (owner) { trace.push(['expand', owner === scene]); },
                overrides (owner) {
                    trace.push(['overrides', owner === scene]);
                    if (fail) throw marker;
                },
                children (owner) { trace.push(['children', owner === scene]); },
                load () { trace.push(['load', this === scene]); },
            },
        },
    });
    try {
        scene._load();
    } catch (error) {
        preservedError = error === marker;
        retryable = !scene._inited;
    }
    fail = false;
    scene._load();
    scene._load();
    const states = {
        preservedError,
        retryable,
        initialized: scene._inited === true,
        sceneIdentity: scene._scene === scene && child.parent === scene,
        globalsIdentity: scene.globals === globals && globals instanceof cc.SceneGlobals,
    };
    const expected = [
        ['expand', true], ['overrides', true],
        ['expand', true], ['overrides', true], ['batch', true, false, 0], ['children', true], ['load', true],
        ['children', true], ['load', true],
    ];
    if (!Object.values(states).every(Boolean) || JSON.stringify(trace) !== JSON.stringify(expected)) {
        throw Error(JSON.stringify({ states, trace }));
    }
    scene.destroy();
    (cc.Object || globalThis.cc.Object)._deferredDestroy();
    return { case: caseName, status: 'observed', trace, states };
};
