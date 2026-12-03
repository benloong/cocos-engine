// Injected into an isolated player before application.init.
function installComponentLifecycle(cc, componentAPI, requireActivation, verifyFrames) {
    const { director, DirectorEvent, Node, Scene, Component, Sprite, Prefab, _decorator } = cc;
    const nativeActivation = typeof jsb.Node._componentActivation === 'function';
    if (requireActivation && !nativeActivation) throw Error('Missing native component activation entry');
    let frame = 0;
    let phase = 'setup';
    let instance;
    let script;
    let sprite;
    let added;
    let nested;

    function setPhase(next) {
        phase = next;
        if (nativeActivation) console.log('COMPONENT_PHASE ' + frame + ' ' + phase);
    }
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

    function runActivationCases() {
        const calls = [];
        const root = new Node('Activation cases');
        root.active = false;
        director.getScene().addChild(root);
        const child = new Node('Activation child');
        root.addChild(child);
        class Cancel extends Component {
            onLoad() { calls.push('cancel'); root.active = false; }
        }
        class Delayed extends Component {
            onLoad() { calls.push('load'); }
            onEnable() { calls.push('enable'); }
            onDisable() { calls.push('disable'); }
        }
        _decorator.ccclass('LifecycleCancelActivation')(Cancel);
        _decorator.ccclass('LifecycleDelayedActivation')(Delayed);
        child.addComponent(Cancel);
        const delayed = child.addComponent(Delayed);
        delayed.enabled = false;
        const checks = { inactiveMount: !calls.length };
        root.active = true;
        checks.cancelPendingLoad = calls.join() === 'cancel' && !child.activeInHierarchy;
        root.active = true;
        checks.disabledLoad = calls.join() === 'cancel,load';
        delayed.enabled = true;
        delayed.enabled = true;
        delayed.schedule(() => {}, 60);
        root.active = false;
        checks.timerPaused = director.getScheduler().isTargetPaused(delayed);
        root.active = true;
        checks.timerResumed = !director.getScheduler().isTargetPaused(delayed);
        checks.enableOnce = delayed.enabled && calls.join() === 'cancel,load,enable,disable,enable';
        class DuringEnable extends Component {
            onEnable() {
                const extra = this.node.addComponent(Delayed);
                extra.destroy();
            }
        }
        _decorator.ccclass('LifecycleDuringEnable')(DuringEnable);
        root.addComponent(DuringEnable);
        checks.mutation = calls.slice(-3).join() === 'load,enable,disable';
        class SelfDisable extends Component {
            onEnable() { this.enabled = false; }
        }
        _decorator.ccclass('LifecycleSelfDisable')(SelfDisable);
        const self = root.addComponent(SelfDisable);
        checks.selfDisable = !self.enabledInHierarchy && !!(self._objFlags & (1 << 11));
        root.destroy();
        console.log('COMPONENT_ACTIVATION ' + JSON.stringify(checks));
    }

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
            if (nativeActivation && (hook !== 'onDestroy' || typeof jsb.Node._installDestruction === 'function')) throw Error('JS dispatched native Sprite.' + hook);
            record(this, 'sprite', hook);
            return original.apply(this, args);
        };
    }

    const loadScene = director.loadScene;
    director.loadScene = function (_name, onLaunched, onUnloaded) {
        director.loadScene = loadScene;
        director.runSceneImmediate(new Scene('Lifecycle'), onUnloaded, onLaunched);
        if (verifyFrames) verifyComponentFrames(cc, componentAPI);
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
        if (componentAPI) {
            const host = new Node('ComponentAPI');
            const c = host.addComponent(Sprite);
            const s = host.addComponent(Added);
            class Child extends Added {}
            const child = host.addComponent(Child);
            const first = c.uuid;
            c._ctor();
            const inventory = host._readComponents();
            const visible = host.components;
            const sealedMatches = host.getComponents(Added);
            const checks = {
                directBinding: Sprite === n2d.Sprite && c instanceof Sprite && c instanceof cc.UIRenderer && c instanceof Component,
                scriptIdentity: host._readComponents().includes(s) && host.getComponent('LifecycleAdded') === s,
                sealedQuery: sealedMatches.length === 1 && sealedMatches[0] === s && child instanceof Added,
                ordered: inventory.length === visible.length && inventory.every((entry, i) => entry === visible[i])
                    && host.getComponent(cc.UIRenderer) === c,
                nativeId: !!first && first === c.uuid && jsb.Node._componentBindingInfo(c).id === first,
                scriptId: s.uuid === jsb.Node._componentBindingInfo(s).id && s.uuid !== child.uuid,
                serializedType: cc.js.getClassByName('cc.Sprite') === Sprite,
            };
            class Forbidden extends Sprite {}
            for (const [name, operation] of Object.entries({
                registration: () => _decorator.ccclass('Forbidden')(Forbidden),
                className: () => cc.js.setClassName('Forbidden', Forbidden),
                construction: () => new Forbidden(),
                factory: () => host.addComponent(Forbidden),
            })) {
                try { operation(); checks[name] = false; }
                catch (e) { checks[name] = e instanceof TypeError && /Forbidden.*cc.Sprite.*composition/.test(e.message); }
            }
            const prior = host.components;
            const pending = new Added();
            const writable = host.getWritableComponents();
            writable.push(pending);
            checks.prefabOverride = host._readComponents().includes(pending) && pending.node === host && !prior.includes(pending);
            writable.splice(writable.indexOf(pending), 1);
            checks.prefabOverride = checks.prefabOverride && !host._readComponents().includes(pending) && pending.node == null;
            // Cloning uses class registration to enumerate serialized fields.
            _decorator.ccclass('LifecycleChild')(Child);
            const inheritedMatches = host.getComponents(Added);
            checks.inheritedOrder = inheritedMatches.length === 2 && inheritedMatches[0] === s && inheritedMatches[1] === child;
            const frameAsset = new cc.SpriteFrame();
            c.spriteFrame = frameAsset;
            c.type = Sprite.Type.FILLED;
            c.fillType = Sprite.FillType.VERTICAL;
            c.fillStart = 0.1;
            c.fillRange = 0.3;
            c.sizeMode = Sprite.SizeMode.CUSTOM;
            c.trim = false;
            c.grayscale = true;
            const copy = cc.instantiate(host);
            const copiedSprite = copy.getComponent(Sprite);
            checks.assetIdentity = copiedSprite.spriteFrame === frameAsset && copiedSprite !== c;
            checks.cloneSpriteFields = ['type', 'fillType', 'fillStart', 'fillRange', 'sizeMode', 'trim', 'grayscale']
                .every(field => copiedSprite[field] === c[field]);
            copy.destroy();
            const before = host._readComponents().length;
            class Broken extends Component { constructor() { super(); throw Error('constructor failed'); } }
            try { host.addComponent(Broken); } catch (e) { checks.rollback = e.message === 'constructor failed'; }
            checks.rollback = checks.rollback && host._readComponents().length === before;
            try {
                Node._withComponentRestore(() => { host._components = [c, c]; });
            } catch (e) {
                const restored = host._readComponents();
                checks.restoreRollback = restored.length === prior.length && restored.every((entry, i) => entry === prior[i]);
            }
            console.log('COMPONENT_API ' + JSON.stringify(checks));
            host.destroy();
        }
        if (requireActivation || !componentAPI) runActivationCases();
        const serialized = jsb.fileUtils.getStringFromFile('component-lifecycle.prefab');
        const prefab = cc.deserialize(serialized);
        const source = prefab.data;
        if (componentAPI && source._readComponents().length !== 3) throw Error('Native prefab list incomplete after deserialize');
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
        sprite.fillCenter.set(0.25, 0.75);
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
                setPhase(method);
                return original.apply(this, args);
            };
        }

        let exceptionCalls;
        director.on(DirectorEvent.BEFORE_UPDATE, () => {
            ++frame;
            setPhase('before-update');
            if (frame === 1) instance.active = true;
            if (frame === 2) {
                if (sprite.fillCenter.x !== 0.25 || sprite.fillCenter.y !== 0.75) throw Error('Lost pre-load Sprite.fillCenter');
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
        director.on(DirectorEvent.AFTER_UPDATE, () => { setPhase('deferred-destroy'); });
        director.on(DirectorEvent.BEFORE_DRAW, () => {
            setPhase('before-draw');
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
