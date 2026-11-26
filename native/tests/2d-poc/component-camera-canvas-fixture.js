// Runs with the project's real render window, view and scene. The same prefab
// is deserialized by both players before its hierarchy becomes active.
async function verifyCameraCanvas(cc, native, nextFrame, check) {
    const { Node, Camera, Canvas, RenderRoot2D, UITransform } = cc;
    const rootActive = node => node.getComponents(RenderRoot2D).some(root => root.enabledInHierarchy);
    const checkClass = (name, type, binding, instance) => {
        check((type === binding) === native && cc.js.getClassByName('cc.' + name) === type, name + ' public binding');
        check(instance.node.getComponent(type) === instance && instance instanceof cc.Component, name + ' query identity');
        if (!native) return;
        check(jsb.Node._componentBindingInfo(instance).id === instance.uuid, name + ' native id');
        class Invalid extends type {}
        for (const attempt of [() => new Invalid(), () => instance.node.addComponent(Invalid),
            () => cc._decorator.ccclass('Invalid' + name)(Invalid)]) {
            let rejected = false;
            try { attempt(); } catch (error) { rejected = error instanceof TypeError; }
            check(rejected, name + ' allowed script inheritance');
        }
    };
    const serialize = Object.getOwnPropertySymbols(Node.prototype).find(key => key.description === '[[Serialize]]');
    const savedComponents = node => {
        let components;
        node[serialize]({ writeThis() { components = node._components.slice(); } }, { root: node, customArguments: {} });
        return components;
    };
    const prefab = cc.deserialize([
        { __type__: 'cc.Prefab', data: { __id__: 1 } },
        { __type__: 'cc.Node', _name: 'P6 canvas', _active: false, _children: [{ __id__: 3 }], _components: [{ __id__: 2 }] },
        { __type__: 'cc.Canvas', node: { __id__: 1 }, _alignCanvasWithScreen: true, _cameraComponent: { __id__: 4 } },
        { __type__: 'cc.Node', _name: 'P6 camera', _parent: { __id__: 1 }, _components: [{ __id__: 4 }] },
        { __type__: 'cc.Camera', node: { __id__: 3 }, _projection: Camera.ProjectionType.ORTHO, _priority: 17,
            _orthoHeight: 25, _near: 0.5, _far: 3000, _depth: 0.75, _stencil: 2, _fov: 58,
            _color: { __type__: 'cc.Color', r: 32, g: 48, b: 64, a: 255 },
            _rect: { __type__: 'cc.Rect', x: 0, y: 0, width: 0.5, height: 1 } },
    ]);
    const source = prefab.data.getComponent(Canvas);
    const prefabTexture = new cc.RenderTexture();
    prefabTexture.reset({ width: 12, height: 12 });
    source.cameraComponent._targetTexture = prefabTexture;
    const host = cc.instantiate(prefab);
    const canvas = host.getComponent(Canvas), camera = canvas.cameraComponent;
    check(camera && camera !== source.cameraComponent && camera === host.children[0].getComponent(Camera), 'cloned camera reference');
    check(camera.targetTexture === prefabTexture, 'Prefab RenderTexture identity');
    camera.targetTexture = null;
    checkClass('Camera', Camera, jsb.CameraComponent, camera);
    checkClass('Canvas', Canvas, n2d.Canvas, canvas);
    const root = host.getComponent(RenderRoot2D);
    if (native) {
        checkClass('RenderRoot2D', RenderRoot2D, n2d.RenderRoot2D, root);
        check(root !== canvas && host.getComponents(RenderRoot2D).length === 1 && host.getComponent(UITransform), 'restored runtime root');
        const saved = savedComponents(host);
        check(saved.includes(canvas) && !saved.includes(root) && host.components.includes(root), 'implicit root would be saved');
    }
    check(camera.camera === null && camera.priority === 17 && camera.fov === 58 && camera.clearStencil === 2
        && camera.clearColor.g === 48 && camera.rect.width === 0.5, 'inactive camera serialization');
    const scene = cc.director.getScene();
    scene.addChild(host);
    host.setPosition(13, 25, 0);
    host.active = true;
    const backend = camera.camera;
    check(backend && backend.scene === scene.renderScene && rootActive(host), 'camera and root activation');
    camera._createCamera();
    check(camera.camera === backend && backend.matView && backend.nearClip === 0.5 && backend.farClip === 3000
        && backend.clearDepth === 0.75 && backend.clearStencil === 2, 'render camera state or identity');
    if (native) {
        camera._native.setColor(0xFF112233);
        check(camera.clearColor.r === 51 && camera._color.b === 17, 'native clear color readback');
        camera._native.setViewport(new cc.Rect(0, 0, 0.25, 1));
        check(camera.rect.width === 0.25 && camera._rect.width === 0.25, 'native viewport readback');
        camera.rect = new cc.Rect(0, 0, 0.5, 1);
    }
    const layers = cc.Layers.BitMask;
    check(camera.visibility === cc.Layers.makeMaskExclude([layers.UI_2D, layers.GIZMOS, layers.EDITOR, layers.SCENE_GIZMO, layers.PROFILER]), 'default JS visibility mask');
    for (const bits of [-1, 0xffffffff, layers.UI_2D]) {
        camera.visibility = bits;
        check(camera.visibility === bits && (backend.visibility >>> 0) === (bits >>> 0), 'visibility mask round trip');
        const expectedCamera = scene.renderScene.cameras.find(candidate => candidate.visibility & host.layer) || null;
        check(cc.director.root.batcher2D.getFirstRenderCamera(host) === expectedCamera, 'batcher first camera selection');
        if (typeof cc.director.root._getNativeBatcher2D === 'function') {
            check(runNativeBatcher(0, host) === !!expectedCamera, 'native camera selection origin');
        }
    }
    const detachedCameraQuery = new Node('detached camera query');
    check(cc.director.root.batcher2D.getFirstRenderCamera(detachedCameraQuery) === null, 'camera query of detached node');
    detachedCameraQuery._destroyImmediate();
    camera.rect.width = 0.75;
    camera.rect = camera.rect;
    check(camera.rect.width === 0.75, 'mutable viewport round trip');
    backend.update(true);
    const out = new cc.Vec3();
    const world = new cc.Vec3(12, 23, 0);
    check(camera.worldToScreen(world, out) === out && camera.screenToWorld(out, out) === out
        && Math.abs(out.x - world.x) < 0.01 && Math.abs(out.y - world.y) < 0.01, 'world/screen conversion');
    const ray = camera.screenPointToRay(2, 3);
    check(ray.d.length() > 0.99, 'screen point to ray');
    const screenHeight = cc.screen.windowSize.height / cc.view.getScaleY() / 2;
    const visibleHeight = cc.visibleRect.height / 2;
    const close = (a, b) => Math.abs(a - b) < 0.001;
    check(close(camera.orthoHeight, screenHeight) && camera.node.worldPosition.x === 13
        && camera.node.worldPosition.z === 1000, 'screen alignment');
    const rt = new cc.RenderTexture();
    rt.reset({ width: 40, height: 24 });
    let events = 0;
    camera.node.on(Camera.TARGET_TEXTURE_CHANGE, value => { if (value === camera) ++events; });
    camera.targetTexture = rt;
    check(camera.targetTexture === rt && backend.window === rt.window && backend.width === 40 && backend.height === 24
        && close(camera.orthoHeight, visibleHeight), 'offscreen alignment');
    rt.resize(36, 20);
    check(backend.width === 36 && backend.height === 20, 'offscreen resize');
    camera.targetTexture = null;
    check(events === 2 && backend.window !== rt.window && close(camera.orthoHeight, screenHeight), 'return to screen');
    canvas.renderMode = 0;
    check(camera.priority === (17 | 1 << 30), 'overlay priority');
    canvas.renderMode = 1;
    check(camera.priority === 17, 'intersperse priority');
    camera.enabled = false;
    check(!backend.scene && rootActive(host), 'independent Camera disable');
    camera.enabled = true;
    check(backend.scene === scene.renderScene, 'Camera reattach');
    canvas.enabled = false;
    check(!rootActive(host) && backend.scene === scene.renderScene, 'independent Canvas disable');
    canvas.enabled = true;
    host.active = false;
    check(!rootActive(host) && !backend.scene, 'inactive parent');
    host.active = true;
    check(rootActive(host) && backend.scene === scene.renderScene && camera.camera === backend, 'parent reactivation');

    const explicitHost = new Node('P6 explicit root');
    const explicit = explicitHost.addComponent(RenderRoot2D);
    const widget = explicitHost.addComponent(cc.Widget);
    let widgetUpdates = 0;
    const align = widget.updateAlignment;
    widget.updateAlignment = function () { ++widgetUpdates; return align.call(this); };
    const other = explicitHost.addComponent(Canvas);
    scene.addChild(explicitHost);
    check(other.cameraComponent === null && widgetUpdates > 0, 'Canvas preload widget alignment with no Camera');
    if (native) {
        check(savedComponents(explicitHost).includes(explicit), 'explicit root missing from serialization');
        other.cameraComponent = camera;
        other.alignCanvasWithScreen = false;
        camera.orthoHeight = 91;
        other._onResizeCamera();
        check(camera.orthoHeight === 91 && explicitHost.getComponents(RenderRoot2D).length === 1, 'explicit root reuse or disabled alignment');
        other.enabled = false;
        check(explicit.enabled && rootActive(explicitHost), 'Canvas disabled an explicit root');
        other.destroy();
        await nextFrame();
        check(cc.isValid(explicit) && rootActive(explicitHost), 'Canvas destroyed an explicit root');
        const replacement = new Node('P6 replacement camera');
        scene.addChild(replacement);
        const second = replacement.addComponent(Camera);
        canvas.cameraComponent = second;
        second.orthoHeight = 77;
        camera._native.setTargetTexture(rt);
        check(events === 3, 'native texture change did not reach the node listener');
        check(second.orthoHeight === 77, 'detached camera still controls Canvas');
        second.targetTexture = rt;
        check(close(second.orthoHeight, visibleHeight), 'new camera target subscription');
        second.destroy();
        await nextFrame();
        check(canvas.cameraComponent === null && cc.isValid(camera), 'destroyed camera reference retained');
        canvas.destroy();
        await nextFrame();
        check(!host.getComponent(RenderRoot2D) && !rootActive(host), 'implicit root survived Canvas');
        replacement.destroy();
    }
    explicitHost.destroy();
    host.destroy();
    prefab.data.destroy();
    await nextFrame();
    rt.destroy();
    prefabTexture.destroy();
    console.log('COMPONENT_CAMERA_CANVAS ' + JSON.stringify({ screenHeight, visibleHeight, resized: [36, 20], events: 2 }));
}
