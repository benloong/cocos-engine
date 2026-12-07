/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include "bindings/jswrapper/config.h"
namespace se {
class Value;
}
namespace cc::bindings {
bool instantiate(const se::Value &source, const se::Value &parent, se::Value &result);
}
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <v8.h>
    #include <functional>
    #include <vector>
namespace se {
class Object;
class State;
} // namespace se
namespace cc {
class Component;
}
// Binding-private setup and dispatch. These functions are not script exports.
cc::Component* get_native_bound_component(se::Object* receiver);
bool register_native_node_runtime_method(se::Object* owner, const char* name, bool (*callback)(se::State&), bool instance = false, bool (*receiverCheck)(se::Object*) = nullptr);
namespace cc::bindings {
bool initializeNativeNodeScriptTypes();
} // namespace cc::bindings
bool emit_native_director_event(v8::Local<v8::Value> method, v8::Local<v8::Value> type,
                                v8::Local<v8::Array> arguments, bool& handled);
#endif
