/*
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
*/
#pragma once
#include "2d/framework/UIComponentType.h"
#include "core/component/Component.h"

namespace cc {
class CameraComponent;
class RenderRoot2D;

class Canvas final : public Component {
#ifndef SWIG
protected:
    CC_DECLARE_COMPONENT_CLASS(Canvas)
#endif

public:
    static constexpr uint32_t TYPE_ID = static_cast<uint32_t>(UIComponentTypeId::Canvas);
    ~Canvas() override;
    uint32_t getTypeId() const override { return TYPE_ID; }
    CameraComponent *getCameraComponent() const { return _camera; }
    void setCameraComponent(CameraComponent *camera);
    bool getAlignCanvasWithScreen() const { return _align; }
    void setAlignCanvasWithScreen(bool value);
    int32_t getRenderMode() const { return _renderMode; }
    void setRenderMode(int32_t value);
    void setViewMetrics(float screenHeight, float visibleHeight);
    void alignCamera();
    void ensureRenderRoot();
#ifndef SWIG
    bool isViewListening() const { return _viewListening; }
    void setViewListening(bool value) { _viewListening = value; }
#endif
    using ViewBridge = void (*)(Canvas *, Hook);
    static void setViewBridge(ViewBridge bridge) { _viewBridge = bridge; }

protected:
    Component *createCloneInstance() const override;
    bool copyCloneState(Component &target, NodeCloneContext &context) const override;

private:
    int32_t getExecutionOrder() const override { return 100; }
    uint8_t getLifecycleHooks() const override { return PRELOAD | LOAD | ENABLE | DISABLE; }
    void invokePreload() override;
    void invokeOnLoad() override {}
    void onEnable() override;
    void onDisable() override;
    void onDetach() override;
    void releaseResources() override;
    RenderRoot2D *ownedRoot() const;
    static ViewBridge _viewBridge;
    CameraComponent *_camera{nullptr};
    ccstd::string _rootId;
    bool _align{true};
    bool _viewListening{false};
    int32_t _renderMode{0};
    float _screenHeight{0.F};
    float _visibleHeight{0.F};
};
} // namespace cc
