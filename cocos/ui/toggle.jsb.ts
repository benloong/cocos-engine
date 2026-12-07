/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { registerUIComponent } from '../2d/framework/native-ui-component.jsb';
import { nativeBindingDescriptors } from '../2d/framework/native-component-backend.jsb';
import { initializeButtonViews } from './button.jsb';

export function bindToggle (declaration: any): any {
    const type = registerUIComponent('Toggle', declaration, (instance, info) => {
        initializeButtonViews(instance, info);
        instance.checkEvents = [];
    }, ['isChecked', 'checkMark'], {
        methods: [], facade: false,
    });
    Object.defineProperty(type.prototype, 'setIsCheckedWithoutNotify', nativeBindingDescriptors(type).setIsCheckedWithoutNotify);
    type.EventType = declaration.EventType;
    return type;
}
