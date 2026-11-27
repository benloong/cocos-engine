/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { EventMouse as ScriptEventMouse } from './event-mouse.legacy';
import { Event } from './event';
declare const jsb: any;
const PublicEventMouse: typeof ScriptEventMouse = jsb.EventMouse || ScriptEventMouse;
(Event as any).EventMouse = PublicEventMouse;
export { PublicEventMouse as EventMouse };
export type EventMouse = ScriptEventMouse;
