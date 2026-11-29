/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
export { editable, tooltip, visible, displayName, displayOrder, range, rangeStep, slide, disallowAnimation } from './data/decorators/editable';
export { override } from './data/decorators/override';
export { formerlySerializedAs, serializable } from './data/decorators/serializable';
export * from './algorithm/binary-search';
export { shift } from './algorithm/move';
export { garbageCollectionManager } from './data/garbage-collection';
export { GCObject } from './data/gc-object';
export type { DeserializationContext } from './data/custom-serializable';
export * from './data/utils/asserts';
export * from './data/utils/compiler';
export { setPropertyEnumType, setPropertyEnumTypeOnAttrs } from './data/utils/attribute-internal';
export { ENUM_TAG, BITMASK_TAG } from './data/class';
export { isCCObject } from './data/object';
export { isValid } from './data/object-validity.jsb';
export { EasingMethod } from './curves/easing-method';
export { CallbacksInvoker } from './event/callbacks-invoker';
export { applyMixins } from './event/event-target-factory';
export { _resetDebugSetting } from './platform/debug';
