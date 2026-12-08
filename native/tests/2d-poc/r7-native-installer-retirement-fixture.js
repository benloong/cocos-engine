ccObjectLifecycleCaseNames = () => [
    'r7-native-sibling-order', 'r7-native-layout-signals', 'r7-retired-installers', 'r7-jsb-class-registry',
    'r7-native-activation-timers', 'r7-native-destruction-retry', 'r7-native-transform-hit', 'r7-director-bootstrap',
    'r7-public-pool', 'r7-rect-color-values', 'r7-vec3-values', 'r7-native-canvas-view', 'r7-native-widget-api',
    'r7-native-control-events', 'r7-public-diagnostics', 'r7-native-touch-values', 'r7-public-material-slots', 'r7-render-window-request',
    'r7-native-math-views', 'r7-native-layout-view-destruction', 'r7-render-pipeline-services', 'r7-renderer-color-view',
    'r7-sprite-cleanup', 'r7-sprite-backend', 'r7-material-slot-destruction', 'r7-explicit-event-errors', 'r7-native-component-class',
    'r7-prefab-default-assembly', 'r7-scene-jsb-assembly', 'r7-sprite-atlas-binding', 'r7-native-control-views',
    'r7-instantiate-reentry', 'r7-prefab-cache-projection', 'r7-prefab-cache-se-ownership', 'r7-node-event-shell', 'r7-native-geometry-values',
];

