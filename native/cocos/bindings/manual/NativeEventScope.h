/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
namespace se { class Object; }
bool register_native_event_scope(se::Object* directorClass);
bool has_native_event_caller();
// The envelope owns an ordinary "error" data field. Keep the raw VM value,
// including Symbol/large BigInt, rather than converting it through se::Value.
bool capture_native_event_error(se::Object* envelope);
// Keep the original error until input recovery has finished. The JS bridge
// writes into this plain context without a control-flow callback into TS.
class NativeEventScope final {
public:
    NativeEventScope();
    ~NativeEventScope();
    bool failed() const;
    void restore();
    se::Object* frame() const;
    bool forwardError();
    NativeEventScope(const NativeEventScope&) = delete;
    NativeEventScope& operator=(const NativeEventScope&) = delete;
private:
    struct State;
    State* _state{nullptr};
};
