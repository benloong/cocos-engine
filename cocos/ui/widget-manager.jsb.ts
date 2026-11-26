/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { widgetManager } from './widget-manager';
import { visibleRect } from '../core/platform/visible-rect';
import { View } from './view';
import { screenAdapter } from 'pal/screen-adapter';

export * from './widget-manager';
declare const jsb: any;

if (typeof jsb.Director?._installNativeWidgets === 'function') {
    const manager = widgetManager as any;
    const dispatch = (operation: string, ...args: any[]): void => { jsb.Director._widgetManager(operation, ...args); };
    const metrics = (): void => dispatch('metrics', visibleRect.left.x, visibleRect.bottom.y, visibleRect.width, visibleRect.height);
    // The original module registers INIT. Replace its init before that event,
    // retaining the original listener insertion point in the frame sequence.
    manager.init = (): void => {
        metrics();
        jsb.Director._installNativeWidgets();
        View.instance.on('design-resolution-changed', manager.onResized, manager);
        const resized = manager.onResized.bind(manager);
        View.instance.on('canvas-resize', resized);
        screenAdapter.on('window-resize', resized);
    };
    manager.add = (widget): void => dispatch('add', widget);
    manager.remove = (widget): void => dispatch('remove', widget);
    manager.onResized = (): void => { metrics(); dispatch('resize'); };
    manager.refreshWidgetOnResized = (node): void => dispatch('resize', node);
    manager.updateAlignment = (node): void => dispatch('align', node);
    manager.updateOffsetsToStayPut = (widget, flags): void => dispatch('offsets', widget, flags || 0);
    for (const [property, operation] of [['isAligning', 'aligning'], ['_nodesOrderDirty', 'orderDirty']]) {
        Object.defineProperty(manager, property, {
            configurable: true, enumerable: true,
            get: () => jsb.Director._widgetManager(operation),
            set: (value: boolean) => { jsb.Director._widgetManager(operation, value); },
        });
    }
}
