/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { Scheduler as SharedScheduler, ISchedulable } from './scheduler.legacy';
import { legacyCC } from './global-exports';
import { assertID, errorID, logID, warnID } from './platform/debug';
import { callNativeEvent, eventIdentity } from './event/native-event-bridge.jsb';

export * from './scheduler.legacy';
type Scheduler = SharedScheduler;
const PublicScheduler = SharedScheduler;
export { PublicScheduler as Scheduler };
declare const jsb: any;

export const nativeSchedulerBindings = typeof jsb.Director?.prototype.setScheduler === 'function' && typeof jsb._Scheduler === 'function';
const controllers = new WeakMap<Scheduler, any>();

export function ensureNativeScheduler (scheduler: unknown): any {
    if (!nativeSchedulerBindings || !(scheduler instanceof PublicScheduler)) return undefined;
    let controller = controllers.get(scheduler);
    if (!controller) { controller = new jsb._Scheduler(); controllers.set(scheduler, controller); }
    return controller;
}

if (nativeSchedulerBindings) {
    const dispatch = (scheduler: Scheduler, method: string, ...args: unknown[]): any => {
        let result: any;
        callNativeEvent(() => {
            const controller = ensureNativeScheduler(scheduler);
            result = controller[method](...args);
        });
        return result;
    };
    const key = (target: ISchedulable): string | undefined => {
        const id = target.uuid || target.id;
        if (!id) { errorID(1510); return undefined; }
        return String(id);
    };
    const proto = PublicScheduler.prototype;
    proto.setTimeScale = function (value): void { dispatch(this, 'setTimeScale', value); };
    proto.getTimeScale = function (): number { return dispatch(this, 'getTimeScale'); };
    proto.update = function (dt): void { dispatch(this, '_step', dt); };
    proto.schedule = function (callbackTmp, targetTmp, interval, repeat?, delay?, paused?): void {
        let callback = callbackTmp as (...args: any[]) => void;
        let target = targetTmp as ISchedulable;
        if (typeof callbackTmp !== 'function') { warnID(1514); callback = targetTmp as typeof callback; target = callbackTmp as ISchedulable; }
        if (arguments.length >= 3 && arguments.length <= 5) { paused = !!repeat; repeat = legacyCC.macro.REPEAT_FOREVER; delay = 0; }
        assertID(Boolean(target), 1502);
        const id = key(target); if (id === undefined) return;
        const result = dispatch(this, '_scheduleTimer', id, target, eventIdentity(callback), callback, interval, repeat ?? 0, delay ?? 0, Boolean(paused));
        if (result[2]) warnID(1511);
        if (result[0]) logID(1507, result[1], interval);
    };
    proto.scheduleUpdate = function (target, priority, paused): void {
        const id = key(target); if (id === undefined) return;
        if (dispatch(this, '_scheduleUpdate', id, target, priority, Boolean(paused))) logID(1506);
    };
    proto.unschedule = function (callback, target): void {
        if (!target || !callback) return;
        const id = key(target); if (id !== undefined) dispatch(this, 'unschedule', id, eventIdentity(callback));
    };
    proto.unscheduleUpdate = function (target): void {
        if (!target) return;
        const id = key(target); if (id !== undefined) dispatch(this, 'unscheduleUpdate', id);
    };
    proto.unscheduleAllForTarget = function (target): void {
        if (!target) return;
        const id = key(target); if (id !== undefined) dispatch(this, 'unscheduleAllForTarget', id);
    };
    proto.unscheduleAllWithMinPriority = function (priority): void { dispatch(this, 'unscheduleAllWithMinPriority', priority); };
    proto.pauseAllTargetsWithMinPriority = function (priority): ISchedulable[] { return dispatch(this, '_pauseAllTargetsWithMinPriority', priority); };
    proto.pauseTarget = function (target): void {
        assertID(Boolean(target), 1503);
        const id = key(target); if (id !== undefined) dispatch(this, 'setPaused', id, true);
    };
    proto.resumeTarget = function (target): void {
        assertID(Boolean(target), 1504);
        const id = key(target); if (id !== undefined) dispatch(this, 'setPaused', id, false);
    };
    proto.isTargetPaused = function (target): boolean {
        assertID(Boolean(target), 1505);
        const id = key(target); return id !== undefined && dispatch(this, 'isTargetPaused', id);
    };
    proto.isScheduled = function (callback, target): boolean {
        assertID(Boolean(callback), 1508); assertID(Boolean(target), 1509);
        const id = key(target); return id !== undefined && dispatch(this, 'isScheduled', id, eventIdentity(callback));
    };
}
