/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once

#include <array>
#include <vector>
#include "base/Ptr.h"
#include "core/component/Component.h"

namespace cc {

class ComponentScheduler final {
public:
    ComponentScheduler() = default;
    ComponentScheduler(const ComponentScheduler &) = delete;
    ComponentScheduler &operator=(const ComponentScheduler &) = delete;

    bool enable(Component *component);
    bool remove(Component *component);
    bool reset();
    // false aborts the phase and its caller, without another script call.
    bool startPhase();
    bool updatePhase(double dt);
    bool lateUpdatePhase(double dt);
#if !defined(CC_NATIVE_COMPONENT_API)
    bool hasActiveScriptRun() const { return _runningRun != nullptr; }
    enum class BatchResult {
        UNAVAILABLE, // No callback entered; individual dispatch is permitted.
        COMPLETED,   // Includes user errors already reported like Web.
        CANCELLED,   // Reentrant queue mutation already synchronized the cursor.
        FAILED       // Stop; even querying entered receivers can enter script.
    };
    struct ScriptBatch {
        BatchResult (*invoke)(Component *const *, size_t, Component::Hook, double);
        // false aborts the mutation; entered is usable only on success.
        bool (*interrupt)(size_t &entered);
        void (*invalidateReceivers)(){nullptr};
    };
    bool setScriptBatch(ScriptBatch callbacks) {
        if (!invalidateScriptRuns()) return false;
        _scriptBatch = callbacks;
        return true;
    }
#endif

private:
    // Entries each own one reference. next is the index after the item
    // currently in its callback, adjusted even for removals ahead of it.
    struct Group {
        std::vector<IntrusivePtr<Component>> entries;
        size_t next{0};
        void append(Component *component);
        void insertOrdered(Component *component);
        void remove(Component *component, bool swapLast);
        void clear();
    };
    using Groups = std::array<Group, 3>;
    struct Deferred {
        struct Entry {
            IntrusivePtr<Component> component;
            uint64_t registration;
        };
        std::vector<Entry> entries;
    };
    bool registerHooks(Component *component, uint64_t registration);
    bool invoke(Groups &groups, Component::Hook hook, double dt);
    bool startDeferred();
#if !defined(CC_NATIVE_COMPONENT_API)
    BatchResult invokeScriptRun(Group &group, Component::Hook hook, double dt);
    friend class Component; // A pending destroy can invalidate a queued target before its removal.
    bool interruptScriptRun();
    bool invalidateScriptRuns();

    struct ScriptRun {
        Group *group;
        size_t length;
        // Survives unlinking on interruption, until the adapter returns.
        bool failed{false};
    };
    ScriptBatch _scriptBatch{};
    ScriptRun *_runningRun{nullptr};
#endif
    Groups _start;
    Groups _update;
    Groups _lateUpdate;
    Deferred _deferred;
    uint64_t _generation{0};
    bool _updating{false};
};

} // namespace cc
