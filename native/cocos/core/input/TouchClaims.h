/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include "base/RefCounted.h"
#include <cstdint>
#include <map>

namespace cc::input {
// Sparse numeric storage preserves array lengths/holes without allocating
// an enormous vector when a script extends the public compatibility view.
class TouchClaims final : public RefCounted {
public:
    enum class Operation { SET, RESIZE, ERASE, REMOVE };
    struct Change { Operation operation; uint32_t index; double value{0}; };
    uint32_t size() const { return _length; }
    const std::map<uint32_t, double>& numbers() const { return _numbers; }
    bool find(double id, uint32_t& index) const;
    bool set(uint32_t index, double id);
    bool resize(uint32_t size);
    bool erase(uint32_t index);
    bool remove(uint32_t index);
    bool add(double id) { return _length != UINT32_MAX && set(_length, id); }
    // A binding may maintain a non-authoritative view. It never supplies the
    // native values; failure must leave the native operation uncommitted.
    void* view{nullptr};
    bool (*publish)(TouchClaims&, const Change&){nullptr};
private:
    bool notify(const Change& change) { return !publish || publish(*this, change); }
    uint32_t _length{0};
    std::map<uint32_t, double> _numbers;
};
} // namespace cc::input
