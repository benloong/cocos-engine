/*
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.

 http://www.cocos.com
*/

import { disallowMultiple, executeInEditMode, executionOrder, help, menu, requireComponent } from 'cc.decorator';
import { Component } from '../../scene-graph/component';
import { UITransform } from './ui-transform';
import { registerUIComponent } from './native-ui-component.jsb';

declare const n2d: any;

// The feature-off player mounts a borrowed renderer backend.
@help('i18n:cc.RenderRoot2D')
@executionOrder(100)
@menu('2D/RenderRoot2D')
@requireComponent(UITransform)
@disallowMultiple
@executeInEditMode
class RenderRoot2D extends Component {
    private _nativeRoot: any = null;

    public onLoad (): void {
        if (this._nativeRoot) return;
        this._nativeRoot = new n2d.RenderRoot2D();
        this._nativeRoot.setEnabled(false);
        this._nativeRoot.setNode(this.node);
    }

    public onEnable (): void {
        this._nativeRoot?.setEnabled(true);
    }

    public onDisable (): void {
        this._nativeRoot?.setEnabled(false);
    }

    public onDestroy (): void {
        if (this._nativeRoot) {
            this._nativeRoot.setEnabled(false);
            this._nativeRoot.setNode(null);
            this._nativeRoot = null;
        }
    }
}

type PublicRenderRoot2D = RenderRoot2D;
const PublicRenderRoot2D = registerUIComponent('RenderRoot2D', RenderRoot2D, () => {}, [], { methods: [] });
export { PublicRenderRoot2D as RenderRoot2D };
