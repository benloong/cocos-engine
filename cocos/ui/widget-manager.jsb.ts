/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { widgetManager } from './widget-manager';
import { visibleRect } from '../core/platform/visible-rect';
import { View } from './view';
import { screenAdapter } from 'pal/screen-adapter';

export * from './widget-manager';
declare const jsb: any;

import { installLegacyNativeWidgetManager } from './widget-manager.legacy';
const setup = jsb.Director?._installNativeWidgets;
if (setup?.length === 1) setup({ manager: widgetManager, visibleRect, View, screenAdapter });
else if (typeof setup === 'function') installLegacyNativeWidgetManager(widgetManager, visibleRect, View, screenAdapter);
