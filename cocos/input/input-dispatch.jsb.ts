/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { Input, input } from './input';
import { CCObject, CCObjectFlags, isCCObject, isValid } from '../core/data/object';
import { callNativeEvent, eventIdentity, invokeScriptEvent, nativeEventCalls } from '../core/event/native-event-bridge.jsb';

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
    const adapter = nativeEventCalls ? Function.prototype : (receiver, method, args: unknown[], failed: boolean): [boolean, unknown] => {
        let result: unknown;
        const ok = invokeScriptEvent(() => { if (failed) throw method; result = Reflect.apply(method, receiver, args); });
        return [ok, result];
    };
    const installed = native._installInputDispatch(source, target, {
        original: { ...original, inputEmit: source._emitEvent }, functionCall: Function.prototype.call, reflectOwnKeys: Reflect.ownKeys,
        emit: source._emitEvent, targetEmit: target.emit, targetOff: target.off, legacyTable: target._callbackTable,
        functionApply: Function.prototype.apply, ccObject: CCObject, functionHasInstance: Function.prototype[Symbol.hasInstance],
        validityMask: CCObjectFlags.Destroyed | CCObjectFlags.ToDestroy,
        global, globalDispatch: Object.getPrototypeOf(global).dispatchEvent, globalThrow: Object.getPrototypeOf(global).onThrowException,
    }, adapter);
    if (installed?.nativeAPI !== true) {
        // Compatibility with old players; the new native path owns these operations.
        let rawCallbacks = false;
        const oldTable = target._callbackTable;
        const legacyTable = Object.create(null);
        target._callbackTable = legacyTable;
        const supported = (type: unknown): boolean => typeof type === 'string' || typeof type === 'number';
        target.on = function (type, callback, receiver?, once?): typeof callback {
            if (this !== target || !supported(type)) return original.on.call(this, type, callback, receiver, once);
            if (!callback || this.hasEventListener(type, callback, receiver)) return callback;
            const raw = rawCallbacks && typeof callback === 'function';
            const dispatch = raw ? callback : (...args: unknown[]): boolean => invokeScriptEvent(() => {
                if (once) this._offCallback?.();
                if (isCCObject(receiver) && !isValid(receiver, true)) { this.off(type, callback, receiver); return; }
                callback.apply(receiver || undefined, args);
            });
            if (!raw) Object.defineProperty(dispatch, 'name', { value: `input:${String(type)}:${callback.name || 'anonymous'}` });
            const args: unknown[] = [0, String(type), eventIdentity(callback), eventIdentity(receiver), dispatch, !!once, isCCObject(receiver) ? receiver : undefined];
            if (raw) args.push([callback, receiver, type, !!once]);
            native._inputTarget(...args);
            return callback;
        };
        target.once = function (type, callback, receiver?): typeof callback { return this.on(type, callback, receiver, true); };
        target.off = function (type, callback?, receiver?): void {
            if (this !== target || !supported(type)) { original.off.call(this, type, callback, receiver); return; }
            native._inputTarget(1, String(type), callback ? eventIdentity(callback) : 0, eventIdentity(receiver));
            original.off.call(this, type, callback, receiver);
        };
        target.hasEventListener = function (type, callback?, receiver?): boolean {
            if (this !== target || !supported(type)) return original.hasEventListener.call(this, type, callback, receiver);
            if (callback && isCCObject(receiver) && !isValid(receiver, true)) return false;
            return native._inputTarget(2, String(type), callback ? eventIdentity(callback) : 0, eventIdentity(receiver))
                || original.hasEventListener.call(this, type, callback, receiver);
        };
        target.clear = function (): void {
            if (this === target) native._inputTarget(3);
            original.clear.call(this);
        };
        target.removeAll = function (typeOrTarget): void {
            if (this !== target) { original.removeAll.call(this, typeOrTarget); return; }
            if (supported(typeOrTarget)) this.off(typeOrTarget);
            else if (typeOrTarget) { native._inputTarget(4, eventIdentity(typeOrTarget)); original.removeAll.call(this, typeOrTarget); }
        };
        target.targetOff = function (receiver): void { this.removeAll(receiver); };
        target.emit = function (type, ...args: unknown[]): void {
            if (this !== target || !supported(type)) { original.emit.call(this, type, ...args); return; }
            callNativeEvent(() => native._inputTarget(5, String(type), ...args));
            original.emit.call(this, type, ...args);
        };
        const emit = source._emitEvent;
        source._emitEvent = function (event): void {
            if (this !== source) { emit.call(this, event); return; }
            callNativeEvent(() => native._dispatchInput(event));
        };
        rawCallbacks = native._installInputDispatch(source, target, {
            emit: source._emitEvent, targetEmit: target.emit, legacyTable,
            targetOff: target.off, functionApply: Function.prototype.apply, ccObject: CCObject,
            functionHasInstance: Function.prototype[Symbol.hasInstance],
            validityMask: CCObjectFlags.Destroyed | CCObjectFlags.ToDestroy,
            global, globalDispatch: Object.getPrototypeOf(global).dispatchEvent, globalThrow: Object.getPrototypeOf(global).onThrowException,
        }, adapter) === true;
        for (const type of Reflect.ownKeys(oldTable)) {
            for (const info of oldTable[type].callbackInfos) if (info) target.on(type, info.callback, info.target, info.once);
        }
        original.clear.call({ _callbackTable: oldTable });
    }
}
