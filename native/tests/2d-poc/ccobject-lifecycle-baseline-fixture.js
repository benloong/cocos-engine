// The identical fixture runs in an actual HTML5 build and the Native player.
// Each case gets a fresh browser document or Native process, including queues.
function ccObjectLifecycleCaseNames() {
    return [
        'object-initial-request', 'object-immediate-fields', 'object-pre-error-retry', 'object-destruct-error-retry',
        'object-fixed-batch', 'object-nested-flush', 'object-immediate-queued',
        'component-construction', 'component-constructor-error', 'component-mount-events',
        'component-disabled-load', 'component-unloaded-destroy', 'component-normal-destroy',
        'component-destroy-error-retry', 'component-pre-error-retry', 'component-disable-error-request',
        'component-disable-error-immediate', 'component-removed-error', 'component-self-disable',
        ...['preload', 'load', 'enable'].flatMap(hook => ['batch', 'direct'].map(path => `activation-${hook}-${path}-error`)),
        'activation-cancel', 'activation-enable-error-recovery',
        'frame-normal-order', 'frame-start-error', 'frame-update-error', 'frame-late-error', 'frame-add-during-update',
        'component-timers', 'node-destroy-order', 'node-destroy-event-error', 'node-destroy-mutates-children',
        'scene-destroy', 'scene-replace', 'clone-lifecycle', 'prefab-instantiate', 'asset-shared-reference',
        ...['Asset', 'BufferAsset', 'TextAsset', 'JsonAsset', 'ImageAsset', 'TextureBase', 'SimpleTexture', 'Texture2D', 'TextureCube', 'RenderTexture', 'SpriteFrame', 'SpriteAtlas',
            'Font', 'TTFFont', 'BitmapFont', 'LabelAtlas', 'Material', 'MaterialInstance', 'EffectAsset', 'Prefab', 'SceneAsset']
            .map(name => `asset-${name}`),
        ...['UITransform', 'UIOpacity', 'Sprite', 'Label', 'Graphics', 'Mask', 'RichText', 'Camera', 'RenderRoot2D', 'Canvas']
            .map(name => `builtin-${name}`),
    ];
}

function installCCObjectLifecycleBaseline(cc, caseName, deliver) {
    const loadScene = cc.director.loadScene;
    cc.director.loadScene = function (_name, launched, unloaded) {
        cc.director.loadScene = loadScene;
        cc.director.runSceneImmediate(new cc.Scene('R1 baseline'), unloaded, launched);
        setTimeout(() => {
            const failure = error => deliver({ case: caseName, status: 'fixture-error', error: String(error.stack || error) });
            try {
                const result = runCCObjectLifecycleCase(cc, caseName);
                if (result && typeof result.then === 'function') result.then(deliver, failure);
                else deliver(result);
            } catch (error) { failure(error); }
        }, 50);
        return true;
    };
}

