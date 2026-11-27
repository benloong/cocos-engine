/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { Event as ScriptEvent } from './event.legacy';
import { cclegacy } from '../../../core';
declare const jsb: any;
const PublicEvent: typeof ScriptEvent = jsb.Event || ScriptEvent;
cclegacy.Event = PublicEvent;
export { PublicEvent as Event };
export type Event = ScriptEvent;
