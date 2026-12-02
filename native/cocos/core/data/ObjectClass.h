/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once

namespace cc::detail {

struct ObjectClass {
    const ObjectClass *parent;
    bool isFinal{false};
};

// As a virtual base, this is initialized by the most-derived constructor.
// An unregistered subclass therefore cannot inherit its parent's exact class.
class ExactObjectClass {
protected:
    ExactObjectClass() = default;
    explicit ExactObjectClass(const ObjectClass &type) : _exactClass(&type) {}
    const ObjectClass *const _exactClass{nullptr};
};

} // namespace cc::detail
