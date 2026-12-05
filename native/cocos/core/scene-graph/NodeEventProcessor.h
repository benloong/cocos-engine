/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once

#include "core/event/RuntimeEventTarget.h"

namespace cc {
class Node;
class PointerEventDispatcher;
namespace input {
class Touch;
class TouchClaims;
} // namespace input
struct PointerEvent;

struct NodeEvent {
    enum class Phase : uint8_t { NONE,
                                 CAPTURING,
                                 AT_TARGET,
                                 BUBBLING };
    std::string type;
    Node *target{nullptr};
    Node *currentTarget{nullptr};
    Phase phase{Phase::NONE};
    bool bubbles{false};
    bool propagationStopped{false};
    bool propagationImmediateStopped{false};
    const std::vector<Node *> *capturingTargets{nullptr};
    const std::vector<Node *> *path{nullptr};
    void *scriptData{nullptr}; // Borrowed only during synchronous dispatch.
    PointerEvent *pointer{nullptr};
    bool (*retainScriptPath)(NodeEvent &, const std::vector<Node *> &){nullptr};
    void (*finishScript)(NodeEvent &){nullptr};
    void stopPropagation() { propagationStopped = true; }
    void stopPropagationImmediate() {
        propagationStopped = propagationImmediateStopped = true;
    }
};

class NodeEventProcessor final {
public:
    explicit NodeEventProcessor(Node *owner) : _owner(owner) {}
    ~NodeEventProcessor();
    PointerEventDispatcher *getPointerDispatcher() const { return _pointerDispatcher; }
    void setPointerDispatcher(PointerEventDispatcher *value) { _pointerDispatcher = value; }
    void destroyPointerProcessors();
    bool isMouseInside() const { return _mouseInside; }
    void setMouseInside(bool value) { _mouseInside = value; }
    bool isMouseOutsideWindow() const { return _mouseOutsideWindow; }
    void setMouseOutsideWindow(bool value) { _mouseOutsideWindow = value; }
    input::TouchClaims *getTouchClaims();
    input::TouchClaims *peekTouchClaims() const { return _touchClaims; }
    input::Touch *getDispatchingTouch() const { return _dispatchingTouch; }
    void setDispatchingTouch(input::Touch *touch);
    bool shouldHandleTouch() const { return _handleTouch; }
    void setShouldHandleTouch(bool value) { _handleTouch = value; }
    uint64_t getScriptViewIdentity() const { return _scriptViewIdentity; }
    void setScriptViewIdentity(uint64_t identity) { _scriptViewIdentity = identity; }
    static void setTouchObserver(void (*callback)(Node *, input::Touch *), void (*destroyed)(Node *) = nullptr);
    RuntimeEventTarget &listeners(bool capture) { return capture ? _capturing : _bubbling; }
    bool has(const std::string &event, uint64_t callback = 0, uint64_t target = 0) const;
    bool emit(const std::string &event, const RuntimeEventTarget::Event &payload = {});
    bool dispatch(NodeEvent &event);
    bool dispatchPointer(PointerEvent &event);
    bool destroyInput();
    static void setPointerDelivery(bool (*callback)(Node *, PointerEvent &));
    void removeTarget(uint64_t target);
    void clear();
    bool isEnabled() const { return _enabled; }
    void setEnabled(bool enabled, bool recursive = false);
    static uint64_t getInputOrderRevision();
    static void markInputOrderDirty();
    void preserveDispatchAncestry();

private:
    Node *_owner;
    bool _enabled{false};
    bool _mouseInside{false};
    bool _mouseOutsideWindow{false};
    bool _handleTouch{false};
    uint64_t _scriptViewIdentity{0};
    input::TouchClaims *_touchClaims{nullptr};
    input::Touch *_dispatchingTouch{nullptr};
    PointerEventDispatcher *_pointerDispatcher{nullptr}; // Registry clears this weak association before releasing owners.
    struct DispatchFrame;
    DispatchFrame *_dispatch{nullptr};
    RuntimeEventTarget _capturing{true};
    RuntimeEventTarget _bubbling{true};
};
} // namespace cc
