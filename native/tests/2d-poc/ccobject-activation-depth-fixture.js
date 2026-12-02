ccObjectLifecycleCaseNames = () => ['depth-direct', 'depth-batch', 'depth-nested'];
runCCObjectLifecycleCase = function (cc, caseName) {
    const { director, Component, Node } = cc;
    const native = typeof jsb !== 'undefined';
    const depth = native ? readNativeActivationDepth : () => director._nodeActivator._activatingStack.length;
    const trace = [];
    const record = name => trace.push([name, depth()]);
    const sentinel = new Error('activation');
    let fail = true;
    director.pause();
    (cc.Object || globalThis.cc.Object)._deferredDestroy();

    function host(name, active) {
        const node = new Node(name);
        node.active = active;
        director.getScene().addChild(node);
        return node;
    }
    const direct = caseName === 'depth-direct';
    const outer = host('outer', direct);
    const inner = caseName === 'depth-nested' ? host('inner', false) : null;
    class Listener extends Component {
        onEnable() {
            record(this.node.name);
            if (inner && this.node === outer) {
                inner.active = true;
            } else if (fail) {
                throw sentinel;
            }
        }
    }
    cc._decorator.ccclass('R2DepthListener')(Listener);
    class Later extends Component {
        onEnable() { record('later'); }
    }
    cc._decorator.ccclass('R2DepthLater')(Later);
    if (inner) inner.addComponent(Listener);
    record('initial');
    if (!direct) {
        outer.addComponent(Listener);
        outer.addComponent(Later);
    }
    try {
        if (direct) outer.addComponent(Listener);
        else outer.active = true;
        throw new Error('activation returned successfully');
    } catch (error) {
        if (error !== sentinel) throw error;
        record('caught-sentinel');
    }
    const listener = outer.getComponent(Listener);
    const states = { enabledAfterFailure: listener.enabledInHierarchy };
    fail = false;
    outer.active = false;
    if (inner) inner.active = false;
    record('deactivated');
    outer.active = true;
    record('recovered');
    states.enabledAfterRecovery = listener.enabledInHierarchy;
    director.purgeDirector();
    record('purged');
    const expected = {
        'depth-direct': ['initial:0', 'outer:0', 'caught-sentinel:0', 'deactivated:0', 'outer:1', 'recovered:0', 'purged:0'],
        'depth-batch': ['initial:0', 'outer:1', 'caught-sentinel:1', 'deactivated:1', 'outer:2', 'later:2', 'recovered:1', 'purged:0'],
        'depth-nested': ['initial:0', 'outer:1', 'inner:2', 'caught-sentinel:2', 'deactivated:2', 'outer:3', 'inner:4', 'later:3', 'recovered:2', 'purged:0'],
    };
    if (JSON.stringify(trace.map(entry => entry.join(':'))) !== JSON.stringify(expected[caseName])
        || states.enabledAfterFailure !== true || states.enabledAfterRecovery !== true) {
        throw new Error(JSON.stringify({ caseName, trace, states }));
    }
    return { case: caseName, status: 'observed', actor: native ? 'cc::NodeActivator' : 'Web NodeActivator', trace, states };
};
