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
    // false aborts the phase and its caller, without another script call.
    bool startPhase();
    bool updatePhase(double dt);
    bool lateUpdatePhase(double dt);
    bool hasActiveScriptRun() const { return _runningGroup != nullptr; }
    enum class BatchResult {
        UNAVAILABLE, // No callback entered; individual dispatch is permitted.
        COMPLETED,   // Includes user errors already reported like Web.
        CANCELLED,   // Reentrant queue mutation already synchronized the cursor.
        FAILED       // Stop; even querying entered receivers can enter script.
    };
    struct ScriptBatch {
        BatchResult (*invoke)(Component *const *, size_t, Component::Hook, double);
        size_t (*interrupt)(); // Stop after the running callback and return the number entered.
        void (*invalidateReceivers)(){nullptr};
    };
    void setScriptBatch(ScriptBatch callbacks) {
        invalidateScriptRuns();
        _scriptBatch = callbacks;
    }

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
    bool invoke(Groups &groups, Component::Hook hook, double dt);
    bool startDeferred();
    BatchResult invokeScriptRun(Group &group, Component::Hook hook, double dt);
    friend class Component; // A pending destroy can invalidate a queued target before its removal.
    size_t interruptScriptRun();
    void invalidateScriptRuns();

    ScriptBatch _scriptBatch{};
    Group *_runningGroup{nullptr};
    size_t _runLength{0};
    Groups _start;
    Groups _update;
    Groups _lateUpdate;
    Deferred _deferred;
    uint64_t _generation{0};
    bool _updating{false};
};

} // namespace cc
