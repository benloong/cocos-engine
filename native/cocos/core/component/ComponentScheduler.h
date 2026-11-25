/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once

#include <array>
#include <vector>
#include "core/component/Component.h"

namespace cc {

class ComponentScheduler final {
public:
    ComponentScheduler() = default;
    ComponentScheduler(const ComponentScheduler &) = delete;
    ComponentScheduler &operator=(const ComponentScheduler &) = delete;

    void enable(Component *component);
    void remove(Component *component);
    void reset();
    void startPhase();
    void updatePhase(double dt);
    void lateUpdatePhase(double dt);

private:
    // Entries each own one reference. next is the index after the item
    // currently in its callback, adjusted even for removals ahead of it.
    struct Group {
        std::vector<Component *> entries;
        size_t next{0};
        ~Group() { clear(); }
        void append(Component *component);
        void insertOrdered(Component *component);
        void remove(Component *component, bool swapLast);
        void clear();
    };
    using Groups = std::array<Group, 3>;
    struct Deferred {
        struct Entry {
            Component *component;
            uint64_t registration;
        };
        std::vector<Entry> entries;
        ~Deferred() { clear(); }
        void clear();
    };
    void registerHooks(Component *component, uint64_t registration);
    void invoke(Groups &groups, Component::Hook hook, double dt);
    void startDeferred();

    Groups _start;
    Groups _update;
    Groups _lateUpdate;
    Deferred _deferred;
    uint64_t _generation{0};
    bool _updating{false};
};

} // namespace cc
