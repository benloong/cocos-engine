ccObjectLifecycleCaseNames = () => ['direct-component-lookup'];

runCCObjectLifecycleCase = function (cc, name) {
    const node = new cc.Node(name);
    node.active = false;
    const states = {};
    const trace = [];
    const error = Symbol('direct component namespace read');
    const canvas = Object.getOwnPropertyDescriptor(n2d, 'Canvas');
    const widgets = Object.getOwnPropertyDescriptor(jsb.Director, '_installNativeWidgets');
    const ui = cc.UITransform;
    try {
        Object.defineProperty(n2d, 'Canvas', {
            configurable: true,
            get () {
                trace.push(['canvas', this === n2d]);
                throw error;
            },
        });
        try {
            node.addComponent(ui);
        } catch (caught) {
            states.originalError = caught === error;
        }
        states.beforeRetry = node.getComponents(ui).length;
    } finally {
        Object.defineProperty(n2d, 'Canvas', canvas);
    }
    states.retry = node.addComponent(ui) === node.getComponent(ui);
    try {
        Object.defineProperty(jsb.Director, '_installNativeWidgets', {
            configurable: true,
            get () {
                trace.push(['widgets', this === jsb.Director]);
                return widgets.value;
            },
        });
        states.button = node.addComponent(cc.Button) === node.getComponent(cc.Button);
        states.sprite = node.addComponent(cc.Sprite) === node.getComponent(cc.Sprite);
    } finally {
        Object.defineProperty(jsb.Director, '_installNativeWidgets', widgets);
    }
    return { case: name, status: 'observed', states, trace };
};
