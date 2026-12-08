/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "core/scene-graph/NodeCloneTopology.h"

#include <unordered_set>
#include <vector>
#include "core/scene-graph/Node.h"

namespace cc {
namespace {
struct NodeLifetimes {
    std::unordered_set<const Node *> retained;
    std::vector<IntrusivePtr<Node>> nodes;
    ~NodeLifetimes() {
        while (!nodes.empty()) nodes.pop_back();
    }
    void retain(const Node *value) {
        if (!value || !value->getRefCount() || !retained.insert(value).second) return;
        nodes.emplace_back(const_cast<Node *>(value));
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
    struct Replacement {
        const decltype(rollback) &undo;
        bool committed{false};
        ~Replacement() {
            if (!committed) undo();
        }
    } replacement{rollback};
    for (;;) {
        bool inside = false;
        if (!projection.mount(projection.data, index, inside)) return false;
        if (!inside) {
            replacement.committed = projection.complete(projection.data);
            return replacement.committed;
        }
        if (index == UINT32_MAX) return false;
        ++index;
    }
}
} // namespace cc
