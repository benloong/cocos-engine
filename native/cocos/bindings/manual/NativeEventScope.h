/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
namespace se { class Object; class Value; }
bool register_native_event_scope(se::Object* directorClass);
bool has_native_event_caller();
// Keep the original error until input recovery has finished. The JS bridge
// writes into this plain context without a control-flow callback into TS.
class NativeEventScope final {
public:
    NativeEventScope();
    ~NativeEventScope();
    bool failed() const;
    void capture(const se::Value& error);
    void restore();
    bool error(se::Value& value) const;
    NativeEventScope(const NativeEventScope&) = delete;
    NativeEventScope& operator=(const NativeEventScope&) = delete;
private:
    struct State;
    State* _state{nullptr};
};
