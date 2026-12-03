ccObjectLifecycleCaseNames = () => ['component-state-install'];

runCCObjectLifecycleCase = function (cc, name) {
    class StateProbe extends cc.Component {}
    cc._decorator.ccclass('R3StateInstallProbe')(StateProbe);
    const host = new cc.Node(name);
    host.active = false;
    const describe = Object.getOwnPropertyDescriptor;
    const defineMany = Object.defineProperties;
    const defineOne = Object.defineProperty;
    const trace = [];
    const states = {};
    const sentinel = Symbol('descriptor failure');
    let fail = false;
    try {
        Object.defineProperties = function (target, descriptors) {
            if (target instanceof StateProbe && Object.hasOwn(descriptors, 'node')) {
                trace.push(['batch', this === Object, Object.keys(descriptors)]);
                if (fail) throw sentinel;
            }
            return Reflect.apply(defineMany, this, [target, descriptors]);
        };
        Object.defineProperty = function (target, key, descriptor) {
            if (target instanceof StateProbe && (key === '_objFlags' || key === 'enabled') && 'get' in descriptor) {
                trace.push([key, this === Object, Object.keys(descriptor)]);
            }
            return Reflect.apply(defineOne, this, [target, key, descriptor]);
        };
        fail = true;
        try {
            host.addComponent(StateProbe);
        } catch (error) {
            states.originalError = error === sentinel;
        }
        states.emptyBeforeRetry = host.getComponents(StateProbe).length === 0;
        fail = false;
        const member = host.addComponent(StateProbe);
        states.descriptors = ['node', '_enabled', '_objFlags', 'enabled'].map(key => {
            const { get, set, enumerable, configurable } = describe(member, key);
            return [key, get.name, get.length, set.name, set.length, enumerable, configurable];
        });
        states.owner = member.node === host && host.getComponent(StateProbe) === member;
        member.enabled = false;
        states.disabled = member._enabled === false && member.enabled === false;
        member.enabled = true;
        states.enabled = member._enabled === true && member.enabled === true;
    } finally {
        Object.defineProperties = defineMany;
        Object.defineProperty = defineOne;
        cc.js.unregisterClass(StateProbe);
    }
    return { case: name, status: 'observed', states, trace };
};
