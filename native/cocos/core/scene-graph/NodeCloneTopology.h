/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include <cstdint>
#include <vector>

namespace cc {
class Node;

// Runtime topology projection only; no script type or serialization format.
class NodeCloneTopology final {
public:
    struct Visitor {
        void *data;
        bool (*enter)(void *, const Node *, bool &visit);
        bool (*edges)(void *, const Node *, uint32_t phase, bool &finished, std::vector<const Node *> &);
        bool (*edge)(void *, const Node *, const Node *, uint32_t phase){nullptr};
        bool (*leave)(void *, const Node *){nullptr};
    };
    // Policies decide whether an existing identity is an alias or an error.
    // Edge phases preserve visible-child and component-dependency ordering.
    static bool walk(const Node *root, const Visitor &visitor);
    enum class Error { NONE,
                       INVALID_NODE,
                       REPEATED_NODE,
                       REPEATED_CHILD,
                       PROJECTION_FAILED };
    struct Projection {
        void *data;
        bool (*beginChildren)(void *, Node *, bool &pending);
        bool (*child)(void *, Node *, uint32_t, bool &inside, Node *&);
        bool (*finishChildren)(void *, Node *){nullptr};
        bool (*components)(void *, Node *){nullptr};
    };
    // Root may be borrowed from the stack. Staged children must already have
    // heap ownership before they enter the Node's owning child array.
    static Error import(Node *root, const Projection &projection);

    // The projection preserves observable property/iterator operations. Core
    // owns prefix selection, forward progress and reverse rollback ordering.
    struct Components {
        void *data;
        bool (*begin)(void *, bool &pending);
        bool (*samePrefix)(void *, uint32_t, bool &inside, bool &equal);
        bool (*removeSuffix)(void *, uint32_t);
        bool (*mount)(void *, uint32_t, bool &inside);
        bool (*complete)(void *);
        void (*beginRollback)(void *);
        bool (*unmount)(void *, uint32_t);
        bool (*restoreSuffix)(void *, uint32_t);
        void (*endRollback)(void *, bool restored);
    };
    static bool replaceComponents(const Components &projection);
};
} // namespace cc
