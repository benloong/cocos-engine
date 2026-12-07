/*
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
*/
import { cclegacy } from '../global-exports';

declare const jsb: any;
type EventErrorFrame = { error?: unknown };
const engine = cclegacy.internal as { nativeEventErrorFrame?: EventErrorFrame };
export const nativeEventCalls = typeof jsb.Director?.prototype.adoptFrameDriver === 'function';

const objectIdentities = new WeakMap<object, number>();
const primitiveIdentities = new Map<unknown, number>();
const weakGet = Function.prototype.call.bind(WeakMap.prototype.get);
const weakSet = Function.prototype.call.bind(WeakMap.prototype.set);
const mapGet = Function.prototype.call.bind(Map.prototype.get);
const mapSet = Function.prototype.call.bind(Map.prototype.set);
let nextIdentity = 0;

export function eventIdentity (value: unknown): number {
    const object = value !== null && (typeof value === 'object' || typeof value === 'function');
    let id: number | undefined = object ? weakGet(objectIdentities, value) : mapGet(primitiveIdentities, value);
    if (id === undefined) {
        id = ++nextIdentity;
        if (object) weakSet(objectIdentities, value, id);
        else mapSet(primitiveIdentities, value, id);
    }
    return id;
}

export function invokeScriptEvent (callback: () => void): boolean {
    try {
        callback();
        return true;
    } catch (error) {
        const frame = engine.nativeEventErrorFrame;
        if (frame) frame.error = error;
        else cclegacy._throw(error);
        return false;
    }
}

export function callNativeEvent (callback: () => void): void {
    const previous = engine.nativeEventErrorFrame;
    const frame: EventErrorFrame = Object.create(null);
    engine.nativeEventErrorFrame = frame;
    try {
        callback();
        if ('error' in frame) throw frame.error;
    } finally {
        engine.nativeEventErrorFrame = previous;
    }
}
