/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include <cstdio>
#include <cstdlib>
#include <functional>
#include <string>
#include "core/event/RuntimeEventTarget.h"
#include "core/scene-graph/Node.h"
#include "core/scene-graph/NodeEventProcessor.h"
#include "core/scene-graph/NodeScriptTransformState.h"
#include "core/SystemScheduler.h"

int cocos_main(int, const char **) { return 0; }

namespace {
void require(bool condition, const char *message) {
    if (!condition) { std::fprintf(stderr, "%s\n", message); std::abort(); }
}
struct Listener final : cc::RuntimeEventTarget::Listener {
    explicit Listener(std::function<bool()> fn) : run(std::move(fn)) { ++alive; }
    ~Listener() override { --alive; }
    bool invoke(const cc::RuntimeEventTarget::Event &) override { return run(); }
    std::function<bool()> run;
    static int alive;
};
int Listener::alive{0};
struct TestSystem final : cc::core::System {
    explicit TestSystem(std::function<bool(Phase, double)> callback) : callback(std::move(callback)) { ++alive; }
    ~TestSystem() override { --alive; }
    bool invoke(Phase phase, double dt) override { return callback(phase, dt); }
    std::function<bool(Phase, double)> callback;
    static int alive;
};
int TestSystem::alive{0};
void on(cc::RuntimeEventTarget &events, const char *name, uint64_t id, std::function<bool()> callback, bool once = false, uint64_t target = 1) {
    auto *listener = new Listener(std::move(callback));
    listener->addRef();
    listener->callback = id;
    listener->target = target;
    listener->once = once;
    events.on(name, listener);
    listener->release();
}
}
int main() {
    {
        cc::SystemScheduler systems;
        std::string calls;
        using Phase = cc::core::System::Phase;
        auto *a = new TestSystem([&](Phase phase, double dt) {
            require(phase == Phase::UPDATE && dt == 1.0 / 61.0, "native system phase/dt");
            calls += 'a'; return true;
        });
        auto *b = new TestSystem([&](Phase, double) { calls += 'b'; return true; });
        auto *c = new TestSystem([&](Phase, double) { calls += 'c'; return true; });
        a->setPriority(10.5); b->setPriority(10.5); c->setPriority(-1.5);
        a->addRef(); b->addRef(); c->addRef();
        systems.add(a); systems.add(b); systems.add(c);
        require(systems.run(Phase::UPDATE, 1.0 / 61.0) && calls == "abc", "native system stable priority order");
        a->callback = [&](Phase, double) { calls += 'a'; systems.remove(a); return true; };
        b->setPriority(0); c->setPriority(0); systems.sort(); calls.clear();
        require(systems.run(Phase::UPDATE, 0) && calls == "ab", "native system live removal order");
        systems.clear(); calls.clear();
        a->callback = [&](Phase, double) { calls += 'a'; systems.add(b); return true; };
        systems.add(a);
        require(systems.run(Phase::POST_UPDATE, 0) && calls == "ab", "native system live addition");
        systems.clear();
        a->callback = [&](Phase, double) { systems.clear(); require(TestSystem::alive == 3, "system lost during clear callback"); return false; };
        systems.add(a); systems.add(c);
        require(!systems.run(Phase::UPDATE, 0) && systems.getSystems().empty(), "failed system aborts phase and supports clear");
        a->release(); b->release(); c->release();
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

    on(events, "nested", 1, [&] { trace += 'o'; return events.emit("nested"); }, true);
    on(events, "nested", 2, [&] { trace += 'n'; return true; }, false, 2);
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
    auto *root = new cc::Node("root"); root->addRef();
    auto *parent = new cc::Node("parent"); parent->addRef();
    auto *child = new cc::Node("target"); child->addRef();
    auto *other = new cc::Node("other root"); other->addRef();
    root->addChild(parent); parent->addChild(child);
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
    child->release(); parent->release(); root->release(); other->release();
    require(Listener::alive == 0, "node event listener ownership");
    auto *singleOwner = new cc::Node("sole parent owner"); singleOwner->addRef();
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
    std::puts("NATIVE_RUNTIME_EVENTS_OK");
}
