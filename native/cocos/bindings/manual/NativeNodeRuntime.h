/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include "bindings/jswrapper/config.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <v8.h>
    #include <vector>
namespace se {
class Object;
class State;
class Value;
} // namespace se
namespace cc {
class Component;
}
// Binding-private setup and dispatch. These functions are not script exports.
cc::Component* get_native_bound_component(se::Object* receiver);
void observe_native_pipeline_script(int scriptId, const char* source, size_t length);
bool register_native_builtin_2d_binding(se::Object *jsb);
bool register_native_geometry_binding(se::Object *jsb);
bool register_native_canvas_dimensions_binding(se::Object *jsb);
bool register_native_model_constructor_binding(se::Object *jsb);
void remember_native_geometry_view(se::Object* prototype, se::Object* fields);
bool register_native_node_runtime_method(se::Object* owner, const char* name, bool (*callback)(se::State&), bool instance = false, bool (*receiverCheck)(se::Object*) = nullptr);
bool remember_native_root_factories();
bool remember_native_pipeline_math(se::Object* global);
bool remember_native_render_frame_methods(se::Object* global);
bool is_native_frame_callback_bridge(se::Object* callback);
bool install_native_pool_lifecycle(se::Object* manager, se::Object* shrink, se::Value* update, se::Value* shrinkManager, bool registered);
bool adapt_native_model_constructor(se::Object* receiver, se::Object* method, bool& handled);
bool configure_native_node_runtime(v8::Local<v8::Object> metadata, v8::Local<v8::Value>& runtime, se::Value& nodeNamespace);
bool initialize_native_node_runtime_views(se::Object* owner);
bool create_native_node_children_accessors(se::Value& getter, se::Value& setter);
bool configure_native_node_views(v8::Local<v8::Object> metadata, v8::Local<v8::Value>& response, bool generatedFirst);
bool install_legacy_native_scene_loading(const se::Value& prototype, const se::Value& descriptors, const se::Value& loading);
bool adapt_native_director_assets(unsigned operation, const se::Value& first, const se::Value& second, bool& handled);
bool finish_native_component_wrapper(se::Object* receiver, const char* stage, se::Object* owner, bool& handled);
bool invoke_native_canvas_view(se::Object* receiver, unsigned phase, bool& handled);
bool invoke_native_node_runtime_method(v8::Local<v8::Value> receiver, v8::Local<v8::Value> method,
                                       const std::vector<v8::Local<v8::Value>>& arguments, v8::Local<v8::Value>& result, bool& handled);
bool get_native_node_runtime_field(v8::Local<v8::Value> receiver, const char* name, v8::Local<v8::Value>& result, bool& handled);
bool is_native_component_hierarchy_getter(v8::Local<v8::Value> method);
bool get_native_vec2_constructor_target(v8::Local<v8::Value> constructor, v8::Local<v8::Value>& target);
bool emit_native_director_event(v8::Local<v8::Value> method, v8::Local<v8::Value> type,
                                v8::Local<v8::Array> arguments, bool& handled);
#endif
