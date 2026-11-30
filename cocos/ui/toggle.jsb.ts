/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { registerUIComponent } from '../2d/framework/native-ui-component.jsb';

export function bindToggle (declaration: any): any {
    const type = registerUIComponent('Toggle', declaration, () => {}, ['isChecked', 'checkMark'], {
        methods: [], facade: false, control: {}, defaults: [['checkEvents', 'array']],
    });
    type.EventType = declaration.EventType;
    return type;
}
