function installWidgetNativeOperations(cc) {
    const { director, DirectorEvent: E } = cc;
    const check = (value, message) => { if (!value) throw Error(message); };
    check(typeof jsb.Director._installNativeWidgets === 'function', 'native Widget configuration required');
    const mark = jsb.fileUtils.getWritablePath() + 'native-widget-operations-restarted';
    const restarted = jsb.fileUtils.isFileExist(mark);
    function activationSignals() {
        const parent = new cc.Node('signal-parent'), child = new cc.Node('signal-child');
        parent.active = false; director.getScene().addChild(parent); parent.addChild(child);
        const trace = [];
        class ActivationProbe extends cc.Component {
            onEnable() { trace.push('enable:' + this.node.name); }
            onDisable() { trace.push('disable:' + this.node.name); }
        }
        cc._decorator.ccclass('NativeActivationSignalProbe')(ActivationProbe);
        parent.addComponent(ActivationProbe); child.addComponent(ActivationProbe);
        for (const node of [parent, child]) node.on(cc.Node.EventType.ACTIVE_CHANGED, function (receiver, active) {
            check(arguments.length === 5 && receiver === node && active === node.activeInHierarchy, 'active signal parameters/identity');
            trace.push(node.name + ':' + active);
        });
        parent.on(cc.Node.EventType.ACTIVE_IN_HIERARCHY_CHANGED, function (receiver, ignored) {
            check(arguments.length === 5 && receiver === parent && ignored === undefined, 'hierarchy signal parameters/identity');
            trace.push('hierarchy:' + parent.activeInHierarchy);
        });
        parent.once(cc.Node.EventType.ACTIVE_CHANGED, () => trace.push('once'));
        parent.active = true; parent.active = false; parent.active = true;
        check(trace.filter(value => value === 'once').length === 1, 'activation once delivery');
        const copied = trace.slice(); parent._destroyImmediate(); return copied;
    }
    function inputState() {
        const parent = new cc.Node('input-parent'), a = new cc.Node('input-a'), b = new cc.Node('input-b');
        parent.active = false; director.getScene().addChild(parent); parent.addChild(a); parent.addChild(b);
        const trace = [], deliveries = [], masks = [];
        const type = cc.Node.EventType.MOUSE_DOWN;
        for (const node of [a, b]) {
            node.addComponent(cc.UITransform);
            node.on(type, () => {});
            // Exercise the real dispatcher ordering and eligibility independently
            // of the camera/pixel fixtures that cover actual native hit tests.
            node.eventProcessor._handleEventMouse = () => { trace.push(node.name); return false; };
        }
        const dispatch = () => {
            trace.length = 0;
            cc.input._dispatchEventMouse(new cc.EventMouse(type));
            deliveries.push(trace.join(','));
        };
        parent.active = true; dispatch();
        parent.pauseSystemEvents(true); dispatch();
        a.resumeSystemEvents(); dispatch();
        parent.resumeSystemEvents(true); dispatch();
        a.setSiblingIndex(1); dispatch();
        // A public activation callback may pause every descendant. The parent's
        // post-activation state then resumes only itself, matching the old path.
        parent.on(cc.Node.EventType.ACTIVE_CHANGED, (_node, active) => {
            if (active) { parent.resumeSystemEvents(true); parent.pauseSystemEvents(true); }
        });
        parent.active = false; parent.active = true; dispatch();
        check(parent.eventProcessor.isEnabled && !a.eventProcessor.isEnabled && !b.eventProcessor.isEnabled,
            'recursive pause during activation signal');
        parent.resumeSystemEvents(true); dispatch(); // unchanged parent stops recursion
        a.resumeSystemEvents(); b.resumeSystemEvents(); dispatch();
        parent.off(cc.Node.EventType.ACTIVE_CHANGED);
        parent.active = false; parent.active = true; dispatch();
        check(JSON.stringify(deliveries) === JSON.stringify(['input-b,input-a', '', 'input-a', 'input-b,input-a',
            'input-a,input-b', '', '', 'input-a,input-b', 'input-a,input-b']),
            'input eligibility/order ' + JSON.stringify(deliveries));
        const masked = new cc.Node('input-masked'); parent.addChild(masked);
        masked.addComponent(cc.UITransform); const mask = masked.addComponent(cc.Mask);
        a.parent = masked;
        const snapshot = a.eventProcessor.maskList;
        if (typeof jsb.Node._inputMasks === 'function') {
            check(snapshot && snapshot.length === 1 && snapshot[0].index === 1 && snapshot[0].comp === mask,
                'mask compatibility snapshot after reparent');
            masks.push(snapshot.map(value => value.index));
        } else {
            // Old Native Mask shells do not register the TS _maskComp. Actual
            // native hit testing already queried live ancestors in this build.
            check(snapshot === null, 'legacy native mask compatibility field');
        }
        a.parent = parent;
        check(a.eventProcessor.maskList === null, 'mask compatibility snapshot after detach');
        parent._destroyImmediate();
        return { deliveries, masks };
    }
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load;
        director.runSceneImmediate(new cc.Scene('Native widget operations'), unloaded, launched);
        setTimeout(run, 100);
        return true;
    };
    function run() {
        try {
            director.pause();
            const samples = [];
            const expected = [[0, 0], [-90, -30], [-82.75, -30], [-132.75, -50], [-32.75, -62.5],
                [21, 22], [-57.75, -62.5], [-82.75, -92.5], [-132.75, -142.5], [-152.75, -122.5], [-71, -122.5], [-71, -122.5]];
            for (let operation = 0; operation < 13; ++operation) {
                beginComponentPerf(true);
                const value = runNativeWidgetOperations(operation);
                const observerWindowEntries = Number(endComponentPerf().split(',')[5]);
                check(value && value.sceneChildren === (operation === 12 ? 0 : 1), 'native graph ownership: ' + operation);
                if (operation < 12) {
                    check(Math.abs(value.x - expected[operation][0]) < 0.001 && Math.abs(value.y - expected[operation][1]) < 0.001,
                        'native alignment result: ' + operation + ' ' + JSON.stringify(value));
                    check(value.components === (operation === 11 ? 1 : 2), 'native component array: ' + operation);
                }
                samples.push({ ...value, observerWindowEntries });
            }
            const activation = activationSignals();
            const input = inputState();
            console.log('WIDGET_NATIVE_OPERATIONS ' + JSON.stringify({ restarted, samples, activation, input }));
            director.resume();
            if (!restarted) {
                check(jsb.fileUtils.writeStringToFile('1', mark), 'restart marker');
                director.once(E.END_FRAME, () => __restartVM());
            } else cc.game.end();
        } catch (error) { console.error('WIDGET_NATIVE_OPERATIONS_FAILED ' + error.stack); cc.game.end(); }
    }
}
