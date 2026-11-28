/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { forceResizeAllWindows as legacyForceResize } from './framework.legacy';

export * from './framework.legacy';
let forceResizeAllWindows = legacyForceResize;
export { forceResizeAllWindows };
declare const jsb: any;

if (jsb.Node._installNativeShell?.length === 5) {
    const native = jsb.Node._installNativeShell(undefined, { windowResizeFunction: true });
    forceResizeAllWindows = native?.forceResize || forceResizeAllWindows;
}
