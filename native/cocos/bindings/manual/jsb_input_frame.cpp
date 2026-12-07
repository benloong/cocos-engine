/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "bindings/manual/jsb_input_frame.h"
#include "bindings/jswrapper/config.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
#include "bindings/jswrapper/SeApi.h"
#include "bindings/jswrapper/v8/Utils.h"
#include <array>
#include <initializer_list>
#include "core/Director.h"
#include "bindings/manual/jsb_input_dispatch.h"
#include "bindings/manual/jsb_pointer_source.h"
#include "bindings/manual/jsb_pointer_cache.h"
#include "bindings/manual/NativeEventScope.h"
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    #include "bindings/jswrapper/v8/FrameTrace.h"
#endif

namespace {
using Object = v8::Local<v8::Object>;
using Value = v8::Local<v8::Value>;
// These are the singleton's script payloads, not native Node or component roots.
se::Value input;
enum FrameMethod { FRAME, CLEAR, MOUSE_DISPATCH, MOUSE_FOR_EACH, MOUSE_CLEAR, TOUCH_DISPATCH, TOUCH_FOR_EACH, TOUCH_CLEAR, METHOD_COUNT };
std::array<se::Value, METHOD_COUNT> defaults;
bool scriptFrame{false}; // The diagnostic entry can be nested in a JS call.
unsigned frameDepth{0};

v8::Local<v8::String> key(const char* name) {
    return v8::String::NewFromUtf8(v8::Isolate::GetCurrent(), name, v8::NewStringType::kInternalized).ToLocalChecked();
}
bool get(Object object, const char* name, Value& value) {
    return object->Get(v8::Isolate::GetCurrent()->GetCurrentContext(), key(name)).ToLocal(&value);
}
bool fail(const char* message) {
    v8::Isolate::GetCurrent()->ThrowException(v8::Exception::TypeError(key(message)));
    return false;
}
bool object(Object owner, const char* name, Object& result) {
    Value value;
    if (!get(owner, name, value)) return false;
    if (!value->IsObject()) return fail("Input queue storage is not an object");
    result = value.As<v8::Object>(); return true;
}
bool length(Object owner, const char* name, double& result) {
    Value value;
    return get(owner, name, value) && value->NumberValue(v8::Isolate::GetCurrent()->GetCurrentContext()).To(&result);
}
bool same(Value method, FrameMethod name) {
    return method->StrictEquals(defaults[name].toObject()->_getJSObject());
}
bool invoke(Object receiver, Value method, std::initializer_list<Value> values = {}) {
    auto* isolate = v8::Isolate::GetCurrent();
    const auto array = v8::Array::New(isolate, values.size());
    uint32_t index = 0;
    for (const auto& value : values) if (!array->CreateDataProperty(isolate->GetCurrentContext(), index++, value).FromMaybe(false)) return false;
    Value result;
    #if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    se::frameTrace::recordDispatch("input.callback");
    #endif
    return native_event_invoke(receiver.IsEmpty() ? Value(v8::Undefined(isolate)) : Value(receiver), method, array, result);
}
bool reset(Object storage, const char* name) {
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    // Plain data writes avoid entering the V8 Set builtin on an empty frame.
    // Preserve descriptor attributes; custom accessors retain their setter.
    Value descriptor;
    if (!storage->GetOwnPropertyDescriptor(context, key(name)).ToLocal(&descriptor)) return false;
    Value writable;
    if (descriptor->IsObject() && get(descriptor.As<v8::Object>(), "writable", writable) && writable->IsBoolean()) {
        if (!writable->IsTrue()) return fail("Cannot clear readonly input queue");
        Value enumerable, configurable;
        if (!get(descriptor.As<v8::Object>(), "enumerable", enumerable) || !get(descriptor.As<v8::Object>(), "configurable", configurable)) return false;
        se::Value receiver;
        se::internal::jsToSeValue(v8::Isolate::GetCurrent(), storage, &receiver);
        return receiver.toObject()->defineOwnProperty(name, se::Value(0), true, enumerable->IsTrue(), configurable->IsTrue());
    }
    const auto result = storage->Set(context, key(name), v8::Integer::New(v8::Isolate::GetCurrent(), 0));
    if (result.IsNothing()) return false;
    return result.FromJust() || fail("Cannot clear input queue");
}
bool emit(Object owner, Value event) {
    Value method;
    if (!get(owner, "_emitEvent", method)) return false;
    se::Value function, value;
    se::internal::jsToSeValue(v8::Isolate::GetCurrent(), method, &function);
    if (is_default_input_emit(function)) {
        se::internal::jsToSeValue(v8::Isolate::GetCurrent(), event, &value); return dispatch_script_input_event(value, true);
    }
    return invoke(owner, method, {event});
}
bool dispatchList(Object owner, const char* name) {
    Object list; double count;
    if (!object(owner, name, list) || !length(list, "length", count)) return false;
    // Each list snapshots its own length when its phase is reached. Entries and
    // the emit method remain live under mutation, just as in Input.ts.
    for (uint32_t index = 0; index < count; ++index) {
        Value event;
        if (!list->Get(v8::Isolate::GetCurrent()->GetCurrentContext(), index).ToLocal(&event) || !emit(owner, event)) return false;
    }
    return true;
}
bool clearEvents(Object owner) {
    Value method;
    if (!get(owner, "_clearEvents", method)) return false;
    if (!same(method, CLEAR)) return invoke(owner, method);
    // The legacy clear deliberately excludes the handheld list. Preserve this
    // observable behavior during migration, including exception recovery.
    for (const auto* name : {"_eventKeyboardList", "_eventAccelerationList", "_eventGamepadList", "_eventHandleList", "_eventHMDList"}) {
        Object list;
        if (!object(owner, name, list) || !reset(list, "length")) return false;
    }
    return true;
}
bool nativeSource(Object owner, Value method, Value type, Value payload, Value window, bool touch, bool& handled) {
    se::Value receiver, function, name, event, id; auto* isolate = v8::Isolate::GetCurrent();
    se::internal::jsToSeValue(isolate, owner, &receiver); se::internal::jsToSeValue(isolate, method, &function);
    se::internal::jsToSeValue(isolate, type, &name); se::internal::jsToSeValue(isolate, payload, &event); se::internal::jsToSeValue(isolate, window, &id);
    return dispatch_native_pointer_source(receiver.toObject(), function, name, event, id, touch, handled);
}
bool dispatchCache(Object owner, bool touch) {
    Value method;
    if (!get(owner, "dispatchEventsInCache", method)) return false;
    const auto dispatchMethod = touch ? TOUCH_DISPATCH : MOUSE_DISPATCH;
    if (!same(method, dispatchMethod)) return invoke(owner, method);
    Object cache;
    if (!object(owner, "_ccprivate$_cache", cache) || !get(cache, "forEach", method)) return false;
    if (!same(method, touch ? TOUCH_FOR_EACH : MOUSE_FOR_EACH))
        return invoke(owner, defaults[dispatchMethod].toObject()->_getJSObject());
    double count;
    se::Value cacheValue, sourceValue;
    se::internal::jsToSeValue(v8::Isolate::GetCurrent(), cache, &cacheValue); se::internal::jsToSeValue(v8::Isolate::GetCurrent(), owner, &sourceValue);
    const auto mode = native_pointer_cache_mode(cacheValue.toObject(), touch, count);
    if (mode == PointerCacheMode::SCRIPT)
        return invoke(owner, defaults[dispatchMethod].toObject()->_getJSObject());
    if (mode == PointerCacheMode::NONE && !length(cache, "_ccprivate$_length", count)) return false;
    for (uint32_t index = 0; index < count; ++index) {
        Object events; Value value;
        if (mode == PointerCacheMode::NATIVE && !native_pointer_cache_has_view(touch)) {
            bool handled = false;
            if (!dispatch_native_pointer_cache_entry(sourceValue.toObject(), touch, index, handled)) return false;
            if (handled) continue;
        }
        if (mode == PointerCacheMode::NATIVE) {
            se::Value entry;
            if (!native_pointer_cache_entry(cacheValue.toObject(), touch, index, entry)) return false;
            se::internal::seToJsValue(v8::Isolate::GetCurrent(), entry, &value);
        } else if (!object(cache, "_ccprivate$_events", events) || !events->Get(v8::Isolate::GetCurrent()->GetCurrentContext(), index).ToLocal(&value)) return false;
        if (!value->IsObject()) return fail("Input cache entry is not an object");
        const auto entry = value.As<v8::Object>();
        Value type, payload;
        if (touch) {
            Value window;
            if (!get(owner, "_ccprivate$_dispatchEvent", method) || !get(entry, "type", type)
                || !get(entry, "changedTouches", payload) || !get(entry, "windowId", window)) return false;
            bool handled = false;
            if (!nativeSource(owner, method, type, payload, window, true, handled) || (!handled && !invoke(owner, method, {type, payload, window}))) return false;
        } else {
            if (!get(entry, "type", type)) return false;
            const bool leave = type->StrictEquals(key("mouse-leave-window"));
            const bool enter = type->StrictEquals(key("mouse-enter-window"));
            const bool wheel = type->StrictEquals(key("mouse-wheel"));
            const char* action = leave ? "_ccprivate$_dispatchWindowLeave"
                : enter ? "_ccprivate$_dispatchWindowEnter"
                : wheel ? "_ccprivate$_dispatchMouseWheel" : "_ccprivate$_dispatchEvent";
            if (!get(owner, action, method)) return false;
            if (leave || enter) {
                bool handled = false;
                if (!nativeSource(owner, method, type, v8::Undefined(v8::Isolate::GetCurrent()), v8::Undefined(v8::Isolate::GetCurrent()), false, handled)
                    || (!handled && !invoke(owner, method))) return false;
            }
            else {
                if (!wheel && !get(entry, "type", type)) return false;
                if (!get(entry, "mouseEvent", payload)) return false;
                bool handled = false;
                if (!nativeSource(owner, method, type, payload, v8::Undefined(v8::Isolate::GetCurrent()), false, handled)) return false;
                if (!handled) {
                    if (wheel) { if (!invoke(owner, method, {payload})) return false; }
                    else if (!invoke(owner, method, {type, payload})) return false;
                }
            }
        }
    }
    if (!get(cache, "clear", method)) return false;
    if (!same(method, touch ? TOUCH_CLEAR : MOUSE_CLEAR)) return invoke(cache, method);
    bool handled = false;
    return native_pointer_cache_clear(cacheValue.toObject(), touch, handled) && (handled || reset(cache, "_ccprivate$_length"));
}
bool pumpEvents() {
    se::AutoHandleScope scope;
    auto* isolate = v8::Isolate::GetCurrent(); v8::TryCatch catcher(isolate);
    const auto owner = input.toObject()->_getJSObject();
    const auto dispatch = [&] {
        Value method;
        if (!get(owner, "_frameDispatchEvents", method)) return false;
        if (!same(method, FRAME)) return invoke(owner, method);
        if (!dispatchList(owner, "_eventHMDList") || !dispatchList(owner, "_eventHandheldList")) return false;
        Object mouse, touch;
        if (!object(owner, "_mouseInput", mouse) || !dispatchCache(mouse, false)
            || !object(owner, "_touchInput", touch) || !dispatchCache(touch, true)) return false;
        for (const auto* name : {"_eventKeyboardList", "_eventAccelerationList", "_eventGamepadList", "_eventHandleList"}) {
            if (!dispatchList(owner, name)) return false;
        }
        return clearEvents(owner);
    };
    const bool result = dispatch();
    if (!result && catcher.HasCaught()) {
        const auto error = catcher.Exception(); catcher.Reset();
        se::HandleObject envelope(se::Object::createPlainObject());
        envelope->_getJSObject()->CreateDataProperty(isolate->GetCurrentContext(), key("error"), error).Check();
        capture_native_event_error(envelope.get());
    }
    return result;
}
bool pump() {
    auto* isolate = v8::Isolate::GetCurrent(); bool result;
    const bool fromScript = scriptFrame || frameDepth != 0 || has_native_event_caller();
    ++frameDepth;
    {
        v8::Isolate::SuppressMicrotaskExecutionScope microtasks(isolate);
        result = pumpEvents();
    }
    --frameDepth;
    if (!fromScript) isolate->PerformMicrotaskCheckpoint();
    return result;
}
}

