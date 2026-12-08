function installNativeScheduler(cc, expectedNative) {
    const { director, Scheduler, macro } = cc;
    const native = typeof jsb.Director?.prototype.setScheduler === 'function' && typeof jsb._Scheduler === 'function';
    if (native !== expectedNative) throw Error('Wrong scheduler configuration');
    const check = (ok, why) => { if (!ok) throw Error(why); };
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load;
        director.runSceneImmediate(new cc.Scene('NativeScheduler'), unloaded, launched);
        run().catch(error => console.error('NATIVE_SCHEDULER_FAILED ' + error.stack)).finally(() => cc.game.end());
        return true;
    };
    async function run() {
        if (native) check(isNativeSchedulerSystem(), 'Director array does not hold the native Scheduler object');
        const clock = director.getScheduler(), originalUpdate = clock.update;
        check(director.getSystem(Scheduler.ID) === clock, 'native Scheduler thin shell identity');
        if (native) {
            const nativeDirector = jsb.Director.getInstance();
            check(!('_registerScheduler' in jsb.Director) && !('_bindScheduler' in nativeDirector), 'retired Director Scheduler bindings remain visible');
            const replacement = new Scheduler();
            let updates = 0;
            const target = { id: 'director-replacement-probe', update() { ++updates; } };
            replacement.scheduleUpdate(target, 0, false);
            const ownershipNode = new cc.Node('Scheduler ownership probe');
            director.getScene().addChild(ownershipNode);
            const ownershipComponent = ownershipNode.addComponent(cc.UIOpacity);
            const idle = () => { throw Error('ownership probe timer fired'); };
            clock.schedule(idle, ownershipComponent, 1000);
            replacement.schedule(idle, ownershipComponent, 1000);
            const priorityProbe = new cc.System();
            let reentered = false;
            Object.defineProperty(priorityProbe, '_priority', {
                get() {
                    if (!reentered && director.getScheduler() === replacement) {
                        reentered = true;
                        ownershipComponent.enabled = false;
                        check(replacement.isTargetPaused(ownershipComponent) && !clock.isTargetPaused(ownershipComponent),
                            'Native Scheduler ownership is visible during System registration');
                        ownershipComponent.enabled = true;
                    }
                    return 0;
                },
                set() {},
            });
            director.registerSystem('scheduler-ownership-probe', priorityProbe, 0);
            try {
                nativeDirector.setScheduler(replacement);
                check(director.getScheduler() === replacement && nativeDirector.getScheduler() === replacement &&
                    director.getSystem(Scheduler.ID) === replacement && isNativeSchedulerSystem(), 'public Scheduler replacement identity');
                check(reentered, 'replacement did not exercise reentrant registration');
                director.tick(1 / 61);
                check(updates === 1, 'replacement Scheduler receives the Native Director stage');
            } finally {
                replacement.unscheduleUpdate(target);
                replacement.unscheduleAllForTarget(ownershipComponent);
                director.setScheduler(clock);
                clock.unscheduleAllForTarget(ownershipComponent);
                director.unregisterSystem(priorityProbe);
                ownershipNode.destroy();
                director.tick(0);
            }
            check(nativeDirector.getScheduler() === clock && director.getSystem(Scheduler.ID) === clock &&
                isNativeSchedulerSystem(), 'original Scheduler restored through the public API');
            check(!Object.hasOwn(jsb, '_installScheduler') && !Object.hasOwn(jsb._Scheduler.prototype, '_dispatch'), 'removed scheduler bindings remain public');
            const node = new cc.Node('Built-in component timer');
            director.getScene().addChild(node);
            const component = node.addComponent(cc.UIOpacity);
            component._id = 'restored-builtin-timer';
            const timer = () => { throw Error('unused timer fired'); };
            component.schedule(timer, 1000);
            check(clock.isScheduled(timer, component), 'scheduled built-in timer uses the restored component key');
            component.enabled = false;
            check(clock.isTargetPaused(component), 'built-in component timer did not pause');
            component.enabled = true;
            check(!clock.isTargetPaused(component), 'built-in component timer did not resume');
            node.destroy();
            director.tick(0);
            check(!clock.isScheduled(timer, component), 'built-in component destruction retained its timer');
        }
        let overridden = 0;
        clock.update = function (elapsed) { ++overridden; check(this === clock && elapsed === 1 / 61, 'native system override receiver/dt'); originalUpdate.call(this, elapsed); };
        director.tick(1 / 61);
        delete clock.update;
        check(overridden === 1 && clock.update === originalUpdate, 'native Scheduler method override');
        const trace = [];
        const target = { id: 'timer-target', name: 'target' };
        const record = name => function (elapsed) {
            check(this === target && arguments.length === 1, 'timer receiver/arity');
            trace.push([name, elapsed]);
        };
        const scheduler = new Scheduler();
        const sample = dt => {
            beginComponentPerf(true); scheduler.update(dt);
            return endComponentPerf().split(',').map(Number)[5];
        };
        const first = record('normal');
        scheduler.schedule(first, target, 0.25);
        const initialized = sample(1 / 61), waiting = sample(0.125), due = sample(0.3);
        check(trace.length === 1 && trace[0][1] === 0.425, 'first-tick warm-up and elapsed delivery ' + JSON.stringify(trace));
        sample(1); // At most one delivery, with full elapsed dt.
        check(trace.length === 2 && trace[1][1] === 1, 'timer catch-up changed');
        scheduler.schedule(first, target, 0.5, 0, 4, false); // Only interval changes on duplicate callback.
        scheduler.update(0.3); scheduler.update(0.3);
        check(trace.length === 3 && trace[2][1] === 0.6 && scheduler.isScheduled(first, target), 'duplicate interval retains repeat/delay');
        scheduler.pauseTarget(target); check(scheduler.isTargetPaused(target), 'pause query');
        const paused = sample(100); check(trace.length === 3, 'paused timer advanced');
        scheduler.resumeTargets([target]); scheduler.setTimeScale(2);
        check(scheduler.getTimeScale() === 2, 'time scale');
        scheduler.update(0.3); check(trace[3][1] === 0.6, 'scaled timer elapsed');
        scheduler.unschedule(first, target); check(!scheduler.isScheduled(first, target), 'unschedule query');
        const removed = sample(1);
        // Some diagnostic builds count the native error-scope entry for each
        // explicit step. A due timer must contribute one additional entry.
        const generatedScheduler = native &&
            !Function.prototype.toString.call(Scheduler.prototype.update).includes('[native code]');
        const expectedEntries = generatedScheduler ? ['0,0,1,0,0', '1,1,2,1,1'] : ['0,0,1,0,0', '1,1,3,1,1', '2,2,3,2,2'];
        if (native) check(expectedEntries.includes([initialized, waiting, due, paused, removed].join()),
            'unexpected timer entries ' + [initialized, waiting, due, paused, removed]);
        const entries = { initialized, waiting, due, paused, removed };

        scheduler.setTimeScale(1);
        const delayed = record('delayed');
        scheduler.schedule(delayed, target, 0.25, 1, 0.5, false);
        scheduler.update(0); scheduler.update(0.6); scheduler.update(0.2);
        check(!scheduler.isScheduled(delayed, target) && trace.at(-2)[1] === 0.6 && trace.at(-1)[1] === 0.3, 'delay/repeat residual');

        const updates = new Scheduler(), order = [];
        const a = { id: 'u-a', update(dt) { check(dt === 1 / 61, 'double update dt'); order.push('a'); } };
        const b = { id: 'u-b', update() { order.push('b'); } };
        const c = { id: 'u-c', update() { order.push('c'); } };
        updates.scheduleUpdate(a, -10, false); updates.scheduleUpdate(b, 0, false); updates.scheduleUpdate(c, 10, false);
        updates.update(1 / 61); check(order.join() === 'a,b,c', 'update priorities'); order.length = 0;
        a.update = function () { order.push('a'); updates.unscheduleUpdate(b); updates.scheduleUpdate(c, -20, false); };
        updates.update(1 / 61); check(order.join() === 'a,c', 'locked update removal/repriority'); order.length = 0;
        updates.unscheduleAllWithMinPriority(-Infinity);
        a.update = function () { order.push('a'); updates.scheduleUpdate(b, 0, false); updates.scheduleUpdate(c, 10, false); };
        updates.scheduleUpdate(a, 0, false);
        updates.update(1 / 61); check(order.join() === 'a,c', 'per-band snapshot lengths ' + order); order.length = 0;
        updates.unscheduleUpdate(a); updates.unscheduleUpdate(b); updates.unscheduleUpdate(c);
        b.update = undefined; updates.scheduleUpdate(b, 0, false); updates.update(0); updates.unscheduleUpdate(b);
        b.update = function () { order.push('assigned'); };
        updates.scheduleUpdate(b, 0, false); updates.update(0); check(order.join() === 'assigned', 'dynamic target update');
        updates.unscheduleUpdate(b);

        let mutationCount = 0;
        function mutate() {
            ++mutationCount;
            scheduler.unschedule(mutate, target);
            if (mutationCount === 1) scheduler.schedule(mutate, target, 0, 0, 0, false);
        }
        scheduler.schedule(mutate, target, 0, 0, 0, false);
        for (let i = 0; i < 4; ++i) scheduler.update(0.1);
        check(mutationCount === 2 && !scheduler.isScheduled(mutate, target), 'same callback reschedule survives old cancellation');
        const live = [];
        const later = () => live.push('later');
        function replaceAll() { live.push('first'); scheduler.unscheduleAllForTarget(target); scheduler.schedule(later, target, 0, 0, 0, false); }
        scheduler.schedule(replaceAll, target, 0, 0, 0, false);
        scheduler.schedule(() => { throw Error('removed timer ran'); }, target, 0, 0, 0, false);
        for (let i = 0; i < 4; ++i) scheduler.update(0.1);
        check(live.join() === 'first,later', 'remove-all and replacement timer');

        const bulk = new Scheduler(), bulkCalls = [];
        const both = { id: 'both', update() { bulkCalls.push('both'); } };
        const low = { id: 'low', update() { bulkCalls.push('low'); } };
        const high = { id: 'high', update() { bulkCalls.push('high'); } };
        bulk.scheduleUpdate(both, -5, false); bulk.schedule(() => {}, both, 1);
        bulk.scheduleUpdate(low, 0, false); bulk.scheduleUpdate(high, 200, false);
        const pausedTargets = bulk.pauseAllTargetsWithMinPriority(-Infinity);
        check(pausedTargets.length === 4 && pausedTargets[0] === both && pausedTargets[1] === both, 'pause return order/duplicates');
        bulk.resumeTargets(pausedTargets); bulk.unscheduleAllWithMinPriority(100); bulk.update(0);
        check(bulkCalls.join() === 'low', 'bulk timers also remove their target update');
        bulk.unscheduleAll(); bulk.update(0);
        check(bulkCalls.join() === 'low,low', 'unscheduleAll minimum priority changed');
        bulk.unscheduleAllWithMinPriority(-Infinity);

        const failure = Error('scheduled callback exception');
        const errors = new Scheduler(), elapsedAfterError = [];
        let shouldThrow = true;
        function throwing(elapsed) { elapsedAfterError.push(elapsed); if (shouldThrow) { shouldThrow = false; throw failure; } }
        errors.schedule(throwing, target, 0);
        errors.update(0);
        let caught;
        try { errors.update(0.1); } catch (error) { caught = error; }
        check(caught === failure, 'timer exception identity');
        errors.update(0.1); check(elapsedAfterError.join() === '0.1,0.2', 'exception preserves elapsed');
        errors.unscheduleAllForTarget(target);
        const getterFailure = Error('update getter exception');
        const getter = { id: 'getter', get update() { throw getterFailure; } };
        errors.scheduleUpdate(getter, 0, false); caught = undefined;
        try { errors.update(0.1); } catch (error) { caught = error; }
        check(caught === getterFailure, 'scheduled update getter exception');
        errors.unscheduleUpdate(getter); errors.update(0.1);

        const collisions = new Scheduler(), collisionTrace = [];
        const firstTarget = { id: 'same-id', name: 'first' }, secondTarget = { id: 'same-id', name: 'second' };
        function collision(elapsed) { collisionTrace.push(this.name); }
        function collision2(elapsed) { collisionTrace.push(this.name); }
        collisions.schedule(collision, firstTarget, 0, 0, 0, false);
        collisions.schedule(collision2, secondTarget, 0, 0, 0, false);
        const collisionTargets = collisions.pauseAllTargets();
        check(collisionTargets.length === 1 && collisionTargets[0] === firstTarget, 'shared key group identity');
        collisions.resumeTargets(collisionTargets); collisions.update(0); collisions.update(0.1);
        check(collisionTrace.join() === 'first,second', 'per-timer receiver with shared key');

        const corpus = (() => {
            const value = new Scheduler(), calls = [], queries = [], counts = [0, 0, 0, 0];
            let seed = 0x46A56;
            const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed; };
            const targets = counts.map((_, index) => ({ id: 'corpus-' + index, update(elapsed) { calls.push(['u' + index, elapsed]); } }));
            const callbacks = targets.map((receiver, index) => function (elapsed) {
                check(this === receiver, 'corpus callback receiver');
                calls.push(['t' + index, elapsed]);
                if (++counts[index] === 2) {
                    value.unschedule(callbacks[index], receiver);
                    value.schedule(callbacks[index], receiver, 0.05, 0, 0, false);
                }
                if (index === 1 && counts[index] === 1) value.unscheduleAllForTarget(targets[2]);
            });
            for (let i = 0; i < 120; ++i) {
                const index = random() % targets.length, receiver = targets[index], callback = callbacks[index];
                switch (random() % 9) {
                case 0: value.schedule(callback, receiver, [0, 0.05, 0.2][random() % 3], [0, 1, 2, macro.REPEAT_FOREVER][random() % 4], [0, 0.1][random() % 2], false); break;
                case 1: value.scheduleUpdate(receiver, [-5, 0, 5][random() % 3], false); break;
                case 2: value.unschedule(callback, receiver); break;
                case 3: value.unscheduleUpdate(receiver); break;
                case 4: value.pauseTarget(receiver); break;
                case 5: value.resumeTarget(receiver); break;
                case 6: value.unscheduleAllWithMinPriority([0, 5, -Infinity][random() % 3]); break;
                case 7: value.setTimeScale([0.5, 1, 2][random() % 3]); break;
                }
                value.update([0, 1 / 61, 0.1, 0.3][random() % 4]);
                queries.push([value.isScheduled(callback, receiver), value.isTargetPaused(receiver)]);
            }
            for (let i = 0; i < 6; ++i) value.update(0.2);
            value.unscheduleAllWithMinPriority(-Infinity);
            return { calls, queries };
        })();

        const weak = (() => {
            const detached = new Scheduler();
            const receiver = { id: 'cycle', scheduler: detached };
            const callback = () => receiver.scheduler;
            detached.schedule(callback, receiver, 10);
            return [new WeakRef(detached), new WeakRef(receiver), new WeakRef(callback)];
        })();
        const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
        for (let i = 0; i < 5; ++i) { await nextFrame(); jsb.garbageCollect(); }
        check(weak.every(value => !value.deref()), 'detached scheduler callback cycle retained');
        console.log('NATIVE_SCHEDULER ' + JSON.stringify({ native, entries, trace, priorities: true, perBandSnapshot: true,
            dynamicUpdate: true, mutation: mutationCount, live, bulk: true, exception: true, getterException: true, gcCycle: true,
            repeatForever: macro.REPEAT_FOREVER, collisionTrace, corpus, nativeObject: native, systemOverride: true }));
    }
}
