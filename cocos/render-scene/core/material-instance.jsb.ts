/*
 Copyright (c) 2021-2023 Xiamen Yaji Software Co., Ltd.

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
import { Material } from '../../asset/assets/material';
import { Renderer } from '../../misc/renderer';
import type { MaterialInstance as JsbMaterialInstance } from './material-instance';

declare const jsb: any;

export const MaterialInstance: typeof JsbMaterialInstance = jsb.MaterialInstance;
export type MaterialInstance = JsbMaterialInstance;

const materialInstanceProto: any = jsb.MaterialInstance.prototype;
const nativeParent = Object.getOwnPropertyDescriptor(jsb.Material.prototype, 'parent')!.get!;

export interface IMaterialInstanceInfo {
    parent: Material;
    owner?: Renderer;
    subModelIdx?: number;
}

Object.defineProperty(materialInstanceProto, 'parent', {
    configurable: true,
    enumerable: true,
    get () {
        return nativeParent.call(this);
    },
});

Object.defineProperty(materialInstanceProto, 'owner', {
    configurable: true,
    enumerable: true,
    get () {
        return this._owner;
    },
});

materialInstanceProto._ctor = function (info?: IMaterialInstanceInfo) {
    jsb.Material.prototype._ctor.apply(this, arguments);
    this._registerListeners();
    this._parent = info?.parent ?? nativeParent.call(this);
    this._owner = info?.owner || null;
    this._subModelIdx = info?.subModelIdx || 0;
    // CPP MaterialInstance invokes 'copy' method in constructor, 'copy' will invoke update method
    // which triggers passes being created, 'this._passes' property will lost data, so fetch the data here
    // by calling the method 'this.getPasses()'
    this._passes = this.getPasses();
};

// Match MaterialInstance::destroy: discard its passes without scheduling Asset destruction.
materialInstanceProto.destroy = function (): boolean {
    return this._destroy();
};

materialInstanceProto._onRebuildPSO = function () {
    if (this._owner) {
        this._owner._onRebuildPSO(this._subModelIdx, this);
    }
};

if (jsb.Node._installNativeShell?.length === 5) {
    jsb.Node._installNativeShell(undefined, { materialInstance: {
        prototype: materialInstanceProto, descriptors: Object.getOwnPropertyDescriptors(materialInstanceProto), parent: nativeParent, initialize: true, runtime: true,
        renderer: { prototype: Renderer.prototype, descriptors: Object.getOwnPropertyDescriptors(Renderer.prototype) },
    } });
}
