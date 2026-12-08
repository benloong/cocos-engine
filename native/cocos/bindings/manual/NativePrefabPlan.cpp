/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativePrefabPlan.h"

#include <unordered_map>
#include <utility>
#include "bindings/jswrapper/MappingUtils.h"
#include "bindings/jswrapper/SeApi.h"
#include "core/assets/PrefabCacheClaim.h"
#include "core/scene-graph/Node.h"

namespace cc::bindings {
namespace {
using se::Value;
using se::ValueArray;

struct PlanOwner {
    Prefab::Cache *cache{nullptr};
    se::Object *holder{nullptr};
    Value factory;
    bool pinned{false};
};

std::unordered_map<Prefab::Cache *, PlanOwner *> plans;
se::Class *holderClass{nullptr};
Value holderNamespace;
Value binding;

bool canAccessScript() {
    auto *engine = se::ScriptEngine::getInstance();
    return holderClass && engine->isValid() && !engine->isInCleanup() &&
           !engine->isGarbageCollecting() && se::NativePtrToObjectMap::isValid();
}

bool runtimeAvailable() {
    if (!canAccessScript()) return false;
    if (binding.isObject()) return true;
    Value legacy, internal;
    return se::ScriptEngine::getInstance()->getGlobalObject()->getProperty("cc", &legacy) && legacy.isObject() &&
           legacy.toObject()->getProperty("internal", &internal) && internal.isObject() &&
           internal.toObject()->getProperty("prefabBinding", &binding) && binding.isObject();
}

bool cacheOperation(const char *name, const ValueArray &args, Value *result = nullptr) {
    Value method, reply;
    if (!binding.toObject()->getProperty(name, &method) || !method.isObject() ||
        !method.toObject()->call(args, binding.toObject(), &reply)) return false;
    if (result) *result = std::move(reply);
    return true;
}

Value nativeView(const CCObject *object) {
    if (object) {
        if (auto *wrapper = se::NativePtrToObjectMap::findFirst(const_cast<CCObject *>(object))) return Value(wrapper, true);
    }
    return Value::Undefined;
}

void updatePin(void *data, bool pinned) {
    auto &owner = *static_cast<PlanOwner *>(data);
    if (!owner.holder || owner.pinned == pinned) return;
    if (pinned) owner.factory.toObject()->root();
    else owner.factory.toObject()->unroot();
    owner.pinned = pinned;
}

void destroyPlan(void *data) noexcept {
    auto *owner = static_cast<PlanOwner *>(data);
    plans.erase(owner->cache);
    delete owner;
}

void releaseHolder(PlanOwner &owner) {
    updatePin(&owner, false);
    owner.holder = nullptr;
    owner.factory.setUndefined();
    auto *cache = owner.cache;
    Prefab::clearCacheOwners(cache);
    Prefab::releaseCache(cache);
}

bool finalizeHolder(se::State &state) {
    if (auto *owner = static_cast<PlanOwner *>(state.nativeThisObject())) releaseHolder(*owner);
    return true;
}
SE_BIND_FINALIZE_FUNC(finalizeHolder)

void synchronizeCache(Prefab *prefab) {
    if (!canAccessScript()) return;
    auto *current = prefab->getCache();
    if (current && (!prefab->isCacheScriptOwned() || plans.find(current) == plans.end())) return;
    se::AutoHandleScope scope;
    if (!runtimeAvailable()) return;
    const auto wrapper = nativeView(prefab);
    Value factory;
    if (wrapper.isObject() && !cacheOperation("factory", {wrapper}, &factory)) return;
    PrefabCacheClaim claim{retainNativePrefabPlan(factory)};
    prefab->setCache(claim.cache, true);
}

bool registerFactory(const Value &factory) {
    if (!factory.isObject() || !factory.toObject()->isFunction()) return false;
    PrefabCacheClaim existing{retainNativePrefabPlan(factory)};
    if (existing.cache) return true;
    auto *holder = se::Object::createObjectWithClass(holderClass);
    if (!holder) return false;
    const Value held(holder, true);
    auto *owner = new PlanOwner;
    owner->factory = Value(factory.toObject());
    owner->cache = Prefab::createCache(owner, destroyPlan, {}, nullptr, updatePin);
    owner->holder = holder;
    holder->setRawPrivateData(owner);
    if (!cacheOperation("setHolder", {factory, held})) {
        holder->clearPrivateData();
        releaseHolder(*owner);
        return false;
    }
    plans.emplace(owner->cache, owner);
    return true;
}

void refreshPrefabTemplate(Prefab *prefab) {
    if (!canAccessScript()) return;
    se::AutoHandleScope scope;
    const auto owner = nativeView(prefab);
    if (!owner.isObject()) return;
    owner.toObject()->deleteProperty("_templateData");
    if (const auto node = nativeView(prefab->getData()); node.isObject()) {
        owner.toObject()->defineOwnProperty("_templateData", node, true, false, true);
    }
}

} // namespace

Prefab::Cache *retainNativePrefabPlan(const Value &factory) {
    if (!runtimeAvailable() || !factory.isObject() || !factory.toObject()->isFunction()) return nullptr;
    Value holder;
    if (!cacheOperation("getHolder", {factory}, &holder) || !holder.isObject()) return nullptr;
    auto *owner = holder.toObject()->getTypedPrivateData<PlanOwner>();
    if (!owner || owner->holder != holder.toObject()) return nullptr;
    Prefab::retainCache(owner->cache);
    return owner->cache;
}

bool retainPrefabFactory(Prefab *prefab, const Value &factory) {
    if (!runtimeAvailable() || !isObjectValid(prefab) || !registerFactory(factory)) return false;
    PrefabCacheClaim claim{retainNativePrefabPlan(factory)};
    if (!claim.cache) return false;
    prefab->setCache(claim.cache, true);
    return prefab->getCache() == claim.cache;
}

bool registerNativePrefabCache() {
    auto *engine = se::ScriptEngine::getInstance();
    se::HandleObject scope(se::Object::createPlainObject());
    if (!scope) return false;
    holderNamespace.setObject(scope.get(), true);
    holderClass = se::Class::create("PrefabCacheClaim", holderNamespace.toObject(), nullptr, nullptr);
    holderClass->defineFinalizeFunction(_SE(finalizeHolder));
    if (!holderClass->install()) return false;

    Prefab::setDataChangedCallback(refreshPrefabTemplate);
    Prefab::setCacheAccessCallback(synchronizeCache);
    engine->addBeforeCleanupHook([] {
        Prefab::setDataChangedCallback(nullptr);
        Prefab::setCacheAccessCallback(nullptr);
        const auto previous = std::move(plans);
        plans.clear();
        for (const auto &entry : previous) {
            auto &owner = *entry.second;
            if (!owner.holder) continue;
            owner.holder->clearPrivateData();
            releaseHolder(owner);
        }
        binding.setUndefined();
        holderNamespace.setUndefined();
        holderClass = nullptr;
    });
    return true;
}
} // namespace cc::bindings
