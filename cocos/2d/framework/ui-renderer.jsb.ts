/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { Color, cclegacy, js } from '../../core';
import { BlendFactor } from '../../gfx';
import { nativeProperty, registerBoundComponent } from '../../scene-graph/native-component.jsb';
import { UIRenderer as ScriptUIRenderer } from './ui-renderer';
import { UITransform } from './ui-transform';

declare const n2d: any;

export type UIRenderer = ScriptUIRenderer;
export const UIRenderer: typeof ScriptUIRenderer = n2d.UIRenderer;
const proto = n2d.UIRenderer.prototype;
const customMaterial = Object.getOwnPropertyDescriptor(proto, 'customMaterial')!;
const colorChannels = ['r', 'g', 'b', 'a'] as const;

// Scene decoding and Prefab copying also write individual ValueType fields.
export function nativeColorProperty (
    read: (this: any) => Pick<Color, 'r' | 'g' | 'b' | 'a'>,
    write: (this: any, value: Pick<Color, 'r' | 'g' | 'b' | 'a'>) => void,
): PropertyDescriptor {
    function assign (this: any, value: Color): void {
        const { r, g, b, a } = value;
        write.call(this, { r, g, b, a });
    }
    return nativeProperty(function () {
        const owner = this;
        const { r, g, b, a } = read.call(owner);
        const color = new Color(r, g, b, a);
        for (const channel of colorChannels) {
            const { get, set } = Object.getOwnPropertyDescriptor(Color.prototype, channel)!;
            Object.defineProperty(color, channel, {
                get,
                set (value: number): void {
                    set!.call(color, value);
                    const next = read.call(owner);
                    next[channel] = get!.call(color);
                    write.call(owner, next);
                },
            });
        }
        color.set = function (r?: number | Readonly<Color>, g?: number, b?: number, a?: number): Color {
            if (typeof r === 'object') Color.prototype.set.call(color, r.r, r.g, r.b, r.a);
            else Color.prototype.set.call(color, r, g, b, a);
            assign.call(owner, color);
            return color;
        };
        return color;
    }, assign);
}

Object.defineProperties(proto, {
    color: nativeColorProperty(proto.getColor, function (color) {
        this.setColorRGBA(color.r, color.g, color.b, color.a);
    }),
    priority: nativeProperty(function () { return this.getPriority(); }, function (value: number) { this.setPriority(value); }),
    srcBlendFactor: nativeProperty(function () { return this.getSrcBlendFactor(); }, function (value: number) { this.setSrcBlendFactor(value); }),
    dstBlendFactor: nativeProperty(function () { return this.getDstBlendFactor(); }, function (value: number) { this.setDstBlendFactor(value); }),
    sharedMaterials: nativeProperty(function () {
        return Array.from({ length: this.getSharedMaterialCount() }, (_, index) => this.getSharedMaterial(index));
    }, function (values: unknown[]) {
        this.resizeMaterials(values.length);
        values.forEach((value, index) => this.setSharedMaterial(value, index));
    }),
    materials: nativeProperty(function () {
        return Array.from({ length: this.getSharedMaterialCount() }, (_, index) => this.getMaterialInstance(index));
    }, function (values: unknown[]) {
        this.resizeMaterials(values.length);
        values.forEach((value, index) => this.setMaterialInstance(value, index));
    }),
    _customMaterial: customMaterial,
    _color: nativeProperty(function () { return this.color; }, function (value) { this.color = value; }),
    _materials: nativeProperty(function () { return this.sharedMaterials; }, function (value) { this.sharedMaterials = value; }),
    _srcBlendFactor: nativeProperty(function () { return this.srcBlendFactor; }, function (value) { this.srcBlendFactor = value; }),
    _dstBlendFactor: nativeProperty(function () { return this.dstBlendFactor; }, function (value) { this.dstBlendFactor = value; }),
});
proto.setNodeDirty = proto.setTextureDirty = proto._markForUpdateRenderData = proto.markForUpdateRenderData;

// Legacy UI renderers keep their script implementation during the migration,
// including queries for the public base type.
Object.defineProperty(UIRenderer, Symbol.hasInstance, {
    value (this: Function, value: unknown) {
        return Function.prototype[Symbol.hasInstance].call(this, value)
            || (this === UIRenderer && value instanceof ScriptUIRenderer);
    },
});
Object.defineProperty(ScriptUIRenderer, Symbol.hasInstance, {
    value (this: Function, value: unknown) {
        return Function.prototype[Symbol.hasInstance].call(this, value)
            || (this === ScriptUIRenderer && Function.prototype[Symbol.hasInstance].call(UIRenderer, value));
    },
});
Object.assign(UIRenderer, { BlendState: BlendFactor, _requireComponent: UITransform });
js.unregisterClass(ScriptUIRenderer);
export const uiRendererFields = {
    _materials: [],
    _customMaterial: null,
    _srcBlendFactor: BlendFactor.SRC_ALPHA,
    _dstBlendFactor: BlendFactor.ONE_MINUS_SRC_ALPHA,
    _color: Color.WHITE.clone(),
};
registerBoundComponent('cc.UIRenderer', UIRenderer, uiRendererFields);
cclegacy.internal.UIRenderer = UIRenderer;
