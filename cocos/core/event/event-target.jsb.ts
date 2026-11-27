/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { legacyCC } from '../global-exports';
import { EventTarget as LegacyEventTarget } from './event-target.legacy';

declare const jsb: any;

export const EventTarget: typeof LegacyEventTarget = jsb.EventTarget ?? LegacyEventTarget;
export type EventTarget = InstanceType<typeof EventTarget>;
legacyCC.EventTarget = EventTarget;
