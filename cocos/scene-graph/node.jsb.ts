/*
 Copyright (c) 2021-2023 Xiamen Yaji Software Co., Ltd.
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

import { EDITOR, EDITOR_NOT_IN_PREVIEW } from 'internal:constants';
import { cclegacy } from '../core/global-exports';
import { errorID, getError } from '../core/platform/debug';
import { Component } from './component';
import { boundComponentOwner, isBoundComponent, isPendingBoundComponentRemoval } from './native-component.jsb';
import { isUnsupportedNativeComponent } from '../core/utils/component-class.jsb';
import { NodeEventType } from './node-event';
import { initializeNode } from './node-runtime.legacy';
import { bindNodeEvents } from './node-events.jsb';
import { CCObjectFlags } from '../core/data/object';
import { MobilityMode, NodeSpace, TransformBit } from './node-enum';
import { IVec2Like, Mat4, Quat, Size, Vec2, Vec3 } from '../core/math';
import { Layers } from './layers';
import { editorExtrasTag, SerializationContext, SerializationOutput, serializeTag } from '../core/data';
import { _tempFloatArray, fillMat4WithTempFloatArray } from './utils.jsb';
import { getClassByName, isChildClassOf } from '../core/utils/js-typed';
import { syncNodeValues } from "../core/utils/jsb-utils";
import { nodePolyfill } from './node-dev';
import * as js from '../core/utils/js';
import { patch_cc_Node } from '../native-binding/decorators';
import type { Node as JsbNode } from './node';
import { DispatcherEventType } from './node-event-processor';

const reserveContentsForAllSyncablePrefabTag = Symbol('ReserveContentsForAllSyncablePrefab');

declare const jsb: any;
declare const EditorExtends: any;

export const Node: typeof JsbNode = jsb.Node;
export type Node = JsbNode;
cclegacy.Node = Node;

const tempVec3 = new Vec3();
const NodeCls: any = Node;

NodeCls.reserveContentsForAllSyncablePrefabTag = reserveContentsForAllSyncablePrefabTag;

/**
 * @en Event types emitted by Node
 * @zh 节点可能发出的事件类型
 */
NodeCls.EventType = NodeEventType;

/**
 * @en Coordinates space
 * @zh 空间变换操作的坐标系
 */
NodeCls.NodeSpace = NodeSpace;

/**
 * @en Bit masks for Node transformation parts
 * @zh 节点变换更新的具体部分
 * @deprecated please use [[Node.TransformBit]]
 */
NodeCls.TransformDirtyBit = TransformBit;

/**
 * @en Bit masks for Node transformation parts, can be used to determine which part changed in [[NodeEventType.TRANSFORM_CHANGED]] event
 * @zh 节点变换更新的具体部分，可用于判断 [[NodeEventType.TRANSFORM_CHANGED]] 事件的具体类型
 */
NodeCls.TransformBit = TransformBit;

const TRANSFORMBIT_TRS = TransformBit.TRS;

const nodeProto: any = jsb.Node.prototype;
const attachNativeComponent = nodeProto.addComponent;
const unmountNativeComponent = nodeProto.removeComponent;
const getNativeComponents = nodeProto.getComponents;
export const TRANSFORM_ON = 1 << 0;
const ACTIVE_ON = 1 << 1;
const Destroying = CCObjectFlags.Destroying;

// TODO: `_setTempFloatArray` is only implemented on Native platforms. @dumganhar
// issue: https://github.com/cocos/cocos-engine/issues/14644
(Node as any)._setTempFloatArray(_tempFloatArray.buffer);

function getConstructor<T>(typeOrClassName) {
    if (!typeOrClassName) {
        return null;
    }
    if (typeof typeOrClassName === 'string') {
        return getClassByName(typeOrClassName);
    }

    return typeOrClassName;
}

/**
 * @en
 * Properties configuration function.
 * All properties in attrs will be set to the node,
 * when the setter of the node is available,
 * the property will be set via setter function.
 * @zh 属性配置函数。在 attrs 的所有属性将被设置为节点属性。
 * @param attrs - Properties to be set to node
 * @example
 * ```
 * var attrs = { name: 'New Name', active: false };
 * node.attr(attrs);
 * ```
 */
nodeProto.attr = function (attrs: unknown) {
    js.mixin(this, attrs);
}

nodeProto.getComponent = function (typeOrClassName) {
    const constructor = getConstructor(typeOrClassName);
    if (constructor) {
        return NodeCls._findComponent(this, constructor);
    }
    return null;
};

nodeProto.getComponents = function (typeOrClassName) {
    const constructor = getConstructor(typeOrClassName);
    const components = [];
    if (constructor) {
        NodeCls._findComponents(this, constructor, components);
    }
    return components;
};

nodeProto.getComponentInChildren = function (typeOrClassName) {
    const constructor = getConstructor(typeOrClassName);
    if (constructor) {
        return NodeCls._findChildComponent(this._children, constructor);
    }
    return null;
};

nodeProto.getComponentsInChildren = function (typeOrClassName) {
    const constructor = getConstructor(typeOrClassName);
    const components = [];
    if (constructor) {
        NodeCls._findComponents(this, constructor, components);
        NodeCls._findChildComponents(this._children, constructor, components);
    }
    return components;
};

