/*
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
*/
import { legacyCC } from '../../core/global-exports';
import { registerUIComponent } from './native-ui-component.jsb';

declare const jsb: any;

export function bindCanvas (declaration: any): any {
    // Canvas composes its native render root. Lookups of RenderRoot2D return that separate component.
    const parent = Object.getPrototypeOf(Object.getPrototypeOf(declaration));
    const type = registerUIComponent('Canvas', declaration, () => {}, ['alignCanvasWithScreen', 'cameraComponent', 'renderMode'],
        { parent, methods: [] });
    // The native composition drops RenderRoot2D from the public constructor chain.
    type._requireComponent = declaration._requireComponent;
    const proto = type.prototype;
    proto._onResizeCamera = function () {
        const scale = legacyCC.view.getScaleY();
        this._native.setViewMetrics(scale > 0 ? legacyCC.screen.windowSize.height / scale : 0, legacyCC.visibleRect.height);
    };
    proto._syncCanvasView = function (phase: number) {
        const view = legacyCC.view;
        if (phase === 1) { // preload
            this.node.getComponent('cc.Widget')?.updateAlignment();
            this._onResizeCamera();
        } else if (phase === 4 && !this._viewListening) { // enable
            this._viewListening = true;
            view.on('canvas-resize', this._onResizeCamera, this);
            view.on('design-resolution-changed', this._onResizeCamera, this);
            this._onResizeCamera();
        } else if (phase === 64 && this._viewListening) { // disable
            this._viewListening = false;
            view.off('canvas-resize', this._onResizeCamera, this);
            view.off('design-resolution-changed', this._onResizeCamera, this);
        }
    };
    if (jsb.Node._installNativeShell?.length === 5) {
        jsb.Node._installNativeShell(undefined, { canvasView: {
            prototype: proto, descriptors: Object.getOwnPropertyDescriptors(proto), legacy: legacyCC,
        } });
    }
    return type;
}
