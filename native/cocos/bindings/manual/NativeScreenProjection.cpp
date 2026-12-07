/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeScreenProjection.h"

#include "bindings/jswrapper/config.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <array>
    #include "bindings/manual/NativePointerMethods.h"
    #include "bindings/jswrapper/SeApi.h"
    #include "core/Director.h"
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

void prepare_native_screen_projection() {
    if (projection.view.isObject()) return;
    se::AutoHandleScope scope;
    const se::Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    const auto read = [](const se::Value &owner, const char *name, se::Value &target) {
        se::Value value;
        if (owner.isObject() && !owner.toObject()->isProxy() &&
            owner.toObject()->getProperty(name, &value) && value.isObject() && !value.toObject()->isProxy()) {
            target.setObject(value.toObject(), true);
        }
    };
    se::Value ns;
    se::Value engine;
    read(global, "jsb", ns);
    read(global, "cc", engine);
    read(engine, "view", projection.view);
    if (!projection.view.isObject()) return;
    read(engine, "visibleRect", projection.visibleRect);
    read(engine, "winSize", projection.winSize);
    read(projection.view, "_viewportRect", projection.viewport);
    read(projection.view, "_visibleRect", projection.visible);
    read(ns, "window", projection.window);
    read(projection.window, "screen", projection.screen);
    read(projection.window, "__canvas", projection.canvas);
    constexpr const char *names[]{"bottomLeft", "bottom", "bottomRight", "left", "center", "right", "topLeft", "top", "topRight"};
    for (size_t i = 0; i < projection.points.size(); ++i) {
        read(projection.visibleRect, names[i], projection.points[i]);
    }
    configure_native_pointer_view(projection.view.toObject());
}

void clear_native_screen_projection() {
    projection = {};
    cc::Director::getInstance()->setViewResizePolicy(cc::ViewScaleMode::SHOW_ALL, 0, 0);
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
