/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { Scheduler as SharedScheduler, ISchedulable } from './scheduler.legacy';
import { System } from './system';
import { createMap } from './utils/js-typed';
import { legacyCC } from './global-exports';
import { assertID, errorID, logID, warnID } from './platform/debug';
import { callNativeEvent, eventIdentity, invokeScriptEvent } from './event/native-event-bridge.jsb';

export * from './scheduler.legacy';
type Scheduler = SharedScheduler;
type PublicScheduler = SharedScheduler;
let PublicScheduler: typeof SharedScheduler = SharedScheduler;
export { PublicScheduler as Scheduler };
declare const jsb: any;

const generatedScheduler = typeof jsb.Director?._registerScheduler === 'function';
const generatedController = typeof jsb._Scheduler?.prototype?._scheduleTimer === 'function';
const enabled = generatedScheduler || typeof jsb._installScheduler === 'function';
const controllers = new WeakMap<Scheduler, any>();

export function ensureNativeScheduler (scheduler: unknown): any {
    if (!enabled || !(scheduler instanceof PublicScheduler)) return undefined;
    let controller = controllers.get(scheduler);
    if (!controller) { controller = new jsb._Scheduler(); controllers.set(scheduler, controller); }
    return controller;
}

if (enabled) {
    const dispatch = (scheduler: Scheduler, method: string, legacyOperation: number, ...args: unknown[]): any => {
        let result: any;
        callNativeEvent(() => {
            const controller = ensureNativeScheduler(scheduler);
            result = generatedController ? controller[method](...args) : controller._dispatch(legacyOperation, ...args);
        });
        return result;
    };
    const key = (target: ISchedulable): string | undefined => {
        const id = target.uuid || target.id;
        if (!id) { errorID(1510); return undefined; }
        return String(id);
    };
    const proto = PublicScheduler.prototype;
    proto.setTimeScale = function (value): void { dispatch(this, 'setTimeScale', 10, value); };
    proto.getTimeScale = function (): number { return dispatch(this, 'getTimeScale', 11); };
    proto.update = function (dt): void { dispatch(this, '_step', 12, dt); };
    proto.schedule = function (callbackTmp, targetTmp, interval, repeat?, delay?, paused?): void {
        let callback = callbackTmp as (...args: any[]) => void;
        let target = targetTmp as ISchedulable;
        if (typeof callbackTmp !== 'function') { warnID(1514); callback = targetTmp as typeof callback; target = callbackTmp as ISchedulable; }
        if (arguments.length >= 3 && arguments.length <= 5) { paused = !!repeat; repeat = legacyCC.macro.REPEAT_FOREVER; delay = 0; }
        assertID(Boolean(target), 1502);
        const id = key(target); if (id === undefined) return;
        const result = dispatch(this, '_scheduleTimer', 0, id, target, eventIdentity(callback), callback, interval, repeat ?? 0, delay ?? 0, Boolean(paused));
        if (result[2]) warnID(1511);
        if (result[0]) logID(1507, result[1], interval);
    };
    proto.scheduleUpdate = function (target, priority, paused): void {
        const id = key(target); if (id === undefined) return;
        if (dispatch(this, '_scheduleUpdate', 1, id, target, priority, Boolean(paused))) logID(1506);
    };
    proto.unschedule = function (callback, target): void {
        if (!target || !callback) return;
        const id = key(target); if (id !== undefined) dispatch(this, 'unschedule', 2, id, eventIdentity(callback));
    };
    proto.unscheduleUpdate = function (target): void {
        if (!target) return;
        const id = key(target); if (id !== undefined) dispatch(this, 'unscheduleUpdate', 3, id);
    };
    proto.unscheduleAllForTarget = function (target): void {
        if (!target) return;
        const id = key(target); if (id !== undefined) dispatch(this, 'unscheduleAllForTarget', 4, id);
    };
    proto.unscheduleAllWithMinPriority = function (priority): void { dispatch(this, 'unscheduleAllWithMinPriority', 5, priority); };
    proto.pauseAllTargetsWithMinPriority = function (priority): ISchedulable[] { return dispatch(this, '_pauseAllTargetsWithMinPriority', 6, priority); };
    proto.pauseTarget = function (target): void {
        assertID(Boolean(target), 1503);
        const id = key(target); if (id !== undefined) dispatch(this, 'setPaused', 7, id, true);
    };
    proto.resumeTarget = function (target): void {
        assertID(Boolean(target), 1504);
        const id = key(target); if (id !== undefined) dispatch(this, 'setPaused', 7, id, false);
    };
    proto.isTargetPaused = function (target): boolean {
        assertID(Boolean(target), 1505);
        const id = key(target); return id !== undefined && dispatch(this, 'isTargetPaused', 8, id);
    };
    proto.isScheduled = function (callback, target): boolean {
        assertID(Boolean(callback), 1508); assertID(Boolean(target), 1509);
        const id = key(target); return id !== undefined && dispatch(this, 'isScheduled', 9, id, eventIdentity(callback));
    };
    if (generatedScheduler) {
        jsb.Director._registerScheduler(proto.update);
    } else {
        jsb._installScheduler(proto.update, (target, method, elapsed: number, failed: boolean): boolean => invokeScriptEvent(() => {
            if (failed) throw method;
            Reflect.apply(method, target, [elapsed]);
        }));
    }
    if (!generatedScheduler && jsb.Node._installNativeShell?.length === 5) {
        const native = jsb.Node._installNativeShell(undefined, { schedulerRuntime: {
            type: PublicScheduler, prototype: proto, descriptors: Object.getOwnPropertyDescriptors(proto), controllers,
            namespace: jsb, ensure: ensureNativeScheduler,
            constructor: { parent: System, map: createMap },
            api: { assert: assertID, error: errorID, warn: warnID, log: logID, legacy: legacyCC },
            nativeCallbacks: true,
            system: typeof jsb.Director?._registerSystems === 'function' ? undefined : {
                type: System, prototype: System.prototype, descriptors: Object.getOwnPropertyDescriptors(System.prototype),
                statics: Object.getOwnPropertyDescriptors(System),
            },
        } });
        PublicScheduler = native?.scheduler || PublicScheduler;
        legacyCC.Scheduler = PublicScheduler;
    }
}