nodeProto.addComponent = function (typeOrClassName) {
    if (EDITOR && (this._objFlags & Destroying)) {
        throw Error('isDestroying');
    }

    // get component

    let constructor;
    if (typeof typeOrClassName === 'string') {
        constructor = getClassByName(typeOrClassName);
        if (!constructor) {
            if (cclegacy._RF.peek()) {
                errorID(3808, typeOrClassName);
            }
            throw TypeError(getError(3807, typeOrClassName));
        }
    } else {
        if (!typeOrClassName) {
            throw TypeError(getError(3804));
        }
        constructor = typeOrClassName;
    }

    // check component

    if (typeof constructor !== 'function') {
        throw TypeError(getError(3809));
    }
    if (isUnsupportedNativeComponent(constructor)) {
        throw new TypeError('User-defined components cannot be attached on this native runtime');
    }
    if (!isChildClassOf(constructor, Component)) {
        throw TypeError(getError(3810));
    }

    if (EDITOR && (constructor as typeof constructor & { _disallowMultiple?: unknown })._disallowMultiple) {
        this._checkMultipleComp!(constructor);
    }

    // check requirement

    // TODO: `_requireComponent` is injected properties
    const reqComps = (constructor as any)._requireComponent;
    if (reqComps) {
        const tryAdd = (c: Component) => {
            if (!this.getComponent(c)) { this.addComponent(c); }
        };
        if (Array.isArray(reqComps)) {
            reqComps.forEach((c) => tryAdd(c));
        } else {
            tryAdd(reqComps);
        }
    }

    /// / check conflict
    //
    // if (EDITOR && !_Scene.DetectConflict.beforeAddComponent(this, constructor)) {
    //    return null;
    // }

    //

    const component = new constructor();
    if (isBoundComponent(component)) {
        if (!attachNativeComponent.call(this, component)) throw new Error(`Cannot attach component to ${this.name}`);
    } else {
        component.node = this;
    }
    this._components.push(component);
    if (EDITOR && EditorExtends.Node && EditorExtends.Component) {
        const node = EditorExtends.Node.getNode(this._id);
        if (node) {
            EditorExtends.Component.add(component._id, component);
        }
    }
    this.emit(NodeEventType.COMPONENT_ADDED, component);
    if (this._activeInHierarchy) {
        if (isBoundComponent(component)) this._setActiveInHierarchy(true);
        else cclegacy.director._nodeActivator.activateComp(component);
    }
    if (EDITOR_NOT_IN_PREVIEW) {
        component.resetInEditor?.();
    }

    return component;
};

nodeProto.removeComponent = function (component) {
    if (!component) {
        errorID(3813);
        return;
    }
    let componentInstance: any = null;
    if (component instanceof Component) {
        componentInstance = component;
    } else {
        componentInstance = this.getComponent(component);
    }
    if (componentInstance) {
        componentInstance.destroy();
    }
};

const REGISTERED_EVENT_MASK_LAYER_CHANGED = (1 << 3);
bindNodeEvents(nodeProto);

nodeProto.pauseSystemEvents = function pauseSystemEvents(recursive: boolean): void {
    this._eventProcessor.setEnabled(false, recursive);
};

nodeProto.resumeSystemEvents = function resumeSystemEvents(recursive: boolean): void {
    this._eventProcessor.setEnabled(true, recursive);
};

nodeProto.getWritableComponents = function () {
    return this._components;
};

const componentLists = new WeakMap<Node, Component[]>();

function synchronizeNativeComponents (node: Node, list: Component[]): void {
    const requested = list.filter(isBoundComponent);
    // Assembly only replaces entries from its script list. C++ can attach
    // runtime-only components such as a Mask's implicit stencil Sprite.
    const staged = new Set([...(componentLists.get(node) ?? []), ...requested]);
    const previous = (getNativeComponents.call(node) as Component[]).filter((component) => staged.has(component));
    if (new Set(requested).size !== requested.length || requested.some((item) => {
        const owner = boundComponentOwner(item);
        return !item.isValid || (owner && owner !== node);
    })) throw new TypeError(`Invalid components on ${node.name}`);

    let prefix = 0;
    while (prefix < previous.length && previous[prefix] === requested[prefix]) ++prefix;
    const detached: Component[] = [];
    const attached: Component[] = [];
    try {
        for (let i = prefix; i < previous.length; ++i) {
            if (!unmountNativeComponent.call(node, previous[i])) throw new Error(`Cannot detach component from ${node.name}`);
            detached.push(previous[i]);
        }
        for (let i = prefix; i < requested.length; ++i) {
            if (!attachNativeComponent.call(node, requested[i])) throw new Error(`Cannot attach component to ${node.name}`);
            attached.push(requested[i]);
        }
    } catch (error) {
        for (const item of attached.reverse()) unmountNativeComponent.call(node, item);
        for (const item of detached) attachNativeComponent.call(node, item);
        throw error;
    }
    for (const item of requested) item.node = null!;
}

Object.defineProperty(nodeProto, '_components', {
    configurable: true,
    enumerable: true,
    get (this: Node) {
        const list = componentLists.get(this);
        if (list) {
            for (let i = list.length - 1; i >= 0; --i) {
                const component = list[i];
                if (isBoundComponent(component) && !component.isValid && !isPendingBoundComponentRemoval(component)) list.splice(i, 1);
            }
        }
        return list;
    },
    set (this: Node, list: Component[]) {
        if (list) synchronizeNativeComponents(this, list);
        componentLists.set(this, list);
    },
});

nodeProto._setActiveInHierarchy = function (this: JsbNode, v: boolean) {
    const list = (this as any)._components as Component[];
    synchronizeNativeComponents(this, list.filter((component) => !isBoundComponent(component) || component.isValid));
    return this._activeInHierarchy = v;
};

nodeProto._removeComponent = function (component: Component) {
    if (!component) {
        errorID(3814);
        return;
    }

    if (!(this._objFlags & Destroying)) {
        const i = this._components.indexOf(component);
        if (i !== -1) {
            this._components.splice(i, 1);
            if (EDITOR && EditorExtends.Component) {
                EditorExtends.Component.remove(component._id);
            }
            this.emit(NodeEventType.COMPONENT_REMOVED, component);
        } else if (!isBoundComponent(component) && component.node !== this) {
            errorID(3815);
        }
    }
};

nodeProto._registerIfAttached = !EDITOR ? undefined : function (this: Node, attached: boolean) {
    if (EditorExtends.Node && EditorExtends.Component) {
        if (attached) {
            EditorExtends.Node.add(this._id, this);

            for (let i = 0; i < this._components.length; i++) {
                const comp = this._components[i];
                EditorExtends.Component.add(comp._id, comp);
            }
        } else {
            for (let i = 0; i < this._components.length; i++) {
                const comp = this._components[i];
                EditorExtends.Component.remove(comp._id);
            }

            EditorExtends.Node.remove(this._id);
        }
    }

    const children = this._children;
    for (let i = 0, len = children.length; i < len; ++i) {
        const child = children[i];
        // TODO: `_registerIfAttached` is an injected property.
        // issue: https://github.com/cocos/cocos-engine/issues/14643
        (child as any)._registerIfAttached(attached);
    }
};

// These functions are invoked by native Node object.

