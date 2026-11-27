/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { Screen } from './screen.legacy';
import { screenAdapter } from 'pal/screen-adapter';
import { settings } from '../settings';
import { legacyCC } from '../global-exports';
import { error, warn, warnID, getError } from './debug';
export * from './screen.legacy';
declare const jsb: any;
const setup = jsb.Director?._installPointerSources;
if ((setup?.length === 6 || setup?.length === 7 || setup?.length === 8 || setup?.length === 9)) setup({
    prototype: Screen.prototype, descriptors: Object.getOwnPropertyDescriptors(Screen.prototype),
    adapter: screenAdapter, settings, legacyCC, error, warn, warnID, getError,
}, 'screen-facade');
