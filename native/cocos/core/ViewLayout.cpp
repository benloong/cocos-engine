/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "core/ViewLayout.h"
#include <cmath>
#if defined(CC_NATIVE_DIRECTOR)
    #include "core/Director.h"
#endif

namespace cc {

ViewLayout calculateViewLayout(ViewScaleMode mode, double width, double height, double designWidth, double designHeight) {
    const double scaleX = width / designWidth;
    const double scaleY = height / designHeight;
    switch (mode) {
        case ViewScaleMode::EXACT_FIT:
            return {scaleX, scaleY, width, height};
        case ViewScaleMode::FIXED_HEIGHT:
            return {scaleY, scaleY, width, height};
        case ViewScaleMode::FIXED_WIDTH:
            return {scaleX, scaleX, width, height};
        case ViewScaleMode::SHOW_ALL:
        case ViewScaleMode::NO_BORDER: {
            const bool fitWidth = (scaleX < scaleY) == (mode == ViewScaleMode::SHOW_ALL);
            const double scale = fitWidth ? scaleX : scaleY;
            return {scale, scale, fitWidth ? width : designWidth * scale, fitWidth ? designHeight * scale : height};
        }
    }
    return {scaleX, scaleY, width, height};
}

ViewResize calculateViewResize(ViewScaleMode mode, double width, double height, double designWidth, double designHeight) {
    const auto layout = calculateViewLayout(mode, width, height, designWidth, designHeight);
    const double contentWidth = std::abs(width - layout.contentWidth) < 2 ? width : layout.contentWidth;
    const double contentHeight = std::abs(height - layout.contentHeight) < 2 ? height : layout.contentHeight;
    return {
        layout.scaleX, layout.scaleY,
        std::floor((width - contentWidth) * 0.5 + 0.5), std::floor((height - contentHeight) * 0.5 + 0.5),
        contentWidth, contentHeight, contentWidth / layout.scaleX, contentHeight / layout.scaleY, height / layout.scaleY,
    };
}

#if defined(CC_NATIVE_DIRECTOR)
View *View::getInstance() {
    static View instance;
    return &instance;
}

void View::setDesignResolutionSize(double width, double height, int32_t resolutionPolicy) {
    auto *director = Director::getInstance();
    if (resolutionPolicy < static_cast<int32_t>(ViewScaleMode::EXACT_FIT) ||
        resolutionPolicy > static_cast<int32_t>(ViewScaleMode::FIXED_WIDTH)) {
        director->setViewResizePolicy(ViewScaleMode::SHOW_ALL, 0, 0);
        return;
    }
    director->setViewResizePolicy(static_cast<ViewScaleMode>(resolutionPolicy), width, height);
}
#endif

} // namespace cc
