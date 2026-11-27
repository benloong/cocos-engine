/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "core/input/PointerInput.h"
#include <cmath>

namespace cc::input {
namespace {
bool sameId(double first, double second) { return first == second || (std::isnan(first) && std::isnan(second)); }
double normalized(double value) { return value == 0 || std::isnan(value) ? 0 : value; }
}
PointerInput::~PointerInput() { reset(); }
void PointerInput::configure(ReadEnvironment environment, Deliver deliver, SelectTouch select, Deliver source) {
    _environment = environment; _deliver = deliver; _select = select; _source = source;
}
void PointerInput::reset() {
    _mouse.reset(); _touch.reset();
    auto touches = std::move(_touches); _touches.clear();
    changedTouches();
    for (const auto& entry : touches) entry.touch->release();
    _previousX = _previousY = 0; _pressed = _simulateMove = false;
}
Touch* PointerInput::getTouch(double id) const {
    for (const auto& entry : _touches) if (sameId(entry.id, id)) return entry.touch;
    return nullptr;
}
void PointerInput::releaseTouch(double id) {
    for (auto iter = _touches.begin(); iter != _touches.end(); ++iter) if (sameId(iter->id, id)) {
        auto* touch = iter->touch; _touches.erase(iter); changedTouches(); touch->release(); return;
    }
}
void PointerInput::replaceTouches(const std::vector<TouchEntry>& entries) {
    auto replacement = entries;
    for (const auto& entry : replacement) entry.touch->addRef();
    auto previous = std::move(_touches); _touches = std::move(replacement);
    changedTouches();
    for (const auto& entry : previous) entry.touch->release();
}
std::vector<Touch*> PointerInput::getAllTouches() const {
    std::vector<Touch*> result; result.reserve(_touches.size());
    for (const auto& entry : _touches) result.push_back(entry.touch);
    return result;
}
Touch* PointerInput::getOrCreateTouch(double id, double x, double y, const Environment& environment) {
    auto* value = getTouch(id);
    if (!value) {
        const double maximum = environment.multiTouch ? environment.maxTouches : 1;
        if (!(_touches.size() < maximum)) {
            const auto entries = _touches;
            for (const auto& entry : entries) entry.touch->addRef();
            for (const auto& entry : entries) {
                // The former Map iterates surviving entries and releases by
                // the touch's live ID, which can differ from its storage key.
                if (getTouch(entry.id) == entry.touch && environment.now - entry.touch->getLastModified() > environment.touchTimeout)
                    releaseTouch(entry.touch->getID());
            }
            for (const auto& entry : entries) entry.touch->release();
            // Preserve the existing TouchManager admission result, including
            // the first rejected packet after stale entries were removed.
            if (maximum >= _touches.size()) return nullptr;
        }
        value = new Touch(x, y, id); value->addRef(); _touches.push_back({id, value});
        changedTouches();
    }
    value->setPreviousPoint(normalized(value->point()->x), normalized(value->point()->y), environment.frameTime);
    value->setPoint(normalized(x), normalized(y), environment.frameTime);
    return value;
}
bool PointerInput::batch(PointerEvent& event) {
    const auto count = event.changedTouches().size();
    for (size_t i = 0; i < count; ++i) {
        event.setTouch(event.changedTouches()[i]);
        if (_select && !_select(event, i)) return false;
        event.propagationStopped = event.propagationImmediateStopped = false;
        if (!_deliver || !_deliver(event)) return false;
    }
    return true;
}
bool PointerInput::simulate(PointerEvent& mouse, const Environment& environment, Deliver batchDeliver) {
    BatchScope scope(*this);
    auto* value = getOrCreateTouch(0, mouse.x, mouse.y, environment); if (!value) return true;
    PointerEvent event; event.device = PointerEvent::Device::TOUCH;
    event.type = mouse.type == "mouse-down" ? "touch-start" : mouse.type == "mouse-up" ? "touch-end" : "touch-move";
    event.sourceType = event.type; event.windowId = mouse.windowId;
    event.setTouchLists({value}, event.type == "touch-end" ? std::vector<Touch*>{} : std::vector<Touch*>{value});
    if (event.type == "touch-end") releaseTouch(0);
    return batchDeliver ? batchDeliver(event) : batch(event);
}
bool PointerInput::mouse(const MousePacket& packet) {
    PointerEvent event; event.device = PointerEvent::Device::MOUSE;
    if (packet.type == MouseType::LEAVE || packet.type == MouseType::ENTER) {
        event.type = packet.type == MouseType::LEAVE ? "mouse-leave-window" : "mouse-enter-window";
        event.sourceType = event.type; return _source ? _source(event) : _deliver(event);
    }
    Environment environment; if (!_environment(packet.windowId, environment)) return false;
    event.type = packet.type == MouseType::DOWN ? "mouse-down" : packet.type == MouseType::UP ? "mouse-up"
        : packet.type == MouseType::WHEEL ? "mouse-wheel" : "mouse-move";
    event.sourceType = event.type; event.windowId = packet.windowId;
    event.x = normalized(packet.x * environment.pixelRatio); event.y = normalized(environment.height - packet.y * environment.pixelRatio);
    event.previousX = _previousX; event.previousY = _previousY; event.button = packet.button;
    if (packet.type == MouseType::DOWN) _pressed = true;
    else if (packet.type == MouseType::UP) _pressed = false;
    else if (packet.type == MouseType::MOVE && !_pressed) event.button = -1;
    if (packet.type == MouseType::WHEEL) {
        event.movementX = event.x - _previousX; event.movementY = _previousY - event.y;
        event.scrollX = packet.wheelX * environment.wheelFactorX; event.scrollY = packet.wheelY * environment.wheelFactorY;
    } else {
        event.movementX = packet.deltaX * environment.pixelRatio; event.movementY = packet.deltaY * environment.pixelRatio;
    }
    _previousX = event.x; _previousY = event.y;
    if (_source) return _source(event);
    if (packet.type == MouseType::DOWN && environment.simulateMouseTouch) {
        _simulateMove = true; if (!simulate(event, environment)) return false;
    } else if (packet.type == MouseType::MOVE && _simulateMove) {
        if (!simulate(event, environment)) return false;
    } else if (packet.type == MouseType::UP && environment.simulateMouseTouch) {
        _simulateMove = false; if (!simulate(event, environment)) return false;
    }
    return _deliver(event);
}
bool PointerInput::touch(const TouchPacket& packet) {
    BatchScope scope(*this);
    Environment environment; if (!_environment(packet.windowId, environment)) return false;
    PointerEvent event; event.device = PointerEvent::Device::TOUCH; event.windowId = packet.windowId;
    event.type = packet.type == TouchType::START ? "touch-start" : packet.type == TouchType::MOVE ? "touch-move"
        : packet.type == TouchType::END ? "touch-end" : "touch-cancel";
    event.sourceType = event.type;
    std::vector<Touch*> changed;
    for (const auto& contact : packet.contacts) {
        auto* value = getOrCreateTouch(contact.id, normalized(contact.x * environment.pixelRatio),
            normalized(environment.height - contact.y * environment.pixelRatio), environment);
        if (!value) continue;
        value->addRef(); changed.push_back(value);
        if (packet.type == TouchType::END || packet.type == TouchType::CANCEL) releaseTouch(contact.id);
    }
    event.setTouchLists(changed, getAllTouches());
    for (auto* value : changed) value->release();
    return _source ? (changed.empty() || _source(event)) : batch(event);
}
bool PointerInput::pumpMouse() {
    if (!_environment || !_deliver) return false;
    const auto count = _mouse.size();
    for (size_t i = 0; i < count; ++i) { const auto* stored = _mouse.at(i); if (!stored || !_environment || !_deliver) return false; const auto packet = *stored; if (!mouse(packet)) return false; }
    _mouse.clear(); return true;
}
bool PointerInput::pumpTouch() {
    if (!_environment || !_deliver) return false;
    const auto count = _touch.size();
    for (size_t i = 0; i < count; ++i) { const auto* stored = _touch.at(i); if (!stored || !_environment || !_deliver) return false; const auto packet = *stored; if (!touch(packet)) return false; }
    _touch.clear(); return true;
}
} // namespace cc::input
