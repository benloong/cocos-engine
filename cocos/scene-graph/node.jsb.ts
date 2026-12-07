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

import { EDITOR, EDITOR_NOT_IN_PREVIEW, SUPPORT_JIT, DEBUG } from 'internal:constants';
import { cclegacy, VERSION } from '../core/global-exports';
import debugInfos from '../../DebugInfos';
import { errorID, getError, warnID } from '../core/platform/debug';
import { Component, nativeComponentAPI, nativeDestruction, clearRestoredNode, retainDetachedNode, assertScriptComponentBase } from './component.jsb';
import { componentMatchIntrinsics, directUIComponentName, isUnsupportedNativeComponent, registerNativeDeclaration } from '../core/utils/component-class.jsb';
import { bindCamera } from '../misc/camera-component.jsb';
import { bindCanvas } from '../2d/framework/canvas.jsb';
import { bindWidget } from '../ui/widget.jsb';
import { bindButton } from '../ui/button.jsb';
import { bindToggle } from '../ui/toggle.jsb';
import { bindToggleContainer } from '../ui/toggle-container.jsb';
import { bindUIRenderer, excludedNativeRendererDeclaration } from '../2d/framework/ui-renderer.jsb';
import { NodeEventType } from './node-event';
import { createLegacyNodeRuntime } from './node-runtime.legacy';
import { ValueType } from '../core/value-types/value-type';
import { installLegacyNativeNodeEvents } from './node-events.legacy';
import { CCObject, CCObjectFlags } from '../core/data/object';
import { NodeUIProperties } from './node-ui-properties';
import { MobilityMode, NodeSpace, TransformBit } from './node-enum';
import { IVec2Like, Mat4, Quat, Size, Vec2, Vec3 } from '../core/math';
import { Layers } from './layers';
import { editorExtrasTag, SerializationContext, SerializationOutput, serializeTag } from '../core/data';
import { _tempFloatArray, fillMat4WithTempFloatArray } from './utils.jsb';
import { getClassByName, isChildClassOf, _nameToClass } from '../core/utils/js-typed';
import { syncNodeValues } from "../core/utils/jsb-utils";
import { nodePolyfill } from './node-dev';
import * as js from '../core/utils/js';
import { CCClass } from '../core/data/class';
import { patch_cc_Node } from '../native-binding/decorators';
import type { Node as JsbNode } from './node';
import { DispatcherEventType, NodeEventProcessor as SharedNodeEventProcessor } from './node-event-processor';
import type { EventTouch, Touch } from '../input/types';
import { EventMouse } from '../input/types/event/event-mouse';
import { invokeScriptEvent } from '../core/event/native-event-bridge.jsb';
import { installNativeHoverHandlers } from './node-hover.jsb';

const reserveContentsForAllSyncablePrefabTag = Symbol('ReserveContentsForAllSyncablePrefab');

declare const jsb: any;
declare const EditorExtends: any;
declare const n2d: any;

export const Node: typeof JsbNode = jsb.Node;
export type Node = JsbNode;
cclegacy.Node = Node;

const tempVec3 = new Vec3();
const touchEndScreenPoint = new Vec2();

interface TouchEndProcessor {
    readonly node: Node;
    _dispatchingTouch: Touch | null;
}

function handleNativeTouchEnd (this: TouchEndProcessor, event: EventTouch): void {
    const node = this.node;
    const uiTransform = node?._getUITransformComp();
    if (!uiTransform) return;

    event.getLocation(touchEndScreenPoint);
    const worldPoint = Vec2.set(new Vec2(), Number.NaN, Number.NaN);
    const transform = uiTransform as typeof uiTransform & {
        hitTest (point: Vec2, windowId: number, hitPoint: Vec2): boolean;
    };
    const hit = transform.hitTest(touchEndScreenPoint, event.windowId, worldPoint);
    const previousWorldPoint = event._hitTestWorldPoint;
    event._hitTestWorldPoint = hit && Number.isFinite(worldPoint.x) && Number.isFinite(worldPoint.y) ? worldPoint : null;
    event.type = hit ? NodeEventType.TOUCH_END : NodeEventType.TOUCH_CANCEL;
    event.bubbles = true;
    try {
        node.dispatchEvent(event);
    } finally {
        event._hitTestWorldPoint = previousWorldPoint;
        this._dispatchingTouch = null;
    }
}

