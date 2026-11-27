/*
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
*/
import { cclegacy } from '../global-exports';

declare const jsb: any;
const context: { caller?: { error?: unknown }; reporter: typeof cclegacy } = { caller: undefined, reporter: cclegacy };
const native = typeof jsb.Director?._installNativeEventContext === 'function' ? jsb.Director._installNativeEventContext(context) : undefined;
// Internal bootstrap capability, not re-exported through the public engine API.
export const nativeEventCalls: boolean = native?.nativeCalls === true;
// Old players retain the previous bridge. New players own these algorithms;
// this module only selects their bindings and supplies the error reporter.
const bridge = typeof native?.eventIdentity === 'function' ? native : legacyBridge();
export const eventIdentity: (value: unknown) => number = bridge.eventIdentity;
export const invokeScriptEvent: (callback: () => void) => boolean = bridge.invokeScriptEvent;
export const callNativeEvent: (callback: () => void) => void = bridge.callNativeEvent;

function legacyBridge (): { eventIdentity: (value: unknown) => number; invokeScriptEvent: (callback: () => void) => boolean; callNativeEvent: (callback: () => void) => void } {
    const objects = new WeakMap<object, number>();
    const primitives = new Map<unknown, number>();
    let nextIdentity = 0;

    function eventIdentity (value: unknown): number {
        const table = value !== null && (typeof value === 'object' || typeof value === 'function') ? objects : primitives;
        let id = table.get(value as object);
        if (id === undefined) { id = ++nextIdentity; table.set(value as object, id); }
        return id;
    }

    function invokeScriptEvent (callback: () => void): boolean {
        try {
            callback();
            return true;
        } catch (error) {
            if (context.caller) context.caller.error = error;
            else cclegacy._throw(error);
            return false;
        }
    }

    function callNativeEvent (callback: () => void): void {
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
    return { eventIdentity, invokeScriptEvent, callNativeEvent };
}
