/*
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
*/
import { NodeEventProcessor, DispatcherEventType } from './node-event-processor';
import { isCCObject, isValid } from '../core/data/object';
import { callNativeEvent, eventIdentity, invokeScriptEvent } from '../core/event/native-event-bridge.jsb';
import { Event } from '../input/types/event/event';
import { EventMouse } from '../input/types/event/event-mouse';
import { EventTouch } from '../input/types/event/event-touch';
import { Vec2 } from '../core/math/vec2';

declare const jsb: any;

export function installLegacyNativeNodeProcessor (): void {
if (typeof jsb.Node._onEvent === 'function') {
    const native = jsb.Node;
    const nativeTargets = typeof jsb.Director?._installNativeWidgets === 'function';
    if (typeof jsb.Director?._installPointerTouchMethods === 'function') native._installEventPrototype(Event.prototype, EventMouse.prototype, EventTouch.prototype);
    else if (typeof jsb.Director?._installNodePointerMethods === 'function') native._installEventPrototype(Event.prototype, EventMouse.prototype);
    else native._installEventPrototype(Event.prototype);
    const proto = NodeEventProcessor.prototype as any;
    const adapters = new WeakMap<NodeEventProcessor, { capturing: any; bubbling: any }>();
    const removed = (processor: any): void => {
        if (processor.shouldHandleEventTouch && !processor._hasTouchListeners()) processor.shouldHandleEventTouch = false;
        if (processor.shouldHandleEventMouse && !processor._hasMouseListeners()) processor.shouldHandleEventMouse = false;
        if (!processor._hasPointerListeners()) {
            NodeEventProcessor.callbacksInvoker.emit(DispatcherEventType.REMOVE_POINTER_EVENT_PROCESSOR, processor);
        }
    };
    const createAdapter = (processor: any, capture: boolean): any => {
        const owner = processor.node;
        const adapter = {
            on (type, callback, target?, once?): typeof callback {
                processor._tryEmittingAddEvent(type);
                if (adapter.hasEventListener(type, callback, target)) return callback;
                const dispatch = (...args: unknown[]): boolean => invokeScriptEvent(() => {
                    if (once) removed(processor);
                    if (isCCObject(target) && !isValid(target, true)) { adapter.off(type, callback, target); return; }
                    callback.apply(target || undefined, args);
                });
                Object.defineProperty(dispatch, 'name', { value: `node:${String(type)}:${callback.name || 'anonymous'}` });
                native._onEvent(owner, String(type), eventIdentity(callback), eventIdentity(target), dispatch, capture, !!once,
                    isCCObject(target) ? target : undefined);
                return callback;
            },
            off (type, callback?, target?): void {
                native._offEvent(owner, String(type), callback ? eventIdentity(callback) : 0, eventIdentity(target), capture);
                removed(processor);
            },
            hasEventListener (type, callback?, target?): boolean {
                if (callback && isCCObject(target) && !isValid(target, true)) return false;
                return native._hasEvent(owner, String(type), callback ? eventIdentity(callback) : 0, eventIdentity(target), capture);
            },
            clear (): void { native._clearEvents(owner, capture); removed(processor); },
            removeAll (typeOrTarget): void {
                if (typeof typeOrTarget === 'string' || typeof typeOrTarget === 'number') adapter.off(typeOrTarget);
                else if (typeOrTarget) {
                    if (nativeTargets) native._removeEventTarget(owner, eventIdentity(typeOrTarget), capture, typeOrTarget);
                    else native._removeEventTarget(owner, eventIdentity(typeOrTarget), capture);
                    removed(processor);
                }
            },
        };
        return adapter;
    };
    const ensure = (processor: any): { capturing: any; bubbling: any } => {
        let pair = adapters.get(processor);
        if (!pair) {
            const old = [processor.capturingTarget, processor.bubblingTarget];
            pair = { capturing: createAdapter(processor, true), bubbling: createAdapter(processor, false) };
            adapters.set(processor, pair);
            processor.capturingTarget = pair.capturing;
            processor.bubblingTarget = pair.bubbling;
            // Preserve listeners installed before the native entry point finished loading.
            old.forEach((invoker, index) => {
                if (!invoker) return;
                const adapter = index === 0 ? pair!.capturing : pair!.bubbling;
                for (const type of Object.keys(invoker._callbackTable)) {
                    for (const info of invoker._callbackTable[type].callbackInfos) {
                        if (info) adapter.on(type, info.callback, info.target, info.once);
                    }
                }
                invoker.clear();
            });
            jsb.Director?._bindPointerMouseState?.(processor, pair.capturing, pair.bubbling);
        }
        return pair;
    };
    proto.on = function (type, callback, target?, capture = false): typeof callback {
        const pair = ensure(this);
        return (capture ? pair.capturing : pair.bubbling).on(type, callback, target);
    };
    proto.once = function (type, callback, target?, capture = false): typeof callback {
        const pair = ensure(this);
        return (capture ? pair.capturing : pair.bubbling).on(type, callback, target, true);
    };
    proto.off = function (type, callback?, target?, capture = false): void {
        const pair = ensure(this);
        (capture ? pair.capturing : pair.bubbling).off(type, callback, target);
    };
    proto.emit = function (type, ...args): void {
        callNativeEvent(() => native._emitEvent(this.node, String(type), ...args));
    };
    proto.dispatchEvent = function (event): void {
        callNativeEvent(() => native._dispatchEvent(this.node, event));
    };
    jsb.Director?._installPointerTouchMethods?.({
        prototype: EventTouch.prototype, location: EventTouch.prototype.getLocation,
        processorDispatch: proto.dispatchEvent, vec2Prototype: Vec2.prototype,
    });
    proto.hasEventListener = function (type, callback?, target?): boolean {
        const pair = ensure(this);
        return pair.bubbling.hasEventListener(type, callback, target) || pair.capturing.hasEventListener(type, callback, target);
    };
}

}
