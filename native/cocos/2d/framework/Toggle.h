/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once
#include "2d/framework/Button.h"

namespace cc {
class ToggleContainer;

class Toggle final : public Button {
#ifndef SWIG
protected:
    CC_DECLARE_COMPONENT_CLASS(Toggle)
#endif

public:
    static constexpr uint32_t TYPE_ID = static_cast<uint32_t>(UIComponentTypeId::Toggle);
    ~Toggle() override;
    uint32_t getTypeId() const override { return TYPE_ID; }
    bool getIsChecked() const { return _checked; }
    bool setIsChecked(bool value) { return setChecked(value, true); }
    bool setIsCheckedWithoutNotify(bool value) { return setChecked(value, false); }
    Sprite *getCheckMark() const { return _checkMark; }
    void setCheckMark(Sprite *value);
    RuntimeEventTarget &getCheckHandlers() { return _checkHandlers; }
    ToggleContainer *getContainer() const;
    void onDetach() override;

protected:
    void invokeOnEnable() override;
    void invokeOnDisable() override;
    void releaseResources() override;

protected:
    Component *createCloneInstance() const override;
    bool copyCloneState(Component &target, NodeCloneContext &context) const override;

private:
    bool setChecked(bool value, bool emit);
    bool emitToggle();
    void playEffect();
    void stopClick();
    bool _checked{true};
    Sprite *_checkMark{nullptr};
    Node *_clickNode{nullptr};
    uint64_t _click{0};
    RuntimeEventTarget _checkHandlers;
};
} // namespace cc
