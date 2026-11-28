/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { debug as legacyDebug, log as legacyLog, assert as legacyAssert } from './debug.legacy';

export * from './debug.legacy';
declare const jsb: any;
const native = typeof jsb !== 'undefined' && jsb.Node._installNativeShell?.length === 5
    ? jsb.Node._installNativeShell(undefined, { diagnosticsExports: { debug: legacyDebug, log: legacyLog, assert: legacyAssert } }) : undefined;
export const debug: typeof legacyDebug = native?.debug || legacyDebug;
export const log: typeof legacyLog = native?.log || legacyLog;
export const assert: typeof legacyAssert = native?.assert || legacyAssert;
