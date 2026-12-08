/*
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
*/
#include "2d/framework/CameraComponent.h"
#include <algorithm>
#include "2d/framework/Canvas.h"
#include "core/Root.h"
#include "core/assets/RenderTexture.h"
#include "core/scene-graph/Layers.h"
#include "core/scene-graph/NodeCloneContext.h"
#include "core/scene-graph/Scene.h"
#include "scene/RenderScene.h"
#include "scene/RenderWindow.h"

namespace cc {

CC_DEFINE_COMPONENT_CLASS(CameraComponent, Component);
uint32_t CameraComponent::defaultVisibility() {
    using L = Layers::LayerList;
    return ~static_cast<uint32_t>(L::UI_2D | L::GIZMOS | L::EDITOR | L::SCENE_GIZMO | L::PROFILER);
}

CameraComponent::~CameraComponent() { releaseResources(); }

void CameraComponent::createCamera() {
    auto *root = Root::getInstance();
    if (_camera || !_node || !root || !root->getDevice()) return;
    auto *window = _target ? _target->getWindow() : nullptr;
    if (!window) window = _inEditorMode ? root->getMainWindow() : root->getTempWindow();
    if (!window) window = root->getMainWindow();
    if (!window) return;
    _camera = root->createCamera();
    _camera->addRef();
    scene::ICameraInfo info;
    info.node = _node;
    info.name = _node->getName();
    info.projection = _projection;
    info.priority = _priority;
    info.cameraType = _cameraType;
    info.trackingType = _trackingType;
    info.window = window;
    _camera->initializeForComponent(info);
    _camera->setViewportInOrientedSpace(_viewport);
    setColor(_color);
    _camera->setVisibility(_visibility);
    _camera->setFov(mathutils::toRadian(_fov));
    _camera->setFovAxis(_fovAxis);
    _camera->setOrthoHeight(_orthoHeight);
    _camera->setNearClip(_near);
    _camera->setFarClip(_far);
    _camera->setClearDepth(_clearDepth);
    _camera->setClearStencil(_clearStencil);
    _camera->setClearFlag(_clearFlags);
    _camera->setAperture(_aperture);
    _camera->setShutter(_shutter);
    _camera->setIso(_iso);
    _camera->setScreenScale(_screenScale);
    if (_target) updateTarget();
    _camera->update();
}

void CameraComponent::onEnable() {
    createCamera();
    if (!_camera || !_node) return;
    _node->setChangedFlags(_node->getChangedFlags() | static_cast<uint32_t>(TransformBit::POSITION));
    auto *scene = _node->getScene();
    auto *renderScene = scene ? scene->getRenderScene() : nullptr;
    if (_camera->getScene() != renderScene) {
        onDisable();
        if (renderScene) renderScene->addCamera(_camera);
    }
}

void CameraComponent::onDisable() {
    if (_camera && _camera->getScene()) _camera->getScene()->removeCamera(_camera);
}

void CameraComponent::onDetach() {
    onDisable();
    if (_camera) {
        _camera->destroy();
        CC_SAFE_RELEASE_NULL(_camera);
    }
}

void CameraComponent::releaseResources() {
    onDetach();
    while (!_canvases.empty()) _canvases.back()->setCameraComponent(nullptr);
    if (_target) {
        _target->off(_targetChanged);
        _target.reset();
    }
}

void CameraComponent::setTargetTexture(RenderTexture *texture) {
    if (_target == texture) return;
    const auto previous = _target;
    if (previous) previous->off(_targetChanged);
    _target = texture;
    if (_target) _targetChanged = _target->on<TextureBase::RenderDataChanged>([this](TextureBase *) { updateTarget(); });
    updateTarget();
    // Alignment may emit a transform event which changes another Canvas.
    ccstd::vector<IntrusivePtr<Canvas>> canvases(_canvases.begin(), _canvases.end());
    for (const auto &canvas : canvases) {
        if (canvas->getCameraComponent() == this && canvas->isEnabledInHierarchy()) canvas->alignCamera();
    }
}

void CameraComponent::updateTarget() {
    if (!_camera) return;
    auto *targetWindow = _target ? _target->getWindow() : nullptr;
    auto *window = targetWindow;
    if (!window) {
        auto *root = Root::getInstance();
        if (root) window = _inEditorMode ? root->getMainWindow() : root->getTempWindow();
        if (!window && root) window = root->getMainWindow();
    }
    const bool needsAttach = window && std::find(window->getCameras().begin(), window->getCameras().end(), _camera) == window->getCameras().end();
    if (window != _camera->getWindow() || needsAttach) _camera->changeTargetWindow(window);
    if (targetWindow) _camera->setFixedSize(targetWindow->getWidth(), targetWindow->getHeight());
    else _camera->setWindowSize(true);
}

void CameraComponent::setInEditorMode(bool value) {
    _inEditorMode = value;
    updateTarget();
}

void CameraComponent::setColor(uint32_t rgba) {
    _color = rgba;
    if (_camera) _camera->setClearColor({(rgba & 255) / 255.F, ((rgba >> 8) & 255) / 255.F,
                                         ((rgba >> 16) & 255) / 255.F, (rgba >> 24) / 255.F});
}

void CameraComponent::setViewport(const Rect &rect) {
    _viewport = rect;
    if (_camera) _camera->setViewportInOrientedSpace(rect);
}

void CameraComponent::setProjection(scene::CameraProjection value) {
    _projection = value;
    if (_camera) _camera->setProjectionType(value);
}

void CameraComponent::setPriority(uint32_t value) {
    _priority = value;
    if (_camera) _camera->setPriority(value);
}

void CameraComponent::setVisibility(uint32_t value) {
    _visibility = value;
    if (_camera) _camera->setVisibility(value);
}

void CameraComponent::setFov(float value) {
    _fov = value;
    if (_camera) _camera->setFov(mathutils::toRadian(value));
}

void CameraComponent::setFovAxis(scene::CameraFOVAxis value) {
    if (_fovAxis == value) return;
    _fovAxis = value;
    if (_camera) _camera->setFovAxis(value);
    if (_camera && _camera->getAspect() > 0.F) {
        setFov(value == scene::CameraFOVAxis::VERTICAL ? _fov * _camera->getAspect() : _fov / _camera->getAspect());
    }
}

void CameraComponent::setOrthoHeight(float value) {
    _orthoHeight = value;
    if (_camera) _camera->setOrthoHeight(value);
}

void CameraComponent::setNear(float value) {
    _near = value;
    if (_camera) _camera->setNearClip(value);
}

void CameraComponent::setFar(float value) {
    _far = value;
    if (_camera) _camera->setFarClip(value);
}

void CameraComponent::setClearDepth(float value) {
    _clearDepth = value;
    if (_camera) _camera->setClearDepth(value);
}

void CameraComponent::setClearStencil(uint32_t value) {
    _clearStencil = value;
    if (_camera) _camera->setClearStencil(value);
}

void CameraComponent::setClearFlags(gfx::ClearFlagBit value) {
    _clearFlags = value;
    if (_camera) _camera->setClearFlag(value);
}

void CameraComponent::setAperture(scene::CameraAperture value) {
    _aperture = value;
    if (_camera) _camera->setAperture(value);
}

void CameraComponent::setShutter(scene::CameraShutter value) {
    _shutter = value;
    if (_camera) _camera->setShutter(value);
}

void CameraComponent::setIso(scene::CameraISO value) {
    _iso = value;
    if (_camera) _camera->setIso(value);
}

void CameraComponent::setScreenScale(float value) {
    _screenScale = value;
    if (_camera) _camera->setScreenScale(value);
}

void CameraComponent::setCameraType(scene::CameraType value) {
    _cameraType = value;
    if (_camera) _camera->setCameraType(value);
}

void CameraComponent::setTrackingType(scene::TrackingType value) {
    _trackingType = value;
    if (_camera) _camera->setTrackingType(value);
}

bool CameraComponent::copyCloneState(Component &value, NodeCloneContext &context) const {
    if (!Component::copyCloneState(value, context)) return false;
    auto &target = static_cast<CameraComponent &>(value);
    target._viewport = _viewport;
    target._color = _color;
    target._inEditorMode = _inEditorMode;
    target._projection = _projection;
    target._priority = _priority;
    target._visibility = _visibility;
    target._fov = _fov;
    target._fovAxis = _fovAxis;
    target._orthoHeight = _orthoHeight;
    target._near = _near;
    target._far = _far;
    target._clearDepth = _clearDepth;
    target._clearStencil = _clearStencil;
    target._clearFlags = _clearFlags;
    target._aperture = _aperture;
    target._shutter = _shutter;
    target._iso = _iso;
    target._screenScale = _screenScale;
    target._cameraType = _cameraType;
    target._trackingType = _trackingType;
    target.setTargetTexture(_target.get());
    return true;
}

Component *CameraComponent::createCloneInstance() const { return Component::create<CameraComponent>(); }
} // namespace cc
