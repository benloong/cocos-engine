/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include "bindings/jswrapper/config.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <v8.h>
    #include <functional>
    #include <vector>
namespace se {
class Object;
class State;
class Value;
} // namespace se
namespace cc {
class Component;
class Root;
namespace scene {
class Model;
class Light;
}
}
bool configure_native_root_pool_views(cc::Root *root, se::Object *wrapper);
void retain_native_root_pool_view(cc::Root *root, cc::scene::Model *model);
void retain_native_root_pool_view(cc::Root *root, cc::scene::Light *light);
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
bool adapt_native_model_constructor(se::Object* receiver, se::Object* method, bool& handled);
namespace cc::bindings {
enum class WrapperCleanup;
// Shared backend operations for legacy runtime calls with raw script values.
struct NativeNodeViewCompatibility {
    using Value = v8::Local<v8::Value>;
    using Arguments = std::vector<Value>;
    bool (*read)(Value receiver, Value key, Value &result);
    bool (*write)(Value receiver, Value key, Value value);
    bool (*call)(Value method, Value receiver, const Arguments &arguments, Value &result);
    bool (*input)(const char *method, Arguments arguments, Value &result);
    bool (*define)(Value owner, Value key, v8::Local<v8::Object> descriptor);
    bool (*dataField)(Value owner, const char *field, Value value);
    bool (*iterate)(Value iterable, const std::function<bool(Value)> &visit);
};
const NativeNodeViewCompatibility &nativeNodeViewCompatibility();
bool tagNativeNodeViewMethod(v8::Local<v8::Function> method, v8::Local<v8::Array> data);
void publishSharedNodeRuntimeTypes(const se::Value &legacy, const se::Value &vec3,
                                   const se::Value &quat, const se::Value &valueType);
} // namespace cc::bindings
bool configure_native_node_views(v8::Local<v8::Object> metadata, v8::Local<v8::Value>& response, bool generatedFirst);
enum class DirectorAssetOperation { PERSISTENT_SCENE_CHANGED,
                                    RELEASE_SCENE_ASSETS,
                                    SET_PERSISTENT_REFERENCE,
                                    PURGE };
bool adapt_native_director_assets(DirectorAssetOperation operation, const se::Value& first, const se::Value& second);
bool finish_native_component_wrapper(se::Object* receiver, cc::bindings::WrapperCleanup stage, se::Object* owner, bool& handled);
bool invoke_native_canvas_view(se::Object* receiver, unsigned phase, bool& handled);
bool is_native_component_hierarchy_getter(v8::Local<v8::Value> method);
bool get_native_vec2_constructor_target(v8::Local<v8::Value> constructor, v8::Local<v8::Value>& target);
bool emit_native_director_event(v8::Local<v8::Value> method, v8::Local<v8::Value> type,
                                v8::Local<v8::Array> arguments, bool& handled);
#endif
