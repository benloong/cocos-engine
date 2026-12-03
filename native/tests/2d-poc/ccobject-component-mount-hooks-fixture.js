ccObjectLifecycleCaseNames = () => ['component-mount-hooks'];

runCCObjectLifecycleCase = function (cc, name) {
    const node = new cc.Node(name);
    node.active = false;
    const mount = node._mountComponent;
    if (!mount) return { case: name, status: 'observed', states: { available: false } };
    class Script extends cc.Component {}
    cc._decorator.ccclass('R3MountHooks')(Script);
    const trace = [], states = {};
    const scene = new cc.Scene('mount on Scene');
    for (const [label, owner] of [['node', node], ['scene', scene]]) {
        const instance = owner.addComponent(Script);
        states[label] = instance.node === owner && owner.getComponent(Script) === instance;
    }
    const key = Symbol('delete failure');
    const names = ['__preload', 'onLoad', 'onEnable', 'start', 'update', 'lateUpdate', 'onDisable', 'onDestroy'];
    for (const [i, hook] of names.entries()) {
        Object.defineProperty(Script.prototype, hook, { configurable: true, get () {
            trace.push(hook);
            return i % 2 ? function () {} : null;
        } });
    }
    let current, reject = false;
    const remove = Object.getOwnPropertyDescriptor(WeakMap.prototype, 'delete');
    try {
        Object.defineProperty(node, '_mountComponent', { configurable: true, get () {
            trace.push('lookup');
            return function (component, mask) {
                trace.push(['mount', this === node, arguments.length, mask]);
                current = component;
                if (!Reflect.apply(mount, this, arguments)) return false;
                return 1n << 192n;
            };
        } });
        Object.defineProperty(WeakMap.prototype, 'delete', { ...remove, value (component) {
            if (current && component === current) {
                trace.push(['clear', arguments.length, component.node === node]);
                if (reject) throw key;
            }
            return Reflect.apply(remove.value, this, arguments);
        } });
        const first = node.addComponent(Script);
        states.first = first === current && first.node === node;
        reject = true;
        try { node.addComponent(Script); } catch (error) { states.originalError = error === key; }
        states.afterFailure = node.getComponents(Script).length;
        reject = false;
        const last = node.addComponent(Script);
        states.retry = last === current && last !== first && last.node === node;
    } finally {
        Object.defineProperty(WeakMap.prototype, 'delete', remove);
        delete node._mountComponent;
        for (const hook of names) delete Script.prototype[hook];
    }
    return { case: name, status: 'observed', states, trace };
};
