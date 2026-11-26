/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/jsb_node_shell.h"
#include "bindings/jswrapper/config.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
#include "bindings/auto/jsb_scene_auto.h"
#include "bindings/manual/jsb_conversions.h"
#include "bindings/jswrapper/v8/Utils.h"
#include "core/scene-graph/Node.h"
#include "core/scene-graph/NodeEventProcessor.h"
#include "core/scene-graph/Scene.h"

namespace cc::bindings {
namespace {
const char* const runtimeFields[]{"_eventProcessor", "_uiProps", "_lpos", "_lrot", "_lscale", "_euler",
    "_sharedUint32Arr", "_sharedInt32Arr", "_sharedUint8Arr", "_sharedFloat32Arr"};
std::vector<se::Value> runtimeGetters;
se::Value defaultOrderMethod;
se::Value orderCallback;
se::Value failureCallback;
void (*installListeners)(Node*){nullptr};

v8::Local<v8::String> key(const char* name) {
    return v8::String::NewFromUtf8(v8::Isolate::GetCurrent(), name, v8::NewStringType::kInternalized).ToLocalChecked();
}
v8::Local<v8::Private> childrenKey() { return v8::Private::ForApi(v8::Isolate::GetCurrent(), key("cc.node-children")); }
v8::Local<v8::Value> jsValue(const se::Value& value) {
    auto* isolate = v8::Isolate::GetCurrent(); v8::Local<v8::Value> result;
    se::internal::seToJsValue(isolate, value, &result); return result;
}
bool reportReadOnlyView() {
    auto* isolate = v8::Isolate::GetCurrent(); se::Value error;
    se::internal::jsToSeValue(isolate, v8::Exception::TypeError(key("Native Node hierarchy view is not writable")), &error);
    failureCallback.toObject()->call({error}, nullptr);
    return false;
}
se::Object* wrapper(Node* node) {
    const auto* engine = se::ScriptEngine::getInstance();
    return node && se::NativePtrToObjectMap::isValid() && !engine->isInCleanup() && !engine->isGarbageCollecting()
        ? se::NativePtrToObjectMap::findFirst(node) : nullptr;
}
v8::Local<v8::Array> children(se::Object* owner, bool create) {
    auto* isolate = v8::Isolate::GetCurrent(); const auto context = isolate->GetCurrentContext();
    v8::Local<v8::Value> value;
    const auto object = owner->_getJSObject();
    if (object->GetPrivate(context, childrenKey()).ToLocal(&value) && value->IsArray()) return value.As<v8::Array>();
    if (!create) return {};
    auto array = v8::Array::New(isolate);
    object->SetPrivate(context, childrenKey(), array).Check();
    return array;
}
void setNodeReference(se::Object* owner, const char* name, Node* node) {
    se::Value value;
    native_ptr_to_seval(node, &value);
    auto* isolate = v8::Isolate::GetCurrent();
    if (!owner->_getJSObject()->CreateDataProperty(isolate->GetCurrentContext(), key(name), jsValue(value)).FromMaybe(false)) reportReadOnlyView();
}
void emitChild(Node* node, Node* child, const char* name) {
    if (auto* processor = node->getRuntimeEventProcessor(false)) {
        RuntimeEventTarget::Event event; event.arguments[0] = static_cast<CCObject*>(child);
        processor->emit(name, event);
    }
}
bool getChildrenView(se::State& state) {
    auto* node = static_cast<Node*>(state.nativeThisObject());
    if (!node || !state.args().empty()) return false;
    auto* isolate = v8::Isolate::GetCurrent(); v8::Local<v8::Value> cached;
    if (state.thisObject()->_getJSObject()->GetPrivate(isolate->GetCurrentContext(), childrenKey()).ToLocal(&cached) && cached->IsNull()) {
        state.rval().setNull(); return true;
    }
    const bool missing = children(state.thisObject(), false).IsEmpty();
    auto array = children(state.thisObject(), true);
    if (missing) synchronizeNativeChildren(node);
    se::internal::jsToSeValue(v8::Isolate::GetCurrent(), array, &state.rval());
    return true;
}
SE_BIND_FUNC(getChildrenView)
bool setChildrenView(se::State& state) {
    if (!state.nativeThisObject() || state.args().size() != 1 || (!state.args()[0].isNull()
        && (!state.args()[0].isObject() || !state.args()[0].toObject()->isArray()))) return false;
    auto* isolate = v8::Isolate::GetCurrent();
    return state.thisObject()->_getJSObject()->SetPrivate(isolate->GetCurrentContext(), childrenKey(),
        jsValue(state.args()[0])).FromMaybe(false);
}
SE_BIND_FUNC(setChildrenView)
bool rememberProcessor(se::State& state) {
    if (state.args().size() != 1 || !state.args()[0].isObject()) return false;
    auto* isolate = v8::Isolate::GetCurrent();
    return state.thisObject()->_getJSObject()->SetPrivate(isolate->GetCurrentContext(),
        v8::Private::ForApi(isolate, key("cc.node-input-processor")), state.args()[0].toObject()->_getJSObject()).FromMaybe(false);
}
SE_BIND_FUNC(rememberProcessor)
bool installShell(se::State& state) {
    if (state.args().size() != 1 || !state.args()[0].isObject()) return false;
    std::vector<se::Value> getters;
    for (auto* name : runtimeFields) {
        se::Value value;
        if (!state.args()[0].toObject()->getProperty(name, &value) || !value.isObject() || !value.toObject()->isFunction()) return false;
        getters.emplace_back(value.toObject(), true);
    }
    se::Value method, callback, failure;
    if (!state.args()[0].toObject()->getProperty("orderMethod", &method) || !method.isObject() || !method.toObject()->isFunction()
        || !state.args()[0].toObject()->getProperty("orderCallback", &callback) || !callback.isObject() || !callback.toObject()->isFunction()
        || !state.args()[0].toObject()->getProperty("failureCallback", &failure) || !failure.isObject() || !failure.toObject()->isFunction()) return false;
    defaultOrderMethod.setObject(method.toObject(), true); orderCallback.setObject(callback.toObject(), true);
    failureCallback.setObject(failure.toObject(), true);
    runtimeGetters = std::move(getters);
    return true;
}
SE_BIND_FUNC(installShell)
} // namespace

bool hasNativeNodeShell() { return !runtimeGetters.empty(); }

bool initializeNativeNodeShell(se::Object* object) {
    if (!hasNativeNodeShell() || (object->_getClass() != __jsb_cc_Node_class && object->_getClass() != __jsb_cc_Scene_class)) return false;
    auto* node = static_cast<Node*>(object->getPrivateData());
    auto* isolate = v8::Isolate::GetCurrent(); const auto context = isolate->GetCurrentContext();
    const auto target = object->_getJSObject();
    // Publish the owning array before recursively exposing parents or children.
    children(object, true);
    for (size_t i = 0; i < runtimeGetters.size(); ++i) {
        target->SetAccessorProperty(key(runtimeFields[i]), runtimeGetters[i].toObject()->_getJSObject().As<v8::Function>());
    }
    const auto set = [&](const char* name, v8::Local<v8::Value> value) { target->CreateDataProperty(context, key(name), value).Check(); };
    set("__nativeRefs", v8::Object::New(isolate));
    set("__jsb_ref_id", v8::Undefined(isolate));
    set("_iN$t", v8::Null(isolate));
    auto extras = v8::Object::New(isolate); extras->CreateDataProperty(context, key("editorOnly"), v8::True(isolate)).Check();
    set("__editorExtras__", extras);
    set("_prefab", v8::Null(isolate));
    set("_originalSceneId", key(""));
    set("_registeredNodeEventTypeMask", v8::Integer::New(isolate, 0));
    if (object->_getClass() == __jsb_cc_Scene_class) {
        set("_inited", v8::False(isolate)); set("_renderSceneInternal", v8::Null(isolate));
        set("_globalRef", v8::Null(isolate)); set("_prefabSyncedInLiveReload", v8::False(isolate));
    }
    installListeners(node);
    setNodeReference(object, "_parentRef", node->getParent());
    setNodeReference(object, "_scene", node->getScene());
    synchronizeNativeChildren(node);
    return true;
}

bool synchronizeNativeChildren(Node* node) {
    auto* owner = wrapper(node); if (!owner) return true;
    se::AutoHandleScope scope; se::Value retained(owner, true);
    auto array = children(owner, true);
    auto* isolate = v8::Isolate::GetCurrent(); const auto context = isolate->GetCurrentContext();
    uint32_t index = 0;
    for (const auto& child : node->getChildren()) {
        se::Value value; native_ptr_to_seval(child.get(), &value);
        if (!array->CreateDataProperty(context, index++, jsValue(value)).FromMaybe(false)) return reportReadOnlyView();
    }
    // The array's own length is data, never an inherited setter. Defining it
    // directly also avoids V8's generic Set builtin during native mutations.
    if (!array->DefineOwnProperty(context, key("length"), v8::Integer::NewFromUnsigned(isolate, index),
        static_cast<v8::PropertyAttribute>(v8::DontEnum | v8::DontDelete)).FromMaybe(false)) return reportReadOnlyView();
    return true;
}
void synchronizeNativeParent(Node* node) {
    if (auto* owner = wrapper(node)) { se::AutoHandleScope scope; setNodeReference(owner, "_parentRef", node->getParent()); }
}
void synchronizeNativeScene(Node* node) {
    if (auto* owner = wrapper(node)) { se::AutoHandleScope scope; setNodeReference(owner, "_scene", node->getScene()); }
}
bool notifyNativeInputOrder(Node* node) {
    auto* owner = wrapper(node); if (!owner) return true;
    se::AutoHandleScope scope;
    auto* isolate = v8::Isolate::GetCurrent(); const auto context = isolate->GetCurrentContext();
    v8::Local<v8::Value> processor, method;
    if (!owner->_getJSObject()->GetPrivate(context, v8::Private::ForApi(isolate, key("cc.node-input-processor"))).ToLocal(&processor)) return false;
    if (!processor->IsObject()) return true;
    if (!processor.As<v8::Object>()->Get(context, key("onUpdatingSiblingIndex")).ToLocal(&method)) return false;
    if (method->StrictEquals(defaultOrderMethod.toObject()->_getJSObject())) return true;
    se::Value value, result; se::internal::jsToSeValue(isolate, processor, &value);
    return orderCallback.toObject()->call({value}, nullptr, &result) && result.isBoolean() && result.toBoolean();
}
void releaseNativeNodeShell(Node* node) {
    auto* owner = wrapper(node); if (!owner || !hasNativeNodeShell()) return;
    se::AutoHandleScope scope;
    auto* isolate = v8::Isolate::GetCurrent(); const auto context = isolate->GetCurrentContext();
    owner->_getJSObject()->SetPrivate(context, childrenKey(), v8::Null(isolate)).Check();
    owner->_getJSObject()->DeletePrivate(context, v8::Private::ForApi(isolate, key("cc.node-input-processor"))).Check();
}
void nativeChildAdded(Node* node, Node* child) {
    if (!synchronizeNativeChildren(node)) return;
    emitChild(node, child, "child-added");
}
void nativeChildRemoved(Node* node, Node* child) {
    if (!synchronizeNativeChildren(node)) return;
    emitChild(node, child, "child-removed");
}
bool registerNativeNodeShell(se::Object* nodeClass, void (*listeners)(Node*)) {
    installListeners = listeners;
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        runtimeGetters.clear(); defaultOrderMethod.setUndefined(); orderCallback.setUndefined(); failureCallback.setUndefined(); installListeners = nullptr;
    });
    return nodeClass->defineFunction("_installNativeShell", _SE(installShell))
        && __jsb_cc_Node_proto->defineFunction("_getChildrenView", _SE(getChildrenView))
        && __jsb_cc_Node_proto->defineFunction("_rememberShellProcessor", _SE(rememberProcessor))
        && __jsb_cc_Node_proto->defineFunction("_setChildrenView", _SE(setChildrenView));
}
} // namespace cc::bindings
#else
namespace cc::bindings {
bool initializeNativeNodeShell(se::Object*) { return false; }
bool hasNativeNodeShell() { return false; }
bool registerNativeNodeShell(se::Object*, void (*)(Node*)) { return false; }
bool synchronizeNativeChildren(Node*) { return true; }
void synchronizeNativeParent(Node*) {}
void synchronizeNativeScene(Node*) {}
bool notifyNativeInputOrder(Node*) { return true; }
void releaseNativeNodeShell(Node*) {}
void nativeChildAdded(Node*, Node*) {}
void nativeChildRemoved(Node*, Node*) {}
}
#endif
