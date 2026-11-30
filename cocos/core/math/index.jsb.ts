/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import * as bits from './bits';
import './deprecated';
import './math-native-ext';
import { Vec3 as SharedVec3, v3 as sharedV3 } from './vec3';
import { ValueType } from '../value-types/value-type';
import { legacyCC } from '../global-exports';

export { bits };
export { Vec2, v2 } from './vec2.jsb';
export { Vec3 } from './vec3';
declare const jsb: any;
const nativeVec3 = typeof jsb !== 'undefined' && jsb.Node._installNativeShell?.length === 5
    ? jsb.Node._installNativeShell(undefined, { vector3: {
        type: SharedVec3, base: ValueType, factory: sharedV3, legacy: legacyCC,
        descriptors: Object.getOwnPropertyDescriptors(SharedVec3.prototype), statics: Object.getOwnPropertyDescriptors(SharedVec3),
    } }) : undefined;
export const v3: typeof sharedV3 = nativeVec3?.factory || sharedV3;
export { Vec4, v4 } from './vec4';
export { Quat, quat } from './quat';
export { Mat3 } from './mat3';
export { Mat4, mat4 } from './mat4';
export { Size, size } from './size';
export { Rect, rect } from './rect.jsb';
export { Color, color } from './color.jsb';
export * from './utils';
export * from './type-define';
export * from './math-base';
export { preTransforms } from './mat4';
