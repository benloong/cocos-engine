/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include <cstdio>
#include <cstdlib>
#include <string>
#include "core/Director.h"
#include "core/Root.h"
#include "core/component/ComponentScheduler.h"
#include "core/component/NodeActivator.h"
#include "core/component/ScriptComponent.h"
#include "core/data/DeferredDestroy.h"
#include "core/scene-graph/Node.h"

int cocos_main(int, const char **) { return 0; }
namespace {
using Cleanup = cc::deferred::Cleanup;
using Hook = cc::Component::Hook;
std::string calls;
bool failing{false};
Cleanup failedStage{Cleanup::TIMERS};
Hook failedHook{Hook::PRELOAD};
cc::Node *failedNode{nullptr};
bool failReleaseNode{false};
void check(bool value, const char *label) {
    if (!value) {
        std::fprintf(stderr, "CLEANUP_RESULT_CONTRACT_FAILED %s\n", label);
        std::abort();
    }
}
bool componentCleanup(cc::Component *, Cleanup stage, cc::Node *) {
    calls += char('0' + static_cast<int>(stage));
    return !failing || stage != failedStage;
}
bool activate(cc::ScriptComponent *, Hook hook, bool) {
    if (hook == Hook::DISABLE || hook == Hook::DESTROY) calls += hook == Hook::DISABLE ? 'D' : 'X';
    return !failing || hook != failedHook;
}
const cc::deferred::Callbacks callbacks{
    componentCleanup,
    [](cc::Node *node) { calls += 'N'; return node != failedNode || failReleaseNode; },
    [](cc::Node *node) { calls += 'R'; return node != failedNode || !failReleaseNode; },
};
class ObjectProbe final : public cc::CCObject {
public:
    bool completed{false};
    unsigned entered{0};

private:
    bool onPreDestroy() override {
        ++entered;
        return completed;
    }
};
void objectContract() {
    cc::deferred::install(nullptr);
    cc::IntrusivePtr<ObjectProbe> first(new ObjectProbe());
    cc::IntrusivePtr<ObjectProbe> second(new ObjectProbe());
    second->completed = true;
    check(first->destroy() && second->destroy(), "native objects queued");
    const auto refs = first->getRefCount();
    check(!cc::deferred::flush(), "native pre-destroy failure propagates");
    check(first->isValid() && second->isValid() && first->entered == 1 && second->entered == 0, "failed native commit stops before peer");
    check(first->getRefCount() == refs, "failed queue preserves its owning reference");
    cc::Root root(nullptr);
    check(!root.frameMove(0.1F, 1), "Root stops at failed cleanup before uninitialized render work");
    first->completed = true;
    check(cc::deferred::flush() && !first->isValid() && !second->isValid(), "native queued cleanup retries");
    check(first->getRefCount() + 1 == refs, "successful commit releases exactly one queue reference");
    cc::deferred::install(&callbacks);
}
void componentContract() {
    for (int test = 0; test < 5; ++test) {
        cc::Node host("cleanup component");
        cc::NodeActivator activator({[](cc::Component *, bool) { return true; }, [](cc::Node *, bool) { return true; }});
        cc::NodeActivator::setRuntime(&activator);
        auto *script = host.addScriptComponent("cleanup", Hook::DISABLE | Hook::DESTROY);
        cc::IntrusivePtr<cc::ScriptComponent> lifetime(script);
        check(activator.activateNode(&host, true), "cleanup receiver activated");
        failedStage = test < 3 ? static_cast<Cleanup>(test) : static_cast<Cleanup>(-1);
        failedHook = test == 3 ? Hook::DISABLE : test == 4 ? Hook::DESTROY
                                                           : Hook::PRELOAD;
        calls.clear();
        failing = true;
        check(!script->destroyImmediate() && script->isValid(), "failed cleanup leaves completion uncommitted");
        const char *expected[]{"0", "0DX1", "0DX12", "0D", "0DX"};
        check(calls == expected[test], "failure stops at the exact cleanup boundary");
        failing = false;
        calls.clear();
        check(script->destroyImmediate() && !script->isValid() && !script->getNode(), "component can complete after failed cleanup");
        check(lifetime->getRefCount() == 1, "component ownership released once");
        cc::NodeActivator::setRuntime(nullptr);
    }
}
void nodeContract() {
    for (bool release : {false, true}) {
        cc::IntrusivePtr<cc::Node> node(new cc::Node("failed node cleanup"));
        failedNode = node.get();
        failReleaseNode = release;
        calls.clear();
        check(!node->destroyImmediate() && node->isValid(), "node cleanup failure leaves valid object");
        check(calls == (release ? "NR" : "N"), "node failure stops before following cleanup");
        failedNode = nullptr;
        check(node->destroyImmediate() && !node->isValid(), "Destroying flag does not block retry after failure");
    }
    cc::IntrusivePtr<cc::Node> parent(new cc::Node("parent cleanup"));
    cc::IntrusivePtr<cc::Node> child(new cc::Node("child cleanup"));
    child->setParent(parent.get());
    failedNode = child.get();
    failReleaseNode = false;
    calls.clear();
    const auto childRefs = child->getRefCount();
    check(!parent->destroyImmediate() && parent->isValid() && child->isValid(), "child failure aborts parent completion");
    check(child->getRefCount() == childRefs, "child snapshot releases temporary ownership on failure");
    failedNode = nullptr;
    check(parent->destroyImmediate() && !parent->isValid() && !child->isValid(), "failed subtree retries");
    cc::Node legacy("legacy hook result");
    check(!legacy.onPreDestroy() && legacy.isValid(), "legacy root hook still returns destroy-by-parent payload");
}
void fifoContract() {
    calls.clear();
    bool fail = true, appended = false;
    cc::deferred::enqueueScript([&] {
        calls += 'A';
        if (!appended) {
            appended = true;
            cc::deferred::enqueueScript([] { calls += 'C'; return true; });
        }
        return !fail;
    });
    cc::deferred::enqueueScript([] { calls += 'B'; return true; });
    check(!cc::deferred::flush() && calls == "A", "failed script commit stops before peer");
    fail = false;
    calls.clear();
    check(cc::deferred::flush() && calls == "ABC", "failed FIFO precedes newly queued work");
    calls.clear();
    check(cc::deferred::flush() && calls.empty(), "completed FIFO is drained once");
}
void nestedFlushContract() {
    cc::IntrusivePtr<ObjectProbe> later(new ObjectProbe());
    later->completed = true;
    unsigned entered = 0;
    cc::deferred::enqueueScript([&] {
        if (++entered == 1) {
            check(later->destroy(), "callback queues native peer");
            check(cc::deferred::flush(), "nested flush completes its own batch");
            check(!later->isValid(), "nested flush sees peer queued by outer callback");
        }
        return true;
    });
    check(cc::deferred::flush() && entered == 2, "nested flush reenters current script before completion");
    check(cc::deferred::flush() && entered == 2 && later->getRefCount() == 1, "nested drains release queue ownership once");
}
void failedParentLifetimeContract() {
    class Parent final : public cc::Node {
    public:
        explicit Parent(bool &released) : _released(released) {}
        ~Parent() override { _released = true; }

    private:
        bool &_released;
    };
    const cc::deferred::Callbacks lifetimeCallbacks{
        componentCleanup,
        [](cc::Node *node) { return node != failedNode; },
        [](cc::Node *node) { node->destruct(); return true; },
    };
    cc::deferred::install(&lifetimeCallbacks);
    for (bool reparent : {false, true}) {
        bool released = false;
        cc::IntrusivePtr<Parent> parent(new Parent(released));
        auto *original = parent.get();
        cc::IntrusivePtr<cc::Node> child(new cc::Node("failed detached child"));
        child->setParent(parent.get());
        failedNode = child.get();
        check(!child->destroyImmediate() && parent->getChildren().empty(), "failed node detached before its event");
        check(child->getParent() == original && parent->getRefCount() == 2, "failed node retains its observable parent exactly once");
        if (reparent) {
            child->setParent(nullptr);
            check(parent->getRefCount() == 1, "explicit reparent releases the detached parent reference");
            child->setParent(parent.get());
            check(parent->getRefCount() == 1, "reattaching does not create a parent/child ownership cycle");
            parent.reset();
            check(released && child->getParent() == nullptr, "parent can be physically released after reattachment");
        } else {
            parent.reset();
            check(!released && child->getParent() == original, "pending failed cleanup keeps parent alive after owner release");
            failedNode = nullptr;
            check(child->destroyImmediate() && !child->isValid() && released && !child->getParent(), "retry commits then releases retained parent");
        }
        failedNode = nullptr;
    }
    cc::deferred::install(&callbacks);
}
void detachedAdapterContract() {
    cc::Node host("VM already detached");
    auto *script = host.addScriptComponent("detached", Hook::DESTROY);
    cc::IntrusivePtr<cc::ScriptComponent> lifetime(script);
    script->_objFlags |= cc::CCObject::Flags::IS_ON_LOAD_CALLED;
    check(script->destroy() && cc::CCObject::deferredDestroy(), "detached VM permits native-only cleanup");
    check(!script->isValid() && script->getRefCount() == 1, "detached adapter does not strand queued ownership");
}
void scriptOverrideOwnership() {
    auto overrides = callbacks;
    overrides.scriptPreDestroy = [](cc::Component *, bool &handled) {
        handled = true;
        return true;
    };
    cc::deferred::install(&overrides);
    cc::IntrusivePtr<cc::Node> host(new cc::Node());
    cc::IntrusivePtr<cc::ScriptComponent> script(host->addScriptComponent("no-super"));
    check(script->destroyImmediate() && !script->isValid() && !script->getNode(), "field cleanup completes when super is skipped");
    check(host->getComponents().size() == 1 && script->getRefCount() == 2, "retained Node owns skipped base slot");
    check(host->destroyImmediate() && host->getComponents().empty() && script->getRefCount() == 1, "logical Node destruction releases the slot once");
    cc::deferred::install(&callbacks);
}
void directorContract() {
    cc::ComponentScheduler scheduler;
    auto *director = cc::Director::getInstance();
    director->shutdown();
    static unsigned postUpdates = 0;
    director->initialize(&scheduler, [](cc::Director::Stage stage, double) {
        if (stage == cc::Director::Stage::SYSTEMS_POST_UPDATE) {
            ++postUpdates;
            return false;
        }
        return true;
    });
    director->startAnimation();
    director->resume();
    bool completed = false;
    unsigned commits = 0;
    cc::deferred::install(&callbacks);
    cc::deferred::enqueueScript([&] { ++commits; return completed; });
    const auto frames = director->getTotalFrames();
    check(!director->tick(0.1) && commits == 1 && !postUpdates && director->getTotalFrames() == frames, "Director returns failed cleanup before post-update/frame completion");
    completed = true;
    check(!director->tick(0.1) && commits == 2 && postUpdates == 1, "cleanup recovery reaches next stage and preserves its failure result");
    director->stopAnimation();
    check(director->tick(0.1) && commits == 2, "stopped Director is an intentional no-op");
    director->shutdown();
    cc::deferred::install(nullptr);
}
} // namespace
int main() {
    cc::deferred::install(&callbacks);
    cc::ScriptComponent::setActivationCallback(activate);
    objectContract();
    componentContract();
    nodeContract();
    failedParentLifetimeContract();
    fifoContract();
    nestedFlushContract();
    cc::ScriptComponent::setActivationCallback(nullptr);
    cc::deferred::install(nullptr);
    detachedAdapterContract();
    scriptOverrideOwnership();
    directorContract();
    std::puts("CLEANUP_RESULT_CONTRACT_OK object=1 component=5 node=3 failedParent=2 fifo=1 detached=1 director=1 VM=not-started");
}
