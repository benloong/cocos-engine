/*
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
*/
import { screen, visibleRect, cclegacy } from '../../core';
import { Game, game } from '../../game/game';
import '../../misc/camera-component';
import { nativeProperty, registerBoundComponent } from '../../scene-graph/native-component.jsb';
import { view } from '../../ui/view';
import './render-root-2d';
import { UITransform } from './ui-transform';
import type { Canvas as ScriptCanvas } from './canvas';

declare const n2d: any;

export type Canvas = ScriptCanvas;
export const Canvas: typeof ScriptCanvas = n2d.Canvas;
const proto = n2d.Canvas.prototype;

const cameraComponent = nativeProperty(proto.getCameraComponent, proto.setCameraComponent);
const alignCanvasWithScreen = nativeProperty(proto.getAlignCanvasWithScreen, proto.setAlignCanvasWithScreen);
Object.defineProperties(proto, {
    cameraComponent,
    alignCanvasWithScreen,
    renderMode: nativeProperty(proto.getRenderMode, proto.setRenderMode),
    _cameraComponent: cameraComponent,
    _alignCanvasWithScreen: alignCanvasWithScreen,
});

Object.assign(Canvas, { _requireComponent: UITransform, _disallowMultiple: true });
registerBoundComponent('cc.Canvas', Canvas, { _cameraComponent: null, _alignCanvasWithScreen: true });
cclegacy.Canvas = Canvas;

function publishViewMetrics (): void {
    const scaleY = view.getScaleY();
    n2d.Canvas.updateViewMetrics(scaleY > 0 ? screen.windowSize.height / scaleY : 0, visibleRect.height);
}

view.on('canvas-resize', publishViewMetrics);
view.on('design-resolution-changed', publishViewMetrics);
game.on(Game.EVENT_ENGINE_INITED, publishViewMetrics);
