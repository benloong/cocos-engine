/*
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
*/

import { ccclass } from '../../core/data/decorators/ccclass';
import { CACHE_KEY } from '../../core/data/decorators/utils';
import { Component, installBoundState, assertScriptComponentBase } from '../../scene-graph/component.jsb';
import { nativeBindingDescriptors, preserveNativeBinding } from './native-component-backend.jsb';

declare const jsb: any;
declare const n2d: any;

export const directUIComponents = typeof jsb.Node._createUIComponent === 'function';

/** Register the public class once, with the same serialized properties on both native configurations. */
export function registerUIComponent<T extends typeof Component> (
    name: string, shell: T, initialize: (instance: any, info: any) => void, fields: readonly string[] = [],
    options?: { binding?: any; parent?: typeof Component; methods?: readonly string[]; valueTypes?: unknown; renderer?: unknown; baseRenderer?: unknown; facade?: boolean; control?: unknown; restore?: unknown; defaults?: readonly unknown[] },
): T {
    if (!directUIComponents) {
        ccclass('cc.' + name)(shell);
        return shell;
    }
    const binding = options?.binding || n2d[name];
    preserveNativeBinding(binding);
    const proto = binding.prototype;
    const parent = options?.parent || Object.getPrototypeOf(shell);
    const backend = nativeBindingDescriptors(binding);
    delete backend.constructor;
    delete backend._ctor;
    Object.setPrototypeOf(binding, parent);
    Object.setPrototypeOf(proto, parent.prototype);
    const api = Object.getOwnPropertyDescriptors(shell.prototype);
    for (const key of ['constructor', '__preload', 'onLoad', 'onEnable', 'onDisable', 'onDestroy']) Reflect.deleteProperty(api, key);
    if (fields.length || options?.methods) {
        // Renderer shells expose their public API. Keep raw entry points private for
        // material bridges and borrowed RichText segments that still use the generated API.
        for (const name of Object.keys(backend)) {
            if (backend[name].configurable) Reflect.deleteProperty(proto, name);
        }
    }
    if (options?.methods) {
        for (const key of Object.keys(api)) {
            if (!options.methods.includes(key)) Reflect.deleteProperty(api, key);
        }
    }
    Object.defineProperties(proto, api);
    for (const field of fields) {
        const suffix = field[0].toUpperCase() + field.slice(1);
        const get = backend['get' + suffix].value;
        const write = backend['set' + suffix].value;
        const set = field === 'string' ? function (this: object, value: unknown) { write.call(this, value == null ? '' : String(value)); } : write;
        const property = { configurable: true, enumerable: true, get, set };
        Object.defineProperty(proto, field, property);
        Object.defineProperty(proto, '_' + field, property);
    }
    binding[CACHE_KEY] = shell[CACHE_KEY];
    const calls = Object.create(null);
    for (const name of Object.keys(backend)) {
        const method = backend[name].value;
        if (typeof method === 'function') calls[name] = function (...args) { return method.apply(this.receiver, args); };
    }
    proto._ctor = function () {
        const info = jsb.Node._componentBindingInfo(this);
        if (!info) {
            // Embedded RichText segments retain the original backend methods.
            Object.defineProperties(this, backend);
            return;
        }
        this._id = info.id;
        this._name = '';
        this.__prefab = this._sceneGetter = null;
        installBoundState(this);
        if (options?.facade !== false && (fields.length || options?.methods)) {
            this._native = Object.create(calls);
            this._native.receiver = this;
        }
        initialize(this, info);
    };
    ccclass('cc.' + name)(binding);
    Object.defineProperty(binding, '$super', {
        configurable: true,
        get () { return parent; },
        set () { assertScriptComponentBase(this); },
    });
    if ((options?.renderer || options?.baseRenderer || options?.valueTypes || options?.control) && jsb.Node._installNativeShell?.length === 5) {
        jsb.Node._installNativeShell(undefined, { uiComponent: {
            name, prototype: proto, descriptor: Object.getOwnPropertyDescriptor(proto, '_ctor'), backend,
            calls, initialize, facade: options?.facade !== false && !!(fields.length || options?.methods),
            valueTypes: options?.valueTypes,
            renderer: options?.renderer,
            baseRenderer: options?.baseRenderer,
            control: options?.control,
            defaults: { type: binding, fields: options?.defaults },
            restoration: { descriptors: Object.getOwnPropertyDescriptors(proto), home: shell.prototype, dependencies: options?.restore },
        } });
    }
    return binding;
}
