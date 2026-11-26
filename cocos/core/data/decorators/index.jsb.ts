/*
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
*/
import { ccclass as register } from './ccclass';
import { takeNativeDeclaration } from '../../utils/component-class.jsb';
export * from './index';

// Consume a built-in adapter once, at the original class declaration. Both
// the feature-off player and Web retain the original constructor and metadata.
export const ccclass: typeof register = function (target?: string | Function): any {
    if (typeof target === 'string') return takeNativeDeclaration(target) || register(target);
    return (register as any)(target);
} as typeof register;
