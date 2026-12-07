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
void registerNativePrefabRuntime();

namespace scene_asset_compat {
using Value = v8::Local<v8::Value>;
using Object = v8::Local<v8::Object>;
using Arguments = std::vector<Value>;

bool read(Value receiver, Value key, Value &result);
bool write(Value receiver, Value key, Value value);
bool invoke(Value method, Value receiver, const Arguments &arguments, Value &result);
bool directorScope(const std::function<bool()> &action);
bool sceneCallback(const std::function<bool()> &action);

const NativePrefabPlanServices &prefabPlanServices();
bool cloneRuntimeConfigured();
bool cloneValue(CCObject *object, Value &result);
Value cloneSource(const CCObject *object);
Node *runCloneOperation(Prefab *prefab, NodeCloneContext &graph, Prefab::InstantiateOperation operation);
Node *cloneGraph(Node *source, NodeCloneContext &graph);
bool syncCloneFields(Node *node);
} // namespace scene_asset_compat
} // namespace cc::bindings
#endif
