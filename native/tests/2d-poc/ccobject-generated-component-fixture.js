ccObjectLifecycleCaseNames = () => ['generated-component-lifecycle', 'generated-native-construction', 'generated-script-construction',
    'generated-component-instance-check'];

runCCObjectLifecycleCase = function (cc, name) {
    const { director, Node, Sprite, Component } = cc;
    const node = new Node(name);
    node.active = false;
    director.getScene().addChild(node);
    director.pause();

    if (name === 'generated-component-instance-check') {
        const trace = [];
        const states = {};
        const sentinel = Symbol('instance check failed');
        class User extends Component {}
        for (const [label, type] of [['sprite', Sprite], ['user', User]]) {
            const host = new Node(label);
            host.active = false;
            const original = Object.getOwnPropertyDescriptor(type, Symbol.hasInstance);
            let mode = 'throw';
            Object.defineProperty(type, Symbol.hasInstance, { configurable: true, get() {
                trace.push([label, 'get']);
                return function (instance) {
                    trace.push([label, mode, this === type, arguments.length, Object.getPrototypeOf(instance) === type.prototype]);
                    if (mode === 'throw') throw sentinel;
                    return mode === 'reject' ? 0n : Symbol('truthy');
                };
            } });
            try {
                let thrown = false;
                try { host.addComponent(type); } catch (error) { thrown = error === sentinel; }
                const afterThrow = host.components.length;
                mode = 'reject';
                let rejected = false;
                try { host.addComponent(type); } catch (error) {
                    rejected = error instanceof TypeError && error.message === 'Component constructor returned a different type';
                }
                const afterReject = host.components.length;
                mode = 'retry';
                const instance = host.addComponent(type);
                states[label] = { thrown, rejected, afterThrow, afterReject, mounted: instance.node === host && host.components.includes(instance) };
            } finally {
                if (original) Object.defineProperty(type, Symbol.hasInstance, original);
                else delete type[Symbol.hasInstance];
            }
        }
        return { case: name, status: 'observed', trace, states };
    }

    if (name === 'generated-script-construction') {
        const sentinel = Symbol('user constructor failed');
        const trace = [];
        let fail = true;
        class Script extends Component {
            constructor(...args) {
                super();
                trace.push(['constructor', new.target === selected, args.length]);
                if (fail) throw sentinel;
            }
        }
        const selected = new Proxy(Script, {
            construct(target, args, newTarget) {
                trace.push(['construct', newTarget === selected, args.length]);
                return Reflect.construct(target, args, newTarget);
            },
        });
        let original = false;
        try { node.addComponent(selected); } catch (error) { original = error === sentinel; }
        const afterFailure = node.getComponents(Script).length;
        fail = false;
        const instance = node.addComponent(selected);
        return { case: name, status: 'observed', trace, states: {
            original, afterFailure, owner: instance.node === node,
            same: node.getComponent(Script) === instance && node.getComponent(selected) === instance,
        } };
    }

    if (name === 'generated-native-construction') {
        class DerivedSprite extends Sprite {}
        const rejects = (action) => {
            try { action(); } catch (error) { return error instanceof TypeError; }
            return false;
        };
        // A current player must still mount a Sprite when the old SDK factory
        // cannot allocate one. A retained compatibility entry may be present.
        const owner = jsb.Node;
        const original = Object.getOwnPropertyDescriptor(owner, '_createSpriteComponent');
        if (original) Object.defineProperty(owner, '_createSpriteComponent', {
            ...original, value() { throw new Error('used the old Sprite factory'); },
        });
        try {
            const detached = new Sprite();
            const mounted = node.addComponent(Sprite);
            return { case: name, status: 'observed', states: {
                detached: detached.node == null && detached instanceof Component,
                unique: !!detached.uuid && !!mounted.uuid && detached.uuid !== mounted.uuid,
                same: mounted === node.getComponent(Sprite),
                directSubclassRejected: rejects(() => new DerivedSprite()),
                mountSubclassRejected: rejects(() => node.addComponent(DerivedSprite)),
            } };
        } finally {
            if (original) Object.defineProperty(owner, '_createSpriteComponent', original);
        }
    }

    const trace = [];
    class UserBase extends Component {}
    class User extends UserBase {
        constructor() { super(); trace.push('constructor'); }
        __preload() { trace.push('preload'); }
        onLoad() { trace.push('load'); }
        onEnable() { trace.push('enable'); }
        start() { trace.push('start'); }
        update() { trace.push('update'); }
        lateUpdate() { trace.push('lateUpdate'); }
        onDisable() { trace.push('disable'); }
        onDestroy() { trace.push('destroy'); }
    }
    cc._decorator.ccclass('R3GeneratedUserBase')(UserBase);
    cc._decorator.ccclass('R3GeneratedUser')(User);
    const sprite = node.addComponent(Sprite);
    const user = node.addComponent(User);
    const states = {
        sprite: sprite === node.getComponent(Sprite) && sprite === node.getComponent(cc.UIRenderer),
        user: user === node.getComponent(UserBase) && user === node.getComponent('R3GeneratedUser'),
        owner: sprite.node === node && user.node === node,
        slots: node.getComponents(Component).filter(value => value === sprite || value === user)
            .map(value => value === sprite ? 'sprite' : 'user'),
    };
    const scheduler = director._compScheduler;
    const frame = () => {
        scheduler.startPhase();
        scheduler.updatePhase(0.125);
        scheduler.lateUpdatePhase(0.125);
    };
    node.active = true;
    frame();
    node.active = false;
    node.active = true;
    frame();
    node.destroy();
    (cc.Object || globalThis.cc.Object)._deferredDestroy();
    states.retired = !node.isValid && !sprite.isValid && !user.isValid;
    return { case: name, status: 'observed', trace, states };
};
