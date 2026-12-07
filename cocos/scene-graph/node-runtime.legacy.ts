/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { NodeEventProcessor as SharedNodeEventProcessor } from './node-event-processor';
import type { Node } from './node';
import { NodeUIProperties } from './node-ui-properties';
import { Vec3, Quat } from '../core/math';
import { installNodeTransformViews } from './node-local-transform.jsb';
import { cclegacy } from '../core/global-exports';
import { callNativeEvent, eventIdentity, invokeScriptEvent } from '../core/event/native-event-bridge.jsb';
import { CCObject, isValid } from '../core/data/object';
import { nativeComponentAPI } from './component.jsb';
declare const jsb: any;

export function createLegacyNodeRuntime (): any {
class NodeEventProcessor extends SharedNodeEventProcessor {
    constructor (node: Node) {
        super(node);
        jsb.Director?._bindPointerMouseState?.(this);
        jsb.Director?._bindPointerTouchState?.(this);
        if (typeof jsb.Node._inputEnabled !== 'function') return;
        // Compatibility view only. Native UITransform hit testing queries the
        // live native ancestor chain and never reads this script snapshot.
        let revision = -1;
        let masks: SharedNodeEventProcessor['maskList'] = null;
        Object.defineProperty(this, 'maskList', {
            configurable: true,
            enumerable: true,
            get () {
                const current = jsb.Node._inputOrderRevision();
                if (revision !== current) {
                    masks = jsb.Node._inputMasks(node);
                    revision = current;
                }
                return masks;
            },
            set (value) {
                masks = value;
                revision = jsb.Node._inputOrderRevision();
            },
        });
    }
    private nativeListeners (capture: boolean): any {
        const node = this.node;
        const api = jsb.Node;
        return {
            on: (type, callback, target, once = false) => {
                const callbackId = eventIdentity(callback);
                const targetId = eventIdentity(target);
                if (api._hasEvent(node, String(type), callbackId, targetId, capture)) return callback;
                (this as any)._tryEmittingAddEvent(type);
                const invoke = (...args: unknown[]): boolean => invokeScriptEvent(() => {
                    this.refreshPointerFlags();
                    if (!(target instanceof CCObject) || isValid(target, true)) callback.apply(target || undefined, args);
                });
                Object.assign(invoke, { invokeWithArguments: (args: unknown[]): boolean => invoke(...args) });
                api._onEvent(node, String(type), callbackId, targetId, invoke, capture, once, target);
                return callback;
            },
            off: (type, callback, target) => {
                api._offEvent(node, String(type), callback ? eventIdentity(callback) : 0, eventIdentity(target), capture);
                this.refreshPointerFlags();
            },
            hasEventListener: (type, callback, target) => api._hasEvent(node, String(type), callback ? eventIdentity(callback) : 0, eventIdentity(target), capture),
            removeAll: (type) => {
                if (typeof type === 'string' || typeof type === 'number') api._offEvent(node, String(type), 0, 0, capture);
                else if (type) api._removeEventTarget(node, eventIdentity(type), capture, type);
                this.refreshPointerFlags();
            },
            clear: () => {
                api._clearEvents(node, capture);
                this.refreshPointerFlags();
            },
        };
    }

    private refreshPointerFlags (): void {
        this.shouldHandleEventTouch = (this as any)._hasTouchListeners();
        this.shouldHandleEventMouse = (this as any)._hasMouseListeners();
    }

    public on (type, callback, target?, useCapture = false): any {
        const listeners = useCapture ? (this.capturingTarget ??= this.nativeListeners(true))
            : (this.bubblingTarget ??= this.nativeListeners(false));
        return listeners.on(type, callback, target);
    }

    public once (type, callback, target?, useCapture = false): any {
        const listeners = useCapture ? (this.capturingTarget ??= this.nativeListeners(true))
            : (this.bubblingTarget ??= this.nativeListeners(false));
        return listeners.on(type, callback, target, true);
    }

    public emit (type, arg0?: unknown, arg1?: unknown, arg2?: unknown, arg3?: unknown, arg4?: unknown): void {
        callNativeEvent(() => jsb.Node._emitEvent(this.node, String(type), [arg0, arg1, arg2, arg3, arg4]));
    }

    public dispatchEvent (event): void {
        callNativeEvent(() => jsb.Node._dispatchEvent(this.node, event));
    }

}

if (typeof jsb.Node._inputEnabled === 'function') {
    Object.defineProperty(NodeEventProcessor.prototype, 'isEnabled', {
        configurable: true,
        get () { return jsb.Node._inputEnabled(this.node); },
    });
    Object.assign(NodeEventProcessor.prototype, {
        setEnabled (enabled: boolean, recursive = false): void { jsb.Node._setInputEnabled(this.node, enabled, recursive); },
        // Native parent changes and hit tests already use the current chain.
        reattach (): void {},
    });
}

function initializeNodeMathViews (this: any): void {
    this._lpos = new Vec3();
    this._lrot = new Quat();
    this._lscale = new Vec3(1, 1, 1);
    if (typeof this._getLocalTransformBuffer === 'function') installNodeTransformViews(this);
}

function initializeNodeRuntimeViews (this: any): void {
    this._eventProcessor = new NodeEventProcessor(this);
    this._rememberShellProcessor?.(this._eventProcessor);
    this._uiProps = new NodeUIProperties(this);
    if (jsb.Node._createUIComponent) {
        Object.defineProperty(this._uiProps, 'uiTransformComp', { get: () => this.getComponent('cc.UITransform') });
        let renderer = null;
        Object.defineProperty(this._uiProps, 'uiComp', {
            get: () => this.getComponent('cc.UIRenderer') || renderer,
            set: (value) => { renderer = value; },
        });
    }
    initializeNodeMathViews.call(this);
    this._euler = new Vec3();

    const sharedArrayBuffer = this._initAndReturnSharedBuffer();
    // Uint32Array with 3 elements: eventMask, layer, dirtyFlags
    this._sharedUint32Arr = new Uint32Array(sharedArrayBuffer, 0, 3);
    // Int32Array with 1 element: siblingIndex
    this._sharedInt32Arr = new Int32Array(sharedArrayBuffer, 12, 1);
    // Uint8Array with 4 elements: (activeInHierarchy, active, static, localOpacityDirty) uses 1 bytes for booleans, skewType, 2 bytes padding
    this._sharedUint8Arr = new Uint8Array(sharedArrayBuffer, 16, 4);
    // Float32Array with 4 elements: skewX, skewY, localOpacity, finalOpacity
    this._sharedFloat32Arr = new Float32Array(sharedArrayBuffer, 20, 4);
    this._rememberShellViews?.();
}

    const nodeProto: any = {};
//
nodeProto._ctor = function (name?: string) {
    this.__nativeRefs = {};
    this._parentRef = null;
    this.__jsb_ref_id = undefined;
    this._iN$t = null;
    this.__editorExtras__ = { editorOnly: true };

    if (!nativeComponentAPI || cclegacy.game?._isCloning) this._components = [];
    initializeNodeRuntimeViews.call(this);

    // Native Node initializes its default layer. Preserve an existing layer
    // when a native-created child gets its JS wrapper for the first time.
    this._scene = this.getScene();
    this._prefab = null;
    // record scene's id when set this node as persist node
    this._originalSceneId = '';

    this._children = [];
    // this._isChildrenRedefined = false;

    this._registeredNodeEventTypeMask = 0;
};

    return {
        ctor: nodeProto._ctor,
        processor: NodeEventProcessor, initializeRuntime: initializeNodeRuntimeViews, initializeMath: initializeNodeMathViews,
    };
}
