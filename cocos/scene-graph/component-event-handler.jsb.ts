/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { EventHandler as SharedEventHandler } from './component-event-handler.legacy';
import { legacyCC } from '../core/global-exports';
import { isValid } from '../core/data/object';
import { _idToClass, _nameToClass, getClassById, getClassByName, getClassId, getClassName } from '../core/utils/js-typed';

declare const jsb: any;
const native = typeof jsb !== 'undefined' && jsb.Node._installNativeShell?.length === 5
    ? jsb.Node._installNativeShell(undefined, { eventHandlerConstructor: {
        handler: SharedEventHandler, descriptors: Object.getOwnPropertyDescriptors(SharedEventHandler.prototype),
        statics: Object.getOwnPropertyDescriptors(SharedEventHandler), legacy: legacyCC, validity: isValid,
        ids: _idToClass, names: _nameToClass, registry: { getClassById, getClassByName, getClassId, getClassName },
    } }) : undefined;

export type EventHandler = SharedEventHandler;
const publicEventHandler: typeof SharedEventHandler = native || SharedEventHandler;
export { publicEventHandler as EventHandler };
