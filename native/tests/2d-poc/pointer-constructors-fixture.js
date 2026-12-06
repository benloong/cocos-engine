function installPointerConstructorsFixture(cc, mode) {
    const { director, Event, EventMouse, EventTouch, Touch, Vec2 } = cc, native = mode === 'ON';
    const check = (ok, why) => { if (!ok) throw Error(why); };
    const kinds = [Event, EventMouse, EventTouch, Touch];
    check(kinds.every(type => Function.prototype.toString.call(type).includes('[native code]') === native), 'public constructor implementation');
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Pointer constructors'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('POINTER_CONSTRUCTORS_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause(); const marker = jsb.fileUtils.getWritablePath() + 'pointer-constructors-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const observations = [], cases = {}, errors = [undefined, null, false, -0, Symbol('constructor'), 1n << 100n, {}]; let result;
        const driver = { invoke() { try { result = { value: Reflect.construct(this.type, this.args, this.target || this.type) }; } catch (error) { result = { threw: true, error }; } },
            call() { try { result = { value: Reflect.apply(this.type, undefined, []) }; } catch (error) { result = { threw: true, error }; } } };
        const attempt = (name, type, args, target, call = false) => { Object.assign(driver, { type, args, target }); observations.push(name); check(runNativePointerCallback(driver, call ? 'call' : 'invoke', [], driver), 'constructor probe ' + name); return result; };
        const make = (name, type, args = [], target) => { const result = attempt(name, type, args, target); if (result.threw) throw result.error; return result.value; };
        const base = make('event', Event, ['fixture', { valueOf() { throw Error('bubbles coerced'); } }]);
        check(base.type === 'fixture' && base.bubbles === true && base.target === null && base.currentTarget === null && base.eventPhase === 0 && !base.propagationStopped, 'base initialization');
        cases.baseKeys = Object.keys(base);
        const symbol = Symbol('type'), big = 1n << 100n, changed = [], all = [];
        const mouse = make('mouse', EventMouse, [symbol, 0, { x: big, y: -0 }, null]);
        check(mouse instanceof EventMouse && mouse instanceof Event && mouse.type === symbol && mouse._eventType === symbol && mouse.bubbles === false && mouse._prevX === big && Object.is(mouse._prevY, -0) && mouse.windowId === 0 && mouse._button === EventMouse.BUTTON_MISSING, 'mouse initialization/raw fields');
        cases.mouseKeys = Object.keys(mouse);
        const touchEvent = make('eventTouch', EventTouch, [changed, false, symbol, all]);
        check(touchEvent instanceof EventTouch && touchEvent instanceof Event && touchEvent._touches === changed && touchEvent._allTouches === all && touchEvent._eventCode === symbol && touchEvent.touch === null, 'touch event arrays/identity');
        cases.touchKeys = Object.keys(touchEvent);
        const first = make('emptyTouchA', EventTouch, [null, false, 'touch-start']), second = make('emptyTouchB', EventTouch, [false, false, 'touch-start', null]);
        check(Array.isArray(first._touches) && Array.isArray(first._allTouches) && first._touches !== first._allTouches && first._touches !== second._touches && second._allTouches === null, 'touch array defaults'); cases.defaults = true;
        const touch = make('touch', Touch, [7.25, 9.5, 43]);
        check(touch instanceof Touch && touch.getID() === 43 && touch.getLocationX() === 7.25 && touch.getStartLocation().y === 9.5, 'native touch initialization');
        const empty = make('touchDefaults', Touch); empty.setTouchInfo(11, 21, 23); check(empty.getStartLocation().x === 0, 'default touch captures its initial start'); cases.touch = true;
        for (const [index, type] of kinds.entries()) check(attempt('noNew' + index, type, [], undefined, true).error instanceof TypeError, 'constructor call without new ' + index);
        const order = []; class DerivedMouse extends EventMouse {}
        Object.defineProperty(DerivedMouse.prototype, 'windowId', { configurable: true, get() { order.push('window-get'); return big; }, set(value) { order.push(value === 0 ? 'window-zero' : 'window-final'); } });
        const derived = make('derivedMouse', DerivedMouse, ['mouse-move', true, { get x() { order.push('previous-x'); return symbol; }, get y() { order.push('previous-y'); return big; } }, undefined]);
        check(derived instanceof DerivedMouse && derived._prevX === symbol && derived._prevY === big && order.join() === 'window-zero,previous-x,previous-y,window-get,window-final', 'derived prototype/field order'); cases.order = order;
        class CustomTarget {} const reflected = make('newTarget', EventMouse, ['mouse-down'], CustomTarget);
        check(reflected instanceof CustomTarget && !(reflected instanceof EventMouse) && reflected.type === 'mouse-down', 'Reflect.construct newTarget'); cases.newTarget = true;
        let calls = 0; class DerivedTouch extends Touch { setTouchInfo(id, x, y) { ++calls; check(arguments.length === 3, 'touch info arity'); super.setTouchInfo(id, x, y); return symbol; } }
        const childTouch = make('derivedTouch', DerivedTouch, [13, 17, 47]);
        check(calls === 1 && childTouch instanceof DerivedTouch && childTouch instanceof Touch && childTouch.getID() === 47 && childTouch.getStartLocation().x === 13, 'touch public method override'); cases.derivedTouch = true;
        const originalParent = Object.getPrototypeOf(EventMouse), returned = {}, superTrace = [];
        try {
            Object.setPrototypeOf(EventMouse, function selectedSuper(type, bubbles) { check(type === symbol && bubbles === big, 'super raw arguments'); superTrace.push('super'); return returned; });
            check(make('dynamicSuper', EventMouse, [symbol, big]) === returned && !('target' in returned) && returned._eventType === symbol, 'dynamic super result');
            let prototypeReads = 0;
            const target = new Proxy(function Target() {}, { get(object, name, receiver) { if (name === 'prototype') ++prototypeReads; return Reflect.get(object, name, receiver); } });
            check(make('deferredNewTarget', EventMouse, [symbol, big], target) === returned && prototypeReads === 1, 'base super alone allocates its receiver');
            Object.setPrototypeOf(EventMouse, new Proxy(function selectedSuper() { throw Error('proxy target called'); }, {
                construct(_target, args) { check(args[0] === symbol && args[1] === big, 'proxy super raw args'); superTrace.push('proxy-super'); return returned; },
            }));
            prototypeReads = 0;
            check(make('proxySuper', EventMouse, [symbol, big], target) === returned && prototypeReads === 0, 'proxy super controls prototype allocation');
        } finally { Object.setPrototypeOf(EventMouse, originalParent); }
        cases.super = superTrace;
        let prototypeReads = 0;
        const target = new Proxy(function Target() {}, { get(object, name, receiver) { if (name === 'prototype') ++prototypeReads; return Reflect.get(object, name, receiver); } });
        make('defaultNewTarget', EventMouse, ['mouse-move'], target); check(prototypeReads === 1, 'default super reads prototype once'); cases.prototypeReads = prototypeReads;
        for (const [i, error] of errors.entries()) {
            const failed = attempt('previousError' + i, EventMouse, ['mouse-move', false, { get x() { throw error; } }]);
            check(failed.threw && Object.is(failed.error, error), 'previous getter raw exception ' + i);
        }
        cases.errors = errors.length;
        for (const name of ['NO_TYPE', 'NONE', 'CAPTURING_PHASE', 'AT_TARGET', 'BUBBLING_PHASE']) check(EventMouse[name] === Event[name] && EventTouch[name] === Event[name], 'static inheritance ' + name);
        check(EventMouse.length === 4 && EventTouch.length === 3 && Touch.length === 2 && Event.length === 2, 'constructor arity'); cases.statics = true;
        check(Event.EventMouse === EventMouse && Event.EventTouch === EventTouch && EventMouse.prototype.constructor === EventMouse && EventTouch.prototype.constructor === EventTouch, 'public constructor aliases'); cases.aliases = true;
        const hidden = !('_TouchPoint' in jsb.Director) && (!native ||
            (!('_Touch' in jsb.Director) && !('_installNativeTouch' in jsb.Director)));
        if (native) {
            check(Event === jsb.Event && EventMouse === jsb.EventMouse && EventTouch === jsb.EventTouch && Touch === jsb.Touch, 'public binding identity');
            check(hidden && touch._point.constructor === Vec2 && Object.getPrototypeOf(Touch.prototype) === Object.prototype, 'internal constructor/prototype visibility');
        }
        const id = restarted ? 1 : 0;
        check(jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, cases, observations, hidden }), marker + '.' + id + '.json'), 'constructor result file');
        console.log('POINTER_CONSTRUCTORS ' + JSON.stringify({ id }));
        if (['ON', 'OLD'].includes(mode) && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
