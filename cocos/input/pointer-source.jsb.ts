/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { input } from './input';
import { EventMouse, EventTouch } from './types';
import { screenAdapter } from 'pal/screen-adapter';
import { systemInfo } from 'pal/system-info';
import { sys } from '../core/platform/sys';
import { installNativePointerSources as installLegacyPointerSources } from './pointer-source.legacy';

declare const jsb: any;
export function installNativePointerSources (): void {
    const setup = jsb.Director?._installPointerSources;
    if (setup?.length === 3 || setup?.length === 4 || setup?.length === 5 || setup?.length === 6 || setup?.length === 7 || setup?.length === 8 || setup?.length === 9) {
        setup(input, { EventMouse, EventTouch, screenAdapter, systemInfo, inputTouch: sys.hasFeature(sys.Feature.INPUT_TOUCH) }, Function.prototype);
    } else {
        installLegacyPointerSources();
    }
}
