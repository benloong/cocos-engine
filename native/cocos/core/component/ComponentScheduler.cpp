/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "core/component/ComponentScheduler.h"

#include <algorithm>

namespace cc {
namespace {
using Flags = CCObject::Flags;
using Hook = Component::Hook;

size_t groupIndex(int32_t order) {
    if (order < 0) return 0;
    return order == 0 ? 1 : 2;
}

bool byOrder(Component *a, Component *b) {
    return a->getExecutionOrder() < b->getExecutionOrder();
}

bool byOrderAndId(Component *a, Component *b) {
    if (a->getExecutionOrder() == b->getExecutionOrder()) return a->getComponentId() < b->getComponentId();
    return byOrder(a, b);
}
} // namespace

void ComponentScheduler::Group::append(Component *component) {
    entries.push_back(component);
}

void ComponentScheduler::Group::insertOrdered(Component *component) {
    if (!component->getExecutionOrder()) {
        append(component);
        return;
    }
    const auto pos = std::lower_bound(entries.begin(), entries.end(), component, byOrderAndId);
    entries.insert(pos, component);
}

void ComponentScheduler::Group::remove(Component *component, bool swapLast) {
    auto pos = swapLast ? std::find(entries.begin(), entries.end(), component)
                        : std::lower_bound(entries.begin(), entries.end(), component, byOrderAndId);
    if (pos == entries.end() || *pos != component) return;
    if (static_cast<size_t>(pos - entries.begin()) < next) --next;
    if (swapLast) {
        *pos = entries.back();
        entries.pop_back();
    } else {
        entries.erase(pos);
    }
}

void ComponentScheduler::Group::clear() {
    entries.clear();
    next = 0;
}

bool ComponentScheduler::registerHooks(Component *component, uint64_t registration) {
    if (component->_frameRegistration != registration) return true;
    const auto generation = _generation;
    uint8_t hooks = 0;
    if (!component->getFrameHooks(hooks)) return false;
    // Hook discovery may change the scheduling state.
    if (generation != _generation || registration != component->_frameRegistration ||
        !component->getNode() || !isObjectValid(component, true) || !(component->_objFlags & Flags::IS_ON_ENABLE_CALLED)) return true;
    const auto group = groupIndex(component->getExecutionOrder());
    if ((hooks & Hook::START) && !(component->_objFlags & Flags::IS_START_CALLED)) _start[group].append(component);
    if (hooks & Hook::UPDATE) _update[group].insertOrdered(component);
    if (hooks & Hook::LATE_UPDATE) _lateUpdate[group].insertOrdered(component);
    return true;
}

bool ComponentScheduler::enable(Component *component) {
#if !defined(CC_NATIVE_COMPONENT_API)
    if (!invalidateScriptRuns()) return false;
#endif
    const auto registration = ++component->_frameRegistration;
    if (_updating) {
        _deferred.entries.push_back({component, registration});
        return true;
    }
    return registerHooks(component, registration);
}

bool ComponentScheduler::remove(Component *component) {
#if !defined(CC_NATIVE_COMPONENT_API)
    if (!invalidateScriptRuns()) return false;
#endif
    const auto group = groupIndex(component->getExecutionOrder());
    ++component->_frameRegistration;
    auto &pending = _deferred.entries;
    const auto pos = std::find_if(pending.begin(), pending.end(), [component](const auto &entry) {
        return entry.component == component;
    });
    if (pos != pending.end()) {
        *pos = pending.back();
        pending.pop_back();
    }
    _start[group].remove(component, true);
    _update[group].remove(component, group == 1);
    _lateUpdate[group].remove(component, group == 1);
    return true;
}

bool ComponentScheduler::reset() {
#if !defined(CC_NATIVE_COMPONENT_API)
    if (!invalidateScriptRuns()) return false;
#endif
    ++_generation;
    _updating = false;
    _deferred.entries.clear();
    for (auto *groups : {&_start, &_update, &_lateUpdate}) {
        for (auto &group : *groups) group.clear();
    }
    return true;
}

#if !defined(CC_NATIVE_COMPONENT_API)
bool ComponentScheduler::invalidateScriptRuns() {
    if (!interruptScriptRun()) return false;
    if (_scriptBatch.invalidateReceivers) _scriptBatch.invalidateReceivers();
    return true;
}

bool ComponentScheduler::interruptScriptRun() {
    if (!_runningRun) return true;
    auto *run = _runningRun;
    _runningRun = nullptr;
    size_t entered = 0;
    if (!_scriptBatch.interrupt || !_scriptBatch.interrupt(entered)) {
        run->failed = true;
        return false;
    }
    run->group->next += std::min(run->length, entered);
    return true;
}

ComponentScheduler::BatchResult ComponentScheduler::invokeScriptRun(Group &group, Hook hook, double dt) {
    // Do not carry a native callback, an invalid target or an order-group boundary into JS.
    constexpr size_t maxArguments = 256;
    const size_t limit = std::min(maxArguments, group.entries.size() - group.next);
    size_t count = 0;
    std::array<Component *, maxArguments> receivers;
    while (count < limit) {
        auto *component = group.entries[group.next + count].get();
        if (component->getKind() != Component::Kind::Script || !isObjectValid(component, true)) break;
        receivers[count++] = component;
    }
    if (count < 2) return BatchResult::UNAVAILABLE;
    ScriptRun run{&group, count};
    _runningRun = &run;
    const auto result = _scriptBatch.invoke(receivers.data(), count, hook, dt);
    if (run.failed || result == BatchResult::FAILED || (result == BatchResult::CANCELLED && _runningRun)) {
        // A failure may leave a script exception pending. Do not call the
        // interrupt callback to ask how far it got, or retry individually.
        _runningRun = nullptr;
        return BatchResult::FAILED;
    }
    // remove/reset or a reentrant phase already synchronized the live cursor.
    if (!_runningRun) return BatchResult::CANCELLED;
    _runningRun = nullptr;
    if (result == BatchResult::COMPLETED) group.next += count;
    return result;
}

#endif
bool ComponentScheduler::invoke(Groups &groups, Hook hook, double dt) {
#if !defined(CC_NATIVE_COMPONENT_API)
    if (!interruptScriptRun()) return false;
#endif
    const auto generation = _generation;
    for (auto &group : groups) {
        if (hook == Hook::START && &group != &groups[1]) {
            std::stable_sort(group.entries.begin(), group.entries.end(), byOrder);
        }
        group.next = 0;
        while (group.next < group.entries.size()) {
#if !defined(CC_NATIVE_COMPONENT_API)
            if (hook != Hook::START && _scriptBatch.invoke) {
                const auto result = invokeScriptRun(group, hook, dt);
                if (result == BatchResult::FAILED) return false;
                if (generation != _generation) return true;
                if (result != BatchResult::UNAVAILABLE) continue;
            }
#endif
            const auto component = group.entries[group.next++];
            if (!isObjectValid(component, true)) continue;
            if (hook == Hook::START && !!(component->_objFlags & Flags::IS_START_CALLED)) continue;
            const bool completed = component->invokeFrame(hook, dt);
            if (completed && hook == Hook::START) component->_objFlags |= Flags::IS_START_CALLED;
            if (!completed) return false;
            if (generation != _generation) return true;
        }
        if (hook == Hook::START) group.clear();
    }
    return true;
}

bool ComponentScheduler::startDeferred() {
    if (_deferred.entries.empty()) return true;
    const auto generation = _generation;
    Deferred pending;
    pending.entries.swap(_deferred.entries);
    for (const auto &entry : pending.entries) {
        if (!registerHooks(entry.component, entry.registration)) {
            if (generation == _generation) {
                // Web clears its deferred list only after every query succeeds.
                // Keep its owning entries before requests made during lookup.
                pending.entries.insert(pending.entries.end(), _deferred.entries.begin(), _deferred.entries.end());
                _deferred.entries.clear();
                pending.entries.swap(_deferred.entries);
            }
            return false;
        }
        if (generation != _generation) return true;
    }
    return invoke(_start, Hook::START, 0);
}

bool ComponentScheduler::startPhase() {
    _updating = true;
    const auto generation = _generation;
    if (!invoke(_start, Hook::START, 0)) return false;
    return generation != _generation || startDeferred();
}

bool ComponentScheduler::updatePhase(double dt) {
    return invoke(_update, Hook::UPDATE, dt);
}

bool ComponentScheduler::lateUpdatePhase(double dt) {
    const auto generation = _generation;
    if (!invoke(_lateUpdate, Hook::LATE_UPDATE, dt)) return false;
    if (generation != _generation) return true;
    _updating = false;
    return startDeferred();
}

} // namespace cc
