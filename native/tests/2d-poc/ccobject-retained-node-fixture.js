// Observe the public list independently of getComponents' lookup behavior.
ccObjectLifecycleCaseNames = () => ['retained-node-components'];
runCCObjectLifecycleCase = function (cc, caseName) {
    const node = new cc.Node();
    const component = node.addComponent(cc.UITransform);
    const snapshot = node.components;
    const states = { mounted: snapshot.length === 1 && snapshot[0] === component };
    node.destroy();
    states.pending = node.components.includes(component);
    (cc.Object || globalThis.cc.Object)._deferredDestroy();
    states.retained = node.components === null;
    const trace = [];
    for (const lookup of ['getComponent', 'getComponents']) {
        try { node[lookup](cc.Component); trace.push([lookup, 'returned']); }
        catch (error) { trace.push([lookup, error.name, error.message]); }
    }
    return { case: caseName, status: 'observed', trace, states };
};
