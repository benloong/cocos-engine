/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include "bindings/jswrapper/config.h"
#if SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <v8.h>
    #include "core/assets/Prefab.h"
namespace cc::bindings {
// Internal native callers may retain a creating function without a JS root.
Prefab::Cache *retainNativePrefabPlan(v8::Local<v8::Value> function);
bool invokeNativePrefabPlan(Prefab::Cache *cache, v8::Local<v8::Value> redirect, v8::Local<v8::Value> &result, NodeCloneContext *graph = nullptr);
} // namespace cc::bindings
#endif
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <v8.h>
    #include <functional>
    #include <vector>
namespace cc::bindings {
// Private markers identify the exact native setters. Script replacements and
// bound/proxy functions do not acquire this marker.
bool markNativePrefabSetter(v8::Local<v8::Value> method, Prefab::CacheNativeField field);
bool isNativePrefabSetter(v8::Local<v8::Value> method, Prefab::CacheNativeField field);
bool bindNativePrefabCache(Prefab *prefab, v8::Local<v8::Value> function);
void synchronizeNativePrefabCache(Prefab *prefab);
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
    CCObject *(*nativeObject)(Value);
    bool (*nativeField)(Value, Value, Prefab::CacheNativeField, CCObject *);
    Node *(*prepareNode)(Value);
};
// Cached instructions are private callback data. Native Cache claims keep
// their creating function reachable only while a native caller requires it.
bool compileNativePrefabPlan(v8::Local<v8::Value> source, NativePrefabPlanServices services, v8::Local<v8::Value> &result);
} // namespace cc::bindings
#endif
