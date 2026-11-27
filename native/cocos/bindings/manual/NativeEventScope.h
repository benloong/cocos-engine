/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include "bindings/jswrapper/config.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
#include <cstdint>
#include <v8.h>
// Internal binding service: keep raw values out of scalar se::Value conversion.
bool native_event_identity(v8::Local<v8::Value> value, uint64_t& identity);
// Invoke the actual Reflect.apply at the old adapter position. Both the
// arguments and result remain raw VM values, including Symbol/large BigInt.
bool native_event_invoke(v8::Local<v8::Value> receiver, v8::Local<v8::Value> method,
                         v8::Local<v8::Array> arguments, v8::Local<v8::Value>& result);
#endif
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
