// Native queue/ordering with a legacy fallback for older players. Web keeps its
// original module and listener registration unchanged.
import {
    applyUITransformSiblingOrder as legacyApply,
    clearUITransformSiblingOrder as legacyClear,
    queueUITransformParentChange as legacyParent,
    queueUITransformSiblingOrder as legacyQueue,
} from './ui-transform-sibling-order';
import { director, DirectorEvent } from '../../game/director';
import type { Node } from '../../scene-graph/node';
import { callNativeEvent, invokeScriptEvent } from '../../core/event/native-event-bridge.jsb';

declare const jsb: any;
const native = typeof jsb.Director?._installUISiblingOrder === 'function';
if (native) {
    director.off(DirectorEvent.AFTER_UPDATE, legacyApply);
    director.off(DirectorEvent.BEFORE_SCENE_LAUNCH, legacyClear);
    jsb.Director._installUISiblingOrder((parent: Node, permutation: Node[]): boolean => invokeScriptEvent(() => {
        // This compatibility view also keeps the pointer dispatcher's dirty
        // notification at the original position, before sibling-order events.
        const children = parent.children;
        for (let i = 0; i < permutation.length; ++i) children[i] = permutation[i];
        children.length = permutation.length;
        parent.eventProcessor.onUpdatingSiblingIndex();
    }));
}

export function queueUITransformSiblingOrder (parent: Node | null): void {
    if (native) jsb.Director._queueUISiblingOrder(parent);
    else legacyQueue(parent);
}
export function queueUITransformParentChange (this: { node: Node }): void {
    if (native) {
        if (!this.node.getComponent('cc.RenderRoot2D')) queueUITransformSiblingOrder(this.node.parent);
    } else legacyParent.call(this);
}
export function clearUITransformSiblingOrder (): void {
    if (native) jsb.Director._clearUISiblingOrder();
    else legacyClear();
}
export function applyUITransformSiblingOrder (): void {
    if (native) callNativeEvent(() => jsb.Director._applyUISiblingOrder());
    else legacyApply();
}
