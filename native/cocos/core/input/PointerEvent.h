/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include "core/scene-graph/NodeEventProcessor.h"
#include "core/input/Touch.h"

namespace cc {
struct PointerEvent : NodeEvent {
    enum class Device { MOUSE, TOUCH };
    Device device{Device::MOUSE};
    bool scriptOrigin{false};
    std::string sourceType;
    double touchId{0};
    bool preventSwallow{false};
    double x{0}, y{0}, previousX{0}, previousY{0};
    double movementX{0}, movementY{0}, scrollX{0}, scrollY{0};
    int button{-1};
    uint32_t windowId{0};
    void* data{nullptr};
    bool (*prepareTouch)(PointerEvent&){nullptr};
    bool (*readTouchId)(PointerEvent&){nullptr};
    bool (*readSwallow)(PointerEvent&){nullptr};
    bool (*writeSwallow)(PointerEvent&){nullptr};
    bool (*readLocation)(PointerEvent&){nullptr};
    bool (*deliver)(PointerEvent&, Node*){nullptr};
    void* scriptCache{nullptr}; // Optional binding-owned view, scoped to this event.
    void (*releaseScriptCache)(PointerEvent&){nullptr};
    PointerEvent() { pointer = this; }
    ~PointerEvent() { if (releaseScriptCache) releaseScriptCache(*this); if (_originalTouch) _originalTouch->release(); }
    input::Touch* getOriginalTouch() const { return _originalTouch; }
    void setOriginalTouch(input::Touch* value) {
        if (value) value->addRef();
        if (_originalTouch) _originalTouch->release();
        _originalTouch = value;
    }
    PointerEvent(const PointerEvent&) = delete;
    PointerEvent& operator=(const PointerEvent&) = delete;
private:
    input::Touch* _originalTouch{nullptr}; // Captured once; ID remains live across callbacks.
};
} // namespace cc
