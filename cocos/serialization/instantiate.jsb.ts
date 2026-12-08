/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { DEV } from 'internal:constants';
import { instantiate as sharedInstantiate } from './instantiate.legacy';
import { cclegacy, CCObjectFlags, editorExtrasTag, getError, isCCObject, misc, warn } from '../core';
import { Node } from '../scene-graph/node';
import { commitNativeNodeAssembly } from '../scene-graph/node.jsb';
import { Component } from '../scene-graph/component';
import { recordPrefabUndo, withPrefabAssembly } from '../scene-graph/prefab/assembly-transaction.native';
import { updateChildrenForDeserialize } from '../core/utils/jsb-utils';

declare const jsb: any;

// A native clone supplies the identities allocated by the C++ graph copier.
// Ordinary script clones retain the explicit root redirect and temporary
// marker contract, with cleanup local to each invocation.
function createCloneSession (
    parent?: Node | Component,
    nativePairs?: Array<[object, object]>,
    nativeFields: string[] = [],
    trackBuiltins = false,
) {
    const identities = new Map(nativePairs);
    const markers: any[] = [];
    const fieldsToSkip = new Set(nativeFields);
    let redirected: object | undefined;
    const isObject = (value: unknown): value is object => value !== null && typeof value === 'object';
    const classValues = (ctor: any): string[] | undefined => ctor?.hasOwnProperty?.('__values__') ? ctor.__values__ : undefined;

    function remember (source: any, target: any, array: boolean): void {
        if (trackBuiltins && target !== redirected && (target instanceof Node || target instanceof Component)) {
            recordPrefabUndo(() => {
                if (cclegacy.isValid(target)) target._destroyImmediate();
            });
        }
        if (nativePairs) {
            identities.set(source, target);
        } else {
            if (array) source._iN$t = target;
            else cclegacy.js.value(source, '_iN$t', target, true);
            markers.push(source);
        }
    }

    function reference (value: any): any {
        if (identities.has(value)) return identities.get(value);
        if (nativePairs && (value instanceof cclegacy.Node || value instanceof cclegacy.Component)) return value;
        return value._iN$t || cloneNested(value);
    }

    function enumerate (source: any, target: any, nodePayload = false): void {
        remember(source, target, false);
        const props = classValues(source.constructor);
        const skip = (name: string): boolean => nodePayload && (fieldsToSkip.has(name) || cclegacy.Node.__values__.includes(name));
        if (props) {
            for (let i = 0; i < props.length; ++i) {
                const name = props[i];
                if (skip(name)) continue;
                const value = source[name];
                if (isObject(value)) {
                    const initial = target[name];
                    if (initial instanceof cclegacy.ValueType && initial.constructor === value.constructor) initial.set(value);
                    else target[name] = reference(value);
                } else {
                    target[name] = value;
                }
            }
        } else {
            for (const name in source) {
                if (!source.hasOwnProperty(name) || skip(name)) continue;
                if (name.charCodeAt(0) === 95 && name.charCodeAt(1) === 95 && name !== '__type__' && name !== '__prefab') continue;
                const value = source[name];
                if (isObject(value)) {
                    if (value !== target) target[name] = reference(value);
                } else {
                    target[name] = value;
                }
            }
        }
        if (trackBuiltins && source instanceof Node) {
            for (const name of ['_static', '_skewType', '_skewX', '_skewY']) target[name] = (source as any)[name];
        }
        if (source instanceof cclegacy.Object) target._objFlags &= CCObjectFlags.PersistentMask;
    }

    function cloneNested (source: any): any {
        if (source instanceof cclegacy.ValueType) return source.clone();
        if (source instanceof cclegacy.Asset) return source;
        const typed = ArrayBuffer.isView(source);
        if (typed || Array.isArray(source)) {
            const array = source as any;
            const length = array.length;
            const target = typed ? Reflect.construct(source.constructor, [length]) : new Array(length);
            remember(source, target, true);
            for (let i = 0; i < length; ++i) {
                const value = array[i];
                target[i] = !typed && isObject(value) ? reference(value) : value;
            }
            return target;
        }
        if (source._objFlags & CCObjectFlags.Destroyed) return null;
        const ctor = source.constructor;
        let target: any;
        if (classValues(ctor)) {
            if (parent instanceof cclegacy.Component) {
                if (source instanceof cclegacy.Node || source instanceof cclegacy.Component) return source;
            } else if (parent instanceof cclegacy.Node) {
                if (source instanceof cclegacy.Node && !source.isChildOf(parent) && !source[editorExtrasTag]?.mountedRoot) return source;
                if (source instanceof cclegacy.Component && source.node && !source.node.isChildOf(parent)) return source;
            }
            target = new ctor();
        } else if (ctor === Object) {
            target = {};
        } else if (!ctor) {
            target = Object.create(null);
        } else {
            return source;
        }
        enumerate(source, target);
        return target;
    }

    return {
        clone (source: any): any {
            let failed = false;
            try {
                redirected = source._iN$t ? source._iN$t : undefined;
                const target = redirected || (source.constructor ? new source.constructor() : Object.create(null));
                enumerate(source, target);
                return target;
            } catch (error) {
                failed = true;
                throw error;
            } finally {
                for (const object of markers) {
                    try {
                        object._iN$t = null;
                    } catch (error) {
                        if (!failed) throw error;
                    }
                }
            }
        },
        copyField (source: any, target: any, name: string): void {
            const value = source[name];
            target[name] = isObject(value) ? reference(value) : value;
        },
        copyNode (source: any, target: any): void {
            if (source.constructor !== cclegacy.Node) enumerate(source, target, true);
        },
    };
}

cclegacy.internal.createNativeNodeClone = createCloneSession;

function cloneFields (source: object, parent?: Node | Component): any {
    if (DEV && Array.isArray(source)) throw new TypeError(getError(6904));
    if (DEV && misc.isDomNode(source)) throw new TypeError(getError(6905));
    if (source === parent && source instanceof Node) {
        return withPrefabAssembly(() => {
            commitNativeNodeAssembly(source);
            const clone = createCloneSession(parent, undefined, [], true).clone(source);
            commitNativeNodeAssembly(clone);
            return clone;
        });
    }
    return createCloneSession(parent).clone(source);
}

function instantiateNative (original: any, internalForce?: boolean): any {
    if (DEV && !internalForce) {
        if (typeof original !== 'object' || Array.isArray(original)) throw new TypeError(getError(6900));
        if (!original || !cclegacy.isValid(original)) throw new TypeError(getError(6901));
        if (original instanceof Component) {
            warn('Should not instantiate a single cc.Component directly, you must instantiate the entire node.');
        }
    }

    const object = isCCObject(original);
    const custom = object && typeof original._instantiate === 'function';
    if (!custom && object && original instanceof cclegacy.Asset) {
        throw new TypeError(getError(6903));
    }
    const previous = cclegacy.game._isCloning;
    let clone;
    cclegacy.game._isCloning = true;
    try {
        clone = custom ? original._instantiate(null, true) : cloneFields(original);
    } finally {
        cclegacy.game._isCloning = previous;
    }
    updateChildrenForDeserialize(clone as Node);
    return clone;
}

instantiateNative._clone = cloneFields;
const publicInstantiate: typeof sharedInstantiate = typeof jsb !== 'undefined' && typeof jsb.Node.prototype._getChildrenView === 'function'
    ? instantiateNative
    : sharedInstantiate;
cclegacy.instantiate = publicInstantiate;
export { publicInstantiate as instantiate };
