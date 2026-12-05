/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "core/input/PointerEventDispatcher.h"
#include "core/scene-graph/Node.h"
#include "core/scene-graph/NodeEventProcessor.h"
#include "2d/framework/UITransform.h"
#include <cstdio>
#include <cstdlib>
#include <functional>

int cocos_main(int, const char**) { return 0; }
namespace {
using Dispatcher = cc::PointerEventDispatcher;
void check(bool condition, const char* message) { if (!condition) { std::fprintf(stderr, "%s\n", message); std::abort(); } }
struct Processor final : Dispatcher::Processor {
    static int alive;
    bool mouse{true}, touch{true}, consumes{true}, pass{false};
    bool script{false};
    double priority{0};
    int cancellations{0};
    std::function<bool(Dispatcher::Event&, bool&)> callback;
    explicit Processor(cc::Node* node) : Dispatcher::Processor(node) { ++alive; }
    ~Processor() override { --alive; }
    bool accepts(bool isTouch, bool& result) override { result = isTouch ? touch : mouse; return true; }
    bool isScriptAdapter() const override { return script; }
    bool refreshPriority() override { cachedCameraPriority = priority; return true; }
    bool handle(Dispatcher::Event& event, bool, bool& handled) override {
        handled = consumes; event.preventSwallow = pass;
        return callback ? callback(event, handled) : true;
    }
    bool cancel(Dispatcher::Event&) override { ++cancellations; return true; }
    bool claimed(double id) { size_t index = 0; bool found = false; check(claims(Dispatcher::Claim::FIND, id, index, found), "claim query"); return found; }
};
int Processor::alive{0};
struct Arena {
    Dispatcher dispatcher;
    std::vector<cc::Node*> nodes;
    std::vector<Processor*> processors;
    cc::Node* root;
    Arena() { root = node(nullptr, "root"); }
    ~Arena() {
        dispatcher.clear();
        for (auto* value : processors) value->release();
        for (auto it = nodes.rbegin(); it != nodes.rend(); ++it) (*it)->release();
    }
    cc::Node* node(cc::Node* parent, const char* name) {
        auto* value = new cc::Node(name); value->addRef(); nodes.push_back(value);
        if (parent) parent->addChild(value);
        value->addComponent<cc::UITransform>(); value->setActiveInHierarchy(true); value->getRuntimeEventProcessor()->setEnabled(true);
        return value;
    }
    Processor* processor(cc::Node* owner, bool add = true) {
        auto* value = new Processor(owner); value->addRef(); processors.push_back(value);
        if (add) dispatcher.add(value); return value;
    }
    bool send(const char* type, double id = 0) {
        Dispatcher::Event event; event.type = type; event.touchId = id;
        bool next = true; check(dispatcher.dispatch(event, next), "dispatch failed"); return next;
    }
};
void orderAndMutation() {
    Arena arena;
    auto* a = arena.processor(arena.node(arena.root, "a"));
    auto* b = arena.processor(arena.node(arena.root, "b"));
    auto* c = arena.processor(arena.node(b->node(), "c"));
    std::string trace;
    for (auto* value : {a, b, c}) { value->pass = true; value->callback = [&, value](auto&, bool&) { trace += value->node()->getName(); return true; }; }
    check(!arena.send("mouse-down") && trace == "cba", "descendant and later sibling ordering");
    trace.clear(); a->priority = 10; arena.dispatcher.markDirty(); arena.send("mouse-down");
    check(trace == "acb", "camera priority precedes hierarchy");
    trace.clear(); a->script = true;
    {
        cc::RuntimeEventTarget::NativeDispatchScope nativeDispatch;
        check(!arena.send("mouse-down") && trace == "cb", "native pointer dispatch skips script processors and preserves native order");
    }
    a->script = false;
    trace.clear(); a->priority = 0; c->node()->getRuntimeEventProcessor()->setEnabled(false); b->node()->setSiblingIndex(0); arena.send("mouse-down");
    check(trace == "ab", "native revision invalidates order and disabled processor is skipped");
    trace.clear(); b->consumes = false; a->pass = false; arena.send("mouse-down");
    check(trace == "a", "default mouse swallowing");
    check(arena.send("keydown") && trace == "a", "unrelated input passes to next dispatcher");

    auto* added = arena.processor(arena.node(arena.root, "x"), false); added->pass = true;
    added->callback = [&](auto&, bool&) { trace += 'x'; return true; };
    a->pass = true; b->consumes = true; b->pass = true; bool changed = false;
    a->callback = [&](auto&, bool&) {
        trace += 'a';
        if (!changed) {
            changed = true; arena.dispatcher.remove(b); arena.dispatcher.add(added); arena.dispatcher.add(added);
            arena.dispatcher.remove(a); arena.dispatcher.add(a);
            check(arena.dispatcher.depth() == 1 && arena.dispatcher.list().size() == 3, "registration changed current dispatch list");
        }
        return true;
    };
    trace.clear(); arena.send("mouse-down"); check(trace == "ab", "pending removal still participates in current batch");
    trace.clear(); arena.send("mouse-down"); check(trace == "xa" && arena.dispatcher.list().size() == 3, "deferred add/remove/cancellation or duplicate handling");
}
void touchClaims() {
    cc::RuntimeEventTarget::NativeDispatchScope nativeDispatch;
    Arena arena;
    auto* lower = arena.processor(arena.node(arena.root, "lower"));
    auto* upper = arena.processor(arena.node(arena.root, "upper"));
    upper->pass = true; lower->pass = true;
    check(!arena.send("touch-start", 7) && upper->claimed(7) && lower->claimed(7), "preventSwallow permits multiple claims");
    upper->pass = false;
    check(!arena.send("touch-end", 7) && !upper->claimed(7) && !lower->claimed(7), "swallowed end removes lower claims");
    check(arena.send("touch-move", 7), "unclaimed move continues globally");
    upper->callback = [&](auto&, bool&) { upper->node()->getRuntimeEventProcessor()->setEnabled(false); return true; };
    check(!arena.send("touch-start", 8) && upper->cancellations == 1 && !upper->claimed(8), "disable during start cancels and clears claims");
    upper->node()->getRuntimeEventProcessor()->setEnabled(true); upper->callback = {};
    arena.send("touch-start", 9);
    upper->callback = [](auto& event, bool&) { event.type = "touch-cancel"; return true; };
    arena.send("touch-end", 9); check(!upper->claimed(9), "handler type mutation drives end/cancel release");
    // A native adapter reads the same captured touch's current identity after
    // a public touch handler changes it, rather than freezing it before sort.
    Dispatcher::Event event; event.type = "touch-start"; event.touchId = 11;
    event.readTouchId = [](auto& value) { value.touchId = 12; return true; };
    upper->callback = {}; bool next = true;
    check(arena.dispatcher.dispatch(event, next) && upper->claimed(12) && !upper->claimed(11), "touch identity read at claim time");
}
void reentryAndFailures() {
    Arena arena;
    auto* lower = arena.processor(arena.node(arena.root, "l"));
    auto* upper = arena.processor(arena.node(arena.root, "u"));
    lower->pass = upper->pass = true;
    std::string trace; bool nested = false;
    upper->callback = [&](auto&, bool&) {
        trace += 'u';
        if (!nested) { nested = true; arena.send("mouse-up"); check(arena.dispatcher.depth() == 1, "inner dispatch flushed outer depth"); }
        else check(arena.dispatcher.depth() == 2, "nested dispatch depth");
        return true;
    };
    lower->callback = [&](auto&, bool&) { trace += 'l'; return true; };
    arena.send("mouse-up"); check(trace == "uull" && arena.dispatcher.depth() == 0, "nested dispatch order");
    upper->callback = [&](auto&, bool&) { arena.dispatcher.remove(lower); return false; };
    Dispatcher::Event event; event.type = "mouse-down"; bool next = true;
    check(!arena.dispatcher.dispatch(event, next) && arena.dispatcher.depth() == 1, "failed handler must leave recovery to input dispatcher");
    arena.dispatcher.onThrowException(); check(arena.dispatcher.depth() == 0 && arena.dispatcher.list(2).size() == 1, "exception recovery changed pending removals");
    upper->callback = {}; arena.send("mouse-up"); check(arena.dispatcher.list().size() == 1, "next successful dispatch did not flush pending removal");
    upper->callback = [](auto&, bool&) { return false; };
    const auto references = upper->getRefCount();
    event.type = "mouse-up";
    check(!arena.dispatcher.dispatch(event, next) && upper->getRefCount() == references, "failed handler leaked its transient reference");
    arena.dispatcher.onThrowException();
}
void lifetimesAndDetachedTrees() {
    {
        Arena arena;
        auto* value = arena.processor(arena.node(arena.root, "native destroy"));
        value->node()->destroyImmediate();
        check(arena.dispatcher.list().empty() && !value->node()->getRuntimeEventProcessor()->getPointerDispatcher(), "native node destruction did not unregister input without a VM");
    }
    {
        Arena arena;
        auto* value = arena.processor(arena.node(arena.root, "destroy inside handler"));
        value->callback = [&](auto&, bool&) { value->node()->destroyImmediate(); return true; };
        arena.send("mouse-down");
        check(arena.dispatcher.list().empty() && !value->node()->getRuntimeEventProcessor()->getPointerDispatcher(), "native destruction did not flush its pending registration");
    }
    {
        Dispatcher dispatcher;
        auto* node = new cc::Node("last registry owner"); node->addRef(); node->getRuntimeEventProcessor()->setEnabled(true);
        auto* processor = new Processor(node);
        processor->callback = [&](auto&, bool&) { dispatcher.clear(); check(Processor::alive == 1 && processor->node() == node, "current handler lost its last owner"); return true; };
        dispatcher.add(processor);
        Dispatcher::Event event; event.type = "mouse-down"; bool next = true;
        check(dispatcher.dispatch(event, next) && Processor::alive == 0, "registry clear leaked current handler");
        node->release();
    }
    {
        Arena arena;
        auto* a = arena.processor(arena.node(arena.root, "a"));
        auto* otherRoot = arena.node(nullptr, "other root");
        auto* b = arena.processor(arena.node(otherRoot, "b"));
        a->pass = b->pass = true;
        check(!arena.send("mouse-down") && arena.dispatcher.list()[0] == a, "different detached roots have no finite sibling comparison");
    }
    {
        Arena arena; std::string trace;
        for (const auto* name : {"a", "b", "c"}) {
            auto* value = arena.processor(arena.node(arena.root, name)); value->node()->setActiveInHierarchy(false); value->pass = true;
            value->callback = [&, value](auto&, bool&) { trace += value->node()->getName(); return true; };
        }
        arena.send("mouse-down"); check(trace == "cba", "legacy ordering for explicitly enabled inactive processors");
        trace.clear(); arena.dispatcher.markDirty(); arena.send("mouse-down");
        check(trace == "abc", "invalid group must reverse the current order on each dirty sort");
    }
}
}
int main() {
    orderAndMutation(); check(Processor::alive == 0, "registry/node reference leak after mutation");
    touchClaims(); check(Processor::alive == 0, "touch claim reference leak");
    reentryAndFailures(); check(Processor::alive == 0, "failure reference leak");
    lifetimesAndDetachedTrees(); check(Processor::alive == 0, "registry lifetime leak");
    std::puts("NATIVE_POINTER_DISPATCHER_OK");
}
