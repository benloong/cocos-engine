/*
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
*/
#include "2d/framework/Canvas.h"
#include <algorithm>
#include "2d/framework/CameraComponent.h"
#include "2d/framework/RenderRoot2D.h"
#include "2d/framework/UITransform.h"
#include "2d/framework/Widget.h"
#include "core/Director.h"
#include "core/component/NodeActivator.h"
#include "core/scene-graph/Node.h"
#include "core/scene-graph/NodeCloneContext.h"

namespace cc {

CC_DEFINE_COMPONENT_CLASS(Canvas, Component);
Canvas::ViewBridge Canvas::_viewBridge{nullptr};

Canvas::~Canvas() { releaseResources(); }

void Canvas::setCameraComponent(CameraComponent *camera) {
    if (_camera == camera) return;
    if (_camera) {
        auto &list = _camera->_canvases;
        list.erase(std::remove(list.begin(), list.end(), this), list.end());
        _camera->release();
    }
    _camera = camera;
    if (camera) {
        camera->addRef();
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

void Canvas::alignCamera() {
    if (!_align || !_node || !_camera || !_camera->getNode()) return;
    float height = _camera->getTargetTexture() ? _visibleHeight : _screenHeight;
    if (height > 0.F) _camera->setOrthoHeight(height * 0.5F);
    const auto &position = _node->getWorldPosition();
    _camera->getNode()->setWorldPosition(position.x, position.y, 1000.F);
}

RenderRoot2D *Canvas::ownedRoot() const {
    if (!_node || _rootId.empty()) return nullptr;
    auto *root = _node->getComponent<RenderRoot2D>();
    return root && root->getComponentId() == _rootId ? root : nullptr;
}

void Canvas::ensureRenderRoot() {
    if (!_node || !isObjectValid(this, true)) return;
    // Restored canvases can lack their layout. Repair internal state without
    // publishing a second public addition during restoration.
    if (!_node->getComponent<UITransform>() && !_node->attachCreatedComponent(Component::create<UITransform>(), false)) return;
    if (!_node) return;
    auto *root = _node->getComponent<RenderRoot2D>();
    if (!root) {
        root = Component::create<RenderRoot2D>(true);
        if (root && _node->attachCreatedComponent(root, false)) _rootId = root->getComponentId();
    }
}

void Canvas::invokePreload() {
    ensureRenderRoot();
    if (_camera) _camera->createCamera();
#if defined(CC_NATIVE_DIRECTOR)
    if (_node) {
        if (auto *widget = _node->getComponent<Widget>()) widget->updateAlignment();
    }
    Director::getInstance()->applyCanvasView(*this);
#else
    if (_viewBridge) _viewBridge(this, PRELOAD);
#endif
    alignCamera();
}

void Canvas::onEnable() {
    ensureRenderRoot();
    if (auto *root = ownedRoot()) root->setEnabled(true);
#if defined(CC_NATIVE_DIRECTOR)
    Director::getInstance()->applyCanvasView(*this);
#else
    if (_viewBridge) _viewBridge(this, ENABLE);
#endif
}

void Canvas::onDisable() {
    if (auto *root = ownedRoot()) {
        root->setEnabled(false);
        // The parent transition has already marked the node inactive. Its
        // remaining visit skips locally disabled components.
        if (!_node->isActiveInHierarchy()) {
            if (auto *runtime = NodeActivator::getRuntime()) runtime->setEffectiveEnabled(root, false);
        }
    }
#if !defined(CC_NATIVE_DIRECTOR)
    if (_viewBridge) _viewBridge(this, DISABLE);
#endif
}

void Canvas::onDetach() {
    auto *root = ownedRoot();
    _rootId.clear();
    if (root && isObjectValid(_node, true)) root->destroyImmediate();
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
    target.setCameraComponent(context.resolveComponent(_camera));
    if (!_rootId.empty() && _node) {
        for (Component *component : _node->getComponents()) {
            if (component->getComponentId() == _rootId) target._rootId = context.resolve(component)->getComponentId();
        }
    }
    return true;
}

Component *Canvas::createCloneInstance() const { return Component::create<Canvas>(); }
} // namespace cc
