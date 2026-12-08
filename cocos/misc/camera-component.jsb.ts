/*
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
*/
import { Color, Rect, Vec3, Enum, cclegacy, geometry } from '../core';
import { ClearFlagBit } from '../gfx';
import { CAMERA_DEFAULT_MASK } from '../rendering/define';
import {
    Camera as RenderCamera, CameraAperture, CameraFOVAxis, CameraISO, CameraProjection,
    CameraShutter, CameraType, SkyBoxFlagValue, TrackingType,
} from '../render-scene/scene/camera';
import { nativeColorProperty } from '../2d/framework/ui-renderer.jsb';
import { nativeProperty, registerBoundComponent } from '../scene-graph/native-component.jsb';
import type { RenderTexture } from '../asset/assets/render-texture';
import type { UITransform } from '../2d/framework/ui-transform';
import type { Node } from '../scene-graph/node';
import type { View } from '../ui/view';
import type { Camera as ScriptCamera } from './camera-component';

declare const n2d: any;

export const ClearFlag = Enum({
    SKYBOX: SkyBoxFlagValue.VALUE | ClearFlagBit.DEPTH_STENCIL,
    SOLID_COLOR: ClearFlagBit.ALL,
    DEPTH_ONLY: ClearFlagBit.DEPTH_STENCIL,
    DONT_CLEAR: ClearFlagBit.NONE,
});
export enum CameraEvent {
    TARGET_TEXTURE_CHANGE = 'tex-change',
}

export type Camera = ScriptCamera;
export const Camera: typeof ScriptCamera = n2d.CameraComponent;
const proto = n2d.CameraComponent.prototype;
const fields = {
    _projection: CameraProjection.PERSPECTIVE,
    _priority: 0,
    _fov: 45,
    _fovAxis: CameraFOVAxis.VERTICAL,
    _orthoHeight: 10,
    _near: 1,
    _far: 1000,
    _color: new Color('#333333'),
    _depth: 1,
    _stencil: 0,
    _clearFlags: ClearFlag.SOLID_COLOR,
    _rect: new Rect(0, 0, 1, 1),
    _aperture: CameraAperture.F16_0,
    _shutter: CameraShutter.D125,
    _iso: CameraISO.ISO100,
    _screenScale: 1,
    _visibility: CAMERA_DEFAULT_MASK,
    _targetTexture: null,
    _postProcess: null,
    _usePostProcess: false,
    _cameraType: CameraType.DEFAULT,
    _trackingType: TrackingType.NO_TRACKING,
};

for (const suffix of [
    'Projection', 'Priority', 'Fov', 'FovAxis', 'OrthoHeight', 'Near', 'Far', 'ClearDepth', 'ClearStencil',
    'ClearFlags', 'Aperture', 'Shutter', 'Iso', 'ScreenScale', 'InEditorMode', 'CameraType', 'TrackingType',
]) {
    const key = suffix[0].toLowerCase() + suffix.slice(1);
    Object.defineProperty(proto, key, nativeProperty(proto[`get${suffix}`], proto[`set${suffix}`]));
}

Object.defineProperties(proto, {
    camera: { get: proto.getCamera },
    visibility: nativeProperty(function () {
        const bits = this.getVisibility();
        return this._signedVisibility ? bits | 0 : bits;
    }, function (value: number) {
        this._signedVisibility = value < 0;
        this.setVisibility(value >>> 0);
    }),
    clearColor: nativeColorProperty(function () {
        return Color.fromUint32(new Color(), this.getColor());
    }, function (color) { this.setColor(Color.toUint32(color)); }),
    rect: nativeProperty(function () {
        const owner = this;
        const rect = new Rect();
        for (const key of ['x', 'y', 'width', 'height'] as const) {
            Object.defineProperty(rect, key, nativeProperty(
                () => owner.getViewport()[key],
                (value: number) => {
                    const current = owner.getViewport();
                    current[key] = value;
                    owner.setViewport(current);
                },
            ));
        }
        return rect;
    }, function ({ x, y, width, height }: Rect) { this.setViewport({ x, y, width, height }); }),
    targetTexture: nativeProperty(proto.getTargetTexture, function (value: RenderTexture | null) {
        if (this.getTargetTexture() === value) return;
        this.setTargetTexture(value);
        this.getNode()?.emit(CameraEvent.TARGET_TEXTURE_CHANGE, this);
    }),
    _targetTexture: nativeProperty(proto.getTargetTexture, proto.setTargetTexture),
    postProcess: nativeProperty(function () { return this._postProcess; }, function (value) { this._postProcess = value; }),
    usePostProcess: nativeProperty(function () { return this._usePostProcess; }, function (value: boolean) { this._usePostProcess = value; }),
});

const aliases = { _color: 'clearColor', _depth: 'clearDepth', _stencil: 'clearStencil' } as Record<string, string>;
for (const field of Object.keys(fields)) {
    if (field === '_postProcess' || field === '_usePostProcess' || field === '_targetTexture') continue;
    const property = aliases[field] ?? field.slice(1);
    Object.defineProperty(proto, field, nativeProperty(function () { return this[property]; }, function (value) { this[property] = value; }));
}

proto.screenPointToRay = function (x: number, y: number, out = geometry.Ray.create()): geometry.Ray {
    this.camera?.screenPointToRay(out, x, y);
    return out;
};
proto.worldToScreen = function (position: Readonly<Vec3>, out = new Vec3()): Vec3 {
    this.camera?.worldToScreen(out, position);
    return out;
};
proto.screenToWorld = function (position: Vec3, out = this.node?.getWorldPosition() ?? new Vec3()): Vec3 {
    this.camera?.screenToWorld(out, position);
    return out;
};
const screenPosition = new Vec3();
proto.convertToUINode = function (position: Readonly<Vec3>, node: Node, out = new Vec3()): Vec3 {
    const camera = this.camera;
    if (!camera) return out;
    camera.worldToScreen(screenPosition, position);
    const view = cclegacy.view as View;
    const size = view.getVisibleSize();
    screenPosition.x = (screenPosition.x - camera.width * 0.5) / view.getScaleX() + size.width * 0.5;
    screenPosition.y = (screenPosition.y - camera.height * 0.5) / view.getScaleY() + size.height * 0.5;
    const transform = node.getComponent('cc.UITransform') as UITransform | null;
    transform?.convertToNodeSpaceAR(screenPosition, out);
    return out;
};

Object.assign(Camera, {
    ProjectionType: Enum(CameraProjection), FOVAxis: Enum(CameraFOVAxis), ClearFlag,
    Aperture: Enum(CameraAperture), Shutter: Enum(CameraShutter), ISO: Enum(CameraISO),
    TARGET_TEXTURE_CHANGE: CameraEvent.TARGET_TEXTURE_CHANGE,
});
registerBoundComponent('cc.Camera', Camera, fields, (instance) => {
    instance._signedVisibility = CAMERA_DEFAULT_MASK < 0;
    instance._usePostProcess = false;
    instance._postProcess = null;
});
cclegacy.Camera = Camera;

// Script render pipelines read these settings from the render camera. Resolve
// component-owned cameras by identity and preserve overrides on standalone ones.
for (const key of ['postProcess', 'usePostProcess'] as const) {
    const overrides = new WeakMap<RenderCamera, unknown>();
    Object.defineProperty(RenderCamera.prototype, key, nativeProperty(function () {
        if (overrides.has(this)) return overrides.get(this);
        return this.node?.getComponents(Camera).find((component: Camera) => component.camera === this)?.[key];
    }, function (value) { overrides.set(this, value); }));
}