nodeProto._onTransformChanged = function (transformType) {
    this.emit(NodeEventType.TRANSFORM_CHANGED, transformType);
};

nodeProto._onParentChanged = function (oldParent) {
    this.emit(NodeEventType.PARENT_CHANGED, oldParent);
};

nodeProto._onReAttach = function () {
    this._parentRef = this.getParent();
    this._eventProcessor.reattach();
};

nodeProto._onEditorAttached = function (attached: boolean) {
    if (EDITOR) {
        this._registerIfAttached(attached);
    }
};

nodeProto._onRemovePersistRootNode = function () {
    cclegacy.game.removePersistRootNode(this);
};

nodeProto._onDestroyComponents = function () {
    // Destroy node event processor
    this._eventProcessor.destroy();
    const comps = this._components.slice();
    for (let i = 0; i < comps.length; ++i) {
        const component = comps[i];
        if (!isBoundComponent(component)) component._destroyImmediate();
        else if (boundComponentOwner(component) === this) unmountNativeComponent.call(this, component, true);
    }
};

nodeProto._onMobilityChanged = function () {
    this.emit(NodeEventType.MOBILITY_CHANGED);
};

nodeProto._onLayerChanged = function (layer) {
    const render = this._uiProps?.uiComp;
    if (render) {
        render.setNodeDirty();
        render._markForUpdateRenderData();
    }
    this.emit(NodeEventType.LAYER_CHANGED, layer);
};

nodeProto._onChildRemoved = function (child) {
    const removeAt = this._children.indexOf(child);
    if (removeAt < 0) {
        errorID(1633);
        return;
    }
    this._children.splice(removeAt, 1);
    this.emit(NodeEventType.CHILD_REMOVED, child);
};

nodeProto._onChildAdded = function (child) {
    this._children.push(child);
    this.emit(NodeEventType.CHILD_ADDED, child);
};

const oldPreDestroy = nodeProto._onPreDestroy;
nodeProto._onPreDestroy = function _onPreDestroy() {
    const ret = oldPreDestroy.call(this);

    // emit node destroy event (this should before event processor destroy)
    this.emit(NodeEventType.NODE_DESTROYED, this);

    // Destroy node event processor
    this._eventProcessor.destroy();

    // destroy children
    const children = this._children;
    for (let i = 0; i < children.length; ++i) {
        // destroy immediate so its _onPreDestroy can be called
        children[i]._destroyImmediate();
    }

    // destroy self components
    const comps = this._components.slice();
    for (let i = 0; i < comps.length; ++i) {
        const component = comps[i];
        if (!isBoundComponent(component)) component._destroyImmediate();
        else if (boundComponentOwner(component) === this) unmountNativeComponent.call(this, component, true);
    }

    componentLists.delete(this);
    return ret;
};

nodeProto.destroyAllChildren = function destroyAllChildren() {
    const children = this._children;
    for (let i = 0, len = children.length; i < len; ++i) {
        children[i].destroy();
    }
};

nodeProto._onSiblingOrderChanged = function () {
    this.emit(NodeEventType.CHILDREN_ORDER_CHANGED);
};

nodeProto._onActivateNode = function (shouldActiveNow) {
    cclegacy.director._nodeActivator.activateNode(this, shouldActiveNow);
};

nodeProto._onPostActivated = function (active: boolean) {
    if (this._eventMask & ACTIVE_ON) {
        this.emit(NodeEventType.ACTIVE_CHANGED, this, active);
    }
    
    const eventProcessor = this._eventProcessor;
    if (eventProcessor.isEnabled === active) {
        NodeEventProcessor.callbacksInvoker.emit(DispatcherEventType.MARK_LIST_DIRTY);
    }

    eventProcessor.setEnabled(active);

    if (active) {
        // in case transform updated during deactivated period
        this.invalidateChildren(TransformBit.TRS);
        // ALL Node renderData dirty flag will set on here
        if (this._uiProps && this._uiProps.uiComp) {
            this._uiProps.uiComp.setNodeDirty();
            this._uiProps.uiComp.setTextureDirty(); // for dynamic atlas
            this._uiProps.uiComp._markForUpdateRenderData();
        }
    }
};

nodeProto._onLightProbeBakingChanged = function () {
    this.emit(NodeEventType.LIGHT_PROBE_BAKING_CHANGED);
};

// Static functions.

function queryComponents (node: Node): Component[] {
    const list = ((node as any)._components as Component[] | undefined)?.filter((component) => !isBoundComponent(component) || component.isValid) ?? [];
    const native = (getNativeComponents.call(node) as Component[]).filter((component) => !list.includes(component));
    return native.length ? [...list, ...native] : list;
}

function getChildrenForInstantiation (node: Node): readonly Node[] {
    const children = node.children;
    const runtimeFlags = CCObjectFlags.DontSave | CCObjectFlags.HideInHierarchy;
    if (!children.some((child) => (child.hideFlags & runtimeFlags) === runtimeFlags)
        || !node.getComponent('cc.RichText')) return children;

    const label = getClassByName('cc.Label');
    const sprite = getClassByName('cc.Sprite');
    return children.filter((child) => {
        if ((child.hideFlags & runtimeFlags) !== runtimeFlags) return true;
        const components = getNativeComponents.call(child) as Component[];
        const authored = componentLists.get(child);
        // The segment renderers are attached in C++. Authored Label and Sprite
        // components are also present in the JSB assembly list.
        return !components.some((component) => !authored?.includes(component)
            && (component.constructor === label || component.constructor === sprite));
    });
}

// The generic clone and Prefab compiler both read the JSB scene graph.
// Project its authored children for that synchronous read.
export function withoutRichTextSegments<T> (root: Node | null, copy: () => T): T {
    const originals = new Map<Node, readonly Node[]>();
    const visited = new Set<Node>();
    const pending = root instanceof Node ? [root] : [];
    try {
        while (pending.length) {
            const node = pending.pop()!;
            if (visited.has(node)) continue;
            visited.add(node);
            const children = getChildrenForInstantiation(node);
            if (children !== node.children) {
                originals.set(node, node.children);
                (node as any)._children = children;
            }
            for (const child of children) pending.push(child);
        }
        return copy();
    } finally {
        for (const [node, children] of originals) (node as any)._children = children;
    }
}

