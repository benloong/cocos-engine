function installSourceDispatchObserver() {
    globalThis.__sourceDispatchMetadata = [];
    const setup = jsb.Director?._installPointerSources;
    if (setup?.length !== 4 && setup?.length !== 5 && setup?.length !== 6 && setup?.length !== 7 && setup?.length !== 8 && setup?.length !== 9) return;
    const wrapped = function (...args) {
        if (args.length === 2 && typeof args[1] === 'boolean') __sourceDispatchMetadata[Number(args[1])] = args[0];
        return Reflect.apply(setup, this, args);
    };
    Object.defineProperty(wrapped, 'length', { value: setup.length }); jsb.Director._installPointerSources = wrapped;
}
function installSourceDispatchFixture(cc, mode) {
    const { director, input, Vec2, EventMouse } = cc, native = mode === 'ON', restart = ['ON', 'OLD'].includes(mode);
    const check = (ok, why) => { if (!ok) throw Error(why); }, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Source dispatch'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('SOURCE_DISPATCH_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause(); const marker = jsb.fileUtils.getWritablePath() + 'source-dispatch-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const cases = {}, observations = [], prototypes = [Object.getPrototypeOf(input._mouseInput), Object.getPrototypeOf(input._touchInput)];
        const names = [['_ccprivate$_getLocation', '_ccprivate$_dispatchEvent', '_ccprivate$_dispatchMouseWheel', '_ccprivate$_dispatchWindowLeave', '_ccprivate$_dispatchWindowEnter'], ['_ccprivate$_getLocation', '_ccprivate$_dispatchEvent']];
        const signatures = prototypes.map((proto, kind) => names[kind].map(name => Function.prototype.toString.call(proto[name]).includes('[native code]')));
        for (const flags of signatures) for (const flag of flags) check(flag === native, 'source dispatch implementation');
        const method = (touch, index) => prototypes[Number(touch)][names[Number(touch)][index]];
        let answer;
        const driver = { invoke() { try { answer = { value: Reflect.apply(this.method, this.owner, this.args) }; } catch (error) { answer = { threw: true, error }; } } };
        const attempt = (name, owner, selected, args = []) => { Object.assign(driver, { owner, method: selected, args }); observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return answer; };
        const call = (name, owner, selected, args = []) => { const result = attempt(name, owner, selected, args); if (result.threw) throw result.error; return result.value; };
        const originalDPR = Object.getOwnPropertyDescriptor(jsb.device, 'getDevicePixelRatio'), savedBase = Object.getPrototypeOf(Vec2);
        const sentinel = Symbol('source-error'), rawType = Symbol('source-type'), rawButton = Symbol('button'), rawWindow = Symbol('window');
        let ratio = 2, trace = [];
        jsb.device.getDevicePixelRatio = function selectedDPR() { trace.push('dpr'); return ratio; };
        const pair = value => [String(value.x), String(value.y)];
        try {
            const size = { get height() { trace.push('height'); return { [Symbol.toPrimitive](hint) { trace.push('height:' + hint); return 101; } }; } };
            const manager = { get getWindow() { trace.push('getWindow:callee'); return function (id) { check(this === manager && id === rawWindow, 'raw window'); trace.push('getWindow'); return { get getViewSize() { trace.push('getViewSize:callee'); return function () { trace.push('getViewSize'); return size; }; } }; }; } };
            const owner = { get _ccprivate$_windowManager() { trace.push('manager'); return manager; } };
            const packet = { get windowId() { trace.push('windowId'); return rawWindow; }, get x() { trace.push('x'); return { [Symbol.toPrimitive](hint) { trace.push('x:' + hint); return 7; } }; }, get y() { trace.push('y'); return { valueOf() { trace.push('y:valueOf'); return 11; } }; } };
            const point = call('mouseLocation', owner, method(false, 0), [packet]);
            check(point instanceof Vec2 && point.x === 14 && point.y === 79, 'location result'); cases.mouseLocation = [pair(point), trace.splice(0)];
            const touchPoint = call('touchLocation', null, method(true, 0), [{ clientX: 3, clientY: 5 }, { height: 99 }]);
            check(touchPoint instanceof Vec2 && touchPoint.x === 6 && touchPoint.y === 89, 'touch location ignores receiver'); cases.touchLocation = [pair(touchPoint), trace.splice(0)];
            const big = (1n << 257n) + (1n << 129n) + 0xffffffffn;
            ratio = -((1n << 193n) + 0xffffffffn);
            const bigintPoint = call('bigintLocation', undefined, method(true, 0), [{ clientX: big, clientY: -big }, { height: 9n }]);
            check(bigintPoint.x === big * ratio && bigintPoint.y === 9n - -big * ratio, 'large signed multiplication'); cases.bigintLocation = pair(bigintPoint); trace.length = 0;
            const zero = call('zeroLocation', {}, method(true, 0), [{ clientX: 0n, clientY: 0n }, { height: 0n }]);
            check(Object.is(zero.x, 0) && Object.is(zero.y, 0), 'Vec2 falsy defaults'); cases.zeroLocation = pair(zero); trace.length = 0;
            const factors = [1n, -1n, (1n << 64n) - 1n, -((1n << 129n) - 1n), big];
            call('arithmeticGrid', null, function () {
                for (const a of [0n, ...factors]) for (const b of factors) {
                    ratio = b; const value = Reflect.apply(method(true, 0), null, [{ clientX: a, clientY: -a }, { height: 9n }]);
                    check(value.x === (a * b || 0) && value.y === (9n + a * b || 0), 'BigInt product oracle');
                }
            }); cases.arithmeticGrid = 30; trace.length = 0;
            ratio = 2;
            check(attempt('mixedNumeric', null, method(true, 0), [{ clientX: 1n, clientY: 0 }, { height: 0 }]).error instanceof TypeError, 'mixed BigInt'); trace.length = 0;
            check(attempt('rawLocationError', {}, method(false, 0), [{ get windowId() { throw sentinel; } }]).error instanceof TypeError, 'owner access precedes packet');
            check(attempt('rawWindowError', { _ccprivate$_windowManager: { getWindow() { throw sentinel; } } }, method(false, 0), [{ windowId: rawWindow }]).error === sentinel, 'raw window exception');
            check(attempt('rawNumericError', null, method(true, 0), [{ clientX: { valueOf() { throw sentinel; } } }, {}]).error === sentinel, 'raw numeric exception'); trace.length = 0;
            check(attempt('symbolNumeric', null, method(true, 0), [{ clientX: rawType }, {}]).error instanceof TypeError, 'Symbol numeric failure'); trace.length = 0;
            const primitiveManager = Object.getOwnPropertyDescriptor(Number.prototype, '_ccprivate$_windowManager'); let rawThis;
            try {
                Object.defineProperty(Number.prototype, '_ccprivate$_windowManager', { configurable: true, get() { 'use strict'; rawThis = this; return manager; } });
                call('primitiveMouseLocation', 37, method(false, 0), [packet]); check(rawThis === 37, 'strict primitive location receiver'); cases.primitiveLocation = trace.splice(0);
            } finally { if (primitiveManager) Object.defineProperty(Number.prototype, '_ccprivate$_windowManager', primitiveManager); else delete Number.prototype._ccprivate$_windowManager; }
            const sx = Object.getOwnPropertyDescriptor(Vec2.prototype, 'x'), sy = Object.getOwnPropertyDescriptor(Vec2.prototype, 'y');
            try {
                Object.defineProperty(Vec2.prototype, 'x', { configurable: true, set(value) { trace.push('set:x:' + value); } });
                Object.defineProperty(Vec2.prototype, 'y', { configurable: true, set(value) { trace.push('set:y:' + value); } });
                call('vectorSetters', null, method(true, 0), [{ clientX: 3, clientY: 5 }, { height: 99 }]); cases.vectorSetters = trace.splice(0);
            } finally { if (sx) Object.defineProperty(Vec2.prototype, 'x', sx); else delete Vec2.prototype.x; if (sy) Object.defineProperty(Vec2.prototype, 'y', sy); else delete Vec2.prototype.y; }
            function selectedVectorBase() { check(new.target === Vec2 && arguments.length === 0, 'Vec2 super'); trace.push('super'); return new Proxy({}, { set(object, key, value) { trace.push('write:' + key); object[key] = value; return true; } }); }
            try { Object.setPrototypeOf(Vec2, selectedVectorBase); cases.vectorSuper = [pair(call('vectorSuper', null, method(true, 0), [{ clientX: 4, clientY: 7 }, { height: 77 }])), trace.splice(0)]; }
            finally { Object.setPrototypeOf(Vec2, savedBase); }
            let delivered;
            const target = { emit(type, event) { check(this === target && type === rawType && arguments.length === 2, 'source emit'); trace.push('emit'); delivered = event; return sentinel; } };
            const previous = { x: 17n, y: -9n, get set() { trace.push('point:set:callee'); return function (x, y) { check(this === previous, 'previous owner'); trace.push('point:set:' + x + ':' + y); }; } };
            const customLocation = { get x() { trace.push('location:x'); return 13; }, get y() { trace.push('location:y'); return 29; } };
            const source = { get _ccprivate$_getLocation() { trace.push('location:callee'); return function (packet) { check(this === source && packet === raw, 'location arguments'); trace.push('location:call'); return customLocation; }; }, get _ccprivate$_preMousePos() { trace.push('previous'); return previous; }, get _ccprivate$_eventTarget() { trace.push('target'); return target; } };
            let dx = 0, dy = 0;
            const raw = { get button() { trace.push('button'); return rawButton; }, get windowId() { trace.push('id'); return rawWindow; }, get xDelta() { trace.push('dx'); return ++dx; }, get yDelta() { trace.push('dy'); return ++dy; } };
            check(call('mouseRawDispatch', source, method(false, 1), [rawType, raw]) === undefined, 'source dispatch void');
            check(delivered.type === rawType && delivered.windowId === rawWindow && delivered.getButton() === rawButton && delivered._prevX === 17n && delivered._prevY === -9n && delivered._x === 13 && delivered._y === 29 && delivered.movementX === 4 && delivered.movementY === 4, 'raw dispatch fields');
            cases.mouseRawDispatch = trace.splice(0);
            const plainPacket = { button: rawButton, windowId: 1 }, plainPoint = { x: 23, y: 31 };
            const pressSource = { _ccprivate$_preMousePos: new Vec2(1, 2), _ccprivate$_getLocation() { return plainPoint; }, _ccprivate$_eventTarget: { emit(type, event) { delivered = event; } } };
            call('mouseDown', pressSource, method(false, 1), ['mouse-down', plainPacket]); check(pressSource._ccprivate$_isPressed === true && delivered.getButton() === rawButton, 'pressed');
            call('mouseUp', pressSource, method(false, 1), ['mouse-up', plainPacket]); check(pressSource._ccprivate$_isPressed === false, 'released');
            call('mouseMove', pressSource, method(false, 1), ['mouse-move', plainPacket]); check(delivered.getButton() === EventMouse.BUTTON_MISSING && delivered.movementX === 0 && delivered.movementY === 0, 'missing button/delta'); trace.length = 0; cases.mouseStates = true;
            ratio = -big;
            call('mouseBigintDelta', pressSource, method(false, 1), [rawType, { ...plainPacket, xDelta: big, yDelta: -big }]);
            check(delivered.movementX === -big * big && delivered.movementY === big * big, 'raw BigInt delta'); cases.mouseBigintDelta = [String(delivered.movementX), String(delivered.movementY)]; trace.length = 0; ratio = 2;
            const buttonDescriptor = Object.getOwnPropertyDescriptor(EventMouse.prototype, 'setButton');
            try { Object.defineProperty(EventMouse.prototype, 'setButton', { configurable: true, value() { throw sentinel; } }); check(attempt('mouseMethodError', pressSource, method(false, 1), ['mouse-down', plainPacket]).error === sentinel, 'selected method raw error'); }
            finally { Object.defineProperty(EventMouse.prototype, 'setButton', buttonDescriptor); }
            const windowTypes = [];
            const windowOwner = { _ccprivate$_eventTarget: { emit(type, event) { check(event instanceof EventMouse && event.type === type && arguments.length === 2, 'window event'); windowTypes.push(type); return sentinel; } } };
            check(call('windowLeave', windowOwner, method(false, 3)) === undefined && call('windowEnter', windowOwner, method(false, 4)) === undefined, 'window void'); cases.windows = windowTypes;
            pressSource._ccprivate$_preMousePos = new Vec2(17, 19);
            call('wheel', pressSource, method(false, 2), [{ button: 2, windowId: 1, wheelDeltaX: 3, wheelDeltaY: -7 }]);
            check(delivered.getScrollX() === 360 && delivered.getScrollY() === -840 && delivered.movementX === 6 && delivered.movementY === -12, 'Windows wheel'); cases.wheel = [delivered.getScrollX(), delivered.getScrollY(), delivered.movementX, delivered.movementY]; trace.length = 0;
            check(attempt('touchLengthError', null, method(true, 1), [rawType, { get length() { throw sentinel; } }, rawWindow]).error === sentinel, 'length before receiver');
            const emptyOwner = { _ccprivate$_windowManager: manager };
            call('touchEmpty', emptyOwner, method(true, 1), [rawType, { length: 0 }, rawWindow]); cases.touchEmpty = trace.splice(0);
            let defaultTouch;
            const defaultOwner = { _ccprivate$_windowManager: { getWindow() { return { getViewSize() { return { height: 480 }; } }; } }, _ccprivate$_getLocation() { return { x: 11, y: 13 }; }, _ccprivate$_eventTarget: { emit(type, event) { check(type === 'touch-end' && event._touches.length === 1, 'default touch manager event'); defaultTouch = event._touches[0]; } } };
            call('touchDefaultManager', defaultOwner, method(true, 1), ['touch-end', [{ identifier: 4616 }], 1]);
            check(defaultTouch && !input.getTouch(4616), 'default touch created and released'); cases.defaultTouch = true;
            const metadata = globalThis.__sourceDispatchMetadata;
            const extra = !!(metadata[0]?.service && metadata[1]?.service);
            if (extra) {
                const system = metadata[0].service, os = Object.getOwnPropertyDescriptor(system, 'os');
                try { Object.defineProperty(system, 'os', { configurable: true, value: 'OpenHarmony' }); call('harmonyWheel', pressSource, method(false, 2), [{ button: 0, windowId: 1, wheelDeltaX: 3, wheelDeltaY: -7 }]); check(delivered.getScrollX() === 3 && delivered.getScrollY() === -35, 'OpenHarmony wheel'); cases.harmonyWheel = [delivered.getScrollX(), delivered.getScrollY()]; }
                finally { Object.defineProperty(system, 'os', os); }
                const tm = metadata[1].service, saved = {}, order = [], touched = { special: true }, all = Symbol('all'), id = Symbol('id');
                for (const name of ['getOrCreateTouch', 'releaseTouch', 'getAllTouches']) saved[name] = Object.getOwnPropertyDescriptor(tm, name);
                const changed = { get length() { order.push('length'); return { valueOf() { order.push('length:valueOf'); return 3; } }; }, get 0() { order.push('row:0'); return { identifier: null }; }, get 1() { order.push('row:1'); return { identifier: 7 }; }, get 2() { order.push('row:2'); return { identifier: id }; } };
                const windowManager = { getWindow(value) { check(value === rawWindow, 'touch raw window'); order.push('window'); return { getViewSize() { order.push('size'); return {}; } }; } };
                const touchOwner = { _ccprivate$_windowManager: windowManager, _ccprivate$_getLocation(value, size) { order.push('location'); return { x: 11n, y: -13n }; }, _ccprivate$_eventTarget: { emit(type, event) { order.push('emit'); check(type === 'touch-end' && event.windowId === rawWindow && event._touches.length === 1 && event._touches[0] === touched && event._allTouches === all, 'touch event raw data'); } } };
                try {
                    tm.getOrCreateTouch = function (value, x, y) { check(this === tm && x === 11n && y === -13n, 'touch manager raw args'); order.push(value === id ? 'create:id' : 'create:7'); return value === id ? touched : null; };
                    tm.releaseTouch = function (value) { check(this === tm && value === id, 'touch release'); order.push('release'); };
                    tm.getAllTouches = function () { check(this === tm, 'all receiver'); order.push('all'); return all; };
                    check(call('touchSpecial', touchOwner, method(true, 1), ['touch-end', changed, rawWindow]) === undefined, 'touch void'); cases.touchSpecial = order.splice(0);
                    tm.getOrCreateTouch = function () { throw sentinel; };
                    check(attempt('touchManagerError', touchOwner, method(true, 1), [rawType, [{ identifier: id }], rawWindow]).error === sentinel, 'raw touch exception');
                } finally { for (const [name, descriptor] of Object.entries(saved)) Object.defineProperty(tm, name, descriptor); }
            }
            for (let kind = 0; kind < 2; ++kind) for (const name of names[kind]) check(attempt('nonconstructible', null, function () { return Reflect.construct(prototypes[kind][name], []); }).error instanceof TypeError, 'class method construct');
            cases.errors = true;
            const id = restarted ? 1 : 0;
            jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, signatures, cases, observations, extra }), marker + '.' + id + '.json'); console.log('SOURCE_DISPATCH ' + JSON.stringify({ id }));
            if (restart && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); } else cc.game.end();
        } finally { Object.defineProperty(jsb.device, 'getDevicePixelRatio', originalDPR); Object.setPrototypeOf(Vec2, savedBase); }
    }
}
