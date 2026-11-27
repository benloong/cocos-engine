/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { NodeEventProcessor } from './node-event-processor';
import { Event } from '../input/types/event/event';
import { EventMouse } from '../input/types/event/event-mouse';
import { EventTouch } from '../input/types/event/event-touch';
import { Vec2 } from '../core/math/vec2';
import { installLegacyNativeNodeProcessor } from './node-event-processor.legacy';

declare const jsb: any;
const setup = jsb.Node._installEventPrototype;
if (setup?.length === 4) {
    setup(Event.prototype, EventMouse.prototype, EventTouch.prototype, {
        processor: NodeEventProcessor, descriptors: Object.getOwnPropertyDescriptors(NodeEventProcessor.prototype),
    });
    jsb.Director?._installPointerTouchMethods?.({
        prototype: EventTouch.prototype, location: EventTouch.prototype.getLocation,
        processorDispatch: NodeEventProcessor.prototype.dispatchEvent, vec2Prototype: Vec2.prototype,
    });
} else installLegacyNativeNodeProcessor();
