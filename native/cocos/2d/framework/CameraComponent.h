/*
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
*/
#pragma once
#include "2d/framework/UIComponentType.h"
#include "core/component/Component.h"
#include "scene/Camera.h"

namespace cc {
class RenderTexture;
class Canvas;

class CameraComponent final : public Component {
#ifndef SWIG
protected:
    CC_DECLARE_COMPONENT_CLASS(CameraComponent)
#endif

public:
    static constexpr uint32_t TYPE_ID = static_cast<uint32_t>(UIComponentTypeId::Camera);
    ~CameraComponent() override;
    uint32_t getTypeId() const override { return TYPE_ID; }
    scene::Camera *getCamera() const { return _camera; }
    void createCamera();
    enum class Event { CREATED, TARGET_TEXTURE_CHANGED };
    using Listener = void (*)(CameraComponent *, Event);
    static void setEventListener(Listener listener) { _listener = listener; }
    RenderTexture *getTargetTexture() const { return _target; }
    void setTargetTexture(RenderTexture *texture);
    void setViewport(const Rect &rect);
    void setColor(uint32_t rgba);
    uint32_t getColor() const { return _color; }
    const Rect &getViewport() const { return _viewport; }
    bool getInEditorMode() const { return _inEditorMode; }
    void setInEditorMode(bool value);
    scene::CameraProjection getProjection() const { return _projection; }
    void setProjection(scene::CameraProjection value);
    uint32_t getPriority() const { return _priority; }
    void setPriority(uint32_t value);
    uint32_t getVisibility() const { return _visibility; }
    void setVisibility(uint32_t value);
    float getFov() const { return _fov; }
    void setFov(float value);
    scene::CameraFOVAxis getFovAxis() const { return _fovAxis; }
    void setFovAxis(scene::CameraFOVAxis value);
    float getOrthoHeight() const { return _orthoHeight; }
    void setOrthoHeight(float value);
    float getNear() const { return _near; }
    void setNear(float value);
    float getFar() const { return _far; }
    void setFar(float value);
    float getClearDepth() const { return _clearDepth; }
    void setClearDepth(float value);
    uint32_t getClearStencil() const { return _clearStencil; }
    void setClearStencil(uint32_t value);
    gfx::ClearFlagBit getClearFlags() const { return _clearFlags; }
    void setClearFlags(gfx::ClearFlagBit value);
    scene::CameraAperture getAperture() const { return _aperture; }
    void setAperture(scene::CameraAperture value);
    scene::CameraShutter getShutter() const { return _shutter; }
    void setShutter(scene::CameraShutter value);
    scene::CameraISO getIso() const { return _iso; }
    void setIso(scene::CameraISO value);
    float getScreenScale() const { return _screenScale; }
    void setScreenScale(float value);
    scene::CameraType getCameraType() const { return _cameraType; }
    void setCameraType(scene::CameraType value);
    scene::TrackingType getTrackingType() const { return _trackingType; }
    void setTrackingType(scene::TrackingType value);

protected:
    Component *createCloneInstance() const override;
    bool copyCloneState(Component &target, NodeCloneContext &context) const override;

private:
    friend class Canvas;
    static Listener _listener;
    static uint32_t defaultVisibility();
    uint8_t getLifecycleHooks() const override { return LOAD | ENABLE | DISABLE; }
    void invokeOnLoad() override { createCamera(); }
    void onEnable() override;
    void onDisable() override;
    void onDetach() override;
    void releaseResources() override;
    void updateTarget();
    ccstd::vector<Canvas *> _canvases;
    scene::Camera *_camera{nullptr};
    RenderTexture *_target{nullptr};
    Rect _viewport{0.F, 0.F, 1.F, 1.F};
    uint32_t _color{0xFF333333};
    bool _inEditorMode{false};
    scene::CameraProjection _projection{scene::CameraProjection::PERSPECTIVE};
    uint32_t _priority{0};
    uint32_t _visibility{defaultVisibility()};
    float _fov{45.F};
    scene::CameraFOVAxis _fovAxis{scene::CameraFOVAxis::VERTICAL};
    float _orthoHeight{10.F};
    float _near{1.F};
    float _far{1000.F};
    float _clearDepth{1.F};
    uint32_t _clearStencil{0};
    gfx::ClearFlagBit _clearFlags{gfx::ClearFlagBit::ALL};
    scene::CameraAperture _aperture{scene::CameraAperture::F16_0};
    scene::CameraShutter _shutter{scene::CameraShutter::D125};
    scene::CameraISO _iso{scene::CameraISO::ISO100};
    float _screenScale{1.F};
    scene::CameraType _cameraType{scene::CameraType::DEFAULT};
    scene::TrackingType _trackingType{scene::TrackingType::NO_TRACKING};
};
} // namespace cc
