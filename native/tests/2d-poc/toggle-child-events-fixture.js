function installToggleChildEventsFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Toggle child ordering'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('TOGGLE_CHILD_EVENTS_FAILED ' + error.stack); cc.game.end(); }), 250);
        return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const mark = jsb.fileUtils.getWritablePath() + 'toggle-child-events-restart', restarted = jsb.fileUtils.isFileExist(mark);
        const native = cc.ToggleContainer === n2d.ToggleContainer;
        check(native === (mode === 'ON'), 'wrong control selection'); director.pause();
        const observations = [], results = {}, trace = [], driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const makeToggle = name => {
            const node = new cc.Node(name); node.active = false;
            const toggle = node.addComponent(cc.Toggle); toggle.setIsCheckedWithoutNotify(false);
            node.on('toggle', () => trace.push('toggle:' + name + ':' + toggle.isChecked));
            return { node, toggle };
        };
        const state = root => root.children.map(node => node.name + '=' + node.getComponent(cc.Toggle).isChecked).join(',');
        const root = new cc.Node('group'); root.active = false; director.getScene().addChild(root);
        const before = child => { check(root.children.includes(child) === (child.parent === root), 'child view before callback'); trace.push('before:' + state(root)); };
        const after = () => trace.push('after:' + state(root));
        root.on('child-added', before); root.on('child-removed', before);
        const group = root.addComponent(cc.ToggleContainer), handler = new cc.Component.EventHandler();
        handler.emit = () => trace.push('group:' + state(root)); group.checkEvents.push(handler);
        root.active = true;
        root.on('child-added', after); root.on('child-removed', after);
        const a = makeToggle('a');
        trace.length = 0; call('add-choice', () => root.addChild(a.node)); results.add = trace.slice();
        const b = makeToggle('b'); root.addChild(b.node);
        trace.length = 0; call('remove-choice', () => root.removeChild(a.node)); results.remove = trace.slice();
        root.removeChild(b.node);
        call('target-off', () => root.targetOff(group));
        const c = makeToggle('c');
        trace.length = 0; call('add-after-target-off', () => root.addChild(c.node)); results.targetOff = { trace: trace.slice(), checked: c.toggle.isChecked };
        group.enabled = false; group.enabled = true; root.removeChild(c.node);
        const d = makeToggle('d');
        trace.length = 0; call('add-after-reenable', () => root.addChild(d.node)); results.reenable = trace.slice();
        root.removeChild(d.node);
        const raw = Symbol('child callback failure'), throwBefore = () => { trace.push('throw'); throw raw; };
        // Reinstall all callbacks in a known order: user failure, native group,
        // then the final user callback. Native dispatch must stop at the failure.
        group.enabled = false; root.off('child-added', before); root.off('child-added', after);
        root.on('child-added', throwBefore); group.enabled = true; root.on('child-added', after);
        const e = makeToggle('e'); trace.length = 0;
        const failed = attempt('throw-before-group', () => root.addChild(e.node));
        results.failure = { trace: trace.slice(), checked: e.toggle.isChecked, included: root.children.includes(e.node),
            threw: !!failed.threw, errorIdentity: failed.error === raw, errorType: typeof failed.error };
        root.off('child-added', throwBefore); root.removeChild(e.node);
        const f = makeToggle('f'); trace.length = 0;
        call('recover-after-error', () => root.addChild(f.node)); results.recovery = trace.slice();
        root._destroyImmediate();
        for (const value of [a, b, c, d, e]) value.node._destroyImmediate();
        director.resume();
        console.log('TOGGLE_CHILD_EVENTS ' + JSON.stringify({ native, observations, results, restarted }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', mark); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
