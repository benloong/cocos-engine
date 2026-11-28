function installSchedulerConstructorObserver(override) {
    const original = jsb.Node._installNativeShell, state = globalThis.__schedulerConstructorState = { reads: 0, probed: false };
    if (original?.length !== 5) return;
    const wrapped = function (...args) {
        if (args[1]?.schedulerRuntime) {
            state.scheduler = args[1].schedulerRuntime;
            if (override && state.scheduler.constructor?.parent) {
                const values = new WeakMap();
                Object.defineProperty(state.scheduler.constructor.parent.prototype, '_priority', { configurable: true,
                    get() { ++state.reads; return values.get(this); }, set(value) { values.set(this, value); },
                });
            }
        }
        const reads = state.reads, result = Reflect.apply(original, this, args);
        state.probed ||= reads !== state.reads; return result;
    };
    Object.defineProperty(wrapped, 'length', { value: original.length }); jsb.Node._installNativeShell = wrapped;
}
function installSchedulerConstructorFixture(cc, mode, override) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Scheduler constructors'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('SCHEDULER_CONSTRUCTOR_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause();
        const check = (value, message) => { if (!value) throw Error(message); }, equal = (value, expected, message) => check(JSON.stringify(value) === JSON.stringify(expected), message);
        const source = value => Function.prototype.toString.call(value).includes('[native code]'), state = globalThis.__schedulerConstructorState;
        const observations = [], cases = {}, weak = [], sentinel = Symbol('constructor error'), Ctor = cc.Scheduler, nodeProto = cc.Node.prototype;
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { driver.action = action; observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const defaults = value => ({ id: value._id, priority: value._priority, edit: value._executeInEditMode, scale: value._timeScale,
            arrays: ['_updatesNegList', '_updates0List', '_updatesPosList', '_arrayForTimers'].map(key => Array.isArray(value[key]) && value[key].length === 0),
            dictionaries: ['_hashForUpdates', '_hashForTimers'].map(key => Object.getPrototypeOf(value[key]) === null && Object.keys(value[key]).length === 0),
            target: value._currentTarget, salvaged: value._currentTargetSalvaged, locked: value._updateHashLocked });
        let value = call('schedulerConstruct', () => new Ctor());
        cases.native = source(Ctor); check(cases.native === (mode === 'ON'), 'public constructor source');
        check(value instanceof Ctor && value instanceof cc.System && value.constructor === Ctor && cc.cclegacy.Scheduler === Ctor, 'constructor identity/inheritance');
        equal(defaults(value), { id: '', priority: 0, edit: false, scale: 1, arrays: [true, true, true, true], dictionaries: [true, true], target: null, salvaged: false, locked: false }, 'default field values');
        weak.push(new WeakRef(value)); value = null;
        class Derived extends Ctor { constructor() { super(); this.derived = true; } }
        value = call('schedulerDerived', () => new Derived()); check(value.derived && value instanceof Derived && value instanceof Ctor, 'derived constructor'); weak.push(new WeakRef(value)); value = null;
        function NewTarget() {} NewTarget.prototype = 17;
        value = call('schedulerPrimitivePrototype', () => Reflect.construct(Ctor, [1, 2], NewTarget)); check(Object.getPrototypeOf(value) === Object.prototype && value._timeScale === 1, 'primitive newTarget prototype fallback'); weak.push(new WeakRef(value)); value = null;
        let prototypeReads = 0; const targetPrototype = Object.create(Ctor.prototype), target = new Proxy(function Target() {}, { get(target, key, receiver) { if (key === 'prototype') { ++prototypeReads; return targetPrototype; } return Reflect.get(target, key, receiver); } });
        value = call('schedulerNewTarget', () => Reflect.construct(Ctor, [], target)); check(Object.getPrototypeOf(value) === targetPrototype && prototypeReads === 1, 'actual newTarget prototype lookup'); weak.push(new WeakRef(value)); value = null;
        let failed = attempt('schedulerWithoutNew', () => Reflect.apply(Ctor, undefined, [])); check(failed.threw && failed.error instanceof TypeError, 'class requires new');
        const parent = Object.getPrototypeOf(Ctor);
        function ForeignParent() { this.parentMarker = 3; }
        Object.setPrototypeOf(Ctor, ForeignParent);
        try { value = call('schedulerForeignParent', () => new Ctor()); check(value.parentMarker === 3 && !Object.hasOwn(value, '_id') && value._timeScale === 1, 'actual replacement parent'); weak.push(new WeakRef(value)); value = null; }
        finally { Object.setPrototypeOf(Ctor, parent); }
        const returned = {};
        Object.setPrototypeOf(Ctor, function () { return returned; });
        try { check(call('schedulerParentObject', () => new Ctor()) === returned && returned._timeScale === 1, 'parent object return'); }
        finally { Object.setPrototypeOf(Ctor, parent); }
        Object.setPrototypeOf(Ctor, function () { throw sentinel; });
        try { failed = attempt('schedulerParentError', () => new Ctor()); check(failed.threw && failed.error === sentinel, 'raw parent exception'); }
        finally { Object.setPrototypeOf(Ctor, parent); }
        const writes = [], idDescriptor = Object.getOwnPropertyDescriptor(parent.prototype, '_id'), scaleDescriptor = Object.getOwnPropertyDescriptor(Ctor.prototype, '_timeScale');
        let escaped;
        Object.defineProperty(parent.prototype, '_id', { configurable: true, set(value) { escaped = this; writes.push(['id', value]); } });
        Object.defineProperty(Ctor.prototype, '_timeScale', { configurable: true, set(value) { writes.push(['scale', value === undefined ? 'undefined' : value]); } });
        try { call('schedulerSetterOrder', () => new Ctor()); equal(writes.splice(0), [['id', ''], ['scale', 'undefined'], ['scale', 1]], 'base fields, declaration writes and assignments'); }
        finally { if (scaleDescriptor) Object.defineProperty(Ctor.prototype, '_timeScale', scaleDescriptor); else delete Ctor.prototype._timeScale; }
        Object.defineProperty(Ctor.prototype, '_updates0List', { configurable: true, value: 'locked', writable: false });
        try { failed = attempt('schedulerFieldError', () => new Ctor()); check(failed.threw && failed.error instanceof TypeError && Object.hasOwn(escaped, '_timeScale') && escaped._timeScale === undefined && !Object.hasOwn(escaped, '_updates0List'), 'field failure partial state'); }
        finally { delete Ctor.prototype._updates0List; }
        const create = Object.create; let maps = 0;
        Object.create = function (prototype) { if (++maps === 2) throw sentinel; return create(prototype); };
        try { failed = attempt('schedulerMapError', () => new Ctor()); check(failed.threw && failed.error === sentinel && escaped._timeScale === 1 && escaped._hashForUpdates && escaped._hashForTimers === undefined, 'map failure partial state'); }
        finally { Object.create = create; if (idDescriptor) Object.defineProperty(parent.prototype, '_id', idDescriptor); else delete parent.prototype._id; escaped = null; }
        if (state.scheduler) {
            const old = Object.getOwnPropertyDescriptor(Ctor, Symbol.hasInstance), receiver = {};
            Object.defineProperty(Ctor, Symbol.hasInstance, { configurable: true, value(value) { check(this === Ctor, 'hasInstance public constructor receiver'); return value === receiver; } });
            try { call('schedulerHasInstance', () => Ctor.prototype.unscheduleAllWithMinPriority.call(receiver, 0)); }
            finally { if (old) Object.defineProperty(Ctor, Symbol.hasInstance, old); else delete Ctor[Symbol.hasInstance]; }
        }
        cases.construction = true;
        const flags = [], fake = { _destroyNode(immediate) { check(this === fake, 'actual destroy receiver'); flags.push(immediate); return sentinel; } };
        if (typeof jsb.Node._requestDestruction === 'function') {
            check(call('nodeDestroyBorrowed', () => nodeProto.destroy.call(fake)) === sentinel, 'raw destroy result');
            check(call('nodeImmediateBorrowed', () => nodeProto._destroyImmediate.call(fake)) === undefined, 'immediate returns undefined'); equal(flags, [false, true], 'actual destroy mode');
        }
        const calls = [], children = [{ destroy() { calls.push('first'); children.push({ destroy() { calls.push('new'); } }); } }, { destroy() { calls.push('second'); } }];
        call('nodeDestroyChildren', () => nodeProto.destroyAllChildren.call({ _children: children })); equal(calls.splice(0), ['first', 'second'], 'snapshot child count');
        const broken = [{ destroy() { calls.push('first'); delete broken[1]; } }, { destroy() { calls.push('unexpected'); } }];
        failed = attempt('nodeDestroyChildError', () => nodeProto.destroyAllChildren.call({ _children: broken })); check(failed.threw && failed.error instanceof TypeError, 'actual child list mutation error'); equal(calls.splice(0), ['first'], 'partial child destruction');
        if (typeof jsb.Node._requestDestruction === 'function') {
            const node = new cc.Node('Pending destroy'); node.active = false; director.getScene().addChild(node);
            const child = new cc.Node('Child'); child.parent = node; child.addComponent(cc.Sprite);
            const events = []; node.on(cc.Node.EventType.NODE_DESTROYED, actual => { check(actual === node, 'destroy event identity'); events.push('destroy'); });
            check(call('nodeDestroyReal', () => node.destroy()) === true && call('nodeDestroyDuplicate', () => node.destroy()) === false, 'deferred/duplicate result');
            check(events.length === 0, 'destroy event deferred');
            call('nodeCommitReal', () => jsb.Node._requestDestruction()); equal(events, ['destroy'], 'destroy event once');
            weak.push(new WeakRef(node), new WeakRef(child));
            const immediate = new cc.Node('Immediate'); immediate.active = false; director.getScene().addChild(immediate);
            check(call('nodeImmediateReal', () => immediate._destroyImmediate()) === undefined && !immediate.isValid, 'immediate invalidates once'); weak.push(new WeakRef(immediate));
            cases.nativeDestruction = true;
        }
        cases.node = true; check(!state.probed, 'no eager priority getter'); if (override && state.scheduler?.constructor?.parent) check(state.reads > 0, 'actual inherited priority getter');
        driver.action = driver.result = null; director.resume();
        const marker = jsb.fileUtils.getWritablePath() + 'scheduler-constructor-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        finish({ mode, override, cases, observations }, weak, marker, restarted);
    }
    function finish(result, weak, marker, restarted) {
        setTimeout(async () => {
            try {
                for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
                if (weak.some(value => value.deref())) throw Error('scheduler/node wrapper collection');
                result.collected = true; const id = restarted ? 1 : 0;
                jsb.fileUtils.writeStringToFile(JSON.stringify(result), marker + '.' + id + '.json'); console.log('SCHEDULER_CONSTRUCTOR ' + JSON.stringify({ id }));
                if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
            } catch (error) { console.error('SCHEDULER_CONSTRUCTOR_FAILED ' + error.stack); cc.game.end(); }
        }, 0);
    }
}
