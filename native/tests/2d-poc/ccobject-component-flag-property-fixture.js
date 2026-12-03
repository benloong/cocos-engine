ccObjectLifecycleCaseNames = () => ['component-flag-property'];

runCCObjectLifecycleCase = function (cc, name) {
    class User extends cc.Component {}
    const node = jsb.Node;
    const factory = Object.getOwnPropertyDescriptor(node, '_componentFlags');
    if (!factory) return { case: name, status: 'observed', states: { available: false } };
    const define = Object.defineProperty;
    const descriptor = Object.getOwnPropertyDescriptor(Object, 'defineProperty');
    const marker = Symbol('descriptor key');
    const token = Symbol('descriptor error');
    const trace = [];
    let fail = true;
    let target;
    const states = {};
    function observe (receiver, key, property) {
        if (key === '_objFlags' && receiver === target) {
            trace.push('define');
            states.descriptor = Object.getPrototypeOf(property) === Object.prototype
                && property[marker] === token && Object.hasOwn(property, '__proto__');
            states.keys = Object.keys(property);
        }
        return Reflect.apply(define, this, arguments);
    }
    try {
        define(Object, 'defineProperty', { ...descriptor, value: observe });
        define(node, '_componentFlags', { ...factory, value (receiver, mode) {
            if (mode !== 'accessors') return Reflect.apply(factory.value, this, arguments);
            target = receiver;
            trace.push('factory');
            const pair = Reflect.apply(factory.value, this, arguments);
            const source = { ...pair, ['__proto__']: null, get [marker] () {
                trace.push('symbol');
                if (fail) throw token;
                return token;
            } };
            define(source, 'hidden', { get () { throw Error('non-enumerable descriptor property read'); } });
            return source;
        } });
        try { new User(); } catch (error) { states.originalError = error === token; }
        fail = false;
        const user = new User();
        const property = Object.getOwnPropertyDescriptor(user, '_objFlags');
        states.retry = target === user && property.configurable && property.enumerable;
        define(node, '_componentFlags', { ...factory, value: 0 });
        try { new User(); } catch (error) { states.invalidFactory = [error.name, error.message]; }
    } finally {
        define(Object, 'defineProperty', descriptor);
        define(node, '_componentFlags', factory);
    }
    return { case: name, status: 'observed', states, trace };
};
