/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { registerUIComponent } from '../2d/framework/native-ui-component.jsb';
import { nativeBindingDescriptors } from '../2d/framework/native-component-backend.jsb';
import { Color } from '../core/math/color';

const colorFields = ['normalColor', 'hoverColor', 'pressedColor', 'disabledColor'] as const;
const colors = new WeakMap<object, Color[]>();

export function initializeButtonViews (instance: any, info: { colors: ArrayBuffer }): void {
    instance.clickEvents = [];
    colors.set(instance, colorFields.map((_, index) => {
        const view = new Color();
        Object.defineProperty(view, '_data', { value: new Uint8ClampedArray(info.colors, index * 4, 4) });
        return view;
    }));
}

export function bindButton (declaration: any): any {
    const type = registerUIComponent('Button', declaration, initializeButtonViews, [
        'interactable', 'transition', 'duration', 'zoomScale', 'target',
        'normalSprite', 'hoverSprite', 'pressedSprite', 'disabledSprite',
    ], {
        methods: ['on', 'off', 'targetOff'], facade: false,
    });
    const backend = nativeBindingDescriptors(type);
    colorFields.forEach((name, index) => {
        const descriptor = {
            configurable: true,
            enumerable: true,
            get (this: object): Color { return colors.get(this)![index]; },
            set (this: object, value: Color) {
                const view = colors.get(this)![index];
                if (view !== value) {
                    view.set(value);
                    // Native owns the transition. Pass the current value through the generated setter.
                    if (index === 0 || index === 3) backend[name].set!.call(this, view);
                }
            },
        };
        Object.defineProperty(type.prototype, name, descriptor);
        Object.defineProperty(type.prototype, '_' + name, descriptor);
    });
    type.Transition = declaration.Transition;
    type.EventType = declaration.EventType;
    return type;
}
