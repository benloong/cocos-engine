function installEventTargetFixture(cc, mode, touchProfile, preexpose) {
    const { director, input } = cc, native = mode === 'ON', restart = ['ON', 'OLD'].includes(mode);
    const check = (ok, why) => { if (!ok) throw Error(why); };
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Native EventTarget'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('EVENT_TARGET_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause(); const marker = jsb.fileUtils.getWritablePath() + 'event-target-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const cases = {}, states = {}, observations = []; let result;
        const driver = { invoke() { try { result = { value: Reflect.apply(this.method, this.owner, this.args) }; } catch (error) { result = { threw: true, error }; } } };
        const attempt = (name, owner, method, args = []) => { driver.owner = owner; driver.method = method; driver.args = args; observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return result; };
        const call = (name, owner, method, args = []) => { const answer = attempt(name, owner, method, args); if (answer.threw) throw answer.error; return answer.value; };
        const inspect = owner => typeof inspectNativeCallbacks === 'function' ? inspectNativeCallbacks(owner) : { owned: false, privateTable: false, privateArrays: 0 };
        const Ctor = cc.EventTarget, mt = input._mouseInput._ccprivate$_eventTarget, tt = input._touchInput._ccprivate$_eventTarget;
        states.publicConstructor = Ctor === jsb.EventTarget; check(states.publicConstructor === native, 'constructor selection');
        states.mouse = inspect(mt).privateTable; states.touch = inspect(tt).privateTable;
        states.mouseArrays = inspect(mt).privateArrays ?? 0; states.touchArrays = inspect(tt).privateArrays ?? 0;
        check(states.mouse === (native && !preexpose) && states.touch === native, 'source table projected during bootstrap');
        check(states.mouseArrays === (native && !preexpose ? 6 : 0) && states.touchArrays === (native && touchProfile ? 4 : 0), 'source arrays are not canonical C++ storage');
        if (preexpose) {
            const saved = globalThis.__eventTargetAliases;
            check(saved.target === mt && saved.table === mt._callbackTable && saved.list === saved.table['mouse-move'] && saved.infos === saved.list.callbackInfos && saved.info === saved.infos[0] && saved.callback === saved.info.callback, 'aliases retained before bootstrap');
        }
        cases.classShape = [Ctor.name, Ctor.length, Object.getOwnPropertyNames(Ctor.prototype), Object.getOwnPropertyDescriptor(Ctor, 'prototype').writable];
        cases.methods = Object.getOwnPropertyNames(Ctor.prototype).filter(name => name !== 'constructor').map(name => {
            const descriptor = Object.getOwnPropertyDescriptor(Ctor.prototype, name);
            return [name, descriptor.value.length, descriptor.writable, descriptor.enumerable, descriptor.configurable];
        });
        const target = call('construct', Reflect, Reflect.construct, [Ctor, []]);
        states.fresh = inspect(target).privateTable; check(states.fresh === native, 'fresh native storage');
        class Derived extends Ctor { constructor(...args) { super(...args); this.marker = 7; } }
        const derived = call('derived', Reflect, Reflect.construct, [Derived, [1, 2]]);
        check(derived instanceof Derived && derived instanceof Ctor && derived.marker === 7, 'derived identity'); cases.derived = true;
        const prototype = {}, expected = {}, sentinel = Symbol('raw error'); let reads = 0;
        const newTarget = new Proxy(function NewTarget() {}, { get(owner, key) { if (key === 'prototype') { ++reads; return prototype; } return Reflect.get(owner, key); } });
        const reflected = call('newTarget', Reflect, Reflect.construct, [Ctor, [], newTarget]);
        check(reads === 1 && Object.getPrototypeOf(reflected) === prototype && inspect(reflected).privateTable === native, 'newTarget prototype'); cases.prototypeReads = reads;
        const parent = Object.getPrototypeOf(Ctor), trace = [];
        try {
            Object.setPrototypeOf(Ctor, function CustomSuper(...args) { trace.push(args.join(',')); return expected; });
            const returned = call('dynamicSuper', Reflect, Reflect.construct, [Ctor, [3, 4]]);
            check(returned === expected && Object.hasOwn(expected, '_callbackTable'), 'replacement super result');
            Object.setPrototypeOf(Ctor, function ThrowSuper() { throw sentinel; });
            check(attempt('superError', Reflect, Reflect.construct, [Ctor, []]).error === sentinel, 'raw super exception');
            Object.setPrototypeOf(Ctor, function FrozenSuper() { return Object.freeze({}); });
            check(attempt('frozenSuper', Reflect, Reflect.construct, [Ctor, []]).error instanceof TypeError, 'frozen super result');
            let definitions = 0; const proxy = new Proxy({}, { defineProperty(owner, key, descriptor) { ++definitions; return Reflect.defineProperty(owner, key, descriptor); } });
            Object.setPrototypeOf(Ctor, function ProxySuper() { return proxy; });
            check(call('proxySuper', Reflect, Reflect.construct, [Ctor, []]) === proxy && definitions === 1, 'extra proxy field probe or definition');
            const iterator = Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator); let iteration = 0, iterated;
            try {
                Object.setPrototypeOf(Ctor, function IteratorSuper(...args) { check(args.length === 1 && args[0] === 91, 'super iterator values'); });
                Object.defineProperty(Array.prototype, Symbol.iterator, { configurable: true, writable: true, value: function () {
                    ++iteration; let index = 0; return { next() { return index++ ? { done: true } : { value: 91, done: false }; } };
                } });
                // Avoid the probe's own argument-list spread while the global iterator is overridden.
                const invoke = () => { iterated = new Ctor(1, 2); };
                call('superIterator', undefined, invoke);
            } finally { Object.defineProperty(Array.prototype, Symbol.iterator, iterator); }
            check(iteration === 1 && Object.hasOwn(iterated, '_callbackTable'), 'rest array iterator count'); cases.iterator = iteration;
            cases.proxyDefinitions = definitions;
        } finally { Object.setPrototypeOf(Ctor, parent); }
        cases.superTrace = trace;
        check(attempt('callWithoutNew', undefined, Ctor).error instanceof TypeError, 'class callable');
        const callback = () => {}, raw = [];
        for (const owner of [undefined, null, 2, true, 'x', Symbol('receiver'), 1n]) {
            const answer = attempt('strictWrite', owner, Ctor.prototype._registerOffCallback, [callback]); raw.push(answer.error instanceof TypeError);
        }
        check(raw.every(Boolean), 'strict primitive write receiver'); cases.strict = raw;
        const borrowed = [];
        for (const owner of [{}, { _callbackTable: null }, { _callbackTable: undefined }, 2]) {
            for (const [method, args] of [['clear', []], ['removeAll', [{}]], ['hasEventListener', ['missing']], ['emit', ['missing']], ['off', ['missing']]]) {
                const answer = attempt('borrowedEmpty', owner, Ctor.prototype[method], args);
                check(!answer.threw, 'borrowed empty ' + method); borrowed.push(answer.value === false ? false : true);
            }
        }
        cases.borrowed = borrowed;
        const getter = Object.getOwnPropertyDescriptor(Number.prototype, '_callbackTable'), setter = Object.getOwnPropertyDescriptor(Number.prototype, '_offCallback'); let got, set;
        try {
            Object.defineProperty(Number.prototype, '_callbackTable', { configurable: true, get() { 'use strict'; got = this; return Object.create(null); } });
            Object.defineProperty(Number.prototype, '_offCallback', { configurable: true, set(value) { 'use strict'; set = [this, value]; } });
            call('primitiveGet', 23, Ctor.prototype.emit, ['event']); call('primitiveSet', 29, Ctor.prototype._registerOffCallback, [callback]);
        } finally {
            if (getter) Object.defineProperty(Number.prototype, '_callbackTable', getter); else delete Number.prototype._callbackTable;
            if (setter) Object.defineProperty(Number.prototype, '_offCallback', setter); else delete Number.prototype._offCallback;
        }
        check(got === 23 && set[0] === 29 && set[1] === callback, 'raw primitive accessor receivers'); cases.primitiveAccessors = true;
        let calls = 0; const receiver = {}, symbol = Symbol('event'), payload = Symbol('payload');
        const listener = function (value) { check(this === receiver && value === payload, 'callback raw values'); ++calls; };
        call('on', target, target.on, [symbol, listener, receiver]); call('emit', target, target.emit, [symbol, payload]);
        states.array = inspect(target).privateArrays === 1; check(states.array === native, 'public listener array projected'); cases.calls = calls;
        call('once', target, target.once, ['once', () => ++calls]); target.emit('once'); target.emit('once'); check(calls === 2, 'once');
        const table = target._callbackTable, list = table[symbol], infos = list.callbackInfos;
        const direct = () => ++calls; infos[0].callback = direct; call('projectedEmit', target, target.emit, [symbol]);
        check(calls === 3 && table === target._callbackTable && list === table[symbol] && infos === list.callbackInfos, 'projected identity and mutation'); cases.projection = true;
        // Source tables remain private until this explicit access. Retained aliases stay live.
        const sourceTable = mt._callbackTable, sourceList = sourceTable['mouse-move'], sourceInfos = sourceList.callbackInfos, original = sourceInfos[0].callback;
        let sourceCalls = 0; sourceInfos[0].callback = () => ++sourceCalls;
        call('sourceEmit', mt, mt.emit, ['mouse-move', {}]); sourceInfos[0].callback = original;
        check(sourceCalls === 1 && sourceTable === mt._callbackTable && sourceList === sourceTable['mouse-move'], 'source aliases'); cases.sourceAlias = true;
        let weakOwner, weakCallback;
        (function () { const owner = new Ctor(), callback = () => owner; owner.on('cycle', callback); weakOwner = new WeakRef(owner); weakCallback = new WeakRef(callback); })();
        for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve)); jsb.garbageCollect(); }
        cases.collected = !weakOwner.deref() && !weakCallback.deref();
        if (native) check(cases.collected, 'generic target callback cycle');
        const id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, touchProfile, preexpose, states, cases, observations }), marker + '.' + id + '.json'); console.log('EVENT_TARGET ' + JSON.stringify({ id }));
        if (restart && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
