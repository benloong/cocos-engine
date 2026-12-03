/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include "bindings/jswrapper/SeApi.h"

namespace cc::bindings {

bool componentFlags(se::State &s);

} // namespace cc::bindings

#if defined(CC_NATIVE_DIRECTOR)
    #include "core/assets/Prefab.h"

namespace cc::bindings {

bool initializeComponentFlagAccessors();
bool markComponentPrefabSetter(const se::Value &setter, Prefab::CacheNativeField field);
bool isComponentPrefabSetter(const se::Value &setter, Prefab::CacheNativeField field);

} // namespace cc::bindings
#endif
