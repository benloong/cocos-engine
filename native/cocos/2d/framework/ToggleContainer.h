/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once
#include <vector>
#include "2d/framework/UIComponentType.h"
#include "core/component/Component.h"
#include "core/event/RuntimeEventTarget.h"
#include "core/scene-graph/Node.h"

namespace cc {
class Toggle;
class ToggleContainer final : public Component {
#ifndef SWIG
protected:
    CC_DECLARE_COMPONENT_CLASS(ToggleContainer)
#endif

public:
    static constexpr uint32_t TYPE_ID = static_cast<uint32_t>(UIComponentTypeId::ToggleContainer);
    uint32_t getTypeId() const override { return TYPE_ID; }
    int32_t getExecutionOrder() const override { return 110; }
    uint8_t getLifecycleHooks() const override { return ENABLE | DISABLE | DESTROY; }
    ~ToggleContainer() override;
    bool getAllowSwitchOff() const { return _allowSwitchOff; }
    void setAllowSwitchOff(bool value) { _allowSwitchOff = value; }
    std::vector<Toggle *> getToggleItems() const;
    std::vector<Toggle *> activeToggles() const;
    bool anyTogglesChecked() const;
    bool notifyToggleCheck(Toggle *toggle, bool emit = true);
    bool ensureValidState();
    RuntimeEventTarget &getCheckHandlers() { return _checkHandlers; }
    void onDetach() override;

protected:
    void invokeOnEnable() override;
    void invokeOnDisable() override;
    void invokeOnDestroy() override;
    void releaseResources() override;

protected:
    Component *createCloneInstance() const override;
    bool copyCloneState(Component &target, NodeCloneContext &context) const override;

private:
    bool _allowSwitchOff{false};
    Node *_eventNode{nullptr};
    uint64_t _childrenChanged{0};
    RuntimeEventTarget _checkHandlers;
};
} // namespace cc