bool bind_input_frame(se::Object* owner, se::Object* mouse, se::Object* touch) {
    std::array<se::Value, METHOD_COUNT> methods;
    const auto capture = [&](FrameMethod slot, se::Object* target, const char* name) {
        se::Value method;
        if (!target->getProperty(name, &method) || !method.isObject() || !method.toObject()->isFunction()) return false;
        methods[slot].setObject(method.toObject(), true);
        return true;
    };
    se::Value mouseCache, touchCache;
    if (!capture(FRAME, owner, "_frameDispatchEvents") || !capture(CLEAR, owner, "_clearEvents") ||
        !capture(MOUSE_DISPATCH, mouse, "dispatchEventsInCache") ||
        !mouse->getProperty("_ccprivate$_cache", &mouseCache) || !mouseCache.isObject() ||
        !capture(MOUSE_FOR_EACH, mouseCache.toObject(), "forEach") || !capture(MOUSE_CLEAR, mouseCache.toObject(), "clear") ||
        !capture(TOUCH_DISPATCH, touch, "dispatchEventsInCache") ||
        !touch->getProperty("_ccprivate$_cache", &touchCache) || !touchCache.isObject() ||
        !capture(TOUCH_FOR_EACH, touchCache.toObject(), "forEach") || !capture(TOUCH_CLEAR, touchCache.toObject(), "clear")) return false;
    input.setObject(owner, true);
    defaults = std::move(methods);
    cc::Director::getInstance()->setInputFrame(pump);
    return true;
}
bool register_input_frame(se::Object* directorClass) {
    if (!register_input_dispatch(directorClass) || !register_native_pointer_source(directorClass)) return false;
    register_native_pointer_cache_cleanup();
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        cc::Director::getInstance()->setInputFrame(nullptr);
        input.setUndefined();
        for (auto &method : defaults) method.setUndefined();
    });
    return true;
}
bool dispatch_input_frame() {
    const bool previous = scriptFrame; scriptFrame = true;
    const bool result = input.isObject() && pump(); scriptFrame = previous; return result;
}
bool clear_input_frame_events() { return input.isObject() && clearEvents(input.toObject()->_getJSObject()); }
#else
bool register_input_frame(se::Object*) { return false; }
bool bind_input_frame(se::Object*, se::Object*, se::Object*) { return false; }
bool dispatch_input_frame() { return false; }
bool clear_input_frame_events() { return false; }
#endif
