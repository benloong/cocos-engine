/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { EventTouch as ScriptEventTouch } from './event-touch.legacy';
import { Event } from './event';
declare const jsb: any;
const PublicEventTouch: typeof ScriptEventTouch = jsb.EventTouch || ScriptEventTouch;
(Event as any).EventTouch = PublicEventTouch;
export { PublicEventTouch as EventTouch };
export type EventTouch = ScriptEventTouch;
