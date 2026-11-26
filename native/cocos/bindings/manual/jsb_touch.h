/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
namespace se { class Object; class Value; }
namespace cc::input { class Touch; }
bool register_native_touch(se::Object* directorClass);
cc::input::Touch* get_native_touch(se::Object* object);
bool has_native_touch_id(se::Object* object);
bool has_native_touch_location(se::Object* object);
bool native_touch_to_se(cc::input::Touch* touch, se::Value& value);
