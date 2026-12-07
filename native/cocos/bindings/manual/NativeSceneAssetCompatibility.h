/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include "bindings/jswrapper/config.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <v8.h>
    #include <functional>
    #include <vector>
    #include "bindings/manual/NativePrefabPlan.h"

namespace se {
class Value;
}

namespace cc::bindings {
bool installLegacySceneLoading(const se::Value &prototype, const se::Value &descriptors, const se::Value &loading);
bool adaptLegacySceneLoading(const se::Value &scene, bool &handled);
bool isNativePrefabBindingInstalled();
bool installNativePrefabBinding(v8::Local<v8::Value> setup, v8::Local<v8::Value> &response);

namespace scene_asset_compat {
using Value = v8::Local<v8::Value>;
using Object = v8::Local<v8::Object>;
using Arguments = std::vector<Value>;

// Existing backend descriptor and value dispatch. Operations are binding-private.
enum Method : int32_t {
    NO_SETTER = 0,
    DIRECTOR_SCENE_IMMEDIATE = 0x10000,
    DIRECTOR_SCENE_DEFERRED,
    DIRECTOR_SCENE_BEFORE,
    DIRECTOR_SCENE_AFTER,
    DIRECTOR_SCENE_LATER,
    DIRECTOR_SCENE_LOAD,
    DIRECTOR_SCENE_PRELOAD,
    DIRECTOR_SCENE_BUNDLE,
    DIRECTOR_SCENE_LOADED,
    DIRECTOR_LOADING_GET,
    DIRECTOR_LOADING_SET,
    SCENE_LOAD,
    SCENE_BATCH,
    PREFAB_CTOR = 0x20000,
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
    PREFAB_CREATE_TEMPLATE,
    PREFAB_GET_TARGET,
    PREFAB_GENERATE_MAP,
    PREFAB_CONSTRUCT,
    PREFAB_CONSTANT_GET,
};

bool read(Value receiver, Value key, Value &result);
bool write(Value receiver, Value key, Value value);
bool invoke(Value method, Value receiver, const Arguments &arguments, Value &result);
bool defineProperty(Value receiver, Value key, Object descriptor);
bool defineProperties(Value receiver, Object descriptors);
bool sourceMatches(Value method, const char *source, bool engine, const char *resource, bool passive);
bool makeMethod(Method kind, const char *name, int length, Arguments captures, Value &result, bool constructible = false, bool strict = false);
bool tagMethod(Value method, Method kind, Arguments captures);
bool getMethodMetadata(Value method, Value &data);
bool installMember(Object prototype, Object descriptors, const char *name, Method kind, int length,
                   bool getter, Method setter, Arguments captures, bool classMember, bool strict);
bool describeAccessor(Object descriptors, const char *name, Method getter, Method setter, Arguments captures, bool enumerable);
bool reflectConstructValue(const Arguments &arguments, Value &result);
bool constructValue(Value constructor, Arguments arguments, Value newTarget, Value &result);
bool makePrefabApply(Value &result);
bool booleanValue(Value input, Value &result);
bool directorScope(const std::function<bool()> &action);
bool sceneCallback(const std::function<bool()> &action);

bool dispatchScene(Method kind, Object data, Value receiver, const Arguments &arguments, Value &result);
bool installDirectorLoadingState(Object owner, Object descriptors);
bool installLegacyDirectorSceneMethods(Object owner, Object own, Object prototype, Object descriptors, Value scenes, Value native);
bool dispatchPrefab(Method kind, Object data, Value receiver, const Arguments &arguments, Value &result);

const NativePrefabPlanServices &prefabPlanServices();
void initializeCompatibility();
bool cloneRuntimeConfigured();
const se::Value &prefabValueType();
bool rememberPrefabCloneDefaults(Value setup);
bool cloneUpdateChildren(Value node);
bool cloneConstruct(Value ctor, const Arguments &arguments, Value &result);
bool cloneValue(CCObject *object, Value &result);
Value cloneSource(const CCObject *object);
bool withCloneState(Value runtime, const std::function<bool()> &body);
Node *runCloneOperation(Prefab *prefab, NodeCloneContext &graph, Prefab::InstantiateOperation operation);
Node *cloneGraph(Node *source, NodeCloneContext &graph);
bool syncCloneFields(Node *node);
} // namespace scene_asset_compat
} // namespace cc::bindings
#endif
