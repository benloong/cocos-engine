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

// Keys are the actual wrappers. Holding the map never roots a detached graph.
// A Node maps to its component table, a mounted Component to its Node.
struct ComponentLinks {
    se::Value map;
    se::Value get;
    se::Value set;
    se::Value remove;

    bool initialize() {
        se::Value constructor;
        if (!se::ScriptEngine::getInstance()->getGlobalObject()->getProperty("WeakMap", &constructor) || !constructor.isObject()) return false;
        se::HandleObject object(se::Object::createObjectWithConstructor(constructor.toObject()));
        if (!object || !object->getProperty("get", &get) || !object->getProperty("set", &set) ||
            !object->getProperty("delete", &remove)) return false;
        map.setObject(object, true);
        return true;
    }

    bool attach(se::Object *node, se::Object *component, const char *id) {
        const se::Value nodeKey(node, true);
        const se::Value componentKey(component, true);
        se::Value table;
        if (!get.toObject()->call({nodeKey}, map.toObject(), &table)) return false;
        if (!table.isObject()) {
            se::HandleObject slots(se::Object::createPlainObject());
            table.setObject(slots, true);
            if (!set.toObject()->call({nodeKey, table}, map.toObject())) return false;
        }
        if (!table.toObject()->defineOwnProperty(id, componentKey)) return false;
        if (set.toObject()->call({componentKey, nodeKey}, map.toObject())) return true;
        table.toObject()->deleteProperty(id);
        return false;
    }

    void detach(se::Object *node, se::Object *component, const char *id) {
        se::Value table;
        if (node && get.toObject()->call({se::Value(node)}, map.toObject(), &table) && table.isObject()) table.toObject()->deleteProperty(id);
        if (component) remove.toObject()->call({se::Value(component)}, map.toObject());
    }
};
ComponentLinks links;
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
// Only native claims outside the Node/Prefab graph root wrappers independently.
void collectRoots(v8::Isolate *isolate, v8::GCType, v8::GCCallbackFlags) {
    v8::HandleScope scope(isolate);
    std::unordered_map<Node *, unsigned> templates;
    for (const auto &entry : owners) {
        auto &owner = *entry.second;
        if (owner.weak.IsEmpty() || owner.wrapper->getPrivateData() != owner.native) continue;
        if (auto *prefab = CCObject::cast<Prefab>(owner.native)) {
            if (prefab->getData()) ++templates[prefab->getData()];
        }
    }
    for (const auto &entry : owners) {
        auto &owner = *entry.second;
        if (owner.weak.IsEmpty() || owner.wrapper->getPrivateData() != owner.native) continue;
        unsigned internal = 1; // The binding wrapper's native claim.
        if (auto *node = CCObject::cast<Node>(owner.native)) {
            if (node->getParent()) ++internal;
            const auto found = templates.find(node);
            if (found != templates.end()) internal += found->second;
        } else if (auto *component = CCObject::cast<Component>(owner.native)) {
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
    if (!wrapper || !links.attach(wrapper, receiver, component->getComponentId().c_str())) return false;
    componentOwners[component] = node;
    return true;
}
void forgetNativeComponentOwner(Component *component) {
    const auto found = componentOwners.find(component);
    if (found == componentOwners.end()) return;
    auto *engine = se::ScriptEngine::getInstance();
    if (!engine->isInCleanup() && !engine->isGarbageCollecting()) {
        se::AutoHandleScope scope;
        links.detach(find(found->second), find(component), component->getComponentId().c_str());
    }
    componentOwners.erase(found);
}
void rememberNativePrefabOwner(Prefab *prefab, se::Object *receiver) {
    remember(prefab, receiver);
    if (prefab->getData() && find(prefab->getData())) rememberNativeNodeOwner(prefab->getData());
}
bool initializeNativeComponentOwnership() {
    if (installed) return true;
    if (!links.initialize()) {
        links = {};
        return false;
    }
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
        links = {};
        installed = nullptr;
    });
    return true;
}
} // namespace cc::bindings
#endif
