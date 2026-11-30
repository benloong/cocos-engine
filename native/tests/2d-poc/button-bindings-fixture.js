function installButtonBindingsFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load;
        director.runSceneImmediate(new cc.Scene('Native control bindings'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('BUTTON_BINDINGS_FAILED ' + error.stack); cc.game.end(); }), 250);
        return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const equal = (actual, expected, message) => check(JSON.stringify(actual) === JSON.stringify(expected), message + ': ' + JSON.stringify(actual));
        const observations = [], driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const attempt = (name, action) => {
            observations.push(name); driver.action = action;
            check(runNativePointerCallback(driver, 'invoke', [], driver), name);
            return driver.result;
        };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const mark = jsb.fileUtils.getWritablePath() + 'button-bindings-restart', restarted = jsb.fileUtils.isFileExist(mark);
        director.pause();
        const native = cc.Button === n2d.Button;
        check(native === (mode === 'ON'), 'Button Native selection');
        for (const name of ['Button', 'Toggle', 'ToggleContainer']) {
            const type = cc[name], value = call('constructor-' + name, () => new type());
            check((type === n2d[name]) === native && cc.js.getClassByName('cc.' + name) === type, name + ' declaration identity');
            check(value instanceof cc.Component, name + ' Component identity');
            if (native) {
                check(!('_native' in value) && !value.getColorState && !value.getClickHandlers && !value.getCheckHandlers, name + ' implementation export leak');
                class Forbidden extends type {}
                let rejected = false;
                try { new Forbidden(); } catch (error) { rejected = error instanceof TypeError; }
                check(rejected, name + ' script inheritance was accepted');
            }
        }
        check(Object.getPrototypeOf(cc.Toggle.prototype) === cc.Button.prototype, 'Toggle parent');
        const scene = director.getScene(), host = new cc.Node('button'); host.active = false; scene.addChild(host);
        const button = host.addComponent(cc.Button), sprite = host.addComponent(cc.Sprite);
        check(host.getComponent(cc.Button) === button && host.getComponents(cc.Component).includes(button), 'Node component identity');
        const colors = call('color-defaults', () => [button.normalColor, button.hoverColor, button.pressedColor, button.disabledColor].map(color => [color.r, color.g, color.b, color.a]));
        equal(colors, [[255,255,255,255],[211,211,211,255],[255,255,255,255],[124,124,124,255]], 'color defaults');
        const normal = button.normalColor;
        call('color-write', () => { button.normalColor = new cc.Color(7, 8, 9, 10); });
        check(button.normalColor === normal && normal.r === 7 && normal.a === 10, 'stable color identity');
        call('color-mutate', () => { normal.g = 17; }); check(button.normalColor.g === 17, 'live color view');
        call('button-fields', () => { button.transition = cc.Button.Transition.COLOR; button.duration = 0; button.target = host; });
        host.active = true;
        const events = [];
        class Receiver extends cc.Component { clicked(event, data) { events.push('handler:' + data); this.last = event; } }
        cc._decorator.ccclass('NativeControlBindingReceiver')(Receiver);
        const receiver = host.addComponent(Receiver), handler = new cc.Component.EventHandler();
        handler.target = host; handler.component = 'NativeControlBindingReceiver'; handler.handler = 'clicked'; handler.customEventData = 'data';
        button.clickEvents.push(handler);
        button.on('click', function (sender, event) { check(sender === button && event === receiver.last, 'click arguments and original event identity'); events.push('node'); });
        const begin = new cc.Event('touch-start', true), end = new cc.Event('touch-end', true);
        call('button-press', () => host.dispatchEvent(begin));
        call('button-release', () => host.dispatchEvent(end));
        equal(events, ['handler:data', 'node'], 'serialized handler precedes Node click');
        check(receiver.last === end, 'serialized handler receives original event');
        const groupNode = new cc.Node('group'); groupNode.active = false; scene.addChild(groupNode);
        const group = groupNode.addComponent(cc.ToggleContainer), aNode = new cc.Node('a'), bNode = new cc.Node('b');
        groupNode.addChild(aNode); groupNode.addChild(bNode);
        const a = aNode.addComponent(cc.Toggle), b = bNode.addComponent(cc.Toggle);
        call('toggle-initial', () => a.setIsCheckedWithoutNotify(false)); groupNode.active = true;
        const trace = [];
        aNode.on('toggle', () => trace.push('a:' + a.isChecked)); bNode.on('toggle', () => trace.push('b:' + b.isChecked));
        const groupHandler = new cc.Component.EventHandler(); groupHandler.target = host; groupHandler.component = 'NativeControlBindingReceiver'; groupHandler.handler = 'clicked'; groupHandler.customEventData = 'group'; group.checkEvents.push(groupHandler);
        call('toggle-switch', () => { a.isChecked = true; });
        equal(trace, ['b:false', 'a:true'], 'radio event order');
        check(a.isChecked && !b.isChecked && group.toggleItems.length === 2 && group.activeToggles()[0] === a, 'radio state and queries');
        trace.length = 0;
        call('toggle-silent', () => b.setIsCheckedWithoutNotify(true)); check(!a.isChecked && b.isChecked && trace.length === 0, 'silent choice');
        call('toggle-required', () => { b.isChecked = false; }); check(b.isChecked, 'required choice');
        call('toggle-allow-off', () => { group.allowSwitchOff = true; b.isChecked = false; }); check(!group.anyTogglesChecked(), 'allow switch off');
        const raw = Symbol('serialized handler failure'), clicked = receiver.clicked;
        receiver.clicked = function () { throw raw; };
        call('button-error-press', () => host.dispatchEvent(new cc.Event('touch-start', true)));
        const failed = attempt('button-error-release', () => host.dispatchEvent(new cc.Event('touch-end', true)));
        check(failed.threw && failed.error === raw, 'serialized handler raw exception identity');
        receiver.clicked = clicked;
        call('button-error-recover', () => { host.dispatchEvent(new cc.Event('touch-cancel', true)); host.dispatchEvent(new cc.Event('touch-start', true)); host.dispatchEvent(new cc.Event('touch-end', true)); });
        const argsSeen = [], override = new cc.Component.EventHandler();
        override.emit = function (args) { argsSeen.push(args); args.push('mutated'); };
        const consumer = new cc.Component.EventHandler(); consumer.emit = function (args) { argsSeen.push(args); };
        const shared = {};
        call('handler-list-overrides', () => cc.Component.EventHandler.emitEvents([null, {}, override, consumer], shared));
        check(argsSeen.length === 2 && argsSeen[0] === argsSeen[1] && argsSeen[1][0] === shared && argsSeen[1][1] === 'mutated', 'handler filtering, user override and shared argument array');
        const prefab = cc.deserialize([
            { __type__: 'cc.Prefab', data: { __id__: 1 } },
            { __type__: 'cc.Node', _active: false, _children: [{ __id__: 5 }], _components: [{ __id__: 2 }, { __id__: 3 }, { __id__: 4 }] },
            { __type__: 'cc.UITransform', node: { __id__: 1 } },
            { __type__: 'cc.Toggle', node: { __id__: 1 }, _interactable: false, _transition: cc.Button.Transition.COLOR,
                _duration: 0.375, _zoomScale: 1.75, _target: { __id__: 1 }, _normalColor: { __type__: 'cc.Color', r: 17, g: 18, b: 19, a: 20 },
                _isChecked: false, _checkMark: { __id__: 7 } },
            { __type__: 'cc.ToggleContainer', node: { __id__: 1 }, _allowSwitchOff: true },
            { __type__: 'cc.Node', _parent: { __id__: 1 }, _components: [{ __id__: 6 }, { __id__: 7 }] },
            { __type__: 'cc.UITransform', node: { __id__: 5 } },
            { __type__: 'cc.Sprite', node: { __id__: 5 } },
        ]);
        const clone = cc.instantiate(prefab), cloned = clone.getComponent(cc.Toggle);
        check(cloned && cloned !== prefab.data.getComponent(cc.Toggle) && !cloned.interactable && !cloned.isChecked, 'Prefab cloned component and serialized flags');
        check(cloned.duration === 0.375 && cloned.zoomScale === 1.75 && cloned.normalColor.r === 17 && cloned.normalColor.a === 20, 'Prefab Button fields');
        check(cloned.target === clone && cloned.checkMark.node.parent === clone && clone.getComponent(cc.ToggleContainer).allowSwitchOff,
            'Prefab native reference remapping ' + JSON.stringify({ target: cloned.target === clone, parent: cloned.checkMark?.node?.parent === clone, ownMark: cloned.checkMark !== prefab.data.getComponent(cc.Toggle).checkMark, allow: clone.getComponent(cc.ToggleContainer).allowSwitchOff, children: clone.children.length, sourceChildren: prefab.data.children.length }));
        clone._destroyImmediate(); prefab.data._destroyImmediate(); prefab.destroy();
        const retained = button.normalColor;
        groupNode._destroyImmediate(); host._destroyImmediate();
        call('retained-color', () => { retained.b = 31; }); check(retained.b === 31, 'retained color storage');
        const orphan = (() => { const value = new cc.Button(); return { weak: new WeakRef(value), color: value.normalColor }; })();
        for (let i = 0; i < 5; ++i) { await new Promise(resolve => requestAnimationFrame(resolve)); jsb.garbageCollect(); }
        if (native) check(!orphan.weak.deref(), 'retained color rooted its component');
        call('orphan-color', () => { orphan.color.r = 83; }); check(orphan.color.r === 83, 'retained view after component collection');
        director.resume();
        const sample = { native, observations, colors, events, trace, prefab: true, restarted };
        console.log('BUTTON_BINDINGS ' + JSON.stringify(sample));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', mark); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
