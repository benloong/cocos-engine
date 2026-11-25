/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once

#include "core/component/Component.h"

namespace cc {

class ComponentScheduler;

// Owned by the scene runtime. A nested activation gets its own task, while
// deactivation can cancel pending work in every enclosing task.
class NodeActivator final {
public:
    struct Callbacks {
        bool (*schedule)(Component *, bool enabled);
        bool (*postActivate)(Node *, bool active);
    };
    explicit NodeActivator(Callbacks callbacks) : _callbacks(callbacks) {}
    static NodeActivator *getRuntime();
    static void setRuntime(NodeActivator *runtime);
    void setFrameScheduler(ComponentScheduler *scheduler) { _scheduler = scheduler; }
    ComponentScheduler *getFrameScheduler() const { return _scheduler; }
    bool activateNode(Node *node, bool active);
    bool activateComponent(Component *component);
    void componentWillUnmount(Component *component);
    bool setEffectiveEnabled(Component *component, bool enabled);

private:
    struct Task;
    bool visit(Node *node, bool active, Task *task);
    bool collect(Component *component, Task *task);
    bool invoke(Component *component, Component::Hook hook, bool batch);
    bool enable(Component *component, bool batch);
    bool schedule(Component *component, bool enabled);
    ComponentScheduler *_scheduler{nullptr};
    Callbacks _callbacks;
    Task *_current{nullptr};
    struct Transition;
    Transition *_transition{nullptr};
};

} // namespace cc
