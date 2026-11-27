/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { CallbacksInvoker as LegacyCallbacksInvoker } from './callbacks-invoker.legacy';
export { CallbackList } from './callbacks-invoker.legacy';
export type { ICallbackTable } from './callbacks-invoker.legacy';

declare const jsb: any;
const setup = jsb.Director?._installPointerSources;
const factory: typeof LegacyCallbacksInvoker = setup?.length === 9 ? setup({
    constructor: LegacyCallbacksInvoker,
    prototype: LegacyCallbacksInvoker.prototype,
    descriptors: Object.getOwnPropertyDescriptors(LegacyCallbacksInvoker.prototype),
}, 'callbacks-invoker') : LegacyCallbacksInvoker;
type factory<EventTypeClass extends string | number = string | number> = LegacyCallbacksInvoker<EventTypeClass>;
export { factory as CallbacksInvoker };
