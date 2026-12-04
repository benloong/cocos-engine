/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeComponentOwnership.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <unordered_map>
    #include "base/RefCountedObserver.h"
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/jsb_conversions.h"
    #include "core/assets/Prefab.h"
    #include "core/component/Component.h"
    #include "core/scene-graph/Node.h"

namespace cc::bindings {
namespace {
struct Owner {
    CCObject *object;
    Component *component;
    se::Object *wrapper;
    se::Class *type;
    se::Value root;
    bool needsRefresh{false};
};
std::unordered_map<RefCounted *, Owner> owners;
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
// The binding finalizer removes its mapping. Only dereference the wrapper
// obtained from that live mapping, including when addresses have been reused.
bool isMapped(const Owner &owner) {
    bool mapped = false;
    se::NativePtrToObjectMap::forEach(static_cast<void *>(owner.object), [&](se::Object *live) {
        if (live == owner.wrapper && live->_getClass() == owner.type && live->getPrivateData() == owner.object) mapped = true;
    });
    return mapped;
}
void remember(CCObject *object, se::Object *wrapper, Component *component = nullptr) {
    if (!object || !wrapper) return;
    auto found = owners.find(object);
    if (found != owners.end() && isMapped(found->second)) return;
    owners.insert_or_assign(object, Owner{object, component, wrapper, wrapper->_getClass(), {}});
}

void updateRoot(Owner &owner, unsigned internal) {
    const bool rooted = owner.object->getRefCount() > internal;
    if (rooted && !owner.root.isObject()) owner.root.setObject(owner.wrapper, true);
    if (!rooted && owner.root.isObject()) owner.root.setUndefined();
}

void updateComponentRoot(Owner &owner) {
    owner.needsRefresh = false;
    updateRoot(owner, owner.component->getNode() ? 2 : 1);
}

void onRefCountChanged(RefCounted *object) {
    const auto found = owners.find(object);
    if (found == owners.end()) return;
    auto &owner = found->second;
    if (!owner.component && !CCObject::cast<Prefab>(owner.object)) return;
    auto *engine = se::ScriptEngine::getInstance();
    if (engine->isInCleanup() || engine->isGarbageCollecting()) {
        owner.needsRefresh = true;
        return;
    }
    if (!se::NativePtrToObjectMap::isValid() || !isMapped(owner)) return;
    if (owner.component) {
        updateComponentRoot(owner);
    } else {
        owner.needsRefresh = false;
        updateRoot(owner, 1);
    }
}
// Only native claims outside the Node/Prefab graph root wrappers independently.
void collectRoots(v8::Isolate *isolate, v8::GCType, v8::GCCallbackFlags) {
    v8::HandleScope scope(isolate);
    std::unordered_map<Node *, unsigned> templates;
    if (!se::NativePtrToObjectMap::isValid()) return;
    for (auto it = owners.begin(); it != owners.end();) {
        if (!isMapped(it->second)) {
            it = owners.erase(it);
            continue;
        }
        if (auto *prefab = CCObject::cast<Prefab>(it->second.object)) {
            if (prefab->getData()) ++templates[prefab->getData()];
        }
        ++it;
    }
    for (auto &entry : owners) {
        auto &owner = entry.second;
        if (owner.component) {
            // Changes in a VM finalizer are reconciled at the next GC boundary.
            if (owner.needsRefresh) updateComponentRoot(owner);
            continue;
        }
        if (CCObject::cast<Prefab>(owner.object)) {
            if (owner.needsRefresh) {
                owner.needsRefresh = false;
                updateRoot(owner, 1);
            }
            continue;
        }
        unsigned internal = 1; // The binding wrapper's native claim.
        if (auto *node = CCObject::cast<Node>(owner.object)) {
            if (node->getParent()) ++internal;
            const auto found = templates.find(node);
            if (found != templates.end()) internal += found->second;
        }
        updateRoot(owner, internal);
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
    remember(component, receiver, component);
    onRefCountChanged(component);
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
    onRefCountChanged(prefab);
    if (prefab->getData() && find(prefab->getData())) rememberNativeNodeOwner(prefab->getData());
}
bool initializeNativeComponentOwnership() {
    if (installed) return true;
    if (!links.initialize()) {
        links = {};
        return false;
    }
    installed = v8::Isolate::GetCurrent();
    detail::setRefCountObserver(onRefCountChanged);
    installed->AddGCPrologueCallback(collectRoots);
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        installed->RemoveGCPrologueCallback(collectRoots);
        detail::setRefCountObserver(nullptr);
        owners.clear();
        componentOwners.clear();
        links = {};
        installed = nullptr;
    });
    return true;
}
} // namespace cc::bindings
#endif
