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
    node.destroy();
    return { case: name, status: 'observed', states };
};
