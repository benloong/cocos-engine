/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { Rect as SharedRect, rect as sharedRect } from './rect';
import { ValueType } from '../value-types/value-type';
import { legacyCC } from '../global-exports';
import { _idToClass, _nameToClass } from '../utils/js-typed';

export * from './rect';
export type Rect = SharedRect;

declare const jsb: any;
const native = typeof jsb !== 'undefined' && jsb.Node._installNativeShell?.length === 5
    ? jsb.Node._installNativeShell(undefined, { rectConstructor: {
        type: SharedRect, factory: sharedRect, base: ValueType, descriptors: Object.getOwnPropertyDescriptors(SharedRect.prototype),
        legacy: legacyCC, ids: _idToClass, names: _nameToClass,
    } }) : undefined;

export const Rect: typeof SharedRect = native?.type || SharedRect;
export const rect: typeof sharedRect = native?.factory || sharedRect;
