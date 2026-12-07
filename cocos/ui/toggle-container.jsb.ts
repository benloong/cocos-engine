/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { registerUIComponent } from '../2d/framework/native-ui-component.jsb';
import { nativeBindingDescriptors } from '../2d/framework/native-component-backend.jsb';

export function bindToggleContainer (declaration: any): any {
    const type = registerUIComponent('ToggleContainer', declaration, (instance) => {
        instance.checkEvents = [];
    }, ['allowSwitchOff'], {
        methods: [], facade: false,
    });
    const backend = nativeBindingDescriptors(type);
    for (const name of ['activeToggles', 'anyTogglesChecked', 'notifyToggleCheck']) {
        Object.defineProperty(type.prototype, name, backend[name]);
    }
    Object.defineProperty(type.prototype, 'toggleItems', { configurable: true, enumerable: true, get: backend.getToggleItems.value });
    return type;
}
