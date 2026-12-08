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
void forceResizeAllWindows();
RenderingModule *initCompressedLayout(gfx::Device *device, const ccstd::vector<unsigned char> &buffer);
} // namespace render
} // namespace cc
