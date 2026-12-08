/*
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.

 http://www.cocos.com

 Permission is hereby granted, free of charge, to any person obtaining a copy
 of this software and associated documentation files (the "Software"), to deal
 in the Software without restriction, including without limitation the rights
 to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 copies of the Software, and to permit persons to whom the Software is
 furnished to do so, subject to the following conditions:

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

import { Vec2, ccenum, cclegacy } from '../../core';
import { nativeProperty, registerBoundComponent } from '../../scene-graph/native-component.jsb';
import { UITransform } from '../framework/ui-transform';
import { uiRendererFields } from '../framework/ui-renderer.jsb';
import './graphics.jsb';
import './sprite';
import type { Mask as ScriptMask } from './mask';

declare const n2d: any;

export enum MaskType {
    GRAPHICS_RECT = 0,
    GRAPHICS_ELLIPSE = 1,
    GRAPHICS_STENCIL = 2,
    SPRITE_STENCIL = 3,
}

ccenum(MaskType);

export type Mask = ScriptMask;
export const Mask: typeof ScriptMask = n2d.Mask;
const proto = n2d.Mask.prototype;
const fields = {
    _type: MaskType.GRAPHICS_RECT,
    _inverted: false,
    _segments: 64,
    _radius: 0,
    _alphaThreshold: 0.1,
    _spriteFrame: null,
};

Object.defineProperties(proto, {
    type: nativeProperty(proto.getType, proto.setType),
    inverted: nativeProperty(proto.getInverted, proto.setInverted),
    segments: nativeProperty(proto.getSegments, proto.setSegments),
    radius: nativeProperty(proto.getRadius, proto.setRadius),
    alphaThreshold: nativeProperty(proto.getAlphaThreshold, proto.setAlphaThreshold),
    spriteFrame: nativeProperty(proto.getStencilFrame, proto.setStencilFrame),
    subComp: { get: proto.getSubComponent, configurable: true },
    graphics: { get: proto.getSubComponent, configurable: true },
});
for (const field of Object.keys(fields)) {
    const property = field.slice(1);
    Object.defineProperty(proto, field, nativeProperty(function () { return this[property]; }, function (value) { this[property] = value; }));
}
proto.isHit = function (point: Vec2): boolean { return this.isHitWorldPointXY(point.x, point.y); };

Object.assign(Mask, { Type: MaskType, _requireComponent: UITransform });
registerBoundComponent('cc.Mask', Mask, { ...uiRendererFields, ...fields });
cclegacy.Mask = Mask;