function runCCObjectLifecycleCase(cc, caseName) {
    const { Node, Scene, Component, director } = cc;
    const CCObject = cc.Object || globalThis.cc?.Object;
    const flush = () => CCObject._deferredDestroy();
    const trace = [], states = {};
    const sentinel = Error('R1 lifecycle sentinel');
    const read = action => {
        try { const value = action(); return value === undefined ? 'undefined' : value; }
        catch (error) { return { threw: String(error.message || error) }; }
    };
    const state = object => {
        const result = { valid: cc.isValid(object), strictValid: cc.isValid(object, true), flags: object._objFlags };
        if (object instanceof Node) Object.assign(result, {
            active: read(() => object.active), activeInHierarchy: read(() => object.activeInHierarchy),
            parent: read(() => object.parent?.name || null), children: read(() => object.children?.map(node => node.name) ?? null),
            components: read(() => object.getComponents(Component).map(comp => comp.__r1Tag || comp.constructor.name)),
        });
        if (object instanceof Component) Object.assign(result, {
            enabled: object.enabled, enabledInHierarchy: object.enabledInHierarchy,
            node: object.node?.name || null,
        });
        return result;
    };
    const capture = (name, object) => { states[name] = state(object); };
    const attempt = (label, action) => {
        try {
            const value = action();
            trace.push([label, 'return', value === undefined ? 'undefined' : value]);
        } catch (error) { trace.push([label, 'throw', error === sentinel ? 'sentinel' : String(error.message || error)]); }
    };
    const host = (name = 'host', active = true) => {
        const node = new Node(name);
        node.active = active;
        director.getScene().addChild(node);
        return node;
    };
    const register = (ctor, name) => { cc._decorator.ccclass('R1Baseline' + name)(ctor); return ctor; };
    let sequence = 0;
    const probe = (hooks = {}) => {
        class Probe extends Component {}
        for (const [name, method] of Object.entries(hooks)) Object.defineProperty(Probe.prototype, name, { configurable: true, writable: true, value: method });
        return register(Probe, String(++sequence));
    };
    const hook = name => function () { trace.push([name, this.__r1Tag || this.node?.name, state(this)]); };
    const scheduler = director._compScheduler;
    const frame = () => {
        scheduler.startPhase(); scheduler.updatePhase(0.125); trace.push(['system-update']); scheduler.lateUpdatePhase(0.125);
    };
    director.pause();
    // Empty previous initialization requests, before this case creates objects.
    flush();
    if (caseName.startsWith('object-')) {
        if (!CCObject) throw Error('CCObject export missing');
        let fail = true;
        const object = new CCObject();
        if (caseName === 'object-initial-request') {
            capture('initial', object); attempt('destroy-first', () => object.destroy()); capture('pending', object);
            attempt('destroy-repeat', () => object.destroy()); flush(); capture('committed', object);
            attempt('destroy-after', () => object.destroy());
        } else if (caseName === 'object-immediate-fields') {
            object.text = 'value'; object.reference = {}; object.callback = () => {};
            Object.defineProperty(object, 'accessor', { configurable: true, get() { return 42; } });
            object._onPreDestroy = () => trace.push(['pre', object.isValid, object.text]);
            object._destroyImmediate(); capture('committed', object);
            states.fields = { text: object.text, reference: object.reference, callback: object.callback, accessor: object.accessor };
        } else if (caseName === 'object-pre-error-retry' || caseName === 'object-destruct-error-retry') {
            const method = caseName.includes('-pre-') ? '_onPreDestroy' : '_destruct';
            const original = object[method];
            object[method] = function () { trace.push([method]); if (fail) throw sentinel; return original?.call(this); };
            const later = new CCObject(); later._onPreDestroy = () => trace.push(['later']);
            object.destroy(); later.destroy(); attempt('flush-first', flush); capture('first', object); capture('later-first', later);
            fail = false; attempt('flush-retry', flush); capture('retry', object); capture('later-retry', later);
        } else if (caseName === 'object-fixed-batch') {
            const later = new CCObject(); later._onPreDestroy = () => trace.push(['later']);
            object._onPreDestroy = () => { trace.push(['first']); later.destroy(); };
            object.destroy(); flush(); capture('later-first', later); flush(); capture('later-second', later);
        } else if (caseName === 'object-nested-flush') {
            let nested = false;
            object._onPreDestroy = () => { trace.push(['first', nested]); if (!nested) { nested = true; flush(); } };
            object.destroy(); attempt('flush', flush); capture('result', object);
        } else {
            object._onPreDestroy = () => trace.push(['pre']); object.destroy(); object._destroyImmediate(); flush(); capture('result', object);
        }
    } else if (caseName.startsWith('asset-') && caseName !== 'asset-shared-reference') {
        const type = caseName.slice(6), ctor = cc[type];
        if (typeof ctor !== 'function') return { case: caseName, status: 'unavailable', reason: 'Not exported by the selected feature build' };
        const asset = type === 'MaterialInstance' ? new ctor({ parent: new cc.Material() }) : new ctor();
        capture('initial', asset); states.refInitial = asset.refCount;
        attempt('addRef', () => { asset.addRef(); return asset.refCount; });
        attempt('decRef-no-auto', () => { asset.decRef(false); return asset.refCount; });
        attempt('destroy-first', () => asset.destroy()); capture('pending', asset);
        attempt('destroy-repeat', () => asset.destroy()); attempt('flush', flush); capture('committed', asset);
        attempt('destroy-after', () => asset.destroy());
    } else if (caseName.startsWith('builtin-')) {
        const type = caseName.slice(8), node = host('builtin', false);
        const value = node.addComponent(cc[type]); value.__r1Tag = type;
        capture('mounted', value); node.active = true; capture('active', value); node.active = false;
        capture('disabled', value); attempt('destroy', () => value.destroy()); attempt('flush', flush);
        capture('committed', value); states.remainingTypes = node.getComponents(Component).map(comp => cc.js.getClassName(comp));
    } else if (caseName.startsWith('activation-')) {
        const node = host('activation', false);
        if (caseName === 'activation-cancel') {
            const Cancel = probe({ onLoad() { trace.push(['cancel']); node.active = false; } });
            const Later = probe({ onLoad: hook('later-load'), onEnable: hook('later-enable') });
            node.addComponent(Cancel); const later = node.addComponent(Later);
            attempt('activate', () => { node.active = true; }); capture('cancelled', later);
            attempt('reactivate', () => { node.active = true; }); capture('retried', later);
        } else {
            const [, target, path] = caseName.split('-');
            const hookName = caseName === 'activation-enable-error-recovery' ? 'onEnable' : { preload: '__preload', load: 'onLoad', enable: 'onEnable' }[target];
            let fail = true;
            const Thrower = probe({ [hookName]() { trace.push(['thrower', hookName]); if (fail) throw sentinel; } });
            const Later = probe({ onLoad: hook('later-load'), onEnable: hook('later-enable') });
            let value;
            if (path === 'direct') {
                node.active = true;
                attempt('add', () => { value = node.addComponent(Thrower); });
                value ||= node.getComponent(Thrower);
            } else {
                value = node.addComponent(Thrower); node.addComponent(Later);
                attempt('activate', () => { node.active = true; });
            }
            if (value) capture('failed', value);
            states.afterFailure = { node: state(node), taskDepth: director._nodeActivator._activatingStack?.length ?? null };
            fail = false;
            attempt('deactivate', () => { node.active = false; });
            attempt('reactivate', () => { node.active = true; });
            if (value) capture('recovered', value);
            states.afterRecovery = { node: state(node), taskDepth: director._nodeActivator._activatingStack?.length ?? null };
        }
    } else if (caseName.startsWith('frame-')) {
        const node = host('frames', false);
        let fail = true;
        const Spawned = probe({ start: hook('spawn-start'), update: hook('spawn-update'), lateUpdate: hook('spawn-late') });
        const firstHooks = {};
        for (const [name, label] of [['start', 'start'], ['update', 'update'], ['lateUpdate', 'late']]) {
            firstHooks[name] = function () {
                trace.push([label, this.__r1Tag]);
                if (fail && caseName === 'frame-add-during-update' && name === 'update') { fail = false; node.addComponent(Spawned); }
                if (fail && caseName === `frame-${label}-error`) throw sentinel;
            };
        }
        const First = probe(firstHooks), Last = probe({ start: hook('start'), update: hook('update'), lateUpdate: hook('late') });
        cc._decorator.executionOrder(-10)(First); cc._decorator.executionOrder(10)(Last);
        const first = node.addComponent(First); first.__r1Tag = 'first'; node.addComponent(Last).__r1Tag = 'last';
        node.active = true; attempt('frame-1', frame); capture('after-first-frame', first);
        fail = false; attempt('frame-2', frame); capture('after-second-frame', first);
    } else if (caseName.startsWith('node-')) {
        const node = host('parent'); const child = new Node('child'); node.addChild(child);
        const Probe = probe({ onLoad() {}, onDisable: hook('disable'), onDestroy: hook('destroy') });
        node.addComponent(Probe).__r1Tag = 'parent-component'; child.addComponent(Probe).__r1Tag = 'child-component';
        node.on(Node.EventType.NODE_DESTROYED, () => {
            trace.push(['node-event', 'parent', state(node)]);
            if (caseName === 'node-destroy-event-error') throw sentinel;
            if (caseName === 'node-destroy-mutates-children') { child.removeFromParent(); }
        });
        child.on(Node.EventType.NODE_DESTROYED, () => trace.push(['node-event', 'child']));
        attempt('destroy-first', () => node.destroy()); capture('pending', node); attempt('destroy-repeat', () => node.destroy());
        attempt('flush', flush); capture('parent-result', node); capture('child-result', child);
    } else if (caseName === 'scene-destroy' || caseName === 'scene-replace') {
        const old = director.getScene(), node = host('scene-child');
        const Probe = probe({ onLoad: hook('load'), onEnable: hook('enable'), onDisable: hook('disable'), onDestroy: hook('destroy') });
        node.addComponent(Probe).__r1Tag = 'script';
        if (caseName === 'scene-replace') attempt('replace', () => director.runSceneImmediate(new Scene('replacement')));
        else { attempt('destroy-first', () => old.destroy()); capture('pending', old); attempt('destroy-repeat', () => old.destroy()); attempt('flush', flush); }
        capture('old-scene', old); capture('child', node); states.currentScene = director.getScene()?.name || null;
    } else if (caseName === 'clone-lifecycle' || caseName === 'prefab-instantiate') {
        const source = host('source', false);
        const Probe = probe({ onLoad: hook('load'), onEnable: hook('enable'), start: hook('start') });
        source.addComponent(Probe).__r1Tag = 'source-script';
        let copied;
        if (caseName === 'prefab-instantiate') { const prefab = new cc.Prefab(); prefab.data = source; copied = cc.instantiate(prefab); }
        else copied = cc.instantiate(source);
        capture('clone-before-mount', copied); director.getScene().addChild(copied); copied.active = true;
        capture('clone-after-activate', copied); attempt('frame', frame);
        states.identities = { nodeDistinct: copied !== source, scriptDistinct: copied.getComponent(Probe) !== source.getComponent(Probe) };
    } else if (caseName === 'asset-shared-reference') {
        const texture = new cc.Texture2D(), spriteFrame = new cc.SpriteFrame(); spriteFrame.texture = texture;
        const a = host('a'), b = host('b'); a.addComponent(cc.Sprite).spriteFrame = spriteFrame; b.addComponent(cc.Sprite).spriteFrame = spriteFrame;
        a.destroy(); flush(); capture('after-one-owner', spriteFrame); capture('texture-after-one', texture);
        states.shared = b.getComponent(cc.Sprite).spriteFrame === spriteFrame;
        b.destroy(); flush(); capture('after-both-owners', spriteFrame); capture('texture-after-both', texture);
    } else {
        const node = host('component', false);
        let fail = true;
        const hooks = { __preload: hook('preload'), onLoad: hook('load'), onEnable: hook('enable'), onDisable: hook('disable'), onDestroy: hook('destroy') };
        if (caseName === 'component-constructor-error') {
            class Broken extends Component { constructor() { super(); trace.push(['constructor']); throw sentinel; } }
            register(Broken, 'Broken'); attempt('add', () => node.addComponent(Broken)); states.node = state(node);
        } else {
            if (caseName === 'component-destroy-error-retry') hooks.onDestroy = function () { trace.push(['destroy', state(this)]); if (fail) throw sentinel; };
            if (caseName.includes('disable-error')) hooks.onDisable = function () { trace.push(['disable', state(this)]); if (fail) throw sentinel; };
            if (caseName === 'component-self-disable') hooks.onEnable = function () { trace.push(['self-disable']); this.enabled = false; };
            if (caseName === 'component-pre-error-retry') hooks._onPreDestroy = function () { trace.push(['pre', state(this)]); if (fail) throw sentinel; Component.prototype._onPreDestroy.call(this); };
            const Probe = probe(hooks);
            node.on(Node.EventType.COMPONENT_ADDED, value => trace.push(['added', node.getComponents(Component).includes(value)]));
            node.on(Node.EventType.COMPONENT_REMOVED, value => {
                trace.push(['removed', node.getComponents(Component).includes(value)]);
                if (caseName === 'component-removed-error' && fail) throw sentinel;
            });
            const value = node.addComponent(Probe); value.__r1Tag = 'script'; capture('mounted', value);
            if (caseName === 'component-construction') {
                const standalone = new Probe(); capture('standalone', standalone); states.identity = node.getComponent(Probe) === value;
            } else if (caseName === 'component-disabled-load') {
                value.enabled = false; node.active = true; capture('disabled-loaded', value); value.enabled = true; capture('enabled', value);
            } else if (caseName === 'component-unloaded-destroy') {
                attempt('destroy', () => value.destroy()); flush(); capture('result', value);
            } else if (caseName === 'component-self-disable') { node.active = true; capture('result', value); }
            else if (caseName === 'component-timers') {
                node.active = true; const timer = () => trace.push(['timer']); value.schedule(timer, 60);
                const timers = director.getScheduler(); states.scheduled = timers.isScheduled(timer, value);
                value.enabled = false; states.paused = timers.isTargetPaused(value); value.enabled = true; states.resumed = !timers.isTargetPaused(value);
                value.destroy(); flush(); states.scheduledAfterDestroy = timers.isScheduled(timer, value);
            } else {
                node.active = true; capture('active', value);
                if (caseName === 'component-disable-error-immediate') attempt('immediate-first', () => value._destroyImmediate());
                else { attempt('destroy-first', () => value.destroy()); capture('pending', value); attempt('destroy-repeat', () => value.destroy()); attempt('flush-first', flush); }
                capture('first', value); states.nodeFirst = state(node);
                fail = false;
                if (caseName === 'component-disable-error-immediate') attempt('immediate-retry', () => value._destroyImmediate());
                else attempt('flush-retry', flush);
                capture('retry', value); states.nodeRetry = state(node);
            }
        }
    }
    return { case: caseName, status: 'observed', trace, states };
}
