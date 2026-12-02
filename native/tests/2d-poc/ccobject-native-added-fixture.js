ccObjectLifecycleCaseNames = () => ['component-added-native-origin'];
runCCObjectLifecycleCase = function (cc, caseName) {
    const node = new cc.Node('direct native origin');
    cc.director.getScene().addChild(node);
    const trace = [];
    let received;
    node.on(cc.Node.EventType.COMPONENT_ADDED, component => {
        received = component;
        trace.push(['listener', component instanceof cc.UITransform, component.node === node,
            node.getComponent(cc.UITransform) === component]);
    });
    const added = typeof jsb === 'undefined' ? !!node.addComponent(cc.UITransform) : addNativeUITransform(node);
    trace.push(['returned', added, !!received && node.getComponent(cc.UITransform) === received]);
    return { case: caseName, status: 'observed', trace };
};
