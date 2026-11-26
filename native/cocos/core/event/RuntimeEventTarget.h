/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once

#include <cstdint>
#include <array>
#include <map>
#include <string>
#include <vector>
#include <variant>
#include "base/RefCounted.h"

namespace cc {
class CCObject;
struct NodeEvent;
// Runtime listeners share the same ordering for native and script subscribers.
// The payload belongs to the caller and is valid only during synchronous dispatch.
class RuntimeEventTarget final {
public:
    struct Event {
        using Argument = std::variant<std::monostate, std::nullptr_t, bool, double, CCObject *, std::string>;
        CCObject *object{nullptr};
        const void *scriptArguments{nullptr};
        NodeEvent *nodeEvent{nullptr};
        std::array<Argument, 5> arguments;
    };
    class Listener : public RefCounted {
    public:
        uint64_t callback{0};
        uint64_t target{0};
        bool once{false};
        virtual bool isValid() const { return true; }
        virtual bool invoke(const Event &event) = 0;
    };

    RuntimeEventTarget() = default;
    ~RuntimeEventTarget();
    RuntimeEventTarget(const RuntimeEventTarget &) = delete;
    RuntimeEventTarget &operator=(const RuntimeEventTarget &) = delete;
    void on(const std::string &event, Listener *listener);
    void off(const std::string &event, uint64_t callback, uint64_t target);
    void removeAll(const std::string &event);
    void removeTarget(uint64_t target);
    void clear();
    bool has(const std::string &event, uint64_t callback = 0, uint64_t target = 0) const;
    bool emit(const std::string &event) { return emit(event, Event{}); }
    bool emit(const std::string &event, const Event &payload);

private:
    struct List {
        std::vector<Listener *> listeners;
        unsigned depth{0};
    };
    static void cancel(List &list, size_t index);
    static void compact(List &list);
    std::map<std::string, List> _listeners;
};
} // namespace cc