NodeCls._findComponent = function (node, constructor) {
    const matches = constructor._sealed
        ? (component: Component) => component.constructor === constructor
        : (component: Component) => component instanceof constructor;
    const local = node._components as Component[] | undefined;
    return local?.find((component) => matches(component) && (!isBoundComponent(component) || component.isValid))
        ?? (getNativeComponents.call(node) as Component[]).find(matches)
        ?? null;
};

NodeCls._findComponents = function (node, constructor, components) {
    const cls = constructor;
    const comps = queryComponents(node);
    if (cls._sealed) {
        for (let i = 0; i < comps.length; ++i) {
            const comp = comps[i];
            if (comp.constructor === constructor) {
                components.push(comp);
            }
        }
    } else {
        for (let i = 0; i < comps.length; ++i) {
            const comp = comps[i];
            if (comp instanceof constructor) {
                components.push(comp);
            }
        }
    }
};

NodeCls._findChildComponent = function (children, constructor) {
    for (let i = 0; i < children.length; ++i) {
        const node = children[i];
        let comp: Component = NodeCls._findComponent(node, constructor);
        if (comp) {
            return comp;
        }

        if (node._children.length > 0) {
            comp = NodeCls._findChildComponent(node._children, constructor);
            if (comp) {
                return comp;
            }
        }
    }
    return null;
};

NodeCls._findChildComponents = function (children, constructor, components) {
    for (let i = 0; i < children.length; ++i) {
        const node = children[i];
        NodeCls._findComponents(node, constructor, components);

        if (node._children.length > 0) {
            NodeCls._findChildComponents(node._children, constructor, components);
        }
    }
};

/**
 * @en Determine whether the given object is a normal Node. Will return false if [[Scene]] given.
 * @zh 指定对象是否是普通的节点？如果传入 [[Scene]] 会返回 false。
 */
// @ts-ignore
NodeCls.isNode = function (obj: unknown): obj is jsb.Node {
    // @ts-ignore
    return obj instanceof jsb.Node && (obj.constructor === jsb.Node || !(obj instanceof cclegacy.Scene));
};

let _tempQuat = new Quat();
nodeProto.setRTS = function setRTS(rot?: Quat | Vec3, pos?: Vec3, scale?: Vec3) {
    if (rot) {
        let val = _tempQuat;
        if (rot instanceof Quat) {
            val = rot as Quat;
        } else {
            Quat.fromEuler(val, rot.x, rot.y, rot.z);
        }
        _tempFloatArray[0] = 4;
        _tempFloatArray[1] = val.x;
        _tempFloatArray[2] = val.y;
        _tempFloatArray[3] = val.z;
        _tempFloatArray[4] = val.w;
        this._lrot.set(val.x, val.y, val.z, val.w);
    } else {
        _tempFloatArray[0] = 0;
    }

    if (pos) {
        _tempFloatArray[5] = 3;
        _tempFloatArray[6] = pos.x;
        _tempFloatArray[7] = pos.y;
        _tempFloatArray[8] = pos.z;
        this._lpos.set(pos.x, pos.y, pos.z);
    } else {
        _tempFloatArray[5] = 0;
    }
    if (scale) {
        _tempFloatArray[9] = 3;
        _tempFloatArray[10] = scale.x;
        _tempFloatArray[11] = scale.y;
        _tempFloatArray[12] = scale.z;
        this._lscale.set(scale.x, scale.y, scale.z);
    } else {
        _tempFloatArray[9] = 0;
    }
    this._setRTS();
};

nodeProto.getPosition = function getPosition(out?: Vec3): Vec3 {
    if (out) {
        return Vec3.set(out, this._lpos.x, this._lpos.y, this._lpos.z);
    }
    return Vec3.copy(new Vec3(), this._lpos);
};

nodeProto.setPosition = function setPosition(val: Readonly<Vec3> | number, y?: number, z?: number) {
    if (y === undefined && z === undefined) {
        _tempFloatArray[0] = 3;
        const pos = val as Vec3;
        this._lpos.x = _tempFloatArray[1] = pos.x;
        this._lpos.y = _tempFloatArray[2] = pos.y;
        this._lpos.z = _tempFloatArray[3] = pos.z;
    } else if (z === undefined) {
        _tempFloatArray[0] = 2;
        this._lpos.x = _tempFloatArray[1] = val as number;
        this._lpos.y = _tempFloatArray[2] = y as number;
    } else {
        _tempFloatArray[0] = 3;
        this._lpos.x = _tempFloatArray[1] = val as number;
        this._lpos.y = _tempFloatArray[2] = y as number;
        this._lpos.z = _tempFloatArray[3] = z as number;
    }
    this._setPosition();
};

nodeProto.getRotation = function getRotation(out?: Quat): Quat {
    const lrot = this._lrot;
    if (out) {
        return Quat.set(out, lrot.x, lrot.y, lrot.z, lrot.w);
    }
    return Quat.copy(new Quat(), lrot);
};

nodeProto.setRotation = function setRotation(val: Readonly<Quat> | number, y?: number, z?: number, w?: number): void {
    if (y === undefined || z === undefined || w === undefined) {
        const rot = val as Readonly<Quat>;
        this._lrot.x = _tempFloatArray[0] = rot.x;
        this._lrot.y = _tempFloatArray[1] = rot.y;
        this._lrot.z = _tempFloatArray[2] = rot.z;
        this._lrot.w = _tempFloatArray[3] = rot.w;
    } else {
        this._lrot.x = _tempFloatArray[0] = val as number;
        this._lrot.y = _tempFloatArray[1] = y;
        this._lrot.z = _tempFloatArray[2] = z;
        this._lrot.w = _tempFloatArray[3] = w;
    }

    this._setRotation();
};

nodeProto.setRotationFromEuler = function setRotationFromEuler(val: Vec3 | number, y?: number, zOpt?: number): void {
    const z = zOpt === undefined ? this._euler.z : zOpt;

    if (y === undefined) {
        const euler = (val as Vec3);
        this._euler.x = _tempFloatArray[0] = euler.x;
        this._euler.y = _tempFloatArray[1] = euler.y;
        this._euler.z = _tempFloatArray[2] = euler.z;
    } else {
        this._euler.x = _tempFloatArray[0] = val as number;
        this._euler.y = _tempFloatArray[1] = y;
        this._euler.z = _tempFloatArray[2] = z;
    }

    this._setRotationFromEuler();
};

