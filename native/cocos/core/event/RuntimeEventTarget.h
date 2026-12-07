/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once

#include <array>
#include <cstdint>
#include <map>
#include <string>
#include <variant>
#include <vector>
#include "base/RefCounted.h"

namespace cc {
class CCObject;
class KeyboardEvent;
struct NodeEvent;
// Runtime listeners share the same ordering for native and script subscribers.
// The payload belongs to the caller and is valid only during synchronous dispatch.
class RuntimeEventTarget final {
public:
    class NativeDispatchScope final {
    public:
        NativeDispatchScope();
        ~NativeDispatchScope();
        NativeDispatchScope(const NativeDispatchScope &) = delete;
        NativeDispatchScope &operator=(const NativeDispatchScope &) = delete;
    };
    static bool isNativeDispatch();
    // A native value with an optional, lazily resolved script API view. The
    // emitter owns its scope; copies of Event only borrow this pointer.
    struct Vec2View {
        CCObject *owner;
        uint32_t slot;
        double x;
        double y;
        mutable void *scriptValue{nullptr};
        mutable void (*releaseScriptValue)(void *){nullptr};
        Vec2View(CCObject *source, uint32_t index, double xx, double yy) : owner(source), slot(index), x(xx), y(yy) {}
        ~Vec2View() {
            if (releaseScriptValue) releaseScriptValue(scriptValue);
        }
        Vec2View(const Vec2View &) = delete;
        Vec2View &operator=(const Vec2View &) = delete;
    };
    struct Event {
        using Argument = std::variant<std::monostate, std::nullptr_t, bool, double, CCObject *, std::string, const Vec2View *, NodeEvent *>;
        CCObject *object{nullptr};
        const void *scriptArguments{nullptr};
        const void *scriptArgumentArray{nullptr};
        // Optional binding-owned arguments, borrowed for this synchronous emit.
        const void *rawScriptArguments{nullptr};
        NodeEvent *nodeEvent{nullptr};
        const KeyboardEvent *keyboardEvent{nullptr};
        std::array<Argument, 5> arguments;
    };
    class Listener : public RefCounted {
    public:
        uint64_t callback{0};
        uint64_t target{0};
        bool once{false};
        virtual bool isValid() const { return true; }
        virtual bool isScriptListener() const { return false; }
        virtual bool invoke(const Event &event) = 0;
    };

    RuntimeEventTarget() = default;
    explicit RuntimeEventTarget(bool preserveInterruptedOrder) : _preserveInterruptedOrder(preserveInterruptedOrder) {}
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
        bool interrupted{false};
    };
    static void cancel(List &list, size_t index);
    static void compact(List &list);
    std::map<std::string, List> _listeners;
    bool _preserveInterruptedOrder{false};
};
} // namespace cc
