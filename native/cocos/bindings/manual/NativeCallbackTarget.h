/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include "bindings/jswrapper/config.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
#include <v8.h>
namespace se { class Object; }
// Binding-private kernel. No CallbackInfo/List class is exported to scripts.
bool configure_native_callback_target(se::Object* defaults, v8::Local<v8::Object> prototype);
bool install_native_callback_target(v8::Local<v8::Object> owner);
bool invoke_native_callback_target(v8::Local<v8::Object> owner, v8::Local<v8::Value> method,
                                   int count, v8::Local<v8::Value>* arguments, bool& handled);
v8::Local<v8::Value> native_callback_purge_method();
v8::Local<v8::Value> native_callback_emit_method();
#endif
