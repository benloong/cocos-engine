function installNativeSystems(cc, expectedNative) {
    const { director, System } = cc;
    const native = typeof jsb.Director?.prototype.registerSystem === 'function';
    if (native !== expectedNative) throw Error('Wrong system configuration');
    if (native && Object.hasOwn(jsb.Director, '_installSystems')) throw Error('removed System installer is still exported');
    const check = (ok, why) => { if (!ok) throw Error(why); };
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load;
        director.runSceneImmediate(new cc.Scene('NativeSystems'), unloaded, launched);
        run().catch(error => console.error('NATIVE_SYSTEMS_FAILED ' + error.stack)).finally(() => cc.game.end());
        return true;
    };
    async function run() {
        if (native) {
            const nativeDirector = jsb.Director.getInstance();
            check(!('_registerSystems' in jsb.Director) && ['_addSystem', '_unregisterSystem', '_getSystems']
                .every(name => !(name in nativeDirector)), 'retired Director System bindings remain visible');
            const probe = new System();
            nativeDirector.registerSystem('binding-probe', probe, 0);
            check(nativeDirector.getSystem('binding-probe') === probe && director.getSystem('binding-probe') === probe,
                'public System lookup retains the registered receiver');
            nativeDirector.unregisterSystem(probe);
            check(!director.getSystem('binding-probe'), 'public System removal updates lookup');
        }
        const previous = director._systems.slice();
        for (const system of previous) director.unregisterSystem(system);
        const dt = 1 / 61;
        const trace = [];
        const phase = (post = false) => {
            if (native) check(runNativeSystems(post, dt), 'native phase failed');
            else for (let i = 0; i < director._systems.length; ++i) director._systems[i][post ? 'postUpdate' : 'update'](dt);
        };
        const sample = () => {
            beginComponentPerf(true);
            phase(); phase(true);
            return endComponentPerf().split(',').map(Number)[5];
        };
        class TestSystem extends System {
            constructor(name) { super(); this.name = name; }
            update(value) { check(this.name && value === dt && arguments.length === 1, 'system receiver/dt/arity'); trace.push(this.name); }
            postUpdate(value) { check(value === dt, 'post dt'); trace.push(this.name + '-post'); }
        }
        const empty = new System();
        director.registerSystem('empty', empty, 0);
        const noops = sample();
        if (native) check(noops === 0, 'base System entered JS ' + noops);
        const a = new TestSystem('a'), b = new TestSystem('b'), c = new TestSystem('c');
        director.registerSystem('a', a, 10.5);
        director.registerSystem('b', b, 10.5);
        director.registerSystem('c', c, -3);
        const subscribed = sample();
        check(trace.join() === 'a,b,c,a-post,b-post,c-post', 'priority/equal priority order ' + trace);
        // The native invocation helper adds an API entry per selected method.
        if (native) check(subscribed === 6 || subscribed === 12, 'extra system bridge entry ' + subscribed);
        const order = trace.slice(); trace.length = 0;
        a.update = function (value) { check(this === a && value === dt, 'assigned method receiver'); trace.push('assigned'); };
        phase(); check(trace.join() === 'assigned,b,c', 'runtime method assignment'); trace.length = 0;
        delete a.update;
        const oldUpdate = TestSystem.prototype.update;
        TestSystem.prototype.update = function () { trace.push(this.name + '-prototype'); };
        phase(); check(trace.join() === 'a-prototype,b-prototype,c-prototype', 'prototype method change'); trace.length = 0;
        TestSystem.prototype.update = oldUpdate;
        Object.defineProperty(a, 'update', { configurable: true, get() { trace.push('getter'); return oldUpdate; } });
        phase(); check(trace.join() === 'getter,a,b,c', 'method getter'); trace.length = 0;
        delete a.update;
        director.unregisterSystem(a); director.unregisterSystem(b); director.unregisterSystem(c);
        const removed = sample();
        if (native) check(removed === 0, 'removed systems entered JS');
        director.registerSystem('duplicate', a, 0); director.registerSystem('duplicate', a, 0);
        phase(); check(trace.join() === 'a,a', 'duplicate registration'); trace.length = 0;
        director.unregisterSystem(a); phase(); check(trace.join() === 'a', 'remove first duplicate'); trace.length = 0;
        director.unregisterSystem(a);
        // Live numeric-index iteration: self-removal fast-moves the last equal
        // priority slot into the current index, which this phase then skips.
        a.update = function () { trace.push('remove-a'); director.unregisterSystem(a); };
        director.registerSystem('a', a, 0); director.registerSystem('b', b, 0); director.registerSystem('c', c, 0);
        phase(); check(trace.join() === 'remove-a,b', 'self-removal live iteration ' + trace); trace.length = 0;
        director.unregisterSystem(b); director.unregisterSystem(c);
        a.update = function () { trace.push('add-a'); director.registerSystem('b', b, -1); };
        director.registerSystem('a', a, 1);
        phase(); check(trace.join() === 'add-a,b', 'addition in current phase ' + trace); trace.length = 0;
        director.unregisterSystem(a); director.unregisterSystem(b);

        const failure = Error('system update failure');
        a.update = function () { throw failure; };
        director.registerSystem('a', a, 1);
        const catchTickFailure = () => {
            if (native) console.log('NATIVE_SYSTEMS_EXPECTED_TICK_FAILURE_BEGIN');
            try {
                director.tick(dt);
            } catch (error) {
                return error;
            } finally {
                if (native) console.log('NATIVE_SYSTEMS_EXPECTED_TICK_FAILURE_END');
            }
        };
        check(catchTickFailure() === failure, 'system exception identity');
        const getterFailure = Error('system method getter failure');
        Object.defineProperty(a, 'update', { configurable: true, get() { throw getterFailure; } });
        check(catchTickFailure() === getterFailure, 'getter exception identity');
        delete a.update;
        director.pause(); director.tick(dt); director.resume();
        check(trace.length === 0, 'paused systems ran');
        director.unregisterSystem(a); director.unregisterSystem(empty);

        const weak = (() => {
            const system = new System();
            director.registerSystem('collectible', system, 0);
            return new WeakRef(system);
        })();
        const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
        for (let i = 0; i < 3; ++i) { await nextFrame(); jsb.garbageCollect(); }
        check(weak.deref() === director.getSystem('collectible'), 'registered system lost its script receiver');
        director.unregisterSystem(weak.deref());
        for (let i = 0; i < 5; ++i) { await nextFrame(); jsb.garbageCollect(); }
        check(!weak.deref(), 'unregistered system remained rooted');
        for (const system of previous) director.registerSystem(system.id, system, system.priority);
        console.log('NATIVE_SYSTEMS ' + JSON.stringify({ native, entries: { noops, subscribed, removed }, order,
            assignment: true, prototype: true, getter: true, duplicate: true, liveRemoval: true, liveAddition: true,
            exception: true, getterException: true, paused: true, gc: true }));
    }
}
