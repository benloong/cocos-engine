/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include "2d/assets/SpriteAtlas.h"
#include "2d/assets/SpriteFrame.h"
#include "2d/components/Graphics.h"
#include "2d/components/Label.h"
#include "2d/components/Mask.h"
#include "2d/components/RichText.h"
#include "2d/components/Sprite.h"
#include "2d/framework/Button.h"
#include "2d/framework/CameraComponent.h"
#include "2d/framework/Canvas.h"
#include "2d/framework/RenderRoot2D.h"
#include "2d/framework/Toggle.h"
#include "2d/framework/ToggleContainer.h"
#include "2d/framework/UIOpacity.h"
#include "2d/framework/UITransform.h"
#include "2d/framework/Widget.h"
#include "bindings/jswrapper/SeApi.h"
#include "core/Root.h"
#include "core/assets/Material.h"
#include "core/assets/Texture2D.h"
#include "core/builtin/BuiltinResMgr.h"
#include "core/component/NodeActivator.h"
#include "core/component/ScriptComponent.h"
#include "core/scene-graph/NodeCloneContext.h"
#include "core/scene-graph/NodeCloneProgram.h"
#include "core/scene-graph/NodeCloneTopology.h"
#include "platform/FileUtils.h"
#include "renderer/GFXDeviceManager.h"

