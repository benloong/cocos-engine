/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { NodeEventProcessor as SharedNodeEventProcessor } from './node-event-processor';
import type { Node } from './node';
import { NodeUIProperties } from './node-ui-properties';
import { Vec3, Quat } from '../core/math';
import { installNodeTransformViews } from './node-local-transform.jsb';
import { cclegacy } from '../core/global-exports';
import { nativeComponentAPI } from './component.jsb';
declare const jsb: any;

export function createLegacyNodeRuntime (nativeProcessor?: typeof SharedNodeEventProcessor): any {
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
}

if (!nativeProcessor && typeof jsb.Node._inputEnabled === 'function') {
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
    const Processor = nativeProcessor ?? NodeEventProcessor;
    this._eventProcessor = new Processor(this);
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
        processor: nativeProcessor ?? NodeEventProcessor, initializeRuntime: initializeNodeRuntimeViews, initializeMath: initializeNodeMathViews,
        installGetters (getters: any, runtimeFields: string[]) {
    for (const field of runtimeFields) {
        getters[field] = function () {
            if (this._isShellReleased?.() && ['_lpos', '_lrot', '_lscale'].includes(field)) {
                for (const name of ['_lpos', '_lrot', '_lscale']) Object.defineProperty(this, name, {
                    configurable: true, enumerable: true, writable: true, value: null,
                });
                initializeNodeMathViews.call(this);
                return this[field];
            }
            // Replace all lazy accessors before constructors can read another
            // view of this same node. C++ already owns hierarchy and lifetime.
            for (const name of runtimeFields) Object.defineProperty(this, name, {
                configurable: true, enumerable: true, writable: true, value: null,
            });
            initializeNodeRuntimeViews.call(this);
            return this[field];
        };
    }
        },
    };
}
