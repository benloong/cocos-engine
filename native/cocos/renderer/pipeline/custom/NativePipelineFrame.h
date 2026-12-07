/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include "base/std/container/vector.h"

namespace se {
class Value;
}
namespace cc {
namespace gfx {
class Device;
}
namespace scene {
class Camera;
}
namespace render {
class RenderingModule;
using BuiltinFrameEligibility = bool (*)(const ccstd::vector<scene::Camera *> &);
void setBuiltinFrameEligibility(BuiltinFrameEligibility eligibility);
void setBuiltinFrameSelected(bool selected);
void setDirectorRenderGraphBuilder(void (*build)());
void forceResizeAllWindows();
RenderingModule *initCompressedLayout(gfx::Device *device, const ccstd::vector<unsigned char> &buffer);
bool rememberBuiltin2DBuilder(const se::Value &builder);
void markBuiltin2DBuilderReady(const se::Value &builder);
void selectBuiltin2DBuilder(const se::Value &builder);
} // namespace render
} // namespace cc
