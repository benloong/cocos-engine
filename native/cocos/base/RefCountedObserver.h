/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#if defined(CC_NATIVE_DIRECTOR)
namespace cc {
class RefCounted;

namespace detail {
// Notification is local to the thread owning the reference-counted objects.
using RefCountObserver = void (*)(RefCounted *);
void setRefCountObserver(RefCountObserver observer);
void notifyRefCountObserver(RefCounted *object);
} // namespace detail
} // namespace cc
#endif
