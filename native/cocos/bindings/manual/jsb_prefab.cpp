/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeSceneAssetCompatibility.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include "bindings/auto/jsb_assets_auto.h"
    #include "bindings/auto/jsb_scene_auto.h"
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "core/assets/PrefabCacheClaim.h"

namespace {
using namespace cc::bindings::scene_asset_compat;

v8::Isolate* isolate() { return v8::Isolate::GetCurrent(); }
v8::Local<v8::Context> context() { return isolate()->GetCurrentContext(); }
v8::Local<v8::String> key(const char* name) {
    return v8::String::NewFromUtf8(isolate(), name, v8::NewStringType::kInternalized).ToLocalChecked();
}
Value undefined() { return v8::Undefined(isolate()); }
bool truth(Value value) { return value->BooleanValue(isolate()); }
bool fail(const char* message) {
    isolate()->ThrowException(v8::Exception::TypeError(key(message)));
    return false;
}
bool get(Value owner, const char* name, Value& result) { return read(owner, key(name), result); }
bool set(Value owner, const char* name, Value value) { return write(owner, key(name), value); }
bool call(Value method, Value receiver, const Arguments& arguments, Value& result) {
    return invoke(method, receiver, arguments, result);
}
bool dynamic(Value receiver, const char* name, const Arguments& arguments, Value& result) {
    Value method;
    return get(receiver, name, method) && call(method, receiver, arguments, result);
}

bool prefabInstalled{false};

cc::Prefab* nativePrefab(Value receiver) {
    auto* wrapper = receiver->IsObject() && !receiver->IsProxy() ? se::internal::getPrivate(isolate(), receiver) : nullptr;
    return wrapper && wrapper->_getClass() == __jsb_cc_Prefab_class ? static_cast<cc::Prefab*>(wrapper->getPrivateData()) : nullptr;
}
cc::Node* prefabNode(Value value) {
    auto* wrapper = value->IsObject() && !value->IsProxy() ? se::internal::getPrivate(isolate(), value) : nullptr;
    return wrapper && (wrapper->_getClass() == __jsb_cc_Node_class || wrapper->_getClass() == __jsb_cc_Scene_class) ? static_cast<cc::Node*>(wrapper->getPrivateData()) : nullptr;
}
bool captureNativePrefab(Value source, Value& function) {
    return cc::bindings::compileNativePrefabPlan(source, prefabPlanServices(), function);
}
bool prefabRuntimeReady(cc::Node* node) {
    auto* engine = se::ScriptEngine::getInstance();
    return node && engine->isValid() && !engine->isInCleanup() && !engine->isGarbageCollecting() && isolate() &&
           prefabInstalled && cloneRuntimeConfigured() && se::NativePtrToObjectMap::isValid() &&
           se::NativePtrToObjectMap::findFirst(node);
}
bool compileNativePrefab(cc::Prefab* prefab, bool& handled) {
    handled = prefabRuntimeReady(prefab->getData());
    if (!handled) return false;
    v8::HandleScope handles(isolate());
    v8::Context::Scope entered(se::ScriptEngine::getInstance()->_getContext());
    Value function;
    if (!captureNativePrefab(cloneSource(prefab->getData()), function)) return false;
    if (auto* wrapper = se::NativePtrToObjectMap::findFirst(prefab)) {
        if (!set(wrapper->_getJSObject(), "_createFunction", function)) return false;
        // This compilation replaces an explicit native projection too.
        if (!cc::bindings::bindNativePrefabCache(prefab, function)) return false;
        cc::bindings::synchronizeNativePrefabCache(prefab);
        return prefab->getCache() != nullptr;
    }
    // A C++-only Asset has no script property retaining its function. Its
    // cache claim is an external native root until the Asset retires it.
    {
        cc::PrefabCacheClaim claim{cc::bindings::retainNativePrefabPlan(function)};
        prefab->setCache(claim.cache);
    }
    return prefab->getCache() != nullptr;
}
const cc::Prefab::ScriptRuntime nativePrefabRuntime{
    [](cc::Prefab* prefab, cc::NodeCloneContext& graph, cc::Prefab::InstantiateOperation operation) {
        return prefabRuntimeReady(prefab->getData()) ? runCloneOperation(prefab, graph, operation) : operation(prefab, graph);
    },
    compileNativePrefab,
    [](cc::Node* source, cc::NodeCloneContext& graph, bool& handled) {
        handled = prefabRuntimeReady(source);
        return handled ? cloneGraph(source, graph) : nullptr;
    },
    [](cc::Node* node) { return !prefabRuntimeReady(node) || syncCloneFields(node); },
};
v8::Local<v8::Private> prefabDataKey() { return v8::Private::ForApi(isolate(), key("cc.prefab.data")); }
void invalidatePrefabData(cc::Prefab* prefab) {
    auto* engine = se::ScriptEngine::getInstance();
    if (!engine->isValid() || engine->isInCleanup() || engine->isGarbageCollecting() || !v8::Isolate::GetCurrent() || !se::NativePtrToObjectMap::isValid()) return;
    se::AutoHandleScope scope;
    if (auto* wrapper = se::NativePtrToObjectMap::findFirst(prefab)) {
        wrapper->_getJSObject()->DeletePrivate(context(), prefabDataKey()).FromMaybe(false);
        if (auto* node = prefab->getData()) {
            if (auto* value = se::NativePtrToObjectMap::findFirst(node)) wrapper->_getJSObject()->SetPrivate(context(), prefabDataKey(), value->_getJSObject()).FromMaybe(false);
        }
    }
}
bool prefabCall(Method kind, Object data, Value receiver, const Arguments& arguments, Value& result) {
    const auto arg = [&](size_t index) { return index < arguments.size() ? arguments[index] : undefined(); };
    Value setup, value, method, node, ignored;
    result = undefined();
    if (!data->Get(context(), 1).ToLocal(&setup)) return false;
    if (kind == PREFAB_CONSTRUCT) return reflectConstructValue({arg(0), arg(1), arg(2)}, result);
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
        return (!prefab->getData() || cloneValue(prefab->getData(), result)) && object->SetPrivate(context(), prefabDataKey(), result).FromMaybe(false);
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
    return false;
}
} // namespace

