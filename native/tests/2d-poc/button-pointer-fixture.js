function installButtonPointerFixture(cc, native) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Button shared pointer routes'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('BUTTON_POINTER_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const equal = (actual, expected, message) => check(JSON.stringify(actual) === JSON.stringify(expected), message + ': ' + JSON.stringify(actual));
        check((cc.Button === n2d.Button) === native, 'wrong Button configuration');
        const marker = jsb.fileUtils.getWritablePath() + 'button-pointer-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        director.pause(); const scene = director.getScene(), cameraNode = new cc.Node('pointer camera'); scene.addChild(cameraNode);
        cameraNode.setPosition(0, 0, 1000);
        const camera = cameraNode.addComponent(cc.Camera); camera.projection = cc.Camera.ProjectionType.ORTHO;
        camera.orthoHeight = 40; camera.near = .1; camera.far = 10000; camera.visibility = cc.Layers.Enum.UI_2D;
        const node = new cc.Node('button'); node.layer = cc.Layers.Enum.UI_2D; node.active = false; scene.addChild(node);
        node.addComponent(cc.UITransform).setContentSize(20, 20);
        const sprite = node.addComponent(cc.Sprite), button = node.addComponent(cc.Button);
        button.transition = cc.Button.Transition.COLOR; button.duration = 0;
        button.normalColor = new cc.Color(11, 12, 13, 255); button.pressedColor = new cc.Color(81, 82, 83, 255);
        node.active = true;
        const frame = () => new Promise(resolve => director.once(E.END_FRAME, resolve)); await frame(); await frame();
        const operations = [], counts = [], states = [], trace = [];
        const send = async (name, type, x = 0, y = 0, id = 301) => {
            operations.push(name);
            if (native) {
                const values = runNativeNodeTouch(node, type, x, y, id).split(',').map(Number);
                check(values[0] === 1, 'native input failed: ' + name); counts.push(values[2]);
            } else {
                const point = camera.camera.worldToScreen(new cc.Vec3(), new cc.Vec3(x, y, 0));
                const touch = new cc.Touch(point.x, point.y, id), event = new cc.EventTouch([touch], false, type);
                event.touch = touch; event.windowId = 1; cc.input._dispatchEventTouch(event);
            }
            // Color transitions, including zero duration, take effect during
            // update. Advance the real Director once before reading the result.
            director.resume(); await frame(); director.pause();
            states.push([sprite.color.r, sprite.color.g, sprite.color.b]);
            if (!native && name === 'pure-start') console.log('BUTTON_POINTER_REFERENCE_STATE ' + JSON.stringify({
                active: node.activeInHierarchy, enabled: button.enabledInHierarchy, pressed: button._pressed,
                target: button.target === node, transition: button.transition, finished: button._transitionFinished,
                listeners: node.hasEventListener('touch-start'), shouldHandleTouch: node.eventProcessor.shouldHandleEventTouch,
                renderer: node._uiProps.uiComp === sprite, rendererPresent: !!node._uiProps.uiComp,
                from: button._fromColor.r, to: button._toColor.r, pressedColor: button.pressedColor.r,
            }));
        };
        await send('pure-start', 'touch-start'); equal(states.at(-1), [81, 82, 83], 'pure Native press');
        await send('pure-end', 'touch-end'); equal(states.at(-1), [11, 12, 13], 'pure Native release');
        const target = {}, mouse = () => trace.push('mouse');
        node.on('mouse-down', mouse, target);
        await send('mouse-adapter-start', 'touch-start'); equal(states.at(-1), [81, 82, 83], 'mouse-only JSB adapter retains Native touch demand');
        await send('mouse-adapter-end', 'touch-end'); equal(trace, [], 'mouse handler received a touch');
        const click = (_sender, event) => { check(event.type === 'touch-end' && event.target === node, 'click original event fields'); trace.push('click'); };
        const end = event => { check(event.type === 'touch-end' && event.target === node, 'touch original event fields'); trace.push('end'); };
        node.on('click', click, target); node.on('touch-end', end, target);
        await send('mixed-start', 'touch-start'); await send('mixed-end', 'touch-end'); equal(trace, ['click', 'end'], 'Native and script callback order');
        trace.length = 0; button.enabled = false;
        await send('disabled-start', 'touch-start'); await send('disabled-end', 'touch-end'); equal(trace, ['end'], 'disabled Button preserves script route');
        trace.length = 0; button.enabled = true;
        await send('reenabled-start', 'touch-start'); await send('reenabled-end', 'touch-end'); equal(trace, ['end', 'click'], 'reenable follows existing listener registration order');
        node.targetOff(target); trace.length = 0;
        await send('restored-start', 'touch-start'); equal(states.at(-1), [81, 82, 83], 'Native fallback restored');
        await send('restored-end', 'touch-end'); equal(trace, [], 'removed user callback ran');
        await send('outside-start', 'touch-start'); await send('outside-move', 'touch-move', 10000); await send('outside-end', 'touch-end', 10000);
        equal(states.at(-1), [11, 12, 13], 'outside gesture restores color');
        await send('cancel-start', 'touch-start'); await send('cancel', 'touch-cancel'); equal(states.at(-1), [11, 12, 13], 'cancel restores color');
        const handlers = cc.Component.EventHandler, originalEmit = handlers.emitEvents;
        handlers.emitEvents = function (events, event) {
            check(this === handlers && events === button.clickEvents && event.type === 'touch-end', 'static handler receiver and arguments');
            trace.push('static'); return originalEmit.apply(this, arguments);
        };
        try {
            await send('static-override-start', 'touch-start'); await send('static-override-end', 'touch-end');
            equal(trace, ['static'], 'static handler override runs for an empty array');
        } finally { handlers.emitEvents = originalEmit; }
        let teardown = { threw: false };
        try { node._destroyImmediate(); } catch (error) { teardown = { threw: true, name: error.name }; }
        check(!teardown.threw, 'Sprite-first node teardown failed');
        const destruction = [];
        for (const spriteFirst of [true, false]) {
            const subject = new cc.Node('destruction order'); subject.active = false; scene.addChild(subject);
            const callbacks = [];
            class Observer extends cc.Component {
                onDisable() { callbacks.push('disable'); }
                onDestroy() {
                    callbacks.push('destroy');
                    check(subject.getComponent(cc.Sprite) === null, 'destroyed Sprite returned during onDestroy');
                    equal(subject.getComponents(cc.Sprite), [], 'destroyed Sprite returned by getComponents');
                }
            }
            cc._decorator.ccclass('ButtonPointerDestruction' + Number(spriteFirst))(Observer);
            if (!spriteFirst) subject.addComponent(cc.Button);
            subject.addComponent(cc.Sprite);
            subject.addComponent(Observer);
            if (spriteFirst) subject.addComponent(cc.Button);
            subject.active = true; subject._destroyImmediate();
            equal(callbacks, ['disable', 'destroy'], 'script destruction callback order');
            destruction.push({ spriteFirst, callbacks });
        }
        const queries = [];
        if (!native && jsb.Node._installNativeShell?.length === 0) {
            class QueryComponent extends cc.Component {}
            class DerivedQueryComponent extends QueryComponent {}
            cc._decorator.ccclass('ButtonPointerQuery')(QueryComponent);
            cc._decorator.ccclass('ButtonPointerDerivedQuery')(DerivedQueryComponent);
            const make = (type, flags) => Object.create(type.prototype, { _objFlags: { value: flags, configurable: true } });
            const dead = make(QueryComponent, 1), live = make(QueryComponent, 0), derived = make(DerivedQueryComponent, 0);
            const owner = { _components: [dead, live, derived] };
            check(cc.Node._findComponent(owner, QueryComponent) === live, 'first live match'); queries.push('first');
            const output = []; cc.Node._findComponents(owner, QueryComponent, output);
            check(output.length === 2 && output[0] === live && output[1] === derived, 'live matches retain order'); queries.push('all');
            if (!jsb.Node._createUIComponent) {
                QueryComponent._sealed = true;
                const exact = []; cc.Node._findComponents(owner, QueryComponent, exact);
                check(exact.length === 1 && exact[0] === live, 'sealed query preserves exact constructor matching'); queries.push('sealed');
                QueryComponent._sealed = false;
            }
            const failure = Symbol('push failure'); let caught;
            try { cc.Node._findComponents(owner, QueryComponent, { push() { throw failure; } }); } catch (error) { caught = error; }
            check(caught === failure, 'query output raw exception identity'); queries.push('raw-push');
            Object.defineProperty(dead, '_objFlags', { get() { throw failure; } }); caught = undefined;
            try { cc.Node._findComponent(owner, QueryComponent); } catch (error) { caught = error; }
            check(caught === failure, 'query flags raw exception identity'); queries.push('raw-flags');
        }
        cameraNode._destroyImmediate(); director.resume();
        console.log('BUTTON_POINTER ' + JSON.stringify({ native, restarted, operations, counts, states, teardown, destruction, queries }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
