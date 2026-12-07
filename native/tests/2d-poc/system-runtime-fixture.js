function installSystemRuntimeObserver(override, generatedSystems, generatedScheduler) {
    const original = jsb.Node._installNativeShell, state = globalThis.__systemRuntimeState = { reads: 0, probed: false };
    if (original?.length !== 5) return;
    if (generatedSystems) {
        const unexpected = () => { throw Error('legacy System binding invoked by the current SDK'); };
        jsb.Director._installSystems = unexpected;
        jsb.Director.prototype._registerSystem = unexpected;
    }
    if (generatedScheduler) {
        jsb._installScheduler = () => { throw Error('legacy Scheduler binding invoked by the current SDK'); };
        jsb.Director.prototype._setScheduler = () => { throw Error('legacy Scheduler replacement invoked by the current SDK'); };
        jsb._Scheduler.prototype._dispatch = () => { throw Error('legacy Scheduler dispatch invoked by the current SDK'); };
    }
    const wrapped = function (...args) {
        if (args[1]?.schedulerRuntime?.system && generatedSystems) throw Error('legacy System metadata installed');
        if (args[1]?.baseConstructor?.idGenerator === false && generatedSystems) throw Error('legacy System constructor installed');
        if (generatedScheduler && (args[1]?.schedulerIdentity || args[1]?.schedulerRuntime ||
            args[1]?.schedulerTracking || args[1]?.directorEvents || args[1]?.directorConstructor)) {
            throw Error('legacy Scheduler or Director methods installed');
        }
        if (args[1]?.schedulerIdentity) {
            state.identity = args[1].schedulerIdentity;
            if (override) {
                let current = state.identity.generator.id;
                Object.defineProperty(state.identity.generator, 'id', { configurable: true,
                    get() { ++state.reads; return current; }, set(value) { current = value; },
                });
            }
        }
        if (args[1]?.directorScheduler?.tick) state.tick = args[1].directorScheduler.tick;
        const reads = state.reads, result = Reflect.apply(original, this, args);
        state.probed ||= reads !== state.reads; return result;
    };
    Object.defineProperty(wrapped, 'length', { value: original.length }); jsb.Node._installNativeShell = wrapped;
}
function installSystemRuntimeFixture(cc, mode, override, generatedSystems, generatedScheduler) {
    const { director, DirectorEvent: E, System, Scheduler } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('System runtime'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('SYSTEM_RUNTIME_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause();
        const check = (value, message) => { if (!value) throw Error(message); }, equal = (value, expected, message) => check(JSON.stringify(value) === JSON.stringify(expected), message);
        const observations = [], cases = {}, weak = [], state = globalThis.__systemRuntimeState, sentinel = Symbol('system runtime error');
        const source = value => Function.prototype.toString.call(value).includes('[native code]'), proto = System.prototype;
        cases.native = source(Scheduler.enableForTarget); check(cases.native === (mode === 'ON' && !generatedScheduler), 'target registration route');
        check(source(Object.getOwnPropertyDescriptor(proto, 'priority').get) === (cases.native && !generatedSystems), 'System priority accessor route');
        if (generatedSystems) {
            const native = jsb.Director.getInstance();
            check(!source(System), 'System uses its script constructor');
            check(source(native._addSystem) && source(native._unregisterSystem) && source(native._getSystems), 'generated System bindings');
            check(!source(director.getSystem), 'public lookup uses the generated systems list');
        }
        if (generatedScheduler) {
            check(source(jsb.Director._registerScheduler) && source(jsb.Director.getInstance()._bindScheduler), 'generated Scheduler binding');
            check(source(jsb._Scheduler) && source(jsb._Scheduler.prototype._scheduleTimer) &&
                source(jsb._Scheduler.prototype._step) && source(jsb._Scheduler.prototype.isScheduled), 'generated Scheduler controller operations');
            check(!source(director.tick) && !source(director.setScheduler), 'Director uses the generated tick and Scheduler entry points');
        }
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { driver.action = action; observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const value = new System();
        call('systemIDWrite', () => { value.id = 'sample'; }); check(call('systemIDRead', () => value.id) === 'sample', 'system ID');
        call('systemPriorityWrite', () => { value.priority = -2.5; }); check(call('systemPriorityRead', () => value.priority) === -2.5, 'system priority');
        call('systemEmptyMethods', () => { check(value.init() === undefined && value.update(1) === undefined && value.postUpdate(1) === undefined && value.destroy() === undefined, 'default results'); });
        const order = [], a = { get _priority() { order.push('a'); return 2; } }, b = { get _priority() { order.push('b'); return 1; }, get priority() { order.push('public'); return 3; } };
        check(call('systemSortReads', () => System.sortByPriority(a, b)) === 0, 'sort actual public priority'); equal(order.splice(0), ['a', 'b', 'a', 'public'], 'priority lookup order');
        check(call('systemSortStrings', () => System.sortByPriority({ _priority: '11' }, { _priority: '2', priority: '2' })) === 1, 'lexical comparison');
        check(call('systemSortBigInt', () => System.sortByPriority({ _priority: 2n ** 90n }, { _priority: 1n, priority: 1n })) === -1, 'BigInt comparison');
        check(call('systemSortNaN', () => System.sortByPriority({ _priority: NaN }, { _priority: 1, priority: 1 })) === 0, 'unordered comparison');
        let failed = attempt('systemSortError', () => System.sortByPriority({ get _priority() { throw sentinel; } }, {})); check(failed.threw && failed.error === sentinel, 'raw priority error');
        const assigned = {}, getPriority = Object.getOwnPropertyDescriptor(proto, 'priority').get, setPriority = Object.getOwnPropertyDescriptor(proto, 'priority').set;
        call('systemBorrowedAccessor', () => { setPriority.call(assigned, sentinel); check(getPriority.call(assigned) === sentinel, 'raw priority value'); });
        const kept = { get uuid() { order.push('uuid'); return 'kept'; }, get id() { throw Error('unneeded id read'); } };
        call('schedulerTargetUUID', () => Scheduler.enableForTarget(kept)); equal(order.splice(0), ['uuid'], 'uuid short circuit');
        const existing = { get uuid() { order.push('uuid'); return ''; }, get id() { order.push('id'); return 'existing'; } };
        call('schedulerTargetID', () => Scheduler.enableForTarget(existing)); equal(order.splice(0), ['uuid', 'id'], 'id short circuit');
        const first = {}, second = {}, before = state.identity?.generator.id;
        call('schedulerTargetAllocate', () => { Scheduler.enableForTarget(first); Scheduler.enableForTarget(second); });
        check(/^Scheduler\.\d+$/.test(first.id) && Number(second.id.split('.')[1]) === Number(first.id.split('.')[1]) + 1, 'single generator sequence');
        if (state.identity) check(first.id === 'Scheduler.' + (before + 1) && state.identity.generator.id === before + 2, 'original lexical generator identity');
        const G = cc.cclegacy.js.IDGenerator, method = G.prototype.getNewId;
        check(source(method) === cases.native, 'native existing IDGenerator method');
        check(call('generatorNumber', () => method.call({ prefix: 'test.', id: 2 })) === 'test.3', 'number increment');
        check(call('generatorBigInt', () => method.call({ prefix: 'test.', id: 2n ** 100n })) === 'test.' + ((2n ** 100n) + 1n), 'arbitrary BigInt increment');
        check(call('generatorString', () => method.call({ prefix: '', id: '9' })) === '10', 'numeric conversion');
        const numeric = { get prefix() { order.push('prefix'); return { [Symbol.toPrimitive](hint) { order.push(hint); return 'coerced.'; } }; },
            get id() { order.push('get'); return { valueOf() { order.push('number'); return 4; } }; }, set id(value) { order.push(['set', value]); } };
        check(call('generatorCoercion', () => method.call(numeric)) === 'coerced.5', 'coercion result'); equal(order.splice(0), ['prefix', 'get', 'number', ['set', 5], 'default'], 'coercion/write order');
        const partial = { prefix: Symbol('prefix'), id: 1 };
        failed = attempt('generatorPrefixError', () => method.call(partial)); check(failed.threw && failed.error instanceof TypeError && partial.id === 2, 'partial state before prefix error');
        failed = attempt('generatorSetterError', () => method.call({ prefix: 'x', id: 1, set id(value) { throw sentinel; } })); check(failed.threw && failed.error === sentinel, 'setter raw error');
        const numberToString = Number.prototype.toString;
        Number.prototype.toString = function () { check(+this === 3, 'actual number receiver'); return 'custom'; };
        try { check(call('generatorActualToString', () => method.call({ prefix: 'x', id: 2 })) === 'xcustom', 'actual number toString'); }
        finally { Number.prototype.toString = numberToString; }
        if (state.identity) {
            const generator = state.identity.generator, descriptor = Object.getOwnPropertyDescriptor(generator, 'getNewId');
            Object.defineProperty(generator, 'getNewId', { configurable: true, get() { order.push('method'); return function () { check(this === generator, 'generator actual receiver'); return sentinel; }; } });
            try { const target = {}; call('schedulerGeneratorOverride', () => Scheduler.enableForTarget(target)); check(target.id === sentinel, 'generator raw result'); equal(order.splice(0), ['method'], 'actual generator method getter'); }
            finally { if (descriptor) Object.defineProperty(generator, 'getNewId', descriptor); else delete generator.getNewId; }
        }
        if (state.tick) {
            const descriptor = Object.getOwnPropertyDescriptor(state.tick, 'call'), borrowed = {};
            Object.defineProperty(state.tick, 'call', { configurable: true, value(receiver, elapsed) { check(this === state.tick && receiver === borrowed && elapsed === 7, 'borrowed tick actual call'); return sentinel; } });
            try { check(call('directorBorrowedTick', () => cc.Director.prototype.tick.call(borrowed, 7)) === sentinel, 'borrowed tick raw return'); }
            finally { if (descriptor) Object.defineProperty(state.tick, 'call', descriptor); else delete state.tick.call; }
        }
        const previous = director._systems.slice(); for (const system of previous) director.unregisterSystem(system);
        const events = [], dt = 1 / 61, test = new System();
        test.update = function (elapsed) { check(this === test && elapsed === dt && arguments.length === 1, 'update callback contract'); events.push('update'); };
        test.postUpdate = function (elapsed) { check(this === test && elapsed === dt, 'post callback contract'); events.push('post'); };
        director.registerSystem('runtime-test', test, 1);
        if (typeof jsb.Director?._installSystems === 'function') {
            call('systemUpdateCallback', () => check(runNativeSystems(false, dt), 'native update phase'));
            call('systemPostCallback', () => check(runNativeSystems(true, dt), 'native post phase')); equal(events.splice(0), ['update', 'post'], 'callback order');
            director.resume(); test.update = function () { throw sentinel; };
            failed = attempt('systemCallbackError', () => director.tick(dt)); check(failed.threw && failed.error === sentinel, 'raw callback exception');
            Object.defineProperty(test, 'update', { configurable: true, get() { throw sentinel; } });
            failed = attempt('systemLookupPrimitive', () => director.tick(dt)); cases.rawGetter = failed.threw && failed.error === sentinel;
            check(cases.rawGetter === (mode === 'ON'), 'primitive getter exception calibration');
            delete test.update; director.pause();
        }
        director.unregisterSystem(test); weak.push(new WeakRef(test));
        for (const system of previous) director.registerSystem(system.id, system, system.priority);
        check(!state.probed, 'no eager generator field reads'); if (override && state.identity) check(state.reads > 0, 'actual generator counter accessor');
        cases.behavior = true; driver.action = driver.result = null; director.resume();
        const marker = jsb.fileUtils.getWritablePath() + 'system-runtime-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        finish({ mode, override, cases, observations }, weak, marker, restarted);
    }
    function finish(result, weak, marker, restarted) {
        setTimeout(async () => {
            try {
                for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
                if (weak.some(value => value.deref())) throw Error('unregistered system collection');
                result.collected = true; const id = restarted ? 1 : 0;
                jsb.fileUtils.writeStringToFile(JSON.stringify(result), marker + '.' + id + '.json'); console.log('SYSTEM_RUNTIME ' + JSON.stringify({ id }));
                if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
            } catch (error) { console.error('SYSTEM_RUNTIME_FAILED ' + error.stack); cc.game.end(); }
        }, 0);
    }
}
