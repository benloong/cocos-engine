/*
 Copyright (c) 2013-2016 Chukong Technologies Inc.
 Copyright (c) 2017-2023 Xiamen Yaji Software Co., Ltd.

 http://www.cocos.com

 Permission is hereby granted, free of charge, to any person obtaining a copy
 of this software and associated documentation files (the "Software"), to deal
 in the Software without restriction, including without limitation the rights to
 use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies
 of the Software, and to permit persons to whom the Software is furnished to do so,
 subject to the following conditions:

 The above copyright notice and this permission notice shall be included in
 all copies or substantial portions of the Software.

 THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
 THE SOFTWARE.
*/

import { EDITOR, NODEJS } from 'internal:constants';
import { Component as SharedComponent } from './component';
import NodeActivator from './node-activator';
import { ComponentScheduler } from './component-scheduler';
import { NodeEventType } from './node-event';
import { legacyCC } from '../core/global-exports';
import type { Node } from './node';
import { CCObject } from '../core/data/object';
import { getClassId, _idToClass, _nameToClass } from '../core/utils/js-typed';
import { Scheduler } from '../core/scheduler.jsb';
import { assertNativeComponentConstruction } from '../core/utils/component-class.jsb';
import { editorExtrasTag } from '../core/data/editor-extras-tag';

declare const jsb: any;
declare const n2d: any;

export type Component = SharedComponent;
export let Component: typeof SharedComponent = SharedComponent;

export const nativeComponentAPI = typeof jsb.Node._createScriptComponent === 'function';
const nativeActivation = typeof jsb.Node._componentActivation === 'function';
let nativeFlagAccessors = false;
const nativeFrames = typeof jsb.Node._installComponentFrames === 'function';

// Shares the hook bits recorded when Node mounts a ScriptComponent.
const enum FrameHook { Start = 1 << 3, Update = 1 << 4, LateUpdate = 1 << 5 }
let frameDispatch: unknown;
let frameBatchDispatch: unknown;

if (nativeFrames) {
    const dispatch = (receiver: Component, hook: number, dt: number): number => {
        try {
            switch (hook) {
            case 0:
                return (typeof receiver.internalStart === 'function' ? FrameHook.Start : 0)
                    | (typeof receiver.internalUpdate === 'function' ? FrameHook.Update : 0)
                    | (typeof receiver.internalLateUpdate === 'function' ? FrameHook.LateUpdate : 0);
            case FrameHook.Start: receiver.internalStart!(); break;
            case FrameHook.Update: receiver.internalUpdate!(dt); break;
            case FrameHook.LateUpdate: receiver.internalLateUpdate!(dt); break;
            }
        } catch (error) {
            legacyCC._throw(error);
        }
        return 0;
    };
    // C++ supplies one contiguous run. A queue mutation synchronously interrupts
    // it before changing its cursor, including when a callback enters another phase.
    let entered = 0;
    dispatch.invokeBatch = function (hook: FrameHook, dt: number, receivers?: Component[]): number {
        if (!receivers) {
            const count = entered;
            entered = 0;
            return count;
        }
        for (let i = 0; i < receivers.length; ++i) {
            entered = i + 1;
            const receiver = receivers[i];
            try {
                if (hook === FrameHook.Update) receiver.internalUpdate!(dt);
                else receiver.internalLateUpdate!(dt);
            } catch (error) {
                legacyCC._throw(error);
            }
            if (entered === 0) break;
        }
        entered = 0;
        return 0;
    };
    frameDispatch = dispatch;
    frameBatchDispatch = dispatch.invokeBatch;
    if (!jsb.Node._installComponentFrames(dispatch, dispatch.invokeBatch)) {
        throw new Error('Native component frame registration failed');
    }

    // Only the Director's scheduler advances the native scene. A separately
    // constructed scheduler (including its constructor's reset) is independent.
    const proto = ComponentScheduler.prototype;
    const { startPhase, updatePhase, lateUpdatePhase, unscheduleAll } = proto;
    proto.startPhase = function () {
        if (this === legacyCC.director?._compScheduler) jsb.Node._componentFramePhase(FrameHook.Start);
        else startPhase.call(this);
    };
    proto.updatePhase = function (dt) {
        if (this === legacyCC.director?._compScheduler) jsb.Node._componentFramePhase(FrameHook.Update, dt);
        else updatePhase.call(this, dt);
    };
    proto.lateUpdatePhase = function (dt) {
        if (this === legacyCC.director?._compScheduler) jsb.Node._componentFramePhase(FrameHook.LateUpdate, dt);
        else lateUpdatePhase.call(this, dt);
    };
    proto.unscheduleAll = function () {
        unscheduleAll.call(this);
        if (this === legacyCC.director?._compScheduler) jsb.Node._componentFramePhase(0);
    };
}

