/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include <cstdio>
#include <cstdlib>
#include <functional>
#include <string>
#include <vector>
#include "2d/components/Sprite.h"
#include "2d/framework/Toggle.h"
#include "2d/framework/ToggleContainer.h"
#include "bindings/jswrapper/SeApi.h"
#include "core/component/ComponentScheduler.h"
#include "core/component/NodeActivator.h"
#include "core/scene-graph/NodeEventProcessor.h"
#include "core/scene-graph/Scene.h"

int cocos_main(int, const char **) { return 0; }
namespace {
void check(bool value, const char *message) {
    if (!value) {
        std::fprintf(stderr, "TOGGLE_CORE_FAILED %s\n", message);
        std::abort();
    }
}
struct Listener final : cc::RuntimeEventTarget::Listener {
    explicit Listener(std::function<bool()> value) : run(std::move(value)) {}
    bool invoke(const cc::RuntimeEventTarget::Event &) override { return run(); }
    std::function<bool()> run;
};
void on(cc::RuntimeEventTarget &target, const char *type, std::function<bool()> action) {
    auto *listener = new Listener(std::move(action));
    listener->addRef();
    listener->callback = reinterpret_cast<uintptr_t>(listener);
    target.on(type, listener);
    listener->release();
}
cc::Node *child(cc::Node *parent, const char *name) {
    auto *node = new cc::Node(name);
    node->addRef();
    if (parent) parent->addChild(node);
    return node;
}
} // namespace
int main() {
    check(!se::ScriptEngine::getInstance()->isValid(), "no VM initialized");
    cc::ComponentScheduler scheduler;
    cc::NodeActivator runtime{{[](cc::Component *, bool) { return true; }, [](cc::Node *, bool) { return true; }}};
    runtime.setFrameScheduler(&scheduler);
    cc::NodeActivator::setRuntime(&runtime);
    auto *scene = new cc::Scene("native toggle core");
    scene->addRef();
    scene->load();
    auto *groupNode = child(scene, "group"), *firstNode = child(groupNode, "first"), *secondNode = child(groupNode, "second");
    auto *group = groupNode->addComponent<cc::ToggleContainer>();
    auto *first = firstNode->addComponent<cc::Toggle>(), *second = secondNode->addComponent<cc::Toggle>();
    auto *firstMark = child(firstNode, "first mark"), *secondMark = child(secondNode, "second mark");
    first->setCheckMark(firstMark->addComponent<cc::Sprite>());
    second->setCheckMark(secondMark->addComponent<cc::Sprite>());
    check(first->setIsCheckedWithoutNotify(false), "initial unchecked");
    check(runtime.activateNode(scene, true), "activate native toggle scene");
    scheduler.startPhase();
    check(group->getToggleItems().size() == 2 && group->activeToggles() == std::vector<cc::Toggle *>({second}), "group children and initial choice");
    check(!firstMark->isActive() && secondMark->isActive(), "native mark effects");
    std::vector<std::string> trace;
    on(firstNode->getRuntimeEventProcessor()->listeners(false), "toggle", [&] { trace.emplace_back(first->getIsChecked() ? "first:on" : "first:off"); return true; });
    on(secondNode->getRuntimeEventProcessor()->listeners(false), "toggle", [&] { trace.emplace_back(second->getIsChecked() ? "second:on" : "second:off"); return true; });
    on(first->getCheckHandlers(), "check", [&] { trace.emplace_back("first:handler"); return true; });
    on(second->getCheckHandlers(), "check", [&] { trace.emplace_back("second:handler"); return true; });
    on(group->getCheckHandlers(), "check", [&] { trace.emplace_back("group"); return true; });
    const auto sample = [&](const char *name) {
        std::printf("TOGGLE_PARITY {\"name\":\"%s\",\"checked\":[%s,%s],\"marks\":[%s,%s],\"events\":[", name,
                    first->getIsChecked() ? "true" : "false", second->getIsChecked() ? "true" : "false", firstMark->isActive() ? "true" : "false", secondMark->isActive() ? "true" : "false");
        for (size_t i = 0; i < trace.size(); ++i) std::printf("%s\"%s\"", i ? "," : "", trace[i].c_str());
        std::puts("]}");
    };
    sample("initial");
    check(first->setIsChecked(true), "switch first on");
    check(trace == std::vector<std::string>({"second:off", "second:handler", "group", "first:on", "first:handler"}), "group and toggle event order");
    check(firstMark->isActive() && !secondMark->isActive(), "switch updates both marks");
    sample("switch");
    trace.clear();
    check(first->setIsChecked(false) && first->getIsChecked(), "last choice cannot switch off");
    check(trace == std::vector<std::string>({"group", "first:on", "first:handler"}), "forced checked state still emits");
    sample("required");
    trace.clear();
    check(second->setIsCheckedWithoutNotify(true) && !first->getIsChecked() && second->getIsChecked(), "silent radio switch");
    check(trace == std::vector<std::string>({"group"}), "silent switch suppresses toggle events but preserves container event");
    sample("silent");
    group->setAllowSwitchOff(true);
    trace.clear();
    check(second->setIsChecked(false) && !group->anyTogglesChecked(), "allow all unchecked");
    check(trace == std::vector<std::string>({"second:off", "second:handler"}), "switch off does not notify group");
    sample("allow-off");
    second->setEnabled(false);
    check(group->getToggleItems() == std::vector<cc::Toggle *>({first}), "query filters local enabled state");
    firstNode->setActive(false);
    check(group->getToggleItems().size() == 1, "query includes enabled inactive child");
    firstNode->setActive(true);
    group->setAllowSwitchOff(false);
    auto *thirdNode = child(nullptr, "third");
    auto *third = thirdNode->addComponent<cc::Toggle>();
    check(third->setIsCheckedWithoutNotify(false), "new child unchecked");
    groupNode->addChild(thirdNode);
    check(first->getIsChecked(), "child addition ensures valid group state without VM");
    group->setEnabled(false);
    check(third->setIsCheckedWithoutNotify(true) && first->getIsChecked() && third->getIsChecked(), "disabled group does not constrain children");
    group->setEnabled(true);
    check(group->activeToggles().size() == 1, "reenable removes multiple active choices");
    // Button's native click path invokes the Native Toggle listener.
    cc::NodeEvent start;
    start.type = "touch-start";
    check(firstNode->getRuntimeEventProcessor()->dispatch(start), "toggle press");
    cc::NodeEvent end;
    end.type = "touch-end";
    check(firstNode->getRuntimeEventProcessor()->dispatch(end) && first->getIsChecked(), "native click preserves required choice");
    firstNode->destroyImmediate();
    check(group->anyTogglesChecked(), "removing active child selects next available choice");
    thirdNode->destroyImmediate();
    second->setEnabled(true);
    check(group->ensureValidState() && second->getIsChecked(), "explicit validation after enabled changes");
    runtime.activateNode(scene, false);
    scheduler.reset();
    scene->destroyImmediate();
    firstMark->release();
    secondMark->release();
    firstNode->release();
    secondNode->release();
    thirdNode->release();
    groupNode->release();
    scene->release();
    cc::NodeActivator::setRuntime(nullptr);
    check(!se::ScriptEngine::getInstance()->isValid(), "native toggles never start a VM");
    std::puts("NATIVE_TOGGLE_CORE_OK noVM=true");
}
