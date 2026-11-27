/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { EventTarget, cclegacy } from '../core';
import { SystemEventType, InputEventType } from './types/event-enum';
import { input } from './input';
import './input-dispatch.jsb';
import { eventIdentity } from '../core/event/native-event-bridge.jsb';
import { CallbackList } from '../core/event/callbacks-invoker';

declare const jsb: any;
const defaults = { emit: EventTarget.prototype.emit, purgeCanceled: CallbackList.prototype.purgeCanceled };
const forwards = [
    [InputEventType.MOUSE_DOWN, SystemEventType.MOUSE_DOWN, false],
    [InputEventType.MOUSE_MOVE, SystemEventType.MOUSE_MOVE, false],
    [InputEventType.MOUSE_UP, SystemEventType.MOUSE_UP, false],
    [InputEventType.MOUSE_WHEEL, SystemEventType.MOUSE_WHEEL, false],
    [InputEventType.TOUCH_START, SystemEventType.TOUCH_START, true],
    [InputEventType.TOUCH_MOVE, SystemEventType.TOUCH_MOVE, true],
    [InputEventType.TOUCH_END, SystemEventType.TOUCH_END, true],
    [InputEventType.TOUCH_CANCEL, SystemEventType.TOUCH_CANCEL, true],
    [InputEventType.KEY_DOWN, SystemEventType.KEY_DOWN, false],
    [InputEventType.KEY_PRESSING, SystemEventType.KEY_DOWN, false],
    [InputEventType.KEY_UP, SystemEventType.KEY_UP, false],
    [InputEventType.DEVICEMOTION, SystemEventType.DEVICEMOTION, false],
] as const;

export declare namespace SystemEvent { export type EventType = EnumAlias<typeof SystemEventType>; }
/** @deprecated since v3.4.0, use Input instead. */
export class SystemEvent extends EventTarget {
    public static EventType = SystemEventType;
    constructor () {
        super();
        for (const [source, type, touch] of forwards) {
            const forward = (event): void => { if (touch) this.emit(type, event.touch, event); else this.emit(type, event); };
            if (typeof jsb.Director?._inputForward === 'function') {
                jsb.Director._inputForward(source, eventIdentity(forward), eventIdentity(undefined), this, defaults, type, touch);
            } else input.on(source, forward);
        }
    }
    public setAccelerometerEnabled (enabled: boolean): void { input.setAccelerometerEnabled(enabled); }
    public setAccelerometerInterval (interval: number): void { input.setAccelerometerInterval(interval); }
}
cclegacy.SystemEvent = SystemEvent;
export const systemEvent = new SystemEvent();
cclegacy.systemEvent = systemEvent;
