ccObjectLifecycleCaseNames = () => ['mask-rect-source', 'mask-ellipse-source', 'mask-custom-source'];

runCCObjectLifecycleCase = function (cc, caseName) {
    const { director, Graphics, Mask, Node } = cc;
    const CCObject = cc.Object || globalThis.cc.Object;
    const flush = () => CCObject._deferredDestroy();
    const check = (condition, message) => { if (!condition) throw Error(message); };
    director.pause();
    const host = new Node('Mask Graphics ownership');
    host.active = false;
    director.getScene().addChild(host);
    const existing = caseName === 'mask-custom-source' ? host.addComponent(Graphics) : null;
    const mask = host.addComponent(Mask);
    if (caseName === 'mask-ellipse-source') mask.type = Mask.Type.GRAPHICS_ELLIPSE;
    if (existing) mask.type = Mask.Type.GRAPHICS_STENCIL;
    host.active = true;

    const graphics = host.getComponent(Graphics);
    check(graphics && (!existing || graphics === existing) && mask.subComp === graphics,
        'Mask must use the Graphics attached to its node');
    let stencilPixels;
    if (existing) {
        const layer = cc.Layers.BitMask.UI_2D;
        host.layer = layer;
        host.addComponent(cc.RenderRoot2D);
        const cameraNode = new Node('Mask offscreen camera');
        director.getScene().addChild(cameraNode);
        cameraNode.setPosition(0, 0, 100);
        const camera = cameraNode.addComponent(cc.Camera);
        camera.projection = cc.Camera.ProjectionType.ORTHO;
        camera.orthoHeight = 8;
        camera.visibility = layer;
        camera.clearFlags = 7;
        camera.clearColor = new cc.Color(0, 0, 0, 255);
        const target = new cc.RenderTexture();
        target.reset({ width: 16, height: 16 });
        camera.targetTexture = target;
        const content = new Node('Mask content');
        content.layer = layer;
        host.addChild(content);
        content.addComponent(Graphics).fillRect(-6, -6, 12, 12);
        graphics.fillRect(-2, -2, 4, 4);
        stencilPixels = () => {
            director.tick(1 / 60);
            return [target.readPixels(8, 8, 1, 1)[0], target.readPixels(12, 8, 1, 1)[0]];
        };
        check(stencilPixels().join() === '255,0', 'Graphics stencil clips the rendered pixels');
    }
    const pending = mask.destroy();
    flush();
    const retained = host.getComponent(Graphics) === graphics && cc.isValid(graphics, true) && graphics.node === host;
    const maskDestroyed = !cc.isValid(mask) && host.getComponent(Mask) === null;
    check(pending && retained && maskDestroyed, 'Graphics survives destruction of its Mask');
    if (stencilPixels) check(stencilPixels().join() === '255,255', 'content draws outside the removed Mask');
    host.destroy();
    flush();
    const sourceDestroyed = !cc.isValid(graphics) && !cc.isValid(host);
    check(sourceDestroyed, 'Node destruction still releases its Graphics');
    return { case: caseName, status: 'observed', states: { reused: !!existing, pending, retained, maskDestroyed, sourceDestroyed } };
};
