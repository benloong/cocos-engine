/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include <cstdio>
#include <cstdlib>
#include <functional>
#include <string>
#include <vector>
#include "2d/framework/Button.h"
#include "2d/framework/UITransform.h"
#include "2d/framework/Widget.h"
#include "2d/renderer/Batcher2d.h"
#include "bindings/jswrapper/SeApi.h"
#include "core/Root.h"
#include "core/scene-graph/Node.h"
#include "core/scene-graph/NodeEventProcessor.h"
#include "core/scene-graph/NodeLifetimeObserver.h"

int cocos_main(int, const char **) { return 0; }
namespace {
void check(bool value, const char *message) {
    if (!value) {
        std::fprintf(stderr, "NODE_LIFETIME_FAILED %s\n", message);
        std::abort();
    }
}
struct Observer final : cc::NodeLifetimeObserver {
    std::function<void()> callback;
    unsigned notifications{0};
    void onNodeDestroyed() override {
        check(!getNode(), "link cleared before callback");
        ++notifications;
        auto action = callback;
        if (action) action();
    }
};
void links() {
    Observer first, second, last, rejected;
    auto *source = new cc::Node("observer source");
    source->addRef();
    auto *other = new cc::Node("observer survivor");
    other->addRef();
    auto *removed = new Observer();
    auto *self = new Observer();
    std::vector<std::string> order;
    first.setNode(source);
    second.setNode(source);
    removed->setNode(source);
    self->setNode(source);
    last.setNode(source);
    check(source->getRefCount() == 1 && source->getComponents().empty() && !source->getUIComponent(), "observers own neither Node nor component slots");
    first.callback = [&] {
        order.emplace_back("first");
        second.setNode(other);
        delete removed;
        removed = nullptr;
        rejected.setNode(source);
        check(!rejected.getNode(), "cannot register on physically closing Node");
    };
    self->callback = [&] { order.emplace_back("self"); delete self; self = nullptr; };
    last.callback = [&] { order.emplace_back("last"); };
    source->release();
    check(order == std::vector<std::string>({"first", "self", "last"}), "FIFO, removal, retarget and self-delete during notification");
    check(!first.getNode() && !last.getNode() && second.getNode() == other && !second.notifications, "reentrant links stay valid");
    other->release();
    check(!second.getNode() && second.notifications == 1, "retarget receives only new lifetime");
    auto *retained = new cc::Node("logical before physical");
    retained->addRef();
    Observer logical;
    logical.setNode(retained);
    retained->destroyImmediate();
    check(logical.getNode() == retained && !logical.notifications, "logical destruction preserves externally retained identity");
    retained->release();
    check(!logical.getNode() && logical.notifications == 1, "physical destruction notifies once");
    Observer stack;
    {
        cc::Node node("stack Node");
        stack.setNode(&node);
    }
    check(!stack.getNode() && stack.notifications == 1, "stack-backed Node lifetime");
}
void targets() {
    auto *host = new cc::Node("target owners");
    host->addRef();
    auto *button = host->addComponent<cc::Button>();
    auto *widget = host->addComponent<cc::Widget>();
    auto *target = new cc::Node("observed target");
    target->addRef();
    target->addComponent<cc::UITransform>();
    button->setTarget(target);
    widget->setTarget(target);
    auto *processor = target->getRuntimeEventProcessor(false);
    check(processor && processor->has("transform-changed"), "target listeners registered");
    check(!target->getUIComponent() && target->getComponents().size() == 1, "Widget/Button links are not hidden components");
    Observer verify;
    verify.setNode(target);
    verify.callback = [&] {
        check(!button->getTarget() && !widget->getTarget(), "target links invalidated");
        check(!target->getRuntimeEventProcessor(false)->has("transform-changed"), "target listeners removed before event processor deletion");
    };
    target->destroyImmediate();
    check(button->getTarget() == target && widget->getTarget() == target, "retained logical target identity matches old path");
    target->release();
    check(verify.notifications == 1, "target physically released");
    button->setTarget(nullptr);
    check(button->getTarget() == host, "Button owner fallback");
    host->destroyImmediate();
    host->release();
    auto *survivor = new cc::Node("target outlives owners");
    survivor->addRef();
    survivor->addComponent<cc::UITransform>();
    auto *owners = new cc::Node("owners retire first");
    owners->addRef();
    owners->addComponent<cc::Button>()->setTarget(survivor);
    owners->addComponent<cc::Widget>()->setTarget(survivor);
    check(survivor->getRuntimeEventProcessor()->has("transform-changed"), "second target listeners");
    owners->destroyImmediate();
    owners->release();
    check(!survivor->getRuntimeEventProcessor()->has("transform-changed"), "owner retirement detaches surviving target listeners");
    survivor->destroyImmediate();
    survivor->release();
}
void roots() {
    cc::Root root(nullptr);
    cc::Node first("root first"), last("root last");
    {
        cc::Batcher2d batcher(&root);
        auto *transient = new cc::Node("root transient");
        transient->addRef();
        batcher.addRootNode(&first);
        batcher.addRootNode(transient);
        batcher.addRootNode(&last);
        check(!first.getUIComponent() && !transient->getUIComponent() && !last.getUIComponent(), "root entries are not hidden components");
        check(transient->getRefCount() == 1, "root registration stays weak");
        batcher.addRootNode(&first);
        batcher.sortRootNodes();
        transient->release();
        batcher.sortRootNodes();
        batcher.removeRootNode(&first);
        batcher.syncRootNodesToNative({&last, &first});
        batcher.sortRootNodes();
    }
    check(!first.getUIComponent() && !last.getUIComponent(), "Batcher destruction unregisters surviving Nodes");
}
} // namespace
int main() {
    check(!se::ScriptEngine::getInstance()->isValid(), "no VM");
    for (int i = 0; i < 100; ++i) {
        links();
        targets();
        roots();
    }
    check(!se::ScriptEngine::getInstance()->isValid(), "VM remains uninitialized");
    std::puts("NODE_LIFETIME_VERIFIED cycles=100 vm=false");
}
