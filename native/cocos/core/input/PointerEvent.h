/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include "core/scene-graph/NodeEventProcessor.h"
#include "core/input/Touch.h"
#include <utility>
#include <vector>

namespace cc {
struct PointerEvent : NodeEvent {
    enum class Device { MOUSE, TOUCH };
    Device device{Device::MOUSE};
    bool scriptOrigin{false};
    std::string sourceType;
    double touchId{0};
    bool preventSwallow{false};
    bool simulate{false};
    bool processorOnly{false}; // Synthetic cancellation bypasses Node.dispatchEvent.
    bool overrideHitWorldPoint{false}, hasHitWorldPoint{false};
    double hitWorldX{0}, hitWorldY{0};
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
    bool (*readCurrentTouch)(PointerEvent&){nullptr};
    bool (*beginTouchEnd)(PointerEvent&){nullptr};
    bool (*finishTouchEnd)(PointerEvent&){nullptr};
    bool (*deliver)(PointerEvent&, Node*){nullptr};
    void* scriptCache{nullptr}; // Optional binding-owned view, scoped to this event.
    void (*releaseScriptCache)(PointerEvent&){nullptr};
    PointerEvent() { pointer = this; }
    ~PointerEvent() {
        if (releaseScriptCache) releaseScriptCache(*this);
        if (_originalTouch) _originalTouch->release();
        if (_touch) _touch->release();
        for (auto* touch : _changedTouches) touch->release();
        for (auto* touch : _allTouches) touch->release();
    }
    const std::vector<input::Touch*>& changedTouches() const { return _changedTouches; }
    const std::vector<input::Touch*>& allTouches() const { return _allTouches; }
    bool hasTouchLists() const { return _hasTouchLists; }
    void setTouchLists(std::vector<input::Touch*> changed, std::vector<input::Touch*> all) {
        // Retain first: a replacement list may share the event's last owners.
        for (auto* touch : changed) touch->addRef();
        for (auto* touch : all) touch->addRef();
        for (auto* touch : _changedTouches) touch->release();
        for (auto* touch : _allTouches) touch->release();
        _changedTouches = std::move(changed); _allTouches = std::move(all); _hasTouchLists = true;
    }
    input::Touch* getTouch() const { return _touch; }
    void setTouch(input::Touch* value) {
        if (value) value->addRef();
        if (_touch) _touch->release();
        _touch = value;
    }
    input::Touch* getOriginalTouch() const { return _originalTouch; }
    void setOriginalTouch(input::Touch* value) {
        if (value) value->addRef();
        if (_originalTouch) _originalTouch->release();
        _originalTouch = value;
    }
    PointerEvent(const PointerEvent&) = delete;
    PointerEvent& operator=(const PointerEvent&) = delete;
private:
    std::vector<input::Touch*> _changedTouches, _allTouches;
    bool _hasTouchLists{false};
    input::Touch* _originalTouch{nullptr}; // Captured once; ID remains live across callbacks.
    input::Touch* _touch{nullptr}; // Current touch can change during a callback.
};
} // namespace cc
