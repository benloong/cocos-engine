/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include <unordered_map>
#include <unordered_set>
#include <vector>
#include "base/Ptr.h"
#include "core/data/Object.h"

namespace cc {
class Component;
class Node;
class ScriptComponent;

// Private native graph-copy service. This is neither a serializer nor a
// script type. Each successful result transfers one reference to its caller.
class NodeCloneContext final {
public:
    enum Field : uint32_t {
        NAME = 1U << 0,
        FLAGS = 1U << 1,
        ENABLED = 1U << 2,
        ACTIVE = 1U << 3,
        STATIC = 1U << 4,
        LAYER = 1U << 5,
        MOBILITY = 1U << 6,
        POSITION_X = 1U << 7,
        POSITION_Y = 1U << 8,
        POSITION_Z = 1U << 9,
        ROTATION_X = 1U << 10,
        ROTATION_Y = 1U << 11,
        ROTATION_Z = 1U << 12,
        ROTATION_W = 1U << 13,
        SCALE_X = 1U << 14,
        SCALE_Y = 1U << 15,
        SCALE_Z = 1U << 16,
        EULER_X = 1U << 17,
        EULER_Y = 1U << 18,
        EULER_Z = 1U << 19,
        SKEW_TYPE = 1U << 20,
        SKEW_X = 1U << 21,
        SKEW_Y = 1U << 22,
        CHILDREN = 1U << 23,
        COMPONENTS = 1U << 24,
    };
    using Patches = std::unordered_map<const CCObject *, uint32_t>;
    enum class Error { NONE,
                       INVALID_SOURCE,
                       UNSUPPORTED_NODE,
                       UNSUPPORTED_COMPONENT,
                       SCRIPT_ADAPTER_REQUIRED,
                       INVALID_REDIRECT_ROOT,
                       ACTIVE_REDIRECT_ROOT,
                       COPY_FAILED };
    struct Adapter {
        void *data{nullptr};
        bool (*copy)(void *, const ScriptComponent *, ScriptComponent *, NodeCloneContext &){nullptr};
        // A user constructor supplies its actual native identity, with one
        // caller-owned reference. Never construct a second script instance.
        ScriptComponent *(*create)(void *, const ScriptComponent *, NodeCloneContext &){nullptr};
        // Bindings initialize wrappers before native configuration is copied.
        bool (*prepare)(void *, NodeCloneContext &){nullptr};
        bool (*copyNodeMetadata)(void *, const Node *, Node *, NodeCloneContext &){nullptr};
        bool (*copyComponentMetadata)(void *, const Component *, Component *, NodeCloneContext &){nullptr};
        Node *(*createNode)(void *, const Node *, NodeCloneContext &, bool &handled){nullptr};
        // Explicit snapshot writer. Capture never calls create/createNode.
        bool (*capture)(void *, const ScriptComponent *, ScriptComponent *, NodeCloneContext &){nullptr};
    };
    NodeCloneContext();
    explicit NodeCloneContext(Adapter adapter);
    ~NodeCloneContext();
    NodeCloneContext(const NodeCloneContext &) = delete;
    NodeCloneContext &operator=(const NodeCloneContext &) = delete;

    Node *clone(const Node *source, bool dontSyncChildPrefab = false);
    // A VM adapter is scoped to this transaction; the caller's identity map,
    // error and rollback ownership remain in this context.
    Node *cloneWithAdapter(const Node *source, Adapter adapter, bool dontSyncChildPrefab = false);
    void rollback();
    // Capture only native configuration. The retained graph is never batch
    // initialized; script identities require their own capture adapter.
    Node *capture(const Node *source);
    bool hasAdapter() const;
    void *getSnapshotMetadata() const { return _snapshotMetadata; }
    bool copiesField(const CCObject *source, Field field) const;
    uint32_t getCopyPatch(const CCObject *source) const;
    bool appliesPatches() const { return _patches != nullptr; }
    Node *resolve(const Node *source) const;
    Component *resolve(const Component *source) const;
    template <class T>
    T *resolveComponent(const T *source) const { return static_cast<T *>(resolve(static_cast<const Component *>(source))); }
    Error getError() const { return _error; }

    bool includeNode(const Node *source);
    bool copyScript(const ScriptComponent *source, ScriptComponent *target);
    bool visitObjects(void *data, bool (*visit)(void *, const CCObject *, CCObject *)) const;
    size_t getInstanceCount() const { return _instances.size(); }
    CCObject *resolveInstance(size_t index) const;
    bool containsInstance(const CCObject *object) const { return _instanceIndices.find(object) != _instanceIndices.end(); }

private:
    friend class Prefab;
    struct NodePair {
        const Node *source;
        Node *target;
        bool hasChildren{false};
        bool hasComponents{false};
        bool reused{false};
    };
    struct ComponentPair {
        const Component *source;
        Component *target;
        const Node *owner;
    };
    struct Edge {
        const Node *parent;
        const Node *child;
    };
    enum class CloneOperation {
        CONSTRUCT,
        PREPARE,
        VALIDATE_NODE_SOURCE,
        VALIDATE_COMPONENT_SOURCE,
        CLEAR_REDIRECT,
        COPY_NODE,
        COPY_COMPONENT,
        ADD_CHILD,
        ATTACH_COMPONENT,
        NODE_METADATA,
        COMPONENT_METADATA,
        SCRIPT,
        VALIDATE_NODE_TARGET,
        VALIDATE_COMPONENT_TARGET,
    };
    bool constructNode(size_t index, Node *redirect);
    bool constructComponent(size_t index);
    bool executeCloneOperation(CloneOperation operation, size_t index);
    void retainClone(CCObject *object);
    size_t reserveInstances(size_t count);
    bool bindInstance(size_t index, CCObject *object, bool retain);
    Node *cloneGraph(const Node *source, bool dontSyncChildPrefab, bool initialize, Node *rootToRedirect = nullptr);
    bool clearTargetTopology(const NodePair &pair);
    bool prepareResult(Node *root, bool (*prepare)(Node *));
    CCObject *mapped(const CCObject *source) const;
    Adapter _adapter;
    void *_snapshotMetadata{nullptr};
    const Patches *_patches{nullptr};
    Patches _capturedPatches;
    Error _error{Error::NONE};
    bool _used{false};
    bool _collecting{true};
    bool _committed{false};
    bool _capturing{false};
    std::unordered_map<const CCObject *, size_t> _objects;
    std::vector<CCObject *> _instances;
    std::unordered_map<const CCObject *, size_t> _instanceIndices;
    std::vector<NodePair> _nodes;
    std::vector<ComponentPair> _components;
    std::vector<size_t> _componentConstructionOrder;
    std::vector<Edge> _edges;
    std::vector<IntrusivePtr<CCObject>> _sources;
    std::vector<IntrusivePtr<CCObject>> _allocated;
    std::unordered_set<CCObject *> _allocatedObjects;
    std::vector<Node *> _preparedNodes;
};
} // namespace cc
