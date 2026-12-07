function installNativeWidgetsFixture(cc, expectedNative) {
    const { director, DirectorEvent: E, Node, UITransform, Widget, Component } = cc;
    const native = typeof jsb.Director.prototype.adoptFrameDriver === 'function';
    const restartMark = jsb.fileUtils.getWritablePath() + 'widget-restart-pending';
    const restarted = jsb.fileUtils.isFileExist(restartMark);
    if (native !== expectedNative) throw Error('Wrong native Widget configuration');
    const check = (value, why) => { if (!value) throw Error(why); };
    const close = (a, b) => Math.abs(a - b) <= 0.0002;
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load;
        director.runSceneImmediate(new cc.Scene('NativeWidgets'), unloaded, launched);
        run().catch(error => { console.error('NATIVE_WIDGETS_FAILED ' + error.stack); cc.game.end(); });
        return true;
    };
    async function run() {
        director.pause();
        const scene = director.getScene();
        const refresh = () => director.emit(E.AFTER_UPDATE);
        const parent = new Node('widget parent'); scene.addChild(parent);
        const targetLayout = parent.addComponent(UITransform); targetLayout.setContentSize(300, 200);
        const make = (parent, name) => {
            const node = new Node(name); node.active = false; parent.addChild(node);
            const widget = node.addComponent(Widget), layout = node.getComponent(UITransform);
            check(layout, 'Widget requires UITransform before activation');
            return { node, widget, layout };
        };
        const { node, widget, layout } = make(parent, 'widget host');
        check(Widget === cc.js.getClassByName('cc.Widget') && (Widget === n2d.Widget) === native, 'Widget declaration binding');
        check(widget instanceof Component && node.getComponent('cc.Widget') === widget && node.getComponents(Component).includes(widget), 'component identity');
        if (native) {
            check(Object.getPrototypeOf(Widget.prototype) === Component.prototype, 'direct native Component parent');
            check(jsb.Node._componentBindingInfo(widget).id === widget.uuid, 'native component identity');
            check(!widget.getLastX && !widget.getAlignFlags && !Widget.AlignmentState, 'internal generated entry points leaked');
            class Forbidden extends Widget {}
            console.log('NATIVE_WIDGETS_REJECT_BEGIN');
            for (const attempt of [() => new Forbidden(), () => node.addComponent(Forbidden),
                () => cc.js.setClassName('ForbiddenWidget', Forbidden), () => cc._decorator.ccclass('ForbiddenWidget')(Forbidden)]) {
                let rejected = false;
                try { attempt(); } catch (error) { rejected = error instanceof TypeError && error.message.includes('Widget'); }
                check(rejected, 'native Widget inheritance accepted');
            }
            console.log('NATIVE_WIDGETS_REJECT_END');
        }
        widget.isAlignLeft = widget.isAlignBottom = true; widget.left = 10; widget.bottom = 20;
        node.active = true; const lastPos = widget._lastPos, lastSize = widget._lastSize;
        refresh(); check(close(node.position.x, -90) && close(node.position.y, -30), 'initial alignment');
        targetLayout.width = 400; check(!widget._dirty, 'window mode target size');
        const designSize = cc.view.getDesignResolutionSize();
        cc.view.setDesignResolutionSize(designSize.width, designSize.height, cc.view.getResolutionPolicy());
        refresh(); check(close(node.position.x, -140), 'resize alignment');
        widget.alignMode = Widget.AlignMode.ALWAYS; refresh();
        node.setPosition(123, 456, 7); check(widget._dirty, 'own transform dirties ALWAYS'); refresh();
        widget.alignMode = Widget.AlignMode.ONCE; refresh();
        node.setPosition(101, 102, 7); widget.left = 77; refresh();
        check(node.position.x === 101 && widget._hadAlignOnce, 'ONCE skip');
        widget.enabled = false; widget.enabled = true; widget.setDirty(); refresh(); check(close(node.position.x, -73), 'ONCE reenable');
        widget._lastPos = new cc.Vec3(1, 2, 3); widget._lastSize = new cc.Size(4, 5);
        if (native) check(lastPos === widget._lastPos && lastSize === widget._lastSize && lastPos.z === 3 && lastSize.width === 4, 'stable alignment views');
        widget.alignMode = Widget.AlignMode.ALWAYS; widget.enabled = false;
        const replacement = new Node('widget replacement parent'); scene.addChild(replacement);
        replacement.addComponent(UITransform).setContentSize(500, 240); node.setParent(replacement);
        check(widget._dirty, 'disabled parent observation'); widget.enabled = true; refresh();
        check(close(node.position.x, -123), 'reparent alignment');
        const callbacks = [];
        const listener = () => callbacks.push([node.position.x, node.position.y, node.position.z]);
        node.on(Node.EventType.TRANSFORM_CHANGED, listener);
        widget.left = 77.1234567890123; widget.updateAlignment(); node.off(Node.EventType.TRANSFORM_CHANGED, listener);
        check(callbacks.length === 1 && callbacks[0][0] === node.position.x, 'alignment position published before callback');
        const precise = node.position.x;
        check(precise === -250 + widget.left + 50, 'double alignment coordinate');
        const parentScale = 1.23456789012345;
        const intermediate = new Node('widget intermediate'); replacement.addChild(intermediate);
        intermediate.setScale(parentScale, -0.375123456789, 1); intermediate.setPosition(12.345678901, 9.87654321, 0);
        node.setParent(intermediate); widget.target = replacement; widget.updateAlignment();
        const preciseTarget = [node.position.x, node.position.y, node.position.z];
        const prefab = cc.deserialize([
            { __type__: 'cc.Prefab', data: { __id__: 1 } },
            { __type__: 'cc.Node', _active: false, _components: [{ __id__: 2 }, { __id__: 3 }] },
            { __type__: 'cc.UITransform', node: { __id__: 1 }, _contentSize: { __type__: 'cc.Size', width: 37, height: 19 } },
            { __type__: 'cc.Widget', node: { __id__: 1 }, _alignFlags: 40, _left: 0.125, _right: 7,
                _isAbsLeft: false, _alignMode: Widget.AlignMode.ALWAYS, _originalWidth: 37 },
        ]);
        const clone = cc.instantiate(prefab); parent.addChild(clone); const clonedWidget = clone.getComponent(Widget);
        check(clonedWidget !== prefab.data.getComponent(Widget) && clonedWidget.left === 0.125 && !clonedWidget.isAbsoluteLeft, 'serialized raw fields');
        clone.active = true; clonedWidget.updateAlignment();
        check(close(clone.getComponent(UITransform).width, 343), 'prefab stretch');
        clonedWidget.isAlignRight = false; check(clone.getComponent(UITransform).width === 37, 'original size after clone');
        clone._destroyImmediate(); prefab.data._destroyImmediate(); prefab.destroy();
        node._destroyImmediate(); parent._destroyImmediate(); replacement._destroyImmediate();
        const dirtyInCallback = [];
        for (const kind of ['target-size', 'target-transform', 'own-size', 'own-anchor']) {
            const orderedParent = new Node('ordered callbacks'); scene.addChild(orderedParent);
            const orderedLayout = orderedParent.addComponent(UITransform); orderedLayout.setContentSize(300, 200);
            const ordered = make(orderedParent, kind); ordered.widget.alignMode = Widget.AlignMode.ALWAYS; ordered.widget.isAlignLeft = true;
            const eventNode = kind.startsWith('target') ? orderedParent : ordered.node;
            const event = kind.endsWith('transform') ? Node.EventType.TRANSFORM_CHANGED : kind.endsWith('anchor') ? Node.EventType.ANCHOR_CHANGED : Node.EventType.SIZE_CHANGED;
            eventNode.on(event, () => {
                dirtyInCallback.push([kind, ordered.widget._dirty]);
                ordered.widget.enabled = false; ordered.node.setPosition(21, 22, 0);
            });
            ordered.node.active = true; refresh();
            if (kind === 'target-size') orderedLayout.width = 400;
            else if (kind === 'target-transform') orderedParent.setPosition(30, 40, 0);
            else if (kind === 'own-size') ordered.layout.width = 80;
            else ordered.layout.setAnchorPoint(0.25, 0.75);
            ordered.widget.enabled = true; refresh();
            check(!dirtyInCallback[dirtyInCallback.length - 1][1] && ordered.node.position.x === 21,
                kind + ' earlier callback must cancel the Widget listener');
            eventNode.targetOff(ordered.widget); ordered.widget._dirty = false;
            if (kind === 'target-transform') orderedParent.setPosition(50, 60, 0);
            else if (kind === 'own-anchor') ordered.layout.setAnchorPoint(0.75, 0.25);
            else if (kind === 'own-size') ordered.layout.width = 81;
            else orderedLayout.width = 401;
            check(!ordered.widget._dirty, 'targetOff must remove native Widget subscriptions: ' + kind);
            orderedParent._destroyImmediate();
        }
        let failure = null;
        // Compare the migrated profile against its previous native event
        // runtime. Legacy bindings report exceptions at a different boundary.
        if (typeof jsb.Node._onEvent === 'function') {
        const failedParent = new Node('failing layout callback'); scene.addChild(failedParent);
        failedParent.addComponent(UITransform).setContentSize(300, 200);
        const failed = make(failedParent, 'failure'); failed.widget.alignFlags = 40; failed.widget.alignMode = Widget.AlignMode.ALWAYS;
        failed.node.active = true;
        const sentinel = { widgetCallbackFailure: true }, errors = [], previousThrow = globalThis.cc._throw;
        let threw = false;
        failed.node.on(Node.EventType.SIZE_CHANGED, () => { throw sentinel; });
        globalThis.cc._throw = error => errors.push(error);
        try { failed.widget.updateAlignment(); } catch (error) { threw = error === sentinel; }
        finally { globalThis.cc._throw = previousThrow; }
        check(errors.every(error => error === sentinel) && (threw || errors.length === 1), 'direct alignment lost callback failure identity');
        failure = { reported: errors.length, threw, width: failed.layout.width, x: failed.node.position.x };
        failedParent._destroyImmediate();
        }
        const explicitRoot = new Node('explicit target order'); scene.addChild(explicitRoot);
        const explicitLayout = explicitRoot.addComponent(UITransform); explicitLayout.setContentSize(300, 200);
        const middleA = new Node('middle a'), middleB = new Node('middle b'); explicitRoot.addChild(middleA); explicitRoot.addChild(middleB);
        const explicit = make(middleA, 'explicit descendant'); explicit.widget.alignMode = Widget.AlignMode.ALWAYS;
        explicit.widget.isAlignLeft = true; explicit.widget.target = explicitRoot; explicit.node.active = true;
        const explicitOrder = [];
        explicitRoot.on(Node.EventType.SIZE_CHANGED, () => explicitOrder.push(explicit.widget._dirty));
        refresh(); explicit.node.setParent(middleB); refresh(); explicitLayout.width = 400;
        check(explicitOrder[0] === false, 'reparent must preserve explicit target re-registration order');
        refresh(); explicit.node.emit(Node.EventType.PARENT_CHANGED, explicitRoot); refresh(); explicitLayout.width = 401;
        check(explicitOrder[1] === false, 'script parent signal must preserve native old-parent argument and re-registration');
        explicitRoot._destroyImmediate();
        const reentrantParent = new Node('reentrant layout'); scene.addChild(reentrantParent);
        reentrantParent.addComponent(UITransform).setContentSize(300, 200);
        const reentrantA = make(reentrantParent, 'reentrant a'), reentrantB = make(reentrantParent, 'reentrant b');
        reentrantA.widget.alignMode = reentrantB.widget.alignMode = Widget.AlignMode.ALWAYS;
        reentrantA.widget.alignFlags = 40; reentrantB.widget.alignFlags = 8;
        reentrantA.node.setPosition(0, 0, 3); reentrantB.node.setPosition(0, 0, 9);
        reentrantA.node.active = reentrantB.node.active = true;
        let nested = 0;
        reentrantA.node.on(Node.EventType.SIZE_CHANGED, () => { ++nested; refresh(); });
        refresh();
        const reentry = [nested, reentrantA.node.position.z, reentrantB.node.position.z, reentrantA.widget._lastPos.z];
        check(JSON.stringify(reentry) === '[1,9,9,9]', 'nested script callback must preserve shared alignment scratch and cursor');
        reentrantParent._destroyImmediate();
        const savedResolution = cc.view.getDesignResolutionSize();
        const resolution = [savedResolution.width, savedResolution.height], policy = cc.view.getResolutionPolicy();
        const windowItem = make(scene, 'window widget'); windowItem.widget.isAlignLeft = true;
        windowItem.widget.isAbsoluteLeft = false; windowItem.widget.left = 0.125; windowItem.node.active = true;
        refresh(); const windowPositions = [windowItem.node.position.x];
        cc.view.setDesignResolutionSize(resolution[0] + 64, resolution[1] + 32, policy);
        check(windowItem.widget._dirty, 'design resolution notification dirties window mode'); refresh();
        check(close(windowItem.node.position.x, cc.visibleRect.left.x + cc.visibleRect.width * 0.125 + 50), 'updated visible rectangle');
        windowPositions.push(windowItem.node.position.x); windowItem.node._destroyImmediate();
        cc.view.setDesignResolutionSize(resolution[0], resolution[1], policy);
        const numeric = [];
        for (let kind = 0; kind < 3; ++kind) for (let flags = 0; flags < 64; ++flags) for (const scale of [1, 2, -1, -2, 0, 0.0000001]) {
            const root = new Node('matrix root'); scene.addChild(root);
            root.addComponent(UITransform).setContentSize(480, 320); root.getComponent(UITransform).setAnchorPoint(0.25, 0.75);
            let parent = root;
            if (kind === 1) { parent = new Node('matrix middle'); root.addChild(parent); parent.setScale(-2, 0.5, 1); parent.setPosition(14, -9, 0); }
            if (kind === 2) parent = scene;
            const item = make(parent, 'matrix host'); item.node.setPosition(7, 11, 3); item.node.setScale(scale, scale, 1);
            item.layout.setContentSize(53, 37); item.layout.setAnchorPoint(0.25, 0.75);
            const w = item.widget; w.alignMode = Widget.AlignMode.ALWAYS; w.alignFlags = flags;
            w.top = 13; w.bottom = 0.125; w.left = 0.25; w.right = 17; w.horizontalCenter = 0.125; w.verticalCenter = 9;
            w._isAbsBottom = w._isAbsLeft = w._isAbsHorizontalCenter = false;
            if (kind === 1) w._target = root;
            item.node.active = true; w.updateAlignment();
            numeric.push([item.node.position.x, item.node.position.y, item.node.position.z, item.layout.width, item.layout.height,
                w._lastPos.x, w._lastPos.y, w._lastPos.z, w._lastSize.width, w._lastSize.height]);
            item.node._destroyImmediate(); root._destroyImmediate();
        }
        const retained = (() => {
            const component = new Widget(); const position = component._lastPos;
            position.set(41, 42, 43);
            return { weak: new WeakRef(component), position };
        })();
        for (let i = 0; i < 5; ++i) { await new Promise(resolve => requestAnimationFrame(resolve)); jsb.garbageCollect(); }
        if (native) check(!retained.weak.deref() && retained.position.x === 41, 'alignment view retained its component or freed storage');
        director.resume();
        const numericFile = 'widget-numeric-' + (restarted ? 1 : 0) + '.json';
        check(jsb.fileUtils.writeStringToFile(JSON.stringify(numeric), jsb.fileUtils.getWritablePath() + numericFile), 'save complete numeric matrix');
        console.log('NATIVE_WIDGETS ' + JSON.stringify({ native, identity: true, serializedFields: true,
            lifecycle: true, callbackPositions: callbacks, precise, preciseTarget, dirtyInCallback, failure, explicitOrder, reentry, windowPositions,
            retainedView: native, restarted, numericFile, numericCases: numeric.length }));
        if (native && !restarted) {
            check(jsb.fileUtils.writeStringToFile('1', restartMark), 'save VM restart marker');
            director.once(E.END_FRAME, () => __restartVM());
        } else cc.game.end();
    }
}
