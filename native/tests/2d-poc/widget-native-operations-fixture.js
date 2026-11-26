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
            console.log('WIDGET_NATIVE_OPERATIONS ' + JSON.stringify({ restarted, samples, activation }));
            director.resume();
            if (!restarted) {
                check(jsb.fileUtils.writeStringToFile('1', mark), 'restart marker');
                director.once(E.END_FRAME, () => __restartVM());
            } else cc.game.end();
        } catch (error) { console.error('WIDGET_NATIVE_OPERATIONS_FAILED ' + error.stack); cc.game.end(); }
    }
}
