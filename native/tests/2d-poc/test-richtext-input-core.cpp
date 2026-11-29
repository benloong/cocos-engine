/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include <cstdio>
#include <cstdlib>
#include <string>
#include <vector>
#include "2d/components/RichText.h"
#include "2d/framework/UITransform.h"
#include "bindings/jswrapper/SeApi.h"
#include "core/Director.h"
#include "core/Root.h"
#include "core/component/NodeActivator.h"
#include "core/component/ScriptComponent.h"
#include "core/input/PointerEvent.h"
#include "core/input/PointerEventDispatcher.h"
#include "platform/FileUtils.h"
#include "renderer/GFXDeviceManager.h"

int cocos_main(int, const char **) { return 0; }
namespace {
void check(bool value, const char *message) {
    if (!value) {
        std::fprintf(stderr, "RICHTEXT_INPUT_CORE_FAILED %s\n", message);
        std::abort();
    }
}
struct State {
    cc::RichText *rich{nullptr};
    cc::Component *first{nullptr};
    cc::Component *second{nullptr};
    std::vector<std::string> calls;
    bool rewrite{false}, disable{false}, unmount{false}, fail{false};
} state;
bool invoke(void *, cc::Component *component, const std::string &name, const cc::RuntimeEventTarget::Event &, const std::string &param) {
    if (component->getKind() != cc::Component::Kind::Script || !component->isEnabledInHierarchy()) return true;
    state.calls.push_back(std::string(component == state.first ? "a:" : "b:") + name + ":" + param);
    if (component == state.first) {
        if (state.fail) return false;
        if (state.rewrite) {
            state.rewrite = false;
            state.rich->setString("replacement");
        }
        if (state.disable) state.rich->setHandleTouchEvent(false);
        if (state.unmount && state.second->getNode()) state.second->getNode()->removeComponent(state.second);
    }
    return true;
}
bool send(cc::Node *host, double x, double y, bool &stopped) {
    cc::PointerEvent event;
    event.type = "touch-end";
    event.device = cc::PointerEvent::Device::TOUCH;
    event.hasHitWorldPoint = true;
    event.hitWorldX = x;
    event.hitWorldY = y;
    const bool ok = host->getRuntimeEventProcessor()->dispatchPointer(event);
    stopped = event.propagationStopped;
    return ok;
}
} // namespace
int main() {
    check(!se::ScriptEngine::getInstance()->isValid(), "no VM");
    auto *root = new cc::Root(cc::gfx::DeviceManager::create());
    auto *files = cc::createFileUtils();
    cc::NodeActivator runtime{{[](cc::Component *, bool) { return true; }, [](cc::Node *, bool) { return true; }}};
    cc::NodeActivator::setRuntime(&runtime);
    auto *host = new cc::Node("native RichText input");
    host->addRef();
    state.rich = host->addComponent<cc::RichText>();
    state.first = host->addScriptComponent("input-a", 0, 0);
    state.second = host->addScriptComponent("input-b", 0, 0);
    state.second->addRef();
    const auto markup = "<b click=\"tap\" param=\"first\">X</b><i click=\"tap\" param=\"second\">X</i>";
    state.rich->setFontSize(16);
    state.rich->setLineHeight(20);
    state.rich->setString(markup);
    check(runtime.activateNode(host, true), "activate");
    auto &input = cc::Director::getInstance()->getPointerEvents();
    check(input.hasNativeNode(host) && host->getRuntimeEventProcessor()->has("touch-end"), "native listener and route");
    const auto overlap = [&] {
        check(host->getChildren().size() == 2, "two segments");
        host->getChildren()[1]->setPosition(host->getChildren()[0]->getPosition());
        return host->getChildren()[0]->getComponent<cc::UITransform>()->getSelfBoundingBoxToWorld();
    };
    auto box = overlap();
    bool stopped = false;
    check(send(host, box.x + box.width * .25, box.y + box.height * .5, stopped) && stopped, "native hit stops propagation without a script bridge");
    cc::RichText::setTouchCallbacks({nullptr, nullptr, nullptr, nullptr, invoke});
    state.rewrite = true;
    check(send(host, box.x + box.width * .25, box.y + box.height * .5, stopped), "reentrant hit");
    check(state.calls == std::vector<std::string>({"a:tap:first", "b:tap:first", "a:tap:second", "b:tap:second"}), "snapshot preserves hit metadata and receiver order");
    state.calls.clear();
    state.rich->setString(markup);
    box = overlap();
    state.disable = true;
    check(send(host, box.x + box.width * .25, box.y + box.height * .5, stopped) && state.calls.size() == 1 && !input.hasNativeNode(host), "disable during callback stops remaining work and releases route");
    state.disable = false;
    state.rich->setHandleTouchEvent(true);
    state.calls.clear();
    state.unmount = true;
    check(send(host, box.x + box.width * .25, box.y + box.height * .5, stopped) && state.calls == std::vector<std::string>({"a:tap:first", "a:tap:second"}), "unmounted receiver remains safe but disabled in the snapshot");
    check(!state.second->getNode() && state.second->getRefCount() == 1, "snapshot released its receiver reference");
    state.unmount = false;
    state.fail = true;
    state.calls.clear();
    check(!send(host, box.x + box.width * .25, box.y + box.height * .5, stopped) && state.calls.size() == 1, "failed callback interrupts dispatch");
    state.fail = false;
    state.calls.clear();
    check(send(host, box.x + box.width * .25, box.y + box.height * .5, stopped) && state.calls.size() == 2, "dispatch recovers");
    state.calls.clear();
    check(send(host, 100000, 100000, stopped) && !stopped && state.calls.empty(), "miss does not stop");
    state.rich->setEnabled(false);
    check(!input.hasNativeNode(host) && !host->getRuntimeEventProcessor()->has("touch-end"), "native disable unregisters listener and route");
    state.rich->setEnabled(true);
    check(input.hasNativeNode(host), "native reenable restores route");
    host->destroyImmediate();
    check(!input.hasNativeNode(host), "destruction releases route");
    state.second->destroyImmediate();
    state.second->release();
    host->release();
    state = {};
    cc::RichText::setTouchCallbacks({});
    cc::NodeActivator::setRuntime(nullptr);
    check(!se::ScriptEngine::getInstance()->isValid(), "VM remains uninitialized");
    delete root;
    delete files;
    std::puts("RICHTEXT_INPUT_CORE_VERIFIED vm=false");
}
