/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { Touch as ScriptTouch } from './touch';
import { cclegacy } from '../../core';

declare const jsb: any;
const PublicTouch: typeof ScriptTouch = jsb.Touch ?? ScriptTouch;
cclegacy.Touch = PublicTouch;
export { PublicTouch as Touch };
export type Touch = ScriptTouch;
