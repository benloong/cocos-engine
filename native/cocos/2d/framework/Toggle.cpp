/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "2d/framework/Toggle.h"
#include "2d/components/Sprite.h"
#include "2d/framework/ToggleContainer.h"
#include "core/scene-graph/Node.h"
#include "core/scene-graph/NodeCloneContext.h"
#include "core/scene-graph/NodeEventProcessor.h"

namespace cc {

CC_DEFINE_COMPONENT_CLASS(Toggle, Button);
Toggle::~Toggle() { releaseResources(); }
ToggleContainer *Toggle::getContainer() const {
    auto *parent = _node ? _node->getParent() : nullptr;
    return parent ? parent->getComponent<ToggleContainer>() : nullptr;
}
void Toggle::setCheckMark(Sprite *value) {
    if (_checkMark == value) return;
    if (value) value->addRef();
    auto *old = _checkMark;
    _checkMark = value;
    if (old) old->release();
}
void Toggle::playEffect() {
    if (_checkMark && _checkMark->getNode()) _checkMark->getNode()->setActive(_checked);
}
bool Toggle::setChecked(bool value, bool emit) {
    if (_checked == value) return true;
    const bool retained = getRefCount() != 0;
    if (retained) addRef();
    const auto run = [&] {
        _checked = value;
        auto *group = getContainer();
        if (group && group->isEnabled() && isEnabled() && (value || (!group->anyTogglesChecked() && !group->getAllowSwitchOff()))) {
            _checked = true;
            if (!group->notifyToggleCheck(this, emit)) return false;
        }
        playEffect();
        return !emit || emitToggle();
    };
    try {
        const bool ok = run();
        if (retained) release();
        return ok;
    } catch (...) {
        if (retained) release();
        throw;
    }
}
bool Toggle::emitToggle() {
    RuntimeEventTarget::Event event;
    event.arguments[0] = static_cast<CCObject *>(this);
    if (_node && !_node->getRuntimeEventProcessor()->emit("toggle", event)) return false;
    return _checkHandlers.emit("check", event);
}
void Toggle::invokeOnEnable() {
    Button::invokeOnEnable();
    playEffect();
    if (!_node || _clickNode) return;
    class Listener final : public RuntimeEventTarget::Listener {
    public:
        Toggle *owner;
        bool invoke(const RuntimeEventTarget::Event &) override { return owner->setIsChecked(!owner->getIsChecked()); }
    };
    auto *listener = new Listener();
    listener->addRef();
    listener->owner = this;
    listener->callback = reinterpret_cast<uintptr_t>(listener);
    listener->target = reinterpret_cast<uintptr_t>(this);
    _click = listener->callback;
    _clickNode = _node;
    _node->getRuntimeEventProcessor()->listeners(false).on("click", listener);
    listener->release();
}
void Toggle::stopClick() {
    auto *node = _clickNode;
    _clickNode = nullptr;
    if (node)
        if (auto *events = node->getRuntimeEventProcessor(false)) events->listeners(false).off("click", _click, reinterpret_cast<uintptr_t>(this));
}
void Toggle::invokeOnDisable() {
    Button::invokeOnDisable();
    stopClick();
}
void Toggle::onDetach() {
    stopClick();
    Button::onDetach();
}
void Toggle::releaseResources() {
    stopClick();
    setCheckMark(nullptr);
    _checkHandlers.clear();
    Button::releaseResources();
}

bool Toggle::copyCloneState(Component &value, NodeCloneContext &context) const {
    if (!Button::copyCloneState(value, context)) return false;
    auto &target = static_cast<Toggle &>(value);
    target._checked = _checked;
    target.setCheckMark(context.resolveComponent(_checkMark));
    return true;
}

Component *Toggle::createCloneInstance() const { return Component::create<Toggle>(); }
} // namespace cc
