/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { EDITOR } from 'internal:constants';
import { screenAdapter } from 'pal/screen-adapter';
import { View, view, ResolutionPolicy } from './view.legacy';
import { visibleRect, cclegacy, errorID, screen, assert, Rect } from '../core';
import { settings } from '../core/settings';
import { Director } from '../game/director';
export * from './view.legacy';

declare const jsb: any;
const setup = jsb.Director?._installPointerSources;
if ((setup?.length === 7 || setup?.length === 8 || setup?.length === 9)) {
    const container = ResolutionPolicy.ContainerStrategy.prototype;
    const content = ResolutionPolicy.ContentStrategy.prototype;
    const equal = Object.getPrototypeOf(ResolutionPolicy.ContainerStrategy.EQUAL_TO_FRAME);
    const proportional = Object.getPrototypeOf(ResolutionPolicy.ContainerStrategy.PROPORTION_TO_FRAME);
    const exact = Object.getPrototypeOf(ResolutionPolicy.ContentStrategy.EXACT_FIT);
    const show = Object.getPrototypeOf(ResolutionPolicy.ContentStrategy.SHOW_ALL);
    const border = Object.getPrototypeOf(ResolutionPolicy.ContentStrategy.NO_BORDER);
    const height = Object.getPrototypeOf(ResolutionPolicy.ContentStrategy.FIXED_HEIGHT);
    const width = Object.getPrototypeOf(ResolutionPolicy.ContentStrategy.FIXED_WIDTH);
    const eventified = Object.getPrototypeOf(View.prototype);
    setup({
        prototype: View.prototype, descriptors: Object.getOwnPropertyDescriptors(View.prototype),
        screen, adapter: screenAdapter, settings, legacyCC: cclegacy, visibleRect, localWinSize: cclegacy.winSize,
        ResolutionPolicy, view, errorID, assert, EDITOR,
        policies: {
            Rect,
            container: { prototype: container, descriptors: Object.getOwnPropertyDescriptors(container) },
            content: { prototype: content, descriptors: Object.getOwnPropertyDescriptors(content) },
            equal: { prototype: equal, descriptors: Object.getOwnPropertyDescriptors(equal) },
            proportional: { prototype: proportional, descriptors: Object.getOwnPropertyDescriptors(proportional) },
            exact: { prototype: exact, descriptors: Object.getOwnPropertyDescriptors(exact) },
            show: { prototype: show, descriptors: Object.getOwnPropertyDescriptors(show) },
            border: { prototype: border, descriptors: Object.getOwnPropertyDescriptors(border) },
            height: { prototype: height, descriptors: Object.getOwnPropertyDescriptors(height) },
            width: { prototype: width, descriptors: Object.getOwnPropertyDescriptors(width) },
            policy: { prototype: ResolutionPolicy.prototype, descriptors: Object.getOwnPropertyDescriptors(ResolutionPolicy.prototype) },
            visible: { prototype: visibleRect, descriptors: Object.getOwnPropertyDescriptors(visibleRect) },
            director: { prototype: Director.prototype, descriptors: Object.getOwnPropertyDescriptors(Director.prototype) },
            eventified: { prototype: eventified, descriptors: Object.getOwnPropertyDescriptors(eventified) },
        },
    }, 'view');
}
