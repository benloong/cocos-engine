/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.

 http://www.cocos.com

 Permission is hereby granted, free of charge, to any person obtaining a copy
 of this software and associated documentation files (the "Software"), to deal
 in the Software without restriction, including without limitation the rights
 to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 copies of the Software, and to permit persons to whom the Software is
 furnished to do so, subject to the following conditions:

 The above copyright notice and this permission notice shall be included in
 all copies or substantial portions of the Software.

 THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
 THE SOFTWARE.
****************************************************************************/

#pragma once
#include "core/event/Event.h"
#include "2d/framework/UIComponentType.h"

#include <cstdint>
#include <functional>

#include "core/scene-graph/Node.h"
#include "math/Geometry.h"
#include "math/Mat4.h"
#include "math/Vec2.h"
#include "math/Vec3.h"

namespace cc {
class RuntimeEventTarget;

/** Node-owned UI layout, hit testing and coordinate conversion. */
class UITransform final : public Component {
#ifndef SWIG
protected:
    CC_DECLARE_COMPONENT_CLASS(UITransform)
#endif

private:
    IMPL_EVENT_TARGET(UITransform)
    DECLARE_TARGET_EVENT_BEGIN(UITransform)
    TARGET_EVENT_ARG0(LayoutChanged)
    TARGET_EVENT_ARG0(LayoutDestroyed)
    DECLARE_TARGET_EVENT_END()
public:
    static constexpr uint32_t TYPE_ID = static_cast<uint32_t>(UIComponentTypeId::UITransform);

    enum class Change { SIZE, ANCHOR, ORDER, PARENT };
    using ChangeListener = void (*)(UITransform *, Change);
    static void setChangeListener(ChangeListener listener) { _listener = listener; }
    static void setNativeLayoutSignals(bool enabled);
    // Native owns the queue and permutation. The optional bridge publishes the
    // existing script child-array/input view only when a permutation changes.
    using SiblingOrderBridge = bool (*)(Node *);
    using SiblingOrderOwnership = void (*)(Node *, bool retain);
    static void installSiblingOrder(RuntimeEventTarget &events, SiblingOrderBridge bridge, SiblingOrderOwnership ownership = nullptr);
    static void shutdownSiblingOrder();
    static void queueSiblingOrder(Node *parent);
    static void clearSiblingOrder();
    static bool applySiblingOrder();
    UITransform() = default;
    ~UITransform() override { setNode(nullptr); emit<LayoutDestroyed>(); }
    explicit UITransform(Node *node);
    void setNode(Node *node) override;

    uint32_t getTypeId() const override { return TYPE_ID; }

    const Vec2 &getContentSize() const { return _contentSize; }
    void setContentSize(const Vec2 &size);
    void setContentSize(float width, float height);
    void setContentSizeXY(float width, float height) { setContentSize(width, height); }

    float getWidth() const { return _contentSize.x; }
    void setWidth(float width) { setContentSize(width, _contentSize.y); }

    float getHeight() const { return _contentSize.y; }
    void setHeight(float height) { setContentSize(_contentSize.x, height); }

    const Vec2 &getAnchorPoint() const { return _anchorPoint; }
    void setAnchorPoint(const Vec2 &anchor);
    void setAnchorPoint(float x, float y);
    void setAnchorPointXY(float x, float y) { setAnchorPoint(x, y); }

    float getAnchorX() const { return _anchorPoint.x; }
    void setAnchorX(float x) { setAnchorPoint(x, _anchorPoint.y); }

    float getAnchorY() const { return _anchorPoint.y; }
    void setAnchorY(float y) { setAnchorPoint(_anchorPoint.x, y); }

    int32_t getPriority() const { return _priority; }
    void setPriority(int32_t priority);
    uint32_t getCameraPriority() const;

    /**
     * Bounding box in the parent coordinate space (self only).
     */
    Rect getBoundingBox() const;
    cc::Rect getSelfBoundingBoxToWorld() const;

