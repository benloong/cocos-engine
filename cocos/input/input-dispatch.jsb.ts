/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { Input, input } from './input';
import { CCObject, CCObjectFlags } from '../core/data/object';

declare const jsb: any;

if (jsb.Input) {
    const nativeInput = jsb.Input.getInstance();
    Input.prototype.getTouch = (id): ReturnType<Input['getTouch']> => typeof id === 'number' ? nativeInput.getTouch(id) : undefined;
    Input.prototype.getAllTouches = (): ReturnType<Input['getAllTouches']> => nativeInput.getAllTouches();
    Input.prototype.getTouchCount = (): number => nativeInput.getTouchCount();
}

if (typeof jsb.Director?._installInputDispatch === 'function') {
    const native = jsb.Director;
    const source = input as any;
    const target = source._eventTarget;
    const original: Record<string, (...args: any[]) => any> = {};
    for (const name of ['on', 'once', 'off', 'hasEventListener', 'emit', 'clear', 'removeAll', 'targetOff']) original[name] = target[name];
    const global = source._inputEventDispatcher;
    native._installInputDispatch(source, target, {
        original: { ...original, inputEmit: source._emitEvent }, functionCall: Function.prototype.call, reflectOwnKeys: Reflect.ownKeys,
        emit: source._emitEvent, targetEmit: target.emit, targetOff: target.off, legacyTable: target._callbackTable,
        functionApply: Function.prototype.apply, ccObject: CCObject, functionHasInstance: Function.prototype[Symbol.hasInstance],
        validityMask: CCObjectFlags.Destroyed | CCObjectFlags.ToDestroy,
        global, globalDispatch: Object.getPrototypeOf(global).dispatchEvent, globalThrow: Object.getPrototypeOf(global).onThrowException,
    });
}
