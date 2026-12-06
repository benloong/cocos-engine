/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeScreenProjection.h"

#include "bindings/jswrapper/config.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <cmath>
    #include <limits>
    #include <utility>
    #include "bindings/auto/jsb_scene_auto.h"
    #include "bindings/jswrapper/SeApi.h"
    #include "core/Director.h"
    #include "core/Root.h"
    #include "core/ViewLayout.h"

namespace {
struct ResizeProjection {
    se::Value window;
    se::Value screen;
    se::Value canvas;
    se::Value view;
    se::Value viewport;
    se::Value visible;
    se::Value visibleRect;
    se::Value winSize;
    std::array<se::Value, 9> points;
};
ResizeProjection projection;

void writeMetric(const se::Value &target, const char *name, double value) {
    if (target.isObject() && !target.toObject()->isProxy()) {
        target.toObject()->defineOwnProperty(name, se::Value(value));
    }
}

void writeSize(const se::Value &target, double width, double height) {
    writeMetric(target, "width", width);
    writeMetric(target, "height", height);
}
} // namespace

void bind_native_screen_projection(const se::Value &jsb, const se::Value &view, const se::Value &visibleRect,
                                   const se::Value &winSize, ScreenDataReader read) {
    projection.view = view;
    projection.visibleRect = visibleRect;
    projection.winSize = winSize;
    if (!read(jsb, "window", projection.window)) return;
    read(projection.window, "screen", projection.screen);
    read(projection.window, "__canvas", projection.canvas);
    constexpr const char *names[]{"bottomLeft", "bottom", "bottomRight", "left", "center", "right", "topLeft", "top", "topRight"};
    for (size_t i = 0; i < projection.points.size(); ++i) {
        read(visibleRect, names[i], projection.points[i]);
    }
}

void capture_native_view_resize(const se::Value &view, ScreenDataReader read) {
    if (!view.isObject() || !projection.view.isObject() || !view.toObject()->strictEquals(projection.view.toObject())) return;

    auto *director = cc::Director::getInstance();
    director->setViewResizePolicy(cc::ViewScaleMode::SHOW_ALL, 0, 0);
    se::Value selected, design, width, height;
    if (!read(view, "_resolutionPolicy", selected) || !selected.isObject() ||
        !read(view, "_designResolutionSize", design) ||
        !read(design, "width", width) || !width.isNumber() ||
        !read(design, "height", height) || !height.isNumber() ||
        !read(view, "_viewportRect", projection.viewport) || !read(view, "_visibleRect", projection.visible)) return;

    constexpr std::pair<const char *, cc::ViewScaleMode> modes[]{
        {"_rpExactFit", cc::ViewScaleMode::EXACT_FIT}, {"_rpNoBorder", cc::ViewScaleMode::NO_BORDER},
        {"_rpShowAll", cc::ViewScaleMode::SHOW_ALL}, {"_rpFixedHeight", cc::ViewScaleMode::FIXED_HEIGHT},
        {"_rpFixedWidth", cc::ViewScaleMode::FIXED_WIDTH},
    };
    for (const auto &[name, mode] : modes) {
        se::Value policy;
        if (read(view, name, policy) && policy.isObject() && selected.toObject()->strictEquals(policy.toObject())) {
            director->setViewResizePolicy(mode, width.toDouble(), height.toDouble());
            return;
        }
    }
}

void clear_native_screen_projection() {
    projection = {};
    cc::Director::getInstance()->setViewResizePolicy(cc::ViewScaleMode::SHOW_ALL, 0, 0);
}

bool resize_native_screen_root(const se::Value &owner, const se::Value &method, const se::Value &builtin,
                               const std::array<double, 3> &dimensions) {
    if (!builtin.isObject() || !method.toObject()->strictEquals(builtin.toObject())) return false;
    auto *wrapper = owner.toObject();
    if (wrapper->_getClass() != __jsb_cc_Root_class || !wrapper->getPrivateData()) return false;

    std::array<uint32_t, 3> sizes{};
    for (size_t i = 0; i < dimensions.size(); ++i) {
        const double size = dimensions[i];
        if (!(size >= 0 && size <= std::numeric_limits<uint32_t>::max() && std::trunc(size) == size)) return false;
        sizes[i] = static_cast<uint32_t>(size);
    }
    static_cast<cc::Root *>(wrapper->getPrivateData())->resize(sizes[0], sizes[1], sizes[2]);
    return true;
}

void project_native_window_resize(double cssWidth, double cssHeight, const cc::ViewResize *layout) {
    if (!projection.window.isObject()) return;
    se::AutoHandleScope scope;
    for (const auto *name : {"innerWidth", "outerWidth", "clientWidth"}) writeMetric(projection.window, name, cssWidth);
    for (const auto *name : {"innerHeight", "outerHeight", "clientHeight"}) writeMetric(projection.window, name, cssHeight);
    writeSize(projection.screen, cssWidth, cssHeight);
    writeMetric(projection.screen, "availWidth", cssWidth);
    writeMetric(projection.screen, "availHeight", cssHeight);
    writeMetric(projection.canvas, "_width", cssWidth);
    writeMetric(projection.canvas, "_height", cssHeight);

    if (!layout) return;
    writeMetric(projection.view, "_scaleX", layout->scaleX);
    writeMetric(projection.view, "_scaleY", layout->scaleY);
    writeMetric(projection.viewport, "x", layout->viewportX);
    writeMetric(projection.viewport, "y", layout->viewportY);
    writeSize(projection.viewport, layout->viewportWidth, layout->viewportHeight);
    writeMetric(projection.visible, "x", 0);
    writeMetric(projection.visible, "y", 0);
    for (const auto *size : {&projection.visible, &projection.winSize, &projection.visibleRect}) {
        writeSize(*size, layout->visibleWidth, layout->visibleHeight);
    }
    for (size_t i = 0; i < projection.points.size(); ++i) {
        writeMetric(projection.points[i], "x", layout->visibleWidth * (i % 3) * 0.5);
        writeMetric(projection.points[i], "y", layout->visibleHeight * (i / 3) * 0.5);
    }
}
#elif defined(CC_NATIVE_DIRECTOR)
void project_native_window_resize(double, double, const cc::ViewResize *) {}
#endif
