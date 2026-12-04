ccObjectLifecycleCaseNames = () => ['script-destroy-hook'];

runCCObjectLifecycleCase = function (cc, name) {
    class WithDestroy extends cc.Component {
        onDestroy() { throw Error('Expected the live internal destroy hook'); }
    }
    class WithoutDestroy extends cc.Component {}
    cc._decorator.ccclass('R3DestroyDeclared')(WithDestroy);
    cc._decorator.ccclass('R3DestroyUndeclared')(WithoutDestroy);

    const token = Symbol('destroy getter');
    const states = {};
    const trace = [];
    cc.director.pause();
    const run = (label, type, active, select) => {
        const node = active === null ? null : new cc.Node(label);
        if (node) {
            node.active = active;
            cc.director.getScene().addChild(node);
        }
        const component = node ? node.addComponent(type) : new type();
        let reads = 0;
        Object.defineProperty(component, 'internalOnDestroy', { configurable: true, get() {
            trace.push([label, 'lookup', ++reads]);
            return select(reads, component);
        } });
        let result = 'returned';
        try { component._destroyImmediate(); }
        catch (error) { result = error === token ? 'token' : error instanceof TypeError ? 'TypeError' : String(error); }
        states[label] = { result, valid: cc.isValid(component), mounted: node ? node.getComponents(type).includes(component) : false };
        delete component.internalOnDestroy;
    };
    const callable = (label, calls) => (reads, component) => function () {
        trace.push([label, 'invoke', reads, this === component, arguments.length]);
        if (!calls) throw Error('Unexpected destroy hook call');
    };
    run('loaded', WithDestroy, true, callable('loaded', true));
    run('unloaded', WithDestroy, false, callable('unloaded', false));
    run('unmounted', WithDestroy, null, callable('unmounted', false));
    run('unmounted-owner-error', WithDestroy, null, (_reads, component) => {
        Object.defineProperty(component, 'node', { configurable: true, get() { throw token; } });
        return false;
    });
    const orphan = new WithDestroy();
    const remove = (label, component) => ({ _removeComponent(value) {
        trace.push([label, 'remove', value === component, arguments.length]);
    } });
    const observe = (label, action) => {
        let result = 'returned';
        try { action(); }
        catch (error) { result = error instanceof TypeError ? error.message : String(error); }
        states[label] = { result, valid: cc.isValid(orphan), pending: cc.isValid(orphan) && !cc.isValid(orphan, true) };
    };
    const CCObject = cc.Object || globalThis.cc.Object;
    observe('unmounted-request', () => orphan.destroy());
    observe('unmounted-deferred', () => CCObject._deferredDestroy());
    Object.defineProperty(orphan, 'node', { configurable: true, value: remove('unmounted-retry', orphan) });
    observe('unmounted-retry', () => CCObject._deferredDestroy());
    run('undeclared', WithoutDestroy, true, callable('undeclared', true));
    run('unloaded-throw', WithDestroy, false, () => { throw token; });
    run('loaded-throw', WithDestroy, true, () => { throw token; });
    for (const [label, value] of [['false', false], ['zero', 0], ['nan', NaN], ['empty', ''], ['zero-bigint', 0n], ['null', null], ['undefined', undefined]]) {
        run(label, WithDestroy, true, () => value);
    }
    run('changed-hook', WithDestroy, true, reads => reads === 1 ? () => {} : null);
    run('cleared-load-flag', WithDestroy, true, (reads, component) => {
        component._objFlags &= ~(1 << 14); // IsOnLoadCalled
        return callable('cleared-load-flag', false)(reads, component);
    });
    run('shadowed-load-flag', WithDestroy, true, (reads, component) => {
        const own = Object.getOwnPropertyDescriptor(component, '_objFlags');
        const flags = component._objFlags & ~(1 << 14);
        Object.defineProperty(component, '_objFlags', { configurable: true, get() {
            if (own) Object.defineProperty(component, '_objFlags', own);
            else delete component._objFlags;
            return flags;
        } });
        return callable('shadowed-load-flag', false)(reads, component);
    });
    return { case: name, status: 'observed', states, trace };
};
