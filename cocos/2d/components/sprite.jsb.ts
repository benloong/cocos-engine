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

import { EDITOR } from 'internal:constants';
import { Vec2, ccenum, cclegacy, warnID } from '../../core';
import { uiRendererFields } from '../framework/ui-renderer.jsb';
import { UITransform } from '../framework/ui-transform';
import { nativeProperty, registerBoundComponent } from '../../scene-graph/native-component.jsb';
import type { SpriteAtlas } from '../assets/sprite-atlas';
import type { SpriteFrame } from '../assets/sprite-frame';
import type { Sprite as TSSprite } from './sprite';

declare const n2d: any;

export enum SpriteType { SIMPLE = 0, SLICED = 1, TILED = 2, FILLED = 3 }
enum FillType { HORIZONTAL = 0, VERTICAL = 1, RADIAL = 2 }
enum SizeMode { CUSTOM = 0, TRIMMED = 1, RAW = 2 }
export enum SpriteEventType { SPRITE_FRAME_CHANGED = 'spriteframe-changed' }
ccenum(SpriteType);
ccenum(FillType);
ccenum(SizeMode);

export type Sprite = TSSprite;
export const Sprite: typeof TSSprite = n2d.Sprite;
const proto = n2d.Sprite.prototype;
const fillCenters = new WeakMap<Sprite, Vec2>();
const atlas = Object.getOwnPropertyDescriptor(proto, 'spriteAtlas')!;

Object.defineProperties(proto, {
    spriteFrame: nativeProperty(function () { return this.getFrame(); }, function (value: SpriteFrame | null) {
        if (this.getFrame() === value) return;
        this.setFrame(value);
        if (EDITOR) this.node?.emit(SpriteEventType.SPRITE_FRAME_CHANGED, this);
    }),
    fillStart: nativeProperty(function () { return this.getFillStart(); }, function (value: number) { this.setFillStart(value); }),
    fillRange: nativeProperty(function () { return this.getFillRange(); }, function (value: number) { this.setFillRange(value); }),
    sizeMode: nativeProperty(function () { return this.getSizeMode(); }, function (value: number) { this.setSizeMode(value); }),
    fillCenter: nativeProperty(function () { return fillCenters.get(this); }, function (value: Vec2) { this.setFillCenter(value.x, value.y); }),
    _atlas: atlas,
});
for (const [key, property] of Object.entries({
    _spriteFrame: 'spriteFrame', _type: 'type', _fillType: 'fillType', _sizeMode: 'sizeMode',
    _fillCenter: 'fillCenter', _fillStart: 'fillStart', _fillRange: 'fillRange',
    _isTrimmedMode: 'trim', _useGrayscale: 'grayscale',
})) {
    Object.defineProperty(proto, key, nativeProperty(function () { return this[property]; }, function (value) { this[property] = value; }));
}
proto.changeSpriteFrameFromAtlas = function (name: string): void {
    const atlas = this.spriteAtlas as SpriteAtlas | null;
    if (!atlas) { warnID(2600); return; }
    const frame = atlas.getSpriteFrame(name);
    if (frame) this.spriteFrame = frame;
};
proto.changeMaterialForDefine = proto.refreshMaterial;
proto._setMask = function (mask: { setType (type: number): void } | null): void { mask?.setType(3); };
Object.assign(Sprite, { Type: SpriteType, FillType, SizeMode, EventType: SpriteEventType, _requireComponent: UITransform });
registerBoundComponent('cc.Sprite', Sprite, {
    ...uiRendererFields,
    _spriteFrame: null, _type: 0, _fillType: 0, _sizeMode: 1, _fillCenter: new Vec2(),
    _fillStart: 0, _fillRange: 0, _isTrimmedMode: true, _useGrayscale: false, _atlas: null,
}, (instance) => {
    const center = new Vec2();
    Object.defineProperties(center, {
        x: nativeProperty(() => instance.getFillCenterX(), (x: number) => instance.setFillCenter(x, instance.getFillCenterY())),
        y: nativeProperty(() => instance.getFillCenterY(), (y: number) => instance.setFillCenter(instance.getFillCenterX(), y)),
    });
    fillCenters.set(instance, center);
});
cclegacy.Sprite = Sprite;
