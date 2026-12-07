function installRootPoolGCFixture(cc, mode) {
    const manager = globalThis.__rootPoolGCManager;
    delete globalThis.__rootPoolGCManager;
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load;
        director.runSceneImmediate(new cc.Scene('Root pool GC'), unloaded, launched);
        setTimeout(() => run().catch(fail), 250);
        return true;
    };
    function fail(error) { console.error('ROOT_POOL_GC_FAILED ' + error.stack); cc.game.end(); }
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const saved = { pools: manager._pools, elapsed: manager._lastShrinkPassed, interval: manager.shrinkTimeSpan };
        const native = Function.prototype.toString.call(director.root.createModel).includes('[native code]') ||
            (typeof director.root._checkoutModel === 'function' && !Object.hasOwn(director.root, '_modelPools'));
        check(native, 'native factory required');
        let weak, view;
        const trace = [], pools = [];
        const makePool = tag => {
            const pool = new cc.Pool(() => ({}), 2, function gcPoolDestructor(item) { trace.push(tag + item.id); });
            for (let i = 0; i < 6; ++i) pool.free({ id: i });
            pools.push(pool); return pool;
        };
        try {
            manager._pools = []; manager._lastShrinkPassed = 0; manager.shrinkTimeSpan = 1000;
            {
                let root = new cc.Root(director.root.device);
                // Data-pool service containers are outside this ordering test.
                manager._pools = [];
                makePool('A');
                const models = [];
                for (let i = 0; i < 11; ++i) models.push(root.createModel(jsb.Model));
                for (const model of models) root.destroyModel(model);
                weak = new WeakRef(root);
                check(manager._pools.length === 2, 'one native registration after A');
                view = manager._pools[1];
                if (mode === 'ON') {
                    const raw = Symbol('private pool callback'); let caught;
                    models[1].destroy = function privatePoolFailure() { throw raw; };
                    try { view.tryShrink(); } catch (error) { caught = error; }
                    check(caught === raw, 'private native view propagates raw callback exception');
                    delete models[1].destroy;
                    check(view.tryShrink() === undefined, 'private native view can be called directly');
                }
                makePool('B'); root = null;
            }
            for (let i = 0; i < 8; ++i) {
                await new Promise(resolve => director.once(E.END_FRAME, resolve));
                jsb.garbageCollect();
            }
            check(weak.deref() === undefined, 'unowned Root collected');
            const afterGC = manager._pools.length;
            makePool('C');
            const handles = pools.map(pool => pool._poolHandle);
            check(afterGC === 2 && handles.every((handle, index) => handle === index),
                'GC removal precedes the new registration ' + JSON.stringify({ afterGC, handles, retiredHandle: view._poolHandle }));
            manager.shrinkTimeSpan = 5;
            check(runNativeFrameMaintenance(6), 'cleanup boundary');
            const afterMaintenance = manager._pools.length;
            check(afterMaintenance === 3 && view._poolHandle === -1, 'retired maintenance view removed');
            if (mode === 'ON') check(view.tryShrink() === undefined, 'retained retired view is safe to call');
            check(JSON.stringify(trace) === JSON.stringify(['A2', 'A3', 'A4', 'A5', 'B2', 'B3', 'B4', 'B5', 'C2', 'C3', 'C4', 'C5']), 'maintenance preserves A/B/C order');
            console.log('ROOT_POOL_GC ' + JSON.stringify({ native, afterGC, afterMaintenance, handles, trace, collected: true, retired: view._poolHandle === -1 }));
        } finally {
            for (const pool of pools) pool.destroy();
            manager._pools = saved.pools; manager._lastShrinkPassed = saved.elapsed; manager.shrinkTimeSpan = saved.interval;
        }
        cc.game.end();
    }
}
