/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include <algorithm>
#include <cstddef>
#include <functional>
#include <utility>
#include <vector>
#include "base/RefCounted.h"

namespace cc {

class RootObjectPoolBase : public RefCounted {
public:
    enum class ShrinkResult { COMPLETE,
                              CALLBACK_FAILED,
                              INVALID_SIZE };
    virtual ShrinkResult tryShrink() = 0;
    virtual void destroy() = 0;
    virtual bool contains(const RefCounted *object) const = 0;
};

// Root-private storage. Each backing slot owns a reference, including slots
// beyond the free range, matching the lifetime of the original pool array.
template <class T>
class RootObjectPool final : public RootObjectPoolBase {
public:
    using Factory = std::function<T *()>;
    using Destroy = std::function<void(T *)>;
    using Changed = std::function<void(T *)>;
    using BeforeShrink = std::function<bool(T *)>;

    RootObjectPool(Factory factory, Destroy destroy, size_t batch, Changed changed = {}, BeforeShrink beforeShrink = {}, bool eager = true)
    : _factory(std::move(factory)), _destroy(std::move(destroy)), _batch(std::max<size_t>(batch, 1)), _changed(std::move(changed)), _beforeShrink(std::move(beforeShrink)) {
        try {
            if (eager) initialize();
        } catch (...) {
            clearSlots();
            throw;
        }
    }

    ~RootObjectPool() override { clearSlots(); }
    RootObjectPool(const RootObjectPool &) = delete;
    RootObjectPool &operator=(const RootObjectPool &) = delete;

    T *alloc() {
        if (_free == 0 && !refill()) return nullptr;
        return _slots[--_free];
    }

    bool initialize() {
        _free = _batch;
        return fill();
    }
    void setFactory(Factory factory) { _factory = std::move(factory); }

    void free(T *object) {
        setSlot(_free, object);
        ++_free;
    }

    bool contains(const RefCounted *object) const override { return object && std::find(_slots.begin(), _slots.end(), object) != _slots.end(); }

    ShrinkResult tryShrink() override {
        if (_free <= _batch) return ShrinkResult::COMPLETE;
        const size_t count = _free / 2 >= _batch ? _free / 2 : (_free - _batch + 1) / 2;
        const size_t first = _free - count;
        for (size_t index = first; index < _free; ++index) {
            auto *object = index < _slots.size() ? _slots[index] : nullptr;
            if (!object) return ShrinkResult::CALLBACK_FAILED;
            object->addRef();
            bool ok = true;
            try {
                if (_beforeShrink)
                    ok = _beforeShrink(object);
                else
                    _destroy(object);
            } catch (...) {
                object->release();
                throw;
            }
            object->release();
            if (!ok) return ShrinkResult::CALLBACK_FAILED;
        }
        // A callback can destroy this pool. Do not underflow native storage;
        // the binding reports the invalid array length at the same boundary.
        if (_free < count) return ShrinkResult::INVALID_SIZE;
        _free -= count;
        resizeSlots(_free);
        return ShrinkResult::COMPLETE;
    }

    void destroy() override {
        for (size_t index = 0; index < _free && index < _slots.size(); ++index)
            if (_slots[index]) _destroy(_slots[index]);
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

    bool fill() {
        resizeSlots(_batch);
        for (size_t index = 0; index < _batch; ++index) {
            const auto factory = _factory;
            auto *object = factory();
            if (!object) return false;
            setSlot(index, object);
        }
        return true;
    }

    bool refill() {
        if (!fill()) return false;
        _free = _batch;
        return true;
    }

    void clearSlots() { resizeSlots(0); }

    Factory _factory;
    Destroy _destroy;
    size_t _batch;
    size_t _free{0};
    std::vector<T *> _slots;
    Changed _changed;
    BeforeShrink _beforeShrink;
};

} // namespace cc
