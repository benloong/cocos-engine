import { ccclass as decorateClass } from './decorators/ccclass';
import { makeSmartClassDecorator } from './decorators/utils';
import { assertNativeComponentRegistration } from '../utils/component-class.jsb';

export { uniquelyReferenced, formerlySerializedAs, serializable } from './decorators/serializable';
export { property } from './decorators/property';
export { requireComponent, executionOrder, disallowMultiple } from './decorators/component';
export { executeInEditMode, menu, playOnFocus, inspector, icon, help } from './decorators/editable';
export { type, integer, float, boolean, string } from './decorators/type';
export { editable, tooltip, visible, displayName, displayOrder, range, rangeStep, slide, disallowAnimation } from './decorators/editable';
export { override } from './decorators/override';

export const ccclass: typeof decorateClass = makeSmartClassDecorator<string>((ctor, name) => {
    assertNativeComponentRegistration(ctor, name);
    return decorateClass(name)(ctor);
});
