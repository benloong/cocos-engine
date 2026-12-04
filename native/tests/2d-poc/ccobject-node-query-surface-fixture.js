ccObjectLifecycleCaseNames = () => ['node-query-surface'];

runCCObjectLifecycleCase = function (cc, name) {
    const describe = (target, keys) => keys.map(key => {
        const { value, enumerable, writable, configurable } = Object.getOwnPropertyDescriptor(target, key);
        return [value.name, value.length, Number(enumerable) | Number(writable) << 1 | Number(configurable) << 2];
    });
    const functionShape = (target, keys) => keys.map(key => {
        const fn = target[key];
        let constructible = false;
        try { Reflect.construct(function () {}, [], fn); constructible = true; } catch {}
        return { keys: Object.getOwnPropertyNames(fn).sort(), constructible,
            ownPrototype: Object.prototype.hasOwnProperty.call(fn, 'prototype'), prototypeConstructor: fn.prototype?.constructor === fn };
    });
    for (const [scope, target] of [['own', cc.Node], ['prototype', cc.Node.prototype]]) {
        for (const key of Object.getOwnPropertyNames(target).sort()) {
            console.log('R3_NODE_PROPERTY ' + JSON.stringify([scope, key]));
        }
    }
    const publicNames = ['getComponent', 'getComponents', 'getComponentInChildren', 'getComponentsInChildren'];
    const helperNames = ['_findComponent', '_findComponents', '_findChildComponent', '_findChildComponents'];
    return { case: name, status: 'observed', states: {
        methods: describe(cc.Node.prototype, publicNames), helpers: describe(cc.Node, helperNames),
        methodShape: functionShape(cc.Node.prototype, publicNames), helperShape: functionShape(cc.Node, helperNames),
        node: cc.Node === jsb.Node, sprite: cc.Sprite === n2d.Sprite,
        scriptClassVisible: 'ScriptComponent' in cc || 'ScriptComponent' in jsb || 'ScriptComponent' in n2d,
        privateQueryVisible: ['_dispatchLegacyDirectorQuery', '_dispatchLegacyComponentQuery', '_dispatchGeneratedChildQuery'].some(
            key => key in jsb.Node || key in jsb.Node.prototype),
        queryInstallerShape: describe(jsb.Node, ['_installNativeShell']),
    } };
};
