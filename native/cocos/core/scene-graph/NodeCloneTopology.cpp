/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "core/scene-graph/NodeCloneTopology.h"

#include <unordered_set>
#include <vector>
#include "core/scene-graph/Node.h"

namespace cc {
NodeCloneTopology::Error NodeCloneTopology::import(Node *root, const Projection &projection) {
    if (!root || !projection.beginChildren || !projection.child) return Error::INVALID_NODE;
    struct Lifetimes {
        std::unordered_set<Node *> retained;
        std::vector<Node *> nodes;
        ~Lifetimes() {
            for (auto node = nodes.rbegin(); node != nodes.rend(); ++node) (*node)->release();
        }
        void retain(Node *node) {
            if (!node->getRefCount() || !retained.insert(node).second) return;
            node->addRef();
            try {
                nodes.push_back(node);
            } catch (...) {
                node->release();
                throw;
            }
        }
    } lifetimes;
    lifetimes.retain(root);
    std::vector<Node *> pending{root};
    std::unordered_set<Node *> visited;
    while (!pending.empty()) {
        auto *node = pending.back();
        pending.pop_back();
        if (!node) return Error::INVALID_NODE;
        if (!visited.insert(node).second) return Error::REPEATED_NODE;
        for (;;) {
            bool staged = false;
            std::vector<Node *> children;
            if (!projection.beginChildren(projection.data, node, staged)) return Error::PROJECTION_FAILED;
            if (!staged) break;
            std::unordered_set<Node *> unique;
            for (uint32_t index = 0;; ++index) {
                bool inside = false;
                Node *child = nullptr;
                if (!projection.child(projection.data, node, index, inside, child)) return Error::PROJECTION_FAILED;
                if (!inside) break;
                if (!child) return Error::INVALID_NODE;
                if (visited.count(child) || !unique.insert(child).second) return Error::REPEATED_CHILD;
                if (!child->getRefCount()) return Error::INVALID_NODE;
                lifetimes.retain(child);
                children.push_back(child);
                if (index == UINT32_MAX) return Error::PROJECTION_FAILED;
            }
            node->_setChildren(children.data(), children.size());
            if (projection.finishChildren && !projection.finishChildren(projection.data, node)) return Error::PROJECTION_FAILED;
        }
        if (projection.components && !projection.components(projection.data, node)) return Error::PROJECTION_FAILED;
        const auto &children = node->getChildren();
        for (auto child = children.rbegin(); child != children.rend(); ++child) {
            lifetimes.retain(child->get());
            pending.push_back(child->get());
        }
    }
    return Error::NONE;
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
