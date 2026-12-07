/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { pointerEventDispatcher } from './pointer-event-dispatcher';
import { NodeEventProcessor } from '../../scene-graph/node-event-processor';
import { EventTouch } from '../../input/types';
import { InputEventType } from '../../input/types/event-enum';

declare const jsb: any;
jsb.Director?._installPointerDispatcher?.({
    source: pointerEventDispatcher, processor: NodeEventProcessor, EventTouch, touchCancel: InputEventType.TOUCH_CANCEL,
});
