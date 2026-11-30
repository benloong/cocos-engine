/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "core/scene-graph/NodeCloneContext.h"

#include <typeinfo>
#include "core/component/Component.h"
#include "core/component/ScriptComponent.h"
#include "core/scene-graph/Node.h"
#include "core/scene-graph/NodeCloneProgram.h"

namespace cc {
NodeCloneContext::NodeCloneContext() = default;
NodeCloneContext::NodeCloneContext(Adapter adapter) : _adapter(adapter) {}

bool NodeCloneContext::hasAdapter() const {
    return _adapter.copy || _adapter.create || _adapter.prepare || _adapter.copyNodeMetadata || _adapter.copyComponentMetadata || _adapter.createNode || _adapter.capture;
}

bool NodeCloneContext::copiesField(const CCObject *source, Field field) const {
    return (getCopyPatch(source) & field) != 0;
}

uint32_t NodeCloneContext::getCopyPatch(const CCObject *source) const {
    if (!_patches) return UINT32_MAX;
    const auto found = _patches->find(source);
    return found == _patches->end() ? UINT32_MAX : found->second;
}

NodeCloneContext::~NodeCloneContext() {
    rollback();
    for (auto it = _allocated.rbegin(); it != _allocated.rend(); ++it) (*it)->release();
    for (auto *source : _sources) source->release();
}

void NodeCloneContext::rollback() {
    if (!_committed) {
        for (auto *node : _preparedNodes) {
            if (node && isObjectValid(node)) node->destroyImmediate();
        }
        for (const auto &pair : _nodes) {
            if (!pair.reused && pair.target && isObjectValid(pair.target)) pair.target->destroyImmediate();
        }
        for (const auto &pair : _components) {
            if (pair.target && isObjectValid(pair.target)) pair.target->destroyImmediate();
        }
    }
}

void NodeCloneContext::retainClone(CCObject *object) {
    bool inserted = false;
    try {
        inserted = _allocatedObjects.emplace(object).second;
        if (!inserted) {
            object->release();
            return;
        }
        _allocated.push_back(object);
    } catch (...) {
        if (inserted) _allocatedObjects.erase(object);
        object->release();
        throw;
    }
}

size_t NodeCloneContext::reserveInstances(size_t count) {
    const auto first = _instances.size();
    _instances.resize(first + count, nullptr);
    return first;
}

bool NodeCloneContext::bindInstance(size_t index, CCObject *object, bool retain) {
    if (index >= _instances.size() || (object && !object->getRefCount())) return false;
    auto *current = _instances[index];
    if (current) return current == object;
    if (object && retain) {
        object->addRef();
        retainClone(object);
    }
    if (object) _instanceIndices.emplace(object, index);
    _instances[index] = object;
    return true;
}

CCObject *NodeCloneContext::resolveInstance(size_t index) const {
    return index < _instances.size() ? _instances[index] : nullptr;
}

CCObject *NodeCloneContext::mapped(const CCObject *source) const {
    const auto found = _objects.find(source);
    return found == _objects.end() ? const_cast<CCObject *>(source) : resolveInstance(found->second);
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
    _objects.emplace(source, reserveInstances(1));
    // Standalone native callers may own a stack Node. Such a caller keeps
    // it alive for the operation; never turn its zero count into heap ownership.
    if (source->getRefCount()) {
        _sources.push_back(const_cast<Node *>(source));
        const_cast<Node *>(source)->addRef();
    }
    const auto nodeIndex = _nodes.size();
    _nodes.push_back({source, nullptr});
    const auto firstComponent = _components.size();
    for (auto *component : source->getComponents()) {
        if (!isObjectValid(component)) continue;
        if (_capturing && !_adapter.capture && dynamic_cast<const ScriptComponent *>(component)) {
            _error = Error::SCRIPT_ADAPTER_REQUIRED;
            return false;
        }
        _objects.emplace(component, reserveInstances(1));
        _sources.push_back(component);
        component->addRef();
        _components.push_back({component, nullptr, source});
    }
    const auto componentEnd = _components.size();
    _nodes[nodeIndex].hasComponents = componentEnd != firstComponent;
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
        _nodes[nodeIndex].hasChildren = true;
        if (!includeNode(child.get())) return false;
    }
    // Component-owned helper graphs are independent of the visible tree.
    for (auto *component : source->getComponents()) {
        if (!component->collectCloneDependencies(*this)) return false;
    }
    // Node serialization visits children before its own component array.
    // Preserve that observable order for actual user constructors and fields.
    for (auto i = firstComponent; i < componentEnd; ++i) _componentConstructionOrder.push_back(i);
    return true;
}

