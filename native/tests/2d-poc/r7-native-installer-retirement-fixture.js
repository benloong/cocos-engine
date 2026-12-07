ccObjectLifecycleCaseNames = () => [
    'r7-native-sibling-order', 'r7-native-layout-signals', 'r7-retired-installers', 'r7-jsb-class-registry',
];

runCCObjectLifecycleCase = function (cc, caseName) {
    if (caseName === 'r7-jsb-class-registry') {
        const { Node, Sprite, js } = cc;
        const sprite = new Node('Native class lookup').addComponent(Sprite);
        const names = [js.getClassName(Sprite), js.getClassName(sprite)];
        const id = js.getClassId(Sprite);
        if (names.some(name => name !== 'cc.Sprite') || !id || js.getClassId(sprite) !== id ||
            js.getClassById(id) !== Sprite || js.getClassByName('cc.Sprite') !== Sprite) {
            throw new Error('Built-in class registration no longer resolves to the Native Sprite');
        }
        return { case: caseName, status: 'observed', trace: [names, id], states: {} };
    }

    if (caseName === 'r7-retired-installers') {
        const names = [
            [jsb.Node, '_installComponentFrames'],
            [jsb.Director, '_installFrameStages'],
            [jsb.Director, '_installFrameMaintenance'],
            [jsb.Director, '_installSceneAdapter'],
            [jsb.Director, '_installUISiblingOrder'],
            [jsb.Director, '_installInputPointerRoute'],
            [jsb.Node, '_installUITransformSignals'],
        ];
        const exposed = names.filter(([owner, name]) => name in owner || name in owner.prototype);
        if (exposed.length) throw new Error('Unexpected Native installers: ' + exposed.map(([, name]) => name).join(', '));
        return { case: caseName, status: 'observed', trace: [], states: { checked: names.length } };
    }

    const { DirectorEvent, Node, Scene, UITransform, director } = cc;
    if (caseName === 'r7-native-layout-signals') {
        const node = new Node('Native layout signals');
        const transform = node.addComponent(UITransform);
        const anchor = transform.anchorPoint;
        const trace = [];
        node.on(Node.EventType.SIZE_CHANGED, () => trace.push(['size', transform.width, transform.height]));
        node.on(Node.EventType.ANCHOR_CHANGED, value => trace.push(['anchor', value === anchor, value.x, value.y]));
        transform.setContentSize(30, 45);
        transform.setAnchorPoint(0.25, 0.75);
        const expected = [['size', 30, 45], ['anchor', true, 0.25, 0.75]];
        if (JSON.stringify(trace) !== JSON.stringify(expected)) throw new Error('Unexpected layout signals: ' + JSON.stringify(trace));
        return { case: caseName, status: 'observed', trace, states: {} };
    }

    const scene = new Scene('Native sibling order');
    const parent = new Node('parent');
    scene.addChild(parent);
    const first = new Node('first');
    const second = new Node('second');
    parent.addChild(first);
    parent.addChild(second);
    first.addComponent(UITransform).priority = 5;
    second.addComponent(UITransform).priority = 1;
    director.runSceneImmediate(scene);
    first.getComponent(UITransform).priority = 6;

    const children = parent.children;
    const trace = [];
    const record = (name) => trace.push([name, children.map(child => child.name + '#' + child.siblingIndex).join(',')]);
    parent.on(Node.EventType.CHILDREN_ORDER_CHANGED, () => record('indices'));
    parent.on('childrenSiblingOrderChanged', () => record('literal'));
    director.once(DirectorEvent.AFTER_UPDATE, () => record('afterUpdate'));
    director.emit(DirectorEvent.AFTER_UPDATE);
    const expected = ['indices', 'literal', 'afterUpdate'].map(name => [name, 'second#0,first#1']);
    if (parent.children !== children || JSON.stringify(trace) !== JSON.stringify(expected)) {
        throw new Error('Unexpected sibling event order: ' + JSON.stringify(trace));
    }
    return { case: caseName, status: 'observed', trace, states: { sameView: true } };
};
