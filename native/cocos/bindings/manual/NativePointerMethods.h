/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
namespace se {
class Object;
}
// Binding-private setup for existing public prototypes, not script exports.
bool configure_native_pointer_math(se::Object* touch, se::Object* vec2);
se::Object* native_pointer_vec2_prototype();
bool configure_native_pointer_view(se::Object *view);
bool install_native_pointer_events(se::Object* event, se::Object* mouse, se::Object* touch);
#include "bindings/jswrapper/config.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <v8.h>
// Binding-private operators shared by event math and cache compatibility views.
bool compare_native_pointer_values(v8::Local<v8::Value> a, v8::Local<v8::Value> b, int& order, bool& unordered);
bool increment_native_pointer_value(v8::Local<v8::Value> value, v8::Local<v8::Value>& result);
bool decrement_native_pointer_value(v8::Local<v8::Value> value, v8::Local<v8::Value>& result, v8::Local<v8::Value>* previous = nullptr);
bool negate_native_pointer_value(v8::Local<v8::Value> value, v8::Local<v8::Value>& result);
bool subtract_native_pointer_values(v8::Local<v8::Value> a, v8::Local<v8::Value> b, v8::Local<v8::Value>& result);
bool add_native_pointer_values(v8::Local<v8::Value> a, v8::Local<v8::Value> b, v8::Local<v8::Value>& result);
bool divide_native_pointer_values(v8::Local<v8::Value> a, v8::Local<v8::Value> b, v8::Local<v8::Value>& result);
bool multiply_native_pointer_values(v8::Local<v8::Value> a, v8::Local<v8::Value> b, v8::Local<v8::Value>& result);
bool bitwise_native_pointer_values(v8::Local<v8::Value> a, v8::Local<v8::Value> b, bool disjunction, v8::Local<v8::Value>& result);
bool native_pointer_property_key(v8::Local<v8::Value> value, v8::Local<v8::Name>& result);
#endif