bool NodeCloneContext::copyScript(const ScriptComponent *source, ScriptComponent *target) {
    const auto copy = _capturing ? _adapter.capture : _adapter.copy;
    if (!copy) {
        _error = Error::SCRIPT_ADAPTER_REQUIRED;
        return false;
    }
    return copy(_adapter.data, source, target, *this);
}

bool NodeCloneContext::visitObjects(void *data, bool (*visit)(void *, const CCObject *, CCObject *)) const {
    for (const auto &pair : _nodes) {
        if (!pair.target || !visit(data, pair.source, pair.target)) return false;
    }
    for (const auto &pair : _components) {
        if (!pair.target || !visit(data, pair.source, pair.target)) return false;
    }
    return true;
}

Node *NodeCloneContext::clone(const Node *source, bool dontSyncChildPrefab) {
    return cloneGraph(source, dontSyncChildPrefab, true);
}

Node *NodeCloneContext::cloneWithAdapter(const Node *source, Adapter adapter, bool dontSyncChildPrefab) {
    if (_used || hasAdapter()) return nullptr;
    const auto previous = _adapter;
    _adapter = adapter;
    Node *result;
    try {
        result = clone(source, dontSyncChildPrefab);
    } catch (...) {
        _adapter = previous;
        throw;
    }
    _adapter = previous;
    return result;
}

Node *NodeCloneContext::capture(const Node *source) {
    if (hasAdapter() && !_adapter.capture) {
        _error = Error::SCRIPT_ADAPTER_REQUIRED;
        return nullptr;
    }
    _capturing = true;
    return cloneGraph(source, false, false);
}

bool NodeCloneContext::clearTargetTopology(const NodePair &pair) {
    auto *target = pair.target;
    const bool replaceChildren = copiesField(pair.source, CHILDREN);
    const bool replaceComponents = copiesField(pair.source, COMPONENTS);
    std::vector<Node *> children;
    if (replaceChildren) {
        for (const auto &child : target->getChildren()) {
            child->addRef();
            retainClone(child.get());
            children.push_back(child.get());
        }
    }
    for (auto *child : children) child->removeFromParent();
    std::vector<Component *> components = replaceComponents ? target->getComponents() : std::vector<Component *>{};
    for (auto *component : components) {
        component->addRef();
        retainClone(component);
    }
    for (auto *component : components) target->removeComponent(component);
    if (!isObjectValid(target, true) || !!(target->_objFlags & CCObject::Flags::DESTROYING) ||
        (!pair.reused && target->getParent()) || (replaceChildren && !target->getChildren().empty()) || (replaceComponents && !target->getComponents().empty())) {
        _error = Error::COPY_FAILED;
        return false;
    }
    return true;
}

bool NodeCloneContext::prepareResult(Node *root, bool (*prepare)(Node *)) {
    std::vector<std::pair<Node *, bool>> pending{{root, false}};
    std::vector<Node *> ordered;
    std::unordered_map<Node *, bool> visited;
    while (!pending.empty()) {
        const auto current = pending.back();
        pending.pop_back();
        auto *node = current.first;
        if (current.second) {
            ordered.push_back(node);
            continue;
        }
        if (!node || !node->getRefCount() || !isObjectValid(node, true) || !visited.emplace(node, true).second) {
            _error = Error::COPY_FAILED;
            return false;
        }
        if (!containsInstance(node) && !bindInstance(reserveInstances(1), node, true)) return false;
        for (auto *component : node->getComponents()) {
            if (!containsInstance(component) && !bindInstance(reserveInstances(1), component, true)) return false;
        }
        _preparedNodes.push_back(node);
        pending.emplace_back(node, true);
        const auto &children = node->getChildren();
        for (auto child = children.rbegin(); child != children.rend(); ++child) pending.emplace_back(child->get(), false);
    }
    for (auto *node : ordered) {
        if (!isObjectValid(node, true) || (prepare && !prepare(node)) || !isObjectValid(node, true)) {
            _error = Error::COPY_FAILED;
            return false;
        }
    }
    return true;
}

