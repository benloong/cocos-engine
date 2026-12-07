/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include "base/std/container/vector.h"

namespace cc {
namespace scene {
class Camera;
}
namespace render {
using BuiltinFrameEligibility = bool (*)(const ccstd::vector<scene::Camera *> &);
void setBuiltinFrameEligibility(BuiltinFrameEligibility eligibility);
void setBuiltinFrameSelected(bool selected);
void setDirectorRenderGraphBuilder(void (*build)());
bool isBuiltinFrameResizeForced();
void setBuiltinFrameResizeForced(bool forced);
} // namespace render
} // namespace cc
