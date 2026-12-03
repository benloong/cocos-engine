ccObjectLifecycleCaseNames = () => ['native-component-admission'];

runCCObjectLifecycleCase = function (cc, name) {
    const { Node, Sprite, Component } = cc;
    const host = new Node(name);
    host.active = false;
    class Derived extends Sprite {}
    class User extends Component {}
    const raw = Symbol('matcher');
    const message = fn => {
        try { fn(); return 'accepted'; }
        catch (error) { return error === raw ? 'original' : [error instanceof TypeError, error.message]; }
    };
    const states = {
        direct: message(() => new Derived()),
        mount: message(() => host.addComponent(Derived)),
        register: message(() => cc.js.setClassName('R3ForbiddenSprite', Derived)),
        registered: cc.js.getClassByName('R3ForbiddenSprite') === Derived,
        slotsAfterReject: host.components.length,
    };
    const trace = [];
    const previous = Object.getOwnPropertyDescriptor(Sprite, Symbol.hasInstance);
    const wide = (1n << 190n) + 11n;
    const candidate = new Proxy(function Candidate() {}, {
        get(target, key, receiver) {
            if (key === 'prototype') { trace.push('prototype'); return wide; }
            return Reflect.get(target, key, receiver);
        },
    });
    try {
        Object.defineProperty(Sprite, Symbol.hasInstance, { configurable: true, get() {
            trace.push('matcher');
            return function (value) {
                trace.push([this === Sprite, arguments.length, value === wide]);
                throw raw;
            };
        } });
        states.matcher = message(() => host.addComponent(candidate));
        states.slotsAfterFailure = host.components.length;
    } finally {
        if (previous) Object.defineProperty(Sprite, Symbol.hasInstance, previous);
        else delete Sprite[Symbol.hasInstance];
    }
    const user = host.addComponent(User);
    const sprite = host.addComponent(Sprite);
    states.recovered = host.getComponent(User) === user && host.getComponent(Sprite) === sprite;
    return { case: name, status: 'observed', states, trace };
};