Node *NodeCloneContext::cloneGraph(const Node *source, bool dontSyncChildPrefab, bool initialize, Node *rootToRedirect) {
    if (_used) return nullptr;
    _used = true;
    if (!includeNode(source)) return nullptr;
    if (rootToRedirect) {
        if (!rootToRedirect->getRefCount() || !isObjectValid(rootToRedirect, true) || !!(rootToRedirect->_objFlags & CCObject::Flags::DESTROYING) ||
            (typeid(*source) != typeid(Node) && typeid(*source) != typeid(*rootToRedirect)) || source->isChildOf(rootToRedirect)) {
            _error = Error::INVALID_REDIRECT_ROOT;
            return nullptr;
        }
        for (auto *ancestor = rootToRedirect; ancestor; ancestor = ancestor->getParent()) {
            if (_objects.find(ancestor) != _objects.end()) {
                _error = Error::INVALID_REDIRECT_ROOT;
                return nullptr;
            }
        }
        if (rootToRedirect->isActiveInHierarchy()) {
            _error = Error::ACTIVE_REDIRECT_ROOT;
            return nullptr;
        }
    }
    _collecting = false;
    if (_instances.size() > UINT32_MAX) {
        _error = Error::COPY_FAILED;
        return nullptr;
    }
    struct Construction {
        size_t index{0};
        bool node{false};
    };
    struct Operation {
        CloneOperation kind;
        uint32_t index;
    };
    struct Plan {
        NodeCloneContext &graph;
        Node *redirect;
        uint32_t root;
        std::vector<Construction> constructions;
        std::vector<Operation> operations;
    } plan{*this, rootToRedirect, static_cast<uint32_t>(_objects.at(source)), std::vector<Construction>(_instances.size()), {}};
    for (size_t index = 0; index < _nodes.size(); ++index) plan.constructions[_objects.at(_nodes[index].source)] = {index, true};
    for (size_t index = 0; index < _components.size(); ++index) plan.constructions[_objects.at(_components[index].source)] = {index, false};
    for (const auto &pair : _nodes) {
        if (pair.source != source) plan.operations.push_back({CloneOperation::CONSTRUCT, static_cast<uint32_t>(_objects.at(pair.source))});
    }
    for (const auto index : _componentConstructionOrder) plan.operations.push_back({CloneOperation::CONSTRUCT, static_cast<uint32_t>(_objects.at(_components[index].source))});
    plan.operations.push_back({CloneOperation::PREPARE, 0});
    const auto append = [&](CloneOperation kind, size_t count) {
        for (uint32_t index = 0; index < count; ++index) plan.operations.push_back({kind, index});
    };
    append(CloneOperation::VALIDATE_NODE_SOURCE, _nodes.size());
    append(CloneOperation::VALIDATE_COMPONENT_SOURCE, _components.size());
    append(CloneOperation::CLEAR_REDIRECT, _nodes.size());
    append(CloneOperation::COPY_NODE, _nodes.size());
    append(CloneOperation::COPY_COMPONENT, _components.size());
    append(CloneOperation::ADD_CHILD, _edges.size());
    append(CloneOperation::ATTACH_COMPONENT, _components.size());
    append(CloneOperation::NODE_METADATA, _nodes.size());
    append(CloneOperation::COMPONENT_METADATA, _components.size());
    for (const auto index : _componentConstructionOrder) {
        if (dynamic_cast<const ScriptComponent *>(_components[index].source)) plan.operations.push_back({CloneOperation::SCRIPT, static_cast<uint32_t>(index)});
    }
    append(CloneOperation::VALIDATE_NODE_TARGET, _nodes.size());
    append(CloneOperation::VALIDATE_COMPONENT_TARGET, _components.size());
    const NodeCloneProgram::Schema schema{
        &plan, _instances.size(),
        [](void *data, uint32_t object) {
            const auto &plan = *static_cast<Plan *>(data);
            return object == plan.root ? plan.operations.size() : 0;
        },
        nullptr,
        [](void *data, uint32_t, uint32_t field, uint32_t) {
            const auto &operation = static_cast<Plan *>(data)->operations[field];
            return operation.kind == CloneOperation::CONSTRUCT ? operation.index : NodeCloneProgram::NO_REFERENCE;
        }};
    const NodeCloneProgram::Adapter operations{
        &plan,
        [](void *data, uint32_t object) {
            auto &plan = *static_cast<Plan *>(data);
            const auto &construction = plan.constructions[object];
            return construction.node ? plan.graph.constructNode(construction.index, object == plan.root ? plan.redirect : nullptr) : plan.graph.constructComponent(construction.index);
        },
        [](void *, uint32_t, uint32_t) { return true; },
        [](void *data, uint32_t, uint32_t field, uint32_t) {
            auto &plan = *static_cast<Plan *>(data);
            const auto &operation = plan.operations[field];
            return plan.graph.executeCloneOperation(operation.kind, operation.index);
        }};
    if (!NodeCloneProgram::execute(schema, operations, plan.root)) {
        if (_error == Error::NONE) _error = Error::COPY_FAILED;
        return nullptr;
    }
    auto *result = resolve(source);
    if (initialize) result->onBatchCreated(dontSyncChildPrefab);
    result->addRef();
    _committed = true;
    return result;
}

