/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { NodeEventProcessor } from './node-event-processor';
import { Event } from '../input/types/event/event';
import { EventMouse } from '../input/types/event/event-mouse';
import { EventTouch } from '../input/types/event/event-touch';

declare const jsb: any;
jsb.Node._installEventPrototype?.(Event.prototype, EventMouse.prototype, EventTouch.prototype, {
    processor: NodeEventProcessor, descriptors: Object.getOwnPropertyDescriptors(NodeEventProcessor.prototype),
});
