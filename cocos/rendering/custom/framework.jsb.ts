/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { forceResizeAllWindows as forceScriptResize, setEditorPipelineSettings as setScriptEditorSettings } from './framework.legacy';

declare const render: any;

export * from './framework.legacy';

export function forceResizeAllWindows (): void {
    forceScriptResize();
    render.Factory.forceResizeAllWindows();
}

export function setEditorPipelineSettings (settings: object | null): void {
    setScriptEditorSettings(settings);
    render.Factory.forceResizeAllWindows();
}
