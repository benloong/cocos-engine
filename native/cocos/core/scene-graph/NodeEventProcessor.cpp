/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "core/scene-graph/NodeEventProcessor.h"
#include "core/scene-graph/Node.h"
#include "core/input/PointerEventDispatcher.h"
#include "core/input/TouchClaims.h"
#include <algorithm>

namespace cc {
namespace {
uint64_t inputOrderRevision{0};
void (*touchObserver)(Node*, input::Touch*){nullptr};
void (*touchOwnerDestroyed)(Node*){nullptr};
bool (*pointerDelivery)(Node*, PointerEvent&){nullptr};
struct DispatchNodes {
    std::vector<Node *> nodes;
    ~DispatchNodes() { for (auto *node : nodes) node->release(); }
    void retain(Node *node) {
        // Zero-reference stack/internal nodes remain caller-owned.
        if (node->getRefCount() != 0) { node->addRef(); nodes.push_back(node); }
    }
};
}

uint64_t NodeEventProcessor::getInputOrderRevision() { return inputOrderRevision; }
void NodeEventProcessor::markInputOrderDirty() { ++inputOrderRevision; }
NodeEventProcessor::~NodeEventProcessor() {
    destroyPointerProcessors(); setDispatchingTouch(nullptr);
    if (touchOwnerDestroyed) touchOwnerDestroyed(_owner);
    if (_touchClaims) _touchClaims->release();
}
input::TouchClaims* NodeEventProcessor::getTouchClaims() {
    if (!_touchClaims) { _touchClaims = new input::TouchClaims(); _touchClaims->addRef(); }
    return _touchClaims;
}
void NodeEventProcessor::setTouchObserver(void (*callback)(Node*, input::Touch*), void (*destroyed)(Node*)) {
    touchObserver = callback; touchOwnerDestroyed = destroyed;
}
void NodeEventProcessor::setDispatchingTouch(input::Touch* touch) {
    if (_dispatchingTouch == touch) return;
    if (touch) touch->addRef();
    auto* previous = _dispatchingTouch; _dispatchingTouch = touch;
    if (touchObserver && !RuntimeEventTarget::isNativeDispatch()) touchObserver(_owner, touch);
    if (previous) previous->release();
}
void NodeEventProcessor::destroyPointerProcessors() {
    if (_pointerDispatcher) _pointerDispatcher->removeNode(_owner);
}
void NodeEventProcessor::setPointerDelivery(bool (*callback)(Node*, PointerEvent&)) { pointerDelivery = callback; }
bool NodeEventProcessor::dispatchPointer(PointerEvent& event) {
    return pointerDelivery && !RuntimeEventTarget::isNativeDispatch() ? pointerDelivery(_owner, event) : dispatch(event);
}
bool NodeEventProcessor::destroyInput() {
    clear(); destroyPointerProcessors();
    if (!_dispatchingTouch) return true;
    PointerEvent cancel; cancel.type = "touch-cancel"; cancel.device = PointerEvent::Device::TOUCH;
    cancel.processorOnly = true; cancel.bubbles = true; cancel.setTouch(_dispatchingTouch); cancel.setOriginalTouch(_dispatchingTouch);
    if (!dispatchPointer(cancel)) return false;
    setDispatchingTouch(nullptr); return true;
}

void NodeEventProcessor::setEnabled(bool enabled, bool recursive) {
    // Match pause/resumeSystemEvents: an unchanged parent stops recursion.
    if (_enabled == enabled) return;
    _enabled = enabled;
    markInputOrderDirty();
    if (recursive) {
        for (const auto& child : _owner->getChildren()) {
            child->getRuntimeEventProcessor()->setEnabled(enabled, true);
        }
    }
}

struct NodeEventProcessor::DispatchFrame {
    DispatchFrame*& top;
    DispatchFrame* previous;
    bool saved{false};
    std::vector<Node*> ancestry;
    DispatchNodes retained;
    explicit DispatchFrame(DispatchFrame*& stack) : top(stack), previous(stack) { top = this; }
    ~DispatchFrame() { top = previous; }
    Node* after(Node* node) const {
        const auto found = std::find(ancestry.begin(), ancestry.end(), node);
        return found != ancestry.end() && found + 1 != ancestry.end() ? *(found + 1) : nullptr;
    }
};

void NodeEventProcessor::preserveDispatchAncestry() {
    for (auto* frame = _dispatch; frame; frame = frame->previous) {
        if (frame->saved) continue;
        frame->saved = true;
        for (auto* parent = _owner->getParent(); parent; parent = parent->getParent()) {
            frame->ancestry.push_back(parent); frame->retained.retain(parent);
        }
    }
}

bool NodeEventProcessor::has(const std::string &event, uint64_t callback, uint64_t target) const {
    return _bubbling.has(event, callback, target) || _capturing.has(event, callback, target);
}

bool NodeEventProcessor::emit(const std::string &event, const RuntimeEventTarget::Event &payload) {
    DispatchNodes retained;
    retained.retain(_owner);
    return _bubbling.emit(event, payload);
}

bool NodeEventProcessor::dispatch(NodeEvent &event) {
    DispatchNodes retained;
    DispatchFrame frame(_dispatch);
    std::vector<Node *> capturing;
    std::vector<Node *> bubbling;
    struct DispatchView {
        NodeEvent &event;
        ~DispatchView() {
            if (event.finishScript) event.finishScript(event);
            event.capturingTargets = event.path = nullptr;
        }
    } view{event};
    retained.retain(_owner);
    event.target = _owner;
    RuntimeEventTarget::Event payload;
    payload.nodeEvent = &event;
    for (auto *parent = _owner->getParent(); parent; parent = parent->getParent()) {
        auto *processor = parent->getRuntimeEventProcessor(false);
        if (processor && processor->listeners(true).has(event.type)) { retained.retain(parent); capturing.push_back(parent); }
    }
    event.phase = NodeEvent::Phase::CAPTURING;
    event.path = event.capturingTargets = &capturing;
    if (event.retainScriptPath && !event.retainScriptPath(event, capturing)) return false;
    for (auto iter = capturing.rbegin(); iter != capturing.rend(); ++iter) {
        event.currentTarget = *iter;
        auto *processor = (*iter)->getRuntimeEventProcessor(false);
        if (!processor->listeners(true).emit(event.type, payload)) return false;
        if (event.propagationStopped) return true;
    }
    event.capturingTargets = nullptr;
    event.phase = NodeEvent::Phase::AT_TARGET;
    event.currentTarget = _owner;
    if (!_capturing.emit(event.type, payload)) return false;
    if (!event.propagationImmediateStopped && !_bubbling.emit(event.type, payload)) return false;
    if (!event.propagationStopped && event.bubbles) {
        // Capturing callbacks may have moved the target. The existing runtime
        // computes its bubbling path after target listeners, rather than reusing capture.
        auto* parent = _owner->getParent();
        if (!parent && frame.saved && !frame.ancestry.empty()) parent = frame.ancestry.front();
        for (; parent;) {
            auto *processor = parent->getRuntimeEventProcessor(false);
            if (processor && processor->listeners(false).has(event.type)) { retained.retain(parent); bubbling.push_back(parent); }
            auto* next = parent->getParent();
            if (!next && !!(parent->_objFlags & (CCObject::Flags::DESTROYING | CCObject::Flags::DESTROYED))) next = frame.after(parent);
            parent = next;
        }
        event.phase = NodeEvent::Phase::BUBBLING;
        event.path = &bubbling;
        if (event.retainScriptPath && !event.retainScriptPath(event, bubbling)) return false;
        for (auto *node : bubbling) {
            event.currentTarget = node;
            if (!node->getRuntimeEventProcessor(false)->listeners(false).emit(event.type, payload)) return false;
            if (event.propagationStopped) return true;
        }
    }
    return true;
}

void NodeEventProcessor::removeTarget(uint64_t target) {
    _capturing.removeTarget(target);
    _bubbling.removeTarget(target);
}

void NodeEventProcessor::clear() {
    _capturing.clear();
    _bubbling.clear();
}
} // namespace cc
