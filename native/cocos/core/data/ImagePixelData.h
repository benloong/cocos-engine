/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include <cstddef>
#include <cstdint>
#include <cstdlib>
#include "base/RefCounted.h"

namespace cc {

class ImagePixelData final : public RefCounted {
public:
    ImagePixelData(uint8_t *data, size_t size) : _data(data), _size(size) {}
    ~ImagePixelData() override { std::free(_data); }

    uint8_t *data() const { return _data; }
    size_t size() const { return _size; }

private:
    uint8_t *const _data;
    const size_t _size;
    CC_DISALLOW_COPY_MOVE_ASSIGN(ImagePixelData);
};

} // namespace cc
