/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { Vec2 as SharedVec2, v2 as sharedV2 } from './vec2.legacy';
import { ValueType } from '../value-types/value-type';
import { legacyCC } from '../global-exports';
import { _idToClass, _nameToClass } from '../utils/js-typed';

export * from './vec2.legacy';
export type Vec2 = SharedVec2;

declare const jsb: any;
const native = typeof jsb !== 'undefined' && jsb.Node._installNativeShell?.length === 5
    ? jsb.Node._installNativeShell(undefined, { vec2Constructor: {
        type: SharedVec2, factory: sharedV2, base: ValueType, descriptors: Object.getOwnPropertyDescriptors(SharedVec2.prototype),
        statics: Object.getOwnPropertyDescriptors(SharedVec2),
        legacy: legacyCC, ids: _idToClass, names: _nameToClass,
    } }) : undefined;

export const Vec2: typeof SharedVec2 = native?.type || SharedVec2;
export const v2: typeof sharedV2 = native?.factory || sharedV2;
