/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include <cstddef>
#include <cstdint>
#include <vector>

// Decoder for a compressed render graph layout. The result includes the
// legacy backing-buffer padding; unknown/invalid streams keep the legacy path.
bool inflate_native_pipeline_layout(const uint8_t *data, size_t size, std::vector<uint8_t> &result, size_t &length);
