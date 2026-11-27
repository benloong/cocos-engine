function installPointerMethodsFixture(cc, mode) {
    const { director, Event, EventMouse, EventTouch, Touch, Vec2 } = cc, native = ['ON', 'OLD'].includes(mode);
    const check = (ok, why) => { if (!ok) throw Error(why); };
    check(Function.prototype.toString.call(EventMouse.prototype.getLocation).includes('[native code]') === native, 'pointer method implementation');
    check(!('NativePointerMethods' in cc) && !('NativePointerMethods' in jsb), 'implementation type exported');
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Pointer public methods'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('POINTER_METHODS_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause(); const marker = jsb.fileUtils.getWritablePath() + 'pointer-methods-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const cases = {}, observations = [], view = cc.view, saved = {};
        for (const name of ['_viewportRect', '_scaleX', '_scaleY', '_designResolutionSize']) saved[name] = view[name];
        view._viewportRect = { x: 11, y: 13 }; view._scaleX = 2; view._scaleY = 4; view._designResolutionSize = { height: 300 };
        let last;
        const driver = { invoke() { try { last = { value: Reflect.apply(this.fn, this.receiver, this.args) }; } catch (error) { last = { error, threw: true }; } } };
        const attempt = (name, receiver, fn, args = []) => {
            Object.assign(driver, { receiver, fn, args }); observations.push(name);
            check(runNativePointerCallback(driver, 'invoke', [], driver), 'pointer host invocation ' + name); return last;
        };
        const observe = (name, receiver, fn, args = []) => { const value = attempt(name, receiver, fn, args); if (value.threw) throw value.error; return value.value; };
        const method = (owner, name, args = []) => observe(name, owner, owner[name], args);
        const pair = value => [value.x, value.y];
        const mouse = new EventMouse('mouse-move', true, new Vec2(11.125, -7.75), 1);
        const touch = new Touch(3.25, 5.5, 41); touch.setPoint(37.25, 51.5); touch.setPrevPoint(11.125, -7.75);
        const eventTouch = new EventTouch([touch], true, 'touch-move', [touch]); eventTouch.touch = touch;
        try {
            method(mouse, 'setLocation', [37.25, 51.5]); method(mouse, 'setScrollData', [3.25, -4.5]); method(mouse, 'setButton', [2]);
            cases.mouseScalars = ['getScrollX', 'getScrollY', 'getButton', 'getLocationX', 'getLocationY', 'getDeltaX', 'getDeltaY', 'getUIDeltaX', 'getUIDeltaY', 'getUILocationX', 'getUILocationY'].map(name => method(mouse, name));
            cases.mouseVectors = {};
            for (const name of ['getLocation', 'getPreviousLocation', 'getDelta', 'getUILocation', 'getUIPreviousLocation', 'getUIDelta', 'getLocationInView']) {
                const fresh = method(mouse, name), out = new Vec2(); check(fresh instanceof Vec2, 'mouse vector class ' + name);
                check(method(mouse, name, [out]) === out, 'mouse output identity ' + name); check(pair(fresh).join() === pair(out).join(), 'mouse vector value ' + name); cases.mouseVectors[name] = pair(fresh);
            }
            cases.touchScalars = ['getLocationX', 'getLocationY', 'getUILocationX', 'getUILocationY'].map(name => method(touch, name));
            let prototype = Touch.prototype, modified;
            while (prototype && !modified) { modified = Object.getOwnPropertyDescriptor(prototype, 'lastModified')?.get; prototype = Object.getPrototypeOf(prototype); }
            const modifiedToken = 1n << 100n;
            check(observe('lastModified', touch, modified) === touch.lastModified && observe('modifiedRaw', { _lastModified: modifiedToken }, modified) === modifiedToken, 'modified getter raw result');
            cases.modified = true;
            cases.touchVectors = {};
            for (const name of ['getLocation', 'getPreviousLocation', 'getStartLocation', 'getUILocation', 'getUIPreviousLocation', 'getUIStartLocation', 'getDelta', 'getUIDelta', 'getLocationInView', 'getPreviousLocationInView', 'getStartLocationInView']) {
                const fresh = method(touch, name), out = new Vec2(); check(fresh instanceof Vec2 && method(touch, name, [out]) === out, 'touch vector class/output ' + name); cases.touchVectors[name] = pair(fresh);
            }
            cases.eventTouchVectors = {};
            for (const name of ['getLocation', 'getPreviousLocation', 'getStartLocation', 'getUILocation', 'getUIStartLocation', 'getDelta', 'getUIDelta', 'getLocationInView']) {
                const out = new Vec2(); check(method(eventTouch, name, [out]) === out, 'event touch output identity'); cases.eventTouchVectors[name] = pair(out);
            }
            cases.eventTouchScalars = ['getDeltaX', 'getDeltaY', 'getLocationX', 'getLocationY', 'getID'].map(name => method(eventTouch, name));
            check(method(eventTouch, 'getTouches') === eventTouch._touches && method(eventTouch, 'getAllTouches') === eventTouch._allTouches, 'touch arrays must be live');
            const clone = method(touch, 'clone'); check(clone instanceof Touch && clone !== touch && clone.getID() === 41, 'clone type/identity');
            check(pair(clone.getLocation()).join() === pair(touch.getLocation()).join() && pair(clone.getStartLocation()).join() === '3.25,5.5', 'clone state'); cases.clone = true;
            const base = new Event('fixture', false), token = Symbol('raw field'), large = 1n << 100n;
            check(method(base, 'reuse', [token, large]) === undefined && method(base, 'getType') === token && base.bubbles === large, 'reuse raw values');
            base.currentTarget = token; base.propagationStopped = 0; base.propagationImmediateStopped = large;
            check(method(base, 'getCurrentTarget') === token && method(base, 'isStopped') === large, 'base raw results'); method(base, 'unuse');
            check(base.type === Event.NO_TYPE && base.eventPhase === Event.NONE && base.target === null && !base.propagationStopped && base.bubbles === large, 'unuse fields'); cases.base = true;
            method(mouse, 'setLocation', [token, large]); check(method(mouse, 'getLocationX') === token && method(mouse, 'getLocationY') === large, 'raw mouse fields'); cases.rawFields = true;
            const empty = new EventTouch([], false, 'touch-start'); const unused = new Vec2(7, 9);
            for (const name of ['getLocation', 'getPreviousLocation', 'getStartLocation', 'getUILocation', 'getUIStartLocation', 'getDelta', 'getUIDelta', 'getLocationInView']) {
                const value = method(empty, name, [unused]); check(value instanceof Vec2 && value !== unused && value.x === 0 && value.y === 0, 'empty touch creates independent zero vector');
            }
            check(method(empty, 'getID') === null && method(empty, 'getDeltaX') === 0, 'empty touch scalars'); cases.empty = true;
            const descriptor = Object.getOwnPropertyDescriptor(Vec2, 'set'), order = [], out = {};
            Object.defineProperty(Vec2, 'set', { configurable: true, get() { order.push('callee'); return function selectedStaticSet(destination, x, y) { check(this === Vec2 && arguments.length === 3, 'static set receiver'); order.push('call'); destination.x = x; destination.y = y; return {}; }; } });
            try { const borrowed = { get _x() { order.push('x'); return token; }, get _y() { order.push('y'); return large; } };
                check(observe('staticSetOverride', borrowed, EventMouse.prototype.getLocation, [out]) === out && out.x === token && out.y === large, 'static method raw args/result');
            } finally { Object.defineProperty(Vec2, 'set', descriptor); }
            check(order.join() === 'callee,x,y,call', 'static method evaluation order'); cases.staticOrder = order;
            const subtractOrder = [], result = { get set() { subtractOrder.push('set'); return Vec2.prototype.set; }, get subtract() { subtractOrder.push('subtract'); return Vec2.prototype.subtract; } };
            const borrowedTouch = { get _point() { subtractOrder.push('point'); return { x: 7, y: 9 }; }, get _prevPoint() { subtractOrder.push('previous'); return { x: 2, y: 3 }; } };
            check(observe('subtractOrder', borrowedTouch, Touch.prototype.getDelta, [result]) === result && result.x === 5 && result.y === 6, 'borrowed touch delta');
            check(subtractOrder.join() === 'set,point,subtract,previous', 'subtract callee must precede argument'); cases.subtractOrder = subtractOrder;
            const touches = [], receiverOrder = [], second = { get setTouchInfo() { receiverOrder.push('callee'); return function selectedTouchInfo(...args) { touches.push([this, ...args]); }; } }, third = { getID() { receiverOrder.push('id'); return token; } };
            let reads = 0; const borrowedEvent = { get touch() { receiverOrder.push('touch'); return ++reads === 2 ? second : third; } };
            observe('touchSetterOrder', borrowedEvent, EventTouch.prototype.setLocation, [large, out]);
            check(touches.length === 1 && touches[0][0] === second && touches[0][1] === token && touches[0][2] === large && touches[0][3] === out && receiverOrder.join() === 'touch,touch,callee,touch,id', 'touch setter receiver/callee order'); cases.setterOrder = receiverOrder;
            const previousDelta = touch.getDelta; let temporary;
            touch.getDelta = function selectedDeltaOverride(value) { if (temporary) check(value === temporary, 'shared event temporary identity'); temporary = value; return { x: token, y: large }; };
            try { check(method(eventTouch, 'getDeltaX') === token && method(eventTouch, 'getDeltaY') === large, 'actual delta method return'); } finally { touch.getDelta = previousDelta; }
            cases.deltaOverride = true;
            const scalar = EventMouse.prototype.getDeltaX, uiScalar = EventMouse.prototype.getUIDeltaX;
            let operations = 0;
            for (let i = 0; i < 48; ++i) {
                let a = (1n << BigInt(64 + (i % 4) * 31)) + BigInt(i * 33), b = i % 3 === 0 ? a : (1n << BigInt(i % 90)) + BigInt(100 - i);
                if (i & 1) a = -a; if (i & 2) b = -b; const divisor = (i % 3 === 0 ? (1n << BigInt(64 + i)) + BigInt(i + 1) : BigInt(i % 7 + 1)) * (i & 4 ? -1n : 1n), owner = { _x: a, _prevX: b };
                check(observe('bigSubtract' + i, owner, scalar) === a - b, 'BigInt subtraction ' + i); view._scaleX = divisor;
                check(observe('bigDivide' + i, owner, uiScalar) === (a - b) / divisor, 'BigInt division ' + i); operations += 2;
            }
            view._scaleX = 0n; check(attempt('bigZero', { _x: 1n, _prevX: 0n }, uiScalar).error instanceof RangeError, 'BigInt zero division');
            view._scaleX = 2; check(attempt('mixedNumeric', { _x: 1n, _prevX: 0 }, scalar).error instanceof TypeError, 'mixed numeric types'); cases.bigNumeric = operations;
            for (const [i, values] of [[-0, 0], [0, -0], [NaN, 1], [Infinity, Infinity], [-Infinity, 3], ['7.25', '2'], [null, false], [true, undefined]].entries()) {
                const value = observe('numberSubtract' + i, { _x: values[0], _prevX: values[1] }, scalar);
                check(Object.is(value, values[0] - values[1]), 'numeric arithmetic ' + i);
            }
            cases.numeric = 8;
            const numericOrder = [], left = { [Symbol.toPrimitive](hint) { numericOrder.push(hint); return token; } }, right = { valueOf() { numericOrder.push('right'); return 1; } };
            check(attempt('symbolNumeric', { get _x() { numericOrder.push('left-field'); return left; }, get _prevX() { numericOrder.push('right-field'); return right; } }, scalar).error instanceof TypeError, 'Symbol numeric error');
            check(numericOrder.join() === 'left-field,right-field,number', 'ToNumeric must finish left before coercing right'); cases.numericOrder = numericOrder;
            let inputCalls = 0;
            const selectedInputMethod = function selectedDirectInput(event) { check(event === mouse && arguments.length === 5, 'direct input payload/arity'); ++inputCalls; };
            mouse.setLocation(37.25, 51.5); mouse.type = 'mouse-wheel'; cc.input.on('mouse-wheel', selectedInputMethod);
            try { check(observe('inputMouse', cc.input, cc.input._dispatchEventMouse, [mouse]) === undefined && inputCalls === 1, 'direct input mouse'); }
            finally { cc.input.off('mouse-wheel', selectedInputMethod); }
            const writeOrder = [], proxyEvent = new Proxy({ getTouches() { return [token]; } }, {
                set(target, name, value) { writeOrder.push(String(name)); target[name] = value; return true; },
                getOwnPropertyDescriptor() { throw Error('unexpected speculative event descriptor'); },
            });
            const borrowedInput = { _emitEvent(event) { check(this === borrowedInput && event === proxyEvent && arguments.length === 1, 'borrowed input receiver/args'); writeOrder.push('emit'); return large; } };
            check(observe('inputTouchProxy', borrowedInput, cc.input._dispatchEventTouch, [proxyEvent]) === undefined, 'void input dispatch result');
            check(writeOrder.join() === 'touch,propagationImmediateStopped,propagationStopped,emit', 'touch proxy write order'); cases.inputProxy = writeOrder;
            borrowedInput._emitEvent = function selectedInputFailure() { throw token; };
            const failed = attempt('inputRawError', borrowedInput, cc.input._dispatchEventMouse, [mouse]);
            check(failed.threw && failed.error === token, 'borrowed input raw exception'); cases.inputError = true;
            const getterFailure = attempt('inputGetterError', borrowedInput, cc.input._dispatchEventTouch, [{ get getTouches() { throw large; } }]);
            check(getterFailure.threw && getterFailure.error === large, 'input method getter exception');
            const setterEvent = new Proxy({ getTouches() { return [token]; } }, { set() { throw undefined; } });
            const setterFailure = attempt('inputSetterError', borrowedInput, cc.input._dispatchEventTouch, [setterEvent]);
            check(setterFailure.threw && setterFailure.error === undefined, 'input touch setter exception'); cases.inputAccessors = true;
            const errors = [undefined, null, false, -0, token, large, out];
            for (const [i, error] of errors.entries()) { const owner = { get _x() { throw error; } }; const result = attempt('rawGetter' + i, owner, EventMouse.prototype.getLocationX); check(result.threw && Object.is(result.error, error), 'raw getter error ' + i); }
            cases.errors = errors.length;
        } finally { for (const name of Object.keys(saved)) view[name] = saved[name]; }
        const id = restarted ? 1 : 0;
        check(jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, cases, observations }), marker + '.' + id + '.json'), 'fixture result file');
        console.log('POINTER_METHODS ' + JSON.stringify({ id }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
