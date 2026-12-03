/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include "bindings/jswrapper/SeApi.h"

namespace cc::bindings {

bool readComponentMountHooks(const se::Value &get, const se::Value &component, uint8_t &hooks);
bool rememberComponentMountMethod(se::Object *prototype);
bool invokeComponentMount(const se::Value &operations, const se::Value &node, const se::Value &component, uint8_t hooks, bool &attached);
bool clearRestoredComponentNode(const se::Value &operations, const se::Value &state, const se::Value &component);

} // namespace cc::bindings
