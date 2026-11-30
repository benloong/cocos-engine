/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include <unordered_map>
#include <vector>
#include "core/data/Object.h"

namespace cc {
class Component;
class Node;
class ScriptComponent;

// Private native graph-copy service. This is neither a serializer nor a
// script type. Each successful result transfers one reference to its caller.
class NodeCloneContext final {
public:
    enum class Error { NONE,
                       INVALID_SOURCE,
                       UNSUPPORTED_NODE,
                       UNSUPPORTED_COMPONENT,
                       SCRIPT_ADAPTER_REQUIRED,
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
    // Capture only native configuration. The retained graph is never batch
    // initialized; script identities require their own capture adapter.
    Node *capture(const Node *source);
    bool hasAdapter() const;
    void *getSnapshotMetadata() const { return _snapshotMetadata; }
    Node *resolve(const Node *source) const;
    Component *resolve(const Component *source) const;
    template <class T>
    T *resolveComponent(const T *source) const { return static_cast<T *>(resolve(static_cast<const Component *>(source))); }
    Error getError() const { return _error; }

    bool includeNode(const Node *source);
    bool copyScript(const ScriptComponent *source, ScriptComponent *target);
    bool visitObjects(void *data, bool (*visit)(void *, const CCObject *, CCObject *)) const;

private:
    friend class Prefab;
    struct NodePair {
        const Node *source;
        Node *target;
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
    void retainClone(CCObject *object);
    Node *cloneGraph(const Node *source, bool dontSyncChildPrefab, bool initialize);
    CCObject *mapped(const CCObject *source) const;
    Adapter _adapter;
    void *_snapshotMetadata{nullptr};
    Error _error{Error::NONE};
    bool _used{false};
    bool _collecting{true};
    bool _committed{false};
    bool _capturing{false};
    std::unordered_map<const CCObject *, CCObject *> _objects;
    std::vector<NodePair> _nodes;
    std::vector<ComponentPair> _components;
    std::vector<size_t> _componentConstructionOrder;
    std::vector<Edge> _edges;
    std::vector<CCObject *> _sources;
    std::vector<CCObject *> _allocated;
};
} // namespace cc
