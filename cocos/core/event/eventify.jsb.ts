/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { Eventify as LegacyEventify } from './eventify.legacy';
import { CallbacksInvoker } from './callbacks-invoker';
export type { IEventified } from './eventify.legacy';

declare const jsb: any;
const setup = jsb.Director?._installPointerSources;
const native = (setup?.length === 8 || setup?.length === 9) && typeof jsb.Eventify === 'function';
if (native) setup({ prototype: CallbacksInvoker.prototype, descriptors: Object.getOwnPropertyDescriptors(CallbacksInvoker.prototype) }, 'eventify');
const factory: typeof LegacyEventify = native ? jsb.Eventify : LegacyEventify;
export { factory as Eventify };
