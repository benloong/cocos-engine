/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

namespace cc {
class Node;

// Private, non-owning C++ link. This has no Component identity or activation
// state and is not exported to script. Logical destruction preserves an
// externally retained Node; physical destruction clears the link first.
class NodeLifetimeObserver {
public:
    NodeLifetimeObserver() = default;
    virtual ~NodeLifetimeObserver();
    NodeLifetimeObserver(const NodeLifetimeObserver &) = delete;
    NodeLifetimeObserver &operator=(const NodeLifetimeObserver &) = delete;
    void setNode(Node *node);
    Node *getNode() const { return _node; }

protected:
    virtual void onNodeDestroyed() {}

private:
    friend class Node;
    Node *_node{nullptr};
    NodeLifetimeObserver *_previous{nullptr};
    NodeLifetimeObserver *_next{nullptr};
};
} // namespace cc
