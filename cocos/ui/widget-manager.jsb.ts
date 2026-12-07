/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { widgetManager } from './widget-manager';

declare const jsb: any;

if (typeof jsb.Director?.prototype.adoptFrameDriver === 'function') {
    // The shared declaration registers a deferred INIT listener. The Native
    // Director owns layout and subscribes to its resize and frame events.
    widgetManager.init = (): void => {};
}
