/*
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
*/

import { USE_SORTING_2D } from 'internal:constants';
import { nativeColorView } from './native-ui-color.jsb';
import { Vec2 } from '../../core/math/vec2';
import { BlendFactor } from '../../gfx';
import { SortingLayers } from '../../sorting/sorting-layers';
import { RenderEntity, RenderEntityType, RenderEntityFillColorType } from '../renderer/render-entity';
import { NativeRenderEntity } from '../renderer/native-2d';
import { Stage } from '../renderer/stencil-manager';
import { registerUIComponent } from './native-ui-component.jsb';
import type { Component } from '../../scene-graph/component';

/** Initialize JS API views around the entity already owned by the bound renderer. */
export function registerUIRenderer<T extends typeof Component> (
    name: string, shell: T, entityType: RenderEntityType, fields: readonly string[], initialize: (instance: any, info: any) => void, restore?: unknown, defaults?: readonly unknown[],
): T {
    return registerUIComponent(name, shell, (instance, info) => {
        function BoundRenderEntity () {}
        BoundRenderEntity.prototype = Object.create(RenderEntity.prototype, { _nativeObj: { value: info.entity } });
        instance._renderEntity = Reflect.construct(RenderEntity, [entityType], BoundRenderEntity);
        instance._materials = [];
        instance._materialInstances = [];
        instance._customMaterial = instance._renderData = instance._assembler = instance._postAssembler = instance._lastParent = null;
        instance._color = nativeColorView(instance);
        instance._srcBlendFactor = instance._srcBlendFactorCache = BlendFactor.SRC_ALPHA;
        instance._dstBlendFactor = instance._dstBlendFactorCache = BlendFactor.ONE_MINUS_SRC_ALPHA;
        instance._stencilStage = Stage.DISABLED;
        instance._fillColorType = RenderEntityFillColorType.COLOR;
        instance._renderFlag = true;
        instance._instanceMaterialType = instance._dirtyVersion = instance._internalId = instance._flagChangedVersion = -1;
        instance._priority = USE_SORTING_2D ? SortingLayers.getDefaultPriority() : 0;
        initialize(instance, info);
    }, fields, { restore, defaults, renderer: {
        entity: RenderEntity, nativeEntity: NativeRenderEntity, descriptors: Object.getOwnPropertyDescriptors(RenderEntity.prototype), type: entityType,
        vec2: Vec2, initialize, sorting: USE_SORTING_2D, sortingLayers: SortingLayers,
        src: BlendFactor.SRC_ALPHA, dst: BlendFactor.ONE_MINUS_SRC_ALPHA, disabled: Stage.DISABLED, fill: RenderEntityFillColorType.COLOR,
    } });
}
