/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
namespace se {
class Object;
}
bool register_native_pointer_constructors(se::Object* publicNamespace);
#include "bindings/jswrapper/config.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include "v8.h"
// Only unwrap our private, trap-free constructor target for metadata checks.
// Arbitrary user proxies must retain their observable traps/fallback behavior.
v8::Local<v8::Value> native_pointer_constructor_target(v8::Local<v8::Value> value);
#endif
