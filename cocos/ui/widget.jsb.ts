/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { registerUIComponent } from '../2d/framework/native-ui-component.jsb';
import { Vec3 } from '../core/math/vec3';
import { Size } from '../core/math/size';

declare const jsb: any;

export function bindWidget (declaration: any): any {
    const fields = ['top', 'bottom', 'left', 'right', 'horizontalCenter', 'verticalCenter', 'alignFlags', 'alignMode'];
    const type = registerUIComponent('Widget', declaration, (self, info) => {
        const values = new Float64Array(info.alignment);
        for (const [name, view, keys, offset] of [
            ['_lastPos', new Vec3(), ['x', 'y', 'z'], 0],
            ['_lastSize', new Size(), ['width', 'height'], 3],
        ] as const) {
            keys.forEach((key, index) => Object.defineProperty(view, key, {
                configurable: true, enumerable: true,
                get: () => values[offset + index],
                set: (value: number) => { values[offset + index] = value; },
            }));
            Object.defineProperty(self, name, {
                configurable: true, enumerable: true, get: () => view,
                set: (value) => { if (value) for (const key of keys) view[key] = value[key]; },
            });
        }
        self._lockFlags = 0;
    }, fields, { methods: [] });
    type.AlignMode = declaration.AlignMode;
    const proto = type.prototype;
    const property = (name: string, getter: string, setter?: string): void => {
        Object.defineProperty(proto, name, {
            configurable: true, enumerable: true,
            get () { return this._native[getter](); },
            set: setter ? function (value) { this._native[setter](value); } : undefined,
        });
    };
    property('target', 'getTarget', 'setTarget');
    property('_target', 'getTarget', 'setStoredTarget');
    for (const [index, suffix] of ['Top', 'Bottom', 'Left', 'Right', 'HorizontalCenter', 'VerticalCenter'].entries()) {
        property('isAbsolute' + suffix, 'getIsAbsolute' + suffix, 'setIsAbsolute' + suffix);
        Object.defineProperty(proto, '_isAbs' + suffix, {
            configurable: true, enumerable: true,
            get () { return this._native['getIsAbsolute' + suffix](); },
            set (value: boolean) { this._native.setStoredAbsolute(index, value); },
        });
    }
    for (const suffix of ['Top', 'Bottom', 'Left', 'Right', 'HorizontalCenter', 'VerticalCenter']) {
        property('isAlign' + suffix, 'getIsAlign' + suffix, 'setIsAlign' + suffix);
    }
    property('isStretchWidth', 'getIsStretchWidth');
    property('isStretchHeight', 'getIsStretchHeight');
    property('_dirty', 'getDirty', 'setDirtyValue');
    property('_hadAlignOnce', 'getHadAlignOnce', 'setHadAlignOnce');
    property('_originalWidth', 'getOriginalWidth', 'setOriginalWidth');
    property('_originalHeight', 'getOriginalHeight', 'setOriginalHeight');
    proto.setDirty = function () { this._native.setDirty(); };
    proto.updateAlignment = function () { this._native.updateAlignment(); };
    if (jsb.Node._installNativeShell?.length === 5) {
        jsb.Node._installNativeShell(undefined, { widget: {
            prototype: proto, descriptors: Object.getOwnPropertyDescriptors(proto),
        } });
    }
    return type;
}