nodeProto.getScale = function getScale(out?: Vec3): Vec3 {
    if (out) {
        return Vec3.set(out, this._lscale.x, this._lscale.y, this._lscale.z);
    }
    return Vec3.copy(new Vec3(), this._lscale);
};

nodeProto.set2DTransform = function set2DTransform(x: number, y: number, angle: number) {
    _tempFloatArray[0] = x;
    _tempFloatArray[1] = y;
    _tempFloatArray[2] = angle;
    this._set2DTransform();
}

nodeProto.setScale = function setScale(val: Readonly<Vec3> | number, y?: number, z?: number) {
    if (y === undefined && z === undefined) {
        _tempFloatArray[0] = 3;
        const scale = val as Vec3;
        this._lscale.x = _tempFloatArray[1] = scale.x;
        this._lscale.y = _tempFloatArray[2] = scale.y;
        this._lscale.z = _tempFloatArray[3] = scale.z;
    } else if (z === undefined) {
        _tempFloatArray[0] = 2;
        this._lscale.x = _tempFloatArray[1] = val as number;
        this._lscale.y = _tempFloatArray[2] = y as number;
    } else {
        _tempFloatArray[0] = 3;
        this._lscale.x = _tempFloatArray[1] = val as number;
        this._lscale.y = _tempFloatArray[2] = y as number;
        this._lscale.z = _tempFloatArray[3] = z;
    }
    this._setScale();
};

nodeProto.getWorldPosition = function getWorldPosition(out?: Vec3): Vec3 {
    this._getWorldPosition();
    out = out || new Vec3();
    return out.set(_tempFloatArray[0], _tempFloatArray[1], _tempFloatArray[2]);
};

nodeProto.getWorldRotation = function getWorldRotation(out?: Quat): Quat {
    this._getWorldRotation();
    out = out || new Quat();
    return out.set(_tempFloatArray[0], _tempFloatArray[1], _tempFloatArray[2], _tempFloatArray[3]);
};

nodeProto.getWorldScale = function getWorldScale(out?: Vec3): Vec3 {
    this._getWorldScale();
    out = out || new Vec3();
    return out.set(_tempFloatArray[0], _tempFloatArray[1], _tempFloatArray[2]);
};

nodeProto.getWorldMatrix = function getWorldMatrix(out?: Mat4): Mat4 {
    this._getWorldMatrix();
    out = out || new Mat4();
    fillMat4WithTempFloatArray(out);
    return out;
};

nodeProto.getEulerAngles = function getEulerAngles(out?: Vec3): Vec3 {
    this._getEulerAngles();
    out = out || new Vec3();
    return out.set(_tempFloatArray[0], _tempFloatArray[1], _tempFloatArray[2]);
};

nodeProto.getForward = function getForward(out?: Vec3): Vec3 {
    this._getForward();
    out = out || new Vec3();
    return out.set(_tempFloatArray[0], _tempFloatArray[1], _tempFloatArray[2]);
};

nodeProto.getUp = function getUp(out?: Vec3): Vec3 {
    this._getUp();
    out = out || new Vec3();
    return out.set(_tempFloatArray[0], _tempFloatArray[1], _tempFloatArray[2]);
};

nodeProto.getRight = function getRight(out?: Vec3): Vec3 {
    this._getRight();
    out = out || new Vec3();
    return out.set(_tempFloatArray[0], _tempFloatArray[1], _tempFloatArray[2]);
};

nodeProto.inverseTransformPoint = function inverseTransformPoint(out: Vec3, p: Vec3): Vec3 {
    _tempFloatArray[0] = p.x;
    _tempFloatArray[1] = p.y;
    _tempFloatArray[2] = p.z;
    this._inverseTransformPoint();
    out.x = _tempFloatArray[0];
    out.y = _tempFloatArray[1];
    out.z = _tempFloatArray[2];
    return out;
};

nodeProto.getWorldRT = function getWorldRT(out?: Mat4): Mat4 {
    out = out || new Mat4();
    this._getWorldRT();
    fillMat4WithTempFloatArray(out);
    return out;
};

nodeProto.getWorldRS = function getWorldRS(out?: Mat4): Mat4 {
    out = out || new Mat4();
    this._getWorldRS();
    fillMat4WithTempFloatArray(out);
    return out;
};

nodeProto.isTransformDirty = function (): Boolean {
    return this._transformFlags !== TransformBit.NONE;
};

Object.defineProperty(nodeProto, 'name', {
    configurable: true,
    enumerable: true,
    get(): string {
        return this._name;
    },
    set(v: string) {
        this._name = v;
    }
});

Object.defineProperty(nodeProto, 'position', {
    configurable: true,
    enumerable: true,
    get(): Readonly<Vec3> {
        return this._lpos;
    },
    set(v: Readonly<Vec3>) {
        this.setPosition(v as Vec3);
    },
});

Object.defineProperty(nodeProto, 'x', {
    configurable: true,
    enumerable: true,
    get(): number {
        return this._lpos.x;
    },
    set(v: number) {
        this.setPosition(v, this._lpos.y, this._lpos.z);
    },
});

Object.defineProperty(nodeProto, 'y', {
    configurable: true,
    enumerable: true,
    get(): number {
        return this._lpos.y;
    },
    set(v: number) {
        this.setPosition(this._lpos.x, v, this._lpos.z);
    },
});

Object.defineProperty(nodeProto, 'z', {
    configurable: true,
    enumerable: true,
    get(): number {
        return this._lpos.z;
    },
    set(v: number) {
        this.setPosition(this._lpos.x, this._lpos.y, v);
    },
});

Object.defineProperty(nodeProto, 'rotation', {
    configurable: true,
    enumerable: true,
    get(): Readonly<Quat> {
        return this._lrot;
    },
    set(v: Readonly<Quat>) {
        this.setRotation(v as Quat);
    },
});

Object.defineProperty(nodeProto, 'scale', {
    configurable: true,
    enumerable: true,
    get(): Readonly<Vec3> {
        return this._lscale;
    },
    set(v: Readonly<Vec3>) {
        this.setScale(v as Vec3);
    },
});

