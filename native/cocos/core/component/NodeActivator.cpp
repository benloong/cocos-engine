/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "core/component/NodeActivator.h"
#include "core/data/DeferredDestroy.h"

#include <algorithm>
#include <vector>
#include "core/component/ComponentScheduler.h"
#include "core/Director.h"
#include "core/Scheduler.h"
#include "core/platform/Debug.h"
#include "core/scene-graph/Node.h"

namespace cc {
namespace {
using Flags = CCObject::Flags;
using Hook = Component::Hook;
NodeActivator *runtimeActivator{nullptr};

// Callbacks may remove the last owning reference from a Node or its parent.
template <class T>
struct Snapshot {
    std::vector<T *> entries;
    void append(T *item) {
        entries.push_back(item);
        item->addRef();
    }
    ~Snapshot() {
        for (auto *item : entries) if (item) item->release();
    }
    Snapshot() = default;
    Snapshot(const Snapshot &) = delete;
    Snapshot &operator=(const Snapshot &) = delete;
};

struct Queue : Snapshot<Component> {
    size_t next{0};
    void cancel(Flags flag, Component *removed = nullptr) {
        for (size_t i = next; i < entries.size(); ++i) {
            auto *component = entries[i];
            if (component && (removed ? component == removed : (!component->getNode() || !component->getNode()->isActiveInHierarchy()))) {
                component->_objFlags &= ~flag;
                entries[i] = nullptr;
                component->release();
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

bool active(Component *component) {
    return component->getNode() && component->getNode()->isActiveInHierarchy() && !deferred::isCommitting(component);
}
} // namespace

NodeActivator *NodeActivator::getRuntime() { return runtimeActivator; }
void NodeActivator::setRuntime(NodeActivator *runtime) { runtimeActivator = runtime; }

struct NodeActivator::Transition {
    Transition *&top;
    Transition *previous;
    Component *component;
    bool enabling;
    Transition(Transition *&stack, Component *target, bool enabled)
    : top(stack), previous(stack), component(target), enabling(enabled) {
        top = this;
        component->addRef();
    }
    ~Transition() {
        top = previous;
        component->release();
    }
    static bool contains(Transition *stack, Component *target, bool enabled) {
        for (; stack; stack = stack->previous) {
            if (stack->component == target && stack->enabling == enabled) return true;
        }
        return false;
    }
};

struct NodeActivator::Task {
    Task *parent;
    Queue preload;
    Queue load;
    Queue enable;
};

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
    if (_scheduler && !enabled) _scheduler->remove(component);
    if (auto *timers = Director::getInstance()->getScheduler()) timers->setPaused(component->getTimerTargetKey(), !enabled);
    else if (!_callbacks.schedule(component, enabled)) return false;
    if (_scheduler && enabled && !!(component->_objFlags & Flags::IS_ON_ENABLE_CALLED)) return _scheduler->enable(component);
    return true;
}

bool NodeActivator::setEffectiveEnabled(Component *component, bool enabled) {
    if (enabled) return enable(component, false);
    if (!(component->_objFlags & Flags::IS_ON_ENABLE_CALLED)) return true;
    if (Transition::contains(_transition, component, false)) return true;
    Transition transition(_transition, component, false);
    const bool destroying = deferred::runtime() && (!isObjectValid(component, true) || deferred::isCommitting(component));
    try {
        if (!invoke(component, Hook::DISABLE, false) && !destroying) return false;
    } catch (...) {
        if (!destroying) throw;
        CC_LOG_ERROR("Component onDisable threw during destruction");
    }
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
            if (task) task->preload.append(component);
            else if (!invoke(component, Hook::PRELOAD, false)) return false;
        }
    }
    if (!component->getNode() || !isObjectValid(component, true)) return true;
    if (!(component->_objFlags & Flags::IS_ON_LOAD_STARTED)) {
        component->_objFlags |= Flags::IS_ON_LOAD_STARTED;
        if (task && (hooks & Hook::LOAD)) {
            task->load.append(component);
        } else {
            if (!invoke(component, Hook::LOAD, false)) return false;
            component->_objFlags |= Flags::IS_ON_LOAD_CALLED;
        }
    }
    if (component->isEnabled() && active(component)) {
        if (task && (hooks & Hook::ENABLE)) task->enable.append(component);
        else return enable(component, false);
    }
    return true;
}

bool NodeActivator::activateComponent(Component *component) {
    component->addRef();
    const bool ok = collect(component, nullptr);
    component->release();
    return ok;
}

void NodeActivator::componentWillUnmount(Component *component) {
    for (auto *task = _current; task; task = task->parent) {
        task->preload.cancel(Flags::IS_PRELOAD_STARTED, component);
        task->load.cancel(Flags::IS_ON_LOAD_STARTED, component);
        task->enable.cancel(Flags::ZERO, component);
    }
    // A script may unmount itself from onDisable. Unregister its timer and
    // frame target while the mounted receiver is still rooted.
    if (Transition::contains(_transition, component, false) && !!(component->_objFlags & Flags::IS_ON_ENABLE_CALLED)) {
        component->_objFlags &= ~Flags::IS_ON_ENABLE_CALLED;
        schedule(component, false);
    } else {
        setEffectiveEnabled(component, false);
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
    Snapshot<Component> components;
    for (auto *component : node->getComponents()) components.append(component);
    for (auto *component : components.entries) {
        if (component->getNode() != node) continue;
        if (!activating && !component->isEnabled()) continue;
        ok = activating ? collect(component, task) : setEffectiveEnabled(component, false);
        if (!ok || node->isActiveInHierarchy() != activating) break;
    }
    if (ok && node->isActiveInHierarchy() == activating) {
        Snapshot<Node> children;
        for (const auto &child : node->getChildren()) children.append(child.get());
        for (auto *child : children.entries) {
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
    Snapshot<Node> lifetime;
    if (node->getRefCount() != 0) lifetime.append(node);
    if (!activating) {
        const bool ok = visit(node, false, nullptr);
        for (auto *task = _current; task; task = task->parent) {
            task->preload.cancel(Flags::IS_PRELOAD_STARTED);
            task->load.cancel(Flags::IS_ON_LOAD_STARTED);
            task->enable.cancel(Flags::ZERO);
        }
        return ok;
    }
    Task task{_current};
    struct PopTask {
        Task *&top;
        Task *previous;
        ~PopTask() { top = previous; }
    } pop{_current, _current};
    _current = &task;
    bool ok = visit(node, true, &task);
    for (Hook hook : {Hook::PRELOAD, Hook::LOAD, Hook::ENABLE}) {
        auto &queue = hook == Hook::PRELOAD ? task.preload : hook == Hook::LOAD ? task.load : task.enable;
        if (hook != Hook::PRELOAD) queue.sortByOrder();
        while (ok && queue.next < queue.entries.size()) {
            auto *component = queue.entries[queue.next++];
            if (!component || !active(component) || !isObjectValid(component, true)) continue;
            ok = hook == Hook::ENABLE ? enable(component, true) : invoke(component, hook, true);
            if (ok && hook == Hook::LOAD) component->_objFlags |= Flags::IS_ON_LOAD_CALLED;
        }
    }
    return ok;
}

} // namespace cc
