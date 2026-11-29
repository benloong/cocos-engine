/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include <cstdio>
#include <cstdlib>
#include <functional>
#include "2d/framework/Button.h"
#include "2d/framework/UITransform.h"
#include "bindings/jswrapper/SeApi.h"
#include "core/Director.h"
#include "core/Root.h"
#include "core/component/ComponentScheduler.h"
#include "core/component/NodeActivator.h"
#include "core/input/NodePointerProcessor.h"
#include "core/input/PointerInput.h"
#include "core/input/TouchClaims.h"
#include "core/scene-graph/Scene.h"
#include "renderer/GFXDeviceManager.h"
#include "scene/Camera.h"
#include "scene/RenderScene.h"

int cocos_main(int, const char **) { return 0; }
namespace {
void check(bool value, const char *message) {
    if (!value) {
        std::fprintf(stderr, "BUTTON_INPUT_FAILED %s\n", message);
        std::abort();
    }
}
cc::PointerEventDispatcher &input() { return cc::Director::getInstance()->getPointerEvents(); }
struct Listener final : cc::RuntimeEventTarget::Listener {
    explicit Listener(std::function<bool(const cc::RuntimeEventTarget::Event &)> callback) : run(std::move(callback)) {}
    bool invoke(const cc::RuntimeEventTarget::Event &event) override { return run(event); }
    std::function<bool(const cc::RuntimeEventTarget::Event &)> run;
};
void listen(cc::Node *node, const char *type, std::function<bool(const cc::RuntimeEventTarget::Event &)> callback, bool once = false) {
    auto *listener = new Listener(std::move(callback));
    listener->addRef();
    listener->once = once;
    listener->callback = reinterpret_cast<uintptr_t>(listener);
    node->getRuntimeEventProcessor()->listeners(false).on(type, listener);
    listener->release();
}
// Exercise the same core registration contract as the JSB processor without
// claiming that these no-VM tests validate the JSB adapter itself.
struct ForeignProcessor final : cc::NodePointerProcessor {
    explicit ForeignProcessor(cc::Node *node) : NodePointerProcessor(node, input()) {}
    unsigned calls{0};
    bool handle(cc::PointerEvent &event, bool touch, bool &handled) override {
        ++calls;
        return NodePointerProcessor::handle(event, touch, handled);
    }
};
struct IndependentProcessor final : cc::PointerEventDispatcher::Processor {
    explicit IndependentProcessor(cc::Node *node) : Processor(node) {}
    bool accepts(bool, bool &value) override {
        value = false;
        return true;
    }
    bool handle(cc::PointerEvent &, bool, bool &handled) override {
        handled = false;
        return true;
    }
    bool cancel(cc::PointerEvent &) override { return true; }
};
bool touch(cc::input::Touch *value, const char *type) {
    cc::PointerEvent event;
    event.type = type;
    event.setTouch(value);
    bool next = true;
    check(input().dispatch(event, next), "touch dispatch");
    return next;
}
void click(cc::input::Touch *value) { check(!touch(value, "touch-start") && !touch(value, "touch-end"), "native click consumes touch"); }
} // namespace

