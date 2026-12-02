/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "core/scene-graph/NodeCloneContext.h"

#include <utility>
#include "core/component/Component.h"
#include "core/component/ScriptComponent.h"
#include "core/scene-graph/Node.h"
#include "core/scene-graph/NodeCloneProgram.h"
#include "core/scene-graph/NodeCloneTopology.h"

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
    while (!_allocated.empty()) _allocated.pop_back();
    for (auto &source : _sources) source.reset();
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
    IntrusivePtr<CCObject> transferred;
    transferred.swap(&object); // Adopt the caller's reference.
    if (_allocatedObjects.count(transferred.get())) return;
    // Reserve an empty owner before publishing the identity. Swapping in the
    // reference cannot fail once the set contains the object.
    _allocated.emplace_back();
    _allocatedObjects.emplace(transferred.get());
    _allocated.back().swap(transferred);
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
    struct Info {
        size_t node, first, end;
        std::vector<IntrusivePtr<Component>> dependencies;
    };
    struct State {
        NodeCloneContext &graph;
        std::unordered_map<const Node *, Info> info;
        std::unordered_set<const Node *> active, visible;
    } state{*this, {}, {}, {}};
    for (const auto &edge : _edges) state.visible.insert(edge.child);
    const NodeCloneTopology::Visitor visitor{
        &state,
        [](void *data, const Node *node, bool &visit) {
            auto &state = *static_cast<State *>(data);
            auto &graph = state.graph;
            if (!node || !isObjectValid(const_cast<Node *>(node))) {
                graph._error = Error::INVALID_SOURCE;
                return false;
            }
            visit = graph._objects.find(node) == graph._objects.end();
            if (!visit) return true;
            graph._objects.emplace(node, graph.reserveInstances(1));
            if (node->getRefCount()) {
                graph._sources.emplace_back(const_cast<Node *>(node));
            }
            Info info{graph._nodes.size(), graph._components.size(), 0, {}};
            graph._nodes.push_back({node, nullptr});
            for (Component *component : node->getComponents()) {
                if (!isObjectValid(component)) continue;
                if (graph._capturing && !graph._adapter.capture && component->getKind() == Component::Kind::Script) {
                    graph._error = Error::SCRIPT_ADAPTER_REQUIRED;
                    return false;
                }
                graph._objects.emplace(component, graph.reserveInstances(1));
                graph._sources.emplace_back(component);
                graph._components.push_back({component, nullptr, node});
            }
            info.end = graph._components.size();
            graph._nodes[info.node].hasComponents = info.first != info.end;
            state.info.emplace(node, std::move(info));
            state.active.insert(node);
            return true;
        },
        [](void *data, const Node *node, uint32_t phase, bool &finished, std::vector<const Node *> &edges) {
            auto &state = *static_cast<State *>(data);
            if (phase == 0) {
                for (const auto &child : node->getChildren()) {
                    bool runtimeChild = false;
                    for (Component *component : node->getComponents())
                        if (component->ownsCloneRuntimeChild(child.get())) {
                            runtimeChild = true;
                            break;
                        }
                    if (!runtimeChild && isObjectValid(child.get())) edges.push_back(child.get());
                }
                return true;
            }
            auto &info = state.info.at(node);
            if (phase == 1) info.dependencies = node->getComponents();
            finished = phase > info.dependencies.size();
            return finished || info.dependencies[phase - 1]->collectCloneDependencies(edges);
        },
        [](void *data, const Node *parent, const Node *child, uint32_t phase) {
            if (phase) return true;
            auto &state = *static_cast<State *>(data);
            if (state.active.count(child) || !state.visible.insert(child).second) {
                state.graph._error = Error::INVALID_SOURCE;
                return false;
            }
            state.graph._edges.push_back({parent, child});
            state.graph._nodes[state.info.at(parent).node].hasChildren = true;
            return true;
        },
        [](void *data, const Node *node) {
            auto &state = *static_cast<State *>(data);
            const auto &info = state.info.at(node);
            for (auto index = info.first; index < info.end; ++index) state.graph._componentConstructionOrder.push_back(index);
            state.active.erase(node);
            return true;
        }};
    const bool complete = NodeCloneTopology::walk(source, visitor);
    if (!complete && _error == Error::NONE) _error = Error::COPY_FAILED;
    return complete;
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
    struct RestoreAdapter {
        Adapter &slot;
        Adapter previous;
        ~RestoreAdapter() { slot = previous; }
    } restore{_adapter, _adapter};
    _adapter = adapter;
    return clone(source, dontSyncChildPrefab);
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
    const auto components = replaceComponents ? target->getComponents() : std::vector<IntrusivePtr<Component>>{};
    for (Component *component : components) {
        component->addRef();
        retainClone(component);
    }
    for (Component *component : components) target->removeComponent(component);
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
        for (Component *component : node->getComponents()) {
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
            (source->_exactClass != &Node::NODE_CLASS && !source->hasSameCloneClass(*rootToRedirect)) || source->isChildOf(rootToRedirect)) {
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
    if (_instances.size() >= UINT32_MAX) {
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
        uint32_t sourceRoot;
        std::vector<Construction> constructions;
        std::vector<Operation> operations;
    } plan{*this, rootToRedirect, static_cast<uint32_t>(_instances.size()), static_cast<uint32_t>(_objects.at(source)), std::vector<Construction>(_instances.size()), {}};
    for (size_t index = 0; index < _nodes.size(); ++index) plan.constructions[_objects.at(_nodes[index].source)] = {index, true};
    for (size_t index = 0; index < _components.size(); ++index) plan.constructions[_objects.at(_components[index].source)] = {index, false};
    for (const auto &pair : _nodes) {
        plan.operations.push_back({CloneOperation::CONSTRUCT, static_cast<uint32_t>(_objects.at(pair.source))});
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
        if (_components[index].source->getKind() == Component::Kind::Script) plan.operations.push_back({CloneOperation::SCRIPT, static_cast<uint32_t>(index)});
    }
    append(CloneOperation::VALIDATE_NODE_TARGET, _nodes.size());
    append(CloneOperation::VALIDATE_COMPONENT_TARGET, _components.size());
    const NodeCloneProgram::Schema schema{
        &plan, _instances.size() + 1,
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
            if (object == plan.root) return true;
            const auto &construction = plan.constructions[object];
            return construction.node ? plan.graph.constructNode(construction.index, object == plan.sourceRoot ? plan.redirect : nullptr) : plan.graph.constructComponent(construction.index);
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
    if (!target || target == pair.source || (!reused && !pair.source->hasSameCloneClass(*target))) {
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
    const auto *sourceClass = pair.source->getExactCloneClass();
    if (!sourceClass) {
        _error = Error::UNSUPPORTED_COMPONENT;
        return false;
    }
    const auto *script = pair.source->getKind() == Component::Kind::Script ? static_cast<const ScriptComponent *>(pair.source) : nullptr;
    auto *target = !_capturing && script && _adapter.create ? _adapter.create(_adapter.data, script, *this) : pair.source->createCloneInstance();
    if (!target && !_capturing && script && _adapter.create) {
        _error = Error::COPY_FAILED;
        return false;
    }
    if (!target || target->getNode() || target->getExactCloneClass() != sourceClass) {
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
