/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { touchManager } from '../../pal/input/touch-manager';
import { macro } from '../core/platform/macro';
import { callNativeEvent as callNative, invokeScriptEvent as invoke } from '../core/event/native-event-bridge.jsb';
declare const jsb: any;
export function installLegacyNativeTouchManager (): void {
    const manager = touchManager as any;
    const names = ['getTouch', 'getAllTouches', 'getTouchCount', 'releaseTouch', 'getOrCreateTouch'];
    const original = names.map((name) => manager[name]);
    names.forEach((name, operation) => {
        manager[name] = function (this: unknown, ...args: unknown[]): unknown {
            let result: unknown;
            callNative(() => { result = jsb.Director._touchManager(operation, this, ...args); });
            return result;
        };
    });
    jsb.Director._installNativeTouchManager(manager, macro, original, {
        get: manager.getTouch, getOrCreate: manager.getOrCreateTouch, release: manager.releaseTouch, all: manager.getAllTouches,
        create: manager._ccprivate$_createTouch, update: manager._ccprivate$_updateTouch, capacity: manager._ccprivate$_checkTouchMapSizeMoreThanMax,
    }, (receiver, method, args: unknown[], failed: boolean): [boolean, unknown] => {
        let result: unknown;
        const ok = invoke(() => { if (failed) throw method; result = Reflect.apply(method, receiver, args); });
        return [ok, result];
    });
}
