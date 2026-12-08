/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "core/component/NodeActivator.h"
#include "core/data/DeferredDestroy.h"

#include <algorithm>
#include <vector>
#include "core/component/ComponentScheduler.h"
#include "core/platform/Debug.h"
#include "core/scene-graph/Node.h"

namespace cc {
namespace {
using Flags = CCObject::Flags;
using Hook = Component::Hook;
NodeActivator *runtimeActivator{nullptr};

struct Queue {
    std::vector<IntrusivePtr<Component>> entries;
    size_t next{0};
    void cancel(Flags flag, Component *removed = nullptr) {
        for (size_t i = next; i < entries.size(); ++i) {
            auto *component = entries[i].get();
            if (component && (removed ? component == removed : (!component->getNode() || !component->getNode()->isActiveInHierarchy()))) {
                component->_objFlags &= ~flag;
                entries[i].reset();
            }
        }
    }
    void sortByOrder() {
        entries.erase(std::remove(entries.begin(), entries.end(), nullptr), entries.end());
        std::stable_sort(entries.begin(), entries.end(), [](Component *a, Component *b) {
            return a->getExecutionOrder() < b->getExecutionOrder();
        });
    }
};

struct OrderedQueue {
    Queue negative;
    Queue zero;
    Queue positive;

    void add(Component *component) {
        const auto order = component->getExecutionOrder();
        auto &queue = order < 0 ? negative : order > 0 ? positive
                                                       : zero;
        queue.entries.emplace_back(component);
    }

