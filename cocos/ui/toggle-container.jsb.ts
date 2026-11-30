/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { registerUIComponent } from '../2d/framework/native-ui-component.jsb';

export function bindToggleContainer (declaration: any): any {
    return registerUIComponent('ToggleContainer', declaration, () => {}, ['allowSwitchOff'], {
        methods: [], facade: false, control: {}, defaults: [['checkEvents', 'array']],
    });
}
