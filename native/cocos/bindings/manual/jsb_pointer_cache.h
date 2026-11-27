/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include <cstddef>
namespace se { class Object; class Value; }
bool register_native_pointer_cache(se::Object* directorClass);
enum class PointerCacheMode { NONE, NATIVE, SCRIPT };
PointerCacheMode native_pointer_cache_mode(se::Object* cache, bool touch, double& length);
bool native_pointer_cache_entry(se::Object* cache, bool touch, size_t index, se::Value& result);
bool native_pointer_cache_clear(se::Object* cache, bool touch, bool& handled);
bool native_pointer_cache_has_view(bool touch);
