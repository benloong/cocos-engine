/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { pointerEventDispatcher } from './pointer-event-dispatcher';
import { NodeEventProcessor, DispatcherEventType } from '../../scene-graph/node-event-processor';
import { EventTouch } from '../../input/types';
import { InputEventType } from '../../input/types/event-enum';
import { callNativeEvent, invokeScriptEvent } from '../../core/event/native-event-bridge.jsb';

declare const jsb: any;

export function installLegacyNativePointerDispatcher (): void {
if (typeof jsb.Director?._installPointerDispatcher === 'function') {
    const source = pointerEventDispatcher as any;
    const callbacks = NodeEventProcessor.callbacksInvoker;
    const current = source._pointerEventProcessorList.slice();
    callbacks.off(DispatcherEventType.ADD_POINTER_EVENT_PROCESSOR, source.addPointerEventProcessor, source);
    callbacks.off(DispatcherEventType.REMOVE_POINTER_EVENT_PROCESSOR, source.removePointerEventProcessor, source);
    callbacks.off(DispatcherEventType.MARK_LIST_DIRTY, source._markListDirty, source);
    jsb.Director._installPointerDispatcher((operation: number, receiver, event): [boolean, unknown] => {
        let result: unknown;
        const ok = invokeScriptEvent(() => {
            switch (operation) {
            case 0:
                if (receiver.node._uiProps) result = receiver.node._getUITransformComp().cameraPriority;
                break;
            case 1: result = receiver._handleEventMouse(event); break;
            case 2: result = receiver._handleEventTouch(event); break;
            case 3: {
                const cancel = new EventTouch([event.touch], true, InputEventType.TOUCH_CANCEL);
                cancel.touch = event.touch; receiver.dispatchEvent(cancel); break;
            }
            case 4: result = receiver.getID(); break;
            case 5: throw event;
            case 6: receiver.dispatchEvent(event); break;
            }
        });
        return [ok, result];
    });
    const command = (operation: number, value?: unknown): unknown => {
        let result: unknown;
        callNativeEvent(() => { result = jsb.Director._pointerDispatcher(operation, value); });
        return result;
    };
    source.addPointerEventProcessor = (processor): void => { command(0, processor); };
    source.removePointerEventProcessor = (processor): void => { command(1, processor); };
    source._markListDirty = (): void => { command(2); };
    source.onThrowException = (): void => { command(3); };
    source._updatePointerEventProcessorList = (): void => { command(6); };
    source._sortPointerEventProcessorList = (): void => { command(7); };
    source.dispatchEvent = (event): boolean => command(11, event) as boolean;
    jsb.Director._installInputPointerRoute?.(source, source.dispatchEvent, source.onThrowException);
    for (const [name, op] of [['_inDispatchCount', 4], ['_isListDirty', 5], ['_pointerEventProcessorList', 8],
        ['_processorListToAdd', 9], ['_processorListToRemove', 10]] as const) {
        Object.defineProperty(source, name, { configurable: true, get: () => command(op) });
    }
    callbacks.on(DispatcherEventType.ADD_POINTER_EVENT_PROCESSOR, source.addPointerEventProcessor, source);
    callbacks.on(DispatcherEventType.REMOVE_POINTER_EVENT_PROCESSOR, source.removePointerEventProcessor, source);
    callbacks.on(DispatcherEventType.MARK_LIST_DIRTY, source._markListDirty, source);
    for (const processor of current) source.addPointerEventProcessor(processor);
} else if (typeof jsb.Node._inputOrderRevision === 'function') {
    // Input dispatch is still migrated separately. Its existing consumer reads
    // native invalidation on demand, without activation calling back into TS.
    let dirty = false;
    let revision = -1;
    Object.defineProperty(pointerEventDispatcher, '_isListDirty', {
        configurable: true,
        get () { return dirty || revision !== jsb.Node._inputOrderRevision(); },
        set (value: boolean) {
            dirty = value;
            if (!value) revision = jsb.Node._inputOrderRevision();
        },
    });
}

}
