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
        services: {
            setEditorPipelineSettings: { descriptor: Object.getOwnPropertyDescriptor(rendering, 'setEditorPipelineSettings'), value: rendering.setEditorPipelineSettings },
            getEditorPipelineSettings: { descriptor: Object.getOwnPropertyDescriptor(rendering, 'getEditorPipelineSettings'), value: rendering.getEditorPipelineSettings },
            defaultWindowResize: { descriptor: Object.getOwnPropertyDescriptor(rendering, 'defaultWindowResize'), value: rendering.defaultWindowResize },
            dispatchResizeEvents: { descriptor: Object.getOwnPropertyDescriptor(rendering, 'dispatchResizeEvents'), value: rendering.dispatchResizeEvents },
            init: { descriptor: Object.getOwnPropertyDescriptor(rendering, 'init'), value: rendering.init },
            destroy: { descriptor: Object.getOwnPropertyDescriptor(rendering, 'destroy'), value: rendering.destroy },
            setCustomPipeline: { descriptor: Object.getOwnPropertyDescriptor(rendering, 'setCustomPipeline'), value: rendering.setCustomPipeline },
            getCustomPipeline: { descriptor: Object.getOwnPropertyDescriptor(rendering, 'getCustomPipeline'), value: rendering.getCustomPipeline },
            getPassID: { descriptor: Object.getOwnPropertyDescriptor(rendering, 'getPassID'), value: rendering.getPassID },
            getSubpassID: { descriptor: Object.getOwnPropertyDescriptor(rendering, 'getSubpassID'), value: rendering.getSubpassID },
            getPhaseID: { descriptor: Object.getOwnPropertyDescriptor(rendering, 'getPhaseID'), value: rendering.getPhaseID },
            completePhaseName: { descriptor: Object.getOwnPropertyDescriptor(rendering, 'completePhaseName'), value: rendering.completePhaseName },
        },
    } });
}
