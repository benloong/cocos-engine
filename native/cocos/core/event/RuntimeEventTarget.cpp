/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "core/event/RuntimeEventTarget.h"

namespace cc {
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
        if (listener && (!callback || (listener->callback == callback && listener->target == target && listener->isValid()))) return true;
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
    bool ok = true;
    const auto count = list.listeners.size();
    for (size_t i = 0; i < count; ++i) {
        auto *listener = list.listeners[i];
        if (!listener) continue;
        listener->addRef(); // once/off/clear may release the current registration.
        try {
            if (listener->once || !listener->isValid()) cancel(list, i);
            if (listener->isValid()) ok = listener->invoke(payload);
        } catch (...) {
            listener->release();
            if (_preserveInterruptedOrder) list.interrupted = true;
            if (--list.depth == 0 && !list.interrupted) compact(list);
            throw;
        }
        listener->release();
        if (!ok) {
            // CallbacksInvoker leaves isInvoking set when a callback throws.
            // Node listeners preserve its later tombstone/removal ordering.
            if (_preserveInterruptedOrder) list.interrupted = true;
            break;
        }
    }
    if (--list.depth == 0) {
        if (rootInvoker && ok) list.interrupted = false;
        if (!list.interrupted) compact(list);
    }
    return ok;
}
} // namespace cc