runCCObjectLifecycleCase = function (cc, caseName) {
    if (caseName === 'r7-scene-jsb-assembly') {
        const scene = new cc.Scene('JSB assembly');
        const parent = new cc.Node('staged parent');
        const child = new cc.Node('staged child');
        child._parent = parent;
        parent._parent = scene;
        parent._children = [child];
        scene._children = [parent];
        const opacity = child.addComponent(cc.UIOpacity);
        const nativeDirector = jsb.Director.getInstance();
        const privateBindingsRemoved = ['_finishAssembly', 'onBatchCreated'].every(name => !(name in scene))
            && !('_commitPreparedScene' in nativeDirector);
        const assembly = scene._load;
        let prepared = false;
        let launched = false;
        scene._load = function () {
            assembly.call(this);
            prepared = this.scene === scene && parent.scene === scene && child.scene === scene
                && child.parent === parent && !opacity.enabledInHierarchy;
        };
        nativeDirector.runSceneImmediate(scene, undefined, (error, launchedScene) => {
            launched = error === null && launchedScene === scene && cc.director.getScene() === scene
                && opacity.enabledInHierarchy;
        });
        const trace = [privateBindingsRemoved, prepared, launched];
        if (!trace.every(Boolean)) throw new Error(JSON.stringify(trace));
        return { case: caseName, status: 'observed', trace, states: {} };
    }
    if (caseName === 'r7-prefab-cache-se-ownership') {
        return (async () => {
            const prefab = new cc.Prefab();
            prefab.initDefault('cache-se-ownership');
            prefab.data.name = 'snapshot';
            prefab.data.addComponent(cc.UIOpacity).opacity = 39;
            prefab.compileCreateFunction();
            const weakFactory = new WeakRef(prefab._createFunction);
            const claim = nativePrefabPlanClaim('retain', prefab._createFunction);
            const count = nativePrefabPlanClaim('count', claim);
            Object.defineProperty(prefab, '_createFunction', { configurable: true, get () { throw Error('lookup called a getter'); } });
            const collect = async () => {
                for (let i = 0; i < 8; ++i) {
                    await new Promise(resolve => setTimeout(resolve, 0));
                    jsb.garbageCollect();
                }
            };
            await collect();
            const detached = nativePrefabPlanClaim('owners', claim) === 0;
            const held = !!weakFactory.deref() && count === 2;
            const instance = weakFactory.deref()();
            const snapshot = instance.name === 'snapshot' && instance._prefab.asset === prefab;
            instance._destroyImmediate();
            nativePrefabPlanClaim('release', claim);
            await collect();
            const reclaimed = !weakFactory.deref();
            prefab.data._destroyImmediate();
            prefab.destroy();
            const trace = [detached, held, snapshot, reclaimed];
            if (!trace.every(Boolean)) throw new Error(JSON.stringify(trace));
            return { case: caseName, status: 'observed', trace, states: {} };
        })();
    }
    if (caseName === 'r7-native-geometry-values') {
        const { AABB, Plane, Sphere, intersect } = cc.geometry;
        const { Mat4, Vec3 } = cc;
        const sphere = new Sphere();
        const center = sphere.center;
        Sphere.set(sphere, 2, 3, 4, 0.5);
        const box = new AABB(0, 0, 0, 1, 2, 3);
        const transformed = new AABB();
        const matrix = Mat4.fromTranslation(new Mat4(), new Vec3(3, 4, 5));
        const output = AABB.transform(transformed, box, matrix);
        const plane = new Plane(1, 0, 0, 2);
        const trace = [
            sphere.center === center, center.x, center.y, center.z, sphere.radius,
            output === transformed, transformed.center.x, transformed.center.y, transformed.center.z,
            transformed.halfExtents.x, transformed.halfExtents.y, transformed.halfExtents.z,
            intersect.spherePlane(sphere, plane),
        ];
        const expected = [true, 2, 3, 4, 0.5, true, 3, 4, 5, 1, 2, 3, 1];
        if (JSON.stringify(trace) !== JSON.stringify(expected)) throw new Error(JSON.stringify(trace));
        return { case: caseName, status: 'observed', trace, states: {} };
    }
    if (caseName === 'r7-node-event-shell') {
        const node = new cc.Node();
        const target = {};
        const token = 2n ** 90n + 11n;
        const trace = [];
        let original = false;
        const listener = function (value) { trace.push([this === target, value === token]); };
        node.on('sample', listener, target);
        const registered = node.hasEventListener('sample', listener, target);
        node.once('sample', () => { throw token; });
        try {
            node.emit('sample', token);
        } catch (error) {
            original = error === token;
        }
        node.emit('sample', token);
        node.targetOff(target);
        const removed = !node.hasEventListener('sample');
        node.emit('sample', token);
        if (!(registered && original && removed) || JSON.stringify(trace) !== '[[true,true],[true,true]]') {
            throw new Error(JSON.stringify({ registered, original, removed, trace }));
        }
        return { case: caseName, status: 'observed', trace: [registered, original, removed, trace], states: {} };
    }

    if (caseName === 'r7-instantiate-reentry') {
        if ('instantiate' in jsb.Node) throw new Error('Native Node instantiate must stay internal');
        const failure = Symbol('clone field');
        const game = cc.cclegacy.game;
        const previous = game._isCloning;
        const child = {};
        const source = { child };
        child.owner = source;
        const nested = { name: 'nested' };
        nested.self = nested;
        const bytes = new Uint8Array([4, 17]);
        const wide = 2n ** 90n + 7n;
        const asset = new cc.SpriteFrame();
        Object.assign(source, { bytes, sameBytes: bytes, wide, token: failure, asset });
        let reject = true;
        Object.defineProperty(source, 'alias', {
            enumerable: true,
            get () {
                if (reject) throw failure;
                return child;
            },
        });
        Object.defineProperty(source, 'nested', {
            enumerable: true,
            get () { return cc.instantiate(nested); },
        });
        let original = false;
        try {
            cc.instantiate(source);
        } catch (error) {
            original = error === failure;
        }
        const cleanup = [game._isCloning === previous, source._iN$t == null, child._iN$t == null];
        const restored = cleanup.every(Boolean);
        reject = false;
        const clone = cc.instantiate(source);
        const shared = clone !== source && clone.child.owner === clone && clone.alias === clone.child;
        const reentrant = clone.nested !== nested && clone.nested.self === clone.nested && game._isCloning === previous;
        const scriptValues = clone.bytes !== bytes && clone.sameBytes === clone.bytes && clone.bytes[1] === 17
            && clone.wide === wide && clone.token === failure && clone.asset === asset;
        asset.destroy();
        if (!(original && restored && shared && reentrant && scriptValues)) {
            throw new Error(JSON.stringify({ original, cleanup, shared, reentrant }));
        }
        return { case: caseName, status: 'observed', trace: [original, restored, shared, reentrant, scriptValues], states: {} };
    }

    if (caseName === 'r7-prefab-cache-projection') {
        const prefab = new cc.Prefab();
        prefab.initDefault('r7-cache-projection');
        const root = prefab.data;
        root.layer = 1 << 25;
        root.setPosition(13, 17, 19);
        const opacity = new cc.UIOpacity();
        opacity.opacity = 73;
        root._components = [opacity];
        const child = new cc.Node('staged child');
        child._parent = root;
        root._children = [child];
        prefab.optimizationPolicy = cc.Prefab.OptimizationPolicy.MULTI_INSTANCE;
        const getDescriptor = Object.getOwnPropertyDescriptor;
        const getPrototype = Object.getPrototypeOf;
        const layer = getDescriptor(cc.Node.prototype, '_layer');
        const unexpectedQuery = Symbol('cache called a replaced intrinsic');
        const internal = cc.cclegacy.internal;
        const matchesNativeSetter = internal.matchesPrefabNodeScalarSetter;
        let clone;
        Object.getOwnPropertyDescriptor = (object, name) => {
            if (name === '_layer' || name === '_sharedUint32Arr') throw unexpectedQuery;
            return getDescriptor(object, name);
        };
        Object.getPrototypeOf = (object) => {
            if (object instanceof cc.Node) throw unexpectedQuery;
            return getPrototype(object);
        };
        internal.matchesPrefabNodeScalarSetter = () => { throw unexpectedQuery; };
        try {
            prefab.compileCreateFunction();
            clone = cc.instantiate(prefab);
        } finally {
            Object.getOwnPropertyDescriptor = getDescriptor;
            Object.getPrototypeOf = getPrototype;
            internal.matchesPrefabNodeScalarSetter = matchesNativeSetter;
        }
        const cached = nativePrefabPlanClaim('prefabCache', prefab);
        const projected = clone.layer === root.layer && clone.position.x === 13
            && clone.getComponent(cc.UIOpacity).opacity === 73 && clone._prefab.root === clone
            && clone._prefab.asset === prefab && clone.children.length === 1
            && clone.children[0] !== child && clone.children[0].name === child.name;
        const assembledByShell = prefab._doInstantiate();
        const shellResultReady = assembledByShell._readComponents().length === 1
            && assembledByShell.children.length === 1
            && assembledByShell.children[0].parent === assembledByShell;
        assembledByShell.destroy();

        const failure = 2n ** 90n + 11n;
        let original = false;
        const count = prefab._instantiatedTimes;
        const previous = cc.cclegacy.game._isCloning;
        Object.defineProperty(cc.Node.prototype, '_layer', { ...layer, set () { throw failure; } });
        try {
            cc.instantiate(prefab);
        } catch (error) {
            original = error === failure;
        } finally {
            Object.defineProperty(cc.Node.prototype, '_layer', layer);
        }
        const recovered = prefab._instantiatedTimes === count && cc.cclegacy.game._isCloning === previous;
        const retry = cc.instantiate(prefab);
        const retried = retry !== clone && retry.layer === root.layer && retry._prefab.asset === prefab
            && prefab._instantiatedTimes === count + 1;
        const factory = Object.getOwnPropertyDescriptor(prefab, '_createFunction');
        const beforeNativeCopy = prefab._instantiatedTimes;
        let nativeCopy;
        Object.defineProperty(prefab, '_createFunction', { configurable: true, get () { throw failure; } });
        try {
            nativeCopy = nativePrefabPlanClaim('instantiatePrefab', prefab);
        } finally {
            Object.defineProperty(prefab, '_createFunction', factory);
        }
        const nativeCopyIndependent = nativeCopy.children.length === 1
            && nativeCopy.getComponent(cc.UIOpacity).opacity === 73 && prefab._instantiatedTimes === beforeNativeCopy;
        nativeCopy.destroy();
        const directChild = new cc.Node('direct staged child');
        directChild._parent = root;
        prefab.optimizationPolicy = cc.Prefab.OptimizationPolicy.SINGLE_INSTANCE;
        const failedChildren = [child, directChild];
        Object.defineProperty(failedChildren, '1', {
            configurable: true,
            get () { throw failure; },
        });
        root._children = failedChildren;
        const beforeNative = prefab._instantiatedTimes;
        let directOriginal = false;
        try {
            cc.instantiate(prefab);
        } catch (error) {
            directOriginal = error === failure;
        }
        const directRestored = prefab._instantiatedTimes === beforeNative && cc.cclegacy.game._isCloning === previous;
        Object.defineProperty(failedChildren, '1', { value: directChild, writable: true, configurable: true });
        const directRetry = cc.instantiate(prefab);
        const directRecovered = directRetry.children.length === 2
            && directRetry.children[1].name === directChild.name
            && prefab._instantiatedTimes === beforeNative + 1;
        directRetry.destroy();
        const third = new cc.Node('script staged child');
        third._parent = root;
        root._children = [child, directChild, third];
        const direct = cc.instantiate(prefab);
        const directAssembled = direct.children.length === 3 && direct.children[2] !== third
            && direct.children[2].name === third.name;
        direct.destroy();
        retry.destroy();
        clone.destroy();
        root.destroy();
        prefab.destroy();
        const trace = [cached, projected, shellResultReady, original, recovered, retried, nativeCopyIndependent,
            directOriginal, directRestored, directRecovered, directAssembled];
        if (!trace.every(Boolean)) throw new Error(JSON.stringify(trace));
        return { case: caseName, status: 'observed', trace, states: {} };
    }

    if (caseName === 'r7-prefab-default-assembly') {
        const prefab = new cc.Prefab();
        const asset = cc.Asset.prototype;
        const descriptor = Object.getOwnPropertyDescriptor(asset, 'initDefault');
        prefab.initDefault('r7-default-prefab');
        const root = prefab.data;
        const metadata = prefab.isDefault && prefab._uuid === 'r7-default-prefab'
            && root.name === '(Missing Node)' && root._prefab.asset === prefab && root._prefab.root === root;

        const error = Symbol('asset override failure');
        let originalError = false;
        Object.defineProperty(asset, 'initDefault', { ...descriptor, value () { throw error; } });
        try {
            prefab.initDefault('must-not-replace-template');
        } catch (caught) {
            originalError = caught === error;
        } finally {
            Object.defineProperty(asset, 'initDefault', descriptor);
        }

        prefab.optimizationPolicy = cc.Prefab.OptimizationPolicy.MULTI_INSTANCE;
        const failedAssemblyPreservedRoot = prefab.data === root && prefab._uuid === 'r7-default-prefab';
        root.setPosition(17, 23, 0);
        const first = cc.instantiate(prefab);
        const second = cc.instantiate(prefab);
        const instantiated = first !== second && first !== root && second !== root
            && first.position.x === 17 && second.position.y === 23 && first._prefab.asset === prefab;
        if (!(metadata && originalError && failedAssemblyPreservedRoot && instantiated)) {
            throw new Error(JSON.stringify({ metadata, originalError, failedAssemblyPreservedRoot, instantiated }));
        }
        return { case: caseName, status: 'observed', trace: [metadata, originalError, failedAssemblyPreservedRoot, instantiated], states: {} };
    }

    if (caseName === 'r7-explicit-event-errors') {
        const director = cc.director;
        const nested = Symbol('nested event error');
        const wide = 2n ** 90n + 17n;
        const target = Object.freeze({});
        const trace = [];
        const inner = () => { trace.push('inner'); throw nested; };
        const outer = () => {
            trace.push('outer');
            try {
                director.emit('r7-inner');
            } catch (error) {
                trace.push(error === nested);
            }
            throw wide;
        };
        director.on('r7-inner', inner, target);
        director.once('r7-outer', outer, target);
        try {
            director.emit('r7-outer');
        } catch (error) {
            trace.push(error === wide);
        } finally {
            director.off('r7-inner', inner, target);
        }
        director.emit('r7-outer');
        const removed = !director.hasEventListener('r7-inner') && !director.hasEventListener('r7-outer');
        director.once('r7-undefined', () => { throw undefined; }, target);
        let caughtUndefined = false;
        try {
            director.emit('r7-undefined');
        } catch (error) {
            caughtUndefined = error === undefined;
        }
        const scheduler = new cc.Scheduler();
        const timerTarget = { id: 'r7-error-target' };
        const timer = () => { throw nested; };
        let caughtTimer = false;
        scheduler.schedule(timer, timerTarget, 0, 0, 0, false);
        try {
            scheduler.update(0.01);
            scheduler.update(0.01);
        } catch (error) {
            caughtTimer = error === nested;
        } finally {
            scheduler.unschedule(timer, timerTarget);
        }
        if (JSON.stringify(trace) !== '["outer","inner",true,true]' || !removed || !caughtUndefined || !caughtTimer) {
            throw new Error(JSON.stringify({ trace, removed, caughtUndefined, caughtTimer }));
        }
        return { case: caseName, status: 'observed', trace: [trace, removed, caughtUndefined, caughtTimer], states: {} };
    }

    if (caseName === 'r7-public-pool') {
        const disposed = [];
        const failure = Symbol('pool destructor failure');
        let nextId = 0;
        let fail = true;
        const pool = new cc.Pool(() => ++nextId, 2, value => {
            if (fail) throw failure;
            disposed.push(value);
        });
        const values = [pool.alloc(), pool.alloc(), pool.alloc(), pool.alloc()];
        pool.freeArray(values);
        let caught;
        try {
            pool.tryShrink();
        } catch (error) {
            caught = error;
        }
        if (caught !== failure || disposed.length !== 0 || nextId !== 4) {
            throw new Error('Pool did not preserve the original failure and pending elements');
        }
        fail = false;
        pool.tryShrink();
        pool.destroy();
        pool.destroy();
        if (pool.constructor !== cc.Pool || pool._poolHandle !== -1 ||
            JSON.stringify(disposed) !== '[4,3,2,1]') {
            throw new Error('Pool did not shrink, destroy, and unregister in order');
        }
        return { case: caseName, status: 'observed', trace: disposed, states: { allocations: nextId } };
    }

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

    if (caseName === 'r7-native-component-class') {
        const owner = new cc.Node('Native component classes');
        const sprite = owner.addComponent('cc.Sprite');
        const named = sprite instanceof cc.Sprite && owner.getComponent('cc.Sprite') === sprite;
        const inherited = sprite instanceof cc.UIRenderer && owner.getComponent(cc.UIRenderer) === sprite;
        const count = owner.components.length;
        class Unsupported extends cc.Component {}
        class DerivedSprite extends cc.Sprite {}
        const rejected = [Unsupported, DerivedSprite].map(Type => {
            try {
                owner.addComponent(Type);
                return false;
            } catch (error) {
                return error instanceof TypeError;
            }
        });
        const unmodified = owner.components.length === count;
        if (!named || !inherited || !unmodified || rejected.some(value => !value)) {
            throw new Error(JSON.stringify({ named, inherited, rejected, unmodified }));
        }
        return { case: caseName, status: 'observed', trace: [named, inherited, rejected, unmodified], states: {} };
    }

    if (caseName === 'r7-retired-installers') {
        const names = [
            [jsb.Node, '_installNativeShell'],
            [jsb.Node, '_installComponentFrames'],
            [jsb.Node, '_installComponentActivation'],
            [jsb.Node, '_installDestruction'],
            [jsb.Director, '_installFrameStages'],
            [jsb.Director, '_installFrameMaintenance'],
            [jsb.Director, '_installSceneAdapter'],
            [jsb.Director, '_installUISiblingOrder'],
            [jsb.Director, '_installInputPointerRoute'],
            [jsb.Director, '_installInputFrame'],
            [jsb.Director, '_installPointerTouchMethods'],
            [jsb.Director, '_installPointerTransformMethods'],
            [jsb.Director, '_installNodePointerMethods'],
            [jsb.Node, '_installEventPrototype'],
            [jsb.Director, '_installNativeTouch'],
            [jsb.Director, '_installNativeTouchManager'],
            [jsb.Director, '_touchManager'],
            [jsb.Director, '_installPointerDispatcher'],
            [jsb.Director, '_pointerDispatcher'],
            [jsb.Director, '_installPointerSources'],
            [jsb.Director, '_installInputDispatch'],
            [jsb.Director, '_installNativeEventContext'],
            [jsb.Director, '_inputForward'],
            [jsb.Director, '_inputTarget'],
            [jsb.Director, '_dispatchInput'],
            [jsb.Director, '_installNativeWidgets'],
            [jsb.Director, '_widgetManager'],
            [jsb.Node, '_installUITransformSignals'],
            [jsb, 'onMouseDown'],
            [jsb, 'onMouseMove'],
            [jsb, 'onTouchStart'],
            [jsb, 'onTouchMove'],
        ];
        const exposed = names.filter(([owner, name]) => name in owner || (owner.prototype && name in owner.prototype));
        const namespaces = [jsb, n2d];
        for (const namespace of namespaces) {
            const bindings = [namespace, ...Object.values(namespace).filter(value => typeof value === 'function')];
            for (const binding of bindings) {
                for (const owner of [binding, binding.prototype]) {
                    if (!owner) continue;
                    for (const name of Object.getOwnPropertyNames(owner)) {
                        if (/^_install[A-Z]/.test(name)) exposed.push([owner, name]);
                    }
                }
            }
        }
        if (exposed.length) throw new Error('Unexpected Native entry points: ' + exposed.map(([, name]) => name).join(', '));
        return { case: caseName, status: 'observed', trace: [], states: { checked: names.length, namespaces: namespaces.length } };
    }

    const { DirectorEvent, Node, Scene, UITransform, director } = cc;
    if (caseName === 'r7-native-layout-view-destruction') {
        const node = new Node('Native layout views');
        const transform = node.addComponent(UITransform);
        transform.setContentSize(120, 42);
        transform.setAnchorPoint(0.25, 0.625);
        const size = transform.contentSize;
        const anchor = transform.anchorPoint;
        transform.destroy();
        cc.CCObject._deferredDestroy();
        const viewTypes = size instanceof cc.Size && anchor instanceof cc.Vec2;
        const snapshots = size.width === 120 && size.height === 42 && anchor.x === 0.25 && anchor.y === 0.625;
        const fields = [Object.getOwnPropertyDescriptor(size, 'width'), Object.getOwnPropertyDescriptor(anchor, 'x')];
        const detached = fields.every(field => field.writable && field.enumerable && field.configurable);
        size.width = 77;
        anchor.x = 0.75;
        if (!viewTypes || !snapshots || !detached || size.width !== 77 || anchor.x !== 0.75 || cc.isValid(transform)) {
            throw new Error(JSON.stringify({ viewTypes, snapshots, detached, size, anchor }));
        }
        return { case: caseName, status: 'observed', trace: [viewTypes, snapshots, detached], states: {} };
    }

    if (caseName === 'r7-native-math-views') {
        const matrix = new jsb.Mat4();
        const view = matrix._data();
        matrix.m12 = 9.5;
        view[13] = -2.25;
        const aliases = matrix instanceof cc.Mat4 && matrix._data() === view && view[12] === 9.5 && matrix.m13 === -2.25;
        const nativeVector = new jsb.Vec3();
        nativeVector.set({ x: 2, y: 3, z: 4 });
        const coordinates = nativeVector instanceof cc.Vec3 && nativeVector._data().join(',') === '2,3,4';
        const node = new Node('Native coordinate source');
        node.setPosition(nativeVector);
        const out = new cc.Vec3();
        const world = node.getWorldPosition(out) === out && out.equals(nativeVector);
        if (!aliases || !coordinates || !world) throw new Error(JSON.stringify({ aliases, coordinates, world }));
        return { case: caseName, status: 'observed', trace: [aliases, coordinates, world], states: {} };
    }

    if (caseName === 'r7-render-window-request') {
        const scene = new Scene('Render window request');
        const node = new Node('Camera');
        scene.addChild(node);
        const camera = node.addComponent(cc.Camera);
        camera.projection = cc.Camera.ProjectionType.ORTHO;
        camera.visibility = cc.Layers.Enum.UI_2D;
        director.runSceneImmediate(scene);
        const nativeCamera = camera.camera;
        const window = nativeCamera.window;
        window.setRenderWindowResizeHandled();
        cc.rendering.forceResizeAllWindows();
        const requested = window.isRenderWindowResized();
        const trace = [];
        const pipeline = {};
        const builder = {
            windowResize (owner, target, invokingCamera, width, height) {
                trace.push(owner === pipeline && target === window && invokingCamera === nativeCamera && width === window.width && height === window.height);
            },
        };
        cc.rendering.dispatchResizeEvents([nativeCamera], builder, pipeline);
        cc.rendering.dispatchResizeEvents([nativeCamera], builder, pipeline);
        const cleared = !window.isRenderWindowResized();
        camera.enabled = false;
        if (!requested || !cleared || JSON.stringify(trace) !== '[true]') {
            throw new Error(JSON.stringify({ requested, cleared, trace }));
        }
        return { case: caseName, status: 'observed', trace: [requested, cleared, trace.length], states: {} };
    }

    if (caseName === 'r7-render-pipeline-services') {
        const rendering = cc.rendering;
        const builtin = rendering.getCustomPipeline('Builtin');
        const custom = {};
        let switched = false;
        try {
            rendering.setCustomPipeline('Builtin', custom);
            switched = rendering.getCustomPipeline('Builtin') === custom;
        } finally {
            rendering.setCustomPipeline('Builtin', builtin);
        }
        const restored = rendering.getCustomPipeline('Builtin') === builtin;
        const fallback = rendering.getCustomPipeline('MissingPipeline') === rendering.getCustomPipeline('Forward');
        const defaultPass = rendering.getPassID(undefined) === rendering.getPassID('default');
        const defaultPhase = rendering.completePhaseName(undefined) === 'default' && rendering.completePhaseName(2) === '2';
        if (!builtin || !switched || !restored || !fallback || !defaultPass || !defaultPhase) {
            throw new Error(JSON.stringify({ switched, restored, fallback, defaultPass, defaultPhase }));
        }
        return { case: caseName, status: 'observed', trace: [switched, restored, fallback, defaultPass, defaultPhase], states: {} };
    }

    if (caseName === 'r7-material-slot-destruction') {
        const owner = new cc.Node('Material slots owner');
        const renderer = owner.addComponent(cc.Sprite);
        const material = new cc.Material();
        renderer.setSharedMaterial(material, 0);
        const instance = renderer.getMaterialInstance(0);
        const slots = renderer.materials;
        slots[1] = instance;
        delete slots[0];
        const moved = instance.parent === material && instance.owner === renderer && instance._subModelIdx === 1;
        renderer.destroy();
        cc.CCObject._deferredDestroy();
        const destroyed = !cc.isValid(renderer);
        const cleared = instance.owner === null;
        const length = slots.length;
        const detached = !cc.isValid(renderer) && instance.owner === null && slots.length === 0;
        slots[0] = instance;
        const retained = slots[0] === instance && instance.owner === null && cc.isValid(material);
        if (!moved || !detached || !retained) {
            throw new Error(JSON.stringify({ moved, detached, retained, destroyed, cleared, length, materialValid: cc.isValid(material) }));
        }
        return { case: caseName, status: 'observed', trace: [moved, detached, retained], states: {} };
    }

    if (caseName === 'r7-public-material-slots') {
        const sprite = new Node('material target').addComponent(cc.Sprite);
        const material = new cc.Material();
        sprite.setSharedMaterial(material, 0);
        const view = sprite.sharedMaterials;
        const shared = view === sprite.sharedMaterials && sprite.getSharedMaterial(0) === material;
        view[1] = material;
        const published = sprite.getSharedMaterial(1) === material;
        const instance = sprite.getMaterialInstance(0);
        const instanceView = sprite.materials;
        const bound = instance.parent === material && instance.owner === sprite && sprite.getRenderMaterial(0) === instance;
        sprite.sharedMaterials = [];
        const cleared = view.length === 0 && instanceView.length === 0 && instance.owner === null;
        if (!shared || !published || !bound || !cleared) {
            throw new Error(JSON.stringify({ shared, published, bound, cleared }));
        }
        return { case: caseName, status: 'observed', trace: [shared, published, bound, cleared], states: {} };
    }

    if (caseName === 'r7-sprite-backend') {
        const owner = new cc.Node('Sprite backend');
        const sprite = owner.addComponent(cc.Sprite);
        const frame = new cc.SpriteFrame();
        sprite.spriteFrame = frame;
        const frameBound = sprite.spriteFrame === frame && sprite._native.getFrame() === frame;
        sprite.fillCenter = new cc.Vec2(0.125, 0.875);
        const fill = sprite._native.getFillCenterX() === 0.125 && sprite._native.getFillCenterY() === 0.875;
        sprite.grayscale = true;
        const grayscale = sprite.grayscale;
        sprite.spriteFrame = null;
        const cleared = sprite.spriteFrame === null && sprite._native.getFrame() === null;
        if (!frameBound || !fill || !grayscale || !cleared) {
            throw new Error(JSON.stringify({ frameBound, fill, grayscale, cleared }));
        }
        return { case: caseName, status: 'observed', trace: [frameBound, fill, grayscale, cleared], states: {} };
    }

    if (caseName === 'r7-sprite-atlas-binding') {
        const owner = new cc.Node('Sprite atlas');
        const sprite = owner.addComponent(cc.Sprite);
        const atlas = new cc.SpriteAtlas();
        sprite.spriteAtlas = atlas;
        const projected = sprite.spriteAtlas === atlas && sprite._atlas === atlas;
        const clone = cc.instantiate(owner);
        const clonedSprite = clone.getComponent(cc.Sprite);
        const shared = clonedSprite.spriteAtlas === atlas;
        sprite.destroy();
        cc.CCObject._deferredDestroy();
        const retained = atlas.isValid && clonedSprite.spriteAtlas === atlas;
        const cleared = sprite.spriteAtlas === null;
        if (!(projected && shared && retained && cleared)) {
            throw new Error(JSON.stringify({ projected, shared, retained, cleared }));
        }
        return { case: caseName, status: 'observed', trace: [projected, shared, retained, cleared], states: {} };
    }

    if (caseName === 'r7-sprite-cleanup') {
        const owner = new cc.Node('Sprite view owner');
        const sprite = owner.addComponent(cc.Sprite);
        const center = sprite.fillCenter;
        sprite.fillCenter = new cc.Vec2(0.25, 0.75);
        const materials = sprite.sharedMaterials;
        sprite.setSharedMaterial(new cc.Material(), 0);
        const copy = cc.instantiate(owner);
        const copiedCenter = copy.getComponent(cc.Sprite).fillCenter;
        const cloned = copiedCenter !== center && copiedCenter.x === 0.25 && copiedCenter.y === 0.75;
        const live = center === sprite.fillCenter && center.x === 0.25 && center.y === 0.75;
        sprite.destroy();
        cc.CCObject._deferredDestroy();
        center.x = 0.5;
        const detached = !cc.isValid(sprite) && center.x === 0.5 && center.y === 0.75;
        const released = materials.length === 0;
        if (!cloned || !live || !detached || !released) {
            throw new Error(JSON.stringify({ cloned, live, detached, released }));
        }
        return { case: caseName, status: 'observed', trace: [cloned, live, detached, released], states: {} };
    }

    if (caseName === 'r7-renderer-color-view') {
        const traces = [cc.UIRenderer, cc.Sprite, cc.Label, cc.Graphics].map(Type => {
            const owner = new cc.Node('Color owner');
            const renderer = owner.addComponent(Type);
            const view = renderer.color;
            renderer.color = new cc.Color(11, 22, 33, 44);
            const identity = renderer.color === view;
            view.r = 77;
            view._data.set([81, 82], 1);
            const channels = [view.r, view.g, view.b, view.a];
            const native = renderer._native.getColorBits() === (77 | (81 << 8) | (82 << 16) | (44 << 24));
            const materials = Type === cc.UIRenderer ? renderer.sharedMaterials : [];
            if (Type === cc.UIRenderer) renderer.setSharedMaterial(new cc.Material(), 0);
            renderer.destroy();
            cc.CCObject._deferredDestroy();
            view.r = 19;
            const detached = !cc.isValid(renderer) && view.r === 19 && view.g === 81;
            const released = materials.length === 0;
            if (!identity || JSON.stringify(channels) !== '[77,81,82,44]' || !native || !detached || !released) {
                throw new Error(JSON.stringify({ type: Type.name, identity, channels, native, detached, released }));
            }
            return [Type.name, identity, channels, native, detached, released];
        });
        return { case: caseName, status: 'observed', trace: traces, states: {} };
    }

    if (caseName === 'r7-native-touch-values') {
        const { Touch, Vec2, v2 } = cc;
        const touch = new Touch(2, 3, 4);
        const point = touch._point;
        const initial = point instanceof Vec2 && point === touch._point && touch.getLocation().strictEquals(v2(2, 3));
        touch.setPoint(5, 7);
        const out = v2();
        const clone = touch.clone();
        const coordinates = touch.getLocation(out) === out && out.strictEquals(v2(5, 7))
            && clone instanceof Touch && clone.getID() === 4 && clone.getStartLocation().strictEquals(v2(2, 3));
        const unchanged = clone !== touch && clone._point !== touch._point;
        const set = Vec2.prototype.set;
        let calls = 0;
        try {
            Vec2.prototype.set = function (...args) { calls += 1; return set.apply(this, args); };
            touch.getLocation(out);
        } finally {
            Vec2.prototype.set = set;
        }
        const identity = v2().constructor === Vec2 && cc.js.getClassByName('cc.Vec2') === Vec2;
        if (!initial || !coordinates || !unchanged || calls !== 1 || !identity) {
            throw new Error(JSON.stringify({ initial, coordinates, unchanged, calls, identity }));
        }
        return { case: caseName, status: 'observed', trace: [initial, coordinates, unchanged, calls, identity], states: {} };
    }

    if (caseName === 'r7-public-diagnostics') {
        const { DebugMode, Sprite, Graphics } = cc;
        const { _resetDebugSetting } = cc.cclegacy.debug;
        const warn = console.warn;
        const warnings = [];
        const node = new Node('diagnostic target');
        const sprite = node.addComponent(Sprite);
        const graphics = node.addComponent(Graphics);
        try {
            console.warn = (...args) => warnings.push(args);
            _resetDebugSetting(DebugMode.WARN);
            sprite.changeSpriteFrameFromAtlas('missing');
            graphics.activeSubModel(0);
        } finally {
            console.warn = warn;
            _resetDebugSetting(DebugMode.INFO);
        }
        const formatted = warnings.length === 2 && warnings[0][0] === cc.getError(16377).replace(/^Error /, 'Warning ')
            && warnings[1][0] === cc.getError(4500, node.name).replace(/^Error /, 'Warning ');
        if (!formatted) throw new Error(JSON.stringify(warnings));
        return { case: caseName, status: 'observed', trace: [formatted], states: { warnings: warnings.length } };
    }

    if (caseName === 'r7-native-control-events') {
        const { EventHandler, Toggle } = cc;
        const scene = new Scene('Native control events');
        const node = new Node('Toggle');
        scene.addChild(node);
        const toggle = node.addComponent(Toggle);
        director.runSceneImmediate(scene);
        const handler = cc.deserialize({ __type__: 'cc.ClickEvent', _componentId: cc.js.getClassId(Toggle), handler: 'record', customEventData: 'data' });
        handler.target = node;
        const received = [];
        toggle.record = function (...values) { received.push([this === toggle, ...values]); };
        toggle.checkEvents.push(handler);
        const initial = toggle.isChecked;
        toggle.isChecked = !initial;
        const nativeOnly = toggle.isChecked !== initial && received.length === 0;
        EventHandler.emitEvents(toggle.checkEvents, 'explicit');
        const explicit = JSON.stringify(received) === '[[true,"explicit","data"]]';
        if (!nativeOnly || !explicit || handler.constructor !== EventHandler || EventHandler !== cc.Component.EventHandler) {
            throw new Error(JSON.stringify({ nativeOnly, explicit, received }));
        }
        return { case: caseName, status: 'observed', trace: [nativeOnly, explicit], states: {} };
    }

    if (caseName === 'r7-native-control-views') {
        const parent = new Node('Toggle group');
        const container = parent.addComponent(cc.ToggleContainer);
        const child = new Node('Toggle');
        parent.addChild(child);
        const toggle = child.addComponent(cc.Toggle);
        const buttonOwner = new Node('Button');
        const button = buttonOwner.addComponent(cc.Button);
        const view = button.normalColor;
        button.normalColor = new cc.Color(17, 23, 37, 255);
        view.g = 42;
        const copy = cc.instantiate(buttonOwner).getComponent(cc.Button);
        const cloned = button.normalColor === view && button._normalColor === view && copy.normalColor.equals(view);
        toggle.normalColor = new cc.Color(39, 72, 18, 255);
        const inherited = toggle.normalColor.r === 39 && button.normalColor.r === 17
            && toggle.clickEvents.length === 0 && toggle.checkEvents.length === 0;
        toggle.setIsCheckedWithoutNotify(true);
        const entries = container.toggleItems;
        const sameToggle = entries.length === 1 && entries[0] === toggle
            && container.activeToggles()[0] === toggle;
        const calls = [];
        const listener = (value) => calls.push(value);
        button.on(cc.Button.EventType.CLICK, listener);
        buttonOwner.emit(cc.Button.EventType.CLICK, 71);
        button.off(cc.Button.EventType.CLICK, listener);
        buttonOwner.emit(cc.Button.EventType.CLICK, 99);
        if (!cloned || !inherited || !sameToggle || JSON.stringify(calls) !== '[71]') {
            throw new Error(JSON.stringify({ cloned, inherited, sameToggle, calls }));
        }
        return { case: caseName, status: 'observed', trace: [cloned, inherited, sameToggle, calls], states: {} };
    }

    if (caseName === 'r7-native-widget-api') {
        const scene = new Scene('Native Widget API');
        const parent = new Node('Parent');
        const child = new Node('Child');
        scene.addChild(parent);
        parent.addChild(child);
        parent.addComponent(UITransform).setContentSize(200, 100);
        child.addComponent(UITransform).setContentSize(20, 10);
        const widget = child.addComponent(cc.Widget);
        widget.target = parent;
        widget.isAlignLeft = true;
        widget.left = 12;
        director.runSceneImmediate(scene);
        widget.updateAlignment();
        const initial = child.position.x;
        widget.left = 24;
        widget.setDirty();
        widget.updateAlignment();
        const updated = child.position.x;
        if (widget.target !== parent || !widget.isAlignLeft || widget.left !== 24 || initial !== -78 || updated !== -66) {
            throw new Error(JSON.stringify({ initial, updated, left: widget.left, isAlignLeft: widget.isAlignLeft }));
        }
        return { case: caseName, status: 'observed', trace: [initial, updated], states: {} };
    }

    if (caseName === 'r7-native-canvas-view') {
        const { Camera, Canvas, ResolutionPolicy, screen, view } = cc;
        const scene = new Scene('Canvas view metrics');
        const canvasNode = new Node('Canvas');
        const cameraNode = new Node('Camera');
        scene.addChild(canvasNode);
        scene.addChild(cameraNode);
        const canvas = canvasNode.addComponent(Canvas);
        const camera = cameraNode.addComponent(Camera);
        camera.projection = Camera.ProjectionType.ORTHO;
        canvas.cameraComponent = camera;
        canvas.alignCanvasWithScreen = true;
        view.setDesignResolutionSize(640, 480, ResolutionPolicy.SHOW_ALL);
        director.runSceneImmediate(scene);
        const heightMatches = () => Math.abs(camera.orthoHeight - screen.windowSize.height / view.getScaleY() / 2) < 0.001;
        const initial = canvas.enabledInHierarchy && heightMatches();
        canvas.enabled = false;
        view.setDesignResolutionSize(320, 240, ResolutionPolicy.SHOW_ALL);
        canvas.enabled = true;
        const reenabled = canvas.enabledInHierarchy && heightMatches();
        const callbacks = ['_syncCanvasView', '_onResizeCamera', '_viewListening'].filter(name => name in canvas);
        if (!initial || !reenabled || callbacks.length) {
            throw new Error(JSON.stringify({ initial, reenabled, callbacks, enabled: canvas.enabledInHierarchy,
                attachedCamera: canvas.cameraComponent === camera, aligned: canvas.alignCanvasWithScreen, cameraHeight: camera.orthoHeight,
                scale: view.getScaleY(), screenHeight: screen.windowSize.height, nativeView: typeof jsb.View }));
        }
        return { case: caseName, status: 'observed', trace: [initial, reenabled], states: {} };
    }

    if (caseName === 'r7-vec3-values') {
        const { Vec3, js, v3 } = cc;
        const first = v3(1, 2, 3);
        const second = new Vec3(3, 4, 5);
        const result = Vec3.lerp(new Vec3(), first, second, 0.5);
        const normal = Vec3.cross(new Vec3(), Vec3.UNIT_X, Vec3.UNIT_Y);
        if (first.constructor !== Vec3 || js.getClassByName('cc.Vec3') !== Vec3 || !first.clone().equals(first) ||
            !result.strictEquals(v3(2, 3, 4)) || !normal.strictEquals(Vec3.UNIT_Z) || Vec3.squaredDistance(first, second) !== 12) {
            throw new Error('Public Vec3 factories, arithmetic or registration changed');
        }
        const node = new Node('Vec3 transform');
        node.setPosition(result);
        if (!node.position.equals(result)) throw new Error('Native Node did not preserve the Vec3 transform');
        return { case: caseName, status: 'observed', trace: [node.position.x, node.position.y, node.position.z], states: {} };
    }

    if (caseName === 'r7-rect-color-values') {
        const { Camera, Color, Rect, Sprite, color, rect, js } = cc;
        const tint = color(23, 43, 73, 127);
        const bounds = rect(0.1, 0.2, 0.5, 0.75);
        if (tint.constructor !== Color || bounds.constructor !== Rect || js.getClassByName('cc.Color') !== Color ||
            js.getClassByName('cc.Rect') !== Rect || !tint.clone().equals(tint) || !bounds.clone().equals(bounds)) {
            throw new Error('Color or Rect class identity and value factories are inconsistent');
        }
        const sprite = new Node('Sprite tint').addComponent(Sprite);
        sprite.color = tint;
        const camera = new Node('Camera viewport').addComponent(Camera);
        camera.rect = bounds;
        if (!sprite.color.equals(tint) || !camera.rect.equals(bounds)) {
            throw new Error('Native component did not preserve its value properties');
        }
        return { case: caseName, status: 'observed', trace: [Color.toUint32(sprite.color), camera.rect.width], states: {} };
    }

    if (caseName === 'r7-director-bootstrap') {
        const native = jsb.Director.getInstance();
        if (cc.Director.instance !== director || !(director instanceof cc.Director) || !director.getScheduler()) {
            throw new Error('Director singleton or scheduler is unavailable');
        }
        const first = new Scene('First Native scene');
        const second = new Scene('Second Native scene');
        const node = new Node('Built-in component');
        const transform = node.addComponent(UITransform);
        second.addChild(node);
        director.runSceneImmediate(first);
        const trace = [];
        director.runSceneImmediate(second, () => trace.push('before'), (error, scene) => {
            if (error || scene !== second) throw new Error('Scene launch callback received the wrong scene');
            trace.push('launched');
        });
        if (native.getScene() !== second || director.getScene() !== second || !transform.enabledInHierarchy ||
            JSON.stringify(trace) !== '["before","launched"]') {
            throw new Error('Director did not commit and activate the prepared scene in order');
        }
        const frame = native.getTotalFrames();
        director.tick(1 / 60);
        if (native.getTotalFrames() !== frame + 1 || director.getTotalFrames() !== native.getTotalFrames()) {
            throw new Error('Director did not advance the Native frame');
        }
        return { case: caseName, status: 'observed', trace, states: { nativeScene: true, nativeFrame: true } };
    }
    if (caseName === 'r7-native-transform-hit') {
        const { Camera, Vec2, Vec3 } = cc;
        const scene = new Scene('Native hit test');
        const target = new Node('target');
        const cameraNode = new Node('camera');
        cameraNode.setPosition(0, 0, 1000);
        scene.addChild(cameraNode);
        scene.addChild(target);
        const camera = cameraNode.addComponent(Camera);
        camera.projection = Camera.ProjectionType.ORTHO;
        camera.orthoHeight = 100;
        camera.priority = 17;
        camera.visibility = target.layer;
        const transform = target.addComponent(UITransform);
        transform.setContentSize(80, 60);
        director.runSceneImmediate(scene);
        const windowId = camera.camera.systemWindowId;
        const screen = camera.worldToScreen(new Vec3(0, 0, 0));
        const inside = new Vec2(screen.x, screen.y);
        const outsideScreen = camera.worldToScreen(new Vec3(100, 100, 0));
        const outside = new Vec2(outsideScreen.x, outsideScreen.y);
        const world = new Vec2(5, 7);
        const hit = transform.hitTest(inside, windowId);
        const writeback = transform.hitTest(inside, windowId, world) && Math.abs(world.x) < 0.001 && Math.abs(world.y) < 0.001;
        world.set(5, 7);
        const miss = !transform.hitTest(outside, windowId, world) && world.x === 5 && world.y === 7;
        if (!hit || !writeback || !miss || transform.cameraPriority !== 17 || transform.hitTest.length !== 1) {
            throw new Error(JSON.stringify({ hit, writeback, miss, priority: transform.cameraPriority, arity: transform.hitTest.length }));
        }
        return { case: caseName, status: 'observed', trace: [hit, writeback, miss, transform.cameraPriority], states: {} };
    }
    if (caseName === 'r7-native-destruction-retry') {
        const { CCObject, Sprite, isValid } = cc;
        const scene = new Scene('Native destruction retry');
        const node = new Node('queued Sprite');
        scene.addChild(node);
        const sprite = node.addComponent(Sprite);
        director.runSceneImmediate(scene);
        const failure = new Error('Intentional pre-destroy failure');
        const original = sprite._onPreDestroy;
        let calls = 0;
        sprite._onPreDestroy = function () {
            calls += 1;
            if (calls === 1) throw failure;
            original.call(this);
        };
        sprite.destroy();
        let error;
        try {
            CCObject._deferredDestroy();
        } catch (caught) {
            error = caught;
        }
        const pending = error === failure && isValid(sprite) && node.getComponent(Sprite) === sprite;
        CCObject._deferredDestroy();
        const committed = calls === 2 && !isValid(sprite) && node.getComponent(Sprite) === null;
        if (!pending || !committed) throw new Error('Native destruction did not preserve the failing request and retry');
        return { case: caseName, status: 'observed', trace: [pending, committed], states: { calls } };
    }
    if (caseName === 'r7-native-activation-timers') {
        const scene = new Scene('Native activation timers');
        const node = new Node('timer target');
        scene.addChild(node);
        const sprite = node.addComponent(cc.Sprite);
        director.runSceneImmediate(scene);
        const scheduler = director.getScheduler();
        const callback = () => { throw new Error('Long-delay timer should not fire'); };
        sprite.schedule(callback, 1000);
        sprite.enabled = false;
        const disabled = scheduler.isTargetPaused(sprite);
        sprite.enabled = true;
        const enabled = !scheduler.isTargetPaused(sprite);
        node.active = false;
        const inactive = scheduler.isTargetPaused(sprite);
        node.active = true;
        const reactivated = !scheduler.isTargetPaused(sprite) && scheduler.isScheduled(callback, sprite);
        sprite.unscheduleAllCallbacks();
        if (!disabled || !enabled || !inactive || !reactivated) throw new Error('Native activation did not update the timer target');
        return { case: caseName, status: 'observed', trace: [disabled, enabled, inactive, reactivated], states: {} };
    }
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
