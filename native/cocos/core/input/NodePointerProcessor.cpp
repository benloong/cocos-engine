/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "core/input/NodePointerProcessor.h"
#include "core/scene-graph/Node.h"
#include "core/input/TouchClaims.h"
#include "2d/framework/UITransform.h"

namespace cc {
bool NodePointerProcessor::claims(PointerEventDispatcher::Claim operation, double id, size_t& index, bool& value) {
    auto* state = node()->getRuntimeEventProcessor()->getTouchClaims(); value = false;
    switch (operation) {
        case PointerEventDispatcher::Claim::EMPTY: value = state->size() == 0; return true;
        case PointerEventDispatcher::Claim::FIND: { uint32_t found = 0; value = state->find(id, found); if (value) index = found; return true; }
        case PointerEventDispatcher::Claim::ADD: return state->add(id);
        case PointerEventDispatcher::Claim::REMOVE: return index > UINT32_MAX || state->remove(static_cast<uint32_t>(index));
        case PointerEventDispatcher::Claim::CLEAR: return state->resize(0);
    }
    return false;
}
bool NodePointerProcessor::accepts(bool touch, bool& value) {
    value = false;
    if (touch) return true;
    auto* input = node()->getRuntimeEventProcessor(false);
    if (input) for (const auto* type : {"mouse-down", "mouse-move", "mouse-up", "mouse-wheel", "mouse-enter", "mouse-leave"}) {
        if (input->has(type)) { value = true; break; }
    }
    return true;
}
bool NodePointerProcessor::deliver(PointerEvent& event, Node* target) {
    return event.deliver ? event.deliver(event, target) : target->getRuntimeEventProcessor()->dispatch(event);
}
bool NodePointerProcessor::handle(PointerEvent& event, bool touch, bool& handled) {
    handled = false;
    if (touch) return true;
    auto* owner = node(); auto* input = owner->getRuntimeEventProcessor();
    if (event.type == "mouse-enter-window") { input->setMouseOutsideWindow(false); return true; }
    if (event.type == "mouse-leave-window") {
        input->setMouseOutsideWindow(true);
        if (input->isMouseInside()) {
            event.type = "mouse-leave";
            if (!deliver(event, owner)) return false;
            input->setMouseInside(false); _dispatcher.setHovered(nullptr);
        }
        return true;
    }
    const bool move = event.type == "mouse-move";
    if (!move && event.type != "mouse-down" && event.type != "mouse-up" && event.type != "mouse-wheel") return true;
    auto* transform = static_cast<UITransform*>(owner->getUIComponent(UITransform::TYPE_ID));
    if (!transform || (move && input->isMouseOutsideWindow())) return true;
    // Script accessors used by an adapter can detach/destroy this component.
    transform->addRef();
    bool hit = false;
    try {
        if (event.readLocation && !event.readLocation(event)) { transform->release(); return false; }
        hit = transform->hitTestXY(static_cast<float>(event.x), static_cast<float>(event.y), event.windowId);
    } catch (...) { transform->release(); throw; }
    transform->release();
    if (hit) {
        if (move && !input->isMouseInside()) {
            auto* hovered = _dispatcher.hovered();
            if (hovered && hovered != owner) {
                const bool retained = hovered->getRefCount() != 0;
                if (retained) hovered->addRef();
                event.type = "mouse-leave";
                bool ok;
                try { ok = deliver(event, hovered); }
                catch (...) { if (retained) hovered->release(); throw; }
                if (ok) hovered->getRuntimeEventProcessor()->setMouseInside(false);
                if (retained) hovered->release();
                if (!ok) return false;
            }
            _dispatcher.setHovered(owner); event.type = "mouse-enter";
            if (!deliver(event, owner)) return false;
            input->setMouseInside(true);
        }
        if (move) event.type = "mouse-move";
        event.bubbles = true;
        if (!deliver(event, owner)) return false;
        event.propagationStopped = true; handled = true;
    } else if (move && input->isMouseInside()) {
        event.type = "mouse-leave";
        if (!deliver(event, owner)) return false;
        input->setMouseInside(false); _dispatcher.setHovered(nullptr);
    }
    return true;
}
} // namespace cc
