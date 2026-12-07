// The runner exposes the existing singleton in its staged test bundle only.
function installFrameMaintenanceFixture(cc, native, profile) {
    const manager = globalThis.__frameMaintenanceTestManager;
    const protocol = globalThis.__frameMaintenanceTestProtocol;
    delete globalThis.__frameMaintenanceTestManager;
    delete globalThis.__frameMaintenanceTestProtocol;
    const check = (condition, message) => { if (!condition) throw Error(message); };
    const nativeMaintenance = typeof jsb.Director._registerFrameMaintenance === 'function'
        || typeof jsb.Director._installFrameMaintenance === 'function';
    check(manager && native === nativeMaintenance, 'maintenance configuration');
    const { Pool, RecyclePool, CachedArray, director, DirectorEvent: E } = cc;
    const previousLoad = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = previousLoad;
        director.runSceneImmediate(new cc.Scene('Frame maintenance'), unloaded, launched);
        setTimeout(run, 250);
        return true;
    };
    async function run() {
        const saved = { pools: manager._pools, elapsed: manager._lastShrinkPassed, interval: manager.shrinkTimeSpan,
            update: manager.update, shrink: manager.tryShrink, paused: director.isPaused() };
        const counts = {}, trace = [], cases = {};
        const root = director.root;
        const directBatcher = typeof root._getNativeBatcher2D === 'function';
        const marker = jsb.fileUtils.getWritablePath() + 'maintenance-restarted';
        const restarted = jsb.fileUtils.isFileExist(marker);
        const reset = () => { manager._pools = []; manager._lastShrinkPassed = 0; manager.shrinkTimeSpan = 5; };
        const sample = (name, dt) => {
            if (native) {
                beginComponentPerf(true);
                const ok = runNativeFrameMaintenance(dt);
                counts[name] = Number(endComponentPerf().split(',')[5]);
                check(ok, 'native maintenance failed: ' + name);
            } else manager.update(dt);
        };
        try {
            if (profile) {
                const selected = profile === '--registered' ? '_registerFrameMaintenance' : '_installFrameMaintenance';
                check(protocol === selected, 'expected maintenance bootstrap');
                const isNative = method => Function.prototype.toString.call(method).includes('[native code]');
                const operations = ['alloc', 'free', 'freeArray', 'tryShrink', 'destroy'];
                const methods = operations.filter(name => isNative(Pool.prototype[name]));
                const managerMethods = ['addContainer', 'removeContainer', 'update', 'tryShrink'].filter(name => isNative(manager[name]));
                if (profile === '--registered') {
                    check(methods.length === operations.length && managerMethods.length === 4, 'missing explicit Native methods');
                    check(Pool.prototype.constructor === Pool && isNative(Pool), 'registered Pool constructor identity');
                    reset();
                    const destroyed = [];
                    let serial = 0;
                    class DerivedPool extends Pool {}
                    const derived = new DerivedPool(() => ++serial, 2, item => destroyed.push(item), 3);
                    check(derived instanceof Pool && derived._shrinkThreshold === 3 && derived.alloc() === 2,
                        'registered Pool construction, threshold and allocation');
                    derived.freeArray([3, 4]);
                    derived.destroy();
                    check(destroyed.join() === '1,3,4' && derived._poolHandle === -1, 'registered destructor and removal order');
                }
                cases.registration = { protocol, methods, managerMethods };
            }
            if (directBatcher) {
                const value = root.batcher2D;
                check(value instanceof n2d.Batcher2d && value === root.getBatcher2D()
                    && value.nativeObj === value && value._nativeObj === value, 'native batcher identity');
                check(value.device === root.device && value.getFirstRenderCamera(director.getScene()) === null, 'native batcher device/camera query');
                check(runNativeBatcher(0, director.getScene()) === false && runNativeBatcher(1), 'native batcher query/sort origin');
                for (const field of ['_drawBatchPool', '_batches', '_descriptorSetCache', '_emptyMaterial', '_bufferAccessors']) {
                    check(!(field in value), 'duplicate TS batcher state: ' + field);
                }
                const registered = manager._pools.length;
                root._createBatcher2D(); root._createBatcher2D();
                check(root.batcher2D === value && manager._pools.length === registered, 'native batcher created duplicate pools');
                check(saved.pools.every(pool => !pool._dtor), 'legacy renderer pool still registered');
            }
            reset();
            sample('emptyDue', 6);
            check(manager._lastShrinkPassed === 1, 'empty clock remainder');
            reset();
            const pool = new Pool(() => ({}), 4);
            for (let i = 0; i < 20; ++i) pool.free({});
            const recycled = new RecyclePool(() => ({}), 2); recycled.resize(32);
            const cached = new CachedArray(2); for (let i = 0; i < 32; ++i) cached.push({}); cached.clear();
            sample('boundary', 5);
            check(pool._nextAvail === 23 && recycled.data.length === 32 && cached.array.length === 32, 'strict boundary');
            sample('builtinsDue', 0.25);
            check(pool._nextAvail === 11 && recycled.data.length === 16 && cached.array.length === 16, 'native builtins shrink');
            sample('notDue', 0.25);
            check(manager._lastShrinkPassed === 0.5 && pool._nextAvail === 11, 'not-due clock');
            sample('largeDelta', 20);
            check(manager._lastShrinkPassed === 15.5 && pool._nextAvail === 5 && cached.array.length === 8, 'one pass for large delta');
            cases.builtins = { free: pool._nextAvail + 1, recycled: recycled.data.length, cached: cached.array.length };

            reset();
            const minimum = new RecyclePool(() => ({}), 128);
            sample('minimumCapacity', 6);
            check(minimum.data.length === 128, 'minimum capacity remains unchanged');
            if (native) check(counts.minimumCapacity === 0, 'unused minimum cache enters VM: ' + counts.minimumCapacity);

            reset();
            const observed = new RecyclePool(() => ({}), 128);
            const assignments = [];
            observed._data = new Proxy(observed.data, {
                set (target, name, value, receiver) {
                    if (name === 'length') assignments.push(value);
                    return Reflect.set(target, name, value, receiver);
                },
            });
            sample('minimumCapacityProxy', 6);
            check(assignments.join() === '128' && observed.data.length === 128, 'proxy observes the length assignment');
            cases.minimumCapacity = { capacity: minimum.data.length, proxyAssignments: assignments };

            reset();
            let serial = 0;
            function poolDestructor(item) { check(this === withDestructor, 'Pool destructor this'); trace.push('p' + item.id); }
            const withDestructor = new Pool(() => ({ id: serial++ }), 2, poolDestructor, 4);
            for (let i = 0; i < 7; ++i) withDestructor.free({ id: serial++ });
            sample('poolDestructor', 6);
            check(withDestructor._nextAvail === 4 && trace.join() === 'p5,p6,p7,p8', 'Pool threshold/rounding/destructor order');
            let recycle;
            function recycleDestructor(item) { check(this === recycle, 'Recycle destructor this'); trace.push('r' + item.id); }
            recycle = new RecyclePool(() => ({ id: serial++ }), 2, recycleDestructor); recycle.resize(16);
            sample('recycleDestructor', 5);
            check(recycle.data.length === 8, 'Recycle shrink with destructor');
            cases.destructors = trace.slice();

            reset();
            let mutablePool, mutableRecycle;
            const mutation = [];
            mutablePool = new Pool(() => ({}), 2, function mutablePoolDestructor() {
                mutation.push('pool'); mutablePool._nextAvail = 5;
            });
            for (let i = 0; i < 6; ++i) mutablePool.free({});
            mutableRecycle = new RecyclePool(() => ({}), 2, function mutableRecycleDestructor() {
                mutation.push('recycle'); mutableRecycle.data.length = 9;
            });
            mutableRecycle.resize(16);
            sample('destructorMutation', 6);
            check(mutation.join() === 'pool,pool,recycle' && mutablePool._nextAvail === 1 && mutableRecycle.data.length === 8, 'live destructor loop endpoint');
            cases.destructorMutation = mutation;

            reset();
            let first, moved;
            first = { _poolHandle: -1, tryShrink: function firstShrink() {
                trace.push('first'); manager.removeContainer(first);
                manager.addContainer({ _poolHandle: -1, tryShrink: function appendedShrink() { trace.push('appended'); } });
            } };
            moved = { _poolHandle: -1, tryShrink() { trace.push('moved'); } };
            manager.addContainer(first); manager.addContainer(moved);
            sample('customMutation', 6);
            check(trace.slice(-2).join() === 'first,appended' && moved._poolHandle === 0 && first._poolHandle === -1, 'dynamic manager traversal');
            cases.mutation = trace.slice(-2);

            reset();
            const expected = new Error('intentional maintenance callback exception');
            manager.addContainer({ _poolHandle: -1, tryShrink: function throwingShrink() { throw expected; } });
            let caught;
            try { manager.update(6); } catch (error) { caught = error; }
            check(caught === expected && manager._lastShrinkPassed === 6, 'maintenance exception identity and remainder');
            cases.exception = true;

            reset();
            let overrideCalls = 0;
            manager.update = function customManagerUpdate(dt) { check(this === manager && dt === 0.75, 'update override receiver/argument'); ++overrideCalls; saved.update.call(manager, dt); };
            sample('updateOverride', 0.75);
            check(manager._lastShrinkPassed === 0.75, 'override could not call captured native update');
            manager.update = saved.update;
            manager.tryShrink = function customManagerShrink() { check(this === manager && arguments.length === 0, 'shrink override receiver'); ++overrideCalls; saved.shrink.call(manager); };
            sample('shrinkOverride', 6);
            check(overrideCalls === 2 && manager._lastShrinkPassed === 1.75, 'manager overrides');
            manager.tryShrink = saved.shrink;
            cases.overrides = true;

            reset();
            let getterCalls = 0;
            Object.defineProperty(manager, 'update', { configurable: true, get: function managerUpdateGetter() { ++getterCalls; return saved.update; } });
            sample('updateGetter', 0.125);
            check(getterCalls === 1 && manager._lastShrinkPassed === 0.125, 'dynamic update getter');
            Object.defineProperty(manager, 'update', { configurable: true, writable: true, enumerable: true, value: saved.update });
            cases.getter = true;

            reset();
            let nested = false;
            manager.addContainer({ _poolHandle: -1, tryShrink: function reentrantShrink() {
                if (!nested) { nested = true; manager.update(1); manager.shrinkTimeSpan = 2; }
            } });
            sample('reentry', 6);
            check(manager._lastShrinkPassed === 0 && manager.shrinkTimeSpan === 2, 'reentrant clock subtraction');
            cases.reentry = true;

            reset();
            const order = [];
            director.once(E.AFTER_DRAW, () => order.push('draw'));
            manager.update = function orderedMaintenance(dt) { order.push('cleanup'); saved.update.call(manager, dt); };
            director.pause();
            await new Promise(resolve => director.once(E.END_FRAME, () => { order.push('end'); resolve(); }));
            manager.update = saved.update;
            if (!saved.paused) director.resume();
            check(order.join() === 'draw,cleanup,end', 'paused frame maintenance order: ' + order);
            cases.frameOrder = order;

            reset();
            const gcCache = new CachedArray(1);
            gcCache.array.length = 16;
            const weak = (() => { const tail = {}; gcCache.array[15] = tail; return new WeakRef(tail); })();
            sample('gcShrink', 6);
            for (let i = 0; i < 3; ++i) {
                await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect();
            }
            check(!weak.deref(), 'shrink retained truncated element');
            cases.gc = true;
            if (native) {
                // V8 may report native Array.length work as an API entry.
                // The runner separately requires zero actual JS execution for
                // builtinsDue/largeDelta with precise coverage.
                for (const name of ['emptyDue', 'boundary', 'notDue']) check(counts[name] === 0, 'extra maintenance JS bridge: ' + name + ':' + counts[name]);
                // Native scope functions add API entries when an override
                // explicitly calls the saved implementation. The runner checks
                // actual override execution once, independently of these counts.
                check(counts.updateOverride > 0 && counts.shrinkOverride > 0, 'missing override API entries: ' + JSON.stringify(counts));
            }
            const registered = saved.pools.map(pool => ({ type: pool.constructor.name, destructor: typeof pool._dtor === 'function',
                finalizer: typeof pool._dtor === 'function' ? String(pool._dtor) : null }));
            console.log('FRAME_MAINTENANCE ' + JSON.stringify({ native, directBatcher, cases, counts, registered }));
        } catch (error) { console.error('FRAME_MAINTENANCE_FAILED ' + error.stack); cc.game.end(); return; }
        finally {
            manager._pools = saved.pools; manager._lastShrinkPassed = saved.elapsed; manager.shrinkTimeSpan = saved.interval;
            Object.defineProperty(manager, 'update', { configurable: true, writable: true, enumerable: true, value: saved.update });
            manager.tryShrink = saved.shrink;
            if (saved.paused) director.pause(); else director.resume();
        }
        if (native && !restarted) {
            jsb.fileUtils.writeStringToFile('1', marker);
            director.once(E.END_FRAME, () => __restartVM());
        } else {
            if (directBatcher) {
                director.stopAnimation();
                const retained = root.batcher2D;
                console.log('NATIVE_BATCHER_TEARDOWN begin');
                check(runNativeBatcher(2), 'native root release origin');
                console.log('NATIVE_BATCHER_TEARDOWN released');
                check(root.batcher2D === null && root.getBatcher2D() === null && retained.nativeObj === null
                    && retained._nativeObj === null && retained.device === null, 'batcher wrapper survived native storage release');
                retained.sortScreens(); retained.update(); retained.uploadBuffers(); retained.reset();
                console.log('NATIVE_BATCHER_TEARDOWN queried');
                check(retained.getFirstRenderCamera(null) === null, 'destroyed batcher camera query');
                jsb.garbageCollect();
                console.log('NATIVE_BATCHER_LIFETIME ' + JSON.stringify({ invalidated: true, retainedWrapper: true, repeatedAccess: true, gc: true }));
            }
            cc.game.end();
        }
    }
}
