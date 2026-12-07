/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
namespace cc {
struct ViewResize;
}

void prepare_native_screen_projection();
void clear_native_screen_projection();
void project_native_window_resize(double cssWidth, double cssHeight, const cc::ViewResize *layout);