    /**
     * Bounding box in world space (self + direct active children).
     */
    Rect getBoundingBoxToWorld() const;
    Rect getBoundingBoxTo(const Mat4 &targetMat) const;

    Vec2 convertToNodeSpaceAR(const Vec2 &worldPoint) const;
    Vec2 convertToWorldSpaceAR(const Vec2 &nodePoint) const;
    cc::Vec3 convertToNodeSpaceARXYZ(float x, float y, float z) const;
    cc::Vec3 convertToWorldSpaceARXYZ(float x, float y, float z) const;
    bool containsWorldPoint(const Vec2 &worldPoint) const;

    // Scalar wrappers for the JS thin shell (Vec2 is not bound yet).
    float getBoundingBoxX() const { return getBoundingBox().x; }
    float getBoundingBoxY() const { return getBoundingBox().y; }
    float getBoundingBoxWidth() const { return getBoundingBox().width; }
    float getBoundingBoxHeight() const { return getBoundingBox().height; }
    float getBoundingBoxToWorldX() const { return getBoundingBoxToWorld().x; }
    float getBoundingBoxToWorldY() const { return getBoundingBoxToWorld().y; }
    float getBoundingBoxToWorldWidth() const { return getBoundingBoxToWorld().width; }
    float getBoundingBoxToWorldHeight() const { return getBoundingBoxToWorld().height; }
    float convertToNodeSpaceARX(float x, float y) const { return convertToNodeSpaceAR(Vec2(x, y)).x; }
    float convertToNodeSpaceARY(float x, float y) const { return convertToNodeSpaceAR(Vec2(x, y)).y; }
    float convertToWorldSpaceARX(float x, float y) const { return convertToWorldSpaceAR(Vec2(x, y)).x; }
    float convertToWorldSpaceARY(float x, float y) const { return convertToWorldSpaceAR(Vec2(x, y)).y; }
    bool containsWorldPointXY(float x, float y) const { return containsWorldPoint(Vec2(x, y)); }
    bool hitTestWorldXY(float worldX, float worldY) const;
    bool hitTestXY(float screenX, float screenY, uint32_t windowId = 0) const;
    cc::Vec2 getHitTestWorldPointXY(float screenX, float screenY, uint32_t windowId) const;

    float getBoundingBoxToX(const Mat4 &targetMat) const { return getBoundingBoxTo(targetMat).x; }
    float getBoundingBoxToY(const Mat4 &targetMat) const { return getBoundingBoxTo(targetMat).y; }
    float getBoundingBoxToWidth(const Mat4 &targetMat) const { return getBoundingBoxTo(targetMat).width; }
    float getBoundingBoxToHeight(const Mat4 &targetMat) const { return getBoundingBoxTo(targetMat).height; }

    void setSizeChangedCallback(const std::function<void(float, float)> &callback) { _sizeChangedCallback = callback; }
    void detach() { _sizeChangedCallback = nullptr; setNode(nullptr); }

protected:
    Component *createCloneInstance() const override;
    bool copyCloneState(Component &target, NodeCloneContext &context) const override;

private:
    uint8_t getLifecycleHooks() const override { return LOAD | ENABLE | DISABLE; }
    int32_t getExecutionOrder() const override { return 110; }
    void invokeOnLoad() override { notify(Change::ORDER); }
    void invokeOnEnable() override;
    void invokeOnDisable() override;
    void releaseResources() override { _sizeChangedCallback = nullptr; }
    void notify(Change change);
    inline static ChangeListener _listener{nullptr};
    Node::ParentChanged::EventID _parentChanged;
    bool tryHitTestXY(float screenX, float screenY, uint32_t windowId, Vec2 *worldPoint) const;
    void onDetach() override {
        if (!_node) _sizeChangedCallback = nullptr;
    }
    std::function<void(float, float)> _sizeChangedCallback;
    Vec2 _contentSize{100.F, 100.F};
    Vec2 _anchorPoint{0.5F, 0.5F};
    int32_t _priority{0};
};

} // namespace cc
