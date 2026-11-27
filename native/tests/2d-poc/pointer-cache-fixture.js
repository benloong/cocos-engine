function installPointerCacheFixture(cc, native) {
    const { director, input } = cc;
    const check = (ok, message) => { if (!ok) throw Error(message); };
    const push = Object.getOwnPropertyDescriptor(input._mouseInput._ccprivate$_cache, 'push')?.value;
    check(native === (typeof push === 'function' && Function.prototype.toString.call(push).includes('[native code]')), 'cache capability');
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Native pointer caches'), unloaded, launched);
        setTimeout(() => { try { run(); } catch (error) { console.error('POINTER_CACHE_FAILED ' + error.stack); cc.game.end(); } }, 250); return true;
    };
    function run() {
        director.pause();
        const marker = jsb.fileUtils.getWritablePath() + 'pointer-cache-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const mouse = input._mouseInput, touch = input._touchInput, mc = mouse._ccprivate$_cache, tc = touch._ccprivate$_cache;
        const measure = typeof jsb.Director._installInputFrame === 'function';
        const counts = {}, cases = {}, observations = [];
        const record = (name, kind, action) => {
            if (!measure && kind !== 'cache') { action(); return; }
            observations.push({ name, kind }); beginComponentPerf(true); action(); counts[name] = Number(endComponentPerf().split(',')[5]);
        };
        const pump = name => record(name, 'input', () => { if (measure) check(runNativeInputFrame(), name); else input._frameDispatchEvents(); });
        const raw = { x: 11, y: 13, windowId: 1 };
        if (native) {
            for (const [cache, isTouch] of [[mc, false], [tc, true]]) record(isTouch ? 'directTouch' : 'directMouse', 'cache', () => check(runNativePointerCache(cache, isTouch, true), 'native producer'));
        } else { mc.push('mouse-down', raw); tc.push('touch-start', [{ identifier: 81, clientX: 11, clientY: 13, pageX: 17, pageY: 19 }], 1); }
        pump('directPackets'); check(mc._ccprivate$_length === 0 && tc._ccprivate$_length === 0, 'shared native queues not drained');
        // Still unexposed: a host call selects the actual cache.push function.
        for (const [cache, isTouch] of [[mc, false], [tc, true]]) record(isTouch ? 'pushTouch' : 'pushMouse', 'cache', () => check(runNativePointerCache(cache, isTouch, false), 'cache producer'));
        pump('copiedPackets');
        const sourceContact = { identifier: 81, clientX: 11, clientY: 13, pageX: 17, pageY: 19 };
        mc.push('mouse-down', raw); tc.push('touch-start', [sourceContact], 1); raw.x = 101; sourceContact.clientX = 103;
        const mr = mc._ccprivate$_events, tr = tc._ccprivate$_events, me = mr[0], te = tr[0], mp = me.mouseEvent, tp = te.changedTouches[0];
        check(mr.length === 1 && tr.length === 1 && me.type === 'mouse-down' && mp.x === 11 && mp.y === 13 && tp.clientX === 11 && tp.pageY === 19, 'native pool projection/copy isolation');
        raw.x = 11; mc.clear(); tc.clear();
        cases.projection = [Object.keys(me), Object.keys(te), Object.keys(mp), Object.keys(tp)];
        const probe = { _ccprivate$_events: [], _ccprivate$_length: 0 };
        mc.push.call(probe, 'mouse-move', null);
        check(Object.getPrototypeOf(me) === Object.getPrototypeOf(probe._ccprivate$_events[0]), 'entry prototype');
        tc.push.call(probe, 'touch-move', [], 2); // slot 1 has a touch entry even on the foreign receiver
        check(Object.getPrototypeOf(te) === Object.getPrototypeOf(probe._ccprivate$_events[1]), 'touch entry prototype');
        record('viewMousePush', 'cache', () => check(runNativePointerCache(mc, false, false), 'projected mouse push'));
        record('viewTouchPush', 'cache', () => check(runNativePointerCache(tc, true, false), 'projected touch push'));
        check(mc._ccprivate$_events === mr && mr[0] === me && me.mouseEvent === mp && tr[0] === te && te.changedTouches[0] === tp, 'pool identities after projection');
        record('viewMouseGrowth', 'cache', () => check(runNativePointerCache(mc, false, false), 'projected mouse growth'));
        record('viewTouchGrowth', 'cache', () => check(runNativePointerCache(tc, true, false), 'projected touch growth'));
        check(mr.length === 2 && tr.length === 2 && Object.getPrototypeOf(mr[1]) === Object.getPrototypeOf(me)
            && Object.getPrototypeOf(tr[1]) === Object.getPrototypeOf(te), 'projected growth keeps element prototypes');
        mc.clear(); tc.clear(); mc.push('mouse-up', { x: 23 });
        tc.push('touch-move', [{ identifier: 81, clientX: 23, clientY: 29 }], 2);
        check(mp.x === 23 && mp.y === 13 && tp.pageY === 19 && te.windowId === 2, 'partial copy and retained optional properties');
        mc.clear(); mc.push('mouse-move', null); check(Object.values(mp).every(value => value === 0), 'falsy mouse reset');
        tc.clear(); tc.push('touch-move', [], 1); tc.clear(); tc.push('touch-move', [{ identifier: 81, clientX: 31, clientY: 37 }], 1);
        check(te.changedTouches[0] !== tp && !('pageY' in te.changedTouches[0]), 'touch shrink and growth');
        cases.pool = [mr[0] === me, tr[0] === te, te.changedTouches[0] !== tp];
        mc.clear(); tc.clear();
        // Opaque values retain Object.assign, including Symbols and getter order.
        const symbol = Symbol('cache payload'), trace = [];
        const payload = { get x() { trace.push('x'); return 41; }, [symbol]: 47 };
        mc.push('custom', payload); check(mp[symbol] === 47 && trace.join() === 'x', 'symbol/getter payload copy');
        delete mp[symbol]; mc.clear();
        const hostile = {}; Object.defineProperty(hostile, 'push', { get() { trace.push('push'); return Array.prototype.push; } });
        const rows = []; Object.setPrototypeOf(rows, hostile); mc._ccprivate$_events = rows;
        mc.push('custom', raw); check(trace.join() === 'x,push', 'custom push getter must run once'); mc.clear();
        mc._ccprivate$_events = mr;
        const descriptor = Object.getOwnPropertyDescriptor(mp, 'x');
        Object.defineProperty(mp, 'x', { configurable: true, enumerable: true, set(value) { trace.push('set:' + value); }, get() { return 53; } });
        mc.push('custom', { x: 59 }); check(trace.join() === 'x,push,set:59', 'destination setter copy');
        Object.defineProperty(mp, 'x', descriptor); mc.clear();
        const sentinel = Symbol('copy failure'); let thrown;
        try { mc.push('partial-copy', { get x() { throw sentinel; } }); } catch (error) { thrown = error; }
        check(thrown === sentinel && me.type === 'partial-copy' && mc._ccprivate$_length === 0, 'copy exception identity and partial writes');
        cases.assign = trace;
        // Snapshot the length value, but read live array entries per iteration.
        mc.push('a', raw); mc.push('b', raw); const visited = []; let nested = false;
        mc.forEach(entry => { visited.push(entry.type); if (!nested) { nested = true; mc.forEach(row => visited.push('inner:' + row.type)); mc.clear(); mr[1].type = 'c'; } });
        check(visited.join() === 'a,inner:a,inner:b,c' && mc._ccprivate$_length === 0, 'nested clear/snapshot/live entries');
        const opaque = { valueOf() { trace.push('length'); return trace.filter(value => value === 'length').length < 3 ? 2 : 0; } };
        mc._ccprivate$_length = opaque; const coerced = []; mc.forEach(entry => coerced.push(entry.type));
        check(mc._ccprivate$_length === opaque && coerced.join() === 'a,c', 'length coercion on each iteration'); mc.clear();
        mc.forEach(undefined); // no callability error when there are no rows
        mc._ccprivate$_length = Symbol('length'); let failure;
        try { mc.forEach(() => {}); } catch (error) { failure = error; }
        check(failure instanceof TypeError, 'symbol length must throw'); mc.clear();
        mc._ccprivate$_events = { 0: { type: 'object-row' } }; mc._ccprivate$_length = 1;
        const objectRows = []; mc.forEach(row => objectRows.push(row.type)); check(objectRows.join() === 'object-row', 'non-array legacy view');
        mc.clear(); mc._ccprivate$_events = mr; cases.iteration = { visited, coerced, objectRows };
        // Capture a source callee before its argument getter and keep dispatch order.
        const original = mouse._ccprivate$_dispatchEvent; const calls = [];
        mouse._ccprivate$_dispatchEvent = function (type, packet) { calls.push(type + ':' + packet.x); };
        mc.push('mouse-move', raw); mc.push('mouse-up', raw);
        mr[0].mouseEvent.x = 61; pump('mutatedView'); check(calls.join() === 'mouse-move:61,mouse-up:11', 'mutated cache/source integration');
        mouse._ccprivate$_dispatchEvent = original;
        const cacheDescriptors = Object.getOwnPropertyDescriptors(mc); let getters = 0, setters = 0;
        Object.defineProperty(mc, '_ccprivate$_events', { configurable: true, get() { ++getters; return mr; } });
        Object.defineProperty(mc, '_ccprivate$_length', { configurable: true, get() { return 1; }, set(value) { check(value === 0, 'clear custom length'); ++setters; } });
        mouse._ccprivate$_dispatchEvent = function () { calls.push('custom-fields'); }; mr[0].type = 'mouse-move';
        pump('customFields'); check(getters === 1 && setters === 1, 'custom cache fields');
        Object.defineProperties(mc, cacheDescriptors); mouse._ccprivate$_dispatchEvent = original; mc.clear(); tc.clear();
        cases.viewDispatch = { calls, getters, setters };
        // Pure default source conversion must resume even after the view is exposed.
        mc.push('mouse-up', { x: 11, y: 13, windowId: 1 }); pump('afterView');
        tc.push('touch-end', [{ identifier: 81, clientX: 11, clientY: 13 }], 1); pump('cleanupTouch');
        if (native) for (const name of ['directMouse', 'directTouch', 'directPackets', 'copiedPackets', 'afterView']) check(counts[name] === 0, name + ':' + counts[name]);
        console.log('POINTER_CACHE ' + JSON.stringify({ native, counts, cases, observations }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
