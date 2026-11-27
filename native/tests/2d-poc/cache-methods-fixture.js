function installCacheMethodsFixture(cc, mode) {
    const { director, input } = cc, native = ['ON', 'OLD'].includes(mode);
    const check = (ok, why) => { if (!ok) throw Error(why); };
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Cache methods'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('CACHE_METHODS_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause(); const marker = jsb.fileUtils.getWritablePath() + 'cache-methods-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const mouse = input._mouseInput._ccprivate$_cache, touch = input._touchInput._ccprivate$_cache;
        const observations = [], cases = {}, fixes = {}; let result;
        const driver = { invoke() { try { result = { value: Reflect.apply(this.method, this.receiver, this.args) }; } catch (error) { result = { threw: true, error }; } },
            construct() { try { result = { value: Reflect.construct(this.method, []) }; } catch (error) { result = { threw: true, error }; } } };
        const attempt = (name, method, receiver, args = [], construct = false) => {
            driver.method = method; driver.receiver = receiver; driver.args = args; observations.push(name);
            check(runNativePointerCallback(driver, construct ? 'construct' : 'invoke', [], driver), 'cache probe ' + name); return result;
        };
        const call = (name, method, receiver, args = []) => { const value = attempt(name, method, receiver, args); if (value.threw) throw value.error; check(value.value === undefined, 'void result'); };
        const entry = () => ({ type: null, mouseEvent: {} });
        const symbol = Symbol('payload'), big = 1n << 150n;
        const foreign = { _ccprivate$_events: [], _ccprivate$_length: 0n };
        call('borrowedMouse', mouse.push, foreign, [symbol, { x: big, [symbol]: big }]);
        check(foreign._ccprivate$_length === 1n && foreign._ccprivate$_events[0].type === symbol && foreign._ccprivate$_events[0].mouseEvent[symbol] === big, 'foreign mouse raw fields');
        const seen = []; call('bigCount', mouse.forEach, foreign, [function (row) { 'use strict'; check(this === undefined, 'visitor receiver'); seen.push(row.type === symbol); }]);
        check(seen.join() === 'true', 'BigInt iteration'); cases.borrowed = true;
        const order = [], incoming = new Proxy([{ get identifier() { order.push('identifier'); return big; }, clientX: 7 }], {
            get(target, name, receiver) { if (name === 'length' || name === '0') order.push('source:' + name); return Reflect.get(target, name, receiver); },
        });
        const contacts = { _ccprivate$_events: [], _ccprivate$_length: 0 };
        call('borrowedTouch', touch.push, contacts, ['touch-move', incoming, symbol]);
        check(contacts._ccprivate$_length === 1 && contacts._ccprivate$_events[0].changedTouches[0].identifier === big && contacts._ccprivate$_events[0].windowId === symbol, 'touch raw fields');
        cases.touchOrder = order;
        const reset = [], payload = {};
        for (const name of ['x', 'y', 'xDelta', 'yDelta', 'button', 'windowId', 'wheelDeltaX', 'wheelDeltaY']) Object.defineProperty(payload, name, { set(value) { check(value === 0, 'reset value'); reset.push(name); } });
        call('reset', mouse.push, { _ccprivate$_events: [{ type: null, mouseEvent: payload }], _ccprivate$_length: 0 }, ['mouse-move', null]);
        check(reset.join() === 'yDelta,xDelta,y,x,wheelDeltaY,wheelDeltaX,windowId,button', 'right associative reset'); cases.reset = reset;
        const originalAssign = Object.assign, trace = [];
        try {
            Object.assign = function (target, source) { check(this === Object, 'assign receiver'); trace.push('assign'); return Reflect.apply(originalAssign, this, [target, source]); };
            call('assignOverride', mouse.push, { _ccprivate$_events: [entry()], _ccprivate$_length: 0 }, ['mouse-move', { get x() { trace.push('x'); return big; } }]);
        } finally { Object.assign = originalAssign; }
        check(trace.join() === 'assign,x', 'assign override order'); cases.assign = trace;
        const comparisons = [[big, big + 1n], [big, String(big + 1n)], [big, String(big - 1n)], [1n, 1.5], [0.5, 1n], [-1n, -0.5],
            [-1.5, -1n], [Infinity, big], [-Infinity, -big], [0n, NaN], [0n, 'invalid'], ['10', '2'], ['2', '10'], ['\ud800', '\ud801'], [big, 2 ** 150], [big + 1n, 2 ** 150],
            [0n, -0], [0n, Number.MIN_VALUE], [0n, -Number.MIN_VALUE], [1n, Number.MAX_VALUE], [-big - 1n, -(2 ** 150)], [0n, ' \ufeff0b0 ']];
        cases.comparisons = [];
        for (const [index, [position, length]] of comparisons.entries()) {
            const expected = position >= length; let pushes = 0, updated;
            const rows = { length, [String(position)]: entry(), push(row) { ++pushes; check(row.type === null && Object.values(row.mouseEvent).every(x => x === 0), 'new element defaults'); } };
            let reads = 0; const receiver = { _ccprivate$_events: rows, get _ccprivate$_length() { return ++reads === 1 ? position : 0; }, set _ccprivate$_length(value) { updated = value; } };
            call('relation' + index, mouse.push, receiver, ['mouse-move', { x: 7 }]);
            check(pushes === Number(expected) && updated === 1 && reads === 2, 'relation semantics ' + index); cases.comparisons.push(expected);
        }
        cases.increments = [];
        for (const [index, initial] of [big, -big, -0, NaN, Infinity, 2 ** 53, true, null, undefined, '17'].entries()) {
            let expected = initial; ++expected; let updated, reads = 0;
            const receiver = { _ccprivate$_events: [entry()], get _ccprivate$_length() { return ++reads === 1 ? 0 : initial; }, set _ccprivate$_length(value) { updated = value; } };
            call('increment' + index, mouse.push, receiver, ['mouse-move', {}]);
            check(Object.is(updated, expected) && reads === 2, 'increment semantics ' + index); cases.increments.push(typeof updated + ':' + String(updated));
        }
        const errors = [undefined, null, false, -0, symbol, big, {}];
        for (const [index, error] of errors.entries()) {
            const failed = attempt('incrementError' + index, mouse.push, { _ccprivate$_events: [entry()], reads: 0,
                get _ccprivate$_length() { return ++this.reads === 1 ? 0 : { [Symbol.toPrimitive](hint) { check(hint === 'number', 'numeric hint'); throw error; } }; } }, ['mouse-move', {}]);
            check(failed.threw && Object.is(failed.error, error), 'raw coercion exception ' + index);
        }
        cases.errors = errors.length;
        const hints = [], coercible = { [Symbol.toPrimitive](hint) { hints.push(hint); return 0; } };
        call('indexHints', mouse.push, { _ccprivate$_events: [entry()], _ccprivate$_length: coercible }, ['mouse-move', {}]);
        check(hints.join() === 'number,string,number', 'index key and increment coercion order'); cases.hints = hints;
        const oldRows = mouse._ccprivate$_events, oldCount = mouse._ccprivate$_length;
        try {
            mouse._ccprivate$_events = [entry()]; mouse._ccprivate$_length = 1n; let visits = 0;
            const result = attempt('ownerBigCount', mouse.forEach, mouse, [() => ++visits]); fixes.ownerBigCount = !result.threw && visits === 1;
            if (mode !== 'BEFORE') check(fixes.ownerBigCount, 'owner BigInt count');
        } finally { mouse._ccprivate$_events = oldRows; mouse._ccprivate$_length = oldCount; }
        const oldGlobal = Object.getOwnPropertyDescriptor(globalThis, '_ccprivate$_length');
        try {
            for (const [index, receiver] of [null, undefined, 7].entries()) {
                const value = attempt('strictClear' + index, mouse.clear, receiver); fixes['strictClear' + index] = !!(value.threw && value.error instanceof TypeError);
                if (mode !== 'BEFORE') check(fixes['strictClear' + index], 'strict cache receiver ' + index);
            }
        } finally { if (oldGlobal) Object.defineProperty(globalThis, '_ccprivate$_length', oldGlobal); else delete globalThis._ccprivate$_length; }
        const construct = attempt('notConstructor', mouse.clear, null, [], true); fixes.notConstructor = !!(construct.threw && construct.error instanceof TypeError);
        if (mode !== 'BEFORE') check(fixes.notConstructor, 'cache method must not construct');
        // Primitive property setters must receive the original primitive value.
        const primitiveTrace = [], prior = Object.getOwnPropertyDescriptor(Number.prototype, '_ccprivate$_length');
        try {
            Object.defineProperty(Number.prototype, '_ccprivate$_length', { configurable: true, set(value) { 'use strict'; primitiveTrace.push([typeof this, this === 7, value]); } });
            call('primitiveSetter', mouse.clear, 7);
        } finally { if (prior) Object.defineProperty(Number.prototype, '_ccprivate$_length', prior); else delete Number.prototype._ccprivate$_length; }
        fixes.primitiveSetter = primitiveTrace[0]?.[0] === 'number' && primitiveTrace[0]?.[1] === true && primitiveTrace[0]?.[2] === 0;
        if (mode !== 'BEFORE') check(fixes.primitiveSetter, 'raw primitive setter receiver');
        cases.publicSurface = !('NativePointerCache' in cc) && !('NativePointerCache' in jsb); check(cases.publicSurface, 'implementation class leaked');
        const id = restarted ? 1 : 0;
        check(jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, cases, fixes, observations }), marker + '.' + id + '.json'), 'result file'); console.log('CACHE_METHODS ' + JSON.stringify({ id }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
