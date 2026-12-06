/*
 Copyright (c) 2020-2023 Xiamen Yaji Software Co., Ltd.

 https://www.cocos.com/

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

declare const nr: any;
declare const jsb: any;

import * as legacyPipeline from './define';
import { API, ClearFlagBit, Format, FormatFeatureBit, LoadOp, StoreOp, TextureType } from '../gfx/base/define';
import { PipelineEventType } from './pipeline-event';
import { Layers } from '../scene-graph/layers';
import { assert, warn } from '../core/platform/debug';
import { AABB, Sphere, intersect } from '../core/geometry';
import { Mat3, Vec3 } from '../core/math';

jsb._registerGeometry?.(Sphere, AABB, Vec3, intersect, Mat3);
const nativePipelineNamespace = jsb.Node._installNativeShell?.length === 5
    ? jsb.Node._installNativeShell(undefined, { renderPipelineNamespace: { source: legacyPipeline, events: PipelineEventType,
        types: { format: Format, features: FormatFeatureBit, api: API, layers: Layers, texture: TextureType, clear: ClearFlagBit, load: LoadOp, store: StoreOp }, camera: true, render: true, forward: true, geometry: true, assert, warn,
        support: { format: Format.R32F, target: FormatFeatureBit.RENDER_TARGET, sampled: FormatFeatureBit.SAMPLED_TEXTURE, webgl: API.WEBGL } } }) : undefined;
const pipeline: typeof legacyPipeline = nativePipelineNamespace?.pipeline || legacyPipeline;
import { 
    InstancedBuffer as NrInstancedBuffer,
    PipelineStateManager as NrPipelineStateManager,
} from './index';

export { pipeline };
export * from './pass-phase';
export * from './render-types';
export const InstancedBuffer: typeof NrInstancedBuffer = nr.InstancedBuffer;
export type InstancedBuffer = NrInstancedBuffer;
export const PipelineStateManager: typeof NrPipelineStateManager = nr.PipelineStateManager;
export type PipelineStateManager = NrPipelineStateManager;

export { PipelineEventType } from './pipeline-event';

let getOrCreatePipelineState = nr.PipelineStateManager.getOrCreatePipelineState;
nr.PipelineStateManager.getOrCreatePipelineState = function (device, pass, shader, renderPass, ia) {
    return getOrCreatePipelineState(pass, shader, renderPass, ia); //cjh TODO: remove hacking. c++ API doesn't access device argument.
};
