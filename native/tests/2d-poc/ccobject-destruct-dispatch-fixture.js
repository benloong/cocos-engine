ccObjectLifecycleCaseNames = () => ['destruct-script', 'destruct-script-no-super', 'destruct-sprite', 'destruct-noncallable'];

runCCObjectLifecycleCase = function (cc, name) {
    const node = new cc.Node('destruct dispatch');
    cc.director.getScene().addChild(node);
    class Probe extends cc.Component {
        _onPreDestroy() { if (name !== 'destruct-script-no-super') super._onPreDestroy(); }
    }
    const value = node.addComponent(name === 'destruct-sprite' ? cc.Sprite : Probe);
    const proto = Object.getPrototypeOf(value);
    const trace = [];
    const sentinel = Symbol('destruct');
    let attempt = 0;
    const record = (event, receiver) => trace.push([event, receiver === value, value.node === node, cc.isValid(value)]);
    Object.setPrototypeOf(value, new Proxy(proto, {
        has(target, key) {
            if (key === '_destruct') record('has', value);
            return Reflect.has(target, key);
        },
        get(target, key, receiver) {
            if (key !== '_destruct') return Reflect.get(target, key, receiver);
            record('get', receiver);
            if (attempt++ === 0) {
                if (name === 'destruct-noncallable') return 7;
                throw sentinel;
            }
            return function () {
                record('call', this);
                return Reflect.apply(Reflect.get(target, key, this), this, []);
            };
        },
    }));
    node.on(cc.Node.EventType.COMPONENT_REMOVED, () => record('removed', value));
    const states = [];
    for (let i = 0; i < 2; ++i) {
        let outcome = 'returned';
        try { value._destroyImmediate(); }
        catch (error) { outcome = error === sentinel ? 'sentinel' : error instanceof TypeError ? 'TypeError' : String(error); }
        states.push([outcome, cc.isValid(value), value.node === node, node.getComponents(cc.Component).includes(value)]);
    }
    return { case: name, status: 'observed', trace, states };
};
