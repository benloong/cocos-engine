function installSceneRuntimeObserver(override) {
    const original = jsb.Node._installNativeShell, state = globalThis.__sceneRuntimeState = { reads: 0, probed: false };
    if (original?.length !== 5) return;
    const wrapped = function (...args) {
        if (args[1]?.scene?.loading) state.loading = args[1].scene.loading;
        if (args[1]?.directorScheduler?.scenes) {
            state.native = args[1].directorScheduler.native;
            if (override) {
                const method = state.native._runSceneImmediate;
                Object.defineProperty(state.native, '_runSceneImmediate', { configurable: true, get() { ++state.reads; return method; } });
            }
        }
        const reads = state.reads, result = Reflect.apply(original, this, args); state.probed ||= reads !== state.reads; return result;
    };
    Object.defineProperty(wrapped, 'length', { value: original.length }); jsb.Node._installNativeShell = wrapped;
}
function installSceneRuntimeFixture(cc, mode, override) {
    const { director, Director, DirectorEvent: E } = cc, load = director.loadScene;
    class Lifecycle extends cc.Component {
        onLoad() { this.trace.push('load'); }
        onEnable() { this.trace.push('enable'); }
        onDisable() { this.trace.push('disable'); }
        onDestroy() { this.trace.push('destroy'); }
    }
    cc._decorator.ccclass('SceneRuntimeLifecycle')(Lifecycle);
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Scene runtime'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('SCENE_RUNTIME_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause();
        const check = (value, message) => { if (!value) throw Error(message); }, equal = (value, expected, message) => check(JSON.stringify(value) === JSON.stringify(expected), message);
        const observations = [], cases = {}, weak = [], state = globalThis.__sceneRuntimeState, proto = Director.prototype, sentinel = Symbol('scene error');
        const nativeRuntime = typeof jsb.Director?._installFrameStages === 'function', source = value => Function.prototype.toString.call(value).includes('[native code]');
        cases.native = source(proto.runScene); check(cases.native === (mode === 'ON'), 'native scene entry');
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { driver.action = action; observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const replace = (owner, name, value, action) => { const descriptor = Object.getOwnPropertyDescriptor(owner, name); Object.defineProperty(owner, name, { configurable: true, value }); try { return action(); } finally { if (descriptor) Object.defineProperty(owner, name, descriptor); else delete owner[name]; } };
        const order = [], children = [{ _onBatchCreated(value) { check(value === sentinel, 'batch argument'); order.push('first'); children.push({}); } }, { _onBatchCreated() { order.push('second'); } }];
        const vector = { x: 1, y: 2, z: 3, w: 4 }, fake = { _eventMask: 2, _activeInHierarchy: false, _children: children, _lpos: vector, _lscale: vector, _lrot: vector, _euler: vector,
            _shellState(slot) { check(slot === 0, 'component restore slot'); return undefined; },
            emit(type, receiver, active) { check(type === cc.Node.EventType.ACTIVE_CHANGED && receiver === fake && active === false, 'active event'); order.push('event'); },
        };
        for (const [name, count] of [['setPositionForJS', 3], ['setScaleForJS', 3], ['setRotationForJS', 4], ['setRotationFromEulerForJS', 3]]) fake[name] = function (...args) { check(this === fake && args.length === count && args[0] === 1 && args[2] === 3, 'transform sync contract'); order.push(name); };
        call('nodeBatchRuntime', () => cc.Node.prototype._onBatchCreated.call(fake, sentinel));
        equal(order.splice(0), ['event', 'first', 'second', 'setPositionForJS', 'setScaleForJS', 'setRotationForJS', 'setRotationFromEulerForJS'], 'batch/event/sync order'); check(children[0]._siblingIndex === 0 && children[1]._siblingIndex === 1 && !('_siblingIndex' in children[2]), 'fixed child count');
        const broken = { ...fake, _eventMask: 0, _children: [{ _onBatchCreated() { throw sentinel; } }] };
        let failed = attempt('nodeBatchError', () => cc.Node.prototype._onBatchCreated.call(broken, false)); check(failed.threw && failed.error === sentinel && broken._children[0]._siblingIndex === 0, 'batch partial error');
        const batch = { _parent: { children: { indexOf(value) { check(value === batch, 'scene parent query'); return 4; } } }, _children: [{ _onBatchCreated(value) { check(value === sentinel, 'scene batch argument'); order.push('child'); } }] };
        call('sceneBatchRuntime', () => cc.Scene.prototype._onBatchCreated.call(batch, sentinel)); check(batch._siblingIndex === 4 && batch._children[0]._siblingIndex === 0, 'scene batch indices'); equal(order.splice(0), ['child'], 'scene batch order');
        const node = new cc.Node('Batch runtime'); call('nodeBatchReal', () => node._onBatchCreated(false)); node.destroy(); director.tick(0); weak.push(new WeakRef(node));
        const prepared = new cc.Scene('Prepared scene'); prepared._inited = true;
        call('sceneDeserializeHandoff', () => prepared._load()); check(prepared._inited && prepared.getScene() === prepared, 'prepared scene load'); weak.push(new WeakRef(prepared));
        const fresh = new cc.Scene('Fresh scene'); call('sceneFirstPreparation', () => fresh._load()); check(fresh._inited, 'fresh initialized'); weak.push(new WeakRef(fresh));
        const scene = new cc.Scene('Entry argument'), asset = new cc.SceneAsset(); asset.scene = scene;
        let delayed;
        const receiver = { once(type, callback) { check(this === receiver && type === E.END_FRAME && callback.length === 0, 'delayed registration'); delayed = callback; },
            runSceneImmediate(value, before, launched) { check(this === receiver && value === scene && before === sentinel && launched === sentinel, 'actual delayed receiver/args'); order.push('delivered'); },
        };
        call('sceneDeferredRegister', () => proto.runScene.call(receiver, asset, sentinel, sentinel)); check(typeof delayed === 'function', 'deferred callback');
        call('sceneDeferredDeliver', () => delayed()); equal(order.splice(0), ['delivered'], 'deferred delivery'); delayed = null;
        call('sceneDeferredDynamic', () => proto.runScene.call(receiver, scene, sentinel, sentinel)); receiver.runSceneImmediate = function () { throw sentinel; };
        failed = attempt('sceneDeferredError', () => delayed()); check(failed.threw && failed.error === sentinel, 'actual delayed method error'); delayed = null;
        if (nativeRuntime) {
            const native = state.native || jsb.Director.getInstance(), before = function () { check(arguments.length === 0, 'before arity'); order.push('before'); }, launched = function (error, actual) { check(arguments.length === 2 && error === null && actual === scene, 'launched arguments'); order.push('after'); };
            const apply = Reflect.apply;
            Reflect.apply = function (method, target, args) { check(method !== before && method !== launched, 'scene callbacks use direct call'); return apply(method, target, args); };
            try { replace(native, '_runSceneImmediate', function (value, first, last) { check(this === native && value === scene && first.length === 0 && last.length === 1, 'native scene entry'); check(first() === true && last(value) === true, 'native callback statuses'); return sentinel; }, () => check(call('sceneImmediateCallbacks', () => director.runSceneImmediate.call({}, asset, before, launched)) === undefined, 'ignored native result')); }
            finally { Reflect.apply = apply; }
            equal(order.splice(0), ['before', 'after'], 'immediate callback order');
            replace(native, '_runSceneImmediate', function (_value, first) { check(first() === false, 'failed callback status'); return false; }, () => { failed = attempt('sceneImmediateError', () => director.runSceneImmediate(scene, () => { throw sentinel; })); check(failed.threw && failed.error === sentinel, 'raw before error'); });
            replace(native, '_runSceneImmediate', function (_value, first, last) { check(first === undefined && last === undefined, 'false callbacks omitted'); return true; }, () => call('sceneImmediateEmpty', () => director.runSceneImmediate(scene, 0, null)));
        }
        asset.scene = null; weak.push(new WeakRef(asset), new WeakRef(scene));
        const cache = cc.assetManager.bundles, loaded = { name: 'loaded' }, target = { _loadingScene: '', emit(type, name) { check(this === target && type === E.BEFORE_SCENE_LOADING, 'loading event'); order.push('emit:' + name); }, runSceneImmediate(...args) { check(this === target, 'loaded receiver'); order.push('run'); equal(args, [loaded, undefined, undefined], 'loaded arguments'); } };
        let completion;
        const bundle = { getSceneInfo(name) { check(this === bundle && name === 'demo', 'bundle lookup'); return {}; }, loadScene(name, callback) { check(this === bundle && name === 'demo' && callback.length === 2, 'load contract'); order.push('load'); completion = callback; }, preloadScene(...args) { check(this === bundle, 'preload receiver'); equal(args, ['demo', null, sentinel, sentinel], 'preload raw arguments'); order.push('preload'); } };
        replace(console, 'time', value => { order.push('time:' + value); }, () => replace(console, 'timeEnd', value => { order.push('end:' + value); }, () => replace(cache, 'find', function (predicate) { check(this === cache && predicate.length === 1 && predicate(bundle), 'actual bundle predicate'); return bundle; }, () => {
            check(call('sceneLoadBegin', () => proto.loadScene.call(target, 'demo')) === true && target._loadingScene === 'demo', 'load state'); equal(order.splice(0), ['emit:demo', 'time:LoadScene demo', 'load'], 'load order');
            call('sceneLoadComplete', () => completion(null, loaded)); completion = null; check(target._loadingScene === '', 'clear loading before launch'); equal(order.splice(0), ['end:LoadScene demo', 'run'], 'complete order');
            call('scenePreload', () => proto.preloadScene.call(target, 'demo', sentinel, sentinel)); equal(order.splice(0), ['preload'], 'preload call');
            replace(bundle, 'loadScene', function () { throw sentinel; }, () => { failed = attempt('sceneLoadPartialError', () => proto.loadScene.call(target, 'demo')); check(failed.threw && failed.error === sentinel && target._loadingScene === 'demo', 'load partial state'); }); order.length = 0; target._loadingScene = '';
            // Inspector console storage can retain Error/stack contexts. Use a
            // primitive log payload; thrown Symbol identity is checked above.
            const failure = 'expected scene failure'; let caught;
            call('sceneLoadErrorBegin', () => proto.loadScene.call(target, 'demo', error => { caught = error; })); order.length = 0;
            call('sceneLoadErrorCallback', () => completion(failure)); completion = null; check(caught === failure && target._loadingScene === '', 'load error callback/clear'); order.length = 0;
        })));
        replace(cache, 'find', () => undefined, () => check(call('sceneLoadMissing', () => proto.loadScene.call(target, 'missing')) === false, 'missing load result'));
        target._loadingScene = 'busy'; check(call('sceneLoadBusy', () => proto.loadScene.call(target, 'other')) === false, 'busy load result'); target._loadingScene = '';
        let missing;
        replace(cache, 'find', () => undefined, () => call('scenePreloadMissing', () => proto.preloadScene.call(target, 'missing', undefined, error => { missing = error; })));
        check(missing instanceof Error && missing.message.includes('"missing"'), 'missing preload callback');
        const live = new cc.Scene('Real transition'), child = new cc.Node('Lifecycle'); child.parent = live;
        const lifecycle = child.addComponent(Lifecycle); lifecycle.trace = order;
        director.once(E.BEFORE_SCENE_LAUNCH, value => { check(value === live, 'before scene event'); order.push('event-before'); });
        director.once(E.AFTER_SCENE_LAUNCH, value => { check(value === live, 'after scene event'); order.push('event-after'); });
        call('sceneRealTransition', () => director.runSceneImmediate(live, () => order.push('before'), (error, value) => { check(error === null && value === live && director.getScene() === live, 'real launched state'); order.push('launched'); }));
        equal(order.splice(0), ['before', 'event-before', 'load', 'enable', 'launched', 'event-after'], 'real transition order');
        call('sceneRealRelease', () => director.runSceneImmediate(new cc.Scene('Released transition')));
        equal(order.splice(0), ['disable', 'destroy'], 'scene lifecycle release'); weak.push(new WeakRef(live), new WeakRef(child), new WeakRef(lifecycle));
        const queued = new cc.Scene('Queued transition');
        call('sceneQueuedRegister', () => director.runScene(queued)); check(director.getScene() !== queued, 'queued scene stays deferred');
        call('sceneQueuedDelivery', () => director.emit(E.END_FRAME)); check(director.getScene() === queued, 'queued scene delivered once');
        director.runSceneImmediate(new cc.Scene('After queued transition')); weak.push(new WeakRef(queued));
        (() => {
            const canceled = new cc.Scene('Canceled transition'), once = director.once; let callback;
            replace(director, 'once', function (type, value) { callback = value; return once.call(this, type, value); }, () => call('sceneQueuedCancel', () => director.runScene(canceled)));
            director.off(E.END_FRAME, callback); callback = null; weak.push(new WeakRef(canceled));
        })();
        check(!state.probed, 'no eager native entry getter'); if (override && nativeRuntime) check(state.reads > 0, 'actual native scene entry getter');
        cases.behavior = true; driver.action = driver.result = null; director.resume();
        const marker = jsb.fileUtils.getWritablePath() + 'scene-runtime-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        finish({ mode, override, cases, observations }, weak, marker, restarted);
    }
    function finish(result, weak, marker, restarted) {
        setTimeout(async () => {
            try {
                for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
                const retained = weak.flatMap((value, index) => value.deref() ? [index] : []); if (retained.length) throw Error('scene callback collection indexes=' + retained.join());
                result.collected = true; const id = restarted ? 1 : 0;
                jsb.fileUtils.writeStringToFile(JSON.stringify(result), marker + '.' + id + '.json'); console.log('SCENE_RUNTIME ' + JSON.stringify({ id }));
                if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
            } catch (error) { console.error('SCENE_RUNTIME_FAILED ' + error.stack); cc.game.end(); }
        }, 0);
    }
}
