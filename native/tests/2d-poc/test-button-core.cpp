/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <functional>
#include <stdexcept>
#include <string>
#include <vector>
#include "2d/components/Sprite.h"
#include "2d/framework/Button.h"
#include "2d/framework/UITransform.h"
#include "bindings/jswrapper/SeApi.h"
#include "core/component/ComponentScheduler.h"
#include "core/component/NodeActivator.h"
#include "core/input/PointerEvent.h"
#include "core/scene-graph/Scene.h"

int cocos_main(int, const char **) { return 0; }
namespace {
void check(bool value, const char *message) {
    if (!value) {
        std::fprintf(stderr, "BUTTON_CORE_FAILED %s\n", message);
        std::abort();
    }
}
bool near(float a, float b) { return std::abs(a - b) < 0.0001F; }
struct Listener final : cc::RuntimeEventTarget::Listener {
    explicit Listener(std::function<bool(const cc::RuntimeEventTarget::Event &)> value) : run(std::move(value)) { ++alive; }
    ~Listener() override { --alive; }
    static unsigned alive;
    bool invoke(const cc::RuntimeEventTarget::Event &event) override { return run(event); }
    std::function<bool(const cc::RuntimeEventTarget::Event &)> run;
};
unsigned Listener::alive{0};
void on(cc::RuntimeEventTarget &target, std::function<bool(const cc::RuntimeEventTarget::Event &)> callback) {
    auto *listener = new Listener(std::move(callback));
    listener->addRef();
    listener->callback = reinterpret_cast<uintptr_t>(listener);
    target.on("click", listener);
    listener->release();
}
unsigned scriptInvocations{0};
struct Arena {
    unsigned &scriptCalls{scriptInvocations};
    cc::ComponentScheduler scheduler;
    cc::NodeActivator runtime{{[](cc::Component *component, bool) { if (component->getKind() == cc::Component::Kind::Script) ++scriptInvocations; return true; }, [](cc::Node *, bool) { return true; }}};
    cc::Scene *scene{new cc::Scene("native button without VM")};
    Arena() {
        scriptInvocations = 0;
        scene->addRef();
        runtime.setFrameScheduler(&scheduler);
        cc::NodeActivator::setRuntime(&runtime);
    }
    ~Arena() {
        runtime.activateNode(scene, false);
        scheduler.reset();
        scene->destroyImmediate();
        scene->release();
        cc::NodeActivator::setRuntime(nullptr);
    }
    cc::Node *node(const char *name) {
        auto *value = new cc::Node(name);
        value->addRef();
        scene->addChild(value);
        value->release();
        return value;
    }
    void activate() {
        scene->load();
        check(runtime.activateNode(scene, true), "activate native scene");
        scheduler.startPhase();
    }
    void update(double dt) {
        scheduler.startPhase();
        scheduler.updatePhase(dt);
    }
};
bool send(cc::Node *node, const char *type) {
    cc::NodeEvent event;
    event.type = type;
    event.bubbles = true;
    check(node->getRuntimeEventProcessor()->dispatch(event), "native event dispatch");
    return event.propagationStopped;
}
} // namespace

