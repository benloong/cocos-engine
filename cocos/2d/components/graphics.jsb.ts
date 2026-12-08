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

import { Color, cclegacy, warnID } from '../../core';
import { nativeProperty, registerBoundComponent } from '../../scene-graph/native-component.jsb';
import { nativeColorProperty, uiRendererFields } from '../framework/ui-renderer.jsb';
import { LineCap, LineJoin } from '../assembler/graphics/types';
import type { Graphics as ScriptGraphics } from './graphics';

declare const n2d: any;

export type Graphics = ScriptGraphics;
export const Graphics: typeof ScriptGraphics = n2d.Graphics;
const proto = n2d.Graphics.prototype;
type GraphicsPath = Pick<Graphics, 'clear' | 'moveTo' | 'lineTo' | 'close' | 'rect' | 'roundRect'
    | 'circle' | 'ellipse' | 'arc' | 'bezierCurveTo' | 'quadraticCurveTo'>;
const pathOverrides = new WeakMap<Graphics, GraphicsPath | null>();
const fields = {
    _lineWidth: 1,
    _lineCap: LineCap.BUTT,
    _lineJoin: LineJoin.MITER,
    _miterLimit: 10,
    _fillColor: Color.WHITE.clone(),
    _strokeColor: Color.BLACK.clone(),
};

for (const suffix of ['LineWidth', 'LineCap', 'LineJoin', 'MiterLimit']) {
    const key = suffix[0].toLowerCase() + suffix.slice(1);
    Object.defineProperty(proto, key, nativeProperty(proto[`get${suffix}`], proto[`set${suffix}`]));
}
for (const suffix of ['FillColor', 'StrokeColor']) {
    const key = suffix[0].toLowerCase() + suffix.slice(1);
    Object.defineProperty(proto, key, nativeColorProperty(proto[`get${suffix}`], proto[`set${suffix}`]));
}
for (const field of Object.keys(fields)) {
    const property = field.slice(1);
    Object.defineProperty(proto, field, nativeProperty(function () { return this[property]; }, function (value) { this[property] = value; }));
}
Object.defineProperty(proto, 'impl', nativeProperty(function () {
    if (!this.isValid) return null;
    return pathOverrides.has(this) ? pathOverrides.get(this) : this;
}, function (value: GraphicsPath | null) {
    if (!this.isValid) return;
    if (value === this) pathOverrides.delete(this);
    else pathOverrides.set(this, value);
}));
for (const command of [
    'clear', 'moveTo', 'lineTo', 'close', 'rect', 'roundRect', 'circle', 'ellipse', 'bezierCurveTo', 'quadraticCurveTo',
] as const) {
    const nativeCommand = proto[command];
    proto[command] = function (...args: number[]): void {
        const path = this.impl;
        if (path === this) nativeCommand.apply(this, args);
        else path?.[command](...args);
    };
}
const { arc, fill, stroke, fillRect } = proto;
proto.arc = function (x: number, y: number, radius: number, start = 0, end = 6.283185307, ccw = false): void {
    const path = this.impl;
    if (path === this) arc.call(this, x, y, radius, start, end, ccw);
    else path?.arc(x, y, radius, start, end, ccw);
};
proto.fill = function (): void { if (this.impl) fill.call(this); };
proto.stroke = function (): void { if (this.impl) stroke.call(this); };
proto.fillRect = function (x: number, y: number, width: number, height: number): void {
    if (this.impl === this) fillRect.call(this, x, y, width, height);
    else {
        this.rect(x, y, width, height);
        this.fill();
    }
};
proto.updateRenderer = proto.flushRenderData;
proto.activeSubModel = function (): void { warnID(4500, this.node?.name ?? ''); };

Object.assign(Graphics, { LineCap, LineJoin });
registerBoundComponent('cc.Graphics', Graphics, { ...uiRendererFields, ...fields });
cclegacy.Graphics = Graphics;
