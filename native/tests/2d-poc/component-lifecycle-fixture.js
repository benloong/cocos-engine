// Injected into an isolated player before application.init.
function installComponentLifecycle(cc) {
    const { director, DirectorEvent, Node, Scene, Component, Sprite, Prefab, _decorator } = cc;
    let frame = 0;
    let phase = 'setup';
    let instance;
    let script;
    let sprite;
    let added;
    let nested;

    function emit(kind, entry) {
        console.log('COMPONENT_TRACE ' + JSON.stringify({ frame, phase, kind, ...entry }));
    }
    function record(component, id, hook) {
        emit('callback', {
            id, hook, node: component.node.name, flags: component._objFlags,
            enabled: component.enabled, enabledInHierarchy: component.enabledInHierarchy,
            valid: cc.isValid(component), strictValid: cc.isValid(component, true),
        });
    }
    function check(name, passed) {
        emit('check', { name, passed });
    }

    class Added extends Component {
        onLoad() { record(this, 'added', 'onLoad'); }
        onEnable() { record(this, 'added', 'onEnable'); }
        start() { record(this, 'added', 'start'); }
        update() { record(this, 'added', 'update'); }
        lateUpdate() { record(this, 'added', 'lateUpdate'); }
        onDisable() { record(this, 'added', 'onDisable'); }
        onDestroy() { record(this, 'added', 'onDestroy'); }
    }
    _decorator.ccclass('LifecycleAdded')(Added);
    class Nested extends Component {
        onLoad() { record(this, 'nested', 'onLoad'); }
        onEnable() { record(this, 'nested', 'onEnable'); }
        onDisable() { record(this, 'nested', 'onDisable'); }
        onDestroy() { record(this, 'nested', 'onDestroy'); }
    }
    _decorator.ccclass('LifecycleNested')(Nested);

    // Isolate the two exception paths after the mixed node has been destroyed.
    // Observe which errors reach the caller and which flags the engine commits.
    function runExceptionCases() {
        const calls = [];
        const loadError = new Error('intentional lifecycle onLoad failure');
        const startError = new Error('intentional lifecycle start failure');
        class FaultProbe extends Component {
            onLoad() {
                calls.push(this.node.name + '.onLoad');
                if (this.node.name !== 'Sibling') throw loadError;
            }
            start() {
                calls.push(this.node.name + '.start');
                if (this.node.name !== 'Sibling') throw startError;
            }
            onDestroy() { calls.push(this.node.name + '.onDestroy'); }
        }
        _decorator.ccclass('LifecycleFaultProbe')(FaultProbe);
        const direct = new Node('Direct');
        director.getScene().addChild(direct);
        let propagated = false;
        try {
            direct.addComponent(FaultProbe);
        } catch (error) {
            if (error !== loadError) throw error;
            propagated = true;
        }
        const partial = direct.getComponent(FaultProbe);
        const batch = new Node('Batch');
        batch.active = false;
        director.getScene().addChild(batch);
        const failed = batch.addComponent(FaultProbe);
        const sibling = new Node('Sibling');
        batch.addChild(sibling);
        const healthy = sibling.addComponent(FaultProbe);
        batch.active = true;
        const onLoadCalled = 1 << 14;
        const startCalled = 1 << 16;
        check('direct-load-error', propagated && !!partial && !(partial._objFlags & onLoadCalled));
        check('batch-load-error', !!(failed._objFlags & onLoadCalled) && !!(healthy._objFlags & onLoadCalled));
        director.once(DirectorEvent.AFTER_UPDATE, () => {
            check('batch-start-error', !!(failed._objFlags & startCalled) && !!(healthy._objFlags & startCalled));
            direct.destroy();
            batch.destroy();
        });
        return calls;
    }

    class Probe extends Component {
        constructor() {
            super();
            this.peer = null;
        }
        __preload() { record(this, 'script', '__preload'); }
        onLoad() {
            record(this, 'script', 'onLoad');
            check('reference-ready-at-onLoad', this.peer === sprite && this.peer === this.node.getComponent(Sprite) &&
                this.peer.fillRange === 0.375);
        }
        onEnable() {
            record(this, 'script', 'onEnable');
            nested.active = true;
        }
        start() { record(this, 'script', 'start'); }
        update() {
            record(this, 'script', 'update');
            if (frame === 1) {
                added = this.node.addComponent(Added);
                this.enabled = false;
            }
        }
        lateUpdate() { record(this, 'script', 'lateUpdate'); }
        onDisable() { record(this, 'script', 'onDisable'); }
        onDestroy() { record(this, 'script', 'onDestroy'); }
    }
    _decorator.property(Sprite)(Probe.prototype, 'peer');
    _decorator.ccclass('LifecycleProbe')(Probe);

    // Preserve the built-in methods and their original receiver; no Sprite subclass.
    for (const hook of ['__preload', 'onLoad', 'onEnable', 'onDisable', 'onDestroy']) {
        const original = Sprite.prototype[hook];
        Sprite.prototype[hook] = function (...args) {
            record(this, 'sprite', hook);
            return original.apply(this, args);
        };
    }

    const loadScene = director.loadScene;
    director.loadScene = function (_name, onLaunched, onUnloaded) {
        director.loadScene = loadScene;
        director.runSceneImmediate(new Scene('Lifecycle'), onUnloaded, onLaunched);
        // Exercise V8 receiver identity on real bound objects before creating the fixture.
        class DerivedMaterial extends cc.Material {}
        const material = new DerivedMaterial();
        const boundSprite = new n2d.Sprite();
        const nativeBase = Object.getPrototypeOf(n2d.Sprite.prototype);
        const shell = Object.create(nativeBase, { shellReceiver: { get() { return this; } } });
        try {
            Object.setPrototypeOf(n2d.Sprite.prototype, shell);
            boundSprite.setSharedMaterial(material, 0, false);
            check('bound-sprite-prototype', boundSprite.shellReceiver === boundSprite &&
                boundSprite instanceof n2d.Sprite && boundSprite.getNode() == null);
            const returned = boundSprite.getSharedMaterial(0);
            check('derived-native-roundtrip', returned === material && returned instanceof DerivedMaterial);
        } finally {
            Object.setPrototypeOf(n2d.Sprite.prototype, nativeBase);
            boundSprite.setSharedMaterial(null, 0, false);
        }
        const serialized = jsb.fileUtils.getStringFromFile('component-lifecycle.prefab');
        const prefab = cc.deserialize(serialized);
        const source = prefab.data;
        const sourceSprite = source.getComponent(Sprite);
        const sourceScript = source.getComponent(Probe);
        check('disk-prefab-restored', prefab instanceof Prefab && source.name === 'Template' && !source.active &&
            sourceSprite.node === source && sourceScript.node === source && sourceScript.peer === sourceSprite &&
            sourceSprite.fillRange === 0.375);
        instance = cc.instantiate(prefab);
        instance.name = 'Mixed';
        director.getScene().addChild(instance);
        sprite = instance.getComponent(Sprite);
        script = instance.getComponent(Probe);
        check('inactive-clone', !instance.activeInHierarchy && !script.enabledInHierarchy);
        check('clone-identities', script !== sourceScript && sprite !== sourceSprite && script.peer === sprite &&
            instance.getComponent('LifecycleProbe') === script &&
            instance.getComponents(Component).includes(sprite) && !!instance.getComponent(cc.UITransform));
        nested = new Node('Child');
        nested.active = false;
        nested.addComponent(Nested);
        instance.addChild(nested);
        const identities = new WeakSet([script, sprite]);
        script = sprite = null;
        jsb.garbageCollect();
        script = instance.getComponent(Probe);
        sprite = instance.getComponent(Sprite);
        check('attached-across-gc', identities.has(script) && identities.has(sprite) && script.peer === sprite);
        for (const event of [Node.EventType.COMPONENT_ADDED, Node.EventType.COMPONENT_REMOVED]) {
            instance.on(event, component => emit('node-event', {
                event, type: cc.js.getClassName(component), inArray: instance.getComponents(Component).includes(component),
            }));
        }
        for (const method of ['startPhase', 'updatePhase', 'lateUpdatePhase']) {
            const original = director._compScheduler[method];
            director._compScheduler[method] = function (...args) {
                phase = method;
                return original.apply(this, args);
            };
        }

        let exceptionCalls;
        director.on(DirectorEvent.BEFORE_UPDATE, () => {
            ++frame;
            phase = 'before-update';
            if (frame === 1) instance.active = true;
            if (frame === 2) {
                script.enabled = true;
                added.update = function () { record(this, 'added', 'replacedUpdate'); };
            }
            if (frame === 3) {
                check('destroy-accepted', added.destroy());
                check('pending-destroy', cc.isValid(added) && !cc.isValid(added, true));
            }
            if (frame === 4) instance.destroy();
            if (frame === 5) exceptionCalls = runExceptionCases();
        });
        director.on(DirectorEvent.AFTER_UPDATE, () => { phase = 'deferred-destroy'; });
        director.on(DirectorEvent.BEFORE_DRAW, () => {
            phase = 'before-draw';
            if (frame === 3) check('component-removed', !cc.isValid(added) && !instance.getComponent(Added));
            if (frame === 4) check('node-destroyed', !cc.isValid(instance) && !cc.isValid(sprite) && !cc.isValid(script));
            if (frame === 5) {
                emit('exception-calls', { calls: exceptionCalls });
            }
            if (frame === 6) {
                instance = script = sprite = added = nested = null;
                jsb.garbageCollect();
                emit('end', {});
                cc.game.end();
            }
        });
        return true;
    };
}
