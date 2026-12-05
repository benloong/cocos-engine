/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "core/ViewLayout.h"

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

} // namespace cc
