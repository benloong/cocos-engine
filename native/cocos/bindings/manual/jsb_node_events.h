/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once
#include <cstddef>
#include "bindings/jswrapper/config.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <v8.h>
    #include <vector>
bool invoke_native_node_processor_method(v8::Local<v8::Value> receiver, v8::Local<v8::Value> method,
                                         const std::vector<v8::Local<v8::Value>>& arguments,
                                         v8::Local<v8::Value>& result, bool& handled);
bool install_native_node_event_apis(v8::Local<v8::Object> metadata);
#endif
namespace se {
class Object;
}
namespace se {
class Value;
}
namespace cc {
class Node;
struct NodeEvent;
} // namespace cc
namespace cc {
struct PointerEvent;
}
using NativeNodeEventListener = void (*)(cc::Node*);
bool register_node_events(se::Object* nodeClass, const NativeNodeEventListener* listeners = nullptr);
void bind_node_event_prototypes(se::Object* event, se::Object* mouse, se::Object* touch);
bool bind_node_event_processor(se::Object* processor);
bool cache_ui_transform_anchor_view(se::Object* owner, se::Object* anchor);
bool dispatch_bound_node_event(cc::Node* node, cc::NodeEvent& event, const se::Value& value, bool& scriptFailed);
bool ensure_pointer_event_view(cc::PointerEvent& event, se::Value& value);
bool existing_pointer_event_view(cc::PointerEvent& event, se::Value& value);
bool select_pointer_input_touch(cc::PointerEvent& event, size_t index);
bool pointer_original_touch_view(cc::PointerEvent& event, se::Value& value);
bool read_pointer_event_view(cc::PointerEvent& event, const se::Value& value);
bool ensure_bound_node_event_view(cc::NodeEvent& event, se::Value& value);
bool read_bound_node_event_view(cc::NodeEvent& event, const se::Value& value);
