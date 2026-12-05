/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "core/input/TouchClaims.h"
#include "core/event/RuntimeEventTarget.h"
namespace cc::input {
bool TouchClaims::notify(const Change& change) {
    return !publish || RuntimeEventTarget::isNativeDispatch() || publish(*this, change);
}
bool TouchClaims::find(double id, uint32_t& index) const {
    for (const auto& entry : _numbers) if (entry.second == id) { index = entry.first; return true; }
    return false;
}
bool TouchClaims::set(uint32_t index, double id) {
    if (index == UINT32_MAX || !notify({Operation::SET, index, id})) return false;
    _numbers[index] = id; if (index >= _length) _length = index + 1; return true;
}
bool TouchClaims::resize(uint32_t size) {
    if (!notify({Operation::RESIZE, size})) return false;
    _numbers.erase(_numbers.lower_bound(size), _numbers.end()); _length = size; return true;
}
bool TouchClaims::erase(uint32_t index) {
    if (!notify({Operation::ERASE, index})) return false;
    _numbers.erase(index); return true;
}
bool TouchClaims::remove(uint32_t index) {
    if (index >= _length) return true;
    if (!notify({Operation::REMOVE, index})) return false;
    auto rest = _numbers.upper_bound(index);
    _numbers.erase(index);
    while (rest != _numbers.end()) { auto entry = _numbers.extract(rest++); --entry.key(); _numbers.insert(std::move(entry)); }
    --_length; return true;
}
} // namespace cc::input
