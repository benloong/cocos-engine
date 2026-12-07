/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include "bindings/jswrapper/config.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <v8.h>
    #include <vector>
bool invoke_native_pointer_dispatcher_method(v8::Local<v8::Value> receiver, v8::Local<v8::Value> method,
                                             const std::vector<v8::Local<v8::Value>>& arguments,
                                             v8::Local<v8::Value>& result, bool& handled);
// Keep the registered native fast path synchronized when a default public
// prototype method is replaced during binding bootstrap.
bool refresh_native_pointer_location(v8::Local<v8::Object> prototype, v8::Local<v8::Value> previous, v8::Local<v8::Value> replacement);
#endif
namespace se {
class Object;
}
namespace se {
class Value;
}
namespace cc {
class Node;
}
namespace cc {
struct PointerEvent;
}
bool initialize_pointer_touch_view(cc::PointerEvent& event, se::Object* object);
bool register_pointer_dispatcher(se::Object* directorClass);
bool remember_native_pointer_transform_methods(se::Object* global);
bool bind_pointer_touch_views(se::Object* eventTouchPrototype, se::Object* processorPrototype);
bool bind_pointer_node_views(se::Object* nodePrototype, se::Object* processorPrototype);
// handled=false permits the compatibility path. handled=true with a false
// return is an entered failure: never fall back or continue in script.
bool clean_native_pointer_processor(cc::Node* node, se::Object* processor, bool& handled);
bool native_pointer_needs_script_route(cc::Node* node);
bool dispatch_script_pointer_event(const se::Value& value, bool& next);
