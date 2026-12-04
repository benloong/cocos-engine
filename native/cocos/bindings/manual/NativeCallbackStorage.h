/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include <cstddef>
#include "bindings/jswrapper/config.h"
namespace se {
class Object;
}
bool inspect_native_callback_storage(se::Object* owner, size_t& slots, size_t& liveNodes, bool& privateTable);
size_t inspect_private_native_callback_arrays(se::Object* owner);
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <v8.h>
    #include <vector>
enum class NativeCallbackStorageKind { TABLE,
                                       LIST,
                                       INFO,
                                       ARRAY,
                                       OWNER };
void watch_native_callback_slots(se::Object* owner, const char* first, const char* second);
bool watched_native_callback_slots_empty();
bool install_private_native_callback_storage(v8::Local<v8::Object> owner);
bool native_callback_table_assignment_is_passive(v8::Local<v8::Object> owner, bool& passive);
bool create_private_native_callback_storage(v8::Local<v8::Object> object, NativeCallbackStorageKind kind);
bool native_callback_storage_get(v8::Local<v8::Value> owner, v8::Local<v8::Value> name, v8::Local<v8::Value>& result, bool& handled);
bool native_callback_storage_set(v8::Local<v8::Value> owner, v8::Local<v8::Value> name, v8::Local<v8::Value> value, bool& handled);
bool native_callback_storage_erase(v8::Local<v8::Value> owner, v8::Local<v8::Value> name, bool& handled);
bool native_callback_storage_keys(v8::Local<v8::Value> owner, v8::Local<v8::Array>& keys, bool& handled);
bool native_callback_storage_push(v8::Local<v8::Value> method, v8::Local<v8::Value> receiver, const std::vector<v8::Local<v8::Value>>& arguments, v8::Local<v8::Value>& result, bool& handled);
bool project_native_callback_storage(v8::Local<v8::Value> object);
bool has_private_native_callback_storage(v8::Local<v8::Value> object);
bool is_native_callback_storage_push(v8::Local<v8::Value> method);
bool uses_private_native_callback_storage(v8::Local<v8::Value> owner);
bool inspect_native_callback_storage(v8::Local<v8::Object> owner, size_t& slots, size_t& liveNodes, bool& privateTable);
#endif
