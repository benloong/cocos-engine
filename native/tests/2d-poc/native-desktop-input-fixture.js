function installNativeDesktopInput(cc, observeResizeNotification, _activation, _frames, _shrink, _resize, observeKeyboard) {
    const { director, Node, Scene, Layers, Camera, RenderRoot2D, UITransform, Button, Sprite, Widget, Color, screen, view, input, Touch } = cc;
    const loadScene = director.loadScene;
    const check = (value, reason) => { if (!value) throw Error(reason); };
    const abort = error => { console.error('R6_DESKTOP_FAILED ' + error.stack); cc.game.end(); };
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = loadScene;
        try {
            const scene = new Scene('Native desktop interaction');
            const cameraNode = new Node('Window camera');
            cameraNode.setPosition(0, 0, 1000);
            scene.addChild(cameraNode);
            const camera = cameraNode.addComponent(Camera);
            camera.projection = Camera.ProjectionType.ORTHO;
            camera.orthoHeight = 120;
            camera.visibility = Layers.Enum.UI_2D;
            const root = new Node('Desktop UI root');
            root.layer = Layers.Enum.UI_2D;
            scene.addChild(root);
            root.addComponent(RenderRoot2D);
            const node = new Node('Desktop button');
            node.layer = root.layer;
            root.addChild(node);
            node.addComponent(UITransform).setContentSize(80, 80);
            const sprite = node.addComponent(Sprite);
            const texture = new cc.Texture2D();
            texture.image = new cc.ImageAsset({
                _data: new Uint8Array(16).fill(255), _compressed: false, width: 2, height: 2,
                format: cc.Texture2D.PixelFormat.RGBA8888,
            });
            const frame = new cc.SpriteFrame();
            frame.texture = texture;
            frame.rect = new cc.Rect(0, 0, 2, 2);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            sprite.spriteFrame = frame;
            const button = node.addComponent(Button);
            button.transition = Button.Transition.COLOR;
            button.duration = 0;
            button.normalColor = new Color(11, 12, 13, 255);
            button.pressedColor = new Color(81, 82, 83, 255);
            button.hoverColor = button.normalColor;
            const anchored = new Node('Desktop widget');
            root.addChild(anchored);
            anchored.addComponent(UITransform).setContentSize(16, 16);
            const widget = anchored.addComponent(Widget);
            widget.target = scene;
            widget.isAlignRight = true;
            widget.right = 8;
            widget.alignMode = Widget.AlignMode.ON_WINDOW_RESIZE;
            director.runSceneImmediate(scene, unloaded, launched);
            view.resizeWithBrowserSize(true);
            view.setDesignResolutionSize(480, 320, cc.ResolutionPolicy.FIXED_HEIGHT);

            const result = { native: Button === n2d.Button && Widget === n2d.Widget, samples: {} };
            if (observeKeyboard) result.keyboardBridge = 'onKeyDown' in jsb || 'onKeyUp' in jsb;
            let platformTouch;
            const checkTouchQuery = (name) => {
                if (!jsb.Input || !name.startsWith('touch-')) return;
                const current = input.getTouch(19);
                const all = input.getAllTouches();
                if (name === 'touch-end' || name === 'touch-cancel') {
                    check(current === undefined && all.length === 0 && input.getTouchCount() === 0, name + ' should release the active touch');
                    platformTouch = undefined;
                } else {
                    check(current instanceof Touch && all.length === 1 && all[0] === current &&
                        input.getTouchCount() === 1, name + ' should expose the Native touch');
                    if (name === 'touch-move') check(current === platformTouch, 'move changed the active touch identity');
                    platformTouch = current;
                }
                (result.touchQueries ??= []).push(name);
            };
            const publicTypes = ['Asset', 'Component', 'Node', 'Prefab', 'Scene', 'SceneAsset', 'Texture2D',
                'SpriteFrame', 'SpriteAtlas', 'Sprite', 'Camera', 'Canvas'];
            result.bindingSurface = {
                missingPublicTypes: publicTypes.filter(name => typeof cc[name] !== 'function'),
                leakedInternalTypes: ['ScriptComponent', 'ComponentScheduler', 'RuntimeEventTarget', 'ViewResize']
                    .filter(name => name in cc || name in jsb),
                nativeActivatorExposed: 'NodeActivator' in jsb,
                legacyActivatorExported: 'NodeActivator' in cc,
                touchClaimsViewExposed: '_TouchClaimsView' in jsb.Director,
            };
            const canvas = document.querySelector('canvas');
            const adapterWindow = jsb.window;
            const snapshot = () => {
                const { r, g, b } = sprite.color;
                const { width, height } = screen.windowSize;
                const visible = view.getVisibleSize();
                const renderWindow = camera.camera.window;
                return { color: [r, g, b], window: [width, height], renderWindow: [renderWindow.width, renderWindow.height],
                    visible: [visible.width, visible.height], widgetX: anchored.position.x,
                    dom: {
                        inner: [adapterWindow.innerWidth, adapterWindow.innerHeight],
                        outer: [adapterWindow.outerWidth, adapterWindow.outerHeight],
                        client: [adapterWindow.clientWidth, adapterWindow.clientHeight],
                        globalInner: [window.innerWidth, window.innerHeight],
                        screen: [window.screen.width, window.screen.height],
                        available: [window.screen.availWidth, window.screen.availHeight],
                        canvas: [canvas.width, canvas.height],
                        pixelRatio: screen.devicePixelRatio,
                    },
                };
            };
            const prepareResizeNotification = () => {
                if (!observeResizeNotification) return;
                result.resizeNotifications = [];
                function observe(event) {
                    result.resizeNotifications.push({
                        type: event.type,
                        canvasTarget: event.target === canvas && event.currentTarget === canvas,
                        dimensions: [adapterWindow.innerWidth, adapterWindow.innerHeight],
                        canvas: [canvas.width, canvas.height],
                        screen: [window.screen.width, window.screen.height],
                    });
                }
                window.addEventListener('resize', observe, { once: true });
            };
            const next = (name, after) => {
                check(scheduleDesktopAction(name), 'failed to arm Windows ' + name);
                setTimeout(() => {
                    console.log('R6_DESKTOP_END ' + name);
                    try {
                        result.samples[name] = snapshot();
                        checkTouchQuery(name);
                        after();
                    } catch (error) { abort(error); }
                }, 850);
            };
            setTimeout(() => {
                try {
                    result.components = scene.getComponentsInChildren(cc.Component).map(component => cc.js.getClassName(component)).sort();
                    result.samples.initial = snapshot();
                    next('press', () => next('release', () => {
                        prepareResizeNotification();
                        next('resize', () => {
                            const remaining = observeResizeNotification ? []
                                : ['touch-start', 'touch-move', 'touch-end', 'touch-restart', 'touch-cancel'];
                            if (observeKeyboard) remaining.push('key-press', 'key-repeat', 'key-release');
                            const finish = () => {
                                const name = remaining.shift();
                                if (name) return next(name, finish);
                                const serialized = JSON.stringify(result);
                                for (let offset = 0; offset < serialized.length; offset += 1024) {
                                    console.log('R6_DESKTOP_RESULT_PART ' + serialized.slice(offset, offset + 1024));
                                }
                                cc.game.end();
                            };
                            finish();
                        });
                    }));
                } catch (error) { abort(error); }
            }, 450);
        } catch (error) { abort(error); }
        return true;
    };
}
