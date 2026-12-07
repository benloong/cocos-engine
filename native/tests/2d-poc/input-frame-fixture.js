function installInputFrameFixture(cc, native) {
    const input = cc.input, director = cc.director;
    const check = (value, message) => { if (!value) throw Error(message); };
    check(native === (typeof jsb.Director?.prototype.adoptFrameDriver === 'function'), 'input frame configuration');
    check(!('_installInputFrame' in (jsb.Director || {})), 'input frame installer was exported');
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load;
        director.runSceneImmediate(new cc.Scene('Input frame'), unloaded, launched);
        setTimeout(run, 250); return true;
    };
    function run() {
        const marker = jsb.fileUtils.getWritablePath() + 'input-restarted';
        const restarted = jsb.fileUtils.isFileExist(marker);
        const descriptors = Object.getOwnPropertyDescriptors(input);
        const mouse = input._mouseInput, touch = input._touchInput;
        const mouseDescriptors = Object.getOwnPropertyDescriptors(mouse), touchDescriptors = Object.getOwnPropertyDescriptors(touch);
        const mc = mouse._ccprivate$_cache, tc = touch._ccprivate$_cache;
        const cacheDescriptors = [Object.getOwnPropertyDescriptors(mc), Object.getOwnPropertyDescriptors(tc)];
        const frame = input._frameDispatchEvents, emit = input._emitEvent, clear = input._clearEvents;
        const trace = [], counts = {}, cases = {};
        let sampling = false;
        let forwardTouch;
        const queues = ['_eventHMDList', '_eventHandheldList', '_eventKeyboardList', '_eventAccelerationList', '_eventGamepadList', '_eventHandleList'];
        const reset = () => {
            for (const key of queues) input[key] = [];
            mc._ccprivate$_events = []; mc._ccprivate$_length = 0;
            tc._ccprivate$_events = []; tc._ccprivate$_length = 0;
            input._emitEvent = function (event) { trace.push(event ? event.tag : 'undefined'); };
        };
        const sample = name => {
            if (native) {
                if (sampling) return runNativeInputFrame(false);
                sampling = true;
                beginComponentPerf(true); const result = runNativeInputFrame();
                counts[name] = Number(endComponentPerf().split(',')[5]); sampling = false; return result;
            }
            input._frameDispatchEvents(); return true;
        };
        const restore = (target, fields) => {
            for (const name of Object.keys(target)) if (!(name in fields)) delete target[name];
            Object.defineProperties(target, fields);
        };
        try {
            reset(); sample('empty'); check(!trace.length, 'empty queue emitted an event');
            const start = trace.length;
            for (const [index, key] of queues.entries()) input[key].push({ tag: key });
            mouse._ccprivate$_dispatchEvent = function (type, event) { check(this === mouse, 'mouse receiver'); trace.push(type + ':' + event.value); };
            mouse._ccprivate$_dispatchMouseWheel = function (event) { trace.push('wheel:' + event.value); };
            mouse._ccprivate$_dispatchWindowEnter = function () { check(!arguments.length, 'enter argument count'); trace.push('enter'); };
            mouse._ccprivate$_dispatchWindowLeave = function () { check(!arguments.length, 'leave argument count'); trace.push('leave'); };
            touch._ccprivate$_dispatchEvent = function (type, touches, window) { check(this === touch, 'touch receiver'); trace.push(type + ':' + touches[0].identifier + ':' + window); };
            for (const type of ['mouse-down', 'mouse-move', 'mouse-up', 'mouse-wheel', 'mouse-enter-window', 'mouse-leave-window']) mc.push(type, { value: 7 });
            tc.push('touch-start', [{ identifier: 3 }], 1);
            sample('ordered');
            cases.ordered = trace.slice(start);
            check(cases.ordered.join() === [queues[0], queues[1], 'mouse-down:7', 'mouse-move:7', 'mouse-up:7', 'wheel:7', 'enter', 'leave', 'touch-start:3:1', ...queues.slice(2)].join(), 'input phase order');
            check(input._eventHandheldList.length === 1 && queues.filter(key => key !== '_eventHandheldList').every(key => !input[key].length), 'legacy queue clearing');
            sample('handheldRetained'); check(trace[trace.length - 1] === '_eventHandheldList', 'handheld repetition changed');

            reset(); let expanded = false;
            input._eventHMDList.push({ tag: 'hmd' });
            input._eventKeyboardList.push({ tag: 'key' });
            input._emitEvent = function (event) {
                trace.push(event.tag);
                if (!expanded) { expanded = true; input._eventHMDList.push({ tag: 'late-hmd' }); input._eventKeyboardList.push({ tag: 'later-phase' }); }
                else if (event.tag === 'key') input._eventKeyboardList.push({ tag: 'same-phase' });
            };
            let offset = trace.length; sample('listMutation');
            cases.listMutation = trace.slice(offset); check(cases.listMutation.join() === 'hmd,key,later-phase', 'phase length snapshots');

            reset(); offset = trace.length;
            mouse._ccprivate$_dispatchEvent = function (_type, event) {
                trace.push('mouse:' + event.value);
                mc.push('mouse-move', { value: 2 }); tc.push('touch-move', [{ identifier: 4 }], 2);
            };
            mc.push('mouse-move', { value: 1 }); sample('cacheMutation');
            cases.cacheMutation = trace.slice(offset);
            check(cases.cacheMutation.join() === 'mouse:1,touch-move:4:2' && mc._ccprivate$_length === 0, 'cache snapshot/later phase');

            reset(); let nested = false; offset = trace.length;
            input._eventKeyboardList.push({ tag: 'a' }, { tag: 'b' });
            input._emitEvent = function (event) { trace.push(event ? event.tag : 'undefined'); if (!nested) { nested = true; sample('nestedInner'); } };
            sample('nestedOuter'); cases.reentry = trace.slice(offset);
            check(cases.reentry.join() === 'a,a,b,undefined', 'reentrant input frame');

            reset(); let override = 0;
            input._frameDispatchEvents = function () { check(this === input && !arguments.length, 'frame override receiver'); ++override; frame.call(input); };
            sample('frameOverride'); input._frameDispatchEvents = frame;
            const cacheForEach = mc.forEach, cacheClear = mc.clear;
            mc.forEach = function (visitor) { ++override; cacheForEach.call(this, visitor); };
            mc.clear = function () { ++override; cacheClear.call(this); };
            sample('cacheOverride'); mc.forEach = cacheForEach; mc.clear = cacheClear;
            check(override === 3, 'frame/cache overrides'); cases.overrides = override;

            reset(); input._emitEvent = emit;
            const sentinel = {}, errors = [], originalThrow = globalThis.cc._throw;
            input._eventKeyboardList.push({ type: 'fixture' });
            input._eventHandheldList.push({ type: 'fixture-handheld' });
            let dispatcherErrors = 0;
            input._eventDispatcherList = [{ dispatchEvent() { throw sentinel; }, onThrowException() { ++dispatcherErrors; } }];
            globalThis.cc._throw = error => errors.push(error);
            try {
                if (native) check(!sample('exception'), 'native input reported success');
                else try { sample('exception'); } catch (error) { errors.push(error); }
            } finally { globalThis.cc._throw = originalThrow; }
            check(errors.length === 1 && errors[0] === sentinel && dispatcherErrors === 1 && !input._eventKeyboardList.length
                && input._eventHandheldList.length === 1, 'input exception identity/clear/onThrow');
            cases.exception = true;

            reset(); let reads = 0;
            Object.defineProperty(input, '_frameDispatchEvents', { configurable: true, enumerable: true, get: function inputFrameGetter() { ++reads; return frame; } });
            sample('getter'); check(reads === 1, 'dynamic frame getter');
            Object.defineProperty(input, '_frameDispatchEvents', { configurable: true, writable: true, enumerable: true, value: frame });
            cases.getter = reads;
            reset();
            const getterError = {}, getterErrors = [], previousThrow = globalThis.cc._throw;
            Object.defineProperty(input, '_frameDispatchEvents', { configurable: true, get: function throwingInputGetter() { throw getterError; } });
            globalThis.cc._throw = error => getterErrors.push(error);
            try {
                if (native) check(!sample('getterFailure'), 'throwing getter reported success');
                else try { sample('getterFailure'); } catch (error) { getterErrors.push(error); }
            } finally { globalThis.cc._throw = previousThrow; }
            check(getterErrors.length === 1 && getterErrors[0] === getterError, 'input getter error identity');
            Object.defineProperty(input, '_frameDispatchEvents', { configurable: true, writable: true, enumerable: true, value: frame });
            cases.getterFailure = true;

            // Exercise the unmodified PAL event constructors and Input dispatch
            // with queued data. This injects JSB callbacks, not OS window input.
            restore(input, descriptors); restore(mouse, mouseDescriptors); restore(touch, touchDescriptors);
            for (const name of queues) input[name].length = 0;
            mc.clear(); tc.clear();
            input._emitEvent = emit;
            // This Windows player has no touch capability. Opt in explicitly
            // to test the touch adapter; remove these test listeners afterward.
            if (!cc.sys.hasFeature(cc.sys.Feature.INPUT_TOUCH)) {
                forwardTouch = event => input._dispatchEventTouch(event);
                for (const type of ['touch-start', 'touch-move', 'touch-end']) touch.on(type, forwardTouch);
            }
            const deliveries = [];
            input._eventDispatcherList = [{ dispatchEvent(event) {
                const row = { type: event.type, window: event.windowId };
                if (event instanceof cc.EventMouse) {
                    row.kind = 'mouse'; row.x = event.getLocationX(); row.y = event.getLocationY(); row.button = event.getButton();
                } else if (event instanceof cc.EventTouch) {
                    row.kind = 'touch'; row.id = event.touch.getID(); row.x = event.touch.getLocationX(); row.y = event.touch.getLocationY();
                } else { row.kind = 'keyboard'; row.key = event.keyCode; }
                deliveries.push(row); return false;
            }, onThrowException() { throw Error('unexpected PAL dispatch failure'); } }];
            jsb.onMouseDown({ x: 13, y: 17, xDelta: 0, yDelta: 0, button: 0, windowId: 1 });
            jsb.onMouseMove({ x: 19, y: 23, xDelta: 6, yDelta: 6, button: 0, windowId: 1 });
            jsb.onMouseUp({ x: 19, y: 23, xDelta: 0, yDelta: 0, button: 0, windowId: 1 });
            jsb.onMouseWheel({ x: 19, y: 23, wheelDeltaX: 0, wheelDeltaY: 1, button: 0, windowId: 1 });
            jsb.onTouchStart([{ identifier: 57, clientX: 31, clientY: 37 }], 1);
            jsb.onTouchMove([{ identifier: 57, clientX: 41, clientY: 43 }], 1);
            jsb.onTouchEnd([{ identifier: 57, clientX: 47, clientY: 53 }], 1);
            jsb.onKeyDown({ keyCode: 65, windowId: 1 }); jsb.onKeyUp({ keyCode: 65, windowId: 1 });
            check(!deliveries.length, 'native PAL dispatched before input phase');
            sample('realPAL');
            check(deliveries.filter(row => row.kind === 'mouse').length === 4
                && deliveries.filter(row => row.id === 57).length === 3
                && deliveries.slice(-2).map(row => row.type).join() === 'keydown,keyup'
                && deliveries.every(row => row.window === 1), 'PAL event conversion/order ' + JSON.stringify(deliveries));
            cases.pal = deliveries;
            const delivered = deliveries.length;
            sample('afterDrain');
            check(deliveries.length === delivered, 'drained input repeated delivery');
            if (native) check(counts.afterDrain === 0, 'drained input API entry');
            if (native) check(counts.empty === 0, 'empty input API entry');
            console.log('INPUT_FRAME ' + JSON.stringify({ native, counts, cases }));
        } catch (error) { console.error('INPUT_FRAME_FAILED ' + error.stack); cc.game.end(); return; }
        finally {
            if (forwardTouch) for (const type of ['touch-start', 'touch-move', 'touch-end']) touch._ccprivate$_eventTarget.off(type, forwardTouch);
            restore(input, descriptors); restore(mouse, mouseDescriptors); restore(touch, touchDescriptors);
            restore(mc, cacheDescriptors[0]); restore(tc, cacheDescriptors[1]);
        }
        if (native && !restarted) {
            jsb.fileUtils.writeStringToFile('1', marker);
            director.once(cc.DirectorEvent.END_FRAME, () => __restartVM());
        } else cc.game.end();
    }
}