bool NodeCloneContext::constructNode(size_t index, Node *redirect) {
    auto &pair = _nodes[index];
    bool handled = false;
    const bool reused = redirect != nullptr;
    auto *target = reused ? redirect : !_capturing && _adapter.createNode ? _adapter.createNode(_adapter.data, pair.source, *this, handled)
                                                                          : nullptr;
    if (reused) {
        target->addRef();
        handled = true;
    }
    if (!handled) target = pair.source->createCloneInstance();
    if (!target || target == pair.source || (!reused && typeid(*target) != typeid(*pair.source))) {
        if (target) target->release();
        _error = Error::UNSUPPORTED_NODE;
        return false;
    }
    retainClone(target);
    pair.target = target;
    pair.reused = reused;
    if (!bindInstance(_objects.at(pair.source), target, false)) return false;
    if (!reused) {
        target->removeFromParent();
        if (!clearTargetTopology(pair)) return false;
    }
    return true;
}

bool NodeCloneContext::constructComponent(size_t index) {
    auto &pair = _components[index];
    const auto *script = dynamic_cast<const ScriptComponent *>(pair.source);
    auto *target = !_capturing && script && _adapter.create ? _adapter.create(_adapter.data, script, *this) : pair.source->createCloneInstance();
    if (!target && !_capturing && script && _adapter.create) {
        _error = Error::COPY_FAILED;
        return false;
    }
    if (!target || target->getNode() || typeid(*target) != typeid(*pair.source)) {
        if (target) target->release();
        _error = Error::UNSUPPORTED_COMPONENT;
        return false;
    }
    retainClone(target);
    pair.target = target;
    return bindInstance(_objects.at(pair.source), target, false);
}

bool NodeCloneContext::executeCloneOperation(CloneOperation operation, size_t index) {
    bool ok = true;
    switch (operation) {
        case CloneOperation::CONSTRUCT: return true;
        case CloneOperation::PREPARE: ok = !_adapter.prepare || _adapter.prepare(_adapter.data, *this); break;
        case CloneOperation::VALIDATE_NODE_SOURCE:
        case CloneOperation::VALIDATE_COMPONENT_SOURCE:
            if (operation == CloneOperation::VALIDATE_NODE_SOURCE ? !isObjectValid(const_cast<Node *>(_nodes[index].source)) : !isObjectValid(const_cast<Component *>(_components[index].source))) {
                _error = Error::INVALID_SOURCE;
                return false;
            }
            break;
        case CloneOperation::CLEAR_REDIRECT: {
            const auto &pair = _nodes[index];
            if (!pair.reused) break;
            if (!isObjectValid(pair.target, true)) {
                ok = false;
                break;
            }
            if (pair.target->isActiveInHierarchy()) {
                _error = Error::ACTIVE_REDIRECT_ROOT;
                return false;
            }
            return clearTargetTopology(pair);
        }
        case CloneOperation::COPY_NODE: {
            const auto &pair = _nodes[index];
            if (_capturing) _capturedPatches.emplace(pair.target, pair.source->getClonePatch() | (pair.hasChildren ? CHILDREN : 0U) | (pair.hasComponents ? COMPONENTS : 0U));
            ok = pair.source->copyCloneState(*pair.target, *this);
            break;
        }
        case CloneOperation::COPY_COMPONENT: {
            const auto &pair = _components[index];
            if (_capturing) _capturedPatches.emplace(pair.target, pair.source->getClonePatch());
            ok = pair.source->copyCloneState(*pair.target, *this);
            break;
        }
        case CloneOperation::ADD_CHILD: {
            const auto &edge = _edges[index];
            resolve(edge.parent)->addChild(resolve(edge.child));
            break;
        }
        case CloneOperation::ATTACH_COMPONENT: {
            const auto &pair = _components[index];
            ok = resolve(pair.owner)->attachComponent(pair.target);
            break;
        }
        case CloneOperation::NODE_METADATA: {
            const auto &pair = _nodes[index];
            ok = !_adapter.copyNodeMetadata || _adapter.copyNodeMetadata(_adapter.data, pair.source, pair.target, *this);
            break;
        }
        case CloneOperation::COMPONENT_METADATA: {
            const auto &pair = _components[index];
            ok = !_adapter.copyComponentMetadata || _adapter.copyComponentMetadata(_adapter.data, pair.source, pair.target, *this);
            break;
        }
        case CloneOperation::SCRIPT: {
            const auto &pair = _components[index];
            ok = copyScript(static_cast<const ScriptComponent *>(pair.source), static_cast<ScriptComponent *>(pair.target)) && _error == Error::NONE;
            if (!ok && _error != Error::NONE) return false;
            break;
        }
        case CloneOperation::VALIDATE_NODE_TARGET: ok = isObjectValid(_nodes[index].target, true); break;
        case CloneOperation::VALIDATE_COMPONENT_TARGET: {
            const auto &pair = _components[index];
            ok = isObjectValid(pair.target, true) && pair.target->getNode() == resolve(pair.owner);
            break;
        }
    }
    if (!ok) _error = Error::COPY_FAILED;
    return ok;
}
} // namespace cc