int cocos_main(int, const char **) { return 0; }
namespace {
void check(bool value, const char *message) {
    if (!value) {
        std::fprintf(stderr, "NODE_CLONE_CORE_FAILED %s\n", message);
        std::abort();
    }
}
struct ClickListener final : cc::RuntimeEventTarget::Listener {
    explicit ClickListener(int &calls) : calls(calls) {}
    bool invoke(const cc::RuntimeEventTarget::Event &) override {
        ++calls;
        return true;
    }
    int &calls;
};
void graph(cc::SpriteFrame *frame, cc::Material *material, cc::SpriteAtlas *atlas) {
    auto *source = new cc::Node("clone root");
    source->addRef();
    source->setPosition(13, 17, 19);
    source->setRotationFromEuler(0, 0, 35);
    source->setScale(2, 3, 1);
    source->setLayer(1U << 25);
    source->setHideFlags(cc::CCObject::Flags::LOCKED_IN_EDITOR);
    auto *child = new cc::Node("child");
    source->addChild(child);
    child->setActive(false);
    auto *layout = source->addComponent<cc::UITransform>();
    layout->setContentSize(160, 90);
    layout->setAnchorPoint(0.2F, 0.8F);
    auto *opacity = source->addComponent<cc::UIOpacity>();
    opacity->setOpacity(117);
    auto *sprite = child->addComponent<cc::Sprite>();
    sprite->setFrame(frame);
    sprite->setAtlas(atlas);
    sprite->setSizeMode(0);
    sprite->setSharedMaterial(material, 0);
    sprite->setFillRange(0.7F);
    sprite->setColor(cc::Color(3, 5, 7, 111));
    auto *label = child->addComponent<cc::Label>();
    label->setString("native copy");
    label->setFontSize(19);
    label->setSpacingX(3);
    auto *graphics = source->addComponent<cc::Graphics>();
    graphics->setLineWidth(7);
    graphics->rect(0, 0, 3, 4);
    graphics->fill();
    auto *mask = source->addComponent<cc::Mask>();
    mask->setGraphics(graphics);
    mask->setRadius(12);
    auto *rich = child->addComponent<cc::RichText>();
    rich->setString("<b>copy</b>");
    rich->setFontSize(23);
    auto *widget = child->addComponent<cc::Widget>();
    widget->setStoredTarget(source);
    widget->setAlignFlags(cc::Widget::LEFT);
    widget->setLeft(8);
    auto *button = source->addComponent<cc::Button>();
    button->setTarget(child);
    button->setZoomScale(1.6);
    auto *toggle = child->addComponent<cc::Toggle>();
    toggle->setCheckMark(sprite);
    toggle->setIsCheckedWithoutNotify(false);
    auto *group = source->addComponent<cc::ToggleContainer>();
    group->setAllowSwitchOff(true);
    auto *camera = child->addComponent<cc::CameraComponent>();
    camera->setFov(61);
    auto *canvas = source->addComponent<cc::Canvas>();
    canvas->setCameraComponent(camera);
    canvas->setAlignCanvasWithScreen(false);
    canvas->setViewListening(true);
    auto *renderer = source->addComponent<cc::UIRenderer>();
    renderer->setPriority(27);
    int callbacks = 0;
    button->getClickHandlers().on("click", new ClickListener(callbacks));
    const auto frameRefs = frame->getRefCount(), materialRefs = material->getRefCount();
    {
        cc::NodeCloneContext context;
        auto *clone = context.clone(source);
        check(clone && context.getError() == cc::NodeCloneContext::Error::NONE, "native graph copy");
        check(clone != source && clone->_id != source->_id && clone->getName() == source->getName(), "fresh node identity and copied name");
        check(!clone->getParent() && clone->isActive() && !clone->isActiveInHierarchy(), "clone remains detached and inactive in hierarchy");
        check(clone->getPosition().approxEquals(source->getPosition()) && clone->getScale().approxEquals(source->getScale()) && clone->getLayer() == source->getLayer(), "native transform and layer");
        check(clone->getComponents().size() == source->getComponents().size() && clone->getChildren().size() == 1, "component and child order");
        for (size_t i = 0; i < source->getComponents().size(); ++i) {
            cc::Component *from = source->getComponents()[i], *to = clone->getComponents()[i];
            check(from->getTypeId() == to->getTypeId() && context.resolve(from) == to && from->getComponentId() != to->getComponentId() && to->getNode() == clone, "ordered built-in types with independent component identity");
            check(!(to->_objFlags & cc::CCObject::Flags::IS_ON_LOAD_CALLED), "no lifecycle invoked by copy");
        }
        auto *copiedChild = clone->getChildren()[0].get();
        check(copiedChild != child && !copiedChild->isActive() && copiedChild->getParent() == clone, "child topology and local active state");
        check(clone->getComponent<cc::UITransform>()->getContentSize().equals(layout->getContentSize()), "layout data");
        check(clone->getComponent<cc::UIOpacity>()->getOpacity() == 117 && clone->_getLocalOpacity() == 1.F, "opacity configuration without activation effects");
        auto *copiedSprite = copiedChild->getComponent<cc::Sprite>();
        check(copiedSprite->getFrame() == frame && copiedSprite->getAtlas() == atlas && copiedSprite->getSharedMaterial() == material && copiedSprite->getFillRange() == 0.7F, "assets shared with retained references and sprite state copied");
        check(frame->getRefCount() > frameRefs && material->getRefCount() > materialRefs, "clone retains assets");
        check(copiedChild->getComponent<cc::Label>()->getString() == "native copy" && copiedChild->getComponent<cc::Label>()->getSpacingX() == 3, "label configuration");
        check(copiedChild->getComponent<cc::Widget>()->getTarget() == clone && clone->getComponent<cc::Button>()->getTarget() == copiedChild, "cross-node references remap");
        check(copiedChild->getComponent<cc::Toggle>()->getCheckMark() == copiedSprite && !copiedChild->getComponent<cc::Toggle>()->getIsChecked(), "cross-component reference and toggle state");
        check(clone->getComponent<cc::Canvas>()->getCameraComponent() == copiedChild->getComponent<cc::CameraComponent>() && !copiedChild->getComponent<cc::CameraComponent>()->getCamera(), "Canvas camera reference remaps without creating a render camera");
        check(!clone->getComponent<cc::Canvas>()->isViewListening() && canvas->isViewListening(), "Canvas runtime listener state is fresh while source state is unchanged");
        check(clone->getComponent<cc::Graphics>()->getLineWidth() == 7 && clone->getComponent<cc::Graphics>()->getGeometry().getVertices().empty(), "Graphics configuration copied without transient commands");
        clone->getComponent<cc::Button>()->getClickHandlers().emit("click", {});
        check(!callbacks, "runtime listeners are not copied");
        copiedChild->getComponent<cc::Label>()->setString("independent");
        check(label->getString() == "native copy", "clone mutation does not alter source");
        clone->destroyImmediate();
        clone->release();
    }
    check(frame->getRefCount() == frameRefs && material->getRefCount() == materialRefs, "retirement releases clone asset ownership");
    auto *viaNode = cc::Node::instantiate(source);
    check(viaNode && viaNode->getName() == source->getName(), "production Node entry uses the native graph core");
    viaNode->destroyImmediate();
    viaNode->release();
    source->destroyImmediate();
    source->release();
}
struct CloneableNode : cc::Node {
    inline static CloneClass CLASS{};
    CloneableNode() : ExactObjectClass(CLASS) {}
    cc::Node *createCloneInstance() const override {
        auto *result = new CloneableNode();
        result->addRef();
        return result;
    }
};

struct WrongCloneComponent final : cc::Component {
    CC_DECLARE_COMPONENT_CLASS(WrongCloneComponent)
    cc::Component *createCloneInstance() const override { return cc::Component::create<cc::Button>(); }
};
CC_DEFINE_COMPONENT_CLASS(WrongCloneComponent, cc::Component);

void exactCloneClasses() {
    using Error = cc::NodeCloneContext::Error;
    CloneableNode source;
    const cc::Node *erased = &source;
    cc::NodeCloneContext valid;
    auto *copy = valid.clone(erased);
    check(copy && copy != erased, "registered non-final native node clones through a base pointer");
    copy->destroyImmediate();
    copy->release();

    struct Unregistered final : CloneableNode {};
    Unregistered unknown;
    cc::NodeCloneContext missing;
    erased = &unknown;
    check(!missing.clone(erased) && missing.getError() == Error::UNSUPPORTED_NODE, "a derived node cannot inherit its parent's exact clone identity");

    cc::NodeCloneContext::Adapter adapter;
    adapter.createNode = [](void *, const cc::Node *, cc::NodeCloneContext &, bool &handled) -> cc::Node * {
        handled = true;
        auto *result = new cc::Node();
        result->addRef();
        return result;
    };
    cc::NodeCloneContext wrong(adapter);
    check(!wrong.clone(&source) && wrong.getError() == Error::UNSUPPORTED_NODE, "reject wrong adapter result before copying node state");

    cc::Node host;
    auto *component = host.addComponent<WrongCloneComponent>();
    const auto refs = component->getRefCount();
    {
        cc::NodeCloneContext wrongComponent;
        check(!wrongComponent.clone(&host) && wrongComponent.getError() == Error::UNSUPPORTED_COMPONENT, "reject wrong component factory result before copying state");
    }
    check(component->getNode() == &host && component->getRefCount() == refs, "failed construction preserves source ownership");

    struct UnregisteredButton final : cc::Button {};
    cc::Node buttonHost;
    buttonHost.addComponent<UnregisteredButton>();
    cc::NodeCloneContext buttonGraph;
    check(!buttonGraph.clone(&buttonHost) && buttonGraph.getError() == Error::UNSUPPORTED_COMPONENT, "a Button subclass cannot silently clone as Button");
}

void scriptsAndFailure() {
    cc::Node source("user component");
    auto *script = source.addScriptComponent("Player", cc::Component::UPDATE, -3);
    {
        cc::NodeCloneContext context;
        check(!context.clone(&source) && context.getError() == cc::NodeCloneContext::Error::SCRIPT_ADAPTER_REQUIRED, "missing user adapter fails without slicing script data");
    }
    int calls = 0;
    {
        cc::NodeCloneContext context({&calls, [](void *data, const cc::ScriptComponent *from, cc::ScriptComponent *to, cc::NodeCloneContext &context) {
                                          ++*static_cast<int *>(data);
                                          return from != to && to->getNode() == context.resolve(from->getNode()) && to->getScriptClassId() == from->getScriptClassId() && to->getExecutionOrder() == -3;
                                      }});
        auto *clone = context.clone(&source);
        check(clone && calls == 1 && clone->getScriptComponent("Player") != script, "only the explicit user-data adapter runs");
        clone->destroyImmediate();
        clone->release();
    }
    struct Unsupported final : cc::Component {};
    cc::Node unsupported("unsupported native extension");
    unsupported.addComponent<Unsupported>();
    const auto refs = unsupported.getRefCount();
    {
        cc::NodeCloneContext context;
        check(!context.clone(&unsupported) && context.getError() == cc::NodeCloneContext::Error::UNSUPPORTED_COMPONENT, "unknown native subclasses are never sliced");
    }
    check(unsupported.getRefCount() == refs, "failed copy balances retained source references");
    struct UnsupportedNode final : cc::Node {};
    UnsupportedNode unsupportedNode;
    {
        cc::NodeCloneContext context;
        check(!context.clone(&unsupportedNode) && context.getError() == cc::NodeCloneContext::Error::UNSUPPORTED_NODE, "unknown native Node subclasses are not sliced");
    }
    {
        cc::NodeCloneContext context({nullptr, [](void *, const cc::ScriptComponent *, cc::ScriptComponent *to, cc::NodeCloneContext &) {
                                          to->destroyImmediate();
                                          return true;
                                      }});
        check(!context.clone(&source) && context.getError() == cc::NodeCloneContext::Error::COPY_FAILED, "user retirement cannot publish a partial graph");
    }
    const auto scriptRefs = script->getRefCount();
    bool attempted = false;
    {
        cc::NodeCloneContext context({&attempted, [](void *data, const cc::ScriptComponent *, cc::ScriptComponent *, cc::NodeCloneContext &) {
                                          *static_cast<bool *>(data) = true;
                                          return false;
                                      }});
        check(!context.clone(&source) && attempted && context.getError() == cc::NodeCloneContext::Error::COPY_FAILED, "report user payload failure without publishing a clone");
    }
    check(script->getRefCount() == scriptRefs && source.getComponents().size() == 1 && script->getNode() == &source, "failed payload copy balances source ownership");
}
void ownedRuntimeGraphs() {
    cc::NodeActivator runtime{{[](cc::Component *, bool) { return true; }, [](cc::Node *, bool) { return true; }}};
    cc::NodeActivator::setRuntime(&runtime);
    auto *source = new cc::Node("generated text children");
    source->addRef();
    auto *rich = source->addComponent<cc::RichText>();
    rich->setString("a<b>b</b>");
    runtime.activateNode(source, true);
    check(source->getChildren().size() == 2, "source creates runtime text nodes");
    auto *authored = new cc::Node("RICHTEXT_CHILD");
    authored->setHideFlags(cc::CCObject::Flags::DONT_SAVE);
    source->addChild(authored);
    auto *clone = cc::Node::instantiate(source);
    check(clone && clone->getChildren().size() == 1 && clone->getChildren()[0]->getName() == "RICHTEXT_CHILD", "generated ownership, rather than name or hide flags, selects children to rebuild");
    runtime.activateNode(clone, true);
    check(clone->getChildren().size() == 3 && clone->getChildren()[0].get() != source->getChildren()[0].get(), "activation generates independent text nodes exactly once");
    clone->destroyImmediate();
    clone->release();
    source->destroyImmediate();
    source->release();
    cc::NodeActivator::setRuntime(nullptr);
    auto *maskNode = new cc::Node("owned path helper");
    maskNode->addRef();
    auto *mask = maskNode->addComponent<cc::Mask>();
    auto *path = mask->ensureGraphicsSource();
    path->setLineWidth(9);
    auto *maskClone = cc::Node::instantiate(maskNode);
    check(maskClone && maskClone->getChildren().size() == 1, "private helper topology copied once");
    auto *clonedPath = maskClone->getComponent<cc::Mask>()->ensureGraphicsSource();
    check(clonedPath != path && clonedPath->getNode()->getParent() == maskClone && clonedPath->getLineWidth() == 9, "Mask owns its remapped helper and configuration");
    maskNode->destroyImmediate();
    maskNode->release();
    check(cc::isObjectValid(clonedPath) && clonedPath->getNode()->getParent() == maskClone, "source retirement does not invalidate cloned helpers");
    maskClone->destroyImmediate();
    maskClone->release();
    cc::CCObject::deferredDestroy();
}
void adapterConstruction() {
    cc::Node source("adapter construction");
    auto *script = source.addScriptComponent("SourceClass", cc::Component::LOAD, 2);
    script->setEnabled(false);
    struct State {
        cc::ScriptComponent *created{nullptr};
        unsigned constructions{0};
        unsigned prepared{0};
        unsigned copied{0};
        cc::UITransform *constructorLayout{nullptr};
        cc::Node *constructorChild{nullptr};
    } state;
    cc::NodeCloneContext::Adapter adapter;
    adapter.data = &state;
    adapter.createNode = [](void *data, const cc::Node *, cc::NodeCloneContext &, bool &handled) {
        auto &state = *static_cast<State *>(data);
        handled = true;
        auto *node = new cc::Node("constructor defaults");
        node->addRef();
        state.constructorLayout = node->addComponent<cc::UITransform>();
        state.constructorLayout->addRef();
        state.constructorChild = new cc::Node("constructor child");
        state.constructorChild->addRef();
        node->addChild(state.constructorChild);
        return node;
    };
    adapter.create = [](void *data, const cc::ScriptComponent *, cc::NodeCloneContext &) {
        auto &state = *static_cast<State *>(data);
        ++state.constructions;
        state.created = cc::Component::create<cc::ScriptComponent>("ActualUserConstructor", cc::Component::UPDATE, 7);
        return state.created;
    };
    adapter.prepare = [](void *data, cc::NodeCloneContext &context) {
        return context.visitObjects(data, [](void *data, const cc::CCObject *from, cc::CCObject *to) {
            auto &state = *static_cast<State *>(data);
            ++state.prepared;
            check(from != to, "prepare sees fresh native objects");
            if (auto *script = cc::CCObject::cast<cc::ScriptComponent>(to)) {
                check(script == state.created && script->isEnabled() && !script->getNode(), "prepare runs before native configuration and attachment");
            }
            return true;
        });
    };
    adapter.copy = [](void *data, const cc::ScriptComponent *from, cc::ScriptComponent *to, cc::NodeCloneContext &context) {
        auto &state = *static_cast<State *>(data);
        ++state.copied;
        return to == state.created && !to->isEnabled() && to->getNode() == context.resolve(from->getNode());
    };
    {
        cc::NodeCloneContext context(adapter);
        auto *clone = context.clone(&source);
        check(clone && clone->getComponents().size() == 1 && clone->getComponents()[0] == state.created, "the user-created native identity is mounted exactly once");
        check(state.created->getScriptClassId() == "ActualUserConstructor" && state.created->getExecutionOrder() == 7, "actual user constructor determines class and execution metadata");
        check(state.constructions == 1 && state.prepared == 2 && state.copied == 1, "allocation, preparation and payload phases each run once");
        check(clone->getChildren().empty() && !state.constructorChild->getParent() && !state.constructorLayout->getNode(), "native topology replaces constructor defaults without duplicate ownership");
        clone->destroyImmediate();
        clone->release();
    }
    state.constructorLayout->release();
    state.constructorChild->release();
    const auto refs = script->getRefCount();
    adapter.createNode = nullptr;
    adapter.create = [](void *, const cc::ScriptComponent *, cc::NodeCloneContext &) -> cc::ScriptComponent * { return nullptr; };
    {
        cc::NodeCloneContext context(adapter);
        check(!context.clone(&source) && context.getError() == cc::NodeCloneContext::Error::COPY_FAILED, "failed user construction cannot publish a graph");
    }
    check(script->getRefCount() == refs && script->getNode() == &source, "failed user construction preserves source ownership");
}
void constructorOrderAndRetiredSource() {
    cc::Node source("constructor order");
    {
        cc::Node owner("raw child references");
        auto *child = new cc::Node("borrowed child");
        owner.addChild(child);
        owner._setChildren(&child, 1);
        check(owner.getChildren().size() == 1 && owner.getChildren()[0].get() == child && child->getRefCount() == 1, "replacing children preserves borrowed input lifetime and balanced ownership");
    }
    source.addScriptComponent("Parent");
    for (const auto *name : {"First", "Second"}) {
        auto *child = new cc::Node(name);
        source.addChild(child);
        child->addScriptComponent(name);
    }
    struct Order {
        std::vector<std::string> constructors;
        std::vector<std::string> payloads;
    } order;
    cc::NodeCloneContext::Adapter adapter;
    adapter.data = &order;
    adapter.create = [](void *data, const cc::ScriptComponent *from, cc::NodeCloneContext &) {
        static_cast<Order *>(data)->constructors.push_back(from->getScriptClassId());
        return cc::Component::create<cc::ScriptComponent>(from->getScriptClassId(), 0, 0);
    };
    adapter.copy = [](void *data, const cc::ScriptComponent *from, cc::ScriptComponent *, cc::NodeCloneContext &) {
        static_cast<Order *>(data)->payloads.push_back(from->getScriptClassId());
        return true;
    };
    {
        cc::NodeCloneContext context(adapter);
        auto *clone = context.clone(&source);
        const std::vector<std::string> expected{"First", "Second", "Parent"};
        check(clone && order.constructors == expected && order.payloads == expected, "user constructors and payloads preserve children-before-parent and sibling order");
        clone->destroyImmediate();
        clone->release();
    }
    cc::Node retiring("retired during construction");
    auto *script = retiring.addScriptComponent("Retiring");
    script->addRef();
    adapter.create = [](void *, const cc::ScriptComponent *from, cc::NodeCloneContext &) {
        const_cast<cc::ScriptComponent *>(from)->destroyImmediate();
        return cc::Component::create<cc::ScriptComponent>("Fresh", 0, 0);
    };
    {
        cc::NodeCloneContext context(adapter);
        check(!context.clone(&retiring) && context.getError() == cc::NodeCloneContext::Error::INVALID_SOURCE, "source retirement cannot poison fresh target flags or resource ownership");
    }
    check(!cc::isObjectValid(script) && retiring.getComponents().empty() && script->getRefCount() == 1, "source retirement remains balanced after rollback");
    script->release();
}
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
    for (auto *node : nodes) node->_setChildren(nullptr, 0);
    for (auto *node : nodes) {
        check(node->getRefCount() == 1, "deep discovery claims balance");
        node->destroyImmediate();
        node->release();
    }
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
                    if (index == 1 && state.failure == 2) return false;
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
            check(Topology::replaceComponents(projection) == (failure == 0), "component transaction completion follows projection results");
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
        bool rejectAssignment{false};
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
            return !state.rejectAssignment;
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
    state.rejectAssignment = true;
    state.trace.clear();
    check(!Program::execute(schema, adapter, 2) && state.trace == std::vector<int>(expected.begin(), expected.begin() + 5),
          "first failed assignment stops the shared kernel at the failing member");
    auto invalid = schema;
    invalid.objects = 0;
    state.trace.clear();
    check(!Program::execute(invalid, adapter) && !Program::execute(schema, adapter, 3) && state.trace.empty(), "invalid schema and root never construct");
}
} // namespace
int main() {
    check(!se::ScriptEngine::getInstance()->isValid(), "no VM");
    auto *root = new cc::Root(cc::gfx::DeviceManager::create());
    auto *files = cc::createFileUtils();
    cc::BuiltinResMgr builtins;
    auto *texture = new cc::Texture2D();
    texture->addRef();
    texture->create(4, 4);
    auto *frame = new cc::SpriteFrame();
    frame->addRef();
    frame->resetWithTexture(texture);
    auto *material = new cc::Material();
    material->addRef();
    auto *atlas = new cc::SpriteAtlas();
    atlas->addRef();
    for (unsigned cycle = 0; cycle < 50; ++cycle) {
        exactCloneClasses();
        graph(frame, material, atlas);
        scriptsAndFailure();
        ownedRuntimeGraphs();
        adapterConstruction();
        constructorOrderAndRetiredSource();
    }
    precollectedConstructionOrder();
    sourceDiscovery();
    componentTopologyTransaction();
    sharedGraphKernel();
    check(frame->getRefCount() == 1 && material->getRefCount() == 1 && atlas->getRefCount() == 1, "all graph references released");
    atlas->release();
    material->release();
    frame->release();
    texture->release();
    delete root;
    delete files;
    check(!se::ScriptEngine::getInstance()->isValid(), "VM remains uninitialized");
    std::puts("NODE_CLONE_CORE_VERIFIED cycles=50 vm=false");
}
