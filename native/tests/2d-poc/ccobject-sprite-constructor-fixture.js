ccObjectLifecycleCaseNames = () => ['sprite-constructor-target'];

runCCObjectLifecycleCase = function (cc, name) {
    const { Sprite } = cc;
    const trace = [];
    const token = Symbol('prototype lookup');
    const inspect = fn => {
        try {
            const value = fn();
            return [value instanceof Sprite, value.constructor === Sprite, value.node === null];
        } catch (error) {
            return error === token ? 'original' : [error instanceof TypeError, error.message];
        }
    };
    class Derived extends Sprite {}
    Object.defineProperty(Derived.prototype, 'constructor', {
        get() { trace.push('constructor getter'); return Sprite; },
    });
    function Alias() {}
    Alias.prototype = Sprite.prototype;
    const alternate = new Proxy(Alias, {
        get(target, key, receiver) {
            if (key === 'prototype') trace.push('prototype');
            return Reflect.get(target, key, receiver);
        },
    });
    const throwing = new Proxy(Alias, {
        get(target, key, receiver) {
            if (key === 'prototype') { trace.push('throw'); throw token; }
            return Reflect.get(target, key, receiver);
        },
    });
    const states = {
        exported: Sprite === n2d.Sprite && Sprite.prototype.constructor === Sprite,
        direct: inspect(() => new Sprite()),
        bound: inspect(() => new (Sprite.bind(null))()),
        derived: inspect(() => new Derived()),
        alias: inspect(() => Reflect.construct(Sprite, [], alternate)),
        thrown: inspect(() => Reflect.construct(Sprite, [], throwing)),
        called: inspect(() => Sprite()),
        retry: inspect(() => new Sprite()),
    };
    return { case: name, status: 'observed', trace, states };
};
