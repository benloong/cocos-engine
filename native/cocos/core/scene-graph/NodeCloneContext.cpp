/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "core/scene-graph/NodeCloneContext.h"

#include <typeinfo>
#include "core/component/Component.h"
#include "core/component/ScriptComponent.h"
#include "core/scene-graph/Node.h"

namespace cc {
NodeCloneContext::NodeCloneContext() = default;
NodeCloneContext::NodeCloneContext(ScriptAdapter adapter) : _adapter(adapter) {}

NodeCloneContext::~NodeCloneContext() {
    if (!_committed) {
        for (const auto &pair : _nodes) {
            if (pair.target && isObjectValid(pair.target)) pair.target->destroyImmediate();
        }
    }
    for (auto it = _allocated.rbegin(); it != _allocated.rend(); ++it) (*it)->release();
    for (auto *source : _sources) source->release();
}

void NodeCloneContext::retainClone(CCObject *object) {
    try {
        _allocated.push_back(object);
    } catch (...) {
        object->release();
        throw;
    }
}

CCObject *NodeCloneContext::mapped(const CCObject *source) const {
    const auto found = _objects.find(source);
    return found == _objects.end() ? const_cast<CCObject *>(source) : found->second;
}
Node *NodeCloneContext::resolve(const Node *source) const { return static_cast<Node *>(mapped(source)); }
Component *NodeCloneContext::resolve(const Component *source) const { return static_cast<Component *>(mapped(source)); }

bool NodeCloneContext::includeNode(const Node *source) {
    if (!source || !isObjectValid(const_cast<Node *>(source))) {
        _error = Error::INVALID_SOURCE;
        return false;
    }
    if (_objects.find(source) != _objects.end()) return true;
    if (!_collecting) {
        _error = Error::COPY_FAILED;
        return false;
    }
    _objects.emplace(source, nullptr);
    // Standalone native callers may own a stack Node. Such a caller keeps
    // it alive for the operation; never turn its zero count into heap ownership.
    if (source->getRefCount()) {
        _sources.push_back(const_cast<Node *>(source));
        const_cast<Node *>(source)->addRef();
    }
    _nodes.push_back({source, nullptr});
    for (auto *component : source->getComponents()) {
        if (!isObjectValid(component)) continue;
        _objects.emplace(component, nullptr);
        _sources.push_back(component);
        component->addRef();
        _components.push_back({component, nullptr, source});
    }
    for (const auto &child : source->getChildren()) {
        bool runtimeChild = false;
        for (auto *component : source->getComponents()) {
            if (component->ownsCloneRuntimeChild(child.get())) {
                runtimeChild = true;
                break;
            }
        }
        if (runtimeChild || !isObjectValid(child.get())) continue;
        _edges.push_back({source, child.get()});
        if (!includeNode(child.get())) return false;
    }
    // Component-owned helper graphs are independent of the visible tree.
    for (auto *component : source->getComponents()) {
        if (!component->collectCloneDependencies(*this)) return false;
    }
    return true;
}

bool NodeCloneContext::copyScript(const ScriptComponent *source, ScriptComponent *target) {
    if (!_adapter.copy) {
        _error = Error::SCRIPT_ADAPTER_REQUIRED;
        return false;
    }
    return _adapter.copy(_adapter.data, source, target, *this);
}

Node *NodeCloneContext::clone(const Node *source, bool dontSyncChildPrefab) {
    if (_used) return nullptr;
    _used = true;
    if (!includeNode(source)) return nullptr;
    _collecting = false;
    for (auto &pair : _nodes) {
        auto *target = pair.source->createCloneInstance();
        if (!target || typeid(*target) != typeid(*pair.source)) {
            if (target) target->release();
            _error = Error::UNSUPPORTED_NODE;
            return nullptr;
        }
        retainClone(target);
        pair.target = target;
        _objects[pair.source] = target;
    }
    for (auto &pair : _components) {
        auto *target = pair.source->createCloneInstance();
        if (!target || target->getNode() || typeid(*target) != typeid(*pair.source)) {
            if (target) target->release();
            _error = Error::UNSUPPORTED_COMPONENT;
            return nullptr;
        }
        retainClone(target);
        pair.target = target;
        _objects[pair.source] = target;
    }
    for (const auto &pair : _nodes) {
        if (!pair.source->copyCloneState(*pair.target, *this)) {
            _error = Error::COPY_FAILED;
            return nullptr;
        }
    }
    for (const auto &pair : _components) {
        if (!pair.source->copyCloneState(*pair.target, *this)) {
            _error = Error::COPY_FAILED;
            return nullptr;
        }
    }
    for (const auto &edge : _edges) resolve(edge.parent)->addChild(resolve(edge.child));
    for (const auto &pair : _components) {
        if (!resolve(pair.owner)->attachComponent(pair.target)) {
            _error = Error::COPY_FAILED;
            return nullptr;
        }
    }
    for (const auto &pair : _components) {
        if (const auto *script = dynamic_cast<const ScriptComponent *>(pair.source)) {
            if (!copyScript(script, static_cast<ScriptComponent *>(pair.target)) || _error != Error::NONE) {
                if (_error == Error::NONE) _error = Error::COPY_FAILED;
                return nullptr;
            }
        }
    }
    // A user constructor can retire or unmount its destination. Never publish
    // a partial graph as a successful copy after such a callback.
    for (const auto &pair : _nodes) {
        if (!isObjectValid(pair.target, true)) {
            _error = Error::COPY_FAILED;
            return nullptr;
        }
    }
    for (const auto &pair : _components) {
        if (!isObjectValid(pair.target, true) || pair.target->getNode() != resolve(pair.owner)) {
            _error = Error::COPY_FAILED;
            return nullptr;
        }
    }
    auto *result = resolve(source);
    result->onBatchCreated(dontSyncChildPrefab);
    result->addRef();
    _committed = true;
    return result;
}
} // namespace cc
