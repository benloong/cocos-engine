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

using BuiltinFrameBuilder = bool (*)(se::Object *, NativePipeline &, const ccstd::vector<scene::Camera *> &);
void setBuiltinFrameBuilder(BuiltinFrameBuilder builder);
bool buildBuiltin2DFrame(NativePipeline &pipeline, const ccstd::vector<scene::Camera *> &cameras);
} // namespace render
} // namespace cc
