/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { input } from './input';
import { EventMouse, EventTouch } from './types';
import { screenAdapter } from 'pal/screen-adapter';
import { systemInfo } from 'pal/system-info';
import { sys } from '../core/platform/sys';

declare const jsb: any;
export function installNativePointerSources (): void {
    jsb.Director?._installPointerSources?.(
        input,
        { EventMouse, EventTouch, screenAdapter, systemInfo, inputTouch: sys.hasFeature(sys.Feature.INPUT_TOUCH) },
        Function.prototype,
    );
}