const runtimeSetup = jsb.Node._installNativeShell;
const nativeNodeRuntime = runtimeSetup?.length === 3 || runtimeSetup?.length === 4 || runtimeSetup?.length === 5;
const nodeRuntime = nativeNodeRuntime ? runtimeSetup(undefined, { runtime: {
    processor: SharedNodeEventProcessor, ui: NodeUIProperties, vec3: Vec3, quat: Quat, valueType: ValueType, legacy: cclegacy,
} }) : createLegacyNodeRuntime();
const NodeEventProcessor = nodeRuntime.processor;

// SharedNodeEventProcessor dispatches to this private hook on the instance.
Object.assign(NodeEventProcessor.prototype, { _handleTouchEnd: handleNativeTouchEnd });
if (typeof jsb.Node.prototype._destroyShellProcessor === 'function') {
    if (!nativeNodeRuntime) Object.assign(NodeEventProcessor.prototype, { destroy (): void { (this.node as any)._destroyShellProcessor(); } });
    installNativeHoverHandlers(NodeEventProcessor.prototype);
}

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
export const TRANSFORM_ON = 1 << 0;
const ACTIVE_ON = 1 << 1;
if (jsb.Node._createUIComponent) {
    jsb.CameraComponent = n2d.CameraComponent;
    registerNativeDeclaration('cc.Camera', bindCamera);
    registerNativeDeclaration('cc.Canvas', bindCanvas);
    if (typeof jsb.Director?._installNativeWidgets === 'function') registerNativeDeclaration('cc.Widget', bindWidget);
    if (typeof jsb.Director?._installNativeWidgets === 'function' && n2d.Button && n2d.Toggle && n2d.ToggleContainer) {
        registerNativeDeclaration('cc.Button', bindButton);
        registerNativeDeclaration('cc.Toggle', bindToggle);
        registerNativeDeclaration('cc.ToggleContainer', bindToggleContainer);
    }
    if (typeof jsb.Director?._installNativeUIQueue === 'function') {
        registerNativeDeclaration('cc.UIRenderer', bindUIRenderer);
        for (const name of ['cc.UIStaticBatch', 'cc.UIMeshRenderer', 'cc.SpriteRenderer', 'cc.ModelRenderer']) {
            registerNativeDeclaration(name, excludedNativeRendererDeclaration(name));
        }
    }
}

const Destroying = CCObjectFlags.Destroying;

// TODO: `_setTempFloatArray` is only implemented on Native platforms. @dumganhar
// issue: https://github.com/cocos/cocos-engine/issues/14644
(Node as any)._setTempFloatArray(_tempFloatArray.buffer);

