/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
namespace se {
class Object;
class Value;
} // namespace se
namespace cc::input {
class Touch;
}
bool register_native_touch();
bool configure_native_touch_vectors(se::Object* vec2Prototype);
cc::input::Touch* get_native_touch(se::Object* object);
bool has_native_touch_id(se::Object* object);
bool has_native_touch_location(se::Object* object);
bool has_native_touch_update(se::Object* object);
bool has_native_touch_expiry(se::Object* object);
bool native_touch_creation_is_default();
void set_native_touch_peer_observer(void (*observer)(cc::input::Touch*, se::Object*));
bool native_touch_to_se(cc::input::Touch* touch, se::Value& value);
