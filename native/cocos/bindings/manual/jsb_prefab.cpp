/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeSceneAssetCompatibility.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include "bindings/jswrapper/MappingUtils.h"
    #include "bindings/jswrapper/SeApi.h"
    #include "core/assets/PrefabCacheClaim.h"
    #include "core/scene-graph/Node.h"

namespace {
using namespace cc::bindings::scene_asset_compat;

v8::Isolate *isolate() { return v8::Isolate::GetCurrent(); }
v8::Local<v8::Context> context() { return isolate()->GetCurrentContext(); }
v8::Local<v8::String> key(const char *name) {
    return v8::String::NewFromUtf8(isolate(), name, v8::NewStringType::kInternalized).ToLocalChecked();
}
bool captureNativePrefab(Value source, Value &function) {
    return cc::bindings::compileNativePrefabPlan(source, prefabPlanServices(), function);
}
bool prefabRuntimeAvailable() {
    auto *engine = se::ScriptEngine::getInstance();
    return engine->isValid() && !engine->isInCleanup() && !engine->isGarbageCollecting() && isolate() &&
           cloneRuntimeConfigured() && se::NativePtrToObjectMap::isValid();
}
bool prefabRuntimeReady(cc::Node *node) {
    return node && prefabRuntimeAvailable() && se::NativePtrToObjectMap::findFirst(node);
}

void refreshPrefabTemplate(cc::Prefab *prefab) {
    auto *engine = se::ScriptEngine::getInstance();
    if (!engine->isValid() || engine->isInCleanup() || engine->isGarbageCollecting() ||
        !se::NativePtrToObjectMap::isValid()) return;
    se::AutoHandleScope scope;
    if (auto *wrapper = se::NativePtrToObjectMap::findFirst(prefab)) {
        wrapper->deleteProperty("_templateData");
        if (auto *node = prefab->getData()) {
            if (auto *data = se::NativePtrToObjectMap::findFirst(node)) {
                wrapper->defineOwnProperty("_templateData", se::Value(data), true, false, true);
            }
        }
    }
}

bool compileNativePrefab(cc::Prefab *prefab, bool &handled) {
    handled = false;
    if (!prefabRuntimeAvailable()) return false;
    auto *wrapper = se::NativePtrToObjectMap::findFirst(prefab);
    handled = wrapper || (prefab->getData() && se::NativePtrToObjectMap::findFirst(prefab->getData()));
    if (!handled) return false;
    v8::HandleScope handles(isolate());
    v8::Context::Scope entered(se::ScriptEngine::getInstance()->_getContext());
    Value function;
    if (wrapper) {
        Value source;
        auto object = wrapper->_getJSObject();
        if (!read(object, key("data"), source) || !captureNativePrefab(source, function) ||
            !write(object, key("_createFunction"), function)) return false;
        // This compilation replaces an explicit native projection too.
        if (!cc::bindings::bindNativePrefabCache(prefab, function)) return false;
        cc::bindings::synchronizeNativePrefabCache(prefab);
        return prefab->getCache() != nullptr;
    }
    if (!captureNativePrefab(cloneSource(prefab->getData()), function)) return false;
    // A C++-only Asset has no script property retaining its function. Its
    // cache claim is an external native root until the Asset retires it.
    {
        cc::PrefabCacheClaim claim{cc::bindings::retainNativePrefabPlan(function)};
        prefab->setCache(claim.cache);
    }
    return prefab->getCache() != nullptr;
}
const cc::Prefab::ScriptRuntime nativePrefabRuntime{
    [](cc::Prefab *prefab, cc::NodeCloneContext &graph, cc::Prefab::InstantiateOperation operation) {
        if (!prefabRuntimeReady(prefab->getData())) {
            return operation(prefab, graph);
        }
        se::AutoHandleScope scope;
        se::Value count;
        if (auto *wrapper = se::NativePtrToObjectMap::findFirst(prefab);
            wrapper && wrapper->getProperty("_instantiatedTimes", &count) && count.isNumber()) {
            prefab->setInstantiationCount(count.toNumber());
        }
        auto *result = runCloneOperation(prefab, graph, operation);
        if (result && se::NativePtrToObjectMap::isValid()) {
            if (auto *wrapper = se::NativePtrToObjectMap::findFirst(prefab)) {
                wrapper->setProperty("_instantiatedTimes", se::Value(prefab->getInstantiationCount() + 1));
            }
        }
        return result;
    },
    compileNativePrefab,
    [](cc::Node *source, cc::NodeCloneContext &graph, bool &handled) {
        handled = prefabRuntimeReady(source);
        return handled ? cloneGraph(source, graph) : nullptr;
    },
    [](cc::Node *node) { return !prefabRuntimeReady(node) || syncCloneFields(node); },
};
} // namespace

void cc::bindings::registerNativePrefabRuntime() {
    auto *engine = se::ScriptEngine::getInstance();
    cc::Prefab::setDataChangedCallback(refreshPrefabTemplate);
    cc::Prefab::setScriptRuntime(&nativePrefabRuntime);
    engine->addBeforeCleanupHook([] {
        cc::Prefab::setDataChangedCallback(nullptr);
        cc::Prefab::setScriptRuntime(nullptr);
    });
}

#endif
