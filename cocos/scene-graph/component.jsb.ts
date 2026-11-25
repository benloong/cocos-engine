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

import { Component } from './component';
import { CCObject } from '../core/data/object';
import { getClassId } from '../core/utils/js-typed';

declare const jsb: any;
declare const n2d: any;

export const nativeComponentAPI = typeof jsb.Node._createScriptComponent === 'function';
const anonymousClasses = new WeakMap<Function, string>();
let nextAnonymousClass = 0;

if (nativeComponentAPI) {
    // Only the native realm changes the super-constructor. Existing Component
    // imports, class IDs, decorators and user prototypes keep their identity.
    class ScriptInstance extends CCObject {
        constructor () {
            super();
            const ctor = new.target as unknown as typeof Component;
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
    if (enabled === false) instance._enabled = false;
}

export function clearRestoredNode (component: Component): void {
    restoredNodes.delete(component);
}

export { assertScriptComponentBase } from '../core/utils/component-class.jsb';

export { Component };
