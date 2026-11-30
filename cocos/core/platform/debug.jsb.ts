/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { debug as legacyDebug, log as legacyLog, warn as legacyWarn, error as legacyError, assert as legacyAssert,
    logID as legacyLogID, debugID as legacyDebugID, warnID as legacyWarnID, errorID as legacyErrorID,
    assertID as legacyAssertID, getError as legacyGetError } from './debug.legacy';

export * from './debug.legacy';
declare const jsb: any;
const native = typeof jsb !== 'undefined' && jsb.Node._installNativeShell?.length === 5
    ? jsb.Node._installNativeShell(undefined, { diagnosticsExports: {
        debug: legacyDebug, log: legacyLog, warn: legacyWarn, error: legacyError, assert: legacyAssert,
        logID: legacyLogID, debugID: legacyDebugID, warnID: legacyWarnID, errorID: legacyErrorID,
        assertID: legacyAssertID, getError: legacyGetError,
    } }) : undefined;
export const debug: typeof legacyDebug = native?.debug || legacyDebug;
export const log: typeof legacyLog = native?.log || legacyLog;
export const assert: typeof legacyAssert = native?.assert || legacyAssert;
export const warn: typeof legacyWarn = native?.warn || legacyWarn;
export const error: typeof legacyError = native?.error || legacyError;
export const logID: typeof legacyLogID = native?.logID || legacyLogID;
export const debugID: typeof legacyDebugID = native?.debugID || legacyDebugID;
export const warnID: typeof legacyWarnID = native?.warnID || legacyWarnID;
export const errorID: typeof legacyErrorID = native?.errorID || legacyErrorID;
export const assertID: typeof legacyAssertID = native?.assertID || legacyAssertID;
export const getError: typeof legacyGetError = native?.getError || legacyGetError;
