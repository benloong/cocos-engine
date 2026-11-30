/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include <cstddef>
#include <cstdint>

namespace cc {
// Native graph execution only. Schemas describe order without owning objects
// or VM values; the caller's transaction retains actual constructor identities.
class NodeCloneProgram final {
public:
    static constexpr uint32_t NO_REFERENCE = UINT32_MAX;
    struct Schema {
        void *data;
        size_t objects;
        size_t (*fields)(void *, uint32_t);
        size_t (*members)(void *, uint32_t, uint32_t){nullptr};
        uint32_t (*reference)(void *, uint32_t, uint32_t, uint32_t){nullptr};
    };
    struct Adapter {
        void *data;
        bool (*construct)(void *, uint32_t);
        bool (*prepare)(void *, uint32_t, uint32_t);
        bool (*assign)(void *, uint32_t, uint32_t, uint32_t);
    };
    static bool execute(const Schema &schema, const Adapter &adapter, uint32_t root = 0);
};
} // namespace cc
