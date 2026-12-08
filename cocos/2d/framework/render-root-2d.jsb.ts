/*
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
*/
import { cclegacy } from '../../core';
import { registerBoundComponent } from '../../scene-graph/native-component.jsb';
import { UITransform } from './ui-transform';
import type { RenderRoot2D as ScriptRenderRoot2D } from './render-root-2d';

declare const n2d: any;

export type RenderRoot2D = ScriptRenderRoot2D;
export const RenderRoot2D: typeof ScriptRenderRoot2D = n2d.RenderRoot2D;

Object.assign(RenderRoot2D, { _requireComponent: UITransform, _disallowMultiple: true });
registerBoundComponent('cc.RenderRoot2D', RenderRoot2D, {});
cclegacy.RenderRoot2D = RenderRoot2D;
