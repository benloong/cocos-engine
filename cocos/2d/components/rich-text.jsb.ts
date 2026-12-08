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
import { Color, cclegacy } from '../../core';
import { nativeProperty, registerBoundComponent } from '../../scene-graph/native-component.jsb';
import { withoutRichTextSegments } from '../../scene-graph/node.jsb';
import { Prefab } from '../../scene-graph/prefab';
import type { TTFFont } from '../assets/ttf-font';
import { nativeColorProperty, uiRendererFields } from '../framework/ui-renderer.jsb';
import { UITransform } from '../framework/ui-transform';
import { CacheMode, HorizontalTextAlignment, VerticalTextAlignment } from './label';
import './sprite';
import type { RichText as ScriptRichText } from './rich-text';

declare const n2d: any;

export type RichText = ScriptRichText;
export const RichText: typeof ScriptRichText = n2d.RichText;
const proto = n2d.RichText.prototype;
const fields = {
    _lineHeight: 40,
    _string: '<color=#00ff00>Rich</color><color=#0fffff>Text</color>',
    _horizontalAlign: HorizontalTextAlignment.LEFT,
    _verticalAlign: VerticalTextAlignment.TOP,
    _fontSize: 40,
    _fontColor: Color.WHITE.clone(),
    _maxWidth: 0,
    _fontFamily: 'Arial',
    _font: null,
    _isSystemFontUsed: true,
    _userDefinedFont: null,
    _cacheMode: CacheMode.NONE,
    _imageAtlas: null,
    _handleTouchEvent: true,
};

for (const suffix of [
    'String', 'HorizontalAlign', 'VerticalAlign', 'FontSize', 'FontFamily', 'CacheMode',
    'MaxWidth', 'LineHeight', 'ImageAtlas', 'HandleTouchEvent',
]) {
    const key = suffix[0].toLowerCase() + suffix.slice(1);
    Object.defineProperty(proto, key, nativeProperty(proto[`get${suffix}`], proto[`set${suffix}`]));
}

Object.defineProperties(proto, {
    fontColor: nativeColorProperty(proto.getFontColor, function (color) {
        this.setFontColorRGBA(color.r, color.g, color.b, color.a);
    }),
    font: nativeProperty(proto.getFontAsset, function (value: TTFFont | null) {
        if (EDITOR && value) this._userDefinedFont = value;
        this.setFontAsset(value);
        this.setUseSystemFont(!value);
    }),
    useSystemFont: nativeProperty(proto.isUsingSystemFont, function (enabled: boolean) {
        if (EDITOR) {
            if (enabled) this.setFontAsset(null);
            else if (this._userDefinedFont) this.setFontAsset(this._userDefinedFont);
        }
        this.setUseSystemFont(enabled);
    }),
    _font: nativeProperty(proto.getFontAsset, function (value: TTFFont | null) {
        // Asset resolution may write this field after the serialized mode.
        const useSystemFont = this.isUsingSystemFont();
        this.setFontAsset(value);
        this.setUseSystemFont(useSystemFont);
    }),
    _isSystemFontUsed: nativeProperty(proto.isUsingSystemFont, proto.setUseSystemFont),
});

for (const field of Object.keys(fields)) {
    if (field === '_font' || field === '_isSystemFontUsed' || field === '_userDefinedFont') continue;
    const property = field.slice(1);
    Object.defineProperty(proto, field, nativeProperty(function () { return this[property]; }, function (value) { this[property] = value; }));
}

Object.assign(RichText, {
    HorizontalAlign: HorizontalTextAlignment,
    VerticalAlign: VerticalTextAlignment,
    _requireComponent: UITransform,
});
registerBoundComponent('cc.RichText', RichText, { ...uiRendererFields, ...fields }, (instance) => {
    instance._userDefinedFont = null;
});
cclegacy.RichText = RichText;

const { compileCreateFunction } = Prefab.prototype;
Prefab.prototype.compileCreateFunction = function (): void {
    withoutRichTextSegments(this.data, () => compileCreateFunction.call(this));
};