int main() {
    check(!se::ScriptEngine::getInstance()->isValid(), "VM remains uninitialized");
    {
        Arena arena;
        auto *node = arena.node("color button"), *target = arena.node("scale target");
        auto *sprite = node->addComponent<cc::Sprite>();
        auto *button = node->addComponent<cc::Button>();
        arena.activate();
        check(button->getKind() == cc::Component::Kind::Native && button->getTarget() == node && node->getComponent<cc::UITransform>(), "native object and required layout");
        check(button->getState() == cc::Button::State::NORMAL && button->isTransitionFinished(), "preload reset");
        button->setDuration(0.25);
        button->setTransition(cc::Button::Transition::COLOR);
        button->setPressedColor(cc::Color(200, 100, 0, 100));
        std::vector<std::string> trace;
        on(button->getClickHandlers(), [&](const cc::RuntimeEventTarget::Event &event) {
            const auto *original = std::get_if<cc::NodeEvent *>(&event.arguments[0]);
            check(original && *original && (*original)->type == "touch-end", "serialized handler receives original event");
            trace.emplace_back("handler");
            return true;
        });
        on(node->getRuntimeEventProcessor()->listeners(false), [&](const cc::RuntimeEventTarget::Event &event) {
            const auto *component = std::get_if<cc::CCObject *>(&event.arguments[0]);
            const auto *original = std::get_if<cc::NodeEvent *>(&event.arguments[1]);
            check(component && *component == button && original && *original, "click component and original event");
            trace.emplace_back("node");
            return true;
        });
        check(send(node, "touch-start") && button->getState() == cc::Button::State::PRESSED, "press and stop propagation");
        arena.update(0.125);
        check(sprite->getColorBits() == 0xB280B2E4U, "color midpoint uses clamped ties-to-even bytes and virtual renderer setter");
        arena.update(0.125);
        check(sprite->getColorBits() == 0x640064C8U && button->isTransitionFinished(), "native scheduler completes color transition");
        check(send(node, "touch-end") && trace == std::vector<std::string>({"handler", "node"}), "handler before node click");
        check(button->getState() == cc::Button::State::NORMAL, "release state");
        button->setInteractable(false);
        check(sprite->getColorBits() == 0xFF7C7C7CU && button->getState() == cc::Button::State::DISABLED, "disabled color applies immediately");
        check(!send(node, "touch-start") && trace.size() == 2, "disabled button ignores input");
        button->setInteractable(true);
        button->setTarget(target);
        target->setScale(2, 3, 7);
        button->setTransition(cc::Button::Transition::SCALE);
        // The target was assigned before SCALE; preload captured its prior scale.
        target->setScale(4, 6, 7);
        arena.update(0.25);
        target->setScale(2, 3, 7);
        button->setZoomScale(1.5);
        send(node, "touch-start");
        arena.update(0.25);
        check(near(target->getScale().x, 3) && near(target->getScale().y, 4.5F) && target->getScale().z == 7, "scale transition preserves current Z");
        button->setEnabled(false);
        check(near(target->getScale().x, 2) && near(target->getScale().y, 3) && target->getScale().z == 7, "disable restores full original scale");
        send(node, "touch-start");
        check(button->getState() == cc::Button::State::NORMAL, "disabled lifecycle unsubscribes input");
        button->setEnabled(true);
        send(node, "mouse-enter");
        check(button->getState() == cc::Button::State::HOVER, "hover after reenable");
        send(node, "mouse-leave");
        check(button->getState() == cc::Button::State::NORMAL, "hover leave");
        button->setDuration(0);
        send(node, "touch-start");
        arena.update(0);
        check(button->isTransitionFinished(), "zero duration completes without delta");
        send(node, "touch-cancel");
        check(button->getState() == cc::Button::State::NORMAL, "cancel resets without click");
        target->destroyImmediate();
        check(button->getTarget() == nullptr, "target destruction invalidates borrowed association");
        button->setTarget(nullptr);
        check(button->getTarget() == node, "null target restores owner fallback");
        check(arena.scriptCalls == 0, "no ScriptComponent scheduled by native scene");
    }
    {
        Arena arena;
        auto *node = arena.node("sprite button");
        auto *sprite = node->addComponent<cc::Sprite>();
        auto *button = node->addComponent<cc::Button>();
        auto *normal = new cc::SpriteFrame(), *hover = new cc::SpriteFrame(), *pressed = new cc::SpriteFrame(), *disabled = new cc::SpriteFrame();
        for (auto *frame : {normal, hover, pressed, disabled}) frame->addRef();
        button->setNormalSprite(normal);
        button->setHoverSprite(hover);
        button->setPressedSprite(pressed);
        button->setDisabledSprite(disabled);
        button->setTransition(cc::Button::Transition::SPRITE);
        arena.activate();
        check(sprite->getFrame() == normal, "normal sprite");
        send(node, "mouse-enter");
        check(sprite->getFrame() == hover, "hover sprite");
        send(node, "touch-start");
        check(sprite->getFrame() == pressed, "pressed sprite");
        button->setInteractable(false);
        check(sprite->getFrame() == disabled, "disabled sprite");
        button->setInteractable(true);
        button->setHoverSprite(nullptr);
        send(node, "mouse-enter");
        check(button->getState() == cc::Button::State::NORMAL, "missing hover sprite suppresses hover");
        node->destroyImmediate();
        for (auto *frame : {normal, hover, pressed, disabled}) {
            check(frame->getRefCount() == 1, "frame references released with native component");
            frame->release();
        }
    }
    {
        Arena arena;
        auto *node = arena.node("reentrant button");
        auto *button = node->addComponent<cc::Button>();
        arena.activate();
        on(button->getClickHandlers(), [](const cc::RuntimeEventTarget::Event &) -> bool { throw std::runtime_error("user callback"); });
        send(node, "touch-start");
        bool caught = false;
        try {
            send(node, "touch-end");
        } catch (const std::runtime_error &) {
            caught = true;
        }
        check(caught && button->getState() == cc::Button::State::PRESSED, "raw callback failure stops remaining release operations");
        button->getClickHandlers().clear();
        send(node, "touch-cancel");
        on(button->getClickHandlers(), [button](const cc::RuntimeEventTarget::Event &) { button->destroyImmediate(); return true; });
        send(node, "touch-start");
        send(node, "touch-end");
        check(node->getComponent<cc::Button>() == nullptr, "destroy in click safely unmounts once");
    }
    {
        Arena arena;
        auto *node = arena.node("live color storage");
        auto *sprite = node->addComponent<cc::Sprite>();
        auto *button = node->addComponent<cc::Button>();
        arena.activate();
        button->setDuration(0.25);
        button->setTransition(cc::Button::Transition::COLOR);
        button->setPressedColor(cc::Color(100, 0, 0, 255));
        auto *colors = button->getColorState();
        colors->addRef();
        send(node, "touch-start");
        arena.update(0.125);
        // Color views are mutable even though the public getter is Readonly.
        colors->values[2] = cc::Color(0, 0, 100, 255);
        arena.update(0.125);
        check(sprite->getColorBits() == 0xFF640000U, "transition observes its live color object rather than a stale value copy");
        node->destroyImmediate();
        check(colors->values[2].b == 100 && colors->values[2].r == 0, "retained color storage outlives the component");
        colors->release();
    }
    check(Listener::alive == 0, "all click listeners released, including the throwing listener");
    check(!se::ScriptEngine::getInstance()->isValid(), "native button tests never start a VM");
    std::puts("NATIVE_BUTTON_CORE_OK");
}
