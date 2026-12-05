/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

namespace cc {
struct ViewResize;
}
namespace se {
class Value;
}

// The compatibility installer supplies descriptor inspection. This layer
// stores and projects the selected views using se values only.
using ScreenDataReader = bool (*)(const se::Value &, const char *, se::Value &);
void bind_native_screen_projection(const se::Value &jsb, const se::Value &view, const se::Value &visibleRect,
                                   const se::Value &winSize, ScreenDataReader read);
void capture_native_view_resize(const se::Value &view, ScreenDataReader read);
void clear_native_screen_projection();
void project_native_window_resize(double cssWidth, double cssHeight, const cc::ViewResize *layout);