bool cc::bindings::isNativePrefabBindingInstalled() { return prefabInstalled; }

bool cc::bindings::installNativePrefabBinding(v8::Local<v8::Value> setup, v8::Local<v8::Value>& response) {
    using scene_asset_compat::Method;
    using scene_asset_compat::Value;
    using namespace scene_asset_compat;
    initializeCompatibility();
    Value type, snapshot, backend, prototype;
    if (!get(setup, "type", type) || !type->IsFunction() || !get(type, "prototype", prototype) || !prototype->IsObject() ||
        !get(setup, "descriptors", snapshot) || !snapshot->IsObject() ||
        !get(setup, "backend", backend) || !backend->IsObject()) return false;
    const auto proto = prototype.As<v8::Object>();
    const struct {
        const char* name;
        Method kind;
        int length;
    } methods[]{
        {"compileCreateFunction", PREFAB_COMPILE, 0}, {"_doInstantiate", PREFAB_DO_INSTANTIATE, 1}};
    for (const auto& entry : methods) {
        Value descriptor;
        if (!get(snapshot, entry.name, descriptor) || !descriptor->IsObject() || !defineProperty(prototype, key(entry.name), descriptor.As<v8::Object>()) ||
            !installMember(proto, snapshot.As<v8::Object>(), entry.name, entry.kind, entry.length, false, NO_SETTER, {setup}, true, true)) return false;
    }
    if (!installMember(proto, backend.As<v8::Object>(), "data", PREFAB_DATA_GET, 0, true, PREFAB_DATA_SET, {setup}, false, true)) return false;
    const auto properties = v8::Object::New(isolate());
    if (!describeAccessor(properties, "_instantiatedTimes", PREFAB_COUNT_GET, PREFAB_COUNT_SET, {setup}, true) || !defineProperties(prototype, properties)) return false;
    if (!prefabInstalled) {
        se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
            cc::Prefab::setDataChangedCallback(nullptr);
            cc::Prefab::setScriptRuntime(nullptr);
            prefabInstalled = false;
        });
    }
    prefabInstalled = true;
    cc::Prefab::setDataChangedCallback(invalidatePrefabData);
    cc::Prefab::setScriptRuntime(&nativePrefabRuntime);
    const auto handler = v8::Object::New(isolate());
    Value apply, construct, binding;
    v8::Local<v8::Proxy> proxy;
    if (!makePrefabApply(apply) || !makeMethod(PREFAB_CONSTRUCT, "construct", 3, {setup}, construct) ||
        !handler->CreateDataProperty(context(), key("apply"), apply).FromMaybe(false) || !handler->CreateDataProperty(context(), key("construct"), construct).FromMaybe(false) ||
        !v8::Proxy::New(context(), type.As<v8::Object>(), handler).ToLocal(&proxy) || !get(context()->Global(), "jsb", binding) || !set(binding, "Prefab", proxy) ||
        !proto->DefineOwnProperty(context(), key("constructor"), proxy, v8::DontEnum).FromMaybe(false)) return false;
    response = proxy;
    return true;
}

bool cc::bindings::scene_asset_compat::dispatchPrefab(Method kind, Object data, Value receiver,
                                                      const Arguments& arguments, Value& result) {
    return prefabCall(kind, data, receiver, arguments, result);
}
#endif
