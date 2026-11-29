/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { isValid as sharedIsValid } from './object';
import { legacyCC } from '../global-exports';

declare const jsb: any;
const native = typeof jsb !== 'undefined' && jsb.Node._installNativeShell?.length === 5
    ? jsb.Node._installNativeShell(undefined, { validityExport: {
        legacy: legacyCC, method: sharedIsValid, descriptor: Object.getOwnPropertyDescriptor(legacyCC, 'isValid'),
    } }) : undefined;

const publicIsValid: typeof sharedIsValid = native || sharedIsValid;
export { publicIsValid as isValid };
