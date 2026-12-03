ccObjectLifecycleCaseNames = () => ['script-constructor-boundary'];

runCCObjectLifecycleCase = function (cc, name) {
    const { Component } = cc;
    const previous = Object.getPrototypeOf(Component);
    const states = {}, trace = [];
    const sentinel = Symbol('user constructor'), large = 2n ** 89n;
    class User extends Component {}
    const target = new Proxy(User, {
        getPrototypeOf(object) { trace.push('getPrototypeOf'); return Reflect.getPrototypeOf(object); },
        get(object, key, receiver) {
            if (key === 'prototype' || key === '_executionOrder') trace.push(String(key));
            return Reflect.get(object, key, receiver);
        },
    });
    const first = Reflect.construct(Component, [large, sentinel], target);
    states.prototype = Object.getPrototypeOf(first) === User.prototype;
    const owner = jsb.Node;
    const factory = Object.getOwnPropertyDescriptor(owner, '_createScriptComponent');
    if (factory) {
        const ids = [];
        const record = function (id, order) {
            ids.push(id);
            if (order === large && id === sentinel) throw sentinel;
            return Reflect.apply(factory.value, this, [id, order]);
        };
        Object.defineProperty(owner, '_createScriptComponent', { ...factory, value: record });
        try {
            new User(); new User();
            const desc = Object.getOwnPropertyDescriptor(User.prototype, '__cid__');
            Object.defineProperty(User.prototype, '__cid__', { configurable: true, get() { trace.push('id'); return sentinel; } });
            Object.defineProperty(User, '_executionOrder', { configurable: true, get() { trace.push('order'); return large; } });
            try { new User(); } catch (error) { states.raw = error === sentinel; }
            finally {
                if (desc) Object.defineProperty(User.prototype, '__cid__', desc);
                else delete User.prototype.__cid__;
                delete User._executionOrder;
            }
            states.stableId = typeof ids[0] === 'string' && ids[0] === ids[1];
        } finally { Object.defineProperty(owner, '_createScriptComponent', factory); }
    }
    const marker = {};
    function Replacement() { trace.push('replacement'); states.newTarget = new.target === target; return marker; }
    Object.setPrototypeOf(Component, Replacement);
    try { states.replaced = Reflect.construct(Component, [large, sentinel], target) === marker; }
    finally { Object.setPrototypeOf(Component, previous); }
    const retry = new User();
    states.retry = retry instanceof User && retry !== first && retry.uuid !== first.uuid;
    return { case: name, status: 'observed', states, trace };
};
