function installInputAPIFixture(cc, mode) {
    const { director, input } = cc, check = (ok, why) => { if (!ok) throw Error(why); };
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Native Input API'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('INPUT_API_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause(); const native = mode === 'ON', measured = typeof jsb.Director?._installInputDispatch === 'function';
        const marker = jsb.fileUtils.getWritablePath() + 'input-api-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        check(!!globalThis.__nativeInputAPI === native, 'Input API capability');
        const target = input._eventTarget, type = 'input-api-probe', cases = {}, fidelity = {}, observations = [], trace = [];
        for (const name of ['on', 'once', 'off']) check(input[name] === Object.getPrototypeOf(input)[name] && !Object.keys(input).includes(name), 'public method prototype/enumeration ' + name);
        const observe = (name, object, method, args, receiver = object) => {
            observations.push(name); check(runNativePointerCallback(object, method, args, receiver), 'host call failed ' + name);
        };
        const seeded = !!globalThis.__inputAPISeed;
        if (seeded) { target.emit('input-api-bootstrap'); check(globalThis.__inputAPISeed.calls === 1, 'initial listeners were not migrated'); target.removeAll('input-api-bootstrap'); }
        const owner = {}, callback = function selectedInputAPI() { check(this === owner && arguments.length === 5, 'callback receiver/arity'); trace.push([...arguments]); };
        observe('on', input, 'on', [type, callback, owner]); observe('duplicate', input, 'on', [type, callback, owner]);
        check(input.on(type, callback, owner) === callback && target.hasEventListener(type, callback, owner), 'on return and duplicate identity');
        observe('has', target, 'hasEventListener', [type, callback, owner]);
        const symbol = Symbol('argument'), large = (9007199254740993n << 32n) + 7n, object = {}, values = [symbol, large, object, undefined, -0];
        observe('emitRaw', target, 'emit', [type, ...values, 'ignored']);
        check(trace.length === 1 && trace[0][2] === object && trace[0][3] === undefined && Object.is(trace[0][4], -0), 'object/undefined/-0 arguments');
        fidelity.symbol = trace[0][0] === symbol; fidelity.bigint = trace[0][1] === large;
        if (native || !measured) check(fidelity.symbol && fidelity.bigint, 'raw scalar argument fidelity');
        observe('off', input, 'off', [type, callback, owner]); observe('emitEmpty', target, 'emit', [type]);
        check(!target.hasEventListener(type) && trace.length === 1, 'off'); cases.onOff = true;
        let objectCalls = 0, nameReads = 0;
        const body = args => { check(args.length === 5 && args[0] === object, 'object callback arguments'); ++objectCalls; };
        const objectCallback = { get name() { ++nameReads; return 'object-callback'; },
            apply(receiver, args) { check(receiver === owner, 'object apply receiver'); body(args); },
            call(receiver, ...args) { check(receiver === owner, 'object call receiver'); body(args); } };
        input.on(type, objectCallback, owner); observe('objectCallback', target, 'emit', [type, object]); input.off(type, objectCallback, owner);
        check(objectCalls === 1 && nameReads === (measured ? 1 : 0), 'non-function callback/name behavior'); cases.objectCallback = objectCalls;
        trace.length = 0; let hookCalls = 0, onceCalls = 0;
        observe('offCallback', target, '_registerOffCallback', [function selectedAPIOffHook() { check(this === target, 'hook this'); ++hookCalls; trace.push('hook'); }]);
        const once = function selectedAPIOnce() { ++onceCalls; trace.push('once'); check(!target.hasEventListener(type, once), 'once removed before callback'); };
        check(input.once(type, once) === once, 'once return'); observe('onceEmit', target, 'emit', [type]);
        observe('afterOnce', target, 'emit', [type]);
        check(onceCalls === 1 && hookCalls === 1 && trace.join() === 'hook,once', 'once and off hook order');
        target._registerOffCallback(undefined); cases.once = trace.slice();
        const originalHas = target.hasEventListener; let hasReads = 0, hasCalls = 0;
        Object.defineProperty(target, 'hasEventListener', { configurable: true, get() { ++hasReads; return function selectedAPIHasOverride(...args) { ++hasCalls; return Reflect.apply(originalHas, this, args); }; } });
        observe('hasOverride', input, 'on', [type, callback, owner]);
        check(hasReads === 1 && hasCalls === 1, 'dynamic has lookup');
        Object.defineProperty(target, 'hasEventListener', { configurable: true, writable: true, enumerable: true, value: originalHas });
        input.off(type, callback, owner); cases.hasOverride = [hasReads, hasCalls];
        const removeAll = target.removeAll; let removeCalls = 0;
        target.removeAll = function selectedAPIRemoveAll(receiver) { check(this === target && receiver === owner, 'removeAll receiver/args'); ++removeCalls; return object; };
        check(target.targetOff(owner) === undefined && removeCalls === 1, 'targetOff discards overridden return'); target.removeAll = removeAll;
        const destination = Object.getOwnPropertyDescriptor(input, '_eventTarget'); let targetReads = 0;
        const fake = { on: function selectedAPIFakeOn(...args) { check(this === fake && args[0] === type && args[1] === callback && args[2] === owner, 'target method receiver/args'); return object; } };
        Object.defineProperty(input, '_eventTarget', { configurable: true, get() { ++targetReads; return fake; } });
        check(input.on(type, callback, owner) === callback && targetReads === 1, 'public on ignores target method return');
        Object.defineProperty(input, '_eventTarget', destination); cases.destination = true;
        const foreign = { _eventTarget: fake }; check(input.on.call(foreign, type, callback, owner) === callback, 'borrowed public on');
        const foreignTarget = new cc.EventTarget();
        target.on.call(foreignTarget, type, callback, owner); foreignTarget.emit(type, 1);
        check(trace.at(-1)[0] === 1, 'borrowed target on'); foreignTarget.off(type, callback, owner); cases.borrowed = true;
        const symbolType = Symbol('event-type'); let symbolCalls = 0;
        const symbolCallback = () => { ++symbolCalls; };
        target.on(symbolType, symbolCallback); target.emit(symbolType); target.off(symbolType, symbolCallback);
        check(symbolCalls === 1 && !target.hasEventListener(symbolType), 'unsupported type retains generic target'); cases.symbolType = true;
        let nulCalls = 0; const nulType = type + '\0suffix';
        input.on(nulType, () => { ++nulCalls; }); target.emit(nulType); target.removeAll(nulType);
        check(nulCalls === 1 && !target.hasEventListener(nulType), 'embedded NUL event key'); cases.nulType = true;
        const off = Object.getPrototypeOf(target).off, callDescriptor = Object.getOwnPropertyDescriptor(off, 'call'); let offReads = 0;
        Object.defineProperty(off, 'call', { configurable: true, get() { ++offReads; return function selectedOriginalOffCall(...args) { check(this === off, 'original.call this'); return Reflect.apply(off, args[0], args.slice(1)); }; } });
        try { input.on(type, callback, owner); observe('originalCallOverride', input, 'off', [type, callback, owner]); }
        finally { if (callDescriptor) Object.defineProperty(off, 'call', callDescriptor); else delete off.call; }
        check(offReads === (measured ? 1 : 0), 'original.call getter count'); cases.originalCall = true;
        const tableDescriptor = Object.getOwnPropertyDescriptor(target, '_callbackTable'), table = target._callbackTable; let tableReads = 0;
        Object.defineProperty(target, '_callbackTable', { configurable: true, get() { ++tableReads; return table; } });
        target.hasEventListener(type); const beforeOff = tableReads; target.off(type, callback, owner);
        check(beforeOff === 2 && tableReads === 4, 'legacy table getter order');
        Object.defineProperty(target, '_callbackTable', tableDescriptor); cases.tableReads = tableReads;
        let inheritedCalls = 0; const inherited = new cc.EventTarget(), inheritedCallback = () => { ++inheritedCalls; };
        const inheritedType = type + '-inherited'; inherited.on(inheritedType, inheritedCallback); const prototype = Object.getPrototypeOf(table);
        Object.setPrototypeOf(table, { [inheritedType]: inherited._callbackTable[inheritedType] });
        try { target.emit(inheritedType); } finally { Object.setPrototypeOf(table, prototype); inherited.clear(); }
        check(inheritedCalls === 1, 'legacy inherited callback list'); cases.inherited = true;
        const order = []; let nested = false;
        const mutate = function selectedAPIMutate() { order.push('a'); if (!nested) { nested = true; input.off(type, removed); input.on(type, added); target.emit(type); } };
        const removed = () => order.push('b'), added = () => order.push('c');
        input.on(type, mutate); input.on(type, removed); observe('reentry', target, 'emit', [type]);
        target.removeAll(type); check(order.join() === 'a,a,c', 'reentry snapshot'); cases.reentry = order;
        const errorValues = [undefined, null, false, 0, NaN, -0, symbol, large, object];
        for (const [i, value] of errorValues.entries()) {
            const failing = () => { throw value; }; input.on(type, failing); let caught = false, actual;
            try { target.emit(type); } catch (error) { caught = true; actual = error; } input.off(type, failing);
            check(caught && Object.is(actual, value), 'explicit emit error identity ' + i);
        }
        cases.errors = errorValues.length;
        const contacts = [], contactCallback = (touch, event) => { contacts.push([touch, event]); };
        cc.systemEvent.on('touch-start', contactCallback);
        const contactEvents = [{ touch: symbol }, { touch: large }];
        for (const event of contactEvents) target.emit('touch-start', event);
        cc.systemEvent.off('touch-start', contactCallback);
        check(contacts.length === 2 && contacts.every((row, i) => row[1] === contactEvents[i]), 'compatibility event identity');
        fidelity.contactSymbol = contacts[0][0] === symbol; fidelity.contactBigint = contacts[1][0] === large;
        if (native || mode === 'OLD' || !measured) check(fidelity.contactSymbol && fidelity.contactBigint, 'compatibility raw touch value');
        const event = { type }, routed = function selectedAPIRouted(value) { check(value === event, 'source event identity'); };
        input.on(type, routed); observe('inputEmit', input, '_emitEvent', [event]); input.off(type, routed);
        observe('inputEmitEmpty', input, '_emitEvent', [event]); cases.inputEmit = true;
        if (measured) {
            class Flags extends cc.Component {} cc._decorator.ccclass('InputAPIFlags')(Flags);
            const host = new cc.Node('flags'), component = host.addComponent(Flags), flags = component._objFlags;
            const descriptor = Object.getOwnPropertyDescriptor(component, '_objFlags'); let reads = 0;
            Object.defineProperty(component, '_objFlags', { configurable: true, get() { ++reads; return flags; } });
            input.on(type, callback, component); check(reads === 1, 'registration must not add validity reads');
            if (descriptor) Object.defineProperty(component, '_objFlags', descriptor); else delete component._objFlags;
            input.off(type, callback, component); host._destroyImmediate();
        }
        let receiverWeak, callbackWeak;
        (function () { const receiver = {}; const fn = function selectedAPICycle() { return receiver; }; receiver.fn = fn; receiver.self = receiver; input.on(type, fn, receiver); receiverWeak = new WeakRef(receiver); callbackWeak = new WeakRef(fn); })();
        const collect = async () => { for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve)); jsb.garbageCollect(); } };
        await collect(); check(receiverWeak.deref() && callbackWeak.deref(), 'registered listener must be retained');
        observe('targetOff', target, 'targetOff', [receiverWeak.deref()]); await collect();
        check(!receiverWeak.deref() && !callbackWeak.deref(), 'removed listener cycle retained'); cases.gc = true;
        observe('clear', target, 'clear', []); observe('afterClear', target, 'emit', [type]);
        check(!target.hasEventListener(type), 'clear');
        if (native) for (const name of ['on', 'once', 'off']) {
            check(input[name].name === name && input[name].length === 3, 'public function reflection ' + name);
            let threw = false; try { Reflect.construct(input[name], []); } catch (error) { threw = error instanceof TypeError; } check(threw, 'public method constructor ' + name);
        }
        console.log('INPUT_API ' + JSON.stringify({ mode, native, seeded, observations, cases, fidelity }));
        if (['ON', 'OLD'].includes(mode) && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
