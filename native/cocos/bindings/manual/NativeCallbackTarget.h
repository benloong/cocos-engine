/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include "bindings/jswrapper/config.h"
namespace se {
class Object;
}
bool register_native_event_target(se::Object* publicNamespace);
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <v8.h>
    #include <vector>
namespace se {
class Object;
}
// Scoped binding-only interception of an engine-owned callback. The original
// function stays in the live list, preserving callback identity and mutations.
using NativeCallbackOverride = bool (*)(v8::Local<v8::Value> callback, v8::Local<v8::Value> receiver,
                                        v8::Local<v8::Value> argument, bool& handled);
// Binding-private kernel. No CallbackInfo/List class is exported to scripts.
bool configure_native_callback_target(se::Object* defaults, v8::Local<v8::Object> prototype);
bool install_native_callback_target(v8::Local<v8::Object> owner);
bool install_native_eventified_methods(v8::Local<v8::Object> prototype, v8::Local<v8::Object> descriptors);
bool configure_native_eventify(v8::Local<v8::Object> metadata);
bool create_native_callback_invoker(v8::Local<v8::Object> metadata, v8::Local<v8::Value>& result);
bool native_callback_target_state(v8::Local<v8::Value> target, bool& instance, bool& valid, bool checkValidity = true);
bool invoke_native_callback_method(v8::Local<v8::Value> owner, v8::Local<v8::Value> method,
                                   const std::vector<v8::Local<v8::Value>>& arguments,
                                   v8::Local<v8::Value>& result, bool& handled);
bool invoke_native_callback_target(v8::Local<v8::Object> owner, v8::Local<v8::Value> method,
                                   int count, v8::Local<v8::Value>* arguments, bool& handled,
                                   NativeCallbackOverride callbackOverride = nullptr);
v8::Local<v8::Value> native_callback_purge_method();
v8::Local<v8::Value> native_callback_emit_method();
bool is_native_callback_emit_method(se::Object *method);
bool empty_private_native_callback_target(v8::Local<v8::Object> owner, v8::Local<v8::Value> type, bool& handled, bool& empty);
bool purge_private_native_callback_list(v8::Local<v8::Object> list);
#endif
