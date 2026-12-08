/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { DEV } from 'internal:constants';
import { instantiate as sharedInstantiate } from './instantiate.legacy';
import { cclegacy, getError, isCCObject, misc, warn } from '../core';
import { Node } from '../scene-graph/node';
import { commitNativeNodeAssembly } from '../scene-graph/node.jsb';
import { Component } from '../scene-graph/component';
import { updateChildrenForDeserialize } from '../core/utils/jsb-utils';

declare const jsb: any;

function cloneFields (source: object, parent?: Node | Component): any {
    if (DEV && Array.isArray(source)) throw new TypeError(getError(6904));
    if (DEV && misc.isDomNode(source)) throw new TypeError(getError(6905));
    if (source === parent && source instanceof Node) commitNativeNodeAssembly(source);
    return jsb.Node.instantiate(source, parent);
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
const publicInstantiate: typeof sharedInstantiate = typeof jsb !== 'undefined' && typeof jsb.Node.instantiate === 'function'
    ? instantiateNative
    : sharedInstantiate;
cclegacy.instantiate = publicInstantiate;
export { publicInstantiate as instantiate };
