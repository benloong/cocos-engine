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

declare const n2d: any;
declare const jsb: any;

import { legacyCC } from '../global-exports';

type Adapter = (declaration: any) => any;
const adapters = new Map<string, Adapter>();
const excludedDeclarations = new WeakSet<Function>();
let hasExcludedDeclarations = false;
// Excluded built-ins retain class metadata for import/name lookup. The native
// constructor boundary still rejects instantiation or subclasses of them.
export function registerExcludedNativeDeclaration (declaration: Function): void {
    excludedDeclarations.add(declaration);
    hasExcludedDeclarations = true;
}
export function assertNativeComponentConstruction (ctor: Function): void {
    if (!hasExcludedDeclarations) return;
    for (let base = ctor; typeof base === 'function'; base = Object.getPrototypeOf(base)) {
        if (excludedDeclarations.has(base)) throw new TypeError(ctor.name + ' is excluded from the native frame runtime');
    }
}
export function registerNativeDeclaration (name: string, adapt: Adapter): void {
    adapters.set(name, adapt);
}

export function takeNativeDeclaration (name: string): Adapter | undefined {
    const adapt = adapters.get(name);
    if (adapt) adapters.delete(name);
    return adapt;
}

const directTypes = ['Sprite', 'UITransform', 'UIOpacity', 'Label', 'Graphics', 'Mask', 'RichText', 'RenderRoot2D', 'Camera', 'Canvas', 'UIRenderer', 'Widget', 'Button', 'Toggle', 'ToggleContainer'] as const;

export function isNativeComponentType (ctor: Function): boolean {
    return typeof n2d !== 'undefined' && directTypes.some(name => ctor === (name === 'Camera' ? jsb.CameraComponent : n2d[name]));
}

export function isUnsupportedNativeComponent (ctor: Function): boolean {
    const base = legacyCC.Component;
    return typeof jsb.Node._createScriptComponent === 'function' && !!base
        && (ctor === base || Object.prototype.isPrototypeOf.call(base.prototype, ctor.prototype))
        && !isNativeComponentType(ctor);
}

export function assertNativeComponentRegistration (ctor: Function, name?: string): void {
    if (!isUnsupportedNativeComponent(ctor)) return;
    // Some engine modules still register declarations for serialization during
    // bootstrap. Project scripts carry a requiring frame, including before init.
    const applicationFrame = legacyCC._RF?.peek();
    const engineDeclaration = !legacyCC.game?.inited && (name?.startsWith('cc.') || name === 'FeedStatusController');
    const pipelineSettingsDeclaration = name === 'BuiltinPipelineSettings' && !legacyCC.js?.getClassByName(name);
    if (applicationFrame || (!engineDeclaration && !pipelineSettingsDeclaration)) {
        throw new TypeError('Cannot register a user-defined component on this native runtime: ' + (name || ctor.name));
    }
}

export function directUIComponentName (ctor: Function): string | undefined {
    if (!jsb.Node._createUIComponent) return undefined;
    if (ctor === jsb.CameraComponent) return 'Camera';
    if (ctor === n2d.Canvas) return 'Canvas';
    if (ctor === n2d.RenderRoot2D) return 'RenderRoot2D';
    if (ctor === n2d.UITransform) return 'UITransform';
    if (ctor === n2d.UIRenderer && typeof jsb.Director?._installNativeUIQueue === 'function') return 'UIRenderer';
    if (ctor === n2d.Widget && typeof jsb.Director?._installNativeWidgets === 'function') return 'Widget';
    if (typeof jsb.Director?._installNativeWidgets === 'function') {
        if (ctor === n2d.Button) return 'Button';
        if (ctor === n2d.Toggle) return 'Toggle';
        if (ctor === n2d.ToggleContainer) return 'ToggleContainer';
    }
    if (ctor === n2d.Label) return 'Label';
    if (ctor === n2d.Mask) return 'Mask';
    if (ctor === n2d.RichText) return 'RichText';
    if (ctor === n2d.Graphics) return 'Graphics';
    if (ctor === n2d.UIOpacity) return 'UIOpacity';
    return undefined;
}

export function assertScriptComponentBase (ctor: Function): void {
    if (!jsb.Node._createScriptComponent || typeof ctor !== 'function' || typeof n2d === 'undefined') return;
    if (excludedDeclarations.has(ctor)) return;
    // A native binding may inherit another native binding's static guard.
    // Only these exact constructors may publish their declared native parent.
    for (const name of directTypes) {
        if (ctor === (name === 'Camera' ? jsb.CameraComponent : n2d[name])) return;
    }
    for (const name of directTypes) {
        if (name !== 'Sprite' && !jsb.Node._createUIComponent) continue;
        const binding = name === 'Camera' ? jsb.CameraComponent : n2d[name];
        if (binding && ctor.prototype instanceof binding) {
            throw new TypeError(ctor.name + ' cannot extend native cc.' + name + '. Use composition with node.getComponent(' + name + ').');
        }
    }
}

const seed = Object.freeze({ 0: undefined, length: 1 });
export const componentMatchIntrinsics = {
    get: Reflect.get, apply: Reflect.apply, bind: Function.prototype.bind, create: Object.create,
    capture: Array.prototype.map.bind(seed), truth: Array.prototype.some.bind(seed),
    matcherArgs: Object.freeze({ 1: Symbol.hasInstance, length: 2 }), ordinary: Function.prototype[Symbol.hasInstance],
};

if (jsb.Node._installNativeShell?.length === 5) {
    const BuiltinTypeError = TypeError;
    const native = jsb.Node._installNativeShell(undefined, { componentClasses: {
        namespace: n2d, binding: jsb, excluded: excludedDeclarations,
        operations: {
            ...componentMatchIntrinsics, boolean: Boolean,
            // The getter for @@hasInstance has already run. Let the VM handle
            // an absent or non-callable method without observing the getter twice.
            otherMatcher: (method: [unknown], rhs: Function, lhs: [unknown]) => {
                if (method[0] == null && typeof rhs === 'function') {
                    return Reflect.apply(componentMatchIntrinsics.ordinary, rhs, lhs);
                }
                return lhs[0] instanceof ({ [Symbol.hasInstance]: method[0] } as Function);
            },
            invalidOperand: () => { throw new BuiltinTypeError('Right-hand side of instanceof is not an object'); },
            reject: (suffix: string, ctor?: Function) => {
                const message = ctor ? ctor.name + suffix : suffix;
                throw new TypeError(message);
            },
        },
        direct: directUIComponentName, assert: assertScriptComponentBase,
    } });
    if (native) {
        directUIComponentName = native.direct;
        assertScriptComponentBase = native.assert;
    }
}
