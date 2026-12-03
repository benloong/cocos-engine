/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include "bindings/jswrapper/config.h"
namespace se {
class Object;
}
namespace cc {
class Component;
class Node;
class Prefab;
} // namespace cc
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
namespace cc::bindings {
bool rememberNativeComponentOwner(Component *component, se::Object *receiver);
void forgetNativeComponentOwner(Component *component);
void rememberNativePrefabOwner(Prefab *prefab, se::Object *receiver);
void rememberNativeNodeOwner(Node *node);
bool initializeNativeComponentOwnership();
} // namespace cc::bindings
#endif