    void cancel(Flags flag, Component *removed = nullptr) {
        negative.cancel(flag, removed);
        zero.cancel(flag, removed);
        positive.cancel(flag, removed);
    }
};

bool active(Component *component) {
    return component->getNode() && component->getNode()->isActiveInHierarchy() && !deferred::isCommitting(component);
}
} // namespace

NodeActivator *NodeActivator::getRuntime() { return runtimeActivator; }
void NodeActivator::setRuntime(NodeActivator *runtime) { runtimeActivator = runtime; }

NodeActivator &NodeActivator::getComponentRuntime() {
    static NodeActivator activator({
        +[](Component *, bool) { return true; },
        +[](Node *, bool) { return true; },
    });
    return runtimeActivator ? *runtimeActivator : activator;
}

struct NodeActivator::Transition {
    Transition *&top;
    Transition *previous;
    IntrusivePtr<Component> component;
    bool enabling;
    Transition(Transition *&stack, Component *target, bool enabled)
    : top(stack), previous(stack), component(target), enabling(enabled) {
        top = this;
    }
    ~Transition() {
        top = previous;
    }
    static bool contains(Transition *stack, Component *target, bool enabled) {
        for (; stack; stack = stack->previous) {
            if (stack->component == target && stack->enabling == enabled) return true;
        }
        return false;
    }
};

struct NodeActivator::Task final : RefCounted {
    Queue preload;
    OrderedQueue load;
    OrderedQueue enable;
};

NodeActivator::NodeActivator(Callbacks callbacks) : _callbacks(callbacks) {}
NodeActivator::~NodeActivator() = default;

void NodeActivator::reset() {
    std::vector<IntrusivePtr<Task>> retired;
    retired.swap(_tasks);
}

bool NodeActivator::invoke(Component *component, Hook hook, bool batch) {
    if (!(component->getLifecycleHooks() & hook)) return true;
    return component->invokeActivation(hook, batch);
}

bool NodeActivator::enable(Component *component, bool batch) {
    if (!active(component) || !component->isEnabled() || !isObjectValid(component, true) ||
        !!(component->_objFlags & Flags::IS_ON_ENABLE_CALLED)) return true;
    if (Transition::contains(_transition, component, true)) return true;
    Transition transition(_transition, component, true);
    if (!invoke(component, Hook::ENABLE, batch)) return false;
    // TS commits the scheduling flag after onEnable if the node remains
    // active, even when the callback changed the local enabled property.
    if (!active(component) || !isObjectValid(component, true)) return true;
    component->_objFlags |= Flags::IS_ON_ENABLE_CALLED;
    return schedule(component, true);
}

bool NodeActivator::schedule(Component *component, bool enabled) {
    if (_scheduler && !enabled && !_scheduler->remove(component)) return false;
    if (!_callbacks.schedule(component, enabled)) return false;
    if (_scheduler && enabled && !!(component->_objFlags & Flags::IS_ON_ENABLE_CALLED)) return _scheduler->enable(component);
    return true;
}

bool NodeActivator::setEffectiveEnabled(Component *component, bool enabled) {
    if (enabled) return enable(component, false);
    if (!(component->_objFlags & Flags::IS_ON_ENABLE_CALLED)) return true;
    if (Transition::contains(_transition, component, false)) return true;
    Transition transition(_transition, component, false);
    if (!invoke(component, Hook::DISABLE, false)) return false;
    if (!(component->_objFlags & Flags::IS_ON_ENABLE_CALLED)) return true;
    component->_objFlags &= ~Flags::IS_ON_ENABLE_CALLED;
    return schedule(component, false);
}

bool NodeActivator::collect(Component *component, Task *task) {
    if (!isObjectValid(component, true) || !active(component)) return true;
    const auto hooks = component->getLifecycleHooks();
    if (!(component->_objFlags & Flags::IS_PRELOAD_STARTED)) {
        component->_objFlags |= Flags::IS_PRELOAD_STARTED;
        if (hooks & Hook::PRELOAD) {
            if (task)
                task->preload.entries.emplace_back(component);
            else if (!invoke(component, Hook::PRELOAD, false)) return false;
        }
    }
    if (!component->getNode() || !isObjectValid(component, true)) return true;
    if (!(component->_objFlags & Flags::IS_ON_LOAD_STARTED)) {
        component->_objFlags |= Flags::IS_ON_LOAD_STARTED;
        if (task && (hooks & Hook::LOAD)) {
            task->load.add(component);
        } else {
            if (!invoke(component, Hook::LOAD, false)) return false;
            component->_objFlags |= Flags::IS_ON_LOAD_CALLED;
        }
    }
    if (component->isEnabled() && active(component)) {
        if (task && (hooks & Hook::ENABLE))
            task->enable.add(component);
        else return enable(component, false);
    }
    return true;
}

bool NodeActivator::activateComponent(Component *component) {
    IntrusivePtr<Component> lifetime(component);
    return collect(component, nullptr);
}

bool NodeActivator::componentWillUnmount(Component *component) {
    const auto tasks = _tasks;
    for (const auto &task : tasks) {
        task->preload.cancel(Flags::IS_PRELOAD_STARTED, component);
        task->load.cancel(Flags::IS_ON_LOAD_STARTED, component);
        task->enable.cancel(Flags::ZERO, component);
    }
    // Reentrant unmount during onDisable must unregister the timer and frame target.
    if (Transition::contains(_transition, component, false) && !!(component->_objFlags & Flags::IS_ON_ENABLE_CALLED)) {
        component->_objFlags &= ~Flags::IS_ON_ENABLE_CALLED;
        return schedule(component, false);
    } else {
        return setEffectiveEnabled(component, false);
    }
}

bool NodeActivator::visit(Node *node, bool activating, Task *task) {
    if (!!(node->_objFlags & Flags::DEACTIVATING)) {
        if (activating) debug::errorID(3816, node->getName().c_str());
        return true;
    }
    if (!activating) node->_objFlags |= Flags::DEACTIVATING;
    node->setActiveInHierarchy(activating);
    bool ok = true;
    const auto components = node->getComponents();
    for (const auto &component : components) {
        if (component->getNode() != node) continue;
        if (!activating && !component->isEnabled()) continue;
        ok = activating ? collect(component, task) : setEffectiveEnabled(component, false);
        if (!ok || node->isActiveInHierarchy() != activating) break;
    }
    if (ok && node->isActiveInHierarchy() == activating) {
        const auto children = node->getChildren();
        for (const auto &child : children) {
            if (child->getParent() != node || !(activating ? child->isActive() : child->isActiveInHierarchy())) continue;
            ok = visit(child, activating, task);
            if (!ok || node->isActiveInHierarchy() != activating) break;
        }
        if (ok && node->isActiveInHierarchy() == activating) {
            ok = node->notifyPostActivated(activating);
            if (ok) ok = _callbacks.postActivate(node, activating);
        }
    }
    if (!activating) node->_objFlags &= ~Flags::DEACTIVATING;
    return ok;
}

bool NodeActivator::activateNode(Node *node, bool activating) {
    // A public activation listener may remove the last owning parent.
    // Zero-reference stack/internal nodes remain owned by their caller.
    IntrusivePtr<Node> lifetime(node->getRefCount() ? node : nullptr);
    if (!activating) {
        if (!visit(node, false, nullptr)) return false;
        const auto tasks = _tasks;
        for (const auto &task : tasks) {
            task->preload.cancel(Flags::IS_PRELOAD_STARTED);
            task->load.cancel(Flags::IS_ON_LOAD_STARTED);
            task->enable.cancel(Flags::ZERO);
        }
        return true;
    }
    // An uncaught callback leaves the task available for cancellation until
    // reset. A local owner also covers reset from inside this callback.
    IntrusivePtr<Task> task(new Task());
    _tasks.emplace_back(task);
    if (!visit(node, true, task.get())) return false;
    const auto invokeQueue = [this](Queue &queue, Hook hook) {
        while (queue.next < queue.entries.size()) {
            auto *component = queue.entries[queue.next++].get();
            if (!component || !active(component) || !isObjectValid(component, true)) continue;
            if (!(hook == Hook::ENABLE ? enable(component, true) : invoke(component, hook, true))) return false;
            if (hook == Hook::LOAD) component->_objFlags |= Flags::IS_ON_LOAD_CALLED;
        }
        queue.entries.clear();
        return true;
    };
    if (!invokeQueue(task->preload, Hook::PRELOAD)) return false;
    for (Hook hook : {Hook::LOAD, Hook::ENABLE}) {
        auto &ordered = hook == Hook::LOAD ? task->load : task->enable;
        ordered.negative.sortByOrder();
        if (!invokeQueue(ordered.negative, hook) || !invokeQueue(ordered.zero, hook)) return false;
        ordered.positive.sortByOrder();
        if (!invokeQueue(ordered.positive, hook)) return false;
    }
    if (!_tasks.empty()) _tasks.pop_back();
    return true;
}

} // namespace cc
