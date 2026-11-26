/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "core/input/NodePointerProcessor.h"
#include "core/scene-graph/Node.h"
#include "core/input/TouchClaims.h"
#include "2d/framework/UITransform.h"
#include <cmath>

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
    auto* input = node()->getRuntimeEventProcessor(false);
    if (touch) {
        if (input) for (const auto* type : {"touch-start", "touch-move", "touch-end", "touch-cancel"}) if (input->has(type)) { value = true; break; }
        return true;
    }
    if (input) for (const auto* type : {"mouse-down", "mouse-move", "mouse-up", "mouse-wheel", "mouse-enter", "mouse-leave"}) {
        if (input->has(type)) { value = true; break; }
    }
    return true;
}
bool NodePointerProcessor::deliver(PointerEvent& event, Node* target) {
    return event.deliver ? event.deliver(event, target) : target->getRuntimeEventProcessor()->dispatchPointer(event);
}
bool NodePointerProcessor::cancel(PointerEvent& event) {
    if (event.readCurrentTouch && !event.readCurrentTouch(event)) return false;
    PointerEvent cancel; cancel.type = "touch-cancel"; cancel.device = PointerEvent::Device::TOUCH;
    cancel.bubbles = true; cancel.processorOnly = true; cancel.setTouch(event.getTouch()); cancel.setOriginalTouch(event.getTouch());
    cancel.deliver = event.deliver; cancel.data = event.scriptOrigin ? nullptr : event.data;
    return deliver(cancel, node());
}
bool NodePointerProcessor::handleTouch(PointerEvent& event, bool& handled) {
    auto* owner = node(); auto* input = owner->getRuntimeEventProcessor();
    auto* transform = static_cast<UITransform*>(owner->getUIComponent(UITransform::TYPE_ID));
    if (!transform) return true;
    const bool start = event.type == "touch-start", move = event.type == "touch-move", end = event.type == "touch-end";
    if (!start && !move && !end && event.type != "touch-cancel") return true;
    bool hit = true;
    const auto previousX = event.hitWorldX, previousY = event.hitWorldY;
    if (start || end) {
        transform->addRef();
        try {
            if (event.readLocation) { if (!event.readLocation(event)) { transform->release(); return false; } }
            else if (auto* touch = event.getTouch()) {
                const auto normalize = [](double value) { return value == 0 || std::isnan(value) ? 0 : value; };
                event.x = normalize(touch->point()->x); event.y = normalize(touch->point()->y);
            }
            if (end) {
                const auto point = transform->getHitTestWorldPointXY(static_cast<float>(event.x), static_cast<float>(event.y), event.windowId);
                event.hitWorldX = point.x; event.hitWorldY = point.y; hit = std::isfinite(point.x) && std::isfinite(point.y);
            } else hit = transform->hitTestXY(static_cast<float>(event.x), static_cast<float>(event.y), event.windowId);
        } catch (...) { transform->release(); throw; }
        transform->release();
    }
    if (start && !hit) return true;
    const bool previousOverride = event.overrideHitWorldPoint, previousHit = event.hasHitWorldPoint;
    if (end) {
        event.overrideHitWorldPoint = true; event.hasHitWorldPoint = hit;
        if (event.beginTouchEnd && !event.beginTouchEnd(event)) { event.overrideHitWorldPoint = previousOverride; event.hasHitWorldPoint = previousHit; event.hitWorldX = previousX; event.hitWorldY = previousY; return false; }
        event.type = hit ? "touch-end" : "touch-cancel";
    }
    event.bubbles = true;
    if (start || move) {
        if (event.readCurrentTouch && !event.readCurrentTouch(event)) return false;
        input->setDispatchingTouch(event.getTouch());
    }
    const auto finish = [&] {
        bool ok = true;
        if (end && event.finishTouchEnd) ok = event.finishTouchEnd(event);
        if (end) { event.overrideHitWorldPoint = previousOverride; event.hasHitWorldPoint = previousHit; event.hitWorldX = previousX; event.hitWorldY = previousY; }
        if (ok) input->setDispatchingTouch(nullptr);
        return ok;
    };
    bool ok;
    try { ok = deliver(event, owner); }
    catch (...) { if (end) finish(); throw; }
    if (end) { if (!finish()) return false; }
    else if (!start && !move && ok) input->setDispatchingTouch(nullptr);
    if (!ok) return false;
    handled = start || move; return true;
}
bool NodePointerProcessor::handle(PointerEvent& event, bool touch, bool& handled) {
    handled = false;
    if (touch) {
        bool ok;
        try { ok = handleTouch(event, handled); }
        catch (...) { size_t index = 0; bool ignored = false; claims(PointerEventDispatcher::Claim::CLEAR, 0, index, ignored); throw; }
        if (!ok) { size_t index = 0; bool ignored = false; claims(PointerEventDispatcher::Claim::CLEAR, 0, index, ignored); }
        return ok;
    }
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
