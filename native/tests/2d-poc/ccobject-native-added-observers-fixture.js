ccObjectLifecycleCaseNames = () => ['native-added-reentry', 'native-added-throw'];
runCCObjectLifecycleCase = function (cc, name) {
    const first = new cc.Node('outer');
    const second = new cc.Node('inner');
    const event = cc.Node.EventType.COMPONENT_ADDED;
    cc.director.getScene().addChild(first);
    first.addChild(second);
    const add = node => typeof jsb === 'undefined' ? !!node.addComponent(cc.UITransform) : addNativeUITransform(node);
    const trace = [];
    const sentinel = {};
    let received;
    second.once(event, component => trace.push(['inner', component === second.getComponent(cc.UITransform)]));
    first.once(event, component => {
        received = component;
        trace.push(['outer', component === first.getComponent(cc.UITransform)]);
        if (name === 'native-added-throw') throw sentinel;
        trace.push(['inner-return', add(second)]);
    });
    try { trace.push(['returned', add(first)]); }
    catch (error) { trace.push(['threw', error === sentinel]); }
    return { case: name, status: 'observed', trace, states: {
        attached: !!received && received === first.getComponent(cc.UITransform),
        listening: first.hasEventListener(event),
    } };
};