Object.defineProperty(nodeProto, 'worldPosition', {
    configurable: true,
    enumerable: true,
    get(): Readonly<Vec3> {
        return this.getWorldPosition();
    },
    set(v: Readonly<Vec3>) {
        this.setWorldPosition(v as Vec3);
    },
});

Object.defineProperty(nodeProto, 'worldPositionX', {
    configurable: true,
    enumerable: true,
    get(): number {
        this.getWorldPosition(tempVec3);
        return tempVec3.x;
    },
    set(v: number) {
        this.getWorldPosition(tempVec3);
        tempVec3.x = v;
        this.setWorldPosition(tempVec3);
    },
});

Object.defineProperty(nodeProto, 'worldPositionY', {
    configurable: true,
    enumerable: true,
    get(): number {
        this.getWorldPosition(tempVec3);
        return tempVec3.y;
    },
    set(v: number) {
        this.getWorldPosition(tempVec3);
        tempVec3.y = v;
        this.setWorldPosition(tempVec3);
    },
});

Object.defineProperty(nodeProto, 'worldPositionZ', {
    configurable: true,
    enumerable: true,
    get(): number {
        this.getWorldPosition(tempVec3);
        return tempVec3.z;
    },
    set(v: number) {
        this.getWorldPosition(tempVec3);
        tempVec3.z = v;
        this.setWorldPosition(tempVec3);
    },
});

Object.defineProperty(nodeProto, 'worldRotation', {
    configurable: true,
    enumerable: true,
    get(): Readonly<Quat> {
        return this.getWorldRotation();
    },
    set(v: Readonly<Quat>) {
        this.setWorldRotation(v as Quat);
    },
});

Object.defineProperty(nodeProto, 'worldScale', {
    configurable: true,
    enumerable: true,
    get(): Readonly<Vec3> {
        return this.getWorldScale();
    },
    set(v: Readonly<Vec3>) {
        this.setWorldScale(v as Vec3);
    },
});

Object.defineProperty(nodeProto, '_pos', {
    configurable: true,
    enumerable: true,
    get(): Readonly<Vec3> {
        return this.getWorldPosition();
    }
});

Object.defineProperty(nodeProto, '_rot', {
    configurable: true,
    enumerable: true,
    get(): Readonly<Quat> {
        return this.getWorldRotation();
    }
});

Object.defineProperty(nodeProto, '_scale', {
    configurable: true,
    enumerable: true,
    get(): Readonly<Vec3> {
        return this.getWorldScale();
    }
});

Object.defineProperty(nodeProto, 'eulerAngles', {
    configurable: true,
    enumerable: true,
    get(): Readonly<Vec3> {
        return this.getEulerAngles();
    },
    set(v: Readonly<Vec3>) {
        this.setRotationFromEuler(v.x, v.y, v.z);
    },
});

Object.defineProperty(nodeProto, 'worldMatrix', {
    configurable: true,
    enumerable: true,
    get(): Readonly<Mat4> {
        return this.getWorldMatrix();
    },
});

Object.defineProperty(nodeProto, '_mat', {
    configurable: true,
    enumerable: true,
    get(): Readonly<Mat4> {
        return this.getWorldMatrix();
    },
});

const hierarchyActivation = Object.getOwnPropertyDescriptor(nodeProto, 'activeInHierarchy');
if (!hierarchyActivation) Object.defineProperty(nodeProto, 'activeInHierarchy', {
    configurable: true,
    enumerable: true,
    get(): Readonly<Boolean> {
        return (this._sharedUint8Arr[0] & 0x01) !== 0; // Uint8, 0:0, activeInHierarchy
    },
    set(v) {
        v ? this._sharedUint8Arr[0] |= 0x01 : this._sharedUint8Arr[0] &= ~0x01; // Uint8, 0:0, activeInHierarchy
    },
});

Object.defineProperty(nodeProto, '_activeInHierarchy', hierarchyActivation || {
    configurable: true,
    enumerable: true,
    get(): Readonly<Boolean> {
        return (this._sharedUint8Arr[0] & 0x01) !== 0; // Uint8, 0:0, activeInHierarchy
    },
    set(v) {
        v ? this._sharedUint8Arr[0] |= 0x01 : this._sharedUint8Arr[0] &= ~0x01; // Uint8, 0:0, activeInHierarchy
    },
});

Object.defineProperty(nodeProto, 'layer', {
    configurable: true,
    enumerable: true,
    get() {
        return this._sharedUint32Arr[1]; // Uint32, 1: layer
    },
    set(v) {
        const layer = v >>> 0;
        if (this._sharedUint32Arr[1] === layer) return;
        const forwardsToScript = this._registeredNodeEventTypeMask & REGISTERED_EVENT_MASK_LAYER_CHANGED;
        this.setLayer(layer);
        if (!forwardsToScript) this._onLayerChanged(layer);
    },
});

Object.defineProperty(nodeProto, '_layer', {
    configurable: true,
    enumerable: true,
    get() {
        return this._sharedUint32Arr[1]; // Uint32, 1: layer
    },
    set(v) {
        this._sharedUint32Arr[1] = v; // Uint32, 1: layer
    },
});

Object.defineProperty(nodeProto, '_eventMask', {
    configurable: true,
    enumerable: true,
    get() {
        return this._sharedUint32Arr[0]; // Uint32, 0: eventMask
    },
    set(v) {
        this._sharedUint32Arr[0] = v; // Uint32, 0: eventMask
    },
});

Object.defineProperty(nodeProto, '_siblingIndex', {
    configurable: true,
    enumerable: true,
    get() {
        return this._sharedInt32Arr[0]; // Int32, 0: siblingIndex
    },
    set(v) {
        this._sharedInt32Arr[0] = v;
    },
});

Object.defineProperty(nodeProto, 'prefab', {
    configurable: true,
    enumerable: true,
    get() {
        return this._prefab;
    },
});

// External classes need to access it through getter/setter
Object.defineProperty(nodeProto, 'siblingIndex', {
    configurable: true,
    enumerable: true,
    get() {
        return this._sharedInt32Arr[0]; // Int32, 0: siblingIndex
    },
    set(v) {
        this._sharedInt32Arr[0] = v;
    },
});

// note: setSiblingIndex is a JSB function, DO NOT override it
nodeProto.getSiblingIndex = function getSiblingIndex() {
    return this._sharedInt32Arr[0]; // Int32, 0: siblingIndex
};


