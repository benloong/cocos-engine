/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { Vec3 as SharedVec3, v3 as sharedV3 } from './vec3.legacy';
import { ValueType } from '../value-types/value-type';
import { legacyCC } from '../global-exports';
import { _idToClass, _nameToClass } from '../utils/js-typed';

export * from './vec3.legacy';
export type Vec3 = SharedVec3;

declare const jsb: any;
const native = typeof jsb !== 'undefined' && jsb.Node._installNativeShell?.length === 5
    ? jsb.Node._installNativeShell(undefined, { vector3: {
        type: SharedVec3, base: ValueType, factory: sharedV3, legacy: legacyCC,
        ids: _idToClass, names: _nameToClass,
        descriptors: Object.getOwnPropertyDescriptors(SharedVec3.prototype), statics: Object.getOwnPropertyDescriptors(SharedVec3),
    } }) : undefined;

export const Vec3: typeof SharedVec3 = native?.type || SharedVec3;
export const v3: typeof sharedV3 = native?.factory || sharedV3;
