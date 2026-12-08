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

import { ALIPAY, XIAOMI, JSB, TEST, EDITOR, NODEJS } from 'internal:constants';
import { Format, FormatFeatureBit, deviceManager } from '../../gfx';
import { PixelFormat } from './asset-enum';
import { sys, macro, warnID, cclegacy } from '../../core';
import { patch_cc_ImageAsset } from '../../native-binding/decorators';
import './asset';
import type { ImageAsset as JsbImageAsset } from './image-asset';

declare const jsb: any;

export type ImageAsset = JsbImageAsset;
export const ImageAsset: typeof JsbImageAsset = jsb.ImageAsset;
const jsbWindow = jsb.window;

export interface IMemoryImageSource {
    _data: ArrayBufferView | null;
    _compressed: boolean;
    width: number;
    height: number;
    format: number;
    mipmapLevelDataSize?: number[];
}

export type ImageSource = HTMLCanvasElement | HTMLImageElement | IMemoryImageSource | ImageBitmap;

const extnames = ['.png', '.jpg', '.jpeg', '.bmp', '.webp', '.pvr', '.pkm', '.astc'];

function isImageBitmap (imageSource: any): boolean {
    return !!(sys.hasFeature(sys.Feature.IMAGE_BITMAP) && imageSource instanceof ImageBitmap);
}

function isNativeImage (imageSource: ImageSource): imageSource is (HTMLImageElement | HTMLCanvasElement | ImageBitmap) {
    if (ALIPAY || XIAOMI) {
        // We're unable to grab the constructors of Alipay native image or canvas object.
        return !('_data' in imageSource);
    }
    if (JSB && (imageSource as IMemoryImageSource)._compressed === true) {
        return false;
    }

    return imageSource instanceof jsbWindow.HTMLImageElement || imageSource instanceof jsbWindow.HTMLCanvasElement || isImageBitmap(imageSource);
}

// TODO: we mark imageAssetProto as type of any, because here we have many dynamic injected property @dumganhar
const imageAssetProto: any = ImageAsset.prototype;
const nativeImageClass = jsb.ImageAsset;
const parseNativeCompressedTextures = nativeImageClass.parseCompressedTextures;
const getNativePixelData = Object.getOwnPropertyDescriptor(imageAssetProto, 'data')!.get!;
const getNativeWidth = Object.getOwnPropertyDescriptor(imageAssetProto, 'width')!.get!;
const getNativeHeight = Object.getOwnPropertyDescriptor(imageAssetProto, 'height')!.get!;
const getNativeFormat = Object.getOwnPropertyDescriptor(imageAssetProto, 'format')!.get!;
const resetNativeImage = imageAssetProto.reset;
const initNativeDefault = imageAssetProto.initDefault;
const pendingFormats = new WeakMap<ImageAsset, PixelFormat>();

nativeImageClass.parseCompressedTextures = function (file: ArrayBuffer | ArrayBufferView, type: number): IMemoryImageSource {
    const image = parseNativeCompressedTextures.call(this, file, type);
    if (!image) throw new Error('Invalid compressed texture data');
    return image;
};

imageAssetProto._ctor = function (nativeAsset?: ImageSource) {
    jsb.Asset.prototype._ctor.apply(this, arguments);
    this._width = 0;
    this._height = 0;
    this._nativeData = {
        _data: null,
        width: 0,
        height: 0,
        format: 0,
        _compressed: false,
        mipmapLevelDataSize:[],
    };

    if (nativeAsset !== undefined) {
        this.reset(nativeAsset);
    }
};

Object.defineProperty(imageAssetProto, '_nativeAsset', {
    configurable: true,
    enumerable: true,
    get () {
        return this._nativeData;
    },
    set (value: ImageSource) {
        if (!(value instanceof jsbWindow.HTMLElement) && !isImageBitmap(value)) {
            (value as IMemoryImageSource).format = (value as IMemoryImageSource).format || this.format;
        }
        this.reset(value);
    },
});

Object.defineProperty(imageAssetProto, 'data', {
    configurable: true,
    enumerable: true,
    get () {
        if (this._nativeData && isNativeImage(this._nativeData)) {
            return this._nativeData;
        }

        return this._nativeData?._data ?? getNativePixelData.call(this);
    },
});

imageAssetProto._setRawAsset = function (filename: string, inLibrary = true) {
    if (inLibrary !== false) {
        this._native = filename || '';
    } else {
        this._native = `/${filename}`;  // simply use '/' to tag location where is not in the library
    }
};

// TODO: Property 'format' does not exist on type 'HTMLCanvasElement'.
// imageAssetProto.reset = function (data: ImageSource) {
imageAssetProto.reset = function (data: any) {
    this._nativeData = data;

    syncImageAssetToNative(this);
};

imageAssetProto.initDefault = function (...args: unknown[]): void {
    initNativeDefault.apply(this, args);
    pendingFormats.delete(this);
    this._nativeData = {
        _data: getNativePixelData.call(this),
        width: getNativeWidth.call(this),
        height: getNativeHeight.call(this),
        format: getNativeFormat.call(this),
        _compressed: this.isCompressed,
    };
};

