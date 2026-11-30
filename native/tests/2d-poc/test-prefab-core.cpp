/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include <cstdio>
#include <cstdlib>
#include <stdexcept>
#include <unordered_map>
#include "2d/components/Sprite.h"
#include "2d/framework/Button.h"
#include "2d/framework/UIOpacity.h"
#include "2d/framework/UITransform.h"
#include "bindings/jswrapper/SeApi.h"
#include "core/assets/Prefab.h"
#include "core/component/ScriptComponent.h"
#include "core/scene-graph/Node.h"
#include "core/scene-graph/NodeCloneContext.h"

int cocos_main(int, const char **) { return 0; }
namespace {
void check(bool value, const char *message) {
    if (!value) {
        std::fprintf(stderr, "PREFAB_CORE_FAILED %s\n", message);
        std::abort();
    }
}
struct CountedNode final : cc::Node {
    explicit CountedNode(int &count) : count(count) {}
    ~CountedNode() override { ++count; }
    int &count;
};
void ownership() {
    int destroyed = 0;
    auto *first = new CountedNode(destroyed);
    first->addRef();
    auto *second = new CountedNode(destroyed);
    second->addRef();
    {
        cc::Prefab prefab;
        check(!prefab.validate() && !prefab.getData() && prefab.getInstantiationCount() == 0, "empty asset defaults");
        check(prefab.getOptimizationPolicy() == cc::Prefab::OptimizationPolicy::AUTO && !prefab.isPersistent(), "policy defaults");
        prefab.setOptimizationPolicy(cc::Prefab::OptimizationPolicy::MULTI_INSTANCE);
        prefab.setPersistent(true);
        prefab.setData(first);
        check(prefab.validate() && first->getRefCount() == 2, "one template ownership claim");
        prefab.setData(first);
        check(first->getRefCount() == 2, "same template is a no-op");
        prefab.setData(second);
        check(first->getRefCount() == 1 && second->getRefCount() == 2, "template replacement releases old claim");
        prefab.destruct();
        check(!prefab.getData() && second->getRefCount() == 1 && prefab.isPersistent(), "destruct releases data without resetting public policy");
        prefab.setData(second);
        prefab.destroyImmediate();
        check(!prefab.getData() && second->getRefCount() == 1 && !prefab.instantiate(), "logical destruction releases template and rejects cloning");
    }
    first->release();
    second->release();
    check(destroyed == 2, "template retirement is balanced");
    {
        cc::Prefab prefab;
        prefab.initDefault(ccstd::string("prefab-default"));
        check(prefab.isDefault() && prefab.getUuid() == "prefab-default" && prefab.getData()->getName() == "(Missing Node)", "default asset identity and node");
        auto *firstDefault = prefab.getData();
        firstDefault->addRef();
        prefab.initDefault();
        check(firstDefault->getRefCount() == 1 && prefab.getData() != firstDefault, "default reinitialization releases old data");
        firstDefault->release();
    }
}
void nativeGraph() {
    cc::Prefab prefab;
    auto *root = new cc::Node("template");
    root->addRef();
    root->setActive(false);
    auto *child = new cc::Node("child");
    root->addChild(child);
    auto *transform = root->addComponent<cc::UITransform>();
    transform->setContentSize(100, 60);
    auto *opacity = child->addComponent<cc::UIOpacity>();
    opacity->setOpacity(73);
    auto *sprite = child->addComponent<cc::Sprite>();
    auto *button = root->addComponent<cc::Button>();
    button->setTarget(child);
    prefab.setData(root);
    const auto rootRefs = root->getRefCount();
    for (int i = 0; i < 50; ++i) {
        auto *clone = prefab.instantiate();
        check(clone && clone != root && !clone->getParent() && !clone->isActiveInHierarchy(), "inactive independent root");
        auto *copy = clone->getChildren()[0].get();
        check(copy != child && clone->getComponent<cc::Button>()->getTarget() == copy, "native cross-node reference remap");
        check(copy->getComponent<cc::UIOpacity>()->getOpacity() == 73 && copy->getComponent<cc::Sprite>() != sprite, "native component configuration and identity");
        copy->getComponent<cc::UIOpacity>()->setOpacity(12);
        check(opacity->getOpacity() == 73 && root->getRefCount() == rootRefs, "source remains independent and retained once");
        clone->destroyImmediate();
        clone->release();
    }
    check(prefab.getInstantiationCount() == 50, "successful instantiations counted once");
    root->destroyImmediate();
    check(!prefab.instantiate() && prefab.getInstantiationCount() == 50, "invalid template does not advance count");
    prefab.setData(nullptr);
    root->release();
}
void nativeCache() {
    using Policy = cc::Prefab::OptimizationPolicy;
    for (const auto policy : {Policy::SINGLE_INSTANCE, Policy::MULTI_INSTANCE, Policy::AUTO}) {
        cc::Prefab prefab;
        auto *root = new cc::Node("cached");
        root->addRef();
        auto *child = new cc::Node("child");
        root->addChild(child);
        auto *opacity = child->addComponent<cc::UIOpacity>();
        auto *button = root->addComponent<cc::Button>();
        button->setTarget(child);
        prefab.setData(root);
        prefab.setOptimizationPolicy(policy);
        for (int i = 0; i < 50; ++i) {
            opacity->setOpacity(50 + i);
            auto *clone = prefab.instantiate();
            const auto expected = policy == Policy::SINGLE_INSTANCE ? 50 + i : policy == Policy::MULTI_INSTANCE ? 50
                                                                           : i < 2                              ? 50 + i
                                                                                                                : 52;
            check(clone && clone->getChildren().size() == 1, "native cache returns a complete graph");
            auto *copy = clone->getChildren()[0].get();
            check(copy->getComponent<cc::UIOpacity>()->getOpacity() == expected, "native policy threshold and snapshot");
            check(clone->getComponent<cc::Button>()->getTarget() == copy, "cached internal references remap for each instance");
            clone->destroyImmediate();
            clone->release();
        }
        check(prefab.getInstantiationCount() == 50, "compilation does not advance successful count");
        opacity->setOpacity(137);
        check(prefab.compileCreateFunction(), "explicit native recompilation");
        check(prefab.getInstantiationCount() == 50 && root->getRefCount() == 2, "snapshot does not retain source graph");
        auto *clone = prefab.instantiate();
        check(clone && clone->getChildren()[0]->getComponent<cc::UIOpacity>()->getOpacity() == 137, "recompilation refreshes configuration");
        clone->destroyImmediate();
        clone->release();
        root->destroyImmediate();
        prefab.destruct();
        check(root->getRefCount() == 1, "cache destruction releases all graph claims");
        root->release();
    }
    cc::Prefab prefab;
    auto *root = new cc::Node("last successful snapshot");
    root->addRef();
    prefab.setData(root);
    prefab.setOptimizationPolicy(Policy::MULTI_INSTANCE);
    check(prefab.compileCreateFunction(), "compile before source replacement");
    int destroyed = 0;
    auto *unsupported = new CountedNode(destroyed);
    unsupported->addRef();
    prefab.setData(unsupported);
    check(!prefab.compileCreateFunction() && prefab.getInstantiationCount() == 0, "failed compile is atomic and does not count");
    auto *clone = prefab.instantiate();
    check(clone && clone->getName() == "last successful snapshot", "failed refresh retains the previous compiled snapshot");
    clone->destroyImmediate();
    clone->release();
    prefab.destruct();
    check(unsupported->getRefCount() == 1 && root->getRefCount() == 1, "replaced source and cached graph retire independently");
    unsupported->release();
    root->destroyImmediate();
    root->release();
    check(destroyed == 1, "unsupported source released once");
}
struct AdapterState {
    cc::Prefab *prefab;
    cc::Node *replacement{nullptr};
    bool releaseOwner{false};
    bool throwError{false};
    int prepared{0};
    int copied{0};
};
bool prepare(void *data, cc::NodeCloneContext &) {
    auto &state = *static_cast<AdapterState *>(data);
    ++state.prepared;
    if (state.replacement) state.prefab->setData(state.replacement);
    if (state.throwError) throw std::runtime_error("original adapter error");
    if (state.releaseOwner) state.prefab->release();
    return true;
}
bool copy(void *data, const cc::ScriptComponent *, cc::ScriptComponent *, cc::NodeCloneContext &) {
    ++static_cast<AdapterState *>(data)->copied;
    return true;
}
void scriptsAndReentrancy() {
    auto *root = new cc::Node("script template");
    root->addRef();
    auto *script = cc::Component::create<cc::ScriptComponent>("User", 0, 0);
    check(root->attachComponent(script), "mount script identity");
    script->release();
    auto *prefab = new cc::Prefab();
    prefab->addRef();
    prefab->setData(root);
    const auto scriptRefs = script->getRefCount();
    check(!prefab->compileCreateFunction() && prefab->getInstantiationCount() == 0 && script->getRefCount() == scriptRefs, "native snapshot rejects scripts without constructing them");
    check(!prefab->instantiate() && prefab->getInstantiationCount() == 0 && script->getRefCount() == scriptRefs, "script adapter is required and rollback balances ownership");
    AdapterState state{prefab};
    {
        cc::NodeCloneContext context({&state, copy, nullptr, prepare});
        auto *clone = prefab->instantiate(context);
        check(clone && state.prepared == 1 && state.copied == 1 && clone->getComponent<cc::ScriptComponent>() != script, "supplied script adapter is used");
        clone->destroyImmediate();
        clone->release();
    }
    state.throwError = true;
    try {
        cc::NodeCloneContext context({&state, copy, nullptr, prepare});
        prefab->instantiate(context);
        check(false, "missing adapter exception");
    } catch (const std::runtime_error &error) {
        check(ccstd::string(error.what()) == "original adapter error", "original adapter exception");
    }
    check(prefab->getRefCount() == 1 && prefab->getInstantiationCount() == 1 && root->getRefCount() == 2 && script->getRefCount() == scriptRefs, "failed transaction releases temporary claims");
    auto *replacement = new cc::Node("replacement");
    replacement->addRef();
    state.throwError = false;
    state.replacement = replacement;
    state.releaseOwner = true;
    {
        cc::NodeCloneContext context({&state, copy, nullptr, prepare});
        auto *clone = prefab->instantiate(context);
        // The adapter released the last external Asset claim. The in-flight
        // call retains it until its result and counter are committed.
        check(clone && clone->getName() == "script template" && root->getRefCount() == 2, "captured source survives reentrant template replacement");
        check(replacement->getRefCount() == 1, "asset is released after the in-flight transaction");
        clone->destroyImmediate();
        clone->release();
    }
    check(root->getRefCount() == 1 && script->getRefCount() == scriptRefs, "context retires original template claim");
    replacement->release();
    root->destroyImmediate();
    root->release();
}
struct ScriptSnapshot {
    struct Field {
        int value;
        cc::Node *owner;
    };
    const std::unordered_map<const cc::ScriptComponent *, int> *source;
    std::unordered_map<const cc::ScriptComponent *, Field> fields;
    int *released;
    bool fail{false};
    bool throws{false};
};
void releaseSnapshot(void *data) noexcept {
    auto *snapshot = static_cast<ScriptSnapshot *>(data);
    ++*snapshot->released;
    delete snapshot;
}
cc::NodeCloneContext::Adapter snapshotAdapter(ScriptSnapshot *snapshot) {
    cc::NodeCloneContext::Adapter adapter;
    adapter.data = snapshot;
    adapter.capture = [](void *data, const cc::ScriptComponent *source, cc::ScriptComponent *target, cc::NodeCloneContext &context) {
        auto &snapshot = *static_cast<ScriptSnapshot *>(data);
        snapshot.fields.emplace(target, ScriptSnapshot::Field{snapshot.source->at(source), context.resolve(source->getNode())});
        if (snapshot.throws) throw std::runtime_error("original snapshot error");
        return !snapshot.fail;
    };
    adapter.create = [](void *, const cc::ScriptComponent *, cc::NodeCloneContext &) -> cc::ScriptComponent * {
        check(false, "capture must not call user component constructor");
        return nullptr;
    };
    adapter.createNode = [](void *, const cc::Node *, cc::NodeCloneContext &, bool &) -> cc::Node * {
        check(false, "capture must not call user Node constructor");
        return nullptr;
    };
    return adapter;
}
void scriptCache() {
    cc::Prefab prefab;
    auto *root = new cc::Node("script snapshot");
    root->addRef();
    auto *child = new cc::Node("child");
    root->addChild(child);
    auto *first = child->addScriptComponent("Child");
    auto *second = root->addScriptComponent("Parent");
    std::unordered_map<const cc::ScriptComponent *, int> fields{{first, 17}, {second, 23}};
    int released = 0;
    prefab.setData(root);
    prefab.setOptimizationPolicy(cc::Prefab::OptimizationPolicy::MULTI_INSTANCE);
    auto *payload = new ScriptSnapshot{&fields, {}, &released};
    {
        cc::NodeCloneContext capture(snapshotAdapter(payload));
        check(prefab.compileCreateFunction(capture, payload, releaseSnapshot), "script metadata snapshot compiled");
        check(payload->fields.size() == 2 && prefab.getInstantiationCount() == 0, "capture writes each script once without instantiation");
    }
    payload->source = nullptr;
    fields[first] = 101;
    fields[second] = 103;
    struct State {
        std::vector<int> copied;
        std::vector<ccstd::string> constructed;
        cc::Prefab *retire{nullptr};
        bool throws{false};
    } state;
    cc::NodeCloneContext::Adapter adapter;
    adapter.data = &state;
    adapter.create = [](void *data, const cc::ScriptComponent *source, cc::NodeCloneContext &context) {
        auto &state = *static_cast<State *>(data);
        check(context.getSnapshotMetadata() != nullptr, "cache metadata available during constructor");
        if (state.throws) throw std::runtime_error("original cached constructor error");
        state.constructed.push_back(source->getScriptClassId());
        if (state.retire) state.retire->destruct();
        return cc::Component::create<cc::ScriptComponent>(source->getScriptClassId(), 0, 0);
    };
    adapter.copy = [](void *data, const cc::ScriptComponent *source, cc::ScriptComponent *target, cc::NodeCloneContext &context) {
        const auto &snapshot = *static_cast<ScriptSnapshot *>(context.getSnapshotMetadata());
        const auto field = snapshot.fields.at(source);
        check(context.resolve(field.owner) == target->getNode(), "captured script reference remaps to actual native owner");
        static_cast<State *>(data)->copied.push_back(field.value);
        return true;
    };
    for (int i = 0; i < 50; ++i) {
        cc::NodeCloneContext context(adapter);
        auto *clone = prefab.instantiate(context);
        check(clone && context.getSnapshotMetadata() == nullptr, "cached script graph completes and clears callback metadata");
        check(state.constructed == std::vector<ccstd::string>{"Child", "Parent"} && state.copied == std::vector<int>{17, 23}, "actual constructors run once in child-first order with captured fields");
        clone->destroyImmediate();
        clone->release();
        state.constructed.clear();
        state.copied.clear();
    }
    for (const bool throws : {false, true}) {
        auto *failed = new ScriptSnapshot{&fields, {}, &released, !throws, throws};
        cc::NodeCloneContext capture(snapshotAdapter(failed));
        try {
            check(!prefab.compileCreateFunction(capture, failed, releaseSnapshot), "failed snapshot rejected");
            check(!throws, "missing snapshot exception");
        } catch (const std::runtime_error &error) {
            check(throws && ccstd::string(error.what()) == "original snapshot error", "snapshot exception preserved");
        }
    }
    check(released == 2 && prefab.getInstantiationCount() == 50, "failed capture cleans metadata once and preserves successful count");
    state.throws = true;
    {
        cc::NodeCloneContext context(adapter);
        try {
            prefab.instantiate(context);
            check(false, "missing cached constructor exception");
        } catch (const std::runtime_error &error) {
            check(ccstd::string(error.what()) == "original cached constructor error" && !context.getSnapshotMetadata(), "constructor exception and metadata scope preserved");
        }
    }
    state.throws = false;
    auto *kept = prefab.retainCache();
    state.retire = &prefab;
    {
        cc::NodeCloneContext context(adapter);
        auto *clone = prefab.instantiate(context);
        check(clone && released == 2, "cache survives owner retirement during actual constructor");
        clone->destroyImmediate();
        clone->release();
    }
    state.retire = nullptr;
    {
        cc::NodeCloneContext context(adapter);
        auto *clone = cc::Prefab::instantiateCache(kept, context);
        check(clone && released == 2, "retained creating function can outlive Prefab ownership");
        clone->destroyImmediate();
        clone->release();
    }
    cc::Prefab::releaseCache(kept);
    check(released == 3 && root->getRefCount() == 1, "last cache reference retires metadata and native graph once");
    root->destroyImmediate();
    root->release();
}
} // namespace
int main() {
    check(!se::ScriptEngine::getInstance()->isValid(), "no script VM before test");
    ownership();
    nativeGraph();
    nativeCache();
    scriptsAndReentrancy();
    scriptCache();
    check(!se::ScriptEngine::getInstance()->isValid(), "no script VM created");
    std::puts("PREFAB_CORE_VERIFIED cycles=50 vm=false cachePolicies=3 cacheCycles=150 scriptCacheCycles=50");
}
