/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { Component } from '../../scene-graph/component.jsb';
import { CACHE_KEY } from '../../core/data/decorators/utils';
import { Color } from '../../core/math/color';
import { Color as DefaultColor } from '../../core/math/color.jsb';
import { ccclass } from '../../core/data/decorators/ccclass';
import { registerExcludedNativeDeclaration } from '../../core/utils/component-class.jsb';
import { RenderEntity, RenderEntityType } from '../renderer/render-entity';
import { registerUIComponent } from './native-ui-component.jsb';
import { NativeRenderEntity } from '../renderer/native-2d';
import { preserveNativeBinding } from './native-component-backend.jsb';
import { bindNativeMaterialSlots, patchNativeMaterialAPIs, releaseNativeMaterialSlots } from './native-ui-materials';
import { nativeColorView, writeNativeColor, detachNativeColor } from './native-ui-color.jsb';

declare const n2d: any;
declare const jsb: any;

export function excludedNativeRendererDeclaration (name: string): (declaration: any) => any {
    return (declaration) => {
        registerExcludedNativeDeclaration(declaration);
        ccclass(name)(declaration);
        return declaration;
    };
}

// Called at the original declaration, so its imports, enums and serialization
// metadata stay in one place. The Web declaration is never changed.
export function bindUIRenderer (declaration: any): any {
    const renderer = Object.getPrototypeOf(declaration);
    preserveNativeBinding(n2d.UIRenderer);
    for (const name of Object.getOwnPropertyNames(renderer.prototype)) {
        const descriptor = Object.getOwnPropertyDescriptor(renderer.prototype, name)!;
        if (name !== 'constructor' && (typeof descriptor.value === 'function' || descriptor.get || descriptor.set)
            && !Object.prototype.hasOwnProperty.call(declaration.prototype, name)) {
            Object.defineProperty(declaration.prototype, name, descriptor);
        }
    }
    const fields = declaration[CACHE_KEY].proto.properties;
    // UIRenderer directly inherits Component on Native. Its transient material
    // slots remain excluded from serialization, as in the TS declaration.
    fields._materials = { ...fields._materials, type: [jsb.Material], serializable: false, override: false };
    const type = registerUIComponent('UIRenderer', declaration, (self, info) => {
        function BoundRenderEntity () {}
        BoundRenderEntity.prototype = Object.create(RenderEntity.prototype, { _nativeObj: { value: info.entity } });
        self._renderEntity = Reflect.construct(RenderEntity, [RenderEntityType.STATIC], BoundRenderEntity);
        self._materials = [];
        self._materialInstances = [];
        self._customMaterial = self._renderData = self._assembler = self._postAssembler = null;
        self._internalId = self._dirtyVersion = self._instanceMaterialType = -1;
        self._renderFlag = true;
        bindNativeMaterialSlots(self);
    }, ['priority', 'srcBlendFactor', 'dstBlendFactor'], { parent: Component,
        defaults: [['_materials', 'array'], ['_color', 'clone', DefaultColor, 'WHITE']], baseRenderer: {
        entity: RenderEntity, nativeEntity: NativeRenderEntity, type: RenderEntityType.STATIC,
        descriptors: Object.getOwnPropertyDescriptors(RenderEntity.prototype), bind: bindNativeMaterialSlots,
    } });
    type.Assembler = declaration.Assembler;
    type.PostAssembler = declaration.PostAssembler;
    patchNativeMaterialAPIs(type, renderer.prototype);
    const proto = type.prototype as any;
    Object.defineProperties(proto, {
        _color: {
            configurable: true,
            get () {
                if (!this._colorValue && this._native) this._colorValue = nativeColorView(this);
                return this._colorValue;
            },
            set (value: Color) {
                if (!this._colorValue) this._colorValue = nativeColorView(this);
                writeNativeColor(this._colorValue, value);
            },
        },
        color: { configurable: true, get () { return this._color; }, set (value) { this._color = value; } },
    });
    proto._markForUpdateRenderData = function (enabled = true) { this._native?.markForUpdateRenderData(enabled); };
    proto.markForUpdateRenderData = proto._markForUpdateRenderData;
    proto.updateRenderer = function () { this._native?.updateRendererForScript(); };
    proto.updateMaterial = function () { this._native?.setMaterial(this._customMaterial); };
    proto._onPreDestroy = function () {
        const view = this._colorValue;
        if (view) detachNativeColor(view);
        (Component.prototype as any)._onPreDestroy.call(this);
        if (this.constructor === type) {
            releaseNativeMaterialSlots(this);
            this._native = null;
        }
    };
    proto._restoreNativeProperties = function () { bindNativeMaterialSlots(this); };
    if (jsb.Node._installNativeShell?.length === 5) {
        jsb.Node._installNativeShell(undefined, { colorOwner: {
            prototype: proto, descriptors: Object.getOwnPropertyDescriptors(proto),
            cleanup: { type, parent: Component, detach: detachNativeColor, release: releaseNativeMaterialSlots },
        } });
    }
    return type;
}
