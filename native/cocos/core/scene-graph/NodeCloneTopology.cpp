/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "core/scene-graph/NodeCloneTopology.h"

#include <unordered_set>
#include <vector>
#include "core/scene-graph/Node.h"

namespace cc {
namespace {
struct NodeLifetimes {
    std::unordered_set<const Node *> retained;
    std::vector<Node *> nodes;
    ~NodeLifetimes() {
        for (auto node = nodes.rbegin(); node != nodes.rend(); ++node) (*node)->release();
    }
    void retain(const Node *value) {
        if (!value || !value->getRefCount() || !retained.insert(value).second) return;
        auto *node = const_cast<Node *>(value);
        node->addRef();
        try {
            nodes.push_back(node);
        } catch (...) {
            node->release();
            throw;
        }
    }
};
bool walkTopology(const Node *root, const NodeCloneTopology::Visitor &visitor, NodeLifetimes &lifetimes) {
    if (!visitor.enter || !visitor.edges) return false;
    struct Frame {
        const Node *node;
        std::vector<const Node *> edges;
        size_t index{0};
        uint32_t phase{0};
        bool ready{false};
    };
    std::vector<Frame> pending;
    const auto enter = [&](const Node *node) {
        lifetimes.retain(node);
        bool visit = true;
        if (!visitor.enter(visitor.data, node, visit)) return false;
        if (visit) pending.push_back({node, {}});
        return true;
    };
    if (!enter(root)) return false;
    while (!pending.empty()) {
        auto &frame = pending.back();
        if (!frame.ready) {
            bool finished = false;
            if (!visitor.edges(visitor.data, frame.node, frame.phase, finished, frame.edges)) return false;
            if (finished) {
                if (visitor.leave && !visitor.leave(visitor.data, frame.node)) return false;
                pending.pop_back();
                continue;
            }
            for (const auto *child : frame.edges) lifetimes.retain(child);
            frame.ready = true;
        }
        if (frame.index < frame.edges.size()) {
            const auto *child = frame.edges[frame.index++];
            if (visitor.edge && !visitor.edge(visitor.data, frame.node, child, frame.phase)) return false;
            if (!enter(child)) return false;
            continue;
        }
        if (frame.phase == UINT32_MAX) return false;
        ++frame.phase;
        frame.index = 0;
        frame.edges.clear();
        frame.ready = false;
    }
    return true;
}
} // namespace

bool NodeCloneTopology::walk(const Node *root, const Visitor &visitor) {
    NodeLifetimes lifetimes;
    return walkTopology(root, visitor, lifetimes);
}

NodeCloneTopology::Error NodeCloneTopology::import(Node *root, const Projection &projection) {
    if (!root || !projection.beginChildren || !projection.child) return Error::INVALID_NODE;
    NodeLifetimes lifetimes;
    struct State {
        const Projection &projection;
        NodeLifetimes &lifetimes;
        std::unordered_set<const Node *> visited;
        Error error{Error::PROJECTION_FAILED};
    } state{projection, lifetimes, {}};
    const Visitor visitor{
        &state,
        [](void *data, const Node *source, bool &) {
            auto &state = *static_cast<State *>(data);
            auto *node = const_cast<Node *>(source);
            if (!node) {
                state.error = Error::INVALID_NODE;
                return false;
            }
            if (!state.visited.insert(node).second) {
                state.error = Error::REPEATED_NODE;
                return false;
            }
            const auto &projection = state.projection;
            for (;;) {
                bool staged = false;
                std::vector<Node *> children;
                if (!projection.beginChildren(projection.data, node, staged)) return false;
                if (!staged) break;
                std::unordered_set<Node *> unique;
                for (uint32_t index = 0;; ++index) {
                    bool inside = false;
                    Node *child = nullptr;
                    if (!projection.child(projection.data, node, index, inside, child)) return false;
                    if (!inside) break;
                    if (!child) {
                        state.error = Error::INVALID_NODE;
                        return false;
                    }
                    if (state.visited.count(child) || !unique.insert(child).second) {
                        state.error = Error::REPEATED_CHILD;
                        return false;
                    }
                    if (!child->getRefCount()) {
                        state.error = Error::INVALID_NODE;
                        return false;
                    }
                    state.lifetimes.retain(child);
                    children.push_back(child);
                    if (index == UINT32_MAX) return false;
                }
                node->_setChildren(children.data(), children.size());
                if (projection.finishChildren && !projection.finishChildren(projection.data, node)) return false;
            }
            return !projection.components || projection.components(projection.data, node);
        },
        [](void *, const Node *node, uint32_t phase, bool &finished, std::vector<const Node *> &edges) {
            finished = phase != 0;
            if (!finished)
                for (const auto &child : node->getChildren()) edges.push_back(child.get());
            return true;
        }};
    return walkTopology(root, visitor, lifetimes) ? Error::NONE : state.error;
}

bool NodeCloneTopology::replaceComponents(const Components &projection) {
    if (!projection.begin || !projection.samePrefix || !projection.removeSuffix || !projection.mount || !projection.complete || !projection.beginRollback || !projection.unmount || !projection.restoreSuffix || !projection.endRollback) return false;
    bool pending = false;
    if (!projection.begin(projection.data, pending)) return false;
    if (!pending) return true;
    uint32_t prefix = 0;
    for (;;) {
        bool inside = false, equal = false;
        if (!projection.samePrefix(projection.data, prefix, inside, equal)) return false;
        if (!inside || !equal) break;
        if (prefix == UINT32_MAX) return false;
        ++prefix;
    }
    if (!projection.removeSuffix(projection.data, prefix)) return false;
    uint32_t index = prefix;
    const auto rollback = [&] {
        projection.beginRollback(projection.data);
        while (index > prefix) {
            if (!projection.unmount(projection.data, --index)) {
                projection.endRollback(projection.data, false);
                return;
            }
        }
        projection.endRollback(projection.data, projection.restoreSuffix(projection.data, prefix));
    };
    bool complete = false;
    try {
        for (;;) {
            bool inside = false;
            if (!projection.mount(projection.data, index, inside)) break;
            if (!inside) {
                complete = projection.complete(projection.data);
                break;
            }
            if (index == UINT32_MAX) break;
            ++index;
        }
    } catch (...) {
        rollback();
        throw;
    }
    if (!complete) rollback();
    return complete;
}
} // namespace cc
