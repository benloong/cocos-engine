ccObjectLifecycleCaseNames = () => ['builtin-published-restore'];

runCCObjectLifecycleCase = function (cc, name) {
    const states = {};
    const check = (label, value) => {
        if (value !== true) throw new Error(label);
        states[label] = value;
    };
    const node = new cc.Node('Published restore');
    cc.director.getScene().addChild(node);
    const layout = node.addComponent(cc.UITransform);
    const opacity = node.addComponent(cc.UIOpacity);
    const retained = [layout, opacity];
    const matches = (...expected) => {
        const current = node._readComponents();
        return current.length === expected.length && current.every((component, index) => component === expected[index]);
    };
    const stage = values => {
        node._components = values;
        return node._components;
    };
    beginComponentPerf(true);
    try {
        const current = stage([opacity, layout]);
        check('published reorder preserves both objects', current[0] === opacity && current[1] === layout &&
            matches(opacity, layout) && opacity.node === node && layout.node === node);
    } finally {
        states.reorderVMEntries = Number(endComponentPerf().split(',')[5]);
    }
    stage(retained);
    const generatedUnmount = node._unmountComponent;
    const observed = [];
    Object.defineProperty(node, '_unmountComponent', {
        configurable: true,
        get () {
            observed.push('get');
            return function (component) {
                observed.push(component === opacity && this === node && arguments.length === 1);
                return generatedUnmount.call(this, component);
            };
        },
    });
    try {
        stage([layout]);
        check('custom unmount getter and receiver are observed once', observed.length === 2 &&
            observed[0] === 'get' && observed[1] === true && matches(layout) && !opacity.node);
    } finally {
        delete node._unmountComponent;
    }
    stage(retained);

    const incoming = new cc.UIOpacity();
    const rejected = new cc.UITransform();
    const originalMount = node._mountComponent;
    const originalError = Symbol('published restore mount');
    let error;
    node._mountComponent = function (component, hooks) {
        if (component === rejected) throw originalError;
        return originalMount.call(this, component, hooks);
    };
    try {
        stage([incoming, rejected]);
    } catch (caught) {
        error = caught;
    } finally {
        delete node._mountComponent;
    }
    check('failed mount retains the original exception', error === originalError);
    check('rollback removes the mounted prefix and restores the old order', matches(layout, opacity) &&
        layout.node === node && opacity.node === node && !incoming.node && !rejected.node);
    stage([layout, incoming]);
    check('successful retry commits after rollback', matches(layout, incoming) && incoming.node === node && !opacity.node);

    const rollbackError = Symbol('published restore rollback');
    error = undefined;
    node._mountComponent = function (component, hooks) {
        if (component === rejected) throw originalError;
        if (component === layout && hooks === -1) throw rollbackError;
        return originalMount.call(this, component, hooks);
    };
    try {
        stage([rejected]);
    } catch (caught) {
        error = caught;
    } finally {
        delete node._mountComponent;
    }
    check('rollback exception takes precedence over the original failure', error === rollbackError &&
        matches() && !layout.node && !incoming.node && !rejected.node);

    stage([layout]);
    let caughtUndefined = false;
    node._mountComponent = function (component, hooks) {
        if (component === rejected) throw undefined;
        return originalMount.call(this, component, hooks);
    };
    try {
        stage([rejected]);
    } catch (caught) {
        caughtUndefined = caught === undefined;
    } finally {
        delete node._mountComponent;
    }
    check('undefined is preserved as the original thrown value', caughtUndefined && matches(layout));

    const originalErrorType = globalThis.Error;
    const diagnosis = {};
    const diagnosticCalls = [];
    const errorType = new Proxy(originalErrorType, {
        construct (_target, args, newTarget) {
            diagnosticCalls.push([args[0], args.length, newTarget === errorType]);
            return diagnosis;
        },
    });
    const nameDescriptor = Object.getOwnPropertyDescriptor(node, 'name');
    function failureFor (components) {
        try {
            stage(components);
        } catch (caught) {
            return caught;
        }
    }
    Object.defineProperty(node, 'name', { configurable: true, get () {
        diagnosticCalls.push('name');
        return { [Symbol.toPrimitive] (hint) { diagnosticCalls.push(hint); return 'published\0name'; } };
    } });
    node._mountComponent = function (component, hooks) {
        return component !== rejected && originalMount.call(this, component, hooks);
    };
    try {
        globalThis.Error = errorType;
        const invalid = failureFor([layout, layout]);
        const mountFailure = failureFor([rejected]);
        check('diagnostics throw the exact object returned by Error', invalid === diagnosis && mountFailure === diagnosis &&
            matches(layout) && layout.node === node && !rejected.node);
        check('diagnostics preserve name evaluation and constructor order', JSON.stringify(diagnosticCalls) === JSON.stringify([
            'name', 'default', ['Invalid restored components on published\0name', 1, true],
            'name', 'default', ['Cannot mount component on published\0name', 1, true],
        ]));
        Object.defineProperty(node, 'name', { configurable: true, get () { throw originalError; } });
        check('name getter failure wins over diagnostic construction', failureFor([layout, layout]) === originalError && matches(layout));
    } finally {
        globalThis.Error = originalErrorType;
        if (nameDescriptor) Object.defineProperty(node, 'name', nameDescriptor);
        else delete node.name;
        delete node._mountComponent;
    }

    const snapshotTrace = [];
    const version = Symbol('cached snapshot version');
    const fresh = Symbol('fresh snapshot');
    const cached = { get version () { snapshotTrace.push('version'); return version; } };
    const shellState = node._shellState;
    node._shellState = function (index, value) {
        if (index !== 1) return Reflect.apply(shellState, this, arguments);
        if (arguments.length === 1) {
            snapshotTrace.push('cache-read');
            return cached;
        }
        snapshotTrace.push(value === fresh ? 'cache-write' : 'incorrect-write');
    };
    node._readComponents = function (value) {
        snapshotTrace.push(value === version ? 'read' : 'incorrect-version');
        return fresh;
    };
    try {
        const snapshot = node._components;
        check('snapshot cache preserves raw version and fresh values', snapshot === fresh &&
            snapshotTrace.join() === 'cache-read,version,read,cache-write');
    } finally {
        delete node._shellState;
        delete node._readComponents;
    }
    node.destroy();
    return { case: name, status: 'observed', states };
};
