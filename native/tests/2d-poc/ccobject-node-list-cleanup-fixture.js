// Observe the projected field at the same default-destructor boundary as Web.
ccObjectLifecycleCaseNames = () => ['list-default', 'list-skip-default', 'list-throw-after-default'];
runCCObjectLifecycleCase = function (cc, name) {
    const node = new cc.Node();
    const original = node._destruct;
    const sentinel = {};
    const trace = [];
    if (name !== 'list-default') {
        node._destruct = function () {
            trace.push('override');
            if (name === 'list-throw-after-default') {
                original.call(this);
                throw sentinel;
            }
        };
    }
    try {
        node._destruct();
        trace.push('returned');
    } catch (error) {
        trace.push(error === sentinel ? 'sentinel' : String(error));
    }
    const value = node.components;
    const states = { cleared: value === null, array: Array.isArray(value) };
    if (value === null) {
        const descriptor = Object.getOwnPropertyDescriptor(node, '_components');
        states.ownDataField = !!descriptor && descriptor.value === null;
        states.writable = descriptor?.writable;
        states.configurable = descriptor?.configurable;
        states.enumerable = descriptor?.enumerable;
    }
    return { case: name, status: 'observed', trace, states };
};
