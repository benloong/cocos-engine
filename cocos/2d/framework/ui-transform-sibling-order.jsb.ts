// The Native Director owns the sibling queue. Component-only builds use the shared sorter.
import {
    applyUITransformSiblingOrder as legacyApply,
    clearUITransformSiblingOrder as legacyClear,
    queueUITransformParentChange as legacyParent,
    queueUITransformSiblingOrder as legacyQueue,
} from './ui-transform-sibling-order';
import { director, DirectorEvent } from '../../game/director';
import type { Node } from '../../scene-graph/node';

declare const jsb: any;
const native = typeof jsb.Director?.prototype.adoptFrameDriver === 'function';
if (native) {
    director.off(DirectorEvent.AFTER_UPDATE, legacyApply);
    director.off(DirectorEvent.BEFORE_SCENE_LAUNCH, legacyClear);
}

export function queueUITransformSiblingOrder (parent: Node | null): void {
    if (!native) legacyQueue(parent);
}
export function queueUITransformParentChange (this: { node: Node }): void {
    if (!native) legacyParent.call(this);
}
export function clearUITransformSiblingOrder (): void {
    if (!native) legacyClear();
}
export function applyUITransformSiblingOrder (): void {
    if (!native) legacyApply();
}
