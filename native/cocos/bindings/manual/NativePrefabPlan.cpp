/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativePrefabPlan.h"

#if defined(CC_NATIVE_DIRECTOR)
    #include <unordered_map>
    #include <utility>
    #include "bindings/jswrapper/MappingUtils.h"
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/manual/jsb_scene_manual.h"
    #include "core/assets/PrefabCacheClaim.h"
    #include "core/scene-graph/Node.h"
    #include "core/scene-graph/NodeCloneContext.h"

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
Value *pendingError{nullptr};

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

// The operation returns an error record, so se never converts the thrown value.
bool callOperation(const char *name, const ValueArray &args, Value &reply) {
    Value method;
    return binding.isObject() && binding.toObject()->getProperty(name, &method) && method.isObject() &&
           method.toObject()->call(args, binding.toObject(), &reply) && reply.isObject();
}

void forwardError(const Value &error) {
    if (!error.isObject()) return;
    if (pendingError) {
        if (!pendingError->isObject()) *pendingError = error;
        return;
    }
    Value ignored;
    callOperation("report", {error}, ignored);
}

bool operation(const char *name, const ValueArray &args, Value *result = nullptr) {
    Value reply, status, payload;
    if (!callOperation(name, args, reply) ||
        !reply.toObject()->getArrayElement(0, &status) || !status.isBoolean()) return false;
    if (!status.toBoolean()) {
        if (reply.toObject()->getArrayElement(1, &payload)) forwardError(payload);
        return false;
    }
    return !result || reply.toObject()->getArrayElement(1, result);
}

struct ScriptErrors {
    Value first;
    Value *previous{pendingError};
    ScriptErrors() { pendingError = &first; }
    ~ScriptErrors() {
        pendingError = previous;
        forwardError(first);
    }
};

Value nativeView(const CCObject *object) {
    if (object) {
        if (auto *wrapper = se::NativePtrToObjectMap::findFirst(const_cast<CCObject *>(object))) return Value(wrapper, true);
    }
    return Value::Undefined;
}

Node *takeNode(const Value &value) {
    auto *node = boundNode(value);
    if (node) node->addRef();
    return node;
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
    if (wrapper.isObject() && !operation("factory", {wrapper}, &factory)) return;
    PrefabCacheClaim claim{retainNativePrefabPlan(factory)};
    prefab->setCache(claim.cache, true);
}

Node *instantiatePlan(Prefab::Cache *cache, NodeCloneContext &) {
    if (!canAccessScript()) return nullptr;
    se::AutoHandleScope scope;
    Value instance;
    if (!invokeNativePrefabPlan(cache, Value::Undefined, instance)) return nullptr;
    return takeNode(instance);
}

