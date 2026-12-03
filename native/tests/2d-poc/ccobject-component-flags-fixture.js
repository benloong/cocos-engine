ccObjectLifecycleCaseNames = () => ['component-flags-accessors'];

runCCObjectLifecycleCase = function (cc, name) {
    const api = jsb.Node._componentFlags;
    if (!api) return { case: name, status: 'observed', states: { available: false } };
    class User extends cc.Component {}
    const a = new User(), b = new cc.Sprite();
    const pair = api(a, 'accessors');
    const states = { available: true, descriptor: !!pair, api: [api.name, api.length],
        scalar: api(a) === a._objFlags && api(b, b._objFlags) === b._objFlags };
    if (pair) {
        const callable = fn => {
            let constructible = true;
            try { Reflect.construct(Object, [], fn); } catch (_) { constructible = false; }
            return [fn.name, fn.length, Object.getOwnPropertyNames(fn), constructible,
                Object.getPrototypeOf(fn) === Function.prototype];
        };
        const next = api(a, 'accessors');
        states.shape = [callable(pair.get), callable(pair.set)];
        states.distinct = pair.get !== next.get && pair.set !== next.set;
        pair.get.extra = 9;
        states.independent = next.get.extra === undefined;
        const proto = Object.prototype;
        const previousTrap = Object.getOwnPropertyDescriptor(proto, 'getPrototypeOf');
        const previousLength = Object.getOwnPropertyDescriptor(proto.isPrototypeOf, 'length');
        try {
            Object.defineProperty(proto, 'getPrototypeOf', { configurable: true, value() { throw Error('inherited trap'); } });
            Object.defineProperty(proto.isPrototypeOf, 'length', { configurable: true, get() { throw Error('mutable arity'); } });
            const isolated = api(a, 'accessors');
            states.isolated = Object.getPrototypeOf(isolated.get) === Function.prototype && isolated.set.length === 1;
        } finally {
            Object.defineProperty(proto.isPrototypeOf, 'length', previousLength);
            if (previousTrap) Object.defineProperty(proto, 'getPrototypeOf', previousTrap);
            else delete proto.getPrototypeOf;
        }
        const before = b._objFlags, userFlags = a._objFlags, value = before | (1 << 3);
        const result = Reflect.apply(pair.set, b, [value, Symbol()]);
        states.borrow = [result === b._objFlags, Reflect.apply(pair.get, b, [0]) === value,
            api(a) === userFlags, api(b, before | (1 << 2)) === before];
        states.invalid = [Reflect.apply(pair.get, {}, []) === undefined, Reflect.apply(pair.set, a, []) === undefined,
            Reflect.apply(pair.set, a, [Symbol()]) === undefined];
        a._destroyImmediate();
        states.retired = !a.isValid && pair.get.call(a) === a._objFlags;
    }
    return { case: name, status: 'observed', states };
};
