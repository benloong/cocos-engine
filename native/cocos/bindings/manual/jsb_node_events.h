/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once
namespace se { class Object; }
namespace se { class Value; }
namespace cc { class Node; struct NodeEvent; }
namespace cc { struct PointerEvent; }
bool register_node_events(se::Object *nodeClass);
bool dispatch_bound_node_event(cc::Node* node, cc::NodeEvent& event, const se::Value& value, bool& scriptFailed);
bool ensure_pointer_event_view(cc::PointerEvent& event, se::Value& value);
bool existing_pointer_event_view(cc::PointerEvent& event, se::Value& value);
