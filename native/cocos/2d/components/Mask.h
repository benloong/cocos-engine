/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
 http://www.cocos.com
****************************************************************************/
#pragma once
#include "2d/components/Graphics.h"
#include "2d/framework/UIComponentType.h"
#include "2d/framework/UITransform.h"
namespace cc {
class Sprite;
class SpriteFrame;

class Mask final : public UIRenderer {
#ifndef SWIG
protected:
    CC_DECLARE_COMPONENT_CLASS(Mask)
#endif

public:
    static constexpr uint32_t TYPE_ID = static_cast<uint32_t>(UIComponentTypeId::Mask);
    ~Mask() override;
    void setNode(Node *node) override;
    uint32_t getTypeId() const override { return TYPE_ID; }
    void onAttach() override;
    void onDetach() override;
    void setType(int32_t type);
    int32_t getType() const { return _type; }
    bool getInverted() const { return _inverted; }
    float getRadius() const { return _radius; }
    uint32_t getSegments() const { return _segments; }
    float getAlphaThreshold() const { return _alphaThreshold; }
    Sprite *ensureStencilSprite();
    SpriteFrame *getStencilFrame() const;
    void setStencilFrame(SpriteFrame *frame);
    Graphics *ensureGraphicsSource();
    RenderEntity *getGraphicsEntity() const { return _mesh.getEntity(); }
    void setGraphics(Graphics *graphics);
    void invalidateStencil();
    void setSegments(int32_t segments);
    void setRadius(float radius);
    bool isHitWorldPointXY(float x, float y) const;
    void setAlphaThreshold(float threshold);
    void setInverted(bool inverted);
    void setEnabled(bool enabled) override;
    void setPriority(int32_t priority);
    RenderEntity *getRenderEntity() const override;

protected:
    Component *createCloneInstance() const override;
    bool copyCloneState(Component &target, NodeCloneContext &context) const override;

private:
    bool collectCloneDependencies(std::vector<const Node *> &nodes) const override;
    friend class Graphics;
    void sourceGeometryChanged() {
        if (_type == 2) invalidateStencil();
    }
    void sourceMaterialChanged() {
        _mesh.submit(nullptr);
        markRenderDirty(COLOR);
    }
    void clearGeometry() {
        _geometry.clear();
        _mesh.clear();
    }
    int32_t getExecutionOrder() const override { return 110; }
    uint8_t getLifecycleHooks() const override { return LOAD | ENABLE | DISABLE; }
    void invokeOnLoad() override;
    void invokeOnEnable() override;
    void invokeOnDisable() override;
    void releaseResources() override;
    void releaseGraphicsSource();
    Node *_graphicsNode{nullptr};        // One reference while the public path helper belongs to this Mask.
    SpriteFrame *_pendingFrame{nullptr}; // Retained until the stencil Sprite is available.
    bool _hasPendingFrame{false};
    ccstd::string _publicSpriteId; // Identify the selected sibling without retaining it past removal.
    bool _attached{false};
    bool _stencilActive{true};
    void setUITransform(UITransform *transform);
    void updateRenderer() override;
    void onUITransformChanged() override { markRenderDirty(); }
    void attach();
    Sprite *getStencilSprite() const;
    void clearSpriteStencil();
    GraphicsGeometry _geometry;
    GraphicsMesh _mesh;
    Graphics *_sourceGraphics{nullptr}; // borrowed, registered in source->_stencils
    UITransform *_transform{nullptr};
    UITransform::LayoutChanged::EventID _layoutChanged;
    UITransform::LayoutDestroyed::EventID _layoutDestroyed;
    int32_t _type{0};
    int32_t _priority{0};
    uint32_t _segments{64};
    float _alphaThreshold{0.1F};
    float _radius{0.F};
    bool _inverted{false};
    bool _shapeDirty{true};
    float _width{0};
    float _height{0};
    float _anchorX{0};
    float _anchorY{0};
};
} // namespace cc
