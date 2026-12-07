/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include "bindings/jswrapper/config.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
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

bool initializeNativeNodeViewFactories(std::vector<se::Value> &getters);
} // namespace cc::bindings
#endif
