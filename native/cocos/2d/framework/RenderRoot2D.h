/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.

 http://www.cocos.com
****************************************************************************/

#pragma once
#include "2d/framework/UIComponentType.h"

#include "core/component/Component.h"

namespace cc {

class Node;

/**
 * Native RenderRoot2D registration. Owns the node -> Batcher2d root list
 * membership for explicit and Canvas-owned roots.
 */
class RenderRoot2D final : public Component {
#ifndef SWIG
protected:
    CC_DECLARE_COMPONENT_CLASS(RenderRoot2D)
#endif

public:
    static constexpr uint32_t TYPE_ID = static_cast<uint32_t>(UIComponentTypeId::RenderRoot2D);
    RenderRoot2D() = default;
    explicit RenderRoot2D(bool implicit) : _canvasDependency(implicit) {
        if (implicit) {
            _enabled = false;
            setHideFlags(Flags::DONT_SAVE);
        }
    }
    ~RenderRoot2D() override;
    bool isCanvasDependency() const { return _canvasDependency; }

    uint32_t getTypeId() const override { return TYPE_ID; }
    void onDetach() override;
    void invokeOnLoad() override;
    uint8_t getLifecycleHooks() const override { return LOAD | ENABLE | DISABLE; }
    int32_t getExecutionOrder() const override { return 100; }
    void onEnable() override { registerNode(); }
    void onDisable() override { unregisterNode(); }

protected:
    Component *createCloneInstance() const override;
    bool copyCloneState(Component &target, NodeCloneContext &context) const override;

private:
    void registerNode();
    void unregisterNode();
    bool _registered{false};
    bool _canvasDependency{false};
};

} // namespace cc
