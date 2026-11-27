function installCallbackTargetFixture(cc, mode) {
    const { director, systemEvent: target } = cc, check = (ok, why) => { if (!ok) throw Error(why); };
    const native = ['ON', 'OLD'].includes(mode);
    check(Function.prototype.toString.call(target.emit).includes('[native code]') === native, 'callback target implementation');
    check(!('NativeCallbackTarget' in cc) && !('NativeCallbackTarget' in jsb) && !('CallbackInfo' in cc), 'internal class exported');
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Callback target'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('CALLBACK_TARGET_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause(); const marker = jsb.fileUtils.getWritablePath() + 'callback-target-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const key = 'callback-target-fixture', cases = {}, observations = [], trace = [], owner = {};
        const observe = (name, method, args) => { observations.push(name); check(runNativePointerCallback(target, method, args, target), 'callback API failed ' + name); };
        const callback = function selectedKernelCallback() { check(this === owner && arguments.length === 5, 'receiver/arity'); trace.push([...arguments]); };
        observe('on', 'on', [key, callback, owner]); observe('duplicate', 'on', [key, callback, owner]);
        const symbol = Symbol('arg'), large = 1n << 80n, object = {};
        observe('emit', 'emit', [key, symbol, large, object, undefined, -0]);
        check(trace.length === 1 && trace[0][0] === symbol && trace[0][1] === large && trace[0][2] === object && Object.is(trace[0][4], -0), 'raw args / duplicate');
        check(target.on(key, callback, owner) === callback && target.hasEventListener(key, callback, owner), 'on/has return');
        observe('off', 'off', [key, callback, owner]); observe('afterOff', 'emit', [key]); cases.basic = true;
        let calls = 0;
        const once = function selectedKernelOnce() { ++calls; check(!target.hasEventListener(key, once), 'once not removed'); target.emit(key); };
        target.once(key, once); observe('once', 'emit', [key]); check(calls === 1, 'once reentry'); cases.once = calls;
        const order = []; let nested = false;
        const first = function selectedKernelMutation() { order.push('a'); if (!nested) { nested = true; target.off(key, removed); target.on(key, appended); target.emit(key); } };
        const removed = () => order.push('b'), appended = () => order.push('c');
        target.on(key, first); target.on(key, removed); observe('mutation', 'emit', [key]); target.removeAll(key);
        check(order.join() === 'a,a,c', 'live array and snapshot'); cases.mutation = order;
        const dead = new cc.Node('dead callback receiver'); dead._destroyImmediate(); let invalidOnce = 0, invalidNormal = 0;
        target.once(key, function selectedInvalidOnce() { check(this === dead, 'captured once receiver'); ++invalidOnce; }, dead);
        observe('invalidOnce', 'emit', [key]);
        const invalid = () => { ++invalidNormal; }; target.on(key, invalid, dead); observe('invalidNormal', 'emit', [key]);
        check(invalidOnce === 1 && invalidNormal === 0 && !target.hasEventListener(key, invalid, dead), 'once reset before validity check');
        cases.invalid = [invalidOnce, invalidNormal];
        let oldCalls = 0, freshCalls = 0, hooks = 0, allocating = false;
        const fresh = () => { ++freshCalls; };
        target._registerOffCallback(function selectedPoolHook() { ++hooks; if (!allocating) { allocating = true; target.on(key, fresh, dead); } });
        target.once(key, () => { ++oldCalls; }); observe('poolReuse', 'emit', [key]);
        target._registerOffCallback(undefined); target.emit(key); target.removeAll(key);
        check(oldCalls === 0 && freshCalls === 0 && hooks === 2, 'off-hook reuse must affect current info.check'); cases.poolReuse = [oldCalls, freshCalls, hooks];
        const clearOrder = [];
        target.on(key, function selectedClearAndReuse() { clearOrder.push('clear'); target.clear(); target.on(key, () => clearOrder.push('new-0')); target.on(key, () => clearOrder.push('new-1')); });
        target.on(key, () => clearOrder.push('old')); observe('clearReuse', 'emit', [key]);
        check(clearOrder.join() === 'clear,new-1', 'clear/list pool reuse aliases'); target.clear(); cases.clearReuse = clearOrder;
        const values = [undefined, null, false, 0, NaN, -0, symbol, large, object];
        for (const [i, value] of values.entries()) {
            const throwing = () => { throw value; }; target.once(key, throwing); let caught = false, actual;
            try { target.emit(key); } catch (error) { caught = true; actual = error; }
            check(caught && Object.is(actual, value), 'raw exception ' + i);
            const list = target._callbackTable[key]; check(list.isInvoking === true && list.containCanceled === true, 'legacy flags after exception');
            // Explicit clear is permitted to reset the exceptional invocation.
            target.clear();
        }
        cases.errors = values.length;
        let reads = 0, checks = 0;
        target.on(key, callback, owner); let info = target._callbackTable[key].callbackInfos[0]; const originalCheck = info.check;
        Object.defineProperty(info, 'check', { configurable: true, get() { ++reads; return function selectedInfoCheck() { ++checks; return originalCheck.call(this); }; } });
        observe('checkOverride', 'emit', [key]); delete info.check; target.off(key, callback, owner);
        check(reads === 1 && checks === 1, 'info.check override'); cases.checkOverride = [reads, checks];
        // Do not keep a pooled entry alive after it is assigned to a new owner.
        info = undefined;
        const tableDescriptor = Object.getOwnPropertyDescriptor(target, '_callbackTable'), table = target._callbackTable; let tableReads = 0;
        Object.defineProperty(target, '_callbackTable', { configurable: true, get() { ++tableReads; return table; } });
        observe('tableGetter', 'emit', [key]); Object.defineProperty(target, '_callbackTable', tableDescriptor);
        check(tableReads === 2, 'guarded table getter count'); cases.tableGetter = tableReads;
        const symbolKey = Symbol('event'), numeric = [], note = () => numeric.push('x');
        target.on(7, note); target.emit('7'); target.off(7, note); target.on(symbolKey, note); target.emit(symbolKey); target.off(symbolKey, note);
        check(numeric.length === 2 && !target.hasEventListener(symbolKey), 'numeric/symbol keys'); cases.keys = numeric.length;
        class Custom extends cc.SystemEvent { emit(type) { check(type === key, 'subclass type'); ++this.count; } }
        const custom = new Custom(); custom.count = 0; custom.emit(key); check(custom.count === 1, 'subclass override overwritten'); cases.subclass = true;
        let weakTarget, weakCallback;
        (function () { const receiver = new cc.SystemEvent(); receiver.self = receiver; const fn = () => receiver; receiver.on(key, fn); weakTarget = new WeakRef(receiver); weakCallback = new WeakRef(fn); })();
        cc.input._eventTarget.clear();
        for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve)); jsb.garbageCollect(); }
        // Legacy active pool slots can retain callbacks until pool reuse.
        const collected = !weakTarget.deref() && !weakCallback.deref(); if (native) check(collected, 'active target/callback cycle retained by a global pool');
        target.clear(); observe('afterClear', 'emit', [key]);
        console.log('CALLBACK_TARGET ' + JSON.stringify({ mode, native, observations, cases, collected }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