bool registerFactory(const Value &factory) {
    if (!factory.isObject() || !factory.toObject()->isFunction()) return false;
    auto *holder = se::Object::createObjectWithClass(holderClass);
    if (!holder) return false;
    const Value held(holder, true);
    auto *owner = new PlanOwner;
    owner->factory = Value(factory.toObject());
    owner->cache = Prefab::createCache(owner, destroyPlan, {}, instantiatePlan, updatePin);
    owner->holder = holder;
    holder->setRawPrivateData(owner);
    if (!operation("setHolder", {factory, held})) {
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

bool compilePrefab(Prefab *prefab, bool &handled) {
    handled = false;
    if (!canAccessScript()) return false;
    se::AutoHandleScope scope;
    if (!runtimeAvailable()) return false;
    const auto wrapper = nativeView(prefab);
    Value source = nativeView(prefab->getData());
    handled = wrapper.isObject() || source.isObject();
    if (!handled || (wrapper.isObject() && !operation("read", {wrapper, Value("data")}, &source))) return false;
    Value factory;
    if (!operation("capture", {source}, &factory) || !registerFactory(factory)) return false;
    if (wrapper.isObject() && !operation("write", {wrapper, Value("_createFunction"), factory})) return false;
    PrefabCacheClaim claim{retainNativePrefabPlan(factory)};
    prefab->setCache(claim.cache, wrapper.isObject());
    return prefab->getCache() != nullptr;
}

Node *runPrefab(Prefab *prefab, NodeCloneContext &graph, Prefab::InstantiateOperation instantiate) {
    if (!canAccessScript()) return instantiate(prefab, graph);
    se::AutoHandleScope scope;
    if (!runtimeAvailable() || !nativeView(prefab->getData()).isObject()) return instantiate(prefab, graph);

    ScriptErrors errors;
    const auto wrapper = nativeView(prefab);
    Value count, state;
    if (wrapper.isObject()) {
        if (!operation("read", {wrapper, Value("_instantiatedTimes")}, &count)) return nullptr;
        if (count.isNumber()) prefab->setInstantiationCount(count.toNumber());
    }
    if (!operation("beginClone", {}, &state)) return nullptr;
    auto *result = instantiate(prefab, graph);
    const bool restored = operation("endClone", {state});
    if (!result || !restored || errors.first.isObject()) {
        graph.rollback();
        if (result) result->release();
        return nullptr;
    }
    if (wrapper.isObject()) operation("write", {wrapper, Value("_instantiatedTimes"), Value(prefab->getInstantiationCount() + 1)});
    return result;
}

bool prepareNode(const char *name, Node *node) {
    if (!canAccessScript()) return true;
    se::AutoHandleScope scope;
    if (!runtimeAvailable()) return true;
    const auto wrapper = nativeView(node);
    return !wrapper.isObject() || operation(name, {wrapper});
}

const Prefab::ScriptRuntime runtime{
    runPrefab,
    compilePrefab,
    [](Node *source, NodeCloneContext &, bool &handled) -> Node * {
        handled = false;
        if (!source->hasBaseCloneClass() || !canAccessScript()) return nullptr;
        se::AutoHandleScope scope;
        if (!runtimeAvailable()) return nullptr;
        const auto wrapper = nativeView(source);
        if (!wrapper.isObject()) return nullptr;
        handled = true;
        Value clone;
        return operation("clone", {wrapper}, &clone) ? takeNode(clone) : nullptr;
    },
    [](Node *node) { return prepareNode("prepare", node); },
    [](Node *node) { return prepareNode("assemble", node); },
};
} // namespace

Prefab::Cache *retainNativePrefabPlan(const Value &factory) {
    if (!factory.isObject() || !factory.toObject()->isFunction()) return nullptr;
    Value holder;
    if (!operation("getHolder", {factory}, &holder) || !holder.isObject()) return nullptr;
    auto *owner = holder.toObject()->getTypedPrivateData<PlanOwner>();
    if (!owner || owner->holder != holder.toObject()) return nullptr;
    Prefab::retainCache(owner->cache);
    return owner->cache;
}

bool invokeNativePrefabPlan(Prefab::Cache *cache, const Value &redirect, Value &result) {
    if (!runtimeAvailable()) return false;
    const auto found = plans.find(cache);
    if (found == plans.end() || !found->second->holder) return false;
    Prefab::retainCache(cache);
    PrefabCacheClaim claim{cache};
    return operation("invoke", {found->second->factory, redirect}, &result);
}

bool registerNativePrefabRuntime() {
    auto *engine = se::ScriptEngine::getInstance();
    se::HandleObject scope(se::Object::createPlainObject());
    if (!scope) return false;
    holderNamespace.setObject(scope.get(), true);
    holderClass = se::Class::create("PrefabCacheClaim", holderNamespace.toObject(), nullptr, nullptr);
    holderClass->defineFinalizeFunction(_SE(finalizeHolder));
    if (!holderClass->install()) return false;

    Prefab::setDataChangedCallback(refreshPrefabTemplate);
    Prefab::setScriptRuntime(&runtime);
    Prefab::setCacheAccessCallback(synchronizeCache);
    engine->addBeforeCleanupHook([] {
        Prefab::setDataChangedCallback(nullptr);
        Prefab::setScriptRuntime(nullptr);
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
#endif
