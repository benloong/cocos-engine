/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include "bindings/jswrapper/config.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <v8.h>
    #include <functional>
    #include <vector>
namespace cc::bindings {
struct NativePrefabPlanServices {
    using Value = v8::Local<v8::Value>;
    bool (*classType)(Value, bool &);
    bool (*attributes)(Value, Value &);
    bool (*instance)(Value, const char *, bool &);
    bool (*array)(Value, bool, bool &);
    bool (*className)(Value, Value &);
    bool (*construct)(Value, const std::vector<Value> &, Value &);
    bool (*forIn)(Value, const std::function<bool(Value)> &);
    bool (*defaultValue)(Value, Value &);
    bool (*equals)(Value, Value, Value, Value &);
};
// Cached property instructions are private callback data. They hold no global
// roots and are neither a script API nor serialization/deserialization code.
bool compileNativePrefabPlan(v8::Local<v8::Value> source, NativePrefabPlanServices services, v8::Local<v8::Value> &result);
} // namespace cc::bindings
#endif
