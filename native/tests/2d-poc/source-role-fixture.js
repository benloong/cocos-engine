function installSourceRoleFixture(cc, mode, touchProfile) {
    const { director, input } = cc, native = ['ON', 'OLD'].includes(mode);
    const check = (ok, why) => { if (!ok) throw Error(why); };
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Source callback roles'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('SOURCE_ROLE_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause(); const marker = jsb.fileUtils.getWritablePath() + 'source-role-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        // Leave the bootstrap timer's caller scope before testing host reports.
        for (let i = 0; i < 2; ++i) await new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve));
        const mouse = input._mouseInput, touch = input._touchInput, mt = mouse._ccprivate$_eventTarget, tt = touch._ccprivate$_eventTarget;
        const mc = mouse._ccprivate$_cache, tc = touch._ccprivate$_cache, measure = typeof jsb.Director._installInputFrame === 'function';
        const counts = {}, cases = {}, originals = {}, touchOriginals = {}, trace = [], errors = [];
        for (const name of ['mouse-down', 'mouse-up', 'mouse-move', 'mouse-wheel', 'mouse-enter-window', 'mouse-leave-window']) originals[name] = mt._callbackTable[name].callbackInfos[0].callback;
        for (const name of ['touch-start', 'touch-move', 'touch-end', 'touch-cancel']) touchOriginals[name] = tt._callbackTable[name]?.callbackInfos[0]?.callback;
        const restore = () => { mt.clear(); tt.clear(); for (const [name, fn] of Object.entries(originals)) mt.on(name, fn); for (const [name, fn] of Object.entries(touchOriginals)) if (fn) tt.on(name, fn); };
        const pump = (name, success = true) => {
            if (measure) { beginComponentPerf(true); const ok = runNativeInputFrame(); counts[name] = Number(endComponentPerf().split(',')[5]); check(ok === success, 'input result ' + name); }
            else { let failed = false; try { input._frameDispatchEvents(); } catch (error) { failed = true; errors.push(error); } check(failed !== success, 'legacy input result ' + name); }
        };
        const raw = (x = 13, y = 17) => ({ x, y, xDelta: 2, yDelta: 3, button: 0, windowId: 1, wheelDeltaX: 1, wheelDeltaY: -1 });
        mc.clear(); tc.clear();
        const simulate = !touchProfile && !cc.sys.hasFeature(cc.sys.Feature.INPUT_TOUCH);
        let peer;
        mt.removeAll('mouse-down');
        mt.on('mouse-down', function selectedSourceBefore(event) { trace.push('before'); peer = event; event._x = 77; event._y = 88; check(mt._callbackTable['mouse-down'].isInvoking, 'source invocation flag'); });
        mt.on('mouse-down', originals['mouse-down']);
        mt.on('mouse-down', function selectedSourceAfter(event) { check(event === peer, 'source event identity'); trace.push('after'); });
        const globalMouse = event => { check(event === peer && event._x === 77 && event._y === 88, 'mutations before input callback'); trace.push('mouse'); };
        const globalTouch = event => { check(event.touch.getID() === 0, 'simulated touch'); trace.push('touch'); };
        input.on('mouse-down', globalMouse); input.on('touch-start', globalTouch);
        jsb.onMouseDown(raw()); pump('beforeDefault');
        check(trace.join() === (simulate ? 'before,touch,mouse,after' : 'before,mouse,after'), 'source/default/input order'); cases.beforeDefault = trace.splice(0);
        input.off('mouse-down', globalMouse); input.off('touch-start', globalTouch); restore(); jsb.onMouseUp(raw()); pump('resetAfterBefore');
        const emitDescriptor = Object.getOwnPropertyDescriptor(input, '_emitEvent'), emit = input._emitEvent; let emitReads = 0, emitCalls = 0;
        mt.removeAll('mouse-down');
        mt.on('mouse-down', function selectedEmitGetterBefore() { Object.defineProperty(input, '_emitEvent', { configurable: true, get() { ++emitReads; return emit; } }); });
        mt.on('mouse-down', originals['mouse-down']); mt.on('mouse-down', () => {});
        const selectedEmitInput = () => ++emitCalls; input.on('mouse-down', selectedEmitInput);
        jsb.onMouseDown(raw()); pump('emitGetter');
        if (emitDescriptor) Object.defineProperty(input, '_emitEvent', emitDescriptor); else delete input._emitEvent;
        check(emitReads === (simulate ? 2 : 1) && emitCalls === 1, 'actual emit getter at each input delivery'); cases.emitGetter = [emitReads, emitCalls];
        input.off('mouse-down', selectedEmitInput); restore(); jsb.onMouseUp(raw()); pump('resetEmitGetter');
        let unwanted = 0, sourceCalls = 0; const unwantedInput = () => ++unwanted;
        input.on('mouse-down', unwantedInput); mt.removeAll('mouse-down');
        mt.on('mouse-down', function selectedSourceOnly() { ++sourceCalls; });
        jsb.onMouseDown(raw()); pump('withoutDefault');
        check(unwanted === 0 && sourceCalls === 1 && !input._needSimulateTouchMoveEvent, 'removed default must not simulate or dispatch'); cases.withoutDefault = true;
        input.off('mouse-down', unwantedInput); restore(); jsb.onMouseUp(raw()); pump('resetWithoutDefault');
        let once = 0; const selectedOnceInput = () => ++once;
        input.on('mouse-down', selectedOnceInput); mt.removeAll('mouse-down'); mt.once('mouse-down', originals['mouse-down']);
        mt.on('mouse-down', function selectedSourceSurvivor() { trace.push('extra'); });
        jsb.onMouseDown(raw()); jsb.onMouseDown(raw()); pump('onceDefault');
        check(once === 1 && trace.join() === 'extra,extra' && !mt.hasEventListener('mouse-down', originals['mouse-down']), 'once default selection');
        cases.onceDefault = [once, trace.splice(0)]; input.off('mouse-down', selectedOnceInput); restore(); jsb.onMouseUp(raw()); pump('resetOnce');
        mt.removeAll('mouse-down'); mt.on('mouse-down', originals['mouse-down']);
        const appended = () => trace.push('b');
        const mutate = function selectedSourceMutation() { trace.push('a'); mt.off('mouse-down', mutate); mt.on('mouse-down', appended); };
        mt.on('mouse-down', mutate); jsb.onMouseDown(raw()); jsb.onMouseDown(raw()); pump('mutation');
        check(trace.join() === 'a,b', 'source snapshot and live mutation'); cases.mutation = trace.splice(0); restore(); jsb.onMouseUp(raw()); pump('resetMutation');
        if (touchProfile) {
            tt.removeAll('touch-start'); let originalArray, currentPeer;
            tt.on('touch-start', function selectedTouchBefore(event) { currentPeer = event; const values = event._touches; originalArray = [values[1], values[0], values[1]]; event._touches = originalArray; trace.push('before'); });
            tt.on('touch-start', touchOriginals['touch-start']);
            tt.on('touch-start', function selectedTouchAfter(event) { check(event === currentPeer, 'touch source event identity'); trace.push('after'); });
            let selected = 0;
            const selectedTouch = event => { ++selected; check(event === currentPeer && !event.propagationStopped && event.touch.getID() === 62, 'live captured touch batch'); trace.push('touch'); if (selected === 1) { event._touches = []; originalArray[1] = originalArray[0]; } event.propagationStopped = true; };
            input.on('touch-start', selectedTouch);
            tc.push('touch-start', [{ identifier: 61, clientX: 1, clientY: 2 }, { identifier: 62, clientX: 3, clientY: 4 }], 1); pump('touchArray');
            check(selected === 3 && trace.join() === 'before,touch,touch,touch,after', 'touch batch snapshot at default callback'); cases.touchArray = trace.splice(0);
            input.off('touch-start', selectedTouch); restore(); tc.push('touch-end', [{ identifier: 61, clientX: 1, clientY: 2 }, { identifier: 62, clientX: 3, clientY: 4 }], 1); pump('touchRelease');
            tt.removeAll('touch-start'); let getterCalls = 0, lengthReads = 0, inputCalls = 0;
            tt.on('touch-start', function selectedTouchGetterBefore(event) {
                const original = event._touches;
                event.getTouches = function selectedTouchGetter() { ++getterCalls; check(this === event && arguments.length === 0, 'touch getter receiver/args'); return { 0: original[0], 1: original[1], length: { valueOf() { ++lengthReads; return 2; } } }; };
            });
            tt.on('touch-start', touchOriginals['touch-start']); tt.on('touch-start', () => {});
            const selectedGetterInput = () => ++inputCalls; input.on('touch-start', selectedGetterInput);
            tc.push('touch-start', [{ identifier: 63, clientX: 1, clientY: 2 }, { identifier: 64, clientX: 3, clientY: 4 }], 1); pump('touchGetter');
            check(getterCalls === 1 && lengthReads === 3 && inputCalls === 2, 'raw getter result and repeated length coercion'); cases.touchGetter = [getterCalls, lengthReads, inputCalls];
            input.off('touch-start', selectedGetterInput); restore(); tc.push('touch-end', [{ identifier: 63, clientX: 1, clientY: 2 }, { identifier: 64, clientX: 3, clientY: 4 }], 1); pump('getterRelease');
        } else {
            let sourceTouch = 0;
            tt.on('touch-start', function selectedSourceTouchOnly(event) { ++sourceTouch; check(event.touch === null && event._touches.length === 2, 'whole source batch before input selection'); });
            tc.push('touch-start', [{ identifier: 61, clientX: 1, clientY: 2 }, { identifier: 62, clientX: 3, clientY: 4 }], 1); pump('touchOnly');
            check(sourceTouch === 1, 'unregistered touch source callback'); cases.touchOnly = sourceTouch;
            restore(); tc.push('touch-end', [{ identifier: 61, clientX: 1, clientY: 2 }, { identifier: 62, clientX: 3, clientY: 4 }], 1); pump('touchRelease');
        }
        const report = globalThis.cc._throw; globalThis.cc._throw = error => errors.push(error);
        const values = [undefined, Symbol('source error'), 1n << 80n, {}];
        try {
            const nestedError = Symbol('nested input error');
            mt.on('mouse-down', () => {}); input.once('mouse-down', () => { throw nestedError; });
            input._eventKeyboardList.push({ type: 'key-down' });
            jsb.onMouseDown(raw()); pump('inputError', false);
            check(errors.length === 1 && errors[0] === nestedError && mt._callbackTable['mouse-down'].isInvoking, 'nested input error identity and source flags');
            check(mc._ccprivate$_length === 1 && input._eventKeyboardList.length === 0, 'recovery clears device lists but preserves the failed PAL cache');
            cases.inputError = true; errors.length = 0; mc.clear(); restore();
            for (const [index, value] of values.entries()) {
                mt.removeAll('mouse-down'); mt.once('mouse-down', () => { throw value; });
                jsb.onMouseDown(raw()); pump('error' + index, false);
                check(errors.length === index + 1 && Object.is(errors[index], value), 'source raw exception ' + index + ':count=' + errors.length + ':actual=' + String(errors[index]));
                check(mt._callbackTable['mouse-down'].isInvoking && mt._callbackTable['mouse-down'].containCanceled, 'source exceptional flags');
                mc.clear(); restore();
            }
        } finally { globalThis.cc._throw = report; }
        cases.errors = values.length;
        jsb.onMouseUp(raw()); pump('afterErrors');
        check(input.getTouchCount() === 0, 'source touch release');
        console.log('SOURCE_ROLE ' + JSON.stringify({ mode, touchProfile, cases, counts }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
