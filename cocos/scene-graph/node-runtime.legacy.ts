/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { NodeEventProcessor } from './node-event-processor';
import { NodeUIProperties } from './node-ui-properties';
import { Vec3, Quat } from '../core/math';

export function initializeNode (this: any): void {
    this.__nativeRefs = {};
    this._parentRef = null;
    this.__jsb_ref_id = undefined;
    this._iN$t = null;
    this.__editorExtras__ = { editorOnly: true };

    this._components = [];
    this._eventProcessor = new NodeEventProcessor(this);
    this._uiProps = new NodeUIProperties(this);
    this._lpos = new Vec3();
    this._lrot = new Quat();
    this._lscale = new Vec3(1, 1, 1);
    this._euler = new Vec3();

    const sharedArrayBuffer = this._initAndReturnSharedBuffer();
    // Uint32Array with 3 elements: eventMask, layer, dirtyFlags
    this._sharedUint32Arr = new Uint32Array(sharedArrayBuffer, 0, 3);
    // Int32Array with 1 element: siblingIndex
    this._sharedInt32Arr = new Int32Array(sharedArrayBuffer, 12, 1);
    // Uint8Array with 4 elements: flags, skewType and padding
    this._sharedUint8Arr = new Uint8Array(sharedArrayBuffer, 16, 4);
    // Float32Array with 4 elements: skewX, skewY, localOpacity, finalOpacity
    this._sharedFloat32Arr = new Float32Array(sharedArrayBuffer, 20, 4);

    this._scene = this.getScene();
    this._prefab = null;
    // Record the original Scene ID when this Node becomes persistent.
    this._originalSceneId = '';
    this._children = [];
    this._registeredNodeEventTypeMask = 0;
}