Object.defineProperty(nodeProto, '_transformFlags', {
    configurable: true,
    enumerable: true,
    get() {
        return this._sharedUint32Arr[2]; // Uint32, 2: _transformFlags
    },
    set(v) {
        this._sharedUint32Arr[2] = v; // Uint32, 2: _transformFlags
    },
});

Object.defineProperty(nodeProto, '_active', {
    configurable: true,
    enumerable: true,
    get(): Readonly<Boolean> {
        return (this._sharedUint8Arr[0] & 0x02) !== 0; // Uint8, 0:1, active
    },
    set(v) {
        v ? this._sharedUint8Arr[0] |= 0x02 : this._sharedUint8Arr[0] &= ~0x02; // Uint8, 0:1, active
    },
});

Object.defineProperty(nodeProto, 'active', {
    configurable: true,
    enumerable: true,
    get: nodeProto.isActive,
    set(v) {
        this.setActive(!!v);
    },
});

Object.defineProperty(nodeProto, '_static', {
    configurable: true,
    enumerable: true,
    get(): Readonly<Boolean> {
        return (this._sharedUint8Arr[0] & 0x04) !== 0; // Uint8, 0:2, static
    },
    set(v) {
        v ? this._sharedUint8Arr[0] |= 0x04 : this._sharedUint8Arr[0] &= ~0x04; // Uint8, 0:2, static
    },
});

Object.defineProperty(nodeProto, '_colorDirty', {
    configurable: true,
    enumerable: true,
    get(): Readonly<Boolean> {
        return (this._sharedUint8Arr[0] & 0x08) !== 0; // Uint8, 0:3, _colorDirty
    },
    set(v) {
        v ? this._sharedUint8Arr[0] |= 0x08 : this._sharedUint8Arr[0] &= ~0x08; // Uint8, 0:3, _colorDirty
    },
});

Object.defineProperty(nodeProto, '_skewType', {
    configurable: true,
    enumerable: true,
    get(): number {
        return this._sharedUint8Arr[1];
    },
    set(v) {
        this._sharedUint8Arr[1] = v;
    },
});

Object.defineProperty(nodeProto, 'forward', {
    configurable: true,
    enumerable: true,
    get(): Vec3 {
        return this.getForward();
    },
    set(dir: Vec3) {
        this.setForward(dir);
    },
});

Object.defineProperty(nodeProto, 'up', {
    configurable: true,
    enumerable: true,
    get(): Vec3 {
        return this.getUp();
    },
});

Object.defineProperty(nodeProto, 'right', {
    configurable: true,
    enumerable: true,
    get(): Vec3 {
        return this.getRight();
    },
});

Object.defineProperty(nodeProto, 'eventProcessor', {
    configurable: true,
    enumerable: true,
    get() {
        return this._eventProcessor;
    },
});

Object.defineProperty(nodeProto, 'components', {
    configurable: true,
    enumerable: true,
    get(): ReadonlyArray<Component> {
        return this._components;
    },
});

Object.defineProperty(nodeProto, '_parent', {
    configurable: true,
    enumerable: true,
    get() {
        this._parentRef = this._parentInternal;
        return this._parentRef;
    },
    set(v) {
        this._parentRef = this._parentInternal = v;
    },
});

Object.defineProperty(nodeProto, 'parent', {
    configurable: true,
    enumerable: true,
    get() {
        this._parentRef = this.getParent();
        return this._parentRef;
    },
    set(v) {
        this._parentRef = v;
        this.setParent(v);
    },
});

Object.defineProperty(nodeProto, 'children', {
    configurable: true,
    enumerable: true,
    get() {
        return this._children;
    },
    set(v) {
        this._children = v;
    },
});

Object.defineProperty(nodeProto, 'scene', {
    configurable: true,
    enumerable: true,
    get() {
        return this._scene;
    }
});

Object.defineProperty(nodeProto, 'id', {
    configurable: true,
    enumerable: true,
    set(id) {
        this._id = id;
    }
});

nodeProto.rotate = function (rot: Quat, ns?: NodeSpace): void {
    _tempFloatArray[1] = rot.x;
    _tempFloatArray[2] = rot.y;
    _tempFloatArray[3] = rot.z;
    _tempFloatArray[4] = rot.w;
    if (ns) {
        _tempFloatArray[5] = ns;
        _tempFloatArray[0] = 5;
    } else {
        _tempFloatArray[0] = 4;
    }
    this._rotateForJS();
    const lrot = this._lrot;
    lrot.x = _tempFloatArray[0];
    lrot.y = _tempFloatArray[1];
    lrot.z = _tempFloatArray[2];
    lrot.w = _tempFloatArray[3];
};

nodeProto.addChild = function (child: Node): void {
    child.setParent(this);
};

nodeProto.insertChild = function (child: Node, siblingIndex: number) {
    child.parent = this;
    child.setSiblingIndex(siblingIndex);
};

nodeProto[serializeTag] = function (serializationOutput: SerializationOutput, context: SerializationContext) {
    if (!EDITOR) return serializationOutput.writeThis();

    // Detects if this node is mounted node of `PrefabInstance`
    // TODO: optimize
    const isMountedChild = () => !!(this[editorExtrasTag] as any)?.mountedRoot;
    // Returns if this node is under `PrefabInstance`
    // eslint-disable-next-line arrow-body-style
    const isSyncPrefab = () => {
        // 1. Under `PrefabInstance`, but not mounted
        // 2. If the mounted node is a `PrefabInstance`, it's also a "sync prefab".
        return this._prefab?.root?._prefab?.instance && (this?._prefab?.instance || !isMountedChild());
    };
    const canDiscardByPrefabRoot = () => !(context.customArguments[(reserveContentsForAllSyncablePrefabTag) as any]
        || !isSyncPrefab() || context.root === this);
    if (canDiscardByPrefabRoot()) {
        // discard props disallow to synchronize
        const isRoot = this._prefab?.root === this;
        if (isRoot) {
            // if B prefab is in A prefab,B can be referenced by component.We should discard it.because B is not the root of prefab
            let isNestedPrefab = false;
            let parent = this.getParent();
            while (parent) {
                const nestedRoots = parent._prefab?.nestedPrefabInstanceRoots;
                if (nestedRoots && nestedRoots.length > 0) {
                    // if this node is not in nestedPrefabInstanceRoots,it means this node is not the root of prefab,so it should be discarded.
                    isNestedPrefab = !nestedRoots.some((root) => root === this);
                    break;
                }
                parent = parent.getParent();
            }
            if (!isNestedPrefab) {
                serializationOutput.writeProperty('_objFlags', this._objFlags);
                serializationOutput.writeProperty('_parent', this._parent);
                serializationOutput.writeProperty('_prefab', this._prefab);
                if (context.customArguments.keepNodeUuid) {
                    serializationOutput.writeProperty('_id', this._id);
                }
            }
            // TODO: editorExtrasTag may be a symbol in the future
            serializationOutput.writeProperty(editorExtrasTag, this[editorExtrasTag]);
        } else {
            // should not serialize child node of synchronizable prefab
        }
    } else {
        serializationOutput.writeThis();
    }
};

