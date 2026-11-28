function installDirectorConstructorsObserver(override) {
    const original = jsb.Node._installNativeShell, state = globalThis.__directorConstructors = { reads: 0, methodReads: 0, probed: false };
    if (original?.length !== 5) return;
    const wrapped = function (...args) {
        const setup = args[1]?.directorConstructor;
        if (setup) {
            state.component = setup.component; state.activator = setup.activator; state.lifecycle = setup.lifecycle; state.iterator = setup.iterator;
            if (override) {
                const values = new WeakMap();
                Object.defineProperty(setup.type.prototype, '_totalFrames', { configurable: true,
                    get() { ++state.reads; return values.get(this); }, set(value) { values.set(this, value); },
                });
                for (const [prototype, name] of [[setup.component.prototype, 'unscheduleAll'], [setup.activator.prototype, 'reset']]) {
                    const method = Object.getOwnPropertyDescriptor(prototype, name).value;
                    Object.defineProperty(prototype, name, { configurable: true, get() { ++state.methodReads; if (this === prototype) throw Error('Eager private method getter'); return method; } });
                }
            }
        }
        const reads = state.reads + state.methodReads, result = Reflect.apply(original, this, args); state.probed ||= reads !== state.reads + state.methodReads; return result;
    };
    Object.defineProperty(wrapped, 'length', { value: original.length }); jsb.Node._installNativeShell = wrapped;
}
function installDirectorConstructorsFixture(cc, mode, override) {
    const { director, DirectorEvent: E, Director: Ctor } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Director constructors'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('DIRECTOR_CONSTRUCTORS_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause();
        const check = (value, message) => { if (!value) throw Error(message); }, equal = (a, b, message) => check(JSON.stringify(a) === JSON.stringify(b), message + ' actual=' + JSON.stringify(a));
        const observations = [], cases = {}, weak = [], state = globalThis.__directorConstructors, sentinel = Symbol('director error'), trace = [];
        const source = value => Function.prototype.toString.call(value).includes('[native code]');
        cases.native = source(Ctor); check(cases.native === (mode === 'ON'), 'native Director constructor');
        check(Ctor.name === 'Director' && Ctor.length === 0 && Ctor.instance === director && director.constructor === Ctor && globalThis.cc.Director === Ctor, 'public singleton and constructor identity');
        const componentType = state.component || director._compScheduler.constructor, activatorType = state.activator || director._nodeActivator.constructor;
        const lifecycle = state.lifecycle || Object.getPrototypeOf(director._compScheduler.startInvoker.constructor), iterator = state.iterator || director._compScheduler.startInvoker._zero.constructor;
        const scheduler = director.getScheduler(), frames = director.getTotalFrames();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { driver.action = action; observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const replace = (owner, name, descriptor, action) => { const old = Object.getOwnPropertyDescriptor(owner, name); Object.defineProperty(owner, name, { configurable: true, ...descriptor }); try { return action(); } finally { if (old) Object.defineProperty(owner, name, old); else delete owner[name]; } };
        const retainWeak = value => { weak.push(new WeakRef(value), new WeakRef(value._compScheduler), new WeakRef(value._nodeActivator), new WeakRef(value._scheduler)); };
        const defaults = value => {
            check(!value._invalid && !value._paused && value._root === null && value._scene === null && value._loadingScene === '' && value._totalFrames === 0, 'Director scalar defaults');
            check(value._systems.length === 0 && Object.getPrototypeOf(value._persistRootNodes) === Object.prototype && Object.keys(value._persistRootNodes).length === 0, 'Director containers');
            check(value._scheduler instanceof cc.Scheduler && value._scheduler !== scheduler && value._scheduler._timeScale === 1, 'independent user scheduler');
            const comp = value._compScheduler; check(comp instanceof componentType && comp._deferredComps.length === 0 && comp._updating === false && value._nodeActivator instanceof activatorType && value._nodeActivator._activatingStack.length === 0, 'private initial state');
            for (const name of ['startInvoker', 'updateInvoker', 'lateUpdateInvoker']) {
                const invoker = comp[name]; check(invoker._invoke === director._compScheduler[name]._invoke && invoker !== director._compScheduler[name], 'invoker function and identity');
                for (const field of ['_zero', '_neg', '_pos']) check(invoker[field] instanceof iterator && invoker[field].i === 0 && invoker[field].array.length === 0, 'iterator initial state');
            }
        };
        let value = call('directorDefault', () => new Ctor('ignored')); defaults(value); check(value instanceof Ctor && value instanceof cc.EventTarget, 'Director base prototype'); retainWeak(value); value = null;
        let failed = attempt('directorCall', () => Ctor()); check(failed.threw && failed.error instanceof TypeError, 'Director requires new');
        class Derived extends Ctor { constructor() { super(); this.user = true; } }
        value = call('directorDerived', () => new Derived()); defaults(value); check(value.user && value.constructor === Derived, 'derived identity'); retainWeak(value); weak.push(new WeakRef(Derived)); value = null;
        const prototype = {}, newTarget = new Proxy(function () {}, { get(target, key, receiver) { if (key === 'prototype') { trace.push('prototype'); return prototype; } return Reflect.get(target, key, receiver); } });
        value = call('directorNewTarget', () => Reflect.construct(Ctor, [], newTarget)); defaults(value); check(Object.getPrototypeOf(value) === prototype, 'custom newTarget'); equal(trace.splice(0), ['prototype'], 'prototype once'); retainWeak(value); value = null;
        const bound = (function () {}).bind(null); value = call('directorFallbackPrototype', () => Reflect.construct(Ctor, [], bound)); defaults(value); check(Object.getPrototypeOf(value) === Object.prototype, 'fallback prototype'); retainWeak(value); value = null;
        const badTarget = new Proxy(function () {}, { get(target, key, receiver) { if (key === 'prototype') throw sentinel; return Reflect.get(target, key, receiver); } });
        failed = attempt('directorPrototypeError', () => Reflect.construct(Ctor, [], badTarget)); check(failed.threw && failed.error === sentinel, 'raw newTarget error');
        const parent = Object.getPrototypeOf(Ctor);
        Object.setPrototypeOf(Ctor, function () { check(new.target === Ctor && arguments.length === 0, 'actual super arity and newTarget'); this.parentMarker = 7; });
        try { value = call('directorForeignParent', () => new Ctor()); defaults(value); check(value.parentMarker === 7, 'foreign parent'); retainWeak(value); value = null; } finally { Object.setPrototypeOf(Ctor, parent); }
        let escaped = {};
        Object.setPrototypeOf(Ctor, function () { return escaped; });
        try { value = call('directorParentObject', () => new Ctor()); check(value === escaped, 'parent object return'); defaults(value); retainWeak(value); escaped = value = null; } finally { Object.setPrototypeOf(Ctor, parent); }
        Object.setPrototypeOf(Ctor, function () { throw sentinel; });
        try { failed = attempt('directorParentError', () => new Ctor()); check(failed.threw && failed.error === sentinel, 'raw parent error'); } finally { Object.setPrototypeOf(Ctor, parent); }
        replace(Ctor.prototype, '_root', { set() { escaped = this; throw sentinel; } }, () => { failed = attempt('directorPartialWrite', () => new Ctor()); check(failed.threw && failed.error === sentinel && escaped._compScheduler && escaped._nodeActivator && escaped._invalid === false && !Object.hasOwn(escaped, '_scheduler'), 'Director partial fields'); weak.push(new WeakRef(escaped), new WeakRef(escaped._compScheduler), new WeakRef(escaped._nodeActivator)); escaped = null; });
        replace(componentType.prototype, 'unscheduleAll', { value() { escaped = this; trace.push('component'); throw sentinel; } }, () => { failed = attempt('directorComponentError', () => new Ctor()); check(failed.threw && failed.error === sentinel && escaped._deferredComps.length === 0 && !Object.hasOwn(escaped, 'startInvoker'), 'component reset partial state'); equal(trace.splice(0), ['component'], 'component error order'); weak.push(new WeakRef(escaped)); escaped = null; });
        replace(activatorType.prototype, 'reset', { value() { escaped = this; throw sentinel; } }, () => { failed = attempt('directorActivatorError', () => new Ctor()); check(failed.threw && failed.error === sentinel && !Object.hasOwn(escaped, '_activatingStack'), 'activator error'); weak.push(new WeakRef(escaped)); escaped = null; });
        replace(lifecycle.prototype, '_zero', { set(input) { escaped = this; trace.push(input.i, input.array.length); throw sentinel; } }, () => { failed = attempt('directorInvokerError', () => new Ctor()); check(failed.threw && failed.error === sentinel && !Object.hasOwn(escaped, '_neg'), 'invoker partial state'); equal(trace.splice(0), [0, 0], 'iterator completed before invoker setter'); weak.push(new WeakRef(escaped)); escaped = null; });
        replace(iterator.prototype, 'i', { set(index) { escaped = this; trace.push(index); throw sentinel; } }, () => { failed = attempt('directorIteratorError', () => new Ctor()); check(failed.threw && failed.error === sentinel && !Object.hasOwn(escaped, 'array'), 'iterator partial state'); equal(trace.splice(0), [0], 'iterator field order'); weak.push(new WeakRef(escaped)); escaped = null; });
        const reusable = director._compScheduler.updateInvoker.constructor, invokerParent = Object.getPrototypeOf(reusable);
        Object.setPrototypeOf(reusable, function (invoke) { check(new.target === reusable && arguments.length === 1, 'private parent arguments'); this.marker = invoke; });
        try { value = call('directorInvokerParent', () => new Ctor()); check(value._compScheduler.updateInvoker.marker === director._compScheduler.updateInvoker._invoke && !Object.hasOwn(value._compScheduler.updateInvoker, '_zero'), 'actual private parent'); retainWeak(value); value = null; } finally { Object.setPrototypeOf(reusable, invokerParent); }
        const originalCall = Function.prototype.call; let calls = 0;
        replace(Function.prototype, 'call', { value: function (receiver, ...args) { if (this.name === 'unscheduleAll') ++calls; return Reflect.apply(originalCall, this, [receiver, ...args]); } }, () => { value = call('directorActualCallHook', () => new Ctor()); });
        defaults(value); check(calls === (typeof jsb.Node._installComponentFrames === 'function' ? 1 : 0), 'actual private adapter call override'); retainWeak(value); value = null;
        value = call('directorEventInstance', () => { const value = new Ctor(); value.on('ctor-event', function (arg) { check(this === value && arg === sentinel, 'independent event receiver'); trace.push('event'); }, value); value.emit('ctor-event', sentinel); if (typeof jsb.Director?._installFrameStages !== 'function') value.off('ctor-event'); return value; }); equal(trace.splice(0), ['event'], 'independent event delivery'); retainWeak(value); value = null;
        check(director.getScheduler() === scheduler && director.getTotalFrames() === frames, 'construction preserves singleton scheduler and frame');
        check(!state.probed, 'no eager constructor metadata getter'); if (override) check(state.reads > 0 && state.methodReads > 0, 'actual constructor getters');
        cases.behavior = true; driver.action = driver.result = null; escaped = failed = value = null; director.resume();
        const marker = jsb.fileUtils.getWritablePath() + 'director-constructors-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        finish({ mode, override, cases, observations }, weak, marker, restarted);
    }
    function finish(result, weak, marker, restarted) {
        setTimeout(async () => {
            try {
                for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
                const retained = weak.flatMap((value, index) => value.deref() ? [index] : []); if (retained.length) throw Error('Director collection indexes=' + retained.join());
                result.collected = true; const id = restarted ? 1 : 0;
                jsb.fileUtils.writeStringToFile(JSON.stringify(result), marker + '.' + id + '.json'); console.log('DIRECTOR_CONSTRUCTORS ' + JSON.stringify({ id }));
                if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
            } catch (error) { console.error('DIRECTOR_CONSTRUCTORS_FAILED ' + error.stack); cc.game.end(); }
        }, 0);
    }
}
