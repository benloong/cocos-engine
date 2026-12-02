/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include <cstdio>
#include <cstdlib>
#include <functional>
#include <string>
#include "2d/framework/Canvas.h"
#include "2d/framework/UITransform.h"
#include "core/component/ComponentScheduler.h"
#include "core/component/NodeActivator.h"
#include "core/component/ScriptComponent.h"
#include "core/scene-graph/Node.h"
#include "core/scene-graph/NodeEventProcessor.h"

int cocos_main(int, const char **) { return 0; }
namespace {
using Hook = cc::Component::Hook;
using Result = cc::ComponentScheduler::BatchResult;
std::string calls;
Hook failedHook{Hook::PRELOAD};
bool failFrame{false};
bool reportAndContinue{false};
Result batchResult{Result::COMPLETED};
unsigned interruptions{0};
unsigned batches{0};
cc::ComponentScheduler *currentScheduler{nullptr};
bool cancelBatch{false};
bool failQuery{false};
bool resetQuery{false};
bool emptyQuery{false};
void check(bool value, const char *label) {
    if (!value) {
        std::fprintf(stderr, "CALLBACK_CONTRACT_FAILED %s\n", label);
        std::abort();
    }
}
bool activate(cc::ScriptComponent *component, Hook hook, bool batch) {
    calls += component->getScriptClassId();
    calls += ':' + std::to_string(hook) + ';';
    // A reported Web batch error is completed; an uncaught adapter failure
    // must stop without the core attempting to interpret a script value.
    return hook != failedHook || component->getScriptClassId() != "A" || (batch && reportAndContinue);
}
bool invoke(cc::ScriptComponent *component, Hook, double) {
    calls += component->getScriptClassId();
    return !failFrame || component->getScriptClassId() != "A";
}
Result batch(cc::Component *const *, size_t count, Hook, double) {
    check(count == 2, "same ordered script run");
    ++batches;
    if (cancelBatch) currentScheduler->reset();
    return batchResult;
}
bool interrupt(size_t &entered) {
    ++interruptions;
    entered = 0;
    return true;
}
bool query(const cc::ScriptComponent *component, uint8_t &hooks) {
    calls += "Q" + component->getScriptClassId();
    hooks = emptyQuery ? 0 : component->getLifecycleHooks();
    if (resetQuery) currentScheduler->reset();
    return !failQuery || component->getScriptClassId() != "A";
}
void hookQueryContract() {
    cc::ScriptComponent::setFrameCallbacks({query, invoke});
    for (bool empty : {false, true}) {
        cc::Node host("immediate query");
        cc::ComponentScheduler scheduler;
        currentScheduler = &scheduler;
        cc::NodeActivator activator({[](cc::Component *, bool) { return true; }, [](cc::Node *, bool) { return true; }});
        activator.setFrameScheduler(&scheduler);
        host.addScriptComponent("A", Hook::UPDATE);
        host.addScriptComponent("B", Hook::UPDATE);
        emptyQuery = empty;
        failQuery = !empty;
        calls.clear();
        check(activator.activateNode(&host, true) == empty, "query failure differs from successful empty mask");
        check(calls == (empty ? "QAQB" : "QA"), "failed query stops activation before peer lookup");
        calls.clear();
        check(scheduler.updatePhase(0.1) && calls.empty(), "failed or empty query registers no frame callback");
        scheduler.reset();
    }
    emptyQuery = false;
    for (bool reset : {false, true}) {
        cc::Node host("deferred query");
        cc::ComponentScheduler scheduler;
        currentScheduler = &scheduler;
        cc::NodeActivator activator({[](cc::Component *, bool) { return true; }, [](cc::Node *, bool) { return true; }});
        activator.setFrameScheduler(&scheduler);
        check(activator.activateNode(&host, true) && scheduler.startPhase(), "enter frame before deferring registration");
        auto *first = host.addScriptComponent("A", Hook::START | Hook::UPDATE);
        auto *second = host.addScriptComponent("B", Hook::START | Hook::UPDATE);
        check(activator.activateComponent(first) && activator.activateComponent(second), "deferred enables do not query yet");
        failQuery = true;
        resetQuery = reset;
        calls.clear();
        check(!scheduler.lateUpdatePhase(0.1) && calls == "QA", "deferred query failure stops before peers and starts");
        failQuery = resetQuery = false;
        calls.clear();
        check(scheduler.startPhase(), "query can recover at next registration boundary");
        check(calls == (reset ? "" : "QAQBAB"), "pending entries survive failure unless lookup reset the generation");
        calls.clear();
        check(scheduler.updatePhase(0.1) && calls == (reset ? "" : "AB"), "recovered callbacks registered once");
        scheduler.reset();
    }
    cc::ScriptComponent::setFrameCallbacks({});
}
void directMountContract() {
    using Flags = cc::CCObject::Flags;
    cc::NodeActivator activator({[](cc::Component *, bool) { return true; }, [](cc::Node *, bool) { return true; }});
    cc::NodeActivator::setRuntime(&activator);
    for (auto hook : {Hook::PRELOAD, Hook::LOAD, Hook::ENABLE}) {
        cc::Node host("direct activation");
        check(activator.activateNode(&host, true), "activate empty host");
        failedHook = hook;
        calls.clear();
        check(!host.addScriptComponent("A", hook), "direct creation reports the failed activation");
        auto *component = host.getScriptComponent("A");
        check(component && component->getNode() == &host && component->getRefCount() == 1 &&
                  host.getComponents().size() == 1 && activator.getActivationDepth() == 0,
              "failed direct activation leaves exactly the Node's mounted claim");
        check(calls == "A:" + std::to_string(hook) + ";" &&
                  !!(component->_objFlags & Flags::IS_PRELOAD_STARTED) &&
                  !!(component->_objFlags & Flags::IS_ON_LOAD_STARTED) == (hook != Hook::PRELOAD) &&
                  !!(component->_objFlags & Flags::IS_ON_LOAD_CALLED) == (hook == Hook::ENABLE) &&
                  !(component->_objFlags & Flags::IS_ON_ENABLE_CALLED),
              "failed direct hook stops before later lifecycle flags");
        failedHook = Hook::DESTROY;
        calls.clear();
        check(activator.activateNode(&host, false) && activator.activateNode(&host, true), "reactivate after direct failure");
        check(calls == (hook == Hook::ENABLE ? "A:" + std::to_string(hook) + ";" : "") &&
                  host.getScriptComponent("A") == component && !!(component->_objFlags & Flags::IS_ON_ENABLE_CALLED),
              "retry uses the mounted instance and preserves one-shot hook state");
    }
    cc::NodeActivator::setRuntime(nullptr);
}

struct AddedListener final : cc::RuntimeEventTarget::Listener {
    std::function<bool(cc::Component *)> receive;
    bool invoke(const cc::RuntimeEventTarget::Event &event) override {
        auto *object = std::get_if<cc::CCObject *>(&event.arguments[0]);
        check(object && cc::CCObject::cast<cc::Component>(*object), "component-added carries a live Component");
        return receive(static_cast<cc::Component *>(*object));
    }
};
void componentAddedContract() {
    cc::Node host("direct add notifications");
    cc::NodeActivator activator({[](cc::Component *, bool) { return true; }, [](cc::Node *, bool) { return true; }});
    check(activator.activateNode(&host, true), "activate event host");
    cc::NodeActivator::setRuntime(&activator);
    cc::IntrusivePtr<AddedListener> listener(new AddedListener());
    listener->callback = 1;
    host.getRuntimeEventProcessor()->listeners(false).on("component-added", listener.get());
    listener->receive = [&](cc::Component *component) {
        auto *script = cc::Component::cast<cc::ScriptComponent>(component);
        check(script && host.getScriptComponent(script->getScriptClassId()) == component && component->getNode() == &host,
              "listener sees the mounted instance");
        calls += script->getScriptClassId();
        if (script->getScriptClassId() == "outer") return host.addScriptComponent("inner", Hook::LOAD) != nullptr;
        return script->getScriptClassId() != "failed";
    };
    calls.clear();
    check(!host.addScriptComponent("failed", Hook::LOAD) && calls == "failed" &&
              host.getScriptComponent("failed")->getRefCount() == 1,
          "failed notification retains the slot and skips activation");
    calls.clear();
    check(host.addScriptComponent("outer", Hook::LOAD) &&
              calls == "outerinnerinner:" + std::to_string(Hook::LOAD) + ";outer:" + std::to_string(Hook::LOAD) + ";",
          "reentrant addition activates the inner component before the outer one");
    listener->receive = [&](cc::Component *component) { return host.removeComponent(component); };
    check(!host.addScriptComponent("removed", Hook::LOAD) && !host.getScriptComponent("removed"), "listener can detach before activation");
    cc::NodeActivator::setRuntime(nullptr);

    cc::Node canvasHost("dependency notifications");
    canvasHost.getRuntimeEventProcessor()->listeners(false).on("component-added", listener.get());
    calls.clear();
    listener->receive = [&](cc::Component *component) {
        if (cc::Component::cast<cc::UITransform>(component)) {
            calls += "layout";
            check(!canvasHost.getComponent<cc::Canvas>(), "failed prerequisite precedes canvas insertion");
            return false;
        }
        check(component == canvasHost.getComponent<cc::Canvas>(), "only the public canvas announces its addition");
        calls += "canvas";
        return true;
    };
    check(!canvasHost.addComponent<cc::Canvas>() && canvasHost.getComponent<cc::UITransform>() &&
              !canvasHost.getComponent<cc::Canvas>() && calls == "layout",
          "dependency failure leaves only the layout mounted");
    check(canvasHost.addComponent<cc::Canvas>() && calls == "layoutcanvas", "retry reuses the layout and keeps the composed root silent");
}

void activationContract() {
    for (auto hook : {Hook::PRELOAD, Hook::LOAD, Hook::ENABLE}) {
        for (bool reported : {false, true}) {
            if (hook == Hook::ENABLE && reported) continue; // Web does not catch batch onEnable.
            cc::Node host("activation results");
            cc::NodeActivator activator({[](cc::Component *, bool) { return true; }, [](cc::Node *, bool) { return true; }});
            auto *first = host.addScriptComponent("A", Hook::PRELOAD | Hook::LOAD | Hook::ENABLE);
            host.addScriptComponent("B", Hook::PRELOAD | Hook::LOAD | Hook::ENABLE);
            failedHook = hook;
            reportAndContinue = reported;
            calls.clear();
            check(activator.activateNode(&host, true) == reported, "activation returns actual boundary result");
            if (hook == Hook::LOAD) {
                check(!!(first->_objFlags & cc::CCObject::Flags::IS_ON_LOAD_CALLED) == reported, "failed load does not commit its completion flag");
            }
            if (!reported) check(calls.find("B:" + std::to_string(hook)) == std::string::npos, "failure stops remaining same-stage receivers");
            check(activator.getActivationDepth() == (reported ? 0U : 1U), "only a completed batch pops its activation task");
            if (hook == Hook::ENABLE && !reported) {
                check(activator.activateNode(&host, false), "deactivation can cancel an interrupted task");
                failedHook = Hook::DESTROY;
                check(activator.activateNode(&host, true) && activator.getActivationDepth() == 1, "recovery completes its own task");
                check(first->getRefCount() == 2, "failed enable receiver is retained by its task and Node");
                activator.reset();
                check(activator.getActivationDepth() == 0 && first->getRefCount() == 1, "reset releases the retained activation task");
            }
        }
    }
    for (auto hook : {Hook::LOAD, Hook::ENABLE}) {
        cc::Node host("interrupted execution order groups");
        cc::NodeActivator activator({[](cc::Component *, bool) { return true; }, [](cc::Node *, bool) { return true; }});
        auto *failed = host.addScriptComponent("A", hook, 10);
        auto *zero = host.addScriptComponent("Z", hook, 0);
        auto *positive = host.addScriptComponent("P", hook, 1);
        auto *negative = host.addScriptComponent("N", hook, -5);
        auto *pending = host.addScriptComponent("B", hook, 20);
        failedHook = hook;
        reportAndContinue = false;
        calls.clear();
        check(!activator.activateNode(&host, true), "positive order group interrupts activation");
        const auto suffix = ":" + std::to_string(hook) + ";";
        check(calls == "N" + suffix + "Z" + suffix + "P" + suffix + "A" + suffix, "groups run in Web execution order up to the failure");
        check(negative->getRefCount() == 1 && zero->getRefCount() == 1, "completed execution order groups release their entries");
        check(positive->getRefCount() == 2 && failed->getRefCount() == 2 && pending->getRefCount() == 2, "interrupted group retains visited and pending entries");
        check(activator.activateNode(&host, false) && pending->getRefCount() == 1 && failed->getRefCount() == 2, "deactivation releases only pending inactive entries");
        activator.reset();
        check(positive->getRefCount() == 1 && failed->getRefCount() == 1, "reset releases interrupted group owners");
    }
    cc::Node host("reset from activation");
    cc::NodeActivator activator({[](cc::Component *, bool) { return true; }, [](cc::Node *, bool) { return true; }});
    host.addScriptComponent("A", Hook::ENABLE);
    host.addScriptComponent("B", Hook::ENABLE);
    cc::NodeActivator::setRuntime(&activator);
    cc::ScriptComponent::setActivationCallback([](cc::ScriptComponent *component, Hook, bool) {
        calls += component->getScriptClassId();
        if (component->getScriptClassId() == "A") cc::NodeActivator::getRuntime()->reset();
        return true;
    });
    calls.clear();
    check(activator.activateNode(&host, true) && calls == "AB" && activator.getActivationDepth() == 0, "reset clears the stack without invalidating the executing batch");
    cc::NodeActivator::setRuntime(nullptr);
    cc::ScriptComponent::setActivationCallback(activate);
}
void frameContract() {
    cc::Node host("frame results");
    cc::ComponentScheduler scheduler;
    currentScheduler = &scheduler;
    cc::NodeActivator activator({[](cc::Component *, bool) { return true; }, [](cc::Node *, bool) { return true; }});
    activator.setFrameScheduler(&scheduler);
    host.addScriptComponent("A", Hook::UPDATE | Hook::LATE_UPDATE);
    host.addScriptComponent("B", Hook::UPDATE | Hook::LATE_UPDATE);
    check(activator.activateNode(&host, true), "frame receivers activated");
    check(scheduler.startPhase(), "start admits update receivers");
    scheduler.setScriptBatch({batch, interrupt});
    calls.clear();
    interruptions = batches = 0;
    batchResult = Result::FAILED;
    check(!scheduler.updatePhase(0.25), "failed batch stops phase");
    check(batches == 1 && interruptions == 0 && calls.empty(), "failure neither polls script nor replays an item");
    batchResult = Result::UNAVAILABLE;
    check(scheduler.updatePhase(0.25), "unentered batch can fall back");
    check(calls == "AB", "individual fallback preserves order");
    calls.clear();
    failFrame = true;
    check(!scheduler.updatePhase(0.25) && calls == "A", "individual failure stops before peer");
    calls.clear();
    failFrame = false;
    batchResult = Result::COMPLETED;
    check(scheduler.updatePhase(0.25) && calls.empty(), "completed batch is not replayed");
    batchResult = Result::CANCELLED;
    cancelBatch = true;
    check(scheduler.updatePhase(0.25), "cancelled generation is not an exception");
    check(interruptions == 1, "reentrant reset polls once before cancellation result");
    cancelBatch = false;
    scheduler.reset();
    cc::Node startHost("failed start");
    auto *first = startHost.addScriptComponent("A", Hook::START);
    startHost.addScriptComponent("B", Hook::START);
    check(activator.activateNode(&startHost, true), "start receivers activated");
    failFrame = true;
    calls.clear();
    check(!scheduler.startPhase() && calls == "A", "start failure stops phase");
    check(!(first->_objFlags & cc::CCObject::Flags::IS_START_CALLED), "uncaught start failure leaves completion unset");
    failFrame = false;
    scheduler.reset();
}
void interruptionContract() {
    // The adapter can fail after a reentrant request. Even a nominally
    // completed outer adapter must then fail without replay or invalidation.
    static unsigned operation, invalidations;
    static bool mutationResult;
    static cc::Component *target;
    for (auto hook : {Hook::UPDATE, Hook::LATE_UPDATE}) {
        for (operation = 0; operation != 6; ++operation) {
            cc::Node host("interrupt result");
            cc::ComponentScheduler scheduler;
            currentScheduler = &scheduler;
            cc::NodeActivator activator({[](cc::Component *, bool) { return true; }, [](cc::Node *, bool) { return true; }});
            activator.setFrameScheduler(&scheduler);
            target = host.addScriptComponent("A", hook);
            host.addScriptComponent("B", hook);
            check(activator.activateNode(&host, true) && scheduler.startPhase(), "interruption receivers activated");
            check(scheduler.setScriptBatch({[](cc::Component *const *, size_t, Hook, double) {
                                                ++batches;
                                                switch (operation) {
                                                    case 0: mutationResult = currentScheduler->reset(); break;
                                                    case 1: mutationResult = currentScheduler->remove(target); break;
                                                    case 2: mutationResult = currentScheduler->enable(target); break;
                                                    case 3: mutationResult = currentScheduler->setScriptBatch({}); break;
                                                    case 4: mutationResult = currentScheduler->startPhase(); break;
                                                    default: mutationResult = currentScheduler->updatePhase(0.1); break;
                                                }
                                                return Result::COMPLETED;
                                            },
                                            [](size_t &entered) { ++interruptions; entered = 99; return false; },
                                            [] { ++invalidations; }}),
                  "install failing interruption adapter");
            calls.clear();
            invalidations = interruptions = batches = 0;
            const bool result = hook == Hook::UPDATE ? scheduler.updatePhase(0.1) : scheduler.lateUpdatePhase(0.1);
            check(!result && !mutationResult, "interruption failure reaches mutation and outer phase");
            check(batches == 1 && interruptions == 1 && invalidations == 0 && calls.empty(), "failure has no invalidation, peer query, poll or replay");
            check(!scheduler.hasActiveScriptRun(), "failed run no longer exposes its stack cursor");
            check(scheduler.setScriptBatch({}), "explicit recovery replaces callbacks after return");
            calls.clear();
            check((hook == Hook::UPDATE ? scheduler.updatePhase(0.1) : scheduler.lateUpdatePhase(0.1)) && calls == "AB", "failed mutation retained both owning queue entries");
            check(scheduler.reset(), "reset after explicit recovery");
        }
    }
}
} // namespace
int main() {
    cc::ScriptComponent::setActivationCallback(activate);
    directMountContract();
    componentAddedContract();
    activationContract();
    // No activation hooks in these frame-only receivers.
    cc::ScriptComponent::setFrameCallbacks({nullptr, invoke});
    frameContract();
    interruptionContract();
    hookQueryContract();
    cc::ScriptComponent::setFrameCallbacks({});
    cc::ScriptComponent::setActivationCallback(nullptr);
    std::printf("CALLBACK_CONTRACT_OK activation=5 frame=7 query=4 interruption=12 VM=not-started\n");
    return 0;
}
