/*
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
*/
#include "2d/framework/Canvas.h"
#include <algorithm>
#include "2d/framework/CameraComponent.h"
#include "2d/framework/RenderRoot2D.h"
#include "2d/framework/UITransform.h"
#include "2d/framework/Widget.h"
#include "core/component/NodeActivator.h"
#include "core/scene-graph/Node.h"
#include "core/scene-graph/NodeCloneContext.h"

namespace cc {

CC_DEFINE_COMPONENT_CLASS(Canvas, Component);

namespace {
ccstd::vector<Canvas *> enabledCanvases;
float viewScreenHeight = 0.F;
float viewVisibleHeight = 0.F;
}

Canvas::Canvas() = default;
Canvas::~Canvas() { releaseResources(); }

void Canvas::setCameraComponent(CameraComponent *camera) {
    if (_camera == camera) return;
    if (_camera) {
        auto &list = _camera->_canvases;
        list.erase(std::remove(list.begin(), list.end(), this), list.end());
    }
    _camera = camera;
    if (camera) {
        camera->_canvases.push_back(this);
        alignCamera();
    }
}

void Canvas::setAlignCanvasWithScreen(bool value) {
    _align = value;
    alignCamera();
}

void Canvas::setRenderMode(int32_t value) {
    _renderMode = value;
    if (_camera) {
        constexpr uint32_t overlay = 1U << 30;
        auto priority = _camera->getPriority();
        _camera->setPriority(value == 0 ? (priority | overlay) : (priority & ~overlay));
    }
}

void Canvas::setViewMetrics(float screenHeight, float visibleHeight) {
    _screenHeight = screenHeight;
    _visibleHeight = visibleHeight;
    alignCamera();
}

void Canvas::updateViewMetrics(float screenHeight, float visibleHeight) {
    if (screenHeight == viewScreenHeight && visibleHeight == viewVisibleHeight) return;
    viewScreenHeight = screenHeight;
    viewVisibleHeight = visibleHeight;
    ccstd::vector<IntrusivePtr<Canvas>> canvases(enabledCanvases.begin(), enabledCanvases.end());
    for (const auto &canvas : canvases) {
        if (canvas->isEnabledInHierarchy()) canvas->setViewMetrics(viewScreenHeight, viewVisibleHeight);
    }
}

void Canvas::alignCamera() {
    if (!_align || !_node || !_camera || !_camera->getNode()) return;
    float height = _camera->getTargetTexture() ? _visibleHeight : _screenHeight;
    if (height > 0.F) _camera->setOrthoHeight(height * 0.5F);
    const auto &position = _node->getWorldPosition();
    _camera->getNode()->setWorldPosition(position.x, position.y, 1000.F);
}

RenderRoot2D *Canvas::ownedRoot() const {
    auto *root = _node ? _node->getComponent<RenderRoot2D>() : nullptr;
    return root && root->isCanvasDependency() ? root : nullptr;
}

void Canvas::ensureRenderRoot() {
    if (!_node || !isObjectValid(this, true)) return;
    if (!_node->getComponent<RenderRoot2D>()) {
        _node->attachCreatedComponent(Component::create<RenderRoot2D>(true), false);
    }
}

void Canvas::invokePreload() {
    // Assembly has now mounted any authored UITransform, even if its record followed Canvas.
    if (_node && !_node->getComponent<UITransform>()) {
        _node->attachCreatedComponent(Component::create<UITransform>(), false);
    }
    ensureRenderRoot();
    if (_camera) _camera->createCamera();
    if (_node) {
        if (auto *widget = _node->getComponent<Widget>()) widget->updateAlignment();
    }
    if (viewScreenHeight > 0.F || viewVisibleHeight > 0.F) {
        _screenHeight = viewScreenHeight;
        _visibleHeight = viewVisibleHeight;
    }
    alignCamera();
}

void Canvas::onEnable() {
    ensureRenderRoot();
    if (auto *root = ownedRoot()) {
        root->setEnabled(true);
        NodeActivator::getComponentRuntime().activateComponent(root);
    }
    enabledCanvases.push_back(this);
    if (viewScreenHeight > 0.F || viewVisibleHeight > 0.F) setViewMetrics(viewScreenHeight, viewVisibleHeight);
}

void Canvas::onDisable() {
    enabledCanvases.erase(std::remove(enabledCanvases.begin(), enabledCanvases.end(), this), enabledCanvases.end());
    if (auto *root = ownedRoot()) {
        root->setEnabled(false);
        NodeActivator::getComponentRuntime().setEffectiveEnabled(root, false);
    }
}

void Canvas::onDetach() {
    enabledCanvases.erase(std::remove(enabledCanvases.begin(), enabledCanvases.end(), this), enabledCanvases.end());
    if (auto *root = ownedRoot(); root && isObjectValid(_node, true)) root->destroyImmediate();
}

void Canvas::releaseResources() {
    onDetach();
    setCameraComponent(nullptr);
}

bool Canvas::copyCloneState(Component &value, NodeCloneContext &context) const {
    if (!Component::copyCloneState(value, context)) return false;
    auto &target = static_cast<Canvas &>(value);
    target._align = _align;
    target._renderMode = _renderMode;
    target.setCameraComponent(context.resolveComponent(_camera.get()));
    return true;
}

Component *Canvas::createCloneInstance() const { return Component::create<Canvas>(); }
} // namespace cc
