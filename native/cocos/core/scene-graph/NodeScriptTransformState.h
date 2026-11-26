/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once

#include <atomic>

namespace cc {

// A mirror of the script's double-precision local transform cache, separate
// from the authoritative float transform so JS setters still invalidate it.
// A retained Vec3/Quat view may outlive the Node. The backing-store deleter
// can run on a VM worker, hence the atomic reference count.
class NodeScriptTransformState final {
public:
    double values[10]{};

    void addRef() { _references.fetch_add(1, std::memory_order_relaxed); }
    void release() {
        if (_references.fetch_sub(1, std::memory_order_acq_rel) == 1) delete this;
    }

private:
    ~NodeScriptTransformState() = default;
    std::atomic<unsigned> _references{1};
};

} // namespace cc
