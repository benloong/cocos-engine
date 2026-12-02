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
#include "core/component/ComponentScheduler.h"
#include "core/component/NodeActivator.h"
#include "core/component/ScriptComponent.h"
#include "core/data/DeferredDestroy.h"
#include "core/scene-graph/Node.h"
#include "core/scene-graph/NodeCloneContext.h"
#include "core/scene-graph/NodeCloneProgram.h"
#include "core/scene-graph/NodeCloneTopology.h"
#include "core/scene-graph/NodeScriptTransformState.h"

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
    uint32_t clonePatch() const { return getClonePatch(); }
    int &count;
};
struct RuntimeState {
    int runs{0}, compiles{0}, clones{0}, prepares{0};
    bool throwPrepare{false};
};
RuntimeState *runtimeState{nullptr};
void precollectedConstructionOrder() {
    for (int cycle = 0; cycle < 50; ++cycle) {
        cc::Node earlier("earlier"), requested("requested");
        std::vector<ccstd::string> order;
        cc::NodeCloneContext::Adapter adapter;
        adapter.data = &order;
        adapter.createNode = [](void *data, const cc::Node *source, cc::NodeCloneContext &, bool &handled) {
            static_cast<std::vector<ccstd::string> *>(data)->push_back(source->getName());
            handled = true;
            auto *node = new cc::Node();
            node->addRef();
            return node;
        };
        cc::NodeCloneContext graph(adapter);
        check(graph.includeNode(&earlier), "precollect independent native root");
        auto *node = graph.clone(&requested);
        if (order != std::vector<ccstd::string>{"earlier", "requested"}) {
            for (const auto &name : order) std::fprintf(stderr, "PRECOLLECT_CONSTRUCT %s\n", name.c_str());
        }
        check(node && order == std::vector<ccstd::string>{"earlier", "requested"}, "precollected roots preserve source discovery constructor order");
        node->destroyImmediate();
        node->release();
    }
}
struct DiscoveryDependency final : cc::Component {
    CC_DECLARE_COMPONENT_CLASS(DiscoveryDependency)
    std::vector<const cc::Node *> references;
    ccstd::string label;
    inline static std::vector<ccstd::string> *constructionOrder{nullptr};
    cc::Component *createCloneInstance() const override {
        if (constructionOrder) constructionOrder->push_back(label);
        return cc::Component::create<DiscoveryDependency>();
    }
    bool collectCloneDependencies(std::vector<const cc::Node *> &nodes) const override {
        nodes.insert(nodes.end(), references.begin(), references.end());
        return true;
    }
    bool copyCloneState(cc::Component &component, cc::NodeCloneContext &graph) const override {
        if (!cc::Component::copyCloneState(component, graph)) return false;
        auto &target = static_cast<DiscoveryDependency &>(component);
        target.label = label;
        for (const auto *node : references) target.references.push_back(graph.resolve(node));
        return true;
    }
};
CC_DEFINE_COMPONENT_CLASS(DiscoveryDependency, cc::Component);
void sourceDiscovery() {
    for (int cycle = 0; cycle < 50; ++cycle) {
        auto *root = new cc::Node("root");
        root->addRef();
        auto *a = new cc::Node("a"), *b = new cc::Node("b");
        root->addChild(a);
        root->addChild(b);
        auto *rootData = root->addComponent<DiscoveryDependency>();
        auto *aData = a->addComponent<DiscoveryDependency>();
        auto *bData = b->addComponent<DiscoveryDependency>();
        rootData->label = "root";
        aData->label = "a";
        bData->label = "b";
        rootData->references = {a, b};
        aData->references = {b, root};
        bData->references = {a};
        std::vector<ccstd::string> order;
        DiscoveryDependency::constructionOrder = &order;
        {
            cc::NodeCloneContext graph;
            auto *node = graph.clone(root);
            check(node && order == std::vector<ccstd::string>{"b", "a", "root"}, "helper phases preserve component postorder with cyclic aliases");
            check(node->getChildren().size() == 2 && node->getChildren()[0]->getName() == "a" && node->getChildren()[1]->getName() == "b", "helper-first discovery preserves visible child edges");
            auto *aClone = node->getChildren()[0].get(), *bClone = node->getChildren()[1].get();
            check(aClone->getComponent<DiscoveryDependency>()->references == std::vector<const cc::Node *>{bClone, node} && bClone->getComponent<DiscoveryDependency>()->references[0] == aClone, "helper aliases resolve to the one actual native instance");
            node->destroyImmediate();
            node->release();
        }
        DiscoveryDependency::constructionOrder = nullptr;
        check(root->getRefCount() == 1 && a->getRefCount() == 1 && b->getRefCount() == 1, "discovery releases all source claims");
        root->destroyImmediate();
        root->release();
        auto *cycleRoot = new cc::Node();
        cycleRoot->addRef();
        auto *cycleChild = new cc::Node();
        cycleChild->addRef();
        cycleRoot->_setChildren(&cycleChild, 1);
        cycleChild->_setChildren(&cycleRoot, 1);
        {
            cc::NodeCloneContext graph;
            check(!graph.clone(cycleRoot) && graph.getError() == cc::NodeCloneContext::Error::INVALID_SOURCE, "visible hierarchy cycles fail during discovery");
        }
        cycleRoot->_setChildren(nullptr, 0);
        cycleChild->_setChildren(nullptr, 0);
        check(cycleRoot->getRefCount() == 1 && cycleChild->getRefCount() == 1, "cyclic hierarchy rejection balances borrowed sources");
        cycleRoot->destroyImmediate();
        cycleChild->destroyImmediate();
        cycleRoot->release();
        cycleChild->release();
    }
    constexpr size_t DEPTH = 20000;
    std::vector<cc::Node *> nodes;
    for (size_t index = 0; index < DEPTH; ++index) {
        auto *node = new cc::Node();
        node->addRef();
        if (!nodes.empty()) nodes.back()->_setChildren(&node, 1);
        nodes.push_back(node);
    }
    {
        cc::NodeCloneContext graph;
        check(graph.includeNode(nodes[0]) && graph.getInstanceCount() == DEPTH, "deep source discovery does not consume the native call stack");
    }
    for (auto *node : nodes) node->setChangedFlags(0);
    auto *batch = cc::Prefab::createCache(nodes[0], nullptr, {}, [](cc::Prefab::Cache *, cc::NodeCloneContext &graph) {
        auto *node = static_cast<cc::Node *>(graph.getSnapshotMetadata());
        node->addRef();
        return node;
    });
    {
        cc::NodeCloneContext graph;
        auto *node = cc::Prefab::instantiateCache(batch, graph);
        check(node == nodes[0], "native cache backend reaches the normal private batch entry");
        node->release();
    }
    cc::Prefab::releaseCache(batch);
    for (auto *node : nodes) check(node->getChangedFlags() == static_cast<uint32_t>(cc::TransformBit::TRS) && node->getSiblingIndex() == 0, "iterative batch creation marks the complete deep hierarchy");
    for (auto *node : nodes) node->_setChildren(nullptr, 0);
    for (auto *node : nodes) {
        check(node->getRefCount() == 1, "deep discovery and batch claims balance");
        node->destroyImmediate();
        node->release();
    }
}
void topologyProjection() {
    using Topology = cc::NodeCloneTopology;
    struct State {
        std::unordered_map<cc::Node *, std::vector<cc::Node *>> staged;
        cc::Node *current{nullptr};
        cc::Node *restage{nullptr};
        int finishes{0};
        bool throws{false};
        cc::Node *retireRoot{nullptr}, *retireA{nullptr}, *retireB{nullptr};
        std::vector<ccstd::string> order;
        std::vector<uint32_t> reads;
    } state;
    const Topology::Projection projection{
        &state,
        [](void *data, cc::Node *node, bool &pending) {
            auto &state = *static_cast<State *>(data);
            state.current = node;
            pending = state.staged.find(node) != state.staged.end();
            return true;
        },
        [](void *data, cc::Node *, uint32_t index, bool &inside, cc::Node *&child) {
            auto &state = *static_cast<State *>(data);
            const auto &children = state.staged.at(state.current);
            inside = index < children.size();
            if (inside) {
                state.reads.push_back(index);
                child = children[index];
            }
            return true;
        },
        [](void *data, cc::Node *node) {
            auto &state = *static_cast<State *>(data);
            ++state.finishes;
            if (state.restage) {
                state.staged[node] = {state.restage};
                state.restage = nullptr;
            } else
                state.staged.erase(node);
            return true;
        },
        [](void *data, cc::Node *node) {
            auto &state = *static_cast<State *>(data);
            state.order.push_back(node->getName());
            if (state.throws) throw std::runtime_error("original topology projection");
            if (node == state.retireRoot) {
                state.retireA->release();
                state.retireB->release();
            }
            if (node == state.retireA) state.retireRoot->_setChildren(nullptr, 0);
            return true;
        }};
    for (int cycle = 0; cycle < 50; ++cycle) {
        cc::Node root("root");
        int destroyed = 0;
        auto *a = new CountedNode(destroyed), *b = new CountedNode(destroyed);
        a->addRef();
        b->addRef();
        a->setName("a");
        b->setName("b");
        state = {};
        state.staged[&root] = {a, b};
        check(Topology::import(&root, projection) == Topology::Error::NONE && state.order == std::vector<ccstd::string>{"root", "a", "b"}, "core imports staged child order before per-node component projections");
        check(root.getRefCount() == 0 && a->getRefCount() == 2 && b->getRefCount() == 2 && !a->getParent(), "projection leases balance without claiming a stack root or inventing parent fields");
        root._setChildren(nullptr, 0);
        state = {};
        state.staged[&root] = {a, a, b};
        check(Topology::import(&root, projection) == Topology::Error::REPEATED_CHILD && state.reads == std::vector<uint32_t>{0, 1} && root.getChildren().empty(), "duplicate validation stops before subsequent reads or topology writes");
        check(a->getRefCount() == 1 && b->getRefCount() == 1, "rejected projection releases temporary claims");
        state = {};
        state.staged[&root] = {&root};
        check(Topology::import(&root, projection) == Topology::Error::REPEATED_CHILD && root.getRefCount() == 0, "staged ancestor cycle rejected without retaining a stack object");
        cc::Node stackChild;
        state = {};
        state.staged[&root] = {&stackChild};
        check(Topology::import(&root, projection) == Topology::Error::INVALID_NODE && !stackChild.getRefCount() && root.getChildren().empty(), "borrowed stack child is never converted to owning array storage");
        state = {};
        state.staged[&root] = {a};
        state.restage = b;
        check(Topology::import(&root, projection) == Topology::Error::NONE && state.finishes == 2 && root.getChildren()[0].get() == b && state.order == std::vector<ccstd::string>{"root", "b"}, "reentrant staging completes the latest projection before traversing descendants");
        root._setChildren(nullptr, 0);
        state = {};
        state.staged[&root] = {a};
        state.throws = true;
        try {
            Topology::import(&root, projection);
            check(false, "missing topology projection exception");
        } catch (const std::runtime_error &error) {
            check(ccstd::string(error.what()) == "original topology projection" && root.getChildren()[0].get() == a, "original projection exception preserves already-committed topology");
        }
        root._setChildren(nullptr, 0);
        check(a->getRefCount() == 1 && b->getRefCount() == 1, "projection failure balances all leases");
        a->destroyImmediate();
        b->destroyImmediate();
        a->release();
        b->release();
        check(destroyed == 2, "projected nodes retire exactly once");
    }
    cc::Node root("root");
    int destroyed = 0;
    auto *a = new CountedNode(destroyed), *b = new CountedNode(destroyed);
    a->addRef();
    b->addRef();
    a->setName("a");
    b->setName("b");
    state = {};
    state.staged[&root] = {a, b};
    state.retireRoot = &root;
    state.retireA = a;
    state.retireB = b;
    check(Topology::import(&root, projection) == Topology::Error::NONE && state.order == std::vector<ccstd::string>{"root", "a", "b"} && destroyed == 2 && root.getChildren().empty(), "borrowed siblings remain alive across removal during descendant projection");
}
void componentTopologyTransaction() {
    using Topology = cc::NodeCloneTopology;
    struct State {
        cc::Node *node;
        std::vector<cc::Component *> previous, next;
        bool pending{true};
        int failure{0};
        int rollback{0};
        bool restored{false};
    };
    for (int cycle = 0; cycle < 50; ++cycle)
        for (int failure = 0; failure < 4; ++failure) {
            cc::Node node;
            std::vector<cc::Component *> components;
            for (int index = 0; index < 5; ++index) components.push_back(cc::Component::create<cc::UIOpacity>());
            State state{&node, {components[0], components[1], components[2]}, {components[0], components[3], components[4]}};
            state.failure = failure;
            for (auto *component : state.previous) check(node.attachComponent(component), "attach previous topology");
            const Topology::Components projection{
                &state,
                [](void *data, bool &pending) { pending = static_cast<State *>(data)->pending; return true; },
                [](void *data, uint32_t index, bool &inside, bool &equal) {
                    const auto &state = *static_cast<State *>(data);
                    inside = index < state.previous.size();
                    equal = inside && index < state.next.size() && state.previous[index] == state.next[index];
                    return true;
                },
                [](void *data, uint32_t prefix) {
                    auto &state = *static_cast<State *>(data);
                    for (size_t index = prefix; index < state.previous.size(); ++index)
                        if (!state.node->removeComponent(state.previous[index])) return false;
                    return true;
                },
                [](void *data, uint32_t index, bool &inside) {
                    auto &state = *static_cast<State *>(data);
                    inside = index < state.next.size();
                    if (!inside) return true;
                    if (index == 2 && state.failure == 1) return false;
                    if (index == 2 && state.failure == 2) throw std::runtime_error("original component topology");
                    return state.node->attachComponent(state.next[index]);
                },
                [](void *data) { return static_cast<State *>(data)->failure != 3; },
                [](void *data) { ++static_cast<State *>(data)->rollback; },
                [](void *data, uint32_t index) {
                    auto &state = *static_cast<State *>(data);
                    return state.node->removeComponent(state.next[index]);
                },
                [](void *data, uint32_t prefix) {
                    auto &state = *static_cast<State *>(data);
                    for (size_t index = prefix; index < state.previous.size(); ++index)
                        if (!state.node->attachComponent(state.previous[index])) return false;
                    return true;
                },
                [](void *data, bool restored) { static_cast<State *>(data)->restored = restored; }};
            try {
                check(Topology::replaceComponents(projection) == (failure == 0), "component transaction completion follows projection results");
                check(failure != 2, "missing component transaction exception");
            } catch (const std::runtime_error &error) {
                check(failure == 2 && ccstd::string(error.what()) == "original component topology", "rollback preserves original C++ exception");
            }
            const auto &expected = failure ? state.previous : state.next;
            check(std::equal(node.getComponents().begin(), node.getComponents().end(), expected.begin(), expected.end()) && components[0]->getNode() == &node, "prefix retained and failed suffix fully restored");
            check(state.rollback == (failure ? 1 : 0) && state.restored == (failure != 0), "rollback executes once after mount or completion failure");
            state.pending = false;
            check(Topology::replaceComponents(projection) && std::equal(node.getComponents().begin(), node.getComponents().end(), expected.begin(), expected.end()), "no pending list leaves native topology unchanged");
            for (auto *component : components) {
                if (component->getNode()) node.removeComponent(component);
                check(component->getRefCount() == 1, "component transaction balances native owners");
                component->destroyImmediate();
                component->release();
            }
        }
}
void sharedGraphKernel() {
    using Program = cc::NodeCloneProgram;
    struct State {
        std::vector<int> trace;
        bool invalidReference{false};
        bool emptyMembers{false};
        bool throws{false};
    } state;
    const Program::Schema schema{
        &state, 3,
        [](void *, uint32_t object) -> size_t { return object == 2 ? 2 : object == 0 ? 1
                                                                                     : 0; },
        [](void *data, uint32_t object, uint32_t field) -> size_t {
            if (static_cast<State *>(data)->emptyMembers) return 0;
            return object == 2 && field == 0 ? 2 : 1;
        },
        [](void *data, uint32_t object, uint32_t field, uint32_t) -> uint32_t {
            if (static_cast<State *>(data)->invalidReference && object == 2 && field == 1) return 99;
            return object == 0 ? 2 : field == 0 ? 0
                                                : 1;
        }};
    const Program::Adapter adapter{
        &state,
        [](void *data, uint32_t object) { static_cast<State *>(data)->trace.push_back(100 + object); return true; },
        [](void *data, uint32_t object, uint32_t field) { static_cast<State *>(data)->trace.push_back(200 + object * 10 + field); return true; },
        [](void *data, uint32_t object, uint32_t field, uint32_t member) {
            auto &state = *static_cast<State *>(data);
            state.trace.push_back(300 + object * 100 + field * 10 + member);
            if (state.throws) throw std::runtime_error("original shared kernel assignment");
            return true;
        }};
    const std::vector<int> expected{102, 220, 100, 200, 300, 500, 501, 221, 101, 510};
    for (int cycle = 0; cycle < 50; ++cycle) {
        state.trace.clear();
        check(Program::execute(schema, adapter, 2) && state.trace == expected, "shared kernel preserves nonzero root, cycles, repeated references and prepared receiver");
    }
    state.trace.clear();
    state.invalidReference = true;
    check(!Program::execute(schema, adapter, 2) && state.trace == std::vector<int>(expected.begin(), expected.begin() + 8), "invalid dependency stops after earlier observable assignments");
    state.invalidReference = false;
    state.emptyMembers = true;
    state.trace.clear();
    check(!Program::execute(schema, adapter, 2) && state.trace == std::vector<int>{102, 220}, "empty field is rejected after preparation and before dependencies");
    state.emptyMembers = false;
    state.throws = true;
    try {
        Program::execute(schema, adapter, 2);
        check(false, "missing shared kernel exception");
    } catch (const std::runtime_error &error) {
        check(ccstd::string(error.what()) == "original shared kernel assignment", "shared kernel preserves original exceptions");
    }
    auto invalid = schema;
    invalid.objects = 0;
    state.trace.clear();
    check(!Program::execute(invalid, adapter) && !Program::execute(schema, adapter, 3) && state.trace.empty(), "invalid schema and root never construct");
}
void sharedObjectRegistry() {
    using Prefab = cc::Prefab;
    const auto none = Prefab::NO_CACHE_REFERENCE;
    Prefab::CacheProgram program(3);
    program[0].fields = {{{1}}, {{2}}};
    program[1].fields = {{{none}}};
    auto *cache = Prefab::createCache(nullptr, nullptr, program);
    for (int cycle = 0; cycle < 50; ++cycle) {
        auto *source = new cc::Node();
        source->addRef();
        source->addComponent<cc::UIOpacity>();
        int destroyed = 0;
        auto *extra = new CountedNode(destroyed);
        extra->addRef();
        struct State {
            cc::Node *root;
            cc::Node *extra;
            cc::NodeCloneContext *graph;
            size_t first;
            bool throws{false};
        };
        {
            cc::NodeCloneContext graph;
            auto *root = graph.clone(source);
            check(root && graph.getInstanceCount() == 2 && graph.containsInstance(root) && graph.containsInstance(root->getComponents()[0]), "ordinary graph uses the indexed instance registry");
            check(graph.visitObjects(&graph, [](void *data, const cc::CCObject *, cc::CCObject *target) {
                return static_cast<cc::NodeCloneContext *>(data)->containsInstance(target);
            }),
                  "source aliases resolve to registered constructor identities");
            State state{root, extra, &graph, graph.getInstanceCount()};
            const auto rootReferences = root->getRefCount();
            Prefab::CacheAdapter adapter{
                &state,
                [](void *data, uint32_t index, Prefab::CacheContext &instances) {
                    auto &state = *static_cast<State *>(data);
                    auto *object = index == 1 ? state.extra : state.root;
                    check(instances.bind(index, object) && instances.bind(index, object), "cached aliases bind without replacing identity");
                    check(instances.resolve(index) == state.graph->resolveInstance(state.first + index) && state.graph->containsInstance(object), "cache and source graph use the caller's same registry");
                    if (state.throws && index == 1) throw std::runtime_error("shared registry constructor");
                    return true;
                },
                [](void *, uint32_t, uint32_t) { return true; },
                [](void *, uint32_t, uint32_t, uint32_t) { return true; }};
            check(Prefab::executeCache(cache, adapter, &graph), "ordered cache executes in an existing graph transaction");
            check(graph.getInstanceCount() == state.first + 3 && root->getRefCount() == rootReferences && extra->getRefCount() == 2, "aliases share one transaction claim and survive the cache call");
            check(graph.resolve(source) == root && graph.resolve(source->getComponents()[0]) == root->getComponents()[0], "cached rows do not overwrite source mappings");
            state.first = graph.getInstanceCount();
            state.throws = true;
            try {
                Prefab::executeCache(cache, adapter, &graph);
                check(false, "missing shared registry exception");
            } catch (const std::runtime_error &error) {
                check(ccstd::string(error.what()) == "shared registry constructor", "shared map preserves original exception");
            }
            check(root->getRefCount() == rootReferences && extra->getRefCount() == 2 && Prefab::getCacheReferenceCount(cache) == 1, "failed execution preserves graph claims and balances cache");
            root->destroyImmediate();
            root->release();
        }
        check(extra->getRefCount() == 1 && destroyed == 0, "transaction releases its single shared claim");
        extra->destroyImmediate();
        extra->release();
        check(destroyed == 1, "shared identities retire exactly once");
        source->destroyImmediate();
        source->release();
    }
    Prefab::releaseCache(cache);
}
void automaticRuntime() {
    using Prefab = cc::Prefab;
    const auto *previous = Prefab::getScriptRuntime();
    const Prefab::ScriptRuntime runtime{
        [](Prefab *prefab, cc::NodeCloneContext &context, Prefab::InstantiateOperation operation) {
            ++runtimeState->runs;
            return operation(prefab, context);
        },
        [](Prefab *prefab, bool &handled) {
            handled = true;
            ++runtimeState->compiles;
            cc::NodeCloneContext capture;
            return prefab->compileCreateFunction(capture, nullptr, nullptr);
        },
        [](cc::Node *source, cc::NodeCloneContext &context, bool &handled) {
            handled = true;
            ++runtimeState->clones;
            cc::NodeCloneContext::Adapter adapter;
            adapter.prepare = [](void *, cc::NodeCloneContext &graph) {
                ++runtimeState->prepares;
                check(graph.hasAdapter(), "automatic adapter is present only while cloning");
                if (runtimeState->throwPrepare) throw std::runtime_error("original automatic adapter");
                return true;
            };
            return context.cloneWithAdapter(source, adapter);
        }};
    Prefab::setScriptRuntime(&runtime);
    for (int cycle = 0; cycle < 50; ++cycle) {
        for (const auto policy : {Prefab::OptimizationPolicy::SINGLE_INSTANCE, Prefab::OptimizationPolicy::MULTI_INSTANCE, Prefab::OptimizationPolicy::AUTO}) {
            RuntimeState state;
            runtimeState = &state;
            auto *source = new cc::Node();
            source->addRef();
            Prefab prefab;
            prefab.setData(source);
            prefab.setOptimizationPolicy(policy);
            for (int i = 0; i < 4; ++i) {
                source->setName(std::to_string(50 + i));
                cc::NodeCloneContext graph;
                auto *node = prefab.instantiate(graph);
                const bool cached = policy == Prefab::OptimizationPolicy::MULTI_INSTANCE || (policy == Prefab::OptimizationPolicy::AUTO && i >= 2);
                const int expected = policy == Prefab::OptimizationPolicy::MULTI_INSTANCE ? 50 : cached ? 52
                                                                                                        : 50 + i;
                if (!node || node->getName() != std::to_string(expected) || graph.hasAdapter()) std::fprintf(stderr, "AUTO_RUNTIME policy=%d i=%d name=%s expected=%d adapter=%d error=%d\n", static_cast<int>(policy), i, node ? node->getName().c_str() : "<null>", expected, graph.hasAdapter(), static_cast<int>(graph.getError()));
                check(node && node->getName() == std::to_string(expected) && !graph.hasAdapter(), "core owns automatic policy while adapter scope is restored");
                if (!cached) check(graph.resolve(source) == node, "automatic adapter uses the caller's actual identity map");
                check(!prefab.instantiate(graph), "a transaction cannot be reused");
                node->destroyImmediate();
                node->release();
            }
            const int expectedClones = policy == Prefab::OptimizationPolicy::SINGLE_INSTANCE ? 4 : policy == Prefab::OptimizationPolicy::AUTO ? 2
                                                                                                                                              : 0;
            check(state.clones == expectedClones && state.prepares == expectedClones && state.compiles == (policy == Prefab::OptimizationPolicy::SINGLE_INSTANCE ? 0 : 1), "automatic dispatch does not alter cache threshold or prepare count");
            // Rejected reused contexts never reach the runtime or construct.
            check(state.runs == 4 && prefab.getInstantiationCount() == 4, "only successful transactions advance the core count");
            prefab.destruct();
            source->destroyImmediate();
            source->release();
        }
    }
    RuntimeState state;
    runtimeState = &state;
    state.throwPrepare = true;
    auto *source = new cc::Node();
    source->addRef();
    Prefab prefab;
    prefab.setData(source);
    prefab.setOptimizationPolicy(Prefab::OptimizationPolicy::SINGLE_INSTANCE);
    {
        cc::NodeCloneContext graph;
        try {
            prefab.instantiate(graph);
            check(false, "missing automatic adapter exception");
        } catch (const std::runtime_error &error) {
            check(ccstd::string(error.what()) == "original automatic adapter" && !graph.hasAdapter() && prefab.getInstantiationCount() == 0, "adapter exception restores scope and preserves original failure");
        }
    }
    check(source->getRefCount() == 2, "failed automatic transaction balances source claims");
    prefab.destruct();
    source->destroyImmediate();
    source->release();
    runtimeState = nullptr;
    Prefab::setScriptRuntime(previous);
}
struct PreparedState {
    int destroyed{0};
    bool reject{false};
    bool throws{false};
    std::vector<ccstd::string> order;
};
PreparedState *preparedState{nullptr};
void preparedGraphs() {
    using Prefab = cc::Prefab;
    const auto *previous = Prefab::getScriptRuntime();
    const Prefab::ScriptRuntime runtime{nullptr, nullptr, nullptr, [](cc::Node *node) {
                                            auto &state = *preparedState;
                                            state.order.push_back(node->getName());
                                            if (node->getName() == "root") {
                                                check(node->getChildren()[0]->getName() == "child:ready", "core prepares children before parent projections");
                                                if (state.throws) throw std::runtime_error("original graph projection");
                                                if (state.reject) return false;
                                            }
                                            node->setName(node->getName() + ":ready");
                                            return true;
                                        }};
    PreparedState state;
    preparedState = &state;
    Prefab::setScriptRuntime(&runtime);
    auto *cache = Prefab::createCache(&state, nullptr, {}, [](Prefab::Cache *, cc::NodeCloneContext &context) -> cc::Node * {
        auto &state = *static_cast<PreparedState *>(context.getSnapshotMetadata());
        auto *root = new CountedNode(state.destroyed);
        root->addRef();
        root->setName("root");
        auto *child = new CountedNode(state.destroyed);
        child->setName("child");
        root->addChild(child);
        return root;
    });
    for (int i = 0; i < 50; ++i) {
        state.order.clear();
        {
            cc::NodeCloneContext context;
            auto *node = Prefab::instantiateCache(cache, context);
            check(node && node->getName() == "root:ready" && state.order == std::vector<ccstd::string>{"child", "root"}, "core owns preparation order and result leases");
            node->destroyImmediate();
            node->release();
        }
        check(state.destroyed == 2 * (i + 1), "prepared result leases retire once");
    }
    state.reject = true;
    {
        cc::NodeCloneContext context;
        check(!Prefab::instantiateCache(cache, context) && context.getError() == cc::NodeCloneContext::Error::COPY_FAILED, "failed projection never publishes a graph");
    }
    state.reject = false;
    state.throws = true;
    {
        cc::NodeCloneContext context;
        try {
            Prefab::instantiateCache(cache, context);
            check(false, "missing graph projection exception");
        } catch (const std::runtime_error &error) {
            check(ccstd::string(error.what()) == "original graph projection", "projection exception preserved");
        }
    }
    check(state.destroyed == 104 && Prefab::getCacheReferenceCount(cache) == 1, "failed projection balances all nodes and cache claims");
    Prefab::releaseCache(cache);
    preparedState = nullptr;
    Prefab::setScriptRuntime(previous);
    auto *source = new cc::Node();
    source->addRef();
    source->setPosition(13, 17, 19);
    source->setScale(2, 3, 4);
    cc::NodeCloneContext::Adapter adapter;
    adapter.prepare = [](void *, cc::NodeCloneContext &context) { return context.visitObjects(nullptr, [](void *, const cc::CCObject *, cc::CCObject *target) {auto *node=dynamic_cast<cc::Node*>(target);if(node)for(double &value:node->getScriptTransformState()->values)value=999;return true; }); };
    {
        cc::NodeCloneContext context(adapter);
        auto *node = context.clone(source);
        check(node && node->peekScriptTransformState()->values[0] == 13 && node->peekScriptTransformState()->values[7] == 2, "native copy refreshes an already-created transform mirror");
        node->destroyImmediate();
        node->release();
    }
    source->destroyImmediate();
    source->release();
}
void cacheOwnersAndBackend() {
    using Prefab = cc::Prefab;
    struct State {
        int retired{0};
        int invoked{0};
        bool throws{false};
    } state;
    auto *cache = Prefab::createCache(
        &state, [](void *data) noexcept { ++static_cast<State *>(data)->retired; }, {}, [](Prefab::Cache *, cc::NodeCloneContext &context) -> cc::Node * {
        auto &state = *static_cast<State *>(context.getSnapshotMetadata());
        ++state.invoked;
        if (state.throws) throw std::runtime_error("original cache backend");
        auto *node = new cc::Node("cached backend"); node->addRef(); return node; });
    Prefab first, second;
    first.setCache(cache);
    second.setCache(cache);
    check(Prefab::getCacheOwnerCount(cache) == 2 && Prefab::getCacheReferenceCount(cache) == 3 && Prefab::getCacheExternalReferenceCount(cache) == 1, "asset cache owners are distinct from external claims");
    first.setCache(cache);
    check(Prefab::getCacheReferenceCount(cache) == 3, "same cache assignment is balanced");
    for (int i = 0; i < 50; ++i) {
        cc::NodeCloneContext context;
        auto *node = Prefab::instantiateCache(cache, context);
        check(node && node->getName() == "cached backend" && !context.getSnapshotMetadata(), "cache backend executes under scoped metadata");
        check(!Prefab::instantiateCache(cache, context), "backend context cannot execute twice");
        node->destroyImmediate();
        node->release();
    }
    state.throws = true;
    {
        cc::NodeCloneContext context;
        try {
            Prefab::instantiateCache(cache, context);
            check(false, "missing cache backend exception");
        } catch (const std::runtime_error &error) {
            check(ccstd::string(error.what()) == "original cache backend" && !context.getSnapshotMetadata(), "backend exception preserves metadata and identity");
        }
    }
    check(Prefab::getCacheReferenceCount(cache) == 3 && state.invoked == 51, "backend calls release in-flight claims");
    first.setCache(nullptr);
    check(Prefab::getCacheOwnerCount(cache) == 1 && second.getCache() == cache, "independent owners can detach");
    Prefab::clearCacheOwners(cache);
    check(!second.getCache() && Prefab::getCacheExternalReferenceCount(cache) == 1 && !state.retired, "cache owners retire without consuming independent claims");
    second.destroyImmediate();
    second.setCache(cache);
    check(!second.getCache(), "destroyed asset cannot acquire a cache");
    Prefab::releaseCache(cache);
    check(state.retired == 1, "cache metadata retires exactly once");
}
void cachedInstructionOrder() {
    using Prefab = cc::Prefab;
    const auto none = Prefab::NO_CACHE_REFERENCE;
    // Root field 0 constructs child 1, whose first field closes a cycle.
    // Root field 1 has two patch members; child 2 is filled between them.
    Prefab::CacheProgram program{{{{{1}}, {{none, 2}}, {{1}}}}, {{{{0}}, {{none}}}}, {{{{1}}}}};
    struct State {
        Prefab::Cache *cache{nullptr};
        int cleanups{0};
        int failure{0};
        bool released{false};
        bool reenter{false};
        std::vector<int> trace;
        Prefab::CacheAdapter adapter{};
    } state;
    state.cache = Prefab::createCache(
        &state, [](void *data) noexcept { ++static_cast<State *>(data)->cleanups; }, program);
    state.adapter = {
        &state,
        [](void *data, uint32_t object, Prefab::CacheContext &) {
            auto &state = *static_cast<State *>(data);
            state.trace.push_back(100 + object);
            if (object == 1 && state.failure == 1) throw std::runtime_error("original ordered constructor");
            if (object == 1 && state.reenter) {
                state.reenter = false;
                const auto before = state.trace;
                state.trace.clear();
                check(Prefab::executeCache(state.cache, state.adapter), "nested execution succeeds");
                state.trace = before;
            }
            return true;
        },
        [](void *data, uint32_t object, uint32_t field) {
            auto &state = *static_cast<State *>(data);
            state.trace.push_back(200 + object * 10 + field);
            return state.failure != 2 || object != 1;
        },
        [](void *data, uint32_t object, uint32_t field, uint32_t member) {
            auto &state = *static_cast<State *>(data);
            state.trace.push_back(300 + object * 100 + field * 10 + member);
            if (state.failure == 3 && object == 1) throw std::runtime_error("original ordered assignment");
            if (state.released && object == 0 && field == 0) {
                state.released = false;
                Prefab::releaseCache(state.cache);
                check(state.cleanups == 0, "in-flight program survives last external release");
            }
            return true;
        }};
    const std::vector<int> expected{100, 200, 101, 210, 400, 211, 410, 300, 201, 310, 102, 220, 500, 311, 202, 320};
    for (int cycle = 0; cycle < 50; ++cycle) {
        state.trace.clear();
        state.reenter = cycle == 25;
        check(Prefab::executeCache(state.cache, state.adapter) && state.trace == expected, "constructor and assignment interleaving, cycle, alias and patch getter once");
        check(Prefab::getCacheReferenceCount(state.cache) == 1, "ordered execution balances claim");
    }
    for (int failure = 1; failure <= 3; ++failure) {
        state.failure = failure;
        state.trace.clear();
        try {
            check(!Prefab::executeCache(state.cache, state.adapter) && failure == 2, "prepare failure stops execution");
        } catch (const std::runtime_error &error) {
            check(ccstd::string(error.what()) == (failure == 1 ? "original ordered constructor" : "original ordered assignment"), "ordered execution preserves exception");
        }
        check(Prefab::getCacheReferenceCount(state.cache) == 1 && state.cleanups == 0, "failure balances in-flight claim");
    }
    state.failure = 0;
    state.released = true;
    check(Prefab::executeCache(state.cache, state.adapter) && state.cleanups == 1, "final execution retires metadata exactly once");
    state.cache = Prefab::createCache(nullptr, nullptr, {{{{{99}}}}});
    check(!Prefab::executeCache(state.cache, state.adapter), "invalid instruction dependency rejected");
    Prefab::releaseCache(state.cache);
    state.cache = Prefab::createCache(nullptr, nullptr);
    check(!Prefab::executeCache(state.cache, state.adapter), "metadata-only cache has no executable program");
    Prefab::releaseCache(state.cache);
}
void cachedNativeFields() {
    using Prefab = cc::Prefab;
    using Native = Prefab::CacheNativeField;
    const auto none = Prefab::NO_CACHE_REFERENCE;
    Prefab::CacheProgram program(2);
    program[0].fields = {{{none}, Native::NODE_ACTIVE, 0}, {{none}, Native::NODE_STATIC, 1}, {{none}, Native::NODE_LAYER, 7}, {{none}, Native::NODE_SKEW_TYPE, 257}, {{none}, Native::NODE_SKEW_X, 3.25}, {{none}, Native::NODE_SKEW_Y, -7.5}, {{1}}};
    int destroyed = 0;
    auto *root = new CountedNode(destroyed);
    root->addRef();
    auto *script = cc::Component::create<cc::ScriptComponent>("CachedNativeFieldUser", 0, 0);
    struct State {
        CountedNode *root;
        cc::ScriptComponent *script;
        Prefab::CacheContext *context{nullptr};
        int constructors{0};
        int assignments{0};
        bool eligible{true};
        bool throws{false};
    } state{root, script};
    Prefab::CacheAdapter adapter{
        &state,
        [](void *data, uint32_t index, Prefab::CacheContext &context) {
            auto &state = *static_cast<State *>(data);
            state.context = &context;
            ++state.constructors;
            if (index == 0) {
                cc::Node stack;
                check(!context.bind(0, &stack), "cache map never takes ownership of a stack Node");
                check(!context.bind(2, state.root) && !context.resolve(2), "cache map bounds checked");
                check(context.bind(0, state.root) && context.bind(0, state.root), "one retained identity per row");
                check(!context.bind(0, state.script), "mapped native identity cannot be replaced");
                return true;
            }
            check(context.resolve(0) == state.root && !context.resolve(1), "dependency sees actual root instance");
            const auto skew = cc::NodeCloneContext::SKEW_TYPE | cc::NodeCloneContext::SKEW_X | cc::NodeCloneContext::SKEW_Y;
            if (state.eligible) check(!state.root->isActive() && state.root->isStatic() && state.root->getLayer() == 7 && (state.root->clonePatch() & skew) == skew, "native fields written before dependent user constructor");
            if (!context.bind(1, state.script)) return false;
            if (state.throws) throw std::runtime_error("original mapped constructor");
            return true;
        },
        [](void *, uint32_t, uint32_t) { return true; },
        [](void *data, uint32_t, uint32_t field, uint32_t) {
            auto &state = *static_cast<State *>(data);
            ++state.assignments;
            if (field == 6) check(state.context->resolve(1) == state.script, "reference resolves to actual ScriptComponent without a second instance");
            return true;
        },
        [](void *data, uint32_t index, uint32_t, Native, const Prefab::CacheContext &context) {
            auto &state = *static_cast<State *>(data);
            check(context.resolve(index) == state.root, "native writer uses registered identity");
            return state.eligible;
        }};
    auto *cache = Prefab::createCache(nullptr, nullptr, program);
    for (int i = 0; i < 50; ++i) {
        state.constructors = state.assignments = 0;
        check(Prefab::executeCache(cache, adapter) && state.constructors == 2 && state.assignments == 1, "six native scalar writes bypass adapter assignment");
        check(root->getRefCount() == 1 && script->getRefCount() == 1, "native execution map releases temporary references");
    }
    state.eligible = false;
    state.assignments = 0;
    check(Prefab::executeCache(cache, adapter) && state.assignments == 7, "projection overrides retain adapter assignments");
    state.eligible = true;
    state.throws = true;
    try {
        Prefab::executeCache(cache, adapter);
        check(false, "missing mapped constructor exception");
    } catch (const std::runtime_error &error) {
        check(ccstd::string(error.what()) == "original mapped constructor", "mapped execution preserves original exception");
    }
    check(root->getRefCount() == 1 && script->getRefCount() == 1, "exception releases every mapped identity");
    Prefab::releaseCache(cache);
    root->destroyImmediate();
    root->release();
    script->destroyImmediate();
    script->release();
    check(destroyed == 1, "only original native root retired");
}
void cachedTransformMembers() {
    using Prefab = cc::Prefab;
    using Native = Prefab::CacheNativeField;
    auto *root = new cc::Node();
    root->addRef();
    Prefab::CacheProgram program(1);
    Prefab::CacheField field;
    for (uint32_t i = 0; i < 10; ++i) {
        field.references.push_back(Prefab::NO_CACHE_REFERENCE);
        field.members.push_back({static_cast<Native>(static_cast<uint32_t>(Native::NODE_POSITION_X) + i), i + 0.125});
    }
    program[0].fields.push_back(field);
    struct State {
        cc::Node *root;
        int prepares{0};
        int assignments{0};
        int writes{0};
        bool eligible{true};
        bool failed{false};
    } state{root};
    const Prefab::CacheAdapter adapter{
        &state,
        [](void *data, uint32_t index, Prefab::CacheContext &context) { return context.bind(index, static_cast<State *>(data)->root); },
        [](void *data, uint32_t, uint32_t) { ++static_cast<State*>(data)->prepares; return true; },
        [](void *data, uint32_t, uint32_t, uint32_t member) {auto& state=*static_cast<State*>(data);++state.assignments; if(state.failed && member==3)throw std::runtime_error("original transform setter");return true; },
        [](void *data, uint32_t, uint32_t, Native, const Prefab::CacheContext &) { return static_cast<State *>(data)->eligible; },
        [](void *data) {++static_cast<State*>(data)->writes;return true; }};
    auto *cache = Prefab::createCache(nullptr, nullptr, program);
    for (int cycle = 0; cycle < 50; ++cycle) {
        state.prepares = state.assignments = state.writes = 0;
        check(Prefab::executeCache(cache, adapter) && state.prepares == 1 && state.assignments == 0 && state.writes == 10, "prepared transform receiver uses ten ordered native member writes");
        for (uint32_t i = 0; i < 10; ++i) check(root->peekScriptTransformState()->values[i] == i + 0.125, "double transform mirror is exact");
        check(root->getPosition().approxEquals(cc::Vec3::ZERO) && root->getScale().approxEquals(cc::Vec3::ONE) && root->getRefCount() == 1, "mirror writes retain existing commit point and balance references");
    }
    state.eligible = false;
    state.assignments = 0;
    check(Prefab::executeCache(cache, adapter) && state.assignments == 10, "member overrides fall back in original order");
    state.failed = true;
    state.assignments = 0;
    try {
        Prefab::executeCache(cache, adapter);
        check(false, "missing transform setter exception");
    } catch (const std::runtime_error &error) {
        check(ccstd::string(error.what()) == "original transform setter" && state.assignments == 4 && root->getRefCount() == 1, "original member exception stops subsequent writes and releases identity");
    }
    Prefab::releaseCache(cache);
    root->destroyImmediate();
    root->release();
}
void cachedComponentFields() {
    using Prefab = cc::Prefab;
    using Native = Prefab::CacheNativeField;
    using Flags = cc::CCObject::Flags;
    struct NativeState final : cc::Component {
        int changes{0};
        bool *failure{nullptr};
        void setEnabled(bool value) override {
            ++changes;
            Component::setEnabled(value);
            if (failure) *failure = true;
        }
    };
    const auto *previousDeferred = cc::deferred::runtime();
    auto *previousActivator = cc::NodeActivator::getRuntime();
    cc::ComponentScheduler scheduler;
    cc::NodeActivator activator({});
    const cc::deferred::Callbacks callbacks{};
    activator.setFrameScheduler(&scheduler);
    cc::NodeActivator::setRuntime(&activator);
    cc::deferred::install(&callbacks);
    const auto owned = Flags::IS_PRELOAD_STARTED | Flags::IS_ON_LOAD_STARTED | Flags::IS_ON_LOAD_CALLED | Flags::IS_ON_ENABLE_CALLED | Flags::IS_START_CALLED | Flags::DESTROYED | Flags::TO_DESTROY | Flags::DESTROYING;
    auto *native = cc::Component::create<NativeState>();
    auto *script = cc::Component::create<cc::ScriptComponent>("CachedComponentFieldUser", 0, 0);
    const auto none = Prefab::NO_CACHE_REFERENCE;
    Prefab::CacheProgram program(2);
    program[0].fields = {{{none}, Native::COMPONENT_ENABLED, 0}, {{none}, Native::COMPONENT_FLAGS, static_cast<double>(Flags::DONT_SAVE)}, {{1}}};
    program[1].fields = {{{none}, Native::COMPONENT_ENABLED, 0}, {{none}, Native::COMPONENT_FLAGS, static_cast<double>(Flags::DONT_SAVE)}};
    struct State {
        NativeState *native;
        cc::ScriptComponent *script;
        int assignments{0};
        bool eligible{true};
        bool failed{false};
    } state{native, script};
    const Prefab::CacheAdapter adapter{
        &state,
        [](void *data, uint32_t index, Prefab::CacheContext &context) {
            const auto &state = *static_cast<State *>(data);
            if (index == 1) check(context.resolve(0) == state.native && !state.native->isEnabled(), "child constructor observes native parent's configured state");
            return context.bind(index, index ? static_cast<cc::CCObject *>(state.script) : state.native);
        },
        [](void *, uint32_t, uint32_t) { return true; },
        [](void *data, uint32_t, uint32_t, uint32_t) { ++static_cast<State *>(data)->assignments; return true; },
        [](void *data, uint32_t, uint32_t, Native, const Prefab::CacheContext &) { return static_cast<State *>(data)->eligible; },
        [](void *data) { return !static_cast<State *>(data)->failed; }};
    auto *cache = Prefab::createCache(nullptr, nullptr, program);
    for (int i = 0; i < 50; ++i) {
        native->setEnabled(true);
        script->setEnabled(true);
        native->changes = state.assignments = 0;
        native->_objFlags = script->_objFlags = owned | Flags::EDITOR_ONLY;
        check(Prefab::executeCache(cache, adapter) && native->changes == 1 && state.assignments == 1, "native virtual setter is invoked exactly once");
        check(!native->isEnabled() && !script->isEnabled() && native->_objFlags == (owned | Flags::DONT_SAVE) && script->_objFlags == (owned | Flags::DONT_SAVE), "native and script components preserve every runtime-owned flag");
        check(native->getRefCount() == 1 && script->getRefCount() == 1, "component field execution balances native identities");
    }
    state.eligible = false;
    state.assignments = 0;
    check(Prefab::executeCache(cache, adapter) && state.assignments == 5, "custom projection keeps every component assignment");
    state.eligible = true;
    state.assignments = 0;
    native->_objFlags = owned | Flags::EDITOR_ONLY;
    native->failure = &state.failed;
    check(!Prefab::executeCache(cache, adapter) && state.assignments == 0 && native->_objFlags == (owned | Flags::EDITOR_ONLY), "native callback failure stops flags and dependent construction");
    check(native->getRefCount() == 1 && script->getRefCount() == 1, "native callback failure releases mapped identities");
    native->failure = nullptr;
    state.failed = false;
    activator.setFrameScheduler(nullptr);
    native->_objFlags = Flags::IS_START_CALLED | Flags::IS_ON_LOAD_CALLED;
    native->setObjectFlags(0);
    check(native->_objFlags == Flags::IS_ON_LOAD_CALLED, "start ownership follows installed frame scheduler");
    cc::deferred::install(nullptr);
    native->_objFlags = Flags::DESTROYED | Flags::TO_DESTROY | Flags::IS_ON_LOAD_CALLED;
    native->setObjectFlags(0);
    check(native->_objFlags == Flags::IS_ON_LOAD_CALLED, "destruction ownership follows installed deferred runtime");
    Prefab::releaseCache(cache);
    cc::deferred::install(previousDeferred);
    cc::NodeActivator::setRuntime(previousActivator);
    native->_objFlags = script->_objFlags = Flags::ZERO;
    native->destroyImmediate();
    script->destroyImmediate();
    native->release();
    script->release();
}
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
void defaultPatches() {
    cc::Prefab prefab;
    auto *root = new cc::Node();
    root->addRef();
    root->setName("");
    prefab.setData(root);
    prefab.setOptimizationPolicy(cc::Prefab::OptimizationPolicy::MULTI_INSTANCE);
    bool constructorActive = false;
    cc::NodeCloneContext::Adapter adapter;
    adapter.data = &constructorActive;
    adapter.createNode = [](void *data, const cc::Node *, cc::NodeCloneContext &, bool &handled) {
        handled = true;
        auto *node = new cc::Node("constructor");
        node->addRef();
        node->setActive(*static_cast<bool *>(data));
        node->setPosition(13, 17, 19);
        node->setScale(2, 3, 4);
        node->setRotation(0.1F, 0.2F, 0.3F, 0.9F);
        node->setLayer(1U << 24);
        node->setMobility(cc::MobilityMode::Movable);
        node->_objFlags |= cc::CCObject::Flags::DONT_SAVE;
        node->addChild(new cc::Node("constructor child"));
        auto *component = node->addComponent<cc::UITransform>();
        component->setName("constructor component");
        component->setEnabled(false);
        return node;
    };
    root->setPosition(0.0000005F, 0, 0);
    check(prefab.compileCreateFunction(), "compile near-default transform");
    {
        cc::NodeCloneContext context(adapter);
        auto *clone = prefab.instantiate(context);
        check(clone && !context.appliesPatches(), "cache patch scope restored on success");
        check(clone->getName() == "constructor" && !clone->isActive() && clone->getLayer() == (1U << 24) && clone->getMobility() == cc::MobilityMode::Movable, "default scalar fields preserve constructor state");
        check(clone->getPosition().approxEquals({13, 17, 19}) && clone->getScale().approxEquals({2, 3, 4}) && clone->getRotation().w == 0.9F, "approximately default tuples omit all components");
        check(!!(clone->_objFlags & cc::CCObject::Flags::DONT_SAVE) && clone->getChildren().size() == 1 && clone->getChildren()[0]->getName() == "constructor child", "default flags and empty child array are omitted");
        check(clone->getComponents().size() == 1 && clone->getComponent<cc::UITransform>()->getName() == "constructor component", "empty component array preserves constructor component");
        clone->destroyImmediate();
        clone->release();
    }
    {
        cc::NodeCloneContext context(adapter);
        auto *clone = context.clone(root);
        check(clone && clone->getName().empty() && clone->isActive() && clone->getPosition().x == root->getPosition().x, "ordinary clone still copies every source scalar");
        check(clone->getChildren().empty() && clone->getComponents().empty() && !(clone->_objFlags & cc::CCObject::Flags::DONT_SAVE), "ordinary clone still replaces constructor topology and flags");
        clone->destroyImmediate();
        clone->release();
    }
    constructorActive = true;
    root->setName("stored");
    root->setActive(false);
    root->setLayer(7);
    root->setMobility(cc::MobilityMode::Stationary);
    root->setPosition(5, 0.0000005F, 0);
    root->setScale(7, 1, 1);
    root->setRotation(2, 0, 0, 1);
    root->_objFlags = cc::CCObject::Flags::IS_START_CALLED;
    root->addChild(new cc::Node("stored child"));
    root->addComponent<cc::UITransform>()->setName("stored component");
    check(prefab.compileCreateFunction(), "compile non-default field patches");
    {
        cc::NodeCloneContext context(adapter);
        auto *clone = prefab.instantiate(context);
        check(clone && clone->getName() == "stored" && !clone->isActive() && clone->getLayer() == 7 && clone->getMobility() == cc::MobilityMode::Stationary, "non-default scalars overwrite constructor state");
        check(clone->getPosition().x == 5 && clone->getPosition().y == root->getPosition().y && clone->getPosition().z == 19 && clone->getScale().approxEquals({7, 3, 4}), "non-default tuples patch only differing components");
        check(clone->getRotation().x == 2 && clone->getRotation().y == 0.2F && clone->getRotation().z == 0.3F && clone->getRotation().w == 0.9F, "quaternion component patch preserves constructor defaults");
        check(!(clone->_objFlags & cc::CCObject::Flags::PERSISTENT_MASK), "transient source flags still capture a zero persistent assignment");
        check(clone->getChildren().size() == 1 && clone->getChildren()[0]->getName() == "stored child" && clone->getComponents().size() == 1 && clone->getComponent<cc::UITransform>()->getName() == "stored component", "nonempty serialized arrays replace constructor topology");
        clone->destroyImmediate();
        clone->release();
    }
    prefab.destruct();
    root->destroyImmediate();
    root->release();
}
void redirectedDefaults() {
    cc::Prefab prefab;
    auto *source = new cc::Node("stored name");
    source->addRef();
    prefab.setData(source);
    check(prefab.compileCreateFunction(), "compile redirect defaults");
    auto *cache = prefab.retainCache();
    int destroyed = 0;
    auto *root = new CountedNode(destroyed);
    root->addRef();
    auto *parent = new cc::Node("parent");
    parent->addRef();
    parent->addChild(root);
    root->setActive(false);
    root->setPosition(8, 9, 10);
    auto *child = new cc::Node("kept child");
    root->addChild(child);
    auto *component = root->addComponent<cc::UIOpacity>();
    component->setOpacity(71);
    const auto references = root->getRefCount();
    for (int i = 0; i < 50; ++i) {
        cc::NodeCloneContext context;
        auto *result = cc::Prefab::instantiateCache(cache, context, root);
        check(result == root && context.resolve(source) == source && !context.appliesPatches(), "redirect reuses actual identity and restores patch scope");
        check(root->getParent() == parent && !root->isActive() && root->getPosition().approxEquals({8, 9, 10}), "redirect preserves parent and omitted configuration");
        check(root->getName() == "stored name" && root->getChildren()[0].get() == child && root->getComponent<cc::UIOpacity>() == component && component->getOpacity() == 71, "redirect preserves omitted arrays and writes nondefault name");
        result->release();
    }
    check(root->getRefCount() == references && destroyed == 0, "redirect return/reference claims balanced");
    root->setActiveInHierarchy(true);
    {
        cc::NodeCloneContext context;
        check(!cc::Prefab::instantiateCache(cache, context, root) && context.getError() == cc::NodeCloneContext::Error::ACTIVE_REDIRECT_ROOT, "active redirect explicitly rejected before mutation");
    }
    root->setActiveInHierarchy(false);
    {
        cc::Node stackRoot;
        cc::NodeCloneContext context;
        check(!cc::Prefab::instantiateCache(cache, context, &stackRoot) && context.getError() == cc::NodeCloneContext::Error::INVALID_REDIRECT_ROOT, "unowned stack redirect rejected without acquiring a deletion claim");
    }
    root->destroyImmediate();
    {
        cc::NodeCloneContext context;
        check(!cc::Prefab::instantiateCache(cache, context, root) && context.getError() == cc::NodeCloneContext::Error::INVALID_REDIRECT_ROOT, "destroyed redirect is never revived");
    }
    root->release();
    check(destroyed == 1, "caller remains responsible for reused root retirement");
    parent->destroyImmediate();
    parent->release();
    cc::Prefab::releaseCache(cache);
    prefab.destruct();
    source->destroyImmediate();
    source->release();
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
        bool copyThrows{false};
        int nodeConstructors{0};
    } state;
    cc::NodeCloneContext::Adapter adapter;
    adapter.data = &state;
    adapter.create = [](void *data, const cc::ScriptComponent *source, cc::NodeCloneContext &context) {
        auto &state = *static_cast<State *>(data);
        check(context.getSnapshotMetadata() != nullptr, "cache metadata available during constructor");
        if (state.throws) throw std::runtime_error("original cached constructor error");
        state.constructed.push_back(source->getScriptClassId());
        if (state.retire) state.retire->destruct();
        auto *result = cc::Component::create<cc::ScriptComponent>(source->getScriptClassId(), 0, 0);
        result->setName("constructor component");
        result->setEnabled(false);
        result->_objFlags |= cc::CCObject::Flags::DONT_SAVE;
        return result;
    };
    adapter.copy = [](void *data, const cc::ScriptComponent *source, cc::ScriptComponent *target, cc::NodeCloneContext &context) {
        const auto &snapshot = *static_cast<ScriptSnapshot *>(context.getSnapshotMetadata());
        const auto field = snapshot.fields.at(source);
        check(context.resolve(field.owner) == target->getNode(), "captured script reference remaps to actual native owner");
        auto &state = *static_cast<State *>(data);
        state.copied.push_back(field.value);
        if (state.copyThrows) throw std::runtime_error("original cached field error");
        return true;
    };
    for (int i = 0; i < 50; ++i) {
        cc::NodeCloneContext context(adapter);
        auto *clone = prefab.instantiate(context);
        check(clone && context.getSnapshotMetadata() == nullptr, "cached script graph completes and clears callback metadata");
        auto *script = clone->getComponent<cc::ScriptComponent>();
        check(script && !script->isEnabled() && script->getName() == "constructor component" && !!(script->_objFlags & cc::CCObject::Flags::DONT_SAVE), "default ScriptComponent base fields preserve actual constructor state");
        check(state.constructed == std::vector<ccstd::string>{"Child", "Parent"} && state.copied == std::vector<int>{17, 23}, "actual constructors run once in child-first order with captured fields");
        clone->destroyImmediate();
        clone->release();
        state.constructed.clear();
        state.copied.clear();
    }
    {
        int destroyed = 0;
        auto *root = new CountedNode(destroyed);
        root->addRef();
        root->setName("unchanged");
        auto *parent = new cc::Node("parent");
        parent->addRef();
        parent->addChild(root);
        auto *oldChild = new cc::Node("old child");
        oldChild->addRef();
        root->addChild(oldChild);
        auto *oldComponent = root->addComponent<cc::UIOpacity>();
        oldComponent->addRef();
        const auto references = root->getRefCount();
        auto *cache = prefab.retainCache();
        auto redirectedAdapter = adapter;
        redirectedAdapter.createNode = [](void *data, const cc::Node *, cc::NodeCloneContext &, bool &handled) -> cc::Node * {
            ++static_cast<State *>(data)->nodeConstructors;
            handled = false;
            return nullptr;
        };
        state.throws = true;
        {
            cc::NodeCloneContext context(redirectedAdapter);
            try {
                cc::Prefab::instantiateCache(cache, context, root);
                check(false, "missing redirect constructor error");
            } catch (const std::runtime_error &error) {
                check(ccstd::string(error.what()) == "original cached constructor error" && !context.getSnapshotMetadata() && !context.appliesPatches(), "redirect constructor exception preserved");
            }
        }
        check(destroyed == 0 && root->getRefCount() == references && oldChild->getParent() == root && oldComponent->getNode() == root, "first child constructor failure leaves caller root topology untouched");
        state.throws = false;
        state.copyThrows = true;
        {
            cc::NodeCloneContext context(redirectedAdapter);
            try {
                cc::Prefab::instantiateCache(cache, context, root);
                check(false, "missing redirect field error");
            } catch (const std::runtime_error &error) {
                check(ccstd::string(error.what()) == "original cached field error", "redirect field exception preserved");
            }
        }
        check(destroyed == 0 && cc::isObjectValid(root) && root->getParent() == parent && root->getChildren().empty() && root->getComponents().empty(), "failed field copy removes new graph but never destroys reused root");
        check(!oldChild->getParent() && !oldComponent->getNode() && cc::isObjectValid(oldChild) && cc::isObjectValid(oldComponent), "replacement does not logically destroy independently retained old topology");
        state.copyThrows = false;
        state.constructed.clear();
        state.copied.clear();
        state.nodeConstructors = 0;
        {
            cc::NodeCloneContext context(redirectedAdapter);
            auto *result = cc::Prefab::instantiateCache(cache, context, root);
            check(result == root && state.nodeConstructors == 1 && state.constructed == std::vector<ccstd::string>{"Child", "Parent"}, "redirect skips root constructor while creating each new child/component once");
            check(state.copied == std::vector<int>{17, 23} && root->getParent() == parent, "redirected script references use actual caller root");
            result->release();
        }
        state.constructed.clear();
        state.copied.clear();
        cc::Prefab::releaseCache(cache);
        root->destroyImmediate();
        root->release();
        check(destroyed == 1, "reused script root destroyed only by caller");
        oldChild->destroyImmediate();
        oldChild->release();
        oldComponent->destroyImmediate();
        oldComponent->release();
        parent->destroyImmediate();
        parent->release();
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
            check(ccstd::string(error.what()) == "original cached constructor error" && !context.getSnapshotMetadata() && !context.appliesPatches(), "constructor exception and metadata scope preserved");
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
    defaultPatches();
    redirectedDefaults();
    scriptsAndReentrancy();
    scriptCache();
    cachedInstructionOrder();
    cachedNativeFields();
    cachedTransformMembers();
    cachedComponentFields();
    cacheOwnersAndBackend();
    automaticRuntime();
    preparedGraphs();
    sharedObjectRegistry();
    sharedGraphKernel();
    topologyProjection();
    componentTopologyTransaction();
    precollectedConstructionOrder();
    sourceDiscovery();
    check(!se::ScriptEngine::getInstance()->isValid(), "no script VM created");
    std::puts("PREFAB_CORE_VERIFIED cycles=50 vm=false cachePolicies=3 cacheCycles=150 scriptCacheCycles=50 defaultPatches=2 redirectCycles=50 orderedCycles=50 nativeFieldCycles=50 componentFieldCycles=50 cacheBackendCycles=50 transformMemberCycles=50 automaticRuntimeCycles=50 preparedGraphCycles=50 sharedRegistryCycles=50 sharedKernelCycles=50 topologyCycles=50 componentTopologyCycles=50 sourceDiscoveryCycles=50 precollectedCycles=50 discoveryDepth=20000 batchDepth=20000");
}
