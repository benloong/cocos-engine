ccObjectLifecycleCaseNames = () => ['cleanup-super', 'cleanup-caught', 'cleanup-proxy', 'cleanup-bound'];

runCCObjectLifecycleCase = function (cc, name) {
    const node = new cc.Node(name);
    cc.director.getScene().addChild(node);
    const trace = [];
    const sentinel = Symbol(name);
    let fail = true;
    class User extends cc.Component {
        onLoad() {}
        onDisable() {
            trace.push('disable');
            if (fail) throw sentinel;
        }
        onDestroy() { trace.push('destroy'); }
    }
    const instance = node.addComponent(User);
    const base = instance._onPreDestroy;
    if (name === 'cleanup-proxy') instance._onPreDestroy = new Proxy(base, {});
    else if (name === 'cleanup-bound') instance._onPreDestroy = base.bind(instance);
    else instance._onPreDestroy = function () {
        try { base.call(this); }
        catch (error) {
            trace.push(error === sentinel ? 'caught-original' : 'caught-other');
            if (name !== 'cleanup-caught') throw error;
        }
        trace.push('after-super');
    };
    node.on(cc.Node.EventType.COMPONENT_REMOVED, () => trace.push('removed'));
    const states = [];
    for (let attempt = 0; attempt < 2; ++attempt) {
        let outcome = 'returned';
        try { instance._destroyImmediate(); }
        catch (error) { outcome = error === sentinel ? 'original' : String(error); }
        states.push([outcome, cc.isValid(instance), instance.node === node, node.getComponents(User).includes(instance)]);
        fail = false;
    }
    return { case: name, status: 'observed', states, trace };
};
