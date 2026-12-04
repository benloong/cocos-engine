ccObjectLifecycleCaseNames = () => ['builtin-assembly-bindings'];

runCCObjectLifecycleCase = function (cc, name) {
    const states = {};
    const check = (label, value) => {
        if (value !== true) throw new Error(label);
        states[label] = value;
    };
    const orderIs = (node, ...expected) => {
        const actual = node._readComponents();
        return actual.length === expected.length && actual.every((component, i) => component === expected[i]);
    };
    const scene = new cc.Scene('Prepared scene');
    const source = new cc.Node('Prepared source');
    const target = new cc.Node('Prepared target');
    scene.addChild(source);
    scene.addChild(target);
    const layout = new cc.UITransform();
    const sprite = new cc.Sprite();
    const opacity = new cc.UIOpacity();
    sprite.spriteFrame = new cc.SpriteFrame();
    opacity.opacity = 123;
    check('detached graph is inactive', !scene.activeInHierarchy && !source.activeInHierarchy && !target.activeInHierarchy);
    check('construct without an owner', !layout.node && !sprite.node && !opacity.node);
    check('reject unbound value', source._mountComponent({ node: source }, -1) === false);
    check('mount three built-ins', source._mountComponent(layout, -1) === true &&
        source._mountComponent(sprite, -1) === true && source._mountComponent(opacity, -1) === true);
    check('read native membership in order', orderIs(source, layout, sprite, opacity) && orderIs(target));
    check('mount does not enable components', !layout.enabledInHierarchy && !sprite.enabledInHierarchy && !opacity.enabledInHierarchy);
    check('reject duplicate mount', source._mountComponent(sprite, -1) === false);
    check('reject mount on a second owner', target._mountComponent(sprite, -1) === false);
    check('reject unmount on a different owner', target._unmountComponent(sprite) === false);
    check('failed operations preserve both lists', orderIs(source, layout, sprite, opacity) && orderIs(target));
    check('unmount clears membership and owner', source._unmountComponent(sprite) === true &&
        !sprite.node && orderIs(source, layout, opacity));
    check('reject repeated unmount', source._unmountComponent(sprite) === false);
    jsb.garbageCollect();
    check('caller retains detached component across GC', cc.isValid(sprite, true) && !!sprite.spriteFrame);
    check('remount transfers ownership', target._mountComponent(sprite, -1) === true &&
        sprite.node === target && orderIs(target, sprite));
    check('remount preserves public identity and fields', target.getComponent(cc.Sprite) === sprite &&
        source.getComponent(cc.UIOpacity) === opacity && opacity.opacity === 123 && !sprite.enabledInHierarchy);
    const pending = new cc.UIOpacity();
    pending.destroy();
    check('reject pending destruction', source._mountComponent(pending, -1) === false && orderIs(source, layout, opacity));
    target.destroy();
    check('reject mount on a pending owner', target._mountComponent(new cc.UIOpacity(), -1) === false && orderIs(target, sprite));

    const canvasNode = new cc.Node('Prepared canvas');
    scene.addChild(canvasNode);
    const canvas = new cc.Canvas();
    const root = new cc.RenderRoot2D();
    const camera = new cc.Camera();
    check('mount canvas with an explicit render root and camera', canvasNode._mountComponent(canvas, -1) === true &&
        canvasNode._mountComponent(root, -1) === true && canvasNode._mountComponent(camera, -1) === true);
    canvas.cameraComponent = camera;
    check('canvas keeps the camera reference before activation', canvas.cameraComponent === camera &&
        !canvas.enabledInHierarchy && !root.enabledInHierarchy && !camera.enabledInHierarchy);
    check('reverse unmount restores the unpublished list', canvasNode._unmountComponent(camera) === true &&
        canvasNode._unmountComponent(root) === true && canvasNode._unmountComponent(canvas) === true && orderIs(canvasNode));
    check('detached canvas still references its detached camera', canvas.cameraComponent === camera &&
        !canvas.node && !root.node && !camera.node);
    const replacementNode = new cc.Node('Canvas with automatic root');
    const owner = replacementNode.addComponent(cc.Canvas);
    const automaticRoot = replacementNode.getComponent(cc.RenderRoot2D);
    const replacement = new cc.RenderRoot2D();
    const original = Symbol('component removed listener');
    const fail = component => {
        if (component === automaticRoot) throw original;
    };
    replacementNode.on(cc.Node.EventType.COMPONENT_REMOVED, fail);
    let thrown;
    try {
        replacementNode._mountComponent(replacement, -1);
    } catch (error) {
        thrown = error;
    } finally {
        replacementNode.off(cc.Node.EventType.COMPONENT_REMOVED, fail);
    }
    check('root replacement preserves the original removal error', thrown === original);
    check('failed root replacement withdraws its native membership', !replacement.node &&
        !replacementNode._readComponents().includes(replacement) && owner.node === replacementNode);
    check('detached replacement can be retried', replacementNode._mountComponent(replacement, -1) === true &&
        replacementNode.getComponent(cc.RenderRoot2D) === replacement && replacement.node === replacementNode);
    scene.destroy();
    return { case: name, status: 'observed', states };
};
