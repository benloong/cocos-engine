/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include "base/std/container/vector.h"

namespace se {
class Object;
}

namespace cc {
namespace scene {
class Camera;
}
namespace render {
class NativePipeline;

using BuiltinFrameEligibility = bool (*)(se::Object *, NativePipeline &, const ccstd::vector<scene::Camera *> &);
void setBuiltinFrameEligibility(BuiltinFrameEligibility eligibility);
bool isBuiltinFrameResizeForced();
void setBuiltinFrameResizeForced(bool forced);
} // namespace render
} // namespace cc