const superDestroy = jsb.Asset.prototype.destroy;
imageAssetProto.destroy = function () {
    if(this.data && this.data instanceof jsbWindow.HTMLImageElement) {
        this.data.src = '';
        this._setRawAsset('');
        this.data.destroy();
    } else if (isImageBitmap(this.data)) {
        this.data.close && this.data.close();
    }
    return superDestroy.call(this);
};

Object.defineProperty(imageAssetProto, 'width', {
    configurable: true,
    enumerable: true,
    get () {
        return this._nativeData?.width || this._width || getNativeWidth.call(this);
    }
});

Object.defineProperty(imageAssetProto, 'height', {
    configurable: true,
    enumerable: true,
    get () {
        return this._nativeData?.height || this._height || getNativeHeight.call(this);
    }
});

Object.defineProperty(imageAssetProto, 'format', {
    configurable: true,
    enumerable: true,
    get () {
        return pendingFormats.get(this) ?? getNativeFormat.call(this);
    },
});

/** @engineInternal */
export function syncImageAssetToNative (asset: ImageAsset): void {
    const image = asset as any;
    const data = image._nativeData;
    if (!data) return;
    image._width = data.width;
    image._height = data.height;
    const isImage = data instanceof jsbWindow.HTMLImageElement;
    const pixels = data instanceof jsbWindow.HTMLCanvasElement ? data._data?.data : data._data;
    if (!pixels) return;
    const mipmaps = isImage ? data._mipmapLevelDataSize : data.mipmapLevelDataSize;
    const fixedFormat = pendingFormats.get(asset);
    const format = fixedFormat ?? data.format ?? asset.format;
    if (resetNativeImage.call(asset, pixels, data.width, data.height, format, asset.nativeUrl, mipmaps ?? [], fixedFormat !== undefined)) {
        pendingFormats.delete(asset);
    }
}

imageAssetProto._serialize = function () {
    if (EDITOR || NODEJS || TEST) {
        let targetExtensions;
        if (this._native) {
            targetExtensions = [this._native];
        }

        if (!targetExtensions) {
            return '';
        }

        const extensionIndices: string[] = [];
        for (const targetExtension of targetExtensions) {
            const extensionFormat = targetExtension.split('@');
            const i = extnames.indexOf(extensionFormat[0]);
            let exportedExtensionID = i < 0 ? targetExtension : `${i}`;
            if (extensionFormat[1]) {
                exportedExtensionID += `@${extensionFormat[1]}`;
            }
            extensionIndices.push(exportedExtensionID);
        }
        return { fmt: extensionIndices.join('_'), w: this.width, h: this.height };
    }
}

imageAssetProto._deserialize = function (data: any) {
    let fmtStr = '';
    if (typeof data === 'string') {
        fmtStr = data;
    } else {
        this._width = data.w;
        this._height = data.h;
        fmtStr = data.fmt;
    }
    const device = deviceManager.gfxDevice;
    const extensionIDs = fmtStr.split('_');

    let preferedExtensionIndex = Number.MAX_VALUE;
    // let format = this._format;
    let format = this.format;
    let ext = '';
    const SupportTextureFormats = macro.SUPPORT_TEXTURE_FORMATS as string[];
    for (const extensionID of extensionIDs) {
        const extFormat = extensionID.split('@');

        const i = parseInt(extFormat[0], undefined);
        // const tmpExt = ImageAsset.extnames[i] || extFormat[0];
        const tmpExt = extnames[i] || extFormat[0];

        const index = SupportTextureFormats.indexOf(tmpExt);
        if (index !== -1 && index < preferedExtensionIndex) {
            // const fmt = extFormat[1] ? parseInt(extFormat[1]) : this._format;
            const fmt = extFormat[1] ? parseInt(extFormat[1]) : this.format;

            // check whether or not support compressed texture
            if (tmpExt === '.astc' && (!device || !(device.getFormatFeatures(Format.ASTC_RGBA_4X4) & FormatFeatureBit.SAMPLED_TEXTURE))) {
                continue;
            } else if (tmpExt === '.pvr' && (!device || !(device.getFormatFeatures(Format.PVRTC_RGBA4) & FormatFeatureBit.SAMPLED_TEXTURE))) {
                continue;
            } else if ((fmt === PixelFormat.RGB_ETC1 || fmt === PixelFormat.RGBA_ETC1)
                && (!device || !(device.getFormatFeatures(Format.ETC_RGB8) & FormatFeatureBit.SAMPLED_TEXTURE))) {
                continue;
            } else if ((fmt === PixelFormat.RGB_ETC2 || fmt === PixelFormat.RGBA_ETC2)
                && (!device || !(device.getFormatFeatures(Format.ETC2_RGB8) & FormatFeatureBit.SAMPLED_TEXTURE))) {
                continue;
            } else if (tmpExt === '.webp' && !sys.hasFeature(sys.Feature.WEBP)) {
                continue;
            }
            preferedExtensionIndex = index;
            ext = tmpExt;
            format = fmt;
        }
    }

    if (ext) {
        this._setRawAsset(ext);
        pendingFormats.set(this, format);
    } else {
        warnID(3121);
    }
};

cclegacy.ImageAsset = jsb.ImageAsset;

// handle meta data, it is generated automatically
patch_cc_ImageAsset({ImageAsset});
