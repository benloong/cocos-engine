/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once

#include <cstdint>

namespace cc {

enum class ViewScaleMode {
    EXACT_FIT = 0,
    NO_BORDER = 1,
    SHOW_ALL = 2,
    FIXED_HEIGHT = 3,
    FIXED_WIDTH = 4,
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

struct ViewResize {
    double scaleX;
    double scaleY;
    double viewportX;
    double viewportY;
    double viewportWidth;
    double viewportHeight;
    double visibleWidth;
    double visibleHeight;
    double screenHeight;
};

ViewResize calculateViewResize(ViewScaleMode mode, double width, double height, double designWidth, double designHeight);

class View final {
public:
    static View *getInstance();
    void setDesignResolutionSize(double width, double height, int32_t resolutionPolicy);

private:
    View() = default;
};

} // namespace cc
