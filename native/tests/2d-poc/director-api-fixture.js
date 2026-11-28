function installDirectorAPIObserver(override) {
    const original = jsb.Node._installNativeShell, state = globalThis.__directorAPIState = { reads: 0, probed: false };
    if (original?.length !== 5) return;
    const wrapped = function (...args) {
        if (args[1]?.directorScheduler) {
            // Do not retain initialization snapshots/current Scheduler in the observer.
            state.setup = { native: args[1].directorScheduler.native };
            if (override) for (const name of ['_getSystems', 'getPersistRootNodes']) {
                const native = state.setup.native, method = native[name];
                Object.defineProperty(native, name, { configurable: true, get() { ++state.reads; return method; } });
            }
        }
        const reads = state.reads, result = Reflect.apply(original, this, args); state.probed ||= reads !== state.reads; return result;
    };
    Object.defineProperty(wrapped, 'length', { value: original.length }); jsb.Node._installNativeShell = wrapped;
}
function installDirectorAPIFixture(cc, mode, override) {
    const { director, Director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Director API'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('DIRECTOR_API_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause();
        const check = (value, message) => { if (!value) throw Error(message); }, equal = (value, expected, message) => check(JSON.stringify(value) === JSON.stringify(expected), message);
        const observations = [], cases = {}, weak = [], state = globalThis.__directorAPIState, sentinel = Symbol('director error'), proto = Director.prototype;
        const nativeRuntime = typeof jsb.Director?._installSystems === 'function', source = value => Function.prototype.toString.call(value).includes('[native code]');
        cases.native = source(director.registerSystem); check(cases.native === (mode === 'ON'), 'native public registration');
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { driver.action = action; observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const system = new cc.System();
        call('directorRegister', () => director.registerSystem('public-api-system', system, 3));
        check(call('directorGetSystem', () => director.getSystem('public-api-system')) === system && system.id === 'public-api-system' && system.priority === 3, 'registered identity/fields');
        if (nativeRuntime) {
            const array = call('directorSystemsView', () => director._systems); array.push({ id: 'unregistered' });
            check(!director.getSystem('unregistered'), 'native array authority');
        }
        call('directorUnregister', () => director.unregisterSystem(system)); check(!director.getSystem('public-api-system'), 'unregister'); weak.push(new WeakRef(system));
        const current = director.getScheduler(), replacement = new cc.Scheduler();
        call('directorReplaceScheduler', () => director.setScheduler(replacement)); check(director.getScheduler() === replacement && director.getSystem(cc.Scheduler.ID) === replacement, 'scheduler replacement identity');
        call('directorSameScheduler', () => director.setScheduler(replacement));
        call('directorRestoreScheduler', () => director.setScheduler(current)); weak.push(new WeakRef(replacement));
        const order = [], old = {}, second = {}, next = {}, fake = {
            get _scheduler() { order.push('get'); return order.length === 1 ? old : second; },
            set _scheduler(value) { check(value === next, 'scheduler assigned value'); order.push('set'); },
            get unregisterSystem() { order.push('unregister'); return function (value) { check(this === fake && value === second, 'second scheduler read/receiver'); order.push('removed'); }; },
            get registerSystem() { order.push('register'); return function (name, value, priority) { check(this === fake && name === cc.Scheduler.ID && value === next && priority === 200, 'registration arguments'); order.push('added'); }; },
        };
        call('directorSchedulerReadOrder', () => proto.setScheduler.call(fake, next)); equal(order.splice(0), ['get', 'unregister', 'get', 'removed', 'set', 'register', 'added'], 'scheduler read/write order');
        const partial = { _scheduler: old, unregisterSystem(value) { check(value === old, 'partial previous'); order.push('removed'); }, registerSystem() { throw sentinel; } };
        let failed = attempt('directorSchedulerPartialError', () => proto.setScheduler.call(partial, next)); check(failed.threw && failed.error === sentinel && partial._scheduler === next, 'partial assignment preserved'); equal(order.splice(0), ['removed'], 'partial order');
        const found = { id: sentinel }, values = [found], receiver = { _systems: values };
        check(call('directorBorrowedFind', () => proto.getSystem.call(receiver, sentinel)) === found, 'strict raw ID matching');
        Object.defineProperty(values, 'find', { configurable: true, value(predicate) { check(this === values && predicate.length === 1 && predicate(found), 'actual find receiver/predicate'); return sentinel; } });
        check(call('directorActualFind', () => proto.getSystem.call(receiver, sentinel)) === sentinel, 'actual find raw return');
        failed = attempt('directorFindGetterError', () => proto.getSystem.call({ _systems: [{ get id() { throw sentinel; } }] }, 'x')); check(failed.threw && failed.error === sentinel, 'raw query getter exception');
        const borrowed = { _scene: sentinel, _totalFrames: sentinel, _paused: sentinel, _root: sentinel };
        check(call('directorBorrowedQueries', () => [proto.getScene.call(borrowed), proto.getTotalFrames.call(borrowed), proto.isPaused.call(borrowed), Object.getOwnPropertyDescriptor(proto, 'root').get.call(borrowed)]).every(value => value === sentinel), 'raw borrowed query results');
        call('directorBorrowedFlags', () => { proto.pause.call(borrowed); check(borrowed._paused === true, 'borrowed pause'); proto.resume.call(borrowed); check(borrowed._paused === false, 'borrowed resume'); proto.stopAnimation.call(borrowed); check(borrowed._invalid === true, 'borrowed stop'); proto.startAnimation.call(borrowed); check(borrowed._invalid === false, 'borrowed start'); });
        call('directorResume', () => director.resume()); check(!call('directorPausedQuery', () => director.isPaused()), 'resume query'); call('directorPause', () => director.pause());
        check(call('directorSceneQuery', () => director.getScene()) instanceof cc.Scene, 'scene identity');
        check(Number.isFinite(call('directorFrameQuery', () => director.getTotalFrames())), 'frame query');
        call('directorStop', () => director.stopAnimation()); check(director._invalid, 'stopped'); call('directorStart', () => director.startAnimation()); check(!director._invalid, 'started');
        if (nativeRuntime) {
            const native = state.setup.native, replace = (name, value, action) => { const descriptor = Object.getOwnPropertyDescriptor(native, name); Object.defineProperty(native, name, { configurable: true, value }); try { return action(); } finally { if (descriptor) Object.defineProperty(native, name, descriptor); else delete native[name]; } };
            replace('getTotalFrames', function () { check(this === native, 'actual native getter receiver'); return sentinel; }, () => check(call('directorActualStateGetter', () => director.getTotalFrames()) === sentinel, 'raw native getter result'));
            replace('setTotalFrames', function (value) { check(this === native && value === sentinel, 'native state setter contract'); return sentinel; }, () => check(call('directorActualStateSetter', () => Object.getOwnPropertyDescriptor(director, '_totalFrames').set.call({}, sentinel)) === sentinel, 'raw native setter result'));
            for (const name of ['purgeDirector', 'reset', 'end']) replace(name, function () { check(this === native, 'native control receiver'); order.push(name); return sentinel; }, () => check(call('directorControl-' + name, () => director[name].call({})) === undefined, 'control ignores native result'));
            equal(order.splice(0), ['purgeDirector', 'reset', 'end'], 'control call order');
            replace('reset', function () { throw sentinel; }, () => { failed = attempt('directorControlError', () => director.reset()); check(failed.threw && failed.error === sentinel, 'raw scoped control error'); });
            failed = attempt('directorControlConstruct', () => Reflect.construct(director.end, [])); check(failed.threw && failed.error instanceof TypeError, 'arrow control cannot construct');
            const target = {}, nativeRegister = function (...args) { check(this === native && args.length === 4 && args[1] === 'raw-register' && args[2] === 4 && args[3] === target, 'registration closure/arity'); };
            replace('_registerSystem', nativeRegister, () => call('directorBorrowedRegister', () => director.registerSystem.call({}, 'raw-register', target, 4)));
            equal([target.id, target.priority], ['raw-register', 4], 'registration writes before native call');
            const broken = { set id(value) { order.push(value); }, set priority(value) { throw sentinel; } };
            failed = attempt('directorRegisterSetterError', () => director.registerSystem('partial', broken, 4)); check(failed.threw && failed.error === sentinel, 'raw registration setter error'); equal(order.splice(0), ['partial'], 'registration partial writes');
            replace('getPersistRootNodes', () => ({ *[Symbol.iterator]() { yield { uuid: '__proto__' }; yield { uuid: sentinel }; } }), () => {
                const map = call('directorPersistIterable', () => director._persistRootNodes); check(Object.getPrototypeOf(map) === null && map.__proto__.uuid === '__proto__' && map[sentinel].uuid === sentinel, 'raw persist keys/null prototype');
            });
            replace('getPersistRootNodes', () => ({ [Symbol.iterator]() { let done = false; return { next() { if (done) return { done: true }; done = true; return { value: { get uuid() { throw sentinel; } }, done: false }; }, return() { order.push('close'); throw Error('close failure'); } }; } }), () => {
                failed = attempt('directorPersistIteratorError', () => director._persistRootNodes); check(failed.threw && failed.error === sentinel, 'iterator original error precedence'); equal(order.splice(0), ['close'], 'iterator closed');
            });
        }
        const node = new cc.Node('Public persist'); node.active = false;
        call('directorPersistAdd', () => director.addPersistRootNode(node)); check(call('directorPersistQuery', () => director.isPersistRootNode(node)), 'persist state');
        check(call('directorPersistView', () => director._persistRootNodes)[node.uuid] === node, 'persist identity');
        call('directorPersistRemove', () => director.removePersistRootNode(node)); check(!director.isPersistRootNode(node), 'persist removed'); node.destroy(); director.tick(0); weak.push(new WeakRef(node));
        // Replacing the bootstrap Scheduler must release the original instance,
        // including closures in temporary initialization descriptor snapshots.
        weak.push(new WeakRef(current)); director.setScheduler(new cc.Scheduler());
        check(!state.probed, 'no eager native getter probe'); if (override && nativeRuntime) check(state.reads > 0, 'actual native getter');
        cases.behavior = true; driver.action = driver.result = null; director.resume();
        const marker = jsb.fileUtils.getWritablePath() + 'director-api-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        finish({ mode, override, cases, observations }, weak, marker, restarted);
    }
    function finish(result, weak, marker, restarted) {
        const { director, DirectorEvent: E } = cc;
        setTimeout(async () => {
            try {
                for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
                const retained = weak.flatMap((value, index) => value.deref() ? [index] : []);
                if (retained.length) throw Error('released system/scheduler/node collection indexes=' + retained.join());
                result.collected = true; const id = restarted ? 1 : 0;
                jsb.fileUtils.writeStringToFile(JSON.stringify(result), marker + '.' + id + '.json'); console.log('DIRECTOR_API ' + JSON.stringify({ id }));
                if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
            } catch (error) { console.error('DIRECTOR_API_FAILED ' + error.stack); cc.game.end(); }
        }, 0);
    }
}
