/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { forceResizeAllWindows as legacyForceResize, setEditorPipelineSettings as legacySetEditor,
    getEditorPipelineSettings as legacyGetEditor, defaultWindowResize as legacyDefaultResize, dispatchResizeEvents as legacyDispatchResize } from './framework.legacy';
import { supportsR32FloatTexture } from '../define';
import { API, Format, FormatFeatureBit } from '../../gfx/base/define';

export * from './framework.legacy';
let forceResizeAllWindows = legacyForceResize;
let setEditorPipelineSettings = legacySetEditor;
let getEditorPipelineSettings = legacyGetEditor;
let defaultWindowResize = legacyDefaultResize;
let dispatchResizeEvents = legacyDispatchResize;
export { forceResizeAllWindows, setEditorPipelineSettings, getEditorPipelineSettings, defaultWindowResize, dispatchResizeEvents };
declare const jsb: any;

if (jsb.Node._installNativeShell?.length === 5) {
    const native = jsb.Node._installNativeShell(undefined, { windowResizeFunction: true, renderFramework: { force: legacyForceResize,
        format: { BGRA8: Format.BGRA8, DEPTH_STENCIL: Format.DEPTH_STENCIL, R32F: Format.R32F, RGBA8: Format.RGBA8 }, support: supportsR32FloatTexture,
        supportIdentity: { method: supportsR32FloatTexture, format: Format.R32F, target: FormatFeatureBit.RENDER_TARGET, sampled: FormatFeatureBit.SAMPLED_TEXTURE, webgl: API.WEBGL } } });
    forceResizeAllWindows = native?.forceResize || forceResizeAllWindows;
    setEditorPipelineSettings = native?.setEditor || setEditorPipelineSettings;
    getEditorPipelineSettings = native?.getEditor || getEditorPipelineSettings;
    defaultWindowResize = native?.defaultResize || defaultWindowResize;
    dispatchResizeEvents = native?.dispatchResize || dispatchResizeEvents;
}
