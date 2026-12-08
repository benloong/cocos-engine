/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include "core/assets/Prefab.h"

namespace se {
class Value;
} // namespace se

namespace cc::bindings {

// Internal callers can retain a factory-backed Native cache without a JS root.
Prefab::Cache *retainNativePrefabPlan(const se::Value &factory);
bool retainPrefabFactory(Prefab *prefab, const se::Value &factory);
bool registerNativePrefabCache();

} // namespace cc::bindings
