/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "core/input/Input.h"
#include "core/Director.h"

namespace cc {
Input *Input::getInstance() {
    static Input instance;
    return &instance;
}

input::Touch *Input::getTouch(double id) const {
    const auto *director = Director::getInstance();
    if (auto *touch = director->_platformPointerInput.getTouch(id)) {
        return touch;
    }
    return director->_pointerInput.getTouch(id);
}

std::vector<input::Touch *> Input::getAllTouches() const {
    const auto *director = Director::getInstance();
    const auto &platform = director->_platformPointerInput;
    const auto &source = director->_pointerInput;
    auto touches = platform.getAllTouches();
    touches.reserve(touches.size() + source.touchCount());
    for (const auto &entry : source.touchEntries()) {
        if (!platform.getTouch(entry.id)) {
            touches.emplace_back(entry.touch);
        }
    }
    return touches;
}

uint32_t Input::getTouchCount() const {
    const auto *director = Director::getInstance();
    const auto &platform = director->_platformPointerInput;
    auto count = static_cast<uint32_t>(platform.touchCount());
    for (const auto &entry : director->_pointerInput.touchEntries()) {
        if (!platform.getTouch(entry.id)) {
            ++count;
        }
    }
    return count;
}
} // namespace cc
