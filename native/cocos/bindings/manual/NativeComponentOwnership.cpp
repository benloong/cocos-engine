/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeComponentOwnership.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <unordered_map>
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/jsb_conversions.h"
    #include "core/assets/Prefab.h"
    #include "core/component/Component.h"
    #include "core/scene-graph/Node.h"

namespace cc::bindings {
namespace {
struct Owner {
    CCObject *native;
    se::Object *wrapper;
    v8::Global<v8::Object> weak;
    bool rooted{false};
};
std::unordered_map<CCObject *, Owner *> owners;
std::unordered_map<Component *, Node *> componentOwners;
v8::Isolate *installed{nullptr};
v8::Local<v8::String> key(const char *text) { return v8::String::NewFromUtf8(v8::Isolate::GetCurrent(), text).ToLocalChecked(); }
v8::Local<v8::Private> privateKey(const char *name) { return v8::Private::ForApi(v8::Isolate::GetCurrent(), key(name)); }
v8::Local<v8::String> componentKey(Component *component) { return key(component->getComponentId().c_str()); }
se::Object *find(CCObject *object) { return se::NativePtrToObjectMap::isValid() ? se::NativePtrToObjectMap::findFirst(object) : nullptr; }
void collected(const v8::WeakCallbackInfo<Owner> &info) {
    auto *owner = info.GetParameter();
    owners.erase(owner->native);
    owner->weak.Reset();
    delete owner;
}
void remember(CCObject *object, se::Object *wrapper) {
    if (!object || !wrapper || owners.find(object) != owners.end()) return;
    auto *owner = new Owner{object, wrapper, {}, false};
    owner->weak.Reset(v8::Isolate::GetCurrent(), wrapper->_getJSObject());
    owner->weak.SetWeak(owner, collected, v8::WeakCallbackType::kParameter);
    owners.emplace(object, owner);
}
void setRoot(Owner &owner, bool rooted) {
    if (owner.rooted == rooted) return;
    if (rooted)
        owner.wrapper->root();
    else
        owner.wrapper->unroot();
    owner.rooted = rooted;
}
// Node/Prefab graph edges are V8-private references, not global roots. Only
// native claims outside that graph keep a wrapper independently reachable.
void collectRoots(v8::Isolate *isolate, v8::GCType, v8::GCCallbackFlags) {
    v8::HandleScope scope(isolate);
    std::unordered_map<Node *, unsigned> templates;
    for (const auto &entry : owners) {
        auto &owner = *entry.second;
        if (owner.weak.IsEmpty() || owner.wrapper->getPrivateData() != owner.native) continue;
        if (auto *prefab = dynamic_cast<Prefab *>(owner.native)) {
            if (prefab->getData()) ++templates[prefab->getData()];
        }
    }
    for (const auto &entry : owners) {
        auto &owner = *entry.second;
        if (owner.weak.IsEmpty() || owner.wrapper->getPrivateData() != owner.native) continue;
        unsigned internal = 1; // The binding wrapper's native claim.
        if (auto *node = dynamic_cast<Node *>(owner.native)) {
            if (node->getParent()) ++internal;
            const auto found = templates.find(node);
            if (found != templates.end()) internal += found->second;
        } else if (auto *component = dynamic_cast<Component *>(owner.native)) {
            if (component->getNode()) ++internal;
        }
        setRoot(owner, owner.native->getRefCount() > internal);
    }
}
} // namespace
void rememberNativeNodeOwner(Node *node) {
    if (!installed || se::ScriptEngine::getInstance()->isInCleanup() || se::ScriptEngine::getInstance()->isGarbageCollecting()) return;
    for (auto *current = node; current; current = current->getParent()) {
        auto *wrapper = find(current);
        if (!wrapper) {
            se::Value value;
            if (!native_ptr_to_seval(current, &value) || !value.isObject()) return;
            wrapper = value.toObject();
        }
        remember(current, wrapper);
    }
}
bool rememberNativeComponentOwner(Component *component, se::Object *receiver) {
    if (!component || !receiver) return false;
    remember(component, receiver);
    auto *node = component->getNode();
    if (!node) return true;
    rememberNativeNodeOwner(node);
    auto *wrapper = find(node);
    if (!wrapper) return false;
    auto *isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    const auto object = wrapper->_getJSObject();
    v8::Local<v8::Value> table;
    if (!object->GetPrivate(context, privateKey("cc.node.components")).ToLocal(&table)) return false;
    if (!table->IsObject()) {
        auto created = v8::Object::New(isolate);
        if (!created->SetPrototype(context, v8::Null(isolate)).FromMaybe(false) || !object->SetPrivate(context, privateKey("cc.node.components"), created).FromMaybe(false)) return false;
        table = created;
    }
    if (!table.As<v8::Object>()->CreateDataProperty(context, componentKey(component), receiver->_getJSObject()).FromMaybe(false) ||
        !receiver->_getJSObject()->SetPrivate(context, privateKey("cc.component.node"), object).FromMaybe(false)) return false;
    componentOwners[component] = node;
    return true;
}
void forgetNativeComponentOwner(Component *component) {
    const auto found = componentOwners.find(component);
    if (found == componentOwners.end()) return;
    auto *engine = se::ScriptEngine::getInstance();
    if (!engine->isInCleanup() && !engine->isGarbageCollecting()) {
        se::AutoHandleScope scope;
        const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
        if (auto *wrapper = find(found->second)) {
            v8::Local<v8::Value> table;
            if (wrapper->_getJSObject()->GetPrivate(context, privateKey("cc.node.components")).ToLocal(&table) && table->IsObject()) table.As<v8::Object>()->Delete(context, componentKey(component)).FromMaybe(false);
        }
        if (auto *wrapper = find(component)) wrapper->_getJSObject()->DeletePrivate(context, privateKey("cc.component.node")).FromMaybe(false);
    }
    componentOwners.erase(found);
}
void rememberNativePrefabOwner(Prefab *prefab, se::Object *receiver) {
    remember(prefab, receiver);
    if (prefab->getData() && find(prefab->getData())) rememberNativeNodeOwner(prefab->getData());
}
void initializeNativeComponentOwnership() {
    if (installed) return;
    installed = v8::Isolate::GetCurrent();
    installed->AddGCPrologueCallback(collectRoots);
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        installed->RemoveGCPrologueCallback(collectRoots);
        for (auto &entry : owners) {
            auto *owner = entry.second;
            setRoot(*owner, false);
            owner->weak.Reset();
            delete owner;
        }
        owners.clear();
        componentOwners.clear();
        installed = nullptr;
    });
}
} // namespace cc::bindings
#endif
