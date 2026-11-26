/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "core/scene-graph/NodeEventProcessor.h"
#include "core/scene-graph/Node.h"

namespace cc {
namespace {
uint64_t inputOrderRevision{0};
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
        for (auto *parent = _owner->getParent(); parent; parent = parent->getParent()) {
            auto *processor = parent->getRuntimeEventProcessor(false);
            if (processor && processor->listeners(false).has(event.type)) { retained.retain(parent); bubbling.push_back(parent); }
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
