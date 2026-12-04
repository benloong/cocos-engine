ccObjectLifecycleCaseNames = () => ['builtin-restore-iterator'];

runCCObjectLifecycleCase = function (cc, name) {
    const states = {};
    const check = (label, value) => {
        if (value !== true) throw new Error(label);
        states[label] = value;
    };
    const node = new cc.Node('Published iterator restore');
    cc.director.getScene().addChild(node);
    const old = node.addComponent(cc.UIOpacity);
    const pending = new cc.UITransform();
    const original = Symbol('component mount');
    const nextError = Symbol('iterator next');
    const closeError = Symbol('iterator close');
    const trace = [];
    const OriginalMap = globalThis.Map;
    const scope = cc.Node._withComponentRestore;
    const mount = node._mountComponent;
    let nextThrows = false;
    let nestedCommitted = false;

    class ObservedMap extends OriginalMap {
        keys () {
            const keys = super.keys();
            const iterator = {
                next () {
                    trace.push('next');
                    if (nextThrows) throw nextError;
                    return keys.next();
                },
                return () {
                    trace.push('close');
                    globalThis.Map = OriginalMap;
                    try {
                        const nested = new cc.Node('Nested restore');
                        const layout = new cc.UITransform();
                        scope(() => { nested._components = [layout]; });
                        nestedCommitted = layout.node === nested;
                        nested.destroy();
                    } finally {
                        globalThis.Map = ObservedMap;
                    }
                    throw closeError;
                },
            };
            return { [Symbol.iterator]: () => iterator };
        }
    }

    function attempt () {
        try {
            scope(() => { node._components = [pending]; });
        } catch (error) {
            return error;
        }
    }

    globalThis.Map = ObservedMap;
    node._mountComponent = function (component, hooks) {
        if (component === pending) throw original;
        return mount.call(this, component, hooks);
    };
    try {
        check('mount error wins over iterator return error', attempt() === original && trace.join() === 'next,close');
        check('iterator close may run a nested restore', nestedCommitted);
        check('mount failure restores published membership', old.node === node && !pending.node && node._readComponents()[0] === old);
        trace.length = 0;
        nextThrows = true;
        check('next error does not close the iterator', attempt() === nextError && trace.join() === 'next');
        check('next failure preserves published membership', old.node === node && !pending.node && node._readComponents()[0] === old);
    } finally {
        globalThis.Map = OriginalMap;
        delete node._mountComponent;
    }
    const second = new cc.Node('Second published node');
    cc.director.getScene().addChild(second);
    const secondComponent = second.addComponent(cc.UIOpacity);
    let failure;
    try {
        scope(() => {
            node._components = [pending];
            second._components = [secondComponent, secondComponent];
        });
    } catch (error) {
        failure = error;
    }
    check('scope rolls back an earlier successful node commit', failure?.message === 'Invalid restored components on Second published node' &&
        old.node === node && !pending.node && second._readComponents()[0] === secondComponent);
    const game = cc.cclegacy.game;
    const wasCloning = game._isCloning;
    let caughtUndefined = false;
    try {
        scope(() => {
            game._isCloning = !wasCloning;
            node._components = [pending];
            throw undefined;
        });
    } catch (error) {
        caughtUndefined = error === undefined;
    }
    check('scope restores cloning state before propagating undefined', caughtUndefined &&
        game._isCloning === wasCloning && old.node === node && !pending.node);
    check('scope returns the original script value', scope(() => original) === original);
    const receiver = {};
    check('scope remains constructible and preserves object results', Reflect.construct(scope, [() => receiver]) === receiver &&
        Reflect.construct(scope, [() => original]) instanceof scope);
    function invalidScope (args) {
        try {
            Reflect.apply(scope, undefined, args);
        } catch (error) {
            return error;
        }
    }
    const missing = invalidScope([]);
    const nonCallable = invalidScope([1n << 100n]);
    check('missing and primitive callbacks report the same error', missing instanceof TypeError &&
        nonCallable instanceof TypeError && nonCallable.message === missing.message);
    second.destroy();
    node.destroy();
    return { case: name, status: 'observed', states };
};
