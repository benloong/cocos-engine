/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
namespace se { class Object; }
// Binding-private setup for existing public prototypes, not script exports.
bool configure_native_pointer_math(se::Object* touch, se::Object* vec2);
bool configure_native_pointer_view();
bool install_native_pointer_events(se::Object* event, se::Object* mouse, se::Object* touch);
