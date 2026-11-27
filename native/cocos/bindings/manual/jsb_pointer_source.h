/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include <cstddef>
namespace se {
class Object;
class Value;
} // namespace se
bool register_native_pointer_source(se::Object* directorClass);
// handled=false selects the existing source adapter before consuming a packet.
bool dispatch_native_pointer_source(se::Object* owner, const se::Value& method, const se::Value& type,
                                    const se::Value& payload, const se::Value& window, bool touch, bool& handled);
bool dispatch_native_pointer_cache_entry(se::Object* owner, bool touch, size_t index, bool& handled);
