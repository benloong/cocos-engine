/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include "core/assets/Prefab.h"

namespace cc {

// Adopts one existing cache reference, including the result of retainCache().
struct PrefabCacheClaim final {
    explicit PrefabCacheClaim(Prefab::Cache *retained) : cache(retained) {}
    ~PrefabCacheClaim() { Prefab::releaseCache(cache); }
    PrefabCacheClaim(const PrefabCacheClaim &) = delete;
    PrefabCacheClaim &operator=(const PrefabCacheClaim &) = delete;

    Prefab::Cache *const cache;
};

} // namespace cc
