/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include "bindings/jswrapper/SeApi.h"

namespace cc::bindings {

enum class WrapperCleanup { TIMERS, PRE_DESTROY, REMOVED, RELEASE, IMMEDIATE };

bool rememberComponentPreDestroy(se::Object *prototype);
bool dispatchComponentCleanup(se::Object *receiver, WrapperCleanup stage, se::Object *owner);

} // namespace cc::bindings
