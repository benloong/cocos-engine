/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "2d/framework/ToggleContainer.h"
#include <algorithm>
#include "2d/framework/Toggle.h"
#include "core/scene-graph/NodeCloneContext.h"
#include "core/scene-graph/NodeEventProcessor.h"

namespace cc {

CC_DEFINE_COMPONENT_CLASS(ToggleContainer, Component);
namespace {
struct RetainedToggles {
    explicit RetainedToggles(std::vector<Toggle *> values) : items(std::move(values)) {
        for (auto *item : items) item->addRef();
    }
    ~RetainedToggles() {
        for (auto *item : items) item->release();
    }
    std::vector<Toggle *> items;
};
template <class Function>
bool retainedCall(ToggleContainer *owner, Function call) {
    const bool retained = owner->getRefCount() != 0;
    if (retained) owner->addRef();
    try {
        const bool ok = call();
        if (retained) owner->release();
        return ok;
    } catch (...) {
        if (retained) owner->release();
        throw;
    }
}
} // namespace
ToggleContainer::~ToggleContainer() { releaseResources(); }
std::vector<Toggle *> ToggleContainer::getToggleItems() const {
    std::vector<Toggle *> result;
    if (_node)
        for (const auto &child : _node->getChildren()) {
            auto *toggle = child->getComponent<Toggle>();
            if (toggle && toggle->isEnabled()) result.push_back(toggle);
        }
    return result;
}
std::vector<Toggle *> ToggleContainer::activeToggles() const {
    auto values = getToggleItems();
    values.erase(std::remove_if(values.begin(), values.end(), [](Toggle *value) { return !value->getIsChecked(); }), values.end());
    return values;
}
bool ToggleContainer::anyTogglesChecked() const {
    for (auto *item : getToggleItems())
        if (item->getIsChecked()) return true;
    return false;
}
bool ToggleContainer::notifyToggleCheck(Toggle *toggle, bool emit) {
    if (!isEnabledInHierarchy()) return true;
    return retainedCall(this, [&] {
        // Re-evaluate the child query on every iteration, including changes
        // made by an earlier toggle's user callback.
        for (size_t i = 0;; ++i) {
            auto items = getToggleItems();
            if (i >= items.size()) break;
            auto *item = items[i];
            if (item == toggle) continue;
            if (!(emit ? item->setIsChecked(false) : item->setIsCheckedWithoutNotify(false))) return false;
        }
        RuntimeEventTarget::Event event;
        event.arguments[0] = static_cast<CCObject *>(toggle);
        return _checkHandlers.emit("check", event);
    });
}
bool ToggleContainer::ensureValidState() {
    return retainedCall(this, [&] {
        RetainedToggles toggles(getToggleItems());
        if (!_allowSwitchOff && !anyTogglesChecked() && !toggles.items.empty()) {
            auto *first = toggles.items.front();
            if (!first->setIsChecked(true) || !notifyToggleCheck(first)) return false;
        }
        RetainedToggles active(activeToggles());
        for (size_t i = 1; i < active.items.size(); ++i)
            if (!active.items[i]->setIsChecked(false)) return false;
        return true;
    });
}
void ToggleContainer::invokeOnEnable() {
    if (!ensureValidState()) return;
    if (!_node || _eventNode) return;
    _eventNode = _node;
    _node->ensureRuntimeChildSignals();
    class Listener final : public RuntimeEventTarget::Listener {
    public:
        ToggleContainer *owner;
        bool invoke(const RuntimeEventTarget::Event &) override { return owner->ensureValidState(); }
    };
    auto *listener = new Listener();
    listener->addRef();
    listener->owner = this;
    listener->callback = reinterpret_cast<uintptr_t>(listener);
    listener->target = reinterpret_cast<uintptr_t>(this);
    _childrenChanged = listener->callback;
    auto &events = _node->getRuntimeEventProcessor()->listeners(false);
    events.on("child-added", listener);
    events.on("child-removed", listener);
    listener->release();
}
void ToggleContainer::onDetach() {
    auto *node = _eventNode;
    _eventNode = nullptr;
    if (node) {
        if (auto *processor = node->getRuntimeEventProcessor(false)) {
            auto &events = processor->listeners(false);
            events.off("child-added", _childrenChanged, reinterpret_cast<uintptr_t>(this));
            events.off("child-removed", _childrenChanged, reinterpret_cast<uintptr_t>(this));
        }
    }
}
void ToggleContainer::invokeOnDisable() { onDetach(); }
void ToggleContainer::invokeOnDestroy() { onDetach(); }
void ToggleContainer::releaseResources() {
    onDetach();
    _checkHandlers.clear();
}

bool ToggleContainer::copyCloneState(Component &value, NodeCloneContext &context) const {
    if (!Component::copyCloneState(value, context)) return false;
    auto &target = static_cast<ToggleContainer &>(value);
    target._allowSwitchOff = _allowSwitchOff;

    return true;
}

Component *ToggleContainer::createCloneInstance() const { return Component::create<ToggleContainer>(); }
} // namespace cc
