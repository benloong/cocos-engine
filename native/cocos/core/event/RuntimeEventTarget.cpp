/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "core/event/RuntimeEventTarget.h"
#include "base/Ptr.h"

namespace cc {
namespace {
thread_local unsigned nativeDispatchDepth = 0;
}

RuntimeEventTarget::NativeDispatchScope::NativeDispatchScope() { ++nativeDispatchDepth; }
RuntimeEventTarget::NativeDispatchScope::~NativeDispatchScope() { --nativeDispatchDepth; }
bool RuntimeEventTarget::isNativeDispatch() { return nativeDispatchDepth != 0; }
RuntimeEventTarget::~RuntimeEventTarget() { clear(); }

void RuntimeEventTarget::cancel(List &list, size_t index) {
    auto *listener = list.listeners[index];
    if (!listener) return;
    if (list.depth || list.interrupted)
        list.listeners[index] = nullptr;
    else {
        list.listeners[index] = list.listeners.back();
        list.listeners.pop_back();
    }
    listener->release();
}

void RuntimeEventTarget::compact(List &list) {
    // Match CallbacksInvoker's backwards fast removal after the outer dispatch.
    for (size_t i = list.listeners.size(); i > 0; --i) {
        if (!list.listeners[i - 1]) {
            list.listeners[i - 1] = list.listeners.back();
            list.listeners.pop_back();
        }
    }
}

void RuntimeEventTarget::on(const std::string &event, Listener *listener) {
    if (!listener || has(event, listener->callback, listener->target)) return;
    listener->addRef();
    _listeners[event].listeners.push_back(listener);
}

bool RuntimeEventTarget::has(const std::string &event, uint64_t callback, uint64_t target) const {
    auto found = _listeners.find(event);
    if (found == _listeners.end()) return false;
    for (auto *listener : found->second.listeners) {
        if (listener && (!isNativeDispatch() || !listener->isScriptListener()) &&
            (!callback || (listener->callback == callback && listener->target == target && listener->isValid()))) return true;
    }
    return false;
}

void RuntimeEventTarget::off(const std::string &event, uint64_t callback, uint64_t target) {
    auto found = _listeners.find(event);
    if (found == _listeners.end()) return;
    if (!callback) {
        removeAll(event);
        return;
    }
    auto &list = found->second;
    for (size_t i = 0; i < list.listeners.size(); ++i) {
        auto *listener = list.listeners[i];
        if (listener && listener->callback == callback && listener->target == target) {
            cancel(list, i);
            return;
        }
    }
}

void RuntimeEventTarget::removeAll(const std::string &event) {
    auto found = _listeners.find(event);
    if (found == _listeners.end()) return;
    auto &list = found->second;
    for (size_t i = list.listeners.size(); i > 0; --i) cancel(list, i - 1);
}

void RuntimeEventTarget::removeTarget(uint64_t target) {
    if (!target) return;
    for (auto &entry : _listeners) {
        auto &list = entry.second;
        for (size_t i = 0; i < list.listeners.size();) {
            auto *listener = list.listeners[i];
            if (listener && listener->target == target) {
                cancel(list, i);
                if (!list.depth) continue;
            }
            ++i;
        }
    }
}

void RuntimeEventTarget::clear() {
    for (auto &entry : _listeners) {
        removeAll(entry.first);
        if (!entry.second.depth) {
            entry.second.interrupted = false;
            compact(entry.second);
        }
    }
}

bool RuntimeEventTarget::emit(const std::string &event, const Event &payload) {
    auto found = _listeners.find(event);
    if (found == _listeners.end()) return true;
    auto &list = found->second;
    const bool rootInvoker = !list.depth && !list.interrupted;
    ++list.depth;
    struct Emission {
        List &list;
        bool preserveOrder;
        bool root;
        bool completed{false};
        ~Emission() {
            if (!completed && preserveOrder) list.interrupted = true;
            if (--list.depth == 0) {
                if (root && completed) list.interrupted = false;
                if (!list.interrupted) compact(list);
            }
        }
    } emission{list, _preserveInterruptedOrder, rootInvoker};
    const auto count = list.listeners.size();
    for (size_t i = 0; i < count; ++i) {
        IntrusivePtr<Listener> listener(list.listeners[i]);
        if (!listener || (isNativeDispatch() && listener->isScriptListener())) continue;
        if (listener->once || !listener->isValid()) cancel(list, i);
        if (listener->isValid() && !listener->invoke(payload)) return false;
    }
    emission.completed = true;
    return true;
}
} // namespace cc
