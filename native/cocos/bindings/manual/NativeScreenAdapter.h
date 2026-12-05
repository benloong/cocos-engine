/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include "bindings/jswrapper/config.h"
bool register_native_screen_adapter_methods();
#if defined(CC_NATIVE_DIRECTOR)
namespace cc {
struct ViewResize;
}
// Synchronize the binding's dimension views. Never emit a script event here.
void project_native_window_resize(double cssWidth, double cssHeight, const cc::ViewResize *layout);
#endif
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <v8.h>
    #include <vector>
// Existing PAL prototype identities only; no ScreenAdapter type is exported.
bool install_native_screen_adapter_methods(v8::Local<v8::Object> metadata);
bool install_native_screen_facade_methods(v8::Local<v8::Object> metadata);
bool install_native_view_methods(v8::Local<v8::Object> metadata);
bool default_native_screen_pixel_ratio(v8::Local<v8::Object> screen);
bool invoke_native_window_method(v8::Local<v8::Value> owner, v8::Local<v8::Value> method,
                                 const std::vector<v8::Local<v8::Value>>& arguments,
                                 v8::Local<v8::Value>& result, bool& handled);
#endif
