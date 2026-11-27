/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include <cstddef>
#include <vector>

namespace cc::input {
// Active length is independent of retained pool capacity, as in the PAL cache.
// Opaque script views belong to the binding; the default pool contains values.
template<class Packet>
class PointerPacketCache final {
public:
    bool push(const Packet& packet) {
        if (_length > _slots.size()) return false;
        if (_length == _slots.size()) _slots.push_back(packet);
        else _slots[_length] = packet;
        ++_length; return true;
    }
    const Packet* at(size_t index) const { return index < _slots.size() ? &_slots[index] : nullptr; }
    size_t size() const { return _length; }
    size_t capacity() const { return _slots.size(); }
    void setLength(size_t length) { _length = length; }
    void clear() { _length = 0; }
    void reset() { _length = 0; _slots.clear(); }
private:
    std::vector<Packet> _slots;
    size_t _length{0};
};
} // namespace cc::input