nodeProto._onActiveNode = function (shouldActiveNow: boolean) {
    cclegacy.director._nodeActivator.activateNode(this, shouldActiveNow);
};

function beginBatchNode (node: any): { node: any; children: any[]; length: number; next: number } {
    synchronizeNativeComponents(node, node._components);
    if ((node._eventMask & ACTIVE_ON) && !node._activeInHierarchy) {
        node.emit(NodeEventType.ACTIVE_CHANGED, node, false);
    }
    node.hasChangedFlags = TRANSFORMBIT_TRS;
    const children = node._children;
    return { node, children, length: children.length, next: 0 };
}

function onBatchCreated (this: JsbNode, dontSyncChildPrefab: boolean): void {
    const pending = [beginBatchNode(this)];
    while (pending.length) {
        const batch = pending[pending.length - 1];
        if (!(batch.next < batch.length)) {
            syncNodeValues(batch.node);
            pending.pop();
            continue;
        }
        const index = batch.next++;
        const child = batch.children[index];
        child._siblingIndex = index;
        const prepare = child._onBatchCreated;
        if (prepare === onBatchCreated) {
            pending.push(beginBatchNode(child));
        } else {
            Reflect.apply(prepare, child, [dontSyncChildPrefab]);
        }
    }
}

nodeProto._onBatchCreated = onBatchCreated;

nodeProto._onSceneUpdated = function (scene) {
    this._scene = scene;
};

nodeProto._onLocalPositionUpdated = function (x, y, z) {
    const lpos = this._lpos;
    lpos.x = x;
    lpos.y = y;
    lpos.z = z;
};

nodeProto._onLocalRotationUpdated = function (x, y, z, w) {
    const lrot = this._lrot;
    lrot.x = x;
    lrot.y = y;
    lrot.z = z;
    lrot.w = w;
};

nodeProto._onLocalScaleUpdated = function (x, y, z) {
    const lscale = this._lscale;
    lscale.x = x;
    lscale.y = y;
    lscale.z = z;
};

nodeProto._onLocalPositionRotationScaleUpdated = function (px, py, pz, rx, ry, rz, rw, sx, sy, sz) {
    const lpos = this._lpos;
    lpos.x = px;
    lpos.y = py;
    lpos.z = pz;

    const lrot = this._lrot;
    lrot.x = rx;
    lrot.y = ry;
    lrot.z = rz;
    lrot.w = rw;

    const lscale = this._lscale;
    lscale.x = sx;
    lscale.y = sy;
    lscale.z = sz;
};

nodeProto._instantiate = function (cloned: Node, isSyncedNode: boolean) {
    if (!cloned) {
        cloned = withoutRichTextSegments(this, () => cclegacy.instantiate._clone(this, this));
    }

    // TODO(PP_Pro): after we support editorOnly tag, we could remove this any type assertion.
    // Tracking issue: https://github.com/cocos/cocos-engine/issues/14613
    const newPrefabInfo = (cloned as any)._prefab;
    if (EDITOR && newPrefabInfo) {
        if (cloned === newPrefabInfo.root) {
            EditorExtends.PrefabUtils.addPrefabInstance?.(cloned);
            // newPrefabInfo.fileId = '';
        } else {
            // var PrefabUtils = Editor.require('scene://utils/prefab');
            // PrefabUtils.unlinkPrefab(cloned);
        }
    }

    // reset and init
    // NOTE: access protected property
    (cloned as any)._parent = null;
    cloned._onBatchCreated(isSyncedNode);

    // eslint-disable-next-line @typescript-eslint/no-unsafe-return
    return cloned;
};

nodeProto._getUITransformComp = function () {
    return this._uiProps.uiTransformComp;
};

nodeProto._onSiblingIndexChanged = function (index) {
    const siblings = this._parent._children;
    index = index !== -1 ? index : siblings.length - 1;
    const oldIndex = siblings.indexOf(this);
    if (index !== oldIndex) {
        siblings.splice(oldIndex, 1);
        if (index < siblings.length) {
            siblings.splice(index, 0, this);
        } else {
            siblings.push(this);
        }
        this._eventProcessor.onUpdatingSiblingIndex();
    }
};

nodeProto._setSkew = function (v: IVec2Like): void {
    this._sharedFloat32Arr[0] = v.x;
    this._sharedFloat32Arr[1] = v.y;
};

nodeProto._getSkewX = function () {
    return this._sharedFloat32Arr[0];
};

nodeProto._setSkewX = function (v: number) {
    this._sharedFloat32Arr[0] = v;
}

nodeProto._getSkewY = function () {
    return this._sharedFloat32Arr[1];
};

nodeProto._setSkewY = function (v: number) {
    this._sharedFloat32Arr[1] = v;
}

nodeProto._getLocalOpacity = function (): number {
    return this._sharedFloat32Arr[2];
};

nodeProto._setLocalOpacity = function (v: number): void {
    this._sharedFloat32Arr[2] = v;
}

nodeProto._getFinalOpacity = function (): number {
    return this._sharedFloat32Arr[3];
};

nodeProto._setFinalOpacity = function (v: number): void {
    this._sharedFloat32Arr[3] = v;
}

nodeProto._ctor = initializeNode;

nodePolyfill(Node);

//  handle meta data, it is generated automatically
patch_cc_Node({
    Node,
    Vec3,
    Quat,
    MobilityMode,
    Layers
});
