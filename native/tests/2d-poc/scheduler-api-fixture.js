function installSchedulerAPIObserver(override) {
    const original = jsb.Node._installNativeShell, state = globalThis.__schedulerAPIState = { reads: 0 };
    if (original?.length !== 5) return;
    const wrapped = function (...args) {
        if (args[1]?.schedulerRuntime && override) {
            const controllers = args[1].schedulerRuntime.controllers, get = controllers.get;
            Object.defineProperty(controllers, 'get', { configurable: true, get() { ++state.reads; return get; } });
        }
        return Reflect.apply(original, this, args);
    };
    Object.defineProperty(wrapped, 'length', { value: original.length }); jsb.Node._installNativeShell = wrapped;
}
function installSchedulerAPIFixture(cc, mode, override) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Scheduler API'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('SCHEDULER_API_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause();
        const check = (value, message) => { if (!value) throw Error(message); };
        const equal = (value, expected, message) => check(JSON.stringify(value) === JSON.stringify(expected), message);
        const observations = [], cases = {}, weak = [], Ctor = cc.Scheduler, proto = Ctor.prototype, scheduler = new Ctor();
        const source = value => Function.prototype.toString.call(value).includes('[native code]');
        cases.native = source(proto.schedule); check(cases.native === (mode === 'ON'), 'public method source');
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { driver.action = action; observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const target = { id: 'api-target' }, trace = [], callback = function (dt) { check(this === target && arguments.length === 1, 'timer receiver/arity'); trace.push(dt); };
        call('apiSchedule', () => scheduler.schedule(callback, target, 0.25));
        check(call('apiIsScheduled', () => scheduler.isScheduled(callback, target)), 'scheduled query');
        call('apiTimerWarmup', () => scheduler.update(0.1)); call('apiTimerWait', () => scheduler.update(0.1));
        call('apiTimerDue', () => scheduler.update(0.2)); equal(trace.splice(0), [0.30000000000000004], 'timer elapsed');
        call('apiPause', () => scheduler.pauseTarget(target)); check(call('apiPausedQuery', () => scheduler.isTargetPaused(target)), 'pause query');
        call('apiPausedTick', () => scheduler.update(100)); check(trace.length === 0, 'paused timer');
        call('apiResume', () => scheduler.resumeTarget(target));
        call('apiScaleWrite', () => scheduler.setTimeScale(2)); check(call('apiScaleRead', () => scheduler.getTimeScale()) === 2, 'scale query');
        call('apiScaledTick', () => scheduler.update(0.15)); equal(trace.splice(0), [0.3], 'time scale');
        call('apiUnschedule', () => scheduler.unschedule(callback, target)); check(!scheduler.isScheduled(callback, target), 'unscheduled');
        scheduler.setTimeScale(1);
        const order = [], low = { id: 'api-low', update(dt) { check(this === low && dt === 0.125, 'update receiver/dt'); order.push('low'); } }, high = { id: 'api-high', update() { order.push('high'); } };
        call('apiScheduleUpdate', () => { scheduler.scheduleUpdate(high, 10, false); scheduler.scheduleUpdate(low, -10, false); });
        call('apiUpdatePriority', () => scheduler.update(0.125)); equal(order.splice(0), ['low', 'high'], 'priority order');
        const paused = call('apiPauseAllMinimum', () => scheduler.pauseAllTargetsWithMinPriority(-Infinity));
        equal(paused.map(value => value.id), ['api-low', 'api-high'], 'pause order');
        call('apiResumeTargets', () => scheduler.resumeTargets(paused));
        call('apiUnscheduleUpdate', () => scheduler.unscheduleUpdate(low));
        call('apiUnscheduleTarget', () => scheduler.unscheduleAllForTarget(high));
        call('apiPauseAll', () => scheduler.pauseAllTargets());
        const reads = [], nativeRuntime = typeof jsb._installScheduler === 'function';
        if (nativeRuntime) {
        const keyed = { get uuid() { reads.push('uuid'); return ''; }, get id() { reads.push('id'); return { toString() { reads.push('string'); return 'api-keyed'; } }; } };
        call('apiActualTargetKey', () => scheduler.schedule(callback, keyed, 1)); equal(reads.splice(0), ['uuid', 'id', 'string'], 'actual target lookup order'); scheduler.unscheduleAllForTarget(keyed); reads.length = 0;
        const oldBoolean = Boolean, oldString = String;
        globalThis.Boolean = function (value) { reads.push('boolean'); return oldBoolean(value); };
        globalThis.String = function (value) { reads.push('string'); return oldString(value); };
        try { call('apiActualGlobals', () => scheduler.schedule(callback, target, 1)); equal(reads.splice(0), ['boolean', 'string', 'boolean'], 'actual globals order'); }
        finally { globalThis.Boolean = oldBoolean; globalThis.String = oldString; scheduler.unscheduleAllForTarget(target); }
        const descriptors = Object.getOwnPropertyDescriptor(cc.macro, 'REPEAT_FOREVER'); let macroReads = 0;
        Object.defineProperty(cc.macro, 'REPEAT_FOREVER', { configurable: true, get() { ++macroReads; return descriptors.value; } });
        try { call('apiActualRepeat', () => scheduler.schedule(callback, target, 0, true)); check(macroReads === 1 && scheduler.isTargetPaused(target), 'repeat overload and paused'); }
        finally { Object.defineProperty(cc.macro, 'REPEAT_FOREVER', descriptors); scheduler.unscheduleAllForTarget(target); }
        }
        const borrowed = { pauseAllTargetsWithMinPriority(value) { check(this === borrowed && value === 2147483648, 'pause-all actual receiver/argument'); return target; } };
        check(call('apiPauseAllOverride', () => proto.pauseAllTargets.call(borrowed)) === target, 'pause-all raw result');
        const targets = [target], actual = { get resumeTarget() { reads.push('method'); return function (value) { check(this === actual, 'resume actual receiver'); reads.push(value.id); if (targets.length === 1) targets.push({ id: 'added' }); }; } };
        call('apiResumeLive', () => proto.resumeTargets.call(actual, targets)); equal(reads.splice(0), ['method', 'api-target', 'method', 'added'], 'live resume list');
        const failure = Symbol('callback failure'); let thrown;
        scheduler.schedule(() => { throw failure; }, target, 0); scheduler.update(0);
        thrown = attempt('apiCallbackError', () => scheduler.update(0.1)); check(thrown.threw && thrown.error === failure, 'raw callback error'); scheduler.unscheduleAllForTarget(target);
        const getterError = Error('getter failure'), broken = { id: 'api-broken', get update() { throw getterError; } };
        scheduler.scheduleUpdate(broken, 0, false); thrown = attempt('apiLookupError', () => scheduler.update(0.1)); check(thrown.threw && thrown.error === getterError, 'getter error identity'); scheduler.unscheduleUpdate(broken);
        if (nativeRuntime) {
        const reflectApply = Reflect.apply;
        Reflect.apply = function (method, receiver, args) { reads.push(receiver.id); return reflectApply(method, receiver, args); };
        try { scheduler.schedule(callback, target, 0); scheduler.update(0); call('apiReflectApply', () => scheduler.update(0.1)); check(reads.includes('api-target'), 'actual Reflect.apply'); }
        finally { Reflect.apply = reflectApply; scheduler.unscheduleAllForTarget(target); reads.length = 0; }
        }
        thrown = attempt('apiInvalidReceiver', () => proto.update.call({}, 0)); check(thrown.threw && thrown.error instanceof TypeError, 'invalid scheduler receiver');
        const oldResume = scheduler.resumeTarget; scheduler.resumeTarget = function () { throw failure; };
        try { thrown = attempt('apiResumeError', () => scheduler.resumeTargets([target])); check(thrown.threw && thrown.error === failure, 'resume error identity'); }
        finally { scheduler.resumeTarget = oldResume; }
        // A detached controller/callback/target cycle must remain collectible.
        (() => { const detached = new Ctor(), receiver = { id: 'cycle', scheduler: detached }, fn = () => receiver.scheduler; detached.schedule(fn, receiver, 10); weak.push(new WeakRef(detached), new WeakRef(receiver), new WeakRef(fn)); })();
        cases.behavior = true; if (override && mode !== 'OFF' && mode !== 'COMPONENTS') check(globalThis.__schedulerAPIState.reads > 0, 'actual controller map getter');
        driver.action = driver.result = null; director.resume();
        const marker = jsb.fileUtils.getWritablePath() + 'scheduler-api-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        setTimeout(async () => {
            try {
                for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
                check(weak.every(value => !value.deref()), 'scheduler callback cycle collected');
                const result = { mode, override, cases, observations, collected: true }, id = restarted ? 1 : 0;
                jsb.fileUtils.writeStringToFile(JSON.stringify(result), marker + '.' + id + '.json'); console.log('SCHEDULER_API ' + JSON.stringify({ id }));
                if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
            } catch (error) { console.error('SCHEDULER_API_FAILED ' + error.stack); cc.game.end(); }
        }, 0);
    }
}
