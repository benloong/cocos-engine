/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { input } from './input';
import { EventMouse, EventTouch } from './types';
import { CallbackList } from '../core/event/callbacks-invoker';
import { screenAdapter } from 'pal/screen-adapter';
import { systemInfo } from 'pal/system-info';
import { sys } from '../core/platform/sys';
import { invokeScriptEvent, nativeEventCalls } from '../core/event/native-event-bridge.jsb';

declare const jsb: any;
export function installNativePointerSources (): void {
    if (typeof jsb.Director?._installPointerSources !== 'function') return;
    const source = input as any, mouse = source._mouseInput, touch = source._touchInput;
    const descriptor = (owner, name): PropertyDescriptor | undefined => {
        for (let current = owner; current; current = Object.getPrototypeOf(current)) {
            const result = Object.getOwnPropertyDescriptor(current, name);
            if (result) return result;
        }
        return undefined;
    };
    const check = (owner, name): unknown[] => [owner, name, descriptor(owner, name)];
    const snapshot = (owner, types) => {
        const target = owner._ccprivate$_eventTarget;
        return {
            source: owner, target, table: target._callbackTable, emit: target.emit,
            rows: Object.fromEntries(types.map(type => [type, (target._callbackTable[type]?.callbackInfos || [])
                .map(info => info && [info.callback, info.target, info.once, info.check])])),
        };
    };
    const mouseModel = snapshot(mouse, ['mouse-down', 'mouse-move', 'mouse-up', 'mouse-wheel', 'mouse-leave-window', 'mouse-enter-window']);
    const touchModel = snapshot(touch, ['touch-start', 'touch-move', 'touch-end', 'touch-cancel']);
    const common = [check(source, '_dispatchEventMouse'), check(source, '_dispatchEventTouch'), check(source, '_simulateEventTouch'),
        check(source, '_emitEvent'), check(EventTouch.prototype, 'getTouches'), check(EventMouse.prototype, 'getLocationX'),
        check(EventMouse.prototype, 'getLocationY'), check(screenAdapter, 'devicePixelRatio'),
        check(jsb.device, 'getDevicePixelRatio'), check(systemInfo, 'os')];
    common.push(...['setLocation', 'setButton', 'setScrollData'].map(name => check(EventMouse.prototype, name)), check(EventMouse, 'BUTTON_MISSING'));
    const baseFields = ['type', 'bubbles', 'target', 'currentTarget', 'eventPhase', 'propagationStopped', 'propagationImmediateStopped'];
    for (const [prototype, fields] of [
        [EventMouse.prototype, [...baseFields, 'movementX', 'movementY', 'windowId', 'preventSwallow', '_eventType', '_button', '_x', '_y', '_prevX', '_prevY', '_scrollX', '_scrollY']],
        [EventTouch.prototype, [...baseFields, 'touch', 'simulate', 'windowId', 'preventSwallow', '_eventCode', '_touches', '_allTouches']],
    ] as const) for (const name of fields) common.push(check(prototype, name));
    const chain = [EventMouse, EventTouch, EventMouse.prototype, EventTouch.prototype].map(owner => [owner, Object.getPrototypeOf(owner)]);
    const manager = mouse._ccprivate$_windowManager;
    const mainWindow = manager.getWindow(1);
    if (mainWindow) common.push(check(Object.getPrototypeOf(mainWindow), 'getViewSize'));
    jsb.Director._installPointerSources({
        input: source, mouse: mouseModel, touch: touchModel, point: mouse._ccprivate$_preMousePos,
        dispatchMouse: source._dispatchEventMouse,
        mouseMethod: mouse._ccprivate$_dispatchEvent, wheelMethod: mouse._ccprivate$_dispatchMouseWheel,
        enterMethod: mouse._ccprivate$_dispatchWindowEnter, leaveMethod: mouse._ccprivate$_dispatchWindowLeave,
        touchMethod: touch._ccprivate$_dispatchEvent,
        common, chain, mouseChecks: [check(mouse, '_ccprivate$_getLocation'), check(mouse._ccprivate$_preMousePos, 'set'),
            ...['_ccprivate$_dispatchEvent', '_ccprivate$_dispatchMouseWheel', '_ccprivate$_dispatchWindowEnter', '_ccprivate$_dispatchWindowLeave'].map(name => check(mouse, name))],
        touchChecks: [check(touch, '_ccprivate$_getLocation'), check(touch, '_ccprivate$_dispatchEvent')],
        manager, getWindow: manager.getWindow, getViewSize: mainWindow && mainWindow.getViewSize,
        pointSet: mouse._ccprivate$_preMousePos.set, purge: CallbackList.prototype.purgeCanceled,
        simulate: !sys.hasFeature(sys.Feature.INPUT_TOUCH),
        wheelX: systemInfo.os === sys.OS.OPENHARMONY ? 1 : 120,
        wheelY: systemInfo.os === sys.OS.OPENHARMONY ? 5 : 120,
    }, nativeEventCalls ? Function.prototype : (receiver, method, args: unknown[]): boolean => invokeScriptEvent(() => Reflect.apply(method, receiver, args)));
    if (typeof jsb.Director._installPointerCaches === 'function') {
        const cacheModel = (owner, isTouch) => {
            const cache = owner._ccprivate$_cache;
            const probe = { _ccprivate$_events: [], _ccprivate$_length: 0 };
            if (isTouch) cache.push.call(probe, 'touch-start', [], 0);
            else cache.push.call(probe, 'mouse-move', null);
            const names = isTouch ? ['onTouchStart', 'onTouchMove', 'onTouchEnd', 'onTouchCancel']
                : ['onMouseDown', 'onMouseMove', 'onMouseUp', 'onMouseWheel', 'onWindowEnter', 'onWindowLeave'];
            return { source: owner, cache, entryPrototype: Object.getPrototypeOf(probe._ccprivate$_events[0]), arrayPush: Array.prototype.push,
                callbacks: Object.fromEntries(names.map(name => [name, jsb[name]])), objectConstructor: Object, assign: Object.assign,
                nativeCallbacks: true, reflectGet: Reflect.get };
        };
        const native = jsb.Director._installPointerCaches(cacheModel(mouse, false), cacheModel(touch, true));
        if (native?.callbacks) {
            Object.assign(jsb, native.callbacks);
            Object.assign(mouse, native.mouse);
        }
    }
}
