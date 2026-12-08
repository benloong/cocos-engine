/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { CCObject } from '../core/data/object';
import { CCClass } from '../core/data/class';
import { IDGenerator } from '../core/utils/id-generator';
import { Component } from './component';
import { ComponentScheduler } from './component-scheduler';
import NodeActivator from './node-activator';
import { NodeEventType } from './node-event';
import type { Node } from './node';

declare const jsb: any;
declare const n2d: any;

const component = n2d.Component.prototype;
const requestDestroy = jsb.CCObject.prototype._destroy;
const deferredDestroy = jsb.CCObject.deferredDestroy;
const scriptDeferredDestroy = CCObject._deferredDestroy;
const boundComponents = new WeakSet<Component>();
const pendingRemoval = new Map<Component, Node>();
const nodesBeingRestored = new WeakMap<Component, Node>();

Object.setPrototypeOf(component, Component.prototype);
Object.defineProperties(component, {
    node: {
        get (this: Component) { return component.getNode.call(this) ?? nodesBeingRestored.get(this) ?? null; },
        set (this: Component, value: Node | null) {
            const owner = component.getNode.call(this);
            if (owner && value && owner !== value) throw new TypeError('Cannot change the owner of a mounted component');
            if (!owner && value) nodesBeingRestored.set(this, value);
            else nodesBeingRestored.delete(this);
        },
    },
    enabled: {
        get () { return component.isEnabled.call(this); },
        set (value: boolean) { component.setEnabled.call(this, Boolean(value)); },
    },
    enabledInHierarchy: { get () { return component.isEnabledInHierarchy.call(this); } },
    _enabled: {
        get () { return component.isEnabled.call(this); },
        set (value: boolean) { component.setEnabled.call(this, Boolean(value)); },
    },
    destroy: {
        value (this: Component): boolean {
            const owner = component.getNode.call(this) as Node | null;
            if (!requestDestroy.call(this)) return false;
            if (owner) pendingRemoval.set(this, owner);
            return true;
        },
    },
});

CCObject._deferredDestroy = function (): void {
    scriptDeferredDestroy.call(this);
    const pending = [...pendingRemoval];
    deferredDestroy.call(this);
    for (const [item, owner] of pending) {
        if (item.isValid) continue;
        try {
            if (owner.isValid) (owner as any)._removeComponent(item);
        } finally {
            pendingRemoval.delete(item);
        }
    }
};

export function isBoundComponent (value: unknown): value is Component {
    return boundComponents.has(value as Component);
}

export function isPendingBoundComponentRemoval (component: Component): boolean {
    return pendingRemoval.has(component);
}

export function boundComponentOwner (value: Component): Node | null {
    return component.getNode.call(value);
}

const { activateComp } = NodeActivator.prototype;
NodeActivator.prototype.activateComp = function (value, ...invokers): void {
    if (!isBoundComponent(value)) activateComp.call(this, value, ...invokers);
};
const { enableComp, disableComp } = ComponentScheduler.prototype;
ComponentScheduler.prototype.enableComp = function (value, invoker): void {
    if (!isBoundComponent(value)) enableComp.call(this, value, invoker);
};
ComponentScheduler.prototype.disableComp = function (value): void {
    if (!isBoundComponent(value)) disableComp.call(this, value);
};

export function registerBoundComponent (name: string, binding: any, fields: Record<string, unknown>, initialize?: (instance: any) => void): void {
    const proto = binding.prototype;
    proto._ctor = function () {
        const actual = Object.getPrototypeOf(this);
        if (actual !== proto) {
            // A generated backend class can still inherit this JSB entry.
            if (Object.prototype.hasOwnProperty.call(actual.constructor, '__isJSB')) return;
            throw new TypeError(`Cannot inherit native ${name}`);
        }
        this._id = IDGenerator.global.getNewId();
        this.__prefab = null;
        boundComponents.add(this);
        initialize?.(this);
    };
    CCClass.fastDefine(name, binding, { _name: '', _objFlags: 0, __prefab: null, _enabled: true, node: null, ...fields });
}

export function nativeProperty (get: (this: any) => unknown, set: (this: any, value: any) => void): PropertyDescriptor {
    return { get, set, configurable: true, enumerable: true };
}
