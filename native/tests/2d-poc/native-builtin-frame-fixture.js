// Frame and gap coverage is collected by the instrumented Native player.
function installNativeBuiltinFrameSample(cc, _native, _coverage, _frames, growPool, resizeTarget) {
    const { director, DirectorEvent, Node, Scene, Camera, Graphics, RenderRoot2D, UITransform, Color, RenderTexture } = cc;
    const loadScene = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = loadScene;
        const preparationEntries = {};
        const measure = (name, operation) => {
            let value;
            const run = () => {
                beginComponentPerf(true);
                try {
                    value = operation();
                } finally {
                    preparationEntries[name] = Number(endComponentPerf().split(',')[5]);
                }
            };
            console.log('FRAME_PREPARATION_SCOPE ' + name);
            if (!runNativePointerCallback({ run }, 'run', [], null)) throw Error('Failed preparation phase ' + name);
            return value;
        };
        const scene = new Scene('Native builtin frames');
        const cameraNode = new Node('Offscreen camera');
        const root = new Node('2D root');
        scene.addChild(cameraNode);
        scene.addChild(root);
        root.layer = cc.Layers.BitMask.UI_2D;
        root.addComponent(RenderRoot2D);
        const graphics = root.addComponent(Graphics);
        const camera = cameraNode.addComponent(Camera);
        cameraNode.setPosition(0, 0, 100);
        camera.projection = Camera.ProjectionType.ORTHO;
        camera.orthoHeight = 16;
        camera.visibility = root.layer;
        camera.clearFlags = 7;
        camera.clearColor = new Color(0, 0, 0, 255);
        const target = new RenderTexture();
        target.reset({ width: 32, height: 32 });
        camera.targetTexture = target;
        const { outgoing, prefab } = measure('loading', () => cc.deserialize([
            { outgoing: { __id__: 1 }, prefab: { __id__: 2 } },
            { __type__: 'cc.Scene', _name: 'Outgoing builtin scene' },
            { __type__: 'cc.Prefab', data: { __id__: 3 } },
            { __type__: 'cc.Node', _name: 'Outgoing UI', _components: [{ __id__: 4 }] },
            { __type__: 'cc.UITransform', node: { __id__: 3 } },
        ]));
        const outgoingNode = measure('instantiation', () => cc.instantiate(prefab));
        outgoing.addChild(outgoingNode);
        director.runSceneImmediate(outgoing);
        measure('switch', () => director.runSceneImmediate(scene, unloaded, launched));
        const switched = director.getScene() === scene && !cc.isValid(outgoing) && !cc.isValid(outgoingNode);

        const draw = color => {
            graphics.clear();
            graphics.fillColor = color;
            graphics.fillRect(-4, -4, 8, 8);
        };
        const pixel = (x, y) => Array.from(target.readPixels(x, y, 1, 1));
        draw(new Color(255, 0, 0, 255));
        setTimeout(() => {
            const before = pixel(16, 16);
            draw(new Color(0, 255, 0, 255));
            if (resizeTarget) target.resize(48, 24);
            const models = [];
            if (growPool) {
                const engineRoot = director.root;
                for (let i = 0; i < 40; ++i) models.push(engineRoot.createModel(jsb.Model));
                if (new Set(models).size !== 40 || models.some(model => !model)) throw Error('Native model pool did not grow');
                for (const model of models) engineRoot.destroyModel(model);
            }
            const pooledBefore = growPool ? countNativePooledModels(models) : undefined;
            const started = director.getTotalFrames();
            console.log('FRAME_SAMPLE_ARMED');
            setTimeout(() => {
                console.log('FRAME_SAMPLE_STEADY_END');
                const completedFrames = director.getTotalFrames() - started;
                const pool = growPool ? { before: pooledBefore, after: countNativePooledModels(models) } : undefined;
                const components = scene.getComponentsInChildren(cc.Component);
                const center = resizeTarget ? [24, 12] : [16, 16];
                const rendering = { before, after: pixel(...center), background: pixel(0, 0), switched,
                    active: components.every(component => component.enabledInHierarchy),
                    types: components.map(component => cc.js.getClassName(component)).sort(),
                    nativeTypes: [jsb.CameraComponent, n2d.Graphics, n2d.RenderRoot2D, n2d.UITransform].every(type =>
                        components.some(component => component.constructor === type)) };
                if (resizeTarget) rendering.targetSize = [target.width, target.height];
                const callbacks = [], probes = [];
                const renderCameraEnds = [];
                director.once(DirectorEvent.BEFORE_UPDATE, function coverageListener() {
                    const frame = director.getTotalFrames();
                    console.log('FRAME_SAMPLE_CALIBRATION');
                    callbacks.push(['listener', 0]);
                    const object = { get probe() { return coverageNativeGetter(); } };
                    function coverageNativeGetter() { probes.push('getter'); return 1; }
                    const proxy = new Proxy({}, { get: function coverageProxyGet() { probes.push('proxy'); return 2; } });
                    probes.push(['getter-api-entries', probeNativeProperty(object)]);
                    probes.push(['proxy-api-entries', probeNativeProperty(proxy)]);
                    director.root.pipelineEvent.once('render-camera-end', function coverageRenderCameraEnd(selected) {
                        renderCameraEnds.push(selected === camera.camera);
                    });
                    Promise.resolve().then(function coveragePromise() { callbacks.push(['promise', director.getTotalFrames() - frame]); });
                    // Collect after rendering so the following frame has to
                    // run even if weak render wrappers were reclaimed.
                    director.once(DirectorEvent.END_FRAME, function coverageCollectRenderWrappers() {
                        jsb.garbageCollect();
                    });
                });
                setTimeout(() => {
                    console.log('FRAME_SAMPLE_RESULT ' + JSON.stringify({
                        native: typeof jsb.Director?.prototype.adoptFrameDriver === 'function',
                        completedFrames, callbacks, probes, renderCameraEnds, components: components.length, rendering, preparationEntries, pool,
                    }));
                    cc.game.end();
                }, 1200);
            }, 6500);
        }, 300);
        return true;
    };
}
