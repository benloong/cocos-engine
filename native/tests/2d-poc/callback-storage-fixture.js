function installCallbackStorageFixture(cc, mode) {
    const { director } = cc, native = ['ON', 'OLD'].includes(mode);
    const check = (ok, why) => { if (!ok) throw Error(why); };
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Callback storage'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('CALLBACK_STORAGE_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause(); const marker = jsb.fileUtils.getWritablePath() + 'callback-storage-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const cases = {}, storage = {}, observations = []; let result;
        const inspect = owner => typeof inspectNativeCallbacks === 'function' ? inspectNativeCallbacks(owner) : { owned: false, privateTable: false, slots: 0 };
        const driver = { invoke() { try { result = { value: Reflect.apply(this.method, this.owner, this.args) }; } catch (error) { result = { threw: true, error }; } } };
        const attempt = (name, owner, method, args = []) => { driver.owner = owner; driver.method = method; driver.args = args; observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), 'storage probe ' + name); return result; };
        const call = (name, owner, method, args = []) => { const value = attempt(name, owner, method, args); if (value.threw) throw value.error; return value.value; };
        const target = new cc.SystemEvent(), receiver = {}, symbol = Symbol('argument'), big = 1n << 200n, object = {}, trace = [];
        const selected = function selectedPrivateCallback(a, b, c, d, e) { check(this === receiver && arguments.length === 5 && a === symbol && b === big && c === object && d === undefined && Object.is(e, -0), 'private callback raw values'); trace.push('selected'); };
        storage.initial = inspect(target).privateTable;
        if ('__storageBootstrapPushCalls' in globalThis) globalThis.__storageBootstrapCallback = selected;
        storage.facade = typeof Object.getOwnPropertyDescriptor(target, '_callbackTable').get === 'function';
        check(storage.facade === native, 'native storage facade');
        check(storage.initial === native, 'new target owns native storage');
        call('on', target, target.on, ['private', selected, receiver]); call('duplicate', target, target.on, ['private', selected, receiver]);
        const bootstrapPushCalls = globalThis.__storageBootstrapPushCalls; delete globalThis.__storageBootstrapCallback;
        if (bootstrapPushCalls !== undefined) check(bootstrapPushCalls === 1, 'bootstrap push override was bypassed');
        check(target.hasEventListener('private', selected, receiver), 'private query');
        call('emit', target, target.emit, ['private', symbol, big, object, undefined, -0]);
        storage.afterEmit = inspect(target).privateTable; check(storage.afterEmit === native && trace.join() === 'selected', 'private dispatch projected or duplicated');
        call('off', target, target.off, ['private', selected, receiver]); call('empty', target, target.emit, ['private']);
        call('remove', target, target.removeAll, ['private']); storage.afterRemove = inspect(target).privateTable;
        check(storage.afterRemove === native && (!native || inspect(target).slots === 0), 'native table erase'); cases.basic = trace;
        const keys = [], keyed = new cc.SystemEvent(), eventSymbol = Symbol('event');
        const key = { [Symbol.toPrimitive](hint) { keys.push(hint); return eventSymbol; } }; let keyedCalls = 0;
        call('coercibleKey', keyed, keyed.on, [key, () => ++keyedCalls]); call('symbolEmit', keyed, keyed.emit, [eventSymbol]);
        keyed.off(eventSymbol); check(keyedCalls === 1, 'symbol property key'); cases.keyHints = keys;
        // Projection during ToPropertyKey must not repeat the conversion.
        const during = new cc.SystemEvent(), hints = [];
        const projectingKey = { [Symbol.toPrimitive](hint) { hints.push(hint); void during._callbackTable; return 'during'; } };
        let duringCalls = 0; call('keyProjection', during, during.on, [projectingKey, () => ++duringCalls]); during.emit('during');
        check(duringCalls === 1 && hints.length === 3 && hints.every(hint => hint === 'string'), 'projection coerced property key twice'); cases.projectionHints = hints;
        const mutation = new cc.SystemEvent(), order = []; let nested = false;
        const removed = () => order.push('removed');
        mutation.on('m', function selectedProjectingCallback() {
            order.push('a'); if (nested) return; nested = true;
            const table = mutation._callbackTable, list = table.m;
            check(Array.isArray(list.callbackInfos) && Object.keys(list).join() === 'callbackInfos,isInvoking,containCanceled', 'projected list shape');
            list.callbackInfos[1].callback = () => order.push('changed'); mutation.off('m', removed); mutation.on('m', () => order.push('new')); mutation.emit('m');
        });
        mutation.on('m', () => order.push('original')); mutation.on('m', removed);
        call('midDispatchProjection', mutation, mutation.emit, ['m']);
        check(order.join() === 'a,a,changed,new,changed', 'projection lost live array or captured length'); check(!inspect(mutation).privateTable, 'explicit projection state'); cases.mutation = order;
        const reused = new cc.SystemEvent(), alias = [];
        reused.on('r', function selectedPrivateClear() { alias.push('clear'); reused.clear(); reused.on('r', () => alias.push('new-0')); reused.on('r', () => alias.push('new-1')); });
        reused.on('r', () => alias.push('old')); call('privateClearReuse', reused, reused.emit, ['r']);
        check(alias.join() === 'clear,new-1', 'private list pool identity'); storage.afterClearReuse = inspect(reused).privateTable; check(storage.afterClearReuse === native, 'native pool reuse projected'); cases.alias = alias;
        const replacement = new cc.SystemEvent(); let replacedCalls = 0;
        replacement.on('x', () => ++replacedCalls); const prior = replacement._callbackTable;
        replacement._callbackTable = Object.create(null); call('replacement', replacement, replacement.emit, ['x']);
        replacement._callbackTable = prior; call('restore', replacement, replacement.emit, ['x']); check(replacedCalls === 1, 'table setter replacement'); cases.replacement = true;
        const indexed = new cc.SystemEvent(), numbers = []; for (const name of ['10', '2', 'alpha', '1']) indexed.on(name, () => {});
        // Removing by target and clear preserve numeric-key enumeration order.
        const indexedTable = indexed._callbackTable; check(Object.keys(indexedTable).join() === '1,2,10,alpha', 'projected numeric key order');
        const hookOwner = {}; for (const name of Object.keys(indexedTable)) numbers.push(name); indexed.removeAll(hookOwner); indexed.clear(); cases.keys = numbers;
        const pushTarget = new cc.SystemEvent(), savedPush = Array.prototype.push; let visibleInfo = false;
        const pushed = () => {};
        try {
            Array.prototype.push = function (...values) {
                if (values[0]?.callback === pushed) { check(values[0].target === receiver && values[0].once === false, 'user push info shape'); visibleInfo = true; }
                return Reflect.apply(savedPush, this, values);
            };
            call('pushOverride', pushTarget, pushTarget.on, ['push', pushed, receiver]);
        } finally { Array.prototype.push = savedPush; }
        check(visibleInfo, 'user push saw an unprojected argument'); pushTarget.clear(); cases.pushOverride = true;
        const indexedPush = new cc.SystemEvent(), inheritedCallback = () => {}, priorIndex = Object.getOwnPropertyDescriptor(Array.prototype, '0'); let inheritedWrites = 0;
        try {
            Object.defineProperty(Array.prototype, '0', { configurable: true, set(value) {
                if (value?.callback === inheritedCallback) ++inheritedWrites;
                Object.defineProperty(this, '0', { configurable: true, enumerable: true, writable: true, value });
            } });
            call('inheritedPush', indexedPush, indexedPush.on, ['index', inheritedCallback]);
        } finally { if (priorIndex) Object.defineProperty(Array.prototype, '0', priorIndex); else delete Array.prototype[0]; }
        check(inheritedWrites === 1, 'native array push skipped inherited index setter'); indexedPush.clear(); cases.inheritedPush = inheritedWrites;
        let weakTarget, weakCallback;
        (function () { const owner = new cc.SystemEvent(); owner.self = owner; const callback = () => owner; owner.on('cycle', callback); weakTarget = new WeakRef(owner); weakCallback = new WeakRef(callback); })();
        cc.input._eventTarget.clear();
        for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve)); jsb.garbageCollect(); }
        const collected = !weakTarget.deref() && !weakCallback.deref(); if (native) check(collected, 'private roots retained owner/callback cycle');
        const symbolMap = new WeakMap(), weakSymbols = []; let symbolWeakKeys = true;
        try { symbolMap.set(Symbol('capability'), {}); } catch { symbolWeakKeys = false; }
        if (symbolWeakKeys) {
            for (const variant of ['key', 'target', 'projected']) {
                (function () {
                    const owner = new cc.SystemEvent(), symbol = Symbol(variant);
                    owner.on(variant === 'target' ? 'weak target' : symbol, () => {}, variant === 'target' ? symbol : undefined);
                    if (variant === 'projected') void owner._callbackTable;
                    symbolMap.set(symbol, owner); weakSymbols.push([new WeakRef(owner), new WeakRef(symbol), variant]);
                })();
            }
            cc.input._eventTarget.clear();
            for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve)); jsb.garbageCollect(); }
            if (native) for (const [owner, symbol, variant] of weakSymbols) check(!owner.deref() && !symbol.deref(), 'native Symbol ' + variant + ' retained a WeakMap owner cycle');
        }
        cases.symbolWeakKeys = symbolWeakKeys;
        const retained = new cc.SystemEvent(); let alive, retainedCalls = 0;
        (function () { const callback = () => ++retainedCalls; retained.on('held', callback); alive = new WeakRef(callback); })();
        for (let i = 0; i < 3; ++i) { await new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve)); jsb.garbageCollect(); }
        call('retainedCallback', retained, retained.emit, ['held']); check(retainedCalls === 1 && alive.deref(), 'weak C++ handle lost a live callback'); retained.clear(); cases.retained = true;
        const id = restarted ? 1 : 0;
        check(jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, cases, storage, observations, collected, bootstrapPushCalls }), marker + '.' + id + '.json'), 'storage result file'); console.log('CALLBACK_STORAGE ' + JSON.stringify({ id }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
