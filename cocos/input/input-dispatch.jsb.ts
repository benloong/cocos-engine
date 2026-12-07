/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { EDITOR_NOT_IN_PREVIEW } from 'internal:constants';
import { Input } from './input';

declare const jsb: any;

if (jsb.Input) {
    const nativeInput = jsb.Input.getInstance();
    Input.prototype.getTouch = (id): ReturnType<Input['getTouch']> => typeof id === 'number' ? nativeInput.getTouch(id) : undefined;
    Input.prototype.getAllTouches = (): ReturnType<Input['getAllTouches']> => nativeInput.getAllTouches();
    Input.prototype.getTouchCount = (): number => nativeInput.getTouchCount();
}

if (typeof jsb.Director?.prototype.adoptFrameDriver === 'function') {
    Input.prototype.setAccelerometerEnabled = (enabled): void => {
        if (!EDITOR_NOT_IN_PREVIEW) jsb.device.setAccelerometerEnabled(enabled);
    };
    Input.prototype.setAccelerometerInterval = (milliseconds): void => {
        if (!EDITOR_NOT_IN_PREVIEW) jsb.device.setAccelerometerInterval(milliseconds / 1000);
    };
}
