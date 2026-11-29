/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include <algorithm>
#include <cstddef>
#include <functional>
#include <utility>
#include <vector>

namespace cc {

// Root-private storage. Each backing slot owns a reference, including slots
// beyond the free range, matching the lifetime of the original pool array.
template <class T>
class RootObjectPool final {
public:
    using Factory = std::function<T *()>;
    using Destroy = std::function<void(T *)>;
    using Changed = std::function<void(T *)>;

    RootObjectPool(Factory factory, Destroy destroy, size_t batch, Changed changed = {})
    : _factory(std::move(factory)), _destroy(std::move(destroy)), _batch(std::max<size_t>(batch, 1)), _changed(std::move(changed)) {
        try {
            refill();
        } catch (...) {
            clearSlots();
            throw;
        }
    }

    ~RootObjectPool() { clearSlots(); }
    RootObjectPool(const RootObjectPool &) = delete;
    RootObjectPool &operator=(const RootObjectPool &) = delete;

    T *alloc() {
        if (_free == 0) refill();
        return _slots[--_free];
    }

    void free(T *object) {
        setSlot(_free, object);
        ++_free;
    }

    bool contains(const T *object) const { return std::find(_slots.begin(), _slots.end(), object) != _slots.end(); }

    void tryShrink() {
        if (_free <= _batch) return;
        const size_t count = _free / 2 >= _batch ? _free / 2 : (_free - _batch + 1) / 2;
        const size_t first = _free - count;
        for (size_t index = first; index < _free; ++index) _destroy(_slots[index]);
        _free -= count;
        resizeSlots(_free);
    }

    void destroy() {
        for (size_t index = 0; index < _free; ++index) _destroy(_slots[index]);
        _free = 0;
        clearSlots();
    }

private:
    void setSlot(size_t index, T *object) {
        object->addRef();
        if (index >= _slots.size()) {
            try {
                _slots.resize(index + 1, nullptr);
            } catch (...) {
                object->release();
                throw;
            }
        }
        auto *previous = _slots[index];
        _slots[index] = object;
        if (_changed) {
            _changed(object);
            if (previous && previous != object) _changed(previous);
        }
        if (previous) previous->release();
    }

    void resizeSlots(size_t size) {
        while (_slots.size() > size) {
            auto *object = _slots.back();
            _slots.pop_back();
            if (_changed && object) _changed(object);
            if (object) object->release();
        }
        _slots.resize(size, nullptr);
    }

    void refill() {
        resizeSlots(_batch);
        for (size_t index = 0; index < _batch; ++index) setSlot(index, _factory());
        _free = _batch;
    }

    void clearSlots() { resizeSlots(0); }

    Factory _factory;
    Destroy _destroy;
    size_t _batch;
    size_t _free{0};
    std::vector<T *> _slots;
    Changed _changed;
};

} // namespace cc
