/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { pointerEventDispatcher } from './pointer-event-dispatcher';
import { NodeEventProcessor } from '../../scene-graph/node-event-processor';
import { EventTouch } from '../../input/types';
import { InputEventType } from '../../input/types/event-enum';
import { installLegacyNativePointerDispatcher } from './index.legacy';

declare const jsb: any;
const setup = jsb.Director?._installPointerDispatcher;
if (setup?.length === 2) setup({ source: pointerEventDispatcher, processor: NodeEventProcessor, EventTouch, touchCancel: InputEventType.TOUCH_CANCEL });
else installLegacyNativePointerDispatcher();
