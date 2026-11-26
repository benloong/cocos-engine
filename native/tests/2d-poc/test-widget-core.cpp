/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <string>
#include <stdexcept>
#include "2d/framework/Widget.h"
#include "2d/components/Mask.h"
#include "core/Director.h"
#include "core/component/NodeActivator.h"
#include "core/component/ComponentScheduler.h"
#include "core/Scheduler.h"
#include "core/scene-graph/Scene.h"
#include "core/scene-graph/NodeScriptTransformState.h"
#include "core/scene-graph/NodeEventProcessor.h"

int cocos_main(int, const char**) { return 0; }
namespace {
void check(bool condition, const char* message) {
    if (!condition) { std::fprintf(stderr, "WIDGET_CORE_FAILED %s\n", message); std::abort(); }
}
bool near(double a, double b) { return std::abs(a - b) < 0.0002; }
struct Arena {
    cc::ComponentScheduler scheduler;
    cc::NodeActivator runtime{{[](cc::Component*, bool) { return true; }, [](cc::Node*, bool) { return true; }}};
    cc::Scene* scene{new cc::Scene("widget core")};
    Arena() {
        scene->addRef(); runtime.setFrameScheduler(&scheduler); cc::NodeActivator::setRuntime(&runtime);
        cc::Director::getInstance()->setScene(scene);
        manager().setVisibleRect(10, 20, 640, 480);
    }
    ~Arena() {
        runtime.activateNode(scene, false);
        manager().shutdown();
        cc::Director::getInstance()->setScene(nullptr);
        scene->destroyImmediate(); scene->release(); cc::NodeActivator::setRuntime(nullptr);
    }
    static cc::WidgetManager& manager() { return cc::Director::getInstance()->getWidgets(); }
    cc::Node* node(cc::Node* parent, const char* name) {
        auto* value = new cc::Node(name); value->addRef(); parent->addChild(value); value->release(); return value;
    }
    void activate() { scene->load(); check(runtime.activateNode(scene, true), "activate native widget scene"); }
    void refresh() { manager().refresh(scene); }
};
void lifecycle() {
    Arena a;
    auto* parent = a.node(a.scene, "parent"); auto* parentLayout = parent->addComponent<cc::UITransform>();
    parentLayout->setContentSize(300, 200);
    auto* host = a.node(parent, "host"); auto* widget = host->addComponent<cc::Widget>();
    widget->setAlignFlags(cc::Widget::LEFT | cc::Widget::BOTTOM); widget->setLeft(10); widget->setBottom(20);
    a.activate();
    auto* layout = host->getComponent<cc::UITransform>();
    check(layout && widget->getExecutionOrder() == 110 && widget->getTypeId() == 12, "native dependency and stable type ID");
    a.refresh();
    check(near(host->getPosition().x, -90) && near(host->getPosition().y, -30) && !widget->getDirty(), "initial border alignment");
    parentLayout->setWidth(400); check(!widget->getDirty(), "window mode ignores target layout changes");
    Arena::manager().onResized(a.scene); check(widget->getDirty(), "window mode receives explicit resize"); a.refresh();
    check(near(host->getPosition().x, -140), "resize applies latest target size");
    widget->setAlignMode(cc::Widget::ALWAYS); a.refresh();
    // The script event mask stays zero. Native transform observation is independent.
    auto* mirror = host->getScriptTransformState();
    unsigned observedChanges = 0;
    const auto observed = host->on<cc::Node::TransformChanged>([&](cc::Node* node, cc::TransformBit) {
        ++observedChanges;
    });
    host->setPosition(123, 456, 7); check(widget->getDirty(), "native own transform marks ALWAYS dirty");
    check(mirror->values[0] == 123 && mirror->values[1] == 456, "native transform mirror published after native write");
    a.refresh(); check(observedChanges == 2, "native own and alignment transform notifications"); host->off(observed);
    check(near(host->getPosition().x, -140) && near(host->getPosition().y, -30), "ALWAYS re-aligns native position");
    widget->setAlignMode(cc::Widget::ONCE); a.refresh(); check(widget->getHadAlignOnce(), "ONCE records first alignment");
    host->setPosition(101, 102, 7); widget->setLeft(77); a.refresh();
    check(near(host->getPosition().x, 101), "ONCE skips even explicit dirty until reenable");
    widget->setEnabled(false); widget->setEnabled(true); widget->setDirty(); a.refresh();
    check(near(host->getPosition().x, -73), "reenable resets ONCE marker");
    widget->setAlignMode(cc::Widget::ALWAYS); a.refresh(); widget->setEnabled(false);
    auto* replacement = a.node(a.scene, "new parent"); replacement->addComponent<cc::UITransform>()->setContentSize(500, 240);
    a.runtime.activateNode(replacement, true);
    host->setParent(replacement);
    check(widget->getDirty(), "disabled widget still observes parent changes");
    widget->setEnabled(true); a.refresh();
    check(near(host->getPosition().x, -123), "new parent registration and alignment");
    widget->setStoredTarget(parent); widget->setEnabled(false); widget->setEnabled(true);
    const auto parentRefs = parent->getRefCount();
    widget->setTarget(parent); check(parent->getRefCount() == parentRefs, "target does not create ancestor ownership cycle");
    parent->destroyImmediate(); check(widget->getTarget() == nullptr, "destroyed target weak link cleared");
    widget->setTarget(nullptr); a.refresh();
    widget->destroyImmediate(); check(!host->getComponent<cc::Widget>() && Arena::manager().getActiveCount() == 0, "destruction removes native manager entry");
}
void mutableIteration() {
    Arena a;
    auto* parent = a.node(a.scene, "mutable parent"); parent->addComponent<cc::UITransform>()->setContentSize(300, 200);
    auto* first = a.node(parent, "first"); auto* one = first->addComponent<cc::Widget>();
    auto* second = a.node(parent, "second"); auto* two = second->addComponent<cc::Widget>();
    one->setAlignFlags(cc::Widget::LEFT | cc::Widget::RIGHT); two->setAlignFlags(cc::Widget::LEFT);
    a.activate();
    std::string trace;
    first->getComponent<cc::UITransform>()->on<cc::UITransform::LayoutChanged>([&](cc::UITransform*) {
        if (trace.empty()) { trace += 'a'; one->destroyImmediate(); two->setLeft(31); }
    });
    a.refresh();
    check(trace == "a" && !first->getComponent<cc::Widget>() && near(second->getPosition().x, -69), "remove current widget retains next cursor");
    check(Arena::manager().getActiveCount() == 1, "no retained destroyed widget");
}
void typedEventMutation() {
    cc::UITransform layout;
    std::string trace;
    cc::UITransform::LayoutChanged::EventID first, next;
    first = layout.on<cc::UITransform::LayoutChanged>([&](cc::UITransform*) {
        trace += 'a';
        check(layout.off(first) && layout.off(next) && !layout.off(next), "remove current and next exactly once");
        layout.emit<cc::UITransform::LayoutChanged>();
    });
    next = layout.on<cc::UITransform::LayoutChanged>([&](cc::UITransform*) { trace += 'b'; });
    layout.on<cc::UITransform::LayoutChanged>([&](cc::UITransform*) { trace += 'c'; });
    layout.emit<cc::UITransform::LayoutChanged>();
    check(trace == "acc", "nested typed emission skips removed handlers and preserves outer cursor");
    layout.offAll(); trace.clear();
    layout.on<cc::UITransform::LayoutChanged>([&](cc::UITransform*) { trace += 'd'; layout.offAll(); layout.emit<cc::UITransform::LayoutChanged>(); });
    layout.on<cc::UITransform::LayoutChanged>([&](cc::UITransform*) { trace += 'e'; });
    layout.emit<cc::UITransform::LayoutChanged>();
    check(trace == "d", "offAll during emission cancels nested and remaining handlers");
    first = layout.on<cc::UITransform::LayoutChanged>([&](cc::UITransform*) { layout.off(first); throw std::runtime_error("expected observer failure"); });
    bool caught = false;
    try { layout.emit<cc::UITransform::LayoutChanged>(); } catch (const std::runtime_error&) { caught = true; }
    layout.on<cc::UITransform::LayoutChanged>([&](cc::UITransform*) { trace += 'f'; });
    layout.emit<cc::UITransform::LayoutChanged>();
    check(caught && trace == "df", "throwing observer restores emission depth and drains removed storage");
}
void retainedAlignmentState() {
    auto* widget = cc::Component::create<cc::Widget>();
    auto* state = widget->getAlignmentState(); state->addRef();
    state->values[0] = 41; state->values[3] = 37;
    widget->release();
    check(state->values[0] == 41 && state->values[3] == 37, "alignment storage outlives component without retaining it");
    state->release();
}
void nativeActivationSignals() {
    Arena a;
    auto* parent = a.node(a.scene, "signal parent"); auto* child = a.node(parent, "signal child");
    std::string trace;
    struct Signal final : cc::RuntimeEventTarget::Listener {
        cc::Node* node;
        std::string* trace;
        const char* name;
        bool hierarchy;
        bool invoke(const cc::RuntimeEventTarget::Event& event) override {
            check(std::get<cc::CCObject*>(event.arguments[0]) == node, "native activation receiver identity");
            *trace += name;
            if (!hierarchy) *trace += std::get<bool>(event.arguments[1]) ? '+' : '-';
            *trace += ';'; return true;
        }
    };
    const auto add = [&](cc::Node* node, const char* name, bool hierarchy) {
        auto* listener = new Signal(); listener->addRef(); listener->node = node; listener->trace = &trace;
        listener->name = name; listener->hierarchy = hierarchy; listener->callback = reinterpret_cast<uintptr_t>(listener);
        node->getRuntimeEventProcessor()->listeners(false).on(hierarchy ? "active-in-hierarchy-changed" : "active-changed", listener);
        listener->release();
    };
    add(parent, "p", false); add(child, "c", false); add(parent, "h", true);
    a.activate(); trace.clear(); parent->setActive(false);
    check(trace == "c-;p-;h;", "native post-activation and hierarchy event order");
    trace.clear(); parent->setActive(true);
    check(trace == "c+;p+;h;", "native activation restore order");
    trace.clear(); parent->setActive(true); check(trace.empty(), "unchanged activation emits nothing");
    // Teardown can deactivate the nodes after this trace goes out of scope.
    parent->getRuntimeEventProcessor()->clear(); child->getRuntimeEventProcessor()->clear();
    cc::Node stack("caller-owned signal");
    check(stack.getRuntimeEventProcessor()->emit("unsubscribed"), "stack-backed native dispatch remains caller-owned");
}
void nativeInputState() {
    Arena a;
    auto* parent = a.node(a.scene, "input parent"); auto* child = a.node(parent, "input child");
    auto* state = child->getRuntimeEventProcessor();
    check(!state->isEnabled(), "inactive native input starts disabled");
    a.activate(); check(state->isEnabled(), "activation enables native input");
    parent->pauseSystemEvents(true); check(!state->isEnabled(), "native recursive pause");
    child->resumeSystemEvents(false); check(state->isEnabled(), "independent child resume");
    parent->pauseSystemEvents(true); check(state->isEnabled(), "unchanged parent stops pause recursion");
    parent->resumeSystemEvents(true); parent->pauseSystemEvents(true);
    check(!state->isEnabled(), "changed parent applies pause recursively");
    auto revision = cc::NodeEventProcessor::getInputOrderRevision();
    parent->setActive(false); check(cc::NodeEventProcessor::getInputOrderRevision() != revision,
        "deactivation invalidates order with already paused input");
    parent->setActive(true); check(state->isEnabled(), "reactivation restores paused native input");
    struct Pause final : cc::RuntimeEventTarget::Listener {
        cc::Node* parent;
        bool invoke(const cc::RuntimeEventTarget::Event& event) override {
            if (std::get<bool>(event.arguments[1])) {
                parent->resumeSystemEvents(true);
                parent->pauseSystemEvents(true);
            }
            return true;
        }
    };
    auto* listener = new Pause(); listener->addRef(); listener->parent = parent;
    listener->callback = reinterpret_cast<uintptr_t>(listener);
    parent->getRuntimeEventProcessor()->listeners(false).on("active-changed", listener); listener->release();
    parent->setActive(false); parent->setActive(true);
    check(parent->getRuntimeEventProcessor()->isEnabled() && !state->isEnabled(),
        "activation listeners pause descendants before parent input resumes");
    parent->getRuntimeEventProcessor()->clear();
    parent->addComponent<cc::UITransform>();
    auto* transform = child->addComponent<cc::UITransform>(); transform->setContentSize(200, 200);
    auto* mask = parent->addComponent<cc::Mask>();
    check(!transform->hitTestWorldXY(75, 0), "native hit testing applies live ancestor Mask");
    mask->setEnabled(false); check(transform->hitTestWorldXY(75, 0), "native hit testing reads Mask enable state");
    mask->setEnabled(true); child->setParent(a.scene);
    check(transform->hitTestWorldXY(75, 0), "native hit testing drops reparented Mask without TS cache rebuild");
    child->setParent(parent); mask->destroyImmediate();
    check(transform->hitTestWorldXY(75, 0), "native hit testing drops destroyed Mask without dangling pointers");
}
void activationLastOwner() {
    Arena a; a.activate();
    bool destroyed = false;
    struct Observed final : cc::Node {
        bool* destroyed;
        explicit Observed(bool* value) : cc::Node("activation last owner"), destroyed(value) {}
        ~Observed() override { *destroyed = true; }
    };
    auto* node = new Observed(&destroyed); node->addRef(); node->setActive(false);
    a.scene->addChild(node); node->release();
    struct Detach final : cc::RuntimeEventTarget::Listener {
        cc::Node* node;
        bool invoke(const cc::RuntimeEventTarget::Event& event) override {
            if (std::get<bool>(event.arguments[1])) node->removeFromParent();
            return true;
        }
    };
    auto* listener = new Detach(); listener->addRef(); listener->node = node;
    listener->callback = reinterpret_cast<uintptr_t>(listener);
    node->getRuntimeEventProcessor()->listeners(false).on("active-changed", listener); listener->release();
    node->setActive(true);
    check(destroyed, "activation detaches and releases the last parent owner safely");
    destroyed = false;
    node = new Observed(&destroyed); node->addRef(); a.scene->addChild(node); node->release();
    a.node(a.scene, "sibling after observed");
    node->setSiblingIndex(1);
    check(!destroyed && a.scene->getChildren()[1].get() == node && node->getRefCount() == 1,
        "native sibling reordering preserves the sole parent owner");
    node->removeFromParent(); check(destroyed, "sibling reordering releases temporary owners");
}
void nativeNodeDestruction() {
    std::string trace;
    Arena a;
    auto* parent = a.node(a.scene, "parent"); parent->addRef();
    auto* child = a.node(parent, "child"); child->addRef();
    struct Destroyed final : cc::RuntimeEventTarget::Listener {
        cc::Node* node; std::string* trace;
        bool invoke(const cc::RuntimeEventTarget::Event& event) override {
            check(std::get<cc::CCObject*>(event.arguments[0]) == node, "native destruction signal receiver");
            *trace += node->getName() + ":event;"; return true;
        }
    };
    struct Native final : cc::Component {
        std::string* trace;
        explicit Native(std::string* target) : trace(target) {}
        uint32_t getTypeId() const override { return 99; }
        uint8_t getLifecycleHooks() const override { return LOAD | DESTROY; }
        void invokeOnDestroy() override {
            check(getNode() && !getNode()->getRuntimeEventProcessor()->has("node-destroyed"), "native listeners clear before component destruction");
            *trace += getNode()->getName() + ":component;";
        }
    };
    for (auto* node : {parent, child}) {
        auto* listener = new Destroyed(); listener->addRef(); listener->node = node; listener->trace = &trace;
        listener->callback = reinterpret_cast<uintptr_t>(listener);
        node->getRuntimeEventProcessor()->listeners(false).on("node-destroyed", listener); listener->release();
        node->addComponent<Native>(&trace);
    }
    a.activate(); parent->destroyImmediate();
    check(trace == "parent:event;child:event;child:component;parent:component;", "no-VM native node event and lifecycle order");
    check(!parent->isValid() && !child->isValid() && parent->getChildren().empty() && !child->getParent(), "native node destruction clears strong children and weak parent");
    parent->release(); child->release();
    // Physical reference release is resource cleanup, rather than a lifecycle
    // callback with a detached/null owner (including during VM collection).
    auto* physical = new cc::Node("physical cleanup"); physical->addRef();
    auto* retainedComponent = physical->addComponent<Native>(&trace); retainedComponent->addRef();
    a.runtime.activateNode(physical, true);
    auto* clocks = new cc::core::Scheduler(); clocks->addRef(); cc::Director::getInstance()->setScheduler(clocks);
    auto* target = new cc::core::Scheduler::Target(retainedComponent->getTimerTargetKey()); target->addRef();
    struct Timer final : cc::core::Scheduler::Callback { bool called{false}; bool invoke(double) override { called = true; return true; } };
    auto* timer = new Timer(); timer->addRef(); timer->identity = 7;
    clocks->schedule(target, timer, 0, 0, 0, false);
    physical->release(); clocks->tick(1);
    check(!clocks->isScheduled(target->key, timer->identity) && !timer->called, "physical cleanup cancels timers");
    check(!retainedComponent->isValid() && !retainedComponent->getNode()
        && trace == "parent:event;child:event;child:component;parent:component;", "physical cleanup skips user lifecycle hooks");
    retainedComponent->release(); target->release(); timer->release();
    cc::Director::getInstance()->setScheduler(nullptr); clocks->release();
}
void managerHooksAndReentry() {
    Arena a;
    auto* parent = a.node(a.scene, "hooks parent"); parent->addComponent<cc::UITransform>()->setContentSize(300, 200);
    auto* first = a.node(parent, "reentrant first"); first->setPosition(0, 0, 3);
    auto* one = first->addComponent<cc::Widget>(); one->setAlignMode(cc::Widget::ALWAYS);
    one->setAlignFlags(cc::Widget::LEFT | cc::Widget::RIGHT);
    auto* second = a.node(parent, "reentrant second"); second->setPosition(0, 0, 9);
    auto* two = second->addComponent<cc::Widget>(); two->setAlignMode(cc::Widget::ALWAYS); two->setAlignFlags(cc::Widget::LEFT);
    a.activate();
    struct Trace final : cc::RuntimeEventTarget::Listener {
        std::string* trace;
        char value;
        bool invoke(const cc::RuntimeEventTarget::Event&) override { *trace += value; return true; }
    };
    std::string trace;
    auto& events = cc::Director::getInstance()->getEvents();
    const auto listen = [&](char value) {
        auto* listener = new Trace(); listener->addRef(); listener->trace = &trace; listener->value = value;
        listener->callback = static_cast<uint64_t>(value);
        events.on("director_after_update", listener); listener->release();
    };
    listen('b'); Arena::manager().install(events); Arena::manager().install(events); listen('e');
    first->getComponent<cc::UITransform>()->on<cc::UITransform::LayoutChanged>([&](cc::UITransform*) {
        trace += 'a'; a.refresh();
    });
    events.emit("director_after_update");
    check(trace == "bae" && near(first->getPosition().z, 9) && near(second->getPosition().z, 9), "native hook order and original shared scratch on reentry");
    check(!one->getDirty() && !two->getDirty() && !Arena::manager().isAligning(), "nested refresh completes original shared cursor");
    two->setLeft(25); events.emit("director_after_scene_launch");
    check(near(second->getPosition().x, -75), "scene launch native alignment hook");
    Arena::manager().shutdown();
    check(!events.has("director_after_scene_launch") && Arena::manager().getActiveCount() == 0, "manager shutdown releases hooks and entries");
    events.removeAll("director_after_update");
}
void flagsAndConversion() {
    Arena a;
    auto* parent = a.node(a.scene, "flags parent"); parent->addComponent<cc::UITransform>()->setContentSize(300, 200);
    auto* host = a.node(parent, "flags host"); auto* layout = host->addComponent<cc::UITransform>(); layout->setContentSize(60, 40);
    auto* widget = host->addComponent<cc::Widget>(); a.activate();
    widget->setIsAlignLeft(true); widget->setIsAlignRight(true); a.refresh();
    check(widget->getOriginalWidth() == 60 && layout->getWidth() == 300, "stretch captures original width");
    widget->setIsAlignRight(false); check(layout->getWidth() == 60, "cancel stretch restores width");
    widget->setLeft(30); widget->setIsAbsoluteLeft(false); check(near(widget->getLeft(), 0.1), "relative conversion uses immediate parent size");
    widget->setIsAbsoluteLeft(true); check(near(widget->getLeft(), 30), "absolute conversion");
    widget->setIsAlignVerticalCenter(true); widget->setVerticalCenter(20);
    widget->setIsAbsoluteVerticalCenter(false); check(widget->getVerticalCenter() == 20, "existing vertical-center relative quirk");
    widget->setIsAbsoluteVerticalCenter(true); check(near(widget->getVerticalCenter(), 0.1), "existing vertical-center absolute quirk");
    widget->setIsAlignHorizontalCenter(true); check(widget->getAlignFlags() == (cc::Widget::CENTER | cc::Widget::MID), "center excludes opposite edges");
    widget->setAlignFlags(cc::Widget::LEFT | cc::Widget::BOTTOM); host->setPosition(13, 27, 0);
    widget->updateOffsetsToStayPut(cc::Widget::LEFT | cc::Widget::BOTTOM);
    check(near(widget->getLeft(), 133) && near(widget->getBottom(), 107), "offsets preserve current position");
}
void numericMatrix() {
    constexpr float scales[]{1, 2, -1, -2, 0, 0.0000001F};
    int index = 0;
    for (int targetKind = 0; targetKind < 3; ++targetKind) for (int flags = 0; flags < 64; ++flags) for (float scale : scales) {
        Arena a;
        auto* target = a.node(a.scene, "matrix target"); auto* targetLayout = target->addComponent<cc::UITransform>();
        targetLayout->setContentSize(480, 320); targetLayout->setAnchorPoint(0.25F, 0.75F);
        auto* parent = target;
        if (targetKind == 1) { parent = a.node(target, "matrix intermediate"); parent->setScale(-2, 0.5F, 1); parent->setPosition(14, -9, 0); }
        if (targetKind == 2) parent = a.scene;
        auto* host = a.node(parent, "matrix host"); host->setPosition(7, 11, 3); host->setScale(scale, scale, 1);
        auto* layout = host->addComponent<cc::UITransform>(); layout->setContentSize(53, 37); layout->setAnchorPoint(0.25F, 0.75F);
        auto* widget = host->addComponent<cc::Widget>(); widget->setAlignMode(cc::Widget::ALWAYS); widget->setAlignFlags(flags);
        widget->setTop(13); widget->setBottom(0.125); widget->setLeft(0.25); widget->setRight(17); widget->setHorizontalCenter(0.125); widget->setVerticalCenter(9);
        widget->setStoredAbsolute(1, false); widget->setStoredAbsolute(2, false); widget->setStoredAbsolute(4, false);
        if (targetKind == 1) widget->setStoredTarget(target);
        a.activate(); a.refresh();
        const auto& p = host->getPosition();
        std::printf("WIDGET_NUMERIC [%d,%.17g,%.17g,%.17g,%.17g,%.17g,%.17g,%.17g,%.17g,%.17g,%.17g]\n", index++,
            static_cast<double>(p.x), static_cast<double>(p.y), static_cast<double>(p.z),
            static_cast<double>(layout->getWidth()), static_cast<double>(layout->getHeight()), widget->getLastWidth(), widget->getLastHeight(),
            widget->getLastX(), widget->getLastY(), widget->getLastZ());
    }
    check(index == 1152, "complete alignment matrix");
}
} // namespace
int main() {
    setvbuf(stdout, nullptr, _IONBF, 0);
    lifecycle(); mutableIteration(); typedEventMutation(); retainedAlignmentState(); nativeActivationSignals(); nativeInputState(); activationLastOwner(); nativeNodeDestruction(); managerHooksAndReentry(); flagsAndConversion(); numericMatrix();
    cc::Director::getInstance()->shutdown();
    std::printf("WIDGET_CORE_OK {\"noVM\":true,\"lifecycle\":true,\"mutableIteration\":true,\"typedEventMutation\":true,\"managerHooksAndReentry\":true,\"conversion\":true,\"numericCases\":1152}\n");
}
