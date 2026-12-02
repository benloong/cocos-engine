/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "core/input/NodePointerProcessor.h"
#include "core/scene-graph/Scene.h"
#include "core/Root.h"
#include "scene/RenderScene.h"
#include "scene/Camera.h"
#include "renderer/GFXDeviceManager.h"
#include "2d/framework/UITransform.h"
#include "2d/components/Mask.h"
#include "core/input/TouchClaims.h"
#include <cstdio>
#include <cstdlib>
#include <functional>

int cocos_main(int, const char**) { return 0; }
namespace {
void check(bool value, const char* message) { if (!value) { std::fprintf(stderr, "%s\n", message); std::abort(); } }
struct Listener final : cc::RuntimeEventTarget::Listener {
    std::function<bool(cc::PointerEvent&)> run;
    explicit Listener(std::function<bool(cc::PointerEvent&)> value) : run(std::move(value)) {}
    bool invoke(const cc::RuntimeEventTarget::Event& event) override {
        check(event.nodeEvent && event.nodeEvent->pointer, "typed pointer payload missing");
        return run(*event.nodeEvent->pointer);
    }
};
void on(cc::Node* node, const char* type, std::function<bool(cc::PointerEvent&)> callback) {
    auto* listener = new Listener(std::move(callback)); listener->addRef();
    listener->callback = reinterpret_cast<uintptr_t>(listener);
    node->getRuntimeEventProcessor()->listeners(false).on(type, listener); listener->release();
}
}
int main() {
    auto* device = cc::gfx::DeviceManager::create(); check(device, "native graphics device required");
    {
        cc::Root root(device);
        auto* scene = new cc::Scene("native mouse without VM"); scene->addRef(); scene->load();
        auto* camera = new cc::scene::Camera(device); camera->addRef();
        cc::scene::ICameraInfo info{}; info.projection = cc::scene::CameraProjection::ORTHO;
        check(camera->initialize(info), "native camera"); camera->setVisibility(UINT32_MAX);
        scene->getRenderScene()->addCamera(camera);
        cc::PointerEventDispatcher input;
        auto* first = new cc::Node("first"); first->addRef(); scene->addChild(first);
        auto* transform = first->addComponent<cc::UITransform>(); transform->setContentSize(20, 20);
        first->setActiveInHierarchy(true); first->getRuntimeEventProcessor()->setEnabled(true);
        auto* processor = new cc::NodePointerProcessor(first, input); processor->addRef(); input.add(processor);
        std::string trace;
        for (const auto* type : {"mouse-enter", "mouse-move", "mouse-leave", "mouse-down", "mouse-up", "mouse-wheel"}) {
            on(first, type, [&, type](auto& event) { check(event.target == first && event.currentTarget == first, "native pointer identity"); trace += std::string(type) + ";"; return true; });
        }
        const auto send = [&](const char* type, double x = 0.5, double y = 0.5, uint32_t window = 0) {
            cc::PointerEvent event; event.type = type; event.x = x; event.y = y; event.windowId = window;
            bool next = true; check(input.dispatch(event, next), "native node pointer dispatch failed"); return next;
        };
        check(!send("mouse-move") && trace == "mouse-enter;mouse-move;" && input.hovered() == first, "native enter/move");
        trace.clear(); check(send("mouse-move", 100) && trace == "mouse-leave;" && !input.hovered(), "native hit miss/leave");
        trace.clear(); check(!send("mouse-down") && !send("mouse-up") && !send("mouse-wheel")
            && trace == "mouse-down;mouse-up;mouse-wheel;", "native mouse buttons/wheel");
        trace.clear(); check(send("mouse-down", .5, .5, 1) && trace.empty(), "window-filtered camera hit test");
        send("mouse-move"); trace.clear(); send("mouse-leave-window");
        check(trace == "mouse-leave;" && first->getRuntimeEventProcessor()->isMouseOutsideWindow(), "native window leave");
        trace.clear(); check(send("mouse-move") && trace.empty(), "late move after window leave must not hit");
        send("mouse-enter-window"); check(!send("mouse-move") && trace == "mouse-enter;mouse-move;", "window reentry");
        auto* second = new cc::Node("second"); second->addRef(); scene->addChild(second);
        second->addComponent<cc::UITransform>()->setContentSize(20, 20);
        second->setActiveInHierarchy(true); second->getRuntimeEventProcessor()->setEnabled(true);
        auto* secondProcessor = new cc::NodePointerProcessor(second, input); secondProcessor->addRef(); input.add(secondProcessor);
        on(second, "mouse-move", [](auto&) { return true; });
        bool leaveFailed = false;
        auto* failure = new Listener([&](auto&) { leaveFailed = true; return false; });
        failure->addRef();
        failure->callback = 42;
        first->getRuntimeEventProcessor()->listeners(false).on("mouse-leave", failure); failure->release();
        const auto references = first->getRefCount();
        cc::PointerEvent moveToSecond;
        moveToSecond.type = "mouse-move";
        moveToSecond.x = moveToSecond.y = .5;
        bool continueMove = true;
        check(!input.dispatch(moveToSecond, continueMove) && leaveFailed && first->getRefCount() == references, "hover pin leaked after listener failure");
        input.onThrowException();
        first->getRuntimeEventProcessor()->listeners(false).off("mouse-leave", 42, 0);
        second->destroyImmediate(); secondProcessor->release(); second->release();
        // Native geometry and live Mask ancestry, without any script hit hook.
        auto* maskNode = new cc::Node("native ancestor mask"); maskNode->addRef(); scene->addChild(maskNode);
        maskNode->addComponent<cc::UITransform>()->setContentSize(1, 1);
        auto* mask = maskNode->addComponent<cc::Mask>(); mask->setEnabled(true);
        maskNode->setActiveInHierarchy(true); first->setParent(maskNode); trace.clear();
        check(send("mouse-down", .9) && trace.empty(), "native live ancestor Mask rejects hit");
        mask->setEnabled(false); check(!send("mouse-down", .9) && trace == "mouse-down;", "native Mask enable state is live");
        // Real camera/hit testing, native listeners and ownership without a VM.
        auto* touch = new cc::input::Touch(.5, .5, 17); touch->addRef();
        auto* state = first->getRuntimeEventProcessor();
        for (const auto* type : {"touch-start", "touch-move", "touch-end", "touch-cancel"}) {
            on(first, type, [&, type](auto& event) {
                check(event.getTouch() == touch && event.bubbles, "native touch payload/bubbles");
                if (event.type == "touch-end") check(event.overrideHitWorldPoint && event.hasHitWorldPoint, "end world point missing");
                trace += std::string(type) + ";"; return true;
            });
        }
        const auto touchSend = [&](const char* type) {
            cc::PointerEvent event; event.type = type; event.setTouch(touch); bool next = true;
            check(input.dispatch(event, next), "native touch dispatch failed");
            check(!event.overrideHitWorldPoint, "end world scope leaked"); return next;
        };
        trace.clear(); check(!touchSend("touch-start") && state->getDispatchingTouch() == touch && state->getTouchClaims()->size() == 1, "native touch start ownership/claims");
        touch->setPoint(100, 100, 0);
        check(!touchSend("touch-move") && !touchSend("touch-end") && trace == "touch-start;touch-move;touch-cancel;"
            && !state->getDispatchingTouch() && !state->getTouchClaims()->size(), "claimed move and end miss cancellation");
        trace.clear(); check(touchSend("touch-start") && trace.empty(), "start miss must not claim");
        touch->setPoint(.5, .5, 0); touchSend("touch-start"); touchSend("touch-end");
        check(trace == "touch-start;touch-end;" && !state->getDispatchingTouch(), "native end hit");
        trace.clear(); touchSend("touch-start"); touchSend("touch-cancel");
        check(trace == "touch-start;touch-cancel;" && !state->getDispatchingTouch(), "native cancel");
        // ID is read from the captured touch after the callback, rather than a stale scalar.
        on(first, "touch-start", [&](auto&) { touch->setTouchInfo(29, .5, .5); return true; });
        touchSend("touch-start"); uint32_t found = 0;
        check(state->getTouchClaims()->find(29, found), "live native touch ID"); touchSend("touch-end");
        auto* touchFailure = new Listener([](auto&) { return false; }); touchFailure->addRef(); touchFailure->callback = 99;
        state->listeners(false).on("touch-end", touchFailure); touchFailure->release();
        touchSend("touch-start"); cc::PointerEvent failedEnd; failedEnd.type = "touch-end"; failedEnd.setTouch(touch); bool failedNext = true;
        check(!input.dispatch(failedEnd, failedNext) && !state->getDispatchingTouch() && !state->getTouchClaims()->size()
            && !failedEnd.overrideHitWorldPoint, "failed end must clear active touch and claims"); input.onThrowException();
        state->listeners(false).off("touch-end", 99, 0);
        touchSend("touch-start"); int destroyedCancel = 0;
        on(maskNode, "touch-cancel", [&](auto& event) {
            check(event.processorOnly && event.getTouch() == touch && !state->has("touch-start"), "destroy cleanup precedes ancestor cancellation");
            ++destroyedCancel; return true;
        });
        check(state->destroyInput() && destroyedCancel == 1 && !state->getDispatchingTouch() && input.list().empty(), "native active touch destruction");
        touch->release(); input.add(processor);
        // Accessor adaptation can destroy the sole node-owned transform.
        state->setEnabled(true);
        on(first, "mouse-down", [](auto&) { check(false, "detached transform delivered a hit"); return false; });
        cc::PointerEvent mutate; mutate.type = "mouse-down";
        mutate.data = transform;
        mutate.readLocation = [](auto& event) {
            auto* layout = static_cast<cc::UITransform*>(event.data);
            check(layout->destroyImmediate() && !layout->isValid() && !layout->getNode(), "hit test pins the detached transform");
            event.data = nullptr;
            event.x = event.y = .5;
            return true;
        };
        bool next = true;
        check(input.dispatch(mutate, next) && next && !mutate.data, "hit transform lost during adapted location access");
        struct Alias final : cc::Component {
            uint32_t getTypeId() const override { return cc::UITransform::TYPE_ID; }
        };
        cc::Node aliasNode("numeric transform slot");
        cc::NodePointerProcessor aliasProcessor(&aliasNode, input);
        auto* alias = aliasNode.addComponent<Alias>();
        check(alias && aliasNode.getUIComponent(cc::UITransform::TYPE_ID) == alias, "numeric transform slot occupied");
        bool read = false;
        cc::PointerEvent invalid;
        invalid.data = &read;
        invalid.readLocation = [](auto& event) { *static_cast<bool*>(event.data) = true; return false; };
        for (bool isTouch : {false, true}) {
            invalid.type = isTouch ? "touch-start" : "mouse-down";
            bool handled = true;
            check(aliasProcessor.handle(invalid, isTouch, handled) && !handled && !read, "a numeric slot alone cannot receive a hit test");
        }
        first->destroyImmediate(); check(input.list().empty() && !input.hovered(), "native destruction must release hover and registration");
        processor->release(); first->release();
        maskNode->destroyImmediate(); maskNode->release();
        scene->getRenderScene()->removeCamera(camera); camera->destroy(); camera->release();
        scene->destroyImmediate(); scene->release();
    }
    device->destroy(); device->release();
    std::puts("NATIVE_NODE_POINTER_OK noVM=true");
}