// Direct script activation errors have to cross the native call with their original identity.
const activationState: { caller: { error?: unknown } | undefined } = { caller: undefined };
let activationDispatch: unknown;
function activate (target: Component | Node, enabled?: boolean, changeLocal = false): void {
    const previous = activationState.caller;
    const result: { error?: unknown } = {};
    activationState.caller = result;
    try {
        const ok = jsb.Node._componentActivation(target, enabled, changeLocal);
        if ('error' in result) throw result.error;
        if (!ok) throw new Error('Native component activation failed');
    } finally {
        activationState.caller = previous;
    }
}

// Version 1 event codes are shared with jsb_scene_manual.cpp. Keep accepting
// strings so this thin shell also works with native binaries predating the codes.
const enum ActivationEvent { Preload = 0, Load = 1, Enable = 2, Disable = 3, Destroy = 4, Schedule = 5, PostActivate = 6 }

const tracksComponentTimers = nativeFrames && typeof jsb.Node._trackComponentTimers === 'function';
if (tracksComponentTimers) {
    const { schedule, scheduleUpdate } = Scheduler.prototype;
    const tracked = new WeakMap<Component, string>();
    const nativeTimers = typeof jsb._installScheduler === 'function';
    const track = (target): void => {
        // Also cover a Scheduler populated before Director.setScheduler().
        if (target instanceof Component) {
            const key = nativeTimers ? String(target.uuid || '') : '';
            if (tracked.get(target) === key) return;
            if (nativeTimers) jsb.Node._trackComponentTimers(target, key);
            else jsb.Node._trackComponentTimers(target);
            tracked.set(target, key);
        }
    };
    Scheduler.prototype.schedule = function (...args) {
        track(typeof args[0] === 'function' ? args[1] : args[0]);
        return schedule.apply(this, args);
    };
    Scheduler.prototype.scheduleUpdate = function (target, priority, paused) {
        track(target);
        return scheduleUpdate.call(this, target, priority, paused);
    };
    if (jsb.Node._installNativeShell?.length === 5) {
        jsb.Node._installNativeShell(undefined, { schedulerTracking: {
            prototype: Scheduler.prototype, descriptors: Object.getOwnPropertyDescriptors(Scheduler.prototype),
            schedule, scheduleUpdate, tracked, type: Component, nativeTimers, namespace: jsb.Node,
        } });
    }
}

if (nativeActivation) {
    const dispatch = (receiver, event: string | ActivationEvent, value: boolean): boolean => {
        try {
            if (event === ActivationEvent.PostActivate || event === 'postActivate') {
                receiver._onPostActivated(value);
            } else if (event === ActivationEvent.Destroy || event === 'onDestroy') {
                receiver.internalOnDestroy?.();
            } else if (event === ActivationEvent.Schedule || event === 'schedule') {
                if (nativeFrames) {
                    const timers = legacyCC.director.getScheduler();
                    if (value) timers.resumeTarget(receiver);
                    else timers.pauseTarget(receiver);
                } else {
                    const scheduler = legacyCC.director._compScheduler;
                    if (value) scheduler._onEnabled(receiver);
                    else scheduler._onDisabled(receiver);
                }
            } else if (typeof event === 'string') {
                receiver[event]();
            } else {
                // Read the method only when this receiver's callback is entered.
                switch (event) {
                case ActivationEvent.Preload: receiver.__preload(); break;
                case ActivationEvent.Load: receiver.onLoad(); break;
                case ActivationEvent.Enable: receiver.onEnable(); break;
                case ActivationEvent.Disable: receiver.onDisable(); break;
                default: return false;
                }
            }
            return true;
        } catch (error) {
            // The old preload/load batch reports a failing item and continues.
            if (value && (event === ActivationEvent.Preload || event === '__preload'
                || event === ActivationEvent.Load || event === 'onLoad')) {
                legacyCC._throw(error);
                return true;
            }
            if (activationState.caller) activationState.caller.error = error;
            else throw error;
            return false;
        }
    };
    // Registration passes values, so Native never probes optional properties.
    activationDispatch = dispatch;
    if (!jsb.Node._installComponentActivation(dispatch, 1, tracksComponentTimers)) {
        throw new Error('Native component activation registration failed');
    }
    nativeFlagAccessors = typeof jsb.Node._componentFlags === 'function';
    const reset = NodeActivator.prototype.reset;
    NodeActivator.prototype.reset = function () {
        reset.call(this);
        if (this === legacyCC.director?._nodeActivator) jsb.Node._componentActivation();
    };
    NodeActivator.prototype.activateNode = function (node, active) {
        activate(node, active);
        node.emit(NodeEventType.ACTIVE_IN_HIERARCHY_CHANGED, node);
    };
    NodeActivator.prototype.activateComp = function (component) { activate(component); };
    ComponentScheduler.prototype.enableComp = function (component) { activate(component, true); };
    ComponentScheduler.prototype.disableComp = function (component) { activate(component, false); };
}

export const nativeDestruction = typeof jsb.Node._installDestruction === 'function';

const anonymousClasses = new WeakMap<Function, string>();
let nextAnonymousClass = 0;

