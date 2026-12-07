/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include <cstddef>
#include "bindings/jswrapper/Value.h"
namespace se {
class Object;
class Value;
} // namespace se
void register_native_pointer_cache_cleanup();
bool configure_native_pointer_caches(const se::ValueArray& models, se::Value& result);
enum class PointerCacheMode { NONE,
                              NATIVE,
                              SCRIPT };
PointerCacheMode native_pointer_cache_mode(se::Object* cache, bool touch, double& length);
bool native_pointer_cache_entry(se::Object* cache, bool touch, size_t index, se::Value& result);
bool native_pointer_cache_clear(se::Object* cache, bool touch, bool& handled);
bool native_pointer_cache_has_view(bool touch);
bool enqueue_native_pointer_callback(se::Object* jsb, const char* callback, const se::ValueArray& arguments, bool& handled);
bool set_native_pointer_raw_field(se::Object* owner, const char* field, const se::Value& value);
