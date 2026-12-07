/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include "bindings/jswrapper/config.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <v8.h>
    #include <vector>

namespace se {
class Object;
class Value;
} // namespace se

namespace cc::bindings {
inline constexpr const char *NODE_RUNTIME_FIELDS[]{
    "_eventProcessor",
    "_uiProps",
    "_lpos",
    "_lrot",
    "_lscale",
    "_euler",
    "_sharedUint32Arr",
    "_sharedInt32Arr",
    "_sharedUint8Arr",
    "_sharedFloat32Arr",
};

bool initializeNativeNodeViewFactories();
bool configureNativeNodeViews(const se::Value &metadata, const se::Value &reflectGet, se::Value &runtime, se::Value &legacy);
bool bindNativeNodePointerViews(se::Object *nodePrototype);
bool initializeScriptNodeViews(se::Object *owner);
bool createNativeNodeChildrenAccessors(se::Value &getter, se::Value &setter);
bool installNativeNodeVectorAccessor(v8::Local<v8::Value> owner, v8::Local<v8::Value> key,
                                     v8::Local<v8::Value> view, v8::Local<v8::Value> keys);
bool dispatchNativeNodeViewMethod(v8::Local<v8::Array> data, v8::Local<v8::Value> receiver,
                                  const std::vector<v8::Local<v8::Value>> &arguments, v8::Local<v8::Value> &result);
} // namespace cc::bindings
#endif
