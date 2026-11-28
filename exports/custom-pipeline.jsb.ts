/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { legacyCC } from '../cocos/core/global-exports';
import * as rendering from '../cocos/rendering/custom';
import { forceResizeAllWindows } from '../cocos/rendering/custom/framework';

export { rendering };
legacyCC.rendering = rendering;

declare const jsb: any;
if (typeof jsb !== 'undefined' && jsb.Node._installNativeShell?.length === 5) {
    jsb.Node._installNativeShell(undefined, { renderingExports: {
        owner: rendering, descriptor: Object.getOwnPropertyDescriptor(rendering, 'forceResizeAllWindows'), forceResize: forceResizeAllWindows,
        pipelineDescriptor: Object.getOwnPropertyDescriptor(rendering, 'createCustomPipeline'), createPipeline: rendering.createCustomPipeline,
    } });
}
