/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include "core/assets/Prefab.h"

namespace se {
class Value;
} // namespace se

namespace cc::bindings {

// Internal callers can retain a factory-backed Native cache without a JS root.
Prefab::Cache *retainNativePrefabPlan(const se::Value &factory);
bool invokeNativePrefabPlan(Prefab::Cache *cache, const se::Value &redirect, se::Value &result);
bool registerNativePrefabRuntime();

} // namespace cc::bindings
