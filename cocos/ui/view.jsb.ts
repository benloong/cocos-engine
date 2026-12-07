/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { EDITOR } from 'internal:constants';
import { screenAdapter } from 'pal/screen-adapter';
import { View, view, ResolutionPolicy } from './view.legacy';
import { visibleRect, cclegacy, errorID, screen, assert, Size, ValueType } from '../core';
import { settings } from '../core/settings';
export * from './view.legacy';

declare const jsb: any;
const setup = jsb.Director?._installPointerSources;
if ((setup?.length === 7 || setup?.length === 8 || setup?.length === 9)) {
    setup({
        prototype: View.prototype, descriptors: Object.getOwnPropertyDescriptors(View.prototype),
        screen, adapter: screenAdapter, settings, legacyCC: cclegacy, visibleRect, localWinSize: cclegacy.winSize,
        ResolutionPolicy, view, errorID, assert, EDITOR, Size, ValueType,
    }, 'view');
}
