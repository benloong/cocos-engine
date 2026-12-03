ccObjectLifecycleCaseNames = () => ['owned-sprite-query'];

runCCObjectLifecycleCase = function (cc, name) {
    class User extends cc.Component {}
    cc._decorator.ccclass('R3OwnedQueryUser')(User);
    const node = new cc.Node(name);
    const empty = new cc.Node('miss');
    empty.addComponent(User);
    const user = node.addComponent(User);
    const first = node.addComponent(cc.Sprite);
    const second = node.addComponent(cc.Sprite);
    const states = {
        sealed: !!cc.Sprite._sealed,
        ordinary: node.getComponent(cc.Sprite) === first,
        named: node.getComponent('cc.Sprite') === first,
        missing: empty.getComponent(cc.Sprite) === null,
    };
    const trace = [];
    const token = Symbol('query getter');
    const view = node._components;
    const left = view.indexOf(first), right = view.indexOf(second);
    const original = Object.getOwnPropertyDescriptor(node, '_components');
    try {
        [view[left], view[right]] = [view[right], view[left]];
        states.reordered = node.getComponent(cc.Sprite) === second;
        [view[left], view[right]] = [view[right], view[left]];
        Object.defineProperty(user, 'constructor', { configurable: true, get() {
            trace.push('constructor');
            throw token;
        } });
        try { node.getComponent(cc.Sprite); } catch (error) { states.originalError = error === token; }
        delete user.constructor;
        Object.defineProperty(user, 'constructor', { configurable: true, get() { trace.push('prefix'); return User; } });
        Object.defineProperty(first, 'constructor', { configurable: true, get() { trace.push('hidden'); return User; } });
        try { states.hiddenFirst = node.getComponent(cc.Sprite) === second; }
        finally { delete first.constructor; delete user.constructor; }
        Object.defineProperty(user, 'constructor', { configurable: true, get() {
            trace.push('mount');
            node.addComponent(User);
            return User;
        } });
        try { states.reentrant = node.getComponent(cc.Sprite) === first; }
        finally { delete user.constructor; }
        Object.defineProperty(node, '_components', { configurable: true, value: new Proxy(view, {
            get(target, key, receiver) { trace.push(String(key)); return Reflect.get(target, key, receiver); },
            getOwnPropertyDescriptor() { throw Error('Query inspected a user Proxy'); },
        }) });
        states.proxy = node.getComponent(cc.Sprite) === first;
        const edited = view.slice();
        Object.defineProperty(edited, 0, { get() {
            trace.push('index');
            edited.length = 1;
            return second;
        } });
        Object.defineProperty(node, '_components', { configurable: true, value: edited });
        states.getter = node.getComponent(cc.Sprite) === second;
    } finally {
        if (original) Object.defineProperty(node, '_components', original);
        else delete node._components;
    }
    states.retry = node.getComponent(cc.Sprite) === first;
    return { case: name, status: 'observed', states, trace };
};
