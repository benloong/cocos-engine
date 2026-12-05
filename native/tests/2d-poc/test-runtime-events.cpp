/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include <cstdio>
#include <cstdlib>
#include <functional>
#include <string>
#include "2d/framework/RenderRoot2D.h"
#include "2d/framework/UIRenderer.h"
#include "2d/framework/UITransform.h"
#include "2d/renderer/Batcher2d.h"
#include "2d/renderer/RenderEntity.h"
#include "core/Director.h"
#include "core/FrameMaintenance.h"
#include "core/Root.h"
#include "core/Scheduler.h"
#include "core/SystemScheduler.h"
#include "core/component/ComponentScheduler.h"
#include "core/component/NodeActivator.h"
#include "core/event/RuntimeEventTarget.h"
#include "core/scene-graph/Node.h"
#include "core/scene-graph/NodeEventProcessor.h"
#include "core/scene-graph/NodeScriptTransformState.h"

int cocos_main(int, const char **) { return 0; }

namespace {
void require(bool condition, const char *message) {
    if (!condition) {
        std::fprintf(stderr, "%s\n", message);
        std::abort();
    }
}
struct Listener final : cc::RuntimeEventTarget::Listener {
    explicit Listener(std::function<bool()> fn) : run(std::move(fn)) { ++alive; }
    ~Listener() override { --alive; }
    bool invoke(const cc::RuntimeEventTarget::Event &) override { return run(); }
    std::function<bool()> run;
    bool script{false};
    bool isScriptListener() const override { return script; }
    static int alive;
};
int Listener::alive{0};
std::function<bool(cc::Node *)> sortBridge;
int sortOwnership{0};
std::function<bool()> maintenanceShrink;
std::function<bool()> inputFrame;
std::function<void(cc::Batcher2d *)> batcherDestroyed;
struct TestSystem final : cc::core::System {
    explicit TestSystem(std::function<bool(Phase, double)> callback) : callback(std::move(callback)) { ++alive; }
    ~TestSystem() override { --alive; }
    bool invoke(Phase phase, double dt) override { return callback(phase, dt); }
    std::function<bool(Phase, double)> callback;
    static int alive;
};
int TestSystem::alive{0};
struct TimerCallback final : cc::core::Scheduler::Callback {
    explicit TimerCallback(std::function<bool(double)> callback) : callback(std::move(callback)) { ++alive; }
    ~TimerCallback() override { --alive; }
    bool invoke(double elapsed) override { return callback(elapsed); }
    std::function<bool(double)> callback;
    static int alive;
};
int TimerCallback::alive{0};
void on(cc::RuntimeEventTarget &events, const char *name, uint64_t id, std::function<bool()> callback, bool once = false, uint64_t target = 1) {
    auto *listener = new Listener(std::move(callback));
    listener->addRef();
    listener->callback = id;
    listener->target = target;
    listener->once = once;
    events.on(name, listener);
    listener->release();
}
} // namespace
int main() {
    {
        cc::RuntimeEventTarget events;
        std::string trace;
        on(events, "pointer", 1, [&] { trace += 'a'; return true; });
        auto *script = new Listener([&] { trace += 's'; return true; });
        script->callback = 2;
        script->target = 1;
        script->script = true;
        script->once = true;
        events.on("pointer", script);
        on(events, "pointer", 3, [&] { trace += 'b'; return true; });
        {
            cc::RuntimeEventTarget::NativeDispatchScope nativeDispatch;
            require(events.emit("pointer") && trace == "ab", "native pointer listeners keep registration order");
        }
        trace.clear();
        require(events.emit("pointer") && trace == "asb", "native delivery does not consume a script once listener");
    }
    {
        cc::Root root(nullptr);
        cc::Node detached("borrowed batcher root");
        auto *value = new cc::Batcher2d(&root);
        value->addRootNode(&detached);
        int notifications = 0;
        batcherDestroyed = [&](cc::Batcher2d *source) {
            require(source == value && source->getDevice() == nullptr && !detached.getUIComponent(0), "batcher lifetime notification exposes live storage without a hidden Component");
            source->sortRootNodes();
            source->removeRootNode(&detached);
            source->addRootNode(&detached);
            ++notifications;
        };
        value->setDestroyedCallback([](cc::Batcher2d *source) { batcherDestroyed(source); });
        require(value->getFirstRenderCamera(nullptr) == nullptr && value->getFirstRenderCamera(&detached) == nullptr, "camera lookup without a scene is native and nullable");
        delete value;
        require(notifications == 1 && !detached.getUIComponent(0), "batcher releases registrations after wrapper invalidation");
        batcherDestroyed = {};
    }
    {
        cc::FrameMaintenance maintenance;
        int calls = 0;
        maintenanceShrink = [&] { ++calls; return true; };
        maintenance.initialize(0, 5, [] { return maintenanceShrink(); });
        require(maintenance.update(5) && calls == 0, "maintenance uses strict interval boundary");
        require(maintenance.update(0.25) && calls == 1 && maintenance.getElapsed() == 0.25, "maintenance carries remainder");
        require(maintenance.update(20) && calls == 2 && maintenance.getElapsed() == 15.25, "maintenance performs one pass per tick");
        maintenance.setInterval(0.5);
        require(maintenance.update(0) && calls == 3 && maintenance.getElapsed() == 14.75, "maintenance honors interval changes");
        maintenanceShrink = [] { return false; };
        require(!maintenance.update(0.25) && maintenance.getElapsed() == 15, "failed shrink does not subtract interval");
        maintenance.setElapsed(1);
        maintenanceShrink = [&] { maintenance.setInterval(2); maintenance.setElapsed(7); return true; };
        require(maintenance.update(0) && maintenance.getElapsed() == 5, "maintenance applies post-callback clock changes");
        maintenanceShrink = {};
        maintenance.reset();
        require(maintenance.getElapsed() == 0 && maintenance.getInterval() == 5, "maintenance resets before VM restart");
    }
    {
        cc::UITransform::setNativeLayoutSignals(true);
        auto *node = new cc::Node("native layout signals");
        node->addRef();
        auto *layout = cc::Component::create<cc::UITransform>();
        require(node->attachComponent(layout), "attach layout signals source");
        layout->release(); // The Node now holds the only reference.
        std::string trace;
        auto *size = new Listener([&] { trace += 's'; return true; });
        size->addRef();
        size->callback = 1;
        node->getRuntimeEventProcessor()->listeners(false).on("size-changed", size);
        size->release();
        struct AnchorListener final : cc::RuntimeEventTarget::Listener {
            cc::UITransform *layout;
            std::string *trace;
            bool destroy{false};
            bool invoke(const cc::RuntimeEventTarget::Event &event) override {
                auto *view = std::get<const cc::RuntimeEventTarget::Vec2View *>(event.arguments[0]);
                require(view && view->owner == layout && view->slot == 0 && view->x == 0.25 && view->y == 0.75, "native anchor payload");
                *trace += destroy ? 'a' : 'b';
                if (destroy) {
                    layout->destroyImmediate();
                    require(layout->getAnchorPoint().x == 0.25F, "layout died during its native setter");
                } else {
                    require(layout->getNode() == nullptr, "second listener missed source teardown");
                }
                return true;
            }
        };
        for (bool destroy : {true, false}) {
            auto *listener = new AnchorListener();
            listener->layout = layout;
            listener->trace = &trace;
            listener->destroy = destroy;
            listener->addRef();
            listener->callback = destroy ? 2 : 3;
            node->getRuntimeEventProcessor()->listeners(false).on("anchor-changed", listener);
            listener->release();
        }
        layout->setContentSize(31, 47);
        layout->setAnchorPoint(0.25F, 0.75F);
        require(trace == "sab" && node->getComponents().empty(), "native layout signal order and source pin");
        node->release();
        require(Listener::alive == 0, "native layout listener ownership");
        cc::UITransform::setNativeLayoutSignals(false);
    }
    {
        auto *host = new cc::Node("native UIRenderer base");
        host->addRef();
        host->setActiveInHierarchy(true);
        auto *renderer = cc::Component::create<cc::UIRenderer>();
        cc::NodeActivator activator({[](cc::Component *, bool) { return true; }, [](cc::Node *, bool) { return true; }});
        cc::NodeActivator::setRuntime(&activator);
        require(host->attachComponent(renderer) && activator.activateComponent(renderer), "activate native UIRenderer base");
        auto *entity = renderer->getRenderEntity();
        entity->addRef();
        require(host->getComponent<cc::UITransform>() && entity->getNode() == host && host->getUserData() == entity,
                "UIRenderer owns required transform and render entity in native");
        renderer->setColorRGBA(11, 22, 33, 44);
        require(renderer->getColorBits() == 0x2c21160bU, "native base color channels");
        renderer->setPriority(-7);
        require(entity->getPriority() == static_cast<uint32_t>(-7), "native base render priority");
        cc::UIRendererManager::getInstance().updateAllDirtyRenderers();
        renderer->setEnabled(false);
        require(!entity->isEnabled(), "native base disable");
        renderer->setEnabled(true);
        require(entity->isEnabled(), "native base re-enable");
        renderer->destroyImmediate();
        renderer->release();
        require(entity->getNode() == nullptr && !entity->isEnabled(), "retained base entity detached before destruction");
        entity->release();
        host->release();
        cc::NodeActivator::setRuntime(nullptr);
    }
    {
        cc::RuntimeEventTarget events;
        cc::UITransform::installSiblingOrder(
            events, [](cc::Node *parent) { return sortBridge(parent); },
            [](cc::Node *, bool retain) { sortOwnership += retain ? 1 : -1; });
        auto *parent = new cc::Node("sort parent");
        parent->addRef();
        auto makeChild = [&](const char *name, int priority) {
            auto *node = new cc::Node(name);
            parent->addChild(node);
            auto *ui = cc::Component::create<cc::UITransform>();
            require(node->attachComponent(ui), "attach sorting UITransform");
            ui->setPriority(priority);
            ui->release();
            return node;
        };
        auto *first = makeChild("first", 10);
        auto *second = makeChild("second", -3);
        auto *third = makeChild("third", -3);
        auto *plain = new cc::Node("plain");
        parent->addChild(plain);
        std::string order;
        sortBridge = [&](cc::Node *value) {
            require(value == parent && value->getChildren().front() == second && second->getSiblingIndex() == 1,
                    "publish permutation before sibling indices");
            order += 'v';
            return true;
        };
        parent->on<cc::Node::SiblingOrderChanged>([&](cc::Node *) {
            for (size_t i = 0; i < parent->getChildren().size(); ++i) require(parent->getChildren()[i]->getSiblingIndex() == i, "published indices");
            order += 's';
        });
        on(parent->getRuntimeEventProcessor()->listeners(false), "childrenSiblingOrderChanged", 101, [&] { order += 'c'; return true; });
        require(parent->getRefCount() == 2 && sortOwnership == 1, "queue dedup and parent ownership");
        require(events.emit("director_after_update") && order == "vsc", "native sorting notification order");
        require(parent->getChildren()[0] == second && parent->getChildren()[1] == third && parent->getChildren()[2] == plain && parent->getChildren()[3] == first, "stable priorities and default priority");
        require(parent->getRefCount() == 1 && sortOwnership == 0, "batch released queued parent");
        order.clear();
        cc::UITransform::queueSiblingOrder(parent);
        require(events.emit("director_after_update") && order == "sc", "unchanged permutation skips compatibility bridge, preserves events");
        order.clear();
        bool reenter = true;
        on(parent->getRuntimeEventProcessor()->listeners(false), "childrenSiblingOrderChanged", 102, [&] {
            if (reenter) {
                reenter = false;
                cc::UITransform::queueSiblingOrder(parent);
            }
            return true;
        });
        cc::UITransform::queueSiblingOrder(parent);
        require(events.emit("director_after_update") && parent->getRefCount() == 2 && sortOwnership == 1, "reentrant queue retained next batch");
        require(events.emit("director_after_update") && parent->getRefCount() == 1 && sortOwnership == 0, "reentrant batch drained");
        cc::UITransform::queueSiblingOrder(parent);
        require(events.emit("director_before_scene_launch") && parent->getRefCount() == 1 && sortOwnership == 0, "scene launch clears pending sort ownership");
        auto *ui = static_cast<cc::UITransform *>(first->getUIComponent(cc::UITransform::TYPE_ID));
        cc::NodeActivator sortingActivator({[](cc::Component *, bool) { return true; }, [](cc::Node *, bool) { return true; }});
        cc::NodeActivator::setRuntime(&sortingActivator);
        first->setActiveInHierarchy(true);
        require(sortingActivator.activateComponent(ui), "activate native parent-change sorting listener");
        cc::UITransform::clearSiblingOrder();
        auto *rootMarker = cc::Component::create<cc::RenderRoot2D>();
        require(first->attachComponent(rootMarker), "attach RenderRoot2D ordering boundary");
        first->emit<cc::Node::ParentChanged>(nullptr);
        require(sortOwnership == 0, "RenderRoot2D parent change must not enqueue parent sort");
        first->removeComponent(rootMarker);
        rootMarker->release();
        first->emit<cc::Node::ParentChanged>(nullptr);
        require(sortOwnership == 1, "ordinary UITransform parent change queues native sort");
        cc::UITransform::clearSiblingOrder();
        sortingActivator.setEffectiveEnabled(ui, false);
        first->setActiveInHierarchy(false);
        cc::NodeActivator::setRuntime(nullptr);
        ui->setPriority(-20);
        auto *other = new cc::Node("unprocessed parent");
        other->addRef();
        cc::UITransform::queueSiblingOrder(other);
        sortBridge = [](cc::Node *) { return false; };
        require(!events.emit("director_after_update") && sortOwnership == 0 && parent->getRefCount() == 1 && other->getRefCount() == 1,
                "failure releases entire batch without leaking later parents");
        cc::UITransform::queueSiblingOrder(parent);
        parent->destroyImmediate();
        require(events.emit("director_after_update") && sortOwnership == 0, "destroyed parent skipped safely");
        cc::UITransform::queueSiblingOrder(other);
        cc::UITransform::shutdownSiblingOrder();
        require(sortOwnership == 0 && other->getRefCount() == 1, "shutdown releases pending native parents");
        events.clear();
        sortBridge = {};
        parent->release();
        other->release();
        require(Listener::alive == 0, "sorting listener ownership");
    }
    {
        cc::RuntimeEventTarget events;
        cc::UITransform::installSiblingOrder(
            events, [](cc::Node *) { cc::UITransform::shutdownSiblingOrder(); return true; },
            [](cc::Node *, bool retain) { sortOwnership += retain ? 1 : -1; });
        auto *parent = new cc::Node("shutdown during sort");
        parent->addRef();
        parent->addChild(new cc::Node("plain first"));
        auto *child = new cc::Node("priority second");
        parent->addChild(child);
        auto *ui = cc::Component::create<cc::UITransform>();
        child->attachComponent(ui);
        ui->setPriority(-1);
        ui->release();
        require(events.emit("director_after_update") && sortOwnership == 0 && parent->getRefCount() == 1,
                "shutdown during a batch lost its ownership-release callback");
        events.clear();
        parent->release();
    }
    {
        auto *clock = new cc::core::Scheduler();
        clock->addRef();
        auto *director = cc::Director::getInstance();
        director->setScheduler(clock);
        require(clock->getRefCount() == 2, "Director scheduler ownership");
        cc::NodeActivator activator({
            [](cc::Component *, bool) { require(false, "native timers called script schedule bridge"); return false; },
            [](cc::Node *, bool) { return true; },
        });
        cc::NodeActivator::setRuntime(&activator);
        auto *host = new cc::Node("native timer owner");
        host->addRef();
        host->setActiveInHierarchy(true);
        auto *component = cc::Component::create<cc::Component>();
        require(host->attachComponent(component) && activator.activateComponent(component), "native timer component activation");
        int calls = 0;
        auto *callback = new TimerCallback([&](double) { ++calls; return true; });
        callback->addRef();
        callback->identity = 42;
        clock->schedule(new cc::core::Scheduler::Target(component->getTimerTargetKey()), callback, 0, std::numeric_limits<double>::max(), 0, false);
        clock->tick(0);
        require(activator.setEffectiveEnabled(component, false) && clock->isTargetPaused(component->getTimerTargetKey()), "native disable pauses timer");
        clock->tick(1);
        require(calls == 0, "disabled native component timer fired");
        require(activator.setEffectiveEnabled(component, true), "native enable resumes timer");
        clock->tick(0.1);
        require(calls == 1, "native resumed callback");
        clock->unscheduleAllForTarget(component->getTimerTargetKey());
        component->markScriptTimerTarget("restored-native-target");
        clock->schedule(new cc::core::Scheduler::Target(component->getTimerTargetKey()), callback, 0, 0, 0, false);
        auto *replacement = new cc::core::Scheduler();
        replacement->schedule(new cc::core::Scheduler::Target(component->getTimerTargetKey()), callback, 0, 0, 0, false);
        director->setScheduler(replacement);
        require(clock->getRefCount() == 1, "replacing scheduler released previous ownership");
        activator.setEffectiveEnabled(component, false);
        require(replacement->isTargetPaused(component->getTimerTargetKey()) && !clock->isTargetPaused(component->getTimerTargetKey()), "lifecycle used stale Director scheduler");
        component->destroyImmediate();
        require(!replacement->isScheduled("restored-native-target", 42), "destroy left native component timer");
        clock->clear();
        component->release();
        host->release();
        cc::NodeActivator::setRuntime(nullptr);
        director->setScheduler(nullptr);
        callback->release();
        clock->release();
        require(TimerCallback::alive == 0, "native component timer references leaked");
    }
    {
        cc::core::Scheduler timers;
        auto *target = new cc::core::Scheduler::Target("native clock");
        target->addRef();
        std::vector<double> elapsed;
        auto *callback = new TimerCallback([&](double value) { elapsed.push_back(value); return true; });
        callback->addRef();
        callback->identity = 1;
        timers.schedule(target, callback, 0.25, 1, 0.5, false);
        require(timers.tick(0) && elapsed.empty(), "native timer initialization without VM");
        require(timers.tick(0.6) && elapsed == std::vector<double>{0.6}, "native delay delivers elapsed double");
        require(timers.tick(0.2) && elapsed == std::vector<double>({0.6, 0.3}) && !timers.isScheduled(target->key, 1), "native repeat/residual and cancellation");
        timers.schedule(target, callback, 0, std::numeric_limits<double>::max(), 0, false);
        timers.tick(0);
        timers.setPaused(target->key, true);
        timers.tick(10);
        require(elapsed.size() == 2 && timers.isTargetPaused(target->key), "paused timer does not advance");
        timers.setPaused(target->key, false);
        timers.setTimeScale(2);
        timers.tick(0.1);
        require(elapsed.back() == 0.2, "native clock scale");
        timers.unscheduleAllForTarget(target->key);
        callback->callback = [&](double value) { timers.unscheduleAllForTarget(target->key); return false; };
        timers.schedule(target, callback, 0, 0, 0, false);
        timers.tick(0);
        require(!timers.tick(0.1) && !timers.isScheduled(target->key, 1), "self cancellation through failed callback");
        timers.clear();
        callback->release();
        target->release();
        require(TimerCallback::alive == 0, "timer current/reference cleanup leaked");
        auto *clearingTarget = new cc::core::Scheduler::Target("clear while firing");
        auto *clearing = new TimerCallback([&](double) { timers.clear(); return true; });
        clearing->identity = 2;
        auto *removed = new TimerCallback([](double) { require(false, "clear left another timer runnable"); return true; });
        removed->identity = 3;
        timers.schedule(clearingTarget, clearing, 0, 0, 0, false);
        timers.schedule(clearingTarget, removed, 0, 0, 0, false);
        timers.tick(0);
        require(timers.tick(0.1) && TimerCallback::alive == 0, "clear retains and then releases only the firing timer");
    }
    {
        cc::SystemScheduler systems;
        std::string calls;
        using Phase = cc::core::System::Phase;
        auto *a = new TestSystem([&](Phase phase, double dt) {
            require(phase == Phase::UPDATE && dt == 1.0 / 61.0, "native system phase/dt");
            calls += 'a';
            return true;
        });
        auto *b = new TestSystem([&](Phase, double) { calls += 'b'; return true; });
        auto *c = new TestSystem([&](Phase, double) { calls += 'c'; return true; });
        a->setPriority(10.5);
        b->setPriority(10.5);
        c->setPriority(-1.5);
        a->addRef();
        b->addRef();
        c->addRef();
        systems.add(a);
        systems.add(b);
        systems.add(c);
        require(systems.run(Phase::UPDATE, 1.0 / 61.0) && calls == "abc", "native system stable priority order");
        a->callback = [&](Phase, double) { calls += 'a'; systems.remove(a); return true; };
        b->setPriority(0);
        c->setPriority(0);
        systems.sort();
        calls.clear();
        require(systems.run(Phase::UPDATE, 0) && calls == "ab", "native system live removal order");
        systems.clear();
        calls.clear();
        a->callback = [&](Phase, double) { calls += 'a'; systems.add(b); return true; };
        systems.add(a);
        require(systems.run(Phase::POST_UPDATE, 0) && calls == "ab", "native system live addition");
        systems.clear();
        a->callback = [&](Phase, double) { systems.clear(); require(TestSystem::alive == 3, "system lost during clear callback"); return false; };
        systems.add(a);
        systems.add(c);
        require(!systems.run(Phase::UPDATE, 0) && systems.getSystems().empty(), "failed system aborts phase and supports clear");
        a->release();
        b->release();
        c->release();
        require(TestSystem::alive == 0, "native system ownership leaked");
        auto *sole = new TestSystem([&](Phase, double) { systems.clear(); require(TestSystem::alive == 1, "sole system lost during callback"); return true; });
        systems.add(sole);
        require(systems.run(Phase::UPDATE, 0) && TestSystem::alive == 0, "current system retained until callback returns");
    }
    auto *transformed = new cc::Node("unwrapped native transform");
    transformed->addRef();
    transformed->setPosition(1, 2, 3);
    auto *mirror = transformed->getScriptTransformState();
    require(mirror->values[0] == 1 && mirror->values[6] == 1 && mirror->values[7] == 1, "initialize transform mirror without VM");
    mirror->addRef(); // Simulate a retained script buffer.
    transformed->setPosition(4, 5, 6);
    require(mirror->values[0] == 4 && mirror->values[2] == 6, "native position mirror update");
    mirror->values[0] = 12.3456789012345;
    transformed->setPositionInternal(12.3456789012345F, 5, 6, true);
    require(mirror->values[0] == 12.3456789012345 && transformed->getPosition().x == 12.3456789012345F, "JS precision and authoritative transform separation");
    transformed->release();
    require(mirror->values[0] == 12.3456789012345, "transform buffer survives Node destruction");
    mirror->release();
    cc::RuntimeEventTarget events;
    std::string trace;
    on(events, "change", 1, [&] {
        trace += 'a';
        events.off("change", 2, 1);
        on(events, "change", 4, [&] { trace += 'd'; return true; });
        return true;
    });
    on(events, "change", 2, [&] { trace += 'b'; return true; });
    on(events, "change", 3, [&] { trace += 'c'; return true; });
    on(events, "change", 1, [&] { trace += 'x'; return true; });
    require(Listener::alive == 3, "duplicate listener leaked");
    require(events.emit("change") && trace == "ac", "dispatch mutation snapshot");
    trace.clear();
    require(events.emit("change") && trace == "adc", "CallbacksInvoker fast removal order");
    events.clear();
    require(Listener::alive == 0 && !events.has("change"), "clear ownership");

    on(
        events, "nested", 1, [&] { trace += 'o'; return events.emit("nested"); }, true);
    on(
        events, "nested", 2, [&] { trace += 'n'; return true; }, false, 2);
    trace.clear();
    require(events.emit("nested") && trace == "onn", "once removed before reentrant dispatch");
    events.removeTarget(2);
    require(Listener::alive == 0, "target removal ownership");

    on(events, "clear", 1, [&] { events.clear(); return true; });
    on(events, "clear", 2, [&] { require(false, "clear during dispatch failed"); return true; });
    require(events.emit("clear") && Listener::alive == 0, "clear during dispatch ownership");
    on(events, "error", 1, [] { return false; });
    on(events, "error", 2, [] { require(false, "dispatch continued after failure"); return true; });
    require(!events.emit("error"), "failure status");
    events.clear();
    require(Listener::alive == 0, "failure cleanup ownership");
    {
        cc::RuntimeEventTarget interrupted(true);
        std::string order;
        on(interrupted, "error-order", 1, [] { return false; });
        on(interrupted, "error-order", 2, [&] { order += 'b'; return true; });
        on(interrupted, "error-order", 3, [&] { order += 'c'; return true; });
        require(!interrupted.emit("error-order"), "interrupted Node-style dispatch");
        interrupted.off("error-order", 1, 1);
        require(interrupted.emit("error-order") && order == "bc", "failed Node emit retains cancellation holes like TS");
        interrupted.clear();
        order.clear();
        on(interrupted, "error-order", 1, [] { return true; });
        on(interrupted, "error-order", 2, [&] { order += 'b'; return true; });
        on(interrupted, "error-order", 3, [&] { order += 'c'; return true; });
        interrupted.off("error-order", 1, 1);
        require(interrupted.emit("error-order") && order == "cb", "full clear resets interrupted cancellation state");
        interrupted.clear();
    }
    require(Listener::alive == 0, "interrupted listener ownership");
    auto *root = new cc::Node("root");
    root->addRef();
    auto *parent = new cc::Node("parent");
    parent->addRef();
    auto *child = new cc::Node("target");
    child->addRef();
    auto *other = new cc::Node("other root");
    other->addRef();
    root->addChild(parent);
    parent->addChild(child);
    cc::NodeEvent event;
    event.type = "input";
    event.bubbles = true;
    auto listen = [&](cc::Node *node, bool capture, uint64_t id, char letter, cc::NodeEvent::Phase phase) {
        on(node->getRuntimeEventProcessor()->listeners(capture), "input", id, [&, node, letter, phase] {
            require(event.target == child && event.currentTarget == node && event.phase == phase, "propagation target/phase");
            if (phase == cc::NodeEvent::Phase::CAPTURING) require(event.capturingTargets && event.capturingTargets->size() == 2, "capture path payload");
            trace += letter;
            return true;
        });
    };
    using Phase = cc::NodeEvent::Phase;
    listen(root, true, 1, 'a', Phase::CAPTURING);
    listen(parent, true, 2, 'b', Phase::CAPTURING);
    listen(child, true, 3, 'c', Phase::AT_TARGET);
    listen(child, false, 4, 'd', Phase::AT_TARGET);
    listen(parent, false, 5, 'e', Phase::BUBBLING);
    listen(root, false, 6, 'f', Phase::BUBBLING);
    trace.clear();
    require(child->getRuntimeEventProcessor()->dispatch(event) && trace == "abcdef", "capture/target/bubble order");
    parent->getRuntimeEventProcessor()->listeners(true).clear();
    root->getRuntimeEventProcessor()->listeners(true).clear();
    child->getRuntimeEventProcessor()->listeners(true).clear();
    on(child->getRuntimeEventProcessor()->listeners(true), "input", 7, [&] { trace += 'x'; event.stopPropagationImmediate(); return true; });
    on(child->getRuntimeEventProcessor()->listeners(true), "input", 8, [&] { trace += 'y'; return true; });
    event.propagationStopped = event.propagationImmediateStopped = false;
    trace.clear();
    require(child->getRuntimeEventProcessor()->dispatch(event) && trace == "xy", "immediate stop at target capture boundary");
    child->getRuntimeEventProcessor()->listeners(true).clear();
    on(child->getRuntimeEventProcessor()->listeners(true), "input", 9, [&] { child->setParent(other); return true; });
    listen(other, false, 10, 'g', Phase::BUBBLING);
    event.propagationStopped = event.propagationImmediateStopped = false;
    trace.clear();
    require(child->getRuntimeEventProcessor()->dispatch(event) && trace == "dg", "recompute bubble path after reparent");
    child->getRuntimeEventProcessor()->clear();
    on(child->getRuntimeEventProcessor()->listeners(false), "input", 11, [&] { child->removeFromParent(); return true; });
    event.propagationStopped = event.propagationImmediateStopped = false;
    require(child->getRuntimeEventProcessor()->dispatch(event), "target retained through dispatch removal");
    child->release();
    parent->release();
    root->release();
    other->release();
    require(Listener::alive == 0, "node event listener ownership");
    auto *singleOwner = new cc::Node("sole parent owner");
    singleOwner->addRef();
    auto *ephemeral = new cc::Node("removed in callback");
    singleOwner->addChild(ephemeral);
    on(ephemeral->getRuntimeEventProcessor()->listeners(false), "remove", 12, [ephemeral] {
        ephemeral->removeFromParent();
        require(ephemeral->getName() == "removed in callback", "native target lost during dispatch");
        return true;
    });
    cc::NodeEvent removing;
    removing.type = "remove";
    require(ephemeral->getRuntimeEventProcessor()->dispatch(removing), "dispatch releases its sole retained target");
    require(Listener::alive == 0, "dispatch target reference leaked");
    auto *emitting = new cc::Node("emit target");
    singleOwner->addChild(emitting);
    on(emitting->getRuntimeEventProcessor()->listeners(false), "emit-remove", 13, [emitting] {
        emitting->removeFromParent();
        require(emitting->getName() == "emit target", "native emit target lost during callback");
        return true;
    });
    require(emitting->getRuntimeEventProcessor()->emit("emit-remove"), "native emit retains its owner");
    require(Listener::alive == 0, "native emit target reference leaked");
    singleOwner->release();
    auto *ancestor = new cc::Node("surviving ancestor");
    ancestor->addRef();
    auto *destroyedParent = new cc::Node("destroyed parent");
    ancestor->addChild(destroyedParent);
    auto *destroyedTarget = new cc::Node("destroyed target");
    destroyedTarget->addRef();
    destroyedParent->addChild(destroyedTarget);
    std::string destructionTrace;
    on(ancestor->getRuntimeEventProcessor()->listeners(true), "destroy-ancestor", 14, [&] {
        destructionTrace += "capture;";
        destroyedParent->destroyImmediate();
        return true;
    });
    on(ancestor->getRuntimeEventProcessor()->listeners(false), "destroy-ancestor", 15, [&] {
        destructionTrace += "bubble;";
        return true;
    });
    cc::NodeEvent destroyedEvent;
    destroyedEvent.type = "destroy-ancestor";
    destroyedEvent.bubbles = true;
    require(destroyedTarget->getRuntimeEventProcessor()->dispatch(destroyedEvent), "destruction retains the active propagation ancestry");
    require(destructionTrace == "capture;bubble;" && !destroyedTarget->getParent(), "destroyed ancestors preserve propagation without stale parent links");
    destroyedTarget->release();
    ancestor->release();
    require(Listener::alive == 0, "active destruction ancestry leaked");
    {
        auto *director = cc::Director::getInstance();
        director->shutdown();
        cc::ComponentScheduler components;
        int compatibilityInput = 0;
        static int *compatibilityCalls;
        compatibilityCalls = &compatibilityInput;
        const auto fallback = +[](cc::Director::Stage stage, double) {
            if (stage == cc::Director::Stage::INPUT) ++*compatibilityCalls;
            return true;
        };
        director->initialize(&components, fallback);
        std::string phases;
        on(director->getEvents(), "director_begin_frame", 1, [&] { phases += 'b'; return true; });
        on(director->getEvents(), "director_before_update", 2, [&] { phases += 'u'; return true; });
        inputFrame = [&] { phases += 'i'; return true; };
        director->setInputFrame([] { return inputFrame(); });
        director->tick(0.25);
        require(phases == "biu" && compatibilityInput == 0 && director->getTotalFrames() == 1, "native input occupies the original stage once");
        phases.clear();
        inputFrame = [&] { phases += 'i'; return false; };
        director->tick(0.25);
        require(phases == "bi" && director->getTotalFrames() == 1, "failed input aborts this frame before update");
        phases.clear();
        inputFrame = [&] { phases += 'i'; return true; };
        director->pause();
        director->tick(0.25);
        require(phases == "bi" && director->getTotalFrames() == 2, "paused frames still process native input");
        director->setInputFrame(nullptr);
        director->resume();
        phases.clear();
        director->tick(0.25);
        require(phases == "bu" && compatibilityInput == 1, "input fallback remains available without the native adapter");
        director->setInputFrame([] { require(false, "stale input callback survived shutdown"); return false; });
        director->shutdown();
        director->initialize(&components, fallback);
        director->tick(0.25);
        require(compatibilityInput == 2, "VM reinitialization restores the compatibility stage");
        director->shutdown();
        inputFrame = {};
        compatibilityCalls = nullptr;
    }
    std::puts("NATIVE_RUNTIME_EVENTS_OK");
}
