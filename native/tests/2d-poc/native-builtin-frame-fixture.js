// Frame and gap coverage is collected by the instrumented Native player.
function installNativeBuiltinFrameSample(cc) {
    const { director, DirectorEvent, Node, Scene, Camera, Graphics, RenderRoot2D, UITransform, Color, RenderTexture } = cc;
    const loadScene = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = loadScene;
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
        const outgoing = new Scene('Outgoing builtin scene');
        const outgoingNode = new Node('Outgoing UI');
        outgoingNode.addComponent(UITransform);
        outgoing.addChild(outgoingNode);
        director.runSceneImmediate(outgoing);
        director.runSceneImmediate(scene, unloaded, launched);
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
            const started = director.getTotalFrames();
            console.log('FRAME_SAMPLE_ARMED');
            setTimeout(() => {
                console.log('FRAME_SAMPLE_STEADY_END');
                const completedFrames = director.getTotalFrames() - started;
                const components = scene.getComponentsInChildren(cc.Component);
                const rendering = { before, after: pixel(16, 16), background: pixel(0, 0), switched,
                    active: components.every(component => component.enabledInHierarchy),
                    types: components.map(component => cc.js.getClassName(component)).sort(),
                    nativeTypes: [jsb.CameraComponent, n2d.Graphics, n2d.RenderRoot2D, n2d.UITransform].every(type =>
                        components.some(component => component.constructor === type)) };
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
                        native: typeof jsb.Director?._installFrameStages === 'function',
                        completedFrames, callbacks, probes, renderCameraEnds, components: components.length, rendering,
                    }));
                    cc.game.end();
                }, 1200);
            }, 6500);
        }, 300);
        return true;
    };
}
