/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include <cstdint>
#include <vector>

namespace cc {
namespace input {
class Touch;
}

class Input final {
public:
    static Input *getInstance();

    input::Touch *getTouch(double id) const;
    std::vector<input::Touch *> getAllTouches() const;
    uint32_t getTouchCount() const;

private:
    Input() = default;
};
} // namespace cc
