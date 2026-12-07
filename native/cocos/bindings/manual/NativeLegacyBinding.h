/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include "bindings/jswrapper/config.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <v8.h>
    #include <vector>

namespace se {
class Object;
class State;
} // namespace se

namespace cc::bindings {
using LegacyBindingValue = v8::Local<v8::Value>;
using LegacyBindingArguments = std::vector<LegacyBindingValue>;

// Bindings declare their own fast paths for legacy calls. The registry is
// cleared before the script VM releases the referenced function objects.
bool registerLegacyBindingMethod(se::Object *owner, const char *name, bool (*callback)(se::State &),
                                 bool instance = false, bool (*receiverCheck)(se::Object *) = nullptr);
bool invokeLegacyBindingMethod(LegacyBindingValue receiver, LegacyBindingValue method,
                               const LegacyBindingArguments &arguments, LegacyBindingValue &result, bool &handled);

// Old shell functions still carry private runtime tags until their callers
// have migrated. These operations preserve raw values at that boundary.
bool hasLegacyRuntimeMethodTags();
bool invokeLegacyRuntimeMethod(LegacyBindingValue receiver, LegacyBindingValue method,
                               const LegacyBindingArguments &arguments, LegacyBindingValue &result, bool &handled);
} // namespace cc::bindings
#endif
