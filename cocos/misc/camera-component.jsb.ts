/*
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
*/
import { Color } from '../core/math/color';
import { Rect } from '../core/math/rect';
import { Color as DefaultColor } from '../core/math/color.jsb';
import { Rect as DefaultRect } from '../core/math/rect.jsb';
import { ValueType } from '../core/value-types/value-type';
import { registerUIComponent } from '../2d/framework/native-ui-component.jsb';
import { Vec3 } from '../core/math/vec3';
import * as geometry from '../core/geometry';
import { ShapeType } from '../core/geometry/enums';
import { cclegacy } from '../core/global-exports';

declare const jsb: any;

// Reuse the declared class's field metadata, enums and public coordinate conversions.
export function bindCamera (declaration: any): any {
    const binding = jsb.CameraComponent;
    for (const name of ['ProjectionType', 'FOVAxis', 'ClearFlag', 'Aperture', 'Shutter', 'ISO', 'TARGET_TEXTURE_CHANGE']) {
        binding[name] = declaration[name];
    }
    const fields = ['projection', 'priority', 'visibility', 'fovAxis', 'fov', 'orthoHeight', 'near', 'far', 'clearFlags',
        'clearDepth', 'clearStencil', 'aperture', 'shutter', 'iso', 'screenScale', 'cameraType', 'trackingType', 'inEditorMode'];
    const type = registerUIComponent('Camera', declaration, (self) => {
        self._lastColor = self._native.getColor();
        self._colorValue = Color.fromUint32(new Color(), self._lastColor);
        const rect = self._native.getViewport();
        self._rectValue = new Rect(rect.x, rect.y, rect.width, rect.height);
        self._lastViewport = self._rectValue.clone();
        self._signedVisibility = true;
        self._postProcess = null;
        self._usePostProcess = false;
    }, fields, { binding, methods: ['screenPointToRay', 'screenToWorld', 'worldToScreen', 'convertToUINode', 'postProcess', 'usePostProcess'],
        valueTypes: { color: Color, rect: Rect, base: ValueType, colorDescriptors: Object.getOwnPropertyDescriptors(Color.prototype),
            colorStatics: Object.getOwnPropertyDescriptors(Color), rectDescriptors: Object.getOwnPropertyDescriptors(Rect.prototype) },
        defaults: [['_color', 'construct', DefaultColor, ['#333333']], ['_rect', 'construct', DefaultRect, [0, 0, 1, 1]]],
    });
    const proto = type.prototype;
    const mask = Object.getOwnPropertyDescriptor(proto, 'visibility')!;
    // JS layer helpers return signed bit masks. Preserve the caller's numeric
    // representation while the rendering backend consumes the same 32 bits.
    const visibility = {
        configurable: true, enumerable: true,
        get () { const bits = mask.get!.call(this); return this._signedVisibility ? bits | 0 : bits; },
        set (value: number) { this._signedVisibility = value < 0; mask.set!.call(this, value >>> 0); },
    };
    const properties = {
        visibility,
        _visibility: visibility,
        camera: { get () { return this._native.getCamera(); } },
        _camera: { get () { return this.camera; } },
        _depth: Object.getOwnPropertyDescriptor(proto, 'clearDepth')!,
        _stencil: Object.getOwnPropertyDescriptor(proto, 'clearStencil')!,
        _color: {
            get () {
                const bits = this._native?.getColor();
                if (bits !== undefined && bits !== this._lastColor) {
                    this._lastColor = bits;
                    Color.fromUint32(this._colorValue, bits);
                }
                return this._colorValue;
            },
            set (value) {
                this._colorValue.set(value);
                this._lastColor = Color.toUint32(value);
                this._native.setColor(this._lastColor);
            },
        },
        clearColor: { get () { return this._color; }, set (value) { this._color = value; } },
        _rect: {
            get () {
                const r = this._native?.getViewport();
                if (r && !this._lastViewport.equals(r)) {
                    this._lastViewport.set(r);
                    this._rectValue.set(r);
                }
                return this._rectValue;
            },
            set (value) {
                this._rectValue = value;
                this._lastViewport.set(value);
                this._native.setViewport(value);
            },
        },
        rect: { get () { return this._rect; }, set (value) { this._rect = value; } },
        _targetTexture: {
            get () { return this._native?.getTargetTexture() || null; },
            set (value) { this._native.setTargetTexture(value); },
        },
        targetTexture: {
            get () { return this._targetTexture; },
            set (value) { this._targetTexture = value; },
        },
    };
    const nativeProperties = jsb.Node._installNativeShell?.length === 5
        ? jsb.Node._installNativeShell(undefined, { cameraViews: { properties, mask, color: Color } }) : undefined;
    Object.defineProperties(proto, nativeProperties || properties);
    proto._createCamera = function () { this._native.createCamera(); };
    proto._onTargetTextureChanged = function () { this.node?.emit(declaration.TARGET_TEXTURE_CHANGE, this); };
    proto._restoreNativeProperties = function () {
        // Deserialization fills existing Color and Rect instances in place before mounting.
        this._native.setColor(Color.toUint32(this._colorValue));
        this._native.setViewport(this._rectValue);
    };
    proto._onCameraCreated = function () {
        // The post-process pipeline still stores its script object on the render camera wrapper.
        this._renderCamera = this.camera;
        this._renderCamera.postProcess = this._postProcess;
        this._renderCamera.usePostProcess = this._usePostProcess;
    };
    if (jsb.Node._installNativeShell?.length === 5) {
        jsb.Node._installNativeShell(undefined, { cameraMethods: {
            prototype: proto, descriptors: Object.getOwnPropertyDescriptors(proto), declaration, color: Color,
            vector: Vec3, geometry, rayType: ShapeType.SHAPE_RAY, legacy: cclegacy,
            rayDescriptors: Object.getOwnPropertyDescriptors(geometry.Ray), rayPrototypeDescriptors: Object.getOwnPropertyDescriptors(geometry.Ray.prototype),
        } });
    }
    return type;
}
