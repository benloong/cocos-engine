/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once

namespace cc {

enum class ViewScaleMode {
    EXACT_FIT,
    NO_BORDER,
    SHOW_ALL,
    FIXED_HEIGHT,
    FIXED_WIDTH,
};

struct ViewLayout {
    double scaleX;
    double scaleY;
    double contentWidth;
    double contentHeight;
};

// Built-in policies operate on physical window pixels. The public viewport
// projection applies the existing centering and pixel rounding separately.
ViewLayout calculateViewLayout(ViewScaleMode mode, double width, double height, double designWidth, double designHeight);

} // namespace cc
