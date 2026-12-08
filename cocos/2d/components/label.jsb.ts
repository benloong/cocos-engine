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
import { Color, Vec2, ccenum, cclegacy } from '../../core';
import { nativeProperty, registerBoundComponent } from '../../scene-graph/native-component.jsb';
import { UITransform } from '../framework/ui-transform';
import { nativeColorProperty, uiRendererFields } from '../framework/ui-renderer.jsb';
import type { Font } from '../assets/font';
import { BitmapFont } from '../assets/bitmap-font';
import { CanvasPool } from '../utils/label-canvas-pool';
import type { Label as ScriptLabel } from './label';

declare const n2d: any;

export enum HorizontalTextAlignment { LEFT = 0, CENTER = 1, RIGHT = 2 }
export enum VerticalTextAlignment { TOP = 0, CENTER = 1, BOTTOM = 2 }
export enum Overflow { NONE = 0, CLAMP = 1, SHRINK = 2, RESIZE_HEIGHT = 3 }
export enum CacheMode { NONE = 0, BITMAP = 1, CHAR = 2 }

ccenum(HorizontalTextAlignment);
ccenum(VerticalTextAlignment);
ccenum(Overflow);
ccenum(CacheMode);

export type Label = ScriptLabel;
export const Label: typeof ScriptLabel = n2d.Label;
const proto = n2d.Label.prototype;
const editorFonts = new WeakMap<Label, Font>();
const fields = {
    _string: 'label',
    _fontSize: 40,
    _isBold: false,
    _isItalic: false,
    _isUnderline: false,
    _lineHeight: 40,
    _fontFamily: 'Arial',
    _overflow: Overflow.NONE,
    _enableWrapText: true,
    _horizontalAlign: HorizontalTextAlignment.CENTER,
    _verticalAlign: VerticalTextAlignment.CENTER,
    _spacingX: 0,
    _cacheMode: CacheMode.NONE,
    _isSystemFontUsed: true,
    _font: null,
    _enableOutline: false,
    _outlineColor: Color.BLACK.clone(),
    _outlineWidth: 2,
    _enableShadow: false,
    _shadowColor: Color.BLACK.clone(),
    _shadowBlur: 2,
    _shadowOffset: new Vec2(2, 2),
    _actualFontSize: 0,
    _underlineHeight: 2,
};

for (const suffix of [
    'FontSize', 'IsBold', 'IsItalic', 'IsUnderline', 'LineHeight', 'FontFamily', 'Overflow', 'EnableWrapText',
    'HorizontalAlign', 'VerticalAlign', 'SpacingX', 'CacheMode', 'EnableOutline', 'OutlineWidth', 'EnableShadow',
    'ShadowBlur', 'ActualFontSize', 'UnderlineHeight',
]) {
    const key = suffix[0].toLowerCase() + suffix.slice(1);
    Object.defineProperty(proto, key, nativeProperty(proto[`get${suffix}`], proto[`set${suffix}`]));
}
for (const suffix of ['OutlineColor', 'ShadowColor']) {
    const key = suffix[0].toLowerCase() + suffix.slice(1);
    Object.defineProperty(proto, key, nativeColorProperty(proto[`get${suffix}`], proto[`set${suffix}`]));
}
Object.defineProperties(proto, {
    string: nativeProperty(proto.getString, function (value: unknown) { this.setString(value?.toString() ?? ''); }),
    text: nativeProperty(proto.getString, function (value: unknown) { this.string = value; }),
    font: nativeProperty(proto.getFontAsset, function (value: Font | null) {
        if (EDITOR && value) editorFonts.set(this, value);
        this.fontAtlas = null;
        this.setFontAsset(value);
    }),
    useSystemFont: nativeProperty(proto.isUsingSystemFont, function (enabled: boolean) {
        const font = EDITOR && !enabled ? editorFonts.get(this) : null;
        if (font) this.font = font;
        else this.setUseSystemFont(enabled);
    }),
    shadowOffset: nativeProperty(function () {
        const owner = this;
        return Object.defineProperties(new Vec2(), {
            x: nativeProperty(() => owner.getShadowOffsetX(), (x: number) => owner.setShadowOffset(x, owner.getShadowOffsetY())),
            y: nativeProperty(() => owner.getShadowOffsetY(), (y: number) => owner.setShadowOffset(owner.getShadowOffsetX(), y)),
        });
    }, function (value: Vec2) {
        this.setShadowOffset(value.x, value.y);
    }),
    contentWidth: nativeProperty(proto.getTTFContentWidth, proto.setTTFContentWidth),
    ttfSpriteFrame: { get: proto.getTTFSpriteFrame },
    spriteFrame: { get () {
        const font = this.font;
        if (font instanceof BitmapFont) return font.spriteFrame;
        return this.cacheMode === CacheMode.CHAR ? this.getLetterTexture() : this.ttfSpriteFrame;
    } },
    assemblerData: { get: () => null },
    fontAtlas: { value: null, writable: true },
    _bmFontOriginalSize: { get () { return this.font instanceof BitmapFont ? this.font.fontSize : -1; } },
});

for (const field of Object.keys(fields)) {
    const property = field === '_isSystemFontUsed' ? 'useSystemFont' : field.slice(1);
    Object.defineProperty(proto, field, nativeProperty(function () { return this[property]; }, function (value) { this[property] = value; }));
}
proto.setEntityColor = function (color: Color): void { this.setEntityColorRGBA(color.r, color.g, color.b, color.a); };

Object.assign(Label, {
    HorizontalAlign: HorizontalTextAlignment,
    VerticalAlign: VerticalTextAlignment,
    Overflow,
    CacheMode,
    _canvasPool: CanvasPool.getInstance(),
    _requireComponent: UITransform,
});
registerBoundComponent('cc.Label', Label, { ...uiRendererFields, ...fields });
cclegacy.Label = Label;
