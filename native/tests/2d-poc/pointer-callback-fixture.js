function installPointerCallbackFixture(cc, native) {
    const { director, input } = cc;
    const check = (ok, message) => { if (!ok) throw Error(message); };
    check(Function.prototype.toString.call(jsb.onMouseDown).includes('[native code]') === native, 'callback capability');
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Native pointer callbacks'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('POINTER_CALLBACK_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause(); const marker = jsb.fileUtils.getWritablePath() + 'pointer-callback-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const mouse = input._mouseInput, touch = input._touchInput, mc = mouse._ccprivate$_cache, tc = touch._ccprivate$_cache;
        const frame = typeof jsb.Director._installInputFrame === 'function', host = typeof runNativePointerCallback === 'function';
        const counts = {}, cases = {}, observations = [];
        const sample = (name, kind, action, observed = true) => {
            if (!observed) { action(); return; }
            observations.push({ name, kind }); beginComponentPerf(true); action(); counts[name] = Number(endComponentPerf().split(',')[5]);
        };
        const invoke = (name, holder, key, args, receiver = holder) => sample(name, 'callback', () => {
            if (host) check(runNativePointerCallback(holder, key, args, receiver), name); else Reflect.apply(holder[key], receiver, args);
        }, host);
        const pump = name => sample(name, 'input', () => { if (frame) check(runNativeInputFrame(), name); else input._frameDispatchEvents(); }, frame);
        const raw = { x: 11, y: 13, xDelta: 2, yDelta: 3, button: 2, windowId: 1, wheelDeltaX: 4, wheelDeltaY: -5 };
        const contacts = [{ identifier: 81, clientX: 17, clientY: 19, pageX: 23, pageY: 29 }];
        for (const [label, key] of [['Down', 'onMouseDown'], ['Move', 'onMouseMove'], ['Wheel', 'onMouseWheel'], ['Up', 'onMouseUp'], ['Enter', 'onWindowEnter'], ['Leave', 'onWindowLeave']]) invoke('cold' + label, jsb, key, [raw]);
        for (const [label, key] of [['Start', 'onTouchStart'], ['Move', 'onTouchMove'], ['End', 'onTouchEnd'], ['Cancel', 'onTouchCancel']]) invoke('coldTouch' + label, jsb, key, [contacts, 1, 'ignored']);
        check(mc._ccprivate$_length === 6 && tc._ccprivate$_length === 4, 'callback queue order'); pump('coldPackets');
        const methods = ['dispatchMouseDownEvent', 'dispatchMouseMoveEvent', 'dispatchMouseUpEvent', 'dispatchScrollEvent'];
        for (const [index, method] of methods.entries()) invoke('convenience' + index, mouse, method, [raw]); pump('conveniencePackets');
        const callbacks = ['onMouseDown', 'onMouseMove', 'onMouseUp', 'onMouseWheel', 'onWindowEnter', 'onWindowLeave', 'onTouchStart', 'onTouchMove', 'onTouchEnd', 'onTouchCancel'];
        cases.shapes = [...callbacks.map(key => [jsb[key].name, jsb[key].length, Object.hasOwn(jsb[key], 'prototype')]), ...methods.map(key => [mouse[key].name, mouse[key].length, Object.hasOwn(mouse[key], 'prototype')])];
        for (const fn of [...callbacks.map(key => jsb[key]), ...methods.map(key => mouse[key])]) { let failed = false; try { Reflect.construct(fn, []); } catch (error) { failed = error instanceof TypeError; } check(failed, 'callback must not be a constructor'); }
        const detached = { callback: jsb.onMouseDown };
        invoke('detached', detached, 'callback', [raw], { foreign: true }); pump('detachedPacket');
        const microtasks = []; Promise.resolve().then(() => microtasks.push('promise'));
        invoke('reentrant', jsb, 'onMouseMove', [raw]); microtasks.push('returned'); check(microtasks.join() === 'returned', 'script callback ran microtasks early');
        await Promise.resolve(); cases.microtasks = microtasks; pump('reentrantPacket');
        invoke('copy', jsb, 'onMouseDown', [raw]); raw.x = 101;
        const rows = mc._ccprivate$_events; check(rows[0].mouseEvent.x === 11, 'callback copied caller payload'); raw.x = 11; mc.clear();
        invoke('viewDown', jsb, 'onMouseDown', [raw]); invoke('viewMove', jsb, 'onMouseMove', [raw]); invoke('viewUp', jsb, 'onMouseUp', [raw]); pump('viewPackets');
        invoke('viewTouch', jsb, 'onTouchStart', [contacts, 1]); invoke('viewTouchEnd', jsb, 'onTouchEnd', [contacts, 1]); pump('viewTouchPackets');
        const trace = [], symbol = Symbol('payload'); let selected = 0;
        const foreign = { _ccprivate$_handleMouseDown: function selectedForeignHandle(payload) { check(this === foreign && payload === symbol, 'foreign receiver/raw argument'); ++selected; return 13n; } };
        invoke('foreign', mouse, 'dispatchMouseDownEvent', [symbol], foreign);
        check(Reflect.apply(mouse.dispatchMouseDownEvent, foreign, [symbol]) === undefined && selected === 2, 'convenience return value');
        const handleDescriptor = Object.getOwnPropertyDescriptor(mouse, '_ccprivate$_handleMouseDown'), handle = mouse._ccprivate$_handleMouseDown;
        Object.defineProperty(mouse, '_ccprivate$_handleMouseDown', { configurable: true, get() { trace.push('handle'); Object.defineProperty(mouse, '_ccprivate$_handleMouseDown', { configurable: true, value() { throw Error('late callee'); } }); return handle; } });
        invoke('handleGetter', mouse, 'dispatchMouseDownEvent', [raw]); Object.defineProperty(mouse, '_ccprivate$_handleMouseDown', handleDescriptor);
        check(trace.join() === 'handle', 'handler callee must be captured once'); pump('handlePacket');
        const descriptor = Object.getOwnPropertyDescriptor(mouse, '_ccprivate$_cache');
        const fake = { get push() { trace.push('push'); Object.defineProperty(mouse, '_ccprivate$_cache', descriptor); return function selectedPush(type, payload) { check(this === fake && type === 'mouse-down' && payload === symbol, 'cache member receiver/captured method'); trace.push('selected'); }; } };
        Object.defineProperty(mouse, '_ccprivate$_cache', { configurable: true, get() { trace.push('cache'); return fake; } });
        invoke('cacheGetter', jsb, 'onMouseDown', [symbol]); Object.defineProperty(mouse, '_ccprivate$_cache', descriptor);
        check(trace.join() === 'handle,cache,push,selected', 'cache/getter/call order');
        const numberPush = Object.getOwnPropertyDescriptor(Number.prototype, 'push');
        Object.defineProperty(Number.prototype, 'push', { configurable: true, get: function () { 'use strict'; check(this === 42, 'primitive getter receiver'); trace.push('number-get'); return function (type, payload) { 'use strict'; check(this === 42 && type === 'mouse-down' && payload === symbol, 'primitive call receiver'); trace.push('number-call'); }; } });
        Object.defineProperty(mouse, '_ccprivate$_cache', { configurable: true, get() { trace.push('number-cache'); return 42; } });
        try { invoke('primitiveCache', jsb, 'onMouseDown', [symbol]); }
        finally { Object.defineProperty(mouse, '_ccprivate$_cache', descriptor); if (numberPush) Object.defineProperty(Number.prototype, 'push', numberPush); else delete Number.prototype.push; }
        const touchDescriptor = Object.getOwnPropertyDescriptor(touch, '_ccprivate$_cache'), window = Symbol('window');
        touch._ccprivate$_cache = { push(type, payload, id) { check(type === 'touch-start' && payload === symbol && id === window, 'raw touch Symbol arguments'); trace.push('touch-symbol'); } };
        invoke('touchSymbols', jsb, 'onTouchStart', [symbol, window]); Object.defineProperty(touch, '_ccprivate$_cache', touchDescriptor);
        const large = (9007199254740993n << 32n) + 7n;
        touch._ccprivate$_cache = { push(type, payload, id) { check(type === 'touch-start' && payload === symbol && id === large, 'raw touch BigInt must retain bits beyond uint64'); trace.push('touch-bigint'); } };
        invoke('touchBigInt', jsb, 'onTouchStart', [symbol, large]); Object.defineProperty(touch, '_ccprivate$_cache', touchDescriptor);
        const sentinel = Symbol('throw'); let failure;
        mouse._ccprivate$_cache = { push() { throw sentinel; } };
        try { jsb.onMouseDown(raw); } catch (error) { failure = error; } finally { Object.defineProperty(mouse, '_ccprivate$_cache', descriptor); }
        check(failure === sentinel, 'callback exception Symbol identity');
        for (const bad of [null, {}, { push: 3 }]) { mouse._ccprivate$_cache = bad; let failed = false; try { jsb.onMouseDown(raw); } catch (error) { failed = error instanceof TypeError; } check(failed, 'invalid cache must throw'); }
        Object.defineProperty(mouse, '_ccprivate$_cache', descriptor);
        const recursive = { push(type, payload) { trace.push('outer-before'); Object.defineProperty(mouse, '_ccprivate$_cache', descriptor); jsb.onMouseMove(raw); mouse._ccprivate$_cache = recursive; trace.push('outer-after'); } };
        mouse._ccprivate$_cache = recursive; invoke('nestedPush', jsb, 'onMouseDown', [symbol]); Object.defineProperty(mouse, '_ccprivate$_cache', descriptor);
        check(mc._ccprivate$_length === 1 && rows[0].type === 'mouse-move', 'reentrant producer must use the same queue'); pump('nestedPacket');
        cases.overrides = { trace, selected, exception: failure === sentinel };
        invoke('afterOverrides', jsb, 'onMouseUp', [raw]); pump('afterPacket');
        if (native) for (const { name, kind } of observations) if (/^(cold|convenience|detached|reentrant|copy|view|after)/.test(name)) check(counts[name] === (kind === 'callback' ? 1 : 0), name + ':' + counts[name]);
        console.log('POINTER_CALLBACK ' + JSON.stringify({ native, counts, cases, observations }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