if (nativeComponentAPI) {
    // Only the native realm changes the super-constructor. Existing Component
    // imports, class IDs, decorators and user prototypes keep their identity.
    class ScriptInstance extends CCObject {
        constructor () {
            super();
            const ctor = new.target as unknown as typeof Component;
            assertNativeComponentConstruction(ctor);
            let id = getClassId(ctor) || anonymousClasses.get(ctor);
            if (!id) {
                id = 'UnregisteredScript.' + ++nextAnonymousClass;
                anonymousClasses.set(ctor, id);
            }
            const instance = jsb.Node._createScriptComponent(id, ctor._executionOrder || 0);
            Object.setPrototypeOf(instance, ctor.prototype);
            Object.assign(instance, this);
            installBoundState(instance);
            const nativeId = jsb.Node._componentBindingInfo(instance).id;
            // Component's field initializer runs immediately after super returns.
            Object.defineProperty(instance, '_id', {
                configurable: true,
                set () { Object.defineProperty(this, '_id', { configurable: true, enumerable: true, writable: true, value: nativeId }); },
            });
            return instance;
        }
    }
    Object.setPrototypeOf(Component, ScriptInstance);
}

// References assigned by the deserializer remain accessible until Node commits its list.
const restoredNodes = new WeakMap<Component, Component['node']>();
const constructorSeed = Object.freeze({ 0: undefined, length: 1 });
const nativeComponentState = jsb.Node._installNativeShell?.length === 5
    ? jsb.Node._installNativeShell(undefined, { componentState: {
        nativeNamespace: n2d, restoredNodes, activationState, nativeActivation, nativeFlagAccessors,
        requestInstallers: true, api: true,
        dispatch: activationDispatch, frames: nativeFrames, frameDispatch, frameBatchDispatch, legacy: legacyCC,
        prototype: Component.prototype, descriptors: Object.getOwnPropertyDescriptors(Component.prototype),
        activation: { prototype: NodeActivator.prototype, descriptors: Object.getOwnPropertyDescriptors(NodeActivator.prototype) },
        construction: {
            type: Component, base: Object.getPrototypeOf(Component), anonymousClasses,
            ids: _idToClass, names: _nameToClass,
            extras: EDITOR || NODEJS ? editorExtrasTag : undefined,
            operations: {
                get: Reflect.get, set: Reflect.set, apply: Reflect.apply, construct: Reflect.construct,
                bind: Function.prototype.bind, boolean: Boolean, isUndefined: Object.is.bind(null, undefined),
                capture: Array.prototype.map.bind(constructorSeed), truth: Array.prototype.some.bind(constructorSeed),
                descriptor: Object.getOwnPropertyDescriptor, define: Object.defineProperty, defineData: Reflect.defineProperty,
                reject: (message: string, type?: Function) => { throw new TypeError(type ? type.name + message : message); },
                primitiveMethodTruthy: ([value], key, arg) => !!value[key](arg),
                primitiveProperty: ([value], key) => [value[key]],
            },
        },
    } }) : undefined;
export function installBoundState (instance: Component): void {
    const enabled = instance._enabled;
    const native = n2d.Component.prototype;
    Object.defineProperties(instance, {
        node: {
            configurable: true, enumerable: true,
            get () { return native.getNode.call(this) || restoredNodes.get(this) || null; },
            set (node) {
                const owner = native.getNode.call(this);
                if (owner && node !== owner) throw new Error('Cannot reassign a mounted Component.node');
                if (node) restoredNodes.set(this, node);
                else restoredNodes.delete(this);
            },
        },
        _enabled: {
            configurable: true, enumerable: true,
            get () { return native.isEnabled.call(this); },
            set (value) { native.setEnabled.call(this, Boolean(value)); },
        },
    });
    if (nativeActivation) {
        const nativeAccessors = nativeFlagAccessors && jsb.Node._componentFlags(instance, 'accessors');
        const accessors = nativeAccessors || {
            get () { return jsb.Node._componentFlags(this); },
            set (value) { jsb.Node._componentFlags(this, value); },
        };
        Object.defineProperty(instance, '_objFlags', { configurable: true, enumerable: true, ...accessors });
        // Serialized values and user writes before attachment only set local state.
        Object.defineProperty(instance, 'enabled', {
            configurable: true,
            get () { return this._enabled; },
            set (value) {
                if (this._enabled === value) return;
                activate(this, Boolean(value), true);
            },
        });
    }
    if (enabled === false) instance._enabled = false;
}

export function retainDetachedNode (component: Component, owner: Component['node']): void {
    restoredNodes.set(component, owner);
}

export function clearRestoredNode (component: Component): void {
    restoredNodes.delete(component);
}

if (typeof nativeComponentState?.installBoundState === 'function') {
    installBoundState = nativeComponentState.installBoundState;
    clearRestoredNode = nativeComponentState.clearRestoredNode;
    Component = nativeComponentState.Component || Component;
}

export { assertScriptComponentBase } from '../core/utils/component-class.jsb';
