/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { Color as SharedColor, color as sharedColor } from './color';
import { ValueType } from '../value-types/value-type';
import { legacyCC } from '../global-exports';
import { _idToClass, _nameToClass } from '../utils/js-typed';

export * from './color';
export type Color = SharedColor;

declare const jsb: any;
const native = typeof jsb !== 'undefined' && jsb.Node._installNativeShell?.length === 5
    ? jsb.Node._installNativeShell(undefined, { colorConstructor: {
        values: { color: SharedColor, base: ValueType, colorDescriptors: Object.getOwnPropertyDescriptors(SharedColor.prototype),
            colorStatics: Object.getOwnPropertyDescriptors(SharedColor) },
        legacy: legacyCC, ids: _idToClass, names: _nameToClass,
    } }) : undefined;

export const Color: typeof SharedColor = native?.type || SharedColor;
export const color: typeof sharedColor = native?.factory || sharedColor;
