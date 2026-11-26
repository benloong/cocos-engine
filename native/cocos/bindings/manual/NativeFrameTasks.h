/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once
#include <cstdint>
namespace cc::frameTasks {
bool install();
bool isInstalled();
bool pump(double timestamp);
bool adoptAnimationFrame(uint64_t handle);
uint64_t requestNativeFrame();
void cancelAnimationFrame(uint64_t handle);
void shutdown();
}
