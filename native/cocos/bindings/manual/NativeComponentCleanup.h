/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include "bindings/jswrapper/SeApi.h"

namespace cc::bindings {

bool rememberComponentPreDestroy(se::Object *prototype);
void enableImmediateObjectCleanup();
bool installComponentCleanup(const se::Value &operations, const se::Value &state);
bool dispatchComponentCleanup(se::Object *receiver, const char *stage, se::Object *owner, bool &handled);
bool dispatchLegacyComponentCleanup(se::Object *receiver, const char *stage, se::Object *owner,
                                    const se::Value &state, bool (*raiseTypeError)(const char *));

} // namespace cc::bindings
