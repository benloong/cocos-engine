ccObjectLifecycleCaseNames = () => ['node-query-surface'];

runCCObjectLifecycleCase = function (cc, name) {
    const describe = (target, keys) => keys.map(key => {
        const { value, enumerable, writable, configurable } = Object.getOwnPropertyDescriptor(target, key);
        return [value.name, value.length, Number(enumerable) | Number(writable) << 1 | Number(configurable) << 2];
    });
    for (const [scope, target] of [['own', cc.Node], ['prototype', cc.Node.prototype]]) {
        for (const key of Object.getOwnPropertyNames(target).sort()) {
            console.log('R3_NODE_PROPERTY ' + JSON.stringify([scope, key]));
        }
    }
    return { case: name, status: 'observed', states: {
        methods: describe(cc.Node.prototype, ['getComponent', 'getComponents', 'getComponentInChildren', 'getComponentsInChildren']),
        helpers: describe(cc.Node, ['_findComponent', '_findComponents', '_findChildComponent', '_findChildComponents']),
        node: cc.Node === jsb.Node, sprite: cc.Sprite === n2d.Sprite,
        scriptClassVisible: 'ScriptComponent' in cc || 'ScriptComponent' in jsb || 'ScriptComponent' in n2d,
    } };
};
