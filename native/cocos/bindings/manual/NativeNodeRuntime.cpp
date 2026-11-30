/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeNodeRuntime.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <algorithm>
    #include <array>
    #include <cmath>
    #include <cstring>
    #include <functional>
    #include <limits>
    #include <string_view>
    #include <unordered_set>
    #include "2d/components/Graphics.h"
    #include "2d/components/Label.h"
    #include "2d/components/RichText.h"
    #include "2d/components/Sprite.h"
    #include "2d/framework/Button.h"
    #include "2d/framework/Canvas.h"
    #include "2d/framework/Toggle.h"
    #include "2d/framework/ToggleContainer.h"
    #include "bindings/auto/jsb_2d_auto.h"
    #include "bindings/auto/jsb_assets_auto.h"
    #include "bindings/auto/jsb_scene_auto.h"
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativeCallbackStorage.h"
    #include "bindings/manual/NativeCallbackTarget.h"
    #include "bindings/manual/NativeComponentOwnership.h"
    #include "bindings/manual/NativeEventScope.h"
    #include "bindings/manual/NativePipelineInflater.h"
    #include "bindings/manual/NativePointerMethods.h"
    #include "bindings/manual/NativePrefabPlan.h"
    #include "bindings/manual/jsb_conversions.h"
    #include "bindings/manual/jsb_frame_maintenance.h"
    #include "bindings/manual/jsb_node_events.h"
    #include "bindings/manual/jsb_node_shell.h"
    #include "bindings/manual/jsb_pointer_dispatcher.h"
    #include "bindings/manual/jsb_scheduler.h"
    #include "bindings/manual/jsb_systems.h"
    #include "core/Director.h"
    #include "core/Root.h"
    #include "core/assets/Material.h"
    #include "core/assets/Prefab.h"
    #include "core/component/ScriptComponent.h"
    #include "core/data/Object.h"
    #include "core/scene-graph/Node.h"
    #include "core/scene-graph/NodeCloneContext.h"
    #include "core/scene-graph/NodeCloneTopology.h"
    #include "core/scene-graph/NodeScriptTransformState.h"
    #include "scene/DirectionalLight.h"
    #include "scene/ReflectionProbe.h"
    #include "scene/ReflectionProbeManager.h"
    #include "scene/SpotLight.h"

namespace {
using Value = v8::Local<v8::Value>;
using Object = v8::Local<v8::Object>;
using Arguments = std::vector<Value>;
enum Method { FIELD,
              COORDINATE_GET,
              COORDINATE_SET,
              VECTOR_GET,
              VECTOR_SET,
              UI_TRANSFORM,
              MASKS_GET,
              MASKS_SET,
              ENABLED,
              SET_ENABLED,
              REATTACH,
              DESTROY,
              COORDINATE_INSTALL,
              NODE_CTOR,
              CHILDREN_GET,
              CHILDREN_SET,
              NO_SETTER,
              UI_TRANSFORM_GET,
              UI_TRANSFORM_SET,
              UI_COMPONENT_GET,
              UI_COMPONENT_SET,
              UI_OPACITY_SET,
              UI_OPACITY_GET,
              UI_LOCAL_GET,
              UI_LOCAL_SET,
              VIEW_GET,
              VIEW_SET,
              BUFFER_GET,
              BUFFER_SET,
              BIT_GET,
              BIT_SET,
              GET_COMPONENT,
              GET_COMPONENTS,
              GET_CHILD_COMPONENT,
              GET_CHILD_COMPONENTS,
              FIND_COMPONENT,
              FIND_COMPONENTS,
              FIND_CHILD_COMPONENT,
              FIND_CHILD_COMPONENTS,
              COMPONENT_SNAPSHOT,
              COMPONENT_RESTORE_SET,
              COMPONENT_RESTORE_READ,
              COMPONENT_RESTORE_MOUNT,
              COMPONENT_RESTORE_COMMIT,
              COMPONENT_RESTORE_SCOPE,
              COMPONENT_RESTORE_VALID,
              COMPONENT_RESTORE_FILTER,
              COMPONENT_WRITABLE,
              COMPONENT_WRITABLE_EDIT,
              COMPONENT_CLASS_DIRECT,
              COMPONENT_CLASS_ASSERT,
              NODE_INSTANTIATE,
              VALUE_TYPE_SET,
              CAMERA_VIEW_GET,
              CAMERA_VIEW_SET,
              CAMERA_SHELL_METHOD,
              CAMERA_POST_GET,
              CAMERA_POST_SET,
              COLOR_TO_BITS,
              COLOR_EQUALS,
              RECT_SET_VALUE,
              RECT_EQUALS,
              RECT_CONSTRUCT,
              RECT_FACTORY,
              CAMERA_COORDINATE,
              CAMERA_RAY_CREATE,
              CAMERA_RAY_TYPE,
              NODE_WORLD_POSITION,
              UI_SPACE_CONVERT,
              UI_BOUNDS,
              RENDER_CAMERA_COORDINATE,
              COORDINATE_VECTOR_SET,
              RENDERER_RESTORE,
              RENDERER_RESTORE_COLOR,
              SPRITE_RESTORE_FRAME,
              LABEL_RESTORE_FONT,
              LABEL_RESTORE_ACQUIRE,
              LABEL_RESTORE_RELEASE,
              RICH_RESTORE_FONT,
              RENDERER_PRIORITY_GET,
              RENDERER_PRIORITY_SET,
              RENDERER_STRING_SET,
              VEC2_CONSTRUCT,
              VEC2_FACTORY,
              VEC2_CLONE,
              VEC2_EQUALS,
              VEC2_STATIC_EQUALS,
              VEC2_STRICT_EQUALS,
              VEC2_STATIC_STRICT_EQUALS,
              VEC3_CONSTRUCT,
              VEC3_FACTORY,
              VEC3_CLONE,
              VEC3_EQUALS,
              VEC3_STATIC_EQUALS,
              VEC3_STRICT_EQUALS,
              VEC3_STATIC_STRICT_EQUALS,
              VEC3_STATIC_OPERATION,
              VEC3_INTERPOLATION,
              SPRITE_PUBLIC_GET,
              SPRITE_PUBLIC_SET,
              SPRITE_PUBLIC_CLAMP_SET,
              SPRITE_PUBLIC_FRAME_SET,
              SPRITE_PUBLIC_CENTER_GET,
              SPRITE_PUBLIC_CENTER_SET,
              SPRITE_PUBLIC_ATLAS,
              SPRITE_PUBLIC_MATERIAL_SET,
              SPRITE_PUBLIC_MATERIAL_SYNC,
              SPRITE_PUBLIC_REFRESH,
              LABEL_PUBLIC_GET,
              LABEL_PUBLIC_FIELD_SET,
              LABEL_PUBLIC_BACKEND_GET,
              LABEL_PUBLIC_BACKEND_SET,
              LABEL_PUBLIC_TEXT_SET,
              LABEL_PUBLIC_FONT_SET,
              LABEL_PUBLIC_SYSTEM_SET,
              LABEL_PUBLIC_CACHE_SET,
              LABEL_PUBLIC_VALUE_SET,
              LABEL_PUBLIC_FRAME_GET,
              LABEL_PUBLIC_BMFONT_SIZE,
              LABEL_PUBLIC_UPDATE,
              LABEL_PUBLIC_ENTITY_COLOR,
              LABEL_PUBLIC_MATERIAL_SET,
              LABEL_PUBLIC_EMPTY_GET,
              GRAPHICS_PUBLIC_GET,
              GRAPHICS_PUBLIC_IMPL_GET,
              GRAPHICS_PUBLIC_IMPL_SET,
              GRAPHICS_PUBLIC_ENSURE,
              GRAPHICS_PUBLIC_STYLES,
              GRAPHICS_PUBLIC_PATH,
              GRAPHICS_PUBLIC_CLEAR,
              GRAPHICS_PUBLIC_FILL_RECT,
              GRAPHICS_PUBLIC_DRAW,
              GRAPHICS_PUBLIC_VALUE_SET,
              GRAPHICS_PUBLIC_COLOR_SET,
              GRAPHICS_PUBLIC_MATERIAL_SET,
              GRAPHICS_PUBLIC_MATERIAL_UPDATE,
              GRAPHICS_PUBLIC_RESTORE,
              GRAPHICS_PUBLIC_FLUSH,
              GRAPHICS_PUBLIC_WARN,
              SCENE_CTOR,
              SCENE_GLOBAL_GET,
              SCENE_GLOBAL_SET,
              SCENE_RENDER_GET,
              COMPONENT_NODE_GET,
              COMPONENT_NODE_SET,
              COMPONENT_ENABLED_GET,
              COMPONENT_ENABLED_SET,
              COMPONENT_HIERARCHY_GET,
              RICH_PRE_DESTROY,
              LABEL_PRE_DESTROY,
              RICH_LISTEN_ADD,
              RICH_LISTEN_REMOVE,
              RICH_LISTEN_CHANGE,
              COMPONENT_EFFECTIVE_GET,
              COMPONENT_EFFECTIVE_SET,
              COMPONENT_FLAGS_GET,
              COMPONENT_FLAGS_SET,
              UI_CTOR,
              CONTROL_COLOR_GET,
              CONTROL_COLOR_SET,
              CONTROL_NODE_METHOD,
              CONTROL_METHOD,
              CONTROL_HANDLER_EMIT,
              CONTROL_HANDLERS_EMIT,
              CONTROL_HANDLER_GENERATE,
              CONTROL_HANDLER_NAME_GET,
              CONTROL_HANDLER_NAME_SET,
              CONTROL_HANDLER_NAME_ID,
              CONTROL_HANDLER_ID_NAME,
              CONTROL_CLASS_NAME,
              PUBLIC_CLASS_QUERY,
              PUBLIC_VALIDITY,
              PUBLIC_UTILITY_APPLY,
              PUBLIC_UTILITY_CONSTRUCT,
              EVENT_HANDLER_CONSTRUCT,
              CLONE_INSTANTIATE,
              CLONE_DO_INSTANTIATE,
              CLONE_NESTED,
              CLONE_CHILDREN,
              UI_BACKEND_CALL,
              UI_OPACITY_VALUE_GET,
              UI_OPACITY_VALUE_SET,
              COLOR_GET,
              COLOR_SET,
              COLOR_SET_VALUE,
              COLOR_CLONE,
              COLOR_FROM_BITS,
              COLOR_CONSTRUCT,
              COLOR_FACTORY,
              COLOR_FROM_HEX,
              RECT_CLONE,
              COLOR_VIEW_CREATE,
              COLOR_VIEW_WRITE,
              COLOR_VIEW_DETACH,
              COLOR_VIEW_GET,
              COLOR_VIEW_SET,
              COLOR_VIEW_METHOD,
              COLOR_OWNER_GET,
              COLOR_OWNER_SET,
              COLOR_PUBLIC_GET,
              COLOR_PUBLIC_SET,
              ENTITY_SHARED_BUFFER,
              MASK_FIELD_GET,
              MASK_FIELD_SET,
              SPRITE_CTOR,
              SPRITE_FRAME_GET,
              SPRITE_FRAME_SET,
              SPRITE_ATLAS_GET,
              SPRITE_ATLAS_SET,
              SPRITE_CENTER_BIND,
              SPRITE_CENTER_RELEASE,
              SPRITE_CENTER_GET,
              SPRITE_CENTER_SET,
              MATERIAL_BIND,
              MATERIAL_SYNC,
              MATERIAL_RELEASE,
              MATERIAL_PARENT_GET,
              MATERIAL_OWNER_GET,
              MATERIAL_VIEW,
              MATERIAL_VIEW_DEFINE,
              MATERIAL_VIEW_DELETE,
              MATERIAL_GET_SHARED,
              MATERIAL_SET_SHARED,
              MATERIAL_GET_INSTANCE,
              MATERIAL_SET_INSTANCE,
              MATERIAL_GET_RENDER,
              MATERIAL_SHARED_GET,
              MATERIAL_SHARED_SET,
              MATERIAL_INSTANCES_GET,
              MATERIAL_INSTANCES_SET,
              MATERIAL_PASSES_UPDATE,
              ASSET_CTOR,
              MATERIAL_CTOR,
              MATERIAL_INSTANCE_CTOR,
              ASSET_DERIVED_CTOR,
              ASSET_CACHE_GET,
              ASSET_CACHE_UPDATE,
              ASSET_SCENE_GET,
              ASSET_SCENE_SET,
              ASSET_METHOD_GET,
              ASSET_METHOD_SET,
              MATERIAL_PASSES_GET,
              MATERIAL_LOADED,
              MATERIAL_REBUILD,
              MATERIAL_INSTANCE_DESTROY,
              ASSET_NOOP,
              ASSET_URL_GET,
              ASSET_TO_STRING,
              ASSET_FILE_GET,
              ASSET_FILE_SET,
              ASSET_REF_GET,
              ASSET_ADD_REF,
              ASSET_DEC_REF,
              IMAGE_BITMAP_FEATURE,
              IMAGE_PLATFORM_FEATURE,
              IMAGE_NATIVE_GET,
              IMAGE_NATIVE_SET,
              IMAGE_DATA_GET,
              IMAGE_WIDTH_GET,
              IMAGE_HEIGHT_GET,
              IMAGE_RESET,
              IMAGE_SYNC,
              IMAGE_RAW_ASSET,
              IMAGE_DESTROY,
              TEXTURE_UPLOAD,
              TEXTURE_AFTER_IMAGE,
              TEXTURE_INIT_DEFAULT,
              TEXTURE_LOADED,
              TEXTURE_IMAGE_GET,
              TEXTURE_IMAGE_SET,
              TEXTURE_MIPMAPS_GET,
              TEXTURE_MIPMAPS_SET,
              TEXTURE_DESTROY,
              ASSET_DEPENDENCIES_GET,
              ASSET_CACHE_HAS,
              ASSET_CACHE_LOOKUP,
              ASSET_OBJECT_DESTROY,
              ASSET_LEGACY_DESTROY,
              ASSET_ROOT_BATCHER,
              ROOT_CTOR,
              ROOT_INIT,
              ROOT_PIPELINE_ON,
              ROOT_PIPELINE_ONCE,
              SETTINGS_QUERY,
              WIDGET_BOOTSTRAP,
              WIDGET_PUBLIC_GET,
              WIDGET_PUBLIC_SET,
              WIDGET_PUBLIC_CALL,
              DYNAMIC_ATLAS_INIT,
              CONSTANT_GET,
              ROOT_SET_PIPELINE,
              ROOT_CREATE_BATCHER,
              ROOT_BATCH_ADD,
              ROOT_BATCH_SORT,
              PIPELINE_CREATE,
              PIPELINE_INIT,
              PIPELINE_DESTROY,
              PIPELINE_PASS,
              PIPELINE_SUBPASS,
              PIPELINE_PHASE,
              PIPELINE_COMPLETE,
              PIPELINE_SET_BUILDER,
              PIPELINE_GET_BUILDER,
              DIAGNOSTIC_CALL,
              DIAGNOSTIC_ASSERT,
              DIAGNOSTIC_ID,
              DIAGNOSTIC_ASSERT_FAILURE,
              DIAGNOSTIC_EMPTY,
              OBJECT_DESTROY_IMMEDIATE,
              FRAME_PRE_DESTROY,
              ATLAS_PRE_DESTROY,
              BITMAP_CLEAR,
              RELEASE_MANAGER_GET,
              RELEASE_IGNORED_ADD,
              RELEASE_INIT,
              RELEASE_TRY,
              RELEASE_PENDING,
              RELEASE_PENDING_ITEM,
              RELEASE_FREE,
              ASSET_VALID,
              ASSET_CACHE_ADD,
              ASSET_CACHE_REMOVE,
              ASSET_CACHE_CLEAR,
              ASSET_CACHE_FOREACH,
              ASSET_CACHE_FIND,
              ASSET_CACHE_COUNT,
              DEPENDENCY_REMOVE,
              BUNDLE_INFO,
              BUNDLE_CONFIG,
              BUNDLE_NAME,
              CONFIG_INFO,
              URL_WITH_UUID,
              URL_BUNDLE_MATCH,
              RELEASE_NEXT_TICK,
              RELEASE_NEXT_TICK_CALLBACK,
              RELEASE_TIMER,
              RELEASE_RAF_CALLBACK,
              RELEASE_PERSIST_ADD,
              RELEASE_PERSIST_REMOVE,
              RELEASE_SCENE,
              RELEASE_SCENE_COMPAT,
              RELEASE_ALL,
              RELEASE_ALL_ITEM,
              SCHEDULER_ENSURE,
              SCHEDULER_PUBLIC,
              SCHEDULER_TRACK,
              SCHEDULER_ENABLE_TARGET,
              SCHEDULER_NEXT_ID,
              SYSTEM_GET,
              VIEW_MEMBER_GET,
              SYSTEM_SET,
              SYSTEM_SORT,
              SYSTEM_EMPTY,
              DIRECTOR_TICK,
              DIRECTOR_REGISTER,
              DIRECTOR_UNREGISTER,
              DIRECTOR_SYSTEM_FIND,
              DIRECTOR_SYSTEM_MATCH,
              DIRECTOR_SET_SCHEDULER,
              DIRECTOR_INIT,
              DIRECTOR_SETUP_PIPELINE,
              DIRECTOR_FLAG,
              DIRECTOR_NATIVE_GET,
              DIRECTOR_NATIVE_SET,
              DIRECTOR_CONTROL,
              DIRECTOR_PERSIST_ADD,
              DIRECTOR_PERSIST_REMOVE,
              DIRECTOR_PERSIST_VIEW,
              DIRECTOR_PERSIST_QUERY,
              DIRECTOR_SCENE_IMMEDIATE,
              DIRECTOR_SCENE_DEFERRED,
              DIRECTOR_SCENE_LATER,
              DIRECTOR_SCENE_BEFORE,
              DIRECTOR_SCENE_AFTER,
              DIRECTOR_SCENE_LOAD,
              DIRECTOR_SCENE_PRELOAD,
              DIRECTOR_SCENE_BUNDLE,
              DIRECTOR_SCENE_LOADED,
              DIRECTOR_LOADING_GET,
              DIRECTOR_LOADING_SET,
              DIRECTOR_ROOT_GET,
              DIRECTOR_ROOT_SET,
              ROOT_MODEL_CREATE,
              ROOT_LIGHT_CREATE,
              ROOT_MODEL_DESTROY,
              ROOT_LIGHT_DESTROY,
              ROOT_LIGHT_RECYCLE,
              MODEL_VIEW_CTOR,
              CONTAINER_ADD,
              CONTAINER_REMOVE,
              SCALABLE_DESTROY,
              POOL_DESTROY,
              POOL_ALLOC,
              POOL_FREE,
              POOL_FREE_ARRAY,
              POOL_SHRINK,
              POOL_CONSTRUCT,
              FRAME_MAINTENANCE_UPDATE,
              FRAME_MAINTENANCE_SHRINK,
              SCENE_LOAD,
              SCENE_BATCH,
              NODE_BATCH,
              NODE_SYNC,
              DIRECTOR_EVENT_ON,
              DIRECTOR_EVENT_OFF,
              DIRECTOR_EVENT_HAS,
              DIRECTOR_EVENT_REMOVE,
              DIRECTOR_EVENT_CLEAR,
              DIRECTOR_EVENT_EMIT,
              DIRECTOR_EVENT_CALLBACK,
              COMPONENT_ACTIVATION_DISPATCH,
              NODE_PARENT_GET,
              NODE_PARENT_SET,
              NODE_PUBLIC_PARENT_GET,
              NODE_PUBLIC_PARENT_SET,
              NODE_ADD_CHILD,
              NODE_HIERARCHY_METHOD,
              NODE_ACTIVE_SET,
              WINDOW_RESIZE_GET,
              WINDOW_RESIZE_SET,
              WINDOW_RESIZE_MARK,
              FRAMEWORK_FORCE,
              FRAMEWORK_SET_EDITOR,
              FRAMEWORK_GET_EDITOR,
              FRAMEWORK_RESIZE,
              FRAMEWORK_DEFAULT_RESIZE,
              FRAMEWORK_FLOAT_SUPPORT,
              DIRECTOR_BUILD_PIPELINE,
              ROOT_PIPELINE_CHANGED,
              ROOT_BUILD_CALLBACK,
              RENDER_SCENE_MAIN_GET,
              MATH_DATA,
              MATH_FIELD_GET,
              MATH_FIELD_SET,
              VEC2_SET_VALUE,
              BUILTIN_PIPELINE_SETUP,
              BUILTIN_PIPELINE_INIT,
              BUILTIN_CAMERA_PREVIEW,
              BUILTIN_CAMERA_PASSES,
              BUILTIN_CAMERA_CONFIG,
              BUILTIN_CAMERA_SETUP,
              BUILTIN_CAMERA_RESIZE,
              BUILTIN_PASS_COMPARE,
              BUILTIN_PASS_ORDER,
              BUILTIN_PASS_CONFIG,
              BUILTIN_PASS_RESIZE,
              BUILTIN_BLOOM_TEXTURE,
              BUILTIN_RENDER_SIMPLE,
              BUILTIN_RENDER_FORWARD,
              BUILTIN_RENDER_COMPARE,
              BUILTIN_RENDER_UI,
              BUILTIN_FORWARD_SETUP,
              BUILTIN_FORWARD_RADIANCE,
              BUILTIN_FORWARD_SINGLE,
              BUILTIN_FORWARD_MULTIPLE,
              BUILTIN_FORWARD_MAIN,
              BUILTIN_FORWARD_PLANAR,
              BUILTIN_LIGHT_CULL,
              BUILTIN_LIGHT_COMPARE,
              BUILTIN_LIGHT_MULTIPLE,
              BUILTIN_LIGHT_QUEUES,
              BUILTIN_LIGHT_QUEUE_BASE,
              BUILTIN_LIGHT_SPOT,
              BUILTIN_LIGHT_PASSES,
              BUILTIN_FORWARD_PROBES,
              BUILTIN_PROBES_GET,
              BUILTIN_POST_SETUP,
              BUILTIN_POST_TONE,
              BUILTIN_POST_FXAA,
              BUILTIN_POST_FSR,
              BUILTIN_BLOOM_SETUP,
              BUILTIN_BLOOM_PASS,
              BUILTIN_BLOOM_KAWASE,
              BUILTIN_BLOOM_MIPMAP,
              BUILTIN_FORWARD_CSM,
              BUILTIN_FORWARD_REFLECTION,
              SDK_VECTOR_CLONE,
              SDK_VECTOR_STRING,
              SDK_VECTOR_SCALE,
              SDK_VECTOR_ADD,
              SDK_VECTOR_SUBTRACT,
              SDK_RGBE_PACK,
              NATIVE_GEOMETRY_CACHE_GET,
              NATIVE_GEOMETRY_CACHE_SET,
              NATIVE_GEOMETRY_BUFFER,
              NATIVE_GEOMETRY_SCALAR_GET,
              NATIVE_GEOMETRY_SCALAR_SET,
              GEOMETRY_SPHERE_SET,
              GEOMETRY_FIELD_GET,
              GEOMETRY_FIELD_SET,
              GEOMETRY_DOT,
              GEOMETRY_LENGTH,
              GEOMETRY_DISTANCE,
              GEOMETRY_MATRIX,
              GEOMETRY_AABB,
              GEOMETRY_PLANE,
              GEOMETRY_FRUSTUM,
              SCHEDULER_ASSERT,
              SCHEDULER_CONSTRUCT,
              SCHEDULER_CONSTRUCTOR_CALL,
              BASE_CONSTRUCT,
              BASE_CONSTRUCTOR_CALL,
              DIRECTOR_CONSTRUCT,
              DIRECTOR_CONSTRUCTOR_CALL,
              ID_BOOTSTRAP,
              SCHEDULER_MAP,
              NODE_PUBLIC_DESTROY,
              NODE_PUBLIC_IMMEDIATE,
              NODE_DESTROY_CHILDREN,
              SCHEDULER_UNSCHEDULE_ALL,
              SCHEDULER_UNSCHEDULE_PRIORITY,
              DIRECTOR_SCHEDULER_GET,
              DIRECTOR_SCHEDULER_SET,
              DIRECTOR_SCHEDULER_VIEW,
              RENDERER_PRE_DESTROY,
              SPRITE_PRE_DESTROY,
              UI_VIEW_GET,
              UI_VIEW_SET,
              UI_SCALAR_GET,
              UI_SCALAR_SET,
              UI_PRE_DESTROY,
              COMPONENT_INSTALL,
              COMPONENT_CLEAR,
              COMPONENT_DESTROY,
              COMPONENT_DESTROY_IMMEDIATE,
              COMPONENT_PRE_DESTROY,
              COMPONENT_FIELD_DESTRUCT,
              DESTRUCT_FIELDS,
              SCRIPT_COMPONENT_CONSTRUCT,
              NODE_ADD_COMPONENT,
              NODE_ADD_REQUIRED,
              COMPONENT_ACTIVATE,
              RENDERER_SHELL_PRE_DESTROY,
              GRAPHICS_SHELL_DESTROY,
              MASK_SHELL_DESTROY,
              GRAPHICS_MASK_SET,
              CANVAS_RESIZE,
              CANVAS_SYNC_VIEW,
              CANVAS_LISTEN_GET,
              CANVAS_LISTEN_SET,
              COMPONENT_NAME_GET,
              COMPONENT_NODE_CALL,
              COMPONENT_DEFAULT_ENABLED_SET,
              COMPONENT_RENDER_SCENE,
              COMPONENT_SCRIPT_ASSET,
              COMPONENT_LOAD_STATE,
              PREFAB_CTOR,
              PREFAB_DATA_GET,
              PREFAB_DATA_SET,
              PREFAB_COUNT_GET,
              PREFAB_COUNT_SET,
              PREFAB_VALIDATE,
              PREFAB_CREATE_NODE,
              PREFAB_COMPILE,
              PREFAB_DO_INSTANTIATE,
              PREFAB_INSTANTIATE,
              PREFAB_INIT_DEFAULT,
              PREFAB_ON_LOADED,
              PREFAB_SYNC_NODE,
              PREFAB_TARGET_OVERRIDES,
              PREFAB_MAP_COMPONENT,
              PREFAB_MAP_CHILD,
              PREFAB_EXPAND_INSTANCE,
              PREFAB_EXPAND_CHILD,
              PREFAB_EXPAND_NESTED,
              PREFAB_EXPAND_ENTRY,
              PREFAB_MOUNT_CHILDREN,
              PREFAB_MOUNT_COMPONENTS,
              PREFAB_REMOVE_COMPONENTS,
              PREFAB_PROPERTY_OVERRIDES,
              PREFAB_CONSTRUCT };
struct NativeMethod {
    se::Value function;
    bool (*callback)(se::State&);
    bool instance;
    bool (*receiverCheck)(se::Object*);
};
std::vector<NativeMethod> nativeMethods;
struct StrictMethod {
    se::Value function;
    se::Value data;
};
std::vector<StrictMethod> strictMethods;
std::array<se::Value, 10> runtimeGetters;
se::Value sharedProcessor, processorConstructor, uiProperties, vec3, quat, valueType;
se::Value reflectGet, reflectSet, reflectConstruct, reflectExtensible, reflectPreventExtensions, defineProperty, objectPrototype, arrayForEach, arrayIncludes;
se::Value legacy, nodeCtorFunction, viewNodeClass, classRegistry, serializationState, uiWarning, applyBuiltin, sceneNodeClass, legacySceneCtor;
se::Value componentState, uiSize, uiVec2, uiValueType, callBuiltin, booleanBuiltin;
se::Value fieldCleanup, originalClassTest, originalAttrsGet, originalInheritance, originalValue;
se::Value reflectPrototype, directorAllocator, directorServices;
se::Value componentColor, componentRect, componentValueType;
se::Value controlMetadata, controlEmitEvents;
se::Value cloneRuntime, cloneCleanup, cloneValueDescriptor, cloneNestedCallback, cloneChildrenCallback;
se::Value cloneDefaultFactories, cloneDefaultMath, cloneDefaultRecords;
se::Value cloneUIClass, cloneUIFactories;
se::Value cloneComponentFactories;
se::Value componentClasses, componentRestore, componentRestoreScope;
se::Value prefabRuntime;
uint64_t nativeAnonymousClass{0};
se::Value colorBindings, colorWrites;
se::Value maskFieldGet, maskFieldSet;
se::Value renderEntityClass;
se::Value spriteFrameGet, spriteFrameSet;
se::Value materialViews;
se::Value assetManagement, releaseTemps;
se::Value schedulerRuntime, schedulerClass, directorScheduler, nativeDirector, directorRootView;
se::Value sceneLoading;
se::Value diagnosticState;
v8::Global<v8::String> diagnosticErrorMapURL;
se::Value builtinPipelineRuntime;
struct BuiltinScriptRange {
    int id;
    int beginLine;
    int beginColumn;
    int endLine;
    int endColumn;
};
std::vector<BuiltinScriptRange> builtinPipelineScripts;
std::vector<int> geometryScripts;
struct NativeGeometryView {
    se::Value prototype;
    se::Value constructor;
    se::Value source;
    se::Value fields;
};
std::vector<NativeGeometryView> nativeGeometryViews;
bool builtinPipelineObserverCleanup{false};
bool nativeWindowResizeReady{false};
bool nativeWindowResizeForced{false};
bool fieldCleanupJIT = true;
bool nativeUILayoutSignals = false;
bool nativeComponentCleanup = false;
bool nativeObjectCleanup = false;
bool nativeCanvasView = false;
v8::Global<v8::Private> methodKey, directorConstructorKey, diagnosticFormattingKey;
v8::Global<v8::Private> rootPoolViewKey;
v8::Global<v8::Private> rootFactoryViewKey;
struct RootFactoryType {
    se::Class* type{nullptr};
    se::Value constructor;
    se::Value initialize;
    se::Value destroy;
};
std::array<RootFactoryType, 6> rootFactoryTypes;
const char* const fields[]{"_eventProcessor", "_uiProps", "_lpos", "_lrot", "_lscale", "_euler", "_sharedUint32Arr", "_sharedInt32Arr", "_sharedUint8Arr", "_sharedFloat32Arr"};

auto* isolate() { return v8::Isolate::GetCurrent(); }
auto context() { return isolate()->GetCurrentContext(); }
auto key(const char* name) { return v8::String::NewFromUtf8(isolate(), name).ToLocalChecked(); }
Value undefined() { return v8::Undefined(isolate()); }
Value js(const se::Value& value) { return value.toObject()->_getJSObject(); }
void root(Value value, se::Value& stored) {
    se::internal::jsToSeValue(isolate(), value, &stored);
    if (stored.isObject()) stored.setObject(stored.toObject(), true);
}
bool fail(const char* message) {
    isolate()->ThrowException(v8::Exception::TypeError(key(message)));
    return false;
}
bool truth(Value value) { return value->BooleanValue(isolate()); }
bool run(Object data, Value receiver, const Arguments& arguments, Value& result);
bool builtinPingPong(Value previous, Value prefix, Value id, Value& result);
bool assetGlobal(const char* name, Value& result);
bool tagged(Value method, Value& data) {
    data = undefined();
    return !method->IsFunction() || method->IsProxy() || methodKey.IsEmpty() || method.As<v8::Object>()->GetPrivate(context(), methodKey.Get(isolate())).ToLocal(&data);
}
bool own(Object object, const char* name, Value& result) {
    Value descriptor;
    return object->GetOwnPropertyDescriptor(context(), key(name)).ToLocal(&descriptor) && descriptor->IsObject() && descriptor.As<v8::Object>()->Get(context(), key("value")).ToLocal(&result);
}
bool get(Value receiver, Value name, Value& result) {
    if (receiver->IsObject() && !receiver->IsProxy() && name->IsString()) {
        Value descriptor, getter, data;
        if (!receiver.As<v8::Object>()->GetOwnPropertyDescriptor(context(), name.As<v8::String>()).ToLocal(&descriptor)) return false;
        if (descriptor->IsObject() && own(descriptor.As<v8::Object>(), "get", getter)) {
            if (!tagged(getter, data)) return false;
            if (data->IsArray()) return run(data.As<v8::Object>(), receiver, {}, result);
        }
    }
    Object object;
    if (!receiver->ToObject(context()).ToLocal(&object)) return false;
    v8::Local<v8::Name> property;
    if (!native_pointer_property_key(name, property)) return false;
    if (receiver->IsObject()) return object->Get(context(), property).ToLocal(&result);
    Value args[]{object, property, receiver};
    return js(reflectGet).As<v8::Function>()->Call(context(), undefined(), 3, args).ToLocal(&result);
}
bool get(Value receiver, const char* name, Value& result) { return get(receiver, key(name), result); }
bool set(Value receiver, Value name, Value value) {
    if (receiver->IsObject() && !receiver->IsProxy()) {
        v8::Local<v8::Name> property;
        if (!native_pointer_property_key(name, property)) return false;
        Value descriptor, setter, data, writable;
        if (!receiver.As<v8::Object>()->GetOwnPropertyDescriptor(context(), property).ToLocal(&descriptor)) return false;
        if (descriptor->IsObject()) {
            if (own(descriptor.As<v8::Object>(), "set", setter)) {
                if (!tagged(setter, data)) return false;
                if (data->IsArray()) {
                    Value ignored;
                    return run(data.As<v8::Object>(), receiver, {value}, ignored);
                }
            }
            if (own(descriptor.As<v8::Object>(), "writable", writable) && writable->IsTrue()) {
                const auto written = receiver.As<v8::Object>()->Set(context(), property, value);
                return written.IsJust() && (written.FromJust() || fail("Readonly Node runtime field"));
            }
        }
        if (receiver->IsTypedArray()) {
            const auto written = receiver.As<v8::Object>()->Set(context(), property, value);
            return written.IsJust() && (written.FromJust() || fail("Readonly Node runtime coordinate"));
        }
    }
    Object object;
    if (!receiver->ToObject(context()).ToLocal(&object)) return false;
    Value args[]{object, name, value, receiver}, written;
    return js(reflectSet).As<v8::Function>()->Call(context(), undefined(), 4, args).ToLocal(&written) && (written->IsTrue() || fail("Readonly Node runtime field"));
}
bool set(Value receiver, const char* name, Value value) { return set(receiver, key(name), value); }
bool call(Value method, Value receiver, const Arguments& arguments, Value& result) {
    if (method->IsProxy()) {
        for (const auto& entry : strictMethods)
            if (method->StrictEquals(js(entry.function))) return run(js(entry.data).As<v8::Object>(), receiver, arguments, result);
    }
    Value data;
    if (!tagged(method, data)) return false;
    if (data->IsArray()) return run(data.As<v8::Object>(), receiver, arguments, result);
    for (const auto& native : nativeMethods) {
        if (!method->StrictEquals(js(native.function))) continue;
        se::Value wrapped;
        if (native.instance) {
            auto* object = receiver->IsObject() && !receiver->IsProxy() ? se::internal::getPrivate(isolate(), receiver) : nullptr;
            if (!object || !object->getPrivateData()) break;
            if (native.receiverCheck ? !native.receiverCheck(object) : object->_getClass() != __jsb_cc_Node_class && object->_getClass() != __jsb_cc_Scene_class) break;
            se::internal::jsToSeValue(isolate(), receiver, &wrapped);
        }
        se::ValueArray values(arguments.size());
        for (size_t i = 0; i < arguments.size(); ++i) se::internal::jsToSeValue(isolate(), arguments[i], &values[i]);
        se::State state(native.instance ? wrapped.toObject() : nullptr, values);
        v8::TryCatch catcher(isolate());
        native.callback(state);
        if (catcher.HasCaught()) {
            catcher.ReThrow();
            return false;
        }
        se::internal::seToJsValue(isolate(), state.rval(), &result);
        return true;
    }
    bool handled;
    if (!invoke_native_node_processor_method(receiver, method, arguments, result, handled)) return false;
    if (handled) return true;
    if (!invoke_native_pointer_dispatcher_method(receiver, method, arguments, result, handled)) return false;
    if (handled) return true;
    if (!invoke_native_callback_method(receiver, method, arguments, result, handled)) return false;
    if (handled) return true;
    if (!project_native_callback_storage(receiver)) return false;
    for (const auto argument : arguments)
        if (!project_native_callback_storage(argument)) return false;
    if (!method->IsFunction()) return fail("Node runtime method is not callable");
    return method.As<v8::Function>()->Call(context(), receiver, static_cast<int>(arguments.size()), const_cast<Value*>(arguments.data())).ToLocal(&result);
}
bool dynamic(Value receiver, const char* name, Arguments arguments, Value& result) {
    Value method;
    return get(receiver, name, method) && call(method, receiver, arguments, result);
}
bool optional(Value receiver, const char* name, Arguments arguments, Value& result) {
    Value method;
    if (!get(receiver, name, method)) return false;
    result = undefined();
    return method->IsNullOrUndefined() || call(method, receiver, arguments, result);
}
bool globalNode(Value& result) {
    Value ns;
    return get(context()->Global(), "jsb", ns) && get(ns, "Node", result);
}
bool globalDirector(Value& result) {
    Value ns;
    return get(context()->Global(), "jsb", ns) && get(ns, "Director", result);
}
bool input(const char* name, Arguments arguments, Value& result) {
    Value node;
    return globalNode(node) && dynamic(node, name, std::move(arguments), result);
}
bool define(Value owner, Value name, Object descriptor) {
    Value object, method, ignored;
    if (!get(context()->Global(), "Object", object) || !get(object, "defineProperty", method)) return false;
    // Only optimize our own ordinary descriptors without inherited fields.
    bool ordinary = method->StrictEquals(js(defineProperty)) && owner->IsObject();
    for (const char* field : {"enumerable", "configurable", "value", "writable", "get", "set"}) {
        if (!descriptor->HasOwnProperty(context(), key(field)).FromMaybe(false) && js(objectPrototype).As<v8::Object>()->Has(context(), key(field)).FromMaybe(true)) ordinary = false;
    }
    if (!ordinary) return call(method, object, {owner, name, descriptor}, ignored);
    v8::Local<v8::Name> property;
    if (!native_pointer_property_key(name, property)) return false;
    Value value, writable, getter, setter, enumerable, configurable;
    const bool data = own(descriptor, "value", value), hasGet = own(descriptor, "get", getter), hasSet = own(descriptor, "set", setter);
    if (data) {
        if (!get(descriptor, "writable", writable) || !get(descriptor, "enumerable", enumerable) || !get(descriptor, "configurable", configurable)) return false;
        v8::PropertyDescriptor native(value, truth(writable));
        native.set_enumerable(truth(enumerable));
        native.set_configurable(truth(configurable));
        const auto defined = owner.As<v8::Object>()->DefineProperty(context(), property, native);
        return defined.IsJust() && (defined.FromJust() || fail("Cannot define Node runtime field"));
    }
    if (!hasGet && !hasSet) return call(method, object, {owner, name, descriptor}, ignored);
    v8::PropertyDescriptor native(hasGet ? getter : Value(), hasSet ? setter : Value());
    if (own(descriptor, "enumerable", enumerable)) native.set_enumerable(truth(enumerable));
    if (own(descriptor, "configurable", configurable)) native.set_configurable(truth(configurable));
    const auto defined = owner.As<v8::Object>()->DefineProperty(context(), property, native);
    return defined.IsJust() && (defined.FromJust() || fail("Cannot define Node runtime accessor"));
}
bool dataField(Value owner, const char* name, Value value) {
    const auto descriptor = v8::Object::New(isolate());
    for (const char* flag : {"configurable", "enumerable", "writable"}) descriptor->CreateDataProperty(context(), key(flag), v8::True(isolate())).Check();
    descriptor->CreateDataProperty(context(), key("value"), value).Check();
    return define(owner, key(name), descriptor);
}
bool construct(Value constructor, Arguments arguments, Value newTarget, Value& result) {
    const auto values = v8::Array::New(isolate(), static_cast<int>(arguments.size()));
    for (uint32_t i = 0; i < arguments.size(); ++i) values->CreateDataProperty(context(), i, arguments[i]).Check();
    Value args[]{constructor, values, newTarget};
    return js(reflectConstruct).As<v8::Function>()->Call(context(), undefined(), 3, args).ToLocal(&result);
}
// Inspect descriptors without running getters or Proxy traps. An unfamiliar
// codec environment keeps its original constructor and decoding path.
bool passiveProperty(Value object, Value name, const char* field, Value& result) {
    while (object->IsObject()) {
        if (object->IsProxy()) return false;
        Value descriptor;
        v8::Local<v8::Name> property;
        if (!name->IsName()) return false;
        property = name.As<v8::Name>();
        if (!object.As<v8::Object>()->GetOwnPropertyDescriptor(context(), property).ToLocal(&descriptor)) return false;
        if (descriptor->IsObject()) {
            const auto data = descriptor.As<v8::Object>();
            return data->HasOwnProperty(context(), key(field)).FromMaybe(false) && data->Get(context(), key(field)).ToLocal(&result);
        }
        object = object.As<v8::Object>()->GetPrototype();
    }
    return false;
}
bool functionSource(Value value, const char* expected, bool engine = false, const char* resource = "src/cocos-js/cc.js", bool passive = false) {
    if (!value->IsFunction() || value->IsProxy()) return false;
    const auto function = value.As<v8::Function>();
    if (engine) {
        const auto origin = function->GetScriptOrigin().ResourceName();
        if (origin.IsEmpty() || !origin->StrictEquals(key(resource))) return false;
    }
    v8::Local<v8::String> source;
    if (!(passive ? function->FunctionProtoToString(context()) : function->ToString(context())).ToLocal(&source)) return false;
    v8::String::Utf8Value bytes(isolate(), source);
    std::string normalized;
    for (int i = 0; i < bytes.length(); ++i)
        if ((*bytes)[i] != ' ' && (*bytes)[i] != '\t' && (*bytes)[i] != '\r' && (*bytes)[i] != '\n') normalized += (*bytes)[i];
    return normalized == expected;
}
bool standardLayoutArray(const char* name, Value& type) {
    Value prototype, value, symbol, species;
    const auto expected = std::string("function") + name + "(){[nativecode]}";
    if (!passiveProperty(context()->Global(), key(name), "value", type) || !functionSource(type, expected.c_str()) || !passiveProperty(type, key("prototype"), "value", prototype) || !prototype->IsObject() || !passiveProperty(prototype, key("constructor"), "value", value) || !value->StrictEquals(type)) return false;
    for (const auto* method : {"set", "subarray"}) {
        const auto source = std::string("function") + method + "(){[nativecode]}";
        if (!passiveProperty(prototype, key(method), "value", value) || !functionSource(value, source.c_str())) return false;
    }
    return passiveProperty(prototype, key("length"), "get", value) && functionSource(value, "functiongetlength(){[nativecode]}") && passiveProperty(context()->Global(), key("Symbol"), "value", symbol) && functionSource(symbol, "functionSymbol(){[nativecode]}") && passiveProperty(symbol, key("species"), "value", species) && species->IsSymbol() && passiveProperty(type, species, "get", value) && functionSource(value, "functionget[Symbol.species](){[nativecode]}");
}
bool layoutFieldsAbsent(Value prototype) {
    while (prototype->IsObject()) {
        if (prototype->IsProxy()) return false;
        for (const auto* name : {"input", "a", "method", "n", "s", "index", "verify", "bufferSize", "bufferType", "resize", "g", "h", "j", "f", "d", "k", "e", "o", "b", "c", "l", "buffer"})
            if (prototype.As<v8::Object>()->HasOwnProperty(context(), key(name)).FromMaybe(true)) return false;
        prototype = prototype.As<v8::Object>()->GetPrototype();
    }
    return true;
}
bool decodeLayout(Value constructor, Value input, Value& result, bool& handled) {
    handled = false;
    // Complete source identities belong to the bundled codec version. They are
    // inspected through V8, never through user Function.prototype.toString.
    constexpr const char* CONSTRUCTOR = R"(functionva(a,c){vard,b;this.input=a;this.a=0;if(c||!(c={}))c.index&&(this.a=c.index),c.verify&&(this.s=c.verify);d=a[this.a++];b=a[this.a++];switch(d&15){casewa:this.method=wa;break;default:m(Error("unsupportedcompressionmethod"));}0!==((d<<8)+b)%31&&m(Error("invalidfcheckflag:"+((d<<8)+b)%31));b&32&&m(Error("fdictflagisnotsupported"));this.n=newba(a,{index:this.a,bufferSize:c.bufferSize,bufferType:c.bufferType,resize:c.resize});})";
    constexpr const char* DECOMPRESS = R"(function(){vara=this.input,c,d;c=this.n.i();this.a=this.n.a;if(this.s){d=(a[this.a++]<<24|a[this.a++]<<16|a[this.a++]<<8|a[this.a++])>>>0;varb=c;if("string"===typeofb){vare=b.split(""),g,f;g=0;for(f=e.length;g<f;g++)e[g]=(e[g].charCodeAt(0)&255)>>>0;b=e;}for(varl=1,h=0,k=b.length,n,p=0;0<k;){n=1024<k?1024:k;k-=n;dol+=b[p++],h+=l;while(--n);l%=65521;h%=65521;}d!==(h<<16|l)>>>0&&m(Error("invalidadler-32checksum"));}returnc;})";
    Value prototype, method, type, number;
    if (!input->IsUint8Array() || input->IsProxy() || !functionSource(constructor, CONSTRUCTOR, true) || !passiveProperty(constructor, key("prototype"), "value", prototype) || !passiveProperty(prototype, key("decompress"), "value", method) || !functionSource(method, DECOMPRESS, true) || !layoutFieldsAbsent(prototype) || !layoutFieldsAbsent(js(objectPrototype))) return true;
    for (const auto* name : {"Uint8Array", "Uint16Array", "Uint32Array"})
        if (!standardLayoutArray(name, type)) return true;
    if (!passiveProperty(context()->Global(), key("Number"), "value", number) || !functionSource(number, "functionNumber(){[nativecode]}")) return true;
    const auto view = input.As<v8::Uint8Array>();
    const auto buffer = view->Buffer();
    if (buffer->IsSharedArrayBuffer() || buffer->WasDetached()) return true;
    std::vector<uint8_t> source(view->ByteLength()), bytes;
    if (view->CopyContents(source.data(), source.size()) != source.size()) return true;
    size_t length;
    if (!inflate_native_pipeline_layout(source.data(), source.size(), bytes, length)) return true;
    const auto output = v8::ArrayBuffer::New(isolate(), bytes.size());
    std::memcpy(output->Data(), bytes.data(), bytes.size());
    const auto decoded = v8::Uint8Array::New(output, 0, length);
    if (!decoded->GetPrototype()->StrictEquals(view->GetPrototype())) return true;
    result = decoded;
    handled = true;
    return true;
}
bool allocate(Value constructor, Value& result) {
    Value prototype;
    if (!get(constructor, "prototype", prototype)) return false;
    const auto object = v8::Object::New(isolate());
    if (!object->SetPrototype(context(), prototype->IsObject() ? prototype : js(objectPrototype)).FromMaybe(false)) return false;
    result = object;
    return true;
}
bool directorIterator(Value setup, Value type, Value& result) {
    Value expected;
    const auto array = v8::Array::New(isolate());
    if (!get(setup, "iterator", expected)) return false;
    if (!type->StrictEquals(expected)) return construct(type, {array}, type, result);
    return allocate(type, result) && set(result, "i", v8::Integer::New(isolate(), 0)) && set(result, "array", array);
}
bool directorInvoker(Value setup, const char* typeName, const char* invokeName, Value& result) {
    Value type, parent, expected, invoke, utilities, iterator, value;
    if (!get(setup, typeName, type) || !get(setup, invokeName, invoke) || !call(js(reflectPrototype), undefined(), {type}, parent) || !get(setup, "lifecycle", expected)) return false;
    if (!parent->StrictEquals(expected)) return construct(parent, {invoke}, type, result);
    // Refresh V8's derived initial map after a host replaced the super constructor.
    // A plain SetPrototype allocation leaves its old constructor/context alive.
    if (!construct(js(directorAllocator), {}, type, result) || !get(setup, "utilities", utilities) || !get(utilities, "array", utilities) || !get(utilities, "MutableForwardIterator", iterator)) return false;
    for (const auto* field : {"_zero", "_neg", "_pos"})
        if (!directorIterator(setup, iterator, value) || !set(result, field, value)) return false;
    return set(result, "_invoke", invoke);
}
bool directorComponentScheduler(Value setup, Value& result) {
    Value type, method, expected, value, ignored;
    if (!get(setup, "component", type) || !allocate(type, result) || !set(result, "_deferredComps", v8::Array::New(isolate())) || !get(result, "unscheduleAll", method) || !get(setup, "unschedule", expected)) return false;
    if (!method->StrictEquals(expected)) return call(method, result, {}, ignored);
    // The existing frame adapter calls the original reset via Function.call.
    // Preserve a host override without eagerly invoking an inherited getter.
    Value descriptor, invoker;
    const auto functionPrototype = expected.As<v8::Object>()->GetPrototype();
    if (!functionPrototype->IsObject() || !functionPrototype.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("call")).ToLocal(&descriptor)) return false;
    if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "value", invoker) || !invoker->StrictEquals(js(callBuiltin))) return call(method, result, {}, ignored);
    if (!directorInvoker(setup, "oneOff", "start", value) || !set(result, "startInvoker", value) || !directorInvoker(setup, "reusable", "update", value) || !set(result, "updateInvoker", value) || !directorInvoker(setup, "reusable", "late", value) || !set(result, "lateUpdateInvoker", value)) return false;
    return set(result, "_updating", v8::False(isolate()));
}
bool directorActivator(Value setup, Value& result) {
    Value type, method, expected, ignored;
    if (!get(setup, "activator", type) || !allocate(type, result) || !get(result, "reset", method) || !get(setup, "reset", expected)) return false;
    return method->StrictEquals(expected) ? set(result, "_activatingStack", v8::Array::New(isolate())) : call(method, result, {}, ignored);
}
bool initializeID(Value receiver, Value category) {
    Value math, random, product, prefix;
    int32_t id;
    if (!assetGlobal("Math", math) || !dynamic(math, "random", {}, random) || !multiply_native_pointer_values(random, v8::Integer::New(isolate(), 998), product) || !product->Int32Value(context()).To(&id) || !set(receiver, "id", v8::Integer::New(isolate(), id))) return false;
    prefix = key("");
    if (truth(category) && !add_native_pointer_values(category, key("."), prefix)) return false;
    return set(receiver, "prefix", prefix);
}
bool math(bool rotation, bool scale, Value& result) {
    const auto constructor = js(rotation ? quat : vec3);
    Value parent;
    if (!call(js(reflectPrototype), undefined(), {constructor}, parent)) return false;
    if (parent->StrictEquals(js(valueType))) {
        if (!allocate(constructor, result)) return false;
    } else if (!construct(parent, {}, constructor, result))
        return false;
    const auto initial = v8::Integer::New(isolate(), scale ? 1 : 0);
    for (const char* name : {"x", "y", "z"})
        if (!set(result, name, initial)) return false;
    return !rotation || set(result, "w", v8::Integer::New(isolate(), 1));
}
void callback(const v8::FunctionCallbackInfo<v8::Value>& args) {
    Arguments arguments;
    for (int i = 0; i < args.Length(); ++i) arguments.push_back(args[i]);
    Value result;
    if (run(args.Data().As<v8::Object>(), args.This(), arguments, result)) args.GetReturnValue().Set(result);
}
void strictCallback(const v8::FunctionCallbackInfo<v8::Value>& args) {
    const auto values = args[2].As<v8::Array>();
    Arguments arguments;
    for (uint32_t i = 0; i < values->Length(); ++i) {
        Value value;
        if (!values->Get(context(), i).ToLocal(&value)) return;
        arguments.push_back(value);
    }
    Value result;
    if (run(args.Data().As<v8::Object>(), args[1], arguments, result)) args.GetReturnValue().Set(result);
}
bool make(Method method, const char* name, int length, Arguments captures, Value& result, bool constructible = false, bool strictReceiver = false, bool cacheStrict = true) {
    const auto data = v8::Array::New(isolate(), static_cast<int>(captures.size() + 1));
    data->CreateDataProperty(context(), 0, v8::Integer::New(isolate(), method)).Check();
    for (uint32_t i = 0; i < captures.size(); ++i) data->CreateDataProperty(context(), i + 1, captures[i]).Check();
    v8::Local<v8::Function> function;
    if (!v8::Function::New(context(), callback, data, length, constructible ? v8::ConstructorBehavior::kAllow : v8::ConstructorBehavior::kThrow).ToLocal(&function)) return false;
    function->SetName(key(name));
    if (!function->SetPrivate(context(), methodKey.Get(isolate()), data).FromMaybe(false)) return false;
    result = function;
    if (strictReceiver) {
        // A native FunctionCallback boxes this. An apply trap retains the strict
        // receiver, including null and primitive values, without executing JS.
        const auto handler = v8::Object::New(isolate());
        v8::Local<v8::Function> apply;
        v8::Local<v8::Proxy> proxy;
        if (!v8::Function::New(context(), strictCallback, data, 3, v8::ConstructorBehavior::kThrow).ToLocal(&apply) || !handler->CreateDataProperty(context(), key("apply"), apply).FromMaybe(false) || !v8::Proxy::New(context(), function, handler).ToLocal(&proxy)) return false;
        result = proxy;
        if (cacheStrict) {
            StrictMethod entry;
            root(proxy, entry.function);
            root(data, entry.data);
            strictMethods.push_back(std::move(entry));
        }
    }
    return true;
}
bool tagAssetMethod(Value method, Method kind, Arguments captures) {
    if (!method->IsObject()) return fail("Invalid asset service method");
    const auto data = v8::Array::New(isolate(), static_cast<int>(captures.size() + 1));
    data->CreateDataProperty(context(), 0, v8::Integer::New(isolate(), kind)).Check();
    for (uint32_t i = 0; i < captures.size(); ++i) data->CreateDataProperty(context(), i + 1, captures[i]).Check();
    return method.As<v8::Object>()->SetPrivate(context(), methodKey.Get(isolate()), data).FromMaybe(false);
}
bool accessor(Value owner, Value name, Method getter, Method setter, Arguments captures, bool configurable = true, bool enumerable = true) {
    Value getMethod, setMethod;
    const auto descriptor = v8::Object::New(isolate());
    if (!make(getter, "get", 0, captures, getMethod)) return false;
    descriptor->CreateDataProperty(context(), key("get"), getMethod).Check();
    if (setter != NO_SETTER) {
        if (!make(setter, "set", 1, captures, setMethod)) return false;
        descriptor->CreateDataProperty(context(), key("set"), setMethod).Check();
    }
    if (configurable || enumerable) {
        descriptor->CreateDataProperty(context(), key("configurable"), v8::Boolean::New(isolate(), configurable)).Check();
        descriptor->CreateDataProperty(context(), key("enumerable"), v8::Boolean::New(isolate(), enumerable)).Check();
    }
    return define(owner, name, descriptor);
}
bool each(Value iterable, const std::function<bool(Value)>& body, bool* stop = nullptr) {
    Object boxed;
    Value method, iterator, next;
    if (!iterable->ToObject(context()).ToLocal(&boxed) || !boxed->Get(context(), v8::Symbol::GetIterator(isolate())).ToLocal(&method)) return false;
    if (!call(method, iterable, {}, iterator)) return false;
    if (!iterator->IsObject()) return fail("Invalid Node runtime iterator");
    if (!get(iterator, "next", next)) return false;
    while (true) {
        Value step, done, value, ignored;
        if (!call(next, iterator, {}, step)) return false;
        if (!step->IsObject()) return fail("Invalid Node runtime iterator result");
        if (!get(step, "done", done)) return false;
        if (truth(done)) return true;
        if (!get(step, "value", value)) return false;
        v8::TryCatch catcher(isolate());
        if (!body(value)) {
            if (catcher.HasCaught()) {
                const auto error = catcher.Exception();
                catcher.Reset();
                if (get(iterator, "return", method) && !method->IsNullOrUndefined()) call(method, iterator, {}, ignored);
                catcher.Reset();
                isolate()->ThrowException(error);
                if (catcher.HasCaught()) catcher.ReThrow();
            }
            return false;
        }
        if (stop && *stop) {
            if (!get(iterator, "return", method)) return false;
            if (method->IsNullOrUndefined()) return true;
            if (!call(method, iterator, {}, ignored)) return false;
            return ignored->IsObject() || fail("Invalid Node runtime iterator return");
        }
    }
}
bool objectMethod(const char* name, Value& object, Value& method) {
    return get(context()->Global(), "Object", object) && get(object, name, method);
}
bool defineAll(Value owner, Object descriptors) {
    Value object, method, ignored;
    return objectMethod("defineProperties", object, method) && call(method, object, {owner, descriptors}, ignored);
}
Object descriptor(bool enumerable = false) {
    const auto result = v8::Object::New(isolate());
    result->CreateDataProperty(context(), key("configurable"), v8::True(isolate())).Check();
    if (enumerable) result->CreateDataProperty(context(), key("enumerable"), v8::True(isolate())).Check();
    return result;
}
bool describeAccessor(Object descriptors, const char* name, Method getter, Method setter, Arguments captures, bool enumerable) {
    const auto property = descriptor(enumerable);
    Value method;
    if (!make(getter, "get", 0, captures, method)) return false;
    property->CreateDataProperty(context(), key("get"), method).Check();
    if (setter != NO_SETTER) {
        if (!make(setter, "set", 1, captures, method)) return false;
        property->CreateDataProperty(context(), key("set"), method).Check();
    }
    return descriptors->CreateDataProperty(context(), key(name), property).FromMaybe(false);
}
bool booleanValue(Value value, Value& result) {
    Value boolean;
    if (!get(context()->Global(), "Boolean", boolean)) return false;
    if (boolean->StrictEquals(js(booleanBuiltin))) {
        result = v8::Boolean::New(isolate(), truth(value));
        return true;
    }
    return call(boolean, undefined(), {value}, result);
}
bool selectComponentCall(Value native, const char* name, Value& method, Value& invoker) {
    return get(native, name, method) && get(method, "call", invoker);
}
bool invokeCall(Value method, Value invoker, Value receiver, Arguments arguments, Value& result) {
    if (invoker->StrictEquals(js(callBuiltin))) return call(method, receiver, arguments, result);
    arguments.insert(arguments.begin(), receiver);
    return call(invoker, method, arguments, result);
}
bool componentCall(Value native, const char* name, Value receiver, Arguments arguments, Value& result) {
    Value method, invoker;
    return selectComponentCall(native, name, method, invoker) && invokeCall(method, invoker, receiver, std::move(arguments), result);
}
bool error(const char* message) {
    Value constructor, result;
    if (!get(context()->Global(), "Error", constructor) || !construct(constructor, {key(message)}, constructor, result)) return false;
    isolate()->ThrowException(result);
    return false;
}
bool setActivationCaller(Value state, Value value) {
    if (state->IsObject() && !state->IsProxy()) {
        Value property, writable, enumerable, configurable;
        if (!state.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("caller")).ToLocal(&property)) return false;
        if (property->IsObject() && own(property.As<v8::Object>(), "writable", writable) && writable->IsTrue()) {
            if (!get(property, "enumerable", enumerable) || !get(property, "configurable", configurable)) return false;
            const auto attributes = static_cast<v8::PropertyAttribute>((truth(enumerable) ? 0 : v8::DontEnum) | (truth(configurable) ? 0 : v8::DontDelete));
            return state.As<v8::Object>()->DefineOwnProperty(context(), key("caller"), value, attributes).FromMaybe(false);
        }
    }
    return set(state, "caller", value);
}
bool hasActivationError(Object envelope, bool& result) {
    for (Value current = envelope; current->IsObject(); current = current.As<v8::Object>()->GetPrototype()) {
        const auto object = current.As<v8::Object>();
        if (object->IsProxy() || object->HasNamedLookupInterceptor()) return envelope->Has(context(), key("error")).To(&result);
        bool own;
        if (!object->HasRealNamedProperty(context(), key("error")).To(&own)) return false;
        if (own) {
            result = true;
            return true;
        }
    }
    result = false;
    return true;
}
bool activateComponent(Value receiver, Value enabled, bool changeLocal = true) {
    Value state, previous, ignored;
    if (!get(js(componentState), "activationState", state) || !get(state, "caller", previous)) return false;
    const auto envelope = v8::Object::New(isolate());
    if (!setActivationCaller(state, envelope)) return false;
    v8::TryCatch catcher(isolate());
    bool ok = input("_componentActivation", {receiver, enabled, v8::Boolean::New(isolate(), changeLocal)}, ignored);
    if (ok) {
        bool hasError;
        ok = hasActivationError(envelope, hasError);
        if (ok && hasError) {
            Value thrown;
            ok = get(envelope, "error", thrown);
            if (ok) isolate()->ThrowException(thrown);
            ok = false;
        } else if (ok && !truth(ignored))
            ok = error("Native component activation failed");
    }
    Value thrown;
    const bool caught = catcher.HasCaught();
    if (caught) {
        thrown = catcher.Exception();
        catcher.Reset();
    }
    if (!setActivationCaller(state, previous)) {
        if (catcher.HasCaught()) catcher.ReThrow();
        return false;
    }
    if (caught) {
        isolate()->ThrowException(thrown);
        catcher.ReThrow();
    }
    return ok;
}
bool copyEnumerable(Value source, Object target) {
    if (source->IsNullOrUndefined()) return true;
    Object boxed;
    v8::Local<v8::Array> keys;
    if (!source->ToObject(context()).ToLocal(&boxed) || !boxed->GetOwnPropertyNames(context(), v8::ALL_PROPERTIES, v8::KeyConversionMode::kConvertToString).ToLocal(&keys)) return false;
    for (uint32_t i = 0; i < keys->Length(); ++i) {
        Value name, property, enumerable, value;
        if (!keys->Get(context(), i).ToLocal(&name)) return false;
        if (!boxed->GetOwnPropertyDescriptor(context(), name.As<v8::Name>()).ToLocal(&property)) return false;
        if (property->IsUndefined()) continue;
        if (!get(property, "enumerable", enumerable)) return false;
        if (truth(enumerable) && (!get(source, name, value) || !target->CreateDataProperty(context(), name.As<v8::Name>(), value).FromMaybe(false))) return false;
    }
    return true;
}
bool installComponentState(Value receiver) {
    Value enabled, activation, flags, ignored, object, method, property, native;
    if (!get(receiver, "_enabled", enabled) || !get(js(componentState), "nativeNamespace", native) || !get(native, "Component", native) || !get(native, "prototype", native)) return false;
    const auto properties = v8::Object::New(isolate());
    if (!describeAccessor(properties, "node", COMPONENT_NODE_GET, COMPONENT_NODE_SET, {native}, true) || !describeAccessor(properties, "_enabled", COMPONENT_ENABLED_GET, COMPONENT_ENABLED_SET, {native}, true) || !defineAll(receiver, properties) || !get(js(componentState), "nativeActivation", activation)) return false;
    if (truth(activation)) {
        if (!objectMethod("defineProperty", object, method) || !get(js(componentState), "nativeFlagAccessors", flags)) return false;
        auto flag = descriptor(true);
        if (truth(flags)) {
            if (!input("_componentFlags", {receiver, key("accessors")}, property) || !copyEnumerable(property, flag)) return false;
        } else {
            const auto descriptions = v8::Object::New(isolate());
            if (!describeAccessor(descriptions, "_objFlags", COMPONENT_FLAGS_GET, COMPONENT_FLAGS_SET, {}, true) || !get(descriptions, "_objFlags", property)) return false;
            flag = property.As<v8::Object>();
        }
        if (!call(method, object, {receiver, key("_objFlags"), flag}, ignored)) return false;
        const auto descriptions = v8::Object::New(isolate());
        if (!objectMethod("defineProperty", object, method) || !describeAccessor(descriptions, "enabled", COMPONENT_EFFECTIVE_GET, COMPONENT_EFFECTIVE_SET, {}, false) || !get(descriptions, "enabled", property) || !call(method, object, {receiver, key("enabled"), property}, ignored)) return false;
    }
    return !enabled->IsFalse() || set(receiver, "_enabled", v8::False(isolate()));
}
bool clearRestoredComponent(Value receiver) {
    Value map, ignored;
    return get(js(componentState), "restoredNodes", map) && dynamic(map, "delete", {receiver}, ignored);
}
bool releaseComponent(Value receiver, Value owner) {
    v8::TryCatch catcher(isolate());
    Value ignored, flags;
    bool ok = true;
    if (truth(owner)) {
        ok = dynamic(owner, "_shellState", {v8::Integer::New(isolate(), 1), undefined()}, ignored) && get(owner, "_objFlags", flags);
        int32_t bits;
        if (ok) ok = flags->Int32Value(context()).To(&bits);
        if (ok && !(bits & static_cast<int32_t>(cc::CCObject::Flags::DESTROYING))) ok = dynamic(owner, "emit", {key("component-removed"), receiver}, ignored);
    }
    Value thrown;
    const bool caught = catcher.HasCaught();
    if (caught) {
        thrown = catcher.Exception();
        catcher.Reset();
    }
    // A failure in the finally block replaces the original error, exactly as
    // the shell's release callback did. Field cleanup follows reference removal.
    if (!clearRestoredComponent(receiver) || !dynamic(receiver, "_destruct", {}, ignored)) {
        if (catcher.HasCaught()) catcher.ReThrow();
        return false;
    }
    if (caught) {
        isolate()->ThrowException(thrown);
        catcher.ReThrow();
    }
    return ok;
}
bool uiMath(bool size, Value& result) {
    const auto constructor = js(size ? uiSize : uiVec2);
    Value parent;
    if (constructor->IsProxy()) {
        if (!call(js(reflectPrototype), undefined(), {constructor}, parent)) return false;
    } else
        parent = constructor.As<v8::Object>()->GetPrototype();
    if (parent->StrictEquals(js(uiValueType))) {
        if (!allocate(constructor, result)) return false;
    } else if (!construct(parent, {}, constructor, result))
        return false;
    return set(result, size ? "width" : "x", v8::Integer::New(isolate(), 0)) && set(result, size ? "height" : "y", v8::Integer::New(isolate(), 0));
}
bool componentValue(Value constructor, Value& result) {
    Value parent;
    if (constructor->IsProxy()) {
        if (!call(js(reflectPrototype), undefined(), {constructor}, parent)) return false;
    } else
        parent = constructor.As<v8::Object>()->GetPrototype();
    return parent->StrictEquals(js(componentValueType)) ? allocate(constructor, result) : construct(parent, {}, constructor, result);
}
bool initializeVec2(Value owner, Value x, Value y) {
    Value value;
    if (x->IsNull() || (x->IsObject() && !x->IsFunction()))
        return get(x, "x", value) && set(owner, "x", value) && get(x, "y", value) && set(owner, "y", value);
    return set(owner, "x", truth(x) ? x : Value(v8::Integer::New(isolate(), 0))) && set(owner, "y", truth(y) ? y : Value(v8::Integer::New(isolate(), 0)));
}
bool colorBytes(Value& result) {
    Value type;
    return get(context()->Global(), "Uint8ClampedArray", type) && construct(type, {v8::Integer::New(isolate(), 4)}, type, result);
}
bool initializeColor(Value receiver, const Arguments& arguments) {
    Value data, method, ignored;
    if (!colorBytes(data) || !set(receiver, "_data", data)) return false;
    const auto first = arguments.empty() ? undefined() : arguments[0];
    if (first->IsString()) return dynamic(receiver, "fromHEX", {first}, ignored);
    const bool rgba = arguments.size() > 1 && !arguments[1]->IsUndefined();
    return get(receiver, "set", method) && call(method, receiver, rgba ? arguments : Arguments{first}, ignored);
}
bool colorValue(const Arguments& arguments, Value& result) {
    return componentValue(js(componentColor), result) && initializeColor(result, arguments);
}
bool syncColorView(Value binding) {
    Value owner, native, bits, bytes;
    if (!get(binding, "owner", owner)) return false;
    if (owner->IsNullOrUndefined()) return true;
    if (!get(owner, "_native", native)) return false;
    if (!truth(native)) return true;
    if (!get(binding, "owner", owner) || !get(owner, "_native", native) || !dynamic(native, "getColorBits", {}, bits)) return false;
    for (uint32_t i = 0; i < 4; ++i) {
        uint32_t packed;
        if (!get(binding, "bytes", bytes) || !bits->Uint32Value(context()).To(&packed) || !set(bytes, std::to_string(i).c_str(), v8::Integer::NewFromUnsigned(isolate(), (packed >> (8 * i)) & 255))) return false;
    }
    return true;
}
bool publishColorView(Value binding) {
    Value bytes, owner, native, method, value, ignored;
    if (!get(binding, "bytes", bytes) || !get(binding, "owner", owner)) return false;
    if (owner->IsNullOrUndefined()) return true;
    if (!get(owner, "_native", native)) return false;
    if (native->IsNullOrUndefined()) return true;
    if (!get(native, "setColorRGBA", method)) return false;
    Arguments channels;
    for (uint32_t i = 0; i < 4; ++i) {
        if (!get(bytes, std::to_string(i).c_str(), value)) return false;
        channels.push_back(value);
    }
    return call(method, native, channels, ignored);
}
bool colorData(Value view, Value bytes, bool binding = false) {
    Value object, method, ignored;
    if (!objectMethod("defineProperty", object, method)) return false;
    if (binding && !get(bytes, "bytes", bytes)) return false;
    const auto property = descriptor();
    property->CreateDataProperty(context(), key("writable"), v8::True(isolate())).Check();
    property->CreateDataProperty(context(), key("value"), bytes).Check();
    return call(method, object, {view, key("_data"), property}, ignored);
}
bool initializeRect(Value result, const Arguments& arguments) {
    const auto first = arguments.empty() ? undefined() : arguments[0];
    uint32_t index = 0;
    for (const char* name : {"x", "y", "width", "height"}) {
        Value value;
        if ((first->IsObject() && !first.As<v8::Object>()->IsCallable()) || first->IsNull()) {
            if (!get(first, name, value)) return false;
        } else {
            value = index < arguments.size() ? arguments[index] : undefined();
            if (!truth(value)) value = v8::Integer::New(isolate(), 0);
        }
        if (!set(result, name, value)) return false;
        ++index;
    }
    return true;
}
bool rectValue(const Arguments& arguments, Value& result) {
    return componentValue(js(componentRect), result) && initializeRect(result, arguments);
}
bool initializeCamera(Value receiver) {
    Value native, bits, color, method, ignored, rect;
    if (!get(receiver, "_native", native) || !dynamic(native, "getColor", {}, bits) || !set(receiver, "_lastColor", bits) || !get(js(componentColor), "fromUint32", method) || !colorValue({}, color) || !get(receiver, "_lastColor", bits) || !call(method, js(componentColor), {color, bits}, color) || !set(receiver, "_colorValue", color) || !get(receiver, "_native", native) || !dynamic(native, "getViewport", {}, rect)) return false;
    Arguments coordinates;
    for (const char* name : {"x", "y", "width", "height"}) {
        Value value;
        if (!get(rect, name, value)) return false;
        coordinates.push_back(value);
    }
    return rectValue(coordinates, rect) && set(receiver, "_rectValue", rect) && get(receiver, "_rectValue", rect) && dynamic(rect, "clone", {}, rect) && set(receiver, "_lastViewport", rect) && set(receiver, "_signedVisibility", v8::True(isolate())) && set(receiver, "_postProcess", v8::Null(isolate())) && set(receiver, "_usePostProcess", v8::False(isolate()));
}
bool initializeRichText(Value receiver) {
    Value native, font, color;
    if (!get(receiver, "_native", native) || !dynamic(native, "getFontAsset", {}, font) || !set(receiver, "_font", font) || !set(receiver, "_userDefinedFont", v8::Null(isolate())) || !get(receiver, "_font", font) || !set(receiver, "_isSystemFontUsed", v8::Boolean::New(isolate(), !truth(font))) || !get(receiver, "_native", native) || !dynamic(native, "getFontColor", {}, color)) return false;
    Arguments channels;
    for (const char* name : {"r", "g", "b", "a"}) {
        Value value;
        if (!get(color, name, value)) return false;
        channels.push_back(value);
    }
    return colorValue(channels, color) && set(receiver, "_fontColor", color) && set(receiver, "_listening", v8::False(isolate()));
}
bool materialIndexBefore(double index, Value limit, bool& result) {
    double number;
    if (!limit->NumberValue(context()).To(&number)) return false;
    result = index < number;
    return true;
}
bool syncMaterials(Value owner) {
    Value native, count, instanceCount, instances, shared, current, previous, value, other, method, ignored;
    if (!get(owner, "_native", native) || !dynamic(native, "getSharedMaterialCount", {}, count) || !get(owner, "_native", native) || !dynamic(native, "getMaterialInstanceCount", {}, instanceCount)) return false;
    for (double i = 0;; ++i) {
        Value math, length, maximum;
        bool before;
        if (!get(context()->Global(), "Math", math) || !get(math, "max", method) || !get(owner, "_materialInstances", instances) || !get(instances, "length", length) || !call(method, math, {instanceCount, length}, maximum) || !materialIndexBefore(i, maximum, before)) return false;
        if (!before) break;
        const auto index = v8::Number::New(isolate(), i);
        if (!materialIndexBefore(i, instanceCount, before)) return false;
        if (before) {
            if (!get(owner, "_native", native) || !dynamic(native, "getMaterialInstanceSlot", {index}, current)) return false;
        } else
            current = v8::Null(isolate());
        if (!get(owner, "_materialInstances", instances) || !get(instances, index, previous)) return false;
        if (truth(previous) && !previous->StrictEquals(current)) {
            if (!get(previous, "_owner", value)) return false;
            if (value->StrictEquals(owner)) {
                if (!get(previous, "_subModelIdx", value)) return false;
                if (value->StrictEquals(index) && !set(previous, "_owner", v8::Null(isolate()))) return false;
            }
        }
        value = previous->IsNullOrUndefined() ? Value(v8::Null(isolate())) : previous;
        if (!value->StrictEquals(current) && (!get(owner, "_materialInstances", instances) || !set(instances, index, current))) return false;
    }
    if (!get(owner, "_materialInstances", instances) || !set(instances, "length", instanceCount) || !get(owner, "_materials", shared) || !set(shared, "length", count)) return false;
    for (double i = 0;; ++i) {
        bool before;
        if (!materialIndexBefore(i, count, before)) return false;
        if (!before) break;
        const auto index = v8::Number::New(isolate(), i);
        if (!get(owner, "_native", native) || !dynamic(native, "getSharedMaterial", {index}, current) || !get(owner, "_materials", shared) || !get(shared, index, previous)) return false;
        value = previous->IsNullOrUndefined() ? Value(v8::Null(isolate())) : previous;
        if (!value->StrictEquals(current) && (!get(owner, "_materials", shared) || !set(shared, index, current))) return false;
    }
    for (double i = 0;; ++i) {
        bool before;
        if (!materialIndexBefore(i, instanceCount, before)) return false;
        if (!before) break;
        const auto index = v8::Number::New(isolate(), i);
        if (!get(owner, "_materialInstances", instances) || !get(instances, index, current)) return false;
        if (current->IsNullOrUndefined()) continue;
        if (!get(current, "parent", value)) return false;
        if (!truth(value)) continue;
        if (!get(current, "_owner", value)) return false;
        if (truth(value)) continue;
        Value object;
        if (!objectMethod("assign", object, method)) return false;
        const auto fields = v8::Object::New(isolate());
        fields->CreateDataProperty(context(), key("_owner"), owner).Check();
        fields->CreateDataProperty(context(), key("_subModelIdx"), index).Check();
        if (!call(method, object, {current, fields}, ignored)) return false;
    }
    return true;
}
bool bindMaterials(Value owner) {
    Value value, shared, instances, native, material, ignored;
    if (!get(owner, "_materials", value) || !dynamic(value, "slice", {}, shared) || !get(owner, "_materialInstances", value) || !dynamic(value, "slice", {}, instances) || !get(owner, "_native", native) || !get(native, "setMaterial", value) || !get(owner, "_customMaterial", material) || !call(value, native, {material}, ignored)) return false;
    for (double i = 0;; ++i) {
        bool before;
        if (!get(shared, "length", value) || !materialIndexBefore(i, value, before)) return false;
        if (!before) break;
        if (i == 0) {
            if (!get(owner, "_customMaterial", value)) return false;
            if (truth(value)) continue;
        }
        const auto index = v8::Number::New(isolate(), i);
        if (!get(owner, "_native", native) || !get(native, "setSharedMaterial", value) || !get(shared, index, material) || !call(value, native, {material, index}, ignored)) return false;
    }
    for (double i = 0;; ++i) {
        bool before;
        if (!get(instances, "length", value) || !materialIndexBefore(i, value, before)) return false;
        if (!before) break;
        const auto index = v8::Number::New(isolate(), i);
        if (!get(instances, index, material)) return false;
        if (!truth(material)) continue;
        if (!get(owner, "_native", native) || !get(native, "writeMaterialSlot", value) || !get(instances, index, material) || !call(value, native, {v8::False(isolate()), index, material}, ignored)) return false;
    }
    return syncMaterials(owner);
}
bool releaseMaterials(Value owner) {
    Value shared, instances, binding, value, native, ignored;
    if (!get(owner, "_materials", shared) || !get(owner, "_materialInstances", instances)) return false;
    const auto arrays = v8::Array::New(isolate(), 2);
    arrays->CreateDataProperty(context(), 0, shared).Check();
    arrays->CreateDataProperty(context(), 1, instances).Check();
    if (!each(arrays, [&](Value slots) {
            if (!dynamic(js(materialViews), "get", {slots}, binding)) return false;
            return !truth(binding) || set(binding, "owner", v8::Null(isolate()));
        }) ||
        !get(owner, "_materialInstances", instances) || !each(instances, [&](Value instance) {
            if (!truth(instance)) return true;
            if (!get(instance, "_owner", value)) return false;
            return !value->StrictEquals(owner) || set(instance, "_owner", v8::Null(isolate()));
        }) ||
        !get(owner, "_native", native)) return false;
    if (!native->IsNullOrUndefined() && !dynamic(native, "resizeMaterials", {v8::Integer::New(isolate(), 0)}, ignored)) return false;
    return get(owner, "_materials", shared) && get(owner, "_materialInstances", instances) && set(instances, "length", v8::Integer::New(isolate(), 0)) && set(shared, "length", v8::Integer::New(isolate(), 0));
}
bool materialSlotIndex(Value property, Value& result) {
    result = v8::Integer::New(isolate(), -1);
    if (!property->IsString()) return true;
    Value type, index, method, valid, string;
    if (!get(context()->Global(), "Number", type) || !call(type, undefined(), {property}, index) || !get(context()->Global(), "Number", type) || !get(type, "isInteger", method) || !call(method, type, {index}, valid)) return false;
    if (!truth(valid)) return true;
    double number;
    if (!index->NumberValue(context()).To(&number)) return false;
    if (!(number >= 0)) return true;
    if (!index->NumberValue(context()).To(&number)) return false;
    if (!(number < 4294967295.0)) return true;
    if (!get(context()->Global(), "String", type) || !call(type, undefined(), {index}, string)) return false;
    if (string->StrictEquals(property)) result = index;
    return true;
}
bool detachMaterialInstances(Value binding, Value slots, Value removed) {
    return each(removed, [&](Value instance) {
        Value owner, value, index, current, alias;
        if (!truth(instance)) return true;
        if (!get(binding, "owner", owner)) return false;
        if (!truth(owner)) return true;
        if (!get(instance, "_owner", value) || !get(binding, "owner", owner)) return false;
        if (!value->StrictEquals(owner)) return true;
        if (!get(instance, "_subModelIdx", index) || !get(slots, index, current)) return false;
        if (current->StrictEquals(instance)) return true;
        if (!dynamic(slots, "indexOf", {instance}, alias)) return false;
        double number;
        if (!alias->NumberValue(context()).To(&number)) return false;
        return number < 0 ? set(instance, "_owner", v8::Null(isolate())) : set(instance, "_subModelIdx", alias);
    });
}
bool publishMaterialSlot(Value binding, Value slots, Value shared, Value property) {
    Value owner, native, current, index, method, value, ignored;
    if (!get(binding, "owner", owner)) return false;
    if (owner->IsNullOrUndefined()) return true;
    if (!get(owner, "_native", native)) return false;
    if (!truth(native)) return true;
    if (!get(owner, truth(shared) ? "_materials" : "_materialInstances", current)) return false;
    if (!slots->StrictEquals(current)) return true;
    if (property->StrictEquals(key("length"))) return get(owner, "_native", native) && get(native, "resizeMaterialArray", method) && get(slots, "length", value) && call(method, native, {shared, value}, ignored);
    if (!materialSlotIndex(property, index)) return false;
    double number;
    if (!index->NumberValue(context()).To(&number)) return false;
    if (!(number >= 0)) return true;
    if (!get(owner, "_native", native) || !get(native, "writeMaterialSlot", method) || !get(slots, index, value)) return false;
    if (value->IsNullOrUndefined()) value = v8::Null(isolate());
    return call(method, native, {shared, index, value}, ignored);
}
bool materialView(Value owner, Value shared, Value& result) {
    Value slots, binding, type, method, ignored;
    if (!get(owner, truth(shared) ? "_materials" : "_materialInstances", slots) || !dynamic(js(materialViews), "get", {slots}, binding)) return false;
    if (truth(binding)) return get(binding, "view", result);
    const auto state = v8::Object::New(isolate());
    state->CreateDataProperty(context(), key("owner"), owner).Check();
    state->CreateDataProperty(context(), key("view"), slots).Check();
    if (!get(context()->Global(), "Proxy", type)) return false;
    const auto handler = v8::Object::New(isolate());
    if (!make(MATERIAL_VIEW_DEFINE, "defineProperty", 3, {state, slots, shared}, method) || !handler->CreateDataProperty(context(), key("defineProperty"), method).FromMaybe(false) || !make(MATERIAL_VIEW_DELETE, "deleteProperty", 2, {state, slots, shared}, method) || !handler->CreateDataProperty(context(), key("deleteProperty"), method).FromMaybe(false) || !construct(type, {slots, handler}, type, result) || !set(state, "view", result)) return false;
    return dynamic(js(materialViews), "set", {slots, state}, ignored);
}
bool resizeMaterials(Value owner, Value size) {
    Value native, shared, instances, ignored;
    if (!get(owner, "_native", native)) return false;
    if (truth(native)) return get(owner, "_native", native) && dynamic(native, "resizeMaterials", {size}, ignored) && syncMaterials(owner);
    return get(owner, "_materials", shared) && get(owner, "_materialInstances", instances) && set(instances, "length", size) && set(shared, "length", size);
}
bool cloneColor(const char* name, Value& result) {
    Value color;
    return get(js(componentColor), name, color) && dynamic(color, "clone", {}, result);
}
bool rendererColorView(Value receiver) {
    Value create, color;
    // A wrapper can first be exposed after C++ configured the component.
    // Attach a native view without publishing constructor defaults to it.
    return make(COLOR_VIEW_CREATE, "nativeColorView", 1, {}, create) && call(create, undefined(), {receiver}, color) && set(receiver, "_colorValue", color);
}
bool entitySharedBuffer(Value receiver) {
    Value native, buffer, type, view;
    if (!get(receiver, "_nativeObj", native) || !dynamic(native, "getEntitySharedBufferForJS", {}, buffer)) return false;
    const struct {
        const char* field;
        const char* type;
        int offset;
        int length;
    } views[]{
        {"_uint32SharedBuffer", "Uint32Array", 0, 1},
        {"_uint8SharedBuffer", "Uint8Array", 4, 6},
        {"_boolSharedBuffer", "Uint8Array", 10, 1}};
    for (const auto& entry : views) {
        if (!get(context()->Global(), entry.type, type) || !construct(type, {buffer, v8::Integer::New(isolate(), entry.offset), v8::Integer::New(isolate(), entry.length)}, type, view) || !set(receiver, entry.field, view)) return false;
    }
    return true;
}
bool rendererEntity(Value info, Value metadata, Value& result) {
    Value constructor, nativeConstructor, entityType, target, object, create, prototype, native, reflect, method, ignored;
    if (!get(metadata, "entity", constructor) || !make(COMPONENT_PRE_DESTROY, "BoundRenderEntity", 0, {}, target, true) || !objectMethod("create", object, create) || !get(constructor, "prototype", prototype) || !get(info, "entity", native)) return false;
    const auto properties = v8::Object::New(isolate()), property = v8::Object::New(isolate());
    property->CreateDataProperty(context(), key("value"), native).Check();
    properties->CreateDataProperty(context(), key("_nativeObj"), property).Check();
    if (!call(create, object, {prototype, properties}, prototype) || !set(target, "prototype", prototype) || !get(context()->Global(), "Reflect", reflect) || !get(reflect, "construct", method) || !get(metadata, "type", entityType)) return false;
    if (!method->StrictEquals(js(reflectConstruct))) {
        const auto arguments = v8::Array::New(isolate(), 1);
        arguments->CreateDataProperty(context(), 0, entityType).Check();
        return call(method, reflect, {constructor, arguments, target}, result);
    }
    if (!allocate(target, result) || !set(result, "_renderEntityType", v8::Integer::New(isolate(), 0)) || !set(result, "_dynamicDrawInfoArr", v8::Array::New(isolate()))) return false;
    for (const char* name : {"_node", "_renderTransform"})
        if (!set(result, name, v8::Null(isolate()))) return false;
    if (!set(result, "_stencilStage", v8::Integer::New(isolate(), 0)) || !set(result, "_colorDirty", v8::True(isolate())) || !set(result, "_enabled", v8::False(isolate())) || !set(result, "_useLocal", v8::False(isolate())) || !set(result, "_maskMode", v8::Integer::New(isolate(), 0)) || !cloneColor("WHITE", native) || !set(result, "_color", native) || !get(result, "_nativeObj", native)) return false;
    if (!truth(native)) {
        if (!get(metadata, "nativeEntity", nativeConstructor) || !construct(nativeConstructor, {entityType}, nativeConstructor, native) || !set(result, "_nativeObj", native)) return false;
    }
    return set(result, "_renderEntityType", entityType) && dynamic(result, "initSharedBuffer", {}, ignored);
}
bool initializeRenderer(Value receiver, Value info, Value type, Value metadata) {
    Value entity, color, value, method, ignored;
    if (!rendererEntity(info, metadata, entity) || !set(receiver, "_renderEntity", entity) || !set(receiver, "_materials", v8::Array::New(isolate())) || !set(receiver, "_materialInstances", v8::Array::New(isolate()))) return false;
    if (type->StrictEquals(key("UIRenderer"))) {
        for (const char* name : {"_postAssembler", "_assembler", "_renderData", "_customMaterial"})
            if (!set(receiver, name, v8::Null(isolate()))) return false;
        if (!rendererColorView(receiver)) return false;
        for (const char* name : {"_instanceMaterialType", "_dirtyVersion", "_internalId"})
            if (!set(receiver, name, v8::Integer::New(isolate(), -1))) return false;
        return set(receiver, "_renderFlag", v8::True(isolate())) && get(metadata, "bind", method) && call(method, undefined(), {receiver}, ignored);
    }
    for (const char* name : {"_lastParent", "_postAssembler", "_assembler", "_renderData", "_customMaterial"})
        if (!set(receiver, name, v8::Null(isolate()))) return false;
    if (!rendererColorView(receiver) || !get(metadata, "src", value) || !set(receiver, "_srcBlendFactorCache", value) || !set(receiver, "_srcBlendFactor", value) || !get(metadata, "dst", value) || !set(receiver, "_dstBlendFactorCache", value) || !set(receiver, "_dstBlendFactor", value) || !get(metadata, "disabled", value) || !set(receiver, "_stencilStage", value) || !get(metadata, "fill", value) || !set(receiver, "_fillColorType", value) || !set(receiver, "_renderFlag", v8::True(isolate()))) return false;
    for (const char* name : {"_flagChangedVersion", "_internalId", "_dirtyVersion", "_instanceMaterialType"})
        if (!set(receiver, name, v8::Integer::New(isolate(), -1))) return false;
    if (!get(metadata, "sorting", value)) return false;
    if (truth(value)) {
        if (!get(metadata, "sortingLayers", value) || !dynamic(value, "getDefaultPriority", {}, value)) return false;
    } else
        value = v8::Integer::New(isolate(), 0);
    if (!set(receiver, "_priority", value)) return false;
    if (type->StrictEquals(key("Label"))) {
        Value native, font, vector;
        if (!get(receiver, "_native", native) || !dynamic(native, "getFontAsset", {}, font) || !set(receiver, "_font", font) || !get(receiver, "_font", font) || !set(receiver, "_isSystemFontUsed", v8::Boolean::New(isolate(), !truth(font)))) return false;
        for (const char* name : {"_letterTexture", "_fontAtlas", "_userDefinedFont"})
            if (!set(receiver, name, v8::Null(isolate()))) return false;
        if (!get(info, "cacheMode", value) || !set(receiver, "_cacheMode", value) || !set(receiver, "_contentWidth", v8::Integer::New(isolate(), 0)) || !set(receiver, "_actualFontSize", v8::Integer::New(isolate(), 0)) || !cloneColor("BLACK", color) || !set(receiver, "_outlineColor", color) || !cloneColor("BLACK", color) || !set(receiver, "_shadowColor", color) || !get(metadata, "vec2", vector) || !componentValue(vector, vector) || !set(vector, "x", v8::Integer::New(isolate(), 2)) || !set(vector, "y", v8::Integer::New(isolate(), 2))) return false;
        return set(receiver, "_shadowOffset", vector);
    }
    if (type->StrictEquals(key("Graphics"))) return cloneColor("BLACK", color) && set(receiver, "_strokeColor", color) && cloneColor("WHITE", color) && set(receiver, "_fillColor", color) && set(receiver, "_mask", v8::Null(isolate())) && set(receiver, "_nativeDestroyed", v8::False(isolate()));
    if (type->StrictEquals(key("Mask"))) {
        Value object;
        if (!set(receiver, "_nativeDestroyed", v8::False(isolate())) || !objectMethod("defineProperty", object, method)) return false;
        const auto property = descriptor(true);
        property->CreateDataProperty(context(), key("get"), js(maskFieldGet)).Check();
        property->CreateDataProperty(context(), key("set"), js(maskFieldSet)).Check();
        return call(method, object, {receiver, key("_type"), property}, ignored);
    }
    return get(metadata, "initialize", method) && call(method, undefined(), {receiver}, ignored);
}
bool initializeSprite(Value receiver, Value metadata) {
    Value initialized, info, object, method, facade, value, ignored;
    if (!get(metadata, "initialized", initialized) || !dynamic(initialized, "has", {receiver}, value)) return false;
    if (truth(value)) return true;
    if (!input("_componentBindingInfo", {receiver}, info)) return false;
    if (!truth(info)) return objectMethod("assign", object, method) && get(metadata, "calls", value) && call(method, object, {receiver, value}, ignored);
    if (!dynamic(initialized, "add", {receiver}, ignored) || !objectMethod("create", object, method) || !get(metadata, "methods", value) || !call(method, object, {value}, facade) || !set(receiver, "_native", facade) || !get(receiver, "_native", facade) || !set(facade, "receiver", receiver) || !get(info, "id", value) || !set(receiver, "_id", value) || !set(receiver, "_objFlags", v8::Integer::New(isolate(), 0)) || !set(receiver, "_name", key("")) || !set(receiver, "_sceneGetter", v8::Null(isolate())) || !set(receiver, "__prefab", v8::Null(isolate())) || !set(receiver, "_materials", v8::Array::New(isolate())) || !set(receiver, "_materialInstances", v8::Array::New(isolate()))) return false;
    if (!accessor(receiver, key("_atlas"), SPRITE_ATLAS_GET, SPRITE_ATLAS_SET, {})) return false;
    for (const char* name : {"_mask", "_atlas", "_customMaterial"})
        if (!set(receiver, name, v8::Null(isolate()))) return false;
    if (!objectMethod("defineProperty", object, method)) return false;
    const auto property = descriptor(true);
    property->CreateDataProperty(context(), key("get"), js(spriteFrameGet)).Check();
    property->CreateDataProperty(context(), key("set"), js(spriteFrameSet)).Check();
    if (!call(method, object, {receiver, key("_spriteFrame"), property}, ignored) || !rendererColorView(receiver) || !get(metadata, "src", value) || !set(receiver, "_srcBlendFactor", value) || !get(metadata, "dst", value) || !set(receiver, "_dstBlendFactor", value)) return false;
    for (const char* name : {"_internalId", "_dirtyVersion", "_instanceMaterialType", "_flagChangedVersion"})
        if (!set(receiver, name, v8::Integer::New(isolate(), -1))) return false;
    for (const char* name : {"_renderData", "_assembler", "_postAssembler", "_lastParent"})
        if (!set(receiver, name, v8::Null(isolate()))) return false;
    if (!set(receiver, "_renderFlag", v8::True(isolate()))) return false;
    for (const auto& field : {std::pair<const char*, const char*>{"_fillRange", "fillRange"}, {"_fillStart", "fillStart"}, {"_fillType", "fillType"}, {"_type", "type"}, {"_priority", "priority"}})
        if (!get(info, field.second, value) || !set(receiver, field.first, value)) return false;
    if (!get(info, "sizeMode", value) || !set(receiver, "_sizeMode", value) || !set(receiver, "_isTrimmedMode", v8::True(isolate())) || !set(receiver, "_useGrayscale", v8::False(isolate())) || !get(metadata, "vec2", value) || !componentValue(value, value) || !set(value, "x", v8::Integer::New(isolate(), 0)) || !set(value, "y", v8::Integer::New(isolate(), 0)) || !set(receiver, "_fillCenter", value) || !set(receiver, "_fillCenterView", v8::Null(isolate())) || !rendererEntity(info, metadata, value) || !set(receiver, "_renderEntity", value) || !dynamic(receiver, "_bindFillCenter", {}, ignored)) return false;
    return installComponentState(receiver);
}
bool initializeUITransform(Value receiver) {
    Value size, anchor, ignored;
    if (!uiMath(true, size) || !uiMath(false, anchor)) return false;
    auto properties = v8::Object::New(isolate());
    if (!describeAccessor(properties, "width", UI_SCALAR_GET, UI_SCALAR_SET, {receiver, key("getWidth"), key("setWidth")}, true) || !describeAccessor(properties, "height", UI_SCALAR_GET, UI_SCALAR_SET, {receiver, key("getHeight"), key("setHeight")}, true) || !defineAll(size, properties)) return false;
    properties = v8::Object::New(isolate());
    if (!describeAccessor(properties, "x", UI_SCALAR_GET, UI_SCALAR_SET, {receiver, key("getAnchorX"), key("setAnchorX")}, true) || !describeAccessor(properties, "y", UI_SCALAR_GET, UI_SCALAR_SET, {receiver, key("getAnchorY"), key("setAnchorY")}, true) || !defineAll(anchor, properties)) return false;
    properties = v8::Object::New(isolate());
    const auto native = descriptor();
    native->CreateDataProperty(context(), key("writable"), v8::True(isolate())).Check();
    native->CreateDataProperty(context(), key("value"), receiver).Check();
    properties->CreateDataProperty(context(), key("_native"), native).Check();
    if (!describeAccessor(properties, "_contentSize", UI_VIEW_GET, UI_VIEW_SET, {size, receiver, key("setContentSizeXY"), key("width"), key("height")}, false) || !describeAccessor(properties, "_anchorPoint", UI_VIEW_GET, UI_VIEW_SET, {anchor, receiver, key("setAnchorPointXY"), key("x"), key("y")}, false) || !describeAccessor(properties, "_priority", UI_SCALAR_GET, UI_SCALAR_SET, {receiver, key("getPriority"), key("setPriority")}, false) || !defineAll(receiver, properties)) return false;
    return !nativeUILayoutSignals || input("_installUITransformSignals", {receiver, anchor}, ignored);
}
bool typedArray(const char* name, Arguments arguments, Value& result);
bool initializeWidget(Value receiver, Value info) {
    Value buffer, values;
    if (!get(info, "alignment", buffer) || !typedArray("Float64Array", {buffer}, values)) return false;
    for (unsigned part = 0; part < 2; ++part) {
        Value view;
        if (!(part == 0 ? math(false, false, view) : uiMath(true, view))) return false;
        const char* const position[]{"x", "y", "z"};
        const char* const size[]{"width", "height"};
        const auto keys = v8::Array::New(isolate(), part == 0 ? 3 : 2);
        for (unsigned i = 0; i < (part == 0 ? 3U : 2U); ++i) {
            const auto name = key(part == 0 ? position[i] : size[i]);
            if (!keys->CreateDataProperty(context(), i, name).FromMaybe(false) || !accessor(view, name, COORDINATE_GET, COORDINATE_SET,
                                                                                            {values, v8::Integer::New(isolate(), part == 0 ? 0 : 3), v8::Integer::NewFromUnsigned(isolate(), i)})) return false;
        }
        if (!accessor(receiver, key(part == 0 ? "_lastPos" : "_lastSize"), VECTOR_GET, VECTOR_SET, {view, keys})) return false;
    }
    return set(receiver, "_lockFlags", v8::Integer::New(isolate(), 0));
}
bool coordinates(Value node, Value values) {
    const auto entries = v8::Array::New(isolate(), 3);
    for (int i = 0; i < 3; ++i) {
        const auto tuple = v8::Array::New(isolate(), 3), names = v8::Array::New(isolate(), i == 1 ? 4 : 3);
        const char* axes[]{"x", "y", "z", "w"};
        for (int axis = 0; axis < (i == 1 ? 4 : 3); ++axis) names->CreateDataProperty(context(), axis, key(axes[axis])).Check();
        tuple->CreateDataProperty(context(), 0, key(fields[i + 2])).Check();
        tuple->CreateDataProperty(context(), 1, names).Check();
        tuple->CreateDataProperty(context(), 2, v8::Integer::New(isolate(), i == 0 ? 0 : i == 1 ? 3
                                                                                                : 7))
            .Check();
        entries->CreateDataProperty(context(), i, tuple).Check();
    }
    return each(entries, [&](Value tuple) {
        std::array<Value, 3> parts;
        Object boxed;
        Value iteratorMethod, iterator, next;
        if (!tuple->ToObject(context()).ToLocal(&boxed) || !boxed->Get(context(), v8::Symbol::GetIterator(isolate())).ToLocal(&iteratorMethod) || !call(iteratorMethod, tuple, {}, iterator)) return false;
        if (!iterator->IsObject()) return fail("Invalid Node transform tuple iterator");
        if (!get(iterator, "next", next)) return false;
        bool done = false;
        for (auto& part : parts) {
            part = undefined();
            if (done) continue;
            Value step, finished;
            if (!call(next, iterator, {}, step)) return false;
            if (!step->IsObject()) return fail("Invalid Node transform tuple result");
            if (!get(step, "done", finished)) return false;
            done = truth(finished);
            if (!done && !get(step, "value", part)) return false;
        }
        if (!done) {
            Value closing, ignored;
            if (!get(iterator, "return", closing)) return false;
            if (!closing->IsNullOrUndefined()) {
                if (!call(closing, iterator, {}, ignored)) return false;
                if (!ignored->IsObject()) return fail("Invalid Node transform tuple close");
            }
        }
        const auto name = parts[0], names = parts[1], offset = parts[2];
        Value view, method, install, ignored;
        if (!get(node, name, view) || !get(names, "forEach", method) || !make(COORDINATE_INSTALL, "", 2, {view, values, offset}, install)) return false;
        if (method->StrictEquals(js(arrayForEach)) && names->IsArray()) {
            const auto array = names.As<v8::Array>();
            for (uint32_t i = 0; i < array->Length(); ++i) {
                Value coordinate;
                if (!array->Get(context(), i).ToLocal(&coordinate) || !accessor(view, coordinate, COORDINATE_GET, COORDINATE_SET, {values, offset, v8::Integer::NewFromUnsigned(isolate(), i)})) return false;
            }
        } else if (!call(method, names, {install}, ignored))
            return false;
        return accessor(node, name, VECTOR_GET, VECTOR_SET, {view, names});
    });
}
bool typedArray(const char* name, Arguments arguments, Value& result) {
    Value constructor;
    if (!get(context()->Global(), name, constructor)) return false;
    // Native typed-array constructors run native code; user replacements are
    // selected at the same position and receive the original argument list.
    return construct(constructor, std::move(arguments), constructor, result);
}
bool mathViews(Value owner) {
    Value value, method, buffer, values;
    if (!math(false, false, value) || !set(owner, "_lpos", value) || !math(true, false, value) || !set(owner, "_lrot", value) || !math(false, true, value) || !set(owner, "_lscale", value) || !get(owner, "_getLocalTransformBuffer", method)) return false;
    if (method->IsFunction()) {
        if (!dynamic(owner, "_getLocalTransformBuffer", {}, buffer) || !typedArray("Float64Array", {buffer}, values) || !coordinates(owner, values)) return false;
    }
    return true;
}
bool constructProcessor(Value node, Value newTarget, Value target, Value& result) {
    const auto parent = target.As<v8::Object>()->GetPrototype();
    if (parent->StrictEquals(js(sharedProcessor))) {
        if (!allocate(newTarget, result)) return false;
        const char* const names[]{"claimedTouchIdList", "maskList", "cachedCameraPriority", "previousMouseIn", "bubblingTarget", "capturingTarget", "shouldHandleEventMouse", "shouldHandleEventTouch", "_dispatchingTouch", "_isEnabled", "_isMouseLeaveWindow", "_node"};
        Arguments values{v8::Array::New(isolate()), v8::Null(isolate()), v8::Integer::New(isolate(), 0), v8::False(isolate()), v8::Null(isolate()), v8::Null(isolate()), v8::False(isolate()), v8::False(isolate()), v8::Null(isolate()), v8::False(isolate()), v8::False(isolate()), node};
        for (size_t i = 0; i < values.size(); ++i)
            if (!set(result, names[i], values[i])) return false;
    } else if (!construct(parent, {node}, newTarget, result))
        return false;
    Value director, ignored, ns, enabled;
    if (!globalDirector(director)) return false;
    if (!director->IsNullOrUndefined() && !optional(director, "_bindPointerMouseState", {result}, ignored)) return false;
    if (!globalDirector(director)) return false;
    if (!director->IsNullOrUndefined() && !optional(director, "_bindPointerTouchState", {result}, ignored)) return false;
    if (!globalNode(ns) || !get(ns, "_inputEnabled", enabled)) return false;
    if (!enabled->IsFunction()) return true;
    const auto state = v8::Array::New(isolate(), 3);
    state->CreateDataProperty(context(), 0, node).Check();
    state->CreateDataProperty(context(), 1, v8::Integer::New(isolate(), -1)).Check();
    state->CreateDataProperty(context(), 2, v8::Null(isolate())).Check();
    return accessor(result, key("maskList"), MASKS_GET, MASKS_SET, {state});
}
void constructTrap(const v8::FunctionCallbackInfo<v8::Value>& args) {
    Value node, result;
    if (!get(args[1], "0", node)) return;
    if (constructProcessor(node, args[2], args[0], result)) args.GetReturnValue().Set(result);
}
bool runtimeViews(Value owner) {
    Value processor, ui, value, ns, create, method, ignored, buffer;
    const auto constructor = js(processorConstructor);
    if (!constructProcessor(owner, constructor, constructor.As<v8::Proxy>()->GetTarget(), processor) || !set(owner, "_eventProcessor", processor) || !get(owner, "_rememberShellProcessor", method)) return false;
    if (!method->IsNullOrUndefined()) {
        if (!get(owner, "_eventProcessor", value) || !call(method, owner, {value}, ignored)) return false;
    }
    if (!allocate(js(uiProperties), ui)) return false;
    const char* const uiFields[]{"_uiComp", "_opacity", "_localOpacity", "colorDirty", "_uiTransformComp", "_uiSkewComp", "_node"};
    Arguments initial{v8::Null(isolate()), v8::Integer::New(isolate(), 1), v8::Integer::New(isolate(), 1), v8::True(isolate()), v8::Null(isolate()), v8::Null(isolate()), owner};
    for (size_t i = 0; i < initial.size(); ++i)
        if (!set(ui, uiFields[i], initial[i])) return false;
    if (!set(owner, "_uiProps", ui) || !globalNode(ns) || !get(ns, "_createUIComponent", create)) return false;
    if (truth(create)) {
        if (!get(owner, "_uiProps", value) || !accessor(value, key("uiTransformComp"), UI_TRANSFORM, NO_SETTER, {owner}, false, false)) return false;
    }
    if (!mathViews(owner) || !math(false, false, value) || !set(owner, "_euler", value) || !dynamic(owner, "_initAndReturnSharedBuffer", {}, buffer)) return false;
    const char* const types[]{"Uint32Array", "Int32Array", "Uint8Array", "Float32Array"};
    const int offsets[]{0, 12, 16, 20}, lengths[]{3, 1, 4, 4};
    for (int i = 0; i < 4; ++i)
        if (!typedArray(types[i], {buffer, v8::Integer::New(isolate(), offsets[i]), v8::Integer::New(isolate(), lengths[i])}, value) || !set(owner, fields[i + 6], value)) return false;
    return optional(owner, "_rememberShellViews", {}, ignored);
}
bool loopLength(Value list, uint32_t index, bool& inside);
bool restoreRead(Value node, Value& result) {
    Value cached, version, fresh, ignored;
    if (!dynamic(node, "_shellState", {v8::Integer::New(isolate(), 1)}, cached)) return false;
    version = undefined();
    if (!cached->IsNullOrUndefined() && !get(cached, "version", version)) return false;
    if (!dynamic(node, "_readComponents", {version}, fresh)) return false;
    if (!truth(fresh)) {
        result = cached;
        return true;
    }
    if (!dynamic(node, "_shellState", {v8::Integer::New(isolate(), 1), fresh}, ignored)) return false;
    result = fresh;
    return true;
}
const char* const directComponentTypes[]{"Sprite", "UITransform", "UIOpacity", "Label", "Graphics", "Mask", "RichText", "RenderRoot2D", "Camera", "Canvas", "UIRenderer", "Widget", "Button", "Toggle", "ToggleContainer"};
bool directComponentType(const char* name, Value& result) {
    Value owner;
    return get(js(componentClasses), std::string(name) == "Camera" ? "binding" : "namespace", owner) && get(owner, std::string(name) == "Camera" ? "CameraComponent" : name, result);
}
bool directComponentName(Value type, Value& result) {
    Value binding, node, create, director, capability, candidate;
    result = undefined();
    if (!get(js(componentClasses), "binding", binding) || !get(binding, "Node", node) || !get(node, "_createUIComponent", create)) return false;
    if (!truth(create)) return true;
    for (const char* name : {"Camera", "Canvas", "RenderRoot2D", "UITransform"}) {
        if (!directComponentType(name, candidate)) return false;
        if (type->StrictEquals(candidate)) {
            result = key(name);
            return true;
        }
    }
    for (const char* name : {"UIRenderer", "Widget"}) {
        if (!directComponentType(name, candidate)) return false;
        if (type->StrictEquals(candidate)) {
            if (!get(binding, "Director", director)) return false;
            capability = undefined();
            if (!director->IsNullOrUndefined() && !get(director, std::string(name) == "UIRenderer" ? "_installNativeUIQueue" : "_installNativeWidgets", capability)) return false;
            if (capability->IsFunction()) {
                result = key(name);
                return true;
            }
        }
    }
    if (!get(binding, "Director", director)) return false;
    capability = undefined();
    if (!director->IsNullOrUndefined() && !get(director, "_installNativeWidgets", capability)) return false;
    if (capability->IsFunction()) {
        for (const char* name : {"Button", "Toggle", "ToggleContainer"}) {
            if (!directComponentType(name, candidate)) return false;
            if (type->StrictEquals(candidate)) {
                result = key(name);
                return true;
            }
        }
    }
    for (const char* name : {"Label", "Mask", "RichText", "Graphics", "UIOpacity"}) {
        if (!directComponentType(name, candidate)) return false;
        if (type->StrictEquals(candidate)) {
            result = key(name);
            return true;
        }
    }
    return true;
}
bool assertComponentBase(Value type) {
    Value binding, node, create, excluded, value, candidate, prototype, message, constructor, thrown;
    if (!get(js(componentClasses), "binding", binding) || !get(binding, "Node", node) || !get(node, "_createScriptComponent", create)) return false;
    if (!truth(create) || !type->IsFunction()) return true;
    if (!get(js(componentClasses), "excluded", excluded) || !dynamic(excluded, "has", {type}, value)) return false;
    if (truth(value)) return true;
    for (const char* name : directComponentTypes) {
        if (!directComponentType(name, candidate)) return false;
        if (type->StrictEquals(candidate)) return true;
    }
    for (const char* name : directComponentTypes) {
        if (std::string(name) != "Sprite") {
            if (!get(node, "_createUIComponent", create)) return false;
            if (!truth(create)) continue;
        }
        if (!directComponentType(name, candidate)) return false;
        if (!truth(candidate)) continue;
        bool matches;
        if (!get(type, "prototype", prototype)) return false;
        if (!candidate->IsObject()) return fail("Right-hand side of instanceof is not an object");
        if (!prototype->InstanceOf(context(), candidate.As<v8::Object>()).To(&matches)) return false;
        if (!matches) continue;
        const std::string suffix = std::string(" cannot extend native cc.") + name + ". Use composition with node.getComponent(" + name + ").";
        if (!get(type, "name", value) || !add_native_pointer_values(value, key(suffix.c_str()), message) || !get(context()->Global(), "TypeError", constructor) || !construct(constructor, {message}, constructor, thrown)) return false;
        isolate()->ThrowException(thrown);
        return false;
    }
    return true;
}
bool scriptComponentConstruct(Object data, const Arguments& arguments, Value& result) {
    Value setup, declared, expectedBase, base, object, method;
    const auto target = arguments[0], supplied = arguments[1], ctor = arguments[2];
    if (!data->Get(context(), 1).ToLocal(&setup) || !get(setup, "type", declared) || !get(setup, "base", expectedBase) ||
        !objectMethod("getPrototypeOf", object, method) || !call(method, object, {declared}, base)) return false;
    // Preserve an explicit replacement of the engine's super-constructor.
    if (!base->StrictEquals(expectedBase)) return call(js(reflectConstruct), undefined(), {target, supplied, ctor}, result);
    Value current = ctor, excluded, found;
    if (!get(js(componentClasses), "excluded", excluded)) return false;
    while (current->IsFunction()) {
        if (!dynamic(excluded, "has", {current}, found)) return false;
        if (truth(found)) {
            Value name, message, errorType, thrown;
            if (!get(ctor, "name", name) || !add_native_pointer_values(name, key(" is excluded from the native frame runtime"), message) ||
                !get(context()->Global(), "TypeError", errorType) || !construct(errorType, {message}, errorType, thrown)) return false;
            isolate()->ThrowException(thrown);
            return false;
        }
        if (!call(method, object, {current}, current)) return false;
    }
    Value prototype, own, id, classes, order, info, ignored;
    if (!get(ctor, "prototype", prototype) || !dynamic(prototype, "hasOwnProperty", {key("__cid__")}, own)) return false;
    id = undefined();
    if (truth(own) && !get(prototype, "__cid__", id)) return false;
    if (!truth(id)) {
        if (!get(setup, "anonymousClasses", classes) || !dynamic(classes, "get", {ctor}, id)) return false;
        if (!truth(id)) {
            const auto name = std::string("UnregisteredScript.Native.") + std::to_string(++nativeAnonymousClass);
            id = key(name.c_str());
            if (!dynamic(classes, "set", {ctor, id}, ignored)) return false;
        }
    }
    if (!get(ctor, "_executionOrder", order)) return false;
    if (!truth(order)) order = v8::Integer::New(isolate(), 0);
    Value extras;
    if (!input("_createScriptComponent", {id, order}, result) || !objectMethod("setPrototypeOf", object, method) ||
        !call(method, object, {result, prototype}, ignored) || !set(result, "_objFlags", v8::Integer::New(isolate(), 0)) ||
        !set(result, "_name", key("")) || !get(setup, "extras", extras)) return false;
    if (!extras->IsUndefined() && !set(result, extras, v8::Object::New(isolate()))) return false;
    if (!installComponentState(result) || !set(result, "node", v8::Null(isolate())) ||
        !set(result, "_enabled", v8::True(isolate())) || !set(result, "__prefab", v8::Null(isolate())) ||
        !set(result, "_sceneGetter", v8::Null(isolate())) || !input("_componentBindingInfo", {result}, info) ||
        !get(info, "id", id) || !result.As<v8::Object>()->CreateDataProperty(context(), key("_id"), id).FromMaybe(false)) return false;
    return true;
}
bool restoreMount(Value node, Value component) {
    Value type, method, ignored, candidate, direct;
    if (!get(component, "constructor", type) || !get(js(componentRestore), "assert", method) || !call(method, undefined(), {type}, ignored) || !get(component, "constructor", type)) return false;
    bool restore = false;
    for (const char* name : {"Sprite", "Label", "Graphics", "RichText", "Camera", "UIRenderer"}) {
        if (!directComponentType(name, candidate)) return false;
        if (!type->StrictEquals(candidate)) continue;
        if (std::string(name) == "UIRenderer") {
            if (!get(js(componentRestore), "direct", method) || !call(method, undefined(), {type}, direct)) return false;
            restore = truth(direct);
        } else
            restore = true;
        break;
    }
    int hooks = 0;
    if (restore) {
        Value prototype, invoker;
        if (!get(type, "prototype", prototype) || !get(prototype, "_restoreNativeProperties", method) || !get(method, "call", invoker) || !invokeCall(method, invoker, component, {}, ignored)) return false;
    } else {
        if (!get(component, "constructor", candidate) || !get(js(componentRestore), "direct", method) || !call(method, undefined(), {candidate}, direct)) return false;
        if (!truth(direct)) {
            const char* const names[]{"__preload", "onLoad", "onEnable", "start", "update", "lateUpdate", "onDisable", "onDestroy"};
            for (int i = 0; i < 8; ++i) {
                if (!get(component, names[i], method)) return false;
                if (method->IsFunction()) hooks |= 1 << i;
            }
        }
    }
    if (!dynamic(node, "_mountComponent", {component, v8::Integer::New(isolate(), hooks)}, ignored)) return false;
    if (!truth(ignored)) {
        Value name, message, constructor, thrown;
        if (!get(node, "name", name) || !add_native_pointer_values(key("Cannot mount component on "), name, message) || !get(context()->Global(), "Error", constructor) || !construct(constructor, {message}, constructor, thrown)) return false;
        isolate()->ThrowException(thrown);
        return false;
    }
    return clearRestoredComponent(component);
}
bool restoreInvalid(Value node) {
    Value ignored, name, message, constructor, thrown;
    if (!dynamic(node, "_shellState", {v8::Integer::New(isolate(), 0), undefined()}, ignored) || !get(node, "name", name) || !add_native_pointer_values(key("Invalid restored components on "), name, message) || !get(context()->Global(), "Error", constructor) || !construct(constructor, {message}, constructor, thrown)) return false;
    isolate()->ThrowException(thrown);
    return false;
}
bool restoreCommit(Value node) {
    v8::TryCatch catcher(isolate());
    struct Projection {
        Value node, staged, previous, thrown;
        v8::TryCatch& catcher;
    } projection{node, {}, {}, {}, catcher};
    const cc::NodeCloneTopology::Components operations{
        &projection,
        [](void* data, bool& pending) {
            auto& p = *static_cast<Projection*>(data);
            Value unique, size, length, method, invalid, ignored;
            if (!dynamic(p.node, "_shellState", {v8::Integer::New(isolate(), 0)}, p.staged)) return false;
            pending = truth(p.staged);
            if (!pending) return true;
            if (!dynamic(p.node, "_readComponents", {}, p.previous) || !get(context()->Global(), "Set", method) || !construct(method, {p.staged}, method, unique) || !get(unique, "size", size) || !get(p.staged, "length", length)) return false;
            if (!size->StrictEquals(length)) return restoreInvalid(p.node);
            if (!make(COMPONENT_RESTORE_VALID, "", 1, {p.node}, method) || !dynamic(p.staged, "some", {method}, invalid)) return false;
            return truth(invalid) ? restoreInvalid(p.node) : dynamic(p.node, "_shellState", {v8::Integer::New(isolate(), 0), undefined()}, ignored);
        },
        [](void* data, uint32_t index, bool& inside, bool& equal) {
            auto& p = *static_cast<Projection*>(data);
            Value old, next;
            if (!loopLength(p.previous, index, inside)) return false;
            if (!inside) return true;
            const auto key = v8::Integer::NewFromUnsigned(isolate(), index);
            if (!get(p.previous, key, old) || !get(p.staged, key, next)) return false;
            equal = old->StrictEquals(next);
            return true;
        },
        [](void* data, uint32_t prefix) {
            auto& p = *static_cast<Projection*>(data);
            Value suffix, ignored;
            return dynamic(p.previous, "slice", {v8::Integer::NewFromUnsigned(isolate(), prefix)}, suffix) && each(suffix, [&](Value item) { return dynamic(p.node, "_unmountComponent", {item}, ignored); });
        },
        [](void* data, uint32_t index, bool& inside) {
            auto& p = *static_cast<Projection*>(data);
            Value component;
            return loopLength(p.staged, index, inside) && (!inside || (get(p.staged, v8::Integer::NewFromUnsigned(isolate(), index), component) && restoreMount(p.node, component)));
        },
        [](void* data) {
            auto& p = *static_cast<Projection*>(data);
            return each(p.staged, [&](Value component) {
                Value type, canvas, native, ignored;
                if (!get(component, "constructor", type) || !get(js(componentRestore), "namespace", canvas) || !get(canvas, "Canvas", canvas)) return false;
                return !type->StrictEquals(canvas) || (get(component, "_native", native) && dynamic(native, "ensureRenderRoot", {}, ignored));
            });
        },
        [](void* data) {
            auto& p = *static_cast<Projection*>(data);
            if (p.catcher.HasCaught()) {
                p.thrown = p.catcher.Exception();
                p.catcher.Reset();
            }
        },
        [](void* data, uint32_t index) {
            auto& p = *static_cast<Projection*>(data);
            Value component, ignored;
            return get(p.staged, v8::Integer::NewFromUnsigned(isolate(), index), component) && dynamic(p.node, "_unmountComponent", {component}, ignored);
        },
        [](void* data, uint32_t prefix) {
            auto& p = *static_cast<Projection*>(data);
            Value suffix, ignored;
            return dynamic(p.previous, "slice", {v8::Integer::NewFromUnsigned(isolate(), prefix)}, suffix) && each(suffix, [&](Value component) { return dynamic(p.node, "_mountComponent", {component, v8::Integer::New(isolate(), -1)}, ignored); });
        },
        [](void* data, bool restored) {
            auto& p = *static_cast<Projection*>(data);
            if (restored && !p.thrown.IsEmpty()) isolate()->ThrowException(p.thrown);
        }};
    const bool ok = cc::NodeCloneTopology::replaceComponents(operations);
    if (catcher.HasCaught()) catcher.ReThrow();
    return ok;
}
Value restoreScope() { return componentRestoreScope.isObject() ? js(componentRestoreScope) : undefined(); }
bool restoreSet(Value node, Value components) {
    Value ignored, has, previous;
    if (!dynamic(node, "_shellState", {v8::Integer::New(isolate(), 0), components}, ignored)) return false;
    const auto scope = restoreScope();
    if (!truth(scope)) return true;
    if (!dynamic(scope, "has", {node}, has)) return false;
    return truth(has) || (dynamic(node, "_readComponents", {}, previous) && dynamic(scope, "set", {node, previous}, ignored));
}
bool restoreSnapshot(Value node, Value& result) {
    Value staged, has, game, cloning, active, method;
    if (!dynamic(node, "_shellState", {v8::Integer::New(isolate(), 0)}, staged)) return false;
    if (truth(staged)) {
        const auto scope = restoreScope();
        if (truth(scope) && !dynamic(scope, "has", {node}, has)) return false;
        if (truth(scope) && truth(has)) {
            result = staged;
            return true;
        }
        if (!get(js(legacy), "game", game)) return false;
        cloning = undefined();
        if (!game->IsNullOrUndefined() && !get(game, "_isCloning", cloning)) return false;
        if (truth(cloning)) {
            result = staged;
            return true;
        }
    }
    if (!restoreCommit(node) || !restoreRead(node, result) || !get(js(serializationState), "node", active)) return false;
    if (!node->StrictEquals(active)) {
        if (!get(js(legacy), "game", game)) return false;
        cloning = undefined();
        if (!game->IsNullOrUndefined() && !get(game, "_isCloning", cloning)) return false;
        if (!truth(cloning)) return true;
    }
    return make(COMPONENT_RESTORE_FILTER, "", 1, {}, method) && dynamic(result, "filter", {method}, result);
}
bool restoreTransaction(Value restore, Value& result) {
    const auto outer = restoreScope();
    Value scope, constructor, game, wasCloning, ignored;
    if (!get(context()->Global(), "Map", constructor) || !construct(constructor, {}, constructor, scope) || !get(js(legacy), "game", game) || !get(game, "_isCloning", wasCloning)) return false;
    root(scope, componentRestoreScope);
    v8::TryCatch catcher(isolate());
    bool ok = [&]() {
        Value keys;
        if (!call(restore, undefined(), {}, result) || !dynamic(scope, "keys", {}, keys)) return false;
        return each(keys, [&](Value node) { return restoreCommit(node); });
    }();
    Value thrown;
    if (!ok && catcher.HasCaught()) {
        thrown = catcher.Exception();
        catcher.Reset();
    }
    if (!ok) {
        ok = each(scope, [&](Value entry) {
            Value node, previous, current, length, count, callback, equal;
            // Map entries use ordinary two-element arrays in the default path.
            // Destructuring still observes an overridden entry iterator.
            int index = 0;
            bool stop = false;
            if (!each(
                    entry, [&](Value value) { if (index++ == 0) node = value; else previous = value; stop = index == 2; return true; }, &stop)) return false;
            if (node.IsEmpty()) node = undefined();
            if (previous.IsEmpty()) previous = undefined();
            if (!dynamic(node, "_shellState", {v8::Integer::New(isolate(), 0), undefined()}, ignored) || !dynamic(node, "_readComponents", {}, current) || !get(current, "length", length) || !get(previous, "length", count)) return false;
            bool same = length->StrictEquals(count);
            if (same) {
                if (!make(COMPONENT_RESTORE_VALID, "", 2, {previous, v8::True(isolate())}, callback) || !dynamic(current, "every", {callback}, equal)) return false;
                same = truth(equal);
            }
            return same || (each(current, [&](Value component) { return dynamic(node, "_unmountComponent", {component}, ignored); }) && each(previous, [&](Value component) { return dynamic(node, "_mountComponent", {component, v8::Integer::New(isolate(), -1)}, ignored); }));
        });
        if (!ok && catcher.HasCaught()) {
            thrown = catcher.Exception();
            catcher.Reset();
        }
        ok = false;
    }
    if (outer->IsUndefined())
        componentRestoreScope.setUndefined();
    else
        root(outer, componentRestoreScope);
    if (!get(js(legacy), "game", game) || !set(game, "_isCloning", wasCloning)) {
        if (catcher.HasCaught()) catcher.ReThrow();
        return false;
    }
    if (!thrown.IsEmpty()) isolate()->ThrowException(thrown);
    if (catcher.HasCaught()) catcher.ReThrow();
    return ok;
}
bool componentSnapshot(Value receiver, Value original, Value& result) {
    if (componentRestore.isObject()) return restoreSnapshot(receiver, result);
    Value pending, active, game, cached, version, fresh, ignored;
    if (!dynamic(receiver, "_shellState", {v8::Integer::New(isolate(), 0)}, pending) || !get(js(serializationState), "node", active) || !get(js(legacy), "game", game)) return false;
    bool cloning = false;
    if (!game->IsNullOrUndefined()) {
        if (!get(game, "_isCloning", fresh)) return false;
        cloning = truth(fresh);
    }
    if (truth(pending) || receiver->StrictEquals(active) || cloning) return call(original, receiver, {}, result);
    if (!dynamic(receiver, "_shellState", {v8::Integer::New(isolate(), 1)}, cached)) return false;
    version = undefined();
    if (!cached->IsNullOrUndefined() && !get(cached, "version", version)) return false;
    if (!dynamic(receiver, "_readComponents", {version}, fresh)) return false;
    if (!truth(fresh)) {
        result = cached;
        return true;
    }
    if (!dynamic(receiver, "_shellState", {v8::Integer::New(isolate(), 1), fresh}, ignored)) return false;
    result = fresh;
    return true;
}
bool loopLength(Value list, uint32_t index, bool& inside) {
    Value length;
    int order;
    bool unordered;
    if (!get(list, "length", length) || !compare_native_pointer_values(v8::Number::New(isolate(), index), length, order, unordered)) return false;
    inside = !unordered && order < 0;
    return true;
}
bool forIn(Value receiver, const std::function<bool(Value)>& body) {
    if (receiver->IsNullOrUndefined()) return true;
    Object current;
    if (!receiver->ToObject(context()).ToLocal(&current)) return false;
    Arguments visited;
    while (!current.IsEmpty()) {
        v8::Local<v8::Array> names;
        if (!current->GetOwnPropertyNames(context(), static_cast<v8::PropertyFilter>(v8::ALL_PROPERTIES | v8::SKIP_SYMBOLS), v8::KeyConversionMode::kConvertToString).ToLocal(&names)) return false;
        for (uint32_t i = 0; i < names->Length(); ++i) {
            Value name, property, enumerable;
            if (!names->Get(context(), i).ToLocal(&name)) return false;
            bool duplicate = false;
            for (auto previous : visited)
                if (previous->StrictEquals(name)) duplicate = true;
            if (duplicate) continue;
            if (!current->GetOwnPropertyDescriptor(context(), name.As<v8::Name>()).ToLocal(&property)) return false;
            if (property->IsUndefined()) continue;
            visited.push_back(name);
            if (!get(property, "enumerable", enumerable)) return false;
            if (truth(enumerable) && !body(name)) return false;
        }
        Value parent;
        if (current->IsProxy()) {
            if (!call(js(reflectPrototype), undefined(), {current}, parent)) return false;
        } else
            parent = current->GetPrototype();
        current = parent->IsObject() ? parent.As<v8::Object>() : Object();
    }
    return true;
}
bool sloppySet(Value receiver, Value name, Value value) {
    Object object;
    if (!receiver->ToObject(context()).ToLocal(&object)) return false;
    if (receiver->IsObject() && !receiver->IsProxy()) {
        v8::Local<v8::Name> property;
        Value ownDescriptor, writable, enumerable, configurable, setter, data;
        if (!native_pointer_property_key(name, property) || !object->GetOwnPropertyDescriptor(context(), property).ToLocal(&ownDescriptor)) return false;
        if (ownDescriptor->IsObject()) {
            const auto descriptor = ownDescriptor.As<v8::Object>();
            if (own(descriptor, "writable", writable)) {
                if (!truth(writable)) return true;
                if (!get(descriptor, "enumerable", enumerable) || !get(descriptor, "configurable", configurable)) return false;
                const auto attributes = static_cast<v8::PropertyAttribute>((truth(enumerable) ? 0 : v8::DontEnum) | (truth(configurable) ? 0 : v8::DontDelete));
                return object->DefineOwnProperty(context(), property, value, attributes).FromMaybe(false);
            }
            if (own(descriptor, "set", setter)) {
                if (setter->IsUndefined()) return true;
                if (!tagged(setter, data)) return false;
                if (data->IsArray()) {
                    Value ignored;
                    return run(data.As<v8::Object>(), receiver, {value}, ignored);
                }
            }
        }
    }
    Value ignored;
    return call(js(reflectSet), undefined(), {object, name, value, receiver}, ignored);
}
bool fieldValue(Value owner, Value name, Value value, bool writable, bool supplied) {
    Value helpers, method, object, defineMethod, ignored;
    if (!get(js(fieldCleanup), "helpers", helpers) || !get(helpers, "value", method)) return false;
    if (!method->StrictEquals(js(originalValue))) return call(method, helpers, supplied ? Arguments{owner, name, value, v8::Boolean::New(isolate(), writable)} : Arguments{owner, name, value}, ignored);
    if (!objectMethod("defineProperty", object, defineMethod)) return false;
    const auto property = descriptor();
    property->CreateDataProperty(context(), key("value"), value).Check();
    property->CreateDataProperty(context(), key("enumerable"), undefined()).Check();
    property->CreateDataProperty(context(), key("writable"), supplied ? Value(v8::Boolean::New(isolate(), writable)) : undefined()).Check();
    return call(defineMethod, object, {owner, name, property}, ignored);
}
bool classOwn(Value ctor, const char* name, Value& result, bool optionalCall = false) {
    result = undefined();
    if (optionalCall && ctor->IsNullOrUndefined()) return true;
    Value method;
    if (!get(ctor, "hasOwnProperty", method)) return false;
    return optionalCall && method->IsNullOrUndefined() ? true : call(method, ctor, {key(name)}, result);
}
bool classInheritance(Value ctor, Value& result) {
    Value classes, method, object;
    if (!get(js(legacy), "Class", classes) || !get(classes, "getInheritanceChain", method)) return false;
    if (!method->StrictEquals(js(originalInheritance))) return call(method, classes, {ctor}, result);
    auto chain = v8::Array::New(isolate());
    while (true) {
        Value prototype, parent;
        if (!get(ctor, "prototype", prototype)) return false;
        parent = prototype;
        if (truth(prototype)) {
            Value selected, ignored;
            if (!objectMethod("getPrototypeOf", object, selected) || !call(selected, object, {prototype}, parent)) return false;
        }
        ctor = parent;
        if (truth(parent) && !get(parent, "constructor", ctor)) return false;
        if (!truth(ctor)) break;
        if (!get(context()->Global(), "Object", object)) return false;
        if (!ctor->StrictEquals(object) && !chain->CreateDataProperty(context(), chain->Length(), ctor).FromMaybe(false)) return false;
    }
    result = chain;
    return true;
}
bool createClassAttrs(Value owner, Value parent, Value& result) {
    result = v8::Object::New(isolate());
    if (truth(parent)) {
        Value object, method;
        if (!objectMethod("create", object, method) || !call(method, object, {parent}, result)) return false;
    }
    return fieldValue(owner, key("__attrs__"), result, false, false);
}
bool classAttrs(Value ctor, Value& result) {
    Value classes, attrs, method, present;
    if (!get(js(legacy), "Class", classes) || !get(classes, "Attr", attrs) || !get(attrs, "getClassAttrs", method)) return false;
    if (!method->StrictEquals(js(originalAttrsGet))) return call(method, attrs, {ctor}, result);
    if (!classOwn(ctor, "__attrs__", present)) return false;
    if (truth(present)) {
        if (!get(ctor, "__attrs__", result)) return false;
        if (truth(result)) return true;
    }
    if (!ctor->IsFunction()) {
        Value parent;
        return get(ctor, "constructor", parent) && classAttrs(parent, result) && createClassAttrs(ctor, result, result);
    }
    Value chain, length;
    if (!classInheritance(ctor, chain) || !get(chain, "length", length)) return false;
    double count;
    if (!length->NumberValue(context()).To(&count)) return false;
    for (double i = count - 1; i >= 0; --i) {
        Value base, inherited, parent, ignored;
        if (!get(chain, v8::Number::New(isolate(), i), base) || !classOwn(base, "__attrs__", present)) return false;
        inherited = present;
        if (truth(present) && !get(base, "__attrs__", inherited)) return false;
        if (!truth(inherited)) {
            if (!get(chain, v8::Number::New(isolate(), i + 1), parent)) return false;
            inherited = parent;
            if (truth(parent) && !get(parent, "__attrs__", inherited)) return false;
            if (!createClassAttrs(base, inherited, ignored)) return false;
        }
    }
    Value parent, inherited;
    if (!get(chain, "0", parent)) return false;
    inherited = parent;
    return (!truth(parent) || get(parent, "__attrs__", inherited)) && createClassAttrs(ctor, inherited, result) && get(ctor, "__attrs__", result);
}
bool compileFieldCleanup(Value receiver, Value ctor, Value& result) {
    Value type, classResult, classes, method, ignored;
    bool skipId = false;
    for (const char* name : {"Node", "Component"}) {
        if (!get(js(legacy), name, type) || !type->IsObject()) return fail("Invalid cleanup base class");
        if (!receiver->InstanceOf(context(), type.As<v8::Object>()).To(&skipId)) return false;
        if (skipId) break;
    }
    const auto rules = v8::Object::New(isolate());
    const auto addRule = [&](Value name, Value value, bool fromAttrs) {
        Value reset;
        if (value->IsString())
            reset = key("");
        else if (value->IsObject() || value->IsNull())
            reset = v8::Null(isolate());
        else if (fromAttrs && value->IsUndefined())
            reset = undefined();
        else
            return true;
        v8::Local<v8::Name> property;
        return native_pointer_property_key(name, property) && set(rules, property, reset);
    };
    if (!forIn(receiver, [&](Value name) {
            Value method, own, value;
            if (!get(receiver, "hasOwnProperty", method) || !call(method, receiver, {name}, own)) return false;
            if (!truth(own) || (skipId && name->StrictEquals(key("_id")))) return true;
            return get(receiver, name, value) && addRule(name, value, false);
        })) return false;
    if (!get(js(fieldCleanup), "classes", classes) || !get(classes, "_isCCClass", method)) return false;
    if (method->StrictEquals(js(originalClassTest))) {
        if (!classOwn(ctor, "__ctors__", classResult, true)) return false;
    } else if (!call(method, classes, {ctor}, classResult))
        return false;
    if (truth(classResult)) {
        Value attrs, props;
        if (!classAttrs(ctor, attrs) || !get(ctor, "__props__", props)) return false;
        for (uint32_t i = 0;; ++i) {
            bool inside;
            Value name, text, value;
            if (!loopLength(props, i, inside)) return false;
            if (!inside) break;
            if (!get(props, v8::Integer::NewFromUnsigned(isolate(), i), name)) return false;
            v8::Local<v8::String> string;
            if (!name->ToString(context()).ToLocal(&string)) return false;
            text = string;
            Object object;
            if (!attrs->ToObject(context()).ToLocal(&object)) return false;
            bool present;
            if (!object->Has(context(), string).To(&present)) return false;
            if (!present || (skipId && name->StrictEquals(key("_id")))) continue;
            if (!get(attrs, text, value) || !addRule(name, value, true)) return false;
        }
    }
    if (!fieldCleanupJIT) return make(DESTRUCT_FIELDS, "", 1, {rules, v8::False(isolate())}, result);
    auto plan = v8::Array::New(isolate());
    if (!forIn(rules, [&](Value name) {
            Value value;
            if (!get(rules, name, value)) return false;
            auto pair = v8::Array::New(isolate(), 2);
            pair->CreateDataProperty(context(), 0, name).Check();
            pair->CreateDataProperty(context(), 1, value).Check();
            return plan->CreateDataProperty(context(), plan->Length(), pair).FromMaybe(false);
        })) return false;
    return make(DESTRUCT_FIELDS, "anonymous", 1, {plan, v8::True(isolate())}, result, true);
}
bool findComponents(Value node, Value type, Value output, bool many, Value& result) {
    Value components, component, ignored;
    if (!get(node, "_components", components)) return false;
    result = many ? undefined() : Value(v8::Null(isolate()));
    for (uint32_t index = 0;; ++index) {
        bool inside;
        if (!loopLength(components, index, inside)) return false;
        if (!inside) return true;
        if (!get(components, v8::Integer::NewFromUnsigned(isolate(), index), component)) return false;
        if (!type->IsObject()) return fail("Invalid component constructor");
        bool matches;
        if (!component->InstanceOf(context(), type.As<v8::Object>()).To(&matches)) return false;
        if (!matches) continue;
        if (!many) {
            result = component;
            return true;
        }
        if (!dynamic(output, "push", {component}, ignored)) return false;
    }
}
bool findChildComponents(Value children, Value type, Value output, bool many, Value& result) {
    result = many ? undefined() : Value(v8::Null(isolate()));
    for (uint32_t index = 0;; ++index) {
        bool inside;
        Value node, component, descendants, length, ignored;
        if (!loopLength(children, index, inside)) return false;
        if (!inside) return true;
        if (!get(children, v8::Integer::NewFromUnsigned(isolate(), index), node) || !dynamic(js(viewNodeClass), many ? "_findComponents" : "_findComponent", many ? Arguments{node, type, output} : Arguments{node, type}, component)) return false;
        if (!many && truth(component)) {
            result = component;
            return true;
        }
        if (!get(node, "children", descendants) || !get(descendants, "length", length)) return false;
        int order;
        bool unordered;
        if (!compare_native_pointer_values(length, v8::Integer::New(isolate(), 0), order, unordered)) return false;
        if (unordered || order <= 0) continue;
        if (!dynamic(js(viewNodeClass), many ? "_findChildComponents" : "_findChildComponent", many ? Arguments{descendants, type, output} : Arguments{descendants, type}, component)) return false;
        if (!many && truth(component)) {
            result = component;
            return true;
        }
    }
}
bool passive(Value receiver, const char* name, Value& value) {
    for (Value current = receiver; current->IsObject() && !current->IsProxy(); current = current.As<v8::Object>()->GetPrototype()) {
        Value descriptor;
        if (!current.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key(name)).ToLocal(&descriptor)) return false;
        if (descriptor->IsUndefined()) continue;
        return descriptor->IsObject() && own(descriptor.As<v8::Object>(), "value", value);
    }
    return false;
}
bool assetParentApply(Value constructor, Value& invoker) {
    if (constructor->IsProxy()) {
        for (const auto& entry : strictMethods) {
            if (constructor->StrictEquals(js(entry.function))) {
                constructor = constructor.As<v8::Proxy>()->GetTarget();
                break;
            }
        }
    }
    return passive(constructor, "apply", invoker) && invoker->StrictEquals(js(applyBuiltin));
}
bool imageInstance(Value source, Value window, const char* name, bool& result) {
    Value type;
    if (!get(window, name, type)) return false;
    if (!type->IsObject()) return fail("Invalid image constructor");
    return source->InstanceOf(context(), type.As<v8::Object>()).To(&result);
}
bool imageBitmap(Value setup, Value source, bool& result) {
    Value sys, method, features, feature, supported, type;
    result = false;
    if (!get(setup, "sys", sys) || !get(sys, "hasFeature", method) || !get(sys, "Feature", features) || !get(features, "IMAGE_BITMAP", feature) || !call(method, sys, {feature}, supported)) return false;
    if (!truth(supported)) return true;
    bool exists;
    if (!context()->Global()->Has(context(), key("ImageBitmap")).To(&exists)) return false;
    if (!exists) {
        isolate()->ThrowException(v8::Exception::ReferenceError(key("ImageBitmap is not defined")));
        return false;
    }
    if (!get(context()->Global(), "ImageBitmap", type)) return false;
    if (!type->IsObject()) return fail("Invalid ImageBitmap constructor");
    return source->InstanceOf(context(), type.As<v8::Object>()).To(&result);
}
bool nativeImage(Value setup, Value source, bool& result) {
    Value option, window, value;
    if (!get(setup, "alipay", option)) return false;
    bool mini = truth(option);
    if (!mini && !get(setup, "xiaomi", option)) return false;
    mini = mini || truth(option);
    if (mini) {
        if (!source->IsObject()) return fail("Invalid native image source");
        if (!source.As<v8::Object>()->Has(context(), key("_data")).To(&result)) return false;
        result = !result;
        return true;
    }
    if (!get(setup, "native", option)) return false;
    if (truth(option)) {
        if (!get(source, "_compressed", value)) return false;
        if (value->IsTrue()) {
            result = false;
            return true;
        }
    }
    if (!get(setup, "window", window) || !imageInstance(source, window, "HTMLImageElement", result)) return false;
    if (result) return true;
    if (!imageInstance(source, window, "HTMLCanvasElement", result)) return false;
    return result || imageBitmap(setup, source, result);
}
bool removeImageDependency(Value array, Value index) {
    Value length, last, value;
    int order;
    bool unordered;
    if (!get(array, "length", length) || !compare_native_pointer_values(index, v8::Integer::New(isolate(), 0), order, unordered)) return false;
    if (!unordered && order < 0) return true;
    if (!compare_native_pointer_values(index, length, order, unordered)) return false;
    if (!unordered && order >= 0) return true;
    return subtract_native_pointer_values(length, v8::Integer::New(isolate(), 1), last) && get(array, last, value) && set(array, index, value) && subtract_native_pointer_values(length, v8::Integer::New(isolate(), 1), last) && set(array, "length", last);
}
bool assetHas(Value map, Value name, bool& result) {
    if (!map->IsObject()) return fail("Invalid asset service map");
    v8::Local<v8::Name> property;
    return native_pointer_property_key(name, property) && map.As<v8::Object>()->Has(context(), property).To(&result);
}
bool assetGlobal(const char* name, Value& result) {
    bool present;
    if (!context()->Global()->Has(context(), key(name)).To(&present)) return false;
    if (!present) {
        isolate()->ThrowException(v8::Exception::ReferenceError(key((std::string(name) + " is not defined").c_str())));
        return false;
    }
    return get(context()->Global(), name, result);
}
bool assetDelete(Value map, Value name) {
    Object object;
    v8::Local<v8::Name> property;
    if (!map->ToObject(context()).ToLocal(&object) || !native_pointer_property_key(name, property)) return false;
    const auto removed = object->Delete(context(), property);
    return removed.IsJust() && (removed.FromJust() || fail("Cannot delete asset service property"));
}
bool assetMap(Value& result) {
    Value utilities, expected, object, method, ignored;
    if (!get(js(assetManagement), "utilities", utilities) || !get(utilities, "createMap", method) || !get(js(assetManagement), "map", expected)) return false;
    if (!method->StrictEquals(expected)) return call(method, utilities, {v8::True(isolate())}, result);
    return objectMethod("create", object, method) && call(method, object, {v8::Null(isolate())}, result) && set(result, ".", v8::Integer::New(isolate(), 1)) && set(result, "/", v8::Integer::New(isolate(), 1)) && assetDelete(result, key(".")) && assetDelete(result, key("/"));
}
bool descendAssetRefs(Value asset, Value refs, Value exclude, int operation) {
    Value method, uuid, dependencies, length, assets, ignored;
    if (!get(exclude, "push", method) || !get(asset, "_uuid", uuid) || !call(method, exclude, {uuid}, ignored) || !get(js(assetManagement), "depends", dependencies) || !get(dependencies, "getDeps", method) || !get(asset, "_uuid", uuid) || !call(method, dependencies, {uuid}, dependencies) || !get(dependencies, "length", length) || !get(js(assetManagement), "assets", assets)) return false;
    for (double i = 0;; ++i) {
        bool before;
        Value dependency, value, result;
        if (!materialIndexBefore(i, length, before)) return false;
        if (!before) return true;
        if (!get(assets, "get", method) || !get(dependencies, v8::Number::New(isolate(), i), value) || !call(method, assets, {value}, dependency)) return false;
        if (!truth(dependency)) continue;
        if (!get(dependency, "_uuid", uuid)) return false;
        bool present;
        if (!assetHas(refs, uuid, present)) return false;
        v8::Local<v8::Name> property;
        if (!native_pointer_property_key(uuid, property)) return false;
        if (present ? !get(refs, property, value) : !get(dependency, "refCount", value)) return false;
        if (!add_native_pointer_values(value, v8::Integer::New(isolate(), operation), result) || !set(refs, property, result) || !dynamic(exclude, "includes", {uuid}, result)) return false;
        if (!truth(result) && !descendAssetRefs(dependency, refs, exclude, operation)) return false;
    }
}
bool circularAssetRefs(Value asset, Value& result) {
    Value object, method, refs, uuid, count, ignored;
    if (!objectMethod("create", object, method) || !call(method, object, {v8::Null(isolate())}, refs) || !get(asset, "_uuid", uuid)) return false;
    v8::Local<v8::Name> property;
    if (!native_pointer_property_key(uuid, property) || !get(asset, "refCount", count) || !set(refs, property, count) || !descendAssetRefs(asset, refs, js(releaseTemps), -1) || !set(js(releaseTemps), "length", v8::Integer::New(isolate(), 0)) || !get(asset, "_uuid", uuid) || !get(refs, uuid, count)) return false;
    if (!count->StrictEquals(v8::Integer::New(isolate(), 0))) return get(asset, "_uuid", uuid) && get(refs, uuid, result);
    Value assets;
    if (!get(js(assetManagement), "assets", assets) || !forIn(refs, [&](Value key) {
            Value value, asset;
            if (!get(refs, key, value)) return false;
            if (value->StrictEquals(v8::Integer::New(isolate(), 0))) return true;
            return dynamic(assets, "get", {key}, asset) && descendAssetRefs(asset, refs, js(releaseTemps), 1);
        })) return false;
    return set(js(releaseTemps), "length", v8::Integer::New(isolate(), 0)) && get(asset, "_uuid", uuid) && get(refs, uuid, result);
}
bool visitPersistAsset(Value asset, Value dependencies) {
    Value uuid, method, ignored;
    if (!get(asset, "_uuid", uuid)) return false;
    return !truth(uuid) || (get(dependencies, "push", method) && get(asset, "_uuid", uuid) && call(method, dependencies, {uuid}, ignored));
}
bool visitPersistAssetValue(Value value, Value dependencies) {
    Value type;
    bool asset;
    if (!get(js(assetManagement), "asset", type) || !type->IsObject() || !value->InstanceOf(context(), type.As<v8::Object>()).To(&asset)) return false;
    return !asset || visitPersistAsset(value, dependencies);
}
bool visitPersistComponent(Value component, Value dependencies) {
    Value object, method, properties;
    if (!objectMethod("getOwnPropertyNames", object, method) || !call(method, object, {component}, properties)) return false;
    for (double i = 0;; ++i) {
        Value length, name, value, array, selected, entries;
        bool before;
        if (!get(properties, "length", length) || !materialIndexBefore(i, length, before)) return false;
        if (!before) return true;
        if (!get(properties, v8::Number::New(isolate(), i), name)) return false;
        if (name->StrictEquals(key("node")) || name->StrictEquals(key("__eventTargets"))) continue;
        if (!get(component, name, value)) return false;
        if (!value->IsObject() || value.As<v8::Object>()->IsCallable()) continue;
        if (!assetGlobal("Array", array) || !get(array, "isArray", method) || !call(method, array, {value}, selected)) return false;
        if (truth(selected)) {
            for (double j = 0;; ++j) {
                if (!get(value, "length", length) || !materialIndexBefore(j, length, before)) return false;
                if (!before) break;
                if (!get(value, v8::Number::New(isolate(), j), selected) || !visitPersistAssetValue(selected, dependencies)) return false;
            }
        } else {
            if (!get(value, "constructor", selected)) return false;
            bool plain = !truth(selected);
            if (!plain) {
                if (!get(value, "constructor", selected) || !assetGlobal("Object", object)) return false;
                plain = selected->StrictEquals(object);
            }
            if (plain) {
                if (!objectMethod("getOwnPropertyNames", object, method) || !call(method, object, {value}, entries)) return false;
                for (double j = 0;; ++j) {
                    if (!get(entries, "length", length) || !materialIndexBefore(j, length, before)) return false;
                    if (!before) break;
                    if (!get(entries, v8::Number::New(isolate(), j), name) || !get(value, name, selected) || !visitPersistAssetValue(selected, dependencies)) return false;
                }
            } else if (!visitPersistAssetValue(value, dependencies))
                return false;
        }
    }
}
bool visitPersistNode(Value node, Value dependencies) {
    for (const auto& entry : {std::pair<const char*, bool>{"_components", true}, {"_children", false}}) {
        for (double i = 0;; ++i) {
            Value entries, length, value;
            bool before;
            if (!get(node, entry.first, entries) || !get(entries, "length", length) || !materialIndexBefore(i, length, before)) return false;
            if (!before) break;
            if (!get(node, entry.first, entries) || !get(entries, v8::Number::New(isolate(), i), value)) return false;
            if (entry.second ? !visitPersistComponent(value, dependencies) : !visitPersistNode(value, dependencies)) return false;
        }
    }
    return true;
}
bool updatePersistRefs(Value dependencies, bool add, Value scene = v8::Local<v8::Value>()) {
    Value assets, method, length, value, asset, ignored;
    if (!get(js(assetManagement), "assets", assets) || !get(dependencies, "length", length)) return false;
    for (double i = 0;; ++i) {
        bool before;
        if (!materialIndexBefore(i, length, before)) return false;
        if (!before) return true;
        if (!get(assets, "get", method) || !get(dependencies, v8::Number::New(isolate(), i), value) || !call(method, assets, {value}, asset)) return false;
        if (!truth(asset)) continue;
        if (!get(asset, add ? "addRef" : "decRef", method)) return false;
        Arguments args;
        if (!scene.IsEmpty()) {
            if (!get(js(assetManagement), "test", value)) return false;
            if (!truth(value) && !get(scene, "autoReleaseAssets", value)) return false;
            args.push_back(value);
        }
        if (!call(method, asset, args, ignored)) return false;
    }
}
bool schedulerDiagnostic(const char* name, Arguments args) {
    Value api, method, ignored;
    return get(js(schedulerRuntime), "api", api) && get(api, name, method) && call(method, undefined(), args, ignored);
}
bool directorScope(const std::function<bool()>& action) {
    NativeEventScope scope;
    v8::TryCatch catcher(isolate());
    if (!action()) {
        if (catcher.HasCaught()) catcher.ReThrow();
        return false;
    }
    if (!scope.failed()) return true;
    Value error;
    if (!get(scope.frame()->_getJSObject(), "error", error)) return false;
    scope.restore();
    isolate()->ThrowException(error);
    catcher.ReThrow();
    return false;
}
bool sceneCallback(const std::function<bool()>& action) {
    v8::TryCatch catcher(isolate());
    if (action()) return true;
    if (catcher.HasCaught()) {
        const auto error = catcher.Exception();
        catcher.Reset();
        se::HandleObject envelope(se::Object::createPlainObject());
        envelope->_getJSObject()->CreateDataProperty(context(), key("error"), error).Check();
        capture_native_event_error(envelope.get());
        if (catcher.HasCaught()) catcher.ReThrow();
    }
    return false;
}
bool sceneType(Value setup, Value input, bool assertPresent, Value& result) {
    Value type, method, ignored, condition;
    bool instance;
    result = input;
    if (!get(setup, "asset", type) || !type->IsObject() || !result->InstanceOf(context(), type.As<v8::Object>()).To(&instance)) return false;
    if (instance && !get(result, "scene", result)) return false;
    if (!get(setup, "assert", method)) return false;
    if (assertPresent && (!booleanValue(result, condition) || !call(method, undefined(), {condition, v8::Integer::New(isolate(), 1205)}, ignored))) return false;
    return get(setup, "scene", type) && type->IsObject() && result->InstanceOf(context(), type.As<v8::Object>()).To(&instance) && call(method, undefined(), {v8::Boolean::New(isolate(), instance), v8::Integer::New(isolate(), 1216)}, ignored);
}
bool sceneTimer(const char* name, Value sceneName) {
    Value console, method, ignored;
    v8::Local<v8::String> label;
    return get(context()->Global(), "console", console) && get(console, name, method) && sceneName->ToString(context()).ToLocal(&label) && call(method, console, {v8::String::Concat(isolate(), key("LoadScene "), label)}, ignored);
}
bool schedulerTargetKey(Value target, Value& result) {
    Value value, method;
    result = undefined();
    if (!get(target, "uuid", value)) return false;
    if (!truth(value) && !get(target, "id", value)) return false;
    if (!truth(value)) return schedulerDiagnostic("error", {v8::Integer::New(isolate(), 1510)});
    return assetGlobal("String", method) && call(method, undefined(), {value}, result);
}
bool schedulerDispatch(Value owner, int operation, Arguments arguments, Value& result) {
    NativeEventScope scope;
    v8::TryCatch catcher(isolate());
    Value method, controller;
    arguments.insert(arguments.begin(), v8::Integer::New(isolate(), operation));
    const bool ok = get(js(schedulerRuntime), "ensure", method) && call(method, undefined(), {owner}, controller) && dynamic(controller, "_dispatch", arguments, result);
    if (!ok) {
        if (catcher.HasCaught()) catcher.ReThrow();
        return false;
    }
    if (!scope.failed()) return true;
    Value error;
    if (!get(scope.frame()->_getJSObject(), "error", error)) return false;
    scope.restore();
    isolate()->ThrowException(error);
    catcher.ReThrow();
    return false;
}
bool installMember(Object prototype, Object descriptors, const char* name, Method kind, int length,
                   bool getter, Method setter, Arguments captures, bool classMember = false, bool strictReceiver = false, bool arrow = false, const char* functionName = nullptr) {
    Value expected, current, original, selected, configurable, enumerable, writable, replacement;
    if (!get(descriptors, name, expected)) return false;
    if (!expected->IsObject()) return true;
    if (!prototype->GetOwnPropertyDescriptor(context(), key(name)).ToLocal(&current)) return false;
    if (!current->IsObject() || !own(expected.As<v8::Object>(), getter ? "get" : "value", original) || !own(current.As<v8::Object>(), getter ? "get" : "value", selected) || !original->StrictEquals(selected) || !get(current, "configurable", configurable) || !configurable->IsTrue()) return true;
    const std::string methodName = functionName ? functionName : classMember ? (getter ? std::string("get ") + name : name)
                                                             : getter        ? "get"
                                                                             : "";
    if (!make(kind, methodName.c_str(), length, captures, replacement, !getter && !classMember && !arrow, strictReceiver) || !get(current, "enumerable", enumerable)) return false;
    if (!getter) {
        if (!get(current, "writable", writable)) return false;
        v8::PropertyDescriptor descriptor(replacement, truth(writable));
        descriptor.set_enumerable(truth(enumerable));
        descriptor.set_configurable(true);
        return prototype->DefineProperty(context(), key(name), descriptor).FromMaybe(false);
    }
    Value actualSetter, expectedSetter;
    if (!get(current, "set", actualSetter)) return false;
    if (setter != NO_SETTER && own(expected.As<v8::Object>(), "set", expectedSetter) && expectedSetter->StrictEquals(actualSetter)) {
        const auto setterName = classMember ? std::string("set ") + name : "set";
        if (!make(setter, setterName.c_str(), 1, captures, actualSetter, false, strictReceiver)) return false;
    }
    v8::PropertyDescriptor descriptor(replacement, actualSetter);
    descriptor.set_enumerable(truth(enumerable));
    descriptor.set_configurable(true);
    return prototype->DefineProperty(context(), key(name), descriptor).FromMaybe(false);
}
void retainDirectorRootView(cc::Root* root) {
    se::AutoHandleScope scope;
    se::Value wrapper;
    if (root) {
        if (!nativevalue_to_se(root, wrapper)) return;
        wrapper.setObject(wrapper.toObject(), true);
    }
    directorRootView = std::move(wrapper);
}
bool directorRootCall(Method kind, const Arguments& arguments, Value& result) {
    auto* director = cc::Director::getInstance();
    if (kind == DIRECTOR_ROOT_GET) {
        auto* root = director->getRoot();
        if (!root) {
            result = v8::Null(isolate());
            return true;
        }
        if (!directorRootView.isObject()) retainDirectorRootView(root);
        if (!directorRootView.isObject()) return false;
        result = js(directorRootView);
        return true;
    }
    const auto value = arguments.empty() ? undefined() : arguments[0];
    cc::Root* root = nullptr;
    if (!value->IsNull()) {
        auto* wrapper = value->IsObject() && !value->IsProxy() ? se::internal::getPrivate(isolate(), value) : nullptr;
        if (!wrapper || wrapper->_getClass() != __jsb_cc_Root_class || !wrapper->getPrivateData()) return fail("Director root must be a native Root or null");
        root = static_cast<cc::Root*>(wrapper->getPrivateData());
    }
    director->setRoot(root);
    return true;
}
bool installDirectorRootState(Object owner, Object descriptors) {
    Value expected, current, previous, value, configurable, enumerable, writable;
    if (!get(descriptors, "_root", expected) || !owner->GetOwnPropertyDescriptor(context(), key("_root")).ToLocal(&current)) return false;
    if (!expected->IsObject() || !current->IsObject() || !own(expected.As<v8::Object>(), "value", previous) || !own(current.As<v8::Object>(), "value", value) || !previous->StrictEquals(value) || !value->IsNull()) return true;
    if (!get(current, "configurable", configurable) || !get(current, "enumerable", enumerable) || !get(current, "writable", writable)) return false;
    if (!configurable->IsTrue() || !writable->IsTrue()) return true;
    Value getter, setter;
    if (!make(DIRECTOR_ROOT_GET, "get", 0, {}, getter, false, true) || !make(DIRECTOR_ROOT_SET, "set", 1, {}, setter, false, true)) return false;
    auto* director = cc::Director::getInstance();
    director->setRootOwnership(retainDirectorRootView);
    retainDirectorRootView(director->getRoot());
    v8::PropertyDescriptor descriptor(getter, setter);
    descriptor.set_enumerable(truth(enumerable));
    descriptor.set_configurable(true);
    return owner->DefineProperty(context(), key("_root"), descriptor).FromMaybe(false);
}
bool installDirectorLoadingState(Object owner, Object descriptors) {
    Value expected, current, previous, value, configurable, enumerable, writable;
    if (!get(descriptors, "_loadingScene", expected) || !owner->GetOwnPropertyDescriptor(context(), key("_loadingScene")).ToLocal(&current)) return false;
    // Only replace the unchanged bootstrap data field. User accessors and
    // alternate shells keep their existing boundary behavior.
    if (!expected->IsObject() || !current->IsObject() || !own(expected.As<v8::Object>(), "value", previous) || !own(current.As<v8::Object>(), "value", value) || !previous->StrictEquals(value) || !value->IsString()) return true;
    if (!get(current, "configurable", configurable) || !get(current, "enumerable", enumerable) || !get(current, "writable", writable)) return false;
    if (!configurable->IsTrue() || !writable->IsTrue()) return true;
    Value getter, setter;
    if (!make(DIRECTOR_LOADING_GET, "get", 0, {}, getter, false, true) || !make(DIRECTOR_LOADING_SET, "set", 1, {}, setter, false, true)) return false;
    const v8::String::Value characters(isolate(), value);
    if (!*characters) return false;
    cc::Director::getInstance()->setLoadingScene(std::u16string(*characters, *characters + characters.length()));
    v8::PropertyDescriptor descriptor(getter, setter);
    descriptor.set_enumerable(truth(enumerable));
    descriptor.set_configurable(true);
    return owner->DefineProperty(context(), key("_loadingScene"), descriptor).FromMaybe(false);
}
bool configureComponentValues(Value values) {
    Value constructor, base, snapshot, prototype;
    if (values->IsObject()) {
        if (!get(values, "base", base) || !base->IsFunction()) return false;
        root(base, componentValueType);
        if (!get(values, "color", constructor) || !constructor->IsFunction()) return false;
        if (!componentColor.isObject()) {
            root(constructor, componentColor);
            if (!get(constructor, "prototype", prototype) || !prototype->IsObject() || !get(values, "colorDescriptors", snapshot) || !snapshot->IsObject()) return false;
            const auto proto = prototype.As<v8::Object>(), descriptors = snapshot.As<v8::Object>();
            uint32_t channel = 0;
            for (const char* name : {"r", "g", "b", "a"}) {
                if (!installMember(proto, descriptors, name, COLOR_GET, 0, true, COLOR_SET, {key(std::to_string(channel++).c_str())}, true, true)) return false;
            }
            if (!installMember(proto, descriptors, "equals", COLOR_EQUALS, 1, false, NO_SETTER, {}, true, true) || !installMember(proto, descriptors, "set", COLOR_SET_VALUE, 4, false, NO_SETTER, {}, true, true) || !installMember(proto, descriptors, "clone", COLOR_CLONE, 0, false, NO_SETTER, {}, true, true) || !installMember(proto, descriptors, "fromHEX", COLOR_FROM_HEX, 1, false, NO_SETTER, {}, true, true) || !get(values, "colorStatics", snapshot) || !snapshot->IsObject() || !installMember(constructor.As<v8::Object>(), snapshot.As<v8::Object>(), "fromUint32", COLOR_FROM_BITS, 2, false, NO_SETTER, {}, true, true) || !installMember(constructor.As<v8::Object>(), snapshot.As<v8::Object>(), "toUint32", COLOR_TO_BITS, 1, false, NO_SETTER, {}, true, true)) return false;
        }
        if (!get(values, "rect", constructor)) return false;
        if (constructor->IsFunction() && !componentRect.isObject()) {
            root(constructor, componentRect);
            if (!get(constructor, "prototype", prototype) || !prototype->IsObject() || !get(values, "rectDescriptors", snapshot) || !snapshot->IsObject() || !installMember(prototype.As<v8::Object>(), snapshot.As<v8::Object>(), "clone", RECT_CLONE, 0, false, NO_SETTER, {}, true, true) || !installMember(prototype.As<v8::Object>(), snapshot.As<v8::Object>(), "set", RECT_SET_VALUE, 4, false, NO_SETTER, {}, true, true) || !installMember(prototype.As<v8::Object>(), snapshot.As<v8::Object>(), "equals", RECT_EQUALS, 1, false, NO_SETTER, {}, true, true)) return false;
        }
    }
    return true;
}
cc::Component* nativeControl(Value receiver) {
    auto* object = receiver->IsObject() && !receiver->IsProxy() ? se::internal::getPrivate(isolate(), receiver) : nullptr;
    if (!object) return nullptr;
    const auto* type = object->_getClass();
    return type == __jsb_cc_Button_class || type == __jsb_cc_Toggle_class || type == __jsb_cc_ToggleContainer_class
               ? static_cast<cc::Component*>(object->getPrivateData())
               : nullptr;
}
bool controlValid(Value value, bool& valid, bool strict = false) {
    valid = !value->IsUndefined();
    if (value->IsNull())
        valid = false;
    else if (value->IsObject() && !value.As<v8::Object>()->IsCallable()) {
        Value flags;
        int32_t bits;
        if (!get(value, "_objFlags", flags) || !flags->Int32Value(context()).To(&bits)) return false;
        valid = !(bits & (strict ? 5 : 1));
    }
    return true;
}
bool controlClassId(Value value, Value& result, bool* found = nullptr) {
    Value prototype, ownId, constructor;
    result = key("");
    if (found) *found = false;
    if (value->IsFunction()) {
        if (!get(value, "prototype", prototype) || !dynamic(prototype, "hasOwnProperty", {key("__cid__")}, ownId)) return false;
        if (truth(ownId)) {
            if (found) *found = true;
            return get(value, "prototype", prototype) && get(prototype, "__cid__", result);
        }
    }
    if (!truth(value)) return true;
    if (!get(value, "constructor", constructor)) return false;
    if (!truth(constructor)) return true;
    if (!get(value, "constructor", constructor) || !get(constructor, "prototype", prototype)) return false;
    if (!truth(prototype)) return true;
    if (!dynamic(prototype, "hasOwnProperty", {key("__cid__")}, ownId)) return false;
    if (!truth(ownId)) return true;
    if (found) *found = true;
    return get(value, "__cid__", result);
}
bool controlClassName(Value value, Value& result) {
    Value prototype, present, name, method, text, first, match, length;
    result = key("");
    if (!value->IsFunction()) {
        if (!truth(value) || !get(value, "constructor", name)) return !truth(value);
        if (!truth(name)) return true;
        // Keep recursion at the VM call boundary, including its stack checks.
        return make(CONTROL_CLASS_NAME, "getClassName", 1, {}, method) && get(value, "constructor", name) && method.As<v8::Function>()->Call(context(), undefined(), 1, &name).ToLocal(&result);
    }
    if (!get(value, "prototype", prototype)) return false;
    if (truth(prototype)) {
        if (!dynamic(prototype, "hasOwnProperty", {key("__classname__")}, present)) return false;
        if (truth(present)) {
            if (!get(prototype, "__classname__", name)) return false;
            if (truth(name)) return get(prototype, "__classname__", result);
        }
    }
    if (!get(value, "name", name)) return false;
    if (truth(name)) {
        if (!get(value, "name", result)) return false;
    } else {
        if (!get(value, "toString", method)) return false;
        if (truth(method)) {
            if (!dynamic(value, "toString", {}, text) || !dynamic(text, "charAt", {v8::Integer::New(isolate(), 0)}, first)) return false;
            v8::Local<v8::RegExp> pattern;
            if (!v8::RegExp::New(context(), key(first->StrictEquals(key("[")) ? R"(\[\w+\s*(\w+)\])" : R"(^function\s*(\w+))"), v8::RegExp::kNone).ToLocal(&pattern) || !dynamic(pattern, "exec", {text}, match)) return false;
            if (truth(match)) {
                if (!get(match, "length", length)) return false;
                if (length->StrictEquals(v8::Integer::New(isolate(), 2)) && !get(match, "1", result)) return false;
            }
        }
    }
    if (result->StrictEquals(key("Object"))) result = key("");
    return true;
}
bool publicUtilityProxy(Value original, Value body, Value& result) {
    if (!original->IsFunction()) return fail("Invalid public utility declaration");
    const auto handler = v8::Object::New(isolate());
    Value apply, construct, prototype, current, constructor, writable, enumerable, configurable;
    v8::Local<v8::Proxy> proxy;
    if (!make(PUBLIC_UTILITY_APPLY, "apply", 3, {body}, apply) || !make(PUBLIC_UTILITY_CONSTRUCT, "construct", 3, {body}, construct) || !handler->CreateDataProperty(context(), key("apply"), apply).FromMaybe(false) || !handler->CreateDataProperty(context(), key("construct"), construct).FromMaybe(false) || !v8::Proxy::New(context(), original.As<v8::Object>(), handler).ToLocal(&proxy)) return false;
    if (!get(original, "prototype", prototype)) return false;
    if (prototype->IsObject()) {
        if (!prototype.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("constructor")).ToLocal(&current)) return false;
        if (current->IsObject() && own(current.As<v8::Object>(), "value", constructor) && constructor->StrictEquals(original)) {
            if (!get(current, "writable", writable) || !get(current, "enumerable", enumerable) || !get(current, "configurable", configurable)) return false;
            v8::PropertyDescriptor descriptor(proxy, truth(writable));
            descriptor.set_enumerable(truth(enumerable));
            descriptor.set_configurable(truth(configurable));
            if (!prototype.As<v8::Object>()->DefineProperty(context(), key("constructor"), descriptor).FromMaybe(false)) return false;
        }
    }
    Value data;
    if (!tagged(body, data) || !data->IsArray()) return false;
    StrictMethod entry;
    root(proxy, entry.function);
    root(data, entry.data);
    strictMethods.push_back(std::move(entry));
    result = proxy;
    return true;
}
bool cloneObjectValue(Value value) {
    return value->IsObject() && !value.As<v8::Object>()->IsCallable();
}
bool captureCloneDefaults(Value setup) {
    Value node, attrs, types;
    if (!get(setup, "node", node) || !get(node, "__attrs__", attrs) || !get(setup, "math", types) || !attrs->IsObject() || !types->IsArray()) return false;
    const auto factories = v8::Array::New(isolate());
    const char* fields[]{"_children", "_components", "_lpos", "_lrot", "_lscale", "_euler"};
    for (const char* field : fields) {
        Value definition;
        if (!get(attrs, (std::string(field) + "$_$default").c_str(), definition) || !factories->CreateDataProperty(context(), factories->Length(), definition).FromMaybe(false)) return false;
    }
    const auto math = v8::Array::New(isolate());
    for (uint32_t i = 0; i < types.As<v8::Array>()->Length(); ++i) {
        Value type, prototype, equals, staticEquals;
        if (!get(types, v8::Integer::NewFromUnsigned(isolate(), i), type) || !get(type, "prototype", prototype) || !get(prototype, "equals", equals)) return false;
        // Script methods retain their lexical class receiver. Native Vec2/Vec3
        // equals captures the public constructor instead of the proxy target.
        auto owner = type;
        while (owner->IsProxy()) owner = owner.As<v8::Proxy>()->GetTarget();
        for (const auto& entry : strictMethods) {
            if (!equals->StrictEquals(js(entry.function))) continue;
            const auto data = js(entry.data).As<v8::Object>();
            Value kind;
            if (!data->Get(context(), 0).ToLocal(&kind)) return false;
            if ((kind->StrictEquals(v8::Integer::New(isolate(), VEC3_EQUALS)) || kind->StrictEquals(v8::Integer::New(isolate(), VEC2_EQUALS))) && !data->Get(context(), 1).ToLocal(&owner)) return false;
            break;
        }
        if (!get(owner, "equals", staticEquals)) return false;
        const auto row = v8::Array::New(isolate(), 5);
        if (!row->CreateDataProperty(context(), 0, type).FromMaybe(false) || !row->CreateDataProperty(context(), 1, prototype).FromMaybe(false) || !row->CreateDataProperty(context(), 2, equals).FromMaybe(false) || !row->CreateDataProperty(context(), 3, staticEquals).FromMaybe(false) || !row->CreateDataProperty(context(), 4, owner).FromMaybe(false) || !math->CreateDataProperty(context(), i, row).FromMaybe(false)) return false;
    }
    root(factories, cloneDefaultFactories);
    root(math, cloneDefaultMath);
    return true;
}
bool cloneConstruct(Value constructor, const Arguments& arguments, Value& result) {
    if (cloneDefaultRecords.isObject()) {
        Value type;
        if (!get(js(cloneDefaultRecords), "PrefabInfo", type)) return false;
        if (type->IsFunction() && constructor->StrictEquals(type) && arguments.empty()) {
            if (!allocate(constructor, result)) return false;
            for (const char* field : {"root", "asset", "fileId", "instance", "targetOverrides", "nestedPrefabInstanceRoots"}) {
                if (!set(result, field, std::strcmp(field, "fileId") == 0 ? Value(key("")) : undefined())) return false;
            }
            return true;
        }
    }
    if (cloneDefaultMath.isObject() && constructor->IsFunction() && !constructor->IsProxy()) {
        const auto origin = constructor.As<v8::Function>()->GetScriptOrigin().ResourceName();
        if (!origin.IsEmpty() && origin->StrictEquals(key("src/cocos-js/cc.js"))) {
            const auto rows = js(cloneDefaultMath).As<v8::Array>();
            for (uint32_t i = 0; i < rows->Length(); ++i) {
                Value row, type;
                if (!rows->Get(context(), i).ToLocal(&row) || !get(row, "0", type)) return false;
                if (!constructor->StrictEquals(type)) continue;
                const auto base = constructor.As<v8::Object>()->GetPrototype();
                if (base->StrictEquals(js(valueType))) {
                    if (!allocate(constructor, result)) return false;
                } else if (!construct(base, {}, constructor, result))
                    return false;
                const char* fields[]{"x", "y", "z", "w"};
                const auto count = i == 1 ? 3U : i == 2 ? 4U
                                                        : 2U;
                const auto first = arguments.empty() ? undefined() : arguments[0];
                for (uint32_t j = 0; j < count; ++j) {
                    const char* field = i == 3 ? (j == 0 ? "width" : "height") : fields[j];
                    Value value;
                    if (cloneObjectValue(first) || first->IsNull()) {
                        if (!get(first, field, value)) return false;
                    } else {
                        value = j < arguments.size() ? arguments[j] : undefined();
                        if (i == 2 && j == 3) {
                            if (value->IsNullOrUndefined()) value = v8::Integer::New(isolate(), 1);
                        } else if (!truth(value))
                            value = v8::Integer::New(isolate(), 0);
                    }
                    if (!set(result, field, value)) return false;
                }
                return true;
            }
        }
    }
    return construct(constructor, arguments, constructor, result);
}
bool captureUICloneDefaults() {
    if (!cloneUIClass.isObject() || !prefabRuntime.isObject() || cloneUIFactories.isObject()) return true;
    Value attrs;
    if (!classAttrs(js(cloneUIClass), attrs)) return false;
    const auto factories = v8::Array::New(isolate());
    for (const char* name : {"_contentSize$_$default", "_anchorPoint$_$default"}) {
        Value factory;
        if (!get(attrs, name, factory) || !factories->CreateDataProperty(context(), factories->Length(), factory).FromMaybe(false)) return false;
    }
    root(factories, cloneUIFactories);
    return true;
}
bool captureComponentCloneDefaults(Value setup) {
    if (!setup->IsObject()) return true;
    Value type, fields, attrs;
    if (!get(setup, "fields", fields)) return false;
    if (!fields->IsArray()) return true;
    if (!get(setup, "type", type) || !get(type, "__attrs__", attrs) || !attrs->IsObject()) return false;
    if (!cloneComponentFactories.isObject()) root(v8::Map::New(isolate()), cloneComponentFactories);
    const auto registry = js(cloneComponentFactories).As<v8::Map>();
    for (uint32_t index = 0; index < fields.As<v8::Array>()->Length(); ++index) {
        Value spec, field, definition;
        if (!fields.As<v8::Array>()->Get(context(), index).ToLocal(&spec) || !get(spec, "0", field) || !field->IsString()) return false;
        v8::Local<v8::String> name;
        if (!field->ToString(context()).ToLocal(&name) || !get(attrs, v8::String::Concat(isolate(), name, key("$_$default")), definition)) return false;
        if (!definition->IsFunction() || definition->IsProxy()) continue;
        const auto origin = definition.As<v8::Function>()->GetScriptOrigin().ResourceName();
        if (origin.IsEmpty() || !origin->StrictEquals(key("src/cocos-js/cc.js"))) continue;
        const auto row = v8::Array::New(isolate(), 3);
        for (uint32_t column = 1; column < 4; ++column) {
            Value value;
            if (!get(spec, v8::Integer::NewFromUnsigned(isolate(), column), value) || !row->CreateDataProperty(context(), column - 1, value).FromMaybe(false)) return false;
        }
        if (registry->Set(context(), definition, row).IsEmpty()) return false;
    }
    return true;
}
bool cloneComponentDefault(Value definition, Value& result, bool& handled) {
    handled = false;
    if (!cloneComponentFactories.isObject()) return true;
    Value row;
    if (!js(cloneComponentFactories).As<v8::Map>()->Get(context(), definition).ToLocal(&row)) return false;
    if (row->IsArray()) {
        Value kind, type, values;
        handled = true;
        if (!get(row, "0", kind) || !get(row, "1", type) || !get(row, "2", values)) return false;
        if (kind->StrictEquals(key("array"))) {
            result = v8::Array::New(isolate());
            return true;
        }
        if (kind->StrictEquals(key("clone"))) return get(type, values, values) && dynamic(values, "clone", {}, result);
        if (!values->IsArray()) return false;
        Arguments arguments;
        for (uint32_t item = 0; item < values.As<v8::Array>()->Length(); ++item) {
            Value value;
            if (!values.As<v8::Array>()->Get(context(), item).ToLocal(&value)) return false;
            arguments.push_back(value);
        }
        if (kind->StrictEquals(key("vec2")) && type->IsFunction() && !type->IsProxy()) {
            const auto parent = type.As<v8::Object>()->GetPrototype();
            if (parent->StrictEquals(js(valueType)) || parent->StrictEquals(js(uiValueType)) || parent->StrictEquals(js(componentValueType))) {
                if (!allocate(type, result)) return false;
            } else if (!construct(parent, {}, type, result))
                return false;
            return initializeVec2(result, arguments.empty() ? undefined() : arguments[0], arguments.size() > 1 ? arguments[1] : undefined());
        }
        return cloneConstruct(type, arguments, result);
    }
    return true;
}
bool cloneDefaultValue(Value definition, Value& result) {
    if (cloneUIFactories.isObject()) {
        const auto factories = js(cloneUIFactories).As<v8::Array>();
        for (uint32_t index = 0; index < factories->Length(); ++index) {
            Value original;
            if (!factories->Get(context(), index).ToLocal(&original)) return false;
            if (!definition->StrictEquals(original)) continue;
            const auto scalar = v8::Number::New(isolate(), index == 0 ? 100 : 0.5);
            return cloneConstruct(js(index == 0 ? uiSize : uiVec2), {scalar, scalar}, result);
        }
    }
    if (cloneDefaultFactories.isObject()) {
        const auto factories = js(cloneDefaultFactories).As<v8::Array>();
        for (uint32_t i = 0; i < factories->Length(); ++i) {
            Value original;
            if (!factories->Get(context(), i).ToLocal(&original)) return false;
            if (!definition->StrictEquals(original)) continue;
            if (i < 2) {
                result = v8::Array::New(isolate());
                return true;
            }
            Value row, type;
            if (!get(js(cloneDefaultMath), i == 3 ? "2" : "1", row) || !get(row, "0", type)) return false;
            Arguments arguments;
            if (i == 4) arguments = {v8::Integer::New(isolate(), 1), v8::Integer::New(isolate(), 1), v8::Integer::New(isolate(), 1)};
            return cloneConstruct(type, arguments, result);
        }
    }
    bool handled;
    if (!cloneComponentDefault(definition, result, handled)) return false;
    return handled || call(definition, undefined(), {}, result);
}
bool cloneMathEquals(Value method, Value receiver, Value other, Value& result) {
    if (!cloneDefaultMath.isObject() || !receiver->IsObject() || receiver->IsProxy()) return call(method, receiver, {other}, result);
    const auto rows = js(cloneDefaultMath).As<v8::Array>();
    for (uint32_t i = 0; i < rows->Length(); ++i) {
        Value row, type, prototype, original, staticOriginal;
        if (!rows->Get(context(), i).ToLocal(&row) || !get(row, "0", type) || !get(row, "1", prototype) || !get(row, "2", original) || !get(row, "3", staticOriginal)) return false;
        if (!method->StrictEquals(original) || !receiver.As<v8::Object>()->GetPrototype()->StrictEquals(prototype)) continue;
        const char* fields[]{"x", "y", "z", "w"};
        const auto count = i == 1 ? 3U : i == 2 ? 4U
                                                : 2U;
        if (i != 3) {
            Value current, owner;
            if (!get(row, "4", owner) || !get(owner, "equals", current)) return false;
            if (!current->StrictEquals(staticOriginal)) return call(current, owner, {receiver, other, v8::Number::New(isolate(), 0.000001)}, result);
        }
        std::array<Value, 4> first, second;
        if (i == 1) {
            for (uint32_t j = 0; j < count; ++j)
                if (!get(receiver, fields[j], first[j])) return false;
            for (uint32_t j = 0; j < count; ++j)
                if (!get(other, fields[j], second[j])) return false;
        }
        for (uint32_t j = 0; j < count; ++j) {
            const char* field = i == 3 ? (j == 0 ? "width" : "height") : fields[j];
            if (i != 1 && (!get(receiver, field, first[j]) || !get(other, field, second[j]))) return false;
            bool equal;
            if (i == 3)
                equal = first[j]->StrictEquals(second[j]);
            else {
                Value difference;
                double delta, a, b;
                if (!subtract_native_pointer_values(first[j], second[j], difference) || !difference->NumberValue(context()).To(&delta)) return false;
                // Vec3 captures all coordinates first. Vec2 and Quat read
                // each coordinate again for both absolute values.
                if (i != 1 && !get(receiver, field, first[j])) return false;
                if (!first[j]->NumberValue(context()).To(&a)) return false;
                if (i != 1 && !get(other, field, second[j])) return false;
                if (!second[j]->NumberValue(context()).To(&b)) return false;
                const auto scale = std::isnan(a) || std::isnan(b) ? std::numeric_limits<double>::quiet_NaN() : std::max({1.0, std::fabs(a), std::fabs(b)});
                equal = std::fabs(delta) <= 0.000001 * scale;
            }
            if (!equal) {
                result = v8::False(isolate());
                return true;
            }
        }
        result = v8::True(isolate());
        return true;
    }
    return call(method, receiver, {other}, result);
}
bool cloneInstance(Value value, const char* field, bool& instance, bool dynamicType = false) {
    Value owner = js(cloneRuntime), type;
    if (dynamicType && !get(owner, "legacy", owner)) return false;
    if (!get(owner, field, type)) return false;
    if (!type->IsObject()) return fail("Invalid clone instance type");
    return value->InstanceOf(context(), type.As<v8::Object>()).To(&instance);
}
bool cloneClass(Value constructor, bool& supported) {
    Value value;
    if (!classOwn(constructor, "__values__", value, true)) return false;
    supported = truth(value);
    return true;
}
bool cloneError(int code) {
    Value debug, text, map, version;
    if (!get(js(cloneRuntime), "debug", debug)) return false;
    if (truth(debug)) {
        if (!get(js(cloneRuntime), "debugInfos", map) || !get(map, v8::Integer::New(isolate(), code), text)) return false;
        if (!truth(text)) text = key("unknown id");
    } else {
        v8::Local<v8::String> label;
        if (!get(js(cloneRuntime), "version", version) || !version->ToString(context()).ToLocal(&label)) return false;
        const auto id = std::to_string(code);
        text = v8::String::Concat(isolate(), key(("Error " + id + ", please go to https://github.com/cocos/cocos-engine/blob/").c_str()), label);
        text = v8::String::Concat(isolate(), text.As<v8::String>(), key(("/EngineErrorMap.md#" + id + " to see details.").c_str()));
    }
    v8::Local<v8::String> message;
    if (!text->ToString(context()).ToLocal(&message)) return false;
    isolate()->ThrowException(v8::Exception::TypeError(message));
    return false;
}
bool cloneArrayTest(Value value, bool view, bool& matches) {
    Value type, result;
    if (!get(context()->Global(), view ? "ArrayBuffer" : "Array", type) || !dynamic(type, view ? "isView" : "isArray", {value}, result)) return false;
    matches = truth(result);
    return true;
}
bool cloneDomNode(Value value, bool& dom) {
    Value window, node, property;
    dom = false;
    if (!get(context()->Global(), "window", window)) return false;
    if ((cloneObjectValue(window) || window->IsNull()) && !get(context()->Global(), "Node", node)) return false;
    if (!node.IsEmpty() && node->IsFunction()) {
        if (!get(context()->Global(), "Node", node)) return false;
        return value->InstanceOf(context(), node.As<v8::Object>()).To(&dom);
    }
    if (!cloneObjectValue(value) || !truth(value)) return true;
    if (!get(value, "nodeType", property)) return false;
    if (!property->IsNumber()) return true;
    if (!get(value, "nodeName", property)) return false;
    dom = property->IsString();
    return true;
}
// The native core owns allocation, topology, component order and retirement.
// This scope only projects wrappers and copies script/serialization metadata.
struct NativeCloneBinding {
    cc::NodeCloneContext* context{nullptr};
    Value source;
    bool copying{false};
    std::vector<std::pair<se::Value, se::Value>> values;
    NativeCloneBinding* previous;
    inline static NativeCloneBinding* active{nullptr};
    explicit NativeCloneBinding(Value source) : source(source), previous(active) { active = this; }
    ~NativeCloneBinding() { active = previous; }
};
struct NativeCloneEntry {
    NativeCloneBinding* binding{NativeCloneBinding::active};
    bool copying{binding && binding->copying};
    NativeCloneEntry() {
        if (binding) binding->copying = false;
    }
    ~NativeCloneEntry() {
        if (binding) binding->copying = copying;
    }
};
bool cloneMark(Value source, Value target, bool define) {
    if (auto* binding = NativeCloneBinding::active; binding && binding->copying) {
        se::Value from, to;
        root(source, from);
        root(target, to);
        binding->values.emplace_back(std::move(from), std::move(to));
        return true;
    }
    Value ignored;
    if (!define) {
        if (!set(source, "_iN$t", target)) return false;
    } else {
        Value helpers, method, expected;
        if (!get(js(cloneRuntime), "helpers", helpers) || !get(helpers, "value", method) || !get(js(cloneRuntime), "value", expected)) return false;
        if (!method->StrictEquals(expected)) {
            if (!call(method, helpers, {source, key("_iN$t"), target, v8::True(isolate())}, ignored)) return false;
        } else {
            Value object, defineMethod;
            const auto property = js(cloneValueDescriptor);
            if (!set(property, "value", target) || !set(property, "writable", v8::True(isolate())) || !set(property, "enumerable", undefined()) || !objectMethod("defineProperty", object, defineMethod) || !call(defineMethod, object, {source, key("_iN$t"), property}, ignored) || !set(property, "value", undefined())) return false;
        }
    }
    return dynamic(js(cloneCleanup), "push", {source}, ignored);
}
bool cloneNativeReference(Value source, Value& result, bool& handled) {
    handled = false;
    if (!NativeCloneBinding::active || !NativeCloneBinding::active->context || !NativeCloneBinding::active->copying) return true;
    for (const auto& pair : NativeCloneBinding::active->values) {
        if (source->StrictEquals(js(pair.first))) {
            handled = true;
            result = js(pair.second);
            return true;
        }
    }
    auto* wrapper = se::internal::getPrivate(isolate(), source);
    if (!wrapper || !wrapper->getPrivateData()) return true;
    cc::CCObject* target = nullptr;
    auto& graph = *NativeCloneBinding::active->context;
    if (wrapper->_getClass() == __jsb_cc_Node_class || wrapper->_getClass() == __jsb_cc_Scene_class)
        target = graph.resolve(static_cast<cc::Node*>(wrapper->getPrivateData()));
    else if (auto* component = get_native_bound_component(wrapper))
        target = graph.resolve(component);
    if (!target) return true;
    handled = true;
    auto* mapped = se::NativePtrToObjectMap::findFirst(target);
    if (!mapped) return fail("Missing native clone wrapper");
    result = mapped->_getJSObject();
    return true;
}
bool cloneNested(Value source, Value parent, Value& result);
bool cloneRecurse(Value source, Value parent, Value& result) {
    Value arguments[]{source, parent};
    return js(cloneNestedCallback).As<v8::Function>()->Call(context(), undefined(), 2, arguments).ToLocal(&result);
}
bool cloneReference(Value value, Value parent, Value& result) {
    bool handled;
    if (!cloneNativeReference(value, result, handled)) return false;
    if (handled) return true;
    if (!get(value, "_iN$t", result)) return false;
    return truth(result) || cloneRecurse(value, parent, result);
}
bool cloneForIn(Value source, const std::function<bool(Value)>& body) {
    Object object;
    if (!source->ToObject(context()).ToLocal(&object)) return false;
    Arguments keys, visited;
    auto current = object;
    while (!current.IsEmpty()) {
        v8::Local<v8::Array> names;
        if (!current->GetOwnPropertyNames(context(), static_cast<v8::PropertyFilter>(v8::ALL_PROPERTIES | v8::SKIP_SYMBOLS), v8::KeyConversionMode::kConvertToString).ToLocal(&names)) return false;
        for (uint32_t i = 0; i < names->Length(); ++i) {
            Value name, property, enumerable;
            if (!names->Get(context(), i).ToLocal(&name)) return false;
            bool duplicate = false;
            for (auto previous : visited)
                if (previous->StrictEquals(name)) duplicate = true;
            if (duplicate) continue;
            visited.push_back(name);
            if (current->IsProxy())
                keys.push_back(name);
            else {
                if (!current->GetOwnPropertyDescriptor(context(), name.As<v8::Name>()).ToLocal(&property)) return false;
                if (property->IsObject()) {
                    if (!get(property, "enumerable", enumerable)) return false;
                    if (truth(enumerable)) keys.push_back(name);
                }
            }
        }
        Value parent;
        if (!call(js(reflectPrototype), undefined(), {current}, parent)) return false;
        current = parent->IsObject() ? parent.As<v8::Object>() : Object();
    }
    for (auto name : keys) {
        current = object;
        while (!current.IsEmpty()) {
            Value property, enumerable, parent;
            if (!current->GetOwnPropertyDescriptor(context(), name.As<v8::Name>()).ToLocal(&property)) return false;
            if (property->IsObject()) {
                if (!get(property, "enumerable", enumerable)) return false;
                if ((!object->IsProxy() || truth(enumerable)) && !body(name)) return false;
                break;
            }
            if (!call(js(reflectPrototype), undefined(), {current}, parent)) return false;
            current = parent->IsObject() ? parent.As<v8::Object>() : Object();
        }
    }
    return true;
}
bool cloneEnumerate(Value source, Value target, Value parent, unsigned nativePayload = 0) {
    if (!cloneMark(source, target, true)) return false;
    Value constructor;
    bool supported;
    if (!get(source, "constructor", constructor) || !cloneClass(constructor, supported)) return false;
    const auto nativeProperty = [&](Value name, bool& skip) {
        skip = false;
        if (nativePayload == 1) {
            for (const auto* field : {"node", "_enabled", "_objFlags", "_id", "__prefab", "_sceneGetter"})
                if (name->StrictEquals(key(field))) skip = true;
        } else if (nativePayload == 2) {
            for (const auto* field : fields)
                if (name->StrictEquals(key(field))) skip = true;
            for (const auto* field : {"_id", "_scene", "_parentRef", "_originalSceneId", "_registeredNodeEventTypeMask"})
                if (name->StrictEquals(key(field))) skip = true;
            Value base, inherited, contains;
            if (!get(js(legacy), "Node", base) || !get(base, "__values__", inherited) || !dynamic(inherited, "includes", {name}, contains)) return false;
            skip = skip || truth(contains);
        }
        return true;
    };
    if (supported) {
        Value props;
        if (!get(constructor, "__values__", props)) return false;
        for (uint32_t i = 0;; ++i) {
            bool inside, valueType;
            Value name, value, initial, first, second, ignored;
            if (!loopLength(props, i, inside)) return false;
            if (!inside) break;
            if (!get(props, v8::Integer::NewFromUnsigned(isolate(), i), name)) return false;
            bool skip;
            if (!nativeProperty(name, skip)) return false;
            if (skip) continue;
            if (!get(source, name, value)) return false;
            if (cloneObjectValue(value)) {
                if (!get(target, name, initial) || !cloneInstance(initial, "valueType", valueType)) return false;
                if (valueType) {
                    if (!get(initial, "constructor", first) || !get(value, "constructor", second)) return false;
                    if (first->StrictEquals(second)) {
                        if (!dynamic(initial, "set", {value}, ignored)) return false;
                        continue;
                    }
                }
                if (!cloneReference(value, parent, value)) return false;
            }
            if (!set(target, name, value)) return false;
        }
    } else if (!cloneForIn(source, [&](Value name) {
                   Value own, value, character, second;
                   if (!dynamic(source, "hasOwnProperty", {name}, own)) return false;
                   if (!truth(own)) return true;
                   bool skip;
                   if (!nativeProperty(name, skip)) return false;
                   if (skip) return true;
                   if (!dynamic(name, "charCodeAt", {v8::Integer::New(isolate(), 0)}, character)) return false;
                   if (character->StrictEquals(v8::Integer::New(isolate(), 95))) {
                       if (!dynamic(name, "charCodeAt", {v8::Integer::New(isolate(), 1)}, second)) return false;
                       if (second->StrictEquals(v8::Integer::New(isolate(), 95)) && !name->StrictEquals(key("__type__")) && !name->StrictEquals(key("__prefab"))) return true;
                   }
                   if (!get(source, name, value)) return false;
                   if (cloneObjectValue(value)) {
                       if (value->StrictEquals(target)) return true;
                       if (!cloneReference(value, parent, value)) return false;
                   }
                   return set(target, name, value);
               }))
        return false;
    bool ccObject;
    if (!cloneInstance(source, "object", ccObject)) return false;
    if (ccObject) {
        Value flags, mask;
        if (!get(target, "_objFlags", flags) || !get(js(cloneRuntime), "persistentMask", mask) || !bitwise_native_pointer_values(flags, mask, false, flags) || !set(target, "_objFlags", flags)) return false;
    }
    return true;
}
bool cloneMounted(Value source, bool& mounted) {
    Value tag, extras, root;
    mounted = false;
    if (!get(js(cloneRuntime), "editorExtrasTag", tag) || !get(source, tag, extras)) return false;
    if (cloneObjectValue(extras) || extras->IsNull()) {
        if (!get(extras, "mountedRoot", root)) return false;
        mounted = truth(root);
    }
    return true;
}
bool cloneNested(Value source, Value parent, Value& result) {
    bool matches;
    Value ignored, length, constructor, flags;
    if (!cloneInstance(source, "valueType", matches)) return false;
    if (matches) return dynamic(source, "clone", {}, result);
    if (!cloneInstance(source, "Asset", matches, true)) return false;
    if (matches) {
        result = source;
        return true;
    }
    bool view, array;
    if (!cloneArrayTest(source, true, view)) return false;
    array = false;
    if (!view && !cloneArrayTest(source, false, array)) return false;
    if (view || array) {
        if (!get(source, "length", length)) return false;
        if (!(view ? get(source, "constructor", constructor) : get(context()->Global(), "Array", constructor)) || !construct(constructor, {length}, constructor, result) || !cloneMark(source, result, false)) return false;
        for (uint32_t i = 0;; ++i) {
            int order;
            bool unordered;
            Value index = v8::Integer::NewFromUnsigned(isolate(), i), value;
            if (!compare_native_pointer_values(index, length, order, unordered)) return false;
            if (unordered || order >= 0) break;
            if (!get(source, index, value)) return false;
            if (array && cloneObjectValue(value) && !cloneReference(value, parent, value)) return false;
            if (!set(result, index, value)) return false;
        }
        return true;
    }
    if (!get(source, "_objFlags", flags) || !bitwise_native_pointer_values(flags, v8::Integer::New(isolate(), 1), false, flags)) return false;
    if (truth(flags)) {
        result = v8::Null(isolate());
        return true;
    }
    bool supported;
    if (!get(source, "constructor", constructor) || !cloneClass(constructor, supported)) return false;
    if (supported) {
        if (truth(parent)) {
            if (!cloneInstance(parent, "component", matches)) return false;
            if (matches) {
                if (!cloneInstance(source, "node", matches)) return false;
                if (!matches && !cloneInstance(source, "component", matches)) return false;
                if (matches) {
                    result = source;
                    return true;
                }
            } else {
                if (!cloneInstance(parent, "node", matches)) return false;
                if (matches) {
                    if (!cloneInstance(source, "node", matches)) return false;
                    if (matches) {
                        Value child;
                        if (!dynamic(source, "isChildOf", {parent}, child)) return false;
                        bool mounted = false;
                        if (!truth(child) && !cloneMounted(source, mounted)) return false;
                        if (!truth(child) && !mounted) {
                            result = source;
                            return true;
                        }
                    } else {
                        if (!cloneInstance(source, "component", matches)) return false;
                        if (matches) {
                            Value node, child;
                            if (!get(source, "node", node)) return false;
                            if (truth(node)) {
                                if (!get(source, "node", node) || !dynamic(node, "isChildOf", {parent}, child)) return false;
                                if (!truth(child)) {
                                    result = source;
                                    return true;
                                }
                            }
                        }
                    }
                }
            }
        }
        if (!cloneConstruct(constructor, {}, result)) return false;
    } else {
        Value object;
        if (!get(context()->Global(), "Object", object)) return false;
        if (constructor->StrictEquals(object))
            result = v8::Object::New(isolate());
        else if (!truth(constructor)) {
            if (!dynamic(object, "create", {v8::Null(isolate())}, result)) return false;
        } else {
            result = source;
            return true;
        }
    }
    return cloneEnumerate(source, result, parent);
}
bool cloneDoInstantiate(Value source, Value parent, Value& result) {
    Value dev, value, constructor;
    if (!get(js(cloneRuntime), "dev", dev)) return false;
    if (truth(dev)) {
        bool array, dom;
        if (!cloneArrayTest(source, false, array)) return false;
        if (array) return cloneError(6904);
        if (!cloneDomNode(source, dom)) return false;
        if (dom) return cloneError(6905);
    }
    if (!get(source, "_iN$t", value)) return false;
    if (truth(value)) {
        if (!get(source, "_iN$t", result)) return false;
    } else {
        if (!get(source, "constructor", constructor)) return false;
        if (truth(constructor)) {
            if (!get(source, "constructor", constructor) || !cloneConstruct(constructor, {}, result)) return false;
        } else {
            Value object;
            if (!get(context()->Global(), "Object", object) || !dynamic(object, "create", {v8::Null(isolate())}, result)) return false;
        }
    }
    if (!cloneEnumerate(source, result, parent)) return false;
    Value length;
    if (!get(js(cloneCleanup), "length", length)) return false;
    for (uint32_t i = 0;; ++i) {
        int order;
        bool unordered;
        if (!compare_native_pointer_values(v8::Integer::NewFromUnsigned(isolate(), i), length, order, unordered)) return false;
        if (unordered || order >= 0) break;
        if (!get(js(cloneCleanup), v8::Integer::NewFromUnsigned(isolate(), i), value) || !set(value, "_iN$t", v8::Null(isolate()))) return false;
    }
    return set(js(cloneCleanup), "length", v8::Integer::New(isolate(), 0));
}
bool nativeCloneValue(cc::CCObject* object, Value& result) {
    if (auto* wrapper = se::NativePtrToObjectMap::findFirst(object)) {
        result = wrapper->_getJSObject();
        return true;
    }
    se::Value value;
    // Unexported C++ Node subclasses keep their native type and share the
    // public Node projection, just like other native-created Node wrappers.
    const bool ok = dynamic_cast<cc::Node*>(object) ? native_ptr_to_seval(static_cast<cc::Node*>(object), &value) : native_ptr_to_seval(object, &value);
    if (!ok || !value.isObject()) return false;
    result = js(value);
    return true;
}
Value nativeCloneSource(const cc::CCObject* object) {
    auto* wrapper = se::NativePtrToObjectMap::findFirst(const_cast<cc::CCObject*>(object));
    return wrapper ? Value(wrapper->_getJSObject()) : undefined();
}
cc::ScriptComponent* createNativeCloneScript(void*, const cc::ScriptComponent* source, cc::NodeCloneContext&) {
    Value original = nativeCloneSource(source), constructor, target;
    if (!original->IsObject() || !get(original, "constructor", constructor) || !construct(constructor, {}, constructor, target)) return nullptr;
    auto* wrapper = se::internal::getPrivate(isolate(), target);
    auto* script = wrapper ? dynamic_cast<cc::ScriptComponent*>(get_native_bound_component(wrapper)) : nullptr;
    if (!script || script == source || script->getNode() || !cc::isObjectValid(script, true)) {
        fail("User component constructor did not return a fresh native ScriptComponent");
        return nullptr;
    }
    script->addRef();
    return script;
}
bool prepareNativeClone(void*, cc::NodeCloneContext& context) {
    return context.visitObjects(nullptr, [](void*, const cc::CCObject* source, cc::CCObject* target) {
        Value wrapper;
        if (!nativeCloneValue(target, wrapper)) return false;
        if (dynamic_cast<const cc::Node*>(source)) {
            Value ignored;
            return dynamic(wrapper, "_shellState", {v8::Integer::New(isolate(), 0), undefined()}, ignored) && dynamic(wrapper, "_shellState", {v8::Integer::New(isolate(), 1), undefined()}, ignored);
        }
        return true;
    });
}
cc::Node* createNativeCloneNode(void*, const cc::Node* source, cc::NodeCloneContext&, bool& handled) {
    handled = false;
    const auto from = nativeCloneSource(source);
    if (!from->IsObject()) return nullptr;
    Value constructor, base, value;
    if (!get(from, "constructor", constructor) || !get(js(legacy), "Node", base)) {
        handled = true;
        return nullptr;
    }
    if (constructor->StrictEquals(base)) return nullptr;
    handled = true;
    if (!construct(constructor, {}, constructor, value)) return nullptr;
    auto* wrapper = se::internal::getPrivate(isolate(), value);
    if (!wrapper || wrapper->_getClass() != __jsb_cc_Node_class || !wrapper->getPrivateData()) {
        fail("User Node constructor did not return a native Node");
        return nullptr;
    }
    auto* target = static_cast<cc::Node*>(wrapper->getPrivateData());
    if (target == source || !cc::isObjectValid(target, true)) {
        fail("User Node constructor returned an invalid clone identity");
        return nullptr;
    }
    target->addRef();
    return target;
}
bool nativeCloneMetadata(Value source, Value target, const char* name, NativeCloneBinding& binding) {
    Value value;
    if (!get(source, name, value)) return false;
    binding.copying = true;
    const bool ok = (!cloneObjectValue(value) || cloneReference(value, binding.source, value)) && set(target, name, value);
    binding.copying = false;
    return ok;
}
bool nativeCloneAsset(cc::CCObject* asset, Value& result) {
    if (!asset) {
        result = v8::Null(isolate());
        return true;
    }
    return nativeCloneValue(asset, result);
}
bool nativeCloneColor(const cc::Color& color, Value& result) {
    return colorValue({v8::Integer::New(isolate(), color.r), v8::Integer::New(isolate(), color.g), v8::Integer::New(isolate(), color.b), v8::Integer::New(isolate(), color.a)}, result);
}
bool nativeCloneColor(const std::array<float, 4>& color, Value& result) {
    Arguments channels;
    for (const auto channel : color) channels.push_back(v8::Number::New(isolate(), channel * 255.0));
    return colorValue(std::move(channels), result);
}
bool copyNativeCloneViews(cc::Component* target, Value receiver) {
    Value value;
    if (auto* renderer = dynamic_cast<cc::UIRenderer*>(target)) {
        if (!nativeCloneAsset(renderer->getMaterial(), value) || !set(receiver, "_customMaterial", value)) return false;
    }
    if (auto* label = dynamic_cast<cc::Label*>(target)) {
        if (!nativeCloneAsset(label->getFontAsset(), value) || !set(receiver, "_font", value) || !set(receiver, "_isSystemFontUsed", v8::Boolean::New(isolate(), !label->getFontAsset()))) return false;
        if (!nativeCloneColor(label->getOutlineColor(), value) || !set(receiver, "_outlineColor", value) || !nativeCloneColor(label->getShadowColor(), value) || !set(receiver, "_shadowColor", value)) return false;
        if (!componentValue(js(uiVec2), value) || !set(value, "x", v8::Number::New(isolate(), label->getShadowOffsetX())) || !set(value, "y", v8::Number::New(isolate(), label->getShadowOffsetY())) || !set(receiver, "_shadowOffset", value)) return false;
    } else if (auto* graphics = dynamic_cast<cc::Graphics*>(target)) {
        const auto& geometry = graphics->getGeometry();
        if (!nativeCloneColor(geometry.strokeColor, value) || !set(receiver, "_strokeColor", value) || !nativeCloneColor(geometry.fillColor, value) || !set(receiver, "_fillColor", value)) return false;
    } else if (auto* rich = dynamic_cast<cc::RichText*>(target)) {
        if (!nativeCloneAsset(rich->getFontAsset(), value) || !set(receiver, "_font", value) || !set(receiver, "_isSystemFontUsed", v8::Boolean::New(isolate(), !rich->getFontAsset())) || !nativeCloneAsset(rich->getImageAtlas(), value) || !set(receiver, "_imageAtlas", value) || !nativeCloneColor(rich->getFontColor(), value) || !set(receiver, "_fontColor", value)) return false;
    }
    return true;
}
bool copyNativeCloneNode(void* data, const cc::Node* source, cc::Node* target, cc::NodeCloneContext&) {
    auto& binding = *static_cast<NativeCloneBinding*>(data);
    Value from, to;
    if (!nativeCloneValue(const_cast<cc::Node*>(source), from) || !nativeCloneValue(target, to)) return false;
    if (!nativeCloneMetadata(from, to, "_prefab", binding)) return false;
    Value constructor, base;
    if (!get(from, "constructor", constructor) || !get(js(legacy), "Node", base)) return false;
    if (constructor->StrictEquals(base)) return true;
    binding.copying = true;
    const bool copied = cloneEnumerate(from, to, binding.source, 2);
    binding.copying = false;
    return copied;
}
bool copyNativeCloneComponent(void* data, const cc::Component* source, cc::Component* target, cc::NodeCloneContext&) {
    auto& binding = *static_cast<NativeCloneBinding*>(data);
    Value to;
    if (!nativeCloneValue(target, to)) return false;
    auto* wrapper = se::internal::getPrivate(isolate(), to);
    if (!retain_native_cloned_component(target, wrapper)) return false;
    if (!copyNativeCloneViews(target, to)) return false;
    const auto from = nativeCloneSource(source);
    if (!from->IsObject()) return true;
    if (!nativeCloneMetadata(from, to, "__prefab", binding)) return false;
    if (dynamic_cast<cc::Button*>(target) && !nativeCloneMetadata(from, to, "clickEvents", binding)) return false;
    if ((dynamic_cast<cc::Toggle*>(target) || dynamic_cast<cc::ToggleContainer*>(target)) && !nativeCloneMetadata(from, to, "checkEvents", binding)) return false;
    return true;
}
bool copyNativeCloneScript(void* data, const cc::ScriptComponent* source, cc::ScriptComponent* target, cc::NodeCloneContext&) {
    auto& binding = *static_cast<NativeCloneBinding*>(data);
    const auto from = nativeCloneSource(source);
    Value to;
    if (!from->IsObject() || !nativeCloneValue(target, to)) return false;
    binding.copying = true;
    const bool copied = cloneEnumerate(from, to, binding.source, 1);
    binding.copying = false;
    if (!copied) return false;
    uint8_t hooks = 0;
    const char* const names[]{"__preload", "onLoad", "onEnable", "start", "update", "lateUpdate", "onDisable", "onDestroy"};
    for (unsigned i = 0; i < 8; ++i) {
        Value method;
        if (!get(to, names[i], method)) return false;
        if (method->IsFunction()) hooks |= 1U << i;
    }
    target->setLifecycleHooks(hooks);
    return clearRestoredComponent(to);
}
bool prepareNativeCloneSource(cc::Node* node) {
    se::Value pending;
    const cc::NodeCloneTopology::Projection projection{
        &pending,
        [](void* data, cc::Node* node, bool& staged) {
            auto& pending = *static_cast<se::Value*>(data);
            if (!cc::bindings::getPendingNativeNodeChildrenView(node, pending)) return false;
            staged = !pending.isUndefined();
            return true;
        },
        [](void* data, cc::Node*, uint32_t index, bool& inside, cc::Node*& node) {
            const auto& pending = *static_cast<se::Value*>(data);
            if (!pending.isObject()) return true;
            const auto array = js(pending).As<v8::Array>();
            inside = index < array->Length();
            if (!inside) return true;
            Value child;
            if (!array->Get(context(), index).ToLocal(&child)) return false;
            auto* wrapper = se::internal::getPrivate(isolate(), child);
            if (!wrapper || (wrapper->_getClass() != __jsb_cc_Node_class && wrapper->_getClass() != __jsb_cc_Scene_class) || !wrapper->getPrivateData()) return fail("Invalid Node in staged children");
            node = static_cast<cc::Node*>(wrapper->getPrivateData());
            return true;
        },
        [](void* data, cc::Node* node) { return cc::bindings::finishNativeNodeChildrenView(node, *static_cast<se::Value*>(data)); },
        [](void*, cc::Node* node) {
            const auto source = nativeCloneSource(node);
            return !source->IsObject() || restoreCommit(source);
        }};
    using Error = cc::NodeCloneTopology::Error;
    switch (cc::NodeCloneTopology::import(node, projection)) {
        case Error::NONE: return true;
        case Error::REPEATED_NODE: return fail("Invalid repeated Node in staged hierarchy");
        case Error::REPEATED_CHILD: return fail("Invalid repeated Node in staged children");
        case Error::INVALID_NODE: return fail("Invalid Node in staged children");
        case Error::PROJECTION_FAILED: return false;
    }
    return false;
}
bool cloneNativeNode(Value source, Value& result) {
    auto* wrapper = se::internal::getPrivate(isolate(), source);
    if (!wrapper || wrapper->_getClass() != __jsb_cc_Node_class) return fail("Invalid native Node clone source");
    // The deserializer stages JSB references. Import those references once;
    // live native hierarchy mutations remain authoritative over cached views.
    if (!prepareNativeCloneSource(static_cast<cc::Node*>(wrapper->getPrivateData()))) return false;
    NativeCloneBinding binding(source);
    v8::TryCatch catcher(isolate());
    Value thrown;
    bool ok = false;
    {
        cc::NodeCloneContext graph({&binding, copyNativeCloneScript, createNativeCloneScript, prepareNativeClone, copyNativeCloneNode, copyNativeCloneComponent, createNativeCloneNode});
        binding.context = &graph;
        if (auto* target = graph.clone(static_cast<cc::Node*>(wrapper->getPrivateData()))) {
            ok = nativeCloneValue(target, result);
            target->release();
        }
        // Keep the original user exception across retirement of a partial graph.
        if (catcher.HasCaught()) {
            thrown = catcher.Exception();
            catcher.Reset();
        }
    }
    binding.context = nullptr;
    if (!thrown.IsEmpty()) {
        catcher.Reset();
        isolate()->ThrowException(thrown);
        catcher.ReThrow();
        return false;
    }
    if (catcher.HasCaught()) {
        catcher.ReThrow();
        return false;
    }
    if (!ok) {
        fail("Native Node clone failed: unsupported type or invalid graph");
        if (catcher.HasCaught()) catcher.ReThrow();
    }
    return ok;
}
bool syncNativeNodeValues(Value receiver) {
    Value method, ignored;
    Value vector;
    for (const auto& entry : {std::pair<const char*, const char*>{"_lpos", "setPositionForJS"}, {"_lscale", "setScaleForJS"}, {"_lrot", "setRotationForJS"}, {"_euler", "setRotationFromEulerForJS"}}) {
        if (!get(receiver, entry.first, vector) || !get(receiver, entry.second, method)) return false;
        Arguments values;
        for (const auto* field : {"x", "y", "z"}) {
            Value coordinate;
            if (!get(vector, field, coordinate)) return false;
            values.push_back(coordinate);
        }
        if (std::string(entry.first) == "_lrot") {
            Value coordinate;
            if (!get(vector, "w", coordinate)) return false;
            values.push_back(coordinate);
        }
        if (!call(method, receiver, values, ignored)) return false;
    }
    return true;
}
bool cloneUpdateChildren(Value value) {
    if (!truth(value)) return true;
    Value children, length, ignored;
    if (!get(value, "children", children)) return false;
    if (!truth(children)) return true;
    if (!get(children, "length", length)) return false;
    if (!truth(length)) return true;
    if (!dynamic(value, "_setChildren", {children}, ignored)) return false;
    for (uint32_t i = 0;; ++i) {
        int order;
        bool unordered;
        Value child;
        if (!compare_native_pointer_values(v8::Integer::NewFromUnsigned(isolate(), i), length, order, unordered)) return false;
        if (unordered || order >= 0) break;
        if (!get(children, v8::Integer::NewFromUnsigned(isolate(), i), child) || !js(cloneChildrenCallback).As<v8::Function>()->Call(context(), undefined(), 1, &child).ToLocal(&ignored)) return false;
    }
    return true;
}
bool withNativeCloneState(Value runtime, const std::function<bool()>& body) {
    Value game, previous, thrown;
    if (!get(runtime, "game", game) || !get(game, "_isCloning", previous) || !set(game, "_isCloning", v8::True(isolate()))) return false;
    v8::TryCatch catcher(isolate());
    bool ok;
    try {
        ok = body();
    } catch (...) {
        set(game, "_isCloning", previous);
        throw;
    }
    if (catcher.HasCaught()) {
        thrown = catcher.Exception();
        catcher.Reset();
    }
    const bool restored = set(game, "_isCloning", previous);
    if (!thrown.IsEmpty()) {
        catcher.Reset();
        isolate()->ThrowException(thrown);
        catcher.ReThrow();
        return false;
    }
    if (catcher.HasCaught()) {
        catcher.ReThrow();
        return false;
    }
    return ok && restored;
}
bool cloneInstantiate(Value source, Value force, Value& result) {
    // An explicit recursive instantiate has its own reference semantics.
    // Ordinary recursive field copying stays in the current native graph.
    NativeCloneEntry entry;
    Value dev, runtime, method, ignored;
    bool ccObject;
    if (!get(js(cloneRuntime), "dev", dev) || !get(js(cloneRuntime), "legacy", runtime)) return false;
    if (!truth(force) && truth(dev)) {
        bool array, component;
        if (!cloneObjectValue(source) && !source->IsNull()) return cloneError(6900);
        if (!cloneArrayTest(source, false, array)) return false;
        if (array) return cloneError(6900);
        if (!truth(source)) return cloneError(6901);
        Value valid;
        if (!dynamic(runtime, "isValid", {source}, valid)) return false;
        if (!truth(valid)) return cloneError(6901);
        if (!cloneInstance(source, "component", component)) return false;
        if (component) {
            if (!get(js(cloneRuntime), "warn", method) || !call(method, undefined(), {key("Should not instantiate a single cc.Component directly, you must instantiate the entire node.")}, ignored)) return false;
        }
    }
    if (!cloneInstance(source, "object", ccObject)) return false;
    if (ccObject) {
        if (!get(source, "_instantiate", method)) return false;
        if (method->IsFunction()) {
            if (!withNativeCloneState(runtime, [&] { return dynamic(source, "_instantiate", {v8::Null(isolate()), v8::True(isolate())}, result); })) return false;
            return cloneUpdateChildren(result);
        }
        bool asset;
        if (!cloneInstance(source, "Asset", asset, true)) return false;
        if (asset) return cloneError(6903);
    }
    return withNativeCloneState(runtime, [&] { return cloneDoInstantiate(source, undefined(), result); }) && cloneUpdateChildren(result);
}
bool controlRegistryCall(const char* name, Value argument, Value& result) {
    Value runtime, registry, method, originals, expected, table;
    if (!get(js(controlMetadata), "legacy", runtime) || !get(runtime, "js", registry) || !get(registry, name, method) || !get(js(controlMetadata), "registry", originals) || !get(originals, name, expected)) return false;
    if (!method->StrictEquals(expected)) return call(method, registry, {argument}, result);
    const std::string_view operation(name);
    if (operation == "getClassById" || operation == "getClassByName")
        return get(js(controlMetadata), operation == "getClassById" ? "ids" : "names", table) && get(table, argument, result);
    return operation == "getClassId" ? controlClassId(argument, result) : controlClassName(argument, result);
}
bool controlIsValid(Value value, bool& valid) {
    Value runtime, method, expected, result;
    if (!get(js(controlMetadata), "legacy", runtime) || !get(runtime, "isValid", method) || !get(js(controlMetadata), "validity", expected)) return false;
    if (method->StrictEquals(expected)) return controlValid(value, valid);
    if (!call(method, runtime, {value}, result)) return false;
    valid = truth(result);
    return true;
}
bool emitLegacyControlHandler(Value receiver, Value params) {
    Value target, value, type, component, method, custom, ignored;
    bool valid;
    if (!get(receiver, "target", target) || !controlValid(target, valid)) return false;
    if (!valid) return true;
    if (!get(receiver, "_componentId", value)) return false;
    if (!truth(value)) {
        Value names, name, prototype, ownId;
        if (!get(receiver, "component", name) || !get(js(controlMetadata), "names", names) || !get(names, name, type)) return false;
        value = key("");
        if (type->IsFunction()) {
            if (!get(type, "prototype", prototype) || !dynamic(prototype, "hasOwnProperty", {key("__cid__")}, ownId)) return false;
            if (truth(ownId) && !get(prototype, "__cid__", value)) return false;
        }
        if (!set(receiver, "_componentId", value) || !set(receiver, "component", key(""))) return false;
    }
    Value ids;
    if (!get(js(controlMetadata), "ids", ids) || !get(ids, value, type) || !dynamic(target, "getComponent", {type}, component) || !controlValid(component, valid)) return false;
    if (!valid) return true;
    if (!get(receiver, "handler", value) || !get(component, value, method)) return false;
    if (!method->IsFunction()) return true;
    if (!get(receiver, "customEventData", custom)) return false;
    if (!custom->IsNullOrUndefined()) {
        if (!get(receiver, "customEventData", custom)) return false;
        if (!custom->StrictEquals(key("")) && (!dynamic(params, "slice", {}, params) || !get(receiver, "customEventData", custom) || !dynamic(params, "push", {custom}, ignored))) return false;
    }
    return dynamic(method, "apply", {component, params}, ignored);
}
bool emitControlHandler(Value receiver, Value params) {
    Value target, value, type, component, method, custom, ignored;
    Value metadataRegistry;
    if (!get(js(controlMetadata), "registry", metadataRegistry)) return false;
    if (!metadataRegistry->IsObject()) return emitLegacyControlHandler(receiver, params);
    bool valid;
    if (!get(receiver, "target", target) || !controlIsValid(target, valid)) return false;
    if (!valid) return true;
    Value runtime, registry;
    if (!dynamic(receiver, "_genCompIdIfNeeded", {}, ignored) || !get(js(controlMetadata), "legacy", runtime) || !get(runtime, "js", registry) || !get(registry, "getClassById", method) || !get(receiver, "_componentId", value)) return false;
    Value originals, expected;
    if (!get(js(controlMetadata), "registry", originals) || !get(originals, "getClassById", expected)) return false;
    if (method->StrictEquals(expected)) {
        Value ids;
        if (!get(js(controlMetadata), "ids", ids) || !get(ids, value, type)) return false;
    } else if (!call(method, registry, {value}, type))
        return false;
    if (!dynamic(target, "getComponent", {type}, component) || !controlIsValid(component, valid)) return false;
    if (!valid) return true;
    if (!get(receiver, "handler", value) || !get(component, value, method)) return false;
    if (!method->IsFunction()) return true;
    if (!get(receiver, "customEventData", custom)) return false;
    if (!custom->IsNullOrUndefined()) {
        if (!get(receiver, "customEventData", custom)) return false;
        if (!custom->StrictEquals(key("")) && (!dynamic(params, "slice", {}, params) || !get(receiver, "customEventData", custom) || !dynamic(params, "push", {custom}, ignored))) return false;
    }
    return dynamic(method, "apply", {component, params}, ignored);
}
bool emitControlHandlers(Value events, Value params) {
    Value length, type;
    if (!get(events, "length", length) || !get(js(controlMetadata), "handler", type) || !type->IsObject()) return false;
    for (double i = 0;; ++i) {
        int order;
        bool unordered;
        if (!compare_native_pointer_values(v8::Number::New(isolate(), i), length, order, unordered)) return false;
        if (unordered || order >= 0) return true;
        Value event, ignored;
        bool matches;
        if (!get(events, v8::Number::New(isolate(), i), event) || !event->InstanceOf(context(), type.As<v8::Object>()).To(&matches)) return false;
        if (matches && !dynamic(event, "emit", {params}, ignored)) return false;
    }
}
class ControlHandlers final : public cc::RuntimeEventTarget::Listener {
public:
    ControlHandlers(cc::Component* value, const char* property) : owner(value), field(property) {}
    bool invoke(const cc::RuntimeEventTarget::Event& event) override {
        auto* engine = se::ScriptEngine::getInstance();
        if (!engine->isValid() || engine->isInCleanup() || engine->isGarbageCollecting() || !se::NativePtrToObjectMap::isValid()) return true;
        auto* wrapper = se::NativePtrToObjectMap::findFirst(owner);
        if (!wrapper) return true;
        se::AutoHandleScope scope;
        return sceneCallback([&] {
            Value events, handler, emit, ignored;
            const bool click = std::string_view(field) == "clickEvents";
            if (!click) {
                if (!get(wrapper->_getJSObject(), field, events)) return false;
                if (!truth(events)) return true;
            }
            if (!get(js(controlMetadata), "handler", handler) || !get(handler, "emitEvents", emit) || !get(wrapper->_getJSObject(), field, events)) return false;
            const bool standard = controlEmitEvents.isObject() && emit->StrictEquals(js(controlEmitEvents));
            // Empty ordinary arrays have an immutable data length. Avoid
            // creating event/argument views when no user handler can run.
            if (standard && events->IsArray() && !events->IsProxy() && events.As<v8::Array>()->Length() == 0) return true;
            // Match EventHandler.emitEvents: one shared argument array for the list.
            const auto params = v8::Array::New(isolate());
            std::vector<std::pair<cc::NodeEvent*, se::Value>> views;
            uint32_t index = 0;
            for (const auto& argument : event.arguments) {
                if (std::holds_alternative<std::monostate>(argument)) break;
                se::Value value;
                bool ok = true;
                std::visit([&](auto item) {
                    using T = decltype(item);
                    if constexpr (std::is_same_v<T, cc::NodeEvent*>) {
                        if (item) {
                            ok = ensure_bound_node_event_view(*item, value);
                            if (ok) views.emplace_back(item, value);
                        }
                    } else if constexpr (std::is_same_v<T, std::nullptr_t>)
                        value.setNull();
                    else if constexpr (!std::is_same_v<T, std::monostate>)
                        ok = nativevalue_to_se(item, value);
                },
                           argument);
                if (!ok) return false;
                Value raw;
                se::internal::seToJsValue(isolate(), value, &raw);
                if (!params->CreateDataProperty(context(), index++, raw).FromMaybe(false)) return false;
            }
            bool ok;
            if (standard)
                ok = emitControlHandlers(events, params);
            else {
                Arguments arguments{events};
                for (uint32_t i = 0; i < params->Length(); ++i) {
                    Value value;
                    if (!params->Get(context(), i).ToLocal(&value)) return false;
                    arguments.push_back(value);
                }
                ok = call(emit, handler, arguments, ignored);
            }
            bool synchronized = true;
            for (auto& view : views)
                if (!read_bound_node_event_view(*view.first, view.second)) synchronized = false;
            return ok && synchronized;
        });
    }

private:
    cc::Component* owner;
    const char* field;
};
void attachControlHandlers(cc::Component* owner, cc::RuntimeEventTarget& target, const char* field, const char* event) {
    auto* listener = new ControlHandlers(owner, field);
    listener->addRef();
    listener->callback = reinterpret_cast<uintptr_t>(listener);
    target.on(event, listener);
    listener->release();
}
bool initializeControl(Value receiver, Value info) {
    auto* component = nativeControl(receiver);
    if (!component) return fail("Invalid native control receiver");
    auto* button = dynamic_cast<cc::Button*>(component);
    if (button) {
        Value buffer;
        if (!get(info, "colors", buffer) || !buffer->IsArrayBuffer()) return false;
        const auto views = v8::Array::New(isolate(), 4);
        for (uint32_t i = 0; i < 4; ++i) {
            Value view;
            if (!colorValue({}, view) || !set(view, "_data", v8::Uint8ClampedArray::New(buffer.As<v8::ArrayBuffer>(), i * 4, 4)) || !views->CreateDataProperty(context(), i, view).FromMaybe(false)) return false;
        }
        if (!receiver.As<v8::Object>()->SetPrivate(context(), v8::Private::ForApi(isolate(), key("cc.control.colors")), views).FromMaybe(false) || !set(receiver, "clickEvents", v8::Array::New(isolate()))) return false;
        attachControlHandlers(component, button->getClickHandlers(), "clickEvents", "click");
    }
    if (auto* toggle = dynamic_cast<cc::Toggle*>(component)) {
        if (!set(receiver, "checkEvents", v8::Array::New(isolate()))) return false;
        attachControlHandlers(component, toggle->getCheckHandlers(), "checkEvents", "check");
    } else if (auto* container = dynamic_cast<cc::ToggleContainer*>(component)) {
        if (!set(receiver, "checkEvents", v8::Array::New(isolate()))) return false;
        attachControlHandlers(component, container->getCheckHandlers(), "checkEvents", "check");
    }
    return true;
}
bool defineControlMethod(Object prototype, const char* name, Method kind, int length, Arguments captures) {
    Value function;
    if (!make(kind, name, length, std::move(captures), function, false, true)) return false;
    v8::PropertyDescriptor property(function, true);
    property.set_enumerable(false);
    property.set_configurable(true);
    return prototype->DefineProperty(context(), key(name), property).FromMaybe(false);
}
bool configureControlEvents(Value control) {
    Value handler, snapshot, statics, handlerPrototype, previous;
    if (!get(control, "handler", handler)) return false;
    if (controlMetadata.isObject()) {
        if (!get(js(controlMetadata), "handler", previous)) return false;
        if (previous->StrictEquals(handler)) return true;
    }
    if (handler->IsFunction()) {
        root(control, controlMetadata);
        if (!get(handler, "prototype", handlerPrototype) || !handlerPrototype->IsObject() || !get(control, "descriptors", snapshot) || !snapshot->IsObject() || !get(control, "statics", statics) || !statics->IsObject() || !installMember(handlerPrototype.As<v8::Object>(), snapshot.As<v8::Object>(), "emit", CONTROL_HANDLER_EMIT, 1, false, NO_SETTER, {}, true, true) || !installMember(handler.As<v8::Object>(), statics.As<v8::Object>(), "emitEvents", CONTROL_HANDLERS_EMIT, 1, false, NO_SETTER, {}, true, true)) return false;
        Value registry;
        if (!get(control, "registry", registry)) return false;
        // Older metadata retains its existing resolver path until paired with
        // the full dynamic registry identities from the thin shell.
        if (registry->IsObject()) {
            const auto proto = handlerPrototype.As<v8::Object>(), descriptors = snapshot.As<v8::Object>();
            if (!installMember(proto, descriptors, "_genCompIdIfNeeded", CONTROL_HANDLER_GENERATE, 0, false, NO_SETTER, {}, true, true) || !installMember(proto, descriptors, "_componentName", CONTROL_HANDLER_NAME_GET, 0, true, CONTROL_HANDLER_NAME_SET, {}, true, true) || !installMember(proto, descriptors, "_compName2Id", CONTROL_HANDLER_NAME_ID, 1, false, NO_SETTER, {}, true, true) || !installMember(proto, descriptors, "_compId2Name", CONTROL_HANDLER_ID_NAME, 1, false, NO_SETTER, {}, true, true)) return false;
        }
        Value emit;
        if (!get(handler, "emitEvents", emit) || !emit->IsFunction()) return false;
        root(emit, controlEmitEvents);
    }
    return true;
}
bool configureControl(Value setup, Object prototype, Value backend) {
    Value control;
    if (!get(setup, "control", control)) return false;
    if (!control->IsObject()) return true;
    if (!configureControlEvents(control)) return false;
    const auto properties = v8::Object::New(isolate());
    uint32_t index = 0;
    Value name;
    if (!get(setup, "name", name)) return false;
    const bool button = name->StrictEquals(key("Button")) || name->StrictEquals(key("Toggle"));
    if (button) {
        for (const char* property : {"normalColor", "hoverColor", "pressedColor", "disabledColor"}) {
            const Arguments captures{v8::Integer::NewFromUnsigned(isolate(), index++)};
            if (!describeAccessor(properties, property, CONTROL_COLOR_GET, CONTROL_COLOR_SET, captures, true) || !describeAccessor(properties, (std::string("_") + property).c_str(), CONTROL_COLOR_GET, CONTROL_COLOR_SET, captures, true)) return false;
        }
        for (const char* method : {"on", "off", "targetOff"}) {
            const int length = std::string_view(method) == "targetOff" ? 1 : 3;
            if (!defineControlMethod(prototype, method, CONTROL_NODE_METHOD, length, {key(method)})) return false;
        }
    }
    for (const char* method : {"setIsCheckedWithoutNotify", "activeToggles", "anyTogglesChecked", "notifyToggleCheck"}) {
        Value descriptor, original;
        if (!get(backend, method, descriptor)) return false;
        if (!descriptor->IsObject()) continue;
        const int length = std::string_view(method) == "notifyToggleCheck" || std::string_view(method) == "setIsCheckedWithoutNotify" ? 1 : 0;
        if (!get(descriptor, "value", original) || !defineControlMethod(prototype, method, CONTROL_METHOD, length, {original, key(method)})) return false;
    }
    if (name->StrictEquals(key("ToggleContainer"))) {
        Value descriptor, method;
        if (!get(backend, "getToggleItems", descriptor) || !get(descriptor, "value", method) || !describeAccessor(properties, "toggleItems", CONTROL_METHOD, NO_SETTER, {method, key("toggleItems")}, true)) return false;
    }
    return defineAll(prototype, properties);
}
bool configureBackendFacade(Value calls, Value backend) {
    Value names;
    if (!calls->IsObject() || !backend->IsObject() || !backend.As<v8::Object>()->GetOwnPropertyNames(context()).ToLocal(&names)) return false;
    return each(names, [&](Value name) {
        Value property, method, replacement;
        if (!get(backend, name, property) || !get(property, "value", method)) return false;
        if (!method->IsFunction() || !calls.As<v8::Object>()->HasOwnProperty(context(), name.As<v8::String>()).FromMaybe(false)) return true;
        return make(UI_BACKEND_CALL, "", 0, {method}, replacement, true) && set(calls, name, replacement);
    });
}
bool builtinMethod(Value method, int scriptId, const char* source) {
    if (!method->IsFunction() || method->IsProxy() || method.As<v8::Function>()->ScriptId() != scriptId || (source && !functionSource(method, source))) return false;
    const auto line = method.As<v8::Function>()->GetScriptLineNumber(), column = method.As<v8::Function>()->GetScriptColumnNumber();
    for (const auto& range : builtinPipelineScripts)
        if (range.id == scriptId && (line > range.beginLine || (line == range.beginLine && column >= range.beginColumn)) && (line < range.endLine || (line == range.endLine && column < range.endColumn))) return true;
    return false;
}
bool builtinBloomType(Value& result) {
    result = undefined();
    Value system, getter, originalSystem;
    if (!passiveProperty(context()->Global(), key("System"), "value", system) || !system->IsObject() || system->IsProxy()) return true;
    const bool captured = builtinPipelineRuntime.isObject() && passiveProperty(js(builtinPipelineRuntime), key("loaderSystem"), "value", originalSystem) && originalSystem->StrictEquals(system) && passiveProperty(js(builtinPipelineRuntime), key("loaderGet"), "value", getter);
    if (!captured && !passiveProperty(system, key("get"), "value", getter)) return true;
    if (!functionSource(getter, "function(id){varload=this[REGISTRY][id];if(load&&load.e===null&&!load.E){if(load.er)returnnull;returnload.n;}}", true, "src/system.bundle.js")) return true;
    v8::Local<v8::Array> names;
    if (!system.As<v8::Object>()->GetPropertyNames(context(), v8::KeyCollectionMode::kOwnOnly, v8::ALL_PROPERTIES, v8::IndexFilter::kIncludeIndices, v8::KeyConversionMode::kKeepNumbers).ToLocal(&names)) return false;
    Value module;
    unsigned matches = 0;
    for (uint32_t i = 0; i < names->Length(); ++i) {
        Value name, registry, record, state, pending, error, candidate;
        if (!names->Get(context(), i).ToLocal(&name)) return false;
        if (!name->IsSymbol() || !passiveProperty(system, name, "value", registry) || !registry->IsObject() || registry->IsProxy() || !passiveProperty(registry, key("chunks:///_virtual/builtin-pipeline-types.js"), "value", record) || !record->IsObject() || record->IsProxy()) continue;
        if (!passiveProperty(record, key("e"), "value", state) || !state->IsNull() || !passiveProperty(record, key("E"), "value", pending) || truth(pending) || !passiveProperty(record, key("er"), "value", error) || truth(error) || !passiveProperty(record, key("n"), "value", candidate) || !candidate->IsObject() || candidate->IsProxy()) continue;
        Value bloom;
        if (!passiveProperty(candidate, key("BloomType"), "value", bloom) || !bloom->IsObject() || bloom->IsProxy()) continue;
        ++matches;
        module = candidate;
    }
    if (matches != 1) return true;
    // Confirm the loader's closure selects this already-executed, ordinary
    // record. No module is imported or executed by this lookup.
    v8::TryCatch catcher(isolate());
    Value actual;
    if (!call(getter, system, {key("chunks:///_virtual/builtin-pipeline-types.js")}, actual)) {
        catcher.Reset();
        return true;
    }
    if (!actual->StrictEquals(module)) return true;
    return passiveProperty(module, key("BloomType"), "value", result);
}
bool geometryMethod(Value method, const char* source) {
    return method->IsFunction() && !method->IsProxy() && std::find(geometryScripts.begin(), geometryScripts.end(), method.As<v8::Function>()->ScriptId()) != geometryScripts.end() && functionSource(method, source, true, "src/cocos-js/cc.js", true);
}
bool nativeReleaseWarning(unsigned id, const Arguments& arguments) {
    if (diagnosticErrorMapURL.IsEmpty() || !diagnosticState.isObject()) return fail("Native warning metadata is unavailable");
    const auto number = std::to_string(id);
    auto message = v8::String::Concat(isolate(), key(("Warning " + number + ", please go to ").c_str()), diagnosticErrorMapURL.Get(isolate()));
    message = v8::String::Concat(isolate(), message, key(("#" + number + " to see details.").c_str()));
    Value method, ignored;
    if (!arguments.empty()) {
        const auto parameters = v8::Array::New(isolate(), static_cast<int>(arguments.size()));
        for (uint32_t index = 0; index < arguments.size(); ++index)
            if (!parameters->CreateDataProperty(context(), index, arguments[index]).FromMaybe(false)) return false;
        Value joined;
        v8::Local<v8::String> text;
        if (!dynamic(parameters, "join", {key(", ")}, joined) || !joined->ToString(context()).ToLocal(&text)) return false;
        message = v8::String::Concat(isolate(), message, key(" Arguments: "));
        message = v8::String::Concat(isolate(), message, text);
    }
    return get(js(diagnosticState), "ccWarn", method) && call(method, undefined(), {message}, ignored);
}
bool installPoolDestroy(Value manager, Value instance, Value shrink) {
    if (!instance->IsObject() || instance->IsProxy()) return true;
    Value method;
    if (!passiveProperty(instance, key("tryShrink"), "value", method) || !method->StrictEquals(shrink)) return true;
    Value prototype = instance.As<v8::Object>()->GetPrototype();
    while (prototype->IsObject() && !prototype->IsProxy()) {
        Value descriptor, original;
        const auto owner = prototype.As<v8::Object>();
        if (!owner->GetOwnPropertyDescriptor(context(), key("tryShrink")).ToLocal(&descriptor)) return false;
        if (descriptor->IsObject() && own(descriptor.As<v8::Object>(), "value", method) && method->StrictEquals(shrink)) {
            const struct {
                const char* name;
                Method kind;
                int length;
                const char* source;
            } operations[]{
                {"alloc", POOL_ALLOC, 0, "alloc(){if(this._nextAvail<0){this._freePool.length=this._elementsPerBatch;for(leti=0;i<this._elementsPerBatch;i++){this._freePool[i]=this._ctor();}this._nextAvail=this._elementsPerBatch-1;}returnthis._freePool[this._nextAvail--];}"},
                {"free", POOL_FREE, 1, "free(obj){this._freePool[++this._nextAvail]=obj;}"},
                {"freeArray", POOL_FREE_ARRAY, 1, "freeArray(objs){this._freePool.length=this._nextAvail+1;Array.prototype.push.apply(this._freePool,objs);this._nextAvail+=objs.length;}"},
                {"tryShrink", POOL_SHRINK, 0, "tryShrink(){constfreeObjectNumber=this._nextAvail+1;if(freeObjectNumber<=this._shrinkThreshold){return;}letobjectNumberToShrink=0;if(freeObjectNumber>>1>=this._shrinkThreshold){objectNumberToShrink=freeObjectNumber>>1;}else{objectNumberToShrink=Math.floor((freeObjectNumber-this._shrinkThreshold+1)/2);}if(this._dtor){for(leti=this._nextAvail-objectNumberToShrink+1;i<=this._nextAvail;++i){this._dtor(this._freePool[i]);}}this._nextAvail-=objectNumberToShrink;this._freePool.length=this._nextAvail+1;}"},
            };
            for (const auto& operation : operations) {
                if (!owner->GetOwnPropertyDescriptor(context(), key(operation.name)).ToLocal(&descriptor)) return false;
                if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "value", original) || !geometryMethod(original, operation.source)) continue;
                const auto snapshot = v8::Object::New(isolate());
                if (!snapshot->CreateDataProperty(context(), key(operation.name), descriptor).FromMaybe(false) || !installMember(owner, snapshot, operation.name, operation.kind, operation.length, false, NO_SETTER, {}, true, true)) return false;
            }
            if (!owner->GetOwnPropertyDescriptor(context(), key("destroy")).ToLocal(&descriptor)) return false;
            if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "value", original) || !geometryMethod(original, "destroy(){constdtor=arguments.length>0?arguments[0]:null;if(dtor){warnID(14100);}constreadDtor=dtor||this._dtor;if(readDtor){for(leti=0;i<=this._nextAvail;i++){readDtor(this._freePool[i]);}}this._freePool.length=0;this._nextAvail=-1;super.destroy();}")) return true;
            const auto snapshot = v8::Object::New(isolate());
            if (!snapshot->CreateDataProperty(context(), key("destroy"), descriptor).FromMaybe(false) || !installMember(owner, snapshot, "destroy", POOL_DESTROY, 0, false, NO_SETTER, {owner}, true, true)) return false;
            Value parent = owner->GetPrototype();
            if (!parent->IsObject() || parent->IsProxy()) return true;
            const auto base = parent.As<v8::Object>();
            if (!base->GetOwnPropertyDescriptor(context(), key("destroy")).ToLocal(&descriptor)) return false;
            if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "value", original) || !geometryMethod(original, "destroy(){scalableContainerManager.removeContainer(this);}")) return true;
            const auto baseSnapshot = v8::Object::New(isolate());
            return baseSnapshot->CreateDataProperty(context(), key("destroy"), descriptor).FromMaybe(false) && installMember(base, baseSnapshot, "destroy", SCALABLE_DESTROY, 0, false, NO_SETTER, {manager}, true, true);
        }
        prototype = owner->GetPrototype();
    }
    return true;
}
bool configureRootPoolViews(cc::Root* owner);
bool poolConstructorCall(Object data, const Arguments& arguments, Value& result) {
    Value setup, expected, manager, parent, ctor, batch, destructor, threshold, value, method, storage, ignored;
    if (!data->Get(context(), 1).ToLocal(&setup) || !get(setup, "parent", expected) || !get(setup, "manager", manager)) return false;
    const auto target = arguments[0], inputs = arguments[1], newTarget = arguments[2];
    const auto input = [&](uint32_t index, Value& output) {
        if (index >= inputs.As<v8::Array>()->Length()) {
            output = undefined();
            return true;
        }
        return get(inputs, v8::Integer::New(isolate(), index), output);
    };
    if (!input(0, ctor) || !input(1, batch) || !input(2, destructor) || !input(3, threshold)) return false;
    parent = target.As<v8::Object>()->GetPrototype();
    if (parent->StrictEquals(expected)) {
        if (!construct(js(directorAllocator), {}, newTarget, result) || !set(result, "_poolHandle", v8::Integer::New(isolate(), -1)) || !dynamic(manager, "addContainer", {result}, ignored)) return false;
    } else if (!construct(parent, {}, newTarget, result))
        return false;
    if (!set(result, "_freePool", v8::Array::New(isolate())) || !set(result, "_ctor", ctor) || !set(result, "_dtor", truth(destructor) ? destructor : Value(v8::Null(isolate())))) return false;
    Value math;
    const auto one = v8::Integer::New(isolate(), 1);
    if (!assetGlobal("Math", math) || !get(math, "max", method) || !call(method, math, {batch, one}, value) || !set(result, "_elementsPerBatch", value)) return false;
    if (truth(threshold)) {
        if (!get(setup, "max", method)) return false;
        if (geometryMethod(method, "functionmax$9(x,y){returnx^(x^y)&-(x<y);}")) {
            const auto integer = [&](Value input, int32_t& output) {
                Value number;
                return subtract_native_pointer_values(input, v8::Integer::New(isolate(), 0), number) && number->Int32Value(context()).To(&output);
            };
            int32_t inner, outer;
            int order;
            bool unordered;
            if (!integer(threshold, inner) || !compare_native_pointer_values(threshold, one, order, unordered) || !integer(threshold, outer)) return false;
            value = v8::Integer::New(isolate(), outer ^ ((inner ^ 1) & (!unordered && order < 0 ? -1 : 0)));
        } else if (!call(method, undefined(), {threshold, one}, value))
            return false;
    } else if (!get(result, "_elementsPerBatch", value))
        return false;
    if (!set(result, "_shrinkThreshold", value) || !get(result, "_elementsPerBatch", value) || !subtract_native_pointer_values(value, one, value) || !set(result, "_nextAvail", value)) return false;
    for (double index = 0;; ++index) {
        int order;
        bool unordered;
        if (!get(result, "_elementsPerBatch", batch) || !compare_native_pointer_values(v8::Number::New(isolate(), index), batch, order, unordered)) return false;
        if (unordered || order >= 0) return true;
        if (!get(result, "_freePool", storage) || !get(storage, "push", method) || !call(ctor, undefined(), {}, value) || !call(method, storage, {value}, ignored)) return false;
    }
}
bool frameMaintenanceCall(Method kind, const Arguments& arguments) {
    return directorScope([&] {
        Value jsb, director, ignored;
        Arguments values{v8::Integer::New(isolate(), kind == FRAME_MAINTENANCE_UPDATE ? 0 : 1)};
        if (kind == FRAME_MAINTENANCE_UPDATE) values.push_back(arguments.empty() ? undefined() : arguments[0]);
        return get(context()->Global(), "jsb", jsb) && get(jsb, "Director", director) && dynamic(director, "_frameMaintenance", values, ignored);
    });
}
bool poolShrinkCall(Value receiver) {
    Value endpoint, threshold, free, half, count, difference, index, method, storage, item, ignored;
    const auto one = v8::Integer::New(isolate(), 1);
    int order;
    bool unordered;
    if (!get(receiver, "_nextAvail", endpoint) || !add_native_pointer_values(endpoint, one, free) || !get(receiver, "_shrinkThreshold", threshold) || !compare_native_pointer_values(free, threshold, order, unordered)) return false;
    if (!unordered && order <= 0) return true;
    const auto shift = [&]() {
        int32_t integer;
        if (free->IsBigInt()) return fail("Cannot mix BigInt and other types, use explicit conversions");
        if (!free->Int32Value(context()).To(&integer)) return false;
        half = v8::Integer::New(isolate(), integer >> 1);
        return true;
    };
    if (!shift() || !get(receiver, "_shrinkThreshold", threshold) || !compare_native_pointer_values(half, threshold, order, unordered)) return false;
    if (!unordered && order >= 0) {
        if (!shift()) return false;
        count = half;
    } else {
        Value math, floor;
        if (!assetGlobal("Math", math) || !get(math, "floor", floor) || !get(receiver, "_shrinkThreshold", threshold) || !subtract_native_pointer_values(free, threshold, difference) || !add_native_pointer_values(difference, one, difference) || !divide_native_pointer_values(difference, v8::Integer::New(isolate(), 2), difference) || !call(floor, math, {difference}, count)) return false;
    }
    if (!get(receiver, "_dtor", method)) return false;
    if (truth(method)) {
        if (!get(receiver, "_nextAvail", endpoint) || !subtract_native_pointer_values(endpoint, count, index) || !add_native_pointer_values(index, one, index)) return false;
        for (;;) {
            if (!get(receiver, "_nextAvail", endpoint) || !compare_native_pointer_values(index, endpoint, order, unordered)) return false;
            if (unordered || order > 0) break;
            if (!get(receiver, "_dtor", method) || !get(receiver, "_freePool", storage) || !get(storage, index, item) || !call(method, receiver, {item}, ignored) || !increment_native_pointer_value(index, index)) return false;
        }
    }
    if (!get(receiver, "_nextAvail", endpoint) || !subtract_native_pointer_values(endpoint, count, endpoint) || !set(receiver, "_nextAvail", endpoint) || !get(receiver, "_freePool", storage) || !get(receiver, "_nextAvail", endpoint) || !add_native_pointer_values(endpoint, one, endpoint)) return false;
    return set(storage, "length", endpoint);
}
bool poolDestroyCall(Object data, Value receiver, const Arguments& arguments) {
    Value prototype, destructor, endpoint, storage, item, parent, method, ignored;
    if (!data->Get(context(), 1).ToLocal(&prototype)) return false;
    const auto explicitDestructor = arguments.empty() ? undefined() : arguments[0];
    if (truth(explicitDestructor)) {
        if (!nativeReleaseWarning(14100, {})) return false;
        destructor = explicitDestructor;
    } else if (!get(receiver, "_dtor", destructor))
        return false;
    if (truth(destructor)) {
        for (double index = 0;; ++index) {
            int order;
            bool unordered;
            if (!get(receiver, "_nextAvail", endpoint) || !compare_native_pointer_values(v8::Number::New(isolate(), index), endpoint, order, unordered)) return false;
            if (unordered || order > 0) break;
            if (!get(receiver, "_freePool", storage) || !get(storage, v8::Number::New(isolate(), index), item) || !call(destructor, undefined(), {item}, ignored)) return false;
        }
    }
    if (!get(receiver, "_freePool", storage) || !set(storage, "length", v8::Integer::New(isolate(), 0)) || !set(receiver, "_nextAvail", v8::Integer::New(isolate(), -1)) || !call(js(reflectPrototype), undefined(), {prototype}, parent) || !call(js(reflectGet), undefined(), {parent, key("destroy"), receiver}, method)) return false;
    return call(method, receiver, {}, ignored);
}
bool rootInitializationCall(Method kind, Object data, Value receiver, const Arguments& arguments) {
    const auto arg = [&](size_t index) { return index < arguments.size() ? arguments[index] : undefined(); };
    const auto capture = [&](int index, Value& value) { return get(data, v8::Integer::New(isolate(), index), value); };
    Value value, method, ignored;
    if (kind == ROOT_CTOR) {
        auto* wrapper = receiver->IsObject() && !receiver->IsProxy() ? se::internal::getPrivate(isolate(), receiver) : nullptr;
        auto* owner = wrapper && wrapper->_getClass() == __jsb_cc_Root_class ? static_cast<cc::Root*>(wrapper->getPrivateData()) : nullptr;
        if (owner && !configureRootPoolViews(owner)) return false;
        Value setup, legacy, internal, type, pool, parent, pipeline, prototype;
        if (!capture(1, setup) || !set(receiver, "_device", arg(0)) || !get(setup, "legacy", legacy) || !get(legacy, "internal", internal) || !get(internal, "DataPoolManager", pool)) return false;
        if (truth(pool) && (!get(legacy, "internal", internal) || !get(internal, "DataPoolManager", type) || !construct(type, {arg(0)}, type, pool))) return false;
        if (!set(receiver, "_dataPoolMgr", pool)) return false;
        if (!owner)
            for (const auto* field : {"_modelPools", "_lightPools"})
                if (!assetGlobal("Map", type) || !construct(type, {}, type, value) || !set(receiver, field, value)) return false;
        if (!set(receiver, "_batcher", v8::Null(isolate())) || !get(setup, "pipeline", type) || !call(js(reflectPrototype), undefined(), {type}, parent) || !construct(parent, {}, type, pipeline)) return false;
        // The internal processor keeps its existing prototype and actual super
        // constructor; no extra script class or intermediate instance is exposed.
        for (const auto& entry : {std::pair<const char*, const char*>{"eventTargetOn", "on"}, {"eventTargetOnce", "once"}})
            if (!get(type, "prototype", prototype) || !call(js(reflectPrototype), undefined(), {prototype}, prototype) || !call(js(reflectGet), undefined(), {prototype, key(entry.second), pipeline}, value) || !set(pipeline, entry.first, value)) return false;
        return set(receiver, "_pipelineEvent", pipeline) && dynamic(receiver, "_registerListeners", {}, ignored);
    }
    if (kind == ROOT_INIT) {
        Value setup, devices, settings, category, layouts, pool;
        if (!capture(1, setup) || !get(receiver, "_initialize", method) || !get(setup, "devices", devices) || !get(devices, "swapchain", value) || !call(method, receiver, {value}, ignored)) return false;
        if (!get(setup, "settings", settings) || !get(settings, "querySettings", method) || !get(setup, "settingsType", category) || !get(category, "Category", category) || !get(category, "ANIMATION", category) || !call(method, settings, {category, key("customJointTextureLayouts")}, layouts)) return false;
        if (!truth(layouts)) layouts = v8::Array::New(isolate());
        if (!get(receiver, "_dataPoolMgr", pool)) return false;
        return pool->IsNullOrUndefined() || (get(pool, "jointTexturePool", pool) && dynamic(pool, "registerCustomTextureLayouts", {layouts}, ignored));
    }
    return false;
}
bool poolOperationCall(Method kind, Value receiver, const Arguments& arguments, Value& result) {
    const auto arg = [&](size_t index) { return index < arguments.size() ? arguments[index] : undefined(); };
    Value ignored;
    Value storage, endpoint, updated, previous, batch, item;
    if (kind == POOL_ALLOC) {
        int order;
        bool unordered;
        if (!get(receiver, "_nextAvail", endpoint) || !compare_native_pointer_values(endpoint, v8::Integer::New(isolate(), 0), order, unordered)) return false;
        if (!unordered && order < 0) {
            if (!get(receiver, "_freePool", storage) || !get(receiver, "_elementsPerBatch", batch) || !set(storage, "length", batch)) return false;
            for (double index = 0;; ++index) {
                if (!get(receiver, "_elementsPerBatch", batch) || !compare_native_pointer_values(v8::Number::New(isolate(), index), batch, order, unordered)) return false;
                if (unordered || order >= 0) break;
                // Keep the assignment target across a reentrant factory.
                if (!get(receiver, "_freePool", storage) || !dynamic(receiver, "_ctor", {}, item) || !set(storage, v8::Number::New(isolate(), index), item)) return false;
            }
            if (!get(receiver, "_elementsPerBatch", batch) || !subtract_native_pointer_values(batch, v8::Integer::New(isolate(), 1), updated) || !set(receiver, "_nextAvail", updated)) return false;
        }
        return get(receiver, "_freePool", storage) && get(receiver, "_nextAvail", endpoint) && decrement_native_pointer_value(endpoint, updated, &previous) && set(receiver, "_nextAvail", updated) && get(storage, previous, result);
    }
    if (kind == POOL_FREE) return get(receiver, "_freePool", storage) && get(receiver, "_nextAvail", endpoint) && increment_native_pointer_value(endpoint, updated) && set(receiver, "_nextAvail", updated) && set(storage, updated, arg(0));
    if (!get(receiver, "_freePool", storage) || !get(receiver, "_nextAvail", endpoint) || !add_native_pointer_values(endpoint, v8::Integer::New(isolate(), 1), updated) || !set(storage, "length", updated)) return false;
    Value array, prototype, push, apply, length;
    if (!assetGlobal("Array", array) || !get(array, "prototype", prototype) || !get(prototype, "push", push) || !get(push, "apply", apply) || !get(receiver, "_freePool", storage) || !call(apply, push, {storage, arg(0)}, ignored)) return false;
    return get(receiver, "_nextAvail", endpoint) && get(arg(0), "length", length) && add_native_pointer_values(endpoint, length, updated) && set(receiver, "_nextAvail", updated);
}
template <class T>
void updateRootPoolView(cc::Root* owner, T* object) {
    auto* engine = se::ScriptEngine::getInstance();
    if (rootPoolViewKey.IsEmpty() || !engine->isValid() || engine->isInCleanup() || engine->isGarbageCollecting() || !se::NativePtrToObjectMap::isValid()) return;
    auto* wrapper = se::NativePtrToObjectMap::findFirst(owner);
    if (!wrapper) return;
    se::AutoHandleScope scope;
    Value value;
    if (!wrapper->_getJSObject()->GetPrivate(context(), rootPoolViewKey.Get(isolate())).ToLocal(&value) || !value->IsMap()) return;
    const auto views = value.As<v8::Map>();
    const auto pointer = v8::BigInt::NewFromUnsigned(isolate(), reinterpret_cast<uintptr_t>(object));
    const bool retained = [&] {
        if constexpr (std::is_base_of_v<cc::scene::Model, T>)
            return owner->hasPooledModel(object);
        else
            return owner->hasPooledLight(object);
    }();
    if (!retained) {
        views->Delete(context(), pointer).FromMaybe(false);
    } else if (auto* view = se::NativePtrToObjectMap::findFirst(object)) {
        v8::Local<v8::Map> updated;
        views->Set(context(), pointer, view->_getJSObject()).ToLocal(&updated);
    }
}
template <class T>
bool rootPoolResult(cc::Root* owner, T* object, se::Class* type, Value receiver, Value& result) {
    if (!object || !owner->arePoolViewsReady()) return false;
    se::Value wrapper;
    if (auto* existing = se::NativePtrToObjectMap::findFirst(object)) {
        wrapper.setObject(existing);
    } else {
        // The native factory has already constructed the object. Create only
        // its view; nativevalue_to_se would run the cached TS _ctor again.
        auto* view = se::Object::createObjectWithClass(type);
        if (!view) return false;
        wrapper.setObject(view, true);
        cc_tmp_set_private_data(view, object);
    }
    se::internal::seToJsValue(isolate(), wrapper, &result);
    Value value;
    const auto root = receiver.As<v8::Object>();
    if (!root->GetPrivate(context(), rootPoolViewKey.Get(isolate())).ToLocal(&value)) return false;
    if (!value->IsMap()) {
        value = v8::Map::New(isolate());
        if (!root->SetPrivate(context(), rootPoolViewKey.Get(isolate()), value).FromMaybe(false)) return false;
    }
    v8::Local<v8::Map> updated;
    return value.As<v8::Map>()->Set(context(), v8::BigInt::NewFromUnsigned(isolate(), reinterpret_cast<uintptr_t>(object)), result).ToLocal(&updated);
}
template <class T>
bool shrinkRootPoolView(T* object) {
    auto* engine = se::ScriptEngine::getInstance();
    auto* view = engine->isValid() && !engine->isInCleanup() && !engine->isGarbageCollecting() && se::NativePtrToObjectMap::isValid() ? se::NativePtrToObjectMap::findFirst(object) : nullptr;
    if (!view) {
        object->destroy();
        return true;
    }
    se::AutoHandleScope scope;
    Value ignored;
    return dynamic(view->_getJSObject(), "destroy", {}, ignored);
}
bool configureRootPoolViews(cc::Root* owner) {
    return owner->setPoolViews(updateRootPoolView<cc::scene::Model>, updateRootPoolView<cc::scene::Light>, shrinkRootPoolView<cc::scene::Model>, shrinkRootPoolView<cc::scene::Light>, register_root_pool_maintenance, unregister_root_pool_maintenance);
}
bool warnRootModel(Value object) {
    Value constructor, name;
    return get(object, "constructor", constructor) && get(constructor, "name", name) && nativeReleaseWarning(1300, {name});
}
bool rootFactoryViews(Value receiver, v8::Local<v8::Map>& views) {
    Value value;
    const auto owner = receiver.As<v8::Object>();
    if (!owner->GetPrivate(context(), rootFactoryViewKey.Get(isolate())).ToLocal(&value)) return false;
    if (!value->IsMap()) {
        value = v8::Map::New(isolate());
        if (!owner->SetPrivate(context(), rootFactoryViewKey.Get(isolate()), value).FromMaybe(false)) return false;
    }
    views = value.As<v8::Map>();
    return true;
}
bool rootScriptObjectType(se::Object* object, bool model) {
    if (!object || !object->getPrivateData()) return false;
    if (model) {
        for (auto* type : {__jsb_cc_scene_Model_class, __jsb_cc_MorphModel_class, __jsb_cc_SkinningModel_class, __jsb_cc_BakedSkinningModel_class})
            if (object->_getClass() == type) return true;
    } else {
        if (object->_getClass() == __jsb_cc_scene_Light_class) return true;
        for (size_t index = 1; index < rootFactoryTypes.size(); ++index)
            if (object->_getClass() == rootFactoryTypes[index].type) return true;
    }
    return false;
}
template <class T>
T* constructRootScriptObject(cc::Root* owner, uint64_t id) {
    if (!owner->arePoolViewsReady()) return nullptr;
    auto* view = se::NativePtrToObjectMap::findFirst(owner);
    if (!view) {
        fail("Root factory view is unavailable");
        return nullptr;
    }
    v8::Local<v8::Map> factories;
    Value constructor, object;
    if (!rootFactoryViews(view->_getJSObject(), factories) || !factories->Get(context(), v8::BigInt::NewFromUnsigned(isolate(), id)).ToLocal(&constructor) || !construct(constructor, {}, constructor, object)) return nullptr;
    auto* wrapper = object->IsObject() && !object->IsProxy() ? se::internal::getPrivate(isolate(), object) : nullptr;
    if (!rootScriptObjectType(wrapper, std::is_same_v<T, cc::scene::Model>)) {
        fail("Root factory must construct the corresponding native Model or Light");
        return nullptr;
    }
    auto* native = static_cast<T*>(wrapper->getPrivateData());
    Value retained;
    if (!rootPoolResult(owner, native, wrapper->_getClass(), view->_getJSObject(), retained)) return nullptr;
    return native;
}
bool rootScriptFactory(cc::Root* owner, bool model, Value receiver, Value constructor, Value runtime, Value& result, size_t nativeIndex = 6) {
    if (model && rootFactoryTypes[0].type) {
        const auto prepare = [&](Value ctor) {
            if (!geometryMethod(ctor, "function(){this._device=deviceManager.gfxDevice;}")) return true;
            Value data, kind;
            if (!tagged(ctor, data)) return false;
            if (data->IsArray() && data.As<v8::Array>()->Get(context(), 0).ToLocal(&kind) && kind->StrictEquals(v8::Integer::New(isolate(), MODEL_VIEW_CTOR))) return true;
            return tagAssetMethod(ctor, MODEL_VIEW_CTOR, {runtime});
        };
        Value ctor;
        auto* type = rootFactoryTypes[0].type;
        if (passiveProperty(type->getProto()->_getJSObject(), key("_ctor"), "value", ctor) && !prepare(ctor)) return false;
        if (type->_getCtor().has_value() && type->_getCtor().value() && !prepare(type->_getCtor().value()->_getJSObject())) return false;
    }
    uint64_t id;
    if (!native_event_identity(constructor, id)) return false;
    v8::Local<v8::Map> views, updated;
    if (!rootFactoryViews(receiver, views) || !views->Set(context(), v8::BigInt::NewFromUnsigned(isolate(), id), constructor).ToLocal(&updated)) return false;
    if (model) {
        if (nativeIndex == 0) owner->aliasScriptModelPool(id, [owner, id] { return constructRootScriptObject<cc::scene::Model>(owner, id); });
        auto* object = owner->createScriptModel(id, [owner, id] { return constructRootScriptObject<cc::scene::Model>(owner, id); });
        if (!object) return false;
        auto* view = se::NativePtrToObjectMap::findFirst(object);
        if (!view && nativeIndex != 0) return false;
        if (!rootPoolResult(owner, object, view ? view->_getClass() : rootFactoryTypes[0].type, receiver, result)) return false;
        if (!view) {
            se::Value device;
            Value deviceView;
            if (!nativevalue_to_se(owner->getDevice(), device)) return false;
            se::internal::seToJsValue(isolate(), device, &deviceView);
            if (!result.As<v8::Object>()->CreateDataProperty(context(), key("_device"), deviceView).FromMaybe(false)) return false;
        }
    } else {
        if (nativeIndex < rootFactoryTypes.size()) {
            const auto alias = [&](auto* type) { using T = std::remove_pointer_t<decltype(type)>; owner->aliasScriptLightPool(id, std::type_index(typeid(T)), [owner, id] { return constructRootScriptObject<cc::scene::Light>(owner, id); }); };
            switch (nativeIndex) {
                case 1: alias(static_cast<cc::scene::DirectionalLight*>(nullptr)); break;
                case 2: alias(static_cast<cc::scene::SphereLight*>(nullptr)); break;
                case 3: alias(static_cast<cc::scene::SpotLight*>(nullptr)); break;
                case 4: alias(static_cast<cc::scene::PointLight*>(nullptr)); break;
                case 5: alias(static_cast<cc::scene::RangedDirectionalLight*>(nullptr)); break;
                default: break;
            }
        }
        auto* object = owner->createScriptLight(id, [owner, id] { return constructRootScriptObject<cc::scene::Light>(owner, id); });
        if (!object) return false;
        auto* view = se::NativePtrToObjectMap::findFirst(object);
        if (!view && nativeIndex >= rootFactoryTypes.size()) return false;
        if (!rootPoolResult(owner, object, view ? view->_getClass() : rootFactoryTypes[nativeIndex].type, receiver, result)) return false;
    }
    Value ignored;
    return dynamic(result, "initialize", {}, ignored);
}
bool rootFactoryCall(Method kind, Value receiver, const Arguments& arguments, Value fallback, Value runtime, Value& result) {
    auto* wrapper = receiver->IsObject() && !receiver->IsProxy() ? se::internal::getPrivate(isolate(), receiver) : nullptr;
    auto* owner = wrapper && wrapper->_getClass() == __jsb_cc_Root_class ? static_cast<cc::Root*>(wrapper->getPrivateData()) : nullptr;
    const auto argument = arguments.empty() ? undefined() : arguments[0];
    if (!owner) return call(fallback, receiver, arguments, result);
    if (!configureRootPoolViews(owner)) return false;
    if (kind == ROOT_MODEL_CREATE || kind == ROOT_LIGHT_CREATE) {
        size_t index = rootFactoryTypes.size();
        for (size_t i = kind == ROOT_MODEL_CREATE ? 0 : 1; i < (kind == ROOT_MODEL_CREATE ? 1 : rootFactoryTypes.size()); ++i) {
            if (rootFactoryTypes[i].constructor.isObject() && argument->StrictEquals(js(rootFactoryTypes[i].constructor))) {
                index = i;
                break;
            }
        }
        if (index == rootFactoryTypes.size()) return rootScriptFactory(owner, kind == ROOT_MODEL_CREATE, receiver, argument, runtime, result);
        const auto scripted = [&] { return rootScriptFactory(owner, kind == ROOT_MODEL_CREATE, receiver, argument, runtime, result, index); };
        uint64_t factoryID;
        if (!native_event_identity(argument, factoryID)) return false;
        if (kind == ROOT_MODEL_CREATE ? owner->hasScriptModelPool(factoryID) : owner->hasScriptLightPool(factoryID)) return scripted();
        Value prototype, constructor;
        auto& entry = rootFactoryTypes[index];
        if (!passiveProperty(argument, key("prototype"), "value", prototype) || !prototype->StrictEquals(entry.type->getProto()->_getJSObject())) return scripted();
        Value device = undefined();
        if (index == 0) {
            Value ctor, devices, getter, data, operation, deviceField;
            if (entry.type->_getCtor().has_value()) {
                auto* cached = entry.type->_getCtor().value();
                ctor = cached ? Value(cached->_getJSObject()) : undefined();
            } else if (!passiveProperty(prototype, key("_ctor"), "value", ctor))
                return scripted();
            if (!geometryMethod(ctor, "function(){this._device=deviceManager.gfxDevice;}")) return scripted();
            if (!get(runtime, "devices", devices)) return false;
            // A user getter must still run once per actual construction. Only
            // the unchanged device view can be adapted without constructing JS.
            if (!passiveProperty(devices, key("gfxDevice"), "get", getter) || !tagged(getter, data)) return scripted();
            if (getter->IsProxy()) {
                for (const auto& method : strictMethods)
                    if (getter->StrictEquals(js(method.function))) {
                        data = js(method.data);
                        break;
                    }
            }
            if (!data->IsArray() || !data.As<v8::Array>()->Get(context(), 0).ToLocal(&operation) || !operation->StrictEquals(v8::Integer::New(isolate(), SYSTEM_GET)) || !data.As<v8::Array>()->Get(context(), 1).ToLocal(&deviceField) || !deviceField->StrictEquals(key("_gfxDevice")) || !passiveProperty(devices, deviceField, "value", device)) return scripted();
            if (!entry.type->_getCtor().has_value()) {
                se::Value cached;
                se::internal::jsToSeValue(isolate(), ctor, &cached);
                entry.type->_setCtor(cached.toObject());
            }
        } else {
            Value ctor;
            if (entry.type->_getCtor().has_value()) {
                if (entry.type->_getCtor().value()) return scripted();
            } else {
                if (passiveProperty(prototype, key("_ctor"), "value", ctor)) return scripted();
                entry.type->_setCtor(nullptr);
            }
        }
        switch (index) {
            case 0: {
                auto* model = owner->createModel<cc::scene::Model>(false);
                const bool fresh = !se::NativePtrToObjectMap::findFirst(model);
                if (!rootPoolResult(owner, model, entry.type, receiver, result) || (fresh && !set(result, "_device", device))) return false;
            } break;
            case 1:
                if (!rootPoolResult(owner, owner->createLight<cc::scene::DirectionalLight>(false), entry.type, receiver, result)) return false;
                break;
            case 2:
                if (!rootPoolResult(owner, owner->createLight<cc::scene::SphereLight>(false), entry.type, receiver, result)) return false;
                break;
            case 3:
                if (!rootPoolResult(owner, owner->createLight<cc::scene::SpotLight>(false), entry.type, receiver, result)) return false;
                break;
            case 4:
                if (!rootPoolResult(owner, owner->createLight<cc::scene::PointLight>(false), entry.type, receiver, result)) return false;
                break;
            case 5:
                if (!rootPoolResult(owner, owner->createLight<cc::scene::RangedDirectionalLight>(false), entry.type, receiver, result)) return false;
                break;
            default: return false;
        }
        Value ignored;
        return dynamic(result, "initialize", {}, ignored);
    }
    auto* object = argument->IsObject() && !argument->IsProxy() ? se::internal::getPrivate(isolate(), argument) : nullptr;
    const bool model = kind == ROOT_MODEL_DESTROY;
    if (!rootScriptObjectType(object, model)) return fail("Root requires the corresponding native Model or Light");
    uint64_t factoryID = 0;
    bool scriptPool = false;
    // Destruction does not return a light to a pool or read its constructor.
    if (kind != ROOT_LIGHT_DESTROY) {
        Value constructor;
        if (!get(argument, "constructor", constructor) || !native_event_identity(constructor, factoryID)) return false;
        scriptPool = model ? owner->hasScriptModelPool(factoryID) : owner->hasScriptLightPool(factoryID);
        bool known = false;
        for (size_t index = model ? 0 : 1; index < (model ? 1 : rootFactoryTypes.size()); ++index)
            if (object->_getClass() == rootFactoryTypes[index].type && constructor->StrictEquals(js(rootFactoryTypes[index].constructor))) known = true;
        const bool nativePool = known && (model ? owner->hasModelPool(static_cast<cc::scene::Model*>(object->getPrivateData())) : owner->hasLightPool(static_cast<cc::scene::Light*>(object->getPrivateData())));
        if (!scriptPool && !nativePool) {
            if (!model) return true;
            Value ignored;
            return warnRootModel(argument) && dynamic(argument, "destroy", {}, ignored);
        }
    }
    auto* nativeModel = model ? static_cast<cc::scene::Model*>(object->getPrivateData()) : nullptr;
    auto* nativeLight = model ? nullptr : static_cast<cc::scene::Light*>(object->getPrivateData());
    if (model) {
        if (scriptPool)
            owner->returnScriptModel(factoryID, nativeModel);
        else
            owner->returnModelToPool(nativeModel);
    } else if (kind == ROOT_LIGHT_RECYCLE) {
        if (scriptPool)
            owner->returnScriptLight(factoryID, nativeLight);
        else
            owner->returnLightToPool(nativeLight);
    }
    Value scene, ignored;
    if (!get(argument, "scene", scene)) return false;
    if (truth(scene)) {
        const char* method = "removeModel";
        if (!model) {
            Value type;
            if (!get(argument, "type", type)) return false;
            if (type->StrictEquals(v8::Integer::New(isolate(), static_cast<int>(cc::scene::LightType::DIRECTIONAL))))
                method = "removeDirectionalLight";
            else if (type->StrictEquals(v8::Integer::New(isolate(), static_cast<int>(cc::scene::LightType::SPHERE))))
                method = "removeSphereLight";
            else if (type->StrictEquals(v8::Integer::New(isolate(), static_cast<int>(cc::scene::LightType::SPOT))))
                method = "removeSpotLight";
            else if (type->StrictEquals(v8::Integer::New(isolate(), static_cast<int>(cc::scene::LightType::POINT))))
                method = "removePointLight";
            else if (type->StrictEquals(v8::Integer::New(isolate(), static_cast<int>(cc::scene::LightType::RANGED_DIRECTIONAL))))
                method = "removeRangedDirLight";
            else
                method = nullptr;
        }
        if (method && (!get(argument, "scene", scene) || !dynamic(scene, method, {argument}, ignored))) return false;
    }
    return kind == ROOT_LIGHT_RECYCLE || dynamic(argument, "destroy", {}, ignored);
}
void geometryViewKeyTrap(const v8::FunctionCallbackInfo<v8::Value>& args) {
    const auto state = args.Data().As<v8::Array>();
    const auto names = state->Get(context(), 0).ToLocalChecked().As<v8::Array>();
    names->CreateDataProperty(context(), names->Length(), args[1]).Check();
    args.GetReturnValue().Set(args.Length() == 4 ? Value(v8::True(isolate())) : state->Get(context(), 1).ToLocalChecked());
}
bool geometryViewKey(Value method, const char* expected, bool setter, bool write) {
    // Verified SDK accessors run only against this isolated native probe. The
    // cached branch reveals captured keys without reading user objects or fields.
    const auto names = v8::Array::New(isolate()), value = v8::Array::New(isolate(), 1), state = v8::Array::New(isolate(), 2);
    if (!value->CreateDataProperty(context(), 0, v8::Integer::New(isolate(), 0)).FromMaybe(false) || !state->CreateDataProperty(context(), 0, names).FromMaybe(false) || !state->CreateDataProperty(context(), 1, value).FromMaybe(false)) return false;
    const auto handler = v8::Object::New(isolate()), target = v8::Object::New(isolate());
    v8::Local<v8::Function> trap;
    v8::Local<v8::Proxy> probe;
    if (!v8::Function::New(context(), geometryViewKeyTrap, state).ToLocal(&trap) || !handler->CreateDataProperty(context(), key(write ? "set" : "get"), trap).FromMaybe(false) || !target->SetPrototype(context(), v8::Null(isolate())).FromMaybe(false) || !v8::Proxy::New(context(), target, handler).ToLocal(&probe)) return false;
    Value result;
    v8::TryCatch catcher(isolate());
    if (!call(method, probe, setter ? Arguments{v8::Integer::New(isolate(), 0)} : Arguments{}, result)) {
        catcher.Reset();
        return false;
    }
    if (names->Length() != (write ? 1U : 2U)) return false;
    for (uint32_t i = 0; i < names->Length(); ++i)
        if (!names->Get(context(), i).ToLocalChecked()->StrictEquals(key(expected))) return false;
    return true;
}
bool installNativeGeometryViews() {
    const char* const cachedGet = R"JS(get(){if(this[propCacheKey]===undefined){this[propCacheKey]=this[propRealKey];}returnthis[propCacheKey];})JS";
    const char* const cachedSet = R"JS(set(value){this[propRealKey]=value;})JS";
    for (const auto& view : nativeGeometryViews) {
        const auto prototype = js(view.prototype).As<v8::Object>();
        v8::Local<v8::Array> names;
        if (!prototype->GetOwnPropertyNames(context()).ToLocal(&names)) return false;
        for (uint32_t i = 0; i < names->Length(); ++i) {
            Value name, descriptor, getter, setter;
            if (!names->Get(context(), i).ToLocal(&name) || !name->IsString()) continue;
            v8::String::Utf8Value text(isolate(), name);
            if (!prototype->GetOwnPropertyDescriptor(context(), name.As<v8::Name>()).ToLocal(&descriptor) || !descriptor->IsObject()) continue;
            const auto snapshot = v8::Object::New(isolate());
            if (!snapshot->CreateDataProperty(context(), name.As<v8::Name>(), descriptor).FromMaybe(false)) return false;
            if (std::strcmp(*text, "_arraybuffer") == 0) {
                Value method;
                if (!own(descriptor.As<v8::Object>(), "value", method) || !geometryMethod(method, R"JS(function(){if(!this.__data){this.__data=this.underlyingData();}returnthis.__data;})JS")) continue;
                if (!installMember(prototype, snapshot, *text, NATIVE_GEOMETRY_BUFFER, 0, false, NO_SETTER, {}, false, true)) return false;
                continue;
            }
            if (!own(descriptor.As<v8::Object>(), "get", getter) || !own(descriptor.As<v8::Object>(), "set", setter)) continue;
            if (geometryMethod(getter, cachedGet) && geometryMethod(setter, cachedSet)) {
                const auto cacheKey = std::string("_$cache_") + *text, realKey = std::string("_$_") + *text;
                if (!geometryViewKey(getter, cacheKey.c_str(), false, false) || !geometryViewKey(setter, realKey.c_str(), true, true)) continue;
                if (!installMember(prototype, snapshot, *text, NATIVE_GEOMETRY_CACHE_GET, 0, true, NATIVE_GEOMETRY_CACHE_SET, {key(cacheKey.c_str()), key(realKey.c_str())}, false, true)) return false;
                continue;
            }
            if (!view.source.isObject()) continue;
            Value fields, field, current, size;
            if (!passiveProperty(js(view.constructor), key("__nativeFields__"), "value", fields) || !fields->StrictEquals(js(view.source)) || !passiveProperty(js(view.fields), name, "value", field) || !passiveProperty(fields, name, "value", current) || !field->StrictEquals(current)) continue;
            if (!passiveProperty(field, key("fieldSize"), "value", size) || !size->IsNumber() || size.As<v8::Number>()->Value() != 4) continue;
            for (const auto* type : {"Float32Array", "Int32Array"}) {
                const std::string initialize = std::string("if(this[cacheKey]===undefined){this[cacheKey]=new") + type + "(this._arraybuffer(),desc.fieldOffset,1);}";
                if (!geometryMethod(getter, (std::string("get(){") + initialize + "returnthis[cacheKey][0];}").c_str()) || !geometryMethod(setter, (std::string("set(v){") + initialize + "this[cacheKey][0]=v;}").c_str())) continue;
                const auto cacheKey = std::string("_$_") + *text;
                if (!geometryViewKey(getter, cacheKey.c_str(), false, false) || !geometryViewKey(setter, cacheKey.c_str(), true, false)) continue;
                if (!installMember(prototype, snapshot, *text, NATIVE_GEOMETRY_SCALAR_GET, 0, true, NATIVE_GEOMETRY_SCALAR_SET, {key(cacheKey.c_str()), field, key(type)}, false, true)) return false;
            }
        }
    }
    return true;
}
bool installGeometry(Object forwardRuntime) {
    Value enabled, value, matrix, math, intrinsic;
    if (!get(js(builtinPipelineRuntime), "geometry", enabled)) return false;
    if (!truth(enabled) || geometryScripts.empty()) return true;
    if (!installNativeGeometryViews()) return false;
    const auto runtime = v8::Object::New(isolate());
    for (const auto& entry : {std::pair<const char*, const char*>{"Sphere", "sphere"}, {"AABB", "box"}, {"Vec3", "vector"}, {"intersect", "intersect"}}) {
        if (!get(forwardRuntime, entry.first, value) || !runtime->CreateDataProperty(context(), key(entry.second), value).FromMaybe(false)) return false;
        if (std::strcmp(entry.first, "intersect") != 0) {
            Value prototype;
            if (!get(value, "prototype", prototype) || !runtime->CreateDataProperty(context(), key((std::string(entry.second) + "Prototype").c_str()), prototype).FromMaybe(false)) return false;
        }
    }
    if (!passiveProperty(context()->Global(), key("Math"), "value", math)) return true;
    for (const auto* name : {"abs", "sqrt"}) {
        if (!passiveProperty(math, key(name), "value", intrinsic)) return true;
        if (!functionSource(intrinsic, (std::string("function") + name + "(){[nativecode]}").c_str(), false, "src/cocos-js/cc.js", true)) return true;
    }
    if (!passiveProperty(js(legacy), key("Mat3"), "value", matrix) || !matrix->IsFunction() || matrix->IsProxy() || std::find(geometryScripts.begin(), geometryScripts.end(), matrix.As<v8::Function>()->ScriptId()) == geometryScripts.end() || !get(matrix, "prototype", value)) return true;
    const auto scratch = v8::Object::New(isolate());
    if (!scratch->SetPrototype(context(), value).FromMaybe(false)) return false;
    for (int i = 0; i < 9; ++i)
        if (!scratch->CreateDataProperty(context(), key((std::string("m0") + std::to_string(i)).c_str()), v8::Integer::New(isolate(), i % 4 == 0 ? 1 : 0)).FromMaybe(false)) return false;
    if (!runtime->CreateDataProperty(context(), key("scratch"), scratch).FromMaybe(false)) return false;
    struct GeometryMethod {
        const char* owner;
        const char* name;
        Method kind;
        int length;
        int operation;
        const char* field;
        const char* source;
        bool member;
        const char* setter;
    };
    const GeometryMethod methods[]{
        {"sphere", "set", GEOMETRY_SPHERE_SET, 5, 0, nullptr, R"JS(set(out,cx,cy,cz,r){out.center.x=cx;out.center.y=cy;out.center.z=cz;out.radius=r;returnout;})JS", true, nullptr},
        {"spherePrototype", "center", GEOMETRY_FIELD_GET, 0, 0, "_center", R"JS(getcenter(){returnthis._center;})JS", true, R"JS(setcenter(val){this._center=val;})JS"},
        {"spherePrototype", "radius", GEOMETRY_FIELD_GET, 0, 0, "_radius", R"JS(getradius(){returnthis._radius;})JS", true, R"JS(setradius(val){this._radius=val;})JS"},
        {"vector", "dot", GEOMETRY_DOT, 2, 0, nullptr, R"JS(dot(a,b){returna.x*b.x+a.y*b.y+a.z*b.z;})JS", true, nullptr},
        {"vector", "squaredDistance", GEOMETRY_DISTANCE, 2, 0, nullptr, R"JS(squaredDistance(a,b){constx=b.x-a.x;consty=b.y-a.y;constz=b.z-a.z;returnx*x+y*y+z*z;})JS", true, nullptr},
        {"vector", "transformMat4", GEOMETRY_MATRIX, 3, 4, nullptr, R"JS(transformMat4(out,a,m){constx=a.x;consty=a.y;constz=a.z;letrhw=m.m03*x+m.m07*y+m.m11*z+m.m15;rhw=rhw?1/rhw:1;out.x=(m.m00*x+m.m04*y+m.m08*z+m.m12)*rhw;out.y=(m.m01*x+m.m05*y+m.m09*z+m.m13)*rhw;out.z=(m.m02*x+m.m06*y+m.m10*z+m.m14)*rhw;returnout;})JS", true, nullptr},
        {"vector", "transformMat3", GEOMETRY_MATRIX, 3, 3, nullptr, R"JS(transformMat3(out,a,m){constx=a.x;consty=a.y;constz=a.z;out.x=x*m.m00+y*m.m03+z*m.m06;out.y=x*m.m01+y*m.m04+z*m.m07;out.z=x*m.m02+y*m.m05+z*m.m08;returnout;})JS", true, nullptr},
        {"vectorPrototype", "length", GEOMETRY_LENGTH, 0, 0, nullptr, R"JS(length(){constself=this;returnsqrt$4(self.x*self.x+self.y*self.y+self.z*self.z);})JS", true, nullptr},
        {"box", "transform", GEOMETRY_AABB, 3, 0, nullptr, R"JS(transform(out,a,matrix){Vec3.transformMat4(out.center,a.center,matrix);transform_extent_m4(out.halfExtents,a.halfExtents,matrix);returnout;})JS", true, nullptr},
        {"boxPrototype", "transform", GEOMETRY_AABB, 5, 1, nullptr, R"JS(transform(m,pos,rot,scale,out){Vec3.transformMat4(out.center,this.center,m);transform_extent_m4(out.halfExtents,this.halfExtents,m);})JS", true, nullptr},
        {"intersect", "aabbPlane", GEOMETRY_PLANE, 2, 0, nullptr, R"JS(function(aabb,plane){constaabbHalfExtents=aabb.halfExtents;constplaneN=plane.n;constr=aabbHalfExtents.x*mathAbs$2(planeN.x)+aabbHalfExtents.y*mathAbs$2(planeN.y)+aabbHalfExtents.z*mathAbs$2(planeN.z);constdot=vec3Dot(planeN,aabb.center);if(dot+r<plane.d){return-1;}elseif(dot-r>plane.d){return0;}return1;})JS", false, nullptr},
        {"intersect", "spherePlane", GEOMETRY_PLANE, 2, 1, nullptr, R"JS(function(sphere,plane){constdot=vec3Dot(plane.n,sphere.center);constr=sphere.radius*plane.n.length();if(dot+r<plane.d){return-1;}elseif(dot-r>plane.d){return0;}return1;})JS", false, nullptr},
        {"intersect", "aabbFrustum", GEOMETRY_FRUSTUM, 2, 0, nullptr, R"JS(function(aabb,frustum){constfrustumPlanes=frustum.planes;for(leti=0;i<frustumPlanes.length;i++){if(aabbPlane(aabb,frustumPlanes[i])===-1){return0;}}return1;})JS", false, nullptr},
        {"intersect", "sphereFrustum", GEOMETRY_FRUSTUM, 2, 1, nullptr, R"JS(function(sphere,frustum){constfrustumPlanes=frustum.planes;for(leti=0;i<frustumPlanes.length;i++){if(spherePlane(sphere,frustumPlanes[i])===-1){return0;}}return1;})JS", false, nullptr},
    };
    std::vector<Object> snapshots;
    for (const auto& entry : methods) {
        Value owner, descriptor, original, setter;
        if (!get(runtime, entry.owner, owner) || !owner->IsObject() || owner->IsProxy() || !owner.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key(entry.name)).ToLocal(&descriptor)) return true;
        if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), entry.field ? "get" : "value", original) || !geometryMethod(original, entry.source)) return true;
        if (entry.setter && (!own(descriptor.As<v8::Object>(), "set", setter) || !geometryMethod(setter, entry.setter))) return true;
        const auto snapshot = v8::Object::New(isolate());
        if (!snapshot->CreateDataProperty(context(), key(entry.name), descriptor).FromMaybe(false)) return false;
        snapshots.push_back(snapshot);
        if (std::strcmp(entry.name, "dot") == 0 || std::strcmp(entry.name, "aabbPlane") == 0 || std::strcmp(entry.name, "spherePlane") == 0)
            if (!runtime->CreateDataProperty(context(), key(entry.name), original).FromMaybe(false)) return false;
    }
    size_t index = 0;
    for (const auto& entry : methods) {
        Value owner, descriptor, original;
        if (!get(runtime, entry.owner, owner) || !get(snapshots[index], entry.name, descriptor) || !get(descriptor, entry.field ? "get" : "value", original)) return false;
        const Arguments captures{runtime, entry.field ? Value(key(entry.field)) : Value(v8::Integer::New(isolate(), entry.operation))};
        if (!entry.field && !tagAssetMethod(original, entry.kind, captures)) return false;
        if (!installMember(owner.As<v8::Object>(), snapshots[index++], entry.name, entry.kind, entry.length, entry.field != nullptr, entry.setter ? GEOMETRY_FIELD_SET : NO_SETTER, captures, entry.member, true, false, entry.member ? nullptr : entry.name)) return false;
    }
    return true;
}
bool installBuiltinPostDraw(Value builder, Object runtime, int scriptId) {
    // The SDK fingerprint also selects the imported clamp implementation.
    if (geometryScripts.empty()) return true;
    struct PostDrawMethod {
        const char* field;
        const char* name;
        Method kind;
        int length;
        const char* source;
    };
    const PostDrawMethod methods[]{
        {"_toneMappingPass", "_addCopyAndTonemapPass", BUILTIN_POST_TONE, 7, R"JS(_addCopyAndTonemapPass(ppl,pplConfigs,cameraConfigs,width,height,radianceName,colorName){letpass;constsettings=cameraConfigs.settings;if(cameraConfigs.enableColorGrading){assert(!!settings.colorGrading.material);assert(!!settings.colorGrading.colorGradingMap);constlutTex=settings.colorGrading.colorGradingMap;this._colorGradingTexSize.x=lutTex.width;this._colorGradingTexSize.y=lutTex.height;constisSquareMap=lutTex.width===lutTex.height;if(isSquareMap){pass=ppl.addRenderPass(width,height,'cc-color-grading-8x8');}else{pass=ppl.addRenderPass(width,height,'cc-color-grading-nx1');}pass.addRenderTarget(colorName,LoadOp.CLEAR,StoreOp.STORE,sClearColorTransparentBlack);pass.addTexture(radianceName,'sceneColorMap');pass.setVec2('lutTextureSize',this._colorGradingTexSize);pass.setFloat('contribute',settings.colorGrading.contribute);pass.addQueue(rendering.QueueHint.OPAQUE).addFullscreenQuad(settings.colorGrading.material,isSquareMap?1:0);}else{pass=ppl.addRenderPass(width,height,'cc-tone-mapping');pass.addRenderTarget(colorName,LoadOp.CLEAR,StoreOp.STORE,sClearColorTransparentBlack);pass.addTexture(radianceName,'inputTexture');if(settings.toneMapping.material){pass.addQueue(rendering.QueueHint.OPAQUE).addFullscreenQuad(settings.toneMapping.material,0);}else{assert(!!cameraConfigs.copyAndTonemapMaterial);pass.addQueue(rendering.QueueHint.OPAQUE).addFullscreenQuad(cameraConfigs.copyAndTonemapMaterial,0);}}returnpass;})JS"},
        {"_fxaaPass", "_addFxaaPass", BUILTIN_POST_FXAA, 7, R"JS(_addFxaaPass(ppl,pplConfigs,fxaaMaterial,width,height,ldrColorName,colorName){this._fxaaParams.x=width;this._fxaaParams.y=height;this._fxaaParams.z=1/width;this._fxaaParams.w=1/height;constpass=ppl.addRenderPass(width,height,'cc-fxaa');pass.addRenderTarget(colorName,LoadOp.CLEAR,StoreOp.STORE,sClearColorTransparentBlack);pass.addTexture(ldrColorName,'sceneColorMap');pass.setVec4('texSize',this._fxaaParams);pass.addQueue(rendering.QueueHint.OPAQUE).addFullscreenQuad(fxaaMaterial,0);returnpass;})JS"},
        {"_fsrPass", "_addFsrPass", BUILTIN_POST_FSR, 12, R"JS(_addFsrPass(ppl,pplConfigs,cameraConfigs,settings,fsrMaterial,id,width,height,inputColorName,nativeWidth,nativeHeight,outputColorName){this._fsrTexSize.x=width;this._fsrTexSize.y=height;this._fsrTexSize.z=nativeWidth;this._fsrTexSize.w=nativeHeight;this._fsrParams.x=clamp(1.0-settings.fsr.sharpness,0.02,0.98);constuiColorPrefix='UiColor';constfsrColorName=getPingPongRenderTarget(outputColorName,uiColorPrefix,id);consteasuPass=ppl.addRenderPass(nativeWidth,nativeHeight,'cc-fsr-easu');easuPass.addRenderTarget(fsrColorName,LoadOp.CLEAR,StoreOp.STORE,sClearColorTransparentBlack);easuPass.addTexture(inputColorName,'outputResultMap');easuPass.setVec4('fsrTexSize',this._fsrTexSize);easuPass.addQueue(rendering.QueueHint.OPAQUE).addFullscreenQuad(fsrMaterial,0);constrcasPass=ppl.addRenderPass(nativeWidth,nativeHeight,'cc-fsr-rcas');rcasPass.addRenderTarget(outputColorName,LoadOp.CLEAR,StoreOp.STORE,sClearColorTransparentBlack);rcasPass.addTexture(fsrColorName,'outputResultMap');rcasPass.setVec4('fsrTexSize',this._fsrTexSize);rcasPass.setVec4('fsrParams',this._fsrParams);rcasPass.addQueue(rendering.QueueHint.OPAQUE).addFullscreenQuad(fsrMaterial,1);returnrcasPass;})JS"},
    };
    for (const auto& entry : methods) {
        Value instance, descriptor, original;
        if (!passiveProperty(builder, key(entry.field), "value", instance) || !instance->IsObject() || instance->IsProxy()) continue;
        const auto owner = instance.As<v8::Object>()->GetPrototype();
        if (!owner->IsObject() || owner->IsProxy()) continue;
        if (!owner.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key(entry.name)).ToLocal(&descriptor)) return false;
        if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "value", original) || !builtinMethod(original, scriptId, entry.source)) continue;
        const auto snapshot = v8::Object::New(isolate());
        if (!snapshot->CreateDataProperty(context(), key(entry.name), descriptor).FromMaybe(false) || !installMember(owner.As<v8::Object>(), snapshot, entry.name, entry.kind, entry.length, false, NO_SETTER, {runtime}, true, true)) return false;
    }
    return true;
}
bool installReflectionMath(Object runtime) {
    if (geometryScripts.empty()) return true;
    Value vector, fourth, prototype, rendering, method, power, math;
    if (!passiveProperty(js(legacy), key("Vec3"), "value", vector) || !passiveProperty(js(legacy), key("Vec4"), "value", fourth)) return true;
    for (const auto& type : {vector, fourth})
        if (!type->IsFunction() || type->IsProxy() || std::find(geometryScripts.begin(), geometryScripts.end(), type.As<v8::Function>()->ScriptId()) == geometryScripts.end()) return true;
    if (!passiveProperty(vector, key("prototype"), "value", prototype) || !prototype->IsObject() || prototype->IsProxy() || !get(runtime, "rendering", rendering)) return true;
    if (!passiveProperty(context()->Global(), key("Math"), "value", math) || !passiveProperty(math, key("pow"), "value", power) || !functionSource(power, "functionpow(){[nativecode]}", false, "src/cocos-js/cc.js", true)) return true;
    for (const auto& entry : {std::pair<const char*, Value>{"vector", vector}, {"fourth", fourth}, {"power", power}})
        if (!runtime->CreateDataProperty(context(), key(entry.first), entry.second).FromMaybe(false)) return false;
    struct VectorMethod {
        const char* name;
        Method kind;
        int length;
        const char* source;
    };
    const VectorMethod methods[]{
        {"clone", SDK_VECTOR_CLONE, 0, R"JS(clone(){returnnewVec3(this.x,this.y,this.z);})JS"},
        {"toString", SDK_VECTOR_STRING, 0, R"JS(toString(){return`(${this.x},${this.y},${this.z})`;})JS"},
        {"multiplyScalar", SDK_VECTOR_SCALE, 1, R"JS(multiplyScalar(scalar){if(typeofscalar==='object'){warnID(16357);}this.x*=scalar;this.y*=scalar;this.z*=scalar;returnthis;})JS"},
        {"add", SDK_VECTOR_ADD, 1, R"JS(add(other){this.x+=other.x;this.y+=other.y;this.z+=other.z;returnthis;})JS"},
        {"subtract", SDK_VECTOR_SUBTRACT, 1, R"JS(subtract(other){this.x-=other.x;this.y-=other.y;this.z-=other.z;returnthis;})JS"},
    };
    for (const auto& entry : methods) {
        Value descriptor, original;
        if (!prototype.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key(entry.name)).ToLocal(&descriptor)) return false;
        if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "value", original) || !geometryMethod(original, entry.source)) continue;
        if (!tagAssetMethod(original, entry.kind, {runtime, original})) return false;
        if (entry.kind == SDK_VECTOR_STRING) {
            const auto snapshot = v8::Object::New(isolate());
            if (!snapshot->CreateDataProperty(context(), key(entry.name), descriptor).FromMaybe(false) || !installMember(prototype.As<v8::Object>(), snapshot, entry.name, entry.kind, entry.length, false, NO_SETTER, {runtime, original}, true, true)) return false;
        }
    }
    constexpr const char* PACK = R"JS(functionpackRGBE(rgb){constmaxComp=Math.max(Math.max(rgb.x,rgb.y),rgb.z);lete=128.0;if(maxComp>0.0001){e=Math.log(maxComp)/Math.log(1.1);e=Math.ceil(e);e=clamp(e+128.0,0.0,255.0);}constsc=1.0/1.1**(e-128.0);constencode=clampVec3(rgb.multiplyScalar(sc),newVec3(0.0,0.0,0.0),newVec3(1.0,1.0,1.0));encode.multiplyScalar(255.0);constencode_rounded=floorVec3(encode).add(stepVec3(encode.subtract(floorVec3(encode)),newVec3(0.5,0.5,0.5)));returnnewVec4(encode_rounded.x/255.0,encode_rounded.y/255.0,encode_rounded.z/255.0,e/255.0);})JS";
    if (passiveProperty(rendering, key("packRGBE"), "value", method) && geometryMethod(method, PACK) && !tagAssetMethod(method, SDK_RGBE_PACK, {runtime})) return false;
    Value lightInfo;
    if (passiveProperty(rendering, key("LightInfo"), "value", lightInfo) && lightInfo->IsFunction() && !lightInfo->IsProxy() && std::find(geometryScripts.begin(), geometryScripts.end(), lightInfo.As<v8::Function>()->ScriptId()) != geometryScripts.end() && lightInfo.As<v8::Function>()->GetName()->StrictEquals(key("LightInfo"))) {
        if (!runtime->CreateDataProperty(context(), key("lightInfo"), lightInfo).FromMaybe(false)) return false;
    }
    return true;
}
bool installBuiltinBloom(Value builder, Object runtime, int scriptId) {
    // Select the SDK that initializes the module's captured clear color.
    if (geometryScripts.empty()) return true;
    Value pass, bloomType;
    if (!get(runtime, "bloomType", bloomType)) return false;
    if (!bloomType->IsObject() || !passiveProperty(builder, key("_bloomPass"), "value", pass) || !pass->IsObject() || pass->IsProxy()) return true;
    const auto owner = pass.As<v8::Object>()->GetPrototype();
    if (!owner->IsObject() || owner->IsProxy()) return true;
    struct BloomMethod {
        const char* name;
        Method kind;
        int length;
        const char* source;
    };
    const BloomMethod methods[]{
        {"setup", BUILTIN_BLOOM_SETUP, 6, R"JS(setup(ppl,pplConfigs,cameraConfigs,camera,context,prevRenderPass){if(!cameraConfigs.enableBloom){returnprevRenderPass;}--cameraConfigs.remainingPasses;assert(cameraConfigs.remainingPasses>=0);constbloom=cameraConfigs.settings.bloom;constid=camera.window.renderWindowId;switch(bloom.type){caseBloomType.KawaseDualFilter:{constmaterial=bloom.kawaseFilterMaterial;assert(!!material);returnthis._addKawaseDualFilterBloomPasses(ppl,pplConfigs,cameraConfigs,cameraConfigs.settings,material,id,cameraConfigs.width,cameraConfigs.height,context.colorName);}caseBloomType.MipmapFilter:{constmaterial=bloom.mipmapFilterMaterial;assert(!!material);returnthis._addMipmapFilterBloomPasses(ppl,pplConfigs,cameraConfigs,cameraConfigs.settings,material,id,cameraConfigs.width,cameraConfigs.height,context.colorName);}default:returnprevRenderPass;}})JS"},
        {"_addPass", BUILTIN_BLOOM_PASS, 7, R"JS(_addPass(ppl,width,height,layout,colorName,material,passIndex,loadOp=LoadOp.CLEAR,clearColor=sClearColorTransparentBlack,queueHint=rendering.QueueHint.OPAQUE){constpass=ppl.addRenderPass(width,height,layout);pass.addRenderTarget(colorName,loadOp,StoreOp.STORE,clearColor);pass.addQueue(queueHint).addFullscreenQuad(material,passIndex);returnpass;})JS"},
        {"_addKawaseDualFilterBloomPasses", BUILTIN_BLOOM_KAWASE, 9, R"JS(_addKawaseDualFilterBloomPasses(ppl,pplConfigs,cameraConfigs,settings,bloomMaterial,id,width,height,radianceName){constQueueHint=rendering.QueueHint;//BasedonKawaseDualFilterBlur.Savesbandwidthonmobiledevices.//eslint-disable-next-linemax-len//https://community.arm.com/cfs-file/__key/communityserver-blogs-components-weblogfiles/00-00-00-20-66/siggraph2015_2D00_mmg_2D00_marius_2D00_slides.pdf//Size:[prefilter(1/2),downsample(1/4),downsample(1/8),downsample(1/16),...]constiterations=settings.bloom.iterations;constsizeCount=iterations+1;this._bloomWidths.length=sizeCount;this._bloomHeights.length=sizeCount;this._bloomWidths[0]=Math.max(Math.floor(width/2),1);this._bloomHeights[0]=Math.max(Math.floor(height/2),1);for(leti=1;i!==sizeCount;++i){this._bloomWidths[i]=Math.max(Math.floor(this._bloomWidths[i-1]/2),1);this._bloomHeights[i]=Math.max(Math.floor(this._bloomHeights[i-1]/2),1);}//Bloomtexturenamesthis._bloomTexNames.length=sizeCount;for(leti=0;i!==sizeCount;++i){this._bloomTexNames[i]=`BloomTex${id}_${i}`;}//Setupbloomparametersthis._bloomParams.x=pplConfigs.useFloatOutput?1:0;this._bloomParams.y=0;//unusedthis._bloomParams.z=settings.bloom.threshold;this._bloomParams.w=settings.bloom.enableAlphaMask?1:0;//PrefilterpassconstprefilterPass=ppl.addRenderPass(this._bloomWidths[0],this._bloomHeights[0],'cc-bloom-prefilter');prefilterPass.addRenderTarget(this._bloomTexNames[0],LoadOp.CLEAR,StoreOp.STORE,this._clearColorTransparentBlack);prefilterPass.addTexture(radianceName,'inputTexture');prefilterPass.setVec4('bloomParams',this._bloomParams);prefilterPass.addQueue(QueueHint.OPAQUE).addFullscreenQuad(bloomMaterial,0);//Downsamplepassesfor(leti=1;i!==sizeCount;++i){constdownPass=ppl.addRenderPass(this._bloomWidths[i],this._bloomHeights[i],'cc-bloom-downsample');downPass.addRenderTarget(this._bloomTexNames[i],LoadOp.CLEAR,StoreOp.STORE,this._clearColorTransparentBlack);downPass.addTexture(this._bloomTexNames[i-1],'bloomTexture');this._bloomTexSize.x=this._bloomWidths[i-1];this._bloomTexSize.y=this._bloomHeights[i-1];downPass.setVec4('bloomTexSize',this._bloomTexSize);downPass.addQueue(QueueHint.OPAQUE).addFullscreenQuad(bloomMaterial,1);}//Upsamplepassesfor(leti=iterations;i-->0;){constupPass=ppl.addRenderPass(this._bloomWidths[i],this._bloomHeights[i],'cc-bloom-upsample');upPass.addRenderTarget(this._bloomTexNames[i],LoadOp.CLEAR,StoreOp.STORE,this._clearColorTransparentBlack);upPass.addTexture(this._bloomTexNames[i+1],'bloomTexture');this._bloomTexSize.x=this._bloomWidths[i+1];this._bloomTexSize.y=this._bloomHeights[i+1];upPass.setVec4('bloomTexSize',this._bloomTexSize);upPass.addQueue(QueueHint.OPAQUE).addFullscreenQuad(bloomMaterial,2);}//Combinepassthis._bloomParams.w=settings.bloom.intensity;constcombinePass=ppl.addRenderPass(width,height,'cc-bloom-combine');combinePass.addRenderTarget(radianceName,LoadOp.LOAD,StoreOp.STORE);combinePass.addTexture(this._bloomTexNames[0],'bloomTexture');combinePass.setVec4('bloomParams',this._bloomParams);combinePass.addQueue(QueueHint.BLEND).addFullscreenQuad(bloomMaterial,3);if(cameraConfigs.remainingPasses===0){returnaddCopyToScreenPass(ppl,pplConfigs,cameraConfigs,radianceName);}else{returncombinePass;}})JS"},
        {"_addMipmapFilterBloomPasses", BUILTIN_BLOOM_MIPMAP, 9, R"JS(_addMipmapFilterBloomPasses(ppl,pplConfigs,cameraConfigs,settings,bloomMaterial,id,width,height,radianceName){//Setupbloomparametersthis._bloomParams.x=pplConfigs.useFloatOutput?1:0;this._bloomParams.x=0;//unusedthis._bloomParams.z=settings.bloom.threshold;this._bloomParams.w=settings.bloom.intensity;constprefilterInfo=this._prefilterTexDesc;//PrefilterpassletcurrSamplePass=this._addPass(ppl,prefilterInfo.width,prefilterInfo.height,'cc-bloom-mipmap-prefilter',prefilterInfo.name,bloomMaterial,0);currSamplePass.addTexture(radianceName,'mainTexture');currSamplePass.setVec4('bloomParams',this._bloomParams);constdownSampleInfos=this._bloomDownSampleTexDescs;//Downsamplepassesfor(leti=0;i<downSampleInfos.length;++i){constcurrInfo=downSampleInfos[i];constsamplerSrc=i===0?prefilterInfo:downSampleInfos[i-1];constsamplerSrcName=samplerSrc.name;this._bloomTexSize.x=1/samplerSrc.width;this._bloomTexSize.y=1/samplerSrc.height;currSamplePass=this._addPass(ppl,currInfo.width,currInfo.height,'cc-bloom-mipmap-downsample',currInfo.name,bloomMaterial,1);currSamplePass.addTexture(samplerSrcName,'mainTexture');currSamplePass.setVec4('bloomParams',this._bloomTexSize);}constlastIndex=downSampleInfos.length-1;constupSampleInfos=this._bloomUpSampleTexDescs;//Upsamplepassesfor(leti=0;i<upSampleInfos.length;i++){constcurrInfo=upSampleInfos[i];constsampleSrc=i===0?downSampleInfos[lastIndex]:upSampleInfos[i-1];constsampleSrcName=sampleSrc.name;this._bloomTexSize.x=1/sampleSrc.width;this._bloomTexSize.y=1/sampleSrc.height;currSamplePass=this._addPass(ppl,currInfo.width,currInfo.height,'cc-bloom-mipmap-upsample',currInfo.name,bloomMaterial,2);currSamplePass.addTexture(sampleSrcName,'mainTexture');currSamplePass.addTexture(downSampleInfos[lastIndex-1-i].name,'downsampleTexture');currSamplePass.setVec4('bloomParams',this._bloomTexSize);}//CombinepassconstcombinePass=this._addPass(ppl,width,height,'cc-bloom-mipmap-combine',radianceName,bloomMaterial,3,LoadOp.LOAD);combinePass.addTexture(upSampleInfos[upSampleInfos.length-1].name,'bloomTexture');combinePass.setVec4('bloomParams',this._bloomParams);if(cameraConfigs.remainingPasses===0){returnaddCopyToScreenPass(ppl,pplConfigs,cameraConfigs,radianceName);}else{returncombinePass;}})JS"},
    };
    for (const auto& entry : methods) {
        Value descriptor, original;
        if (!owner.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key(entry.name)).ToLocal(&descriptor)) return false;
        if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "value", original) || !builtinMethod(original, scriptId, entry.source)) continue;
        const auto snapshot = v8::Object::New(isolate());
        if (!snapshot->CreateDataProperty(context(), key(entry.name), descriptor).FromMaybe(false) || !installMember(owner.As<v8::Object>(), snapshot, entry.name, entry.kind, entry.length, false, NO_SETTER, {runtime}, true, true)) return false;
    }
    return true;
}
bool installBuiltinForward(Value builder, Object runtime, int scriptId) {
    Value enabled, value, pass;
    if (!get(js(builtinPipelineRuntime), "forward", enabled)) return false;
    if (!truth(enabled)) return true;
    if (!get(js(builtinPipelineRuntime), "warn", value) || !runtime->CreateDataProperty(context(), key("warn"), value).FromMaybe(false)) return false;
    if (!passiveProperty(builder, key("_forwardPass"), "value", pass) || !pass->IsObject() || pass->IsProxy()) return true;
    const auto prototype = pass.As<v8::Object>()->GetPrototype();
    if (!prototype->IsObject() || prototype->IsProxy()) return true;
    Value geometry, vector, color;
    if (!passiveProperty(js(legacy), key("geometry"), "value", geometry) || !geometry->IsObject() || !passiveProperty(js(legacy), key("Vec3"), "value", vector)) return true;
    for (const auto* name : {"Sphere", "AABB", "intersect"})
        if (!get(geometry, name, value) || !runtime->CreateDataProperty(context(), key(name), value).FromMaybe(false)) return false;
    if (!runtime->CreateDataProperty(context(), key("Vec3"), vector).FromMaybe(false) || !installGeometry(runtime)) return false;
    if (!passiveProperty(pass, key("_clearColor"), "value", color) || !color->IsObject() || color->IsProxy()) return true;
    const auto transparent = v8::Object::New(isolate());
    if (!transparent->SetPrototype(context(), color.As<v8::Object>()->GetPrototype()).FromMaybe(false)) return false;
    for (const auto* channel : {"x", "y", "z", "w"})
        if (!transparent->CreateDataProperty(context(), key(channel), v8::Integer::New(isolate(), 0)).FromMaybe(false)) return false;
    if (!runtime->CreateDataProperty(context(), key("transparent"), transparent).FromMaybe(false)) return false;
    Value csmScene, csmLevel = undefined(), csmGetter;
    if (get(runtime, "renderer", value) && passiveProperty(value, key("scene"), "value", csmScene)) {
        if (!passiveProperty(csmScene, key("CSMLevel"), "value", csmLevel) && passiveProperty(csmScene, key("CSMLevel"), "get", csmGetter) && functionSource(csmGetter, "getCSMLevel(){returnCSMLevel;}", true)) {
            if (!call(csmGetter, csmScene, {}, csmLevel)) return false;
        }
    }
    if (!runtime->CreateDataProperty(context(), key("csmLevel"), csmLevel).FromMaybe(false)) return false;
    struct ForwardMethod {
        const char* name;
        Method kind;
        int length;
        const char* source;
    };
    const ForwardMethod methods[]{
        {"_addCascadedShadowMapPass", BUILTIN_FORWARD_CSM, 5, R"JS(_addCascadedShadowMapPass(ppl,pplConfigs,id,light,camera){constQueueHint=rendering.QueueHint;constSceneFlags=rendering.SceneFlags;//----------------------------------------------------------------//Dynamicstates//----------------------------------------------------------------constshadowSize=ppl.pipelineSceneData.shadows.size;constwidth=shadowSize.x;constheight=shadowSize.y;constviewport=this._viewport;viewport.left=viewport.top=0;viewport.width=width;viewport.height=height;//----------------------------------------------------------------//CSMShadowMap//----------------------------------------------------------------constpass=ppl.addRenderPass(width,height,'default');pass.name='CascadedShadowMap';pass.addRenderTarget(`ShadowMap${id}`,LoadOp.CLEAR,StoreOp.STORE,newColor(1,1,1,1));pass.addDepthStencil(`ShadowDepth${id}`,LoadOp.CLEAR,StoreOp.DISCARD);constcsmLevel=ppl.pipelineSceneData.csmSupported?light.csmLevel:1;//Addshadowmapviewportsfor(letlevel=0;level!==csmLevel;++level){getCsmMainLightViewport(light,width,height,level,this._viewport,pplConfigs.screenSpaceSignY);constqueue=pass.addQueue(QueueHint.NONE,'shadow-caster');if(!pplConfigs.isWebGPU){//TemporaryworkaroundforWebGPUqueue.setViewport(this._viewport);}queue.addScene(camera,SceneFlags.OPAQUE|SceneFlags.MASK|SceneFlags.SHADOW_CASTER).useLightFrustum(light,level);}})JS"},
        {"_buildReflectionProbePass", BUILTIN_FORWARD_REFLECTION, 8, R"JS(_buildReflectionProbePass(pass,cameraConfigs,id,camera,probe,colorName,depthStencilName,mainLight){constQueueHint=rendering.QueueHint;constSceneFlags=rendering.SceneFlags;//setviewportconstcolorStoreOp=cameraConfigs.enableMSAA?StoreOp.DISCARD:StoreOp.STORE;//bindoutputrendertargetif(forwardNeedClearColor(camera)){this._reflectionProbeClearColor.x=camera.clearColor.x;this._reflectionProbeClearColor.y=camera.clearColor.y;this._reflectionProbeClearColor.z=camera.clearColor.z;constclearColor=rendering.packRGBE(this._reflectionProbeClearColor);this._clearColor.x=clearColor.x;this._clearColor.y=clearColor.y;this._clearColor.z=clearColor.z;this._clearColor.w=clearColor.w;pass.addRenderTarget(colorName,LoadOp.CLEAR,colorStoreOp,this._clearColor);}else{pass.addRenderTarget(colorName,LoadOp.LOAD,colorStoreOp);}//binddepthstencilbufferif(camera.clearFlag&ClearFlagBit.DEPTH_STENCIL){pass.addDepthStencil(depthStencilName,LoadOp.CLEAR,StoreOp.DISCARD,camera.clearDepth,camera.clearStencil,camera.clearFlag&ClearFlagBit.DEPTH_STENCIL);}else{pass.addDepthStencil(depthStencilName,LoadOp.LOAD,StoreOp.DISCARD);}//Setshadowmapifenabledif(cameraConfigs.enableMainLightShadowMap){pass.addTexture(`ShadowMap${id}`,'cc_shadowMap');}//TODO(zhouzhenglong):SeparateOPAQUEandMASKqueue//addopaqueandmaskqueueconstlightInfo=newrendering.LightInfo(mainLight||null,0,false,probe);pass.addQueue(QueueHint.NONE,'reflect-map')//CurrentlyweputOPAQUEandMASKintoonequeue,soQueueHintisNONE.addSceneOfCamera(camera,lightInfo,SceneFlags.OPAQUE|SceneFlags.MASK|SceneFlags.REFLECTION_PROBE);})JS"},
        {"_tryAddReflectionProbePasses", BUILTIN_FORWARD_PROBES, 6, R"JS(_tryAddReflectionProbePasses(ppl,cameraConfigs,id,mainLight,scene,sourceCamera){constreflectionProbeManager=cclegacy.internal.reflectionProbeManager;if(!reflectionProbeManager){return;}constResourceResidency=rendering.ResourceResidency;constprobes=reflectionProbeManager.getProbes();constmaxProbeCount=4;letprobeID=0;for(constprobeofprobes){if(!probe.needRender){continue;}constarea=probe.renderArea();constwidth=Math.max(Math.floor(area.x),1);constheight=Math.max(Math.floor(area.y),1);if(probe.probeType===renderer.scene.ProbeType.PLANAR){if(!cameraConfigs.enablePlanarReflectionProbe){continue;}letreflectionCamera=probe.camera;constwindow=probe.realtimePlanarTexture.window;constcolorName=`PlanarProbeRT${probeID}`;constdepthStencilName=`PlanarProbeDS${probeID}`;//ProbeResourceppl.addRenderWindow(colorName,cameraConfigs.radianceFormat,width,height,window);ppl.addDepthStencil(depthStencilName,gfx.Format.DEPTH_STENCIL,width,height,ResourceResidency.MEMORYLESS);//RenderingconstprobePass=ppl.addRenderPass(width,height,'default');probePass.name=`PlanarReflectionProbe${probeID}`;this._buildReflectionProbePass(probePass,cameraConfigs,id,reflectionCamera,probe,colorName,depthStencilName,mainLight);}++probeID;if(probeID===maxProbeCount){break;}}})JS"},
        {"setup", BUILTIN_FORWARD_SETUP, 5, R"JS(setup(ppl,pplConfigs,cameraConfigs,camera,context){//Addglobalconstantsppl.setVec4('g_platform',pplConfigs.platform);constid=camera.window.renderWindowId;constscene=camera.scene;constmainLight=scene.mainLight;--cameraConfigs.remainingPasses;assert(cameraConfigs.remainingPasses>=0);//ForwardLighting(LightCulling)this.forwardLighting.cullLights(scene,camera.frustum);//MainDirectionallightCSMShadowMapif(cameraConfigs.enableMainLightShadowMap){assert(!!mainLight);this._addCascadedShadowMapPass(ppl,pplConfigs,id,mainLight,camera);}//Spotlightshadowmaps(MobileorMSAA)if(cameraConfigs.enableSingleForwardPass){//Currently,onlysupport1spotlightwithshadowmaponmobileplatform.//TODO(zhouzhenglong):Relexthislimitation.this.forwardLighting.addSpotlightShadowPasses(ppl,camera,pplConfigs.mobileMaxSpotLightShadowMaps);}this._tryAddReflectionProbePasses(ppl,cameraConfigs,id,mainLight,camera.scene,camera);if(cameraConfigs.remainingPasses>0||cameraConfigs.enableShadingScale){context.colorName=cameraConfigs.enableShadingScale?`ScaledRadiance0_${id}`:`Radiance0_${id}`;context.depthStencilName=cameraConfigs.enableShadingScale?`ScaledSceneDepth_${id}`:`SceneDepth_${id}`;}else{context.colorName=cameraConfigs.colorName;context.depthStencilName=cameraConfigs.depthStencilName;}constpass=this._addForwardRadiancePasses(ppl,pplConfigs,cameraConfigs,id,camera,cameraConfigs.width,cameraConfigs.height,mainLight,context.colorName,context.depthStencilName,!cameraConfigs.enableMSAA,cameraConfigs.enableStoreSceneDepth?StoreOp.STORE:StoreOp.DISCARD);if(!cameraConfigs.enableStoreSceneDepth){context.depthStencilName='';}if(cameraConfigs.remainingPasses===0&&cameraConfigs.enableShadingScale){returnaddCopyToScreenPass(ppl,pplConfigs,cameraConfigs,context.colorName);}else{returnpass;}})JS"},
        {"_addForwardRadiancePasses", BUILTIN_FORWARD_RADIANCE, 10, R"JS(_addForwardRadiancePasses(ppl,pplConfigs,cameraConfigs,id,camera,width,height,mainLight,colorName,depthStencilName,disableMSAA=false,depthStencilStoreOp=StoreOp.DISCARD){constQueueHint=rendering.QueueHint;constSceneFlags=rendering.SceneFlags;//----------------------------------------------------------------//Dynamicstates//----------------------------------------------------------------//PreparecameraclearcolorconstclearColor=camera.clearColor;//ReduceC++/TSinteropthis._clearColor.x=clearColor.x;this._clearColor.y=clearColor.y;this._clearColor.z=clearColor.z;this._clearColor.w=clearColor.w;//Preparecameraviewportconstviewport=camera.viewport;//ReduceC++/TSinteropthis._viewport.left=Math.round(viewport.x*width);this._viewport.top=Math.round(viewport.y*height);//Herewemustusecamera.viewport.widthinsteadofcamera.viewport.z,which//isundefinedonnativeplatform.Thesameascamera.viewport.height.this._viewport.width=Math.max(Math.round(viewport.width*width),1);this._viewport.height=Math.max(Math.round(viewport.height*height),1);//MSAAconstenableMSAA=!disableMSAA&&cameraConfigs.enableMSAA;assert(!enableMSAA||cameraConfigs.enableSingleForwardPass);//----------------------------------------------------------------//ForwardLighting(MainDirectionalLight)//----------------------------------------------------------------constpass=cameraConfigs.enableSingleForwardPass?this._addForwardSingleRadiancePass(ppl,pplConfigs,cameraConfigs,id,camera,enableMSAA,width,height,mainLight,colorName,depthStencilName,depthStencilStoreOp):this._addForwardMultipleRadiancePasses(ppl,cameraConfigs,id,camera,width,height,mainLight,colorName,depthStencilName,depthStencilStoreOp);//PlanarShadowif(cameraConfigs.enableMainLightPlanarShadowMap){this._addPlanarShadowQueue(camera,mainLight,pass);}//----------------------------------------------------------------//ForwardLighting(Blend)//----------------------------------------------------------------//AddtransparentqueueconstsceneFlags=SceneFlags.BLEND|(camera.geometryRenderer?SceneFlags.GEOMETRY:SceneFlags.NONE);pass.addQueue(QueueHint.BLEND).addScene(camera,sceneFlags,mainLight||undefined);returnpass;})JS"},
        {"_addForwardSingleRadiancePass", BUILTIN_FORWARD_SINGLE, 12, R"JS(_addForwardSingleRadiancePass(ppl,pplConfigs,cameraConfigs,id,camera,enableMSAA,width,height,mainLight,colorName,depthStencilName,depthStencilStoreOp){assert(cameraConfigs.enableSingleForwardPass);//----------------------------------------------------------------//ForwardLighting(MainDirectionalLight)//----------------------------------------------------------------letpass;if(enableMSAA){constmsaaRadianceName=`MsaaRadiance${id}`;constmsaaDepthStencilName=`MsaaDepthStencil${id}`;constsampleCount=cameraConfigs.settings.msaa.sampleCount;constmsPass=ppl.addMultisampleRenderPass(width,height,sampleCount,0,'default');msPass.name='MsaaForwardPass';//MSAAalwaysdiscardsdepthstencilthis._buildForwardMainLightPass(msPass,cameraConfigs,id,camera,msaaRadianceName,msaaDepthStencilName,StoreOp.DISCARD,mainLight);msPass.resolveRenderTarget(msaaRadianceName,colorName);pass=msPass;}else{pass=ppl.addRenderPass(width,height,'default');pass.name='ForwardPass';this._buildForwardMainLightPass(pass,cameraConfigs,id,camera,colorName,depthStencilName,depthStencilStoreOp,mainLight);}assert(pass!==undefined);//ForwardLighting(AdditiveLights)this.forwardLighting.addLightQueues(pass,camera,pplConfigs.mobileMaxSpotLightShadowMaps);returnpass;})JS"},
        {"_addForwardMultipleRadiancePasses", BUILTIN_FORWARD_MULTIPLE, 10, R"JS(_addForwardMultipleRadiancePasses(ppl,cameraConfigs,id,camera,width,height,mainLight,colorName,depthStencilName,depthStencilStoreOp){assert(!cameraConfigs.enableSingleForwardPass);//ForwardLighting(MainDirectionalLight)letpass=ppl.addRenderPass(width,height,'default');pass.name='ForwardPass';constfirstStoreOp=this.forwardLighting.isMultipleLightPassesNeeded()?StoreOp.STORE:depthStencilStoreOp;this._buildForwardMainLightPass(pass,cameraConfigs,id,camera,colorName,depthStencilName,firstStoreOp,mainLight);//ForwardLighting(AdditiveLights)pass=this.forwardLighting.addLightPasses(colorName,depthStencilName,depthStencilStoreOp,id,width,height,camera,this._viewport,ppl,pass);returnpass;})JS"},
        {"_buildForwardMainLightPass", BUILTIN_FORWARD_MAIN, 8, R"JS(_buildForwardMainLightPass(pass,cameraConfigs,id,camera,colorName,depthStencilName,depthStencilStoreOp,mainLight,scene=null){constQueueHint=rendering.QueueHint;constSceneFlags=rendering.SceneFlags;//setviewportpass.setViewport(this._viewport);constcolorStoreOp=cameraConfigs.enableMSAA?StoreOp.DISCARD:StoreOp.STORE;//bindoutputrendertargetif(forwardNeedClearColor(camera)){pass.addRenderTarget(colorName,LoadOp.CLEAR,colorStoreOp,this._clearColor);}else{pass.addRenderTarget(colorName,LoadOp.LOAD,colorStoreOp);}//binddepthstencilbuffer{if(colorName===cameraConfigs.colorName&&depthStencilName!==cameraConfigs.depthStencilName){warn('Defaultframebuffercannotusecustomdepthstencilbuffer');}}if(camera.clearFlag&ClearFlagBit.DEPTH_STENCIL){pass.addDepthStencil(depthStencilName,LoadOp.CLEAR,depthStencilStoreOp,camera.clearDepth,camera.clearStencil,camera.clearFlag&ClearFlagBit.DEPTH_STENCIL);}else{pass.addDepthStencil(depthStencilName,LoadOp.LOAD,depthStencilStoreOp);}//Setshadowmapifenabledif(cameraConfigs.enableMainLightShadowMap){pass.addTexture(`ShadowMap${id}`,'cc_shadowMap');}//TODO(zhouzhenglong):SeparateOPAQUEandMASKqueue//addopaqueandmaskqueuepass.addQueue(QueueHint.NONE)//CurrentlyweputOPAQUEandMASKintoonequeue,soQueueHintisNONE.addScene(camera,SceneFlags.OPAQUE|SceneFlags.MASK,mainLight||undefined,scene?scene:undefined);})JS"},
        {"_addPlanarShadowQueue", BUILTIN_FORWARD_PLANAR, 3, R"JS(_addPlanarShadowQueue(camera,mainLight,pass){constQueueHint=rendering.QueueHint;constSceneFlags=rendering.SceneFlags;pass.addQueue(QueueHint.BLEND,'planar-shadow').addScene(camera,SceneFlags.SHADOW_CASTER|SceneFlags.PLANAR_SHADOW|SceneFlags.BLEND,mainLight||undefined);})JS"},
    };
    for (const auto& entry : methods) {
        if ((entry.kind == BUILTIN_FORWARD_CSM || entry.kind == BUILTIN_FORWARD_REFLECTION) && geometryScripts.empty()) continue;
        if (entry.kind == BUILTIN_FORWARD_CSM && !csmLevel->IsObject()) continue;
        Value descriptor, original;
        if (!prototype.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key(entry.name)).ToLocal(&descriptor)) return false;
        if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "value", original) || !builtinMethod(original, scriptId, entry.source)) continue;
        const auto snapshot = v8::Object::New(isolate());
        if (!snapshot->CreateDataProperty(context(), key(entry.name), descriptor).FromMaybe(false) || !installMember(prototype.As<v8::Object>(), snapshot, entry.name, entry.kind, entry.length, false, NO_SETTER, {runtime}, true, true)) return false;
    }
    Value lighting, scene, getter, lightType;
    if (!get(runtime, "renderer", value) || !passiveProperty(value, key("scene"), "value", scene)) return true;
    if (!passiveProperty(scene, key("LightType"), "value", lightType)) {
        if (!passiveProperty(scene, key("LightType"), "get", getter) || !functionSource(getter, "getLightType(){returnLightType$1;}", true)) return true;
        if (!call(getter, scene, {}, lightType)) return false;
    }
    if (!runtime->CreateDataProperty(context(), key("lightType"), lightType).FromMaybe(false)) return false;
    Value probeType;
    if (passiveProperty(scene, key("ProbeType"), "get", getter) && functionSource(getter, "getProbeType(){returnProbeType;}", true)) {
        if (!call(getter, scene, {}, probeType) || !tagAssetMethod(getter, CONSTANT_GET, {probeType})) return false;
    }
    if (passiveProperty(pass, key("forwardLighting"), "value", lighting) && lighting->IsObject() && !lighting->IsProxy()) {
        const auto owner = lighting.As<v8::Object>()->GetPrototype();
        if (owner->IsObject() && !owner->IsProxy()) {
            const ForwardMethod lightMethods[]{
                {"cullLights", BUILTIN_LIGHT_CULL, 3, R"JS(cullLights(scene,frustum,cameraPos){//TODO(zhouzhenglong):Makelightcullingnativethis.lights.length=0;this.shadowEnabledSpotLights.length=0;//spotlightsfor(constlightofscene.spotLights){if(light.baked){continue;}Sphere.set(this._sphere,light.position.x,light.position.y,light.position.z,light.range);if(intersect.sphereFrustum(this._sphere,frustum)){if(light.shadowEnabled){this.shadowEnabledSpotLights.push(light);}else{this.lights.push(light);}}}//spherelightsfor(constlightofscene.sphereLights){if(light.baked){continue;}Sphere.set(this._sphere,light.position.x,light.position.y,light.position.z,light.range);if(intersect.sphereFrustum(this._sphere,frustum)){this.lights.push(light);}}//pointlightsfor(constlightofscene.pointLights){if(light.baked){continue;}Sphere.set(this._sphere,light.position.x,light.position.y,light.position.z,light.range);if(intersect.sphereFrustum(this._sphere,frustum)){this.lights.push(light);}}//rangeddirlightsfor(constlightofscene.rangedDirLights){AABB.transform(this._boundingBox,this._rangedDirLightBoundingBox,light.node.getWorldMatrix());if(intersect.aabbFrustum(this._boundingBox,frustum)){this.lights.push(light);}}if(cameraPos){this.shadowEnabledSpotLights.sort((lhs,rhs)=>Vec3.squaredDistance(cameraPos,lhs.position)-Vec3.squaredDistance(cameraPos,rhs.position));}})JS"},
                {"isMultipleLightPassesNeeded", BUILTIN_LIGHT_MULTIPLE, 0, R"JS(isMultipleLightPassesNeeded(){returnthis.shadowEnabledSpotLights.length>0;})JS"},
                {"_addLightQueues", BUILTIN_LIGHT_QUEUE_BASE, 2, R"JS(_addLightQueues(camera,pass){for(constlightofthis.lights){constqueue=pass.addQueue(rendering.QueueHint.BLEND,'forward-add');switch(light.type){caseLightType.SPHERE:queue.name='sphere-light';break;caseLightType.SPOT:queue.name='spot-light';break;caseLightType.POINT:queue.name='point-light';break;caseLightType.RANGED_DIRECTIONAL:queue.name='ranged-directional-light';break;default:queue.name='unknown-light';}queue.addScene(camera,rendering.SceneFlags.BLEND,light);}})JS"},
                {"addLightQueues", BUILTIN_LIGHT_QUEUES, 3, R"JS(addLightQueues(pass,camera,maxNumShadowMaps){this._addLightQueues(camera,pass);leti=0;for(constlightofthis.shadowEnabledSpotLights){//Addspot-lightpass//SavelastRenderPasstothe`pass`variable//TODO(zhouzhenglong):FixperqueueaddTexturepass.addTexture(`SpotShadowMap${i}`,'cc_spotShadowMap');constqueue=pass.addQueue(rendering.QueueHint.BLEND,'forward-add');queue.addScene(camera,rendering.SceneFlags.BLEND,light);++i;if(i>=maxNumShadowMaps){break;}}})JS"},
                {"addSpotlightShadowPasses", BUILTIN_LIGHT_SPOT, 3, R"JS(addSpotlightShadowPasses(ppl,camera,maxNumShadowMaps){leti=0;for(constlightofthis.shadowEnabledSpotLights){constshadowMapSize=ppl.pipelineSceneData.shadows.size;constshadowPass=ppl.addRenderPass(shadowMapSize.x,shadowMapSize.y,'default');shadowPass.name=`SpotLightShadowPass${i}`;shadowPass.addRenderTarget(`SpotShadowMap${i}`,LoadOp.CLEAR,StoreOp.STORE,newColor(1,1,1,1));shadowPass.addDepthStencil(`SpotShadowDepth${i}`,LoadOp.CLEAR,StoreOp.DISCARD);shadowPass.addQueue(rendering.QueueHint.NONE,'shadow-caster').addScene(camera,rendering.SceneFlags.OPAQUE|rendering.SceneFlags.MASK|rendering.SceneFlags.SHADOW_CASTER).useLightFrustum(light);++i;if(i>=maxNumShadowMaps){break;}}})JS"},
                {"addLightPasses", BUILTIN_LIGHT_PASSES, 10, R"JS(addLightPasses(colorName,depthStencilName,depthStencilStoreOp,id,//windowidwidth,height,camera,viewport,ppl,pass){this._addLightQueues(camera,pass);letcount=0;constshadowMapSize=ppl.pipelineSceneData.shadows.size;for(constlightofthis.shadowEnabledSpotLights){constshadowPass=ppl.addRenderPass(shadowMapSize.x,shadowMapSize.y,'default');shadowPass.name='SpotlightShadowPass';//ReusecsmshadowmapshadowPass.addRenderTarget(`ShadowMap${id}`,LoadOp.CLEAR,StoreOp.STORE,newColor(1,1,1,1));shadowPass.addDepthStencil(`ShadowDepth${id}`,LoadOp.CLEAR,StoreOp.DISCARD);shadowPass.addQueue(rendering.QueueHint.NONE,'shadow-caster').addScene(camera,rendering.SceneFlags.OPAQUE|rendering.SceneFlags.MASK|rendering.SceneFlags.SHADOW_CASTER).useLightFrustum(light);//Addspot-lightpass//SavelastRenderPasstothe`pass`variable++count;conststoreOp=count===this.shadowEnabledSpotLights.length?depthStencilStoreOp:StoreOp.STORE;pass=ppl.addRenderPass(width,height,'default');pass.name='SpotlightWithShadowMap';pass.setViewport(viewport);pass.addRenderTarget(colorName,LoadOp.LOAD);pass.addDepthStencil(depthStencilName,LoadOp.LOAD,storeOp);pass.addTexture(`ShadowMap${id}`,'cc_spotShadowMap');constqueue=pass.addQueue(rendering.QueueHint.BLEND,'forward-add');queue.addScene(camera,rendering.SceneFlags.BLEND,light);}returnpass;})JS"},
            };
            for (const auto& entry : lightMethods) {
                Value descriptor, original;
                if (!owner.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key(entry.name)).ToLocal(&descriptor)) return false;
                if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "value", original) || !builtinMethod(original, scriptId, entry.source)) continue;
                const auto snapshot = v8::Object::New(isolate());
                if (!snapshot->CreateDataProperty(context(), key(entry.name), descriptor).FromMaybe(false) || !installMember(owner.As<v8::Object>(), snapshot, entry.name, entry.kind, entry.length, false, NO_SETTER, {runtime}, true, true)) return false;
            }
        }
    }
    Value internal, manager;
    if (passiveProperty(js(legacy), key("internal"), "value", internal) && passiveProperty(internal, key("reflectionProbeManager"), "value", manager) && manager->IsObject() && !manager->IsProxy()) {
        const auto owner = manager.As<v8::Object>()->GetPrototype();
        Value descriptor, original;
        if (owner->IsObject() && !owner->IsProxy() && owner.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("getProbes")).ToLocal(&descriptor) && descriptor->IsObject() && own(descriptor.As<v8::Object>(), "value", original) && functionSource(original, "getProbes(){returnthis._probes;}", true)) {
            const auto snapshot = v8::Object::New(isolate());
            if (!snapshot->CreateDataProperty(context(), key("getProbes"), descriptor).FromMaybe(false) || !installMember(owner.As<v8::Object>(), snapshot, "getProbes", BUILTIN_PROBES_GET, 0, false, NO_SETTER, {runtime}, true, true)) return false;
        }
    }
    struct PostMethod {
        const char* field;
        int operation;
        const char* source;
    };
    const PostMethod postMethods[]{
        {"_toneMappingPass", 0, R"JS(setup(ppl,pplConfigs,cameraConfigs,camera,context,prevRenderPass){if(!cameraConfigs.enableToneMapping){returnprevRenderPass;}--cameraConfigs.remainingPasses;assert(cameraConfigs.remainingPasses>=0);if(cameraConfigs.remainingPasses===0){returnthis._addCopyAndTonemapPass(ppl,pplConfigs,cameraConfigs,cameraConfigs.width,cameraConfigs.height,context.colorName,cameraConfigs.colorName);}else{constid=cameraConfigs.renderWindowId;constldrColorPrefix=cameraConfigs.enableShadingScale?`ScaledLdrColor`:`LdrColor`;constldrColorName=getPingPongRenderTarget(context.colorName,ldrColorPrefix,id);constradianceName=context.colorName;context.colorName=ldrColorName;returnthis._addCopyAndTonemapPass(ppl,pplConfigs,cameraConfigs,cameraConfigs.width,cameraConfigs.height,radianceName,ldrColorName);}})JS"},
        {"_fxaaPass", 1, R"JS(setup(ppl,pplConfigs,cameraConfigs,camera,context,prevRenderPass){if(!cameraConfigs.enableFXAA){returnprevRenderPass;}--cameraConfigs.remainingPasses;assert(cameraConfigs.remainingPasses>=0);constid=cameraConfigs.renderWindowId;constldrColorPrefix=cameraConfigs.enableShadingScale?`ScaledLdrColor`:`LdrColor`;constldrColorName=getPingPongRenderTarget(context.colorName,ldrColorPrefix,id);assert(!!cameraConfigs.settings.fxaa.material);if(cameraConfigs.remainingPasses===0){if(cameraConfigs.enableShadingScale){this._addFxaaPass(ppl,pplConfigs,cameraConfigs.settings.fxaa.material,cameraConfigs.width,cameraConfigs.height,context.colorName,ldrColorName);returnaddCopyToScreenPass(ppl,pplConfigs,cameraConfigs,ldrColorName);}else{assert(cameraConfigs.width===cameraConfigs.nativeWidth);assert(cameraConfigs.height===cameraConfigs.nativeHeight);returnthis._addFxaaPass(ppl,pplConfigs,cameraConfigs.settings.fxaa.material,cameraConfigs.width,cameraConfigs.height,context.colorName,cameraConfigs.colorName);}}else{constinputColorName=context.colorName;context.colorName=ldrColorName;constlastPass=this._addFxaaPass(ppl,pplConfigs,cameraConfigs.settings.fxaa.material,cameraConfigs.width,cameraConfigs.height,inputColorName,ldrColorName);returnlastPass;}})JS"},
        {"_fsrPass", 2, R"JS(setup(ppl,pplConfigs,cameraConfigs,camera,context,prevRenderPass){if(!cameraConfigs.enableFSR){returnprevRenderPass;}--cameraConfigs.remainingPasses;constinputColorName=context.colorName;constoutputColorName=cameraConfigs.remainingPasses===0?cameraConfigs.colorName:getPingPongRenderTarget(context.colorName,'UiColor',cameraConfigs.renderWindowId);context.colorName=outputColorName;assert(!!cameraConfigs.settings.fsr.material);returnthis._addFsrPass(ppl,pplConfigs,cameraConfigs,cameraConfigs.settings,cameraConfigs.settings.fsr.material,cameraConfigs.renderWindowId,cameraConfigs.width,cameraConfigs.height,inputColorName,cameraConfigs.nativeWidth,cameraConfigs.nativeHeight,outputColorName);})JS"},
    };
    for (const auto& entry : postMethods) {
        Value instance, descriptor, original;
        if (!passiveProperty(builder, key(entry.field), "value", instance) || !instance->IsObject() || instance->IsProxy()) continue;
        const auto owner = instance.As<v8::Object>()->GetPrototype();
        if (!owner->IsObject() || owner->IsProxy()) continue;
        if (!owner.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("setup")).ToLocal(&descriptor)) return false;
        if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "value", original) || !builtinMethod(original, scriptId, entry.source)) continue;
        const auto snapshot = v8::Object::New(isolate());
        if (!snapshot->CreateDataProperty(context(), key("setup"), descriptor).FromMaybe(false) || !installMember(owner.As<v8::Object>(), snapshot, "setup", BUILTIN_POST_SETUP, 6, false, NO_SETTER, {runtime, v8::Integer::New(isolate(), entry.operation)}, true, true)) return false;
    }
    return installBuiltinPostDraw(builder, runtime, scriptId) && installBuiltinBloom(builder, runtime, scriptId) && installReflectionMath(runtime);
}
bool installBuiltinRender(Value builder, Object prototype, Object runtime, int scriptId) {
    Value enabled, rendering, value;
    if (!get(js(builtinPipelineRuntime), "render", enabled)) return false;
    if (!truth(enabled)) return true;
    if (!get(runtime, "rendering", rendering)) return false;
    for (const auto& entry : {std::pair<const char*, const char*>{"QueueHint", "queue"}, {"SceneFlags", "sceneFlags"}})
        if (!get(rendering, entry.first, value) || !runtime->CreateDataProperty(context(), key(entry.second), value).FromMaybe(false)) return false;
    struct RenderMethod {
        const char* name;
        Method kind;
        int length;
        const char* source;
    };
    const RenderMethod methods[]{
        {"_buildSimplePipeline", BUILTIN_RENDER_SIMPLE, 2, R"JS(_buildSimplePipeline(ppl,camera){constwidth=Math.max(Math.floor(camera.window.width),1);constheight=Math.max(Math.floor(camera.window.height),1);constcolorName=this._cameraConfigs.colorName;constdepthStencilName=this._cameraConfigs.depthStencilName;constviewport=camera.viewport;//ReduceC++/TSinteropthis._viewport.left=Math.round(viewport.x*width);this._viewport.top=Math.round(viewport.y*height);//Herewemustusecamera.viewport.widthinsteadofcamera.viewport.z,which//isundefinedonnativeplatform.Thesameascamera.viewport.height.this._viewport.width=Math.max(Math.round(viewport.width*width),1);this._viewport.height=Math.max(Math.round(viewport.height*height),1);constclearColor=camera.clearColor;//ReduceC++/TSinteropthis._clearColor.x=clearColor.x;this._clearColor.y=clearColor.y;this._clearColor.z=clearColor.z;this._clearColor.w=clearColor.w;constpass=ppl.addRenderPass(width,height,'default');//bindoutputrendertargetif(forwardNeedClearColor(camera)){pass.addRenderTarget(colorName,LoadOp.CLEAR,StoreOp.STORE,this._clearColor);}else{pass.addRenderTarget(colorName,LoadOp.LOAD,StoreOp.STORE);}//binddepthstencilbufferif(camera.clearFlag&ClearFlagBit.DEPTH_STENCIL){pass.addDepthStencil(depthStencilName,LoadOp.CLEAR,StoreOp.DISCARD,camera.clearDepth,camera.clearStencil,camera.clearFlag&ClearFlagBit.DEPTH_STENCIL);}else{pass.addDepthStencil(depthStencilName,LoadOp.LOAD,StoreOp.DISCARD);}pass.setViewport(this._viewport);//TheopaquequeueisusedforReflectionprobepreviewpass.addQueue(QueueHint.OPAQUE).addScene(camera,SceneFlags.OPAQUE);//TheblendqueueisusedforUIandGizmosletflags=SceneFlags.BLEND|SceneFlags.UI;if(this._cameraConfigs.enableProfiler){flags|=SceneFlags.PROFILER;pass.showStatistics=true;}pass.addQueue(QueueHint.BLEND).addScene(camera,flags);})JS"},
        {"_buildForwardPipeline", BUILTIN_RENDER_FORWARD, 4, R"JS(_buildForwardPipeline(ppl,camera,scene,passBuilders){sortPipelinePassBuildersByRenderOrder(passBuilders);constcontext={colorName:'',depthStencilName:''};letlastPass=undefined;for(constbuilderofpassBuilders){if(builder.setup){lastPass=builder.setup(ppl,this._configs,this._cameraConfigs,camera,context,lastPass);}}assert(this._cameraConfigs.remainingPasses===0);})JS"},
    };
    const auto descriptors = v8::Object::New(isolate());
    for (const auto& entry : methods) {
        Value descriptor, method;
        if (!prototype->GetOwnPropertyDescriptor(context(), key(entry.name)).ToLocal(&descriptor)) return false;
        if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "value", method) || !builtinMethod(method, scriptId, entry.source)) return true;
        if (!descriptors->CreateDataProperty(context(), key(entry.name), descriptor).FromMaybe(false)) return false;
    }
    for (const auto& entry : methods)
        if (!installMember(prototype, descriptors, entry.name, entry.kind, entry.length, false, NO_SETTER, {runtime}, true, true)) return false;
    Value ui, descriptor, method;
    if (!passiveProperty(builder, key("_uiPass"), "value", ui) || !ui->IsObject() || ui->IsProxy()) return true;
    const auto owner = ui.As<v8::Object>()->GetPrototype();
    if (!owner->IsObject() || owner->IsProxy() || !owner.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("setup")).ToLocal(&descriptor)) return true;
    constexpr const char* UI = R"JS(setup(ppl,pplConfigs,cameraConfigs,camera,context,prevRenderPass){assert(!!prevRenderPass);letflags=rendering.SceneFlags.UI;if(cameraConfigs.enableProfiler){flags|=rendering.SceneFlags.PROFILER;prevRenderPass.showStatistics=true;}prevRenderPass.addQueue(rendering.QueueHint.BLEND,'default','default').addScene(camera,flags);returnprevRenderPass;})JS";
    if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "value", method) || !builtinMethod(method, scriptId, UI)) return true;
    const auto snapshot = v8::Object::New(isolate());
    return snapshot->CreateDataProperty(context(), key("setup"), descriptor).FromMaybe(false) && installMember(owner.As<v8::Object>(), snapshot, "setup", BUILTIN_RENDER_UI, 6, false, NO_SETTER, {runtime}, true, true);
}
bool installBuiltinCamera(Value builder, Object prototype, Object runtime, int scriptId) {
    Value enabled, value, configs, settings;
    if (!get(js(builtinPipelineRuntime), "camera", enabled)) return false;
    if (!truth(enabled)) return true;
    if (!passiveProperty(builder, key("_cameraConfigs"), "value", configs) || !passiveProperty(configs, key("settings"), "value", settings)) return true;
    const auto descriptors = v8::Object::New(isolate());
    struct CameraMethod {
        const char* name;
        Method kind;
        int length;
        const char* source;
    };
    const CameraMethod cameraMethods[]{
        {"_setupPipelinePreview", BUILTIN_CAMERA_PREVIEW, 2, R"JS(_setupPipelinePreview(camera,cameraConfigs){constisEditorView=camera.cameraUsage===CameraUsage.SCENE_VIEW||camera.cameraUsage===CameraUsage.PREVIEW;if(isEditorView){consteditorSettings=rendering.getEditorPipelineSettings();if(editorSettings){cameraConfigs.settings=editorSettings;}else{cameraConfigs.settings=defaultSettings;}}else{if(camera.pipelineSettings){cameraConfigs.settings=camera.pipelineSettings;}else{cameraConfigs.settings=defaultSettings;}}})JS"},
        {"_preparePipelinePasses", BUILTIN_CAMERA_PASSES, 1, R"JS(_preparePipelinePasses(cameraConfigs){constpassBuilders=this._passBuilders;passBuilders.length=0;constsettings=cameraConfigs.settings;if(settings._passes){for(constpassofsettings._passes){passBuilders.push(pass);}assert(passBuilders.length===settings._passes.length);}passBuilders.push(this._forwardPass);if(settings.bloom.enabled){passBuilders.push(this._bloomPass);}passBuilders.push(this._toneMappingPass);if(settings.fxaa.enabled){passBuilders.push(this._fxaaPass);}if(settings.fsr.enabled){passBuilders.push(this._fsrPass);}passBuilders.push(this._uiPass);})JS"},
        {"_setupBuiltinCameraConfigs", BUILTIN_CAMERA_CONFIG, 4, R"JS(_setupBuiltinCameraConfigs(ppl,camera,pipelineConfigs,cameraConfigs){constwindow=camera.window;constisMainGameWindow=camera.cameraUsage===CameraUsage.GAME&&!!window.swapchain;constisGameView=isMainGameWindow||camera.cameraUsage===CameraUsage.GAME_VIEW;//WindowcameraConfigs.isMainGameWindow=isMainGameWindow;cameraConfigs.renderWindowId=window.renderWindowId;//CameracameraConfigs.colorName=window.colorName;cameraConfigs.depthStencilName=window.depthStencilName;//PipelinecameraConfigs.enableFullPipeline=(camera.visibility&Layers.Enum.DEFAULT)!==0;cameraConfigs.enableProfiler=ppl.profiler&&isGameView;cameraConfigs.remainingPasses=0;//ShadingscalecameraConfigs.shadingScale=cameraConfigs.settings.shadingScale;cameraConfigs.enableShadingScale=cameraConfigs.settings.enableShadingScale&&cameraConfigs.shadingScale!==1.0;cameraConfigs.nativeWidth=Math.max(Math.floor(window.width),1);cameraConfigs.nativeHeight=Math.max(Math.floor(window.height),1);cameraConfigs.width=cameraConfigs.enableShadingScale?Math.max(Math.floor(cameraConfigs.nativeWidth*cameraConfigs.shadingScale),1):cameraConfigs.nativeWidth;cameraConfigs.height=cameraConfigs.enableShadingScale?Math.max(Math.floor(cameraConfigs.nativeHeight*cameraConfigs.shadingScale),1):cameraConfigs.nativeHeight;//RadiancecameraConfigs.enableHDR=cameraConfigs.enableFullPipeline&&pipelineConfigs.useFloatOutput;cameraConfigs.radianceFormat=cameraConfigs.enableHDR?gfx.Format.RGBA16F:gfx.Format.RGBA8;//ToneMappingcameraConfigs.copyAndTonemapMaterial=this._copyAndTonemapMaterial;//DepthcameraConfigs.enableStoreSceneDepth=false;})JS"},
        {"_setupCameraConfigs", BUILTIN_CAMERA_SETUP, 4, R"JS(_setupCameraConfigs(ppl,camera,pipelineConfigs,cameraConfigs){this._setupPipelinePreview(camera,cameraConfigs);this._preparePipelinePasses(cameraConfigs);sortPipelinePassBuildersByConfigOrder(this._passBuilders);this._setupBuiltinCameraConfigs(ppl,camera,pipelineConfigs,cameraConfigs);for(constbuilderofthis._passBuilders){if(builder.configCamera){builder.configCamera(camera,pipelineConfigs,cameraConfigs);}}})JS"},
        {"windowResize", BUILTIN_CAMERA_RESIZE, 5, R"JS(windowResize(ppl,window,camera,nativeWidth,nativeHeight){setupPipelineConfigs(ppl,this._configs);this._setupCameraConfigs(ppl,camera,this._configs,this._cameraConfigs);//RenderWindow(UI)constid=window.renderWindowId;ppl.addRenderWindow(this._cameraConfigs.colorName,Format.RGBA8,nativeWidth,nativeHeight,window,this._cameraConfigs.depthStencilName);constwidth=this._cameraConfigs.width;constheight=this._cameraConfigs.height;if(this._cameraConfigs.enableShadingScale){ppl.addDepthStencil(`ScaledSceneDepth_${id}`,Format.DEPTH_STENCIL,width,height);ppl.addRenderTarget(`ScaledRadiance0_${id}`,this._cameraConfigs.radianceFormat,width,height);ppl.addRenderTarget(`ScaledRadiance1_${id}`,this._cameraConfigs.radianceFormat,width,height);ppl.addRenderTarget(`ScaledLdrColor0_${id}`,Format.RGBA8,width,height);ppl.addRenderTarget(`ScaledLdrColor1_${id}`,Format.RGBA8,width,height);}else{ppl.addDepthStencil(`SceneDepth_${id}`,Format.DEPTH_STENCIL,width,height);ppl.addRenderTarget(`Radiance0_${id}`,this._cameraConfigs.radianceFormat,width,height);ppl.addRenderTarget(`Radiance1_${id}`,this._cameraConfigs.radianceFormat,width,height);ppl.addRenderTarget(`LdrColor0_${id}`,Format.RGBA8,width,height);ppl.addRenderTarget(`LdrColor1_${id}`,Format.RGBA8,width,height);}ppl.addRenderTarget(`UiColor0_${id}`,Format.RGBA8,nativeWidth,nativeHeight);ppl.addRenderTarget(`UiColor1_${id}`,Format.RGBA8,nativeWidth,nativeHeight);for(constbuilderofthis._passBuilders){if(builder.windowResize){builder.windowResize(ppl,this._configs,this._cameraConfigs,window,camera,nativeWidth,nativeHeight);}}})JS"},
    };
    for (const auto& entry : cameraMethods) {
        Value descriptor, method;
        if (!prototype->GetOwnPropertyDescriptor(context(), key(entry.name)).ToLocal(&descriptor)) return false;
        if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "value", method) || !builtinMethod(method, scriptId, entry.source)) return true;
        if (!descriptors->CreateDataProperty(context(), key(entry.name), descriptor).FromMaybe(false)) return false;
    }
    if (!runtime->CreateDataProperty(context(), key("defaultSettings"), settings).FromMaybe(false)) return false;
    for (const auto* name : {"rendering", "macro"}) {
        if (!passiveProperty(js(legacy), key(name), "value", value)) return true;
        if (!runtime->CreateDataProperty(context(), key(name), value).FromMaybe(false)) return false;
    }
    if (!get(js(builtinPipelineRuntime), "assert", value) || !runtime->CreateDataProperty(context(), key("assert"), value).FromMaybe(false)) return false;
    Value scene, usage;
    if (!get(runtime, "renderer", value) || !passiveProperty(value, key("scene"), "value", scene)) return true;
    if (!passiveProperty(scene, key("CameraUsage"), "value", usage)) {
        Value getter;
        if (!passiveProperty(scene, key("CameraUsage"), "get", getter) || !functionSource(getter, "getCameraUsage(){returnCameraUsage;}", true)) return true;
        if (!call(getter, scene, {}, usage)) return false;
    }
    if (!runtime->CreateDataProperty(context(), key("usage"), usage).FromMaybe(false)) return false;
    Value bloomType;
    if (!builtinBloomType(bloomType) || !runtime->CreateDataProperty(context(), key("bloomType"), bloomType).FromMaybe(false)) return false;
    for (const auto& entry : cameraMethods)
        if (!installMember(prototype, descriptors, entry.name, entry.kind, entry.length, false, NO_SETTER, {runtime}, true, true)) return false;
    struct PassMethod {
        const char* field;
        const char* name;
        Method kind;
        int length;
        int operation;
        const char* source;
    };
    const PassMethod passMethods[]{
        {"_forwardPass", "getConfigOrder", BUILTIN_PASS_ORDER, 0, -1, R"JS(getConfigOrder(){returnBuiltinForwardPassBuilder.ConfigOrder;})JS"},
        {"_forwardPass", "getRenderOrder", BUILTIN_PASS_ORDER, 0, -2, R"JS(getRenderOrder(){returnBuiltinForwardPassBuilder.RenderOrder;})JS"},
        {"_forwardPass", "configCamera", BUILTIN_PASS_CONFIG, 3, 0, R"JS(configCamera(camera,pipelineConfigs,cameraConfigs){//ShadowcameraConfigs.enableMainLightShadowMap=pipelineConfigs.shadowEnabled&&!pipelineConfigs.usePlanarShadow&&!!camera.scene&&!!camera.scene.mainLight&&camera.scene.mainLight.shadowEnabled;cameraConfigs.enableMainLightPlanarShadowMap=pipelineConfigs.shadowEnabled&&pipelineConfigs.usePlanarShadow&&!!camera.scene&&!!camera.scene.mainLight&&camera.scene.mainLight.shadowEnabled;//ReflectionProbecameraConfigs.enablePlanarReflectionProbe=cameraConfigs.isMainGameWindow||camera.cameraUsage===CameraUsage.SCENE_VIEW||camera.cameraUsage===CameraUsage.GAME_VIEW||camera.cameraUsage===CameraUsage.PREVIEW;//MSAAcameraConfigs.enableMSAA=cameraConfigs.settings.msaa.enabled&&(!pipelineConfigs.isWebGL2||cameraConfigs.remainingPasses>0||!macro.ENABLE_WEBGL_ANTIALIAS&&macro.ENABLE_TRANSPARENT_CANVAS)&&!cameraConfigs.enableStoreSceneDepth//CannotstoreMSdepth,resolvedepthisalsonotcross-platform&&!pipelineConfigs.isWebGL1;//Forwardrendering(DependonMSAAandTBR)cameraConfigs.enableSingleForwardPass=pipelineConfigs.isMobile||cameraConfigs.enableMSAA;++cameraConfigs.remainingPasses;})JS"},
        {"_bloomPass", "getConfigOrder", BUILTIN_PASS_ORDER, 0, 0, R"JS(getConfigOrder(){return0;})JS"},
        {"_bloomPass", "getRenderOrder", BUILTIN_PASS_ORDER, 0, 200, R"JS(getRenderOrder(){return200;})JS"},
        {"_toneMappingPass", "getConfigOrder", BUILTIN_PASS_ORDER, 0, 0, R"JS(getConfigOrder(){return0;})JS"},
        {"_toneMappingPass", "getRenderOrder", BUILTIN_PASS_ORDER, 0, 300, R"JS(getRenderOrder(){return300;})JS"},
        {"_toneMappingPass", "configCamera", BUILTIN_PASS_CONFIG, 3, 2, R"JS(configCamera(camera,pplConfigs,cameraConfigs){constsettings=cameraConfigs.settings;cameraConfigs.enableColorGrading=settings.colorGrading.enabled&&!!settings.colorGrading.material&&!!settings.colorGrading.colorGradingMap;cameraConfigs.enableToneMapping=cameraConfigs.enableHDR//FromHalftoRGBA8||cameraConfigs.enableColorGrading;//Colorgradingif(cameraConfigs.enableToneMapping){++cameraConfigs.remainingPasses;}})JS"},
        {"_fxaaPass", "getConfigOrder", BUILTIN_PASS_ORDER, 0, 0, R"JS(getConfigOrder(){return0;})JS"},
        {"_fxaaPass", "getRenderOrder", BUILTIN_PASS_ORDER, 0, 400, R"JS(getRenderOrder(){return400;})JS"},
        {"_fxaaPass", "configCamera", BUILTIN_PASS_CONFIG, 3, 3, R"JS(configCamera(camera,pplConfigs,cameraConfigs){cameraConfigs.enableFXAA=cameraConfigs.settings.fxaa.enabled&&!!cameraConfigs.settings.fxaa.material;if(cameraConfigs.enableFXAA){++cameraConfigs.remainingPasses;}})JS"},
        {"_fsrPass", "getConfigOrder", BUILTIN_PASS_ORDER, 0, 0, R"JS(getConfigOrder(){return0;})JS"},
        {"_fsrPass", "getRenderOrder", BUILTIN_PASS_ORDER, 0, 500, R"JS(getRenderOrder(){return500;})JS"},
        {"_fsrPass", "configCamera", BUILTIN_PASS_CONFIG, 3, 4, R"JS(configCamera(camera,pplConfigs,cameraConfigs){//FSR(DependonShadingscale)cameraConfigs.enableFSR=cameraConfigs.settings.fsr.enabled&&!!cameraConfigs.settings.fsr.material&&cameraConfigs.enableShadingScale&&cameraConfigs.shadingScale<1.0;if(cameraConfigs.enableFSR){++cameraConfigs.remainingPasses;}})JS"},
        {"_uiPass", "getConfigOrder", BUILTIN_PASS_ORDER, 0, 0, R"JS(getConfigOrder(){return0;})JS"},
        {"_uiPass", "getRenderOrder", BUILTIN_PASS_ORDER, 0, 1000, R"JS(getRenderOrder(){return1000;})JS"},
        {"_forwardPass", "windowResize", BUILTIN_PASS_RESIZE, 7, 0, R"JS(windowResize(ppl,pplConfigs,cameraConfigs,window,camera,nativeWidth,nativeHeight){constResourceFlags=rendering.ResourceFlags;constResourceResidency=rendering.ResourceResidency;constid=window.renderWindowId;constsettings=cameraConfigs.settings;constwidth=cameraConfigs.enableShadingScale?Math.max(Math.floor(nativeWidth*cameraConfigs.shadingScale),1):nativeWidth;constheight=cameraConfigs.enableShadingScale?Math.max(Math.floor(nativeHeight*cameraConfigs.shadingScale),1):nativeHeight;//MsaaRadianceif(cameraConfigs.enableMSAA){//Notice:Weneverstoremultisampleresults.//Thesesamplesarealwaysresolvedanddiscardedattheendoftherenderpass.//SotheResourceResidencyshouldbeMEMORYLESS.if(cameraConfigs.enableHDR){ppl.addTexture(`MsaaRadiance${id}`,TextureType.TEX2D,cameraConfigs.radianceFormat,width,height,1,1,1,settings.msaa.sampleCount,ResourceFlags.COLOR_ATTACHMENT,ResourceResidency.MEMORYLESS);}else{ppl.addTexture(`MsaaRadiance${id}`,TextureType.TEX2D,Format.RGBA8,width,height,1,1,1,settings.msaa.sampleCount,ResourceFlags.COLOR_ATTACHMENT,ResourceResidency.MEMORYLESS);}ppl.addTexture(`MsaaDepthStencil${id}`,TextureType.TEX2D,Format.DEPTH_STENCIL,width,height,1,1,1,settings.msaa.sampleCount,ResourceFlags.DEPTH_STENCIL_ATTACHMENT,ResourceResidency.MEMORYLESS);}//MainlightShadowMapppl.addRenderTarget(`ShadowMap${id}`,pplConfigs.shadowMapFormat,pplConfigs.shadowMapSize.x,pplConfigs.shadowMapSize.y);ppl.addDepthStencil(`ShadowDepth${id}`,Format.DEPTH_STENCIL,pplConfigs.shadowMapSize.x,pplConfigs.shadowMapSize.y);//Spot-lightshadowmapsif(cameraConfigs.enableSingleForwardPass){constcount=pplConfigs.mobileMaxSpotLightShadowMaps;for(leti=0;i!==count;++i){ppl.addRenderTarget(`SpotShadowMap${i}`,pplConfigs.shadowMapFormat,pplConfigs.shadowMapSize.x,pplConfigs.shadowMapSize.y);ppl.addDepthStencil(`SpotShadowDepth${i}`,Format.DEPTH_STENCIL,pplConfigs.shadowMapSize.x,pplConfigs.shadowMapSize.y);}}})JS"},
        {"_toneMappingPass", "windowResize", BUILTIN_PASS_RESIZE, 3, 2, R"JS(windowResize(ppl,pplConfigs,cameraConfigs){if(cameraConfigs.enableColorGrading){assert(!!cameraConfigs.settings.colorGrading.material);cameraConfigs.settings.colorGrading.material.setProperty('colorGradingMap',cameraConfigs.settings.colorGrading.colorGradingMap);}})JS"},
        {"_bloomPass", "configCamera", BUILTIN_PASS_CONFIG, 3, 1, R"JS(configCamera(camera,pipelineConfigs,cameraConfigs){const{bloom}=cameraConfigs.settings;consthasValidMaterial=bloom.type===BloomType.KawaseDualFilter&&!!bloom.kawaseFilterMaterial||bloom.type===BloomType.MipmapFilter&&!!bloom.mipmapFilterMaterial;cameraConfigs.enableBloom=bloom.enabled&&hasValidMaterial;if(cameraConfigs.enableBloom){++cameraConfigs.remainingPasses;}})JS"},
        {"_bloomPass", "windowResize", BUILTIN_PASS_RESIZE, 4, 1, R"JS(windowResize(ppl,pplConfigs,cameraConfigs,window){if(!cameraConfigs.enableBloom){return;}const{width,height,settings:{bloom}}=cameraConfigs;constid=window.renderWindowId;constformat=cameraConfigs.radianceFormat;if(bloom.type===BloomType.KawaseDualFilter){letbloomWidth=cameraConfigs.width;letbloomHeight=cameraConfigs.height;for(leti=0;i!==bloom.iterations+1;++i){bloomWidth=Math.max(Math.floor(bloomWidth/2),1);bloomHeight=Math.max(Math.floor(bloomHeight/2),1);ppl.addRenderTarget(`BloomTex${id}_${i}`,format,bloomWidth,bloomHeight);}}elseif(bloom.type===BloomType.MipmapFilter){constiterations=bloom.iterations;for(leti=0;i!==iterations+1;++i){//DownSampleif(i<iterations){constscale=Math.pow(0.5,i+2);this._bloomDownSampleTexDescs[i]=this.createTexture(ppl,`DownSampleColor${id}${i}`,downSize(width,scale),downSize(height,scale),format);}//UpSampleif(i<iterations-1){constscale=Math.pow(0.5,iterations-i-1);this._bloomUpSampleTexDescs[i]=this.createTexture(ppl,`UpSampleColor${id}${i}`,downSize(width,scale),downSize(height,scale),format);}}this._originalColorDesc=this.createTexture(ppl,`OriginalColor${id}`,width,height,format);this._prefilterTexDesc=this.createTexture(ppl,`PrefilterColor${id}`,downSize(width,0.5),downSize(height,0.5),format);}})JS"},
        {"_bloomPass", "createTexture", BUILTIN_BLOOM_TEXTURE, 5, 1, R"JS(createTexture(ppl,name,width,height,format){constdesc={name,width,height};ppl.addRenderTarget(desc.name,format,desc.width,desc.height);returndesc;})JS"},
    };
    for (const auto& entry : passMethods) {
        if (std::string(entry.field) == "_bloomPass" && std::string(entry.name) != "getConfigOrder" && std::string(entry.name) != "getRenderOrder" && !bloomType->IsObject()) continue;
        Value pass, descriptor, method, constructor;
        if (!passiveProperty(builder, key(entry.field), "value", pass) || !pass->IsObject() || pass->IsProxy()) continue;
        const auto owner = pass.As<v8::Object>()->GetPrototype();
        if (!owner->IsObject() || owner->IsProxy()) continue;
        if (!owner.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key(entry.name)).ToLocal(&descriptor)) return false;
        if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "value", method) || !builtinMethod(method, scriptId, entry.source)) continue;
        if (!passiveProperty(owner, key("constructor"), "value", constructor)) continue;
        if (entry.operation < 0 && (!builtinMethod(constructor, scriptId, nullptr) || !constructor.As<v8::Function>()->GetName()->StrictEquals(key("BuiltinForwardPassBuilder")))) continue;
        const auto snapshot = v8::Object::New(isolate());
        if (!snapshot->CreateDataProperty(context(), key(entry.name), descriptor).FromMaybe(false) || !installMember(owner.As<v8::Object>(), snapshot, entry.name, entry.kind, entry.length, false, NO_SETTER, {runtime, v8::Integer::New(isolate(), entry.operation), constructor}, true, true)) return false;
    }
    return installBuiltinRender(builder, prototype, runtime, scriptId) && installBuiltinForward(builder, runtime, scriptId);
}
bool installBuiltinPipeline(Value builder) {
    if (!builder->IsObject() || builder->IsProxy() || !builtinPipelineRuntime.isObject()) return true;
    const auto prototype = builder.As<v8::Object>()->GetPrototype();
    if (!prototype->IsObject() || prototype->IsProxy()) return true;
    const auto descriptors = v8::Object::New(isolate()), runtime = v8::Object::New(isolate());
    int scriptId = -1;
    constexpr const char* SETUP = R"JS(setup(cameras,ppl){//TODO(zhouzhenglong):Makedefaulteffectassetloadingearlierandremove_initMaterialsif(this._initMaterials(ppl)){return;}//Rendercameras//log(`====================OneFrame====================`);for(constcameraofcameras){//Skipinvalidcameraif(!camera.scene||!camera.window){continue;}//Setupcameraconfigsthis._setupCameraConfigs(ppl,camera,this._configs,this._cameraConfigs);//log(`Setupcamera:${camera.node!.name},window:${camera.window.renderWindowId},isFull:${this._cameraConfigs.enableFullPipeline},`//+`size:${camera.window.width}x${camera.window.height}`);this._pipelineEvent.emit(PipelineEventType.RENDER_CAMERA_BEGIN,camera);//Buildpipelineif(this._cameraConfigs.enableFullPipeline){this._buildForwardPipeline(ppl,camera,camera.scene,this._passBuilders);}else{this._buildSimplePipeline(ppl,camera);}this._pipelineEvent.emit(PipelineEventType.RENDER_CAMERA_END,camera);}})JS";
    constexpr const char* INIT = R"JS(_initMaterials(ppl){if(this._initialized){return0;}setupPipelineConfigs(ppl,this._configs);//Whenaddneweffectasset,pleaseadditsuuidtothedependentAssetsincc.config.json.this._copyAndTonemapMaterial._uuid=`builtin-pipeline-tone-mapping-material`;this._copyAndTonemapMaterial.initialize({effectName:'pipeline/post-process/tone-mapping'});if(this._copyAndTonemapMaterial.effectAsset){this._initialized=true;}returnthis._initialized?0:1;})JS";
    for (const auto* name : {"setup", "_initMaterials"}) {
        Value descriptor, method;
        if (!prototype.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key(name)).ToLocal(&descriptor)) return false;
        if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "value", method) || !method->IsFunction() || method->IsProxy()) return true;
        const auto id = method.As<v8::Function>()->ScriptId();
        const auto line = method.As<v8::Function>()->GetScriptLineNumber(), column = method.As<v8::Function>()->GetScriptColumnNumber();
        bool trusted = false;
        for (const auto& range : builtinPipelineScripts)
            if (range.id == id && (line > range.beginLine || (line == range.beginLine && column >= range.beginColumn)) && (line < range.endLine || (line == range.endLine && column < range.endColumn))) trusted = true;
        if (!trusted || (scriptId >= 0 && scriptId != id) || !functionSource(method, std::string(name) == "setup" ? SETUP : INIT)) return true;
        scriptId = id;
        if (!descriptors->CreateDataProperty(context(), key(name), descriptor).FromMaybe(false)) return false;
    }
    Value value;
    for (const auto* name : {"sys", "renderer"}) {
        if (!passiveProperty(js(legacy), key(name), "value", value)) return true;
        if (!runtime->CreateDataProperty(context(), key(name), value).FromMaybe(false)) return false;
    }
    for (const auto* name : {"types", "pipeline", "events"})
        if (!get(js(builtinPipelineRuntime), name, value) || !runtime->CreateDataProperty(context(), key(name), value).FromMaybe(false)) return false;
    if (!installMember(prototype.As<v8::Object>(), descriptors, "setup", BUILTIN_PIPELINE_SETUP, 2, false, NO_SETTER, {runtime}, true, true) || !installMember(prototype.As<v8::Object>(), descriptors, "_initMaterials", BUILTIN_PIPELINE_INIT, 1, false, NO_SETTER, {runtime}, true, true)) return false;
    return installBuiltinCamera(builder, prototype.As<v8::Object>(), runtime, scriptId);
}
bool setupBuiltinPipeline(Value runtime, Value pipeline, Value configs) {
    Value types, formats, features, api, sys, renderer, device, left, right, sample, value, other, method, ignored, shadows, output, supportNamespace;
    if (!get(runtime, "types", types) || !get(types, "format", formats) || !get(types, "features", features) || !get(types, "api", api) || !get(runtime, "sys", sys) || !get(runtime, "renderer", renderer)) return false;
    if (!get(features, "SAMPLED_TEXTURE", left) || !get(features, "LINEAR_FILTER", right) || !bitwise_native_pointer_values(left, right, true, sample) || !get(pipeline, "device", device)) return false;
    if (!get(sys, "isNative", value) || !set(configs, "isWeb", v8::Boolean::New(isolate(), !truth(value)))) return false;
    for (const auto& entry : {std::pair<const char*, const char*>{"isWebGL1", "WEBGL"}, {"isWebGL2", "WEBGL2"}, {"isWebGPU", "WEBGPU"}})
        if (!get(device, "gfxAPI", left) || !get(api, entry.second, right) || !set(configs, entry.first, v8::Boolean::New(isolate(), left->StrictEquals(right)))) return false;
    if (!get(sys, "isMobile", value) || !set(configs, "isMobile", value) || !get(pipeline, "pipelineSceneData", value) || !get(value, "isHDR", value) || !set(configs, "isHDR", value) || !dynamic(pipeline, "getMacroBool", {key("CC_USE_FLOAT_OUTPUT")}, value) || !set(configs, "useFloatOutput", value)) return false;
    if (!get(pipeline, "pipelineSceneData", value) || !get(value, "postSettings", value) || !get(value, "toneMappingType", value) || !set(configs, "toneMappingType", value) || !get(pipeline, "pipelineSceneData", value) || !get(value, "shadows", shadows)) return false;
    if (!get(shadows, "enabled", value) || !set(configs, "shadowEnabled", value) || !get(runtime, "pipeline", supportNamespace) || !get(supportNamespace, "supportsR32FloatTexture", method) || !get(pipeline, "device", value) || !call(method, supportNamespace, {value}, output)) return false;
    if (!get(formats, truth(output) ? "R32F" : "RGBA8", value) || !set(configs, "shadowMapFormat", value) || !get(configs, "shadowMapSize", value) || !get(value, "set", method) || !get(shadows, "size", other) || !call(method, value, {other}, ignored) || !get(shadows, "enabled", value)) return false;
    if (truth(value)) {
        if (!get(shadows, "type", left) || !get(renderer, "scene", right) || !get(right, "ShadowType", right) || !get(right, "Planar", right)) return false;
        value = v8::Boolean::New(isolate(), left->StrictEquals(right));
    }
    if (!set(configs, "usePlanarShadow", value) || !get(pipeline, "device", value) || !get(value, "capabilities", value) || !get(value, "screenSpaceSignY", value) || !set(configs, "screenSpaceSignY", value)) return false;
    if (!get(pipeline, "device", value) || !get(value, "getFormatFeatures", method) || !get(formats, "DEPTH_STENCIL", other) || !call(method, value, {other}, value) || !bitwise_native_pointer_values(value, sample, false, value) || !set(configs, "supportDepthSample", v8::Boolean::New(isolate(), value->StrictEquals(sample)))) return false;
    if (!get(device, "capabilities", value) || !get(value, "screenSpaceSignY", value) || !get(configs, "platform", other) || !get(configs, "isMobile", output) || !set(other, "x", v8::Number::New(isolate(), truth(output) ? 1.0 : 0.0))) return false;
    Value platform;
    int32_t high;
    if (!get(configs, "platform", platform) || !multiply_native_pointer_values(value, v8::Number::New(isolate(), 0.5), value) || !add_native_pointer_values(value, v8::Number::New(isolate(), 0.5), value) || !value->Int32Value(context()).To(&high)) return false;
    if (!get(device, "capabilities", value) || !get(value, "clipSpaceSignY", value) || !multiply_native_pointer_values(value, v8::Number::New(isolate(), 0.5), value) || !add_native_pointer_values(value, v8::Number::New(isolate(), 0.5), value) || !bitwise_native_pointer_values(v8::Integer::New(isolate(), static_cast<int32_t>(static_cast<uint32_t>(high) << 1U)), value, true, value)) return false;
    return set(platform, "w", value);
}
bool templateSuffix(const char* prefix, Value suffix, Value& result) {
    v8::Local<v8::String> text;
    if (!suffix->ToString(context()).ToLocal(&text)) return false;
    result = v8::String::Concat(isolate(), key(prefix), text);
    return true;
}
bool builtinRoundedSize(Value size, Value scale, bool divide, Value& result) {
    Value math, maximum, floorOwner, floor;
    if (!get(context()->Global(), "Math", math) || !get(math, "max", maximum) || !get(context()->Global(), "Math", floorOwner) || !get(floorOwner, "floor", floor)) return false;
    if (!(divide ? divide_native_pointer_values(size, scale, result) : multiply_native_pointer_values(size, scale, result))) return false;
    return call(floor, floorOwner, {result}, result) && call(maximum, math, {result, v8::Integer::New(isolate(), 1)}, result);
}
bool geometryDot(Value a, Value b, Value& result) {
    Value left, right, product;
    bool first = true;
    for (const auto* channel : {"x", "y", "z"}) {
        if (!get(a, channel, left) || !get(b, channel, right) || !multiply_native_pointer_values(left, right, product)) return false;
        if (first) {
            result = product;
            first = false;
        } else if (!add_native_pointer_values(result, product, result))
            return false;
    }
    return true;
}
bool geometryMatrix(Value output, Value input, Value matrix, bool four, Value& result) {
    std::array<Value, 3> coordinates;
    for (size_t i = 0; i < coordinates.size(); ++i)
        if (!get(input, i == 0 ? "x" : i == 1 ? "y"
                                              : "z",
                 coordinates[i])) return false;
    Value reciprocal = v8::Integer::New(isolate(), 1), value, product;
    const auto row = [&](int index, Value& sum) {
        for (size_t i = 0; i < coordinates.size(); ++i) {
            const auto field = std::string("m") + (index + (four ? 4 : 3) * static_cast<int>(i) < 10 ? "0" : "") + std::to_string(index + (four ? 4 : 3) * static_cast<int>(i));
            if (!get(matrix, field.c_str(), value) || !(four ? multiply_native_pointer_values(value, coordinates[i], product) : multiply_native_pointer_values(coordinates[i], value, product))) return false;
            if (i == 0)
                sum = product;
            else if (!add_native_pointer_values(sum, product, sum))
                return false;
        }
        if (four) {
            const auto field = std::string("m") + std::to_string(index + 12);
            if (!get(matrix, field.c_str(), value) || !add_native_pointer_values(sum, value, sum)) return false;
        }
        return true;
    };
    if (four) {
        if (!row(3, reciprocal)) return false;
        if (truth(reciprocal)) {
            if (!divide_native_pointer_values(v8::Integer::New(isolate(), 1), reciprocal, reciprocal)) return false;
        } else
            reciprocal = v8::Integer::New(isolate(), 1);
    }
    for (int i = 0; i < 3; ++i) {
        Value sum;
        if (!row(i, sum) || (four && !multiply_native_pointer_values(sum, reciprocal, sum)) || !set(output, i == 0 ? "x" : i == 1 ? "y"
                                                                                                                                  : "z",
                                                                                                    sum)) return false;
    }
    result = output;
    return true;
}
bool geometryExtent(Value runtime, Value output, Value extent, Value matrix) {
    Value scratch, vector, method, value, ignored;
    if (!get(runtime, "scratch", scratch)) return false;
    const char* const fields[]{"m00", "m01", "m02", "m04", "m05", "m06", "m08", "m09", "m10"};
    for (size_t i = 0; i < 9; ++i) {
        double number;
        if (!get(matrix, fields[i], value) || !value->NumberValue(context()).To(&number) || !set(scratch, (std::string("m0") + std::to_string(i)).c_str(), v8::Number::New(isolate(), std::abs(number)))) return false;
    }
    return get(runtime, "vector", vector) && dynamic(vector, "transformMat3", {output, extent, scratch}, ignored);
}
bool geometryCall(Method kind, Object data, Value receiver, const Arguments& arguments, Value& result) {
    const auto arg = [&](size_t i) -> Value { return i < arguments.size() ? arguments[i] : undefined(); };
    Value runtime, operation, value, other, method, ignored;
    if (!data->Get(context(), 1).ToLocal(&runtime) || !data->Get(context(), 2).ToLocal(&operation)) return false;
    if (kind == GEOMETRY_FIELD_GET || kind == GEOMETRY_FIELD_SET) {
        return kind == GEOMETRY_FIELD_GET ? get(receiver, operation, result) : set(receiver, operation, arg(0));
    }
    if (kind == GEOMETRY_SPHERE_SET) {
        for (size_t i = 0; i < 3; ++i)
            if (!get(arg(0), "center", value) || !set(value, i == 0 ? "x" : i == 1 ? "y"
                                                                                   : "z",
                                                      arg(i + 1))) return false;
        if (!set(arg(0), "radius", arg(4))) return false;
        result = arg(0);
        return true;
    }
    if (kind == GEOMETRY_DOT) return geometryDot(arg(0), arg(1), result);
    if (kind == GEOMETRY_LENGTH) {
        double number;
        if (!geometryDot(receiver, receiver, value) || !value->NumberValue(context()).To(&number)) return false;
        result = v8::Number::New(isolate(), std::sqrt(number));
        return true;
    }
    if (kind == GEOMETRY_DISTANCE) {
        std::array<Value, 3> coordinates;
        for (size_t i = 0; i < coordinates.size(); ++i) {
            const auto* channel = i == 0 ? "x" : i == 1 ? "y"
                                                        : "z";
            if (!get(arg(1), channel, value) || !get(arg(0), channel, other) || !subtract_native_pointer_values(value, other, coordinates[i])) return false;
        }
        for (size_t i = 0; i < coordinates.size(); ++i) {
            if (!multiply_native_pointer_values(coordinates[i], coordinates[i], value)) return false;
            if (i == 0)
                result = value;
            else if (!add_native_pointer_values(result, value, result))
                return false;
        }
        return true;
    }
    if (!operation->IsInt32()) return fail("Invalid geometry operation");
    const int index = operation.As<v8::Int32>()->Value();
    if (kind == GEOMETRY_MATRIX) return geometryMatrix(arg(0), arg(1), arg(2), index == 4, result);
    if (kind == GEOMETRY_AABB) {
        const auto output = index == 0 ? arg(0) : arg(4), input = index == 0 ? arg(1) : receiver, matrix = index == 0 ? arg(2) : arg(0);
        Value vector, target, source;
        if (!get(runtime, "vector", vector) || !get(vector, "transformMat4", method) || !get(output, "center", target) || !get(input, "center", source) || !call(method, vector, {target, source, matrix}, ignored) || !get(output, "halfExtents", target) || !get(input, "halfExtents", source) || !geometryExtent(runtime, target, source, matrix)) return false;
        if (index == 0) result = output;
        return true;
    }
    if (kind == GEOMETRY_PLANE) {
        Value radius, dot, normal, half;
        if (index == 0) {
            if (!get(arg(0), "halfExtents", half) || !get(arg(1), "n", normal)) return false;
            bool first = true;
            for (const auto* channel : {"x", "y", "z"}) {
                double number;
                if (!get(half, channel, value) || !get(normal, channel, other) || !other->NumberValue(context()).To(&number) || !multiply_native_pointer_values(value, v8::Number::New(isolate(), std::abs(number)), value)) return false;
                if (first) {
                    radius = value;
                    first = false;
                } else if (!add_native_pointer_values(radius, value, radius))
                    return false;
            }
            if (!get(runtime, "dot", method) || !get(arg(0), "center", value) || !call(method, undefined(), {normal, value}, dot)) return false;
        } else {
            if (!get(runtime, "dot", method) || !get(arg(1), "n", normal) || !get(arg(0), "center", value) || !call(method, undefined(), {normal, value}, dot) || !get(arg(0), "radius", value) || !get(arg(1), "n", normal) || !dynamic(normal, "length", {}, other) || !multiply_native_pointer_values(value, other, radius)) return false;
        }
        int order;
        bool unordered;
        if (!add_native_pointer_values(dot, radius, value) || !get(arg(1), "d", other) || !compare_native_pointer_values(value, other, order, unordered)) return false;
        if (!unordered && order < 0) {
            result = v8::Integer::New(isolate(), -1);
            return true;
        }
        if (!subtract_native_pointer_values(dot, radius, value) || !get(arg(1), "d", other) || !compare_native_pointer_values(value, other, order, unordered)) return false;
        result = v8::Integer::New(isolate(), !unordered && order > 0 ? 0 : 1);
        return true;
    }
    if (kind == GEOMETRY_FRUSTUM) {
        Value planes, length, plane;
        if (!get(arg(1), "planes", planes)) return false;
        for (double i = 0;; ++i) {
            int order;
            bool unordered;
            if (!get(planes, "length", length) || !compare_native_pointer_values(v8::Number::New(isolate(), i), length, order, unordered)) return false;
            if (unordered || order >= 0) break;
            if (!get(runtime, index == 0 ? "aabbPlane" : "spherePlane", method) || !get(planes, v8::Number::New(isolate(), i), plane) || !call(method, undefined(), {arg(0), plane}, value)) return false;
            if (value->StrictEquals(v8::Integer::New(isolate(), -1))) {
                result = v8::Integer::New(isolate(), 0);
                return true;
            }
        }
        result = v8::Integer::New(isolate(), 1);
        return true;
    }
    return fail("Unknown geometry operation");
}
bool nativeGeometryViewCall(Method kind, Object data, Value receiver, const Arguments& arguments, Value& result) {
    const auto value = arguments.empty() ? undefined() : arguments[0];
    Value cacheKey, realKey, cached;
    if (kind == NATIVE_GEOMETRY_BUFFER) {
        if (!get(receiver, "__data", cached)) return false;
        if (!truth(cached) && (!dynamic(receiver, "underlyingData", {}, cached) || !set(receiver, "__data", cached))) return false;
        return get(receiver, "__data", result);
    }
    if (!data->Get(context(), 1).ToLocal(&cacheKey) || !data->Get(context(), 2).ToLocal(&realKey)) return false;
    if (kind == NATIVE_GEOMETRY_CACHE_SET) return set(receiver, realKey, value);
    if (!get(receiver, cacheKey, cached)) return false;
    if (kind == NATIVE_GEOMETRY_CACHE_GET) {
        if (cached->IsUndefined() && (!get(receiver, realKey, cached) || !set(receiver, cacheKey, cached))) return false;
        return get(receiver, cacheKey, result);
    }
    if (cached->IsUndefined()) {
        Value type, constructor, buffer, offset;
        if (!data->Get(context(), 3).ToLocal(&type) || !get(context()->Global(), type, constructor) || !dynamic(receiver, "_arraybuffer", {}, buffer) || !get(realKey, "fieldOffset", offset) || !construct(constructor, {buffer, offset, v8::Integer::New(isolate(), 1)}, constructor, cached) || !set(receiver, cacheKey, cached)) return false;
    }
    if (!get(receiver, cacheKey, cached)) return false;
    return kind == NATIVE_GEOMETRY_SCALAR_GET ? get(cached, key("0"), result) : set(cached, key("0"), value);
}
bool builtinPostDrawCall(Method kind, Object data, Value receiver, const Arguments& arguments, Value& result) {
    const auto arg = [&](size_t i) -> Value { return i < arguments.size() ? arguments[i] : undefined(); };
    Value runtime, types, load, store, clear, rendering, value, method, ignored, pass, settings;
    if (!data->Get(context(), 1).ToLocal(&runtime) || !get(runtime, "types", types) || !get(types, "load", load) || !get(types, "store", store) || !get(runtime, "rendering", rendering)) return false;
    const auto target = [&](Value selected, Value name) {
        Value loadOp, storeOp;
        return get(selected, "addRenderTarget", method) && get(load, "CLEAR", loadOp) && get(store, "STORE", storeOp) && get(runtime, "transparent", clear) && call(method, selected, {name, loadOp, storeOp, clear}, ignored);
    };
    const auto opaque = [&](Value selected, Value& queue) {
        Value hints;
        return get(selected, "addQueue", method) && get(rendering, "QueueHint", hints) && get(hints, "OPAQUE", value) && call(method, selected, {value}, queue);
    };
    const auto assertValue = [&](Value condition) { return get(runtime, "assert", method) && call(method, undefined(), {condition}, ignored); };
    if (kind == BUILTIN_POST_TONE) {
        if (!get(arg(2), "settings", settings) || !get(arg(2), "enableColorGrading", value)) return false;
        if (truth(value)) {
            Value texture, width, height, size, queue, material;
            if (!get(settings, "colorGrading", value) || !get(value, "material", value) || !assertValue(v8::Boolean::New(isolate(), truth(value))) || !get(settings, "colorGrading", value) || !get(value, "colorGradingMap", value) || !assertValue(v8::Boolean::New(isolate(), truth(value))) || !get(settings, "colorGrading", value) || !get(value, "colorGradingMap", texture)) return false;
            if (!get(receiver, "_colorGradingTexSize", size) || !get(texture, "width", width) || !set(size, "x", width) || !get(receiver, "_colorGradingTexSize", size) || !get(texture, "height", height) || !set(size, "y", height) || !get(texture, "width", width) || !get(texture, "height", height)) return false;
            const bool square = width->StrictEquals(height);
            if (!dynamic(arg(0), "addRenderPass", {arg(3), arg(4), key(square ? "cc-color-grading-8x8" : "cc-color-grading-nx1")}, pass) || !target(pass, arg(6)) || !dynamic(pass, "addTexture", {arg(5), key("sceneColorMap")}, ignored) || !get(pass, "setVec2", method) || !get(receiver, "_colorGradingTexSize", size) || !call(method, pass, {key("lutTextureSize"), size}, ignored) || !get(pass, "setFloat", method) || !get(settings, "colorGrading", value) || !get(value, "contribute", value) || !call(method, pass, {key("contribute"), value}, ignored) || !opaque(pass, queue) || !get(queue, "addFullscreenQuad", method) || !get(settings, "colorGrading", value) || !get(value, "material", material) || !call(method, queue, {material, v8::Integer::New(isolate(), square ? 1 : 0)}, ignored)) return false;
        } else {
            if (!dynamic(arg(0), "addRenderPass", {arg(3), arg(4), key("cc-tone-mapping")}, pass) || !target(pass, arg(6)) || !dynamic(pass, "addTexture", {arg(5), key("inputTexture")}, ignored) || !get(settings, "toneMapping", value) || !get(value, "material", value)) return false;
            const bool custom = truth(value);
            if (!custom && (!get(arg(2), "copyAndTonemapMaterial", value) || !assertValue(v8::Boolean::New(isolate(), truth(value))))) return false;
            Value queue, material;
            if (!opaque(pass, queue) || !get(queue, "addFullscreenQuad", method)) return false;
            if (custom) {
                if (!get(settings, "toneMapping", value) || !get(value, "material", material)) return false;
            } else if (!get(arg(2), "copyAndTonemapMaterial", material))
                return false;
            if (!call(method, queue, {material, v8::Integer::New(isolate(), 0)}, ignored)) return false;
        }
        result = pass;
        return true;
    }
    if (kind == BUILTIN_POST_FXAA) {
        for (int i = 0; i < 4; ++i) {
            Value params, component = arg(i % 2 + 3);
            if (!get(receiver, "_fxaaParams", params)) return false;
            if (i >= 2 && !divide_native_pointer_values(v8::Integer::New(isolate(), 1), component, component)) return false;
            if (!set(params, i == 0 ? "x" : i == 1 ? "y"
                                        : i == 2   ? "z"
                                                   : "w",
                     component)) return false;
        }
        Value params, queue;
        if (!dynamic(arg(0), "addRenderPass", {arg(3), arg(4), key("cc-fxaa")}, pass) || !target(pass, arg(6)) || !dynamic(pass, "addTexture", {arg(5), key("sceneColorMap")}, ignored) || !get(pass, "setVec4", method) || !get(receiver, "_fxaaParams", params) || !call(method, pass, {key("texSize"), params}, ignored) || !opaque(pass, queue) || !dynamic(queue, "addFullscreenQuad", {arg(2), v8::Integer::New(isolate(), 0)}, ignored)) return false;
        result = pass;
        return true;
    }
    if (kind == BUILTIN_POST_FSR) {
        Value params, color, queue;
        for (int i = 0; i < 4; ++i)
            if (!get(receiver, "_fsrTexSize", params) || !set(params, i == 0 ? "x" : i == 1 ? "y"
                                                                                 : i == 2   ? "z"
                                                                                            : "w",
                                                              arg(i < 2 ? i + 6 : i + 7))) return false;
        if (!get(receiver, "_fsrParams", params) || !get(arg(3), "fsr", value) || !get(value, "sharpness", value) || !subtract_native_pointer_values(v8::Integer::New(isolate(), 1), value, value)) return false;
        int order;
        bool unordered;
        const auto minimum = v8::Number::New(isolate(), 0.02), maximum = v8::Number::New(isolate(), 0.98);
        if (!compare_native_pointer_values(value, minimum, order, unordered)) return false;
        if (!unordered && order < 0)
            value = minimum;
        else {
            if (!compare_native_pointer_values(value, maximum, order, unordered)) return false;
            if (!unordered && order > 0) value = maximum;
        }
        if (!set(params, "x", value) || !builtinPingPong(arg(11), key("UiColor"), arg(5), color)) return false;
        for (int i = 0; i < 2; ++i) {
            if (!dynamic(arg(0), "addRenderPass", {arg(9), arg(10), key(i == 0 ? "cc-fsr-easu" : "cc-fsr-rcas")}, pass) || !target(pass, i == 0 ? color : arg(11)) || !dynamic(pass, "addTexture", {i == 0 ? arg(8) : color, key("outputResultMap")}, ignored) || !get(pass, "setVec4", method) || !get(receiver, "_fsrTexSize", value) || !call(method, pass, {key("fsrTexSize"), value}, ignored)) return false;
            if (i == 1 && (!get(pass, "setVec4", method) || !get(receiver, "_fsrParams", value) || !call(method, pass, {key("fsrParams"), value}, ignored))) return false;
            if (!opaque(pass, queue) || !dynamic(queue, "addFullscreenQuad", {arg(4), v8::Integer::New(isolate(), i)}, ignored)) return false;
        }
        result = pass;
        return true;
    }
    return fail("Unknown builtin post draw operation");
}
bool builtinCopyToScreen(Value runtime, Value pipeline, Value configs, Value input, Value& result) {
    Value method, value, ignored, pass, width, height, name, load, store, color, rendering, queue;
    if (!get(runtime, "assert", method) || !get(configs, "copyAndTonemapMaterial", value) || !call(method, undefined(), {v8::Boolean::New(isolate(), truth(value))}, ignored) || !get(pipeline, "addRenderPass", method) || !get(configs, "nativeWidth", width) || !get(configs, "nativeHeight", height) || !call(method, pipeline, {width, height, key("cc-tone-mapping")}, pass) || !get(pass, "addRenderTarget", method) || !get(configs, "colorName", name) || !get(runtime, "types", value) || !get(value, "load", load) || !get(load, "CLEAR", load) || !get(value, "store", store) || !get(store, "STORE", store) || !get(runtime, "transparent", color) || !call(method, pass, {name, load, store, color}, ignored) || !dynamic(pass, "addTexture", {input, key("inputTexture")}, ignored) || !get(pass, "addQueue", method) || !get(runtime, "rendering", rendering) || !get(rendering, "QueueHint", value) || !get(value, "OPAQUE", value) || !call(method, pass, {value}, queue) || !get(queue, "addFullscreenQuad", method) || !get(configs, "copyAndTonemapMaterial", value) || !call(method, queue, {value, v8::Integer::New(isolate(), 1)}, ignored)) return false;
    result = pass;
    return true;
}
bool builtinBloomCall(Method kind, Object data, Value receiver, const Arguments& arguments, Value& result) {
    const auto arg = [&](size_t index) -> Value { return index < arguments.size() ? arguments[index] : undefined(); };
    const auto number = [&](double value) -> Value { return v8::Number::New(isolate(), value); };
    Value runtime, types, load, store, rendering, value, method, ignored;
    if (!data->Get(context(), 1).ToLocal(&runtime) || !get(runtime, "types", types) || !get(types, "load", load) || !get(types, "store", store) || !get(runtime, "rendering", rendering)) return false;
    if (kind == BUILTIN_BLOOM_SETUP) {
        result = arg(5);
        if (!get(arg(2), "enableBloom", value)) return false;
        if (!truth(value)) return true;
        int order;
        bool unordered;
        if (!get(arg(2), "remainingPasses", value) || !decrement_native_pointer_value(value, value) || !set(arg(2), "remainingPasses", value) || !get(runtime, "assert", method) || !get(arg(2), "remainingPasses", value) || !compare_native_pointer_values(value, number(0), order, unordered) || !call(method, undefined(), {v8::Boolean::New(isolate(), !unordered && order >= 0)}, ignored)) return false;
        Value bloom, id, actual, bloomType, expected;
        if (!get(arg(2), "settings", value) || !get(value, "bloom", bloom) || !get(arg(3), "window", value) || !get(value, "renderWindowId", id) || !get(bloom, "type", actual) || !get(runtime, "bloomType", bloomType)) return false;
        for (const auto& entry : {std::pair<const char*, const char*>{"KawaseDualFilter", "kawaseFilterMaterial"}, {"MipmapFilter", "mipmapFilterMaterial"}}) {
            if (!get(bloomType, entry.first, expected)) return false;
            if (!actual->StrictEquals(expected)) continue;
            Value material, settings, width, height, input;
            if (!get(bloom, entry.second, material) || !get(runtime, "assert", method) || !call(method, undefined(), {v8::Boolean::New(isolate(), truth(material))}, ignored) || !get(receiver, entry.first[0] == 'K' ? "_addKawaseDualFilterBloomPasses" : "_addMipmapFilterBloomPasses", method) || !get(arg(2), "settings", settings) || !get(arg(2), "width", width) || !get(arg(2), "height", height) || !get(arg(4), "colorName", input)) return false;
            return call(method, receiver, {arg(0), arg(1), arg(2), settings, material, id, width, height, input}, result);
        }
        return true;
    }
    if (kind == BUILTIN_BLOOM_PASS) {
        Value loadOp = arg(7), clear = arg(8), hint = arg(9), pass, storeOp, queue;
        if (loadOp->IsUndefined() && !get(load, "CLEAR", loadOp)) return false;
        if (clear->IsUndefined() && !get(runtime, "transparent", clear)) return false;
        if (hint->IsUndefined() && (!get(rendering, "QueueHint", value) || !get(value, "OPAQUE", hint))) return false;
        if (!dynamic(arg(0), "addRenderPass", {arg(1), arg(2), arg(3)}, pass) || !get(pass, "addRenderTarget", method) || !get(store, "STORE", storeOp) || !call(method, pass, {arg(4), loadOp, storeOp, clear}, ignored) || !dynamic(pass, "addQueue", {hint}, queue) || !dynamic(queue, "addFullscreenQuad", {arg(5), arg(6)}, ignored)) return false;
        result = pass;
        return true;
    }
    Value hints;
    if (kind == BUILTIN_BLOOM_KAWASE && !get(rendering, "QueueHint", hints)) return false;
    const auto indexed = [&](const char* field, Value index, Value& output) {
        Value array;
        return get(receiver, field, array) && get(array, index, output);
    };
    const auto parameter = [&](const char* field, const char* component, const auto& read) {
        Value destination, selected;
        return get(receiver, field, destination) && read(selected) && set(destination, component, selected);
    };
    const auto setting = [&](const char* name, Value& output) {
        Value bloom;
        return get(arg(3), "bloom", bloom) && get(bloom, name, output);
    };
    const auto finish = [&](Value pass) {
        if (!get(arg(2), "remainingPasses", value)) return false;
        result = pass;
        return !value->StrictEquals(number(0)) || builtinCopyToScreen(runtime, arg(0), arg(2), arg(8), result);
    };
    if (kind == BUILTIN_BLOOM_KAWASE) {
        Value iterations, count, array;
        if (!setting("iterations", iterations) || !add_native_pointer_values(iterations, number(1), count) || !get(receiver, "_bloomWidths", array) || !set(array, "length", count) || !get(receiver, "_bloomHeights", array) || !set(array, "length", count)) return false;
        const auto halve = [&](const char* field, double index, Value initial) {
            Value destination, math, maximum, floorOwner, floor, size;
            if (!get(receiver, field, destination) || !get(context()->Global(), "Math", math) || !get(math, "max", maximum) || !get(context()->Global(), "Math", floorOwner) || !get(floorOwner, "floor", floor)) return false;
            if (index == 0)
                size = initial;
            else if (!indexed(field, number(index - 1), size))
                return false;
            return divide_native_pointer_values(size, number(2), size) && call(floor, floorOwner, {size}, size) && call(maximum, math, {size, number(1)}, size) && set(destination, number(index), size);
        };
        if (!halve("_bloomWidths", 0, arg(6)) || !halve("_bloomHeights", 0, arg(7))) return false;
        for (double index = 1; !number(index)->StrictEquals(count); ++index)
            if (!halve("_bloomWidths", index, undefined()) || !halve("_bloomHeights", index, undefined())) return false;
        if (!get(receiver, "_bloomTexNames", array) || !set(array, "length", count)) return false;
        for (double index = 0; !number(index)->StrictEquals(count); ++index) {
            Value name;
            if (!get(receiver, "_bloomTexNames", array) || !templateSuffix("BloomTex", arg(5), name) || !add_native_pointer_values(name, key("_"), name) || !add_native_pointer_values(name, number(index), name) || !set(array, number(index), name)) return false;
        }
        if (!parameter("_bloomParams", "x", [&](Value& output) { if (!get(arg(1), "useFloatOutput", output)) return false; output = number(truth(output) ? 1 : 0); return true; }) || !parameter("_bloomParams", "y", [&](Value& output) { output = number(0); return true; }) || !parameter("_bloomParams", "z", [&](Value& output) { return setting("threshold", output); }) || !parameter("_bloomParams", "w", [&](Value& output) { if (!setting("enableAlphaMask", output)) return false; output = number(truth(output) ? 1 : 0); return true; })) return false;
        const auto create = [&](double index, const char* layout, Value& pass) {
            Value width, height;
            return get(arg(0), "addRenderPass", method) && indexed("_bloomWidths", number(index), width) && indexed("_bloomHeights", number(index), height) && call(method, arg(0), {width, height, key(layout)}, pass);
        };
        const auto target = [&](Value pass, double index) {
            Value name, loadOp, storeOp, clear;
            return get(pass, "addRenderTarget", method) && indexed("_bloomTexNames", number(index), name) && get(load, "CLEAR", loadOp) && get(store, "STORE", storeOp) && get(receiver, "_clearColorTransparentBlack", clear) && call(method, pass, {name, loadOp, storeOp, clear}, ignored);
        };
        const auto vector = [&](Value pass, const char* uniform, const char* field) {
            return get(pass, "setVec4", method) && get(receiver, field, value) && call(method, pass, {key(uniform), value}, ignored);
        };
        const auto draw = [&](Value pass, const char* hint, int materialPass) {
            Value queue;
            return get(pass, "addQueue", method) && get(hints, hint, value) && call(method, pass, {value}, queue) && dynamic(queue, "addFullscreenQuad", {arg(4), number(materialPass)}, ignored);
        };
        Value pass;
        if (!create(0, "cc-bloom-prefilter", pass) || !target(pass, 0) || !dynamic(pass, "addTexture", {arg(8), key("inputTexture")}, ignored) || !vector(pass, "bloomParams", "_bloomParams") || !draw(pass, "OPAQUE", 0)) return false;
        const auto sample = [&](double index, double source, const char* layout, int materialPass) {
            Value name;
            return create(index, layout, pass) && target(pass, index) && get(pass, "addTexture", method) && indexed("_bloomTexNames", number(source), name) && call(method, pass, {name, key("bloomTexture")}, ignored) && parameter("_bloomTexSize", "x", [&](Value& output) { return indexed("_bloomWidths", number(source), output); }) && parameter("_bloomTexSize", "y", [&](Value& output) { return indexed("_bloomHeights", number(source), output); }) && vector(pass, "bloomTexSize", "_bloomTexSize") && draw(pass, "OPAQUE", materialPass);
        };
        for (double index = 1; !number(index)->StrictEquals(count); ++index)
            if (!sample(index, index - 1, "cc-bloom-downsample", 1)) return false;
        Value index = iterations;
        for (;;) {
            Value previous;
            int order;
            bool unordered;
            if (!decrement_native_pointer_value(index, index, &previous) || !compare_native_pointer_values(previous, number(0), order, unordered)) return false;
            if (unordered || order <= 0) break;
            double current;
            if (!index->NumberValue(context()).To(&current) || !sample(current, current + 1, "cc-bloom-upsample", 2)) return false;
        }
        Value loadOp, storeOp, name;
        if (!parameter("_bloomParams", "w", [&](Value& output) { return setting("intensity", output); }) || !dynamic(arg(0), "addRenderPass", {arg(6), arg(7), key("cc-bloom-combine")}, pass) || !get(pass, "addRenderTarget", method) || !get(load, "LOAD", loadOp) || !get(store, "STORE", storeOp) || !call(method, pass, {arg(8), loadOp, storeOp}, ignored) || !get(pass, "addTexture", method) || !indexed("_bloomTexNames", number(0), name) || !call(method, pass, {name, key("bloomTexture")}, ignored) || !vector(pass, "bloomParams", "_bloomParams") || !draw(pass, "BLEND", 3)) return false;
        return finish(pass);
    }
    if (kind == BUILTIN_BLOOM_MIPMAP) {
        if (!parameter("_bloomParams", "x", [&](Value& output) { if (!get(arg(1), "useFloatOutput", output)) return false; output = number(truth(output) ? 1 : 0); return true; }) || !parameter("_bloomParams", "x", [&](Value& output) { output = number(0); return true; }) || !parameter("_bloomParams", "z", [&](Value& output) { return setting("threshold", output); }) || !parameter("_bloomParams", "w", [&](Value& output) { return setting("intensity", output); })) return false;
        Value prefilter, pass, down, up, last;
        const auto addPass = [&](Value info, const char* layout, int materialPass) {
            Value width, height, name;
            return get(receiver, "_addPass", method) && get(info, "width", width) && get(info, "height", height) && get(info, "name", name) && call(method, receiver, {arg(0), width, height, key(layout), name, arg(4), number(materialPass)}, pass);
        };
        const auto vector = [&](const char* uniform, const char* field) {
            return get(pass, "setVec4", method) && get(receiver, field, value) && call(method, pass, {key(uniform), value}, ignored);
        };
        if (!get(receiver, "_prefilterTexDesc", prefilter) || !addPass(prefilter, "cc-bloom-mipmap-prefilter", 0) || !dynamic(pass, "addTexture", {arg(8), key("mainTexture")}, ignored) || !vector("bloomParams", "_bloomParams") || !get(receiver, "_bloomDownSampleTexDescs", down)) return false;
        const auto sample = [&](Value infos, bool upsample) {
            for (double index = 0;; ++index) {
                Value length, info, source, sourceName;
                int order;
                bool unordered;
                if (!get(infos, "length", length) || !compare_native_pointer_values(number(index), length, order, unordered)) return false;
                if (unordered || order >= 0) break;
                if (!get(infos, number(index), info)) return false;
                if (index == 0) {
                    if (upsample) {
                        if (!get(down, last, source)) return false;
                    } else
                        source = prefilter;
                } else if (!get(infos, number(index - 1), source))
                    return false;
                if (!get(source, "name", sourceName) || !parameter("_bloomTexSize", "x", [&](Value& output) { return get(source, "width", output) && divide_native_pointer_values(number(1), output, output); }) || !parameter("_bloomTexSize", "y", [&](Value& output) { return get(source, "height", output) && divide_native_pointer_values(number(1), output, output); }) || !addPass(info, upsample ? "cc-bloom-mipmap-upsample" : "cc-bloom-mipmap-downsample", upsample ? 2 : 1) || !dynamic(pass, "addTexture", {sourceName, key("mainTexture")}, ignored)) return false;
                if (upsample) {
                    Value offset, name;
                    if (!get(pass, "addTexture", method) || !subtract_native_pointer_values(last, number(1), offset) || !subtract_native_pointer_values(offset, number(index), offset) || !get(down, offset, value) || !get(value, "name", name) || !call(method, pass, {name, key("downsampleTexture")}, ignored)) return false;
                }
                if (!vector("bloomParams", "_bloomTexSize")) return false;
            }
            return true;
        };
        if (!sample(down, false) || !get(down, "length", last) || !subtract_native_pointer_values(last, number(1), last) || !get(receiver, "_bloomUpSampleTexDescs", up) || !sample(up, true)) return false;
        Value loadOp, name, offset;
        if (!get(receiver, "_addPass", method) || !get(load, "LOAD", loadOp) || !call(method, receiver, {arg(0), arg(6), arg(7), key("cc-bloom-mipmap-combine"), arg(8), arg(4), number(3), loadOp}, pass) || !get(pass, "addTexture", method) || !get(up, "length", offset) || !subtract_native_pointer_values(offset, number(1), offset) || !get(up, offset, value) || !get(value, "name", name) || !call(method, pass, {name, key("bloomTexture")}, ignored) || !vector("bloomParams", "_bloomParams")) return false;
        return finish(pass);
    }
    return fail("Unknown builtin bloom operation");
}
bool reflectionVector(Value runtime, bool fourth, const Arguments& arguments, Value& result) {
    Value constructor;
    if (!get(runtime, fourth ? "fourth" : "vector", constructor) || !componentValue(constructor, result)) return false;
    const auto first = arguments.empty() ? undefined() : arguments[0];
    const char* fields[]{"x", "y", "z", "w"};
    for (size_t index = 0; index < (fourth ? 4 : 3); ++index) {
        Value value;
        if ((first->IsObject() && !first->IsFunction()) || first->IsNull()) {
            if (!get(first, fields[index], value)) return false;
        } else {
            value = index < arguments.size() ? arguments[index] : undefined();
            if (!truth(value)) value = v8::Integer::New(isolate(), 0);
        }
        if (!set(result, fields[index], value)) return false;
    }
    return true;
}
bool reflectionMathCall(Method kind, Object data, Value receiver, const Arguments& arguments, Value& result) {
    const auto arg = [&](size_t index) -> Value { return index < arguments.size() ? arguments[index] : undefined(); };
    const auto number = [&](double value) -> Value { return v8::Number::New(isolate(), value); };
    Value runtime, value, other, method;
    if (!data->Get(context(), 1).ToLocal(&runtime)) return false;
    if (kind == SDK_VECTOR_CLONE) {
        Value x, y, z;
        return get(receiver, "x", x) && get(receiver, "y", y) && get(receiver, "z", z) && reflectionVector(runtime, false, {x, y, z}, result);
    }
    if (kind == SDK_VECTOR_STRING) {
        v8::Local<v8::String> output = key("("), text;
        for (const auto* field : {"x", "y", "z"}) {
            if (!get(receiver, field, value) || !value->ToString(context()).ToLocal(&text)) return false;
            output = v8::String::Concat(isolate(), output, text);
            output = v8::String::Concat(isolate(), output, key(field[0] == 'z' ? ")" : ", "));
        }
        result = output;
        return true;
    }
    if (kind >= SDK_VECTOR_SCALE && kind <= SDK_VECTOR_SUBTRACT) {
        if (kind == SDK_VECTOR_SCALE && (arg(0)->IsObject() || arg(0)->IsNull())) {
            // Preserve the original diagnostic branch for non-scalar input.
            if (!data->Get(context(), 2).ToLocal(&method)) return false;
            Value input[]{arg(0)};
            return method.As<v8::Function>()->Call(context(), receiver, 1, input).ToLocal(&result);
        }
        for (const auto* field : {"x", "y", "z"}) {
            if (!get(receiver, field, value)) return false;
            if (kind == SDK_VECTOR_SCALE)
                other = arg(0);
            else if (!get(arg(0), field, other))
                return false;
            if (!(kind == SDK_VECTOR_SCALE ? multiply_native_pointer_values(value, other, value) : kind == SDK_VECTOR_ADD ? add_native_pointer_values(value, other, value)
                                                                                                                          : subtract_native_pointer_values(value, other, value)) ||
                !set(receiver, field, value)) return false;
        }
        result = receiver;
        return true;
    }
    if (kind != SDK_RGBE_PACK) return fail("Unknown reflection math operation");
    Value rgb = arg(0), math, maximum, nestedOwner, nested, x, y, z, exponent = number(128);
    if (!get(context()->Global(), "Math", math) || !get(math, "max", maximum) || !get(context()->Global(), "Math", nestedOwner) || !get(nestedOwner, "max", nested) || !get(rgb, "x", x) || !get(rgb, "y", y) || !call(nested, nestedOwner, {x, y}, value) || !get(rgb, "z", z) || !call(maximum, math, {value, z}, value)) return false;
    int order;
    bool unordered;
    if (!compare_native_pointer_values(value, number(0.0001), order, unordered)) return false;
    if (!unordered && order > 0) {
        Value left, right;
        if (!get(context()->Global(), "Math", math) || !get(math, "log", method) || !call(method, math, {value}, left) || !get(context()->Global(), "Math", math) || !get(math, "log", method) || !call(method, math, {number(1.1)}, right) || !divide_native_pointer_values(left, right, exponent) || !get(context()->Global(), "Math", math) || !get(math, "ceil", method) || !call(method, math, {exponent}, exponent) || !add_native_pointer_values(exponent, number(128), exponent)) return false;
        if (!compare_native_pointer_values(exponent, number(0), order, unordered)) return false;
        if (!unordered && order < 0)
            exponent = number(0);
        else {
            if (!compare_native_pointer_values(exponent, number(255), order, unordered)) return false;
            if (!unordered && order > 0) exponent = number(255);
        }
    }
    Value scale, encoded, minimum, maximumVector;
    if (!subtract_native_pointer_values(exponent, number(128), value) || !get(runtime, "power", method) || !call(method, undefined(), {number(1.1), value}, scale) || !divide_native_pointer_values(number(1), scale, scale) || !dynamic(rgb, "multiplyScalar", {scale}, encoded) || !reflectionVector(runtime, false, {number(0), number(0), number(0)}, minimum) || !reflectionVector(runtime, false, {number(1), number(1), number(1)}, maximumVector)) return false;
    // The original helpers compare vector objects through JavaScript's
    // relational conversion; component-wise clamping changes the result.
    if (!compare_native_pointer_values(minimum, maximumVector, order, unordered)) return false;
    if (!unordered && order > 0) std::swap(minimum, maximumVector);
    if (!compare_native_pointer_values(encoded, minimum, order, unordered)) return false;
    if (!unordered && order < 0)
        encoded = minimum;
    else {
        if (!compare_native_pointer_values(encoded, maximumVector, order, unordered)) return false;
        if (!unordered && order > 0) encoded = maximumVector;
    }
    Value ignored;
    if (!dynamic(encoded, "multiplyScalar", {number(255)}, ignored)) return false;
    const auto floorVector = [&](Value input, Value& output) {
        if (!dynamic(input, "clone", {}, output)) return false;
        for (const auto* field : {"x", "y", "z"})
            if (!get(context()->Global(), "Math", math) || !get(math, "floor", method) || !get(input, field, value) || !call(method, math, {value}, value) || !set(output, field, value)) return false;
        return true;
    };
    Value firstFloor, add, subtract, secondFloor, remainder, threshold, rounded;
    if (!floorVector(encoded, firstFloor) || !get(firstFloor, "add", add) || !get(encoded, "subtract", subtract) || !floorVector(encoded, secondFloor) || !call(subtract, encoded, {secondFloor}, remainder) || !reflectionVector(runtime, false, {number(0.5), number(0.5), number(0.5)}, threshold) || !compare_native_pointer_values(remainder, threshold, order, unordered) || !call(add, firstFloor, {!unordered && order < 0 ? threshold : remainder}, rounded)) return false;
    Value output[4];
    for (int index = 0; index < 4; ++index) {
        if (index == 3)
            value = exponent;
        else if (!get(rounded, index == 0 ? "x" : index == 1 ? "y"
                                                             : "z",
                      value))
            return false;
        if (!divide_native_pointer_values(value, number(255), output[index])) return false;
    }
    return reflectionVector(runtime, true, {output[0], output[1], output[2], output[3]}, result);
}
bool builtinCsmViewport(Value runtime, Value light, Value width, Value height, Value level, Value viewport, Value sign) {
    const auto number = [&](double value) -> Value { return v8::Number::New(isolate(), value); };
    Value value, method, math, owner, nested, temporary, levels;
    if (!get(light, "shadowFixedArea", value)) return false;
    bool fixed = truth(value);
    if (!fixed) {
        if (!get(light, "csmLevel", value) || !get(runtime, "csmLevel", levels) || !get(levels, "LEVEL_1", temporary)) return false;
        fixed = value->StrictEquals(temporary);
    }
    const auto trunc = [&](const char* field, const auto& evaluate) {
        return get(context()->Global(), "Math", math) && get(math, "trunc", method) && evaluate(value) && call(method, math, {value}, value) && set(viewport, field, value);
    };
    if (fixed) {
        if (!set(viewport, "left", number(0)) || !set(viewport, "top", number(0)) || !trunc("width", [&](Value& output) { output = width; return true; }) || !trunc("height", [&](Value& output) { output = height; return true; })) return false;
    } else {
        // The loop index is a Number; imported Math functions stay dynamic.
        const auto index = level.As<v8::Number>()->Value();
        if (!trunc("left", [&](Value& output) { return multiply_native_pointer_values(number(std::fmod(index, 2) * 0.5), width, output); })) return false;
        int order;
        bool unordered;
        if (!compare_native_pointer_values(sign, number(0), order, unordered)) return false;
        const bool positive = !unordered && order > 0;
        if (!trunc("top", [&](Value& output) {
                if (!get(context()->Global(), "Math", owner) || !get(owner, "floor", nested) || !call(nested, owner, {number(index / 2)}, output)) return false;
                if (positive && !subtract_native_pointer_values(number(1), output, output)) return false;
                return multiply_native_pointer_values(output, number(0.5), output) && multiply_native_pointer_values(output, height, output);
            }) ||
            !trunc("width", [&](Value& output) { return multiply_native_pointer_values(number(0.5), width, output); }) || !trunc("height", [&](Value& output) { return multiply_native_pointer_values(number(0.5), height, output); })) return false;
    }
    for (const auto& entry : {std::pair<const char*, int>{"left", 0}, {"top", 0}, {"width", 1}, {"height", 1}}) {
        if (!get(context()->Global(), "Math", math) || !get(math, "max", method) || !get(viewport, entry.first, value) || !call(method, math, {number(entry.second), value}, value) || !set(viewport, entry.first, value)) return false;
    }
    return true;
}
bool builtinShadowReflectionCall(Method kind, Object data, Value receiver, const Arguments& arguments, Value& result) {
    const auto arg = [&](size_t index) -> Value { return index < arguments.size() ? arguments[index] : undefined(); };
    const auto number = [&](double value) -> Value { return v8::Number::New(isolate(), value); };
    Value runtime, rendering, hints, flags, types, load, store, value, other, method, ignored;
    if (!data->Get(context(), 1).ToLocal(&runtime) || !get(runtime, "rendering", rendering) || !get(rendering, "QueueHint", hints) || !get(rendering, "SceneFlags", flags) || !get(runtime, "types", types) || !get(types, "load", load) || !get(types, "store", store)) return false;
    if (kind == BUILTIN_FORWARD_CSM) {
        Value size, width, height, viewport, pass, name, loadOp, storeOp, clear, count;
        if (!get(arg(0), "pipelineSceneData", value) || !get(value, "shadows", value) || !get(value, "size", size) || !get(size, "x", width) || !get(size, "y", height) || !get(receiver, "_viewport", viewport) || !set(viewport, "top", number(0)) || !set(viewport, "left", number(0)) || !set(viewport, "width", width) || !set(viewport, "height", height) || !dynamic(arg(0), "addRenderPass", {width, height, key("default")}, pass) || !set(pass, "name", key("CascadedShadowMap")) || !get(pass, "addRenderTarget", method) || !templateSuffix("ShadowMap", arg(2), name) || !get(load, "CLEAR", loadOp) || !get(store, "STORE", storeOp) || !get(runtime, "transparent", clear)) return false;
        const auto white = v8::Object::New(isolate());
        if (!white->SetPrototype(context(), clear.As<v8::Object>()->GetPrototype()).FromMaybe(false)) return false;
        for (const auto* field : {"x", "y", "z", "w"})
            if (!set(white, field, number(1))) return false;
        if (!call(method, pass, {name, loadOp, storeOp, white}, ignored) || !get(pass, "addDepthStencil", method) || !templateSuffix("ShadowDepth", arg(2), name) || !get(load, "CLEAR", loadOp) || !get(store, "DISCARD", storeOp) || !call(method, pass, {name, loadOp, storeOp}, ignored) || !get(arg(0), "pipelineSceneData", value) || !get(value, "csmSupported", value)) return false;
        count = number(1);
        if (truth(value) && !get(arg(3), "csmLevel", count)) return false;
        for (double level = 0; !number(level)->StrictEquals(count); ++level) {
            Value sign, queue, mask, selected;
            if (!get(receiver, "_viewport", viewport) || !get(arg(1), "screenSpaceSignY", sign) || !builtinCsmViewport(runtime, arg(3), width, height, number(level), viewport, sign) || !get(pass, "addQueue", method) || !get(hints, "NONE", value) || !call(method, pass, {value, key("shadow-caster")}, queue) || !get(arg(1), "isWebGPU", value)) return false;
            if (!truth(value) && (!get(queue, "setViewport", method) || !get(receiver, "_viewport", viewport) || !call(method, queue, {viewport}, ignored))) return false;
            if (!get(queue, "addScene", method) || !get(flags, "OPAQUE", mask) || !get(flags, "MASK", selected) || !bitwise_native_pointer_values(mask, selected, true, mask) || !get(flags, "SHADOW_CASTER", selected) || !bitwise_native_pointer_values(mask, selected, true, mask) || !call(method, queue, {arg(4), mask}, queue) || !dynamic(queue, "useLightFrustum", {arg(3), number(level)}, ignored)) return false;
        }
        return true;
    }
    if (kind == BUILTIN_FORWARD_REFLECTION) {
        Value clearFlags, colorStore, clearType, stencil, mask;
        int32_t stencilBits;
        if (!get(arg(1), "enableMSAA", value) || !get(store, truth(value) ? "DISCARD" : "STORE", colorStore) || !get(arg(3), "clearFlag", clearFlags) || !get(types, "clear", clearType) || !get(clearType, "COLOR", value) || !get(clearType, "STENCIL", stencil) || !stencil->Int32Value(context()).To(&stencilBits) || !bitwise_native_pointer_values(value, v8::Integer::New(isolate(), static_cast<int32_t>(static_cast<uint32_t>(stencilBits) << 1U)), true, mask) || !bitwise_native_pointer_values(clearFlags, mask, false, value)) return false;
        if (truth(value)) {
            Value temporary, packed, color;
            for (const auto* field : {"x", "y", "z"})
                if (!get(receiver, "_reflectionProbeClearColor", temporary) || !get(arg(3), "clearColor", color) || !get(color, field, value) || !set(temporary, field, value)) return false;
            if (!get(rendering, "packRGBE", method) || !get(receiver, "_reflectionProbeClearColor", temporary) || !call(method, rendering, {temporary}, packed)) return false;
            for (const auto* field : {"x", "y", "z", "w"})
                if (!get(receiver, "_clearColor", color) || !get(packed, field, value) || !set(color, field, value)) return false;
            if (!get(arg(0), "addRenderTarget", method) || !get(load, "CLEAR", value) || !get(receiver, "_clearColor", color) || !call(method, arg(0), {arg(5), value, colorStore, color}, ignored)) return false;
        } else if (!get(arg(0), "addRenderTarget", method) || !get(load, "LOAD", value) || !call(method, arg(0), {arg(5), value, colorStore}, ignored))
            return false;
        if (!get(arg(3), "clearFlag", clearFlags) || !get(clearType, "DEPTH_STENCIL", mask) || !bitwise_native_pointer_values(clearFlags, mask, false, value) || !get(arg(0), "addDepthStencil", method)) return false;
        Value loadOp, storeOp;
        if (truth(value)) {
            Value depth, stencilValue;
            if (!get(load, "CLEAR", loadOp) || !get(store, "DISCARD", storeOp) || !get(arg(3), "clearDepth", depth) || !get(arg(3), "clearStencil", stencilValue) || !get(arg(3), "clearFlag", clearFlags) || !get(clearType, "DEPTH_STENCIL", mask) || !bitwise_native_pointer_values(clearFlags, mask, false, mask) || !call(method, arg(0), {arg(6), loadOp, storeOp, depth, stencilValue, mask}, ignored)) return false;
        } else if (!get(load, "LOAD", loadOp) || !get(store, "DISCARD", storeOp) || !call(method, arg(0), {arg(6), loadOp, storeOp}, ignored))
            return false;
        if (!get(arg(1), "enableMainLightShadowMap", value)) return false;
        if (truth(value) && (!get(arg(0), "addTexture", method) || !templateSuffix("ShadowMap", arg(2), value) || !call(method, arg(0), {value, key("cc_shadowMap")}, ignored))) return false;
        Value constructor, expected, lightInfo, queue, selected;
        if (!get(rendering, "LightInfo", constructor) || !get(runtime, "lightInfo", expected)) return false;
        const auto light = truth(arg(7)) ? arg(7) : Value(v8::Null(isolate()));
        if (constructor->StrictEquals(expected)) {
            if (!allocate(constructor, lightInfo) || !set(lightInfo, "light", light) || !set(lightInfo, "probe", arg(4)) || !set(lightInfo, "level", number(0)) || !set(lightInfo, "culledByLight", v8::False(isolate()))) return false;
        } else if (!construct(constructor, {light, number(0), v8::False(isolate()), arg(4)}, constructor, lightInfo))
            return false;
        if (!get(arg(0), "addQueue", method) || !get(hints, "NONE", value) || !call(method, arg(0), {value, key("reflect-map")}, queue) || !get(queue, "addSceneOfCamera", method) || !get(flags, "OPAQUE", mask) || !get(flags, "MASK", selected) || !bitwise_native_pointer_values(mask, selected, true, mask) || !get(flags, "REFLECTION_PROBE", selected) || !bitwise_native_pointer_values(mask, selected, true, mask) || !call(method, queue, {arg(3), lightInfo, mask}, ignored)) return false;
        return true;
    }
    return fail("Unknown shadow/reflection operation");
}
bool builtinPingPong(Value previous, Value prefix, Value id, Value& result) {
    Value method, value, number, character, length, suffix;
    if (!dynamic(previous, "startsWith", {prefix}, value)) return false;
    if (truth(value)) {
        if (!get(context()->Global(), "Number", number) || !get(previous, "charAt", method) || !get(prefix, "length", length) || !call(method, previous, {length}, character) || !call(number, undefined(), {character}, value) || !subtract_native_pointer_values(v8::Integer::New(isolate(), 1), value, value)) return false;
    } else
        value = v8::Integer::New(isolate(), 0);
    v8::Local<v8::String> p, n, i;
    if (!prefix->ToString(context()).ToLocal(&p) || !value->ToString(context()).ToLocal(&n) || !id->ToString(context()).ToLocal(&i)) return false;
    result = v8::String::Concat(isolate(), v8::String::Concat(isolate(), v8::String::Concat(isolate(), p, n), key("_")), i);
    return true;
}
bool builtinLightingCall(Method kind, Object data, Value receiver, const Arguments& arguments, Value& result) {
    const auto arg = [&](size_t i) -> Value { return i < arguments.size() ? arguments[i] : undefined(); };
    Value runtime, value, other, method, ignored;
    if (!data->Get(context(), 1).ToLocal(&runtime)) return false;
    if (kind == BUILTIN_LIGHT_COMPARE) {
        Value position, vector, first, second;
        return data->Get(context(), 2).ToLocal(&position) && get(runtime, "Vec3", vector) && get(vector, "squaredDistance", method) && get(arg(0), "position", value) && call(method, vector, {position, value}, first) && get(vector, "squaredDistance", method) && get(arg(1), "position", value) && call(method, vector, {position, value}, second) && subtract_native_pointer_values(first, second, result);
    }
    if (kind == BUILTIN_LIGHT_CULL) {
        if (!get(receiver, "lights", value) || !set(value, "length", v8::Integer::New(isolate(), 0)) || !get(receiver, "shadowEnabledSpotLights", value) || !set(value, "length", v8::Integer::New(isolate(), 0))) return false;
        for (const auto* field : {"spotLights", "sphereLights", "pointLights"}) {
            Value lights;
            if (!get(arg(0), field, lights) || !each(lights, [&](Value light) {
                    Value sphere, sphereType, intersect, x, y, z, range;
                    if (!get(light, "baked", value)) return false;
                    if (truth(value)) return true;
                    if (!get(runtime, "Sphere", sphereType) || !get(sphereType, "set", method) || !get(receiver, "_sphere", sphere) || !get(light, "position", value) || !get(value, "x", x) || !get(light, "position", value) || !get(value, "y", y) || !get(light, "position", value) || !get(value, "z", z) || !get(light, "range", range) || !call(method, sphereType, {sphere, x, y, z, range}, ignored)) return false;
                    if (!get(runtime, "intersect", intersect) || !get(intersect, "sphereFrustum", method) || !get(receiver, "_sphere", sphere) || !call(method, intersect, {sphere, arg(1)}, value)) return false;
                    if (!truth(value)) return true;
                    const char* destination = "lights";
                    if (std::strcmp(field, "spotLights") == 0) {
                        if (!get(light, "shadowEnabled", value)) return false;
                        if (truth(value)) destination = "shadowEnabledSpotLights";
                    }
                    return get(receiver, destination, value) && dynamic(value, "push", {light}, ignored);
                })) return false;
        }
        Value lights;
        if (!get(arg(0), "rangedDirLights", lights) || !each(lights, [&](Value light) {
                Value aabb, bounds, source, node, matrix, intersect;
                if (!get(runtime, "AABB", aabb) || !get(aabb, "transform", method) || !get(receiver, "_boundingBox", bounds) || !get(receiver, "_rangedDirLightBoundingBox", source) || !get(light, "node", node) || !dynamic(node, "getWorldMatrix", {}, matrix) || !call(method, aabb, {bounds, source, matrix}, ignored) || !get(runtime, "intersect", intersect) || !get(intersect, "aabbFrustum", method) || !get(receiver, "_boundingBox", bounds) || !call(method, intersect, {bounds, arg(1)}, value)) return false;
                return !truth(value) || (get(receiver, "lights", value) && dynamic(value, "push", {light}, ignored));
            })) return false;
        if (!truth(arg(2))) return true;
        Value compare;
        return get(receiver, "shadowEnabledSpotLights", value) && get(value, "sort", method) && make(BUILTIN_LIGHT_COMPARE, "", 2, {runtime, arg(2)}, compare) && call(method, value, {compare}, ignored);
    }
    Value rendering, types, store, load, hints, flags;
    if (!get(runtime, "rendering", rendering) || !get(runtime, "types", types) || !get(types, "store", store) || !get(types, "load", load)) return false;
    if (kind == BUILTIN_LIGHT_QUEUE_BASE) {
        Value lights;
        if (!get(receiver, "lights", lights)) return false;
        return each(lights, [&](Value light) {
            Value queue, lightType, type;
            if (!get(rendering, "QueueHint", hints) || !get(hints, "BLEND", value) || !dynamic(arg(1), "addQueue", {value, key("forward-add")}, queue) || !get(light, "type", type) || !get(runtime, "lightType", lightType)) return false;
            const char* name = "unknown-light";
            for (const auto& entry : {std::pair<const char*, const char*>{"SPHERE", "sphere-light"}, {"SPOT", "spot-light"}, {"POINT", "point-light"}, {"RANGED_DIRECTIONAL", "ranged-directional-light"}}) {
                if (!get(lightType, entry.first, value)) return false;
                if (type->StrictEquals(value)) {
                    name = entry.second;
                    break;
                }
            }
            return set(queue, "name", key(name)) && get(queue, "addScene", method) && get(rendering, "SceneFlags", flags) && get(flags, "BLEND", value) && call(method, queue, {arg(0), value, light}, ignored);
        });
    }
    Value lights, size, pass = arg(9);
    if (kind == BUILTIN_LIGHT_QUEUES || kind == BUILTIN_LIGHT_PASSES) {
        if (!dynamic(receiver, "_addLightQueues", {kind == BUILTIN_LIGHT_QUEUES ? arg(1) : arg(6), kind == BUILTIN_LIGHT_QUEUES ? arg(0) : pass}, ignored)) return false;
        if (kind == BUILTIN_LIGHT_PASSES && (!get(arg(8), "pipelineSceneData", value) || !get(value, "shadows", value) || !get(value, "size", size))) return false;
    }
    if (!get(receiver, "shadowEnabledSpotLights", lights)) return false;
    double index = 0;
    bool stop = false;
    if (!each(
            lights, [&](Value light) {
                Value queue, width, height, name, depth, color, clearOp, storeOp;
                const auto current = v8::Number::New(isolate(), index);
                if (kind == BUILTIN_LIGHT_QUEUES) {
                    if (!templateSuffix("SpotShadowMap", current, name) || !dynamic(arg(0), "addTexture", {name, key("cc_spotShadowMap")}, ignored) || !get(rendering, "QueueHint", hints) || !get(hints, "BLEND", value) || !dynamic(arg(0), "addQueue", {value, key("forward-add")}, queue) || !get(queue, "addScene", method) || !get(rendering, "SceneFlags", flags) || !get(flags, "BLEND", value) || !call(method, queue, {arg(1), value, light}, ignored)) return false;
                } else {
                    const auto pipeline = kind == BUILTIN_LIGHT_SPOT ? arg(0) : arg(8), camera = kind == BUILTIN_LIGHT_SPOT ? arg(1) : arg(6);
                    if (kind == BUILTIN_LIGHT_SPOT && (!get(pipeline, "pipelineSceneData", value) || !get(value, "shadows", value) || !get(value, "size", size))) return false;
                    if (!get(size, "x", width) || !get(size, "y", height) || !dynamic(pipeline, "addRenderPass", {width, height, key("default")}, queue)) return false;
                    if (kind == BUILTIN_LIGHT_SPOT) {
                        if (!templateSuffix("SpotLightShadowPass", current, name) || !set(queue, "name", name) || !templateSuffix("SpotShadowMap", current, name) || !templateSuffix("SpotShadowDepth", current, depth)) return false;
                    } else if (!set(queue, "name", key("SpotlightShadowPass")) || !templateSuffix("ShadowMap", arg(3), name) || !templateSuffix("ShadowDepth", arg(3), depth))
                        return false;
                    Value transparent;
                    if (!get(queue, "addRenderTarget", method) || !get(load, "CLEAR", clearOp) || !get(store, "STORE", storeOp) || !get(runtime, "transparent", transparent)) return false;
                    const auto white = v8::Object::New(isolate());
                    if (!white->SetPrototype(context(), transparent.As<v8::Object>()->GetPrototype()).FromMaybe(false)) return false;
                    for (const auto* channel : {"x", "y", "z", "w"})
                        if (!set(white, channel, v8::Integer::New(isolate(), 1))) return false;
                    if (!call(method, queue, {name, clearOp, storeOp, white}, ignored) || !get(store, "DISCARD", storeOp) || !dynamic(queue, "addDepthStencil", {depth, clearOp, storeOp}, ignored) || !get(queue, "addQueue", method) || !get(rendering, "QueueHint", hints) || !get(hints, "NONE", value) || !call(method, queue, {value, key("shadow-caster")}, queue) || !get(queue, "addScene", method) || !get(rendering, "SceneFlags", flags) || !get(flags, "OPAQUE", value) || !get(rendering, "SceneFlags", flags) || !get(flags, "MASK", other) || !bitwise_native_pointer_values(value, other, true, value) || !get(rendering, "SceneFlags", flags) || !get(flags, "SHADOW_CASTER", other) || !bitwise_native_pointer_values(value, other, true, value) || !call(method, queue, {camera, value}, queue) || !dynamic(queue, "useLightFrustum", {light}, ignored)) return false;
                    if (kind == BUILTIN_LIGHT_PASSES) {
                        ++index;
                        if (!get(receiver, "shadowEnabledSpotLights", value) || !get(value, "length", value)) return false;
                        if (v8::Number::New(isolate(), index)->StrictEquals(value))
                            storeOp = arg(2);
                        else if (!get(store, "STORE", storeOp))
                            return false;
                        if (!dynamic(pipeline, "addRenderPass", {arg(4), arg(5), key("default")}, pass) || !set(pass, "name", key("SpotlightWithShadowMap")) || !dynamic(pass, "setViewport", {arg(7)}, ignored) || !get(load, "LOAD", value) || !dynamic(pass, "addRenderTarget", {arg(0), value}, ignored) || !get(load, "LOAD", value) || !dynamic(pass, "addDepthStencil", {arg(1), value, storeOp}, ignored) || !templateSuffix("ShadowMap", arg(3), name) || !dynamic(pass, "addTexture", {name, key("cc_spotShadowMap")}, ignored) || !get(rendering, "QueueHint", hints) || !get(hints, "BLEND", value) || !dynamic(pass, "addQueue", {value, key("forward-add")}, queue) || !get(queue, "addScene", method) || !get(rendering, "SceneFlags", flags) || !get(flags, "BLEND", value) || !call(method, queue, {camera, value, light}, ignored)) return false;
                    }
                }
                if (kind != BUILTIN_LIGHT_PASSES) {
                    int order;
                    bool unordered;
                    if (!compare_native_pointer_values(v8::Number::New(isolate(), ++index), arg(2), order, unordered)) return false;
                    stop = !unordered && order >= 0;
                }
                return true;
            },
            &stop)) return false;
    if (kind == BUILTIN_LIGHT_PASSES) result = pass;
    return true;
}
bool builtinForwardCall(Method kind, Object data, Value receiver, const Arguments& arguments, Value& result) {
    if ((kind >= BUILTIN_LIGHT_CULL && kind <= BUILTIN_LIGHT_COMPARE) || (kind >= BUILTIN_LIGHT_QUEUES && kind <= BUILTIN_LIGHT_PASSES)) return builtinLightingCall(kind, data, receiver, arguments, result);
    const auto arg = [&](size_t i) -> Value { return i < arguments.size() ? arguments[i] : undefined(); };
    Value runtime, value, other, method, ignored, rendering, types, store, load, clear, hints, flags;
    if (!data->Get(context(), 1).ToLocal(&runtime)) return false;
    if (kind == BUILTIN_PROBES_GET) return get(receiver, "_probes", result);
    if (kind == BUILTIN_LIGHT_MULTIPLE) {
        int order;
        bool unordered;
        return get(receiver, "shadowEnabledSpotLights", value) && get(value, "length", value) && compare_native_pointer_values(value, v8::Integer::New(isolate(), 0), order, unordered) && (result = v8::Boolean::New(isolate(), !unordered && order > 0), true);
    }
    if (!get(runtime, "rendering", rendering) || !get(runtime, "types", types) || !get(types, "store", store) || !get(types, "load", load) || !get(types, "clear", clear)) return false;
    const auto assertValue = [&](Value condition) { return get(runtime, "assert", method) && call(method, undefined(), {condition}, ignored); };
    const auto nonnegative = [&](Value configs) {
        int order;
        bool unordered;
        return get(configs, "remainingPasses", value) && compare_native_pointer_values(value, v8::Integer::New(isolate(), 0), order, unordered) && assertValue(v8::Boolean::New(isolate(), !unordered && order >= 0));
    };
    if (kind == BUILTIN_FORWARD_PROBES) {
        Value internal, manager, residency, probes;
        if (!get(js(legacy), "internal", internal) || !get(internal, "reflectionProbeManager", manager)) return false;
        if (truth(manager)) {
            if (!get(rendering, "ResourceResidency", residency) || !dynamic(manager, "getProbes", {}, probes)) return false;
        } else {
            const auto nativeProbes = cc::scene::ReflectionProbeManager::getInstance()->getAllProbes();
            if (nativeProbes.empty()) return true;
            if (!get(rendering, "ResourceResidency", residency)) return false;
            const auto snapshot = v8::Array::New(isolate(), static_cast<int>(nativeProbes.size()));
            for (uint32_t index = 0; index < nativeProbes.size(); ++index) {
                se::Value wrapper;
                if (!nativevalue_to_se(nativeProbes[index], wrapper)) return false;
                se::internal::seToJsValue(isolate(), wrapper, &value);
                if (!snapshot->CreateDataProperty(context(), index, value).FromMaybe(false)) return false;
            }
            probes = snapshot;
        }
        int index = 0;
        bool stop = false;
        return each(
            probes, [&](Value probe) {
                if (!get(probe, "needRender", value)) return false;
                if (!truth(value)) return true;
                Value area, width, height, math, maximum, floorOwner, floor, renderer, scene, probeType;
                if (!dynamic(probe, "renderArea", {}, area)) return false;
                for (const auto& entry : {std::pair<const char*, Value*>{"x", &width}, {"y", &height}}) {
                    if (!get(context()->Global(), "Math", math) || !get(math, "max", maximum) || !get(context()->Global(), "Math", floorOwner) || !get(floorOwner, "floor", floor) || !get(area, entry.first, value) || !call(floor, floorOwner, {value}, value) || !call(maximum, math, {value, v8::Integer::New(isolate(), 1)}, *entry.second)) return false;
                }
                if (!get(probe, "probeType", probeType) || !get(runtime, "renderer", renderer) || !get(renderer, "scene", scene) || !get(scene, "ProbeType", value) || !get(value, "PLANAR", value)) return false;
                if (probeType->StrictEquals(value)) {
                    if (!get(arg(1), "enablePlanarReflectionProbe", value)) return false;
                    if (!truth(value)) return true;
                    Value camera, window, colorName, depthName, format, pass;
                    const auto current = v8::Integer::New(isolate(), index);
                    if (!get(probe, "camera", camera) || !get(probe, "realtimePlanarTexture", value) || !get(value, "window", window) || !templateSuffix("PlanarProbeRT", current, colorName) || !templateSuffix("PlanarProbeDS", current, depthName) || !get(arg(0), "addRenderWindow", method) || !get(arg(1), "radianceFormat", format) || !call(method, arg(0), {colorName, format, width, height, window}, ignored) || !get(arg(0), "addDepthStencil", method) || !get(types, "format", format) || !get(format, "DEPTH_STENCIL", format) || !get(residency, "MEMORYLESS", value) || !call(method, arg(0), {depthName, format, width, height, value}, ignored) || !dynamic(arg(0), "addRenderPass", {width, height, key("default")}, pass) || !templateSuffix("PlanarReflectionProbe", current, value) || !set(pass, "name", value) || !dynamic(receiver, "_buildReflectionProbePass", {pass, arg(1), arg(2), camera, probe, colorName, depthName, arg(3)}, ignored)) return false;
                }
                stop = ++index == 4;
                return true;
            },
            &stop);
    }
    if (kind == BUILTIN_POST_SETUP) {
        Value operation;
        if (!data->Get(context(), 2).ToLocal(&operation) || !operation->IsInt32()) return false;
        const int index = operation.As<v8::Int32>()->Value();
        const auto configs = arg(2), state = arg(4);
        if (!get(configs, index == 0 ? "enableToneMapping" : index == 1 ? "enableFXAA"
                                                                        : "enableFSR",
                 value)) return false;
        if (!truth(value)) {
            result = arg(5);
            return true;
        }
        if (!get(configs, "remainingPasses", value) || !decrement_native_pointer_value(value, value) || !set(configs, "remainingPasses", value)) return false;
        if (index != 2 && !nonnegative(configs)) return false;
        Value width, height, input, output, prefix, id, material, settings, nativeWidth, nativeHeight;
        if (index == 0) {
            if (!get(configs, "remainingPasses", value)) return false;
            if (value->StrictEquals(v8::Integer::New(isolate(), 0))) {
                return get(receiver, "_addCopyAndTonemapPass", method) && get(configs, "width", width) && get(configs, "height", height) && get(state, "colorName", input) && get(configs, "colorName", output) && call(method, receiver, {arg(0), arg(1), configs, width, height, input, output}, result);
            }
            if (!get(configs, "renderWindowId", id) || !get(configs, "enableShadingScale", value)) return false;
            prefix = key(truth(value) ? "ScaledLdrColor" : "LdrColor");
            if (!get(state, "colorName", input) || !builtinPingPong(input, prefix, id, output) || !get(state, "colorName", input) || !set(state, "colorName", output)) return false;
            return get(receiver, "_addCopyAndTonemapPass", method) && get(configs, "width", width) && get(configs, "height", height) && call(method, receiver, {arg(0), arg(1), configs, width, height, input, output}, result);
        }
        if (index == 2) {
            if (!get(state, "colorName", input) || !get(configs, "remainingPasses", value)) return false;
            if (value->StrictEquals(v8::Integer::New(isolate(), 0))) {
                if (!get(configs, "colorName", output)) return false;
            } else if (!get(state, "colorName", value) || !get(configs, "renderWindowId", id) || !builtinPingPong(value, key("UiColor"), id, output))
                return false;
            if (!set(state, "colorName", output) || !get(configs, "settings", value) || !get(value, "fsr", value) || !get(value, "material", value) || !assertValue(v8::Boolean::New(isolate(), truth(value))) || !get(receiver, "_addFsrPass", method) || !get(configs, "settings", settings) || !get(configs, "settings", value) || !get(value, "fsr", value) || !get(value, "material", material) || !get(configs, "renderWindowId", id) || !get(configs, "width", width) || !get(configs, "height", height) || !get(configs, "nativeWidth", nativeWidth) || !get(configs, "nativeHeight", nativeHeight)) return false;
            return call(method, receiver, {arg(0), arg(1), configs, settings, material, id, width, height, input, nativeWidth, nativeHeight, output}, result);
        }
        if (!get(configs, "renderWindowId", id) || !get(configs, "enableShadingScale", value)) return false;
        prefix = key(truth(value) ? "ScaledLdrColor" : "LdrColor");
        if (!get(state, "colorName", input) || !builtinPingPong(input, prefix, id, output) || !get(configs, "settings", value) || !get(value, "fxaa", value) || !get(value, "material", value) || !assertValue(v8::Boolean::New(isolate(), truth(value))) || !get(configs, "remainingPasses", value)) return false;
        const bool last = value->StrictEquals(v8::Integer::New(isolate(), 0));
        bool scaled = false;
        if (last) {
            if (!get(configs, "enableShadingScale", value)) return false;
            scaled = truth(value);
            if (!scaled) {
                if (!get(configs, "width", width) || !get(configs, "nativeWidth", value) || !assertValue(v8::Boolean::New(isolate(), width->StrictEquals(value))) || !get(configs, "height", height) || !get(configs, "nativeHeight", value) || !assertValue(v8::Boolean::New(isolate(), height->StrictEquals(value)))) return false;
            }
        } else if (!get(state, "colorName", input) || !set(state, "colorName", output))
            return false;
        if (!get(receiver, "_addFxaaPass", method) || !get(configs, "settings", value) || !get(value, "fxaa", value) || !get(value, "material", material) || !get(configs, "width", width) || !get(configs, "height", height)) return false;
        if (last) {
            if (!get(state, "colorName", input)) return false;
            if (!scaled && !get(configs, "colorName", output)) return false;
        }
        if (!call(method, receiver, {arg(0), arg(1), material, width, height, input, output}, result)) return false;
        return !last || !scaled || builtinCopyToScreen(runtime, arg(0), configs, output, result);
    }
    if (kind == BUILTIN_FORWARD_SETUP) {
        Value id, scene, light, lighting, pass, width, height, colorName, depthName, storeOp, disable;
        const auto configs = arg(2), camera = arg(3), state = arg(4), pipeline = arg(0);
        if (!get(pipeline, "setVec4", method) || !get(arg(1), "platform", value) || !call(method, pipeline, {key("g_platform"), value}, ignored) || !get(camera, "window", value) || !get(value, "renderWindowId", id) || !get(camera, "scene", scene) || !get(scene, "mainLight", light)) return false;
        if (!get(configs, "remainingPasses", value) || !decrement_native_pointer_value(value, value) || !set(configs, "remainingPasses", value) || !nonnegative(configs)) return false;
        if (!get(receiver, "forwardLighting", lighting) || !get(lighting, "cullLights", method) || !get(camera, "frustum", value) || !call(method, lighting, {scene, value}, ignored) || !get(configs, "enableMainLightShadowMap", value)) return false;
        if (truth(value) && (!assertValue(v8::Boolean::New(isolate(), truth(light))) || !dynamic(receiver, "_addCascadedShadowMapPass", {pipeline, arg(1), id, light, camera}, ignored))) return false;
        if (!get(configs, "enableSingleForwardPass", value)) return false;
        if (truth(value) && (!get(receiver, "forwardLighting", lighting) || !get(lighting, "addSpotlightShadowPasses", method) || !get(arg(1), "mobileMaxSpotLightShadowMaps", value) || !call(method, lighting, {pipeline, camera, value}, ignored))) return false;
        if (!get(receiver, "_tryAddReflectionProbePasses", method) || !get(camera, "scene", value) || !call(method, receiver, {pipeline, configs, id, light, value, camera}, ignored) || !get(configs, "remainingPasses", value)) return false;
        int order;
        bool unordered;
        if (!compare_native_pointer_values(value, v8::Integer::New(isolate(), 0), order, unordered)) return false;
        bool intermediate = !unordered && order > 0;
        if (!intermediate) {
            if (!get(configs, "enableShadingScale", value)) return false;
            intermediate = truth(value);
        }
        for (const auto& entry : {std::pair<const char*, const char*>{"colorName", "Radiance0_"}, {"depthStencilName", "SceneDepth_"}}) {
            if (intermediate) {
                if (!get(configs, "enableShadingScale", value) || !templateSuffix((truth(value) ? std::string("Scaled") + entry.second : std::string(entry.second)).c_str(), id, value)) return false;
            } else if (!get(configs, entry.first, value))
                return false;
            if (!set(state, entry.first, value)) return false;
        }
        if (!get(receiver, "_addForwardRadiancePasses", method) || !get(configs, "width", width) || !get(configs, "height", height) || !get(state, "colorName", colorName) || !get(state, "depthStencilName", depthName) || !get(configs, "enableMSAA", value)) return false;
        disable = v8::Boolean::New(isolate(), !truth(value));
        if (!get(configs, "enableStoreSceneDepth", value) || !get(store, truth(value) ? "STORE" : "DISCARD", storeOp) || !call(method, receiver, {pipeline, arg(1), configs, id, camera, width, height, light, colorName, depthName, disable, storeOp}, pass) || !get(configs, "enableStoreSceneDepth", value)) return false;
        if (!truth(value) && !set(state, "depthStencilName", key(""))) return false;
        if (!get(configs, "remainingPasses", value)) return false;
        if (value->StrictEquals(v8::Integer::New(isolate(), 0))) {
            if (!get(configs, "enableShadingScale", value)) return false;
            if (truth(value)) {
                return get(state, "colorName", value) && builtinCopyToScreen(runtime, pipeline, configs, value, result);
            }
        }
        result = pass;
        return true;
    }
    Value radianceStore = arg(11);
    if (kind == BUILTIN_FORWARD_RADIANCE && radianceStore->IsUndefined() && !get(store, "DISCARD", radianceStore)) return false;
    if (!get(rendering, "QueueHint", hints) || !get(rendering, "SceneFlags", flags)) return false;
    if (kind == BUILTIN_FORWARD_PLANAR) {
        Value queue, a, b;
        return get(arg(2), "addQueue", method) && get(hints, "BLEND", value) && call(method, arg(2), {value, key("planar-shadow")}, queue) && get(queue, "addScene", method) && get(flags, "SHADOW_CASTER", value) && get(flags, "PLANAR_SHADOW", a) && bitwise_native_pointer_values(value, a, true, b) && get(flags, "BLEND", a) && bitwise_native_pointer_values(b, a, true, b) && call(method, queue, {arg(0), b, truth(arg(1)) ? arg(1) : undefined()}, ignored);
    }
    if (kind == BUILTIN_FORWARD_MAIN) {
        const auto pass = arg(0), configs = arg(1), camera = arg(3);
        Value colorStore, target, flag, mask, color, stencil;
        int32_t stencilValue;
        if (!get(pass, "setViewport", method) || !get(receiver, "_viewport", value) || !call(method, pass, {value}, ignored) || !get(configs, "enableMSAA", value) || !get(store, truth(value) ? "DISCARD" : "STORE", colorStore)) return false;
        if (!get(camera, "clearFlag", flag) || !get(clear, "COLOR", color) || !get(clear, "STENCIL", stencil) || !stencil->Int32Value(context()).To(&stencilValue) || !bitwise_native_pointer_values(color, v8::Integer::New(isolate(), static_cast<int32_t>(static_cast<uint32_t>(stencilValue) << 1U)), true, mask) || !bitwise_native_pointer_values(flag, mask, false, value) || !get(pass, "addRenderTarget", method)) return false;
        if (truth(value)) {
            if (!get(load, "CLEAR", value) || !get(receiver, "_clearColor", target) || !call(method, pass, {arg(4), value, colorStore, target}, ignored)) return false;
        } else if (!get(load, "LOAD", value) || !call(method, pass, {arg(4), value, colorStore}, ignored))
            return false;
        if (!get(configs, "colorName", value)) return false;
        if (arg(4)->StrictEquals(value)) {
            if (!get(configs, "depthStencilName", value)) return false;
            if (!arg(5)->StrictEquals(value) && (!get(runtime, "warn", method) || !call(method, undefined(), {key("Default framebuffer cannot use custom depth stencil buffer")}, ignored))) return false;
        }
        if (!get(camera, "clearFlag", flag) || !get(clear, "DEPTH_STENCIL", mask) || !bitwise_native_pointer_values(flag, mask, false, value) || !get(pass, "addDepthStencil", method)) return false;
        if (truth(value)) {
            Value depth, stencil;
            if (!get(load, "CLEAR", value) || !get(camera, "clearDepth", depth) || !get(camera, "clearStencil", stencil) || !get(camera, "clearFlag", flag) || !get(clear, "DEPTH_STENCIL", mask) || !bitwise_native_pointer_values(flag, mask, false, mask) || !call(method, pass, {arg(5), value, arg(6), depth, stencil, mask}, ignored)) return false;
        } else if (!get(load, "LOAD", value) || !call(method, pass, {arg(5), value, arg(6)}, ignored))
            return false;
        if (!get(configs, "enableMainLightShadowMap", value)) return false;
        if (truth(value) && (!templateSuffix("ShadowMap", arg(2), value) || !dynamic(pass, "addTexture", {value, key("cc_shadowMap")}, ignored))) return false;
        Value queue, a, b;
        return get(pass, "addQueue", method) && get(hints, "NONE", value) && call(method, pass, {value}, queue) && get(queue, "addScene", method) && get(flags, "OPAQUE", a) && get(flags, "MASK", b) && bitwise_native_pointer_values(a, b, true, value) && call(method, queue, {camera, value, truth(arg(7)) ? arg(7) : undefined(), truth(arg(8)) ? arg(8) : undefined()}, ignored);
    }
    if (kind == BUILTIN_FORWARD_MULTIPLE) {
        Value pass, first, lighting, viewport;
        if (!get(arg(1), "enableSingleForwardPass", value) || !assertValue(v8::Boolean::New(isolate(), !truth(value))) || !dynamic(arg(0), "addRenderPass", {arg(4), arg(5), key("default")}, pass) || !set(pass, "name", key("ForwardPass")) || !get(receiver, "forwardLighting", lighting) || !dynamic(lighting, "isMultipleLightPassesNeeded", {}, value)) return false;
        if (truth(value)) {
            if (!get(store, "STORE", first)) return false;
        } else
            first = arg(9);
        if (!dynamic(receiver, "_buildForwardMainLightPass", {pass, arg(1), arg(2), arg(3), arg(7), arg(8), first, arg(6)}, ignored) || !get(receiver, "forwardLighting", lighting) || !get(lighting, "addLightPasses", method) || !get(receiver, "_viewport", viewport)) return false;
        return call(method, lighting, {arg(7), arg(8), arg(9), arg(2), arg(4), arg(5), arg(3), viewport, arg(0), pass}, result);
    }
    if (kind == BUILTIN_FORWARD_SINGLE) {
        Value pass, light, colorName, depthName, sample, storeOp;
        if (!get(arg(2), "enableSingleForwardPass", value) || !assertValue(value)) return false;
        if (truth(arg(5))) {
            if (!templateSuffix("MsaaRadiance", arg(3), colorName) || !templateSuffix("MsaaDepthStencil", arg(3), depthName) || !get(arg(2), "settings", value) || !get(value, "msaa", value) || !get(value, "sampleCount", sample) || !dynamic(arg(0), "addMultisampleRenderPass", {arg(6), arg(7), sample, v8::Integer::New(isolate(), 0), key("default")}, pass) || !set(pass, "name", key("MsaaForwardPass")) || !get(store, "DISCARD", storeOp) || !dynamic(receiver, "_buildForwardMainLightPass", {pass, arg(2), arg(3), arg(4), colorName, depthName, storeOp, arg(8)}, ignored) || !dynamic(pass, "resolveRenderTarget", {colorName, arg(9)}, ignored)) return false;
        } else if (!dynamic(arg(0), "addRenderPass", {arg(6), arg(7), key("default")}, pass) || !set(pass, "name", key("ForwardPass")) || !dynamic(receiver, "_buildForwardMainLightPass", {pass, arg(2), arg(3), arg(4), arg(9), arg(10), arg(11), arg(8)}, ignored))
            return false;
        if (!assertValue(v8::Boolean::New(isolate(), !pass->IsUndefined())) || !get(receiver, "forwardLighting", light) || !get(light, "addLightQueues", method) || !get(arg(1), "mobileMaxSpotLightShadowMaps", value) || !call(method, light, {pass, arg(4), value}, ignored)) return false;
        result = pass;
        return true;
    }
    if (kind == BUILTIN_FORWARD_RADIANCE) {
        Value clearColor, viewport, pass, enabled, storeOp = radianceStore;
        if (!get(arg(4), "clearColor", clearColor)) return false;
        for (const auto* channel : {"x", "y", "z", "w"})
            if (!get(receiver, "_clearColor", other) || !get(clearColor, channel, value) || !set(other, channel, value)) return false;
        if (!get(arg(4), "viewport", viewport)) return false;
        struct Coordinate {
            const char* target;
            const char* source;
            Value scale;
            bool clamp;
        };
        for (const auto& entry : {Coordinate{"left", "x", arg(5), false}, {"top", "y", arg(6), false}, {"width", "width", arg(5), true}, {"height", "height", arg(6), true}}) {
            Value target, math, maximum, roundOwner, round;
            if (!get(receiver, "_viewport", target)) return false;
            if (entry.clamp && (!get(context()->Global(), "Math", math) || !get(math, "max", maximum))) return false;
            if (!get(context()->Global(), "Math", roundOwner) || !get(roundOwner, "round", round) || !get(viewport, entry.source, value) || !multiply_native_pointer_values(value, entry.scale, value) || !call(round, roundOwner, {value}, value)) return false;
            if (entry.clamp && !call(maximum, math, {value, v8::Integer::New(isolate(), 1)}, value)) return false;
            if (!set(target, entry.target, value)) return false;
        }
        enabled = v8::False(isolate());
        if (!truth(arg(10)) && !get(arg(2), "enableMSAA", enabled)) return false;
        Value condition = v8::True(isolate());
        if (truth(enabled) && !get(arg(2), "enableSingleForwardPass", condition)) return false;
        if (!assertValue(condition) || !get(arg(2), "enableSingleForwardPass", value)) return false;
        if (truth(value)) {
            if (!dynamic(receiver, "_addForwardSingleRadiancePass", {arg(0), arg(1), arg(2), arg(3), arg(4), enabled, arg(5), arg(6), arg(7), arg(8), arg(9), storeOp}, pass)) return false;
        } else if (!dynamic(receiver, "_addForwardMultipleRadiancePasses", {arg(0), arg(2), arg(3), arg(4), arg(5), arg(6), arg(7), arg(8), arg(9), storeOp}, pass))
            return false;
        if (!get(arg(2), "enableMainLightPlanarShadowMap", value)) return false;
        if (truth(value) && !dynamic(receiver, "_addPlanarShadowQueue", {arg(4), arg(7), pass}, ignored)) return false;
        Value queue, mask, blend;
        if (!get(flags, "BLEND", blend) || !get(arg(4), "geometryRenderer", value) || !get(flags, truth(value) ? "GEOMETRY" : "NONE", mask) || !bitwise_native_pointer_values(blend, mask, true, mask) || !get(pass, "addQueue", method) || !get(hints, "BLEND", value) || !call(method, pass, {value}, queue) || !dynamic(queue, "addScene", {arg(4), mask, truth(arg(7)) ? arg(7) : undefined()}, ignored)) return false;
        result = pass;
        return true;
    }
    return fail("Unknown builtin forward operation");
}
bool builtinRenderCall(Method kind, Object data, Value receiver, const Arguments& arguments, Value& result) {
    const auto arg = [&](size_t i) -> Value { return i < arguments.size() ? arguments[i] : undefined(); };
    Value runtime, value, other, method, ignored;
    if (kind == BUILTIN_RENDER_COMPARE) {
        Value a, b;
        return dynamic(arg(0), "getRenderOrder", {}, a) && dynamic(arg(1), "getRenderOrder", {}, b) && subtract_native_pointer_values(a, b, result);
    }
    if (!data->Get(context(), 1).ToLocal(&runtime)) return false;
    if (kind == BUILTIN_RENDER_FORWARD) {
        Value compare, configs, cameraConfigs, last = undefined();
        if (!get(arg(3), "sort", method) || !make(BUILTIN_RENDER_COMPARE, "", 2, {}, compare) || !call(method, arg(3), {compare}, ignored)) return false;
        const auto state = v8::Object::New(isolate());
        if (!state->CreateDataProperty(context(), key("colorName"), key("")).FromMaybe(false) || !state->CreateDataProperty(context(), key("depthStencilName"), key("")).FromMaybe(false)) return false;
        if (!each(arg(3), [&](Value pass) {
                if (!get(pass, "setup", value)) return false;
                return !truth(value) || (get(pass, "setup", method) && get(receiver, "_configs", configs) && get(receiver, "_cameraConfigs", cameraConfigs) && call(method, pass, {arg(0), configs, cameraConfigs, arg(1), state, last}, last));
            })) return false;
        return get(runtime, "assert", method) && get(receiver, "_cameraConfigs", cameraConfigs) && get(cameraConfigs, "remainingPasses", value) && call(method, undefined(), {v8::Boolean::New(isolate(), value->StrictEquals(v8::Integer::New(isolate(), 0)))}, ignored);
    }
    if (kind == BUILTIN_RENDER_UI) {
        Value rendering, flags, sceneFlags, hints, queue;
        if (!get(runtime, "assert", method) || !call(method, undefined(), {v8::Boolean::New(isolate(), truth(arg(5)))}, ignored) || !get(runtime, "rendering", rendering) || !get(rendering, "SceneFlags", sceneFlags) || !get(sceneFlags, "UI", flags) || !get(arg(2), "enableProfiler", value)) return false;
        if (truth(value)) {
            if (!get(rendering, "SceneFlags", sceneFlags) || !get(sceneFlags, "PROFILER", value) || !bitwise_native_pointer_values(flags, value, true, flags) || !set(arg(5), "showStatistics", v8::True(isolate()))) return false;
        }
        if (!get(arg(5), "addQueue", method) || !get(rendering, "QueueHint", hints) || !get(hints, "BLEND", value) || !call(method, arg(5), {value, key("default"), key("default")}, queue) || !dynamic(queue, "addScene", {arg(3), flags}, ignored)) return false;
        result = arg(5);
        return true;
    }
    Value camera = arg(1), pipeline = arg(0), width, height, colorName, depthName, viewport, clearColor, pass, types, clearFlags, load, store, hints, sceneFlags;
    if (!get(runtime, "types", types) || !get(types, "clear", clearFlags) || !get(types, "load", load) || !get(types, "store", store) || !get(runtime, "queue", hints) || !get(runtime, "sceneFlags", sceneFlags)) return false;
    for (const auto& entry : {std::pair<const char*, Value*>{"width", &width}, {"height", &height}}) {
        Value math, maximum, floorOwner, floor, window;
        if (!get(context()->Global(), "Math", math) || !get(math, "max", maximum) || !get(context()->Global(), "Math", floorOwner) || !get(floorOwner, "floor", floor) || !get(camera, "window", window) || !get(window, entry.first, value) || !call(floor, floorOwner, {value}, value) || !call(maximum, math, {value, v8::Integer::New(isolate(), 1)}, *entry.second)) return false;
    }
    if (!get(receiver, "_cameraConfigs", value) || !get(value, "colorName", colorName) || !get(receiver, "_cameraConfigs", value) || !get(value, "depthStencilName", depthName) || !get(camera, "viewport", viewport)) return false;
    struct Coordinate {
        const char* target;
        const char* source;
        Value scale;
        bool clamp;
    };
    for (const auto& entry : {Coordinate{"left", "x", width, false}, {"top", "y", height, false}, {"width", "width", width, true}, {"height", "height", height, true}}) {
        Value target, math, maximum, roundOwner, round;
        if (!get(receiver, "_viewport", target)) return false;
        if (entry.clamp) {
            if (!get(context()->Global(), "Math", math) || !get(math, "max", maximum)) return false;
        }
        if (!get(context()->Global(), "Math", roundOwner) || !get(roundOwner, "round", round) || !get(viewport, entry.source, value) || !multiply_native_pointer_values(value, entry.scale, value) || !call(round, roundOwner, {value}, value)) return false;
        if (entry.clamp && !call(maximum, math, {value, v8::Integer::New(isolate(), 1)}, value)) return false;
        if (!set(target, entry.target, value)) return false;
    }
    if (!get(camera, "clearColor", clearColor)) return false;
    for (const auto* channel : {"x", "y", "z", "w"})
        if (!get(receiver, "_clearColor", other) || !get(clearColor, channel, value) || !set(other, channel, value)) return false;
    if (!dynamic(pipeline, "addRenderPass", {width, height, key("default")}, pass)) return false;
    Value flag, color, stencil, mask, loadValue, storeValue;
    int32_t stencilValue;
    if (!get(camera, "clearFlag", flag) || !get(clearFlags, "COLOR", color) || !get(clearFlags, "STENCIL", stencil) || !stencil->Int32Value(context()).To(&stencilValue) || !bitwise_native_pointer_values(color, v8::Integer::New(isolate(), static_cast<int32_t>(static_cast<uint32_t>(stencilValue) << 1U)), true, mask) || !bitwise_native_pointer_values(flag, mask, false, value) || !get(pass, "addRenderTarget", method)) return false;
    if (truth(value)) {
        if (!get(load, "CLEAR", loadValue) || !get(store, "STORE", storeValue) || !get(receiver, "_clearColor", value) || !call(method, pass, {colorName, loadValue, storeValue, value}, ignored)) return false;
    } else if (!get(load, "LOAD", loadValue) || !get(store, "STORE", storeValue) || !call(method, pass, {colorName, loadValue, storeValue}, ignored))
        return false;
    if (!get(camera, "clearFlag", flag) || !get(clearFlags, "DEPTH_STENCIL", mask) || !bitwise_native_pointer_values(flag, mask, false, value) || !get(pass, "addDepthStencil", method)) return false;
    if (truth(value)) {
        Value depth, stencil;
        if (!get(load, "CLEAR", loadValue) || !get(store, "DISCARD", storeValue) || !get(camera, "clearDepth", depth) || !get(camera, "clearStencil", stencil) || !get(camera, "clearFlag", flag) || !get(clearFlags, "DEPTH_STENCIL", mask) || !bitwise_native_pointer_values(flag, mask, false, mask) || !call(method, pass, {depthName, loadValue, storeValue, depth, stencil, mask}, ignored)) return false;
    } else if (!get(load, "LOAD", loadValue) || !get(store, "DISCARD", storeValue) || !call(method, pass, {depthName, loadValue, storeValue}, ignored))
        return false;
    Value queue, flags;
    if (!get(pass, "setViewport", method) || !get(receiver, "_viewport", value) || !call(method, pass, {value}, ignored) || !get(pass, "addQueue", method) || !get(hints, "OPAQUE", value) || !call(method, pass, {value}, queue) || !get(queue, "addScene", method) || !get(sceneFlags, "OPAQUE", value) || !call(method, queue, {camera, value}, ignored) || !get(sceneFlags, "BLEND", value) || !get(sceneFlags, "UI", other) || !bitwise_native_pointer_values(value, other, true, flags) || !get(receiver, "_cameraConfigs", value) || !get(value, "enableProfiler", value)) return false;
    if (truth(value) && (!get(sceneFlags, "PROFILER", value) || !bitwise_native_pointer_values(flags, value, true, flags) || !set(pass, "showStatistics", v8::True(isolate())))) return false;
    return get(pass, "addQueue", method) && get(hints, "BLEND", value) && call(method, pass, {value}, queue) && dynamic(queue, "addScene", {camera, flags}, ignored);
}
bool builtinCameraCall(Method kind, Object data, Value receiver, const Arguments& arguments, Value& result) {
    const auto arg = [&](size_t i) -> Value { return i < arguments.size() ? arguments[i] : undefined(); };
    const auto capture = [&](uint32_t index, Value& value) { return data->Get(context(), index).ToLocal(&value); };
    Value value, other, method, ignored;
    if (kind == BUILTIN_PASS_ORDER) {
        Value operation, constructor;
        if (!capture(2, operation)) return false;
        const auto order = operation.As<v8::Int32>()->Value();
        if (order >= 0) {
            result = operation;
            return true;
        }
        return capture(3, constructor) && get(constructor, order == -1 ? "ConfigOrder" : "RenderOrder", result);
    }
    if (kind == BUILTIN_PASS_COMPARE) {
        Value a, b;
        return dynamic(arg(0), "getConfigOrder", {}, a) && dynamic(arg(1), "getConfigOrder", {}, b) && subtract_native_pointer_values(a, b, result);
    }
    if (kind == BUILTIN_PASS_CONFIG) {
        Value runtime, operation, configs = arg(2), pipeline = arg(1), camera = arg(0), settings, current;
        if (!capture(1, runtime) || !capture(2, operation)) return false;
        const auto op = operation.As<v8::Int32>()->Value();
        const auto increment = [&] { return get(configs, "remainingPasses", value) && increment_native_pointer_value(value, value) && set(configs, "remainingPasses", value); };
        if (op == 0) {
            for (const auto& entry : {std::pair<const char*, bool>{"enableMainLightShadowMap", false}, {"enableMainLightPlanarShadowMap", true}}) {
                if (!get(pipeline, "shadowEnabled", value)) return false;
                if (truth(value)) {
                    if (!get(pipeline, "usePlanarShadow", value)) return false;
                    if (!entry.second) value = v8::Boolean::New(isolate(), !truth(value));
                }
                if (truth(value)) {
                    if (!get(camera, "scene", current)) return false;
                    value = v8::Boolean::New(isolate(), truth(current));
                }
                if (truth(value)) {
                    if (!get(camera, "scene", current) || !get(current, "mainLight", current)) return false;
                    value = v8::Boolean::New(isolate(), truth(current));
                }
                if (truth(value) && (!get(camera, "scene", value) || !get(value, "mainLight", value) || !get(value, "shadowEnabled", value))) return false;
                if (!set(configs, entry.first, value)) return false;
            }
            Value usage, expected;
            if (!get(configs, "isMainGameWindow", value) || !get(runtime, "usage", usage)) return false;
            for (const auto* name : {"SCENE_VIEW", "GAME_VIEW", "PREVIEW"}) {
                if (truth(value)) break;
                if (!get(camera, "cameraUsage", current) || !get(usage, name, expected)) return false;
                value = v8::Boolean::New(isolate(), current->StrictEquals(expected));
            }
            if (!set(configs, "enablePlanarReflectionProbe", value) || !get(configs, "settings", settings) || !get(settings, "msaa", value) || !get(value, "enabled", value)) return false;
            if (truth(value)) {
                if (!get(pipeline, "isWebGL2", current)) return false;
                value = v8::Boolean::New(isolate(), !truth(current));
                if (!truth(value)) {
                    int order;
                    bool unordered;
                    if (!get(configs, "remainingPasses", current) || !compare_native_pointer_values(current, v8::Integer::New(isolate(), 0), order, unordered)) return false;
                    value = v8::Boolean::New(isolate(), !unordered && order > 0);
                    if (!truth(value)) {
                        if (!get(runtime, "macro", current) || !get(current, "ENABLE_WEBGL_ANTIALIAS", value)) return false;
                        value = v8::Boolean::New(isolate(), !truth(value));
                        if (truth(value) && !get(current, "ENABLE_TRANSPARENT_CANVAS", value)) return false;
                    }
                }
            }
            for (const auto& entry : {std::pair<Value, const char*>{configs, "enableStoreSceneDepth"}, {pipeline, "isWebGL1"}}) {
                if (!truth(value)) break;
                if (!get(entry.first, entry.second, current)) return false;
                value = v8::Boolean::New(isolate(), !truth(current));
            }
            if (!set(configs, "enableMSAA", value) || !get(pipeline, "isMobile", value)) return false;
            if (!truth(value) && !get(configs, "enableMSAA", value)) return false;
            return set(configs, "enableSingleForwardPass", value) && increment();
        }
        if (op == 1) {
            Value bloom, types, actual, expected;
            if (!get(configs, "settings", settings) || !get(settings, "bloom", bloom) || !get(runtime, "bloomType", types) || !get(bloom, "type", actual) || !get(types, "KawaseDualFilter", expected)) return false;
            bool valid = actual->StrictEquals(expected);
            if (valid) {
                if (!get(bloom, "kawaseFilterMaterial", value)) return false;
                valid = truth(value);
            }
            if (!valid) {
                if (!get(bloom, "type", actual) || !get(types, "MipmapFilter", expected)) return false;
                valid = actual->StrictEquals(expected);
                if (valid) {
                    if (!get(bloom, "mipmapFilterMaterial", value)) return false;
                    valid = truth(value);
                }
            }
            if (!get(bloom, "enabled", value)) return false;
            if (truth(value)) value = v8::Boolean::New(isolate(), valid);
            if (!set(configs, "enableBloom", value) || !get(configs, "enableBloom", value)) return false;
        } else if (op == 2) {
            if (!get(configs, "settings", settings) || !get(settings, "colorGrading", value) || !get(value, "enabled", value)) return false;
            for (const auto* field : {"material", "colorGradingMap"}) {
                if (!truth(value)) break;
                if (!get(settings, "colorGrading", current) || !get(current, field, current)) return false;
                value = v8::Boolean::New(isolate(), truth(current));
            }
            if (!set(configs, "enableColorGrading", value) || !get(configs, "enableHDR", value)) return false;
            if (!truth(value) && !get(configs, "enableColorGrading", value)) return false;
            if (!set(configs, "enableToneMapping", value) || !get(configs, "enableToneMapping", value)) return false;
        } else {
            const bool fsr = op == 4;
            const auto* name = fsr ? "fsr" : "fxaa";
            if (!get(configs, "settings", settings) || !get(settings, name, value) || !get(value, "enabled", value)) return false;
            if (truth(value)) {
                if (!get(configs, "settings", settings) || !get(settings, name, current) || !get(current, "material", current)) return false;
                value = v8::Boolean::New(isolate(), truth(current));
            }
            if (fsr && truth(value) && !get(configs, "enableShadingScale", value)) return false;
            if (fsr && truth(value)) {
                int order;
                bool unordered;
                if (!get(configs, "shadingScale", current) || !compare_native_pointer_values(current, v8::Integer::New(isolate(), 1), order, unordered)) return false;
                value = v8::Boolean::New(isolate(), !unordered && order < 0);
            }
            if (!set(configs, fsr ? "enableFSR" : "enableFXAA", value) || !get(configs, fsr ? "enableFSR" : "enableFXAA", value)) return false;
        }
        return !truth(value) || increment();
    }
    if (kind == BUILTIN_BLOOM_TEXTURE) {
        const auto descriptor = v8::Object::New(isolate());
        if (!descriptor->CreateDataProperty(context(), key("name"), arg(1)).FromMaybe(false) || !descriptor->CreateDataProperty(context(), key("width"), arg(2)).FromMaybe(false) || !descriptor->CreateDataProperty(context(), key("height"), arg(3)).FromMaybe(false) || !dynamic(arg(0), "addRenderTarget", {arg(1), arg(4), arg(2), arg(3)}, ignored)) return false;
        result = descriptor;
        return true;
    }
    if (kind == BUILTIN_PASS_RESIZE) {
        Value runtime, operation, configs = arg(2), pipeline = arg(0), pipelineConfigs = arg(1), settings, id, types, formats, flags, residency, rendering;
        if (!capture(1, runtime) || !capture(2, operation)) return false;
        if (operation.As<v8::Int32>()->Value() == 1) {
            Value bloom, width, height, format, types, actual, expected;
            if (!get(configs, "enableBloom", value)) return false;
            if (!truth(value)) return true;
            if (!get(configs, "width", width) || !get(configs, "height", height) || !get(configs, "settings", settings) || !get(settings, "bloom", bloom) || !get(arg(3), "renderWindowId", id) || !get(configs, "radianceFormat", format) || !get(bloom, "type", actual) || !get(runtime, "bloomType", types) || !get(types, "KawaseDualFilter", expected)) return false;
            if (actual->StrictEquals(expected)) {
                Value bloomWidth, bloomHeight, count;
                if (!get(configs, "width", bloomWidth) || !get(configs, "height", bloomHeight)) return false;
                for (double index = 0;; ++index) {
                    if (!get(bloom, "iterations", count) || !add_native_pointer_values(count, v8::Integer::New(isolate(), 1), count)) return false;
                    if (v8::Number::New(isolate(), index)->StrictEquals(count)) return true;
                    Value name, suffix;
                    if (!builtinRoundedSize(bloomWidth, v8::Integer::New(isolate(), 2), true, bloomWidth) || !builtinRoundedSize(bloomHeight, v8::Integer::New(isolate(), 2), true, bloomHeight) || !get(pipeline, "addRenderTarget", method) || !templateSuffix("BloomTex", id, name) || !templateSuffix("_", v8::Number::New(isolate(), index), suffix)) return false;
                    name = v8::String::Concat(isolate(), name.As<v8::String>(), suffix.As<v8::String>());
                    if (!call(method, pipeline, {name, format, bloomWidth, bloomHeight}, ignored)) return false;
                }
            }
            if (!get(bloom, "type", actual) || !get(types, "MipmapFilter", expected)) return false;
            if (!actual->StrictEquals(expected)) return true;
            Value iterations;
            if (!get(bloom, "iterations", iterations)) return false;
            const auto texture = [&](const char* field, const char* prefix, Value index, Value scale, bool resize, bool array) {
                Value destination, name, suffix, textureWidth = width, textureHeight = height, descriptor;
                if (array && !get(receiver, field, destination)) return false;
                if (!get(receiver, "createTexture", method) || !templateSuffix(prefix, id, name)) return false;
                if (array) {
                    if (!templateSuffix("", index, suffix)) return false;
                    name = v8::String::Concat(isolate(), name.As<v8::String>(), suffix.As<v8::String>());
                }
                if (resize && (!builtinRoundedSize(width, scale, false, textureWidth) || !builtinRoundedSize(height, scale, false, textureHeight))) return false;
                if (!call(method, receiver, {pipeline, name, textureWidth, textureHeight, format}, descriptor)) return false;
                return array ? set(destination, index, descriptor) : set(receiver, field, descriptor);
            };
            for (double index = 0;; ++index) {
                Value count, bound, scale, math, power, exponent;
                int order;
                bool unordered;
                const auto current = v8::Number::New(isolate(), index);
                if (!add_native_pointer_values(iterations, v8::Integer::New(isolate(), 1), count)) return false;
                if (current->StrictEquals(count)) break;
                if (!compare_native_pointer_values(current, iterations, order, unordered)) return false;
                if (!unordered && order < 0) {
                    if (!get(context()->Global(), "Math", math) || !get(math, "pow", power) || !call(power, math, {v8::Number::New(isolate(), 0.5), v8::Number::New(isolate(), index + 2)}, scale) || !texture("_bloomDownSampleTexDescs", "DownSampleColor", current, scale, true, true)) return false;
                }
                if (!subtract_native_pointer_values(iterations, v8::Integer::New(isolate(), 1), bound) || !compare_native_pointer_values(current, bound, order, unordered)) return false;
                if (!unordered && order < 0) {
                    if (!get(context()->Global(), "Math", math) || !get(math, "pow", power) || !subtract_native_pointer_values(iterations, current, exponent) || !subtract_native_pointer_values(exponent, v8::Integer::New(isolate(), 1), exponent) || !call(power, math, {v8::Number::New(isolate(), 0.5), exponent}, scale) || !texture("_bloomUpSampleTexDescs", "UpSampleColor", current, scale, true, true)) return false;
                }
            }
            return texture("_originalColorDesc", "OriginalColor", undefined(), undefined(), false, false) && texture("_prefilterTexDesc", "PrefilterColor", undefined(), v8::Number::New(isolate(), 0.5), true, false);
        }
        if (operation.As<v8::Int32>()->Value() == 2) {
            if (!get(configs, "enableColorGrading", value)) return false;
            if (!truth(value)) return true;
            if (!get(runtime, "assert", method) || !get(configs, "settings", value) || !get(value, "colorGrading", value) || !get(value, "material", value) || !call(method, undefined(), {v8::Boolean::New(isolate(), truth(value))}, ignored) || !get(configs, "settings", value) || !get(value, "colorGrading", value) || !get(value, "material", value) || !get(value, "setProperty", method) || !get(configs, "settings", other) || !get(other, "colorGrading", other) || !get(other, "colorGradingMap", other)) return false;
            return call(method, value, {key("colorGradingMap"), other}, ignored);
        }
        Value width, height;
        if (!get(runtime, "rendering", rendering) || !get(rendering, "ResourceFlags", flags) || !get(rendering, "ResourceResidency", residency) || !get(arg(3), "renderWindowId", id) || !get(configs, "settings", settings) || !get(runtime, "types", types) || !get(types, "format", formats)) return false;
        for (int axis = 0; axis < 2; ++axis) {
            auto& dimension = axis == 0 ? width : height;
            if (!get(configs, "enableShadingScale", value)) return false;
            if (truth(value)) {
                Value math, max, floorOwner, floor;
                if (!get(context()->Global(), "Math", math) || !get(math, "max", max) || !get(context()->Global(), "Math", floorOwner) || !get(floorOwner, "floor", floor) || !get(configs, "shadingScale", value) || !multiply_native_pointer_values(arg(5 + axis), value, dimension) || !call(floor, floorOwner, {dimension}, dimension) || !call(max, math, {dimension, v8::Integer::New(isolate(), 1)}, dimension)) return false;
            } else
                dimension = arg(5 + axis);
        }
        if (!get(configs, "enableMSAA", value)) return false;
        if (truth(value)) {
            if (!get(configs, "enableHDR", value)) return false;
            const bool hdr = truth(value);
            for (int depth = 0; depth < 2; ++depth) {
                Value textureName, textureType, format, sampleCount, attachment, memory;
                if (!get(pipeline, "addTexture", method) || !templateSuffix(depth ? "MsaaDepthStencil" : "MsaaRadiance", id, textureName) || !get(types, "texture", textureType) || !get(textureType, "TEX2D", textureType)) return false;
                if (depth || !hdr) {
                    if (!get(formats, depth ? "DEPTH_STENCIL" : "RGBA8", format)) return false;
                } else if (!get(configs, "radianceFormat", format))
                    return false;
                if (!get(settings, "msaa", sampleCount) || !get(sampleCount, "sampleCount", sampleCount) || !get(flags, depth ? "DEPTH_STENCIL_ATTACHMENT" : "COLOR_ATTACHMENT", attachment) || !get(residency, "MEMORYLESS", memory)) return false;
                const auto one = v8::Integer::New(isolate(), 1);
                if (!call(method, pipeline, {textureName, textureType, format, width, height, one, one, one, sampleCount, attachment, memory}, ignored)) return false;
            }
        }
        const auto shadow = [&](const char* prefix, Value suffix, bool depth) {
            Value targetName, format, size, x, y;
            if (!get(pipeline, depth ? "addDepthStencil" : "addRenderTarget", method) || !templateSuffix(prefix, suffix, targetName)) return false;
            if (depth) {
                if (!get(formats, "DEPTH_STENCIL", format)) return false;
            } else if (!get(pipelineConfigs, "shadowMapFormat", format))
                return false;
            return get(pipelineConfigs, "shadowMapSize", size) && get(size, "x", x) && get(pipelineConfigs, "shadowMapSize", size) && get(size, "y", y) && call(method, pipeline, {targetName, format, x, y}, ignored);
        };
        if (!shadow("ShadowMap", id, false) || !shadow("ShadowDepth", id, true) || !get(configs, "enableSingleForwardPass", value)) return false;
        if (!truth(value)) return true;
        Value count;
        if (!get(pipelineConfigs, "mobileMaxSpotLightShadowMaps", count)) return false;
        for (double index = 0; !v8::Number::New(isolate(), index)->StrictEquals(count); ++index)
            if (!shadow("SpotShadowMap", v8::Number::New(isolate(), index), false) || !shadow("SpotShadowDepth", v8::Number::New(isolate(), index), true)) return false;
        return true;
    }
    if (kind == BUILTIN_CAMERA_PREVIEW) {
        Value runtime, usage, current, expected;
        if (!capture(1, runtime) || !get(runtime, "usage", usage) || !get(arg(0), "cameraUsage", current) || !get(usage, "SCENE_VIEW", expected)) return false;
        bool editor = current->StrictEquals(expected);
        if (!editor) {
            if (!get(arg(0), "cameraUsage", current) || !get(usage, "PREVIEW", expected)) return false;
            editor = current->StrictEquals(expected);
        }
        if (editor) {
            if (!get(runtime, "rendering", value) || !dynamic(value, "getEditorPipelineSettings", {}, value)) return false;
            if (!truth(value) && !get(runtime, "defaultSettings", value)) return false;
        } else {
            if (!get(arg(0), "pipelineSettings", value)) return false;
            if (truth(value)) {
                if (!get(arg(0), "pipelineSettings", value)) return false;
            } else if (!get(runtime, "defaultSettings", value))
                return false;
        }
        return set(arg(1), "settings", value);
    }
    if (kind == BUILTIN_CAMERA_PASSES) {
        Value runtime, passes, settings, original, length;
        if (!capture(1, runtime) || !get(receiver, "_passBuilders", passes) || !set(passes, "length", v8::Integer::New(isolate(), 0)) || !get(arg(0), "settings", settings) || !get(settings, "_passes", original)) return false;
        if (truth(original)) {
            if (!get(settings, "_passes", original) || !each(original, [&](Value pass) { return dynamic(passes, "push", {pass}, ignored); }) || !get(runtime, "assert", method) || !get(passes, "length", length) || !get(settings, "_passes", original) || !get(original, "length", original) || !call(method, undefined(), {v8::Boolean::New(isolate(), length->StrictEquals(original))}, ignored)) return false;
        }
        if (!get(passes, "push", method) || !get(receiver, "_forwardPass", value) || !call(method, passes, {value}, ignored)) return false;
        for (const auto& entry : {std::pair<const char*, const char*>{"bloom", "_bloomPass"}, {"toneMapping", "_toneMappingPass"}, {"fxaa", "_fxaaPass"}, {"fsr", "_fsrPass"}, {"ui", "_uiPass"}}) {
            if (std::string(entry.first) != "toneMapping" && std::string(entry.first) != "ui") {
                if (!get(settings, entry.first, value) || !get(value, "enabled", value)) return false;
                if (!truth(value)) continue;
            }
            if (!get(passes, "push", method) || !get(receiver, entry.second, value) || !call(method, passes, {value}, ignored)) return false;
        }
        return true;
    }
    if (kind == BUILTIN_CAMERA_SETUP) {
        Value passes, compare;
        if (!dynamic(receiver, "_setupPipelinePreview", {arg(1), arg(3)}, ignored) || !dynamic(receiver, "_preparePipelinePasses", {arg(3)}, ignored) || !get(receiver, "_passBuilders", passes) || !get(passes, "sort", method) || !make(BUILTIN_PASS_COMPARE, "", 2, {}, compare) || !call(method, passes, {compare}, ignored) || !dynamic(receiver, "_setupBuiltinCameraConfigs", {arg(0), arg(1), arg(2), arg(3)}, ignored) || !get(receiver, "_passBuilders", passes)) return false;
        return each(passes, [&](Value pass) {
            if (!get(pass, "configCamera", value)) return false;
            return !truth(value) || dynamic(pass, "configCamera", {arg(1), arg(2), arg(3)}, ignored);
        });
    }
    if (kind == BUILTIN_CAMERA_CONFIG) {
        Value runtime, usage, window, actual, expected, configs = arg(3), settings, types, formats, pipelineConfigs = arg(2), camera = arg(1), pipeline = arg(0);
        if (!capture(1, runtime) || !get(runtime, "usage", usage) || !get(camera, "window", window) || !get(camera, "cameraUsage", actual) || !get(usage, "GAME", expected)) return false;
        bool main = actual->StrictEquals(expected);
        if (main) {
            if (!get(window, "swapchain", value)) return false;
            main = truth(value);
        }
        bool game = main;
        if (!game) {
            if (!get(camera, "cameraUsage", actual) || !get(usage, "GAME_VIEW", expected)) return false;
            game = actual->StrictEquals(expected);
        }
        if (!set(configs, "isMainGameWindow", v8::Boolean::New(isolate(), main))) return false;
        for (const auto* name : {"renderWindowId", "colorName", "depthStencilName"})
            if (!get(window, name, value) || !set(configs, name, value)) return false;
        if (!get(camera, "visibility", actual) || !get(runtime, "types", types) || !get(types, "layers", value) || !get(value, "Enum", value) || !get(value, "DEFAULT", expected) || !bitwise_native_pointer_values(actual, expected, false, value) || !set(configs, "enableFullPipeline", v8::Boolean::New(isolate(), !value->StrictEquals(v8::Integer::New(isolate(), 0)))) || !get(pipeline, "profiler", value)) return false;
        if (truth(value)) value = v8::Boolean::New(isolate(), game);
        if (!set(configs, "enableProfiler", value) || !set(configs, "remainingPasses", v8::Integer::New(isolate(), 0)) || !get(configs, "settings", settings) || !get(settings, "shadingScale", value) || !set(configs, "shadingScale", value) || !get(configs, "settings", settings) || !get(settings, "enableShadingScale", value)) return false;
        if (truth(value)) {
            if (!get(configs, "shadingScale", actual)) return false;
            value = v8::Boolean::New(isolate(), !actual->StrictEquals(v8::Integer::New(isolate(), 1)));
        }
        if (!set(configs, "enableShadingScale", value)) return false;
        for (const auto& axis : {std::pair<const char*, const char*>{"width", "nativeWidth"}, {"height", "nativeHeight"}}) {
            // Resolve Math methods before reading the dimension, as in the
            // original nested Math.max(Math.floor(...), 1) expression.
            Value math, max, floorOwner, floor;
            if (!get(context()->Global(), "Math", math) || !get(math, "max", max) || !get(context()->Global(), "Math", floorOwner) || !get(floorOwner, "floor", floor) || !get(window, axis.first, value) || !call(floor, floorOwner, {value}, value) || !call(max, math, {value, v8::Integer::New(isolate(), 1)}, value) || !set(configs, axis.second, value)) return false;
        }
        for (const auto& axis : {std::pair<const char*, const char*>{"width", "nativeWidth"}, {"height", "nativeHeight"}}) {
            if (!get(configs, "enableShadingScale", value)) return false;
            if (truth(value)) {
                Value math, max, floorOwner, floor;
                if (!get(context()->Global(), "Math", math) || !get(math, "max", max) || !get(context()->Global(), "Math", floorOwner) || !get(floorOwner, "floor", floor) || !get(configs, axis.second, actual) || !get(configs, "shadingScale", expected) || !multiply_native_pointer_values(actual, expected, value) || !call(floor, floorOwner, {value}, value) || !call(max, math, {value, v8::Integer::New(isolate(), 1)}, value)) return false;
            } else if (!get(configs, axis.second, value))
                return false;
            if (!set(configs, axis.first, value)) return false;
        }
        if (!get(configs, "enableFullPipeline", value)) return false;
        if (truth(value) && !get(pipelineConfigs, "useFloatOutput", value)) return false;
        return set(configs, "enableHDR", value) && get(configs, "enableHDR", value) && get(types, "format", formats) && get(formats, truth(value) ? "RGBA16F" : "RGBA8", value) && set(configs, "radianceFormat", value) && get(receiver, "_copyAndTonemapMaterial", value) && set(configs, "copyAndTonemapMaterial", value) && set(configs, "enableStoreSceneDepth", v8::False(isolate()));
    }
    if (kind == BUILTIN_CAMERA_RESIZE) {
        Value runtime, configs, cameraConfigs, id, types, formats, width, height, name, format, passes;
        if (!capture(1, runtime) || !get(receiver, "_configs", configs) || !setupBuiltinPipeline(runtime, arg(0), configs) || !get(receiver, "_setupCameraConfigs", method) || !get(receiver, "_configs", configs) || !get(receiver, "_cameraConfigs", cameraConfigs) || !call(method, receiver, {arg(0), arg(2), configs, cameraConfigs}, ignored) || !get(arg(1), "renderWindowId", id)) return false;
        if (!get(arg(0), "addRenderWindow", method) || !get(receiver, "_cameraConfigs", value) || !get(value, "colorName", name) || !get(runtime, "types", types) || !get(types, "format", formats) || !get(formats, "RGBA8", format) || !get(receiver, "_cameraConfigs", value) || !get(value, "depthStencilName", value) || !call(method, arg(0), {name, format, arg(3), arg(4), arg(1), value}, ignored) || !get(receiver, "_cameraConfigs", value) || !get(value, "width", width) || !get(receiver, "_cameraConfigs", value) || !get(value, "height", height) || !get(receiver, "_cameraConfigs", value) || !get(value, "enableShadingScale", value)) return false;
        const bool scaled = truth(value);
        const auto target = [&](const char* methodName, const char* prefix, const char* formatName, bool radiance, bool nativeSize) {
            Value targetName, targetFormat;
            if (!get(arg(0), methodName, method) || !templateSuffix(prefix, id, targetName)) return false;
            if (radiance) {
                if (!get(receiver, "_cameraConfigs", targetFormat) || !get(targetFormat, "radianceFormat", targetFormat)) return false;
            } else if (!get(formats, formatName, targetFormat))
                return false;
            return call(method, arg(0), {targetName, targetFormat, nativeSize ? arg(3) : width, nativeSize ? arg(4) : height}, ignored);
        };
        if (!target("addDepthStencil", scaled ? "ScaledSceneDepth_" : "SceneDepth_", "DEPTH_STENCIL", false, false)) return false;
        for (int index = 0; index < 2; ++index)
            if (!target("addRenderTarget", (std::string(scaled ? "ScaledRadiance" : "Radiance") + std::to_string(index) + "_").c_str(), "", true, false)) return false;
        for (int index = 0; index < 2; ++index)
            if (!target("addRenderTarget", (std::string(scaled ? "ScaledLdrColor" : "LdrColor") + std::to_string(index) + "_").c_str(), "RGBA8", false, false)) return false;
        for (int index = 0; index < 2; ++index)
            if (!target("addRenderTarget", (std::string("UiColor") + std::to_string(index) + "_").c_str(), "RGBA8", false, true)) return false;
        if (!get(receiver, "_passBuilders", passes)) return false;
        return each(passes, [&](Value pass) {
            if (!get(pass, "windowResize", value)) return false;
            if (!truth(value)) return true;
            return get(pass, "windowResize", method) && get(receiver, "_configs", configs) && get(receiver, "_cameraConfigs", cameraConfigs) && call(method, pass, {arg(0), configs, cameraConfigs, arg(1), arg(2), arg(3), arg(4)}, ignored);
        });
    }
    return false;
}
bool coordinateVector(Value type, const Arguments& arguments, Value& result) {
    if (!componentValue(type, result)) return false;
    const auto first = arguments.empty() ? undefined() : arguments[0];
    const bool object = (first->IsObject() && !first.As<v8::Object>()->IsCallable()) || first->IsNull();
    uint32_t index = 0;
    for (const char* field : {"x", "y", "z"}) {
        Value value;
        if (object) {
            if (!get(first, field, value)) return false;
        } else {
            value = index < arguments.size() ? arguments[index] : undefined();
            if (!truth(value)) value = v8::Integer::New(isolate(), 0);
        }
        if (!set(result, field, value)) return false;
        ++index;
    }
    return true;
}
bool coordinateCall(Method kind, Object data, Value receiver, const Arguments& arguments, Value& result) {
    const auto arg = [&](size_t i) -> Value { return i < arguments.size() ? arguments[i] : undefined(); };
    const auto capture = [&](uint32_t index, Value& value) { return data->Get(context(), index).ToLocal(&value); };
    Value setup, name, type, value, method, ignored;
    result = undefined();
    if (kind == CAMERA_RAY_TYPE) return get(receiver, "_type", result);
    if (kind == COORDINATE_VECTOR_SET) {
        Value count;
        if (!capture(1, count)) return false;
        const bool matrix = count->StrictEquals(v8::Integer::New(isolate(), 16));
        for (uint32_t i = 0; i < (matrix ? 16U : 3U); ++i) {
            const auto field = matrix ? std::string("m") + (i < 10 ? "0" : "") + std::to_string(i) : std::string(i == 0 ? "x" : i == 1 ? "y"
                                                                                                                                       : "z");
            if (!set(arg(0), field.c_str(), arg(i + 1))) return false;
        }
        result = arg(0);
        return true;
    }
    if (!capture(1, setup) || !get(setup, "vector", type)) return false;
    if (kind == RENDER_CAMERA_COORDINATE) {
        Value buffer, backend, out = arg(0);
        if (!capture(2, name) || !capture(3, backend) || !get(setup, "buffer", buffer)) return false;
        const bool ray = name->StrictEquals(key("screenPointToRay")), matrix = name->StrictEquals(key("worldMatrixToScreen"));
        const uint32_t count = ray ? 2 : matrix ? 18
                                                : 3;
        for (uint32_t i = 0; i < count; ++i) {
            if (ray || (matrix && i >= 16))
                value = arg(ray ? i + 1 : i - 14);
            else {
                const auto field = matrix ? std::string("m") + (i < 10 ? "0" : "") + std::to_string(i) : std::string(i == 0 ? "x" : i == 1 ? "y"
                                                                                                                                           : "z");
                if (!get(arg(1), field.c_str(), value)) return false;
            }
            if (!set(buffer, v8::Integer::NewFromUnsigned(isolate(), i), value)) return false;
        }
        if (!call(backend, receiver, {}, ignored)) return false;
        if (ray) {
            for (uint32_t i = 0; i < 6; ++i) {
                Value target;
                if (!get(out, i < 3 ? "o" : "d", target)) return false;
                if (!get(buffer, v8::Integer::NewFromUnsigned(isolate(), i), value)) return false;
                if (!set(target, i % 3 == 0 ? "x" : i % 3 == 1 ? "y"
                                                               : "z",
                         value)) return false;
            }
        } else {
            if (matrix && !get(setup, "matrix", type)) return false;
            if (!get(type, "set", method)) return false;
            Arguments values{out};
            for (uint32_t i = 0; i < (matrix ? 16U : 3U); ++i) {
                if (!get(buffer, v8::Integer::NewFromUnsigned(isolate(), i), value)) return false;
                values.push_back(value);
            }
            if (!call(method, type, values, ignored)) return false;
        }
        result = out;
        return true;
    }
    if (kind == CAMERA_RAY_CREATE) {
        Value ray, vector;
        if (!capture(2, ray) || !allocate(ray, result) || !get(setup, "rayType", value) || !set(result, "_type", value)) return false;
        for (uint32_t i = 0; i < 2; ++i) {
            Arguments coordinates;
            for (uint32_t j = 0; j < 3; ++j) {
                value = arg(i * 3 + j);
                if (value->IsUndefined()) value = v8::Integer::New(isolate(), i == 1 && j == 2 ? 1 : 0);
                coordinates.push_back(value);
            }
            if (!coordinateVector(type, coordinates, vector) || !set(result, i == 0 ? "o" : "d", vector)) return false;
        }
        return true;
    }
    if (kind == NODE_WORLD_POSITION) {
        Value out = arg(0), buffer;
        if (!dynamic(receiver, "_getWorldPosition", {}, ignored)) return false;
        if (!truth(out) && !coordinateVector(type, {}, out)) return false;
        if (!get(out, "set", method) || !get(setup, "buffer", buffer)) return false;
        Arguments coordinates;
        for (uint32_t i = 0; i < 3; ++i) {
            if (!get(buffer, v8::Integer::NewFromUnsigned(isolate(), i), value)) return false;
            coordinates.push_back(value);
        }
        return call(method, out, coordinates, result);
    }
    if (!capture(2, name)) return false;
    if (kind == UI_BOUNDS) {
        Value prefix, native;
        if (!capture(1, prefix) || !get(receiver, "_native", native)) return false;
        Arguments bounds;
        if (truth(native)) {
            v8::String::Utf8Value text(isolate(), prefix);
            if (!*text) return false;
            for (const char* suffix : {"X", "Y", "Width", "Height"}) {
                Value coordinate;
                const std::string method = std::string(*text, text.length()) + suffix;
                if (!get(receiver, "_native", native) || !dynamic(native, method.c_str(), {}, coordinate)) return false;
                bounds.push_back(coordinate);
            }
        } else
            bounds.assign(4, v8::Integer::New(isolate(), 0));
        return rectValue(bounds, result);
    }
    if (kind == UI_SPACE_CONVERT) {
        Value out = arg(1), native, point;
        if (!truth(out) && !coordinateVector(type, {}, out)) return false;
        if (!get(receiver, "_native", native)) return false;
        if (truth(native)) {
            if (!get(receiver, "_native", native) || !get(native, name, method)) return false;
            Arguments coordinates;
            for (const char* field : {"x", "y", "z"}) {
                if (!get(arg(0), field, value)) return false;
                coordinates.push_back(value);
            }
            if (!call(method, native, coordinates, point) || !get(out, "set", method)) return false;
            coordinates.clear();
            for (const char* field : {"x", "y", "z"}) {
                if (!get(point, field, value)) return false;
                coordinates.push_back(value);
            }
            if (!call(method, out, coordinates, ignored)) return false;
        } else if (!dynamic(out, "set", {arg(0)}, ignored))
            return false;
        result = out;
        return true;
    }
    const bool ray = name->StrictEquals(key("screenPointToRay")), ui = name->StrictEquals(key("convertToUINode")), world = name->StrictEquals(key("worldToScreen"));
    Value out = arg(ray || ui ? 2 : 1), camera;
    if (!truth(out)) {
        if (ray) {
            Value geometry;
            if (!get(setup, "geometry", geometry) || !get(geometry, "Ray", value) || !dynamic(value, "create", {}, out)) return false;
        } else if (world || ui) {
            if (!coordinateVector(type, {}, out)) return false;
        } else {
            if (!get(receiver, "node", value) || !dynamic(value, "getWorldPosition", {}, out)) return false;
        }
    }
    if (!get(receiver, "_camera", camera)) return false;
    if (!truth(camera)) {
        result = out;
        return true;
    }
    if (!ui) {
        if (!get(receiver, "_camera", camera) || !get(camera, name, method) || !call(method, camera, ray ? Arguments{out, arg(0), arg(1)} : Arguments{out, arg(0)}, ignored)) return false;
        result = out;
        return true;
    }
    Value temporary, component, runtime, view, size, x, y, dimension, offset;
    if (!capture(3, temporary) || !dynamic(receiver, "worldToScreen", {arg(0), temporary}, ignored) || !dynamic(arg(1), "getComponent", {key("cc.UITransform")}, component) || !get(setup, "legacy", runtime) || !get(runtime, "view", view) || !dynamic(view, "getVisibleSize", {}, size)) return false;
    const auto half = v8::Number::New(isolate(), 0.5);
    if (!get(temporary, "x", value) || !get(receiver, "_camera", camera) || !get(camera, "width", dimension) || !multiply_native_pointer_values(dimension, half, dimension) || !subtract_native_pointer_values(value, dimension, x)) return false;
    if (!get(temporary, "y", value) || !get(receiver, "_camera", camera) || !get(camera, "height", dimension) || !multiply_native_pointer_values(dimension, half, dimension) || !subtract_native_pointer_values(value, dimension, y)) return false;
    if (!dynamic(view, "getScaleX", {}, value) || !divide_native_pointer_values(x, value, offset) || !get(size, "width", dimension) || !multiply_native_pointer_values(dimension, half, dimension) || !add_native_pointer_values(offset, dimension, value) || !set(temporary, "x", value)) return false;
    if (!dynamic(view, "getScaleY", {}, value) || !divide_native_pointer_values(y, value, offset) || !get(size, "height", dimension) || !multiply_native_pointer_values(dimension, half, dimension) || !add_native_pointer_values(offset, dimension, value) || !set(temporary, "y", value)) return false;
    if (truth(component) && !dynamic(component, "convertToNodeSpaceAR", {temporary, out}, ignored)) return false;
    result = out;
    return true;
}
bool rendererRestoreCall(Method kind, Object data, Value receiver, const Arguments& arguments, Value& result) {
    Value type, dependencies, native, value, method, ignored;
    if (!data->Get(context(), 1).ToLocal(&type) || !data->Get(context(), 2).ToLocal(&dependencies)) return false;
    result = undefined();
    if (kind == RENDERER_STRING_SET) {
        if (!data->Get(context(), 3).ToLocal(&value) || !get(value, "call", method)) return false;
        Value input = arguments.empty() ? undefined() : arguments[0];
        if (input->IsNullOrUndefined())
            input = key("");
        else {
            Value string;
            if (!assetGlobal("String", string) || !call(string, undefined(), {input}, input)) return false;
        }
        return call(method, value, {receiver, input}, ignored);
    }
    if (kind == RENDERER_PRIORITY_GET || kind == RENDERER_PRIORITY_SET) {
        Value home, parent;
        if (!data->Get(context(), 3).ToLocal(&home) || !call(js(reflectPrototype), undefined(), {home}, parent)) return false;
        if (kind == RENDERER_PRIORITY_GET) return call(js(reflectGet), undefined(), {parent, key("priority"), receiver}, result);
        const auto input = arguments.empty() ? undefined() : arguments[0];
        if (!call(js(reflectSet), undefined(), {parent, key("priority"), input, receiver}, value)) return false;
        if (!truth(value)) return fail("Readonly renderer priority");
        if (!get(receiver, "_native", native)) return false;
        return native->IsNullOrUndefined() || dynamic(native, "setPriority", {input}, ignored);
    }
    const auto backend = [&](const char* name, const std::function<bool(Arguments&)>& inputs, bool optional = false) {
        if (!get(receiver, "_native", native)) return false;
        if (optional && native->IsNullOrUndefined()) return true;
        if (!get(native, name, method)) return false;
        Arguments values;
        return inputs(values) && call(method, native, values, ignored);
    };
    const auto field = [&](const char* name, const char* property, bool optional = false) {
        return backend(
            name, [&](Arguments& values) { if (!get(receiver, property, value)) return false; values.push_back(value); return true; }, optional);
    };
    const auto color = [&](const char* name, const char* property, bool optional = false) {
        return backend(
            name, [&](Arguments& values) {
                for (const char* channel : {"r", "g", "b", "a"}) {
                    Value owner;
                    if (!get(receiver, property, owner) || !get(owner, channel, value)) return false;
                    values.push_back(value);
                }
                return true;
            },
            optional);
    };
    const auto fontAsset = [&] {
        return backend(
            "setFontAsset", [&](Arguments& values) {
                if (!get(receiver, "_isSystemFontUsed", value)) return false;
                if (truth(value))
                    value = v8::Null(isolate());
                else if (!get(receiver, "_font", value))
                    return false;
                values.push_back(value);
                return true;
            },
            true);
    };
    if (kind == RENDERER_RESTORE_COLOR) {
        if (type->StrictEquals(key("Sprite"))) {
            if (!get(receiver, "_native", value)) return false;
            if (!truth(value)) return true;
        }
        return color("setColorRGBA", "_color", !type->StrictEquals(key("Sprite")));
    }
    if (kind == SPRITE_RESTORE_FRAME) {
        Value frame;
        if (!get(receiver, "_native", value)) return false;
        if (!truth(value)) return true;
        if (!get(receiver, "_spriteFrame", frame) || !get(receiver, "_native", native)) return false;
        return dynamic(native, truth(frame) ? "setFrame" : "clearFrame", truth(frame) ? Arguments{frame} : Arguments{}, ignored);
    }
    if (kind == LABEL_RESTORE_FONT || kind == RICH_RESTORE_FONT) {
        if (!fontAsset()) return false;
        if (kind == RICH_RESTORE_FONT) return true;
        if (!backend(
                "setFont", [&](Arguments& values) {
                    v8::Local<v8::String> size, family;
                    if (!get(receiver, "_fontSize", value) || !value->ToString(context()).ToLocal(&size) || !get(receiver, "_fontFamily", value) || !value->ToString(context()).ToLocal(&family)) return false;
                    values.push_back(v8::String::Concat(isolate(), v8::String::Concat(isolate(), size, key("px ")), family));
                    return true;
                },
                true)) return false;
        return field("setFontSize", "_fontSize", true);
    }
    if (kind == LABEL_RESTORE_RELEASE) {
        Value texture;
        if (!get(receiver, "_letterTexture", texture)) return false;
        if (!truth(texture)) return true;
        if (!set(receiver, "_letterTexture", v8::Null(isolate())) || !dynamic(texture, "decRef", {v8::False(isolate())}, ignored) || !get(texture, "refCount", value)) return false;
        return !value->StrictEquals(v8::Integer::New(isolate(), 0)) || dynamic(texture, "destroy", {}, ignored);
    }
    if (kind == LABEL_RESTORE_ACQUIRE) {
        Value texture, cacheMode, expected, font, bitmap;
        if (!get(receiver, "_native", value)) return false;
        if (!truth(value)) return true;
        if (!get(receiver, "_letterTexture", texture)) return false;
        if (truth(texture)) return true;
        if (!get(receiver, "_cacheMode", cacheMode) || !get(dependencies, "char", expected)) return false;
        if (!cacheMode->StrictEquals(expected)) return true;
        bool bitmapFont;
        if (!get(receiver, "_font", font) || !get(dependencies, "bitmapFont", bitmap) || !bitmap->IsObject() || !font->InstanceOf(context(), bitmap.As<v8::Object>()).To(&bitmapFont)) return false;
        if (bitmapFont) return true;
        if (!get(receiver, "_native", native) || !dynamic(native, "getLetterTexture", {}, texture)) return false;
        if (!truth(texture)) {
            Value constructor, parent;
            if (!get(dependencies, "letterTexture", constructor) || !call(js(reflectPrototype), undefined(), {constructor}, parent) || !construct(parent, {}, constructor, texture) || !get(receiver, "_native", native) || !dynamic(native, "setLetterTexture", {texture}, ignored)) return false;
        }
        return dynamic(texture, "addRef", {}, ignored) && set(receiver, "_letterTexture", texture);
    }
    if (type->StrictEquals(key("UIRenderer"))) return bindMaterials(receiver);
    if (type->StrictEquals(key("RichText"))) return dynamic(receiver, "_syncFont", {}, ignored) && color("setFontColorRGBA", "_fontColor");
    if (type->StrictEquals(key("Graphics"))) return field("setPriority", "priority") && field("setFillColor", "_fillColor") && field("setStrokeColor", "_strokeColor") && color("setColorRGBA", "_color") && bindMaterials(receiver);
    if (type->StrictEquals(key("Sprite"))) {
        Value x = arguments.empty() ? undefined() : arguments[0], y = arguments.size() < 2 ? undefined() : arguments[1], center;
        if (x->IsUndefined() && (!get(receiver, "_fillCenter", center) || !get(center, "x", x))) return false;
        if (y->IsUndefined() && (!get(receiver, "_fillCenter", center) || !get(center, "y", y))) return false;
        if (!dynamic(receiver, "_updateColor", {}, ignored) || !bindMaterials(receiver)) return false;
        for (const auto& entry : {std::pair<const char*, const char*>{"setTrim", "_isTrimmedMode"}, {"setGrayscale", "_useGrayscale"}, {"setType", "_type"}, {"setFillType", "_fillType"}, {"setFillStart", "_fillStart"}, {"setFillRange", "_fillRange"}})
            if (!field(entry.first, entry.second)) return false;
        if (!get(receiver, "_native", native) || !dynamic(native, "setFillCenter", {x, y}, ignored) || !dynamic(receiver, "_bindFillCenter", {}, ignored)) return false;
        for (const auto& entry : {std::pair<const char*, const char*>{"setSizeMode", "_sizeMode"}, {"setSrcBlendFactor", "_srcBlendFactor"}, {"setDstBlendFactor", "_dstBlendFactor"}, {"setPriority", "priority"}})
            if (!field(entry.first, entry.second)) return false;
        return dynamic(receiver, "_syncFrame", {}, ignored);
    }
    if (type->StrictEquals(key("Label"))) {
        if (!get(receiver, "_font", value)) return false;
        if (!truth(value) && !set(receiver, "_isSystemFontUsed", v8::True(isolate()))) return false;
        if (!get(receiver, "_isSystemFontUsed", value)) return false;
        if (truth(value)) {
            if (!get(receiver, "_fontFamily", value)) return false;
            if (!truth(value) && !set(receiver, "_fontFamily", key("Arial"))) return false;
        }
        if (!field("setTTFContentWidth", "_contentWidth") || !field("setPriority", "priority") || !bindMaterials(receiver)) return false;
        if (!backend("setFontAsset", [&](Arguments& values) {
                if (!get(receiver, "_isSystemFontUsed", value)) return false;
                if (truth(value))
                    value = v8::Null(isolate());
                else if (!get(receiver, "_font", value))
                    return false;
                values.push_back(value);
                return true;
            }) ||
            !field("setActualFontSize", "_actualFontSize") || !dynamic(receiver, "_updateColor", {}, ignored) || !field("setOutlineColor", "_outlineColor") || !field("setShadowColor", "_shadowColor")) return false;
        if (!backend("setShadowOffset", [&](Arguments& values) {
                Value offset;
                for (const char* coordinate : {"x", "y"}) {
                    if (!get(receiver, "_shadowOffset", offset) || !get(offset, coordinate, value)) return false;
                    values.push_back(value);
                }
                return true;
            }) ||
            !field("setCacheMode", "_cacheMode")) return false;
        return dynamic(receiver, "_acquireLetterTexture", {}, ignored);
    }
    return false;
}
bool installRendererRestoration(Value prototype, Value descriptors, Value type, Value dependencies, Value home) {
    if (!prototype->IsObject() || !descriptors->IsObject()) return false;
    if (!type->StrictEquals(key("Sprite")) && !type->StrictEquals(key("Label")) && !type->StrictEquals(key("Graphics")) && !type->StrictEquals(key("RichText")) && !type->StrictEquals(key("UIRenderer"))) return true;
    const auto proto = prototype.As<v8::Object>(), snapshot = descriptors.As<v8::Object>();
    const Arguments captures{type, dependencies};
    if (home->IsObject() && (type->StrictEquals(key("Sprite")) || type->StrictEquals(key("Label")) || type->StrictEquals(key("Graphics"))))
        if (!installMember(proto, snapshot, "priority", RENDERER_PRIORITY_GET, 0, true, RENDERER_PRIORITY_SET, {type, dependencies, home}, true, true)) return false;
    if (!installMember(proto, snapshot, "_restoreNativeProperties", RENDERER_RESTORE, 0, false, NO_SETTER, captures, !type->StrictEquals(key("UIRenderer")), true)) return false;
    if (type->StrictEquals(key("Sprite")) || type->StrictEquals(key("Label")))
        if (!installMember(proto, snapshot, "_updateColor", RENDERER_RESTORE_COLOR, 0, false, NO_SETTER, captures, true, true)) return false;
    if (type->StrictEquals(key("Sprite")) && !installMember(proto, snapshot, "_syncFrame", SPRITE_RESTORE_FRAME, 0, false, NO_SETTER, captures, true, true)) return false;
    if (type->StrictEquals(key("Label"))) {
        if (!installMember(proto, snapshot, "_onPreDestroy", LABEL_PRE_DESTROY, 0, false, NO_SETTER, {home}, true, true)) return false;
        for (const auto& entry : {std::pair<const char*, Method>{"_syncFont", LABEL_RESTORE_FONT}, {"_acquireLetterTexture", LABEL_RESTORE_ACQUIRE}, {"_releaseLetterTexture", LABEL_RESTORE_RELEASE}})
            if (!installMember(proto, snapshot, entry.first, entry.second, 0, false, NO_SETTER, captures, true, true)) return false;
    }
    if (type->StrictEquals(key("RichText"))) {
        if (!installMember(proto, snapshot, "_syncFont", RICH_RESTORE_FONT, 0, false, NO_SETTER, captures, true, true) ||
            !installMember(proto, snapshot, "_onPreDestroy", RICH_PRE_DESTROY, 0, false, NO_SETTER, {home}, true, true)) return false;
        for (const auto& entry : {std::pair<const char*, Method>{"_addEventListeners", RICH_LISTEN_ADD}, {"_removeEventListeners", RICH_LISTEN_REMOVE}, {"_onNativeTouchListening", RICH_LISTEN_CHANGE}})
            if (!installMember(proto, snapshot, entry.first, entry.second, 0, false, NO_SETTER, {}, true, true)) return false;
    }
    return true;
}
bool spritePublicCall(Method kind, Object data, Value receiver, const Arguments& arguments, Value& result) {
    Value setup, field, backend, value, native, method, ignored;
    if (!data->Get(context(), 1).ToLocal(&setup) || !data->Get(context(), 2).ToLocal(&field) || !data->Get(context(), 3).ToLocal(&backend)) return false;
    const Value input = arguments.empty() ? undefined() : arguments[0];
    result = undefined();
    if (kind == SPRITE_PUBLIC_GET) return get(receiver, field, result);
    if (kind == SPRITE_PUBLIC_CENTER_GET) return dynamic(receiver, "_bindFillCenter", {}, result);
    if (kind == SPRITE_PUBLIC_CENTER_SET) {
        if (!get(receiver, "_native", native)) return false;
        if (!truth(native)) return get(receiver, "_fillCenter", value) && dynamic(value, "set", {input}, ignored);
        Value x, y;
        return get(receiver, "_native", native) && get(native, "setFillCenter", method) && get(input, "x", x) && get(input, "y", y) && call(method, native, {x, y}, ignored);
    }
    if (kind == SPRITE_PUBLIC_FRAME_SET) {
        if (!get(receiver, "_spriteFrame", value)) return false;
        if (value->StrictEquals(input)) return true;
        if (!set(receiver, "_spriteFrame", input) || !get(setup, "editor", value)) return false;
        if (!truth(value)) return true;
        return get(receiver, "node", native) && get(native, "emit", method) && get(setup, "events", value) && get(value, "SPRITE_FRAME_CHANGED", value) && call(method, native, {value, receiver}, ignored);
    }
    if (kind == SPRITE_PUBLIC_ATLAS) {
        if (!get(receiver, "_atlas", value)) return false;
        if (!truth(value)) {
            if (!get(setup, "debug", value)) return false;
            if (!truth(value)) return nativeReleaseWarning(16377, {});
            return get(setup, "warn", method) && call(method, undefined(), {v8::Integer::New(isolate(), 16377)}, ignored);
        }
        return get(receiver, "_atlas", native) && dynamic(native, "getSpriteFrame", {input}, value) && set(receiver, "spriteFrame", value);
    }
    if (kind == SPRITE_PUBLIC_MATERIAL_SET) return set(receiver, "_customMaterial", input) && dynamic(receiver, "_syncMaterial", {}, ignored);
    if (kind == SPRITE_PUBLIC_MATERIAL_SYNC) {
        if (!get(receiver, "_native", native)) return false;
        if (!truth(native)) return true;
        if (!get(receiver, "_native", native) || !get(native, "setMaterial", method) || !get(receiver, "_customMaterial", value) || !call(method, native, {value}, ignored) || !get(receiver, "_customMaterial", value)) return false;
        if (!truth(value)) {
            if (!get(receiver, "_mask", value)) return false;
            if (!value->IsNullOrUndefined() && !dynamic(value, "setType", {v8::Integer::New(isolate(), 3)}, ignored)) return false;
        }
        return syncMaterials(receiver);
    }
    if (kind == SPRITE_PUBLIC_REFRESH) {
        if (!get(receiver, "_native", native)) return false;
        return native->IsNullOrUndefined() || dynamic(native, "refreshMaterial", {}, ignored);
    }
    value = input;
    if (kind == SPRITE_PUBLIC_CLAMP_SET) {
        Value outer, inner, min, max, lower;
        if (!assetGlobal("Math", outer) || !get(outer, "min", min) || !assetGlobal("Math", inner) || !get(inner, "max", max) || !data->Get(context(), 4).ToLocal(&lower) || !call(max, inner, {lower, input}, value) || !call(min, outer, {v8::Integer::New(isolate(), 1), value}, value)) return false;
    }
    if (!set(receiver, field, value)) return false;
    if (backend->StrictEquals(key(""))) return true;
    if (!get(receiver, "_native", native)) return false;
    if (native->IsNullOrUndefined()) return true;
    if (!get(native, backend, method)) return false;
    if (kind == SPRITE_PUBLIC_CLAMP_SET && !get(receiver, field, value)) return false;
    return call(method, native, {value}, ignored);
}
bool installSpritePublic(Object prototype, Object descriptors, Value setup) {
    const struct {
        const char* name;
        const char* field;
        const char* backend;
        Method setter;
    } fields[]{
        {"spriteAtlas", "_atlas", "", SPRITE_PUBLIC_SET},
        {"trim", "_isTrimmedMode", "setTrim", SPRITE_PUBLIC_SET},
        {"grayscale", "_useGrayscale", "setGrayscale", SPRITE_PUBLIC_SET},
        {"type", "_type", "setType", SPRITE_PUBLIC_SET},
        {"fillType", "_fillType", "setFillType", SPRITE_PUBLIC_SET},
        {"fillStart", "_fillStart", "setFillStart", SPRITE_PUBLIC_CLAMP_SET},
        {"fillRange", "_fillRange", "setFillRange", SPRITE_PUBLIC_CLAMP_SET},
        {"sizeMode", "_sizeMode", "setSizeMode", SPRITE_PUBLIC_SET},
        {"srcBlendFactor", "_srcBlendFactor", "setSrcBlendFactor", SPRITE_PUBLIC_SET},
        {"dstBlendFactor", "_dstBlendFactor", "setDstBlendFactor", SPRITE_PUBLIC_SET},
        {"spriteFrame", "_spriteFrame", "", SPRITE_PUBLIC_FRAME_SET},
        {"fillCenter", "", "", SPRITE_PUBLIC_CENTER_SET},
        {"customMaterial", "_customMaterial", "", SPRITE_PUBLIC_MATERIAL_SET}};
    for (const auto& entry : fields) {
        const auto getter = entry.setter == SPRITE_PUBLIC_CENTER_SET ? SPRITE_PUBLIC_CENTER_GET : SPRITE_PUBLIC_GET;
        const auto lower = v8::Integer::New(isolate(), std::string(entry.name) == "fillRange" ? -1 : 0);
        if (!installMember(prototype, descriptors, entry.name, getter, 0, true, entry.setter, {setup, key(entry.field), key(entry.backend), lower}, true, true)) return false;
    }
    for (const auto& entry : {std::pair<const char*, Method>{"changeSpriteFrameFromAtlas", SPRITE_PUBLIC_ATLAS}, {"_syncMaterial", SPRITE_PUBLIC_MATERIAL_SYNC}, {"changeMaterialForDefine", SPRITE_PUBLIC_REFRESH}})
        if (!installMember(prototype, descriptors, entry.first, entry.second, entry.second == SPRITE_PUBLIC_ATLAS ? 1 : 0, false, NO_SETTER, {setup, undefined(), undefined()}, true, true)) return false;
    return true;
}
bool installWidgetPublic(Object prototype, Object descriptors) {
    const auto adapt = [&](Value original, Method kind, const Arguments& captures, int length, Value& result) {
        Value name, descriptor;
        if (!get(original, "name", name) || !name->IsString() || !original.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("prototype")).ToLocal(&descriptor)) return false;
        const v8::String::Utf8Value text(isolate(), name);
        if (!*text || !make(kind, *text, length, captures, result, descriptor->IsObject(), true)) return false;
        if (descriptor->IsObject()) {
            Value prototype;
            if (!get(result, "prototype", prototype)) return false;
            v8::PropertyDescriptor constructor(result, true);
            constructor.set_configurable(true);
            constructor.set_enumerable(false);
            if (!prototype.As<v8::Object>()->DefineProperty(context(), key("constructor"), constructor).FromMaybe(false)) return false;
        }
        return true;
    };
    const auto property = [&](const char* name, const char* getter, const char* setter, int index = -1) {
        Value expected, current, read, write, selected, configurable, enumerable;
        if (!get(descriptors, name, expected) || !prototype->GetOwnPropertyDescriptor(context(), key(name)).ToLocal(&current)) return false;
        if (!expected->IsObject() || !current->IsObject() || !get(current, "configurable", configurable) || !configurable->IsTrue()) return true;
        if (!get(expected, "get", read) || !get(current, "get", selected)) return false;
        if (!read->StrictEquals(selected)) return true;
        if (!adapt(read, WIDGET_PUBLIC_GET, {key(getter)}, 0, read) || !get(current, "set", write)) return false;
        if (setter) {
            if (!get(expected, "set", selected)) return false;
            if (write->StrictEquals(selected) && !adapt(write, WIDGET_PUBLIC_SET, {key(setter), v8::Integer::New(isolate(), index)}, 1, write)) return false;
        }
        if (!get(current, "enumerable", enumerable)) return false;
        v8::PropertyDescriptor descriptor(read, write);
        descriptor.set_configurable(true);
        descriptor.set_enumerable(truth(enumerable));
        return prototype->DefineProperty(context(), key(name), descriptor).FromMaybe(false);
    };
    if (!property("target", "getTarget", "setTarget") || !property("_target", "getTarget", "setStoredTarget")) return false;
    int index = 0;
    for (const char* suffix : {"Top", "Bottom", "Left", "Right", "HorizontalCenter", "VerticalCenter"}) {
        const std::string part(suffix);
        if (!property(("isAbsolute" + part).c_str(), ("getIsAbsolute" + part).c_str(), ("setIsAbsolute" + part).c_str()) ||
            !property(("_isAbs" + part).c_str(), ("getIsAbsolute" + part).c_str(), "setStoredAbsolute", index++) ||
            !property(("isAlign" + part).c_str(), ("getIsAlign" + part).c_str(), ("setIsAlign" + part).c_str())) return false;
    }
    for (const auto& entry : {std::pair<const char*, const char*>{"isStretchWidth", "getIsStretchWidth"}, {"isStretchHeight", "getIsStretchHeight"}})
        if (!property(entry.first, entry.second, nullptr)) return false;
    const char* const names[]{"_dirty", "_hadAlignOnce", "_originalWidth", "_originalHeight"};
    const char* const getters[]{"getDirty", "getHadAlignOnce", "getOriginalWidth", "getOriginalHeight"};
    const char* const setters[]{"setDirtyValue", "setHadAlignOnce", "setOriginalWidth", "setOriginalHeight"};
    for (unsigned i = 0; i < 4; ++i)
        if (!property(names[i], getters[i], setters[i])) return false;
    for (const char* name : {"setDirty", "updateAlignment"}) {
        Value expected, current, original, selected, configurable, enumerable, writable, replacement;
        if (!get(descriptors, name, expected) || !prototype->GetOwnPropertyDescriptor(context(), key(name)).ToLocal(&current)) return false;
        if (!expected->IsObject() || !current->IsObject() || !get(current, "configurable", configurable) || !configurable->IsTrue()) continue;
        if (!get(expected, "value", original) || !get(current, "value", selected)) return false;
        if (!original->StrictEquals(selected)) continue;
        if (!adapt(original, WIDGET_PUBLIC_CALL, {key(name)}, 0, replacement) || !get(current, "writable", writable) || !get(current, "enumerable", enumerable)) return false;
        v8::PropertyDescriptor descriptor(replacement, truth(writable));
        descriptor.set_configurable(true);
        descriptor.set_enumerable(truth(enumerable));
        if (!prototype->DefineProperty(context(), key(name), descriptor).FromMaybe(false)) return false;
    }
    return true;
}
bool labelPublicCall(Method kind, Object data, Value receiver, const Arguments& arguments, Value& result) {
    Value setup, field, backend, value, native, method, ignored;
    if (!data->Get(context(), 1).ToLocal(&setup) || !data->Get(context(), 2).ToLocal(&field) || !data->Get(context(), 3).ToLocal(&backend)) return false;
    const Value input = arguments.empty() ? undefined() : arguments[0];
    result = undefined();
    if (kind == LABEL_PUBLIC_EMPTY_GET) {
        result = v8::Null(isolate());
        return true;
    }
    if (kind == LABEL_PUBLIC_GET) return get(receiver, field, result);
    if (kind == LABEL_PUBLIC_TEXT_SET) return set(receiver, "string", input);
    if (kind == LABEL_PUBLIC_FIELD_SET) return set(receiver, field, input);
    if (kind == LABEL_PUBLIC_BACKEND_GET) {
        if (!get(receiver, "_native", native)) return false;
        if (native->IsNullOrUndefined())
            value = undefined();
        else if (!get(native, backend, method) || !call(method, native, {}, value))
            return false;
        if (!value->IsNullOrUndefined()) {
            result = value;
            return true;
        }
        if (!field->StrictEquals(key(""))) return get(receiver, field, result);
        result = v8::Null(isolate());
        return true;
    }
    if (kind == LABEL_PUBLIC_FRAME_GET || kind == LABEL_PUBLIC_BMFONT_SIZE) {
        Value bitmap;
        bool isBitmap;
        if (!get(receiver, "_font", value) || !get(setup, "bitmapFont", bitmap) || !bitmap->IsObject() || !value->InstanceOf(context(), bitmap.As<v8::Object>()).To(&isBitmap)) return false;
        if (isBitmap) return get(receiver, "_font", value) && get(value, kind == LABEL_PUBLIC_FRAME_GET ? "spriteFrame" : "fontSize", result);
        if (kind == LABEL_PUBLIC_BMFONT_SIZE) {
            result = v8::Integer::New(isolate(), -1);
            return true;
        }
        Value expected;
        if (!get(receiver, "_cacheMode", value) || !get(setup, "char", expected)) return false;
        return get(receiver, value->StrictEquals(expected) ? "_letterTexture" : "ttfSpriteFrame", result);
    }
    if (kind == LABEL_PUBLIC_FONT_SET) {
        Value api;
        if (!get(receiver, "_font", value)) return false;
        if (value->StrictEquals(input)) return true;
        if (!set(receiver, "_font", input) || !set(receiver, "_fontAtlas", v8::Null(isolate())) || !set(receiver, "_isSystemFontUsed", v8::Boolean::New(isolate(), !truth(input))) || !get(setup, "api", api) || !get(api, "editor", value)) return false;
        if (truth(value) && !set(receiver, "_userDefinedFont", input)) return false;
        return dynamic(receiver, "_syncFont", {}, ignored) && dynamic(receiver, "updateRenderData", {v8::True(isolate())}, ignored) && dynamic(receiver, "_acquireLetterTexture", {}, ignored);
    }
    if (kind == LABEL_PUBLIC_SYSTEM_SET) {
        Value api;
        if (!get(receiver, "_isSystemFontUsed", value)) return false;
        if (value->StrictEquals(input)) return true;
        if (!get(setup, "api", api) || !get(api, "editor", value)) return false;
        if (truth(value) && !truth(input)) {
            if (!get(receiver, "_isSystemFontUsed", value)) return false;
            if (truth(value)) {
                if (!get(receiver, "_userDefinedFont", value)) return false;
                if (truth(value)) return get(receiver, "_userDefinedFont", value) && set(receiver, "font", value);
            }
        }
        if (!set(receiver, "_isSystemFontUsed", v8::Boolean::New(isolate(), truth(input)))) return false;
        if (truth(input)) {
            if (!get(receiver, "_font", value)) return false;
            if (truth(value)) return set(receiver, "font", v8::Null(isolate()));
        }
        return dynamic(receiver, "_syncFont", {}, ignored);
    }
    if (kind == LABEL_PUBLIC_CACHE_SET) {
        if (!get(receiver, "_cacheMode", value)) return false;
        if (value->StrictEquals(input)) return true;
        if (!dynamic(receiver, "_releaseLetterTexture", {}, ignored) || !set(receiver, "_cacheMode", input) || !get(receiver, "_native", native)) return false;
        if (!native->IsNullOrUndefined() && !dynamic(native, "setCacheMode", {input}, ignored)) return false;
        return dynamic(receiver, "updateRenderData", {v8::True(isolate())}, ignored) && dynamic(receiver, "_acquireLetterTexture", {}, ignored);
    }
    if (kind == LABEL_PUBLIC_VALUE_SET) {
        if (!get(receiver, field, value)) return false;
        if (value->StrictEquals(input)) return true;
        if (!get(receiver, field, value) || !dynamic(value, "set", {input}, ignored) || !get(receiver, "_native", native)) return false;
        if (native->IsNullOrUndefined()) return true;
        if (!get(native, backend, method)) return false;
        if (field->StrictEquals(key("_shadowOffset"))) {
            Value x, y;
            return get(input, "x", x) && get(input, "y", y) && call(method, native, {x, y}, ignored);
        }
        return call(method, native, {input}, ignored);
    }
    if (kind == LABEL_PUBLIC_ENTITY_COLOR) {
        if (!get(receiver, "_native", native)) return false;
        if (native->IsNullOrUndefined()) return true;
        if (!get(native, "setEntityColorRGBA", method)) return false;
        Arguments values;
        for (const char* channel : {"r", "g", "b", "a"}) {
            if (!get(input, channel, value)) return false;
            values.push_back(value);
        }
        return call(method, native, values, ignored);
    }
    if (kind == LABEL_PUBLIC_UPDATE) {
        if (!get(receiver, "_native", native)) return false;
        return native->IsNullOrUndefined() || dynamic(native, "updateRenderData", {input->IsUndefined() ? Value(v8::False(isolate())) : input}, ignored);
    }
    if (!set(receiver, field, input) || !get(receiver, "_native", native)) return false;
    if (kind == LABEL_PUBLIC_MATERIAL_SET) {
        if (!truth(native)) return true;
        return get(receiver, "_native", native) && dynamic(native, "setMaterial", {input}, ignored) && syncMaterials(receiver);
    }
    if (!data->Get(context(), 4).ToLocal(&backend)) return false;
    return native->IsNullOrUndefined() || (get(native, backend, method) && call(method, native, {input}, ignored));
}
bool installLabelPublic(Object prototype, Object descriptors, Value setup) {
    const struct {
        const char* name;
        const char* field;
        const char* backend;
        Method getter;
        Method setter;
    } fields[]{
        {"fontAtlas", "_fontAtlas", "", LABEL_PUBLIC_GET, LABEL_PUBLIC_FIELD_SET},
        {"assemblerData", "", "", LABEL_PUBLIC_EMPTY_GET, NO_SETTER},
        {"ttfSpriteFrame", "", "getTTFSpriteFrame", LABEL_PUBLIC_BACKEND_GET, NO_SETTER},
        {"spriteFrame", "", "", LABEL_PUBLIC_FRAME_GET, NO_SETTER},
        {"contentWidth", "_contentWidth", "getTTFContentWidth", LABEL_PUBLIC_BACKEND_GET, LABEL_PUBLIC_BACKEND_SET},
        {"actualFontSize", "_actualFontSize", "getActualFontSize", LABEL_PUBLIC_BACKEND_GET, LABEL_PUBLIC_BACKEND_SET},
        {"text", "_string", "", LABEL_PUBLIC_GET, LABEL_PUBLIC_TEXT_SET},
        {"font", "_font", "", LABEL_PUBLIC_GET, LABEL_PUBLIC_FONT_SET},
        {"_bmFontOriginalSize", "", "", LABEL_PUBLIC_BMFONT_SIZE, NO_SETTER},
        {"useSystemFont", "_isSystemFontUsed", "", LABEL_PUBLIC_GET, LABEL_PUBLIC_SYSTEM_SET},
        {"cacheMode", "_cacheMode", "", LABEL_PUBLIC_GET, LABEL_PUBLIC_CACHE_SET},
        {"customMaterial", "_customMaterial", "", LABEL_PUBLIC_GET, LABEL_PUBLIC_MATERIAL_SET},
        {"outlineColor", "_outlineColor", "setOutlineColor", LABEL_PUBLIC_GET, LABEL_PUBLIC_VALUE_SET},
        {"shadowColor", "_shadowColor", "setShadowColor", LABEL_PUBLIC_GET, LABEL_PUBLIC_VALUE_SET},
        {"shadowOffset", "_shadowOffset", "setShadowOffset", LABEL_PUBLIC_GET, LABEL_PUBLIC_VALUE_SET}};
    for (const auto& entry : fields) {
        const auto setter = std::string(entry.name) == "contentWidth" ? "setTTFContentWidth" : "setActualFontSize";
        if (!installMember(prototype, descriptors, entry.name, entry.getter, 0, true, entry.setter, {setup, key(entry.field), key(entry.backend), key(setter)}, true, true)) return false;
    }
    return installMember(prototype, descriptors, "updateRenderData", LABEL_PUBLIC_UPDATE, 0, false, NO_SETTER, {setup, undefined(), undefined()}, true, true) && installMember(prototype, descriptors, "setEntityColor", LABEL_PUBLIC_ENTITY_COLOR, 1, false, NO_SETTER, {setup, undefined(), undefined()}, true, true);
}
bool graphicsPublicCall(Method kind, Object data, Value receiver, const Arguments& arguments, Value& result) {
    const auto arg = [&](size_t index) -> Value { return index < arguments.size() ? arguments[index] : undefined(); };
    Value setup, field, count, value, native, method, ignored;
    if (!data->Get(context(), 1).ToLocal(&setup) || !data->Get(context(), 2).ToLocal(&field) || !data->Get(context(), 3).ToLocal(&count)) return false;
    result = undefined();
    if (kind == GRAPHICS_PUBLIC_GET) return get(receiver, field, result);
    if (kind == GRAPHICS_PUBLIC_IMPL_GET) {
        if (!get(receiver, "_pathOverride", value)) return false;
        return value->IsUndefined() ? dynamic(receiver, "_ensureNative", {}, result) : get(receiver, "_pathOverride", result);
    }
    if (kind == GRAPHICS_PUBLIC_IMPL_SET) {
        if (!get(receiver, "_nativeDestroyed", value)) return false;
        if (truth(value)) return true;
        value = arg(0);
        if (truth(value)) {
            if (!get(receiver, "_native", native)) return false;
            if (value->StrictEquals(native)) value = undefined();
        }
        return set(receiver, "_pathOverride", value);
    }
    if (kind == GRAPHICS_PUBLIC_ENSURE) {
        if (!get(receiver, "_nativeDestroyed", value)) return false;
        if (truth(value)) {
            result = v8::Null(isolate());
            return true;
        }
        if (!get(receiver, "isValid", value)) return false;
        if (!truth(value)) {
            result = v8::Null(isolate());
            return true;
        }
        if (!get(receiver, "_native", native)) return false;
        if (!truth(native)) {
            Value type;
            if (!get(setup, "native", type) || !get(type, "Graphics", type) || !construct(type, {}, type, value) || !set(receiver, "_native", value) || !get(receiver, "_native", native) || !dynamic(native, "setEnabled", {v8::False(isolate())}, ignored) || !dynamic(receiver, "_syncNativeStyles", {}, ignored) || !bindMaterials(receiver) || !get(receiver, "_mask", native)) return false;
            if (!native->IsNullOrUndefined() && (!get(native, "setGraphics", method) || !get(receiver, "_native", value) || !call(method, native, {value}, ignored))) return false;
        }
        return get(receiver, "_native", result);
    }
    if (kind == GRAPHICS_PUBLIC_STYLES) {
        for (const auto& entry : {std::pair<const char*, const char*>{"setLineWidth", "_lineWidth"}, {"setFillColor", "_fillColor"}, {"setStrokeColor", "_strokeColor"}, {"setLineJoin", "_lineJoin"}, {"setLineCap", "_lineCap"}, {"setMiterLimit", "_miterLimit"}})
            if (!get(receiver, "_native", native) || !get(native, entry.first, method) || !get(receiver, entry.second, value) || !call(method, native, {value}, ignored)) return false;
        if (!get(receiver, "_native", native) || !get(native, "setColorRGBA", method)) return false;
        Arguments channels;
        for (const char* channel : {"r", "g", "b", "a"}) {
            if (!get(receiver, "color", value) || !get(value, channel, value)) return false;
            channels.push_back(value);
        }
        return call(method, native, channels, ignored);
    }
    if (kind == GRAPHICS_PUBLIC_MATERIAL_SET) return set(receiver, "_customMaterial", arg(0)) && dynamic(receiver, "updateMaterial", {}, ignored);
    if (kind == GRAPHICS_PUBLIC_MATERIAL_UPDATE) {
        if (!get(receiver, "_native", native)) return false;
        if (!truth(native)) return true;
        return get(receiver, "_native", native) && get(native, "setMaterial", method) && get(receiver, "_customMaterial", value) && call(method, native, {value}, ignored) && syncMaterials(receiver);
    }
    if (kind == GRAPHICS_PUBLIC_RESTORE) {
        if (!get(receiver, "_native", native)) return false;
        return !truth(native) || dynamic(receiver, "_syncNativeStyles", {}, ignored);
    }
    if (kind == GRAPHICS_PUBLIC_FLUSH) {
        if (!get(receiver, "_native", native)) return false;
        return native->IsNullOrUndefined() || dynamic(native, "flushRenderData", {}, ignored);
    }
    if (kind == GRAPHICS_PUBLIC_WARN) {
        if (!get(setup, "debug", value)) return false;
        const bool debug = truth(value);
        if (debug && !get(setup, "warn", method)) return false;
        if (!get(receiver, "node", native)) return false;
        value = undefined();
        if (!native->IsNullOrUndefined() && !get(native, "name", value)) return false;
        if (value->IsNullOrUndefined()) value = key("");
        return debug ? call(method, undefined(), {v8::Integer::New(isolate(), 4500), value}, ignored) : nativeReleaseWarning(4500, {value});
    }
    if (kind == GRAPHICS_PUBLIC_VALUE_SET || kind == GRAPHICS_PUBLIC_COLOR_SET) {
        if (!get(receiver, field, value) || !dynamic(value, "set", {arg(0)}, ignored) || !get(receiver, "_native", native)) return false;
        if (native->IsNullOrUndefined()) return true;
        if (!data->Get(context(), 4).ToLocal(&value) || !get(native, value, method)) return false;
        if (kind == GRAPHICS_PUBLIC_VALUE_SET) return call(method, native, {arg(0)}, ignored);
        Arguments channels;
        for (const char* channel : {"r", "g", "b", "a"}) {
            if (!get(arg(0), channel, value)) return false;
            channels.push_back(value);
        }
        return call(method, native, channels, ignored);
    }
    if (kind == GRAPHICS_PUBLIC_CLEAR) {
        if (!get(receiver, "_pathOverride", value) || !get(receiver, value->IsUndefined() ? "_native" : "_pathOverride", native)) return false;
    } else if (kind == GRAPHICS_PUBLIC_DRAW) {
        if (!get(receiver, "_pathOverride", value)) return false;
        if (value->IsNull()) return true;
        if (!dynamic(receiver, "_ensureNative", {}, native)) return false;
    } else if (kind == GRAPHICS_PUBLIC_FILL_RECT) {
        if (!get(receiver, "_pathOverride", value)) return false;
        if (!value->IsUndefined()) return dynamic(receiver, "rect", {arg(0), arg(1), arg(2), arg(3)}, ignored) && dynamic(receiver, "fill", {}, ignored);
        if (!dynamic(receiver, "_ensureNative", {}, native)) return false;
    } else if (!get(receiver, "impl", native))
        return false;
    if (native->IsNullOrUndefined()) return true;
    if (!get(native, field, method)) return false;
    Arguments values;
    for (int index = 0; index < count.As<v8::Int32>()->Value(); ++index) {
        value = arg(static_cast<size_t>(index));
        if (field->StrictEquals(key("arc")) && value->IsUndefined() && index >= 3)
            value = index == 3 ? Value(v8::Integer::New(isolate(), 0)) : index == 4 ? Value(v8::Number::New(isolate(), 6.283185307))
                                                                                    : Value(v8::False(isolate()));
        values.push_back(value);
    }
    return call(method, native, values, ignored);
}
bool installGraphicsPublic(Object prototype, Object descriptors, Value setup) {
    for (const auto& entry : {std::pair<const char*, const char*>{"customMaterial", "_customMaterial"}, {"color", "_color"}, {"fillColor", "_fillColor"}, {"strokeColor", "_strokeColor"}}) {
        const std::string name(entry.first);
        const Method setter = name == "customMaterial" ? GRAPHICS_PUBLIC_MATERIAL_SET : name == "color" ? GRAPHICS_PUBLIC_COLOR_SET
                                                                                                        : GRAPHICS_PUBLIC_VALUE_SET;
        const auto backend = name == "color" ? "setColorRGBA" : name == "fillColor" ? "setFillColor"
                                                                                    : "setStrokeColor";
        if (!installMember(prototype, descriptors, entry.first, GRAPHICS_PUBLIC_GET, 0, true, setter, {setup, key(entry.second), v8::Integer::New(isolate(), 0), key(backend)}, true, true)) return false;
    }
    if (!installMember(prototype, descriptors, "impl", GRAPHICS_PUBLIC_IMPL_GET, 0, true, GRAPHICS_PUBLIC_IMPL_SET, {setup, undefined(), v8::Integer::New(isolate(), 0)}, true, true)) return false;
    const struct {
        const char* name;
        Method kind;
        int length;
        int count;
    } methods[]{
        {"_ensureNative", GRAPHICS_PUBLIC_ENSURE, 0, 0}, {"_syncNativeStyles", GRAPHICS_PUBLIC_STYLES, 0, 0}, {"onRestore", GRAPHICS_PUBLIC_RESTORE, 0, 0}, {"updateRenderer", GRAPHICS_PUBLIC_FLUSH, 0, 0}, {"activeSubModel", GRAPHICS_PUBLIC_WARN, 1, 0}, {"updateMaterial", GRAPHICS_PUBLIC_MATERIAL_UPDATE, 0, 0}, {"clear", GRAPHICS_PUBLIC_CLEAR, 0, 0}, {"moveTo", GRAPHICS_PUBLIC_PATH, 2, 2}, {"lineTo", GRAPHICS_PUBLIC_PATH, 2, 2}, {"close", GRAPHICS_PUBLIC_PATH, 0, 0}, {"rect", GRAPHICS_PUBLIC_PATH, 4, 4}, {"fillRect", GRAPHICS_PUBLIC_FILL_RECT, 4, 4}, {"roundRect", GRAPHICS_PUBLIC_PATH, 5, 5}, {"circle", GRAPHICS_PUBLIC_PATH, 3, 3}, {"ellipse", GRAPHICS_PUBLIC_PATH, 4, 4}, {"arc", GRAPHICS_PUBLIC_PATH, 3, 6}, {"bezierCurveTo", GRAPHICS_PUBLIC_PATH, 6, 6}, {"quadraticCurveTo", GRAPHICS_PUBLIC_PATH, 4, 4}, {"fill", GRAPHICS_PUBLIC_DRAW, 0, 0}, {"stroke", GRAPHICS_PUBLIC_DRAW, 0, 0}};
    for (const auto& entry : methods)
        if (!installMember(prototype, descriptors, entry.name, entry.kind, entry.length, false, NO_SETTER, {setup, key(entry.name), v8::Integer::New(isolate(), entry.count)}, true, true)) return false;
    return true;
}
bool diagnosticCall(Value state, Value field, const Arguments& arguments, bool assertion, Value& result) {
    const auto arg = [&](size_t index) -> Value { return index < arguments.size() ? arguments[index] : undefined(); };
    Value method;
    if (!get(state, field, method)) return false;
    if (assertion) {
        Value existing, formatting;
        if (!tagged(method, existing)) return false;
        constexpr const char* ASSERT_BACKEND = R"JS((condition,message,...optionalParams)=>{if(!condition){consterrorText=formatString(message,...optionalParams);{thrownewError(errorText);}}})JS";
        if (functionSource(method, ASSERT_BACKEND, true, "src/cocos-js/cc.js", true)) {
            if (!state->IsObject() || !state.As<v8::Object>()->GetPrivate(context(), diagnosticFormattingKey.Get(isolate())).ToLocal(&formatting)) return false;
            if (formatting->IsObject()) {
                if (!tagAssetMethod(method, DIAGNOSTIC_ASSERT_FAILURE, {formatting})) return false;
            } else if (!existing->IsArray() && !tagAssetMethod(method, SCHEDULER_ASSERT, {method}))
                return false;
        }
    }
    const uint32_t prefix = assertion ? 2 : 0;
    const auto count = arguments.size() > prefix ? arguments.size() - prefix : 0;
    const auto data = v8::Array::New(isolate(), static_cast<int>(count));
    for (uint32_t index = 0; index < count; ++index)
        if (!data->CreateDataProperty(context(), index, arguments[index + prefix]).FromMaybe(false)) return false;
    Arguments values;
    if (prefix) values = {arg(0), arg(1)};
    return each(data, [&](Value value) { values.push_back(value); return true; }) && call(method, undefined(), values, result);
}
bool diagnosticFormat(Value formatting, Value message, const Arguments& arguments, Value& result) {
    const auto array = [&](const Arguments& values) {
        const auto data = v8::Array::New(isolate(), static_cast<int>(values.size()));
        for (uint32_t index = 0; index < values.size(); ++index)
            data->CreateDataProperty(context(), index, values[index]).Check();
        return data;
    };
    Arguments values{message};
    if (!each(array(arguments), [&](Value value) { values.push_back(value); return true; })) return false;
    Value framework, helpers, formatter, apply;
    if (!get(formatting, "legacy", framework) || !get(framework, "js", helpers) || !get(helpers, "formatStr", formatter) || !get(formatter, "apply", apply)) return false;
    constexpr const char* FORMAT = R"JS(functionformatStr(msg,...subst){if(arguments.length===0){return'';}if(subst.length===0){return`${msg}`;}consthasSubstitution=typeofmsg==='string'&&REGEXP_NUM_OR_STR.test(msg);if(hasSubstitution){for(constargofsubst){constregExpToTest=typeofarg==='number'?REGEXP_NUM_OR_STR:REGEXP_STR;if(regExpToTest.test(msg)){constnotReplaceFunction=`${arg}`;msg=msg.replace(regExpToTest,notReplaceFunction);}else{msg+=`${arg}`;}}}else{for(constargofsubst){msg+=`${arg}`;}}returnmsg;})JS";
    if (!apply->StrictEquals(js(applyBuiltin)) || !functionSource(formatter, FORMAT, true, "src/cocos-js/cc.js", true)) return call(apply, formatter, {v8::Null(isolate()), array(values)}, result);
    Value expression, prototype, stringPrototype, expected, selected, descriptor;
    bool intrinsic = get(formatting, "numberExpression", expression) && get(formatting, "stringPrototype", stringPrototype);
    for (const auto* name : {"test", "exec"}) {
        if (!intrinsic) break;
        if (!get(formatting, name, expected)) return false;
        intrinsic = passiveProperty(expression, key(name), "value", selected) && selected->StrictEquals(expected) && functionSource(expected, std::strcmp(name, "test") == 0 ? "functiontest(){[nativecode]}" : "functionexec(){[nativecode]}", false, "src/cocos-js/cc.js", true);
    }
    if (intrinsic) {
        if (!get(formatting, "replace", expected)) return false;
        intrinsic = passiveProperty(stringPrototype, key("replace"), "value", selected) && selected->StrictEquals(expected) && functionSource(expected, "functionreplace(){[nativecode]}", false, "src/cocos-js/cc.js", true);
    }
    if (intrinsic) {
        if (!get(formatting, "regexpReplace", expected) || !get(formatting, "globalGetter", selected) || !get(formatting, "regexpPrototype", prototype)) return false;
        intrinsic = passiveProperty(expression, v8::Symbol::GetReplace(isolate()), "value", descriptor) && descriptor->StrictEquals(expected) &&
                    passiveProperty(prototype, key("global"), "get", descriptor) && descriptor->StrictEquals(selected);
    }
    if (!intrinsic) return call(apply, formatter, {v8::Null(isolate()), array(values)}, result);
    message = values[0];
    if (values.size() == 1) {
        v8::Local<v8::String> text;
        if (!message->ToString(context()).ToLocal(&text)) return false;
        result = text;
        return true;
    }
    Value numberExpression, stringExpression, matches;
    if (!get(formatting, "numberExpression", numberExpression) || !get(formatting, "stringExpression", stringExpression)) return false;
    bool substitutions = false;
    if (message->IsString()) {
        if (!dynamic(numberExpression, "test", {message}, matches)) return false;
        substitutions = truth(matches);
    }
    Arguments parameters(values.begin() + 1, values.end());
    if (!each(array(parameters), [&](Value value) {
            const auto expression = value->IsNumber() ? numberExpression : stringExpression;
            bool replace = false;
            if (substitutions) {
                if (!dynamic(expression, "test", {message}, matches)) return false;
                replace = truth(matches);
            }
            v8::Local<v8::String> text;
            if (!value->ToString(context()).ToLocal(&text)) return false;
            if (replace) return dynamic(message, "replace", {expression, text}, message);
            return add_native_pointer_values(message, v8::String::Concat(isolate(), key(" "), text), message);
        })) return false;
    result = message;
    return true;
}
bool diagnosticAssertFailure(Object data, const Arguments& arguments, Value& result) {
    result = undefined();
    if (!arguments.empty() && truth(arguments[0])) return true;
    Value formatting, message, constructor, error;
    const auto input = arguments.size() > 1 ? arguments[1] : undefined();
    const Arguments parameters(arguments.begin() + std::min<size_t>(2, arguments.size()), arguments.end());
    if (!data->Get(context(), 1).ToLocal(&formatting) || !diagnosticFormat(formatting, input, parameters, message) ||
        !get(context()->Global(), "Error", constructor) || !construct(constructor, {message}, constructor, error)) return false;
    isolate()->ThrowException(error);
    return false;
}
bool diagnosticIDCall(Object data, const Arguments& arguments, Value& result) {
    const auto arg = [&](size_t index) -> Value { return index < arguments.size() ? arguments[index] : undefined(); };
    Value state, field, formatting, category, mode, debug, message;
    if (!data->Get(context(), 1).ToLocal(&state) || !data->Get(context(), 2).ToLocal(&field) || !data->Get(context(), 3).ToLocal(&formatting) || !data->Get(context(), 4).ToLocal(&category) || !data->Get(context(), 5).ToLocal(&mode)) return false;
    const bool assertion = mode->StrictEquals(v8::Integer::New(isolate(), 2)), getError = mode->StrictEquals(v8::Integer::New(isolate(), 1));
    result = undefined();
    if (assertion && truth(arg(0))) return true;
    const auto id = arg(assertion ? 1 : 0);
    const auto prefix = assertion ? 2U : 1U;
    const auto count = arguments.size() > prefix ? arguments.size() - prefix : 0;
    const auto parameters = v8::Array::New(isolate(), static_cast<int>(count));
    for (uint32_t index = 0; index < count; ++index)
        if (!parameters->CreateDataProperty(context(), index, arguments[index + prefix]).FromMaybe(false)) return false;
    Arguments values;
    if (!each(parameters, [&](Value value) { values.push_back(value); return true; }) || !get(formatting, "debug", debug)) return false;
    if (truth(debug)) {
        Value infos;
        if (!get(formatting, "infos", infos) || !get(infos, id, message)) return false;
        if (!truth(message)) message = key("unknown id");
        if (!values.empty() && !diagnosticFormat(formatting, message, values, message)) return false;
    } else {
        Value url;
        v8::Local<v8::String> first, second, label, address;
        if (!category->ToString(context()).ToLocal(&label) || !id->ToString(context()).ToLocal(&first) || !get(formatting, "url", url) || !url->ToString(context()).ToLocal(&address) || !id->ToString(context()).ToLocal(&second)) return false;
        auto text = v8::String::Concat(isolate(), label, key(" "));
        text = v8::String::Concat(isolate(), text, first);
        text = v8::String::Concat(isolate(), text, key(", please go to "));
        text = v8::String::Concat(isolate(), text, address);
        text = v8::String::Concat(isolate(), text, key("#"));
        text = v8::String::Concat(isolate(), text, second);
        message = v8::String::Concat(isolate(), text, key(" to see details."));
        if (!values.empty()) {
            const auto joined = v8::Array::New(isolate(), static_cast<int>(values.size()));
            for (uint32_t index = 0; index < values.size(); ++index)
                if (!joined->CreateDataProperty(context(), index, values[index]).FromMaybe(false)) return false;
            Value suffix;
            v8::Local<v8::String> rendered;
            if (!dynamic(joined, "join", {key(", ")}, suffix) || !suffix->ToString(context()).ToLocal(&rendered)) return false;
            message = v8::String::Concat(isolate(), message.As<v8::String>(), key(" Arguments: "));
            message = v8::String::Concat(isolate(), message.As<v8::String>(), rendered);
        }
    }
    if (getError) {
        result = message;
        return true;
    }
    Value ignored;
    return diagnosticCall(state, field, assertion ? Arguments{v8::False(isolate()), message} : Arguments{message}, assertion, ignored);
}
bool vec3InterpolationCall(Object data, const Arguments& arguments, Value& result) {
    const auto arg = [&](size_t index) -> Value { return index < arguments.size() ? arguments[index] : undefined(); };
    Value type, operation, state;
    if (!data->Get(context(), 1).ToLocal(&type) || !data->Get(context(), 3).ToLocal(&operation) || !data->Get(context(), 4).ToLocal(&state)) return false;
    const auto is = [&](const char* name) { return operation->StrictEquals(key(name)); };
    const auto number = [&](double value) -> Value { return v8::Number::New(isolate(), value); };
    const auto compare = [&](Value value, double limit, bool less, bool& matches) {
        int order;
        bool unordered;
        if (!compare_native_pointer_values(value, number(limit), order, unordered)) return false;
        matches = !unordered && (less ? order < 0 : order > 0);
        return true;
    };
    const auto trig = [&](Value input, double (*function)(double), Value& output) {
        double value;
        if (!input->NumberValue(context()).To(&value)) return false;
        output = number(function(value));
        return true;
    };
    const char* const fields[]{"x", "y", "z"};
    if (is("angle")) {
        const auto magnitude = [&](Value vector, Value& sum) {
            for (unsigned index = 0; index < 3; ++index) {
                Value a, b, product;
                if (!get(vector, fields[index], a) || !get(vector, fields[index], b) || !multiply_native_pointer_values(a, b, product)) return false;
                if (index == 0)
                    sum = product;
                else if (!add_native_pointer_values(sum, product, sum))
                    return false;
            }
            return true;
        };
        Value a, b, dot, product, root, cosine;
        if (!magnitude(arg(0), a) || !magnitude(arg(1), b)) return false;
        if (a->StrictEquals(number(0)) || b->StrictEquals(number(0))) {
            result = number(0);
            return true;
        }
        for (unsigned index = 0; index < 3; ++index) {
            Value left, right;
            if (!get(arg(0), fields[index], left) || !get(arg(1), fields[index], right) || !multiply_native_pointer_values(left, right, product)) return false;
            if (index == 0)
                dot = product;
            else if (!add_native_pointer_values(dot, product, dot))
                return false;
        }
        bool lower, upper;
        if (!multiply_native_pointer_values(a, b, product) || !trig(product, std::sqrt, root) || !divide_native_pointer_values(dot, root, cosine) || !compare(cosine, -1, true, lower)) return false;
        if (lower)
            cosine = number(-1);
        else {
            if (!compare(cosine, 1, false, upper)) return false;
            if (upper) cosine = number(1);
        }
        return trig(cosine, std::acos, result);
    }
    if (is("signedAngle")) {
        Value angle, cross, dot, cache;
        bool negative;
        if (!state.As<v8::Object>()->Get(context(), 0).ToLocal(&cache) || !dynamic(type, "angle", {arg(0), arg(1)}, angle) || !dynamic(type, "cross", {cache, arg(0), arg(1)}, cross) || !dynamic(type, "dot", {cross, arg(2)}, dot) || !compare(dot, 0, true, negative)) return false;
        if (negative) return negate_native_pointer_value(angle, result);
        result = angle;
        return true;
    }
    if (is("transformQuat")) {
        const auto product = [&](Value left, const char* lfield, bool negative, Value right, const char* rfield, Value& value) {
            Value a, b;
            return get(left, lfield, a) && (!negative || negate_native_pointer_value(a, a)) && get(right, rfield, b) && multiply_native_pointer_values(a, b, value);
        };
        std::array<Value, 4> intermediate;
        const char* const first[]{"x", "y", "z"};
        const char* const second[]{"y", "z", "x"};
        const char* const third[]{"z", "x", "y"};
        for (unsigned index = 0; index < 3; ++index) {
            Value a, b, c;
            if (!product(arg(2), "w", false, arg(1), first[index], a) || !product(arg(2), second[index], false, arg(1), third[index], b) || !add_native_pointer_values(a, b, a) || !product(arg(2), third[index], false, arg(1), second[index], c) || !subtract_native_pointer_values(a, c, intermediate[index])) return false;
        }
        Value a, b, c;
        if (!product(arg(2), "x", true, arg(1), "x", a) || !product(arg(2), "y", false, arg(1), "y", b) || !subtract_native_pointer_values(a, b, a) || !product(arg(2), "z", false, arg(1), "z", c) || !subtract_native_pointer_values(a, c, intermediate[3])) return false;
        const auto term = [&](Value input, const char* field, bool negative, Value& output) {
            Value q;
            return get(arg(2), field, q) && (!negative || negate_native_pointer_value(q, q)) && multiply_native_pointer_values(input, q, output);
        };
        for (unsigned index = 0; index < 3; ++index) {
            if (!term(intermediate[index], "w", false, a) || !term(intermediate[3], first[index], true, b) || !add_native_pointer_values(a, b, a) || !term(intermediate[(index + 1) % 3], third[index], true, c) || !add_native_pointer_values(a, c, a) || !term(intermediate[(index + 2) % 3], second[index], true, c) || !subtract_native_pointer_values(a, c, a) || !set(arg(0), first[index], a)) return false;
        }
        result = arg(0);
        return true;
    }
    Value fromLength, toLength, length, dot, temporary;
    bool near, opposite;
    if (!dynamic(type, "len", {arg(1)}, fromLength) || !dynamic(type, "len", {arg(2)}, toLength) || !compare(fromLength, 0.00001, true, near)) return false;
    if (!near && !compare(toLength, 0.00001, true, near)) return false;
    if (near) return dynamic(type, "lerp", {arg(0), arg(1), arg(2), arg(3)}, result);
    if (!subtract_native_pointer_values(toLength, fromLength, temporary) || !multiply_native_pointer_values(temporary, arg(3), temporary) || !add_native_pointer_values(fromLength, temporary, length) || !dynamic(type, "dot", {arg(1), arg(2)}, dot) || !multiply_native_pointer_values(fromLength, toLength, temporary) || !divide_native_pointer_values(dot, temporary, dot) || !compare(dot, 1 - 0.00001, false, near)) return false;
    if (near) return dynamic(type, "lerp", {arg(0), arg(1), arg(2), arg(3)}, result);
    if (!compare(dot, -1 + 0.00001, true, opposite)) return false;
    std::array<Value, 4> cache;
    for (unsigned index = 0; index < cache.size(); ++index)
        if (!state.As<v8::Object>()->Get(context(), index).ToLocal(&cache[index])) return false;
    Value from, to, angle, ignored, method;
    if (!opposite && (!trig(dot, std::acos, angle) || !multiply_native_pointer_values(angle, arg(3), angle))) return false;
    if (!get(type, "multiplyScalar", method) || !divide_native_pointer_values(number(1), fromLength, temporary) || !call(method, type, {cache[0], arg(1), temporary}, from)) return false;
    if (opposite) {
        if (!dynamic(type, "generateOrthogonal", {cache[1], from}, to) || !multiply_native_pointer_values(number(3.141592653589793), arg(3), angle) || !multiply_native_pointer_values(angle, number(0.5), angle)) return false;
        Value sine, cosine;
        if (!trig(angle, std::sin, sine)) return false;
        for (unsigned index = 0; index < 3; ++index) {
            if (!get(to, fields[index], temporary) || !multiply_native_pointer_values(sine, temporary, temporary) || !set(cache[3], fields[index], temporary)) return false;
        }
        if (!trig(angle, std::cos, cosine) || !set(cache[3], "w", cosine) || !dynamic(type, "transformQuat", {cache[2], from, cache[3]}, ignored)) return false;
    } else {
        if (!get(type, "multiplyScalar", method) || !divide_native_pointer_values(number(1), toLength, temporary) || !call(method, type, {cache[1], arg(2), temporary}, to) ||
            !get(type, "scaleAndAdd", method) || !negate_native_pointer_value(dot, temporary) || !call(method, type, {cache[2], to, from, temporary}, ignored) ||
            !dynamic(type, "normalize", {cache[2], cache[2]}, ignored) ||
            !get(type, "multiplyScalar", method) || !trig(angle, std::sin, temporary) || !call(method, type, {cache[2], cache[2], temporary}, ignored) ||
            !get(type, "scaleAndAdd", method) || !trig(angle, std::cos, temporary) || !call(method, type, {cache[2], cache[2], from, temporary}, ignored)) return false;
    }
    if (!dynamic(type, "multiplyScalar", {arg(0), cache[2], length}, ignored)) return false;
    result = arg(0);
    return true;
}
bool vec3StaticCall(Object data, const Arguments& arguments, Value& result) {
    const auto arg = [&](size_t index) -> Value { return index < arguments.size() ? arguments[index] : undefined(); };
    Value type, operation;
    if (!data->Get(context(), 1).ToLocal(&type) || !data->Get(context(), 3).ToLocal(&operation)) return false;
    const auto is = [&](const char* name) { return operation->StrictEquals(key(name)); };
    const auto zero = v8::Integer::New(isolate(), 0);
    if (is("projectOnPlane")) {
        Value subtract, projected;
        return get(type, "subtract", subtract) && dynamic(type, "project", {arg(0), arg(1), arg(2)}, projected) && call(subtract, type, {arg(0), arg(1), projected}, result);
    }
    if (is("project")) {
        Value length, method, dot, scale;
        int order;
        bool unordered;
        if (!dynamic(type, "lengthSqr", {arg(2)}, length) || !compare_native_pointer_values(length, v8::Number::New(isolate(), 0.000001), order, unordered)) return false;
        if (!unordered && order < 0) return dynamic(type, "set", {arg(0), zero, zero, zero}, result);
        return get(type, "multiplyScalar", method) && dynamic(type, "dot", {arg(1), arg(2)}, dot) && divide_native_pointer_values(dot, length, scale) && call(method, type, {arg(0), arg(2), scale}, result);
    }
    const char* const fields[]{"x", "y", "z"};
    const auto read = [&](Value vector, std::array<Value, 3>& values) {
        for (unsigned index = 0; index < 3; ++index)
            if (!get(vector, fields[index], values[index])) return false;
        return true;
    };
    const auto squareSum = [&](const std::array<Value, 3>& values, Value& sum) {
        for (unsigned index = 0; index < 3; ++index) {
            Value product;
            if (!multiply_native_pointer_values(values[index], values[index], product)) return false;
            if (index == 0)
                sum = product;
            else if (!add_native_pointer_values(sum, product, sum))
                return false;
        }
        return true;
    };
    if (is("generateOrthogonal")) {
        std::array<Value, 3> values;
        std::array<double, 3> absolute;
        if (!read(arg(1), values)) return false;
        for (unsigned index = 0; index < 3; ++index) {
            if (!values[index]->NumberValue(context()).To(&absolute[index])) return false;
            absolute[index] = std::fabs(absolute[index]);
        }
        Value method, negative, ignored;
        if (!get(type, "set", method)) return false;
        Arguments inputs{arg(0)};
        if (absolute[0] < absolute[1] && absolute[0] < absolute[2]) {
            if (!negate_native_pointer_value(values[1], negative)) return false;
            inputs.insert(inputs.end(), {zero, values[2], negative});
        } else if (absolute[1] < absolute[2]) {
            if (!negate_native_pointer_value(values[0], negative)) return false;
            inputs.insert(inputs.end(), {values[2], zero, negative});
        } else {
            if (!negate_native_pointer_value(values[0], negative)) return false;
            inputs.insert(inputs.end(), {values[1], negative, zero});
        }
        return call(method, type, inputs, ignored) && dynamic(type, "normalize", {arg(0), arg(0)}, result);
    }
    if (is("len") || is("lengthSqr") || is("normalize")) {
        std::array<Value, 3> values;
        Value sum;
        if (!read(is("normalize") ? arg(1) : arg(0), values) || !squareSum(values, sum)) return false;
        if (is("lengthSqr")) {
            result = sum;
            return true;
        }
        if (is("len")) {
            double number;
            if (!sum->NumberValue(context()).To(&number)) return false;
            result = v8::Number::New(isolate(), std::sqrt(number));
            return true;
        }
        int order;
        bool unordered;
        if (!compare_native_pointer_values(sum, zero, order, unordered)) return false;
        double scale = 0;
        const bool nonzero = !unordered && order > 0;
        if (nonzero) {
            double number;
            if (!sum->NumberValue(context()).To(&number)) return false;
            scale = 1 / std::sqrt(number);
        }
        for (unsigned index = 0; index < 3; ++index) {
            Value value = zero;
            if (nonzero && !multiply_native_pointer_values(values[index], v8::Number::New(isolate(), scale), value)) return false;
            if (!set(arg(0), fields[index], value)) return false;
        }
        result = arg(0);
        return true;
    }
    if (is("cross")) {
        std::array<Value, 3> a, b;
        if (!read(arg(1), a) || !read(arg(2), b)) return false;
        for (unsigned index = 0; index < 3; ++index) {
            const auto first = (index + 1) % 3, second = (index + 2) % 3;
            Value left, right, value;
            if (!multiply_native_pointer_values(a[first], b[second], left) || !multiply_native_pointer_values(a[second], b[first], right) || !subtract_native_pointer_values(left, right, value) || !set(arg(0), fields[index], value)) return false;
        }
        result = arg(0);
        return true;
    }
    if (is("dot")) {
        for (unsigned index = 0; index < 3; ++index) {
            Value a, b, product;
            if (!get(arg(0), fields[index], a) || !get(arg(1), fields[index], b) || !multiply_native_pointer_values(a, b, product)) return false;
            if (index == 0)
                result = product;
            else if (!add_native_pointer_values(result, product, result))
                return false;
        }
        return true;
    }
    for (unsigned index = 0; index < 3; ++index) {
        Value a, b, value;
        {
            if (!get(arg(1), fields[index], a)) return false;
            if (is("copy"))
                value = a;
            else if (is("multiplyScalar")) {
                if (!multiply_native_pointer_values(a, arg(2), value)) return false;
            } else {
                if (!get(arg(2), fields[index], b)) return false;
                if (is("add")) {
                    if (!add_native_pointer_values(a, b, value)) return false;
                } else if (is("subtract")) {
                    if (!subtract_native_pointer_values(a, b, value)) return false;
                } else if (is("multiply")) {
                    if (!multiply_native_pointer_values(a, b, value)) return false;
                } else if (is("divide")) {
                    if (!divide_native_pointer_values(a, b, value)) return false;
                } else if (is("scaleAndAdd")) {
                    if (!multiply_native_pointer_values(b, arg(3), value) || !add_native_pointer_values(a, value, value)) return false;
                } else if (is("lerp")) {
                    Value next;
                    if (!get(arg(1), fields[index], next) || !subtract_native_pointer_values(b, next, value) || !multiply_native_pointer_values(arg(3), value, value) || !add_native_pointer_values(a, value, value)) return false;
                } else
                    return fail("Unknown Vec3 static operation");
            }
        }
        if (!set(arg(0), fields[index], value)) return false;
    }
    result = arg(0);
    return true;
}
bool vec3ValueCall(Method kind, Object data, Value receiver, const Arguments& arguments, Value& result) {
    const auto arg = [&](size_t index) -> Value { return index < arguments.size() ? arguments[index] : undefined(); };
    Value type, base;
    if (!data->Get(context(), 1).ToLocal(&type) || !data->Get(context(), 2).ToLocal(&base)) return false;
    if (kind == VEC3_CONSTRUCT) {
        Value parent;
        if (!call(js(reflectPrototype), undefined(), {arg(0)}, parent)) return false;
        if (parent->StrictEquals(type)) {
            if (!allocate(arg(2), result)) return false;
        } else if (!construct(parent, {}, arg(2), result))
            return false;
        const auto inputs = arg(1).As<v8::Array>();
        if (!inputs->Get(context(), 0).ToLocal(&receiver)) return false;
        const bool object = receiver->IsNull() || (receiver->IsObject() && !receiver.As<v8::Object>()->IsCallable());
        unsigned index = 0;
        for (const char* field : {"x", "y", "z"}) {
            Value value;
            if (object) {
                if (!get(receiver, field, value)) return false;
            } else {
                if (!inputs->Get(context(), index).ToLocal(&value)) return false;
                if (!truth(value)) value = v8::Integer::New(isolate(), 0);
            }
            if (!set(result, field, value)) return false;
            ++index;
        }
        return true;
    }
    if (kind == VEC3_EQUALS) {
        Value method;
        const auto epsilon = arg(1)->IsUndefined() ? Value(v8::Number::New(isolate(), 0.000001)) : arg(1);
        return get(type, "equals", method) && call(method, type, {receiver, arg(0), epsilon}, result);
    }
    if (kind == VEC3_STATIC_EQUALS) {
        std::array<Value, 3> first, second;
        const char* const fields[]{"x", "y", "z"};
        for (unsigned index = 0; index < 3; ++index)
            if (!get(arg(0), fields[index], first[index])) return false;
        for (unsigned index = 0; index < 3; ++index)
            if (!get(arg(1), fields[index], second[index])) return false;
        const auto epsilon = arg(2)->IsUndefined() ? Value(v8::Number::New(isolate(), 0.000001)) : arg(2);
        for (unsigned index = 0; index < 3; ++index) {
            Value difference;
            double delta, a, b, tolerance;
            if (!subtract_native_pointer_values(first[index], second[index], difference) || !difference->NumberValue(context()).To(&delta) ||
                !first[index]->NumberValue(context()).To(&a) || !second[index]->NumberValue(context()).To(&b) || !epsilon->NumberValue(context()).To(&tolerance)) return false;
            const auto scale = std::isnan(a) || std::isnan(b) ? std::numeric_limits<double>::quiet_NaN() : std::max({1.0, std::fabs(a), std::fabs(b)});
            if (!(std::fabs(delta) <= tolerance * scale)) {
                result = v8::False(isolate());
                return true;
            }
        }
        result = v8::True(isolate());
        return true;
    }
    if (kind == VEC3_STRICT_EQUALS || kind == VEC3_STATIC_STRICT_EQUALS) {
        const auto first = kind == VEC3_STRICT_EQUALS ? receiver : arg(0), second = kind == VEC3_STRICT_EQUALS ? arg(0) : arg(1);
        for (const char* field : {"x", "y", "z"}) {
            Value a, b;
            if (!get(first, field, a) || !get(second, field, b)) return false;
            if (!a->StrictEquals(b)) {
                result = v8::False(isolate());
                return true;
            }
        }
        result = v8::True(isolate());
        return true;
    }
    std::array<Value, 3> inputs{arg(0), arg(1), arg(2)};
    if (kind == VEC3_CLONE) {
        unsigned index = 0;
        for (const char* field : {"x", "y", "z"})
            if (!get(receiver, field, inputs[index++])) return false;
    }
    Value parent;
    if (!call(js(reflectPrototype), undefined(), {type}, parent)) return false;
    if (parent->StrictEquals(base)) {
        if (!allocate(type, result)) return false;
    } else if (!construct(parent, {}, type, result))
        return false;
    unsigned index = 0;
    const bool object = inputs[0]->IsNull() || (inputs[0]->IsObject() && !inputs[0].As<v8::Object>()->IsCallable());
    for (const char* field : {"x", "y", "z"}) {
        Value value;
        if (object) {
            if (!get(inputs[0], field, value)) return false;
        } else {
            value = inputs[index];
            if (!truth(value)) value = v8::Integer::New(isolate(), 0);
        }
        if (!set(result, field, value)) return false;
        ++index;
    }
    return true;
}
bool vec2ConstructorCall(Method kind, Object data, Value receiver, const Arguments& arguments, Value& result) {
    const auto arg = [&](size_t index) -> Value { return index < arguments.size() ? arguments[index] : undefined(); };
    Value type, parent, x, y;
    if (!data->Get(context(), 1).ToLocal(&type)) return false;
    if (kind == VEC2_EQUALS) {
        Value method;
        const auto epsilon = arg(1)->IsUndefined() ? Value(v8::Number::New(isolate(), 0.000001)) : arg(1);
        return get(type, "equals", method) && call(method, type, {receiver, arg(0), epsilon}, result);
    }
    if (kind == VEC2_STATIC_EQUALS) {
        const auto epsilon = arg(2)->IsUndefined() ? Value(v8::Number::New(isolate(), 0.000001)) : arg(2);
        for (const auto* field : {"x", "y"}) {
            Value first, second, difference;
            double delta, a, b, tolerance;
            if (!get(arg(0), field, first) || !get(arg(1), field, second) || !subtract_native_pointer_values(first, second, difference) || !difference->NumberValue(context()).To(&delta) ||
                !get(arg(0), field, first) || !first->NumberValue(context()).To(&a) || !get(arg(1), field, second) || !second->NumberValue(context()).To(&b) || !epsilon->NumberValue(context()).To(&tolerance)) return false;
            const auto scale = std::isnan(a) || std::isnan(b) ? std::numeric_limits<double>::quiet_NaN() : std::max({1.0, std::fabs(a), std::fabs(b)});
            if (!(std::fabs(delta) <= tolerance * scale)) {
                result = v8::False(isolate());
                return true;
            }
        }
        result = v8::True(isolate());
        return true;
    }
    if (kind == VEC2_STRICT_EQUALS || kind == VEC2_STATIC_STRICT_EQUALS) {
        if (kind == VEC2_STRICT_EQUALS && !truth(arg(0))) {
            result = arg(0);
            return true;
        }
        const auto first = kind == VEC2_STRICT_EQUALS ? receiver : arg(0), second = kind == VEC2_STRICT_EQUALS ? arg(0) : arg(1);
        for (const auto* field : {"x", "y"}) {
            Value a, b;
            if (!get(first, field, a) || !get(second, field, b)) return false;
            if (!a->StrictEquals(b)) {
                result = v8::False(isolate());
                return true;
            }
        }
        result = v8::True(isolate());
        return true;
    }
    if (kind == VEC2_FACTORY) return construct(type, {arg(0), arg(1)}, type, result);
    if (kind == VEC2_CLONE) return get(receiver, "x", x) && get(receiver, "y", y) && construct(type, {x, y}, type, result);
    if (!call(js(reflectPrototype), undefined(), {arg(0)}, parent)) return false;
    if (parent->StrictEquals(type)) {
        if (!allocate(arg(2), result)) return false;
    } else if (!construct(parent, {}, arg(2), result))
        return false;
    const auto inputs = arg(1).As<v8::Array>();
    x = y = undefined();
    if ((inputs->Length() > 0 && !get(inputs, v8::Integer::New(isolate(), 0), x)) || (inputs->Length() > 1 && !get(inputs, v8::Integer::New(isolate(), 1), y))) return false;
    return initializeVec2(result, x, y);
}
bool cameraShellCall(Method kind, Object data, Value receiver, const Arguments& arguments, Value& result) {
    const auto arg = [&](size_t i) -> Value { return i < arguments.size() ? arguments[i] : undefined(); };
    const auto capture = [&](uint32_t index, Value& value) { return data->Get(context(), index).ToLocal(&value); };
    Value setup, name, value, other, native, method, ignored;
    result = undefined();
    if (kind == RECT_CONSTRUCT) {
        Value base, parent;
        if (!capture(1, base) || !call(js(reflectPrototype), undefined(), {arg(0)}, parent)) return false;
        if (parent->StrictEquals(base)) {
            if (!allocate(arg(2), result)) return false;
        } else if (!construct(parent, {}, arg(2), result))
            return false;
        Arguments coordinates;
        for (uint32_t i = 0; i < 4; ++i) {
            if (!get(arg(1), v8::Integer::NewFromUnsigned(isolate(), i), value)) return false;
            coordinates.push_back(value);
        }
        return initializeRect(result, coordinates);
    }
    if (kind == RECT_FACTORY) return capture(1, value) && construct(value, {arg(0), arg(1), arg(2), arg(3)}, value, result);
    if (kind == COLOR_EQUALS) {
        // Capture the receiver's storage before the falsy argument check, then
        // read one channel at a time. User getters may mutate the next channel.
        Value data;
        if (!get(receiver, "_data", data)) return false;
        result = arg(0);
        if (!truth(result)) return true;
        uint32_t index = 0;
        for (const char* channel : {"r", "g", "b", "a"}) {
            if (!get(data, key(std::to_string(index++).c_str()), value) || !get(arg(0), channel, other)) return false;
            if (!value->StrictEquals(other)) {
                result = v8::False(isolate());
                return true;
            }
        }
        result = v8::True(isolate());
        return true;
    }
    if (kind == COLOR_TO_BITS) {
        uint32_t packed = 0;
        int shift = 24;
        for (const char* channel : {"a", "b", "g", "r"}) {
            int32_t number;
            if (!get(arg(0), channel, value) || !bitwise_native_pointer_values(value, v8::Integer::New(isolate(), 0), true, value) || !value->Int32Value(context()).To(&number)) return false;
            packed |= static_cast<uint32_t>(number) << shift;
            shift -= 8;
        }
        result = v8::Integer::NewFromUnsigned(isolate(), packed);
        return true;
    }
    if (kind == RECT_SET_VALUE || kind == RECT_EQUALS) {
        const bool object = (arg(0)->IsObject() && !arg(0).As<v8::Object>()->IsCallable()) || arg(0)->IsNull();
        int index = 0;
        for (const char* field : {"x", "y", "width", "height"}) {
            if (kind == RECT_EQUALS) {
                if (!get(receiver, field, value) || !get(arg(0), field, other)) return false;
                if (!value->StrictEquals(other)) {
                    result = v8::False(isolate());
                    return true;
                }
            } else {
                if (object) {
                    if (!get(arg(0), field, value)) return false;
                } else {
                    value = arg(index);
                    if (!truth(value)) value = v8::Integer::New(isolate(), 0);
                }
                if (!set(receiver, field, value)) return false;
            }
            ++index;
        }
        result = kind == RECT_EQUALS ? Value(v8::True(isolate())) : receiver;
        return true;
    }
    if (kind == CAMERA_POST_GET || kind == CAMERA_POST_SET) {
        Value field;
        if (!capture(1, name) || !capture(2, field)) return false;
        if (kind == CAMERA_POST_GET) return get(receiver, field, result);
        if (!set(receiver, field, arg(0)) || !get(receiver, "_camera", value)) return false;
        return !truth(value) || (get(receiver, "_camera", value) && set(value, name, arg(0)));
    }
    if (!capture(1, setup) || !capture(2, name)) return false;
    const v8::String::Utf8Value text(isolate(), name);
    const std::string_view field(*text, text.length());
    if (kind == CAMERA_SHELL_METHOD) {
        if (field == "_createCamera") return get(receiver, "_native", native) && dynamic(native, "createCamera", {}, ignored);
        if (field == "_onTargetTextureChanged") {
            Value declaration;
            if (!get(receiver, "node", value)) return false;
            return value->IsNullOrUndefined() || (get(value, "emit", method) && get(setup, "declaration", declaration) && get(declaration, "TARGET_TEXTURE_CHANGE", other) && call(method, value, {other, receiver}, ignored));
        }
        if (field == "_onCameraCreated") {
            if (!get(receiver, "camera", value) || !set(receiver, "_renderCamera", value) || !get(receiver, "_renderCamera", value) || !get(receiver, "_postProcess", other) || !set(value, "postProcess", other)) return false;
            return get(receiver, "_renderCamera", value) && get(receiver, "_usePostProcess", other) && set(value, "usePostProcess", other);
        }
        if (!get(receiver, "_native", native) || !get(native, "setColor", method) || !get(setup, "color", value) || !get(value, "toUint32", other)) return false;
        Value color;
        if (!get(receiver, "_colorValue", color) || !call(other, value, {color}, color) || !call(method, native, {color}, ignored)) return false;
        return get(receiver, "_native", native) && get(native, "setViewport", method) && get(receiver, "_rectValue", value) && call(method, native, {value}, ignored);
    }
    const char* alias = field == "clearColor" ? "_color" : field == "rect"        ? "_rect"
                                                       : field == "targetTexture" ? "_targetTexture"
                                                       : field == "_camera"       ? "camera"
                                                                                  : nullptr;
    if (alias) return kind == CAMERA_VIEW_GET ? get(receiver, alias, result) : set(receiver, alias, arg(0));
    if (field == "visibility") {
        Value mask, invoker;
        if (kind == CAMERA_VIEW_SET) {
            int order;
            bool unordered;
            if (!compare_native_pointer_values(arg(0), v8::Integer::New(isolate(), 0), order, unordered) || !set(receiver, "_signedVisibility", v8::Boolean::New(isolate(), !unordered && order < 0))) return false;
        }
        if (!get(setup, "mask", mask) || !get(mask, kind == CAMERA_VIEW_GET ? "get" : "set", method) || !get(method, "call", invoker)) return false;
        if (kind == CAMERA_VIEW_SET) {
            uint32_t bits;
            return bitwise_native_pointer_values(arg(0), v8::Integer::New(isolate(), 0), true, value) && value->Uint32Value(context()).To(&bits) && invokeCall(method, invoker, receiver, {v8::Integer::NewFromUnsigned(isolate(), bits)}, ignored);
        }
        if (!invokeCall(method, invoker, receiver, {}, result) || !get(receiver, "_signedVisibility", value)) return false;
        if (truth(value)) {
            if (!bitwise_native_pointer_values(result, v8::Integer::New(isolate(), 0), true, result)) return false;
        }
        return true;
    }
    if (field == "camera") return get(receiver, "_native", native) && dynamic(native, "getCamera", {}, result);
    if (field == "_color") {
        if (kind == CAMERA_VIEW_GET) {
            if (!get(receiver, "_native", native)) return false;
            value = undefined();
            if (!native->IsNullOrUndefined() && !dynamic(native, "getColor", {}, value)) return false;
            if (!value->IsUndefined()) {
                if (!get(receiver, "_lastColor", other)) return false;
                if (!value->StrictEquals(other)) {
                    Value color;
                    if (!set(receiver, "_lastColor", value) || !get(setup, "color", color) || !get(color, "fromUint32", method) || !get(receiver, "_colorValue", other) || !call(method, color, {other, value}, ignored)) return false;
                }
            }
            return get(receiver, "_colorValue", result);
        }
        if (!get(receiver, "_colorValue", value) || !dynamic(value, "set", {arg(0)}, ignored) || !get(setup, "color", value) || !dynamic(value, "toUint32", {arg(0)}, other) || !set(receiver, "_lastColor", other)) return false;
        return get(receiver, "_native", native) && get(native, "setColor", method) && get(receiver, "_lastColor", value) && call(method, native, {value}, ignored);
    }
    if (field == "_rect") {
        if (kind == CAMERA_VIEW_SET) return set(receiver, "_rectValue", arg(0)) && get(receiver, "_lastViewport", value) && dynamic(value, "set", {arg(0)}, ignored) && get(receiver, "_native", native) && dynamic(native, "setViewport", {arg(0)}, ignored);
        if (!get(receiver, "_native", native)) return false;
        value = undefined();
        if (!native->IsNullOrUndefined() && !dynamic(native, "getViewport", {}, value)) return false;
        if (truth(value)) {
            if (!get(receiver, "_lastViewport", other) || !dynamic(other, "equals", {value}, other)) return false;
            if (!truth(other) && (!get(receiver, "_lastViewport", other) || !dynamic(other, "set", {value}, ignored) || !get(receiver, "_rectValue", other) || !dynamic(other, "set", {value}, ignored))) return false;
        }
        return get(receiver, "_rectValue", result);
    }
    if (field == "_targetTexture") {
        if (!get(receiver, "_native", native)) return false;
        if (kind == CAMERA_VIEW_SET) return dynamic(native, "setTargetTexture", {arg(0)}, ignored);
        result = undefined();
        if (!native->IsNullOrUndefined() && !dynamic(native, "getTargetTexture", {}, result)) return false;
        if (!truth(result)) result = v8::Null(isolate());
        return true;
    }
    return fail("Invalid Camera shell operation");
}
bool componentRestoreCall(Method kind, Object data, Value receiver, const Arguments& arguments, Value& result) {
    const auto arg = [&](size_t i) -> Value { return i < arguments.size() ? arguments[i] : undefined(); };
    const auto capture = [&](uint32_t index, Value& value) { return data->Get(context(), index).ToLocal(&value); };
    Value value, other, name, method, ignored;
    result = undefined();
    if (kind == COMPONENT_CLASS_DIRECT) return directComponentName(arg(0), result);
    if (kind == COMPONENT_CLASS_ASSERT) return assertComponentBase(arg(0));
    if (kind == VALUE_TYPE_SET) {
        Value mode;
        if (!capture(1, mode)) return false;
        const auto kind = mode.As<v8::Int32>()->Value();
        const bool object = (arg(0)->IsObject() && !arg(0)->IsFunction()) || arg(0)->IsNull();
        const char* const vectorFields[]{"x", "y", "z", "w"};
        const char* const sizeFields[]{"width", "height"};
        const int count = kind == 2 ? 2 : kind == 1 ? 4
                                                    : 3;
        for (int index = 0; index < count; ++index) {
            const int coordinate = object && kind == 2 ? 1 - index : index;
            const auto* field = kind == 2 ? sizeFields[coordinate] : vectorFields[coordinate];
            if (object) {
                if (!get(arg(0), field, value)) return false;
            } else {
                value = arg(index);
                if (kind == 1 && index == 3) {
                    if (value->IsNullOrUndefined()) value = v8::Integer::New(isolate(), 1);
                } else if (!truth(value))
                    value = v8::Integer::New(isolate(), 0);
            }
            if (!set(receiver, field, value)) return false;
        }
        result = receiver;
        return true;
    }
    if (kind == COMPONENT_RESTORE_READ) return restoreRead(arg(0), result);
    if (kind == COMPONENT_RESTORE_MOUNT) return restoreMount(arg(0), arg(1));
    if (kind == COMPONENT_RESTORE_COMMIT) return restoreCommit(arg(0));
    if (kind == COMPONENT_RESTORE_SET) return restoreSet(receiver, arg(0));
    if (kind == COMPONENT_RESTORE_SCOPE) return restoreTransaction(arg(0), result);
    if (kind == COMPONENT_RESTORE_VALID) {
        Value owner;
        if (!capture(1, owner)) return false;
        if (data.As<v8::Array>()->Length() > 2) {
            if (!get(owner, arg(1), value)) return false;
            result = v8::Boolean::New(isolate(), arg(0)->StrictEquals(value));
            return true;
        }
        bool component;
        if (!get(js(componentRestore), "component", value) || !value->IsObject() || !arg(0)->InstanceOf(context(), value.As<v8::Object>()).To(&component)) return false;
        if (!component) {
            result = v8::True(isolate());
            return true;
        }
        if (!get(arg(0), "node", value)) return false;
        const bool attached = truth(value);
        if (attached && !get(arg(0), "node", value)) return false;
        result = v8::Boolean::New(isolate(), attached && !value->StrictEquals(owner));
        return true;
    }
    if (kind == COMPONENT_RESTORE_FILTER) {
        if (!get(arg(0), "constructor", value) || !get(js(componentRestore), "namespace", other) || !get(other, "RenderRoot2D", other)) return false;
        if (!value->StrictEquals(other)) {
            result = v8::True(isolate());
            return true;
        }
        if (!get(arg(0), "_native", value) || !dynamic(value, "isCanvasDependency", {}, other)) return false;
        result = v8::Boolean::New(isolate(), !truth(other));
        return true;
    }
    if (kind == COMPONENT_WRITABLE) {
        if (!dynamic(receiver, "_shellState", {v8::Integer::New(isolate(), 0)}, result)) return false;
        if (truth(result)) return true;
        if (!dynamic(receiver, "_readComponents", {}, result)) return false;
        for (const char* edit : {"push", "splice"}) {
            Value object, defineMethod;
            const auto property = v8::Object::New(isolate());
            if (!make(COMPONENT_WRITABLE_EDIT, "value", 0, {receiver, result, key(edit)}, method) || !property->CreateDataProperty(context(), key("value"), method).FromMaybe(false) || !objectMethod("defineProperty", object, defineMethod) || !call(defineMethod, object, {result, key(edit), property}, ignored)) return false;
        }
        return true;
    }
    if (kind == COMPONENT_WRITABLE_EDIT) {
        Value node, view, edit, next, array, prototype, reflect, apply, args, splice, invoker, length;
        if (!capture(1, node) || !capture(2, view) || !capture(3, edit) || !dynamic(node, "_readComponents", {}, next) || !get(context()->Global(), "Reflect", reflect) || !get(reflect, "apply", apply) || !get(context()->Global(), "Array", array) || !get(array, "prototype", prototype) || !get(prototype, edit, method)) return false;
        const auto supplied = v8::Array::New(isolate(), static_cast<int>(arguments.size()));
        for (uint32_t i = 0; i < arguments.size(); ++i)
            if (!supplied->CreateDataProperty(context(), i, arguments[i]).FromMaybe(false)) return false;
        if (!call(apply, reflect, {method, next, supplied}, result) || !dynamic(node, "_shellState", {v8::Integer::New(isolate(), 0), next}, ignored) || !restoreCommit(node) || !get(context()->Global(), "Array", array) || !get(array, "prototype", prototype) || !get(prototype, "splice", splice) || !get(splice, "call", invoker) || !get(view, "length", length)) return false;
        Arguments copied{v8::Integer::New(isolate(), 0), length};
        if (!each(next, [&](Value component) { copied.push_back(component); return true; })) return false;
        return invokeCall(splice, invoker, view, std::move(copied), ignored);
    }
    if (kind == NODE_INSTANTIATE) {
        Value clone = arg(0), prefab, editor, api;
        if (!truth(clone)) {
            if (!cloneNativeNode(receiver, clone)) return false;
        }
        if (!get(clone, "_prefab", prefab) || !get(js(componentRestore), "editor", editor)) return false;
        if (truth(editor) && truth(prefab)) {
            if (!get(prefab, "root", value)) return false;
            if (clone->StrictEquals(value)) {
                if (!get(js(componentRestore), "editorAPI", api) || !get(api, "PrefabUtils", api) || !get(api, "addPrefabInstance", method)) return false;
                if (!method->IsNullOrUndefined() && !call(method, api, {clone}, ignored)) return false;
            }
        }
        if (!set(clone, "_parent", v8::Null(isolate()))) return false;
        if (!dynamic(clone, "_onBatchCreated", {arg(1)}, ignored)) return false;
        result = clone;
        return true;
    }
    return fail("Invalid component restoration operation");
}
cc::Prefab* nativePrefab(Value receiver) {
    auto* wrapper = receiver->IsObject() && !receiver->IsProxy() ? se::internal::getPrivate(isolate(), receiver) : nullptr;
    return wrapper && wrapper->_getClass() == __jsb_cc_Prefab_class ? static_cast<cc::Prefab*>(wrapper->getPrivateData()) : nullptr;
}
cc::Node* prefabNode(Value value) {
    auto* wrapper = value->IsObject() && !value->IsProxy() ? se::internal::getPrivate(isolate(), value) : nullptr;
    return wrapper && (wrapper->_getClass() == __jsb_cc_Node_class || wrapper->_getClass() == __jsb_cc_Scene_class) ? static_cast<cc::Node*>(wrapper->getPrivateData()) : nullptr;
}
cc::CCObject* prefabNativeObject(Value value) {
    if (!value->IsObject() || value->IsProxy()) return nullptr;
    auto* wrapper = se::internal::getPrivate(isolate(), value);
    if (!wrapper) return nullptr;
    if (wrapper->_getClass() == __jsb_cc_Node_class || wrapper->_getClass() == __jsb_cc_Scene_class) return static_cast<cc::Node*>(wrapper->getPrivateData());
    return get_native_bound_component(wrapper);
}
cc::Node* prepareNativePrefabNode(Value value) {
    auto* node = prefabNode(value);
    if (!node) return nullptr;
    if (!prepareNativeCloneSource(node)) return nullptr;
    node->addRef();
    return node;
}
bool prefabNativeField(Value receiver, Value name, cc::Prefab::CacheNativeField field, cc::CCObject* instance) {
    using Native = cc::Prefab::CacheNativeField;
    if (field >= Native::NODE_POSITION_X && field <= Native::NODE_SCALE_Z) {
        auto* node = dynamic_cast<cc::Node*>(instance);
        if (!node || !node->peekScriptTransformState()) return false;
        const auto coordinate = static_cast<uint32_t>(field) - static_cast<uint32_t>(Native::NODE_POSITION_X);
        const uint32_t offset = coordinate < 3 ? 0 : coordinate < 7 ? 3
                                                                    : 7;
        const char* axes[]{"x", "y", "z", "w"};
        Value setter, data, kind, values, captured;
        if (!passiveProperty(receiver, key(axes[coordinate - offset]), "set", setter) || !tagged(setter, data) || !data->IsArray() ||
            !get(data, "0", kind) || !kind->StrictEquals(v8::Integer::New(isolate(), COORDINATE_SET)) ||
            !get(data, "1", values) || !values->IsFloat64Array() || values->IsProxy() ||
            !get(data, "2", captured) || !captured->StrictEquals(v8::Integer::NewFromUnsigned(isolate(), offset)) ||
            !get(data, "3", captured) || !captured->StrictEquals(v8::Integer::NewFromUnsigned(isolate(), coordinate - offset))) return false;
        const auto view = values.As<v8::Float64Array>();
        return view->ByteOffset() == 0 && view->Length() > coordinate && !view->Buffer()->WasDetached() &&
               view->Buffer()->GetBackingStore()->Data() == node->peekScriptTransformState()->values;
    }
    if (field == Native::COMPONENT_ENABLED || field == Native::COMPONENT_FLAGS) {
        auto* component = dynamic_cast<cc::Component*>(instance);
        if (!component || prefabNativeObject(receiver) != component) return false;
        Value setter;
        if (!passiveProperty(receiver, name, "set", setter)) return false;
        if (field == Native::COMPONENT_FLAGS) return cc::bindings::isNativePrefabSetter(setter, field);
        Value data, kind, native, method, invoker, boolean;
        return tagged(setter, data) && data->IsArray() && get(data, "0", kind) && kind->StrictEquals(v8::Integer::New(isolate(), COMPONENT_ENABLED_SET)) &&
               get(data, "1", native) && passiveProperty(native, key("setEnabled"), "value", method) && cc::bindings::isNativePrefabSetter(method, field) &&
               passiveProperty(method, key("call"), "value", invoker) && invoker->StrictEquals(js(callBuiltin)) &&
               passiveProperty(context()->Global(), key("Boolean"), "value", boolean) && boolean->StrictEquals(js(booleanBuiltin));
    }
    auto* node = dynamic_cast<cc::Node*>(instance);
    if (!node || prefabNativeObject(receiver) != node) return false;
    Method operation = BUFFER_SET;
    const char* bufferName = nullptr;
    int offset = 0, index = 0, mask = 0;
    switch (field) {
        case Native::NODE_ACTIVE:
            operation = BIT_SET;
            bufferName = "_sharedUint8Arr";
            offset = 16;
            mask = 2;
            break;
        case Native::NODE_STATIC:
            operation = BIT_SET;
            bufferName = "_sharedUint8Arr";
            offset = 16;
            mask = 4;
            break;
        case Native::NODE_LAYER:
            bufferName = "_sharedUint32Arr";
            index = 1;
            break;
        case Native::NODE_SKEW_TYPE:
            bufferName = "_sharedUint8Arr";
            offset = 16;
            index = 1;
            break;
        case Native::NODE_SKEW_X:
            bufferName = "_sharedFloat32Arr";
            offset = 20;
            break;
        case Native::NODE_SKEW_Y:
            bufferName = "_sharedFloat32Arr";
            offset = 20;
            index = 1;
            break;
        default: return false;
    }
    Value setter, data, kind, captured, selected;
    if (!passiveProperty(receiver, name, "set", setter) || !tagged(setter, data) || !data->IsArray() ||
        !get(data, "0", kind) || !kind->StrictEquals(v8::Integer::New(isolate(), operation)) ||
        !get(data, "1", captured) || !captured->StrictEquals(key(bufferName)) ||
        !get(data, "2", captured) || !captured->StrictEquals(v8::Integer::New(isolate(), index))) return false;
    if (mask && (!get(data, "3", captured) || !captured->StrictEquals(v8::Integer::New(isolate(), mask)))) return false;
    // The original native setter can still read a user-supplied view. Only
    // bypass it when its data property points at this node's actual memory.
    if (!passiveProperty(receiver, key(bufferName), "value", selected) || !selected->IsArrayBufferView() || selected->IsProxy()) return false;
    if ((field == Native::NODE_LAYER && !selected->IsUint32Array()) ||
        ((field == Native::NODE_SKEW_X || field == Native::NODE_SKEW_Y) && !selected->IsFloat32Array()) ||
        ((field == Native::NODE_ACTIVE || field == Native::NODE_STATIC || field == Native::NODE_SKEW_TYPE) && !selected->IsUint8Array())) return false;
    const auto view = selected.As<v8::ArrayBufferView>();
    auto* shared = node->_getSharedArrayBufferObject();
    const auto width = field == Native::NODE_LAYER || field == Native::NODE_SKEW_X || field == Native::NODE_SKEW_Y ? 4U : 1U;
    return shared && view->ByteOffset() == offset && view->ByteLength() >= (index + 1) * width &&
           !view->Buffer()->WasDetached() && view->Buffer()->StrictEquals(shared->_getJSObject());
}
bool captureNativePrefab(Value source, Value& function) {
    const cc::bindings::NativePrefabPlanServices services{
        cloneClass, classAttrs,
        [](Value value, const char* type, bool& result) { return std::strcmp(type, "asset") == 0 ? cloneInstance(value, "Asset", result, true) : cloneInstance(value, type, result); },
        cloneArrayTest, controlClassName,
        cloneConstruct, cloneForIn, cloneDefaultValue, cloneMathEquals, prefabNativeObject, prefabNativeField, prepareNativePrefabNode};
    return cc::bindings::compileNativePrefabPlan(source, services, function);
}
bool nativePrefabRuntimeReady(cc::Node* node) {
    auto* engine = se::ScriptEngine::getInstance();
    return node && engine->isValid() && !engine->isInCleanup() && !engine->isGarbageCollecting() && isolate() &&
           prefabRuntime.isObject() && cloneRuntime.isObject() && se::NativePtrToObjectMap::isValid() && se::NativePtrToObjectMap::findFirst(node);
}
cc::Node* runNativePrefab(cc::Prefab* prefab, cc::NodeCloneContext& graph, cc::Prefab::InstantiateOperation operation) {
    if (!nativePrefabRuntimeReady(prefab->getData())) return operation(prefab, graph);
    v8::HandleScope handles(isolate());
    v8::Context::Scope entered(se::ScriptEngine::getInstance()->_getContext());
    NativeCloneEntry entry;
    Value runtime;
    if (!get(js(cloneRuntime), "legacy", runtime)) return nullptr;
    cc::Node* result = nullptr;
    v8::TryCatch catcher(isolate());
    const bool ok = withNativeCloneState(runtime, [&] { result = operation(prefab, graph); return result != nullptr; });
    if (catcher.HasCaught()) {
        const auto thrown = catcher.Exception();
        catcher.Reset();
        graph.rollback();
        catcher.Reset();
        if (result) result->release();
        isolate()->ThrowException(thrown);
        catcher.ReThrow();
        return nullptr;
    }
    if (!ok) {
        graph.rollback();
        if (result) result->release();
        return nullptr;
    }
    return result;
}
bool compileNativePrefab(cc::Prefab* prefab, bool& handled) {
    handled = nativePrefabRuntimeReady(prefab->getData());
    if (!handled) return false;
    v8::HandleScope handles(isolate());
    v8::Context::Scope entered(se::ScriptEngine::getInstance()->_getContext());
    Value function;
    if (!captureNativePrefab(nativeCloneSource(prefab->getData()), function)) return false;
    if (auto* wrapper = se::NativePtrToObjectMap::findFirst(prefab)) {
        if (!set(wrapper->_getJSObject(), "_createFunction", function)) return false;
        // This compilation replaces an explicit native projection too.
        if (!cc::bindings::bindNativePrefabCache(prefab, function)) return false;
        cc::bindings::synchronizeNativePrefabCache(prefab);
        return prefab->getCache() != nullptr;
    }
    // A C++-only Asset has no script property retaining its function. Its
    // cache claim is an external native root until the Asset retires it.
    auto* cache = cc::bindings::retainNativePrefabPlan(function);
    try {
        prefab->setCache(cache);
    } catch (...) {
        cc::Prefab::releaseCache(cache);
        throw;
    }
    cc::Prefab::releaseCache(cache);
    return prefab->getCache() != nullptr;
}
cc::Node* cloneNativePrefab(cc::Node* source, cc::NodeCloneContext& graph, bool& handled) {
    handled = nativePrefabRuntimeReady(source);
    if (!handled) return nullptr;
    if (!prepareNativeCloneSource(source)) return nullptr;
    NativeCloneBinding binding(nativeCloneSource(source));
    binding.context = &graph;
    v8::TryCatch catcher(isolate());
    auto* result = graph.cloneWithAdapter(source, {&binding, copyNativeCloneScript, createNativeCloneScript, prepareNativeClone, copyNativeCloneNode, copyNativeCloneComponent, createNativeCloneNode});
    if (catcher.HasCaught()) {
        const auto thrown = catcher.Exception();
        catcher.Reset();
        graph.rollback();
        catcher.Reset();
        if (result) result->release();
        isolate()->ThrowException(thrown);
        catcher.ReThrow();
        return nullptr;
    }
    if (!result) graph.rollback();
    return result;
}
bool prepareNativePrefabFields(cc::Node* node) {
    if (!nativePrefabRuntimeReady(node)) return true;
    v8::HandleScope handles(isolate());
    v8::Context::Scope entered(se::ScriptEngine::getInstance()->_getContext());
    return syncNativeNodeValues(nativeCloneSource(node));
}
const cc::Prefab::ScriptRuntime nativePrefabRuntime{runNativePrefab, compileNativePrefab, cloneNativePrefab, prepareNativePrefabFields};
v8::Local<v8::Private> prefabDataKey() { return v8::Private::ForApi(isolate(), key("cc.prefab.data")); }
void invalidatePrefabData(cc::Prefab* prefab) {
    auto* engine = se::ScriptEngine::getInstance();
    if (!engine->isValid() || engine->isInCleanup() || engine->isGarbageCollecting() || !v8::Isolate::GetCurrent() || !se::NativePtrToObjectMap::isValid()) return;
    se::AutoHandleScope scope;
    if (auto* wrapper = se::NativePtrToObjectMap::findFirst(prefab)) {
        wrapper->_getJSObject()->DeletePrivate(context(), prefabDataKey()).FromMaybe(false);
        cc::bindings::rememberNativePrefabOwner(prefab, wrapper);
        if (auto* node = prefab->getData()) {
            if (auto* value = se::NativePtrToObjectMap::findFirst(node)) wrapper->_getJSObject()->SetPrivate(context(), prefabDataKey(), value->_getJSObject()).FromMaybe(false);
        }
    }
}
bool prefabIndexBefore(Value list, double index, bool& inside) {
    Value length;
    int order;
    bool unordered;
    if (!get(list, "length", length) || !compare_native_pointer_values(v8::Number::New(isolate(), index), length, order, unordered)) return false;
    inside = !unordered && order < 0;
    return true;
}
bool prefabTarget(Value localID, Value targetMap, Value& result) {
    result = v8::Null(isolate());
    if (!truth(localID)) return true;
    result = targetMap;
    for (double index = 0;; ++index) {
        bool inside;
        Value property;
        if (!prefabIndexBefore(localID, index, inside)) return false;
        if (!inside) return true;
        if (!truth(result)) {
            result = v8::Null(isolate());
            return true;
        }
        if (!get(localID, v8::Number::New(isolate(), index), property) || !get(result, property, result)) return false;
    }
}
bool prefabInstance(Value node, Value& result) {
    result = undefined();
    if (node->IsNullOrUndefined()) return true;
    if (!get(node, "prefab", result)) return false;
    return result->IsNullOrUndefined() || get(result, "instance", result);
}
bool prefabTargetOverrides(Value node) {
    Value overrides;
    if (!get(node, "prefab", overrides)) return false;
    if (overrides->IsNullOrUndefined()) return true;
    if (!get(overrides, "targetOverrides", overrides)) return false;
    if (!truth(overrides)) return true;
    for (double index = 0;; ++index) {
        bool inside;
        if (!prefabIndexBefore(overrides, index, inside)) return false;
        if (!inside) return true;
        Value entry, source, sourceInfo, instance, map, localID, targetInfo, target, path, owner, property;
        if (!get(overrides, v8::Number::New(isolate(), index), entry) || !get(entry, "source", source) || !get(entry, "sourceInfo", sourceInfo)) return false;
        if (truth(sourceInfo)) {
            if (!get(entry, "source", instance) || !prefabInstance(instance, instance)) return false;
            if (truth(instance)) {
                if (!get(instance, "targetMap", map)) return false;
                if (truth(map) && (!get(sourceInfo, "localID", localID) || !get(instance, "targetMap", map) || !prefabTarget(localID, map, source))) return false;
            }
        }
        if (!truth(source)) continue;
        if (!get(entry, "targetInfo", targetInfo)) return false;
        if (!truth(targetInfo)) continue;
        if (!get(entry, "target", target) || !prefabInstance(target, instance)) return false;
        if (!truth(instance)) continue;
        if (!get(instance, "targetMap", map)) return false;
        if (!truth(map)) continue;
        if (!get(targetInfo, "localID", localID) || !get(instance, "targetMap", map) || !prefabTarget(localID, map, target)) return false;
        if (!truth(target)) continue;
        if (!get(entry, "propertyPath", path) || !dynamic(path, "slice", {}, path)) return false;
        owner = source;
        if (!prefabIndexBefore(path, 0, inside)) return false;
        if (!inside) continue;
        if (!dynamic(path, "pop", {}, property)) return false;
        if (!truth(property)) return true;
        for (double part = 0;; ++part) {
            Value name;
            if (!prefabIndexBefore(path, part, inside)) return false;
            if (!inside) break;
            if (!get(path, v8::Number::New(isolate(), part), name) || !get(owner, name, owner)) return false;
            if (!truth(owner)) break;
        }
        if (truth(owner)) {
            v8::Local<v8::Name> name;
            if (!native_pointer_property_key(property, name) || !set(owner, name, target)) return false;
        }
    }
}
bool configurePrefabOperations(Value setup, Object state, Value utilities, int script) {
    constexpr const char* TARGET = R"JS(functiongetTarget(localID,targetMap){if(!localID){returnnull;}lettarget=null;lettargetIter=targetMap;for(leti=0;i<localID.length;i++){if(!targetIter){returnnull;}targetIter=targetIter[localID[i]];}target=targetIter;returntarget;})JS";
    constexpr const char* CHILDREN = R"JS(functionapplyMountedChildren(node,mountedChildren,targetMap){if(!mountedChildren){return;}for(leti=0;i<mountedChildren.length;i++){constchildInfo=mountedChildren[i];if(childInfo&&childInfo.targetInfo){consttarget=getTarget(childInfo.targetInfo.localID,targetMap);if(!target){continue;}letcurTargetMap=targetMap;constlocalID=childInfo.targetInfo.localID;if(localID.length>0){for(leti=0;i<localID.length-1;i++){curTargetMap=curTargetMap[localID[i]];}}if(childInfo.nodes){for(leti=0;i<childInfo.nodes.length;i++){constchildNode=childInfo.nodes[i];if(!childNode||target.children.includes(childNode)){continue;}target.children.push(childNode);childNode.modifyParent(target);generateTargetMap(childNode,curTargetMap,false);childNode.siblingIndex=target.children.length-1;expandPrefabInstanceNode(childNode,true);}}}}})JS";
    constexpr const char* COMPONENTS = R"JS(functionapplyMountedComponents(node,mountedComponents,targetMap){if(!mountedComponents){return;}for(leti=0;i<mountedComponents.length;i++){constcomponentsInfo=mountedComponents[i];if(componentsInfo&&componentsInfo.targetInfo){consttarget=getTarget(componentsInfo.targetInfo.localID,targetMap);if(!target){continue;}if(componentsInfo.components){for(leti=0;i<componentsInfo.components.length;i++){constcomp=componentsInfo.components[i];if(!comp){continue;}comp.node=target;target.getWritableComponents().push(comp);}}}}})JS";
    constexpr const char* REMOVED = R"JS(functionapplyRemovedComponents(node,removedComponents,targetMap){if(!removedComponents){return;}for(leti=0;i<removedComponents.length;i++){consttargetInfo=removedComponents[i];if(targetInfo){consttarget=getTarget(targetInfo.localID,targetMap);if(!target||!target.node){continue;}constindex=target.node.components.indexOf(target);if(index>=0){target.node.getWritableComponents().splice(index,1);}}}})JS";
    constexpr const char* PROPERTIES = R"JS(functionapplyPropertyOverrides(node,propertyOverrides,targetMap){if(propertyOverrides.length<=0){return;}lettarget=null;for(leti=0;i<propertyOverrides.length;i++){constpropOverride=propertyOverrides[i];if(propOverride&&propOverride.targetInfo){consttargetInfo=propOverride.targetInfo;target=getTarget(targetInfo.localID,targetMap);if(!target){continue;}lettargetPropOwner=target;constpropertyPath=propOverride.propertyPath.slice();if(propertyPath.length>0){consttargetPropName=propertyPath.pop();if(!targetPropName){continue;}for(leti=0;i<propertyPath.length;i++){constpropName=propertyPath[i];targetPropOwner=targetPropOwner[propName];if(!targetPropOwner){break;}}if(!targetPropOwner){continue;}if(Array.isArray(targetPropOwner)){if(targetPropName==='length'){targetPropOwner[targetPropName]=propOverride.value;}else{constindex=Number.parseInt(targetPropName);if(Number.isInteger(index)&&index<targetPropOwner.length){targetPropOwner[targetPropName]=propOverride.value;}}}elseif(targetPropOwner[targetPropName]instanceofValueType){targetPropOwner[targetPropName].set(propOverride.value);}else{targetPropOwner[targetPropName]=propOverride.value;}}}}})JS";
    if (!valueType.isObject()) return true;
    Value target;
    if (!get(utilities, "getTarget", target)) return false;
    if (!functionSource(target, TARGET, true, "src/cocos-js/cc.js", true) || target.As<v8::Function>()->ScriptId() != script) return true;
    Value children;
    if (!get(utilities, "applyMountedChildren", children)) return false;
    if (!functionSource(children, CHILDREN, true, "src/cocos-js/cc.js", true) || children.As<v8::Function>()->ScriptId() != script) return true;
    Value components;
    if (!get(utilities, "applyMountedComponents", components)) return false;
    if (!functionSource(components, COMPONENTS, true, "src/cocos-js/cc.js", true) || components.As<v8::Function>()->ScriptId() != script) return true;
    Value removed;
    if (!get(utilities, "applyRemovedComponents", removed)) return false;
    if (!functionSource(removed, REMOVED, true, "src/cocos-js/cc.js", true) || removed.As<v8::Function>()->ScriptId() != script) return true;
    Value properties;
    if (!get(utilities, "applyPropertyOverrides", properties)) return false;
    if (!functionSource(properties, PROPERTIES, true, "src/cocos-js/cc.js", true) || properties.As<v8::Function>()->ScriptId() != script) return true;
    if (!state->CreateDataProperty(context(), key("valueType"), js(valueType)).FromMaybe(false)) return false;
    if (!tagAssetMethod(children, PREFAB_MOUNT_CHILDREN, {setup, state})) return false;
    if (!tagAssetMethod(components, PREFAB_MOUNT_COMPONENTS, {setup, state})) return false;
    if (!tagAssetMethod(removed, PREFAB_REMOVE_COMPONENTS, {setup, state})) return false;
    if (!tagAssetMethod(properties, PREFAB_PROPERTY_OVERRIDES, {setup, state})) return false;
    return true;
}
bool configurePrefabExpansion(Value setup) {
    constexpr const char* MAP = R"JS(functiongenerateTargetMap(node,targetMap,isRoot){var_node$prefab;if(!targetMap){return;}if(!node){return;}letcurTargetMap=targetMap;constprefabInstance=(_node$prefab=node.prefab)==null?void0:_node$prefab.instance;if(!isRoot&&prefabInstance){targetMap[prefabInstance.fileId]={};curTargetMap=targetMap[prefabInstance.fileId];}constprefabInfo=node.prefab;if(prefabInfo){curTargetMap[prefabInfo.fileId]=node;}node.components.forEach(comp=>{if(comp.__prefab){curTargetMap[comp.__prefab.fileId]=comp;}});node.children.forEach(childNode=>{generateTargetMap(childNode,curTargetMap,false);});})JS";
    constexpr const char* INSTANCE = R"JS(functionexpandPrefabInstanceNode(node,recursively=false){var_node$prefab3;constprefabInstance=node==null?void0:(_node$prefab3=node.prefab)==null?void0:_node$prefab3.instance;if(prefabInstance&&!prefabInstance.expanded){createNodeWithPrefab(node);if(recursively){if(node&&node.children){node.children.forEach(child=>{expandPrefabInstanceNode(child,true);});}}consttargetMap={};prefabInstance.targetMap=targetMap;generateTargetMap(node,targetMap,true);applyMountedChildren(node,prefabInstance.mountedChildren,targetMap);applyRemovedComponents(node,prefabInstance.removedComponents,targetMap);applyMountedComponents(node,prefabInstance.mountedComponents,targetMap);applyPropertyOverrides(node,prefabInstance.propertyOverrides,targetMap);prefabInstance.expanded=true;}elseif(recursively){if(node&&node.children){node.children.forEach(child=>{expandPrefabInstanceNode(child,true);});}}})JS";
    constexpr const char* NESTED = R"JS(functionexpandNestedPrefabInstanceNode(node){constprefabInfo=node.prefab;if(prefabInfo&&prefabInfo.nestedPrefabInstanceRoots){prefabInfo.nestedPrefabInstanceRoots.forEach(instanceNode=>{expandPrefabInstanceNode(instanceNode);applyTargetOverrides(instanceNode);});}})JS";
    Value utilities, map, instance, nested;
    if (!get(setup, "utils", utilities)) return false;
    if (!utilities->IsObject() || utilities->IsProxy()) return true;
    if (!get(utilities, "generateTargetMap", map) || !get(utilities, "expandPrefabInstanceNode", instance) || !get(utilities, "expandNestedPrefabInstanceNode", nested)) return false;
    if (!functionSource(map, MAP, true, "src/cocos-js/cc.js", true) || !functionSource(instance, INSTANCE, true, "src/cocos-js/cc.js", true) || !functionSource(nested, NESTED, true, "src/cocos-js/cc.js", true)) return true;
    const auto script = map.As<v8::Function>()->ScriptId();
    if (instance.As<v8::Function>()->ScriptId() != script || nested.As<v8::Function>()->ScriptId() != script) return true;
    const auto state = v8::Object::New(isolate());
    for (const auto* name : {"createNodeWithPrefab", "applyMountedChildren", "applyRemovedComponents", "applyMountedComponents", "applyPropertyOverrides", "expandPrefabInstanceNode", "applyTargetOverrides"}) {
        Value method;
        if (!get(utilities, name, method)) return false;
        if (!method->IsFunction() || method->IsProxy() || method.As<v8::Function>()->ScriptId() != script) return true;
        if (!state->CreateDataProperty(context(), key(name), method).FromMaybe(false)) return false;
    }
    if (!configurePrefabOperations(setup, state, utilities, script)) return false;
    return tagAssetMethod(instance, PREFAB_EXPAND_INSTANCE, {setup, state}) && tagAssetMethod(nested, PREFAB_EXPAND_NESTED, {setup, state});
}
bool prefabMapSet(Value map, Value property, Value value) {
    Object object;
    if (!map->ToObject(context()).ToLocal(&object)) return false;
    v8::Local<v8::Name> name;
    return native_pointer_property_key(property, name) && set(map, name, value);
}
bool prefabGenerateMap(Value node, Value map, Value isRoot, Value setup) {
    if (!truth(map) || !truth(node)) return true;
    Value instance, current = map, info, property, list, callback, ignored;
    if (!prefabInstance(node, instance)) return false;
    if (!truth(isRoot) && truth(instance)) {
        if (!get(instance, "fileId", property) || !prefabMapSet(map, property, v8::Object::New(isolate())) || !get(instance, "fileId", property) || !get(map, property, current)) return false;
    }
    if (!get(node, "prefab", info)) return false;
    if (truth(info) && (!get(info, "fileId", property) || !prefabMapSet(current, property, node))) return false;
    if (!get(node, "components", list) || !make(PREFAB_MAP_COMPONENT, "", 1, {setup, current}, callback) || !dynamic(list, "forEach", {callback}, ignored)) return false;
    return get(node, "children", list) && make(PREFAB_MAP_CHILD, "", 1, {setup, current}, callback) && dynamic(list, "forEach", {callback}, ignored);
}
bool prefabExpandChildren(Value node, Value setup, Value state) {
    if (!truth(node)) return true;
    Value children, callback, ignored;
    if (!get(node, "children", children)) return false;
    if (!truth(children)) return true;
    return get(node, "children", children) && make(PREFAB_EXPAND_CHILD, "", 1, {setup, state}, callback) && dynamic(children, "forEach", {callback}, ignored);
}
bool prefabExpandInstance(Value node, Value recursively, Value setup, Value state) {
    Value instance, expanded, method, ignored;
    if (!prefabInstance(node, instance)) return false;
    if (truth(instance)) {
        if (!get(instance, "expanded", expanded)) return false;
        if (!truth(expanded)) {
            if (!get(state, "createNodeWithPrefab", method) || !call(method, undefined(), {node}, ignored)) return false;
            if (truth(recursively) && !prefabExpandChildren(node, setup, state)) return false;
            const auto map = v8::Object::New(isolate());
            if (!set(instance, "targetMap", map) || !prefabGenerateMap(node, map, v8::True(isolate()), setup)) return false;
            for (const auto& entry : {std::pair<const char*, const char*>{"applyMountedChildren", "mountedChildren"}, {"applyRemovedComponents", "removedComponents"}, {"applyMountedComponents", "mountedComponents"}, {"applyPropertyOverrides", "propertyOverrides"}}) {
                Value records;
                if (!get(state, entry.first, method) || !get(instance, entry.second, records) || !call(method, undefined(), {node, records, map}, ignored)) return false;
            }
            return set(instance, "expanded", v8::True(isolate()));
        }
    }
    return !truth(recursively) || prefabExpandChildren(node, setup, state);
}
bool prefabExpansionCall(Method kind, Object data, Value setup, Value node, Value recursively) {
    Value state, value, method, ignored;
    if (!data->Get(context(), 2).ToLocal(&state)) return false;
    if (kind == PREFAB_MAP_COMPONENT) {
        if (!get(node, "__prefab", value)) return false;
        return !truth(value) || (get(node, "__prefab", value) && get(value, "fileId", value) && prefabMapSet(state, value, node));
    }
    if (kind == PREFAB_MAP_CHILD) return prefabGenerateMap(node, state, v8::False(isolate()), setup);
    if (kind == PREFAB_EXPAND_INSTANCE || kind == PREFAB_EXPAND_CHILD) return prefabExpandInstance(node, kind == PREFAB_EXPAND_CHILD ? Value(v8::True(isolate())) : recursively, setup, state);
    if (kind == PREFAB_EXPAND_ENTRY) {
        if (!get(state, "expandPrefabInstanceNode", method) || !call(method, undefined(), {node}, ignored)) return false;
        return get(state, "applyTargetOverrides", method) && call(method, undefined(), {node}, ignored);
    }
    if (!get(node, "prefab", value)) return false;
    if (!truth(value)) return true;
    Value roots;
    if (!get(value, "nestedPrefabInstanceRoots", roots)) return false;
    if (!truth(roots)) return true;
    return get(value, "nestedPrefabInstanceRoots", roots) && make(PREFAB_EXPAND_ENTRY, "", 1, {setup, state}, method) && dynamic(roots, "forEach", {method}, ignored);
}
bool prefabOverrideAssign(Value owner, Value property, Value entry) {
    Object object;
    v8::Local<v8::Name> name;
    Value value;
    return owner->ToObject(context()).ToLocal(&object) && get(entry, "value", value) && native_pointer_property_key(property, name) && set(owner, name, value);
}
bool prefabPropertyOverrides(Value records, Value map, Value state) {
    Value length;
    int order;
    bool unordered;
    if (!get(records, "length", length) || !compare_native_pointer_values(length, v8::Integer::New(isolate(), 0), order, unordered)) return false;
    if (!unordered && order <= 0) return true;
    for (double index = 0;; ++index) {
        bool inside;
        if (!prefabIndexBefore(records, index, inside)) return false;
        if (!inside) return true;
        Value entry, info, localID, target, path, owner, property, constructor, array, value;
        if (!get(records, v8::Number::New(isolate(), index), entry)) return false;
        if (!truth(entry)) continue;
        if (!get(entry, "targetInfo", info)) return false;
        if (!truth(info)) continue;
        if (!get(entry, "targetInfo", info) || !get(info, "localID", localID) || !prefabTarget(localID, map, target)) return false;
        if (!truth(target)) continue;
        owner = target;
        if (!get(entry, "propertyPath", path) || !dynamic(path, "slice", {}, path) || !prefabIndexBefore(path, 0, inside)) return false;
        if (!inside) continue;
        if (!dynamic(path, "pop", {}, property)) return false;
        if (!truth(property)) continue;
        for (double part = 0;; ++part) {
            Value name;
            if (!prefabIndexBefore(path, part, inside)) return false;
            if (!inside) break;
            if (!get(path, v8::Number::New(isolate(), part), name) || !get(owner, name, owner)) return false;
            if (!truth(owner)) break;
        }
        if (!truth(owner)) continue;
        if (!get(context()->Global(), "Array", constructor) || !dynamic(constructor, "isArray", {owner}, array)) return false;
        if (truth(array)) {
            if (property->StrictEquals(key("length"))) {
                if (!prefabOverrideAssign(owner, property, entry)) return false;
            } else {
                Value parsed, integer;
                if (!get(context()->Global(), "Number", constructor) || !dynamic(constructor, "parseInt", {property}, parsed) || !get(context()->Global(), "Number", constructor) || !dynamic(constructor, "isInteger", {parsed}, integer)) return false;
                if (truth(integer)) {
                    if (!get(owner, "length", length) || !compare_native_pointer_values(parsed, length, order, unordered)) return false;
                    if (!unordered && order < 0 && !prefabOverrideAssign(owner, property, entry)) return false;
                }
            }
        } else {
            Value base;
            bool valueType;
            if (!get(owner, property, value) || !get(state, "valueType", base) || !value->InstanceOf(context(), base.As<v8::Object>()).To(&valueType)) return false;
            if (valueType) {
                Value method, assigned;
                if (!get(owner, property, value) || !get(value, "set", method) || !get(entry, "value", assigned) || !call(method, value, {assigned}, assigned)) return false;
            } else if (!prefabOverrideAssign(owner, property, entry))
                return false;
        }
    }
}
bool prefabMountOperations(Method kind, Value records, Value map, Value setup, Value state) {
    if (kind == PREFAB_PROPERTY_OVERRIDES) return prefabPropertyOverrides(records, map, state);
    if (!truth(records)) return true;
    for (double index = 0;; ++index) {
        bool inside;
        if (!prefabIndexBefore(records, index, inside)) return false;
        if (!inside) return true;
        Value entry, info, localID, target, current = map, list, value, ignored;
        if (!get(records, v8::Number::New(isolate(), index), entry)) return false;
        if (!truth(entry)) continue;
        if (kind == PREFAB_REMOVE_COMPONENTS) {
            if (!get(entry, "localID", localID) || !prefabTarget(localID, map, target)) return false;
            if (!truth(target)) continue;
            Value node, slot;
            if (!get(target, "node", node)) return false;
            if (!truth(node)) continue;
            if (!get(target, "node", node) || !get(node, "components", list) || !dynamic(list, "indexOf", {target}, slot)) return false;
            int order;
            bool unordered;
            if (!compare_native_pointer_values(slot, v8::Integer::New(isolate(), 0), order, unordered)) return false;
            if (!unordered && order >= 0 && (!get(target, "node", node) || !dynamic(node, "getWritableComponents", {}, list) || !dynamic(list, "splice", {slot, v8::Integer::New(isolate(), 1)}, ignored))) return false;
            continue;
        }
        if (!get(entry, "targetInfo", info)) return false;
        if (!truth(info)) continue;
        if (!get(entry, "targetInfo", info) || !get(info, "localID", localID) || !prefabTarget(localID, map, target)) return false;
        if (!truth(target)) continue;
        if (kind == PREFAB_MOUNT_CHILDREN) {
            if (!get(entry, "targetInfo", info) || !get(info, "localID", localID) || !prefabIndexBefore(localID, 0, inside)) return false;
            if (inside) {
                for (double part = 0;; ++part) {
                    Value length, bound, property;
                    int order;
                    bool unordered;
                    if (!get(localID, "length", length) || !subtract_native_pointer_values(length, v8::Integer::New(isolate(), 1), bound) || !compare_native_pointer_values(v8::Number::New(isolate(), part), bound, order, unordered)) return false;
                    if (unordered || order >= 0) break;
                    if (!get(localID, v8::Number::New(isolate(), part), property) || !get(current, property, current)) return false;
                }
            }
        }
        const auto* field = kind == PREFAB_MOUNT_CHILDREN ? "nodes" : "components";
        if (!get(entry, field, list)) return false;
        if (!truth(list)) continue;
        for (double part = 0;; ++part) {
            if (!get(entry, field, list) || !prefabIndexBefore(list, part, inside)) return false;
            if (!inside) break;
            if (!get(entry, field, list) || !get(list, v8::Number::New(isolate(), part), value)) return false;
            if (!truth(value)) continue;
            if (kind == PREFAB_MOUNT_CHILDREN) {
                Value children, included, length, sibling, method;
                if (!get(target, "children", children) || !dynamic(children, "includes", {value}, included)) return false;
                if (truth(included)) continue;
                if (!get(target, "children", children) || !dynamic(children, "push", {value}, ignored) || !dynamic(value, "modifyParent", {target}, ignored) || !prefabGenerateMap(value, current, v8::False(isolate()), setup) || !get(target, "children", children) || !get(children, "length", length) || !subtract_native_pointer_values(length, v8::Integer::New(isolate(), 1), sibling) || !set(value, "siblingIndex", sibling)) return false;
                if (!get(state, "expandPrefabInstanceNode", method) || !call(method, undefined(), {value, v8::True(isolate())}, ignored)) return false;
            } else if (!set(value, "node", target) || !dynamic(target, "getWritableComponents", {}, list) || !dynamic(list, "push", {value}, ignored))
                return false;
        }
    }
}
bool prefabCall(Method kind, Object data, Value receiver, const Arguments& arguments, Value& result) {
    const auto arg = [&](size_t index) { return index < arguments.size() ? arguments[index] : undefined(); };
    Value setup, value, method, node, ignored;
    result = undefined();
    if (!data->Get(context(), 1).ToLocal(&setup)) return false;
    if (kind == PREFAB_TARGET_OVERRIDES) return prefabTargetOverrides(arg(0));
    if (kind >= PREFAB_MAP_COMPONENT && kind <= PREFAB_EXPAND_ENTRY) return prefabExpansionCall(kind, data, setup, arg(0), arg(1));
    if (kind >= PREFAB_MOUNT_CHILDREN && kind <= PREFAB_PROPERTY_OVERRIDES) {
        Value state;
        return data->Get(context(), 2).ToLocal(&state) && prefabMountOperations(kind, arg(1), arg(2), setup, state);
    }
    if (kind == PREFAB_CONSTRUCT) return call(js(reflectConstruct), undefined(), {arg(0), arg(1), arg(2)}, result);
    if (kind == PREFAB_DATA_GET || kind == PREFAB_DATA_SET) {
        auto* prefab = nativePrefab(receiver);
        if (!prefab) return fail("Invalid native Prefab receiver");
        const auto object = receiver.As<v8::Object>();
        if (kind == PREFAB_DATA_SET) {
            prefab->setData(prefabNode(arg(0)));
            return object->SetPrivate(context(), prefabDataKey(), arg(0)).FromMaybe(false);
        }
        if (object->HasPrivate(context(), prefabDataKey()).FromMaybe(false)) {
            if (!object->GetPrivate(context(), prefabDataKey()).ToLocal(&value)) return false;
            if (prefabNode(value) == prefab->getData()) {
                result = value;
                return true;
            }
        }
        result = v8::Null(isolate());
        return (!prefab->getData() || nativeCloneValue(prefab->getData(), result)) && object->SetPrivate(context(), prefabDataKey(), result).FromMaybe(false);
    }
    if (kind == PREFAB_COUNT_GET || kind == PREFAB_COUNT_SET) {
        auto* prefab = nativePrefab(receiver);
        if (kind == PREFAB_COUNT_GET) {
            result = prefab ? Value(v8::Number::New(isolate(), prefab->getInstantiationCount())) : undefined();
            return true;
        }
        if (prefab && arg(0)->IsNumber()) {
            prefab->setInstantiationCount(arg(0).As<v8::Number>()->Value());
            return true;
        }
        return receiver->IsObject() && receiver.As<v8::Object>()->CreateDataProperty(context(), key("_instantiatedTimes"), arg(0)).FromMaybe(false);
    }
    if (kind == PREFAB_CTOR) {
        if (auto* prefab = nativePrefab(receiver)) cc::bindings::rememberNativePrefabOwner(prefab, se::internal::getPrivate(isolate(), receiver));
        return get(setup, "asset", value) && get(value, "prototype", value) && get(value, "_ctor", method) && call(method, receiver, arguments, ignored) &&
               set(receiver, "_createFunction", v8::Null(isolate()));
    }
    if (kind == PREFAB_VALIDATE) {
        if (!get(receiver, "data", value)) return false;
        result = v8::Boolean::New(isolate(), truth(value));
        return true;
    }
    if (kind == PREFAB_CREATE_NODE) {
        return get(setup, "legacy", value) && dynamic(value, "instantiate", {receiver}, node) && get(receiver, "name", value) && set(node, "name", value) &&
               call(arg(0), undefined(), {v8::Null(isolate()), node}, ignored);
    }
    if (kind == PREFAB_COMPILE) {
        if (!get(setup, "jit", value)) return false;
        if (!truth(value)) return true;
        if (!get(receiver, "data", value) || !captureNativePrefab(value, value) || !set(receiver, "_createFunction", value)) return false;
        cc::bindings::synchronizeNativePrefabCache(nativePrefab(receiver));
        return true;
    }
    if (kind == PREFAB_DO_INSTANTIATE) {
        if (!get(receiver, "data", node) || !get(node, "_prefab", value)) return false;
        if (!truth(value) && (!get(setup, "warn", method) || !call(method, undefined(), {v8::Integer::New(isolate(), 3700)}, ignored))) return false;
        if (!get(receiver, "_createFunction", value)) return false;
        if (!truth(value) && !dynamic(receiver, "compileCreateFunction", {}, ignored)) return false;
        return get(receiver, "_createFunction", method) && cc::bindings::bindNativePrefabCache(nativePrefab(receiver), method) && call(method, receiver, {arg(0)}, result);
    }
    if (kind == PREFAB_INSTANTIATE) {
        bool compiled = false;
        if (!get(setup, "jit", value)) return false;
        if (truth(value)) {
            if (!get(receiver, "optimizationPolicy", value)) return false;
            if (!value->StrictEquals(v8::Integer::New(isolate(), 1))) {
                if (!get(receiver, "optimizationPolicy", value)) return false;
                compiled = value->StrictEquals(v8::Integer::New(isolate(), 2));
                if (!compiled) {
                    Value count, type, threshold;
                    int order;
                    bool unordered;
                    if (!get(receiver, "_instantiatedTimes", count) || !add_native_pointer_values(count, v8::Integer::New(isolate(), 1), count) || !get(setup, "type", type) || !get(type, "OptimizationPolicyThreshold", threshold) || !compare_native_pointer_values(count, threshold, order, unordered)) return false;
                    compiled = !unordered && order >= 0;
                }
            }
        }
        if (compiled) {
            if (!dynamic(receiver, "_doInstantiate", {}, result) || !get(receiver, "data", node) || !dynamic(node, "_instantiate", {result}, ignored)) return false;
        } else if (!get(receiver, "data", node) || !dynamic(node, "_instantiate", {}, result))
            return false;
        return get(receiver, "_instantiatedTimes", value) && increment_native_pointer_value(value, value) && set(receiver, "_instantiatedTimes", value);
    }
    if (kind == PREFAB_INIT_DEFAULT) {
        Value asset, prototype, original;
        if (!get(setup, "asset", asset) || !get(asset, "prototype", prototype) || !get(prototype, "initDefault", method) || !get(setup, "assetBackend", original) || !get(original, "initDefault", original) || !get(original, "value", original)) return false;
        auto* prefab = nativePrefab(receiver);
        if (prefab && method->StrictEquals(original) && (arg(0)->IsNullOrUndefined() || arg(0)->IsString())) {
            ccstd::optional<ccstd::string> uuid;
            if (arg(0)->IsString()) {
                v8::String::Utf8Value text(isolate(), arg(0));
                uuid = ccstd::string(*text, text.length());
            }
            prefab->cc::Asset::initDefault(uuid);
        } else if (!call(method, receiver, {arg(0)}, ignored))
            return false;
        if (!get(setup, "node", method) || !construct(method, {}, method, node) || !set(receiver, "data", node) || !get(receiver, "data", node) || !set(node, "name", key("(Missing Node)"))) return false;
        if (!get(setup, "legacy", value) || !get(value, "_PrefabInfo", method) || !cloneConstruct(method, {}, value) || !set(value, "asset", receiver) || !get(receiver, "data", node) || !set(value, "root", node) || !get(receiver, "data", node)) return false;
        return set(node, "_prefab", value);
    }
    if (kind == PREFAB_SYNC_NODE) return get(arg(0), "components", ignored);
    if (!get(receiver, "data", node) || !get(setup, "utils", value) || !dynamic(value, "expandNestedPrefabInstanceNode", {node}, ignored) || !dynamic(value, "applyTargetOverrides", {node}, ignored) || !cloneUpdateChildren(node)) return false;
    return get(receiver, "data", node) && make(PREFAB_SYNC_NODE, "", 1, {setup}, method) && dynamic(node, "walk", {method}, ignored);
}
bool componentPublicCall(Method kind, Object data, Value receiver, const Arguments& arguments, Value& result) {
    Value value, method, node;
    result = undefined();
    if (kind == COMPONENT_SCRIPT_ASSET) {
        result = v8::Null(isolate());
        return true;
    }
    if (kind == COMPONENT_LOAD_STATE) {
        int32_t flags;
        if (!get(receiver, "_objFlags", value) || !value->Int32Value(context()).To(&flags)) return false;
        result = v8::Integer::New(isolate(), flags & (1 << 14));
        return true;
    }
    if (kind == COMPONENT_NODE_CALL) {
        return data->Get(context(), 1).ToLocal(&method) && get(receiver, "node", node) && get(node, method, method) &&
               call(method, node, {arguments.empty() ? undefined() : arguments[0]}, result);
    }
    if (kind == COMPONENT_RENDER_SCENE) {
        if (!get(receiver, "_sceneGetter", value)) return false;
        if (truth(value)) return dynamic(receiver, "_sceneGetter", {}, result);
        return get(receiver, "node", node) && get(node, "scene", value) && get(value, "renderScene", result);
    }
    if (kind == COMPONENT_DEFAULT_ENABLED_SET) {
        Value ignored;
        const auto enabled = arguments.empty() ? undefined() : arguments[0];
        if (!get(receiver, "_enabled", value)) return false;
        if (value->StrictEquals(enabled)) return true;
        if (!set(receiver, "_enabled", enabled) || !get(receiver, "node", node) || !get(node, "activeInHierarchy", value)) return false;
        if (!truth(value)) return true;
        return get(js(componentState), "legacy", value) && get(value, "director", value) && get(value, "_compScheduler", value) &&
               dynamic(value, truth(enabled) ? "enableComp" : "disableComp", {receiver}, ignored);
    }
    Value name, offset;
    if (!get(receiver, "_name", value)) return false;
    if (truth(value)) return get(receiver, "_name", result);
    if (!controlClassName(receiver, name) || !dynamic(name, "lastIndexOf", {key(".")}, offset)) return false;
    int order;
    bool unordered;
    if (!compare_native_pointer_values(offset, v8::Integer::New(isolate(), 0), order, unordered)) return false;
    if (!unordered && order >= 0) {
        if (!get(name, "slice", method) || !add_native_pointer_values(offset, v8::Integer::New(isolate(), 1), offset) || !call(method, name, {offset}, name)) return false;
    }
    if (!get(receiver, "node", node)) return false;
    if (!truth(node)) {
        result = name;
        return true;
    }
    v8::Local<v8::String> nodeName, className;
    if (!get(receiver, "node", node) || !get(node, "name", value) || !value->ToString(context()).ToLocal(&nodeName) || !name->ToString(context()).ToLocal(&className)) return false;
    result = v8::String::Concat(isolate(), v8::String::Concat(isolate(), v8::String::Concat(isolate(), nodeName, key("<")), className), key(">"));
    return true;
}
bool canvasViewCall(Method kind, Object data, Value receiver, const Arguments& arguments, Value& result) {
    result = undefined();
    if (kind == CANVAS_LISTEN_GET || kind == CANVAS_LISTEN_SET) {
        auto* wrapper = se::internal::getPrivate(isolate(), receiver);
        auto* canvas = wrapper ? dynamic_cast<cc::Canvas*>(get_native_bound_component(wrapper)) : nullptr;
        if (kind == CANVAS_LISTEN_GET) {
            result = canvas ? Value(v8::Boolean::New(isolate(), canvas->isViewListening())) : undefined();
            return true;
        }
        const auto value = arguments.empty() ? undefined() : arguments[0];
        if (canvas) {
            canvas->setViewListening(truth(value));
            return true;
        }
        return receiver->IsObject() && receiver.As<v8::Object>()->CreateDataProperty(context(), key("_viewListening"), value).FromMaybe(false);
    }
    Value runtime, view, ignored;
    if (!data->Get(context(), 1).ToLocal(&runtime) || !get(runtime, "view", view)) return false;
    if (kind == CANVAS_RESIZE) {
        Value scale, native, method, screen, window, height, visible;
        if (!dynamic(view, "getScaleY", {}, scale) || !get(receiver, "_native", native) || !get(native, "setViewMetrics", method)) return false;
        int order;
        bool unordered;
        if (!compare_native_pointer_values(scale, v8::Integer::New(isolate(), 0), order, unordered)) return false;
        height = v8::Integer::New(isolate(), 0);
        if (!unordered && order > 0) {
            if (!get(runtime, "screen", screen) || !get(screen, "windowSize", window) || !get(window, "height", height) || !divide_native_pointer_values(height, scale, height)) return false;
        }
        return get(runtime, "visibleRect", visible) && get(visible, "height", visible) && call(method, native, {height, visible}, ignored);
    }
    const auto phase = arguments.empty() ? undefined() : arguments[0];
    if (phase->StrictEquals(v8::Integer::New(isolate(), 1))) {
        Value node, widget;
        if (!get(receiver, "node", node) || !dynamic(node, "getComponent", {key("cc.Widget")}, widget)) return false;
        if (!widget->IsNullOrUndefined() && !dynamic(widget, "updateAlignment", {}, ignored)) return false;
        return dynamic(receiver, "_onResizeCamera", {}, ignored);
    }
    if (phase->StrictEquals(v8::Integer::New(isolate(), 4)) || phase->StrictEquals(v8::Integer::New(isolate(), 64))) {
        Value listening;
        if (!get(receiver, "_viewListening", listening)) return false;
        const bool enable = phase->StrictEquals(v8::Integer::New(isolate(), 4));
        if (truth(listening) == enable) return true;
        if (!set(receiver, "_viewListening", v8::Boolean::New(isolate(), enable))) return false;
        for (const char* name : {"canvas-resize", "design-resolution-changed"}) {
            Value method, callback;
            if (!get(view, enable ? "on" : "off", method) || !get(receiver, "_onResizeCamera", callback) || !call(method, view, {key(name), callback, receiver}, ignored)) return false;
        }
        return !enable || dynamic(receiver, "_onResizeCamera", {}, ignored);
    }
    return true;
}
bool rendererShellCleanup(Method kind, Object data, Value receiver, const Arguments& arguments, Value& result) {
    Value value, ignored;
    result = undefined();
    if (kind == GRAPHICS_MASK_SET) {
        const auto mask = arguments.empty() ? undefined() : arguments[0];
        if (!get(receiver, "_mask", value)) return false;
        if (value->StrictEquals(mask)) return true;
        if (!value->IsNullOrUndefined() && !dynamic(value, "setGraphics", {v8::Null(isolate())}, ignored)) return false;
        if (!set(receiver, "_mask", mask) || !get(receiver, "_mask", value)) return false;
        if (value->IsNullOrUndefined()) return true;
        return dynamic(value, "setGraphics", {receiver}, ignored);
    }
    if (kind == GRAPHICS_SHELL_DESTROY || kind == MASK_SHELL_DESTROY) {
        if (!get(receiver, "_nativeDestroyed", value)) return false;
        if (truth(value)) return true;
        if (!set(receiver, "_nativeDestroyed", v8::True(isolate()))) return false;
        if (kind == GRAPHICS_SHELL_DESTROY) {
            Value native;
            if (!set(receiver, "_pathOverride", v8::Null(isolate())) || !dynamic(receiver, "_setMask", {v8::Null(isolate())}, ignored) ||
                !releaseMaterials(receiver) || !set(receiver, "_native", v8::Null(isolate())) || !get(receiver, "_native", native)) return false;
            if (!truth(native)) return true;
            if (!dynamic(native, "setEnabled", {v8::False(isolate())}, ignored) || !get(receiver, "_native", native) ||
                !dynamic(native, "setNode", {v8::Null(isolate())}, ignored)) return false;
            return set(receiver, "_native", v8::Null(isolate()));
        }
        return set(receiver, "_spriteFrame", v8::Null(isolate())) && set(receiver, "_native", v8::Null(isolate()));
    }
    Value home, parent, method, failure;
    if (!data->Get(context(), 1).ToLocal(&home)) return false;
    v8::TryCatch catcher(isolate());
    bool ok = call(js(reflectPrototype), undefined(), {home}, parent);
    if (ok) {
        Value args[]{parent, key("_onPreDestroy"), receiver};
        ok = js(reflectGet).As<v8::Function>()->Call(context(), undefined(), 3, args).ToLocal(&method) && call(method, receiver, {}, ignored);
    }
    if (!ok && catcher.HasCaught()) {
        failure = catcher.Exception();
        catcher.Reset();
    }
    if (!dynamic(receiver, "_destroyNative", {}, ignored)) {
        if (catcher.HasCaught()) catcher.ReThrow();
        return false;
    }
    if (!ok) {
        if (!failure.IsEmpty()) isolate()->ThrowException(failure);
        if (catcher.HasCaught()) catcher.ReThrow();
    }
    return ok;
}
bool nodeAdditionError(Value setup, int code, Value argument = Value()) {
    Value debug, message, version;
    if (!get(setup, "debug", debug)) return false;
    if (truth(debug)) {
        Value map;
        if (!get(setup, "debugInfos", map) || !get(map, v8::Integer::New(isolate(), code), message)) return false;
        if (!truth(message)) message = key("unknown id");
        if (!argument.IsEmpty()) {
            Value helpers, formatter, expected;
            if (!get(js(legacy), "js", helpers) || !get(helpers, "formatStr", formatter) || !get(setup, "format", expected)) return false;
            if (!formatter->StrictEquals(expected)) {
                const auto values = v8::Array::New(isolate(), 2);
                if (!values->CreateDataProperty(context(), 0, message).FromMaybe(false) || !values->CreateDataProperty(context(), 1, argument).FromMaybe(false) ||
                    !dynamic(formatter, "apply", {v8::Null(isolate()), values}, message)) return false;
            } else {
                v8::Local<v8::RegExp> expression;
                Value matches;
                if (!v8::RegExp::New(context(), key("%s"), v8::RegExp::kNone).ToLocal(&expression) || !dynamic(expression, "test", {message}, matches)) return false;
                if (truth(matches)) {
                    if (!dynamic(message, "replace", {expression, argument}, message)) return false;
                } else {
                    if (!add_native_pointer_values(message, key(" "), message) || !add_native_pointer_values(message, argument, message)) return false;
                }
            }
        }
    } else {
        v8::Local<v8::String> label;
        if (!get(setup, "version", version) || !version->ToString(context()).ToLocal(&label)) return false;
        const auto id = std::to_string(code);
        message = v8::String::Concat(isolate(), key(("Error " + id + ", please go to https://github.com/cocos/cocos-engine/blob/").c_str()), label);
        message = v8::String::Concat(isolate(), message.As<v8::String>(), key(("/EngineErrorMap.md#" + id + " to see details.").c_str()));
        if (!argument.IsEmpty()) {
            const auto values = v8::Array::New(isolate(), 1);
            Value joined;
            v8::Local<v8::String> rendered;
            if (!values->CreateDataProperty(context(), 0, argument).FromMaybe(false) || !dynamic(values, "join", {key(", ")}, joined) ||
                !joined->ToString(context()).ToLocal(&rendered) || !add_native_pointer_values(message, key(" Arguments: "), message) ||
                !add_native_pointer_values(message, rendered, message)) return false;
        }
    }
    Value type, thrown;
    if (!get(context()->Global(), "TypeError", type) || !call(type, undefined(), {message}, thrown)) return false;
    isolate()->ThrowException(thrown);
    return false;
}
bool nodeComponentClass(Value type, Value component, bool& matches) {
    matches = false;
    while (truth(type)) {
        if (type->StrictEquals(component)) {
            matches = true;
            return true;
        }
        Value prototype, parent, object, method;
        if (!get(type, "prototype", prototype)) return false;
        if (!truth(prototype)) return true;
        if (!objectMethod("getPrototypeOf", object, method) || !call(method, object, {prototype}, parent)) return false;
        type = parent;
        if (truth(parent) && !get(parent, "constructor", type)) return false;
    }
    return true;
}
bool nodeRequiredComponent(Value node, Value type) {
    Value found, ignored;
    if (!dynamic(node, "getComponent", {type}, found)) return false;
    return truth(found) || dynamic(node, "addComponent", {type}, ignored);
}
bool nodeAddComponent(Value setup, Value receiver, Value argument, Value& result) {
    Value editor, value, ignored, type = argument;
    if (!get(setup, "editor", editor)) return false;
    if (truth(editor)) {
        int32_t flags;
        if (!get(receiver, "_objFlags", value) || !value->Int32Value(context()).To(&flags)) return false;
        if (flags & static_cast<int32_t>(cc::CCObject::Flags::DESTROYING)) {
            Value factory, thrown;
            if (!get(context()->Global(), "Error", factory) || !call(factory, undefined(), {key("isDestroying")}, thrown)) return false;
            isolate()->ThrowException(thrown);
            return false;
        }
    }
    if (argument->IsString()) {
        if (!get(js(classRegistry), argument, type)) return false;
        if (!truth(type)) {
            Value frame, method;
            if (!get(js(legacy), "_RF", frame) || !dynamic(frame, "peek", {}, value)) return false;
            if (truth(value) && (!get(setup, "errorID", method) || !call(method, undefined(), {v8::Integer::New(isolate(), 3808), argument}, ignored))) return false;
            return nodeAdditionError(setup, 3807, argument);
        }
    } else if (!truth(argument))
        return nodeAdditionError(setup, 3804);
    if (!type->IsFunction()) return nodeAdditionError(setup, 3809);
    if (!assertComponentBase(type)) return false;
    bool matches;
    if (!get(setup, "component", value) || !nodeComponentClass(type, value, matches)) return false;
    if (!matches) return nodeAdditionError(setup, 3810);
    if (truth(editor)) {
        if (!get(type, "_disallowMultiple", value)) return false;
        if (truth(value) && !dynamic(receiver, "_checkMultipleComp", {type}, ignored)) return false;
    }
    Value required, array;
    if (!get(type, "_requireComponent", required)) return false;
    if (truth(required)) {
        if (!get(context()->Global(), "Array", array) || !dynamic(array, "isArray", {required}, value)) return false;
        if (truth(value)) {
            Value method;
            if (!make(NODE_ADD_REQUIRED, "", 1, {receiver}, method) || !dynamic(required, "forEach", {method}, ignored)) return false;
        } else if (!nodeRequiredComponent(receiver, required))
            return false;
    }
    Value direct, sprite;
    if (!directComponentName(type, direct) || !directComponentType("Sprite", sprite)) return false;
    if (type->StrictEquals(sprite)) {
        if (!input("_createSpriteComponent", {}, result)) return false;
    } else if (truth(direct)) {
        if (!input("_createUIComponent", {direct}, result)) return false;
    } else if (!construct(type, {}, type, result))
        return false;
    if (!result->InstanceOf(context(), type.As<v8::Object>()).To(&matches)) return false;
    if (!matches) {
        Value factory, thrown;
        if (!get(context()->Global(), "TypeError", factory) || !construct(factory, {key("Component constructor returned a different type")}, factory, thrown)) return false;
        isolate()->ThrowException(thrown);
        return false;
    }
    if (!restoreCommit(receiver) || !restoreMount(receiver, result)) return false;
    if (direct->StrictEquals(key("Canvas"))) {
        if (!get(result, "_native", value) || !dynamic(value, "ensureRenderRoot", {}, ignored)) return false;
    }
    if (truth(editor)) {
        Value api, nodeType, componentType, id;
        if (!get(setup, "editorAPI", api) || !get(api, "Node", nodeType)) return false;
        if (truth(nodeType)) {
            if (!get(api, "Component", componentType)) return false;
            if (truth(componentType)) {
                if (!get(receiver, "_id", id) || !dynamic(nodeType, "getNode", {id}, value)) return false;
                if (truth(value) && (!get(result, "_id", id) || !dynamic(componentType, "add", {id, result}, ignored))) return false;
            }
        }
    }
    if (!dynamic(receiver, "emit", {key("component-added"), result}, ignored) || !get(receiver, "_activeInHierarchy", value)) return false;
    if (truth(value)) {
        Value activator;
        if (!get(js(legacy), "director", activator) || !get(activator, "_nodeActivator", activator) || !dynamic(activator, "activateComp", {result}, ignored)) return false;
    }
    if (!get(setup, "editorNotInPreview", value)) return false;
    if (truth(value)) {
        Value reset;
        if (!get(result, "resetInEditor", reset)) return false;
        if (!reset->IsNullOrUndefined() && !call(reset, result, {}, ignored)) return false;
    }
    return true;
}
bool spriteAtlasCall(Method kind, Value receiver, Value value, Value& result) {
    auto* wrapper = se::internal::getPrivate(isolate(), receiver);
    auto* sprite = wrapper ? dynamic_cast<cc::Sprite*>(get_native_bound_component(wrapper)) : nullptr;
    if (!sprite) {
        if (kind == SPRITE_ATLAS_GET) {
            result = undefined();
            return true;
        }
        return receiver->IsObject() && receiver.As<v8::Object>()->CreateDataProperty(context(), key("_atlas"), value).FromMaybe(false);
    }
    if (kind == SPRITE_ATLAS_GET) return nativeCloneAsset(sprite->getAtlas(), result);
    se::Value input;
    se::internal::jsToSeValue(isolate(), value, &input);
    cc::SpriteAtlas* atlas = nullptr;
    if (!sevalue_to_native(input, &atlas, nullptr)) return fail("Sprite atlas must be a native SpriteAtlas");
    sprite->setAtlas(atlas);
    return true;
}
bool runBody(Object data, Value receiver, const Arguments& arguments, Value& result) {
    const auto arg = [&](size_t i) -> Value { return i < arguments.size() ? arguments[i] : undefined(); };
    Value kindValue;
    if (!data->Get(context(), 0).ToLocal(&kindValue)) return false;
    const auto kind = static_cast<Method>(kindValue.As<v8::Int32>()->Value());
    result = undefined();
    if (kind >= BUILTIN_CAMERA_PREVIEW && kind <= BUILTIN_BLOOM_TEXTURE) return builtinCameraCall(kind, data, receiver, arguments, result);
    if (kind >= BUILTIN_RENDER_SIMPLE && kind <= BUILTIN_RENDER_UI) return builtinRenderCall(kind, data, receiver, arguments, result);
    if (kind >= BUILTIN_FORWARD_SETUP && kind <= BUILTIN_POST_SETUP) return builtinForwardCall(kind, data, receiver, arguments, result);
    if (kind >= GEOMETRY_SPHERE_SET && kind <= GEOMETRY_FRUSTUM) return geometryCall(kind, data, receiver, arguments, result);
    if (kind >= BUILTIN_POST_TONE && kind <= BUILTIN_POST_FSR) return builtinPostDrawCall(kind, data, receiver, arguments, result);
    if (kind >= BUILTIN_BLOOM_SETUP && kind <= BUILTIN_BLOOM_MIPMAP) return builtinBloomCall(kind, data, receiver, arguments, result);
    if (kind >= BUILTIN_FORWARD_CSM && kind <= BUILTIN_FORWARD_REFLECTION) return builtinShadowReflectionCall(kind, data, receiver, arguments, result);
    if (kind >= SDK_VECTOR_CLONE && kind <= SDK_RGBE_PACK) return reflectionMathCall(kind, data, receiver, arguments, result);
    if (kind >= NATIVE_GEOMETRY_CACHE_GET && kind <= NATIVE_GEOMETRY_SCALAR_SET) return nativeGeometryViewCall(kind, data, receiver, arguments, result);
    const auto capture = [&](uint32_t index, Value& value) { return data->Get(context(), index).ToLocal(&value); };
    Value value, other, name, method, ignored;
    if (kind == WINDOW_RESIZE_GET) {
        result = v8::Boolean::New(isolate(), nativeWindowResizeForced);
        return true;
    }
    if (kind == WINDOW_RESIZE_SET || kind == WINDOW_RESIZE_MARK) {
        nativeWindowResizeForced = kind == WINDOW_RESIZE_MARK || truth(arg(0));
        return true;
    }
    if (kind == NODE_PARENT_GET) return get(receiver, "_parentInternal", value) && set(receiver, "_parentRef", value) && get(receiver, "_parentRef", result);
    if (kind == NODE_PARENT_SET) return set(receiver, "_parentInternal", arg(0)) && set(receiver, "_parentRef", arg(0));
    if (kind == NODE_PUBLIC_PARENT_GET) return dynamic(receiver, "getParent", {}, value) && set(receiver, "_parentRef", value) && get(receiver, "_parentRef", result);
    if (kind == NODE_PUBLIC_PARENT_SET) return set(receiver, "_parentRef", arg(0)) && dynamic(receiver, "setParent", {arg(0)}, ignored);
    if (kind == NODE_ADD_CHILD) return dynamic(arg(0), "setParent", {receiver}, ignored);
    if (kind == NODE_HIERARCHY_METHOD) {
        if (!capture(1, method)) return false;
        return directorScope([&] { return call(method, receiver, arguments, result); });
    }
    if (kind == NODE_ACTIVE_SET) return dynamic(receiver, "setActive", {v8::Boolean::New(isolate(), truth(arg(0)))}, ignored);
    if (kind == COMPONENT_ACTIVATION_DISPATCH) {
        const auto event = arg(1);
        const auto isEvent = [&](int code, const char* label) { return event->StrictEquals(v8::Integer::New(isolate(), code)) || event->StrictEquals(key(label)); };
        const bool destroyed = isEvent(4, "onDestroy");
        v8::TryCatch catcher(isolate());
        const bool ok = [&] {
            if (isEvent(6, "postActivate")) return dynamic(arg(0), "_onPostActivated", {arg(2)}, ignored);
            if (destroyed) return get(arg(0), "internalOnDestroy", method) && (method->IsNullOrUndefined() || call(method, arg(0), {}, ignored));
            if (isEvent(5, "schedule")) {
                Value frames, runtime;
                if (!get(js(componentState), "frames", frames) || !get(js(componentState), "legacy", runtime) || !get(runtime, "director", runtime)) return false;
                if (truth(frames)) return dynamic(runtime, "getScheduler", {}, runtime) && dynamic(runtime, truth(arg(2)) ? "resumeTarget" : "pauseTarget", {arg(0)}, ignored);
                return get(runtime, "_compScheduler", runtime) && dynamic(runtime, truth(arg(2)) ? "_onEnabled" : "_onDisabled", {arg(0)}, ignored);
            }
            if (event->IsString()) return get(arg(0), event, method) && call(method, arg(0), {}, ignored);
            const char* hooks[]{"__preload", "onLoad", "onEnable", "onDisable"};
            for (int i = 0; i < 4; ++i)
                if (event->StrictEquals(v8::Integer::New(isolate(), i))) return dynamic(arg(0), hooks[i], {}, ignored);
            return false;
        }();
        if (ok || !catcher.HasCaught()) {
            result = v8::Boolean::New(isolate(), ok);
            return true;
        }
        const auto error = catcher.Exception();
        catcher.Reset();
        const bool report = destroyed || (truth(arg(2)) && (isEvent(0, "__preload") || isEvent(1, "onLoad")));
        Value runtime, state, caller;
        bool forwarded = get(js(componentState), "legacy", runtime);
        if (forwarded && !report) {
            forwarded = get(js(componentState), "activationState", state) && get(state, "caller", caller);
            if (forwarded && truth(caller))
                forwarded = get(state, "caller", caller) && set(caller, "error", error);
            else if (forwarded)
                forwarded = dynamic(runtime, "_throw", {error}, ignored);
        } else if (forwarded)
            forwarded = dynamic(runtime, "_throw", {error}, ignored);
        if (!forwarded) {
            if (catcher.HasCaught()) catcher.ReThrow();
            return false;
        }
        result = v8::Boolean::New(isolate(), report);
        return true;
    }
    if (kind == DIRECTOR_EVENT_CALLBACK) {
        Value owner, type, callback, target;
        if (!capture(1, owner) || !capture(2, type) || !capture(3, callback) || !capture(4, target)) return false;
        const bool ok = sceneCallback([&] {
            bool instance, valid;
            if (!native_callback_target_state(target, instance, valid)) return false;
            if (instance && !valid) return dynamic(owner, "off", {type, callback, target}, ignored);
            const auto args = v8::Array::New(isolate(), static_cast<int>(arguments.size()));
            for (uint32_t i = 0; i < arguments.size(); ++i)
                if (!args->CreateDataProperty(context(), i, arguments[i]).FromMaybe(false)) return false;
            return dynamic(callback, "apply", {truth(target) ? target : undefined(), args}, ignored);
        });
        result = v8::Boolean::New(isolate(), ok);
        return true;
    }
    if (kind == DIRECTOR_EVENT_ON || kind == DIRECTOR_EVENT_OFF || kind == DIRECTOR_EVENT_HAS || kind == DIRECTOR_EVENT_REMOVE || kind == DIRECTOR_EVENT_CLEAR || kind == DIRECTOR_EVENT_EMIT) {
        Value owner, native, type;
        if (!capture(1, owner) || !capture(2, native) || !capture(3, type)) return false;
        if (kind == DIRECTOR_EVENT_CLEAR) return dynamic(native, "_clear", {}, ignored);
        if (kind == DIRECTOR_EVENT_REMOVE) {
            if (arg(0)->IsString() || arg(0)->IsNumber()) return dynamic(receiver, "off", {arg(0)}, ignored);
            if (!truth(arg(0))) return true;
            uint64_t identity;
            if (!get(native, "_removeTarget", method) || !native_event_identity(arg(0), identity)) return false;
            return call(method, native, {v8::Number::New(isolate(), static_cast<double>(identity))}, ignored);
        }
        if (kind == DIRECTOR_EVENT_ON) {
            if (!receiver->StrictEquals(owner)) return get(type, "prototype", value) && get(value, "on", value) && dynamic(value, "call", {receiver, arg(0), arg(1), arg(2), arg(3)}, result);
            if (!dynamic(receiver, "hasEventListener", {arg(0), arg(1), arg(2)}, value)) return false;
            if (truth(value)) {
                result = arg(1);
                return true;
            }
            Value dispatch, object, define, stringType, callbackName;
            v8::Local<v8::String> eventName, functionName;
            if (!make(DIRECTOR_EVENT_CALLBACK, "", 0, {receiver, arg(0), arg(1), arg(2)}, dispatch) || !objectMethod("defineProperty", object, define) || !assetGlobal("String", method) || !call(method, undefined(), {arg(0)}, stringType) || !stringType->ToString(context()).ToLocal(&eventName) || !get(arg(1), "name", callbackName)) return false;
            if (!truth(callbackName)) callbackName = key("anonymous");
            if (!callbackName->ToString(context()).ToLocal(&functionName)) return false;
            const auto descriptor = v8::Object::New(isolate());
            if (!descriptor->CreateDataProperty(context(), key("value"), v8::String::Concat(isolate(), v8::String::Concat(isolate(), eventName, key(":")), functionName)).FromMaybe(false) || !call(define, object, {dispatch, key("name"), descriptor}, ignored) || !get(native, "_on", value) || !assetGlobal("String", method) || !call(method, undefined(), {arg(0)}, stringType)) return false;
            uint64_t callbackID, targetID;
            if (!native_event_identity(arg(1), callbackID) || !native_event_identity(arg(2), targetID) || !call(value, native, {stringType, v8::Number::New(isolate(), static_cast<double>(callbackID)), v8::Number::New(isolate(), static_cast<double>(targetID)), dispatch, v8::Boolean::New(isolate(), truth(arg(3)))}, ignored)) return false;
            result = arg(1);
            return true;
        }
        if (kind == DIRECTOR_EVENT_EMIT) return directorScope([&] {
            Value stringType;
            if (!get(native, "_emit", value) || !assetGlobal("String", method) || !call(method, undefined(), {arg(0)}, stringType)) return false;
            const auto rest = v8::Array::New(isolate(), static_cast<int>(arguments.size() > 0 ? arguments.size() - 1 : 0));
            for (uint32_t i = 1; i < arguments.size(); ++i)
                if (!rest->CreateDataProperty(context(), i - 1, arguments[i]).FromMaybe(false)) return false;
            Arguments values{stringType};
            if (!each(rest, [&](Value argument) { values.push_back(argument); return true; })) return false;
            const auto raw = v8::Array::New(isolate(), 5);
            for (uint32_t i = 0; i < 5; ++i)
                if (!raw->CreateDataProperty(context(), i, i + 1 < values.size() ? values[i + 1] : undefined()).FromMaybe(false)) return false;
            bool handled;
            const bool ok = emit_native_director_event(value, stringType, raw, handled);
            return handled ? ok : call(value, native, values, ignored);
        });
        if (kind == DIRECTOR_EVENT_HAS && truth(arg(1))) {
            bool instance, valid;
            if (!native_callback_target_state(arg(2), instance, valid)) return false;
            if (instance && !valid) {
                result = v8::False(isolate());
                return true;
            }
        }
        Value stringType;
        if (!get(native, kind == DIRECTOR_EVENT_HAS ? "_has" : "_off", value) || !assetGlobal("String", method) || !call(method, undefined(), {arg(0)}, stringType)) return false;
        uint64_t callbackID = 0, targetID;
        if ((truth(arg(1)) && !native_event_identity(arg(1), callbackID)) || !native_event_identity(arg(2), targetID)) return false;
        return call(value, native, {stringType, v8::Number::New(isolate(), static_cast<double>(callbackID)), v8::Number::New(isolate(), static_cast<double>(targetID))}, kind == DIRECTOR_EVENT_HAS ? result : ignored);
    }
    if (kind == DIRECTOR_SCENE_BEFORE || kind == DIRECTOR_SCENE_AFTER) {
        if (!capture(1, method)) return false;
        const bool ok = sceneCallback([&] { return call(method, undefined(), kind == DIRECTOR_SCENE_BEFORE ? Arguments{} : Arguments{v8::Null(isolate()), arg(0)}, ignored); });
        result = v8::Boolean::New(isolate(), ok);
        return true;
    }
    if (kind == DIRECTOR_SCENE_LATER) {
        Value owner, scene, before, launched;
        return capture(1, owner) && capture(2, scene) && capture(3, before) && capture(4, launched) && dynamic(owner, "runSceneImmediate", {scene, before, launched}, ignored);
    }
    if (kind == DIRECTOR_SCENE_IMMEDIATE || kind == DIRECTOR_SCENE_DEFERRED) {
        Value setup, native, scene;
        if (!capture(1, setup) || !capture(2, native) || !sceneType(setup, arg(0), kind == DIRECTOR_SCENE_DEFERRED, scene)) return false;
        if (kind == DIRECTOR_SCENE_DEFERRED) {
            Value event;
            return get(receiver, "once", method) && get(setup, "events", event) && get(event, "END_FRAME", event) && make(DIRECTOR_SCENE_LATER, "", 0, {receiver, scene, arg(1), arg(2)}, value) && call(method, receiver, {event, value}, ignored);
        }
        return directorScope([&] {
            Value before = undefined(), after = undefined();
            if (!get(native, "_runSceneImmediate", method)) return false;
            if (truth(arg(1)) && !make(DIRECTOR_SCENE_BEFORE, "", 0, {arg(1)}, before)) return false;
            if (truth(arg(2)) && !make(DIRECTOR_SCENE_AFTER, "", 1, {arg(2)}, after)) return false;
            return call(method, native, {scene, before, after}, ignored);
        });
    }
    if (kind == DIRECTOR_SCENE_BUNDLE) {
        if (!capture(1, value) || !dynamic(arg(0), "getSceneInfo", {value}, other)) return false;
        result = v8::Boolean::New(isolate(), truth(other));
        return true;
    }
    if (kind == DIRECTOR_ROOT_GET || kind == DIRECTOR_ROOT_SET) return directorRootCall(kind, arguments, result);
    if (kind >= ROOT_MODEL_CREATE && kind <= ROOT_LIGHT_RECYCLE) {
        Value fallback, runtime;
        return capture(1, fallback) && capture(2, runtime) && rootFactoryCall(kind, receiver, arguments, fallback, runtime, result);
    }
    if (kind == MODEL_VIEW_CTOR) {
        Value runtime, devices;
        return capture(1, runtime) && get(runtime, "devices", devices) && get(devices, "gfxDevice", value) && set(receiver, "_device", value);
    }
    if (kind == CONTAINER_ADD || kind == CONTAINER_REMOVE) {
        Value manager, shrink, pools, length, handle, last;
        if (!capture(1, manager) || !capture(2, shrink)) return false;
        if (kind == CONTAINER_ADD && !installPoolDestroy(manager, arg(0), shrink)) return false;
        if (!get(arg(0), "_poolHandle", handle)) return false;
        const bool absent = handle->StrictEquals(v8::Integer::New(isolate(), -1));
        if ((kind == CONTAINER_ADD && !absent) || (kind == CONTAINER_REMOVE && absent)) return true;
        if (kind == CONTAINER_ADD) {
            if (!get(receiver, "_pools", pools) || !get(pools, "length", length) || !set(arg(0), "_poolHandle", length) || !get(receiver, "_pools", pools)) return false;
            return dynamic(pools, "push", {arg(0)}, ignored);
        }
        // Keep the two reads of _pools, the live handle and the imported fast
        // removal order; setters may change the list before the next step.
        if (!get(receiver, "_pools", pools) || !get(receiver, "_pools", value) || !get(value, "length", length) || !subtract_native_pointer_values(length, v8::Integer::New(isolate(), 1), last) || !get(pools, last, value) || !get(arg(0), "_poolHandle", handle) || !set(value, "_poolHandle", handle) || !get(receiver, "_pools", pools) || !get(arg(0), "_poolHandle", handle) || !removeImageDependency(pools, handle)) return false;
        return set(arg(0), "_poolHandle", v8::Integer::New(isolate(), -1));
    }
    if (kind == SCALABLE_DESTROY) return capture(1, value) && dynamic(value, "removeContainer", {receiver}, ignored);
    if (kind == POOL_ALLOC || kind == POOL_FREE || kind == POOL_FREE_ARRAY) return poolOperationCall(kind, receiver, arguments, result);
    if (kind == FRAME_MAINTENANCE_UPDATE || kind == FRAME_MAINTENANCE_SHRINK) return frameMaintenanceCall(kind, arguments);
    if (kind == POOL_CONSTRUCT) return poolConstructorCall(data, arguments, result);
    if (kind == POOL_SHRINK) return poolShrinkCall(receiver);
    if (kind == POOL_DESTROY) return poolDestroyCall(data, receiver, arguments);
    if (kind == DIRECTOR_LOADING_GET || kind == DIRECTOR_LOADING_SET) {
        auto* director = cc::Director::getInstance();
        if (kind == DIRECTOR_LOADING_GET) {
            const auto& scene = director->getLoadingScene();
            if (scene.empty()) {
                result = key("");
                return true;
            }
            const std::vector<uint16_t> characters(scene.begin(), scene.end());
            v8::Local<v8::String> value;
            if (!v8::String::NewFromTwoByte(isolate(), characters.data(), v8::NewStringType::kNormal, static_cast<int>(characters.size())).ToLocal(&value)) return false;
            result = value;
            return true;
        }
        if (!arg(0)->IsString()) return fail("Director loading scene must be a string");
        const v8::String::Value characters(isolate(), arg(0));
        if (!*characters) return false;
        director->setLoadingScene(std::u16string(*characters, *characters + characters.length()));
        return true;
    }
    if (kind == DIRECTOR_SCENE_LOADED) {
        Value setup, owner, sceneName, launched, unloaded;
        if (!capture(1, setup) || !capture(2, owner) || !capture(3, sceneName) || !capture(4, launched) || !capture(5, unloaded) || !sceneTimer("timeEnd", sceneName) || !set(owner, "_loadingScene", key(""))) return false;
        if (!truth(arg(0))) return dynamic(owner, "runSceneImmediate", {arg(1), unloaded, launched}, ignored);
        if (!get(setup, "error", method) || !call(method, undefined(), {arg(0)}, ignored)) return false;
        return !truth(launched) || call(launched, undefined(), {arg(0)}, ignored);
    }
    if (kind == DIRECTOR_SCENE_LOAD || kind == DIRECTOR_SCENE_PRELOAD) {
        Value setup, manager, bundle;
        if (!capture(1, setup)) return false;
        if (kind == DIRECTOR_SCENE_LOAD) {
            if (!get(receiver, "_loadingScene", value)) return false;
            if (truth(value)) {
                result = v8::False(isolate());
                return get(setup, "warn", method) && get(receiver, "_loadingScene", value) && call(method, undefined(), {v8::Integer::New(isolate(), 1208), arg(0), value}, ignored);
            }
        }
        if (!get(setup, "manager", manager) || !get(manager, "bundles", value) || !get(value, "find", method) || !make(DIRECTOR_SCENE_BUNDLE, "", 1, {arg(0)}, other) || !call(method, value, {other}, bundle)) return false;
        if (truth(bundle)) {
            if (kind == DIRECTOR_SCENE_PRELOAD) return dynamic(bundle, "preloadScene", {arg(0), v8::Null(isolate()), arg(1), arg(2)}, ignored);
            Value event;
            if (!get(receiver, "emit", method) || !get(setup, "events", event) || !get(event, "BEFORE_SCENE_LOADING", event) || !call(method, receiver, {event, arg(0)}, ignored) || !set(receiver, "_loadingScene", arg(0)) || !sceneTimer("time", arg(0)) || !get(bundle, "loadScene", method) || !make(DIRECTOR_SCENE_LOADED, "", 2, {setup, receiver, arg(0), arg(1), arg(2)}, value) || !call(method, bundle, {arg(0), value}, ignored)) return false;
            result = v8::True(isolate());
            return true;
        }
        if (kind == DIRECTOR_SCENE_LOAD) {
            result = v8::False(isolate());
            return get(setup, "errorID", method) && call(method, undefined(), {v8::Integer::New(isolate(), 1209), arg(0)}, ignored);
        }
        v8::Local<v8::String> sceneName;
        if (!arg(0)->ToString(context()).ToLocal(&sceneName)) return false;
        const auto message = v8::String::Concat(isolate(), v8::String::Concat(isolate(), key("Can not preload the scene \""), sceneName), key("\" because it is not in the build settings."));
        if (truth(arg(2))) {
            Value type, error;
            if (!get(context()->Global(), "Error", type) || !construct(type, {message}, type, error) || !call(arg(2), undefined(), {error}, ignored)) return false;
        }
        return get(setup, "error", method) && call(method, undefined(), {v8::String::Concat(isolate(), key("preloadScene: "), message)}, ignored);
    }
    if (kind == SCENE_LOAD) {
        Value setup, editor, test;
        if (!capture(1, setup) || !set(receiver, "_scene", receiver) || !get(receiver, "_inited", value)) return false;
        if (!truth(value)) {
            if (!get(setup, "test", test) || !get(setup, "editor", editor)) return false;
            if (truth(test) && (!get(setup, "assert", method) || !get(receiver, "_activeInHierarchy", value) || !call(method, undefined(), {v8::Boolean::New(isolate(), !truth(value)), key("Should deactivate ActionManager and EventManager by default")}, ignored))) return false;
            if (!get(setup, "expand", method) || !call(method, undefined(), {receiver}, ignored) || !get(setup, "overrides", method) || !call(method, undefined(), {receiver}, ignored) || !get(receiver, "_onBatchCreated", method)) return false;
            value = v8::False(isolate());
            if (truth(editor) && !get(receiver, "_prefabSyncedInLiveReload", value)) return false;
            if (!call(method, receiver, {value}, ignored) || !set(receiver, "_inited", v8::True(isolate()))) return false;
        }
        return get(setup, "children", method) && call(method, undefined(), {receiver}, ignored) && get(setup, "load", value) && dynamic(value, "call", {receiver}, ignored);
    }
    if (kind == SCENE_BATCH || kind == NODE_BATCH) {
        Value setup;
        if (!capture(1, setup)) return false;
        if (kind == NODE_BATCH) {
            if (!get(setup, "components", value)) return false;
            if (truth(value)) {
                if (!dynamic(receiver, "_shellState", {v8::Integer::New(isolate(), 0)}, value)) return false;
                if (truth(value)) {
                    if (componentRestore.isObject()) {
                        if (!restoreCommit(receiver)) return false;
                    } else if (!get(setup, "commit", method) || !call(method, undefined(), {receiver}, ignored))
                        return false;
                }
            }
            Value mask;
            int32_t bits, active;
            if (!get(receiver, "_eventMask", mask) || !mask->Int32Value(context()).To(&bits) || !get(setup, "active", mask) || !mask->Int32Value(context()).To(&active)) return false;
            if (bits & active) {
                if (!get(receiver, "_activeInHierarchy", value)) return false;
                if (!truth(value) && (!get(receiver, "emit", method) || !get(setup, "events", value) || !get(value, "ACTIVE_CHANGED", value) || !call(method, receiver, {value, receiver, v8::False(isolate())}, ignored))) return false;
            }
            if (!get(setup, "trs", value) || !set(receiver, "hasChangedFlags", value)) return false;
        } else {
            if (!get(receiver, "_parent", value)) return false;
            if (truth(value) && (!get(receiver, "_parent", value) || !get(value, "children", value) || !dynamic(value, "indexOf", {receiver}, value) || !set(receiver, "_siblingIndex", value))) return false;
        }
        Value children, length;
        if (!get(receiver, "_children", children) || !get(children, "length", length)) return false;
        for (double i = 0;; ++i) {
            int order;
            bool unordered;
            if (!compare_native_pointer_values(v8::Number::New(isolate(), i), length, order, unordered)) return false;
            if (unordered || order >= 0) break;
            Value child;
            if (!get(children, v8::Number::New(isolate(), i), child) || !set(child, "_siblingIndex", v8::Number::New(isolate(), i)) || !dynamic(child, "_onBatchCreated", {arg(0)}, ignored)) return false;
        }
        return kind == SCENE_BATCH || (get(setup, "sync", method) && call(method, undefined(), {receiver}, ignored));
    }
    if (kind == NODE_SYNC) return syncNativeNodeValues(arg(0));
    if (kind == DIRECTOR_FLAG) {
        return capture(1, name) && capture(2, value) && set(receiver, name, value);
    }
    if (kind == DIRECTOR_PERSIST_QUERY) {
        if (!get(arg(0), "_persistNode", value)) return false;
        result = v8::Boolean::New(isolate(), truth(value));
        return true;
    }
    if (kind == DIRECTOR_SYSTEM_MATCH) {
        if (!capture(1, value) || !get(arg(0), "id", other)) return false;
        result = v8::Boolean::New(isolate(), value->StrictEquals(other));
        return true;
    }
    if (kind == DIRECTOR_SYSTEM_FIND) {
        return get(receiver, "_systems", value) && make(DIRECTOR_SYSTEM_MATCH, "", 1, {arg(0)}, other) && dynamic(value, "find", {other}, result);
    }
    if (kind == DIRECTOR_SET_SCHEDULER) {
        if (!get(receiver, "_scheduler", value)) return false;
        if (value->StrictEquals(arg(0))) return true;
        if (!get(receiver, "unregisterSystem", method) || !get(receiver, "_scheduler", value) || !call(method, receiver, {value}, ignored) || !set(receiver, "_scheduler", arg(0)) || !get(receiver, "registerSystem", method) || !capture(1, value) || !get(value, "ID", value)) return false;
        return call(method, receiver, {value, arg(0), v8::Integer::New(isolate(), 200)}, ignored);
    }
    if (kind == DIRECTOR_INIT) {
        Value setup, scheduler, rootType, devices, device, root;
        if (!capture(1, setup) || !set(receiver, "_totalFrames", v8::Integer::New(isolate(), 0)) || !set(receiver, "_paused", v8::False(isolate())) || !get(receiver, "registerSystem", method) || !get(setup, "scheduler", scheduler) || !get(scheduler, "ID", value) || !get(receiver, "_scheduler", scheduler) || !call(method, receiver, {value, scheduler, v8::Integer::New(isolate(), 200)}, ignored)) return false;
        if (!get(setup, "root", rootType) || !get(setup, "devices", devices) || !get(devices, "gfxDevice", device) || !construct(rootType, {device}, rootType, root) || !set(receiver, "_root", root)) return false;
        if (!get(receiver, "_root", root) || !dynamic(root, "initialize", {v8::Object::New(isolate())}, ignored) || !dynamic(receiver, "setupRenderPipelineBuilder", {}, ignored)) return false;
        for (double i = 0;; ++i) {
            Value systems, length, system;
            int order;
            bool unordered;
            if (!get(receiver, "_systems", systems) || !get(systems, "length", length) || !compare_native_pointer_values(v8::Number::New(isolate(), i), length, order, unordered)) return false;
            if (unordered || order >= 0) break;
            if (!get(receiver, "_systems", systems) || !get(systems, v8::Number::New(isolate(), i), system) || !dynamic(system, "init", {}, ignored)) return false;
        }
        return get(receiver, "emit", method) && get(setup, "events", value) && get(value, "INIT", value) && call(method, receiver, {value}, ignored);
    }
    if (kind == DIRECTOR_SETUP_PIPELINE) {
        Value setup, macro, legacy, rendering, root;
        if (!capture(1, setup) || !get(setup, "macro", macro) || !get(macro, "CUSTOM_PIPELINE_NAME", value)) return false;
        if (value->StrictEquals(key(""))) return true;
        if (!get(setup, "legacy", legacy) || !get(legacy, "rendering", rendering)) return false;
        if (!truth(rendering)) return true;
        if (!get(receiver, "_root", root)) return false;
        if (!truth(root)) return true;
        if (!get(receiver, "_root", root) || !get(root, "usesCustomPipeline", value)) return false;
        if (!truth(value)) return true;
        return get(receiver, "on", method) && get(setup, "events", value) && get(value, "BEFORE_SCENE_LAUNCH", value) && get(legacy, "rendering", rendering) && get(rendering, "forceResizeAllWindows", other) && get(legacy, "rendering", rendering) && call(method, receiver, {value, other, rendering}, ignored);
    }
    if (kind == DIRECTOR_BUILD_PIPELINE) {
        Value setup, root, pipeline, cameras, legacy, rendering, builder, macro;
        if (!get(receiver, "_root", root)) return false;
        if (!truth(root)) return true;
        if (!get(receiver, "_root", root) || !get(root, "customPipeline", pipeline) || !get(receiver, "_root", root) || !get(root, "cameraList", cameras) || !dynamic(pipeline, "beginSetup", {}, ignored)) return false;
        if (!capture(1, setup) || !get(setup, "legacy", legacy) || !get(legacy, "rendering", rendering) || !get(rendering, "getCustomPipeline", method) || !get(setup, "macro", macro) || !get(macro, "CUSTOM_PIPELINE_NAME", value) || !call(method, rendering, {value}, builder)) return false;
        return get(legacy, "rendering", rendering) && dynamic(rendering, "dispatchResizeEvents", {cameras, builder, pipeline}, ignored) && dynamic(builder, "setup", {cameras, pipeline}, ignored) && dynamic(pipeline, "endSetup", {}, ignored);
    }
    if (kind == ROOT_PIPELINE_CHANGED) {
        Value runtime, setup, legacy, rendering, builder;
        if (!capture(1, runtime) || !get(runtime, "pipelineSetup", setup) || !get(setup, "stateChanged", value) || !dynamic(value, "call", {receiver}, ignored) || !get(runtime, "legacy", legacy) || !get(legacy, "rendering", rendering) || !get(rendering, "getCustomPipeline", method) || !get(setup, "macro", value) || !get(value, "CUSTOM_PIPELINE_NAME", value) || !call(method, rendering, {value}, builder)) return false;
        if (!truth(builder)) return true;
        if (!get(builder, "onGlobalPipelineStateChanged", value)) return false;
        if (value->IsObject() && value.As<v8::Object>()->IsCallable() && !dynamic(builder, "onGlobalPipelineStateChanged", {}, ignored)) return false;
        return get(legacy, "rendering", rendering) && dynamic(rendering, "forceResizeAllWindows", {}, ignored);
    }
    if (kind == ROOT_BUILD_CALLBACK) {
        Value legacy, director;
        return capture(1, legacy) && get(legacy, "director", director) && dynamic(director, "buildRenderPipeline", {}, ignored);
    }
    if (kind == RENDER_SCENE_MAIN_GET) return dynamic(receiver, "getMainLight", {}, result);
    if (kind == FRAMEWORK_FORCE || kind == FRAMEWORK_SET_EDITOR || kind == FRAMEWORK_GET_EDITOR) {
        Value setup, state, force;
        if (!capture(1, setup) || !capture(2, state)) return false;
        if (kind == FRAMEWORK_GET_EDITOR) return get(state, "editor", result);
        if (kind == FRAMEWORK_SET_EDITOR && !set(state, "editor", arg(0))) return false;
        return get(state, "force", force) && set(force, "force", v8::True(isolate()));
    }
    if (kind == MATH_DATA) {
        if (!get(receiver, "__data", value)) return false;
        if (!truth(value)) {
            Value type, buffer;
            if (!get(context()->Global(), "Float32Array", type) || !dynamic(receiver, "underlyingData", {}, buffer) || !construct(type, {buffer}, type, value) || !set(receiver, "__data", value)) return false;
        }
        return get(receiver, "__data", result);
    }
    if (kind == MATH_FIELD_GET || kind == MATH_FIELD_SET) {
        Value offset, data;
        if (!capture(1, offset) || !dynamic(receiver, "_data", {}, data)) return false;
        return kind == MATH_FIELD_GET ? get(data, offset, result) : set(data, offset, arg(0));
    }
    if (kind == VEC2_SET_VALUE) {
        if (!initializeVec2(receiver, arg(0), arg(1))) return false;
        result = receiver;
        return true;
    }
    if (kind == BUILTIN_PIPELINE_INIT) {
        Value runtime, configs, material;
        if (!get(receiver, "_initialized", value)) return false;
        result = v8::Integer::New(isolate(), 0);
        if (truth(value)) return true;
        if (!capture(1, runtime) || !get(receiver, "_configs", configs) || !setupBuiltinPipeline(runtime, arg(0), configs) || !get(receiver, "_copyAndTonemapMaterial", material) || !set(material, "_uuid", key("builtin-pipeline-tone-mapping-material"))) return false;
        const auto info = v8::Object::New(isolate());
        if (!info->CreateDataProperty(context(), key("effectName"), key("pipeline/post-process/tone-mapping")).FromMaybe(false) || !get(receiver, "_copyAndTonemapMaterial", material) || !dynamic(material, "initialize", {info}, ignored) || !get(receiver, "_copyAndTonemapMaterial", material) || !get(material, "effectAsset", value)) return false;
        if (truth(value) && !set(receiver, "_initialized", v8::True(isolate()))) return false;
        if (!get(receiver, "_initialized", value)) return false;
        result = v8::Integer::New(isolate(), truth(value) ? 0 : 1);
        return true;
    }
    if (kind == BUILTIN_PIPELINE_SETUP) {
        Value runtime, events;
        if (!dynamic(receiver, "_initMaterials", {arg(1)}, value)) return false;
        if (truth(value)) return true;
        if (!capture(1, runtime) || !get(runtime, "events", events)) return false;
        return each(arg(0), [&](Value camera) {
            Value scene, window, configs, cameraConfigs, emitter;
            if (!get(camera, "scene", scene)) return false;
            if (!truth(scene)) return true;
            if (!get(camera, "window", window)) return false;
            if (!truth(window)) return true;
            if (!get(receiver, "_setupCameraConfigs", method) || !get(receiver, "_configs", configs) || !get(receiver, "_cameraConfigs", cameraConfigs) || !call(method, receiver, {arg(1), camera, configs, cameraConfigs}, ignored) || !get(receiver, "_pipelineEvent", emitter) || !get(emitter, "emit", method) || !get(events, "RENDER_CAMERA_BEGIN", value) || !call(method, emitter, {value, camera}, ignored) || !get(receiver, "_cameraConfigs", cameraConfigs) || !get(cameraConfigs, "enableFullPipeline", value)) return false;
            if (truth(value)) {
                Value passes;
                if (!get(receiver, "_buildForwardPipeline", method) || !get(camera, "scene", scene) || !get(receiver, "_passBuilders", passes) || !call(method, receiver, {arg(1), camera, scene, passes}, ignored)) return false;
            } else if (!dynamic(receiver, "_buildSimplePipeline", {arg(1), camera}, ignored))
                return false;
            return get(receiver, "_pipelineEvent", emitter) && get(emitter, "emit", method) && get(events, "RENDER_CAMERA_END", value) && call(method, emitter, {value, camera}, ignored);
        });
    }
    if (kind == FRAMEWORK_RESIZE) {
        Value state, force, windows;
        if (!get(arg(1), "windowResize", value)) return false;
        if (!truth(value)) return true;
        if (!capture(2, state) || !get(state, "force", force) || !get(state, "windows", windows)) return false;
        if (!each(arg(0), [&](Value camera) {
                Value window, resized, width, height, math, maximum, floor, dimension;
                if (!get(camera, "window", window) || !dynamic(window, "isRenderWindowResized", {}, resized)) return false;
                if (!truth(resized)) {
                    if (!get(force, "force", value)) return false;
                    if (!truth(value)) return true;
                }
                const auto size = [&](const char* name, Value& result) {
                    Value owner;
                    return get(context()->Global(), "Math", owner) && get(owner, "max", maximum) && get(context()->Global(), "Math", math) && get(math, "floor", floor) && get(camera, "window", window) && get(window, name, dimension) && call(floor, math, {dimension}, dimension) && call(maximum, owner, {dimension, v8::Integer::New(isolate(), 1)}, result);
                };
                if (!size("width", width) || !size("height", height) || !get(arg(1), "windowResize", method) || !get(camera, "window", window) || !call(method, arg(1), {arg(2), window, camera, width, height}, ignored) || !get(windows, "push", method) || !get(camera, "window", window)) return false;
                return call(method, windows, {window}, ignored);
            })) return false;
        return each(windows, [&](Value window) { return dynamic(window, "setRenderWindowResizeHandled", {}, ignored); }) && set(windows, "length", v8::Integer::New(isolate(), 0)) && set(force, "force", v8::False(isolate()));
    }
    if (kind == FRAMEWORK_FLOAT_SUPPORT) {
        Value setup, left, right, available;
        int32_t target, sampled, flags;
        if (!capture(1, setup) || !get(arg(0), "getFormatFeatures", method) || !get(setup, "format", value) || !call(method, arg(0), {value}, available) || !available->Int32Value(context()).To(&flags) || !get(setup, "target", left) || !left->Int32Value(context()).To(&target) || !get(setup, "sampled", right) || !right->Int32Value(context()).To(&sampled)) return false;
        const auto mask = target | sampled;
        result = v8::False(isolate());
        if ((flags & mask) != mask) return true;
        if (!get(arg(0), "gfxAPI", left) || !get(setup, "webgl", right)) return false;
        result = v8::Boolean::New(isolate(), !left->StrictEquals(right));
        return true;
    }
    if (kind == FRAMEWORK_DEFAULT_RESIZE) {
        Value setup, formats, color, depth, id, format, size, x, y, device;
        if (!capture(1, setup) || !get(setup, "format", formats) || !get(arg(0), "addRenderWindow", method) || !get(arg(1), "colorName", color) || !get(formats, "BGRA8", format) || !call(method, arg(0), {color, format, arg(2), arg(3), arg(1)}, ignored)) return false;
        if (!get(arg(0), "addDepthStencil", method) || !get(arg(1), "depthStencilName", depth) || !get(formats, "DEPTH_STENCIL", format) || !call(method, arg(0), {depth, format, arg(2), arg(3)}, ignored) || !get(arg(1), "renderWindowId", id) || !get(setup, "support", method) || !get(arg(0), "device", device) || !call(method, undefined(), {device}, value) || !get(formats, truth(value) ? "R32F" : "RGBA8", format)) return false;
        if (!get(arg(0), "pipelineSceneData", size) || !get(size, "shadows", size) || !get(size, "size", size) || !get(arg(0), "addRenderTarget", method)) return false;
        v8::Local<v8::String> name;
        if (!id->ToString(context()).ToLocal(&name) || !get(size, "x", x) || !get(size, "y", y) || !call(method, arg(0), {v8::String::Concat(isolate(), key("ShadowMap"), name), format, x, y}, ignored) || !get(arg(0), "addDepthStencil", method) || !id->ToString(context()).ToLocal(&name) || !get(formats, "DEPTH_STENCIL", format) || !get(size, "x", x) || !get(size, "y", y)) return false;
        return call(method, arg(0), {v8::String::Concat(isolate(), key("ShadowDepth"), name), format, x, y}, ignored);
    }
    if (kind == DIRECTOR_NATIVE_GET || kind == DIRECTOR_NATIVE_SET) {
        Value native, operation;
        if (!capture(1, native) || !capture(2, operation)) return false;
        const auto op = operation.As<v8::Int32>()->Value();
        if (kind == DIRECTOR_NATIVE_GET) {
            const char* methods[]{"getScene", "isPaused", "isStopped", "getTotalFrames", "_getSystems"};
            return dynamic(native, methods[op], {}, result);
        }
        if (op == 0 || op == 3) return dynamic(native, op == 0 ? "setScene" : "setTotalFrames", {arg(0)}, result);
        return dynamic(native, op == 1 ? (truth(arg(0)) ? "pause" : "resume") : (truth(arg(0)) ? "stopAnimation" : "startAnimation"), {}, ignored);
    }
    if (kind == DIRECTOR_REGISTER || kind == DIRECTOR_UNREGISTER) {
        Value native, runtime, controller, target = kind == DIRECTOR_REGISTER ? arg(1) : arg(0);
        if (!capture(1, native) || !capture(2, runtime)) return false;
        if (kind == DIRECTOR_REGISTER && (!set(target, "id", arg(0)) || !set(target, "priority", arg(2)) || !get(runtime, "ensure", method) || !call(method, undefined(), {target}, controller))) return false;
        return directorScope([&] {
            uint64_t identity;
            if (!get(native, kind == DIRECTOR_REGISTER ? "_registerSystem" : "_unregisterSystem", method) || !native_event_identity(target, identity)) return false;
            Arguments args{v8::Number::New(isolate(), static_cast<double>(identity))};
            if (kind == DIRECTOR_REGISTER) {
                args.insert(args.end(), {arg(0), arg(2), target});
                if (truth(controller)) args.push_back(controller);
            }
            return call(method, native, args, ignored);
        });
    }
    if (kind == DIRECTOR_CONTROL) {
        Value native, operation;
        if (!capture(1, native) || !capture(2, operation)) return false;
        const auto op = operation.As<v8::Int32>()->Value();
        const char* methods[]{"purgeDirector", "reset", "end"};
        const auto action = [&] { return dynamic(native, methods[op], {}, ignored); };
        return op == 2 ? action() : directorScope(action);
    }
    if (kind == DIRECTOR_PERSIST_ADD || kind == DIRECTOR_PERSIST_REMOVE || kind == DIRECTOR_PERSIST_VIEW) {
        Value native, runtime;
        if (!capture(1, native) || !capture(2, runtime)) return false;
        if (kind == DIRECTOR_PERSIST_VIEW) {
            Value object, method, nodes;
            if (!objectMethod("create", object, method) || !call(method, object, {v8::Null(isolate())}, nodes) || !dynamic(native, "getPersistRootNodes", {}, value)) return false;
            if (!each(value, [&](Value node) { Value uuid; return get(node, "uuid", uuid) && set(nodes, uuid, node); })) return false;
            result = nodes;
            return true;
        }
        if (kind == DIRECTOR_PERSIST_ADD) {
            bool node;
            if (!get(runtime, "legacy", value) || !get(value, "Node", value) || !value->IsObject() || !arg(0)->InstanceOf(context(), value.As<v8::Object>()).To(&node)) return false;
            if (!node) return get(runtime, "warn", method) && call(method, undefined(), {v8::Integer::New(isolate(), 3800)}, ignored);
        }
        return directorScope([&] {
            if (!dynamic(native, kind == DIRECTOR_PERSIST_ADD ? "addPersistRootNode" : "removePersistRootNode", {arg(0)}, value)) return false;
            return kind != DIRECTOR_PERSIST_ADD || !truth(value) || (get(runtime, "warn", method) && call(method, undefined(), {value}, ignored));
        });
    }
    if (kind == DIRECTOR_TICK) {
        Value owner, fallback, native;
        if (!capture(1, owner) || !capture(2, fallback) || !capture(3, native)) return false;
        if (!receiver->StrictEquals(owner)) return dynamic(fallback, "call", {receiver, arg(0)}, result);
        return directorScope([&] { return dynamic(native, "tick", {arg(0)}, ignored); });
    }
    if (kind == SYSTEM_EMPTY) return true;
    if (kind == SYSTEM_GET || kind == SYSTEM_SET) {
        if (!capture(1, name)) return false;
        return kind == SYSTEM_GET ? get(receiver, name, result) : set(receiver, name, arg(0));
    }
    if (kind == VIEW_MEMBER_GET) return capture(1, name) && get(receiver, name, value) && capture(2, name) && get(value, name, result);
    if (kind == SYSTEM_SORT) {
        Value a, b;
        int order;
        bool unordered;
        if (!get(arg(0), "_priority", a) || !get(arg(1), "_priority", b) || !compare_native_pointer_values(a, b, order, unordered)) return false;
        if (!unordered && order < 0) {
            result = v8::Integer::New(isolate(), 1);
            return true;
        }
        if (!get(arg(0), "_priority", a) || !get(arg(1), "priority", b) || !compare_native_pointer_values(a, b, order, unordered)) return false;
        result = v8::Integer::New(isolate(), !unordered && order > 0 ? -1 : 0);
        return true;
    }
    if (kind == SCHEDULER_ENABLE_TARGET) {
        if (!get(arg(0), "uuid", value)) return false;
        if (truth(value)) return true;
        if (!get(arg(0), "id", value)) return false;
        if (truth(value)) return true;
        return capture(1, value) && dynamic(value, "getNewId", {}, value) && set(arg(0), "id", value);
    }
    if (kind == SCHEDULER_NEXT_ID) {
        Value editor, original, prefix;
        if (!capture(1, editor) || !capture(2, original)) return false;
        if (truth(editor)) return original.As<v8::Function>()->Call(context(), receiver, static_cast<int>(arguments.size()), const_cast<Value*>(arguments.data())).ToLocal(&result);
        return get(receiver, "prefix", prefix) && get(receiver, "id", value) && increment_native_pointer_value(value, value) && set(receiver, "id", value) && dynamic(value, "toString", {}, value) && add_native_pointer_values(prefix, value, result);
    }
    if (kind == SCHEDULER_ASSERT) {
        if (truth(arg(0))) return true;
        if (!capture(1, method)) return false;
        return method.As<v8::Function>()->Call(context(), undefined(), static_cast<int>(arguments.size()), const_cast<Value*>(arguments.data())).ToLocal(&ignored);
    }
    if (kind == SCHEDULER_PUBLIC) {
        Value operation;
        if (!capture(1, operation)) return false;
        const auto op = operation.As<v8::Int32>()->Value();
        if (op == 10 || op == 11 || op == 12) return schedulerDispatch(receiver, op, op == 11 ? Arguments{} : Arguments{arg(0)}, op == 11 ? result : ignored);
        if (op == 6) return schedulerDispatch(receiver, 6, {arg(0)}, result);
        if (op == 15) return dynamic(receiver, "pauseAllTargetsWithMinPriority", {v8::Number::New(isolate(), 2147483648.0)}, result);
        if (op == 16) {
            if (!truth(arg(0))) return true;
            for (double i = 0;; ++i) {
                bool before;
                if (!get(arg(0), "length", value) || !materialIndexBefore(i, value, before)) return false;
                if (!before) return true;
                if (!get(receiver, "resumeTarget", method) || !get(arg(0), v8::Number::New(isolate(), i), value) || !call(method, receiver, {value}, ignored)) return false;
            }
        }
        Value target, callback, id, interval, repeat, delay, paused;
        uint64_t identity;
        if (op == 0) {
            callback = arg(0);
            target = arg(1);
            interval = arg(2);
            repeat = arg(3);
            delay = arg(4);
            paused = arg(5);
            if (!callback->IsObject() || !callback.As<v8::Object>()->IsCallable()) {
                if (!schedulerDiagnostic("warn", {v8::Integer::New(isolate(), 1514)})) return false;
                callback = arg(1);
                target = arg(0);
            }
            if (arguments.size() >= 3 && arguments.size() <= 5) {
                paused = v8::Boolean::New(isolate(), truth(repeat));
                delay = v8::Integer::New(isolate(), 0);
                Value api, legacy, macro;
                if (!get(js(schedulerRuntime), "api", api) || !get(api, "legacy", legacy) || !get(legacy, "macro", macro) || !get(macro, "REPEAT_FOREVER", repeat)) return false;
            }
            if (!booleanValue(target, value) || !schedulerDiagnostic("assert", {value, v8::Integer::New(isolate(), 1502)}) || !schedulerTargetKey(target, id)) return false;
            if (id->IsUndefined()) return true;
            if (!native_event_identity(callback, identity) || !booleanValue(paused, paused)) return false;
            if (repeat->IsNullOrUndefined()) repeat = v8::Integer::New(isolate(), 0);
            if (delay->IsNullOrUndefined()) delay = v8::Integer::New(isolate(), 0);
            if (!schedulerDispatch(receiver, 0, {id, target, v8::Number::New(isolate(), static_cast<double>(identity)), callback, interval, repeat, delay, paused}, value) || !get(value, "2", other)) return false;
            if (truth(other) && !schedulerDiagnostic("warn", {v8::Integer::New(isolate(), 1511)})) return false;
            if (!get(value, "0", other)) return false;
            return !truth(other) || (get(value, "1", other) && schedulerDiagnostic("log", {v8::Integer::New(isolate(), 1507), other, interval}));
        }
        if (op == 9) {
            callback = arg(0);
            target = arg(1);
            if (!booleanValue(callback, value) || !schedulerDiagnostic("assert", {value, v8::Integer::New(isolate(), 1508)}) || !booleanValue(target, value) || !schedulerDiagnostic("assert", {value, v8::Integer::New(isolate(), 1509)})) return false;
        } else
            target = op == 2 ? arg(1) : arg(0);
        if (op == 2) {
            if (!truth(target) || !truth(arg(0))) return true;
            callback = arg(0);
        }
        if ((op == 3 || op == 4) && !truth(target)) return true;
        if (op == 8 || op == 13 || op == 14) {
            if (!booleanValue(target, value) || !schedulerDiagnostic("assert", {value, v8::Integer::New(isolate(), op == 13 ? 1503 : op == 14 ? 1504
                                                                                                                                              : 1505)})) return false;
        }
        if (!schedulerTargetKey(target, id)) return false;
        if (id->IsUndefined()) {
            if (op == 8 || op == 9) result = v8::False(isolate());
            return true;
        }
        if (op == 1) {
            if (!booleanValue(arg(2), paused) || !schedulerDispatch(receiver, 1, {id, target, arg(1), paused}, value)) return false;
            return !truth(value) || schedulerDiagnostic("log", {v8::Integer::New(isolate(), 1506)});
        }
        if (op == 2 || op == 9) return native_event_identity(callback, identity) && schedulerDispatch(receiver, op, {id, v8::Number::New(isolate(), static_cast<double>(identity))}, op == 9 ? result : ignored);
        if (op == 13 || op == 14) return schedulerDispatch(receiver, 7, {id, v8::Boolean::New(isolate(), op == 13)}, ignored);
        return schedulerDispatch(receiver, op, {id}, op == 8 ? result : ignored);
    }
    if (kind == SCHEDULER_TRACK) {
        Value setup, operation, target, type, tracked, id, previous, native;
        if (!capture(1, setup) || !capture(2, operation)) return false;
        const bool update = operation->IsTrue();
        target = update || !arg(0)->IsObject() || !arg(0).As<v8::Object>()->IsCallable() ? arg(0) : arg(1);
        bool component;
        if (!get(setup, "type", type) || !type->IsObject() || !target->InstanceOf(context(), type.As<v8::Object>()).To(&component)) return false;
        if (component) {
            if (!get(setup, "nativeTimers", native)) return false;
            id = key("");
            if (truth(native)) {
                if (!get(target, "uuid", id)) return false;
                if (!truth(id)) id = key("");
                if (!assetGlobal("String", method) || !call(method, undefined(), {id}, id)) return false;
            }
            if (!get(setup, "tracked", tracked) || !dynamic(tracked, "get", {target}, previous)) return false;
            if (!previous->StrictEquals(id)) {
                if (!get(setup, "namespace", value) || !dynamic(value, "_trackComponentTimers", truth(native) ? Arguments{target, id} : Arguments{target}, ignored) || !dynamic(tracked, "set", {target, id}, ignored)) return false;
            }
        }
        if (!get(setup, update ? "scheduleUpdate" : "schedule", value)) return false;
        if (update) return dynamic(value, "call", {receiver, arg(0), arg(1), arg(2)}, result);
        const auto args = v8::Array::New(isolate(), static_cast<int>(arguments.size()));
        for (uint32_t i = 0; i < arguments.size(); ++i)
            if (!args->CreateDataProperty(context(), i, arguments[i]).FromMaybe(false)) return false;
        return dynamic(value, "apply", {receiver, args}, result);
    }
    if (kind == NODE_PUBLIC_DESTROY || kind == NODE_PUBLIC_IMMEDIATE) {
        if (!dynamic(receiver, "_destroyNode", {v8::Boolean::New(isolate(), kind == NODE_PUBLIC_IMMEDIATE)}, value)) return false;
        if (kind == NODE_PUBLIC_DESTROY) result = value;
        return true;
    }
    if (kind == NODE_DESTROY_CHILDREN) {
        Value children, child, length;
        if (!get(receiver, "_children", children) || !get(children, "length", length)) return false;
        for (double i = 0;; ++i) {
            bool before;
            if (!materialIndexBefore(i, length, before)) return false;
            if (!before) return true;
            if (!get(children, v8::Number::New(isolate(), i), child) || !dynamic(child, "destroy", {}, ignored)) return false;
        }
    }
    if (kind == SCHEDULER_CONSTRUCTOR_CALL) return fail("Class constructor Scheduler cannot be invoked without 'new'");
    if (kind == DIRECTOR_CONSTRUCTOR_CALL) return fail("Class constructor Director cannot be invoked without 'new'");
    if (kind == DIRECTOR_CONSTRUCT) {
        Value setup, parent, value, scheduler;
        if (!capture(1, setup) || !call(js(reflectPrototype), undefined(), {arg(0)}, parent) || !construct(parent, {}, arg(2), result)) return false;
        if (!directorComponentScheduler(setup, value) || !set(result, "_compScheduler", value) || !directorActivator(setup, value) || !set(result, "_nodeActivator", value)) return false;
        if (!set(result, "_invalid", v8::False(isolate())) || !set(result, "_paused", v8::False(isolate())) || !set(result, "_root", v8::Null(isolate())) || !set(result, "_loadingScene", key("")) || !set(result, "_scene", v8::Null(isolate())) || !set(result, "_totalFrames", v8::Integer::New(isolate(), 0))) return false;
        return get(setup, "scheduler", scheduler) && construct(scheduler, {}, scheduler, value) && set(result, "_scheduler", value) && set(result, "_systems", v8::Array::New(isolate())) && set(result, "_persistRootNodes", v8::Object::New(isolate()));
    }
    if (kind == BASE_CONSTRUCTOR_CALL) {
        if (!capture(1, value)) return false;
        v8::String::Utf8Value name(isolate(), value);
        return fail((std::string("Class constructor ") + *name + " cannot be invoked without 'new'").c_str());
    }
    if (kind == BASE_CONSTRUCT) {
        Value generator;
        if (!capture(1, generator) || !allocate(arg(2), result)) return false;
        if (!truth(generator)) return set(result, "_id", key("")) && set(result, "_priority", v8::Integer::New(isolate(), 0)) && set(result, "_executeInEditMode", v8::False(isolate()));
        Value category;
        category = undefined();
        if (arg(1).As<v8::Array>()->Length() != 0 && !get(arg(1), v8::Integer::New(isolate(), 0), category)) return false;
        return initializeID(result, category);
    }
    if (kind == ID_BOOTSTRAP) return allocate(arg(0), result) && initializeID(result, arg(1));
    if (kind == SCHEDULER_MAP) {
        Value object;
        if (!objectMethod("create", object, method) || !call(method, object, {v8::Null(isolate())}, result)) return false;
        return !truth(arg(0)) || (set(result, ".", v8::Integer::New(isolate(), 1)) && set(result, "/", v8::Integer::New(isolate(), 1)) && assetDelete(result, key(".")) && assetDelete(result, key("/")));
    }
    if (kind == SCHEDULER_CONSTRUCT) {
        Value setup, parent, expected, map;
        if (!capture(1, setup) || !get(setup, "parent", expected)) return false;
        const auto target = arg(0), newTarget = arg(2);
        if (!call(js(reflectPrototype), undefined(), {target}, parent)) return false;
        if (parent->StrictEquals(expected)) {
            if (!allocate(newTarget, result) || !set(result, "_id", key("")) || !set(result, "_priority", v8::Integer::New(isolate(), 0)) || !set(result, "_executeInEditMode", v8::False(isolate()))) return false;
        } else if (!construct(parent, {}, newTarget, result))
            return false;
        const char* const fields[]{"_timeScale", "_updatesNegList", "_updates0List", "_updatesPosList", "_hashForUpdates", "_hashForTimers", "_currentTarget", "_currentTargetSalvaged", "_updateHashLocked", "_arrayForTimers"};
        for (const auto* field : fields)
            if (!set(result, field, undefined())) return false;
        if (!set(result, "_timeScale", v8::Integer::New(isolate(), 1))) return false;
        for (const auto* field : {"_updatesNegList", "_updates0List", "_updatesPosList"})
            if (!set(result, field, v8::Array::New(isolate()))) return false;
        for (const auto* field : {"_hashForUpdates", "_hashForTimers"}) {
            if (!get(setup, "map", map) || !call(map, undefined(), {v8::True(isolate())}, value) || !set(result, field, value)) return false;
        }
        return set(result, "_currentTarget", v8::Null(isolate())) && set(result, "_currentTargetSalvaged", v8::False(isolate())) && set(result, "_updateHashLocked", v8::False(isolate())) && set(result, "_arrayForTimers", v8::Array::New(isolate()));
    }
    if (kind == DIRECTOR_SCHEDULER_GET) {
        result = js(directorScheduler);
        return true;
    }
    if (kind == DIRECTOR_SCHEDULER_VIEW) return get(receiver, "_scheduler", result);
    if (kind == SCHEDULER_ENSURE) {
        Value type, controllers, controller, space;
        bool instance;
        type = js(schedulerClass);
        if (!arg(0)->InstanceOf(context(), type.As<v8::Object>()).To(&instance)) return false;
        if (!instance) return true;
        if (!get(js(schedulerRuntime), "controllers", controllers) || !dynamic(controllers, "get", {arg(0)}, controller)) return false;
        if (!truth(controller)) {
            if (!get(js(schedulerRuntime), "namespace", space) || !get(space, "_Scheduler", type) || !construct(type, {}, type, controller) || !dynamic(controllers, "set", {arg(0), controller}, ignored)) return false;
        }
        result = controller;
        return true;
    }
    if (kind == DIRECTOR_SCHEDULER_SET) {
        if (!get(js(schedulerRuntime), "ensure", method) || !call(method, undefined(), {arg(0)}, value) || !dynamic(js(nativeDirector), "_setScheduler", {value}, ignored)) return false;
        root(arg(0), directorScheduler);
        return true;
    }
    if (kind == SCHEDULER_UNSCHEDULE_ALL) return dynamic(receiver, "unscheduleAllWithMinPriority", {v8::Number::New(isolate(), 2147483648.0)}, ignored);
    if (kind == SCHEDULER_UNSCHEDULE_PRIORITY) {
        return schedulerDispatch(receiver, 5, {arg(0)}, ignored);
    }
    if (kind == RICH_LISTEN_CHANGE) return dynamic(receiver, truth(arg(0)) ? "_addEventListeners" : "_removeEventListeners", {}, ignored);
    if (kind == RICH_LISTEN_ADD || kind == RICH_LISTEN_REMOVE) {
        auto* wrapper = receiver->IsObject() && !receiver->IsProxy() ? se::internal::getPrivate(isolate(), receiver) : nullptr;
        if (wrapper && wrapper->_getClass() == __jsb_cc_RichText_class) {
            auto* rich = static_cast<cc::RichText*>(wrapper->getPrivateData());
            if (rich) rich->setTouchListening(kind == RICH_LISTEN_ADD);
            return set(receiver, "_listening", v8::Boolean::New(isolate(), kind == RICH_LISTEN_ADD));
        }
        if (!get(receiver, "_listening", value)) return false;
        const bool enable = kind == RICH_LISTEN_ADD;
        if (truth(value) == enable) return true;
        Value node, method, callback;
        return get(receiver, "node", node) && get(node, enable ? "on" : "off", method) && get(receiver, "_onTouchEnded", callback) &&
               call(method, node, {key("touch-end"), callback, receiver}, ignored) && set(receiver, "_listening", v8::Boolean::New(isolate(), enable));
    }
    if (kind == RICH_PRE_DESTROY || kind == LABEL_PRE_DESTROY) {
        Value home, parent, original, failure;
        if (!capture(1, home)) return false;
        v8::TryCatch catcher(isolate());
        bool ok = call(js(reflectPrototype), undefined(), {home}, parent);
        if (ok) {
            Value values[]{parent, key("_onPreDestroy"), receiver};
            ok = js(reflectGet).As<v8::Function>()->Call(context(), undefined(), 3, values).ToLocal(&original) && call(original, receiver, {}, ignored);
        }
        if (!ok && catcher.HasCaught()) {
            failure = catcher.Exception();
            catcher.Reset();
        }
        const bool cleaned = kind == LABEL_PRE_DESTROY ? dynamic(receiver, "_releaseLetterTexture", {}, ignored) && releaseMaterials(receiver)
                                                       : dynamic(receiver, "_removeEventListeners", {}, ignored);
        if (!cleaned || !set(receiver, "_native", v8::Null(isolate()))) {
            if (catcher.HasCaught()) catcher.ReThrow();
            return false;
        }
        if (!ok) {
            if (!failure.IsEmpty()) isolate()->ThrowException(failure);
            if (catcher.HasCaught()) catcher.ReThrow();
            return false;
        }
        return true;
    }
    if (kind == RENDERER_PRE_DESTROY) {
        Value setup, type, parent, view, detach, release, invoker;
        if (!capture(1, setup) || !get(receiver, "_colorValue", view)) return false;
        if (truth(view) && (!get(setup, "detach", detach) || !call(detach, undefined(), {view}, ignored))) return false;
        if (!get(setup, "parent", parent) || !get(parent, "prototype", parent) || !get(parent, "_onPreDestroy", method) || !get(method, "call", invoker) || !invokeCall(method, invoker, receiver, {}, ignored) || !get(receiver, "constructor", type) || !get(setup, "type", parent)) return false;
        return !type->StrictEquals(parent) || (get(setup, "release", release) && call(release, undefined(), {receiver}, ignored) && set(receiver, "_native", v8::Null(isolate())));
    }
    if (kind == SPRITE_PRE_DESTROY) {
        Value setup, home, parent, original, invoker, release, enabled, failure;
        if (!capture(1, setup) || !get(setup, "home", home)) return false;
        v8::TryCatch catcher(isolate());
        bool ok = call(js(reflectPrototype), undefined(), {home}, parent);
        if (ok) {
            Value args[]{parent, key("_onPreDestroy"), receiver};
            ok = js(reflectGet).As<v8::Function>()->Call(context(), undefined(), 3, args).ToLocal(&original) && call(original, receiver, {}, ignored);
        }
        if (ok) {
            ok = get(setup, "nativeDestruction", enabled);
            if (ok && truth(enabled)) ok = get(setup, "release", release) && call(release, undefined(), {receiver}, ignored);
        }
        if (!ok && catcher.HasCaught()) {
            failure = catcher.Exception();
            catcher.Reset();
        }
        if (!dynamic(receiver, "_releaseFillCenterView", {}, ignored)) {
            if (catcher.HasCaught()) catcher.ReThrow();
            return false;
        }
        if (!ok) {
            if (!failure.IsEmpty()) isolate()->ThrowException(failure);
            if (catcher.HasCaught()) catcher.ReThrow();
            return false;
        }
        return true;
    }
    if (kind == RELEASE_SCENE_COMPAT) {
        Value original, invoker, release, settings, object, keys, assets;
        if (!capture(1, original) || !get(original, "call", invoker) || !get(js(assetManagement), "release", release) || !invokeCall(original, invoker, release, {arg(0), arg(1), arg(2)}, ignored) || !get(js(assetManagement), "loader", value) || !get(value, "_autoReleaseSetting", settings) || !objectMethod("keys", object, method) || !call(method, object, {settings}, keys) || !get(js(assetManagement), "assets", assets)) return false;
        for (double i = 0;; ++i) {
            Value length, property, value, asset;
            bool before;
            if (!get(keys, "length", length) || !materialIndexBefore(i, length, before)) return false;
            if (!before) return true;
            if (!get(keys, v8::Number::New(isolate(), i), property) || !get(settings, property, value)) return false;
            if (value->IsTrue() && (!dynamic(assets, "get", {property}, asset) || (truth(asset) && !dynamic(release, "tryRelease", {asset}, ignored)))) return false;
        }
    }
    if (kind == RELEASE_ALL_ITEM) return get(js(assetManagement), "release", value) && dynamic(value, "tryRelease", {arg(0), v8::True(isolate())}, ignored);
    if (kind == RELEASE_ALL) {
        Value assets, callback;
        return get(js(assetManagement), "assets", assets) && get(assets, "forEach", method) && make(RELEASE_ALL_ITEM, "", 1, {}, callback) && call(method, assets, {callback}, ignored);
    }
    if (kind == RELEASE_PERSIST_ADD || kind == RELEASE_PERSIST_REMOVE) {
        Value dependencies, cache, uuid;
        const bool add = kind == RELEASE_PERSIST_ADD;
        if (add) {
            dependencies = v8::Array::New(isolate());
            if (!visitPersistNode(arg(0), dependencies)) return false;
        } else {
            if (!get(receiver, "_persistNodeDeps", cache) || !get(cache, "has", method) || !get(arg(0), "uuid", uuid) || !call(method, cache, {uuid}, value)) return false;
            if (!truth(value)) return true;
            if (!get(receiver, "_persistNodeDeps", cache) || !get(cache, "get", method) || !get(arg(0), "uuid", uuid) || !call(method, cache, {uuid}, dependencies)) return false;
        }
        if (!updatePersistRefs(dependencies, add) || !get(receiver, "_persistNodeDeps", cache) || !get(cache, add ? "add" : "remove", method) || !get(arg(0), "uuid", uuid)) return false;
        return call(method, cache, add ? Arguments{uuid, dependencies} : Arguments{uuid}, ignored);
    }
    if (kind == RELEASE_SCENE) {
        Value depends, assets, cache, dependencies, sceneDeps, uuid, previous;
        if (!get(js(assetManagement), "depends", depends) || !get(js(assetManagement), "assets", assets)) return false;
        if (truth(arg(0))) {
            if (!get(depends, "getDeps", method) || !get(arg(0), "uuid", uuid) || !call(method, depends, {uuid}, dependencies) || !updatePersistRefs(dependencies, false, arg(0))) return false;
            if (!get(depends, "_depends", cache) || !get(cache, "get", method) || !get(arg(0), "uuid", uuid) || !call(method, cache, {uuid}, dependencies)) return false;
            if (truth(dependencies)) {
                if (!get(dependencies, "persistDeps", value)) return false;
                if (truth(value) && (!get(dependencies, "persistDeps", value) || !updatePersistRefs(value, false, arg(0)))) return false;
            }
            if (!get(arg(0), "uuid", previous) || !get(arg(1), "uuid", uuid)) return false;
            if (!previous->StrictEquals(uuid) && (!get(depends, "remove", method) || !get(arg(0), "uuid", uuid) || !call(method, depends, {uuid}, ignored))) return false;
        }
        if (!get(depends, "_depends", cache) || !get(cache, "get", method) || !get(arg(1), "uuid", uuid) || !call(method, cache, {uuid}, sceneDeps)) return false;
        if (truth(sceneDeps) && !set(sceneDeps, "persistDeps", v8::Array::New(isolate()))) return false;
        return forIn(arg(2), [&](Value property) {
            Value node, deps, value, method, ignored;
            if (!get(arg(2), property, node) || !get(receiver, "_persistNodeDeps", cache) || !get(cache, "get", method) || !get(node, "uuid", uuid) || !call(method, cache, {uuid}, deps) || !get(deps, "length", value)) return false;
            if (!truth(value)) return true;
            if (sceneDeps->IsNullOrUndefined()) {
                if (!get(depends, "_depends", cache) || !get(cache, "add", method) || !get(arg(1), "uuid", uuid)) return false;
                const auto record = v8::Object::New(isolate());
                if (!record->CreateDataProperty(context(), key("deps"), v8::Array::New(isolate())).FromMaybe(false) || !record->CreateDataProperty(context(), key("persistDeps"), v8::Array::New(isolate())).FromMaybe(false) || !call(method, cache, {uuid, record}, sceneDeps)) return false;
            }
            if (!each(deps, [&](Value dependency) {
                    Value asset;
                    return dynamic(assets, "get", {dependency}, asset) && (!truth(asset) || dynamic(asset, "addRef", {}, ignored));
                })) return false;
            Value persist;
            Arguments arguments;
            return get(sceneDeps, "persistDeps", persist) && get(persist, "push", method) && each(deps, [&](Value value) { arguments.push_back(value); return true; }) && call(method, persist, arguments, ignored);
        });
    }
    if (kind == RELEASE_MANAGER_GET) return get(receiver, "_releaseManager", result);
    if (kind == BUNDLE_CONFIG) return get(receiver, "_config", result);
    if (kind == BUNDLE_NAME) return get(receiver, "_config", value) && get(value, "name", result);
    if (kind == BUNDLE_INFO) return get(receiver, "_config", value) && dynamic(value, "getAssetInfo", {arg(0)}, result);
    if (kind == CONFIG_INFO) {
        if (!get(receiver, "assetInfos", value) || !dynamic(value, "get", {arg(0)}, result)) return false;
        if (!truth(result)) result = v8::Null(isolate());
        return true;
    }
    if (kind == URL_BUNDLE_MATCH) {
        if (!capture(1, value) || !dynamic(arg(0), "getAssetInfo", {value}, other)) return false;
        result = v8::Boolean::New(isolate(), truth(other));
        return true;
    }
    if (kind == URL_WITH_UUID) {
        Value options = arg(1), object, bundles, bundle;
        if (!truth(options) && (!objectMethod("create", object, method) || !call(method, object, {v8::Null(isolate())}, options))) return false;
        if (!get(options, "isNative", value) || !set(options, "__isNative__", value) || !get(options, "nativeExt", value)) return false;
        if (truth(value) && (!get(options, "nativeExt", value) || !set(options, "ext", value))) return false;
        if (!get(js(assetManagement), "bundles", bundles) || !get(bundles, "find", method) || !make(URL_BUNDLE_MATCH, "", 1, {arg(0)}, value) || !call(method, bundles, {value}, bundle)) return false;
        if (truth(bundle) && (!get(bundle, "name", value) || !set(options, "bundle", value))) return false;
        return get(js(assetManagement), "transform", method) && call(method, undefined(), {arg(0), options}, result);
    }
    if (kind == ASSET_VALID) {
        const bool object = arg(0)->IsNull() || (arg(0)->IsObject() && !arg(0).As<v8::Object>()->IsCallable());
        bool valid = !arg(0)->IsUndefined();
        if (object) {
            valid = false;
            if (!arg(0)->IsNull()) {
                int32_t flags;
                if (!get(arg(0), "_objFlags", value) || !value->Int32Value(context()).To(&flags)) return false;
                valid = !(flags & (truth(arg(1)) ? 5 : 1));
            }
        }
        result = v8::Boolean::New(isolate(), valid);
        return true;
    }
    if (kind == ASSET_CACHE_COUNT) return get(receiver, "_count", result);
    if (kind == ASSET_CACHE_ADD || kind == ASSET_CACHE_REMOVE) {
        bool present;
        Value map;
        result = arg(1);
        if (kind == ASSET_CACHE_REMOVE && (!get(receiver, "_map", map) || !get(map, arg(0), result))) return false;
        if (!get(receiver, "_map", map) || !assetHas(map, arg(0), present)) return false;
        if (kind == ASSET_CACHE_ADD) {
            if (!present && (!get(receiver, "_count", value) || !increment_native_pointer_value(value, other) || !set(receiver, "_count", other))) return false;
            return get(receiver, "_map", map) && set(map, arg(0), arg(1));
        }
        return !present || (get(receiver, "_map", map) && assetDelete(map, arg(0)) && get(receiver, "_count", value) && decrement_native_pointer_value(value, other) && set(receiver, "_count", other));
    }
    if (kind == ASSET_CACHE_CLEAR) {
        if (!get(receiver, "_count", value)) return false;
        return value->StrictEquals(v8::Integer::New(isolate(), 0)) || (assetMap(value) && set(receiver, "_map", value) && set(receiver, "_count", v8::Integer::New(isolate(), 0)));
    }
    if (kind == ASSET_CACHE_FOREACH || kind == ASSET_CACHE_FIND) {
        Value map;
        bool found = false;
        if (!get(receiver, "_map", map)) return false;
        result = kind == ASSET_CACHE_FIND ? Value(v8::Null(isolate())) : undefined();
        const bool ok = forIn(map, [&](Value key) {
            Value current, value, selected;
            if (!get(receiver, "_map", current) || !get(current, key, value) || !call(arg(0), undefined(), {value, key}, selected)) return false;
            if (kind != ASSET_CACHE_FIND || !truth(selected)) return true;
            if (!get(receiver, "_map", current) || !get(current, key, result)) return false;
            found = true;
            return false;
        });
        return found || ok;
    }
    if (kind == DEPENDENCY_REMOVE) return get(receiver, "_depends", value) && dynamic(value, "remove", {arg(0)}, ignored);
    if (kind == RELEASE_IGNORED_ADD) return get(receiver, "_dontDestroyAssets", value) && get(value, "push", method) && get(arg(0), "_uuid", other) && call(method, value, {other}, ignored);
    if (kind == RELEASE_INIT) return get(receiver, "_persistNodeDeps", value) && dynamic(value, "clear", {}, ignored) && get(receiver, "_toDelete", value) && dynamic(value, "clear", {}, ignored);
    if (kind == RELEASE_TRY) {
        Value type;
        bool matches;
        if (!get(js(assetManagement), "asset", type) || !type->IsObject() || !arg(0)->InstanceOf(context(), type.As<v8::Object>()).To(&matches)) return false;
        if (!matches) return true;
        const auto force = arg(1)->IsUndefined() ? Value(v8::False(isolate())) : arg(1);
        if (truth(force)) return dynamic(receiver, "_free", {arg(0), force}, ignored);
        if (!get(receiver, "_toDelete", value) || !get(value, "add", method) || !get(arg(0), "_uuid", other) || !call(method, value, {other, arg(0)}, ignored) || !get(js(assetManagement), "test", value)) return false;
        if (truth(value)) return true;
        if (!get(receiver, "_eventListener", value)) return false;
        if (truth(value)) return true;
        Value misc, callback, bind;
        return set(receiver, "_eventListener", v8::True(isolate())) && get(js(assetManagement), "misc", misc) && get(misc, "callInNextTick", method) && get(receiver, "_freeAssets", callback) && get(callback, "bind", bind) && call(bind, callback, {receiver}, callback) && call(method, misc, {callback}, ignored);
    }
    if (kind == RELEASE_PENDING_ITEM) return capture(1, value) && dynamic(value, "_free", {arg(0)}, ignored);
    if (kind == RELEASE_PENDING) {
        Value pending, callback;
        return set(receiver, "_eventListener", v8::False(isolate())) && get(receiver, "_toDelete", pending) && get(pending, "forEach", method) && make(RELEASE_PENDING_ITEM, "", 1, {receiver}, callback) && call(method, pending, {callback}, ignored) && get(receiver, "_toDelete", pending) && dynamic(pending, "clear", {}, ignored);
    }
    if (kind == RELEASE_FREE) {
        Value uuid, pending, assets, depends, length, asset = arg(0);
        const auto force = arg(1)->IsUndefined() ? Value(v8::False(isolate())) : arg(1);
        if (!get(asset, "_uuid", uuid) || !get(receiver, "_toDelete", pending) || !dynamic(pending, "remove", {uuid}, ignored) || !get(js(assetManagement), "valid", method) || !call(method, undefined(), {asset, v8::True(isolate())}, value)) return false;
        if (!truth(value)) return true;
        if (!get(receiver, "_dontDestroyAssets", value) || !dynamic(value, "indexOf", {uuid}, value)) return false;
        if (!value->StrictEquals(v8::Integer::New(isolate(), -1))) return true;
        if (!truth(force)) {
            int order;
            bool unordered;
            if (!get(asset, "refCount", value) || !compare_native_pointer_values(value, v8::Integer::New(isolate(), 0), order, unordered)) return false;
            if (!unordered && order > 0) {
                if (!circularAssetRefs(asset, value) || !compare_native_pointer_values(value, v8::Integer::New(isolate(), 0), order, unordered)) return false;
                if (!unordered && order > 0) return true;
            }
        }
        if (!get(js(assetManagement), "assets", assets) || !dynamic(assets, "remove", {uuid}, ignored) || !get(js(assetManagement), "depends", depends) || !dynamic(depends, "getDeps", {uuid}, value) || !get(value, "length", length)) return false;
        const auto dependencies = value;
        for (double i = 0;; ++i) {
            bool before;
            Value dependency;
            if (!materialIndexBefore(i, length, before)) return false;
            if (!before) break;
            if (!get(assets, "get", method) || !get(dependencies, v8::Number::New(isolate(), i), value) || !call(method, assets, {value}, dependency)) return false;
            if (truth(dependency) && (!dynamic(dependency, "decRef", {v8::False(isolate())}, ignored) || !dynamic(receiver, "_free", {dependency, v8::False(isolate())}, ignored))) return false;
        }
        return dynamic(asset, "destroy", {}, ignored) && dynamic(depends, "remove", {uuid}, ignored);
    }
    if (kind == RELEASE_NEXT_TICK) {
        if (!truth(arg(0))) return true;
        const auto values = v8::Array::New(isolate(), arguments.size() > 1 ? static_cast<int>(arguments.size() - 1) : 0);
        for (uint32_t i = 1; i < arguments.size(); ++i) values->CreateDataProperty(context(), i - 1, arguments[i]).Check();
        return make(RELEASE_NEXT_TICK_CALLBACK, "", 0, {arg(0), values}, value) && get(js(assetManagement), "timer", method) && call(method, undefined(), {value, v8::Integer::New(isolate(), 0)}, ignored);
    }
    if (kind == RELEASE_NEXT_TICK_CALLBACK) {
        Value callback, values;
        Arguments args;
        return capture(1, callback) && capture(2, values) && each(values, [&](Value value) { args.push_back(value); return true; }) && call(callback, undefined(), args, ignored);
    }
    if (kind == RELEASE_TIMER) {
        Value performance, start, raf, window, option, callback;
        if (!assetGlobal("performance", performance) || !dynamic(performance, "now", {}, start) || !assetGlobal("requestAnimationFrame", raf)) return false;
        if (!truth(raf)) {
            if (!assetGlobal("window", window)) return false;
            for (const char* name : {"requestAnimationFrame", "webkitRequestAnimationFrame", "mozRequestAnimationFrame", "oRequestAnimationFrame", "msRequestAnimationFrame"}) {
                if (!get(window, name, raf)) return false;
                if (truth(raf)) break;
            }
        }
        if (!get(js(assetManagement), "editor", option)) return false;
        bool timer = truth(option);
        if (!timer) {
            if (!get(js(assetManagement), "nodejs", option)) return false;
            timer = truth(option);
        }
        timer = timer || raf->IsUndefined();
        if (!timer) {
            if (!get(js(assetManagement), "xr", option)) return false;
            if (truth(option)) {
                if (!assetGlobal("globalThis", value) || !get(value, "__globalXR", value)) return false;
                if (!value->IsNullOrUndefined() && !get(value, "isWebXR", value)) return false;
                timer = truth(value);
            }
        }
        const auto values = v8::Array::New(isolate(), arguments.size() > 2 ? static_cast<int>(arguments.size() - 2) : 0);
        for (uint32_t i = 2; i < arguments.size(); ++i) values->CreateDataProperty(context(), i - 2, arguments[i]).Check();
        if (timer) {
            Arguments args{arg(0), arg(1)};
            return assetGlobal("setTimeout", method) && each(values, [&](Value value) { args.push_back(value); return true; }) && call(method, undefined(), args, result);
        }
        const auto state = v8::Object::New(isolate());
        if (!make(RELEASE_RAF_CALLBACK, "handleRAF", 0, {state, raf, start, arg(1), arg(0), values}, callback) || !state->CreateDataProperty(context(), key("callback"), callback).FromMaybe(false)) return false;
        return call(raf, undefined(), {callback}, result);
    }
    if (kind == RELEASE_RAF_CALLBACK) {
        Value state, raf, start, delay, callback, values, performance, now, elapsed;
        if (!capture(1, state) || !capture(2, raf) || !capture(3, start) || !capture(4, delay) || !capture(5, callback) || !capture(6, values) || !assetGlobal("performance", performance) || !dynamic(performance, "now", {}, now) || !subtract_native_pointer_values(now, start, elapsed)) return false;
        int order;
        bool unordered;
        if (!compare_native_pointer_values(elapsed, delay, order, unordered)) return false;
        if (!unordered && order < 0) return get(state, "callback", value) && call(raf, undefined(), {value}, ignored);
        Arguments args;
        return each(values, [&](Value value) { args.push_back(value); return true; }) && call(callback, undefined(), args, ignored);
    }
    if (kind == FRAME_PRE_DESTROY || kind == ATLAS_PRE_DESTROY) {
        Value setup, invoker;
        if (!capture(1, setup)) return false;
        if (kind == FRAME_PRE_DESTROY) {
            if (!dynamic(receiver, "clearTextureReferences", {}, ignored) || !get(receiver, "_mesh", value)) return false;
            if (!value->IsNullOrUndefined() && !dynamic(value, "destroy", {}, ignored)) return false;
            if (!set(receiver, "_mesh", v8::Null(isolate()))) return false;
        } else if (!get(setup, "clear", method) || !get(method, "call", invoker) || !invokeCall(method, invoker, receiver, {}, ignored) || !set(receiver, "_spriteFrames", undefined()))
            return false;
        if (!get(setup, "before", method)) return false;
        return method->IsNullOrUndefined() || (get(method, "call", invoker) && invokeCall(method, invoker, receiver, {}, ignored));
    }
    if (kind == BITMAP_CLEAR) {
        Value invoker;
        if (!capture(1, method) || !get(method, "apply", invoker)) return false;
        if (invoker->StrictEquals(js(applyBuiltin))) {
            if (!call(method, receiver, arguments, result)) return false;
        } else {
            const auto args = v8::Array::New(isolate(), static_cast<int>(arguments.size()));
            for (uint32_t i = 0; i < arguments.size(); ++i) args->CreateDataProperty(context(), i, arguments[i]).Check();
            if (!call(invoker, method, {receiver, args}, result)) return false;
        }
        return set(receiver, "_atlasView", undefined()) && set(receiver, "_configRevision", undefined()) && set(receiver, "_configView", undefined());
    }
    if (kind == OBJECT_DESTROY_IMMEDIATE) {
        Value setup;
        int32_t flags;
        if (!capture(1, setup) || !get(receiver, "_objFlags", value) || !value->Int32Value(context()).To(&flags)) return false;
        if (flags & 1) return get(setup, "error", method) && call(method, undefined(), {v8::Integer::New(isolate(), 5000)}, ignored);
        if (!get(receiver, "_onPreDestroy", method)) return false;
        if (!method->IsNullOrUndefined() && !call(method, receiver, {}, ignored)) return false;
        if (!get(setup, "editor", value)) return false;
        if (!truth(value)) {
            if (!get(receiver, "destruct", value)) return false;
            if (truth(value) && !dynamic(receiver, "destruct", {}, ignored)) return false;
            if (!dynamic(receiver, "_destruct", {}, ignored)) return false;
        }
        return get(receiver, "_objFlags", value) && value->Int32Value(context()).To(&flags) && set(receiver, "_objFlags", v8::Integer::New(isolate(), flags | 1));
    }
    if (kind == ASSET_ROOT_BATCHER) {
        if (!get(receiver, "_getNativeBatcher2D", value)) return false;
        if (value->IsObject() && value.As<v8::Object>()->IsCallable()) return dynamic(receiver, "_getNativeBatcher2D", {}, result);
        return get(receiver, "_batcher", result);
    }
    if (kind == ROOT_CTOR || kind == ROOT_INIT) return rootInitializationCall(kind, data, receiver, arguments);
    if (kind == ROOT_PIPELINE_ON || kind == ROOT_PIPELINE_ONCE) {
        Arguments values{arg(0), arg(1), arg(2)};
        if (kind == ROOT_PIPELINE_ON) values.push_back(arg(3));
        return dynamic(receiver, kind == ROOT_PIPELINE_ON ? "eventTargetOn" : "eventTargetOnce", values, result);
    }
    if (kind == SETTINGS_QUERY) {
        for (const auto* field : {"_override", "_settings"}) {
            Value map, category;
            bool present;
            if (!get(receiver, field, map) || !assetHas(map, arg(0), present)) return false;
            if (!present) continue;
            if (!get(receiver, field, map) || !get(map, arg(0), category)) return false;
            if (!truth(category)) continue;
            if (!assetHas(category, arg(1), present)) return false;
            if (present) return get(category, arg(1), result);
        }
        result = v8::Null(isolate());
        return true;
    }
    if (kind == WIDGET_BOOTSTRAP) return capture(1, value) && dynamic(value, "init", {}, ignored);
    if (kind == WIDGET_PUBLIC_GET || kind == WIDGET_PUBLIC_SET || kind == WIDGET_PUBLIC_CALL) {
        Value native, method;
        if (!capture(1, name) || !get(receiver, "_native", native) || !get(native, name, method)) return false;
        Arguments values;
        if (kind == WIDGET_PUBLIC_SET) {
            Value index;
            if (!capture(2, index)) return false;
            if (index.As<v8::Int32>()->Value() >= 0) values.push_back(index);
            values.push_back(arg(0));
        }
        return call(method, native, values, kind == WIDGET_PUBLIC_GET ? result : ignored);
    }
    if (kind == DYNAMIC_ATLAS_INIT) return capture(1, value) && get(value, "CLEANUP_IMAGE_CACHE", value) && set(receiver, "enabled", v8::Boolean::New(isolate(), !truth(value)));
    if (kind == CONSTANT_GET) return capture(1, result);
    if (kind == ROOT_SET_PIPELINE) {
        Value runtime, setup, legacy, pipeline;
        if (!capture(1, runtime) || !get(runtime, "pipelineSetup", setup) || !get(runtime, "legacy", legacy)) return false;
        if (truth(arg(0))) {
            if (!get(legacy, "rendering", value) || !dynamic(value, "createCustomPipeline", {}, ignored) || !get(setup, "native", method) || !dynamic(method, "call", {receiver, v8::Null(isolate())}, result) || !get(setup, "macro", value) || !get(value, "CUSTOM_PIPELINE_NAME", value)) return false;
            v8::Local<v8::String> name;
            if (!value->ToString(context()).ToLocal(&name) || !get(setup, "debug", method) || !call(method, undefined(), {v8::String::Concat(isolate(), key("Using custom pipeline: "), name)}, ignored)) return false;
        } else {
            if (!get(legacy, "legacy_rendering", value)) return false;
            if (truth(value)) {
                if (!get(legacy, "legacy_rendering", value) || !dynamic(value, "createDefaultPipeline", {}, pipeline) || !dynamic(pipeline, "init", {}, ignored) || !get(setup, "native", method) || !dynamic(method, "call", {receiver, pipeline}, result)) return false;
            } else if (!get(setup, "log", method) || !call(method, undefined(), {key("No render pipeline: legacy-pipeline is not available")}, ignored))
                return false;
        }
        return dynamic(receiver, "_createBatcher2D", {}, ignored);
    }
    if (kind == ROOT_CREATE_BATCHER) {
        Value runtime, legacy, type, batcher, add;
        if (!get(receiver, "_getNativeBatcher2D", value)) return false;
        if (value->IsObject() && value.As<v8::Object>()->IsCallable()) return dynamic(receiver, "_getNativeBatcher2D", {}, value) && set(receiver, "_batcher", value);
        if (!get(receiver, "_batcher", value)) return false;
        if (truth(value)) return true;
        if (!capture(1, runtime) || !get(runtime, "legacy", legacy) || !get(legacy, "internal", value) || !get(value, "Batcher2D", value)) return false;
        if (!truth(value)) return true;
        if (!get(legacy, "internal", value) || !get(value, "Batcher2D", type) || !construct(type, {receiver}, type, batcher) || !set(receiver, "_batcher", batcher) || !dynamic(batcher, "initialize", {}, value)) return false;
        if (!truth(value)) return set(receiver, "_batcher", v8::Null(isolate())) && dynamic(receiver, "destroy", {}, ignored);
        if (!dynamic(receiver, "getBatcher2D", {}, value) || !set(batcher, "_nativeObj", value) || !get(batcher, "addScreen", add)) return false;
        // Instance adapters must not enter the global fast-call cache: their
        // original methods can capture the batcher and form collectible cycles.
        if (!make(ROOT_BATCH_ADD, "", 1, {add}, value, true, true, false) || !set(batcher, "addScreen", value) || !make(ROOT_BATCH_SORT, "", 0, {}, value, true, true, false) || !set(batcher, "sortScreens", value)) return false;
        return true;
    }
    if (kind == ROOT_BATCH_ADD) {
        if (!get(receiver, "_screens", value) || !dynamic(value, "includes", {arg(0)}, value)) return false;
        return truth(value) || (capture(1, method) && dynamic(method, "call", {receiver, arg(0)}, ignored));
    }
    if (kind == ROOT_BATCH_SORT) {
        Value screens;
        if (!get(receiver, "_screens", screens) || !get(screens, "sort", method) || !get(receiver, "_screenSort", value) || !call(method, screens, {value}, ignored)) return false;
        return get(receiver, "_nativeObj", value) && dynamic(value, "sortRootNodes", {}, ignored);
    }
    if (kind == PIPELINE_CREATE) {
        Value state;
        return capture(1, value) && get(value, "Factory", value) && dynamic(value, "createPipeline", {}, result) && capture(2, state) && set(state, "pipeline", result);
    }
    if (kind == PIPELINE_SET_BUILDER || kind == PIPELINE_GET_BUILDER) {
        Value setup, builders;
        if (!capture(1, setup) || !get(setup, "builders", builders)) return false;
        if (kind == PIPELINE_SET_BUILDER) return dynamic(builders, "set", {arg(0), arg(1)}, ignored) && (!arg(0)->StrictEquals(key("Builtin")) || installBuiltinPipeline(arg(1))) && get(setup, "resize", method) && call(method, undefined(), {}, ignored);
        if (!dynamic(builders, "get", {arg(0)}, result)) return false;
        return truth(result) || dynamic(builders, "get", {key("Forward")}, result);
    }
    if (kind == PIPELINE_COMPLETE) {
        if (arg(0)->IsNumber()) return dynamic(arg(0), "toString", {}, result);
        result = arg(0)->IsString() ? arg(0) : Value(key("default"));
        return true;
    }
    if (kind == PIPELINE_INIT) {
        Value setup, state, ns, factory, data = arg(1), header, type, decompressed;
        if (!capture(1, setup) || !capture(2, state)) return false;
        bool hasLayout = false;
        bool compressed = false;
        if (truth(data)) {
            int order;
            bool unordered;
            if (!get(data, "byteLength", value) || !compare_native_pointer_values(value, v8::Integer::New(isolate(), 8), order, unordered)) return false;
            hasLayout = !unordered && order >= 0;
        }
        if (hasLayout) {
            if (!get(context()->Global(), "DataView", type) || !construct(type, {data, v8::Integer::New(isolate(), 0), v8::Integer::New(isolate(), 8)}, type, header) || !dynamic(header, "getUint32", {v8::Integer::New(isolate(), 0)}, value)) return false;
            if (value->StrictEquals(v8::Integer::NewFromUnsigned(isolate(), 0xFFFFFFFF))) {
                compressed = true;
                Value inflater;
                bool decoded;
                if (!get(setup, "zlib", value) || !get(value, "Inflate", inflater) || !get(context()->Global(), "Uint8Array", type) || !construct(type, {data, v8::Integer::New(isolate(), 8)}, type, value) || !decodeLayout(inflater, value, decompressed, decoded)) return false;
                if (!decoded && (!construct(inflater, {value}, inflater, value) || !dynamic(value, "decompress", {}, decompressed))) return false;
            }
        }
        // Resolve the callee before evaluating the empty ArrayBuffer argument.
        // A failed factory call leaves the previous rendering module authoritative.
        if (!get(setup, "namespace", ns) || !get(ns, "Factory", factory) || !get(factory, "init", method)) return false;
        if (compressed && !get(decompressed, "buffer", data)) return false;
        if (!hasLayout && (!get(context()->Global(), "ArrayBuffer", type) || !construct(type, {v8::Integer::New(isolate(), 0)}, type, data))) return false;
        return call(method, factory, {arg(0), data}, value) && set(state, "module", value);
    }
    if (kind == PIPELINE_DESTROY) {
        Value setup, state, factory;
        if (!capture(1, setup) || !capture(2, state) || !get(setup, "namespace", value) || !get(value, "Factory", factory) || !get(factory, "destroy", method) || !get(state, "module", value)) return false;
        return call(method, factory, {value}, ignored);
    }
    if (kind == PIPELINE_PASS || kind == PIPELINE_SUBPASS || kind == PIPELINE_PHASE) {
        Value state, module;
        const char* name = kind == PIPELINE_PASS ? "getPassID" : kind == PIPELINE_SUBPASS ? "getSubpassID"
                                                                                          : "getPhaseID";
        if (!capture(2, state) || !get(state, "module", module) || !get(module, name, method)) return false;
        if (kind == PIPELINE_PASS) return call(method, module, {arg(0)->IsUndefined() ? Value(key("default")) : arg(0)}, result);
        value = arg(1);
        if (kind == PIPELINE_PHASE) {
            if (value->IsUndefined())
                value = key("default");
            else if (value->IsNumber() && !dynamic(value, "toString", {}, value))
                return false;
        }
        return call(method, module, {arg(0), value}, result);
    }
    if (kind == DIAGNOSTIC_EMPTY) return make(SYSTEM_EMPTY, "", 0, {}, result);
    if (kind == ASSET_OBJECT_DESTROY || kind == ASSET_LEGACY_DESTROY) {
        int32_t flags;
        result = v8::False(isolate());
        if (!get(receiver, "_objFlags", value) || !value->Int32Value(context()).To(&flags)) return false;
        if (kind == ASSET_LEGACY_DESTROY) {
            if (flags & 1) return capture(1, method) && call(method, undefined(), {v8::Integer::New(isolate(), 5000)}, ignored);
            if (!get(receiver, "_objFlags", value) || !value->Int32Value(context()).To(&flags)) return false;
            if (flags & 4) return true;
        } else if (flags & 5)
            return true;
        if (!get(receiver, "_objFlags", value) || !value->Int32Value(context()).To(&flags) || !set(receiver, "_objFlags", v8::Integer::New(isolate(), flags | 4)) || !input("_requestDestruction", {receiver, v8::False(isolate())}, ignored) || !dynamic(receiver, "_destroy", {}, ignored)) return false;
        result = v8::True(isolate());
        return true;
    }
    if (kind == ASSET_FILE_GET || kind == ASSET_REF_GET) return get(receiver, kind == ASSET_FILE_GET ? "_file" : "_ref", result);
    if (kind == ASSET_FILE_SET) return set(receiver, "_file", arg(0));
    if (kind == ASSET_METHOD_GET || kind == ASSET_METHOD_SET) {
        if (!capture(kind == ASSET_METHOD_GET ? 1 : 2, value) || !get(receiver, value, method)) return false;
        return kind == ASSET_METHOD_GET ? call(method, receiver, {}, result) : call(method, receiver, {arg(0)}, ignored);
    }
    if (kind == ASSET_TO_STRING) return get(receiver, "nativeUrl", result);
    if (kind == ASSET_URL_GET) {
        Value setup, path, url;
        if (!capture(1, setup) || !get(receiver, "_nativeUrl", value)) return false;
        if (!truth(value)) {
            if (!get(receiver, "_native", value)) return false;
            if (!truth(value)) {
                result = key("");
                return true;
            }
            if (!get(receiver, "_native", name) || !dynamic(name, "charCodeAt", {v8::Integer::New(isolate(), 0)}, value)) return false;
            if (value->StrictEquals(v8::Integer::New(isolate(), 47))) return dynamic(name, "slice", {v8::Integer::New(isolate(), 1)}, result);
            if (!dynamic(name, "charCodeAt", {v8::Integer::New(isolate(), 0)}, value)) return false;
            const auto options = v8::Object::New(isolate());
            const bool extension = value->StrictEquals(v8::Integer::New(isolate(), 46));
            if (!get(setup, "url", method) || !get(receiver, "_uuid", url)) return false;
            if (extension)
                value = name;
            else {
                options->CreateDataProperty(context(), key("__nativeName__"), name).Check();
                if (!get(setup, "path", path) || !dynamic(path, "extname", {name}, value)) return false;
            }
            options->CreateDataProperty(context(), key("nativeExt"), value).Check();
            options->CreateDataProperty(context(), key("isNative"), v8::True(isolate())).Check();
            if (!call(method, undefined(), {url, options}, value) || !set(receiver, "_nativeUrl", value)) return false;
        }
        return get(receiver, "_nativeUrl", result);
    }
    if (kind == ASSET_ADD_REF || kind == ASSET_DEC_REF) {
        Value setup;
        if (kind == ASSET_ADD_REF) {
            if (!get(receiver, "_ref", value) || !increment_native_pointer_value(value, other) || !set(receiver, "_ref", other) || !dynamic(receiver, "addAssetRef", {}, ignored)) return false;
        } else {
            int order;
            bool unordered;
            if (!dynamic(receiver, "decAssetRef", {}, ignored) || !get(receiver, "_ref", value) || !compare_native_pointer_values(value, v8::Integer::New(isolate(), 0), order, unordered)) return false;
            if (!unordered && order > 0 && (!get(receiver, "_ref", value) || !decrement_native_pointer_value(value, other) || !set(receiver, "_ref", other))) return false;
            if (arg(0)->IsUndefined() || truth(arg(0))) {
                if (!capture(1, setup) || !get(setup, "legacy", value) || !get(value, "assetManager", value) || !dynamic(value, "getReleaseManager", {}, value) || !dynamic(value, "tryRelease", {receiver}, ignored)) return false;
            }
        }
        result = receiver;
        return true;
    }
    if (kind == IMAGE_BITMAP_FEATURE) return capture(1, value) && dynamic(value, "hasFeature", {arg(0)}, result);
    if (kind == IMAGE_PLATFORM_FEATURE) return get(receiver, "_ccprivate$_featureMap", value) && get(value, arg(0), result);
    if (kind == IMAGE_NATIVE_GET) return get(receiver, "_nativeData", result);
    if (kind == IMAGE_WIDTH_GET || kind == IMAGE_HEIGHT_GET) {
        if (!get(receiver, "_nativeData", value)) return false;
        other = undefined();
        if (!value->IsNullOrUndefined() && !get(value, kind == IMAGE_WIDTH_GET ? "width" : "height", other)) return false;
        if (truth(other)) {
            result = other;
            return true;
        }
        return get(receiver, kind == IMAGE_WIDTH_GET ? "_width" : "_height", result);
    }
    if (kind == IMAGE_DATA_GET) {
        Value setup;
        bool native;
        if (!capture(1, setup) || !get(receiver, "_nativeData", value)) return false;
        if (truth(value)) {
            if (!get(receiver, "_nativeData", value) || !nativeImage(setup, value, native)) return false;
            if (native) return get(receiver, "_nativeData", result);
        }
        if (!get(receiver, "_nativeData", result)) return false;
        return !truth(result) || (get(receiver, "_nativeData", value) && get(value, "_data", result));
    }
    if (kind == IMAGE_NATIVE_SET) {
        Value setup, window;
        bool matches;
        if (!capture(1, setup) || !get(setup, "window", window) || !imageInstance(arg(0), window, "HTMLElement", matches)) return false;
        if (!matches) {
            if (!imageBitmap(setup, arg(0), matches)) return false;
            if (!matches) {
                if (!get(arg(0), "format", value)) return false;
                if (!truth(value) && !get(receiver, "format", value)) return false;
                if (!set(arg(0), "format", value)) return false;
            }
        }
        return dynamic(receiver, "reset", {arg(0)}, ignored);
    }
    if (kind == IMAGE_RESET) {
        if (!set(receiver, "_nativeData", arg(0)) || !get(arg(0), "format", value)) return false;
        if (!value->IsUndefined()) {
            if (!dynamic(receiver, "isFormatFixed", {}, value)) return false;
            if (!truth(value) && (!get(arg(0), "format", value) || !set(receiver, "format", value))) return false;
        }
        return dynamic(receiver, "_syncDataToNative", {}, ignored);
    }
    if (kind == IMAGE_RAW_ASSET) {
        if (!arg(1)->IsFalse()) return set(receiver, "_native", truth(arg(0)) ? arg(0) : Value(key("")));
        v8::Local<v8::String> suffix;
        return arg(0)->ToString(context()).ToLocal(&suffix) && set(receiver, "_native", v8::String::Concat(isolate(), key("/"), suffix));
    }
    if (kind == IMAGE_SYNC) {
        Value setup, source, window;
        bool matches;
        if (!capture(1, setup) || !get(receiver, "_nativeData", source) || !get(source, "width", value) || !set(receiver, "_width", value) || !get(source, "height", value) || !set(receiver, "_height", value)) return false;
        if (!get(receiver, "setWidth", method) || !get(receiver, "_width", value) || !call(method, receiver, {value}, ignored) || !get(receiver, "setHeight", method) || !get(receiver, "_height", value) || !call(method, receiver, {value}, ignored) || !get(receiver, "nativeUrl", value) || !set(receiver, "url", value) || !get(setup, "window", window) || !imageInstance(source, window, "HTMLCanvasElement", matches)) return false;
        if (matches) return get(receiver, "setData", method) && get(source, "_data", value) && get(value, "data", value) && call(method, receiver, {value}, ignored);
        if (!imageInstance(source, window, "HTMLImageElement", matches)) return false;
        if (matches) {
            if (!get(receiver, "setData", method) || !get(source, "_data", value) || !call(method, receiver, {value}, ignored) || !get(source, "_mipmapLevelDataSize", value)) return false;
            return !truth(value) || (get(receiver, "setMipmapLevelDataSize", method) && get(source, "_mipmapLevelDataSize", value) && call(method, receiver, {value}, ignored));
        }
        if (!get(receiver, "_nativeData", value) || !get(value, "_data", value)) return false;
        if (!truth(value)) {
            Value console;
            v8::Local<v8::String> text;
            return get(context()->Global(), "console", console) && get(console, "error", method) && get(receiver, "_nativeData", value) && value->ToString(context()).ToLocal(&text) && call(method, console, {v8::String::Concat(isolate(), key("[ImageAsset] setData bad argument "), text)}, ignored);
        }
        if (!get(receiver, "setData", method) || !get(receiver, "_nativeData", value) || !get(value, "_data", value) || !call(method, receiver, {value}, ignored) || !get(receiver, "_nativeData", value) || !get(value, "mipmapLevelDataSize", value)) return false;
        return !truth(value) || (get(receiver, "setMipmapLevelDataSize", method) && get(receiver, "_nativeData", value) && get(value, "mipmapLevelDataSize", value) && call(method, receiver, {value}, ignored));
    }
    if (kind == IMAGE_DESTROY) {
        Value setup, window, invoker;
        bool matches = false;
        if (!capture(1, setup) || !get(setup, "window", window) || !get(receiver, "data", value)) return false;
        if (truth(value) && (!get(receiver, "data", value) || !imageInstance(value, window, "HTMLImageElement", matches))) return false;
        if (matches) {
            if (!get(receiver, "data", value) || !set(value, "src", key("")) || !dynamic(receiver, "_setRawAsset", {key("")}, ignored) || !get(receiver, "data", value) || !dynamic(value, "destroy", {}, ignored)) return false;
        } else {
            if (!get(receiver, "data", value) || !imageBitmap(setup, value, matches)) return false;
            if (matches) {
                if (!get(receiver, "data", value) || !get(value, "close", method)) return false;
                if (truth(method) && (!get(receiver, "data", value) || !dynamic(value, "close", {}, ignored))) return false;
            }
        }
        return get(setup, "destroyed", method) && get(method, "call", invoker) && invokeCall(method, invoker, receiver, {}, result);
    }
    if (kind == TEXTURE_UPLOAD) {
        Value setup, window, source = undefined(), invoker;
        bool matches;
        if (!capture(1, setup) || !get(setup, "window", window) || !imageInstance(arg(0), window, "HTMLCanvasElement", matches)) return false;
        if (matches) {
            if (!get(arg(0), "data", source)) return false;
        } else {
            if (!imageInstance(arg(0), window, "HTMLImageElement", matches)) return false;
            if (matches) {
                if (!get(arg(0), "_data", source)) return false;
            } else {
                if (!get(context()->Global(), "ArrayBuffer", value) || !dynamic(value, "isView", {arg(0)}, value)) return false;
                if (truth(value) && !get(arg(0), "buffer", source)) return false;
            }
        }
        return get(setup, "upload", method) && get(method, "call", invoker) && invokeCall(method, invoker, receiver, {source, arg(1)->IsUndefined() ? Value(v8::Integer::New(isolate(), 0)) : arg(1), arg(2)->IsUndefined() ? Value(v8::Integer::New(isolate(), 0)) : arg(2)}, ignored);
    }
    if (kind == TEXTURE_AFTER_IMAGE) {
        Value setup, macro, depends, index, utilities, array, expected;
        if (!capture(1, setup) || !get(setup, "macro", macro) || !get(macro, "CLEANUP_IMAGE_CACHE", value)) return false;
        if (!truth(value)) return true;
        if (!get(setup, "depends", depends) || !get(depends, "getDeps", method) || !get(receiver, "_uuid", value) || !call(method, depends, {value}, depends) || !get(depends, "indexOf", method) || !get(arg(0), "_uuid", value) || !call(method, depends, {value}, index)) return false;
        while (!index->StrictEquals(v8::Integer::New(isolate(), -1))) {
            if (!get(setup, "utilities", utilities) || !get(utilities, "array", array) || !get(array, "fastRemoveAt", method) || !get(setup, "remove", expected)) return false;
            if (method->StrictEquals(expected)) {
                if (!removeImageDependency(depends, index)) return false;
            } else if (!call(method, array, {depends, index}, ignored))
                return false;
            if (!dynamic(arg(0), "decRef", {}, ignored) || !get(depends, "indexOf", method) || !get(arg(0), "_uuid", value) || !call(method, depends, {value}, index)) return false;
        }
        return true;
    }
    if (kind == ASSET_CACHE_HAS || kind == ASSET_CACHE_LOOKUP) {
        if (!get(receiver, "_map", value)) return false;
        if (kind == ASSET_CACHE_LOOKUP) return get(value, arg(0), result);
        if (!value->IsObject()) return fail("Invalid asset cache map");
        v8::Local<v8::Name> property;
        bool present;
        if (!native_pointer_property_key(arg(0), property) || !value.As<v8::Object>()->Has(context(), property).To(&present)) return false;
        result = v8::Boolean::New(isolate(), present);
        return true;
    }
    if (kind == ASSET_DEPENDENCIES_GET) {
        if (!get(receiver, "_depends", value) || !dynamic(value, "has", {arg(0)}, value)) return false;
        if (truth(value)) return get(receiver, "_depends", value) && dynamic(value, "get", {arg(0)}, value) && get(value, "deps", result);
        result = v8::Array::New(isolate());
        return true;
    }
    if (kind == TEXTURE_INIT_DEFAULT || kind == TEXTURE_LOADED) {
        Value setup, invoker;
        if (!capture(1, setup)) return false;
        if (kind == TEXTURE_LOADED && (!get(receiver, "syncMipmapsForJS", method) || !get(receiver, "_mipmaps", value) || !call(method, receiver, {value}, ignored))) return false;
        if (!get(setup, kind == TEXTURE_LOADED ? "loaded" : "initialized", method) || !get(method, "call", invoker) || !invokeCall(method, invoker, receiver, kind == TEXTURE_LOADED ? Arguments{} : Arguments{arg(0)}, ignored)) return false;
        return kind == TEXTURE_LOADED || (dynamic(receiver, "getMipmaps", {}, value) && set(receiver, "_mipmaps", value));
    }
    if (kind == TEXTURE_MIPMAPS_GET) return get(receiver, "_mipmaps", result);
    if (kind == TEXTURE_MIPMAPS_SET) {
        Value length;
        if (!get(arg(0), "length", length)) return false;
        for (double i = 0;; ++i) {
            bool before;
            if (!materialIndexBefore(i, length, before)) return false;
            if (!before) break;
            if (!get(arg(0), v8::Number::New(isolate(), i), value) || !dynamic(value, "_syncDataToNative", {}, ignored)) return false;
        }
        return set(receiver, "_mipmaps", arg(0)) && dynamic(receiver, "setMipmaps", {arg(0)}, ignored);
    }
    if (kind == TEXTURE_IMAGE_GET) {
        if (!get(receiver, "_mipmaps", value) || !get(value, "length", other)) return false;
        if (other->StrictEquals(v8::Integer::New(isolate(), 0))) {
            result = v8::Null(isolate());
            return true;
        }
        return get(receiver, "_mipmaps", value) && get(value, v8::Integer::New(isolate(), 0), result);
    }
    if (kind == TEXTURE_IMAGE_SET) {
        const auto values = v8::Array::New(isolate(), truth(arg(0)) ? 1 : 0);
        if (truth(arg(0))) values->CreateDataProperty(context(), 0, arg(0)).Check();
        return set(receiver, "mipmaps", values);
    }
    if (kind == TEXTURE_DESTROY) {
        Value setup, legacy, director, root, batcher, texture, sampler, invoker;
        if (!capture(1, setup) || !get(setup, "legacy", legacy) || !get(legacy, "director", director) || !get(director, "root", root)) return false;
        value = undefined();
        if (!root->IsNullOrUndefined() && !get(root, "batcher2D", value)) return false;
        if (truth(value)) {
            if (!get(legacy, "director", director) || !get(director, "root", root) || !get(root, "batcher2D", batcher) || !get(batcher, "_releaseDescriptorSetCache", method) || !dynamic(receiver, "getGFXTexture", {}, texture) || !dynamic(receiver, "getGFXSampler", {}, sampler) || !call(method, batcher, {texture, sampler}, ignored)) return false;
        }
        return get(setup, "destroyed", method) && get(method, "call", invoker) && invokeCall(method, invoker, receiver, {}, result);
    }
    if (kind == ASSET_NOOP) return true;
    if (kind == MATERIAL_REBUILD) {
        Value owner, index;
        if (!get(receiver, "_owner", owner)) return false;
        if (!truth(owner)) return true;
        return get(receiver, "_owner", owner) && get(owner, "_onRebuildPSO", method) && get(receiver, "_subModelIdx", index) && call(method, owner, {index, receiver}, ignored);
    }
    if (kind == MATERIAL_INSTANCE_DESTROY) return dynamic(receiver, "_destroy", {}, result);
    if (kind == MATERIAL_PASSES_GET) {
        if (!get(receiver, "_isCtorCalled", value)) return false;
        if (!truth(value) && (!dynamic(receiver, "_ctor", {}, ignored) || !dynamic(receiver, "getPasses", {}, value) || !set(receiver, "_passes", value))) return false;
        return get(receiver, "_passes", result);
    }
    if (kind == MATERIAL_LOADED) {
        Value invoker;
        return get(receiver, "_props", value) && set(receiver, "_propsInternal", value) && capture(1, method) && get(method, "call", invoker) && invokeCall(method, invoker, receiver, {}, ignored);
    }
    if (kind == ASSET_CACHE_GET) {
        Value field, zero, invoker;
        if (!capture(1, field) || !capture(2, method) || !capture(3, zero) || !get(receiver, field, value)) return false;
        const bool missing = truth(zero) ? value->StrictEquals(v8::Integer::New(isolate(), 0)) : !truth(value);
        if (missing && (!get(method, "call", invoker) || !invokeCall(method, invoker, receiver, {}, value) || !set(receiver, field, value))) return false;
        return get(receiver, field, result);
    }
    if (kind == ASSET_CACHE_UPDATE) {
        if (!capture(1, name) || !set(receiver, name, arg(0)) || !capture(2, name)) return false;
        return name->IsUndefined() || set(receiver, name, arg(1));
    }
    if (kind == ASSET_SCENE_GET) {
        if (!get(receiver, "_scene", value)) return false;
        if (!truth(value) && (!dynamic(receiver, "getScene", {}, value) || !set(receiver, "_scene", value))) return false;
        return get(receiver, "_scene", result);
    }
    if (kind == ASSET_SCENE_SET) return set(receiver, "_scene", arg(0)) && dynamic(receiver, "setScene", {arg(0)}, ignored);
    if (kind == ASSET_DERIVED_CTOR) {
        Value original, type, parent, binding, prototype, constructor, invoker;
        if (!capture(1, original) || !capture(2, type) || !capture(3, parent)) return false;
        if (!parent->IsUndefined()) {
            if (!passive(parent, "prototype", prototype) || !passive(prototype, "_ctor", constructor) || !assetParentApply(constructor, invoker)) return call(original, receiver, arguments, result);
        } else {
            const char* parentName = type->StrictEquals(key("SimpleTexture")) ? "TextureBase" : (type->StrictEquals(key("TTFFont")) || type->StrictEquals(key("BitmapFont"))) ? "Font"
                                                                                                                                                                              : "Asset";
            if (!passive(context()->Global(), "jsb", binding) || !passive(binding, parentName, parent) || !passive(parent, "prototype", prototype) || !passive(prototype, "_ctor", constructor) || !assetParentApply(constructor, invoker)) return call(original, receiver, arguments, result);
        }
        if (!call(constructor, receiver, arguments, ignored)) return false;
        if (type->StrictEquals(key("TextureBase"))) return set(receiver, "_gfxSampler", v8::Null(isolate())) && set(receiver, "_samplerInfo", v8::Null(isolate())) && set(receiver, "_textureHash", v8::Integer::New(isolate(), 0)) && dynamic(receiver, "_registerGFXSamplerUpdatedListener", {}, ignored);
        if (type->StrictEquals(key("SimpleTexture"))) return set(receiver, "_gfxTexture", v8::Null(isolate())) && dynamic(receiver, "_registerListeners", {}, ignored);
        if (type->StrictEquals(key("Texture2D"))) return set(receiver, "_mipmaps", v8::Array::New(isolate()));
        if (type->StrictEquals(key("SceneAsset"))) return set(receiver, "_scene", v8::Null(isolate()));
        if (type->StrictEquals(key("EffectAsset"))) return set(receiver, "hideInEditor", v8::False(isolate()));
        if (type->StrictEquals(key("SpriteFrame"))) return set(receiver, "vertices", v8::Null(isolate()));
        if (type->StrictEquals(key("ImageAsset"))) {
            if (!set(receiver, "_width", v8::Integer::New(isolate(), 0)) || !set(receiver, "_height", v8::Integer::New(isolate(), 0))) return false;
            const auto source = v8::Object::New(isolate());
            source->CreateDataProperty(context(), key("_data"), v8::Null(isolate())).Check();
            for (const char* field : {"width", "height", "format"}) source->CreateDataProperty(context(), key(field), v8::Integer::New(isolate(), 0)).Check();
            source->CreateDataProperty(context(), key("_compressed"), v8::False(isolate())).Check();
            source->CreateDataProperty(context(), key("mipmapLevelDataSize"), v8::Array::New(isolate())).Check();
            return set(receiver, "_nativeData", source) && (arg(0)->IsUndefined() || dynamic(receiver, "reset", {arg(0)}, ignored));
        }
        return true;
    }
    if (kind == ASSET_CTOR) {
        Value utilities, expected, object, fields;
        if (!set(receiver, "loaded", v8::True(isolate())) || !set(receiver, "_ref", v8::Integer::New(isolate(), 0)) || !set(receiver, "__nativeRefs", v8::Object::New(isolate())) || !set(receiver, "__jsb_ref_id", undefined()) || !set(receiver, "_iN$t", v8::Null(isolate()))) return false;
        const auto extras = v8::Object::New(isolate());
        extras->CreateDataProperty(context(), key("editorOnly"), v8::True(isolate())).Check();
        if (!set(receiver, "__editorExtras__", extras) || !capture(1, utilities) || !capture(2, expected) || !get(utilities, "createMap", method)) return false;
        if (expected->IsFunction() && method->StrictEquals(expected)) {
            if (!objectMethod("create", object, method) || !call(method, object, {v8::Null(isolate())}, fields) || !set(fields, ".", v8::Integer::New(isolate(), 1)) || !set(fields, "/", v8::Integer::New(isolate(), 1))) return false;
            Object target;
            if (!fields->ToObject(context()).ToLocal(&target)) return false;
            for (const char* property : {".", "/"}) {
                const auto removed = target->Delete(context(), key(property));
                if (removed.IsNothing() || (!removed.FromJust() && !fail("Cannot delete asset callback-table property"))) return false;
            }
        } else if (!call(method, utilities, {v8::True(isolate())}, fields))
            return false;
        return set(receiver, "_callbackTable", fields) && set(receiver, "_file", v8::Null(isolate()));
    }
    if (kind == MATERIAL_CTOR || kind == MATERIAL_INSTANCE_CTOR) {
        Value original, binding, type, prototype, constructor, invoker;
        if (!capture(1, original)) return false;
        if (!passive(context()->Global(), "jsb", binding) || !passive(binding, kind == MATERIAL_CTOR ? "Asset" : "Material", type) || !passive(type, "prototype", prototype) || !passive(prototype, "_ctor", constructor) || !assetParentApply(constructor, invoker)) return call(original, receiver, arguments, result);
        if (!call(constructor, receiver, arguments, ignored)) return false;
        if (kind == MATERIAL_CTOR) return set(receiver, "_props", v8::Array::New(isolate())) && set(receiver, "_passes", v8::Array::New(isolate())) && dynamic(receiver, "_registerPassesUpdatedListener", {}, ignored) && set(receiver, "_isCtorCalled", v8::True(isolate()));
        if (!dynamic(receiver, "_registerListeners", {}, ignored)) return false;
        value = undefined();
        if (!arg(0)->IsNullOrUndefined() && !get(arg(0), "parent", value)) return false;
        if (value->IsNullOrUndefined()) {
            if (!capture(2, method) || !get(method, "call", invoker) || !invokeCall(method, invoker, receiver, {}, value)) return false;
        }
        if (!set(receiver, "_parent", value)) return false;
        value = undefined();
        if (!arg(0)->IsNullOrUndefined() && !get(arg(0), "owner", value)) return false;
        if (!set(receiver, "_owner", truth(value) ? value : Value(v8::Null(isolate())))) return false;
        value = undefined();
        if (!arg(0)->IsNullOrUndefined() && !get(arg(0), "subModelIdx", value)) return false;
        return set(receiver, "_subModelIdx", truth(value) ? value : Value(v8::Integer::New(isolate(), 0))) && dynamic(receiver, "getPasses", {}, value) && set(receiver, "_passes", value);
    }
    if (kind == MATERIAL_PASSES_UPDATE) return dynamic(receiver, "getPasses", {}, value) && set(receiver, "_passes", value);
    if (kind == MATERIAL_BIND) return bindMaterials(arg(0));
    if (kind == MATERIAL_SYNC) return syncMaterials(arg(0));
    if (kind == MATERIAL_RELEASE) return releaseMaterials(arg(0));
    if (kind == MATERIAL_VIEW) return materialView(arg(0), arg(1), result);
    if (kind == MATERIAL_VIEW_DEFINE) {
        Value binding, slots, shared, index, removed, previous, reflect;
        if (!capture(1, binding) || !capture(2, slots) || !capture(3, shared) || !materialSlotIndex(arg(1), index)) return false;
        double number;
        if (!index->NumberValue(context()).To(&number)) return false;
        removed = v8::Array::New(isolate());
        if (!truth(shared) && number >= 0) {
            if (!get(arg(0), index, previous)) return false;
            const auto values = v8::Array::New(isolate(), 1);
            values->CreateDataProperty(context(), 0, previous).Check();
            removed = values;
        }
        if (!truth(shared) && arg(1)->StrictEquals(key("length"))) {
            Value length;
            double nextLength, oldLength;
            if (!get(arg(2), "value", value) || !get(arg(0), "length", length) || !value->NumberValue(context()).To(&nextLength) || !length->NumberValue(context()).To(&oldLength)) return false;
            if (nextLength < oldLength && (!get(arg(0), "slice", method) || !get(arg(2), "value", value) || !call(method, arg(0), {value}, removed))) return false;
        }
        if (!get(context()->Global(), "Reflect", reflect) || !get(reflect, "defineProperty", method) || !call(method, reflect, {arg(0), arg(1), arg(2)}, value)) return false;
        result = v8::False(isolate());
        if (!truth(value)) return true;
        if (!publishMaterialSlot(binding, slots, shared, arg(1)) || !detachMaterialInstances(binding, slots, removed) || !get(arg(2), "value", value)) return false;
        if (!truth(shared)) {
            if (!index->NumberValue(context()).To(&number)) return false;
            if (number >= 0 && !value->IsNullOrUndefined()) {
                if (!get(value, "parent", other)) return false;
                if (truth(other)) {
                    if (!get(value, "_owner", other)) return false;
                    if (!truth(other)) {
                        Value owner, object;
                        if (!get(binding, "owner", owner)) return false;
                        if (truth(owner)) {
                            if (!objectMethod("assign", object, method) || !get(binding, "owner", owner)) return false;
                            const auto fields = v8::Object::New(isolate());
                            fields->CreateDataProperty(context(), key("_owner"), owner).Check();
                            fields->CreateDataProperty(context(), key("_subModelIdx"), index).Check();
                            if (!call(method, object, {value, fields}, ignored)) return false;
                        }
                    }
                }
            }
        }
        result = v8::True(isolate());
        return true;
    }
    if (kind == MATERIAL_VIEW_DELETE) {
        Value binding, slots, shared, object, prototype, has, invoker, present, previous, reflect;
        if (!capture(1, binding) || !capture(2, slots) || !capture(3, shared) || !get(context()->Global(), "Object", object) || !get(object, "prototype", prototype) || !get(prototype, "hasOwnProperty", has) || !get(has, "call", invoker) || !invokeCall(has, invoker, arg(0), {arg(1)}, present)) return false;
        previous = v8::Null(isolate());
        if (truth(present) && !truth(shared)) {
            if (!get(context()->Global(), "Reflect", reflect) || !get(reflect, "get", method) || !call(method, reflect, {arg(0), arg(1)}, previous)) return false;
        }
        if (!get(context()->Global(), "Reflect", reflect) || !get(reflect, "deleteProperty", method) || !call(method, reflect, {arg(0), arg(1)}, value)) return false;
        result = v8::False(isolate());
        if (!truth(value)) return true;
        if (truth(present) && !publishMaterialSlot(binding, slots, shared, arg(1))) return false;
        if (truth(previous)) {
            const auto removed = v8::Array::New(isolate(), 1);
            removed->CreateDataProperty(context(), 0, previous).Check();
            if (!detachMaterialInstances(binding, slots, removed)) return false;
        }
        result = v8::True(isolate());
        return true;
    }
    if (kind >= MATERIAL_GET_SHARED && kind <= MATERIAL_GET_RENDER) {
        Value base, native, index = arg(0)->IsUndefined() ? Value(v8::Integer::New(isolate(), 0)) : arg(0), material = arg(0);
        if (!capture(1, base)) return false;
        const bool write = kind == MATERIAL_SET_SHARED || kind == MATERIAL_SET_INSTANCE;
        if (write) index = arg(1)->IsUndefined() && kind == MATERIAL_SET_INSTANCE ? Value(v8::Integer::New(isolate(), 0)) : arg(1);
        if (kind == MATERIAL_SET_INSTANCE && material->IsNumber()) {
            if (!capture(3, method) || !call(method, undefined(), {v8::Integer::New(isolate(), 12007)}, ignored)) return false;
            material = index;
            index = arg(0);
        }
        if (!get(receiver, "_native", native)) return false;
        const char* name = kind == MATERIAL_GET_SHARED ? "getSharedMaterial" : kind == MATERIAL_SET_SHARED ? "setSharedMaterial"
                                                                           : kind == MATERIAL_GET_INSTANCE ? "getMaterialInstance"
                                                                           : kind == MATERIAL_SET_INSTANCE ? "setMaterialInstance"
                                                                                                           : "getRenderMaterial";
        const auto force = arg(2)->IsUndefined() ? Value(v8::False(isolate())) : arg(2);
        const Arguments passed = !write ? Arguments{index} : kind == MATERIAL_SET_SHARED ? Arguments{material, index, force}
                                                                                         : Arguments{material, index};
        if (!truth(native)) return componentCall(base, name, receiver, passed, write ? ignored : result);
        if (!get(receiver, "_native", native) || !dynamic(native, name, passed, write ? ignored : result)) return false;
        if (kind == MATERIAL_SET_SHARED) {
            if (!get(receiver, "_materials", value) || !set(value, index, material)) return false;
        }
        if (kind == MATERIAL_GET_INSTANCE || write) return syncMaterials(receiver);
        if (kind != MATERIAL_GET_SHARED || !result->IsNull()) return true;
        double number, length;
        if (!index->NumberValue(context()).To(&number)) return false;
        if (!(number >= 0)) return true;
        if (!get(receiver, "_materials", value) || !get(value, "length", other) || !index->NumberValue(context()).To(&number) || !other->NumberValue(context()).To(&length)) return false;
        if (!(number < length)) return true;
        if (!get(receiver, "_materials", value) || !get(value, index, other)) return false;
        if (!other->IsUndefined()) return true;
        return get(receiver, "_materials", value) && get(value, index, result);
    }
    if (kind == MATERIAL_SHARED_GET || kind == MATERIAL_INSTANCES_GET) {
        Value native;
        if (!get(receiver, "_native", native)) return false;
        if (truth(native) && !syncMaterials(receiver)) return false;
        if (kind == MATERIAL_SHARED_GET) {
            if (!capture(2, value)) return false;
            if (!truth(value)) return materialView(receiver, v8::True(isolate()), result);
            return get(receiver, "_materials", value) && dynamic(value, "slice", {}, result);
        }
        for (double i = 0;; ++i) {
            bool before;
            if (!get(receiver, "_materials", value) || !get(value, "length", other) || !materialIndexBefore(i, other, before)) return false;
            if (!before) break;
            const auto index = v8::Number::New(isolate(), i);
            if (!get(receiver, "_native", native)) return false;
            if (!truth(native)) {
                if (!get(receiver, "_materialInstances", value) || !dynamic(receiver, "getMaterialInstance", {index}, other) || !set(value, index, other)) return false;
            } else {
                if (!get(receiver, "_materials", value) || !get(value, index, other) || !get(receiver, "_native", native)) return false;
                if (truth(other)) {
                    if (!dynamic(native, "getMaterialInstance", {index}, ignored)) return false;
                } else if (!dynamic(native, "writeMaterialSlot", {v8::False(isolate()), index, v8::Null(isolate())}, ignored))
                    return false;
            }
        }
        if (!get(receiver, "_native", native)) return false;
        if (truth(native) && !syncMaterials(receiver)) return false;
        for (double i = 0;; ++i) {
            bool before;
            if (!get(receiver, "_materials", value) || !get(value, "length", other) || !materialIndexBefore(i, other, before)) return false;
            if (!before) break;
            const auto index = v8::Number::New(isolate(), i);
            if (!get(receiver, "_materialInstances", value) || !get(value, index, other)) return false;
            if (other->IsNullOrUndefined() && !set(value, index, v8::Null(isolate()))) return false;
        }
        return materialView(receiver, v8::False(isolate()), result);
    }
    if (kind == MATERIAL_SHARED_SET || kind == MATERIAL_INSTANCES_SET) {
        Value source, native;
        if (!dynamic(arg(0), "slice", {}, source) || !get(receiver, "_native", native)) return false;
        if (truth(native) && !syncMaterials(receiver)) return false;
        const bool shared = kind == MATERIAL_SHARED_SET;
        const auto write = [&](double i, bool clear) {
            Value method, material, ignored;
            if (!get(receiver, shared ? "setSharedMaterial" : "setMaterialInstance", method)) return false;
            if (clear)
                material = v8::Null(isolate());
            else if (!get(source, v8::Number::New(isolate(), i), material))
                return false;
            return call(method, receiver, {material, v8::Number::New(isolate(), i)}, ignored);
        };
        const auto replace = [&]() {
            for (double i = 0;; ++i) {
                bool before;
                Value length;
                if (!get(source, "length", length) || !materialIndexBefore(i, length, before)) return false;
                if (!before) return true;
                if (!write(i, false)) return false;
            }
        };
        const auto clear = [&]() {
            Value length;
            double i;
            if (!get(source, "length", length) || !length->NumberValue(context()).To(&i)) return false;
            for (;; ++i) {
                bool before;
                if (!get(receiver, "_materials", value) || !get(value, "length", length) || !materialIndexBefore(i, length, before)) return false;
                if (!before) return true;
                if (!write(i, true)) return false;
            }
        };
        if (shared ? (!replace() || !clear()) : (!clear() || !replace())) return false;
        return get(source, "length", value) && resizeMaterials(receiver, value);
    }
    if (kind == MATERIAL_OWNER_GET) return get(receiver, "_owner", result);
    if (kind == MATERIAL_PARENT_GET) {
        Value invoker;
        return capture(1, method) && get(method, "call", invoker) && invokeCall(method, invoker, receiver, {}, result);
    }
    if (kind == SPRITE_CTOR) return capture(1, value) && initializeSprite(receiver, value);
    if (kind == SPRITE_ATLAS_GET || kind == SPRITE_ATLAS_SET) return spriteAtlasCall(kind, receiver, arg(0), result);
    if (kind == SPRITE_FRAME_GET || kind == SPRITE_FRAME_SET) {
        if (!get(receiver, "_native", value)) return false;
        if (value->IsNullOrUndefined()) {
            if (kind == SPRITE_FRAME_GET) result = v8::Null(isolate());
            return true;
        }
        if (!dynamic(value, kind == SPRITE_FRAME_GET ? "getFrame" : "setFrame", kind == SPRITE_FRAME_GET ? Arguments{} : Arguments{arg(0)}, kind == SPRITE_FRAME_GET ? result : ignored)) return false;
        if (kind == SPRITE_FRAME_GET && result->IsNullOrUndefined()) result = v8::Null(isolate());
        return true;
    }
    if (kind == SPRITE_CENTER_BIND) {
        if (!get(receiver, "_fillCenter", result) || !get(receiver, "_fillCenterView", value)) return false;
        if (value->StrictEquals(result)) return true;
        Value x, y;
        if (!dynamic(receiver, "_releaseFillCenterView", {}, ignored) || !get(result, "x", x) || !get(result, "y", y)) return false;
        const auto cache = v8::Object::New(isolate());
        cache->CreateDataProperty(context(), key("x"), x).Check();
        cache->CreateDataProperty(context(), key("y"), y).Check();
        Value object;
        if (!objectMethod("defineProperties", object, method)) return false;
        const auto properties = v8::Object::New(isolate());
        for (const char* name : {"x", "y"}) {
            if (!describeAccessor(properties, name, SPRITE_CENTER_GET, SPRITE_CENTER_SET, {receiver, result, cache, key(name)}, true)) return false;
        }
        return call(method, object, {result, properties}, ignored) && set(receiver, "_fillCenterView", result);
    }
    if (kind == SPRITE_CENTER_RELEASE) {
        if (!get(receiver, "_fillCenterView", value)) return false;
        if (!truth(value)) return true;
        Value object;
        if (!objectMethod("defineProperties", object, method)) return false;
        const auto properties = v8::Object::New(isolate());
        for (const char* name : {"x", "y"}) {
            Value scalar;
            if (!get(value, name, scalar)) return false;
            const auto property = v8::Object::New(isolate());
            property->CreateDataProperty(context(), key("value"), scalar).Check();
            property->CreateDataProperty(context(), key("writable"), v8::True(isolate())).Check();
            properties->CreateDataProperty(context(), key(name), property).Check();
        }
        return call(method, object, {value, properties}, ignored) && set(receiver, "_fillCenterView", v8::Null(isolate()));
    }
    if (kind == SPRITE_CENTER_GET || kind == SPRITE_CENTER_SET) {
        Value owner, center, cache, coordinate, native;
        if (!capture(1, owner) || !capture(2, center) || !capture(3, cache) || !capture(4, coordinate)) return false;
        const bool x = coordinate->StrictEquals(key("x"));
        if (kind == SPRITE_CENTER_GET) {
            if (!get(owner, "_native", native)) return false;
            if (!truth(native)) return get(cache, coordinate, result);
            return get(owner, "_native", native) && dynamic(native, x ? "getFillCenterX" : "getFillCenterY", {}, result);
        }
        if (!set(cache, coordinate, arg(0)) || !get(owner, "_native", native)) return false;
        if (native->IsNullOrUndefined()) return true;
        return get(native, "setFillCenter", method) && get(center, x ? "y" : "x", value) && call(method, native, x ? Arguments{arg(0), value} : Arguments{value, arg(0)}, ignored);
    }
    if (kind == COLOR_OWNER_GET) return get(receiver, "_colorValue", result);
    if (kind == COLOR_PUBLIC_GET) return get(receiver, "_color", result);
    if (kind == COLOR_PUBLIC_SET) return set(receiver, "_color", arg(0));
    if (kind == COLOR_OWNER_SET) {
        if (!get(receiver, "_colorValue", value)) return false;
        if (!truth(value)) {
            if (!capture(1, method) || !call(method, undefined(), {receiver}, value) || !set(receiver, "_colorValue", value)) return false;
        }
        return capture(2, method) && get(receiver, "_colorValue", value) && call(method, undefined(), {value, arg(0)}, ignored);
    }
    if (kind == ENTITY_SHARED_BUFFER) return entitySharedBuffer(receiver);
    if (kind == MASK_FIELD_GET || kind == MASK_FIELD_SET) {
        if (!get(receiver, "_native", value)) return false;
        if (value->IsNullOrUndefined()) {
            if (kind == MASK_FIELD_GET) result = v8::Integer::New(isolate(), 0);
            return true;
        }
        if (!dynamic(value, kind == MASK_FIELD_GET ? "getType" : "setType", kind == MASK_FIELD_GET ? Arguments{} : Arguments{arg(0)}, kind == MASK_FIELD_GET ? result : ignored)) return false;
        if (kind == MASK_FIELD_GET && result->IsNullOrUndefined()) result = v8::Integer::New(isolate(), 0);
        return true;
    }
    if (kind == COLOR_VIEW_CREATE) {
        Value bytes, type, proxy;
        if (!colorValue({}, result) || !colorBytes(bytes)) return false;
        const auto binding = v8::Object::New(isolate()), box = v8::Object::New(isolate());
        binding->CreateDataProperty(context(), key("owner"), arg(0)).Check();
        binding->CreateDataProperty(context(), key("bytes"), bytes).Check();
        if (!get(context()->Global(), "Proxy", type) || !get(binding, "bytes", bytes)) return false;
        const auto handler = v8::Object::New(isolate());
        if (!make(COLOR_VIEW_GET, "get", 2, {binding, box}, method) || !handler->CreateDataProperty(context(), key("get"), method).FromMaybe(false) || !make(COLOR_VIEW_SET, "set", 3, {binding}, method) || !handler->CreateDataProperty(context(), key("set"), method).FromMaybe(false) || !construct(type, {bytes, handler}, type, proxy) || !box->CreateDataProperty(context(), key("proxy"), proxy).FromMaybe(false)) return false;
        return colorData(result, proxy) && dynamic(js(colorBindings), "set", {result, binding}, ignored);
    }
    if (kind == COLOR_VIEW_GET || kind == COLOR_VIEW_SET) {
        Value binding, reflect;
        if (!capture(1, binding) || !syncColorView(binding) || !get(context()->Global(), "Reflect", reflect) || !get(reflect, kind == COLOR_VIEW_GET ? "get" : "set", method)) return false;
        if (kind == COLOR_VIEW_SET) return call(method, reflect, {arg(0), arg(1), arg(2), arg(0)}, result) && (!truth(result) || publishColorView(binding));
        if (!call(method, reflect, {arg(0), arg(1), arg(0)}, result)) return false;
        if (!result->IsObject() || !result.As<v8::Object>()->IsCallable() || arg(1)->StrictEquals(key("constructor"))) return true;
        Value box;
        return capture(2, box) && make(COLOR_VIEW_METHOD, "", 0, {binding, arg(0), result, arg(1), box}, result);
    }
    if (kind == COLOR_VIEW_METHOD) {
        Value binding, target, selected, property, box, reflect, has, stringType, converted, writes;
        if (!capture(1, binding) || !capture(2, target) || !capture(3, selected) || !capture(4, property) || !capture(5, box) || !syncColorView(binding) || !get(context()->Global(), "Reflect", reflect) || !get(reflect, "apply", method)) return false;
        const auto args = v8::Array::New(isolate(), static_cast<int>(arguments.size()));
        for (uint32_t i = 0; i < arguments.size(); ++i) args->CreateDataProperty(context(), i, arguments[i]).Check();
        if (!call(method, reflect, {selected, target, args}, result) || !get(js(colorWrites), "has", has) || !get(context()->Global(), "String", stringType) || !call(stringType, undefined(), {property}, converted) || !call(has, js(colorWrites), {converted}, writes) || (truth(writes) && !publishColorView(binding))) return false;
        return !result->StrictEquals(target) || get(box, "proxy", result);
    }
    if (kind == COLOR_VIEW_WRITE) {
        Value binding, bytes, channel;
        if (!dynamic(js(colorBindings), "get", {arg(0)}, binding) || !get(binding, "bytes", bytes) || !get(bytes, "set", method)) return false;
        const auto channels = v8::Array::New(isolate(), 4);
        uint32_t i = 0;
        for (const char* name : {"r", "g", "b", "a"}) {
            if (!get(arg(1), name, channel) || !channels->CreateDataProperty(context(), i++, channel).FromMaybe(false)) return false;
        }
        return call(method, bytes, {channels}, ignored) && publishColorView(binding);
    }
    if (kind == COLOR_VIEW_DETACH) {
        Value binding;
        if (!dynamic(js(colorBindings), "get", {arg(0)}, binding)) return false;
        if (!truth(binding)) return true;
        return syncColorView(binding) && set(binding, "owner", v8::Null(isolate())) && colorData(arg(0), binding, true) && dynamic(js(colorBindings), "delete", {arg(0)}, ignored);
    }
    if (kind == COLOR_CONSTRUCT) {
        Value base, parent;
        if (!capture(1, base) || !call(js(reflectPrototype), undefined(), {arg(0)}, parent)) return false;
        if (parent->StrictEquals(base)) {
            if (!allocate(arg(2), result)) return false;
        } else if (!construct(parent, {}, arg(2), result))
            return false;
        Arguments channels;
        for (uint32_t i = 0; i < 4; ++i) {
            if (!get(arg(1), v8::Integer::NewFromUnsigned(isolate(), i), value)) return false;
            channels.push_back(value);
        }
        return initializeColor(result, channels);
    }
    if (kind == COLOR_FACTORY) {
        if (!capture(1, value)) return false;
        return construct(value, {arg(0), arg(1), arg(2), arg(3)}, value, result);
    }
    if (kind == COLOR_FROM_HEX) {
        Value hex = arg(0), length;
        if (hex->IsString()) {
            if (!get(hex, "0", value)) return false;
            if (value->StrictEquals(key("#")) && !dynamic(hex, "substring", {v8::Integer::New(isolate(), 1)}, hex)) return false;
            if (!get(hex, "length", length)) return false;
            if (length->StrictEquals(v8::Integer::New(isolate(), 6))) {
                if (!add_native_pointer_values(hex, key("FF"), hex)) return false;
            } else {
                if (!get(hex, "length", length)) return false;
                uint32_t count = 0;
                if (length->StrictEquals(v8::Integer::New(isolate(), 3)))
                    count = 6;
                else {
                    if (!get(hex, "length", length)) return false;
                    if (length->StrictEquals(v8::Integer::New(isolate(), 4))) count = 8;
                }
                if (count != 0) {
                    Value expanded;
                    if (!get(hex, "0", expanded)) return false;
                    for (uint32_t i = 1; i < count; ++i) {
                        if (!get(hex, v8::Integer::NewFromUnsigned(isolate(), i / 2), value) || !add_native_pointer_values(expanded, value, expanded)) return false;
                    }
                    if (count == 6) {
                        v8::Local<v8::String> text;
                        if (!expanded->ToString(context()).ToLocal(&text)) return false;
                        expanded = v8::String::Concat(isolate(), text, key("FF"));
                    }
                    hex = expanded;
                }
            }
            v8::Local<v8::String> text;
            if (!hex->ToString(context()).ToLocal(&text) || !get(context()->Global(), "Number", method) || !call(method, undefined(), {v8::String::Concat(isolate(), key("0x"), text)}, hex)) return false;
        } else {
            int order;
            bool unordered;
            if (!compare_native_pointer_values(hex, v8::Integer::New(isolate(), 0x1000000), order, unordered)) return false;
            if (!unordered && order < 0) {
                int32_t bits;
                if (!hex->Int32Value(context()).To(&bits)) return false;
                hex = v8::Number::New(isolate(), static_cast<int32_t>(static_cast<uint32_t>(bits) << 8U) + 255.0);
            }
        }
        const char* const channels[]{"r", "g", "b", "a"};
        for (uint32_t i = 0; i < 4; ++i) {
            uint32_t bits;
            if (!hex->Uint32Value(context()).To(&bits) || !set(receiver, channels[i], v8::Integer::NewFromUnsigned(isolate(), (bits >> (24U - 8U * i)) & 255U))) return false;
        }
        result = receiver;
        return true;
    }
    if (kind == COLOR_GET || kind == COLOR_SET) {
        return get(receiver, "_data", value) && capture(1, name) && (kind == COLOR_GET ? get(value, name, result) : set(value, name, arg(0)));
    }
    if (kind == COLOR_SET_VALUE) {
        result = receiver;
        if (!get(receiver, "_data", value)) return false;
        const bool object = (arg(0)->IsObject() && !arg(0).As<v8::Object>()->IsCallable()) || arg(0)->IsNull();
        if (object) {
            if (!get(arg(0), "_data", other)) return false;
            if (truth(other)) return get(arg(0), "_data", other) && dynamic(value, "set", {other}, ignored);
        }
        const char* const channels[]{"r", "g", "b", "a"};
        for (uint32_t i = 0; i < 4; ++i) {
            if (object) {
                if (!get(arg(0), channels[i], other)) return false;
            } else
                other = arg(i);
            if (other->IsNullOrUndefined()) other = v8::Integer::New(isolate(), i == 3 ? 255 : 0);
            if (!set(value, std::to_string(i).c_str(), other)) return false;
        }
        return true;
    }
    if (kind == COLOR_CLONE) {
        Value data;
        return colorValue({}, result) && get(result, "_data", data) && get(data, "set", method) && get(receiver, "_data", value) && call(method, data, {value}, ignored);
    }
    if (kind == COLOR_FROM_BITS) {
        uint32_t bits;
        if (!arg(1)->Uint32Value(context()).To(&bits)) return false;
        const char* const channels[]{"r", "g", "b", "a"};
        for (uint32_t i = 0; i < 4; ++i)
            if (!set(arg(0), channels[i], v8::Integer::NewFromUnsigned(isolate(), (bits >> (8 * i)) & 255))) return false;
        result = arg(0);
        return true;
    }
    if (kind == RECT_CLONE) {
        Arguments coordinates;
        for (const char* name : {"x", "y", "width", "height"}) {
            if (!get(receiver, name, value)) return false;
            coordinates.push_back(value);
        }
        return rectValue(coordinates, result);
    }
    if (kind == COMPONENT_FIELD_DESTRUCT) {
        Value ctor, object, prototype, invoker, present;
        if (!get(receiver, "constructor", ctor) || !get(context()->Global(), "Object", object) || !get(object, "prototype", prototype) || !get(prototype, "hasOwnProperty", method) || !get(method, "call", invoker) || !invokeCall(method, invoker, ctor, {key("__destruct__")}, present)) return false;
        if (truth(present)) {
            if (!get(ctor, "__destruct__", method)) return false;
        } else if (!compileFieldCleanup(receiver, ctor, method) || !fieldValue(ctor, key("__destruct__"), method, true, true))
            return false;
        return call(method, undefined(), {receiver}, ignored);
    }
    if (kind == DESTRUCT_FIELDS) {
        if (!capture(1, value) || !capture(2, other)) return false;
        if (!truth(other)) return forIn(value, [&](Value name) { Value scalar; return get(value, name, scalar) && set(arg(0), name, scalar); });
        const auto plan = value.As<v8::Array>();
        for (uint32_t i = 0; i < plan->Length(); ++i) {
            Value pair, name, scalar;
            if (!plan->Get(context(), i).ToLocal(&pair) || !get(pair, "0", name) || !get(pair, "1", scalar) || !sloppySet(arg(0), name, scalar)) return false;
        }
        return true;
    }
    if (kind == COMPONENT_INSTALL) return installComponentState(arg(0));
    if (kind == COMPONENT_CLEAR) return clearRestoredComponent(arg(0));
    if (kind == COMPONENT_DESTROY || kind == COMPONENT_DESTROY_IMMEDIATE) return input("_requestDestruction", {receiver, v8::Boolean::New(isolate(), kind == COMPONENT_DESTROY_IMMEDIATE)}, kind == COMPONENT_DESTROY ? result : ignored);
    if (kind == COMPONENT_PRE_DESTROY) return true;
    if (kind == COMPONENT_NODE_GET || kind == COMPONENT_NODE_SET) {
        if (!capture(1, value) || !componentCall(value, "getNode", receiver, {}, other)) return false;
        if (kind == COMPONENT_NODE_GET) {
            if (truth(other)) {
                result = other;
                return true;
            }
            if (!get(js(componentState), "restoredNodes", value) || !dynamic(value, "get", {receiver}, result)) return false;
            if (!truth(result)) result = v8::Null(isolate());
            return true;
        }
        if (truth(other) && !arg(0)->StrictEquals(other)) return error("Cannot reassign a mounted Component.node");
        if (!get(js(componentState), "restoredNodes", value)) return false;
        return dynamic(value, truth(arg(0)) ? "set" : "delete", truth(arg(0)) ? Arguments{receiver, arg(0)} : Arguments{receiver}, ignored);
    }
    if (kind == COMPONENT_ENABLED_GET) return capture(1, value) && componentCall(value, "isEnabled", receiver, {}, result);
    if (kind == COMPONENT_HIERARCHY_GET) {
        if (!get(receiver, "_enabled", result)) return false;
        if (!truth(result)) return true;
        if (!get(receiver, "node", result)) return false;
        if (!truth(result)) return true;
        return get(receiver, "node", value) && get(value, "activeInHierarchy", result);
    }
    if (kind == COMPONENT_ENABLED_SET) {
        Value invoker;
        return capture(1, value) && selectComponentCall(value, "setEnabled", method, invoker) && booleanValue(arg(0), other) && invokeCall(method, invoker, receiver, {other}, ignored);
    }
    if (kind == COMPONENT_EFFECTIVE_GET) return get(receiver, "_enabled", result);
    if (kind == COMPONENT_EFFECTIVE_SET) {
        if (!get(receiver, "_enabled", value)) return false;
        return value->StrictEquals(arg(0)) || (booleanValue(arg(0), other) && activateComponent(receiver, other));
    }
    if (kind == COMPONENT_FLAGS_GET) return input("_componentFlags", {receiver}, result);
    if (kind == COMPONENT_FLAGS_SET) return input("_componentFlags", {receiver, arg(0)}, ignored);
    if (kind == UI_CTOR) {
        Value setup, type;
        if (!capture(3, setup) || !get(setup, "name", type)) return false;
        if (!componentState.isObject() || (type->StrictEquals(key("UITransform")) && !uiSize.isObject())) return capture(2, method) && call(method, receiver, arguments, result);
        if (!input("_componentBindingInfo", {receiver}, value)) return false;
        if (!truth(value)) return capture(1, value) && defineAll(receiver, value.As<v8::Object>());
        if (!get(value, "id", other) || !set(receiver, "_id", other) || !set(receiver, "_name", key("")) || !set(receiver, "_sceneGetter", v8::Null(isolate())) || !set(receiver, "__prefab", v8::Null(isolate())) || !installComponentState(receiver)) return false;
        if (!get(setup, "facade", other)) return false;
        if (truth(other)) {
            Value object, calls, facade;
            if (!objectMethod("create", object, method) || !get(setup, "calls", calls) || !call(method, object, {calls}, facade) || !set(receiver, "_native", facade) || !get(receiver, "_native", facade) || !set(facade, "receiver", receiver)) return false;
        }
        if (type->StrictEquals(key("UITransform"))) return initializeUITransform(receiver);
        if (type->StrictEquals(key("Widget"))) return initializeWidget(receiver, value);
        if (type->StrictEquals(key("Button")) || type->StrictEquals(key("Toggle")) || type->StrictEquals(key("ToggleContainer"))) return initializeControl(receiver, value);
        Value renderer;
        if (!get(setup, "baseRenderer", renderer)) return false;
        if (renderer->IsObject()) return initializeRenderer(receiver, value, type, renderer);
        if (!get(setup, "renderer", renderer)) return false;
        if (renderer->IsObject()) return initializeRenderer(receiver, value, type, renderer);
        if (type->StrictEquals(key("Camera")) && componentColor.isObject() && componentRect.isObject()) return initializeCamera(receiver);
        if (type->StrictEquals(key("RichText")) && componentColor.isObject()) return initializeRichText(receiver);
        if (type->StrictEquals(key("Canvas")) || type->StrictEquals(key("RenderRoot2D"))) return true;
        if (type->StrictEquals(key("UIOpacity"))) {
            const auto properties = v8::Object::New(isolate());
            Value object, property;
            return objectMethod("defineProperty", object, method) && describeAccessor(properties, "_opacity", UI_OPACITY_VALUE_GET, UI_OPACITY_VALUE_SET, {}, true) && get(properties, "_opacity", property) && call(method, object, {receiver, key("_opacity"), property}, ignored);
        }
        return get(setup, "initialize", method) && call(method, undefined(), {receiver, value}, ignored);
    }
    if (kind == CONTROL_COLOR_GET || kind == CONTROL_COLOR_SET) {
        auto* button = dynamic_cast<cc::Button*>(nativeControl(receiver));
        if (!button) return error("Invalid Button color receiver");
        Value views;
        uint32_t index;
        if (!capture(1, value) || !value->Uint32Value(context()).To(&index) || index >= 4 || !receiver.As<v8::Object>()->GetPrivate(context(), v8::Private::ForApi(isolate(), key("cc.control.colors"))).ToLocal(&views) || !get(views, value, result)) return false;
        if (kind == CONTROL_COLOR_GET || arg(0)->StrictEquals(result)) return true;
        if (!dynamic(result, "set", {arg(0)}, ignored)) return false;
        // The view already changed the backing bytes. Setters which trigger a
        // transition receive a value copy, preserving their identity fast path.
        const auto color = button->getColorState()->values[index];
        if (index == 0) button->setNormalColor(color);
        if (index == 3) button->setDisabledColor(color);
        result = undefined();
        return true;
    }
    if (kind == CONTROL_NODE_METHOD) {
        if (!capture(1, name) || !get(receiver, "node", value) || !get(value, name, method)) return false;
        const Arguments passed = name->StrictEquals(key("targetOff")) ? Arguments{arg(0)} : Arguments{arg(0), arg(1), arg(2)};
        return call(method, value, passed, ignored);
    }
    if (kind == CONTROL_METHOD) {
        if (!capture(1, method) || !call(method, receiver, arguments, value) || !capture(2, name)) return false;
        if (name->StrictEquals(key("activeToggles")) || name->StrictEquals(key("anyTogglesChecked")) || name->StrictEquals(key("toggleItems"))) result = value;
        return true;
    }
    if (kind == CLONE_INSTANTIATE) return cloneInstantiate(arg(0), arg(1), result);
    if (kind == CLONE_DO_INSTANTIATE) return cloneDoInstantiate(arg(0), arg(1), result);
    if (kind == CLONE_NESTED) return cloneNested(arg(0), arg(1), result);
    if (kind == CLONE_CHILDREN) return cloneUpdateChildren(arg(0));
    if (kind == EVENT_HANDLER_CONSTRUCT) {
        if (!allocate(arg(2), result)) return false;
        for (const char* field : {"target", "component", "_componentId", "handler", "customEventData"})
            if (!set(result, field, std::string_view(field) == "target" ? Value(v8::Null(isolate())) : Value(key("")))) return false;
        return true;
    }
    if (kind == PUBLIC_UTILITY_APPLY || kind == PUBLIC_UTILITY_CONSTRUCT) {
        Value body, target;
        if (!capture(1, body)) return false;
        if (kind == PUBLIC_UTILITY_CONSTRUCT && !allocate(arg(2), target)) return false;
        const auto array = arg(kind == PUBLIC_UTILITY_APPLY ? 2 : 1).As<v8::Array>();
        Arguments passed;
        for (uint32_t i = 0; i < array->Length(); ++i) {
            if (!array->Get(context(), i).ToLocal(&value)) return false;
            passed.push_back(value);
        }
        if (!call(body, kind == PUBLIC_UTILITY_APPLY ? arg(1) : target, passed, result)) return false;
        if (kind == PUBLIC_UTILITY_CONSTRUCT && !result->IsObject()) result = target;
        return true;
    }
    if (kind == PUBLIC_VALIDITY) {
        bool valid;
        if (!controlValid(arg(0), valid, truth(arg(1)))) return false;
        result = v8::Boolean::New(isolate(), valid);
        return true;
    }
    if (kind == PUBLIC_CLASS_QUERY) {
        if (!capture(1, name)) return false;
        if (name->StrictEquals(key("getClassById")) || name->StrictEquals(key("getClassByName")))
            return capture(name->StrictEquals(key("getClassById")) ? 2 : 3, value) && get(value, arg(0), result);
        if (name->StrictEquals(key("getClassName"))) return controlClassName(arg(0), result);
        bool found;
        if (!controlClassId(arg(0), result, &found) || !capture(4, value)) return false;
        if (found && truth(value) && !arg(1)->IsUndefined() && !truth(arg(1))) {
            if (!result->IsString())
                result = key("");
            else {
                if (!dynamic(result, "startsWith", {key("TmpCId..")}, value)) return false;
                if (truth(value)) result = key("");
            }
        }
        return true;
    }
    if (kind == CONTROL_CLASS_NAME) return controlClassName(arg(0), result);
    if (kind == CONTROL_HANDLER_GENERATE) {
        if (!get(receiver, "_componentId", value)) return false;
        return truth(value) || (get(receiver, "component", value) && set(receiver, "_componentName", value) && set(receiver, "component", key("")));
    }
    if (kind == CONTROL_HANDLER_NAME_GET) {
        return dynamic(receiver, "_genCompIdIfNeeded", {}, ignored) && get(receiver, "_compId2Name", method) && get(receiver, "_componentId", value) && call(method, receiver, {value}, result);
    }
    if (kind == CONTROL_HANDLER_NAME_SET) {
        return dynamic(receiver, "_compName2Id", {arg(0)}, value) && set(receiver, "_componentId", value);
    }
    if (kind == CONTROL_HANDLER_NAME_ID || kind == CONTROL_HANDLER_ID_NAME) {
        return controlRegistryCall(kind == CONTROL_HANDLER_NAME_ID ? "getClassByName" : "getClassById", arg(0), value) && controlRegistryCall(kind == CONTROL_HANDLER_NAME_ID ? "getClassId" : "getClassName", value, result);
    }
    if (kind == CONTROL_HANDLER_EMIT) return emitControlHandler(receiver, arg(0));
    if (kind == CONTROL_HANDLERS_EMIT) {
        const auto params = v8::Array::New(isolate(), arguments.empty() ? 0 : static_cast<int>(arguments.size() - 1));
        for (uint32_t i = 1; i < arguments.size(); ++i)
            if (!params->CreateDataProperty(context(), i - 1, arguments[i]).FromMaybe(false)) return false;
        return emitControlHandlers(arg(0), params);
    }
    if (kind == UI_BACKEND_CALL) {
        Value invoker, target;
        // Evaluate method.apply before this.receiver, as the thin-shell facade does.
        if (!capture(1, method) || !get(method, "apply", invoker) || !get(receiver, "receiver", target)) return false;
        if (invoker->StrictEquals(js(applyBuiltin))) return call(method, target, arguments, result);
        const auto args = v8::Array::New(isolate(), static_cast<int>(arguments.size()));
        for (uint32_t i = 0; i < arguments.size(); ++i) args->CreateDataProperty(context(), i, arguments[i]).Check();
        return call(invoker, method, {target, args}, result);
    }
    if (kind == UI_OPACITY_VALUE_GET || kind == UI_OPACITY_VALUE_SET) return get(receiver, kind == UI_OPACITY_VALUE_GET ? "getOpacity" : "setOpacity", method) && call(method, receiver, kind == UI_OPACITY_VALUE_GET ? Arguments{} : Arguments{arg(0)}, result);
    if (kind == UI_VIEW_GET) return capture(1, result);
    if (kind == UI_VIEW_SET) {
        if (!truth(arg(0))) return true;
        Value owner, first, second;
        return capture(2, owner) && capture(3, name) && get(owner, name, method) && capture(4, name) && get(arg(0), name, first) && capture(5, name) && get(arg(0), name, second) && call(method, owner, {first, second}, ignored);
    }
    if (kind == UI_SCALAR_GET || kind == UI_SCALAR_SET) return capture(1, value) && capture(kind == UI_SCALAR_GET ? 2 : 3, name) && get(value, name, method) && call(method, value, kind == UI_SCALAR_GET ? Arguments{} : Arguments{arg(0)}, result);
    if (kind == UI_PRE_DESTROY) {
        Value first, second;
        if (!get(receiver, "_contentSize", first) || !get(receiver, "_anchorPoint", second)) return false;
        const auto views = v8::Array::New(isolate(), 2);
        views->CreateDataProperty(context(), 0, first).Check();
        views->CreateDataProperty(context(), 1, second).Check();
        if (!each(views, [&](Value view) {
                Value object, keysMethod, keys;
                if (!objectMethod("keys", object, keysMethod) || !call(keysMethod, object, {view}, keys)) return false;
                return each(keys, [&](Value name) {
                    Value defineObject, defineMethod, scalar, ignored;
                    if (!objectMethod("defineProperty", defineObject, defineMethod) || !get(view, name, scalar)) return false;
                    const auto property = descriptor(true);
                    property->CreateDataProperty(context(), key("writable"), v8::True(isolate())).Check();
                    property->CreateDataProperty(context(), key("value"), scalar).Check();
                    return call(defineMethod, defineObject, {view, name, property}, ignored);
                });
            })) return false;
        return set(receiver, "_native", v8::Null(isolate()));
    }
    if (kind == COMPONENT_SNAPSHOT) return capture(1, value) && componentSnapshot(receiver, value, result);
    if (kind >= GET_COMPONENT && kind <= GET_CHILD_COMPONENTS) {
        Value type = arg(0), output;
        if (!truth(type))
            type = v8::Null(isolate());
        else if (type->IsString() && !get(js(classRegistry), type, type))
            return false;
        const bool many = kind == GET_COMPONENTS || kind == GET_CHILD_COMPONENTS;
        if (many) output = v8::Array::New(isolate());
        result = many ? output : Value(v8::Null(isolate()));
        if (!truth(type)) return true;
        if (kind == GET_COMPONENT || kind == GET_COMPONENTS || kind == GET_CHILD_COMPONENTS) {
            if (!dynamic(js(viewNodeClass), many ? "_findComponents" : "_findComponent", many ? Arguments{receiver, type, output} : Arguments{receiver, type}, value)) return false;
            if (!many) {
                result = value;
                return true;
            }
        }
        if (kind == GET_CHILD_COMPONENT || kind == GET_CHILD_COMPONENTS) {
            if (!get(js(viewNodeClass), many ? "_findChildComponents" : "_findChildComponent", method) || !get(receiver, many ? "children" : "_children", other) || !call(method, js(viewNodeClass), many ? Arguments{other, type, output} : Arguments{other, type}, value)) return false;
            if (!many) result = value;
        }
        return true;
    }
    if (kind == FIND_COMPONENT || kind == FIND_COMPONENTS) return findComponents(arg(0), arg(1), arg(2), kind == FIND_COMPONENTS, result);
    if (kind == FIND_CHILD_COMPONENT || kind == FIND_CHILD_COMPONENTS) return findChildComponents(arg(0), arg(1), arg(2), kind == FIND_CHILD_COMPONENTS, result);
    if (kind == UI_TRANSFORM_GET) {
        if (!get(receiver, "_uiTransformComp", value)) return false;
        if (!truth(value)) {
            if (!get(receiver, "_node", value) || !dynamic(value, "getComponent", {key("cc.UITransform")}, other) || !set(receiver, "_uiTransformComp", other)) return false;
        }
        return get(receiver, "_uiTransformComp", result);
    }
    if (kind == UI_TRANSFORM_SET) return set(receiver, "_uiTransformComp", arg(0));
    if (kind == UI_COMPONENT_GET) return get(receiver, "_uiComp", result);
    if (kind == UI_COMPONENT_SET) {
        if (!get(receiver, "_uiComp", value)) return false;
        if (truth(value) && truth(arg(0))) return call(js(uiWarning), undefined(), {v8::Integer::New(isolate(), 12002)}, ignored);
        return set(receiver, "_uiComp", arg(0));
    }
    if (kind == UI_OPACITY_SET) return set(receiver, "_opacity", arg(0));
    if (kind == UI_OPACITY_GET) return get(receiver, "_node", value) && dynamic(value, "_getFinalOpacity", {}, other) && set(receiver, "_opacity", other) && get(receiver, "_opacity", result);
    if (kind == UI_LOCAL_GET) return get(receiver, "_localOpacity", result);
    if (kind == UI_LOCAL_SET) return set(receiver, "_localOpacity", arg(0)) && set(receiver, "colorDirty", v8::True(isolate())) && get(receiver, "_node", value) && set(value, "_colorDirty", v8::True(isolate())) && dynamic(value, "_setLocalOpacity", {arg(0)}, ignored);
    if (kind == VIEW_GET) return capture(1, name) && get(receiver, name, result);
    if (kind == VIEW_SET) return capture(1, name) && set(receiver, name, arg(0));
    if (kind == BUFFER_GET || kind == BUFFER_SET || kind == BIT_GET || kind == BIT_SET) {
        Value index, bit;
        if (!capture(1, name) || !capture(2, index) || !get(receiver, name, value)) return false;
        if (kind == BUFFER_GET) return get(value, index, result);
        if (kind == BUFFER_SET) return set(value, index, arg(0));
        int32_t number, mask;
        if (!capture(3, bit) || !get(value, index, other) || !other->Int32Value(context()).To(&number) || !bit->Int32Value(context()).To(&mask)) return false;
        if (kind == BIT_GET) {
            result = v8::Boolean::New(isolate(), (number & mask) != 0);
            return true;
        }
        // A compound assignment retains its selected typed-array reference.
        return set(value, index, v8::Integer::New(isolate(), truth(arg(0)) ? number | mask : number & ~mask));
    }
    if (kind == SCENE_CTOR) {
        Value nodePrototype, ctor, apply;
        if (!get(js(sceneNodeClass), "prototype", nodePrototype)) return false;
        if (!passive(nodePrototype, "_ctor", ctor) || !passive(ctor, "apply", apply) || !apply->StrictEquals(js(applyBuiltin))) return call(js(legacySceneCtor), receiver, arguments, result);
        if (!call(ctor, receiver, arguments, ignored)) return false;
        return set(receiver, "_inited", v8::False(isolate())) && set(receiver, "_renderSceneInternal", v8::Null(isolate())) && set(receiver, "_globalRef", v8::Null(isolate())) && set(receiver, "_prefabSyncedInLiveReload", v8::False(isolate()));
    }
    if (kind == SCENE_GLOBAL_GET) return dynamic(receiver, "getSceneGlobals", {}, result);
    if (kind == SCENE_GLOBAL_SET) return set(receiver, "_globalRef", arg(0)) && dynamic(receiver, "setSceneGlobals", {arg(0)}, ignored);
    if (kind == SCENE_RENDER_GET) {
        if (!get(receiver, "_renderSceneInternal", value)) return false;
        if (!truth(value) && (!dynamic(receiver, "getRenderScene", {}, value) || !set(receiver, "_renderSceneInternal", value))) return false;
        return get(receiver, "_renderSceneInternal", result);
    }
    if (kind == NODE_CTOR) {
        if (auto* native = se::internal::getPrivate(isolate(), receiver)) {
            if ((native->_getClass() == __jsb_cc_Node_class || native->_getClass() == __jsb_cc_Scene_class) && native->getPrivateData()) {
                auto* node = static_cast<cc::Node*>(native->getPrivateData());
                node->ensureRuntimeChildSignals();
                cc::bindings::rememberNativeNodeOwner(node);
            }
        }
        const auto extras = v8::Object::New(isolate());
        extras->CreateDataProperty(context(), key("editorOnly"), v8::True(isolate())).Check();
        if (!set(receiver, "__nativeRefs", v8::Object::New(isolate())) || !set(receiver, "_parentRef", v8::Null(isolate())) || !set(receiver, "__jsb_ref_id", undefined()) || !set(receiver, "_iN$t", v8::Null(isolate())) || !set(receiver, "__editorExtras__", extras)) return false;
        if (!get(js(legacy), "game", value)) return false;
        if (!value->IsNullOrUndefined()) {
            if (!get(value, "_isCloning", other)) return false;
            if (truth(other) && !set(receiver, "_components", v8::Array::New(isolate()))) return false;
        }
        return runtimeViews(receiver) && dynamic(receiver, "getScene", {}, value) && set(receiver, "_scene", value) && set(receiver, "_prefab", v8::Null(isolate())) && set(receiver, "_originalSceneId", key("")) && set(receiver, "_children", v8::Array::New(isolate())) && set(receiver, "_registeredNodeEventTypeMask", v8::Integer::New(isolate(), 0));
    }
    if (kind == CHILDREN_GET) return dynamic(receiver, "_getChildrenView", {}, result);
    if (kind == CHILDREN_SET) return dynamic(receiver, "_setChildrenView", {arg(0)}, ignored);
    if (kind == FIELD) {
        if (!capture(1, name) || !optional(receiver, "_isShellReleased", {}, value)) return false;
        const auto names = v8::Array::New(isolate(), 3);
        for (int i = 0; i < 3; ++i) names->CreateDataProperty(context(), i, key(fields[i + 2])).Check();
        bool releasedMath = false;
        if (truth(value)) {
            if (!get(names, "includes", method)) return false;
            if (method->StrictEquals(js(arrayIncludes)))
                releasedMath = name->StrictEquals(key("_lpos")) || name->StrictEquals(key("_lrot")) || name->StrictEquals(key("_lscale"));
            else {
                if (!call(method, names, {name}, value)) return false;
                releasedMath = truth(value);
            }
        }
        if (releasedMath) {
            if (!each(names, [&](Value field) { v8::String::Utf8Value text(isolate(), field); return dataField(receiver, *text, v8::Null(isolate())); }) || !mathViews(receiver)) return false;
        } else {
            const auto all = v8::Array::New(isolate(), 10);
            for (int i = 0; i < 10; ++i) all->CreateDataProperty(context(), i, key(fields[i])).Check();
            if (!each(all, [&](Value field) { v8::String::Utf8Value text(isolate(), field); return dataField(receiver, *text, v8::Null(isolate())); }) || !runtimeViews(receiver)) return false;
        }
        return get(receiver, name, result);
    }
    if (kind == COORDINATE_GET || kind == COORDINATE_SET) {
        Value values, offset, index, property;
        if (!capture(1, values) || !capture(2, offset) || !capture(3, index) || !add_native_pointer_values(offset, index, property)) return false;
        return kind == COORDINATE_GET ? get(values, property, result) : set(values, property, arg(0));
    }
    if (kind == COORDINATE_INSTALL) {
        Value view, values, offset;
        return capture(1, view) && capture(2, values) && capture(3, offset) && accessor(view, arg(0), COORDINATE_GET, COORDINATE_SET, {values, offset, arg(1)});
    }
    if (kind == VECTOR_GET || kind == VECTOR_SET) {
        if (!capture(1, value)) return false;
        if (kind == VECTOR_GET) {
            result = value;
            return true;
        }
        if (!truth(arg(0))) return true;
        if (!capture(2, other)) return false;
        return each(other, [&](Value coordinate) {
            Value component;
            v8::Local<v8::Name> property;
            return native_pointer_property_key(coordinate, property) && get(arg(0), coordinate, component) && set(value, property, component);
        });
    }
    if (kind == UI_TRANSFORM) return capture(1, value) && dynamic(value, "getComponent", {key("cc.UITransform")}, result);
    if (kind == MASKS_GET || kind == MASKS_SET) {
        Value state, current, previous, node;
        if (!capture(1, state)) return false;
        const auto array = state.As<v8::Array>();
        if (kind == MASKS_SET) {
            if (!array->Set(context(), 2, arg(0)).FromMaybe(false) || !input("_inputOrderRevision", {}, current)) return false;
            return array->Set(context(), 1, current).FromMaybe(false);
        }
        if (!input("_inputOrderRevision", {}, current) || !array->Get(context(), 1).ToLocal(&previous)) return false;
        if (!previous->StrictEquals(current)) {
            if (!array->Get(context(), 0).ToLocal(&node) || !input("_inputMasks", {node}, value) || !array->Set(context(), 2, value).FromMaybe(false) || !array->Set(context(), 1, current).FromMaybe(false)) return false;
        }
        return array->Get(context(), 2).ToLocal(&result);
    }
    if (kind == REATTACH) return true;
    if (!get(receiver, "node", value)) return false;
    if (kind == ENABLED) return input("_inputEnabled", {value}, result);
    if (kind == SET_ENABLED) return input("_setInputEnabled", {value, arg(0), arg(1)->IsUndefined() ? Value(v8::False(isolate())) : arg(1)}, ignored);
    return dynamic(value, "_destroyShellProcessor", {}, ignored);
}
bool run(Object data, Value receiver, const Arguments& arguments, Value& result) {
    Value value;
    if (!data->Get(context(), 0).ToLocal(&value)) return false;
    const auto kind = static_cast<Method>(value.As<v8::Int32>()->Value());
    if (kind == DIAGNOSTIC_ID) return diagnosticIDCall(data, arguments, result);
    if (kind == DIAGNOSTIC_ASSERT_FAILURE) return diagnosticAssertFailure(data, arguments, result);
    if (kind == DIAGNOSTIC_CALL || kind == DIAGNOSTIC_ASSERT) {
        Value state, field;
        return data->Get(context(), 1).ToLocal(&state) && data->Get(context(), 2).ToLocal(&field) && diagnosticCall(state, field, arguments, kind == DIAGNOSTIC_ASSERT, result);
    }
    if (kind == SCRIPT_COMPONENT_CONSTRUCT) return scriptComponentConstruct(data, arguments, result);
    if (kind >= PREFAB_CTOR && kind <= PREFAB_CONSTRUCT) return prefabCall(kind, data, receiver, arguments, result);
    if (kind >= COMPONENT_NAME_GET && kind <= COMPONENT_LOAD_STATE) return componentPublicCall(kind, data, receiver, arguments, result);
    if (kind >= CANVAS_RESIZE && kind <= CANVAS_LISTEN_SET) return canvasViewCall(kind, data, receiver, arguments, result);
    if (kind >= RENDERER_SHELL_PRE_DESTROY && kind <= GRAPHICS_MASK_SET) return rendererShellCleanup(kind, data, receiver, arguments, result);
    if (kind == COMPONENT_ACTIVATE) return activateComponent(arguments.empty() ? undefined() : arguments[0], undefined(), false);
    if (kind == NODE_ADD_COMPONENT || kind == NODE_ADD_REQUIRED) {
        Value setup;
        if (!data->Get(context(), 1).ToLocal(&setup)) return false;
        const auto argument = arguments.empty() ? undefined() : arguments[0];
        return kind == NODE_ADD_COMPONENT ? nodeAddComponent(setup, receiver, argument, result) : nodeRequiredComponent(setup, argument);
    }
    if (kind >= COMPONENT_RESTORE_SET && kind <= VALUE_TYPE_SET) return componentRestoreCall(kind, data, receiver, arguments, result);
    if (kind >= CAMERA_VIEW_GET && kind <= RECT_FACTORY) return cameraShellCall(kind, data, receiver, arguments, result);
    if (kind >= CAMERA_COORDINATE && kind <= COORDINATE_VECTOR_SET) return coordinateCall(kind, data, receiver, arguments, result);
    if (kind >= RENDERER_RESTORE && kind <= RENDERER_STRING_SET) return rendererRestoreCall(kind, data, receiver, arguments, result);
    if (kind >= VEC2_CONSTRUCT && kind <= VEC2_STATIC_STRICT_EQUALS) return vec2ConstructorCall(kind, data, receiver, arguments, result);
    if (kind >= VEC3_CONSTRUCT && kind <= VEC3_STATIC_STRICT_EQUALS) return vec3ValueCall(kind, data, receiver, arguments, result);
    if (kind == VEC3_STATIC_OPERATION) return vec3StaticCall(data, arguments, result);
    if (kind == VEC3_INTERPOLATION) return vec3InterpolationCall(data, arguments, result);
    if (kind >= SPRITE_PUBLIC_GET && kind <= SPRITE_PUBLIC_REFRESH) return spritePublicCall(kind, data, receiver, arguments, result);
    if (kind >= LABEL_PUBLIC_GET && kind <= LABEL_PUBLIC_EMPTY_GET) return labelPublicCall(kind, data, receiver, arguments, result);
    if (kind >= GRAPHICS_PUBLIC_GET && kind <= GRAPHICS_PUBLIC_WARN) return graphicsPublicCall(kind, data, receiver, arguments, result);
    if (kind == COMPONENT_SNAPSHOT && componentRestore.isObject()) return restoreSnapshot(receiver, result);
    return runBody(data, receiver, arguments, result);
}
void initialize() {
    if (!methodKey.IsEmpty()) return;
    methodKey.Reset(isolate(), v8::Private::New(isolate(), key("cc.node.runtime.method")));
    diagnosticFormattingKey.Reset(isolate(), v8::Private::New(isolate(), key("cc.diagnostic.formatting")));
    directorConstructorKey.Reset(isolate(), v8::Private::New(isolate(), key("cc.director.constructor")));
    rootPoolViewKey.Reset(isolate(), v8::Private::New(isolate(), key("cc.root.pool.views")));
    rootFactoryViewKey.Reset(isolate(), v8::Private::New(isolate(), key("cc.root.factory.views")));
    Value object, method, prototype;
    context()->Global()->Get(context(), key("Reflect")).ToLocal(&object);
    for (const auto& entry : {std::pair<const char*, se::Value*>{"get", &reflectGet}, {"set", &reflectSet}, {"construct", &reflectConstruct}, {"isExtensible", &reflectExtensible}, {"preventExtensions", &reflectPreventExtensions}}) {
        get(object, entry.first, method);
        root(method, *entry.second);
    }
    get(object, "getPrototypeOf", method);
    root(method, reflectPrototype);
    v8::Local<v8::Function> allocator;
    if (!v8::Function::New(context(), [](const v8::FunctionCallbackInfo<v8::Value>&) {}).ToLocal(&allocator)) return;
    root(allocator, directorAllocator);
    get(context()->Global(), "Function", object);
    get(object, "prototype", prototype);
    get(prototype, "apply", method);
    root(method, applyBuiltin);
    get(prototype, "call", method);
    root(method, callBuiltin);
    get(context()->Global(), "Boolean", method);
    root(method, booleanBuiltin);
    get(context()->Global(), "Object", object);
    get(object, "prototype", prototype);
    root(prototype, objectPrototype);
    get(object, "defineProperty", method);
    root(method, defineProperty);
    get(context()->Global(), "Array", object);
    get(object, "prototype", prototype);
    get(prototype, "forEach", method);
    root(method, arrayForEach);
    get(prototype, "includes", method);
    root(method, arrayIncludes);
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        nativeMethods.clear();
        strictMethods.clear();
        for (auto& value : runtimeGetters) value.setUndefined();
        for (auto* value : {&sharedProcessor, &processorConstructor, &uiProperties, &vec3, &quat, &valueType, &reflectGet, &reflectSet, &reflectConstruct, &defineProperty, &objectPrototype, &arrayForEach, &arrayIncludes, &legacy, &nodeCtorFunction, &viewNodeClass, &classRegistry, &serializationState, &uiWarning, &applyBuiltin, &sceneNodeClass, &legacySceneCtor, &componentState, &uiSize, &uiVec2, &uiValueType, &callBuiltin, &booleanBuiltin, &fieldCleanup, &originalClassTest, &originalAttrsGet, &originalInheritance, &originalValue, &reflectPrototype, &directorAllocator, &componentColor, &componentRect, &componentValueType, &controlMetadata, &controlEmitEvents, &cloneRuntime, &cloneCleanup, &cloneValueDescriptor, &cloneNestedCallback, &cloneChildrenCallback, &colorBindings, &colorWrites, &maskFieldGet, &maskFieldSet, &renderEntityClass, &spriteFrameGet, &spriteFrameSet, &materialViews, &assetManagement, &releaseTemps, &schedulerRuntime, &schedulerClass, &directorScheduler, &nativeDirector, &directorRootView, &sceneLoading}) value->setUndefined();
        for (auto* value : {&componentClasses, &componentRestore, &componentRestoreScope}) value->setUndefined();
        nativeAnonymousClass = 0;
        fieldCleanupJIT = true;
        nativeWindowResizeReady = false;
        nativeWindowResizeForced = false;
        nativeUILayoutSignals = false;
        nativeComponentCleanup = false;
        nativeObjectCleanup = false;
        nativeCanvasView = false;
        prefabRuntime.setUndefined();
        cloneDefaultFactories.setUndefined();
        cloneDefaultMath.setUndefined();
        cloneDefaultRecords.setUndefined();
        cloneUIClass.setUndefined();
        cloneUIFactories.setUndefined();
        cloneComponentFactories.setUndefined();
        cc::Prefab::setDataChangedCallback(nullptr);
        cc::Prefab::setScriptRuntime(nullptr);
        directorServices.setUndefined();
        reflectExtensible.setUndefined();
        reflectPreventExtensions.setUndefined();
        builtinPipelineRuntime.setUndefined();
        diagnosticState.setUndefined();
        diagnosticErrorMapURL.Reset();
        directorConstructorKey.Reset();
        rootPoolViewKey.Reset();
        rootFactoryViewKey.Reset();
        for (auto& entry : rootFactoryTypes) {
            entry.constructor.setUndefined();
            entry.initialize.setUndefined();
            entry.destroy.setUndefined();
            entry.type = nullptr;
        }
        methodKey.Reset();
        diagnosticFormattingKey.Reset();
    });
}
} // namespace

void remember_native_geometry_view(se::Object* prototype, se::Object* fields) {
    if (nativeGeometryViews.empty()) se::ScriptEngine::getInstance()->addBeforeCleanupHook([] { nativeGeometryViews.clear(); });
    NativeGeometryView view;
    view.prototype.setObject(prototype, true);
    if (fields) {
        Value constructor;
        if (!prototype->_getJSObject()->Get(context(), key("constructor")).ToLocal(&constructor)) return;
        root(constructor, view.constructor);
        view.source.setObject(fields, true);
        const auto snapshot = v8::Object::New(isolate()), source = fields->_getJSObject();
        v8::Local<v8::Array> names;
        if (!source->GetOwnPropertyNames(context()).ToLocal(&names)) return;
        for (uint32_t i = 0; i < names->Length(); ++i) {
            Value name, value;
            if (!names->Get(context(), i).ToLocal(&name) || !source->Get(context(), name).ToLocal(&value) || !snapshot->CreateDataProperty(context(), name.As<v8::Name>(), value).FromMaybe(false)) return;
        }
        root(snapshot, view.fields);
    }
    nativeGeometryViews.push_back(std::move(view));
}
void observe_native_pipeline_script(int scriptId, const char* source, size_t length) {
    const std::string_view text(source, length);
    const auto registerCleanup = [] {
        if (builtinPipelineObserverCleanup) return;
        builtinPipelineObserverCleanup = true;
        se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
            builtinPipelineScripts.clear();
            geometryScripts.clear();
            builtinPipelineObserverCleanup = false;
        });
    };
    if (length == 2542977 || length == 2543689 || length == 2546495 || length == 2546988 || length == 2547411 || length == 2548281 || length == 2548540 || length == 2549731 || length == 2550823 || length == 2551837 || length == 2553517 || length == 2555237 || length == 2556709 || length == 2557185 || length == 2558036 || length == 2558242 || length == 2558311 || length == 2558453 || length == 2558862) {
        uint64_t sdkHash = UINT64_C(14695981039346656037);
        for (const unsigned char byte : text) sdkHash = (sdkHash ^ byte) * UINT64_C(1099511628211);
        if (sdkHash == UINT64_C(0x6d9f9024845785a0) || sdkHash == UINT64_C(0x2236eee8246f7e6e) || sdkHash == UINT64_C(0xe8d0000677e73f77) || sdkHash == UINT64_C(0x2f17e74f48173bb3) || sdkHash == UINT64_C(0x90755000c20b4c74) || sdkHash == UINT64_C(0x4de5eadd8d1f086d) || sdkHash == UINT64_C(0x28b23faac124844a) || sdkHash == UINT64_C(0xce0831e534ab469f) || sdkHash == UINT64_C(0xbb2c95b0197dfe8b) || sdkHash == UINT64_C(0x7345789d3d19cd85) || sdkHash == UINT64_C(0x164e39d397a702bb) || sdkHash == UINT64_C(0xc6aa283b47fca24d) || sdkHash == UINT64_C(0xfbdeec044c6414f9) || sdkHash == UINT64_C(0xf8919e245d23cd6f) || sdkHash == UINT64_C(0xf1d21fa1ad2d70e1) || sdkHash == UINT64_C(0x5f506ddb40ca623e) || sdkHash == UINT64_C(0x7e6a755571a92aaa) || sdkHash == UINT64_C(0xba36312a95a9ca36) || sdkHash == UINT64_C(0xb0105fa8b1067e22)) {
            registerCleanup();
            geometryScripts.push_back(scriptId);
        }
    }
    const auto begin = text.find("System.register(\"chunks:///_virtual/builtin-pipeline.js\"");
    if (begin == std::string_view::npos) return;
    const auto next = text.find("\nSystem.register(", begin + 1);
    const auto module = text.substr(begin, next == std::string_view::npos ? text.size() - begin : next - begin);
    uint64_t hash = UINT64_C(14695981039346656037);
    size_t count = 0;
    for (const unsigned char byte : module) {
        hash = (hash ^ byte) * UINT64_C(1099511628211);
        ++count;
    }
    // This identifies the whole bundled implementation, including its free
    // helpers. A familiar method name alone must not select native behavior.
    if (count != 71991 || hash != UINT64_C(0x77f5b694dde43128)) return;
    registerCleanup();
    const auto position = [&](size_t end, int& line, int& column) {
        line = column = 0;
        for (size_t i = 0; i < end;) {
            const auto byte = static_cast<unsigned char>(source[i]);
            if (byte == '\r' || byte == '\n') {
                if (byte == '\r' && i + 1 < end && source[i + 1] == '\n') ++i;
                ++i;
                ++line;
                column = 0;
                continue;
            }
            unsigned count = byte < 128 ? 1 : byte >= 194 && byte < 224 ? 2
                                          : byte < 240 && byte >= 224   ? 3
                                          : byte >= 240 && byte <= 244  ? 4
                                                                        : 0;
            if (!count || i + count > end) return false;
            for (unsigned j = 1; j < count; ++j)
                if ((static_cast<unsigned char>(source[i + j]) & 192U) != 128U) return false;
            if (count >= 3) {
                const auto second = static_cast<unsigned char>(source[i + 1]);
                if ((byte == 224 && second < 160) || (byte == 237 && second >= 160) || (byte == 240 && second < 144) || (byte == 244 && second >= 144)) return false;
            }
            if (count == 3 && byte == 226 && static_cast<unsigned char>(source[i + 1]) == 128 && (static_cast<unsigned char>(source[i + 2]) == 168 || static_cast<unsigned char>(source[i + 2]) == 169)) {
                ++line;
                column = 0;
            } else
                column += count == 4 ? 2 : 1;
            i += count;
        }
        return true;
    };
    BuiltinScriptRange range{scriptId};
    if (position(begin, range.beginLine, range.beginColumn) && position(next == std::string_view::npos ? length : next, range.endLine, range.endColumn)) builtinPipelineScripts.push_back(range);
}

bool remember_native_root_factories() {
    const std::array<se::Class*, 6> classes{{__jsb_cc_scene_Model_class, __jsb_cc_scene_DirectionalLight_class, __jsb_cc_scene_SphereLight_class, __jsb_cc_scene_SpotLight_class, __jsb_cc_scene_PointLight_class, __jsb_cc_scene_RangedDirectionalLight_class}};
    for (size_t index = 0; index < classes.size(); ++index) {
        auto* type = classes[index];
        if (!type) return false;
        auto& entry = rootFactoryTypes[index];
        entry.type = type;
        se::Value constructor;
        if (!type->getProto()->getProperty("constructor", &constructor) || !constructor.isObject() || !constructor.toObject()->isFunction()) return false;
        entry.constructor.setObject(constructor.toObject(), true);
        se::Value initialize, destroy;
        if (!type->getProto()->getProperty("initialize", &initialize) || !type->getProto()->getProperty("destroy", &destroy)) return false;
        entry.initialize = std::move(initialize);
        entry.destroy = std::move(destroy);
    }
    return true;
}
bool is_native_frame_callback_bridge(se::Object* callback) {
    return callback && geometryMethod(callback->_getJSObject(), "(receiver,method,argument,hasArgument,failed)=>invokeScriptEvent(()=>{if(failed)throwmethod;Reflect.apply(method,receiver,hasArgument?[argument]:[]);})");
}
bool adapt_native_model_constructor(se::Object* receiver, se::Object* method, bool& handled) {
    handled = false;
    Value data, kind, ignored;
    if (!receiver || !method || !tagged(method->_getJSObject(), data)) return true;
    if (!data->IsArray() || !data.As<v8::Array>()->Get(context(), 0).ToLocal(&kind) || !kind->StrictEquals(v8::Integer::New(isolate(), MODEL_VIEW_CTOR))) return true;
    handled = true;
    return run(data.As<v8::Object>(), receiver->_getJSObject(), {}, ignored);
}
bool install_native_pool_lifecycle(se::Object* manager, se::Object* shrink, se::Value* update, se::Value* shrinkManager) {
    initialize();
    const auto instance = manager->_getJSObject();
    const auto prototype = instance->GetPrototype();
    if (!prototype->IsObject() || prototype->IsProxy()) return true;
    const auto owner = prototype.As<v8::Object>(), snapshot = v8::Object::New(isolate());
    const struct {
        const char* name;
        Method kind;
        const char* source;
    } entries[]{
        {"addContainer", CONTAINER_ADD, "addContainer(pool){if(pool._poolHandle!==-1)return;pool._poolHandle=this._pools.length;this._pools.push(pool);}"},
        {"removeContainer", CONTAINER_REMOVE, "removeContainer(pool){if(pool._poolHandle===-1)return;this._pools[this._pools.length-1]._poolHandle=pool._poolHandle;fastRemoveAt$2(this._pools,pool._poolHandle);pool._poolHandle=-1;}"},
    };
    for (const auto& entry : entries) {
        Value descriptor, original;
        if (!owner->GetOwnPropertyDescriptor(context(), key(entry.name)).ToLocal(&descriptor)) return false;
        if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "value", original) || !geometryMethod(original, entry.source)) continue;
        if (!snapshot->CreateDataProperty(context(), key(entry.name), descriptor).FromMaybe(false) || !installMember(owner, snapshot, entry.name, entry.kind, 1, false, NO_SETTER, {instance, shrink->_getJSObject()}, true, true)) return false;
    }
    const struct {
        const char* name;
        Method kind;
        int length;
        const char* source;
        se::Value* selected;
    } adapters[]{
        {"update", FRAME_MAINTENANCE_UPDATE, 1, "dt=>callNativeEvent(()=>jsb.Director._frameMaintenance(0,dt))", update},
        {"tryShrink", FRAME_MAINTENANCE_SHRINK, 0, "()=>callNativeEvent(()=>jsb.Director._frameMaintenance(1))", shrinkManager},
    };
    for (const auto& adapter : adapters) {
        Value descriptor, original, selected;
        if (!instance->GetOwnPropertyDescriptor(context(), key(adapter.name)).ToLocal(&descriptor)) return false;
        if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "value", original) || !geometryMethod(original, adapter.source)) continue;
        if (!snapshot->CreateDataProperty(context(), key(adapter.name), descriptor).FromMaybe(false) || !installMember(instance, snapshot, adapter.name, adapter.kind, adapter.length, false, NO_SETTER, {}, false, false, true)) return false;
        if (adapter.selected && adapter.selected->isObject() && original->StrictEquals(js(*adapter.selected)) && passiveProperty(instance, key(adapter.name), "value", selected) && !selected->StrictEquals(original)) root(selected, *adapter.selected);
    }
    Value pools;
    if (!passiveProperty(instance, key("_pools"), "value", pools) || !pools->IsArray()) return true;
    const auto list = pools.As<v8::Array>();
    for (uint32_t index = 0; index < list->Length(); ++index) {
        Value pool;
        if (!list->Get(context(), index).ToLocal(&pool) || !installPoolDestroy(instance, pool, shrink->_getJSObject())) return false;
    }
    return true;
}
bool register_native_node_runtime_method(se::Object* owner, const char* name, bool (*function)(se::State&), bool instance, bool (*receiverCheck)(se::Object*)) {
    initialize();
    se::Value method;
    if (!owner->getProperty(name, &method) || !method.isObject()) return false;
    nativeMethods.push_back({se::Value(method.toObject(), true), function, instance, receiverCheck});
    return true;
}
bool configure_native_node_runtime(Object metadata, Value& constructor) {
    initialize();
    Value value;
    for (const auto& entry : {std::pair<const char*, se::Value*>{"processor", &sharedProcessor}, {"ui", &uiProperties}, {"vec3", &vec3}, {"quat", &quat}, {"valueType", &valueType}}) {
        if (!get(metadata, entry.first, value) || !value->IsFunction()) return fail("Invalid Node runtime metadata");
        root(value, *entry.second);
    }
    if (!get(metadata, "legacy", value) || !value->IsObject()) return fail("Invalid Node legacy namespace");
    root(value, legacy);
    v8::Local<v8::Function> target, trap;
    if (!v8::Function::New(
             context(), [](const v8::FunctionCallbackInfo<v8::Value>&) { fail("Class constructor NodeEventProcessor requires new"); }, {}, 1)
             .ToLocal(&target) ||
        !v8::Function::New(context(), constructTrap, {}, 3, v8::ConstructorBehavior::kThrow).ToLocal(&trap)) return false;
    target->SetName(key("NodeEventProcessor"));
    const auto prototype = v8::Object::New(isolate()), handler = v8::Object::New(isolate());
    Value sharedPrototype;
    if (!get(js(sharedProcessor), "prototype", sharedPrototype) || !prototype->SetPrototype(context(), sharedPrototype).FromMaybe(false) || !target->SetPrototype(context(), js(sharedProcessor)).FromMaybe(false)) return false;
    if (!target->DefineOwnProperty(context(), key("prototype"), prototype, static_cast<v8::PropertyAttribute>(v8::ReadOnly | v8::DontEnum | v8::DontDelete)).FromMaybe(false) || !handler->CreateDataProperty(context(), key("construct"), trap).FromMaybe(false)) return false;
    v8::Local<v8::Proxy> proxy;
    if (!v8::Proxy::New(context(), target, handler).ToLocal(&proxy) || !prototype->DefineOwnProperty(context(), key("constructor"), proxy, v8::DontEnum).FromMaybe(false)) return false;
    const struct {
        const char* name;
        Method method;
        int length;
    } methods[]{{"setEnabled", SET_ENABLED, 1}, {"reattach", REATTACH, 0}, {"destroy", DESTROY, 0}};
    for (const auto& entry : methods) {
        if (!make(entry.method, entry.name, entry.length, {}, value) || !prototype->DefineOwnProperty(context(), key(entry.name), value, static_cast<v8::PropertyAttribute>(0)).FromMaybe(false)) return false;
    }
    if (!make(ENABLED, "get", 0, {}, value)) return false;
    v8::PropertyDescriptor enabled(value, undefined());
    enabled.set_configurable(true);
    if (!prototype->DefineProperty(context(), key("isEnabled"), enabled).FromMaybe(false)) return false;
    for (size_t i = 0; i < runtimeGetters.size(); ++i) {
        if (!make(FIELD, "", 0, {key(fields[i])}, value)) return false;
        root(value, runtimeGetters[i]);
    }
    root(proxy, processorConstructor);
    const auto runtime = v8::Object::New(isolate()), getters = v8::Object::New(isolate());
    for (size_t i = 0; i < runtimeGetters.size(); ++i) getters->CreateDataProperty(context(), key(fields[i]), js(runtimeGetters[i])).Check();
    runtime->CreateDataProperty(context(), key("getters"), getters).Check();
    runtime->CreateDataProperty(context(), key("processor"), proxy).Check();
    if (!make(NODE_CTOR, "", 1, {}, value, true) || !runtime->CreateDataProperty(context(), key("ctor"), value).FromMaybe(false)) return false;
    root(value, nodeCtorFunction);
    constructor = runtime;
    return true;
}
bool configure_native_node_runtime_accessors(Object metadata) {
    if (!processorConstructor.isObject()) return true;
    const auto prototype = __jsb_cc_Node_proto->_getJSObject();
    for (const auto& entry : {std::pair<const char*, const char*>{"nodeCtor", "_ctor"}, {"children", "_children"}}) {
        Value expected, current, original, selected, configurable, enumerable, writable, method;
        if (!get(metadata, entry.first, expected)) return false;
        if (!expected->IsObject()) continue;
        if (!prototype->GetOwnPropertyDescriptor(context(), key(entry.second)).ToLocal(&current)) return false;
        if (!current->IsObject() || !get(current, "configurable", configurable) || !configurable->IsTrue()) continue;
        const bool ctor = std::string(entry.first) == "nodeCtor";
        if (!own(expected.As<v8::Object>(), ctor ? "value" : "get", original) || !own(current.As<v8::Object>(), ctor ? "value" : "get", selected) || !original->StrictEquals(selected)) continue;
        if (!get(current, "enumerable", enumerable)) return false;
        if (ctor) {
            method = js(nodeCtorFunction);
            if (!get(current, "writable", writable)) return false;
            v8::PropertyDescriptor descriptor(method, truth(writable));
            descriptor.set_configurable(true);
            descriptor.set_enumerable(truth(enumerable));
            if (!prototype->DefineProperty(context(), key(entry.second), descriptor).FromMaybe(false)) return false;
        } else {
            Value setter, expectedSetter;
            if (!own(expected.As<v8::Object>(), "set", expectedSetter) || !own(current.As<v8::Object>(), "set", setter) || !setter->StrictEquals(expectedSetter)) continue;
            if (!make(CHILDREN_GET, "get", 0, {}, method) || !make(CHILDREN_SET, "set", 1, {}, setter)) return false;
            v8::PropertyDescriptor descriptor(method, setter);
            descriptor.set_configurable(true);
            descriptor.set_enumerable(truth(enumerable));
            if (!prototype->DefineProperty(context(), key(entry.second), descriptor).FromMaybe(false)) return false;
        }
    }
    return true;
}
bool installScriptComponentConstructor(Value setup, Object packet) {
    Value type, prototype, handlerMethod, applyMethod, current, original, writable, enumerable, configurable;
    if (!get(setup, "type", type) || !type->IsFunction() || !get(type, "prototype", prototype) || !prototype->IsObject()) return false;
    const auto handler = v8::Object::New(isolate());
    v8::Local<v8::Proxy> proxy;
    if (!make(SCRIPT_COMPONENT_CONSTRUCT, "construct", 3, {setup}, handlerMethod) ||
        !make(BASE_CONSTRUCTOR_CALL, "apply", 3, {key("Component")}, applyMethod) ||
        !handler->CreateDataProperty(context(), key("construct"), handlerMethod).FromMaybe(false) ||
        !handler->CreateDataProperty(context(), key("apply"), applyMethod).FromMaybe(false) ||
        !v8::Proxy::New(context(), type.As<v8::Object>(), handler).ToLocal(&proxy)) return false;
    if (!prototype.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("constructor")).ToLocal(&current)) return false;
    if (current->IsObject() && own(current.As<v8::Object>(), "value", original) && original->StrictEquals(type)) {
        if (!get(current, "writable", writable) || !get(current, "enumerable", enumerable) || !get(current, "configurable", configurable)) return false;
        v8::PropertyDescriptor descriptor(proxy, truth(writable));
        descriptor.set_enumerable(truth(enumerable));
        descriptor.set_configurable(truth(configurable));
        if (!prototype.As<v8::Object>()->DefineProperty(context(), key("constructor"), descriptor).FromMaybe(false)) return false;
    }
    for (const char* name : {"ids", "names"}) {
        Value registry;
        if (!get(setup, name, registry) || !get(registry, "cc.Component", current)) return false;
        if (current->StrictEquals(type) && !set(registry, "cc.Component", proxy)) return false;
    }
    Value runtime;
    if (!get(js(componentState), "legacy", runtime) || !get(runtime, "Component", current)) return false;
    if (current->StrictEquals(type) && !set(runtime, "Component", proxy)) return false;
    return packet->CreateDataProperty(context(), key("Component"), proxy).FromMaybe(false);
}
bool configure_native_node_views(Object metadata, Value& response) {
    response = undefined();
    Value setup, prototype, descriptors, type, statics, value;
    if (!get(metadata, "canvasView", setup)) return false;
    if (setup->IsObject()) {
        initialize();
        Value runtime;
        if (!get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject() || !get(setup, "legacy", runtime)) return false;
        const auto proto = prototype.As<v8::Object>(), snapshot = descriptors.As<v8::Object>();
        if (!installMember(proto, snapshot, "_onResizeCamera", CANVAS_RESIZE, 0, false, NO_SETTER, {runtime}, true, true) ||
            !installMember(proto, snapshot, "_syncCanvasView", CANVAS_SYNC_VIEW, 1, false, NO_SETTER, {runtime}, true, true) ||
            !accessor(proto, key("_viewListening"), CANVAS_LISTEN_GET, CANVAS_LISTEN_SET, {})) return false;
        nativeCanvasView = true;
    }
    if (!get(metadata, "cameraViews", setup)) return false;
    if (setup->IsObject()) {
        initialize();
        Value properties, visibility = undefined();
        if (!get(setup, "properties", properties) || !properties->IsObject()) return false;
        const auto packet = v8::Object::New(isolate());
        v8::Local<v8::Array> names;
        if (!properties.As<v8::Object>()->GetOwnPropertyNames(context()).ToLocal(&names)) return false;
        for (uint32_t i = 0; i < names->Length(); ++i) {
            Value name, original, property, method;
            if (!names->Get(context(), i).ToLocal(&name) || !get(properties, name, original)) return false;
            if (name->StrictEquals(key("_depth")) || name->StrictEquals(key("_stencil")))
                property = original;
            else if (name->StrictEquals(key("_visibility")))
                property = visibility;
            else {
                const auto descriptor = v8::Object::New(isolate());
                if (!copyEnumerable(original, descriptor) || !make(CAMERA_VIEW_GET, "get", 0, {setup, name}, method, false, true) || !set(descriptor, "get", method)) return false;
                Value setter;
                if (!get(original, "set", setter)) return false;
                if (!setter->IsUndefined() && (!make(CAMERA_VIEW_SET, "set", 1, {setup, name}, method, false, true) || !set(descriptor, "set", method))) return false;
                property = descriptor;
            }
            if (name->StrictEquals(key("visibility"))) visibility = property;
            if (!packet->CreateDataProperty(context(), name.As<v8::Name>(), property).FromMaybe(false)) return false;
        }
        response = packet;
    }
    if (!get(metadata, "cameraCoordinates", setup)) return false;
    if (setup->IsObject()) {
        Value vector, vectorDescriptors, matrix, matrixDescriptors, methods;
        if (!get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject() || !get(setup, "methods", methods) || !get(setup, "vector", vector) || !vector->IsObject() || !get(setup, "vectorDescriptors", vectorDescriptors) || !vectorDescriptors->IsObject()) return false;
        if (!get(setup, "matrix", matrix)) return false;
        const auto runtime = v8::Object::New(isolate());
        Value buffer;
        if (!get(setup, "buffer", buffer) || !set(runtime, "buffer", buffer) || !set(runtime, "vector", vector) || !set(runtime, "matrix", matrix)) return false;
        for (const char* name : {"screenPointToRay", "screenToWorld", "worldToScreen", "worldMatrixToScreen"}) {
            if (std::strcmp(name, "worldMatrixToScreen") == 0 && !matrix->IsObject()) continue;
            Value backend;
            if (!get(methods, name, backend) || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), name, RENDER_CAMERA_COORDINATE, std::strcmp(name, "screenPointToRay") == 0 ? 3 : std::strcmp(name, "worldMatrixToScreen") == 0 ? 4
                                                                                                                                                                                                                                                        : 2,
                                                               false, NO_SETTER, {runtime, key(name), backend}, false, true, false, name)) return false;
        }
        if (!installMember(vector.As<v8::Object>(), vectorDescriptors.As<v8::Object>(), "set", COORDINATE_VECTOR_SET, 4, false, NO_SETTER, {}, true, true)) return false;
        if (matrix->IsObject() && (!get(setup, "matrixDescriptors", matrixDescriptors) || !matrixDescriptors->IsObject() || !installMember(matrix.As<v8::Object>(), matrixDescriptors.As<v8::Object>(), "set", COORDINATE_VECTOR_SET, 17, false, NO_SETTER, {v8::Integer::New(isolate(), 16)}, true, true))) return false;
    }
    if (!get(metadata, "cameraMethods", setup)) return false;
    if (setup->IsObject()) {
        if (!get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject()) return false;
        const auto proto = prototype.As<v8::Object>(), snapshot = descriptors.As<v8::Object>();
        for (const char* name : {"_createCamera", "_onTargetTextureChanged", "_restoreNativeProperties", "_onCameraCreated"})
            if (!installMember(proto, snapshot, name, CAMERA_SHELL_METHOD, 0, false, NO_SETTER, {setup, key(name)}, false, true)) return false;
        for (const char* name : {"postProcess", "usePostProcess"}) {
            const auto field = std::string("_") + name;
            if (!installMember(proto, snapshot, name, CAMERA_POST_GET, 0, true, CAMERA_POST_SET, {key(name), key(field.c_str())}, true, true)) return false;
        }
        Value vector;
        if (!get(setup, "vector", vector)) return false;
        if (vector->IsFunction()) {
            Value temporary, geometry, ray, rayDescriptors, rayPrototype, rayPrototypeDescriptors;
            if (!coordinateVector(vector, {}, temporary)) return false;
            for (const char* name : {"screenPointToRay", "worldToScreen", "screenToWorld", "convertToUINode"}) {
                const int length = std::strcmp(name, "screenPointToRay") == 0 || std::strcmp(name, "convertToUINode") == 0 ? 3 : 2;
                if (!installMember(proto, snapshot, name, CAMERA_COORDINATE, length, false, NO_SETTER, {setup, key(name), temporary}, true, true)) return false;
            }
            if (!get(setup, "geometry", geometry) || !get(geometry, "Ray", ray) || !ray->IsObject() || !get(setup, "rayDescriptors", rayDescriptors) || !rayDescriptors->IsObject() || !get(ray, "prototype", rayPrototype) || !rayPrototype->IsObject() || !get(setup, "rayPrototypeDescriptors", rayPrototypeDescriptors) || !rayPrototypeDescriptors->IsObject()) return false;
            if (!installMember(ray.As<v8::Object>(), rayDescriptors.As<v8::Object>(), "create", CAMERA_RAY_CREATE, 0, false, NO_SETTER, {setup, ray}, true, true) || !installMember(rayPrototype.As<v8::Object>(), rayPrototypeDescriptors.As<v8::Object>(), "type", CAMERA_RAY_TYPE, 0, true, NO_SETTER, {}, true, true)) return false;
        }
    }
    if (!get(metadata, "componentClasses", setup)) return false;
    if (setup->IsObject()) {
        initialize();
        root(setup, componentClasses);
        const auto packet = v8::Object::New(isolate());
        for (const auto& entry : {std::pair<const char*, Method>{"direct", COMPONENT_CLASS_DIRECT}, {"assert", COMPONENT_CLASS_ASSERT}}) {
            Value original, body, proxy;
            if (!get(setup, entry.first, original) || !make(entry.second, "", 1, {}, body, true) || !publicUtilityProxy(original, body, proxy) || !tagAssetMethod(original, entry.second, {}) || !packet->CreateDataProperty(context(), key(entry.first), proxy).FromMaybe(false)) return false;
        }
        response = packet;
    }
    if (!get(metadata, "renderSceneView", setup)) return false;
    if (setup->IsObject()) {
        initialize();
        Value descriptor, getter;
        if (!get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject() || !get(descriptors, "mainLight", descriptor) || !get(descriptor, "get", getter)) return false;
        if (functionSource(getter, "get(){returnthis.getMainLight();}", true) && !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "mainLight", RENDER_SCENE_MAIN_GET, 0, true, NO_SETTER, {}, true, true, false, "get")) return false;
    }
    if (!get(metadata, "mathViews", setup)) return false;
    if (setup->IsObject()) {
        initialize();
        Value types;
        if (!get(setup, "vec2", prototype) || !prototype->IsObject() || !get(setup, "vec2Descriptors", descriptors) || !descriptors->IsObject() || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "set", VEC2_SET_VALUE, 2, false, NO_SETTER, {}, true, true) || !get(setup, "types", types)) return false;
        Value values;
        if (!get(setup, "setValues", values)) return false;
        if (values->IsObject()) {
            int index = 0;
            if (!each(values, [&](Value type) {
                    Value owner, object, method, snapshot;
                    if (!get(type, "prototype", owner) || !owner->IsObject() || !objectMethod("getOwnPropertyDescriptors", object, method) || !call(method, object, {owner}, snapshot) || !snapshot->IsObject()) return false;
                    const int length = index == 2 ? 2 : index == 1 ? 4
                                                                   : 3;
                    return installMember(owner.As<v8::Object>(), snapshot.As<v8::Object>(), "set", VALUE_TYPE_SET, length, false, NO_SETTER, {v8::Integer::New(isolate(), index++)}, true, true);
                })) return false;
        }
        if (!each(types, [&](Value entry) {
                Value owner, snapshot, fields;
                if (!get(entry, "prototype", owner) || !owner->IsObject() || !get(entry, "descriptors", snapshot) || !snapshot->IsObject() || !get(entry, "fields", fields) || !installMember(owner.As<v8::Object>(), snapshot.As<v8::Object>(), "_data", MATH_DATA, 0, false, NO_SETTER, {}, false, true, false, "_data")) return false;
                uint32_t index = 0;
                return each(fields, [&](Value name) {
                    if (!name->IsString()) return false;
                    v8::String::Utf8Value field(isolate(), name);
                    return installMember(owner.As<v8::Object>(), snapshot.As<v8::Object>(), *field, MATH_FIELD_GET, 0, true, MATH_FIELD_SET, {v8::Integer::NewFromUnsigned(isolate(), index++)}, false, true);
                });
            })) return false;
    }
    if (!get(metadata, "renderPipelineNamespace", setup)) return false;
    if (setup->IsObject()) {
        initialize();
        Value source, support, nativeSupport;
        if (!get(setup, "source", source) || !source->IsObject() || source->IsProxy() || !get(setup, "support", support) || !make(FRAMEWORK_FLOAT_SUPPORT, "supportsR32FloatTexture", 1, {support}, nativeSupport, true)) return false;
        const auto owner = v8::Object::New(isolate()), packet = v8::Object::New(isolate()), runtime = v8::Object::New(isolate());
        if (!owner->SetPrototype(context(), source.As<v8::Object>()->GetPrototype()).FromMaybe(false)) return false;
        v8::Local<v8::Array> names;
        if (!source.As<v8::Object>()->GetPropertyNames(context(), v8::KeyCollectionMode::kOwnOnly, v8::ALL_PROPERTIES, v8::IndexFilter::kIncludeIndices, v8::KeyConversionMode::kKeepNumbers).ToLocal(&names)) return false;
        for (uint32_t i = 0; i < names->Length(); ++i) {
            Value name, descriptor, data, writable, enumerable, configurable, getter, setter;
            if (!names->Get(context(), i).ToLocal(&name) || !name->IsName() || !source.As<v8::Object>()->GetOwnPropertyDescriptor(context(), name.As<v8::Name>()).ToLocal(&descriptor) || !descriptor->IsObject() || !get(descriptor, "enumerable", enumerable) || !get(descriptor, "configurable", configurable)) return false;
            const auto original = descriptor.As<v8::Object>();
            const bool replaced = name->StrictEquals(key("supportsR32FloatTexture"));
            if (own(original, "value", data)) {
                if (!get(descriptor, "writable", writable)) return false;
                v8::PropertyDescriptor property(replaced ? nativeSupport : data, truth(writable));
                property.set_enumerable(truth(enumerable));
                property.set_configurable(truth(configurable));
                if (!owner->DefineProperty(context(), name.As<v8::Name>(), property).FromMaybe(false)) return false;
            } else {
                if (!get(descriptor, "get", getter) || !get(descriptor, "set", setter)) return false;
                if (replaced && !make(CONSTANT_GET, "get supportsR32FloatTexture", 0, {nativeSupport}, getter)) return false;
                v8::PropertyDescriptor property(getter, setter);
                property.set_enumerable(truth(enumerable));
                property.set_configurable(truth(configurable));
                if (!owner->DefineProperty(context(), name.As<v8::Name>(), property).FromMaybe(false)) return false;
            }
        }
        if (!call(js(reflectExtensible), undefined(), {source}, value) || (!truth(value) && !call(js(reflectPreventExtensions), undefined(), {owner}, value))) return false;
        for (const auto* name : {"types", "events", "camera", "render", "forward", "geometry", "assert", "warn"})
            if (!get(setup, name, value) || !runtime->CreateDataProperty(context(), key(name), value).FromMaybe(false)) return false;
        // Keep the verified loader closure with the private pipeline service.
        // Later user overrides must not be called to discover internal enums.
        Value loaderSystem, loaderGet;
        if (passiveProperty(context()->Global(), key("System"), "value", loaderSystem) && loaderSystem->IsObject() && !loaderSystem->IsProxy() && passiveProperty(loaderSystem, key("get"), "value", loaderGet) && functionSource(loaderGet, "function(id){varload=this[REGISTRY][id];if(load&&load.e===null&&!load.E){if(load.er)returnnull;returnload.n;}}", true, "src/system.bundle.js")) {
            if (!runtime->CreateDataProperty(context(), key("loaderSystem"), loaderSystem).FromMaybe(false) || !runtime->CreateDataProperty(context(), key("loaderGet"), loaderGet).FromMaybe(false)) return false;
        }
        if (!runtime->CreateDataProperty(context(), key("pipeline"), owner).FromMaybe(false) || !packet->CreateDataProperty(context(), key("pipeline"), owner).FromMaybe(false)) return false;
        root(runtime, builtinPipelineRuntime);
        response = packet;
    }
    if (!get(metadata, "directorServices", setup)) return false;
    if (setup->IsObject()) {
        initialize();
        const auto services = v8::Object::New(isolate());
        for (const auto* name : {"oneOff", "lifecycle", "reusable", "iterator", "start", "update", "late"}) {
            if (!get(setup, name, value) || !services->CreateDataProperty(context(), key(name), value).FromMaybe(false)) return false;
        }
        root(services, directorServices);
    }
    if (!get(metadata, "idGeneratorBootstrap", value)) return false;
    if (truth(value)) {
        initialize();
        const auto packet = v8::Object::New(isolate());
        if (!make(ID_BOOTSTRAP, "createGlobal", 2, {}, value) || !packet->CreateDataProperty(context(), key("create"), value).FromMaybe(false)) return false;
        response = packet;
    }
    if (!get(metadata, "directorConstructor", setup)) return false;
    if (!setup->IsObject() && !get(metadata, "directorBootstrap", setup)) return false;
    if (setup->IsObject()) {
        initialize();
        Value cached;
        if (!get(setup, "type", type) || !type->IsFunction() || !type.As<v8::Object>()->GetPrivate(context(), directorConstructorKey.Get(isolate())).ToLocal(&cached)) return false;
        if (cached->IsProxy()) {
            const auto packet = v8::Object::New(isolate());
            if (!packet->CreateDataProperty(context(), key("director"), cached).FromMaybe(false)) return false;
            response = packet;
        } else {
            const auto construction = v8::Object::New(isolate());
            for (const auto* name : {"component", "activator", "utilities", "scheduler"}) {
                if (!get(setup, name, value) || !construction->CreateDataProperty(context(), key(name), value).FromMaybe(false)) return false;
            }
            Value owner, templateValue, invoker, method, current;
            if (!get(setup, "componentReset", owner) || !owner->IsObject() || !own(owner.As<v8::Object>(), "value", method) || !construction->CreateDataProperty(context(), key("unschedule"), method).FromMaybe(false)) return false;
            if (!get(setup, "activatorReset", owner) || !owner->IsObject() || !own(owner.As<v8::Object>(), "value", method) || !construction->CreateDataProperty(context(), key("reset"), method).FromMaybe(false) || !get(setup, "template", templateValue)) return false;
            if (templateValue->IsObject()) {
                for (const auto* name : {"oneOff", "lifecycle", "iterator"}) {
                    if (!get(setup, name, value) || !construction->CreateDataProperty(context(), key(name), value).FromMaybe(false)) return false;
                }
                for (const auto& entry : {std::pair<const char*, const char*>{"startInvoker", "start"}, {"updateInvoker", "update"}, {"lateUpdateInvoker", "late"}}) {
                    if (!get(templateValue, entry.first, invoker) || !get(invoker, "_invoke", method) || !construction->CreateDataProperty(context(), key(entry.second), method).FromMaybe(false)) return false;
                    if (std::string(entry.second) == "update") {
                        if (!call(js(reflectPrototype), undefined(), {invoker}, owner) || !get(owner, "constructor", value) || !construction->CreateDataProperty(context(), key("reusable"), value).FromMaybe(false)) return false;
                    }
                }
            } else {
                if (!directorServices.isObject()) return fail("Director bootstrap services are unavailable");
                for (const auto* name : {"oneOff", "lifecycle", "reusable", "iterator", "start", "update", "late"}) {
                    if (!get(js(directorServices), name, value) || !construction->CreateDataProperty(context(), key(name), value).FromMaybe(false)) return false;
                }
            }
            if (!get(setup, "type", type) || !type->IsFunction() || !get(type, "prototype", prototype) || !prototype->IsObject()) return false;
            const auto handler = v8::Object::New(isolate()), packet = v8::Object::New(isolate());
            Value constructTrap, applyTrap;
            v8::Local<v8::Proxy> proxy;
            if (!make(DIRECTOR_CONSTRUCT, "construct", 3, {construction}, constructTrap) || !make(DIRECTOR_CONSTRUCTOR_CALL, "apply", 3, {}, applyTrap) || !handler->CreateDataProperty(context(), key("construct"), constructTrap).FromMaybe(false) || !handler->CreateDataProperty(context(), key("apply"), applyTrap).FromMaybe(false) || !v8::Proxy::New(context(), type.As<v8::Object>(), handler).ToLocal(&proxy)) return false;
            if (!prototype.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("constructor")).ToLocal(&current)) return false;
            Value original, writable, enumerable, configurable;
            if (current->IsObject() && own(current.As<v8::Object>(), "value", original) && original->StrictEquals(type)) {
                if (!get(current, "writable", writable) || !get(current, "enumerable", enumerable) || !get(current, "configurable", configurable)) return false;
                v8::PropertyDescriptor descriptor(proxy, truth(writable));
                descriptor.set_enumerable(truth(enumerable));
                descriptor.set_configurable(truth(configurable));
                if (!prototype.As<v8::Object>()->DefineProperty(context(), key("constructor"), descriptor).FromMaybe(false)) return false;
            }
            if (!packet->CreateDataProperty(context(), key("director"), proxy).FromMaybe(false)) return false;
            if (!type.As<v8::Object>()->SetPrivate(context(), directorConstructorKey.Get(isolate()), proxy).FromMaybe(false)) return false;
            response = packet;
        }
    }
    if (!get(metadata, "poolConstructor", setup)) return false;
    if (setup->IsObject()) {
        initialize();
        Value parent, manager;
        if (!get(setup, "type", type) || !get(setup, "parent", parent) || !get(setup, "manager", manager)) return false;
        constexpr const char* POOL_CONSTRUCTOR_SOURCE = R"JS(classPoolextendsScalableContainer{constructor(ctor,elementsPerBatch,dtor,shrinkThreshold){super();this._freePool=[];this._ctor=ctor;this._dtor=dtor||null;this._elementsPerBatch=Math.max(elementsPerBatch,1);this._shrinkThreshold=shrinkThreshold?max$9(shrinkThreshold,1):this._elementsPerBatch;this._nextAvail=this._elementsPerBatch-1;for(leti=0;i<this._elementsPerBatch;++i){this._freePool.push(ctor());}}alloc(){if(this._nextAvail<0){this._freePool.length=this._elementsPerBatch;for(leti=0;i<this._elementsPerBatch;i++){this._freePool[i]=this._ctor();}this._nextAvail=this._elementsPerBatch-1;}returnthis._freePool[this._nextAvail--];}free(obj){this._freePool[++this._nextAvail]=obj;}freeArray(objs){this._freePool.length=this._nextAvail+1;Array.prototype.push.apply(this._freePool,objs);this._nextAvail+=objs.length;}tryShrink(){constfreeObjectNumber=this._nextAvail+1;if(freeObjectNumber<=this._shrinkThreshold){return;}letobjectNumberToShrink=0;if(freeObjectNumber>>1>=this._shrinkThreshold){objectNumberToShrink=freeObjectNumber>>1;}else{objectNumberToShrink=Math.floor((freeObjectNumber-this._shrinkThreshold+1)/2);}if(this._dtor){for(leti=this._nextAvail-objectNumberToShrink+1;i<=this._nextAvail;++i){this._dtor(this._freePool[i]);}}this._nextAvail-=objectNumberToShrink;this._freePool.length=this._nextAvail+1;}destroy(){constdtor=arguments.length>0?arguments[0]:null;if(dtor){warnID(14100);}constreadDtor=dtor||this._dtor;if(readDtor){for(leti=0;i<=this._nextAvail;i++){readDtor(this._freePool[i]);}}this._freePool.length=0;this._nextAvail=-1;super.destroy();}})JS";
        constexpr const char* CONTAINER_SOURCE = "classScalableContainer{constructor(){this._poolHandle=-1;scalableContainerManager.addContainer(this);}destroy(){scalableContainerManager.removeContainer(this);}}";
        if (geometryMethod(type, POOL_CONSTRUCTOR_SOURCE) && geometryMethod(parent, CONTAINER_SOURCE) && passiveProperty(type, key("prototype"), "value", prototype) && prototype->IsObject()) {
            Value constructTrap, applyTrap, descriptor, original, writable, enumerable, configurable, shrink;
            const auto handler = v8::Object::New(isolate()), packet = v8::Object::New(isolate());
            v8::Local<v8::Proxy> proxy;
            if (!make(POOL_CONSTRUCT, "construct", 3, {setup}, constructTrap) || !make(BASE_CONSTRUCTOR_CALL, "apply", 3, {key("Pool")}, applyTrap) || !handler->CreateDataProperty(context(), key("construct"), constructTrap).FromMaybe(false) || !handler->CreateDataProperty(context(), key("apply"), applyTrap).FromMaybe(false) || !v8::Proxy::New(context(), type.As<v8::Object>(), handler).ToLocal(&proxy)) return false;
            if (!prototype.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("constructor")).ToLocal(&descriptor)) return false;
            if (descriptor->IsObject() && own(descriptor.As<v8::Object>(), "value", original) && original->StrictEquals(type)) {
                if (!get(descriptor, "writable", writable) || !get(descriptor, "enumerable", enumerable) || !get(descriptor, "configurable", configurable)) return false;
                v8::PropertyDescriptor replacement(proxy, truth(writable));
                replacement.set_enumerable(truth(enumerable));
                replacement.set_configurable(truth(configurable));
                if (!prototype.As<v8::Object>()->DefineProperty(context(), key("constructor"), replacement).FromMaybe(false)) return false;
            }
            if (!get(prototype, "tryShrink", shrink)) return false;
            se::Value managerView, shrinkView;
            se::internal::jsToSeValue(isolate(), manager, &managerView);
            se::internal::jsToSeValue(isolate(), shrink, &shrinkView);
            if (!managerView.isObject() || !shrinkView.isObject() || !install_native_pool_lifecycle(managerView.toObject(), shrinkView.toObject(), nullptr, nullptr) || !packet->CreateDataProperty(context(), key("type"), proxy).FromMaybe(false)) return false;
            response = packet;
        }
    }
    if (!get(metadata, "instantiateRuntime", setup)) return false;
    if (setup->IsObject()) {
        initialize();
        root(setup, cloneRuntime);
        root(v8::Array::New(isolate()), cloneCleanup);
        const auto property = v8::Object::New(isolate());
        property->CreateDataProperty(context(), key("value"), undefined()).Check();
        property->CreateDataProperty(context(), key("enumerable"), v8::False(isolate())).Check();
        property->CreateDataProperty(context(), key("writable"), v8::False(isolate())).Check();
        property->CreateDataProperty(context(), key("configurable"), v8::True(isolate())).Check();
        root(property, cloneValueDescriptor);
        Value original, originalClone, body, proxy, cloned, owner, current;
        if (!make(CLONE_NESTED, "nativeNestedClone", 2, {}, value)) return false;
        root(value, cloneNestedCallback);
        if (!make(CLONE_CHILDREN, "nativeCloneChildren", 1, {}, value)) return false;
        root(value, cloneChildrenCallback);
        if (!get(setup, "original", original) || !get(original, "_clone", originalClone) || !make(CLONE_INSTANTIATE, "instantiate", 2, {}, body, true) || !publicUtilityProxy(original, body, proxy) || !make(CLONE_DO_INSTANTIATE, "doInstantiate", 2, {}, body, true) || !publicUtilityProxy(originalClone, body, cloned) || !set(original, "_clone", cloned)) return false;
        if (!get(setup, "legacy", owner) || !get(owner, "instantiate", current)) return false;
        if (current->StrictEquals(original) && !set(owner, "instantiate", proxy)) return false;
        response = proxy;
    }
    if (!get(metadata, "eventHandlerConstructor", setup)) return false;
    if (setup->IsObject()) {
        initialize();
        Value constructTrap, applyTrap, current, original, writable, enumerable, configurable, registry;
        if (!get(setup, "handler", type) || !type->IsFunction() || !get(type, "prototype", prototype) || !prototype->IsObject()) return false;
        const auto handler = v8::Object::New(isolate());
        v8::Local<v8::Proxy> proxy;
        if (!make(EVENT_HANDLER_CONSTRUCT, "construct", 3, {}, constructTrap) || !make(BASE_CONSTRUCTOR_CALL, "apply", 3, {key("EventHandler")}, applyTrap) || !handler->CreateDataProperty(context(), key("construct"), constructTrap).FromMaybe(false) || !handler->CreateDataProperty(context(), key("apply"), applyTrap).FromMaybe(false) || !v8::Proxy::New(context(), type.As<v8::Object>(), handler).ToLocal(&proxy)) return false;
        if (!prototype.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("constructor")).ToLocal(&current)) return false;
        if (current->IsObject() && own(current.As<v8::Object>(), "value", original) && original->StrictEquals(type)) {
            if (!get(current, "writable", writable) || !get(current, "enumerable", enumerable) || !get(current, "configurable", configurable)) return false;
            v8::PropertyDescriptor descriptor(proxy, truth(writable));
            descriptor.set_enumerable(truth(enumerable));
            descriptor.set_configurable(truth(configurable));
            if (!prototype.As<v8::Object>()->DefineProperty(context(), key("constructor"), descriptor).FromMaybe(false)) return false;
        }
        for (const char* name : {"ids", "names"}) {
            if (!get(setup, name, registry) || !get(registry, "cc.ClickEvent", current)) return false;
            if (current->StrictEquals(type) && !set(registry, "cc.ClickEvent", proxy)) return false;
        }
        if (!set(setup, "handler", proxy) || !configureControlEvents(setup)) return false;
        response = proxy;
    }
    if (!get(metadata, "classQueryExports", setup)) return false;
    if (setup->IsObject()) {
        initialize();
        Value ids, names, filter, functions, original;
        if (!get(setup, "ids", ids) || !ids->IsObject() || !get(setup, "names", names) || !names->IsObject() || !get(setup, "filterTemp", filter) || !get(setup, "functions", functions)) return false;
        const auto packet = v8::Object::New(isolate());
        for (const char* name : {"getClassById", "getClassByName", "getClassId", "getClassName"}) {
            if (!make(PUBLIC_CLASS_QUERY, name, std::string_view(name) == "getClassId" ? 2 : 1, {key(name), ids, names, filter}, value, true)) return false;
            if (functions->IsObject() && (!get(functions, name, original) || !publicUtilityProxy(original, value, value))) return false;
            if (!packet->CreateDataProperty(context(), key(name), value).FromMaybe(false)) return false;
        }
        response = packet;
    }
    if (!get(metadata, "validityExport", setup)) return false;
    if (setup->IsObject()) {
        initialize();
        Value owner, expected, descriptor, current, actual, writable, enumerable, configurable;
        if (!get(setup, "legacy", owner) || !owner->IsObject() || !get(setup, "method", expected) || !get(setup, "descriptor", descriptor) || !descriptor->IsObject() || !owner.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("isValid")).ToLocal(&current) || !make(PUBLIC_VALIDITY, "isValid", 2, {}, value, true) || !publicUtilityProxy(expected, value, value)) return false;
        if (current->IsObject() && own(current.As<v8::Object>(), "value", actual) && actual->StrictEquals(expected)) {
            if (!get(descriptor, "writable", writable) || !get(descriptor, "enumerable", enumerable) || !get(descriptor, "configurable", configurable)) return false;
            v8::PropertyDescriptor property(value, truth(writable));
            property.set_enumerable(truth(enumerable));
            property.set_configurable(truth(configurable));
            if (!owner.As<v8::Object>()->DefineProperty(context(), key("isValid"), property).FromMaybe(false)) return false;
        }
        response = value;
    }
    if (!get(metadata, "vector3", setup)) return false;
    if (setup->IsObject()) {
        initialize();
        Value base, factory, statics, legacyObject, body, constructTrap, applyTrap, current, registry;
        if (!get(setup, "type", type) || !get(setup, "base", base) || !get(type, "prototype", prototype) || !prototype->IsObject() ||
            !get(setup, "descriptors", descriptors) || !descriptors->IsObject() || !get(setup, "statics", statics) || !statics->IsObject()) return false;
        Value publicType = type;
        if (!get(setup, "ids", registry)) return false;
        if (registry->IsObject()) {
            const auto handler = v8::Object::New(isolate());
            v8::Local<v8::Proxy> proxy;
            if (!make(VEC3_CONSTRUCT, "construct", 3, {base}, constructTrap) || !make(BASE_CONSTRUCTOR_CALL, "apply", 3, {key("Vec3")}, applyTrap) ||
                !handler->CreateDataProperty(context(), key("construct"), constructTrap).FromMaybe(false) || !handler->CreateDataProperty(context(), key("apply"), applyTrap).FromMaybe(false) ||
                !v8::Proxy::New(context(), type.As<v8::Object>(), handler).ToLocal(&proxy)) return false;
            if (!prototype.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("constructor")).ToLocal(&current)) return false;
            Value original, writable, enumerable, configurable;
            if (current->IsObject() && own(current.As<v8::Object>(), "value", original) && original->StrictEquals(type)) {
                if (!get(current, "writable", writable) || !get(current, "enumerable", enumerable) || !get(current, "configurable", configurable)) return false;
                v8::PropertyDescriptor property(proxy, truth(writable));
                property.set_enumerable(truth(enumerable));
                property.set_configurable(truth(configurable));
                if (!prototype.As<v8::Object>()->DefineProperty(context(), key("constructor"), property).FromMaybe(false)) return false;
            }
            publicType = proxy;
        }
        const Arguments captures{publicType, base};
        for (const auto& entry : {std::pair<const char*, int>{"angle", 2}, {"signedAngle", 3}, {"slerp", 4}, {"transformQuat", 3}}) {
            const auto state = v8::Array::New(isolate());
            const bool slerp = std::strcmp(entry.first, "slerp") == 0;
            const bool signedAngle = std::strcmp(entry.first, "signedAngle") == 0;
            for (unsigned index = 0; index < (slerp ? 3U : signedAngle ? 1U
                                                                       : 0U);
                 ++index) {
                Value cache;
                if (!construct(publicType, {}, publicType, cache) || !state->CreateDataProperty(context(), index, cache).FromMaybe(false)) return false;
            }
            if (slerp) {
                const auto quaternion = v8::Object::New(isolate());
                for (const auto* field : {"x", "y", "z", "w"})
                    if (!set(quaternion, field, v8::Number::New(isolate(), 0))) return false;
                if (!state->CreateDataProperty(context(), 3, quaternion).FromMaybe(false)) return false;
            }
            if (!installMember(type.As<v8::Object>(), statics.As<v8::Object>(), entry.first, VEC3_INTERPOLATION, entry.second, false, NO_SETTER, {publicType, base, key(entry.first), state}, true, false, slerp || signedAngle, slerp || signedAngle ? "" : nullptr)) return false;
        }
        for (const auto& entry : {std::pair<const char*, int>{"copy", 2}, {"add", 3}, {"subtract", 3}, {"multiply", 3}, {"divide", 3}, {"multiplyScalar", 3}, {"scaleAndAdd", 4}, {"lerp", 4}, {"normalize", 2}, {"dot", 2}, {"cross", 3}, {"len", 1}, {"lengthSqr", 1}, {"project", 3}, {"projectOnPlane", 3}, {"generateOrthogonal", 2}})
            if (!installMember(type.As<v8::Object>(), statics.As<v8::Object>(), entry.first, VEC3_STATIC_OPERATION, entry.second, false, NO_SETTER, {publicType, base, key(entry.first)}, true, true)) return false;
        for (const auto& entry : {std::pair<const char*, Method>{"clone", VEC3_CLONE}, {"equals", VEC3_EQUALS}, {"strictEquals", VEC3_STRICT_EQUALS}})
            if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), entry.first, entry.second, entry.second == VEC3_CLONE ? 0 : 1, false, NO_SETTER, captures, true, true)) return false;
        if (!installMember(type.As<v8::Object>(), statics.As<v8::Object>(), "equals", VEC3_STATIC_EQUALS, 2, false, NO_SETTER, captures, true, true) ||
            !installMember(type.As<v8::Object>(), statics.As<v8::Object>(), "strictEquals", VEC3_STATIC_STRICT_EQUALS, 2, false, NO_SETTER, captures, true, true) ||
            !get(setup, "factory", factory) || !make(VEC3_FACTORY, "v3", 3, captures, body, true) || !publicUtilityProxy(factory, body, value) ||
            !get(setup, "legacy", legacyObject) || !set(legacyObject, "Vec3", publicType) || !set(legacyObject, "v3", value)) return false;
        const auto packet = v8::Object::New(isolate());
        if (!packet->CreateDataProperty(context(), key("type"), publicType).FromMaybe(false) || !packet->CreateDataProperty(context(), key("factory"), value).FromMaybe(false)) return false;
        for (const auto* name : {"ids", "names"}) {
            if (!get(setup, name, registry)) return false;
            if (registry->IsUndefined()) continue;
            if (!get(registry, "cc.Vec3", current)) return false;
            if (current->StrictEquals(type) && !set(registry, "cc.Vec3", publicType)) return false;
        }
        response = packet;
    }
    if (!get(metadata, "vec2Constructor", setup)) return false;
    if (setup->IsObject()) {
        initialize();
        Value base, constructTrap, applyTrap, current, registry, legacyObject, factory, body;
        if (!get(setup, "type", type) || !get(setup, "base", base) || !get(type, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject()) return false;
        const auto proto = prototype.As<v8::Object>(), snapshot = descriptors.As<v8::Object>();
        const auto handler = v8::Object::New(isolate()), packet = v8::Object::New(isolate());
        v8::Local<v8::Proxy> proxy;
        if (!make(VEC2_CONSTRUCT, "construct", 3, {base}, constructTrap) || !make(BASE_CONSTRUCTOR_CALL, "apply", 3, {key("Vec2")}, applyTrap) || !handler->CreateDataProperty(context(), key("construct"), constructTrap).FromMaybe(false) || !handler->CreateDataProperty(context(), key("apply"), applyTrap).FromMaybe(false) || !v8::Proxy::New(context(), type.As<v8::Object>(), handler).ToLocal(&proxy)) return false;
        if (!tagAssetMethod(handler, VEC2_CONSTRUCT, {})) return false;
        if (!installMember(proto, snapshot, "clone", VEC2_CLONE, 0, false, NO_SETTER, {proxy}, true, true) || !installMember(proto, snapshot, "set", VEC2_SET_VALUE, 2, false, NO_SETTER, {}, true, true)) return false;
        // Older shells have no static descriptor declaration and retain their
        // lexical equals receiver. Upgrade the comparison family together.
        Value statics;
        if (!get(setup, "statics", statics)) return false;
        if (statics->IsObject()) {
            if (!installMember(proto, snapshot, "equals", VEC2_EQUALS, 1, false, NO_SETTER, {proxy}, true, true) || !installMember(proto, snapshot, "strictEquals", VEC2_STRICT_EQUALS, 1, false, NO_SETTER, {proxy}, true, true) ||
                !installMember(type.As<v8::Object>(), statics.As<v8::Object>(), "equals", VEC2_STATIC_EQUALS, 2, false, NO_SETTER, {proxy}, true, true) || !installMember(type.As<v8::Object>(), statics.As<v8::Object>(), "strictEquals", VEC2_STATIC_STRICT_EQUALS, 2, false, NO_SETTER, {proxy}, true, true)) return false;
        }
        if (!proto->GetOwnPropertyDescriptor(context(), key("constructor")).ToLocal(&current)) return false;
        Value original, writable, enumerable, configurable;
        if (current->IsObject() && own(current.As<v8::Object>(), "value", original) && original->StrictEquals(type)) {
            if (!get(current, "writable", writable) || !get(current, "enumerable", enumerable) || !get(current, "configurable", configurable)) return false;
            v8::PropertyDescriptor descriptor(proxy, truth(writable));
            descriptor.set_enumerable(truth(enumerable));
            descriptor.set_configurable(truth(configurable));
            if (!proto->DefineProperty(context(), key("constructor"), descriptor).FromMaybe(false)) return false;
        }
        if (!get(setup, "factory", factory) || !make(VEC2_FACTORY, "v2", 2, {proxy}, body, true) || !publicUtilityProxy(factory, body, value) || !packet->CreateDataProperty(context(), key("type"), proxy).FromMaybe(false) || !packet->CreateDataProperty(context(), key("factory"), value).FromMaybe(false) || !get(setup, "legacy", legacyObject) || !set(legacyObject, "Vec2", proxy) || !set(legacyObject, "v2", value)) return false;
        for (const auto* name : {"ids", "names"}) {
            if (!get(setup, name, registry) || !get(registry, "cc.Vec2", current)) return false;
            if (current->StrictEquals(type) && !set(registry, "cc.Vec2", proxy)) return false;
        }
        response = packet;
    }
    if (!get(metadata, "rectConstructor", setup)) return false;
    if (setup->IsObject()) {
        initialize();
        Value base, constructTrap, applyTrap, current, registry, legacyObject, factory, body;
        if (!get(setup, "type", type) || !get(setup, "base", base) || !get(type, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject()) return false;
        root(base, componentValueType);
        const auto proto = prototype.As<v8::Object>(), snapshot = descriptors.As<v8::Object>();
        if (!installMember(proto, snapshot, "clone", RECT_CLONE, 0, false, NO_SETTER, {}, true, true) || !installMember(proto, snapshot, "set", RECT_SET_VALUE, 4, false, NO_SETTER, {}, true, true) || !installMember(proto, snapshot, "equals", RECT_EQUALS, 1, false, NO_SETTER, {}, true, true)) return false;
        const auto handler = v8::Object::New(isolate()), packet = v8::Object::New(isolate());
        v8::Local<v8::Proxy> proxy;
        if (!make(RECT_CONSTRUCT, "construct", 3, {base}, constructTrap) || !make(BASE_CONSTRUCTOR_CALL, "apply", 3, {key("Rect")}, applyTrap) || !handler->CreateDataProperty(context(), key("construct"), constructTrap).FromMaybe(false) || !handler->CreateDataProperty(context(), key("apply"), applyTrap).FromMaybe(false) || !v8::Proxy::New(context(), type.As<v8::Object>(), handler).ToLocal(&proxy)) return false;
        root(proxy, componentRect);
        if (!proto->GetOwnPropertyDescriptor(context(), key("constructor")).ToLocal(&current)) return false;
        Value original, writable, enumerable, configurable;
        if (current->IsObject() && own(current.As<v8::Object>(), "value", original) && original->StrictEquals(type)) {
            if (!get(current, "writable", writable) || !get(current, "enumerable", enumerable) || !get(current, "configurable", configurable)) return false;
            v8::PropertyDescriptor descriptor(proxy, truth(writable));
            descriptor.set_enumerable(truth(enumerable));
            descriptor.set_configurable(truth(configurable));
            if (!proto->DefineProperty(context(), key("constructor"), descriptor).FromMaybe(false)) return false;
        }
        if (!get(setup, "factory", factory) || !make(RECT_FACTORY, "rect", 0, {proxy}, body, true) || !publicUtilityProxy(factory, body, value) || !packet->CreateDataProperty(context(), key("type"), proxy).FromMaybe(false) || !packet->CreateDataProperty(context(), key("factory"), value).FromMaybe(false) || !get(setup, "legacy", legacyObject) || !set(legacyObject, "Rect", proxy) || !set(legacyObject, "rect", value)) return false;
        for (const auto* name : {"ids", "names"}) {
            if (!get(setup, name, registry) || !get(registry, "cc.Rect", current)) return false;
            if (current->StrictEquals(type) && !set(registry, "cc.Rect", proxy)) return false;
        }
        response = packet;
    }
    if (!get(metadata, "colorConstructor", setup)) return false;
    if (setup->IsObject()) {
        initialize();
        Value values, base, constructTrap, applyTrap, current, registry, legacyObject;
        if (!get(setup, "values", values) || !configureComponentValues(values) || !get(values, "color", type) || !get(values, "base", base) || !get(type, "prototype", prototype)) return false;
        const auto handler = v8::Object::New(isolate()), packet = v8::Object::New(isolate());
        v8::Local<v8::Proxy> proxy;
        if (!make(COLOR_CONSTRUCT, "construct", 3, {base}, constructTrap) || !make(BASE_CONSTRUCTOR_CALL, "apply", 3, {key("Color")}, applyTrap) || !handler->CreateDataProperty(context(), key("construct"), constructTrap).FromMaybe(false) || !handler->CreateDataProperty(context(), key("apply"), applyTrap).FromMaybe(false) || !v8::Proxy::New(context(), type.As<v8::Object>(), handler).ToLocal(&proxy)) return false;
        root(proxy, componentColor);
        if (!prototype.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("constructor")).ToLocal(&current)) return false;
        Value original, writable, enumerable, configurable;
        if (current->IsObject() && own(current.As<v8::Object>(), "value", original) && original->StrictEquals(type)) {
            if (!get(current, "writable", writable) || !get(current, "enumerable", enumerable) || !get(current, "configurable", configurable)) return false;
            v8::PropertyDescriptor descriptor(proxy, truth(writable));
            descriptor.set_enumerable(truth(enumerable));
            descriptor.set_configurable(truth(configurable));
            if (!prototype.As<v8::Object>()->DefineProperty(context(), key("constructor"), descriptor).FromMaybe(false)) return false;
        }
        if (!make(COLOR_FACTORY, "color", 4, {proxy}, value, true) || !packet->CreateDataProperty(context(), key("type"), proxy).FromMaybe(false) || !packet->CreateDataProperty(context(), key("factory"), value).FromMaybe(false) || !get(setup, "legacy", legacyObject) || !set(legacyObject, "Color", proxy) || !set(legacyObject, "color", value)) return false;
        for (const auto* name : {"ids", "names"}) {
            if (!get(setup, name, registry) || !get(registry, "cc.Color", current)) return false;
            if (current->StrictEquals(type) && !set(registry, "cc.Color", proxy)) return false;
        }
        response = packet;
    }
    if (!get(metadata, "baseConstructor", setup)) return false;
    if (setup->IsObject()) {
        initialize();
        Value generator, constructTrap, applyTrap, current;
        if (!get(setup, "type", type) || !type->IsFunction() || !get(type, "prototype", prototype) || !prototype->IsObject() || !get(setup, "idGenerator", generator)) return false;
        const auto handler = v8::Object::New(isolate()), packet = v8::Object::New(isolate());
        v8::Local<v8::Proxy> proxy;
        if (!make(BASE_CONSTRUCT, "construct", 3, {generator}, constructTrap) || !make(BASE_CONSTRUCTOR_CALL, "apply", 3, {key(truth(generator) ? "IDGenerator" : "System")}, applyTrap) || !handler->CreateDataProperty(context(), key("construct"), constructTrap).FromMaybe(false) || !handler->CreateDataProperty(context(), key("apply"), applyTrap).FromMaybe(false) || !v8::Proxy::New(context(), type.As<v8::Object>(), handler).ToLocal(&proxy)) return false;
        if (!prototype.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("constructor")).ToLocal(&current)) return false;
        Value original, writable, enumerable, configurable;
        if (current->IsObject() && own(current.As<v8::Object>(), "value", original) && original->StrictEquals(type)) {
            if (!get(current, "writable", writable) || !get(current, "enumerable", enumerable) || !get(current, "configurable", configurable)) return false;
            v8::PropertyDescriptor descriptor(proxy, truth(writable));
            descriptor.set_enumerable(truth(enumerable));
            descriptor.set_configurable(truth(configurable));
            if (!prototype.As<v8::Object>()->DefineProperty(context(), key("constructor"), descriptor).FromMaybe(false)) return false;
        }
        if (!packet->CreateDataProperty(context(), key("type"), proxy).FromMaybe(false)) return false;
        response = packet;
    }
    if (!get(metadata, "windowResizeState", setup)) return false;
    if (setup->IsObject()) {
        initialize();
        Value state, mark;
        if (!get(setup, "state", state) || !state->IsObject() || !get(state, "force", value) || !get(setup, "mark", mark)) return false;
        nativeWindowResizeForced = truth(value);
        if (!accessor(state, key("force"), WINDOW_RESIZE_GET, WINDOW_RESIZE_SET, {}) || !tagAssetMethod(mark, WINDOW_RESIZE_MARK, {state})) return false;
        nativeWindowResizeReady = true;
    }
    if (!get(metadata, "windowResizeFunction", value)) return false;
    if (truth(value) && nativeWindowResizeReady) {
        const auto packet = v8::Object::New(isolate());
        if (!make(WINDOW_RESIZE_MARK, "forceResizeAllWindows", 0, {}, value, true, true) || !packet->CreateDataProperty(context(), key("forceResize"), value).FromMaybe(false)) return false;
        response = packet;
    }
    if (!get(metadata, "renderFramework", setup)) return false;
    if (setup->IsObject()) {
        initialize();
        Value force, data, identity;
        if (!get(setup, "state", force)) return false;
        if (!force->IsObject()) {
            if (!get(setup, "force", value) || !tagged(value, data)) return false;
            if (!data->IsArray() || !get(data, v8::Integer::New(isolate(), 1), force) || !force->IsObject()) return true;
        }
        const auto state = v8::Object::New(isolate()), packet = v8::Object::New(isolate());
        if (!state->CreateDataProperty(context(), key("force"), force).FromMaybe(false) || !state->CreateDataProperty(context(), key("editor"), v8::Null(isolate())).FromMaybe(false) || !state->CreateDataProperty(context(), key("windows"), v8::Array::New(isolate())).FromMaybe(false)) return false;
        const struct {
            const char* field;
            const char* name;
            Method method;
            int length;
        } methods[] = {{"forceResize", "forceResizeAllWindows", FRAMEWORK_FORCE, 0}, {"setEditor", "setEditorPipelineSettings", FRAMEWORK_SET_EDITOR, 1}, {"getEditor", "getEditorPipelineSettings", FRAMEWORK_GET_EDITOR, 0}, {"defaultResize", "defaultWindowResize", FRAMEWORK_DEFAULT_RESIZE, 4}, {"dispatchResize", "dispatchResizeEvents", FRAMEWORK_RESIZE, 3}};
        for (const auto& method : methods)
            if (!make(method.method, method.name, method.length, {setup, state}, value, true) || !packet->CreateDataProperty(context(), key(method.field), value).FromMaybe(false)) return false;
        if (!get(setup, "supportIdentity", identity)) return false;
        if (identity->IsObject() && (!get(identity, "method", value) || !tagAssetMethod(value, FRAMEWORK_FLOAT_SUPPORT, {identity}))) return false;
        response = packet;
    }
    if (!get(metadata, "directorEvents", setup)) return false;
    if (setup->IsObject()) {
        initialize();
        Value owner, native;
        if (!get(setup, "director", owner) || !owner->IsObject() || !get(setup, "native", native) || !get(setup, "type", type) || !get(setup, "descriptors", descriptors) || !descriptors->IsObject()) return false;
        const struct {
            const char* name;
            Method method;
            int length;
            bool arrow;
        } events[]{
            {"on", DIRECTOR_EVENT_ON, 4, false}, {"off", DIRECTOR_EVENT_OFF, 3, false}, {"hasEventListener", DIRECTOR_EVENT_HAS, 3, false}, {"removeAll", DIRECTOR_EVENT_REMOVE, 1, false}, {"clear", DIRECTOR_EVENT_CLEAR, 0, true}, {"emit", DIRECTOR_EVENT_EMIT, 1, false}};
        for (const auto& entry : events)
            if (!installMember(owner.As<v8::Object>(), descriptors.As<v8::Object>(), entry.name, entry.method, entry.length, false, NO_SETTER, {owner, native, type}, false, true, entry.arrow)) return false;
    }
    if (!get(metadata, "schedulerIdentity", setup)) return false;
    if (setup->IsObject()) {
        initialize();
        Value generator, editor, original;
        if (!get(setup, "type", type) || !type->IsObject() || !get(setup, "statics", statics) || !statics->IsObject() || !get(setup, "generator", generator) || !get(setup, "editor", editor) || !get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject() || !get(prototype, "getNewId", original)) return false;
        if (!installMember(type.As<v8::Object>(), statics.As<v8::Object>(), "enableForTarget", SCHEDULER_ENABLE_TARGET, 1, false, NO_SETTER, {generator}, true, true) || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "getNewId", SCHEDULER_NEXT_ID, 0, false, NO_SETTER, {editor, original}, true, true)) return false;
    }
    if (!get(metadata, "schedulerTracking", setup)) return false;
    if (setup->IsObject()) {
        if (!get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject()) return false;
        if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "schedule", SCHEDULER_TRACK, 0, false, NO_SETTER, {setup, v8::False(isolate())}, false, true) || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "scheduleUpdate", SCHEDULER_TRACK, 3, false, NO_SETTER, {setup, v8::True(isolate())}, false, true)) return false;
    }
    if (!get(metadata, "schedulerRuntime", setup)) return false;
    if (setup->IsObject()) {
        root(setup, schedulerRuntime);
        if (!get(setup, "type", type)) return false;
        root(type, schedulerClass);
        Value system;
        if (!get(setup, "system", system)) return false;
        if (system->IsObject()) {
            Value systemType, systemPrototype, systemDescriptors, systemStatics;
            if (!get(system, "type", systemType) || !systemType->IsObject() || !get(system, "prototype", systemPrototype) || !systemPrototype->IsObject() || !get(system, "descriptors", systemDescriptors) || !systemDescriptors->IsObject() || !get(system, "statics", systemStatics) || !systemStatics->IsObject()) return false;
            for (const auto* field : {"priority", "id"}) {
                const auto member = std::string("_") + field;
                if (!installMember(systemPrototype.As<v8::Object>(), systemDescriptors.As<v8::Object>(), field, SYSTEM_GET, 0, true, SYSTEM_SET, {key(member.c_str())}, true, true)) return false;
            }
            for (const auto* member : {"init", "update", "postUpdate", "destroy"})
                if (!installMember(systemPrototype.As<v8::Object>(), systemDescriptors.As<v8::Object>(), member, SYSTEM_EMPTY, std::string(member) == "update" || std::string(member) == "postUpdate" ? 1 : 0, false, NO_SETTER, {}, true, true)) return false;
            if (!installMember(systemType.As<v8::Object>(), systemStatics.As<v8::Object>(), "sortByPriority", SYSTEM_SORT, 2, false, NO_SETTER, {}, true, true)) return false;
            configure_native_system_callbacks();
        }
        if (!get(setup, "ensure", value) || !tagAssetMethod(value, SCHEDULER_ENSURE, {}) || !get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject() || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "unscheduleAll", SCHEDULER_UNSCHEDULE_ALL, 0, false, NO_SETTER, {}, true, true) || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "unscheduleAllWithMinPriority", SCHEDULER_UNSCHEDULE_PRIORITY, 1, false, NO_SETTER, {}, false, true)) return false;
        Value api;
        if (!get(setup, "api", api)) return false;
        if (api->IsObject()) {
            if (!get(api, "assert", value) || !tagAssetMethod(value, SCHEDULER_ASSERT, {value})) return false;
            const struct {
                const char* name;
                int length;
                int operation;
                bool classMember;
            } entries[]{
                {"setTimeScale", 1, 10, false}, {"getTimeScale", 0, 11, false}, {"update", 1, 12, false}, {"schedule", 6, 0, false}, {"scheduleUpdate", 3, 1, false}, {"unschedule", 2, 2, false}, {"unscheduleUpdate", 1, 3, false}, {"unscheduleAllForTarget", 1, 4, false}, {"pauseAllTargetsWithMinPriority", 1, 6, false}, {"pauseTarget", 1, 13, false}, {"resumeTarget", 1, 14, false}, {"isTargetPaused", 1, 8, false}, {"isScheduled", 2, 9, false}, {"pauseAllTargets", 0, 15, true}, {"resumeTargets", 1, 16, true}};
            for (const auto& entry : entries)
                if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), entry.name, SCHEDULER_PUBLIC, entry.length, false, NO_SETTER, {v8::Integer::New(isolate(), entry.operation)}, entry.classMember, true)) return false;
        }
        if (!get(setup, "nativeCallbacks", value)) return false;
        if (truth(value)) {
            if (!get(prototype, "update", value) || !value->IsFunction()) return false;
            se::Value update;
            se::internal::jsToSeValue(isolate(), value, &update);
            configure_native_scheduler_callbacks(update.toObject());
        }
        if (setup.As<v8::Object>()->HasOwnProperty(context(), key("constructor")).FromMaybe(false)) {
            Value construction, map, constructTrap, applyTrap, current;
            if (!get(setup, "constructor", construction) || !construction->IsObject() || !get(construction, "map", map) || !tagAssetMethod(map, SCHEDULER_MAP, {}) || !get(setup, "type", type) || !type->IsFunction()) return false;
            const auto handler = v8::Object::New(isolate()), packet = v8::Object::New(isolate());
            v8::Local<v8::Proxy> proxy;
            if (!make(SCHEDULER_CONSTRUCT, "construct", 3, {construction}, constructTrap) || !make(SCHEDULER_CONSTRUCTOR_CALL, "apply", 3, {}, applyTrap) || !handler->CreateDataProperty(context(), key("construct"), constructTrap).FromMaybe(false) || !handler->CreateDataProperty(context(), key("apply"), applyTrap).FromMaybe(false) || !v8::Proxy::New(context(), type.As<v8::Object>(), handler).ToLocal(&proxy)) return false;
            if (!prototype.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("constructor")).ToLocal(&current)) return false;
            Value original, writable, enumerable, configurable;
            if (current->IsObject() && own(current.As<v8::Object>(), "value", original) && original->StrictEquals(type)) {
                if (!get(current, "writable", writable) || !get(current, "enumerable", enumerable) || !get(current, "configurable", configurable)) return false;
                v8::PropertyDescriptor descriptor(proxy, truth(writable));
                descriptor.set_enumerable(truth(enumerable));
                descriptor.set_configurable(truth(configurable));
                if (!prototype.As<v8::Object>()->DefineProperty(context(), key("constructor"), descriptor).FromMaybe(false)) return false;
            }
            if (!packet->CreateDataProperty(context(), key("scheduler"), proxy).FromMaybe(false)) return false;
            root(proxy, schedulerClass);
            response = packet;
        }
    }
    if (!get(metadata, "directorScheduler", setup)) return false;
    if (setup->IsObject() && schedulerRuntime.isObject()) {
        Value owner, descriptor, snapshot;
        if (!get(setup, "native", value)) return false;
        root(value, nativeDirector);
        if (!get(setup, "current", value)) return false;
        root(value, directorScheduler);
        if (!get(setup, "director", owner) || !owner->IsObject() || !get(setup, "descriptor", descriptor)) return false;
        const auto fields = v8::Object::New(isolate());
        if (!fields->CreateDataProperty(context(), key("_scheduler"), descriptor).FromMaybe(false) || !installMember(owner.As<v8::Object>(), fields, "_scheduler", DIRECTOR_SCHEDULER_GET, 0, true, DIRECTOR_SCHEDULER_SET, {}, false, true) || !get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject() || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "getScheduler", DIRECTOR_SCHEDULER_VIEW, 0, false, NO_SETTER, {}, true, true)) return false;
        if (!get(setup, "tick", value)) return false;
        if (value->IsFunction() && !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "tick", DIRECTOR_TICK, 1, false, NO_SETTER, {owner, value, js(nativeDirector)}, false, true)) return false;
        Value initialization;
        if (!get(setup, "initialization", initialization)) return false;
        if (initialization->IsObject()) {
            if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "init", DIRECTOR_INIT, 0, false, NO_SETTER, {initialization}, true, true) || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "setupRenderPipelineBuilder", DIRECTOR_SETUP_PIPELINE, 0, false, NO_SETTER, {initialization}, true, true) || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "buildRenderPipeline", DIRECTOR_BUILD_PIPELINE, 0, false, NO_SETTER, {initialization}, true, true)) return false;
        }
        Value runtime;
        if (!get(setup, "runtime", runtime)) return false;
        if (runtime->IsObject()) {
            Value ownDescriptors, scheduler;
            if (!get(runtime, "descriptors", ownDescriptors) || !ownDescriptors->IsObject() || !get(runtime, "scheduler", scheduler)) return false;
            // Descriptor snapshots contain obsolete closures (notably the
            // bootstrap Scheduler getter). Retain only runtime identities.
            const auto calls = v8::Object::New(isolate());
            for (const auto* name : {"ensure", "warn", "legacy"}) {
                Value method;
                if (!get(runtime, name, method) || !calls->CreateDataProperty(context(), key(name), method).FromMaybe(false)) return false;
            }
            runtime = calls;
            const auto own = ownDescriptors.As<v8::Object>(), proto = prototype.As<v8::Object>(), snapshot = descriptors.As<v8::Object>();
            const auto native = js(nativeDirector);
            if (!installDirectorLoadingState(owner.As<v8::Object>(), own) || !installDirectorRootState(owner.As<v8::Object>(), own)) return false;
            if (!installMember(owner.As<v8::Object>(), own, "registerSystem", DIRECTOR_REGISTER, 3, false, NO_SETTER, {native, runtime}, false, true) || !installMember(owner.As<v8::Object>(), own, "unregisterSystem", DIRECTOR_UNREGISTER, 1, false, NO_SETTER, {native, runtime}, false, true) || !installMember(proto, snapshot, "getSystem", DIRECTOR_SYSTEM_FIND, 1, false, NO_SETTER, {}, true, true) || !installMember(proto, snapshot, "setScheduler", DIRECTOR_SET_SCHEDULER, 1, false, NO_SETTER, {scheduler}, true, true)) return false;
            for (const auto& entry : {std::pair<const char*, const char*>{"getScene", "_scene"}, {"getTotalFrames", "_totalFrames"}, {"isPaused", "_paused"}, {"root", "_root"}})
                if (!installMember(proto, snapshot, entry.first, SYSTEM_GET, 0, std::string(entry.first) == "root", NO_SETTER, {key(entry.second)}, true, true)) return false;
            for (const auto& entry : {std::pair<const char*, bool>{"pause", true}, {"resume", false}, {"startAnimation", false}, {"stopAnimation", true}})
                if (!installMember(proto, snapshot, entry.first, DIRECTOR_FLAG, 0, false, NO_SETTER, {key(std::string(entry.first) == "pause" || std::string(entry.first) == "resume" ? "_paused" : "_invalid"), v8::Boolean::New(isolate(), entry.second)}, true, true)) return false;
            int operation = 0;
            for (const auto* field : {"_scene", "_paused", "_invalid", "_totalFrames", "_systems"}) {
                const auto op = v8::Integer::New(isolate(), operation++);
                if (!installMember(owner.As<v8::Object>(), own, field, DIRECTOR_NATIVE_GET, 0, true, std::string(field) == "_systems" ? NO_SETTER : DIRECTOR_NATIVE_SET, {native, op}, false, true)) return false;
            }
            operation = 0;
            for (const auto* control : {"purgeDirector", "reset", "end"})
                if (!installMember(owner.As<v8::Object>(), own, control, DIRECTOR_CONTROL, 0, false, NO_SETTER, {native, v8::Integer::New(isolate(), operation++)}, false, true, true)) return false;
            if (!installMember(owner.As<v8::Object>(), own, "addPersistRootNode", DIRECTOR_PERSIST_ADD, 1, false, NO_SETTER, {native, runtime}, false, true) || !installMember(owner.As<v8::Object>(), own, "removePersistRootNode", DIRECTOR_PERSIST_REMOVE, 1, false, NO_SETTER, {native, runtime}, false, true) || !installMember(owner.As<v8::Object>(), own, "_persistRootNodes", DIRECTOR_PERSIST_VIEW, 0, true, NO_SETTER, {native, runtime}, false, true) || !installMember(proto, snapshot, "isPersistRootNode", DIRECTOR_PERSIST_QUERY, 1, false, NO_SETTER, {}, true, true)) return false;
            Value scenes;
            if (!get(setup, "scenes", scenes)) return false;
            if (scenes->IsObject()) {
                if (!installMember(owner.As<v8::Object>(), own, "runSceneImmediate", DIRECTOR_SCENE_IMMEDIATE, 3, false, NO_SETTER, {scenes, native}, false, true)) return false;
                for (const auto& entry : {std::pair<const char*, Method>{"runScene", DIRECTOR_SCENE_DEFERRED}, {"loadScene", DIRECTOR_SCENE_LOAD}, {"preloadScene", DIRECTOR_SCENE_PRELOAD}})
                    if (!installMember(proto, snapshot, entry.first, entry.second, 3, false, NO_SETTER, {scenes, native}, true, true)) return false;
            }
        }
    }
    if (!get(metadata, "spriteCleanup", setup)) return false;
    if (setup->IsObject()) {
        Value defaults;
        if (!get(setup, "defaults", defaults) || !captureComponentCloneDefaults(defaults)) return false;
        if (!get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject() || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "_onPreDestroy", SPRITE_PRE_DESTROY, 0, false, NO_SETTER, {setup}, true, true)) return false;
    }
    if (!get(metadata, "assetManagement", setup)) return false;
    if (setup->IsObject()) {
        root(setup, assetManagement);
        root(v8::Array::New(isolate()), releaseTemps);
        const struct {
            const char* prototype;
            const char* descriptors;
            const char* name;
            Method kind;
            int length;
            bool getter;
        } entries[]{
            {"managerPrototype", "managerDescriptors", "getReleaseManager", RELEASE_MANAGER_GET, 0, false},
            {"managerPrototype", "managerDescriptors", "releaseAll", RELEASE_ALL, 0, false},
            {"prototype", "descriptors", "addIgnoredAsset", RELEASE_IGNORED_ADD, 1, false},
            {"prototype", "descriptors", "init", RELEASE_INIT, 0, false},
            {"prototype", "descriptors", "tryRelease", RELEASE_TRY, 1, false},
            {"prototype", "descriptors", "_freeAssets", RELEASE_PENDING, 0, false},
            {"prototype", "descriptors", "_free", RELEASE_FREE, 1, false},
            {"prototype", "descriptors", "_addPersistNodeRef", RELEASE_PERSIST_ADD, 1, false},
            {"prototype", "descriptors", "_removePersistNodeRef", RELEASE_PERSIST_REMOVE, 1, false},
            {"prototype", "descriptors", "_autoRelease", RELEASE_SCENE, 3, false},
            {"cachePrototype", "cacheDescriptors", "add", ASSET_CACHE_ADD, 2, false},
            {"cachePrototype", "cacheDescriptors", "remove", ASSET_CACHE_REMOVE, 1, false},
            {"cachePrototype", "cacheDescriptors", "clear", ASSET_CACHE_CLEAR, 0, false},
            {"cachePrototype", "cacheDescriptors", "forEach", ASSET_CACHE_FOREACH, 1, false},
            {"cachePrototype", "cacheDescriptors", "find", ASSET_CACHE_FIND, 1, false},
            {"cachePrototype", "cacheDescriptors", "count", ASSET_CACHE_COUNT, 0, true},
            {"dependencyPrototype", "dependencyDescriptors", "remove", DEPENDENCY_REMOVE, 1, false},
            {"bundlePrototype", "bundleDescriptors", "getAssetInfo", BUNDLE_INFO, 1, false},
            {"bundlePrototype", "bundleDescriptors", "config", BUNDLE_CONFIG, 0, true},
            {"bundlePrototype", "bundleDescriptors", "name", BUNDLE_NAME, 0, true},
            {"configPrototype", "configDescriptors", "getAssetInfo", CONFIG_INFO, 1, false}};
        for (const auto& entry : entries) {
            if (entry.kind == RELEASE_FREE) {
                if (!get(setup, "editor", value)) return false;
                if (truth(value)) continue;
            }
            if (!get(setup, entry.prototype, prototype) || !prototype->IsObject() || !get(setup, entry.descriptors, descriptors) || !descriptors->IsObject() || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), entry.name, entry.kind, entry.length, entry.getter, NO_SETTER, {}, true, true)) return false;
        }
        Value instance, snapshot, descriptor, original;
        if (!get(setup, "instanceDescriptors", snapshot)) return false;
        if (snapshot->IsObject()) {
            if (!get(setup, "descriptors", descriptors) || !get(descriptors, "_autoRelease", descriptor) || !get(descriptor, "value", original) || !tagAssetMethod(original, RELEASE_SCENE, {}) || !get(setup, "release", instance) || !instance->IsObject() || !installMember(instance.As<v8::Object>(), snapshot.As<v8::Object>(), "_autoRelease", RELEASE_SCENE_COMPAT, 3, false, NO_SETTER, {original}, false, true)) return false;
        }
        for (const auto& entry : {std::pair<const char*, Method>{"valid", ASSET_VALID}, {"nextTick", RELEASE_NEXT_TICK}, {"timer", RELEASE_TIMER}, {"url", URL_WITH_UUID}})
            if (!get(setup, entry.first, value) || !tagAssetMethod(value, entry.second, {})) return false;
    }
    if (!get(metadata, "rootAssetView", setup)) return false;
    if (setup->IsObject()) {
        if (!get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject() || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "batcher2D", ASSET_ROOT_BATCHER, 0, true, NO_SETTER, {}, false, true)) return false;
        Value pipeline, pipelineDescriptors, device, deviceDescriptors, settings, settingsDescriptors;
        if (!get(setup, "pipelinePrototype", pipeline) || !get(setup, "pipelineDescriptors", pipelineDescriptors) || !get(setup, "devicePrototype", device) || !get(setup, "deviceDescriptors", deviceDescriptors) || !get(setup, "settingsPrototype", settings) || !get(setup, "settingsDescriptors", settingsDescriptors)) return false;
        if (pipeline->IsObject() && pipelineDescriptors->IsObject() && device->IsObject() && deviceDescriptors->IsObject() && settings->IsObject() && settingsDescriptors->IsObject()) {
            // Keep live identities only; descriptor snapshots may retain old
            // closures or instances after the corresponding method is replaced.
            const auto runtime = v8::Object::New(isolate());
            for (const auto* name : {"legacy", "pipeline", "devices", "settings", "settingsType", "pipelineSetup"}) {
                if (!get(setup, name, value) || !runtime->CreateDataProperty(context(), key(name), value).FromMaybe(false)) return false;
            }
            Value rootLegacy, version;
            if (!get(runtime, "legacy", rootLegacy)) return false;
            if (passiveProperty(rootLegacy, key("ENGINE_VERSION"), "value", version) && version->IsString()) {
                auto url = v8::String::Concat(isolate(), key("https://github.com/cocos/cocos-engine/blob/"), version.As<v8::String>());
                url = v8::String::Concat(isolate(), url, key("/EngineErrorMap.md"));
                diagnosticErrorMapURL.Reset(isolate(), url);
            }
            if (rootFactoryTypes[0].type) {
                Value ctor;
                if (passiveProperty(rootFactoryTypes[0].type->getProto()->_getJSObject(), key("_ctor"), "value", ctor) && geometryMethod(ctor, "function(){this._device=deviceManager.gfxDevice;}")) {
                    if (!tagAssetMethod(ctor, MODEL_VIEW_CTOR, {runtime})) return false;
                }
            }
            Value callbackOwner, callbackDescriptor, callback;
            if (!get(setup, "pipelineBuildOwner", callbackOwner) || !get(setup, "pipelineBuildDescriptor", callbackDescriptor)) return false;
            if (callbackOwner->IsObject() && !callbackOwner->IsProxy() && callbackDescriptor->IsObject() && own(callbackDescriptor.As<v8::Object>(), "value", callback) && functionSource(callback, "function(){constdirector=cclegacy.director;director.buildRenderPipeline();}", true)) {
                const auto snapshot = v8::Object::New(isolate());
                Value legacy;
                if (!snapshot->CreateDataProperty(context(), key("buildRenderPipeline"), callbackDescriptor).FromMaybe(false) || !get(setup, "legacy", legacy) || !installMember(callbackOwner.As<v8::Object>(), snapshot, "buildRenderPipeline", ROOT_BUILD_CALLBACK, 0, false, NO_SETTER, {legacy}, false, true, false, "")) return false;
            }
            if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "_ctor", ROOT_CTOR, 1, false, NO_SETTER, {runtime}, false, true) || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "initialize", ROOT_INIT, 1, false, NO_SETTER, {runtime}, false, true)) return false;
            for (const auto& entry : {std::pair<const char*, Method>{"createModel", ROOT_MODEL_CREATE}, {"createLight", ROOT_LIGHT_CREATE}, {"destroyModel", ROOT_MODEL_DESTROY}, {"destroyLight", ROOT_LIGHT_DESTROY}, {"recycleLight", ROOT_LIGHT_RECYCLE}}) {
                Value descriptor, original;
                if (!get(descriptors, entry.first, descriptor)) return false;
                if (!descriptor->IsObject()) continue;
                if (!get(descriptor, "value", original) || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), entry.first, entry.second, 1, false, NO_SETTER, {original, runtime}, false, true)) return false;
            }
            Value pipelineSetup;
            if (!get(setup, "pipelineSetup", pipelineSetup)) return false;
            if (pipelineSetup->IsObject() && (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "setRenderPipeline", ROOT_SET_PIPELINE, 1, false, NO_SETTER, {runtime}, false, true) || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "_createBatcher2D", ROOT_CREATE_BATCHER, 0, false, NO_SETTER, {runtime}, false, true))) return false;
            Value stateChanged;
            if (pipelineSetup->IsObject() && (!get(pipelineSetup, "stateChanged", stateChanged) || (stateChanged->IsObject() && !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "onGlobalPipelineStateChanged", ROOT_PIPELINE_CHANGED, 0, false, NO_SETTER, {runtime}, false, true)))) return false;
            for (const auto& entry : {std::pair<const char*, const char*>{"dataPoolManager", "_dataPoolMgr"}, {"pipelineEvent", "_pipelineEvent"}})
                if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), entry.first, SYSTEM_GET, 0, true, NO_SETTER, {key(entry.second)}, false, true)) return false;
            for (const auto& entry : {std::pair<const char*, const char*>{"gfxDevice", "_gfxDevice"}, {"swapchain", "_swapchain"}})
                if (!installMember(device.As<v8::Object>(), deviceDescriptors.As<v8::Object>(), entry.first, SYSTEM_GET, 0, true, NO_SETTER, {key(entry.second)}, true, true)) return false;
            if (!installMember(settings.As<v8::Object>(), settingsDescriptors.As<v8::Object>(), "querySettings", SETTINGS_QUERY, 2, false, NO_SETTER, {}, true, true) || !installMember(pipeline.As<v8::Object>(), pipelineDescriptors.As<v8::Object>(), "on", ROOT_PIPELINE_ON, 4, false, NO_SETTER, {}, true, true) || !installMember(pipeline.As<v8::Object>(), pipelineDescriptors.As<v8::Object>(), "once", ROOT_PIPELINE_ONCE, 3, false, NO_SETTER, {}, true, true)) return false;
        }
        Value canvasType, canvas;
        if (!get(setup, "canvasType", canvasType)) return false;
        bool builtinCanvas = false;
        if (canvasType->IsFunction() && !canvasType->IsProxy()) {
            const auto origin = canvasType.As<v8::Function>()->GetScriptOrigin().ResourceName();
            builtinCanvas = !origin.IsEmpty() && origin->IsString() && origin->StrictEquals(key("jsb-adapter/web-adapter.js"));
        }
        if (builtinCanvas && !get(canvasType, "prototype", canvas)) return false;
        if (builtinCanvas && canvas->IsObject() && !canvas->IsProxy()) {
            const auto canvasDescriptors = v8::Object::New(isolate());
            for (const auto* field : {"width", "height"}) {
                Value descriptor, getter;
                if (!canvas.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key(field)).ToLocal(&descriptor)) return false;
                if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "get", getter) || !getter->IsFunction() || getter->IsProxy()) continue;
                const auto function = getter.As<v8::Function>();
                const auto origin = function->GetScriptOrigin().ResourceName();
                if (origin.IsEmpty() || !origin->IsString() || !origin->StrictEquals(key("jsb-adapter/web-adapter.js"))) continue;
                v8::Local<v8::String> source;
                if (!function->FunctionProtoToString(context()).ToLocal(&source)) return false;
                const v8::String::Utf8Value bytes(isolate(), source);
                if (!*bytes) continue;
                std::string normalized;
                for (int i = 0; i < bytes.length(); ++i)
                    if ((*bytes)[i] != ' ' && (*bytes)[i] != '\t' && (*bytes)[i] != '\r' && (*bytes)[i] != '\n') normalized += (*bytes)[i];
                const std::string name(field);
                const auto plain = "get" + name + "(){returnthis._" + name + ";}";
                const auto quoted = "get['" + name + "'](){returnthis['_" + name + "'];}";
                const auto doubleQuoted = "get[\"" + name + "\"](){returnthis[\"_" + name + "\"];}";
                // Unknown adapter versions and user overrides keep their actual
                // getter. Inspect source through V8, never user toString hooks.
                if (normalized != plain && normalized != quoted && normalized != doubleQuoted) continue;
                if (!canvasDescriptors->CreateDataProperty(context(), key(field), descriptor).FromMaybe(false) || !installMember(canvas.As<v8::Object>(), canvasDescriptors, field, SYSTEM_GET, 0, true, NO_SETTER, {key(("_" + name).c_str())}, true, true)) return false;
            }
        }
    }
    if (!get(metadata, "widget", setup)) return false;
    if (setup->IsObject()) {
        if (!get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject() || !installWidgetPublic(prototype.As<v8::Object>(), descriptors.As<v8::Object>())) return false;
    }
    if (!get(metadata, "widgetBootstrap", setup)) return false;
    if (setup->IsObject()) {
        initialize();
        const auto packet = v8::Object::New(isolate());
        Value listener;
        if (!get(setup, "manager", value) || !make(WIDGET_BOOTSTRAP, "", 0, {value}, listener) || !packet->CreateDataProperty(context(), key("listener"), listener).FromMaybe(false)) return false;
        response = packet;
    }
    if (!get(metadata, "dynamicAtlasStartup", setup)) return false;
    if (setup->IsObject()) {
        initialize();
        if (!get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject() || !get(setup, "macro", value)) return false;
        if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "init", DYNAMIC_ATLAS_INIT, 0, false, NO_SETTER, {value}, true, true) || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "enabled", SYSTEM_GET, 0, true, SYSTEM_EMPTY, {key("_enabled")}, true, true)) return false;
    }
    if (!get(metadata, "renderingExports", setup)) return false;
    if (setup->IsObject()) {
        initialize();
        Value owner, descriptor, current, expected, getter;
        if (!get(setup, "owner", owner) || !get(setup, "descriptor", descriptor) || !get(setup, "forceResize", value)) return false;
        if (owner->IsObject() && !owner->IsProxy() && descriptor->IsObject() && own(descriptor.As<v8::Object>(), "get", expected)) {
            if (!owner.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("forceResizeAllWindows")).ToLocal(&current)) return false;
            if (current->IsObject() && own(current.As<v8::Object>(), "get", getter) && getter->StrictEquals(expected) && !tagAssetMethod(getter, CONSTANT_GET, {value})) return false;
        }
        if (!get(setup, "pipelineDescriptor", descriptor) || !get(setup, "createPipeline", value)) return false;
        if (owner->IsObject() && !owner->IsProxy() && descriptor->IsObject() && own(descriptor.As<v8::Object>(), "get", expected)) {
            if (!owner.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("createCustomPipeline")).ToLocal(&current)) return false;
            if (current->IsObject() && own(current.As<v8::Object>(), "get", getter) && getter->StrictEquals(expected) && !tagAssetMethod(getter, CONSTANT_GET, {value})) return false;
        }
        Value services, service;
        if (!get(setup, "services", services)) return false;
        if (services->IsObject() && owner->IsObject() && !owner->IsProxy()) {
            for (const auto* name : {"init", "destroy", "setCustomPipeline", "getCustomPipeline", "getPassID", "getSubpassID", "getPhaseID", "completePhaseName", "setEditorPipelineSettings", "getEditorPipelineSettings", "defaultWindowResize", "dispatchResizeEvents"}) {
                if (!get(services, name, service)) return false;
                if (!service->IsObject()) continue;
                if (!get(service, "descriptor", descriptor) || !get(service, "value", value)) return false;
                if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "get", expected)) continue;
                if (!owner.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key(name)).ToLocal(&current)) return false;
                if (current->IsObject() && own(current.As<v8::Object>(), "get", getter) && getter->StrictEquals(expected) && !tagAssetMethod(getter, CONSTANT_GET, {value})) return false;
            }
        }
    }
    if (!get(metadata, "renderPipelineFactory", setup)) return false;
    if (setup->IsObject()) {
        initialize();
        const auto packet = v8::Object::New(isolate()), state = v8::Object::New(isolate());
        if (!state->CreateDataProperty(context(), key("pipeline"), v8::Null(isolate())).FromMaybe(false) || !get(setup, "namespace", value) || !make(PIPELINE_CREATE, "createCustomPipeline", 0, {value, state}, value, true) || !packet->CreateDataProperty(context(), key("create"), value).FromMaybe(false)) return false;
        response = packet;
    }
    if (!get(metadata, "renderPipelineServices", setup)) return false;
    if (setup->IsObject()) {
        initialize();
        const auto packet = v8::Object::New(isolate()), state = v8::Object::New(isolate());
        if (!state->CreateDataProperty(context(), key("module"), undefined()).FromMaybe(false)) return false;
        const struct {
            const char* field;
            const char* name;
            Method method;
            int length;
        } services[] = {
            {"setBuilder", "setCustomPipeline", PIPELINE_SET_BUILDER, 2},
            {"getBuilder", "getCustomPipeline", PIPELINE_GET_BUILDER, 1},
            {"init", "init", PIPELINE_INIT, 2},
            {"destroy", "destroy", PIPELINE_DESTROY, 0},
            {"pass", "getPassID", PIPELINE_PASS, 1},
            {"subpass", "getSubpassID", PIPELINE_SUBPASS, 2},
            {"phase", "getPhaseID", PIPELINE_PHASE, 2},
            {"complete", "completePhaseName", PIPELINE_COMPLETE, 1},
        };
        for (const auto& service : services)
            if (!make(service.method, service.name, service.length, {setup, state}, value, true) || !packet->CreateDataProperty(context(), key(service.field), value).FromMaybe(false)) return false;
        response = packet;
    }
    if (!get(metadata, "diagnosticsState", setup)) return false;
    if (truth(setup)) {
        initialize();
        const auto packet = v8::Object::New(isolate());
        const auto state = v8::Object::New(isolate());
        root(state, diagnosticState);
        if (!packet->CreateDataProperty(context(), key("state"), state).FromMaybe(false) || !accessor(packet, key("empty"), DIAGNOSTIC_EMPTY, NO_SETTER, {})) return false;
        response = packet;
    }
    if (!get(metadata, "diagnosticsRuntime", setup)) return false;
    if (setup->IsObject()) {
        Value state, formatting;
        if (!get(setup, "state", state)) return false;
        for (const auto& entry : {std::pair<const char*, const char*>{"debug", "ccDebug"}, {"log", "ccLog"}, {"warn", "ccWarn"}, {"error", "ccError"}, {"assert", "ccAssert"}}) {
            if (!get(setup, entry.first, value)) return false;
            if (!value->IsFunction()) continue;
            if (!tagAssetMethod(value, std::strcmp(entry.first, "assert") == 0 ? DIAGNOSTIC_ASSERT : DIAGNOSTIC_CALL, {state, key(entry.second)})) return false;
        }
        if (!get(setup, "formatting", formatting)) return false;
        if (formatting->IsObject()) {
            const auto runtime = v8::Object::New(isolate());
            for (const auto* name : {"debug", "infos", "url", "legacy"})
                if (!get(formatting, name, value) || !set(runtime, name, value)) return false;
            for (const auto& entry : {std::pair<const char*, const char*>{"numberExpression", "(%d)|(%s)"}, {"stringExpression", "%s"}}) {
                v8::Local<v8::RegExp> expression;
                if (!v8::RegExp::New(context(), key(entry.second), v8::RegExp::kNone).ToLocal(&expression) || !set(runtime, entry.first, expression)) return false;
            }
            Value expression, regexpPrototype, stringPrototype;
            Object boxed;
            if (!get(runtime, "numberExpression", expression) || !v8::String::Empty(isolate())->ToObject(context()).ToLocal(&boxed)) return false;
            regexpPrototype = expression.As<v8::Object>()->GetPrototype();
            stringPrototype = boxed->GetPrototype();
            for (const auto* name : {"test", "exec"})
                if (!get(expression, name, value) || !set(runtime, name, value)) return false;
            if (!set(runtime, "regexpPrototype", regexpPrototype) || !set(runtime, "stringPrototype", stringPrototype) ||
                !get(stringPrototype, "replace", value) || !set(runtime, "replace", value) ||
                !expression.As<v8::Object>()->Get(context(), v8::Symbol::GetReplace(isolate())).ToLocal(&value) || !set(runtime, "regexpReplace", value) ||
                !passiveProperty(regexpPrototype, key("global"), "get", value) || !set(runtime, "globalGetter", value)) return false;
            if (!state->IsObject() || !state.As<v8::Object>()->SetPrivate(context(), diagnosticFormattingKey.Get(isolate()), runtime).FromMaybe(false)) return false;
            const struct {
                const char* name;
                const char* field;
                const char* category;
                int mode;
            } entries[]{
                {"logID", "ccLog", "Log", 0}, {"debugID", "ccDebug", "Debug", 0}, {"warnID", "ccWarn", "Warning", 0}, {"errorID", "ccError", "Error", 0}, {"assertID", "ccAssert", "Assert", 2}, {"getError", "ccError", "Error", 1}};
            for (const auto& entry : entries) {
                if (!get(setup, entry.name, value)) return false;
                if (value->IsFunction() && !tagAssetMethod(value, DIAGNOSTIC_ID, {state, key(entry.field), runtime, key(entry.category), v8::Integer::New(isolate(), entry.mode)})) return false;
            }
        }
    }
    if (!get(metadata, "diagnosticsExports", setup)) return false;
    if (setup->IsObject()) {
        const auto packet = v8::Object::New(isolate());
        for (const auto* name : {"debug", "log", "warn", "error", "assert", "logID", "debugID", "warnID", "errorID", "assertID", "getError"}) {
            Value data, kind, declaredName;
            if (!get(setup, name, value) || !tagged(value, data)) return false;
            if (!data->IsArray()) continue;
            if (!get(value, "name", declaredName)) return false;
            Arguments captures;
            for (uint32_t index = 1; index < data.As<v8::Array>()->Length(); ++index) {
                if (!data.As<v8::Array>()->Get(context(), index).ToLocal(&value)) return false;
                captures.push_back(value);
            }
            if (!data.As<v8::Array>()->Get(context(), 0).ToLocal(&kind)) return false;
            const bool typed = kind->StrictEquals(v8::Integer::New(isolate(), DIAGNOSTIC_ID));
            const auto length = std::strcmp(name, "assert") == 0 || std::strcmp(name, "assertID") == 0 ? 2 : typed ? 1
                                                                                                                   : 0;
            v8::String::Utf8Value originalName(isolate(), declaredName);
            const bool existing = std::strcmp(name, "debug") == 0 || std::strcmp(name, "log") == 0 || std::strcmp(name, "assert") == 0;
            if (!*originalName || !make(static_cast<Method>(kind.As<v8::Int32>()->Value()), existing ? name : *originalName, length, captures, value, true) || !packet->CreateDataProperty(context(), key(name), value).FromMaybe(false)) return false;
        }
        response = packet;
    }
    if (!get(metadata, "objectDestruction", setup)) return false;
    if (setup->IsObject()) {
        Value original, descriptor, previous, warn;
        if (!get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject() || !get(descriptors, "destroy", descriptor) || !get(descriptor, "value", original) || !get(setup, "legacy", previous) || !get(setup, "warn", warn)) return false;
        for (const auto& entry : {std::pair<Value, Method>{original, ASSET_OBJECT_DESTROY}, {previous, ASSET_LEGACY_DESTROY}}) {
            if (!entry.first->IsObject()) return false;
            const auto data = v8::Array::New(isolate(), 2);
            data->CreateDataProperty(context(), 0, v8::Integer::New(isolate(), entry.second)).Check();
            data->CreateDataProperty(context(), 1, warn).Check();
            if (!entry.first.As<v8::Object>()->SetPrivate(context(), methodKey.Get(isolate()), data).FromMaybe(false)) return false;
        }
        if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "destroy", ASSET_OBJECT_DESTROY, 0, false, NO_SETTER, {}, false, true)) return false;
        if (!get(setup, "commit", value)) return false;
        if (value->IsObject()) {
            if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "_destroyImmediate", OBJECT_DESTROY_IMMEDIATE, 0, false, NO_SETTER, {value}, true, true) || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "_destruct", COMPONENT_FIELD_DESTRUCT, 0, false, NO_SETTER, {}, true, true)) return false;
            nativeObjectCleanup = true;
        }
    }
    if (!get(metadata, "assetServices", setup)) return false;
    if (setup->IsObject()) {
        if (!get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject()) return false;
        const struct {
            const char* name;
            Method kind;
            int length;
            bool getter;
            Method setter;
        } entries[]{
            {"nativeUrl", ASSET_URL_GET, 0, true, NO_SETTER}, {"toString", ASSET_TO_STRING, 0, false, NO_SETTER}, {"_nativeAsset", ASSET_FILE_GET, 0, true, ASSET_FILE_SET}, {"refCount", ASSET_REF_GET, 0, true, NO_SETTER}, {"addRef", ASSET_ADD_REF, 0, false, NO_SETTER}, {"decRef", ASSET_DEC_REF, 0, false, NO_SETTER}};
        for (const auto& entry : entries)
            if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), entry.name, entry.kind, entry.length, entry.getter, entry.setter, {setup}, false, true)) return false;
    }
    if (!get(metadata, "materialRuntime", setup)) return false;
    if (setup->IsObject()) {
        Value loaded;
        if (!get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject() || !get(setup, "loaded", loaded) || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "passes", MATERIAL_PASSES_GET, 0, true, NO_SETTER, {}, false, true) || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "onLoaded", MATERIAL_LOADED, 0, false, NO_SETTER, {loaded}, false, true)) return false;
    }
    if (!get(metadata, "cloneDefaults", setup)) return false;
    if (setup->IsObject() && !captureCloneDefaults(setup)) return false;
    if (!get(metadata, "prefab", setup)) return false;
    if (setup->IsObject()) {
        initialize();
        Value type, asset, parent, snapshot, backend, method, value;
        if (!get(setup, "type", type) || !type->IsFunction() || !get(type, "prototype", prototype) || !prototype->IsObject() ||
            !get(setup, "asset", asset) || !get(asset, "prototype", parent) || !parent->IsObject() || !get(setup, "descriptors", snapshot) || !snapshot->IsObject() ||
            !get(setup, "backend", backend) || !backend->IsObject()) return false;
        const auto proto = prototype.As<v8::Object>();
        if (!type.As<v8::Object>()->SetPrototype(context(), asset).FromMaybe(false) || !proto->SetPrototype(context(), parent).FromMaybe(false)) return false;
        constexpr const char* TARGET = R"JS(functiongetTarget(localID,targetMap){if(!localID){returnnull;}lettarget=null;lettargetIter=targetMap;for(leti=0;i<localID.length;i++){if(!targetIter){returnnull;}targetIter=targetIter[localID[i]];}target=targetIter;returntarget;})JS";
        constexpr const char* OVERRIDES = R"JS(functionapplyTargetOverrides(node){var_node$prefab2;consttargetOverrides=(_node$prefab2=node.prefab)==null?void0:_node$prefab2.targetOverrides;if(targetOverrides){for(leti=0;i<targetOverrides.length;i++){var_targetAsNode$prefab;consttargetOverride=targetOverrides[i];letsource=targetOverride.source;constsourceInfo=targetOverride.sourceInfo;if(sourceInfo){var_src$prefab;constsrc=targetOverride.source;constsourceInstance=src==null?void0:(_src$prefab=src.prefab)==null?void0:_src$prefab.instance;if(sourceInstance&&sourceInstance.targetMap){source=getTarget(sourceInfo.localID,sourceInstance.targetMap);}}if(!source){continue;}lettarget=null;consttargetInfo=targetOverride.targetInfo;if(!targetInfo){continue;}consttargetAsNode=targetOverride.target;consttargetInstance=targetAsNode==null?void0:(_targetAsNode$prefab=targetAsNode.prefab)==null?void0:_targetAsNode$prefab.instance;if(!targetInstance||!targetInstance.targetMap){continue;}target=getTarget(targetInfo.localID,targetInstance.targetMap);if(!target){continue;}constpropertyPath=targetOverride.propertyPath.slice();lettargetPropOwner=source;if(propertyPath.length>0){consttargetPropName=propertyPath.pop();if(!targetPropName){return;}for(leti=0;i<propertyPath.length;i++){constpropName=propertyPath[i];targetPropOwner=targetPropOwner[propName];if(!targetPropOwner){break;}}if(!targetPropOwner){continue;}targetPropOwner[targetPropName]=target;}}}})JS";
        Value utilities, lookup, overrides;
        if (!get(setup, "utils", utilities) || !get(utilities, "getTarget", lookup) || !get(utilities, "applyTargetOverrides", overrides)) return false;
        if (functionSource(lookup, TARGET, true, "src/cocos-js/cc.js", true) && functionSource(overrides, OVERRIDES, true, "src/cocos-js/cc.js", true) && lookup.As<v8::Function>()->ScriptId() == overrides.As<v8::Function>()->ScriptId() && !tagAssetMethod(overrides, PREFAB_TARGET_OVERRIDES, {setup})) return false;
        if (!configurePrefabExpansion(setup)) return false;
        const struct {
            const char* name;
            Method kind;
            int length;
        } methods[]{
            {"validate", PREFAB_VALIDATE, 0}, {"createNode", PREFAB_CREATE_NODE, 1}, {"compileCreateFunction", PREFAB_COMPILE, 0}, {"_doInstantiate", PREFAB_DO_INSTANTIATE, 1}, {"_instantiate", PREFAB_INSTANTIATE, 0}, {"initDefault", PREFAB_INIT_DEFAULT, 1}, {"onLoaded", PREFAB_ON_LOADED, 0}};
        for (const auto& entry : methods) {
            Value descriptor;
            if (!get(snapshot, entry.name, descriptor) || !descriptor->IsObject() || !define(prototype, key(entry.name), descriptor.As<v8::Object>()) ||
                !installMember(proto, snapshot.As<v8::Object>(), entry.name, entry.kind, entry.length, false, NO_SETTER, {setup}, true, true)) return false;
        }
        if (!installMember(proto, backend.As<v8::Object>(), "data", PREFAB_DATA_GET, 0, true, PREFAB_DATA_SET, {setup}, false, true) ||
            !make(PREFAB_CTOR, "_ctor", 0, {setup}, method) || !proto->DefineOwnProperty(context(), key("_ctor"), method, v8::None).FromMaybe(false)) return false;
        const auto properties = v8::Object::New(isolate());
        if (!describeAccessor(properties, "_instantiatedTimes", PREFAB_COUNT_GET, PREFAB_COUNT_SET, {setup}, true) || !defineAll(prototype, properties)) return false;
        Value declaration;
        if (!get(setup, "declaration", declaration)) return false;
        for (const char* name : {"OptimizationPolicy", "OptimizationPolicyThreshold", "_utils"}) {
            if (!get(declaration, name, value) || !type.As<v8::Object>()->DefineOwnProperty(context(), key(name), value, std::string(name) == "_utils" ? v8::DontEnum : v8::None).FromMaybe(false)) return false;
        }
        root(setup, prefabRuntime);
        if (!captureUICloneDefaults()) return false;
        if (!get(setup, "records", value)) return false;
        if (value->IsObject()) root(value, cloneDefaultRecords);
        cc::Prefab::setDataChangedCallback(invalidatePrefabData);
        cc::Prefab::setScriptRuntime(&nativePrefabRuntime);
        const auto handler = v8::Object::New(isolate());
        Value apply, construct, binding;
        v8::Local<v8::Proxy> proxy;
        if (!make(BASE_CONSTRUCTOR_CALL, "apply", 3, {key("Prefab")}, apply) || !make(PREFAB_CONSTRUCT, "construct", 3, {setup}, construct) ||
            !handler->CreateDataProperty(context(), key("apply"), apply).FromMaybe(false) || !handler->CreateDataProperty(context(), key("construct"), construct).FromMaybe(false) ||
            !v8::Proxy::New(context(), type.As<v8::Object>(), handler).ToLocal(&proxy) || !get(context()->Global(), "jsb", binding) || !set(binding, "Prefab", proxy) ||
            !proto->DefineOwnProperty(context(), key("constructor"), proxy, v8::DontEnum).FromMaybe(false)) return false;
        response = proxy;
    }
    if (!get(metadata, "assetRuntime", setup)) return false;
    if (setup->IsObject()) {
        Value name, parent, descriptor, original, methods;
        if (!get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject() || !get(setup, "name", name) || !get(setup, "parent", parent) || !get(descriptors, "_ctor", descriptor) || !get(descriptor, "value", original) || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "_ctor", ASSET_DERIVED_CTOR, name->StrictEquals(key("ImageAsset")) ? 1 : 0, false, NO_SETTER, {original, name, parent}, false, true)) return false;
        if (name->StrictEquals(key("SceneAsset")) && !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "scene", ASSET_SCENE_GET, 0, true, ASSET_SCENE_SET, {}, false, true)) return false;
        if (name->StrictEquals(key("BitmapFont"))) {
            for (const auto& entry : {std::pair<const char*, const char*>{"spriteFrame", "SpriteFrame"}, {"fontSize", "FontSize"}}) {
                const std::string suffix(entry.second);
                if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), entry.first, ASSET_METHOD_GET, 0, true, ASSET_METHOD_SET, {key(("get" + suffix).c_str()), key(("set" + suffix).c_str())}, false, true)) return false;
            }
        }
        if (name->StrictEquals(key("TextureBase")) || name->StrictEquals(key("SimpleTexture"))) {
            if (!get(setup, "methods", methods)) return false;
            const struct {
                const char* name;
                const char* field;
                bool zero;
            } entries[]{
                {"getGFXSampler", "_gfxSampler", false}, {"getHash", "_textureHash", true}, {"getSamplerInfo", "_samplerInfo", false}, {"getGFXTexture", "_gfxTexture", false}};
            for (const auto& entry : entries) {
                if (!get(methods, entry.name, original)) return false;
                if (!original->IsUndefined() && !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), entry.name, ASSET_CACHE_GET, 0, false, NO_SETTER, {key(entry.field), original, v8::Boolean::New(isolate(), entry.zero)}, false, true)) return false;
            }
            const bool sampler = name->StrictEquals(key("TextureBase"));
            if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), sampler ? "_onGFXSamplerUpdated" : "_onGFXTextureUpdated", ASSET_CACHE_UPDATE, sampler ? 2 : 1, false, NO_SETTER, {key(sampler ? "_gfxSampler" : "_gfxTexture"), sampler ? Value(key("_samplerInfo")) : undefined()}, false, true)) return false;
        }
        Value services;
        if (!get(setup, "cleanup", services)) return false;
        if (services->IsObject()) {
            if (name->StrictEquals(key("SpriteFrame")) || name->StrictEquals(key("SpriteAtlas"))) {
                if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "_onPreDestroy", name->StrictEquals(key("SpriteFrame")) ? FRAME_PRE_DESTROY : ATLAS_PRE_DESTROY, 0, false, NO_SETTER, {services}, false, true)) return false;
            } else if (name->StrictEquals(key("BitmapFont"))) {
                Value destroyed, cleared;
                if (!get(services, "destroyed", destroyed) || !get(services, "cleared", cleared) || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "_destroy", BITMAP_CLEAR, 0, false, NO_SETTER, {destroyed}, false, true) || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "clearNativeData", BITMAP_CLEAR, 0, false, NO_SETTER, {cleared}, false, true)) return false;
            }
        }
        if (!get(setup, "image", services)) return false;
        if (services->IsObject()) {
            Value sys, sysDescriptors, platform, platformPrototype, platformDescriptors;
            if (!get(services, "sys", sys) || !sys->IsObject() || !get(services, "sysDescriptors", sysDescriptors) || !sysDescriptors->IsObject() || !get(services, "platform", platform) || !get(services, "platformPrototype", platformPrototype) || !platformPrototype->IsObject() || !get(services, "platformDescriptors", platformDescriptors) || !platformDescriptors->IsObject() || !installMember(sys.As<v8::Object>(), sysDescriptors.As<v8::Object>(), "hasFeature", IMAGE_BITMAP_FEATURE, 1, false, NO_SETTER, {platform}, true, true) || !installMember(platformPrototype.As<v8::Object>(), platformDescriptors.As<v8::Object>(), "hasFeature", IMAGE_PLATFORM_FEATURE, 1, false, NO_SETTER, {}, true, true)) return false;
            const struct {
                const char* name;
                Method kind;
                int length;
                bool getter;
                Method setter;
            } entries[]{
                {"_nativeAsset", IMAGE_NATIVE_GET, 0, true, IMAGE_NATIVE_SET}, {"data", IMAGE_DATA_GET, 0, true, NO_SETTER}, {"width", IMAGE_WIDTH_GET, 0, true, NO_SETTER}, {"height", IMAGE_HEIGHT_GET, 0, true, NO_SETTER}, {"reset", IMAGE_RESET, 1, false, NO_SETTER}, {"_syncDataToNative", IMAGE_SYNC, 0, false, NO_SETTER}, {"_setRawAsset", IMAGE_RAW_ASSET, 1, false, NO_SETTER}, {"destroy", IMAGE_DESTROY, 0, false, NO_SETTER}};
            for (const auto& entry : entries)
                if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), entry.name, entry.kind, entry.length, entry.getter, entry.setter, {services}, false, true)) return false;
        }
        if (!get(setup, "transfer", services)) return false;
        if (services->IsObject()) {
            if (name->StrictEquals(key("Texture2D"))) {
                const struct {
                    const char* name;
                    Method kind;
                    int length;
                    bool getter;
                    Method setter;
                } entries[]{
                    {"initDefault", TEXTURE_INIT_DEFAULT, 1, false, NO_SETTER}, {"onLoaded", TEXTURE_LOADED, 0, false, NO_SETTER}, {"image", TEXTURE_IMAGE_GET, 0, true, TEXTURE_IMAGE_SET}, {"mipmaps", TEXTURE_MIPMAPS_GET, 0, true, TEXTURE_MIPMAPS_SET}};
                for (const auto& entry : entries)
                    if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), entry.name, entry.kind, entry.length, entry.getter, entry.setter, {services}, false, true)) return false;
            } else if (name->StrictEquals(key("TextureBase"))) {
                if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "destroy", TEXTURE_DESTROY, 0, false, NO_SETTER, {services}, false, true)) return false;
            } else if (name->StrictEquals(key("SimpleTexture"))) {
                Value dependencyPrototype, dependencyDescriptors, cachePrototype, cacheDescriptors;
                if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "uploadData", TEXTURE_UPLOAD, 1, false, NO_SETTER, {services}, false, true) || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "_onAfterAssignImage", TEXTURE_AFTER_IMAGE, 1, false, NO_SETTER, {services}, false, true) || !get(services, "dependencyPrototype", dependencyPrototype) || !dependencyPrototype->IsObject() || !get(services, "dependencyDescriptors", dependencyDescriptors) || !dependencyDescriptors->IsObject() || !get(services, "cachePrototype", cachePrototype) || !cachePrototype->IsObject() || !get(services, "cacheDescriptors", cacheDescriptors) || !cacheDescriptors->IsObject() || !installMember(dependencyPrototype.As<v8::Object>(), dependencyDescriptors.As<v8::Object>(), "getDeps", ASSET_DEPENDENCIES_GET, 1, false, NO_SETTER, {}, true, true) || !installMember(cachePrototype.As<v8::Object>(), cacheDescriptors.As<v8::Object>(), "has", ASSET_CACHE_HAS, 1, false, NO_SETTER, {}, true, true) || !installMember(cachePrototype.As<v8::Object>(), cacheDescriptors.As<v8::Object>(), "get", ASSET_CACHE_LOOKUP, 1, false, NO_SETTER, {}, true, true)) return false;
            }
        }
    }
    if (!get(metadata, "assetInitialization", setup)) return false;
    if (setup->IsObject()) {
        Value utilities, map;
        if (!get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject() || !get(setup, "utilities", utilities) || !get(setup, "createMap", map) || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "_ctor", ASSET_CTOR, 0, false, NO_SETTER, {utilities, map}, false, true)) return false;
        if (!get(setup, "nativeFile", value)) return false;
        if (value->IsTrue()) {
            const auto packet = v8::Object::New(isolate());
            if (!make(ASSET_FILE_GET, "get", 0, {}, value, false, true) || !packet->CreateDataProperty(context(), key("get"), value).FromMaybe(false) || !make(ASSET_FILE_SET, "set", 1, {}, value, false, true) || !packet->CreateDataProperty(context(), key("set"), value).FromMaybe(false)) return false;
            response = packet;
        }
    }
    if (!get(metadata, "materialInitialization", setup)) return false;
    if (setup->IsObject()) {
        Value descriptor, original;
        if (!get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject() || !get(descriptors, "_ctor", descriptor) || !get(descriptor, "value", original) || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "_ctor", MATERIAL_CTOR, 0, false, NO_SETTER, {original}, false, true)) return false;
    }
    if (!get(metadata, "materialPassCache", setup)) return false;
    if (setup->IsObject()) {
        if (!get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject() || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "_onPassesUpdated", MATERIAL_PASSES_UPDATE, 0, false, NO_SETTER, {}, false, true)) return false;
    }
    if (!get(metadata, "materialAPI", setup)) return false;
    if (setup->IsObject()) {
        Value base, editor, warn;
        if (!get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject() || !get(setup, "base", base) || !get(setup, "editor", editor) || !get(setup, "warn", warn)) return false;
        const Arguments captures{base, editor, warn};
        const struct {
            const char* name;
            Method kind;
            int length;
        } methods[]{
            {"getSharedMaterial", MATERIAL_GET_SHARED, 0}, {"setSharedMaterial", MATERIAL_SET_SHARED, 2}, {"getMaterialInstance", MATERIAL_GET_INSTANCE, 0}, {"setMaterialInstance", MATERIAL_SET_INSTANCE, 1}, {"getRenderMaterial", MATERIAL_GET_RENDER, 0}};
        for (const auto& entry : methods)
            if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), entry.name, entry.kind, entry.length, false, NO_SETTER, captures, true, true)) return false;
        if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "sharedMaterials", MATERIAL_SHARED_GET, 0, true, MATERIAL_SHARED_SET, captures, false, true) || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "materials", MATERIAL_INSTANCES_GET, 0, true, MATERIAL_INSTANCES_SET, captures, false, true)) return false;
    }
    if (!get(metadata, "materialInstance", setup)) return false;
    if (setup->IsObject()) {
        Value parent;
        if (!get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject() || !get(setup, "parent", parent)) return false;
        if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "parent", MATERIAL_PARENT_GET, 0, true, NO_SETTER, {parent}, false, true) || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "owner", MATERIAL_OWNER_GET, 0, true, NO_SETTER, {}, false, true)) return false;
        if (!get(setup, "initialize", value)) return false;
        if (value->IsTrue()) {
            Value descriptor, original;
            if (!get(descriptors, "_ctor", descriptor) || !get(descriptor, "value", original) || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "_ctor", MATERIAL_INSTANCE_CTOR, 1, false, NO_SETTER, {original, parent}, false, true)) return false;
        }
        if (!get(setup, "runtime", value)) return false;
        if (value->IsTrue()) {
            Value renderer, rendererPrototype, rendererDescriptors;
            if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "_onRebuildPSO", MATERIAL_REBUILD, 0, false, NO_SETTER, {}, false, true) || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "destroy", MATERIAL_INSTANCE_DESTROY, 0, false, NO_SETTER, {}, false, true) || !get(setup, "renderer", renderer) || !get(renderer, "prototype", rendererPrototype) || !rendererPrototype->IsObject() || !get(renderer, "descriptors", rendererDescriptors) || !rendererDescriptors->IsObject() || !installMember(rendererPrototype.As<v8::Object>(), rendererDescriptors.As<v8::Object>(), "_onRebuildPSO", ASSET_NOOP, 2, false, NO_SETTER, {}, true, true)) return false;
        }
    }
    if (!get(metadata, "materialSlots", setup)) return false;
    if (setup->IsObject()) {
        if (!get(setup, "views", value) || !value->IsObject()) return false;
        root(value, materialViews);
        const auto packet = v8::Object::New(isolate());
        for (const auto& entry : {std::pair<const char*, Method>{"bind", MATERIAL_BIND}, {"sync", MATERIAL_SYNC}, {"release", MATERIAL_RELEASE}, {"view", MATERIAL_VIEW}}) {
            const char* name = entry.second == MATERIAL_BIND ? "bindNativeMaterialSlots" : entry.second == MATERIAL_SYNC  ? "syncNativeMaterialSlots"
                                                                                       : entry.second == MATERIAL_RELEASE ? "releaseNativeMaterialSlots"
                                                                                                                          : "materialView";
            if (!make(entry.second, name, entry.second == MATERIAL_VIEW ? 2 : 1, {}, value, true) || !packet->CreateDataProperty(context(), key(entry.first), value).FromMaybe(false)) return false;
        }
        response = packet;
    }
    if (!get(metadata, "sprite", setup)) return false;
    if (setup->IsObject()) {
        if (!get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject()) return false;
        if (!renderEntityClass.isObject()) {
            Value entityPrototype, entityDescriptors;
            if (!get(setup, "entity", type) || !type->IsFunction() || !get(type, "prototype", entityPrototype) || !entityPrototype->IsObject() || !get(setup, "entityDescriptors", entityDescriptors) || !entityDescriptors->IsObject() || !installMember(entityPrototype.As<v8::Object>(), entityDescriptors.As<v8::Object>(), "initSharedBuffer", ENTITY_SHARED_BUFFER, 0, false, NO_SETTER, {}, true, true)) return false;
            root(type, renderEntityClass);
        }
        if (!spriteFrameGet.isObject()) {
            if (!make(SPRITE_FRAME_GET, "get", 0, {}, value, false, true)) return false;
            root(value, spriteFrameGet);
            if (!make(SPRITE_FRAME_SET, "set", 1, {}, value, false, true)) return false;
            root(value, spriteFrameSet);
        }
        const auto proto = prototype.As<v8::Object>(), snapshot = descriptors.As<v8::Object>();
        if (!installMember(proto, snapshot, "_ctor", SPRITE_CTOR, 0, false, NO_SETTER, {setup}, false, true) || !installMember(proto, snapshot, "_bindFillCenter", SPRITE_CENTER_BIND, 0, false, NO_SETTER, {}, true, true) || !installMember(proto, snapshot, "_releaseFillCenterView", SPRITE_CENTER_RELEASE, 0, false, NO_SETTER, {}, true, true)) return false;
        Value home;
        if (!get(setup, "home", home) || !installRendererRestoration(prototype, descriptors, key("Sprite"), undefined(), home)) return false;
        Value api;
        if (!get(setup, "api", api)) return false;
        if (api->IsObject() && !installSpritePublic(proto, snapshot, api)) return false;
    }
    if (!get(metadata, "colorOwner", setup)) return false;
    if (setup->IsObject()) {
        Value create, write;
        if (!get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject() || !get(setup, "create", create) || !get(setup, "write", write)) return false;
        if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "_color", COLOR_OWNER_GET, 0, true, COLOR_OWNER_SET, {create, write}, false, true) || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "color", COLOR_PUBLIC_GET, 0, true, COLOR_PUBLIC_SET, {}, false, true)) return false;
        if (!installRendererRestoration(prototype, descriptors, key("UIRenderer"), undefined(), undefined())) return false;
        Value cleanup;
        if (!get(setup, "cleanup", cleanup)) return false;
        if (cleanup->IsObject() && !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "_onPreDestroy", RENDERER_PRE_DESTROY, 0, false, NO_SETTER, {cleanup}, false, true)) return false;
    }
    if (!get(metadata, "backendFacade", setup)) return false;
    if (setup->IsObject()) {
        Value calls, backend;
        if (!get(setup, "calls", calls) || !get(setup, "backend", backend) || !configureBackendFacade(calls, backend)) return false;
    }
    if (!get(metadata, "colorView", setup)) return false;
    if (setup->IsObject()) {
        if (!get(setup, "valueTypes", value) || !configureComponentValues(value) || !get(setup, "bindings", value) || !value->IsObject()) return false;
        root(value, colorBindings);
        if (!get(setup, "writes", value) || !value->IsObject()) return false;
        root(value, colorWrites);
        const auto packet = v8::Object::New(isolate());
        for (const auto& entry : {std::pair<const char*, Method>{"create", COLOR_VIEW_CREATE}, {"write", COLOR_VIEW_WRITE}, {"detach", COLOR_VIEW_DETACH}}) {
            const char* name = entry.second == COLOR_VIEW_CREATE ? "nativeColorView" : entry.second == COLOR_VIEW_WRITE ? "writeNativeColor"
                                                                                                                        : "detachNativeColor";
            if (!make(entry.second, name, entry.second == COLOR_VIEW_WRITE ? 2 : 1, {}, value, true) || !packet->CreateDataProperty(context(), key(entry.first), value).FromMaybe(false)) return false;
        }
        response = packet;
    }
    if (!get(metadata, "fieldCleanup", setup)) return false;
    if (setup->IsObject()) {
        root(setup, fieldCleanup);
        for (const auto& entry : {std::pair<const char*, se::Value*>{"classTest", &originalClassTest}, {"getAttrs", &originalAttrsGet}, {"inheritance", &originalInheritance}, {"value", &originalValue}}) {
            if (!get(setup, entry.first, value) || !value->IsFunction()) return false;
            root(value, *entry.second);
        }
        Value expected, original, actual;
        if (!get(setup, "jit", value)) return false;
        fieldCleanupJIT = truth(value);
        if (!get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptor", expected) || !expected->IsObject() || !own(expected.As<v8::Object>(), "value", original)) return false;
        if (passive(prototype, "_destruct", actual) && actual->StrictEquals(original)) {
            Value configurable, enumerable, writable;
            if (!get(expected, "configurable", configurable) || !get(expected, "enumerable", enumerable) || !get(expected, "writable", writable) || !make(COMPONENT_FIELD_DESTRUCT, "_destruct", 0, {}, value)) return false;
            const auto attributes = static_cast<v8::PropertyAttribute>((truth(enumerable) ? 0 : v8::DontEnum) | (truth(configurable) ? 0 : v8::DontDelete) | (truth(writable) ? 0 : v8::ReadOnly));
            if (!prototype.As<v8::Object>()->DefineOwnProperty(context(), key("_destruct"), value, attributes).FromMaybe(false)) return false;
        }
    }
    if (!get(metadata, "componentState", setup)) return false;
    if (setup->IsObject()) {
        const auto state = v8::Object::New(isolate());
        for (const auto* name : {"nativeNamespace", "restoredNodes", "activationState", "nativeActivation", "nativeFlagAccessors", "frames", "legacy"}) {
            if (!get(setup, name, value) || !state->CreateDataProperty(context(), key(name), value).FromMaybe(false)) return false;
        }
        root(state, componentState);
        Value activation, nativeActivation;
        if (!get(setup, "activation", activation) || !get(setup, "nativeActivation", nativeActivation)) return false;
        if (truth(nativeActivation) && activation->IsObject()) {
            Value owner, snapshot;
            if (!get(activation, "prototype", owner) || !owner->IsObject() || !get(activation, "descriptors", snapshot) || !snapshot->IsObject() ||
                !installMember(owner.As<v8::Object>(), snapshot.As<v8::Object>(), "activateComp", COMPONENT_ACTIVATE, 1, false, NO_SETTER, {}, true, true)) return false;
        }
        if (!get(setup, "dispatch", value)) return false;
        if (value->IsFunction() && !tagAssetMethod(value, COMPONENT_ACTIVATION_DISPATCH, {})) return false;
        if (!get(setup, "prototype", prototype)) return false;
        if (prototype->IsObject()) {
            if (!get(setup, "descriptors", descriptors) || !descriptors->IsObject() ||
                !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "uuid", SYSTEM_GET, 0, true, NO_SETTER, {key("_id")}, true, true) ||
                !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "enabledInHierarchy", COMPONENT_HIERARCHY_GET, 0, true, NO_SETTER, {}, true, true) ||
                !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "internalOnDestroy", SYSTEM_GET, 0, true, NO_SETTER, {key("onDestroy")}, true, true)) return false;
            Value api;
            if (!get(setup, "api", api)) return false;
            if (truth(api)) {
                const auto proto = prototype.As<v8::Object>(), snapshot = descriptors.As<v8::Object>();
                if (!installMember(proto, snapshot, "name", COMPONENT_NAME_GET, 0, true, SYSTEM_SET, {key("_name")}, true, true) ||
                    !installMember(proto, snapshot, "enabled", SYSTEM_GET, 0, true, COMPONENT_DEFAULT_ENABLED_SET, {key("_enabled")}, true, true) ||
                    !installMember(proto, snapshot, "__scriptAsset", COMPONENT_SCRIPT_ASSET, 0, true, NO_SETTER, {}, true, true) ||
                    !installMember(proto, snapshot, "_isOnLoadCalled", COMPONENT_LOAD_STATE, 0, true, NO_SETTER, {}, true, true) ||
                    !installMember(proto, snapshot, "_getRenderScene", COMPONENT_RENDER_SCENE, 0, false, NO_SETTER, {}, true, true)) return false;
                for (const char* name : {"addComponent", "getComponent", "getComponents", "getComponentInChildren", "getComponentsInChildren"})
                    if (!installMember(proto, snapshot, name, COMPONENT_NODE_CALL, 1, false, NO_SETTER, {key(name)}, true, true)) return false;
                for (const auto& entry : {std::pair<const char*, const char*>{"internalUpdate", "update"}, {"internalLateUpdate", "lateUpdate"}, {"internalPreload", "__preload"}, {"internalOnLoad", "onLoad"}, {"internalStart", "start"}, {"internalOnEnable", "onEnable"}, {"internalOnDisable", "onDisable"}})
                    if (!installMember(proto, snapshot, entry.first, SYSTEM_GET, 0, true, NO_SETTER, {key(entry.second)}, true, true)) return false;
            }
        }
        if (!get(setup, "requestInstallers", value)) return false;
        if (truth(value)) {
            const auto packet = v8::Object::New(isolate());
            if (!make(COMPONENT_INSTALL, "installBoundState", 1, {}, value, true) || !packet->CreateDataProperty(context(), key("installBoundState"), value).FromMaybe(false)) return false;
            if (!make(COMPONENT_CLEAR, "clearRestoredNode", 1, {}, value, true) || !packet->CreateDataProperty(context(), key("clearRestoredNode"), value).FromMaybe(false)) return false;
            Value construction;
            if (!get(setup, "construction", construction)) return false;
            if (construction->IsObject() && !installScriptComponentConstructor(construction, packet)) return false;
            response = packet;
        }
    }
    if (!get(metadata, "componentCleanup", setup)) return false;
    if (setup->IsObject()) {
        if (!get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject()) return false;
        const auto proto = prototype.As<v8::Object>(), snapshot = descriptors.As<v8::Object>();
        if (!installMember(proto, snapshot, "destroy", COMPONENT_DESTROY, 0, false, NO_SETTER, {}) || !installMember(proto, snapshot, "_destroyImmediate", COMPONENT_DESTROY_IMMEDIATE, 0, false, NO_SETTER, {}) || !installMember(proto, snapshot, "_onPreDestroy", COMPONENT_PRE_DESTROY, 0, false, NO_SETTER, {})) return false;
        nativeComponentCleanup = true;
    }
    if (!get(metadata, "uiComponent", setup)) return false;
    if (setup->IsObject()) {
        Value restoration;
        if (!get(setup, "restoration", restoration)) return false;
        if (restoration->IsObject()) {
            Value name, dependencies, home;
            if (!get(setup, "prototype", prototype) || !get(restoration, "descriptors", descriptors) || !get(restoration, "dependencies", dependencies) || !get(restoration, "home", home) || !get(setup, "name", name) || !installRendererRestoration(prototype, descriptors, name, dependencies, home)) return false;
            Value descriptor, write;
            if (!get(descriptors, "string", descriptor)) return false;
            if (descriptor->IsObject()) {
                Value backend;
                if (!get(setup, "backend", backend) || !get(backend, "setString", write) || !get(write, "value", write)) return false;
                Value replacement, getter, setter;
                if (!get(descriptor, "get", getter) || !get(descriptor, "set", setter)) return false;
                for (const char* field : {"string", "_string"}) {
                    Value current, selectedGet, selectedSet, configurable, enumerable;
                    if (!prototype.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key(field)).ToLocal(&current)) return false;
                    if (!current->IsObject()) continue;
                    if (!get(current, "get", selectedGet) || !get(current, "set", selectedSet) || !get(current, "configurable", configurable)) return false;
                    if (!getter->StrictEquals(selectedGet) || !setter->StrictEquals(selectedSet) || !configurable->IsTrue()) continue;
                    if (replacement.IsEmpty() && !make(RENDERER_STRING_SET, "set", 1, {name, dependencies, write}, replacement, true, true)) return false;
                    if (!get(current, "enumerable", enumerable)) return false;
                    v8::PropertyDescriptor property(getter, replacement);
                    property.set_configurable(true);
                    property.set_enumerable(truth(enumerable));
                    if (!prototype.As<v8::Object>()->DefineProperty(context(), key(field), property).FromMaybe(false)) return false;
                }
            }
        }
        Value values;
        if (restoration->IsObject()) {
            Value name, dependencies, api;
            if (!get(setup, "name", name)) return false;
            if (name->StrictEquals(key("Graphics")) || name->StrictEquals(key("Mask"))) {
                Value cleanup, home;
                if (!get(restoration, "dependencies", dependencies)) return false;
                if (dependencies->IsObject()) {
                    if (!get(dependencies, "cleanup", cleanup)) return false;
                    if (truth(cleanup)) {
                        const auto proto = prototype.As<v8::Object>(), snapshot = descriptors.As<v8::Object>();
                        if (!get(restoration, "home", home) ||
                            !installMember(proto, snapshot, "_onPreDestroy", RENDERER_SHELL_PRE_DESTROY, 0, false, NO_SETTER, {home}, true, true) ||
                            !installMember(proto, snapshot, "_destroyNative", name->StrictEquals(key("Graphics")) ? GRAPHICS_SHELL_DESTROY : MASK_SHELL_DESTROY, 0, false, NO_SETTER, {}, true, true)) return false;
                        if (name->StrictEquals(key("Graphics")) && !installMember(proto, snapshot, "_setMask", GRAPHICS_MASK_SET, 1, false, NO_SETTER, {}, true, true)) return false;
                    }
                }
            }
            if (name->StrictEquals(key("Label"))) {
                if (!get(restoration, "dependencies", dependencies) || !get(dependencies, "api", api)) return false;
                if (api->IsObject() && !installLabelPublic(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), dependencies)) return false;
            } else if (name->StrictEquals(key("Mask"))) {
                if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "type", SYSTEM_GET, 0, true, NO_SETTER, {key("_type")}, true, true)) return false;
            } else if (name->StrictEquals(key("Graphics"))) {
                if (!get(restoration, "dependencies", dependencies)) return false;
                if (dependencies->IsObject()) {
                    if (!get(dependencies, "api", api)) return false;
                    if (api->IsObject() && !installGraphicsPublic(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), api)) return false;
                }
            }
        }
        if (!get(setup, "valueTypes", values) || !configureComponentValues(values)) return false;
        Value defaults;
        if (!get(setup, "defaults", defaults) || !captureComponentCloneDefaults(defaults)) return false;
        Value renderer;
        if (!get(setup, "renderer", renderer)) return false;
        if (!renderer->IsObject() && !get(setup, "baseRenderer", renderer)) return false;
        if (renderer->IsObject()) {
            if (!renderEntityClass.isObject()) {
                if (!get(renderer, "entity", type) || !type->IsFunction() || !get(type, "prototype", prototype) || !prototype->IsObject() || !get(renderer, "descriptors", descriptors) || !descriptors->IsObject() || !installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "initSharedBuffer", ENTITY_SHARED_BUFFER, 0, false, NO_SETTER, {}, true, true)) return false;
                root(type, renderEntityClass);
            }
            if (!maskFieldGet.isObject()) {
                if (!make(MASK_FIELD_GET, "get", 0, {}, value, false, true)) return false;
                root(value, maskFieldGet);
                if (!make(MASK_FIELD_SET, "set", 1, {}, value, false, true)) return false;
                root(value, maskFieldSet);
            }
        }
        if (!get(setup, "name", value)) return false;
        Value calls, initialize, facade;
        if (!get(setup, "calls", calls) || !get(setup, "initialize", initialize) || !get(setup, "facade", facade)) return false;
        // Previous bundles describe only UITransform; their constructor remains supported.
        if (value->StrictEquals(key("UITransform")) || (calls->IsObject() && initialize->IsFunction() && facade->IsBoolean())) {
            Value backend, expected, original;
            if (!get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptor", expected) || !expected->IsObject() || !own(expected.As<v8::Object>(), "value", original) || !get(setup, "backend", backend) || !backend->IsObject()) return false;
            const auto snapshot = v8::Object::New(isolate());
            snapshot->CreateDataProperty(context(), key("_ctor"), expected).Check();
            if (!installMember(prototype.As<v8::Object>(), snapshot, "_ctor", UI_CTOR, 0, false, NO_SETTER, {backend, original, setup})) return false;
            if (!configureControl(setup, prototype.As<v8::Object>(), backend)) return false;
            if (value->StrictEquals(key("UIOpacity"))) {
                Value restoration, members;
                if (!get(setup, "restoration", restoration)) return false;
                if (restoration->IsObject() && (!get(restoration, "descriptors", members) || !members->IsObject() ||
                                                !installMember(prototype.As<v8::Object>(), members.As<v8::Object>(), "opacity", SYSTEM_GET, 0, true, NO_SETTER, {key("_opacity")}, true, true))) return false;
            }
            if (calls->IsObject() && !configureBackendFacade(calls, backend)) return false;
        }
    }
    if (!get(metadata, "uiTransform", setup)) return false;
    if (setup->IsObject()) {
        if (!get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject()) return false;
        for (const auto& entry : {std::pair<const char*, se::Value*>{"size", &uiSize}, {"vec2", &uiVec2}, {"valueType", &uiValueType}}) {
            if (!get(setup, entry.first, value) || !value->IsFunction()) return false;
            root(value, *entry.second);
        }
        if (!get(setup, "nativeLayoutSignals", value)) return false;
        nativeUILayoutSignals = truth(value);
        if (!get(prototype, "constructor", value)) return false;
        root(value, cloneUIClass);
        if (!captureUICloneDefaults()) return false;
        for (const char* field : {"width", "height"})
            if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), field, VIEW_MEMBER_GET, 0, true, NO_SETTER, {key("_contentSize"), key(field)}, true, true)) return false;
        for (const auto& entry : {std::pair<const char*, const char*>{"contentSize", "_contentSize"}, {"anchorPoint", "_anchorPoint"}})
            if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), entry.first, SYSTEM_GET, 0, true, NO_SETTER, {key(entry.second)}, true, true)) return false;
        for (const auto& entry : {std::pair<const char*, const char*>{"anchorX", "x"}, {"anchorY", "y"}})
            if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), entry.first, VIEW_MEMBER_GET, 0, true, NO_SETTER, {key("_anchorPoint"), key(entry.second)}, true, true)) return false;
        if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "_onPreDestroy", UI_PRE_DESTROY, 0, false, NO_SETTER, {})) return false;
        for (const char* name : {"getBoundingBox", "getBoundingBoxToWorld"})
            if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), name, UI_BOUNDS, 0, false, NO_SETTER, {key(name)}, true, true)) return false;
        Value vector;
        if (!get(setup, "vector", vector)) return false;
        if (vector->IsFunction()) {
            for (const char* name : {"convertToNodeSpaceAR", "convertToWorldSpaceAR"}) {
                const auto backend = std::string(name) + "XYZ";
                if (!installMember(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), name, UI_SPACE_CONVERT, 2, false, NO_SETTER, {setup, key(backend.c_str())}, true, true)) return false;
            }
        }
    }
    if (!get(metadata, "nodeViews", setup)) return false;
    if (setup->IsObject()) {
        if (!get(setup, "type", type) || !type->IsObject() || !get(type, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject() || !get(setup, "staticDescriptors", statics) || !statics->IsObject()) return false;
        root(type, viewNodeClass);
        if (!get(setup, "classRegistry", value) || !value->IsObject()) return false;
        root(value, classRegistry);
        if (!get(setup, "serialization", value) || !value->IsObject()) return false;
        root(value, serializationState);
        const auto proto = prototype.As<v8::Object>(), snapshot = descriptors.As<v8::Object>();
        Value addition, components;
        if (!get(setup, "addition", addition)) return false;
        if (addition->IsObject()) {
            if (!get(addition, "components", components)) return false;
            if (truth(components) && !installMember(proto, snapshot, "addComponent", NODE_ADD_COMPONENT, 1, false, NO_SETTER, {addition}, true, true)) return false;
        }
        if (!get(setup, "nativeDestruction", value)) return false;
        Value runtimeViews;
        if (!get(setup, "runtimeViews", runtimeViews)) return false;
        if (truth(runtimeViews) && (!installMember(proto, snapshot, "active", BIT_GET, 0, true, NODE_ACTIVE_SET, {key("_sharedUint8Arr"), v8::Integer::New(isolate(), 0), v8::Integer::New(isolate(), 2)}, false, true) || !installMember(proto, snapshot, "_parent", NODE_PARENT_GET, 0, true, NODE_PARENT_SET, {}, false, true) || !installMember(proto, snapshot, "prefab", SYSTEM_GET, 0, true, NO_SETTER, {key("_prefab")}, false, true) || !installMember(proto, snapshot, "_siblingIndex", BUFFER_GET, 0, true, BUFFER_SET, {key("_sharedInt32Arr"), v8::Integer::New(isolate(), 0)}, false, true))) return false;
        if (truth(runtimeViews)) {
            for (const char* name : {"activeInHierarchy", "_activeInHierarchy"})
                if (!installMember(proto, snapshot, name, BIT_GET, 0, true, BIT_SET, {key("_sharedUint8Arr"), v8::Integer::New(isolate(), 0), v8::Integer::New(isolate(), 1)}, false, true)) return false;
            if (!installMember(proto, snapshot, "_layer", BUFFER_GET, 0, true, BUFFER_SET, {key("_sharedUint32Arr"), v8::Integer::New(isolate(), 1)}) || !installMember(proto, snapshot, "_active", BIT_GET, 0, true, BIT_SET, {key("_sharedUint8Arr"), v8::Integer::New(isolate(), 0), v8::Integer::New(isolate(), 2)})) return false;
            if (!installMember(proto, snapshot, "_static", BIT_GET, 0, true, BIT_SET, {key("_sharedUint8Arr"), v8::Integer::New(isolate(), 0), v8::Integer::New(isolate(), 4)}) ||
                !installMember(proto, snapshot, "_skewType", BUFFER_GET, 0, true, BUFFER_SET, {key("_sharedUint8Arr"), v8::Integer::New(isolate(), 1)})) return false;
            if (!installMember(proto, snapshot, "parent", NODE_PUBLIC_PARENT_GET, 0, true, NODE_PUBLIC_PARENT_SET, {}, false, true) || !installMember(proto, snapshot, "addChild", NODE_ADD_CHILD, 1, false, NO_SETTER, {}, false, true)) return false;
            for (const char* name : {"setParent", "removeChild", "removeAllChildren", "removeFromParent"}) {
                Value expected, original;
                if (!get(snapshot, name, expected)) return false;
                if (!expected->IsObject()) continue;
                if (!get(expected, "value", original) || !original->IsFunction() || !installMember(proto, snapshot, name, NODE_HIERARCHY_METHOD, 0, false, NO_SETTER, {original}, true, true)) return false;
            }
        }
        Value worldPosition;
        if (!get(setup, "worldPosition", worldPosition)) return false;
        if (worldPosition->IsObject() && !installMember(proto, snapshot, "getWorldPosition", NODE_WORLD_POSITION, 1, false, NO_SETTER, {worldPosition}, false, true, false, "getWorldPosition")) return false;
        Value batch;
        if (!get(setup, "batch", batch)) return false;
        if (batch->IsObject()) {
            Value sync;
            if (!get(batch, "sync", sync) || !tagAssetMethod(sync, NODE_SYNC, {}) || !installMember(proto, snapshot, "_onBatchCreated", NODE_BATCH, 1, false, NO_SETTER, {batch}, false, true)) return false;
        }
        if (truth(value) && (!installMember(proto, snapshot, "destroy", NODE_PUBLIC_DESTROY, 0, false, NO_SETTER, {}, false, true) || !installMember(proto, snapshot, "_destroyImmediate", NODE_PUBLIC_IMMEDIATE, 0, false, NO_SETTER, {}, false, true) || !installMember(proto, snapshot, "destroyAllChildren", NODE_DESTROY_CHILDREN, 0, false, NO_SETTER, {}, true, true))) return false;
        const struct {
            const char* name;
            Method kind;
            int length;
        } queries[]{
            {"getComponent", GET_COMPONENT, 1}, {"getComponents", GET_COMPONENTS, 1}, {"getComponentInChildren", GET_CHILD_COMPONENT, 1}, {"getComponentsInChildren", GET_CHILD_COMPONENTS, 1}};
        for (const auto& entry : queries)
            if (!installMember(proto, snapshot, entry.name, entry.kind, entry.length, false, NO_SETTER, {})) return false;
        const struct {
            const char* name;
            Method kind;
            int length;
        } helpers[]{
            {"_findComponent", FIND_COMPONENT, 2}, {"_findComponents", FIND_COMPONENTS, 3}, {"_findChildComponent", FIND_CHILD_COMPONENT, 2}, {"_findChildComponents", FIND_CHILD_COMPONENTS, 3}};
        for (const auto& entry : helpers)
            if (!installMember(type.As<v8::Object>(), statics.As<v8::Object>(), entry.name, entry.kind, entry.length, false, NO_SETTER, {})) return false;
        Value restore;
        if (!get(setup, "restore", restore)) return false;
        if (restore->IsObject()) {
            root(restore, componentRestore);
            const auto methods = v8::Object::New(isolate()), packet = v8::Object::New(isolate());
            for (const auto& entry : {std::pair<const char*, Method>{"read", COMPONENT_RESTORE_READ}, {"mount", COMPONENT_RESTORE_MOUNT}, {"commit", COMPONENT_RESTORE_COMMIT}}) {
                Value original, body, proxy;
                if (!get(restore, entry.first, original) || !make(entry.second, "", entry.second == COMPONENT_RESTORE_MOUNT ? 2 : 1, {}, body, true) || !publicUtilityProxy(original, body, proxy) || !tagAssetMethod(original, entry.second, {}) || !methods->CreateDataProperty(context(), key(entry.first), proxy).FromMaybe(false)) return false;
            }
            if (!packet->CreateDataProperty(context(), key("restore"), methods).FromMaybe(false) || !installMember(type.As<v8::Object>(), statics.As<v8::Object>(), "_withComponentRestore", COMPONENT_RESTORE_SCOPE, 1, false, NO_SETTER, {}, false, true) || !installMember(proto, snapshot, "getWritableComponents", COMPONENT_WRITABLE, 0, false, NO_SETTER, {}, false, true) || !installMember(proto, snapshot, "_instantiate", NODE_INSTANTIATE, 2, false, NO_SETTER, {}, false, true)) return false;
            response = packet;
        }
        Value componentDescriptor, componentGetter;
        if (!get(snapshot, "_components", componentDescriptor) || !componentDescriptor->IsObject() || !own(componentDescriptor.As<v8::Object>(), "get", componentGetter) || !installMember(proto, snapshot, "_components", COMPONENT_SNAPSHOT, 0, true, componentRestore.isObject() ? COMPONENT_RESTORE_SET : NO_SETTER, {componentGetter})) return false;
        const struct {
            const char* name;
            const char* field;
            Method setter;
        } views[]{
            {"eventProcessor", "_eventProcessor", NO_SETTER}, {"children", "_children", VIEW_SET}, {"scene", "_scene", NO_SETTER}, {"name", "_name", VIEW_SET}};
        for (const auto& entry : views)
            if (!installMember(proto, snapshot, entry.name, VIEW_GET, 0, true, entry.setter, {key(entry.field)})) return false;
        if (!installMember(proto, snapshot, "position", VIEW_GET, 0, true, NO_SETTER, {key("_lpos")}, false, true)) return false;
        const struct {
            const char* name;
            int index;
            bool setter;
        } floats[]{
            {"_getSkewX", 0, false}, {"_setSkewX", 0, true}, {"_getSkewY", 1, false}, {"_setSkewY", 1, true}, {"_getLocalOpacity", 2, false}, {"_setLocalOpacity", 2, true}, {"_getFinalOpacity", 3, false}, {"_setFinalOpacity", 3, true}};
        for (const auto& entry : floats)
            if (!installMember(proto, snapshot, entry.name, entry.setter ? BUFFER_SET : BUFFER_GET, entry.setter ? 1 : 0, false, NO_SETTER, {key("_sharedFloat32Arr"), v8::Integer::New(isolate(), entry.index)})) return false;
        if (!installMember(proto, snapshot, "_colorDirty", BIT_GET, 0, true, BIT_SET, {key("_sharedUint8Arr"), v8::Integer::New(isolate(), 0), v8::Integer::New(isolate(), 8)})) return false;
    }
    if (!get(metadata, "ui", setup)) return false;
    if (setup->IsObject()) {
        if (!get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject() || !get(setup, "warnID", value) || !value->IsFunction()) return false;
        root(value, uiWarning);
        const auto proto = prototype.As<v8::Object>(), snapshot = descriptors.As<v8::Object>();
        const struct {
            const char* name;
            Method get;
            Method set;
        } entries[]{
            {"uiTransformComp", UI_TRANSFORM_GET, UI_TRANSFORM_SET}, {"uiComp", UI_COMPONENT_GET, UI_COMPONENT_SET}, {"opacity", UI_OPACITY_GET, NO_SETTER}, {"localOpacity", UI_LOCAL_GET, UI_LOCAL_SET}};
        for (const auto& entry : entries)
            if (!installMember(proto, snapshot, entry.name, entry.get, 0, true, entry.set, {}, true)) return false;
        if (!installMember(proto, snapshot, "setOpacity", UI_OPACITY_SET, 1, false, NO_SETTER, {}, true)) return false;
    }
    if (!get(metadata, "scene", setup)) return false;
    if (setup->IsObject()) {
        if (!get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject() || !get(setup, "node", value) || !value->IsObject()) return false;
        root(value, sceneNodeClass);
        Value ctor;
        if (!get(descriptors, "_ctor", ctor) || !ctor->IsObject() || !get(ctor, "value", value) || !value->IsFunction()) return false;
        root(value, legacySceneCtor);
        const auto proto = prototype.As<v8::Object>(), snapshot = descriptors.As<v8::Object>();
        if (!installMember(proto, snapshot, "_ctor", SCENE_CTOR, 0, false, NO_SETTER, {}) || !installMember(proto, snapshot, "_globals", SCENE_GLOBAL_GET, 0, true, SCENE_GLOBAL_SET, {}) || !installMember(proto, snapshot, "globals", SCENE_GLOBAL_GET, 0, true, NO_SETTER, {}) || !installMember(proto, snapshot, "_renderScene", SCENE_RENDER_GET, 0, true, NO_SETTER, {}) || !installMember(proto, snapshot, "renderScene", SCENE_RENDER_GET, 0, true, NO_SETTER, {})) return false;
        Value loading;
        if (!get(setup, "loading", loading)) return false;
        if (loading->IsObject()) {
            root(loading, sceneLoading);
            if (!installMember(proto, snapshot, "_load", SCENE_LOAD, 0, false, NO_SETTER, {loading}, false, true) || !installMember(proto, snapshot, "_onBatchCreated", SCENE_BATCH, 1, false, NO_SETTER, {loading}, false, true)) return false;
        }
    }
    return true;
}
bool adapt_native_director_assets(unsigned operation, const se::Value& first, const se::Value& second, bool& handled) {
    // Older bundles supply no asset service identities and keep their adapter.
    handled = (operation == 0 && sceneLoading.isObject()) || (assetManagement.isObject() && (operation == 1 || operation == 2 || operation == 3 || (operation == 4 && first.isBoolean() && (first.toBoolean() || (schedulerRuntime.isObject() && nativeDirector.isObject())))));
    if (!handled) return true;
    v8::TryCatch catcher(isolate());
    Value a, b, release, ignored;
    se::internal::seToJsValue(isolate(), first, &a);
    se::internal::seToJsValue(isolate(), second, &b);
    const bool ok = [&] {
        if (operation == 0) return dynamic(a, "_load", {}, ignored);
        if (operation == 1) {
            Value scene, method;
            return get(a, "emit", method) && get(b, "renderScene", scene) && call(method, a, {key("scene-changed-for-persists"), scene}, ignored);
        }
        if (operation == 4) {
            if (first.toBoolean()) return get(js(assetManagement), "manager", release) && dynamic(release, "releaseAll", {}, ignored);
            return get(js(legacy), "director", release) && dynamic(release, "getScheduler", {}, release) && dynamic(release, "unscheduleAll", {}, ignored);
        }
        if (!get(js(assetManagement), "release", release)) return false;
        auto* director = cc::Director::getInstance();
        if (operation == 3) {
            cc::Node* node = nullptr;
            if (!sevalue_to_native(first, &node) || !node) return false;
            return set(a, "_originalSceneId", key(truth(b) ? director->getOriginalSceneId(node).c_str() : "")) && dynamic(release, truth(b) ? "_addPersistNodeRef" : "_removePersistNodeRef", {a}, ignored);
        }
        Value object, method, nodes;
        if (!objectMethod("create", object, method) || !call(method, object, {v8::Null(isolate())}, nodes)) return false;
        struct References {
            std::vector<cc::Node*> nodes;
            ~References() {
                for (auto* node : nodes) node->release();
            }
        } references{director->getPersistRootNodes()};
        for (auto* node : references.nodes) node->addRef();
        const auto values = v8::Array::New(isolate(), static_cast<int>(references.nodes.size()));
        for (uint32_t i = 0; i < references.nodes.size(); ++i) {
            se::Value wrapper;
            Value value;
            if (!nativevalue_to_se(references.nodes[i], wrapper)) return false;
            se::internal::seToJsValue(isolate(), wrapper, &value);
            if (!values->CreateDataProperty(context(), i, value).FromMaybe(false)) return false;
        }
        return each(values, [&](Value node) {
                   Value uuid;
                   return get(node, "uuid", uuid) && set(nodes, uuid, node);
               }) &&
               dynamic(release, "_autoRelease", {a, b, nodes}, ignored);
    }();
    if (!ok && catcher.HasCaught()) {
        const auto error = catcher.Exception();
        catcher.Reset();
        se::HandleObject envelope(se::Object::createPlainObject());
        envelope->_getJSObject()->CreateDataProperty(context(), key("error"), error).Check();
        capture_native_event_error(envelope.get());
        if (catcher.HasCaught()) catcher.ReThrow();
    }
    return ok;
}
bool invoke_native_canvas_view(se::Object* receiver, unsigned phase, bool& handled) {
    handled = nativeCanvasView;
    if (!handled) return true;
    Value ignored;
    return dynamic(receiver->_getJSObject(), "_syncCanvasView", {v8::Integer::NewFromUnsigned(isolate(), phase)}, ignored);
}
bool finish_native_component_wrapper(se::Object* receiver, const char* stage, se::Object* owner, bool& handled) {
    const std::string name(stage);
    handled = (nativeObjectCleanup && name == "immediate") || (nativeComponentCleanup && (name == "timers" || name == "preDestroy" || name == "release"));
    if (!handled) return true;
    v8::TryCatch catcher(isolate());
    Value ignored;
    const auto target = receiver->_getJSObject();
    bool ok;
    if (name == "immediate") {
        Value flags;
        int32_t bits;
        ok = get(target, "_objFlags", flags) && flags->Int32Value(context()).To(&bits);
        if (ok && !(bits & 1)) ok = dynamic(target, "_destroyImmediate", {}, ignored);
    } else {
        ok = name == "release" ? releaseComponent(target, owner ? Value(owner->_getJSObject()) : Value(v8::Null(isolate())))
                               : dynamic(target, name == "timers" ? "unscheduleAllCallbacks" : "_onPreDestroy", {}, ignored);
    }
    if (!ok && catcher.HasCaught()) {
        const auto thrown = catcher.Exception();
        catcher.Reset();
        dynamic(js(legacy), "_throw", {thrown}, ignored);
    }
    return ok;
}
bool invoke_native_node_runtime_method(Value receiver, Value method, const Arguments& arguments, Value& result, bool& handled) {
    Value data;
    handled = false;
    if (method->IsProxy()) {
        for (const auto& entry : strictMethods) {
            if (!method->StrictEquals(js(entry.function))) continue;
            handled = true;
            return run(js(entry.data).As<v8::Object>(), receiver, arguments, result);
        }
    }
    if (!tagged(method, data)) return false;
    if (!data->IsArray()) return true;
    handled = true;
    return run(data.As<v8::Object>(), receiver, arguments, result);
}
bool get_native_vec2_constructor_target(Value constructor, Value& target) {
    target = constructor;
    if (!constructor->IsProxy() || methodKey.IsEmpty()) return true;
    const auto proxy = constructor.As<v8::Proxy>();
    Value handler = proxy->GetHandler(), data, kind;
    if (!handler->IsObject()) return true;
    if (!handler.As<v8::Object>()->GetPrivate(context(), methodKey.Get(isolate())).ToLocal(&data)) return false;
    if (!data->IsArray()) return true;
    if (!data.As<v8::Array>()->Get(context(), 0).ToLocal(&kind)) return false;
    if (!kind->StrictEquals(v8::Integer::New(isolate(), VEC2_CONSTRUCT))) return true;
    // This proxy only adapts apply/construct. Its construct trap reads the
    // original class's parent, preserving the declared super semantics.
    target = proxy->GetTarget();
    return true;
}
bool get_native_node_runtime_field(Value receiver, const char* name, Value& result, bool& handled) {
    handled = false;
    if (!receiver->IsObject() || receiver->IsProxy() || methodKey.IsEmpty()) return true;
    Value descriptor, getter;
    if (!receiver.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key(name)).ToLocal(&descriptor)) return false;
    if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "get", getter)) return true;
    return invoke_native_node_runtime_method(receiver, getter, {}, result, handled);
}
bool is_native_component_hierarchy_getter(Value method) {
    Value data, kind;
    if (method->IsProxy()) {
        for (const auto& entry : strictMethods)
            if (method->StrictEquals(js(entry.function))) {
                data = js(entry.data);
                break;
            }
        if (data.IsEmpty()) return false;
    } else if (!tagged(method, data))
        return false;
    return data->IsArray() && data.As<v8::Array>()->Get(context(), 0).ToLocal(&kind) && kind->StrictEquals(v8::Integer::New(isolate(), COMPONENT_HIERARCHY_GET));
}
#endif