int main() {
    check(!se::ScriptEngine::getInstance()->isValid(), "VM is not initialized");
    auto *device = cc::gfx::DeviceManager::create();
    check(device, "graphics device");
    {
        cc::Root root(device);
        cc::ComponentScheduler scheduler;
        cc::NodeActivator runtime{{[](cc::Component *, bool) { return true; }, [](cc::Node *, bool) { return true; }}};
        runtime.setFrameScheduler(&scheduler);
        cc::NodeActivator::setRuntime(&runtime);
        auto *scene = new cc::Scene("native button input");
        scene->addRef();
        scene->load();
        auto *camera = new cc::scene::Camera(device);
        camera->addRef();
        cc::scene::ICameraInfo info{};
        info.projection = cc::scene::CameraProjection::ORTHO;
        check(camera->initialize(info), "camera initialize");
        camera->setVisibility(UINT32_MAX);
        scene->getRenderScene()->addCamera(camera);
        auto *node = new cc::Node("button");
        node->addRef();
        scene->addChild(node);
        node->addComponent<cc::UITransform>()->setContentSize(20, 20);
        auto *button = node->addComponent<cc::Button>();
        unsigned clicks = 0;
        listen(node, "click", [&](const auto &) { ++clicks; return true; });
        check(runtime.activateNode(scene, true), "activate native button");
        scheduler.startPhase();
        check(input().hasNativeNode(node) && input().list().size() == 1, "one automatic native registration");
        auto *contact = new cc::input::Touch(.5, .5, 17);
        contact->addRef();
        click(contact);
        check(clicks == 1, "native button responds without a script processor");
        check(!node->getRuntimeEventProcessor()->getDispatchingTouch() && node->getRuntimeEventProcessor()->getTouchClaims()->size() == 0, "completed touch releases state");
        auto *independent = new IndependentProcessor(node);
        independent->addRef();
        input().add(independent);
        check(input().list().size() == 2, "independent handlers do not displace the shared node route");
        input().remove(independent);
        independent->release();

        auto *foreign = new ForeignProcessor(node);
        foreign->addRef();
        input().add(foreign);
        check(input().list().size() == 1 && input().list()[0] == foreign, "later processor takes over one node route");
        click(contact);
        check(clicks == 2 && foreign->calls == 2, "takeover delivers once");
        input().remove(foreign);
        check(input().list().size() == 1 && input().list()[0] != foreign, "native route resumes after removal");
        click(contact);
        check(clicks == 3, "resumed native route");

        check(!touch(contact, "touch-start"), "claim before takeover");
        input().add(foreign);
        check(node->getRuntimeEventProcessor()->getTouchClaims()->size() == 1, "takeover preserves node-owned touch claim");
        check(!touch(contact, "touch-end") && clicks == 4, "takeover ends the same gesture once");
        input().remove(foreign);
        listen(
            node, "touch-start", [&](const auto &) { input().add(foreign); return true; }, true);
        click(contact);
        check(clicks == 5 && input().list().size() == 1 && input().list()[0] == foreign, "deferred takeover during dispatch");
        input().remove(foreign);
        listen(
            node, "touch-start", [&](const auto &) { input().add(foreign); input().remove(foreign); return true; }, true);
        click(contact);
        check(clicks == 6 && input().list().size() == 1 && input().list()[0] != foreign, "pending add/remove restores native route");

        input().retainNativeNode(node);
        button->setEnabled(false);
        check(input().hasNativeNode(node) && input().list().size() == 1, "second native consumer retains shared route");
        input().releaseNativeNode(node);
        check(!input().hasNativeNode(node) && input().list().empty(), "last native consumer releases route");
        input().add(foreign);
        button->setEnabled(true);
        check(input().list().size() == 1 && input().list()[0] == foreign, "existing processor is reused when native component enables");
        button->setEnabled(false);
        check(!input().hasNativeNode(node) && input().list().size() == 1, "disabling native component preserves foreign registration");
        button->setEnabled(true);
        input().remove(foreign);
        node->pauseSystemEvents(false);
        check(touch(contact, "touch-start") && clicks == 6, "paused system events stay paused");
        node->resumeSystemEvents(false);
        click(contact);
        check(clicks == 7, "resumed system events");

        touch(contact, "touch-start");
        contact->setPoint(100, 100, 0);
        check(!touch(contact, "touch-move") && !touch(contact, "touch-end") && clicks == 7 && button->getState() == cc::Button::State::NORMAL, "outside end cancels without click");
        contact->setPoint(.5, .5, 0);
        touch(contact, "touch-start");
        touch(contact, "touch-cancel");
        check(clicks == 7, "explicit cancellation");
        cc::PointerEvent move;
        move.type = "mouse-move";
        move.x = move.y = .5;
        bool next = true;
        check(input().dispatch(move, next) && button->getState() == cc::Button::State::HOVER, "native mouse hover");
        move.x = 100;
        check(input().dispatch(move, next) && button->getState() == cc::Button::State::NORMAL, "native mouse leave");

        cc::input::PointerInput packets;
        packets.configure([](uint32_t, auto &environment) { environment.height = 1; environment.simulateMouseTouch = true; return true; },
                          [](auto &event) { bool next = true; return input().dispatch(event, next); });
        cc::input::PointerInput::MousePacket down;
        down.type = cc::input::PointerInput::MouseType::DOWN;
        down.x = down.y = .5;
        auto up = down;
        up.type = cc::input::PointerInput::MouseType::UP;
        check(packets.enqueueMouse(down) && packets.enqueueMouse(up) && packets.pumpMouse() && clicks == 8 && packets.touchCount() == 0, "queued platform mouse packets drive native button and release simulated touch");
        cc::input::PointerInput::TouchPacket begin;
        begin.type = cc::input::PointerInput::TouchType::START;
        begin.contacts.push_back({31, .5, .5});
        auto end = begin;
        end.type = cc::input::PointerInput::TouchType::END;
        check(packets.enqueueTouch(begin) && packets.enqueueTouch(end) && packets.pumpTouch() && clicks == 9 && packets.touchCount() == 0, "queued platform touch packets drive native button");

        input().clear();
        check(!input().hasNativeNode(node) && input().list().empty() && !node->getRuntimeEventProcessor()->getPointerDispatcher(), "service clear drops native and foreign ownership");
        button->setEnabled(false);
        button->setEnabled(true);
        check(input().hasNativeNode(node) && input().list().size() == 1, "reenable after service reset registers afresh");
        touch(contact, "touch-start");
        node->destroyImmediate();
        check(!input().hasNativeNode(node) && input().list().empty() && !input().hovered(), "node destruction cannot resurrect native registration");
        foreign->release();
        check(node->getRefCount() == 1 && contact->getRefCount() == 1, "takeover and destruction release all registry and touch references");
        contact->release();
        node->release();
        {
            cc::PointerEventDispatcher other;
            auto *custom = new cc::Node("existing native service");
            custom->addRef();
            scene->addChild(custom);
            custom->addComponent<cc::UITransform>();
            check(runtime.activateNode(custom, true), "activate custom-service node");
            auto *processor = new cc::NodePointerProcessor(custom, other);
            processor->addRef();
            other.add(processor);
            auto *control = custom->addComponent<cc::Button>();
            check(other.hasNativeNode(custom) && other.list().size() == 1 && !input().hasNativeNode(custom), "native control reuses the node's existing input service");
            other.clear();
            control->setEnabled(false);
            check(!custom->getRuntimeEventProcessor()->getPointerDispatcher(), "cleared service leaves no stale component association");
            custom->destroyImmediate();
            processor->release();
            check(custom->getRefCount() == 1, "custom service releases native fallback reference");
            custom->release();
        }
        scene->getRenderScene()->removeCamera(camera);
        camera->destroy();
        camera->release();
        runtime.activateNode(scene, false);
        scheduler.reset();
        scene->destroyImmediate();
        scene->release();
        cc::NodeActivator::setRuntime(nullptr);
    }
    device->destroy();
    device->release();
    check(!se::ScriptEngine::getInstance()->isValid(), "no VM was started");
    std::puts("NATIVE_BUTTON_INPUT_OK noVM=true clicks=9");
}