function rejectComponentInstance (): never {
    throw new TypeError('Component constructor returned a different type');
}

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
    if (nativeComponentAPI) {
        assertScriptComponentBase(constructor);
        if (isUnsupportedNativeComponent(constructor)) {
            throw new TypeError('User-defined or unsupported components cannot be attached on this native runtime');
        }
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

    const directUI = directUIComponentName(constructor);
    let component: Component;
    if (directUI) component = jsb.Node._createUIComponent(directUI);
    else component = new constructor();
    if (nativeComponentAPI) {
        if (!(component instanceof constructor)) rejectComponentInstance();
        commitComponents(this);
        mountComponent(this, component);
        if (directUI === 'Canvas') (component as any)._native.ensureRenderRoot();
    } else {
        component.node = this;
        this._components.push(component);
    }
    if (EDITOR && EditorExtends.Node && EditorExtends.Component) {
        const node = EditorExtends.Node.getNode(this._id);
        if (node) {
            EditorExtends.Component.add(component._id, component);
        }
    }
    this.emit(NodeEventType.COMPONENT_ADDED, component);
    if (this._activeInHierarchy) {
        cclegacy.director._nodeActivator.activateComp(component);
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
const nativeNodeEvents = runtimeSetup?.length === 2 || nativeNodeRuntime;
if (nativeNodeEvents) jsb.Node._installNativeShell(undefined, { prototype: nodeProto });
else installLegacyNativeNodeEvents(nodeProto);

nodeProto.pauseSystemEvents = function pauseSystemEvents(recursive: boolean): void {
    this._eventProcessor.setEnabled(false, recursive);
};

nodeProto.resumeSystemEvents = function resumeSystemEvents(recursive: boolean): void {
    this._eventProcessor.setEnabled(true, recursive);
};

function nodeStateMap<T> (slot: number): { get (node: Node): T | undefined; set (node: Node, value: T): void; delete (node: Node): void } {
    if (typeof jsb.Node.prototype._shellState !== 'function') return new WeakMap<Node, T>();
    return {
        get (node) { return (node as any)._shellState(slot); },
        set (node, value) { (node as any)._shellState(slot, value); },
        delete (node) { (node as any)._shellState(slot, undefined); },
    };
}
const pendingComponents = nodeStateMap<Component[]>(0);
type ComponentSnapshot = Component[] & { version: number };
const componentSnapshots = nodeStateMap<ComponentSnapshot>(1);
const publicComponentViews = new WeakMap<ComponentSnapshot, readonly Component[]>();
let restoringNodes: Map<Node, Component[]> | undefined;
const serializationState: { node: Node | undefined } = { node: undefined };

const legacyObjectDestroy = CCObject.prototype.destroy;
const nativePreDestroy = nativeDestruction && n2d.Component?.prototype._onPreDestroy;

if (nativeDestruction) {
    const dispatch = (receiver, event: string, owner): void => {
        switch (event) {
        case 'immediate':
            if (!(receiver._objFlags & CCObjectFlags.Destroyed)) receiver._destroyImmediate();
            break;
        case 'node':
            try { receiver.emit(NodeEventType.NODE_DESTROYED, receiver); }
            finally { receiver._eventProcessor.destroy(); }
            break;
        case 'releaseNode':
            pendingComponents.delete(receiver);
            componentSnapshots.delete(receiver);
            receiver.destruct?.();
            receiver._destruct();
            break;
        case 'timers': receiver.unscheduleAllCallbacks(); break;
        case 'preDestroy': receiver._onPreDestroy(); break;
        case 'destruct':
            if (owner) retainDetachedNode(receiver, owner);
            receiver._destruct();
            break;
        case 'removed':
        case 'release':
            if (owner) {
                componentSnapshots.delete(owner);
                retainDetachedNode(receiver, owner);
                if (!(owner._objFlags & Destroying)) owner.emit(NodeEventType.COMPONENT_REMOVED, receiver);
            }
            if (event === 'release') {
                receiver._destruct();
            }
            break;
        }
    };
    if (nativePreDestroy) jsb.Node._installDestruction(dispatch, true);
    else jsb.Node._installDestruction(dispatch);
    nodeProto.destroy = function () { return this._destroyNode(false); };
    nodeProto._destroyImmediate = function () { this._destroyNode(true); };
    CCObject._deferredDestroy = () => { jsb.Node._requestDestruction(); };
    CCObject.prototype.destroy = function () {
        if (this._objFlags & (CCObjectFlags.Destroyed | CCObjectFlags.ToDestroy)) return false;
        this._objFlags |= CCObjectFlags.ToDestroy;
        jsb.Node._requestDestruction(this, false);
        (this as any)._destroy();
        return true;
    };
    Component.prototype.destroy = function () { return jsb.Node._requestDestruction(this, false); };
    Component.prototype._destroyImmediate = function () { jsb.Node._requestDestruction(this, true); };
    Component.prototype._onPreDestroy = nativePreDestroy || function () {};
}

function readComponents (node): ComponentSnapshot {
    const cached = componentSnapshots.get(node);
    const fresh = node._readComponents(cached?.version);
    if (!fresh) return cached!;
    componentSnapshots.set(node, fresh);
    return fresh;
}

const lifecycleHooks = ['__preload', 'onLoad', 'onEnable', 'start', 'update', 'lateUpdate', 'onDisable', 'onDestroy'] as const;

function mountComponent (node, component: Component): void {
    assertScriptComponentBase(component.constructor);
    let hooks = 0;
    const type = component.constructor;
    if (type === n2d.Sprite || type === n2d.Label || type === n2d.Graphics || type === n2d.RichText || type === jsb.CameraComponent
        || (type === n2d.UIRenderer && directUIComponentName(type))) {
        type.prototype._restoreNativeProperties.call(component);
    } else if (!directUIComponentName(component.constructor)) {
        for (let i = 0; i < lifecycleHooks.length; ++i) {
            if (typeof component[lifecycleHooks[i]] === 'function') hooks |= 1 << i;
        }
    }
    if (!node._mountComponent(component, hooks)) throw new Error('Cannot mount component on ' + node.name);
    clearRestoredNode(component);
}

function commitComponents (node): void {
    const staged = pendingComponents.get(node);
    if (!staged) return;
    const previous: Component[] = node._readComponents();
    const unique = new Set(staged);
    if (unique.size !== staged.length || staged.some(comp => !(comp instanceof Component) || (comp.node && comp.node !== node))) {
        pendingComponents.delete(node);
        throw new Error('Invalid restored components on ' + node.name);
    }
    pendingComponents.delete(node);
    // Keep the common prefix. Prefab overrides can remove, insert or reorder entries.
    let prefix = 0;
    while (prefix < previous.length && previous[prefix] === staged[prefix]) ++prefix;
    for (const component of previous.slice(prefix)) node._unmountComponent(component);
    let i = prefix;
    try {
        for (; i < staged.length; ++i) mountComponent(node, staged[i]);
        for (const component of staged) {
            if (component.constructor === n2d.Canvas) (component as any)._native.ensureRenderRoot();
        }
    } catch (error) {
        while (i > prefix) node._unmountComponent(staged[--i]);
        // Existing receivers have already been initialized. Reattach them with
        // their captured hooks without running user getters a second time.
        for (const component of previous.slice(prefix)) node._mountComponent(component, -1);
        throw error;
    }
}

if (nativeComponentAPI) {
    // Each deserialize call owns its scope, including reentrant asset loads.
    NodeCls._withComponentRestore = function (restore) {
        const outer = restoringNodes;
        const scope = new Map<Node, Component[]>();
        const wasCloning = cclegacy.game._isCloning;
        restoringNodes = scope;
        try {
            const result = restore();
            for (const node of scope.keys()) commitComponents(node);
            return result;
        } catch (error) {
            for (const [node, previous] of scope) {
                pendingComponents.delete(node);
                const binding = node as any;
                const current: Component[] = binding._readComponents();
                if (current.length === previous.length && current.every((component, i) => component === previous[i])) continue;
                for (const component of current) binding._unmountComponent(component);
                for (const component of previous) binding._mountComponent(component, -1);
            }
            throw error;
        } finally {
            restoringNodes = outer;
            cclegacy.game._isCloning = wasCloning;
        }
    };
    Object.defineProperty(nodeProto, '_components', {
        configurable: true,
        get () {
            const staged = pendingComponents.get(this);
            if (staged && (restoringNodes?.has(this) || cclegacy.game?._isCloning)) return staged;
            commitComponents(this);
            const components = readComponents(this);
            if (this === serializationState.node || cclegacy.game?._isCloning) {
                return components.filter(c => c.constructor !== n2d.RenderRoot2D || !(c as any)._native.isCanvasDependency());
            }
            return components;
        },
        set (components: Component[]) {
            pendingComponents.set(this, components);
            if (restoringNodes && !restoringNodes.has(this)) restoringNodes.set(this, this._readComponents());
        },
    });
    if (typeof nodeProto._destructShell !== 'function') {
        const destruct = nodeProto._destruct;
        nodeProto._destruct = function (): void {
            destruct.call(this);
            // The live list is inherited. After default field cleanup the wrapper
            // exposes the same own null field as a destroyed Web Node.
            if (!Object.prototype.hasOwnProperty.call(this, '_components')) {
                Reflect.defineProperty(this, '_components', { value: null, writable: true, configurable: true, enumerable: true });
            }
        };
    }
}

nodeProto.getWritableComponents = function () {
    if (!nativeComponentAPI) return this._components;
    const staged = pendingComponents.get(this);
    if (staged) return staged;
    // The Prefab override and activator callers use push/splice. Commit their
    // edits synchronously so a native query in the same call sees the new list.
    const node = this;
    const view: Component[] = this._readComponents();
    for (const method of ['push', 'splice'] as const) {
        Object.defineProperty(view, method, { value (...args) {
            const next: Component[] = node._readComponents();
            const result = Reflect.apply(Array.prototype[method], next, args);
            pendingComponents.set(node, next);
            commitComponents(node);
            Array.prototype.splice.call(view, 0, view.length, ...next);
            return result;
        } });
    }
    return view;
};

nodeProto._setActiveInHierarchy = function (this: JsbNode, v: boolean) { return this._activeInHierarchy = v; };

nodeProto._removeComponent = function (component: Component) {
    if (!component) {
        errorID(3814);
        return;
    }

    if (!(this._objFlags & Destroying)) {
        const i = this._components.indexOf(component);
        if (i !== -1) {
            if (nativeComponentAPI) this._unmountComponent(component);
            else this._components.splice(i, 1);
            if (EDITOR && EditorExtends.Component) {
                EditorExtends.Component.remove(component._id);
            }
            this.emit(NodeEventType.COMPONENT_REMOVED, component);
        } else if (component.node !== this) {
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

if (!nativeDestruction) nodeProto._onDestroyComponents = function () {
    // Destroy node event processor
    this._eventProcessor.destroy();
    const comps = this._components;
    for (let i = 0; i < comps.length; ++i) {
        // destroy immediate so its _onPreDestroy can be called
        // TO DO
        comps[i]._destroyImmediate();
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
if (!nativeDestruction) nodeProto._onPreDestroy = function _onPreDestroy() {
    // Native clears the owning list during base teardown. Keep the receivers and
    // their node visible until the existing JS destruction callbacks finish.
    const mounted = nativeComponentAPI ? this._components : null;
    if (mounted) {
        for (const component of mounted) {
            component.node = this;
            this._unmountComponent(component);
        }
    }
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
    const comps = mounted || this._components;
    for (let i = 0; i < comps.length; ++i) {
        // destroy immediate so its _onPreDestroy can be called
        // TO DO
        comps[i]._destroyImmediate();
    }

    if (mounted) {
        for (const component of mounted) clearRestoredNode(component);
    }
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
    if (!jsb.Node._nativeActivationSignals && (this._eventMask & ACTIVE_ON)) {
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

const generatedFirstComponent = NodeCls._findComponent;
NodeCls._findComponent = function (node, constructor) {
    const cls = constructor;
    const comps = node._components;
    if (cls._sealed) {
        for (let i = 0; i < comps.length; ++i) {
            const comp: Component = comps[i];
            if (comp.constructor === constructor) {
                return comp;
            }
        }
    } else {
        for (let i = 0; i < comps.length; ++i) {
            const comp: Component = comps[i];
            if (comp instanceof constructor) {
                return comp;
            }
        }
    }
    return null;
};

const generatedFindComponents = NodeCls._findComponents;
const hasGeneratedFindComponents = typeof generatedFindComponents === 'function';
// Keep Symbol keys and arbitrary script values inside the VM. The generated
// binding owns the traversal. These intrinsics also work with user proxies.
const queryIntrinsics = {
    ...componentMatchIntrinsics, box: Object, rejectComponentInstance,
    sprite: n2d.Sprite, describe: Object.getOwnPropertyDescriptor,
    hasOwn: Function.prototype.call.bind(Object.prototype.hasOwnProperty),
    inside: (view, index) => index < view.length,
    exactPrimitive: (slot, type) => slot[0].constructor === type,
    otherMatcher: (method, type, slot) => {
        if (method[0] != null) return !!Reflect.apply(method[0], type, slot);
        if (typeof type !== 'function') throw new TypeError('Component constructor must be callable');
        return Function.prototype[Symbol.hasInstance].call(type, slot[0]);
    },
};
function bindListQuery (
    generated: (intrinsics: object, input: unknown, type: unknown, output: Component[]) => void, intrinsics: object,
): (input: unknown, type: unknown, output: Component[]) => void {
    const query = generated.bind(null, intrinsics);
    Object.defineProperties(query, { name: { value: '' }, length: { value: 3 } });
    return query;
}
const findComponentSlot = typeof generatedFirstComponent === 'function' ? generatedFirstComponent.bind(null, queryIntrinsics)
    : hasGeneratedFindComponents && generatedFindComponents.bind(null, { ...queryIntrinsics, first: true });
if (findComponentSlot) {
    NodeCls._findComponent = function (node, type) {
        const slot = findComponentSlot(node, type);
        return slot === null ? null : slot[0];
    };
}
NodeCls._findComponents = hasGeneratedFindComponents ? bindListQuery(generatedFindComponents, queryIntrinsics) : function (node, constructor, components) {
    const cls = constructor;
    const comps = node._components;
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

const generatedChildQuery = NodeCls._findChildComponents;
const generatedFirstChild = NodeCls._findChildComponent;
const childQueryIntrinsics = {
    ...queryIntrinsics, owner: NodeCls, boolean: Boolean,
    childSlot: (args) => [args[0]._children],
    hasChildren: (slot) => slot[0].length > 0,
};
const findChildSlot = typeof generatedFirstChild === 'function' ? generatedFirstChild.bind(null, childQueryIntrinsics)
    : typeof generatedChildQuery === 'function' && generatedChildQuery.bind(null, { ...childQueryIntrinsics, first: true });
NodeCls._findChildComponent = findChildSlot ? function (children, type) {
    const slot = findChildSlot(children, type);
    return slot === null ? null : slot[0];
} : function (children, constructor) {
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

NodeCls._findChildComponents = findChildSlot ? bindListQuery(generatedChildQuery, childQueryIntrinsics) : function (children, constructor, components) {
    for (let i = 0; i < children.length; ++i) {
        const node = children[i];
        NodeCls._findComponents(node, constructor, components);

        if (node._children.length > 0) {
            NodeCls._findChildComponents(node._children, constructor, components);
        }
    }
};

// apply receives the actual receiver even when the public method is borrowed.
// The generated handler returns the same array passed to the static helpers.
const generatedListAPI = typeof generatedFirstChild === 'function' && hasGeneratedFindComponents;
let publicComponentSlot;
let publicChildSlot;
if (generatedListAPI) {
    const listQuery = { ...childQueryIntrinsics, registry: _nameToClass, descriptor: Object.getOwnPropertyDescriptor, define: Object.defineProperty };
    nodeProto.getComponents = new Proxy(nodeProto.getComponents, { apply: generatedFindComponents.bind(null, listQuery, false) });
    nodeProto.getComponentsInChildren = new Proxy(nodeProto.getComponentsInChildren, { apply: generatedFindComponents.bind(null, listQuery, true) });
    if (typeof generatedFirstComponent === 'function') {
        publicComponentSlot = new Proxy(nodeProto.getComponent, { apply: generatedFirstComponent.bind(null, listQuery, false) });
        publicChildSlot = new Proxy(nodeProto.getComponentInChildren, { apply: generatedFirstComponent.bind(null, listQuery, true) });
        const unpack = (query) => function (type) {
            const slot = Reflect.apply(query, this, [type]);
            return slot === null ? null : slot[0];
        };
        nodeProto.getComponent = unpack(publicComponentSlot);
        nodeProto.getComponentInChildren = unpack(publicChildSlot);
    }
}

// Installed once per VM when the player recognizes the four-argument SWIG
// overload. Both steps invoke a [function, receiver, arguments] record. The
// second call returns slot[0] directly to script, including opaque values.
function installFirstQueries (): boolean {
    if (!publicComponentSlot || !publicChildSlot || !findComponentSlot || !findChildSlot) return false;
    const invokeRecord = Reflect.apply.bind(undefined, Reflect.apply, undefined);
    const steps = Object.defineProperties(Reflect.get.bind(undefined), {
        length: { value: 2 }, 0: { value: 0 }, 1: { value: 1 },
    });
    const handler = Object.defineProperty(invokeRecord.bind(undefined), 'apply', {
        value: new Proxy(steps, { apply: Function.prototype.call.bind(Array.prototype.reduce) }),
    });
    const operations = { apply: Reflect.apply, get: Reflect.get, descriptor: Object.getOwnPropertyDescriptor,
        define: Object.defineProperty, box: Object, miss: [Reflect.get, undefined, [[null], '0']] };
    const install = (owner, key, query, arity, expected): void => {
        const descriptor = Object.getOwnPropertyDescriptor(owner, key);
        if (!descriptor?.configurable || descriptor.value !== expected) return;
        const prepare = generatedFirstComponent.bind(undefined, { ...operations, query, arity });
        // The component-only player's static finder has no [[Construct]].
        const target = !nativeNodeEvents && key === '_findComponent'
            ? Object.defineProperty(Reflect.get.bind(undefined), 'name', { value: '' }) : expected;
        const apply = new Proxy(prepare, handler);
        Object.defineProperty(owner, key, { ...descriptor, value: new Proxy(target, { apply }) });
    };
    install(nodeProto, 'getComponent', publicComponentSlot, 1, firstQueries.getComponent);
    install(nodeProto, 'getComponentInChildren', publicChildSlot, 1, firstQueries.getComponentInChildren);
    install(NodeCls, '_findComponent', findComponentSlot, 2, firstQueries.find);
    install(NodeCls, '_findChildComponent', findChildSlot, 2, firstQueries.findChild);
    return true;
}
const firstQueries = { getComponent: nodeProto.getComponent, getComponentInChildren: nodeProto.getComponentInChildren,
    find: NodeCls._findComponent, findChild: NodeCls._findChildComponent };
if (!nativeNodeEvents && runtimeSetup?.length === 0) {
    runtimeSetup(undefined, { legacyNodeQueries: {
        type: NodeCls, descriptors: Object.getOwnPropertyDescriptors(NodeCls), nativeComponentAPI, findComponentSlot, installFirstQueries,
    } });
}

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
        const snapshot = this._components;
        if (!nativeComponentAPI || snapshot === null) return snapshot;
        let view = publicComponentViews.get(snapshot);
        if (!view) {
            view = Object.freeze(snapshot.slice()) as readonly Component[];
            publicComponentViews.set(snapshot, view);
        }
        return view;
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

function writeNodeProperties (node: Node, output: SerializationOutput): void {
    const previous = serializationState.node;
    serializationState.node = node;
    try { output.writeThis(); } finally { serializationState.node = previous; }
}

nodeProto[serializeTag] = function (serializationOutput: SerializationOutput, context: SerializationContext) {
    if (!EDITOR) return writeNodeProperties(this, serializationOutput);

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
        writeNodeProperties(this, serializationOutput);
    }
};

nodeProto._onActiveNode = function (shouldActiveNow: boolean) {
    if (jsb.Node._componentActivation) this.emit(NodeEventType.ACTIVE_IN_HIERARCHY_CHANGED, this);
    else cclegacy.director._nodeActivator.activateNode(this, shouldActiveNow);
};

function beginBatchNode (node: any): { node: any; children: any[]; length: number; next: number } {
    if (nativeComponentAPI) commitComponents(node);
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
        cloned = cclegacy.instantiate._clone(this, this);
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

nodeProto._ctor = nodeRuntime.ctor;

nodePolyfill(Node);

//  handle meta data, it is generated automatically
patch_cc_Node({
    Node,
    Vec3,
    Quat,
    MobilityMode,
    Layers
});

if (typeof jsb.Node._installNativeShell === 'function' && typeof nodeProto._getChildrenView === 'function') {
    if (typeof nodeProto._destructShell === 'function') nodeProto._destruct = function (): void { this._destructShell(); };
    Object.defineProperty(nodeProto, '_children', {
        configurable: true, enumerable: true,
        get () { return this._getChildrenView(); },
        set (value) { this._setChildrenView(value); },
    });
    const runtimeFields = ['_eventProcessor', '_uiProps', '_lpos', '_lrot', '_lscale', '_euler',
        '_sharedUint32Arr', '_sharedInt32Arr', '_sharedUint8Arr', '_sharedFloat32Arr'];
    const getters: any = {
        orderMethod: SharedNodeEventProcessor.prototype.onUpdatingSiblingIndex,
        orderCallback: (processor) => invokeScriptEvent(() => processor.onUpdatingSiblingIndex()),
        failureCallback: (error) => invokeScriptEvent(() => { throw error; }),
        nativeDestructMethod: nodeProto.destruct,
        fieldDestructMethod: nodeProto._destruct,
        processorDestructMethod: NodeEventProcessor.prototype.destroy,
        legacyProcessorDestruct: SharedNodeEventProcessor.prototype.destroy,
        hookCallback: (receiver, hook, argument) => invokeScriptEvent(() => { if (argument) hook(receiver); else hook.call(receiver); }),
    };
    if (nativeNodeRuntime) Object.assign(getters, nodeRuntime.getters);
    else nodeRuntime.installGetters(getters, runtimeFields);
    if (nativeNodeEvents) {
        const BuiltinTypeError = TypeError;
        const native = jsb.Node._installNativeShell(getters, {
            cloneDefaults: { node: Node, math: [Vec2, Vec3, Quat, Size] },
            mask: Object.getOwnPropertyDescriptor(nodeProto, '_eventMask'),
            nodeCtor: Object.getOwnPropertyDescriptor(nodeProto, '_ctor'),
            children: Object.getOwnPropertyDescriptor(nodeProto, '_children'),
            nodeViews: { type: Node, descriptors: Object.getOwnPropertyDescriptors(nodeProto), nativeDestruction,
                findComponentSlot, findChildSlot, generatedListAPI, publicComponentSlot, publicChildSlot, installFirstQueries,
                runtimeViews: true,
                componentsView: { cache: publicComponentViews, native: nativeComponentAPI },
                worldPosition: { vector: Vec3, buffer: _tempFloatArray },
                restore: { component: Component, namespace: n2d, binding: jsb, legacy: cclegacy,
                    read: readComponents, mount: mountComponent, commit: commitComponents, direct: directUIComponentName, assert: assertScriptComponentBase,
                    editor: EDITOR, editorAPI: EDITOR ? EditorExtends : undefined },
                addition: { components: nativeComponentAPI, component: Component, queryIntrinsics, editor: EDITOR, editorNotInPreview: EDITOR_NOT_IN_PREVIEW,
                    editorAPI: EDITOR ? EditorExtends : undefined, debug: DEBUG, debugInfos: DEBUG ? debugInfos : undefined,
                    version: VERSION, errorID, format: js.formatStr },
                batch: typeof jsb.Director?.prototype?._commitPreparedScene === 'function' ? undefined
                    : { components: nativeComponentAPI, commit: commitComponents, sync: syncNodeValues, active: ACTIVE_ON, trs: TRANSFORMBIT_TRS, events: NodeEventType },
                staticDescriptors: Object.getOwnPropertyDescriptors(NodeCls), classRegistry: _nameToClass, serialization: serializationState },
            ui: { prototype: NodeUIProperties.prototype, descriptors: Object.getOwnPropertyDescriptors(NodeUIProperties.prototype), warnID },
            componentCleanup: { prototype: Component.prototype, descriptors: Object.getOwnPropertyDescriptors(Component.prototype), nativePreDestroy,
                operations: { ...componentMatchIntrinsics, int32: Int32Array.of.bind(Int32Array),
                    invalidMethod: () => { throw new BuiltinTypeError('Node runtime method is not callable'); } } },
            fieldCleanup: { prototype: Component.prototype, descriptor: Object.getOwnPropertyDescriptor(CCObject.prototype, '_destruct'),
                classes: CCClass, classTest: CCClass._isCCClass, inheritance: CCClass.getInheritanceChain,
                attrs: cclegacy.Class.Attr, getAttrs: cclegacy.Class.Attr.getClassAttrs, helpers: js, value: js.value, jit: SUPPORT_JIT },
        });
        if (native?.restore) {
            readComponents = native.restore.read;
            mountComponent = native.restore.mount;
            commitComponents = native.restore.commit;
        }
    } else jsb.Node._installNativeShell(getters);
}

if (typeof jsb.Director?._installNodePointerMethods === 'function') {
    const proto = NodeEventProcessor.prototype as any;
    jsb.Director._installNodePointerMethods({
        ui: nodeProto._getUITransformComp, dispatch: nodeProto.dispatchEvent,
        mouse: proto._handleEventMouse, down: proto._handleMouseDown, up: proto._handleMouseUp,
        move: proto._handleMouseMove, wheel: proto._handleMouseWheel,
        enter: proto._handleMouseEnter, leave: proto._handleMouseLeave,
        location: EventMouse.prototype.getLocation,
        mousePrototype: EventMouse.prototype,
        touch: proto._handleEventTouch, tstart: proto._handleTouchStart, tmove: proto._handleTouchMove,
        tend: proto._handleTouchEnd, tcancel: proto._handleTouchCancel,
    });
}

if (nativeDestruction && jsb.Node._installNativeShell?.length === 5) {
    jsb.Node._installNativeShell(undefined, { objectDestruction: {
        prototype: CCObject.prototype, descriptors: Object.getOwnPropertyDescriptors(CCObject.prototype), legacy: legacyObjectDestroy, warn: warnID,
        commit: { editor: EDITOR_NOT_IN_PREVIEW, error: errorID },
    } });
}

// Native math identities; value operations and buffer access stay in C++.
if (jsb.Node._installNativeShell?.length === 5 && jsb.Vec2 && jsb.Vec3 && jsb.Vec4 && jsb.Quat && jsb.Mat3 && jsb.Mat4) {
    jsb.Node._installNativeShell(undefined, { mathViews: {
        vec2: Vec2.prototype, vec2Descriptors: Object.getOwnPropertyDescriptors(Vec2.prototype),
        setValues: [Vec3, Quat, Size],
        types: [
            { prototype: jsb.Vec2.prototype, descriptors: Object.getOwnPropertyDescriptors(jsb.Vec2.prototype), fields: ['x', 'y'] },
            { prototype: jsb.Vec3.prototype, descriptors: Object.getOwnPropertyDescriptors(jsb.Vec3.prototype), fields: ['x', 'y', 'z'] },
            { prototype: jsb.Vec4.prototype, descriptors: Object.getOwnPropertyDescriptors(jsb.Vec4.prototype), fields: ['x', 'y', 'z', 'w'] },
            { prototype: jsb.Quat.prototype, descriptors: Object.getOwnPropertyDescriptors(jsb.Quat.prototype), fields: ['x', 'y', 'z', 'w'] },
            { prototype: jsb.Mat3.prototype, descriptors: Object.getOwnPropertyDescriptors(jsb.Mat3.prototype), fields: ['m00', 'm01', 'm02', 'm03', 'm04', 'm05', 'm06', 'm07', 'm08'] },
            { prototype: jsb.Mat4.prototype, descriptors: Object.getOwnPropertyDescriptors(jsb.Mat4.prototype), fields: ['m00', 'm01', 'm02', 'm03', 'm04', 'm05', 'm06', 'm07', 'm08', 'm09', 'm10', 'm11', 'm12', 'm13', 'm14', 'm15'] },
        ],
    } });
}
