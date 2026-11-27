/*
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
*/
import { cclegacy } from '../global-exports';

declare const jsb: any;
const context: { caller?: { error?: unknown }; reporter: typeof cclegacy } = { caller: undefined, reporter: cclegacy };
if (typeof jsb.Director?._installNativeEventContext === 'function') jsb.Director._installNativeEventContext(context);
const objects = new WeakMap<object, number>();
const primitives = new Map<unknown, number>();
let nextIdentity = 0;

export function eventIdentity (value: unknown): number {
    const table = value !== null && (typeof value === 'object' || typeof value === 'function') ? objects : primitives;
    let id = table.get(value as object);
    if (id === undefined) { id = ++nextIdentity; table.set(value as object, id); }
    return id;
}

export function invokeScriptEvent (callback: () => void): boolean {
    try {
        callback();
        return true;
    } catch (error) {
        if (context.caller) context.caller.error = error;
        else cclegacy._throw(error);
        return false;
    }
}

export function callNativeEvent (callback: () => void): void {
    const previous = context.caller;
    const result: { error?: unknown } = {};
    context.caller = result;
    try {
        callback();
        if ('error' in result) throw result.error;
    } finally {
        context.caller = previous;
    }
}
