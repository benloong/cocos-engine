/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { Vec2 } from '../core/math';
import { NodeEventType } from './node-event';

declare const jsb: any;
const position = new Vec2();

// The remaining TS pointer frontend shares its hover reference with native
// destruction. Web retains the original module-local state and handlers.
export function installNativeHoverHandlers (prototype: any): void {
    Object.assign(prototype, {
        _handleMouseMove (event): boolean {
            const node = this.node;
            const transform = node._getUITransformComp();
            if (!node || !transform || this._isMouseLeaveWindow) return false;
            event.getLocation(position);
            const hit = transform.hitTest(position, event.windowId);
            if (hit) {
                if (!this.previousMouseIn) {
                    const hovered = jsb.Node._hoveredNode();
                    if (hovered && hovered !== node) {
                        event.type = NodeEventType.MOUSE_LEAVE;
                        hovered.dispatchEvent(event);
                        hovered.eventProcessor.previousMouseIn = false;
                    }
                    jsb.Node._hoveredNode(node);
                    event.type = NodeEventType.MOUSE_ENTER;
                    node.dispatchEvent(event);
                    this.previousMouseIn = true;
                }
                event.type = NodeEventType.MOUSE_MOVE;
                event.bubbles = true;
                node.dispatchEvent(event);
                event.propagationStopped = true;
                return true;
            } else if (this.previousMouseIn) {
                event.type = NodeEventType.MOUSE_LEAVE;
                node.dispatchEvent(event);
                this.previousMouseIn = false;
                jsb.Node._hoveredNode(null);
            }
            return false;
        },
        _handleMouseLeave (event): boolean {
            this._isMouseLeaveWindow = true;
            if (this.previousMouseIn) {
                event.type = NodeEventType.MOUSE_LEAVE;
                this.node.dispatchEvent(event);
                this.previousMouseIn = false;
                jsb.Node._hoveredNode(null);
            }
            return false;
        },
    });
}
