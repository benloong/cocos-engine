/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/jsb_input_dispatch.h"
#include "bindings/jswrapper/config.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativeCallbackStorage.h"
    #include "bindings/manual/NativeCallbackTarget.h"
    #include "bindings/manual/NativeEventScope.h"
    #include "bindings/manual/jsb_conversions.h"
    #include "bindings/manual/jsb_input_frame.h"
    #include "bindings/manual/jsb_node_events.h"
    #include "bindings/manual/jsb_pointer_dispatcher.h"
    #include "core/Director.h"
    #include "core/data/Object.h"

namespace {
using Object = v8::Local<v8::Object>;
using Value = v8::Local<v8::Value>;
using Arguments = std::array<Value, 5>;
se::Value input, target, methods;
se::Value systemPrototype;
uint64_t nextHandle{0};
enum Operation { ON,
                 ONCE,
                 OFF,
                 HAS,
                 EMIT,
                 CLEAR,
                 REMOVE_ALL,
                 TARGET_OFF,
                 OFF_CALLBACK,
                 INPUT_ON,
                 INPUT_ONCE,
                 INPUT_OFF,
                 INPUT_EMIT,
                 OPERATION_COUNT };
std::array<se::Value, OPERATION_COUNT> apiFunctions;
auto& events() { return cc::Director::getInstance()->getInputEvents(); }
auto key(const char* text) { return v8::String::NewFromUtf8(v8::Isolate::GetCurrent(), text).ToLocalChecked(); }
bool get(Object object, const char* name, Value& value) { return object->Get(v8::Isolate::GetCurrent()->GetCurrentContext(), key(name)).ToLocal(&value); }
bool fail(const char* message) {
    v8::Isolate::GetCurrent()->ThrowException(v8::Exception::TypeError(key(message)));
    return false;
}
void capture(NativeEventScope& error, Value value) {
    if (auto* frame = error.frame()) frame->_getJSObject()->CreateDataProperty(v8::Isolate::GetCurrent()->GetCurrentContext(), key("error"), value).Check();
}
bool matches(Value value, const se::Value& expected) { return expected.isObject() && value->StrictEquals(expected.toObject()->_getJSObject()); }
bool saved(Value value, const char* name) {
    Value expected;
    return methods.isObject() && get(methods.toObject()->_getJSObject(), name, expected) && value->StrictEquals(expected);
}
Object callbacks(bool create) {
    if (!target.isObject()) return {};
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    Value table;
    const auto property = v8::Private::ForApi(isolate, key("cc.input.callbacks"));
    if (!target.toObject()->_getJSObject()->GetPrivate(context, property).ToLocal(&table)) return {};
    if (table->IsObject()) return table.As<v8::Object>();
    if (!create) return {};
    const auto object = v8::Object::New(isolate);
    if (!object->SetPrototype(context, v8::Null(isolate)).FromMaybe(false) || !target.toObject()->_getJSObject()->SetPrivate(context, property, object).FromMaybe(false)) return {};
    return object;
}
struct InputPayload {
    const se::Value* script{nullptr};
    cc::PointerEvent* native{nullptr};
    bool view(se::Value& value) const {
        if (script) {
            value = *script;
            return true;
        }
        return native && (existing_pointer_event_view(*native, value) || ensure_pointer_event_view(*native, value));
    }
    bool sync() const {
        if (!native) return true;
        se::Value value;
        return !existing_pointer_event_view(*native, value) || read_pointer_event_view(*native, value);
    }
};
bool ordinaryMethod(Object owner, const char* name, Value expected);
bool legacyEmpty(Value type);
bool call(Value function, Value receiver, int count, Value* arguments) {
    if (!function->IsFunction()) return fail("Event callback is not callable");
    Value ignored;
    return function.As<v8::Function>()->Call(v8::Isolate::GetCurrent()->GetCurrentContext(), receiver, count, arguments).ToLocal(&ignored);
}
bool offHook() {
    Value hook;
    if (!get(target.toObject()->_getJSObject(), "_offCallback", hook)) return false;
    return hook->IsNullOrUndefined() || call(hook, target.toObject()->_getJSObject(), 0, nullptr);
}
bool instanceOf(Value value, Object constructor, bool& result) {
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    Value expected, descriptor, actual, prototype;
    if (!get(methods.toObject()->_getJSObject(), "functionHasInstance", expected)) return false;
    const auto symbol = v8::Symbol::GetHasInstance(v8::Isolate::GetCurrent());
    bool ordinary = false;
    for (Value current = constructor; current->IsObject(); current = current.As<v8::Object>()->GetPrototype()) {
        if (current->IsProxy() || !current.As<v8::Object>()->GetOwnPropertyDescriptor(context, symbol).ToLocal(&descriptor)) break;
        if (descriptor->IsUndefined()) continue;
        ordinary = descriptor->IsObject() && get(descriptor.As<v8::Object>(), "value", actual) && actual->StrictEquals(expected);
        break;
    }
    if (ordinary && constructor->GetOwnPropertyDescriptor(context, key("prototype")).ToLocal(&descriptor) && descriptor->IsObject() && get(descriptor.As<v8::Object>(), "value", prototype) && prototype->IsObject()) {
        if (!value->IsObject()) {
            result = false;
            return true;
        }
        for (Value current = value; current->IsObject();) {
            if (current->IsProxy()) break;
            current = current.As<v8::Object>()->GetPrototype();
            if (current->StrictEquals(prototype)) {
                result = true;
                return true;
            }
            if (!current->IsObject()) {
                result = false;
                return true;
            }
        }
    }
    return value->InstanceOf(context, constructor).To(&result);
}
bool invokeRaw(Value metadata, uint64_t callbackId, uint64_t targetId, Arguments values) {
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    Value function, receiver, type, once, ccObject, mask;
    const auto row = metadata.As<v8::Array>();
    if (!row->Get(context, 0).ToLocal(&function) || !row->Get(context, 1).ToLocal(&receiver) || !row->Get(context, 2).ToLocal(&type) || !row->Get(context, 3).ToLocal(&once)) return false;
    if (once->BooleanValue(isolate) && !offHook()) return false;
    if (!get(methods.toObject()->_getJSObject(), "ccObject", ccObject) || !ccObject->IsObject()) return false;
    bool cc;
    if (!instanceOf(receiver, ccObject.As<v8::Object>(), cc)) return false;
    if (cc && receiver->IsObject() && !receiver->IsFunction()) {
        Value flags;
        int32_t numericFlags, numericMask;
        if (!get(receiver.As<v8::Object>(), "_objFlags", flags) || !flags->Int32Value(context).To(&numericFlags) || !get(methods.toObject()->_getJSObject(), "validityMask", mask) || !mask->Int32Value(context).To(&numericMask)) return false;
        if (numericFlags & numericMask) {
            Value off, expected;
            if (!get(target.toObject()->_getJSObject(), "off", off) || !get(methods.toObject()->_getJSObject(), "targetOff", expected)) return false;
            if (off->StrictEquals(expected) && type->IsString() && legacyEmpty(type)) {
                v8::String::Utf8Value name(isolate, type);
                events().off(*name, callbackId, targetId);
                return offHook();
            }
            Value values[]{type, function, receiver};
            return call(off, target.toObject()->_getJSObject(), 3, values);
        }
    }
    const Value actual = receiver->BooleanValue(isolate) ? receiver : Value(v8::Undefined(isolate));
    Value expected;
    if (!get(methods.toObject()->_getJSObject(), "functionApply", expected)) return false;
    if (function->IsFunction() && ordinaryMethod(function.As<v8::Object>(), "apply", expected)) return call(function, actual, static_cast<int>(values.size()), values.data());
    if (!function->IsObject()) return fail("Event callback apply is not callable");
    Value apply;
    if (!get(function.As<v8::Object>(), "apply", apply)) return false;
    const auto array = v8::Array::New(isolate, static_cast<int>(values.size()));
    for (uint32_t i = 0; i < values.size(); ++i)
        if (!array->CreateDataProperty(context, i, values[i]).FromMaybe(false)) return false;
    Value applied[]{actual, array};
    return call(apply, function, 2, applied);
}
class InputListener final : public cc::RuntimeEventTarget::Listener {
public:
    bool isScriptListener() const override { return true; }
    uint64_t handle;
    explicit InputListener(uint64_t value) : handle(value) {}
    ~InputListener() override {
        const auto table = callbacks(false);
        if (!table.IsEmpty()) table->Delete(v8::Isolate::GetCurrent()->GetCurrentContext(), v8::Number::New(v8::Isolate::GetCurrent(), static_cast<double>(handle))).FromMaybe(false);
    }
    bool entry(Value& result) const {
        const auto table = callbacks(false);
        return !table.IsEmpty() && table->Get(v8::Isolate::GetCurrent()->GetCurrentContext(), v8::Number::New(v8::Isolate::GetCurrent(), static_cast<double>(handle))).ToLocal(&result) && result->IsArray();
    }
    bool isValid() const override {
        se::AutoHandleScope scope;
        Value row, value;
        if (!entry(row) || !row.As<v8::Object>()->Get(v8::Isolate::GetCurrent()->GetCurrentContext(), 1).ToLocal(&value)) return false;
        if (!value->IsObject()) return true;
        Value descriptor, hook;
        const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
        for (Value owner = ::target.toObject()->_getJSObject(); owner->IsObject(); owner = owner.As<v8::Object>()->GetPrototype()) {
            if (!owner.As<v8::Object>()->GetOwnPropertyDescriptor(context, key("_offCallback")).ToLocal(&descriptor)) return true;
            if (!descriptor->IsObject()) continue;
            if (!descriptor.As<v8::Object>()->HasOwnProperty(context, key("value")).FromMaybe(false) || !get(descriptor.As<v8::Object>(), "value", hook) || !hook->IsUndefined()) return true;
            break;
        }
        auto* object = se::internal::getPrivate(v8::Isolate::GetCurrent(), value);
        return object && object->getPrivateData() && cc::isObjectValid(static_cast<cc::CCObject*>(object->getPrivateData()), true);
    }
    bool invoke(const cc::RuntimeEventTarget::Event& payload) override {
        se::AutoHandleScope scope;
        Value row, function;
        if (!entry(row) || !row.As<v8::Object>()->Get(v8::Isolate::GetCurrent()->GetCurrentContext(), 0).ToLocal(&function) || !function->IsFunction()) return true;
        se::Value callable, result;
        se::internal::jsToSeValue(v8::Isolate::GetCurrent(), function, &callable);
        se::ValueArray args(5);
        if (payload.scriptArguments)
            args = *static_cast<const se::ValueArray*>(payload.scriptArguments);
        else if (payload.nodeEvent && payload.nodeEvent->pointer) {
            InputPayload value{nullptr, payload.nodeEvent->pointer};
            if (!value.view(args[0])) return false;
        }
        Value metadata;
        if (!row.As<v8::Object>()->Get(v8::Isolate::GetCurrent()->GetCurrentContext(), 2).ToLocal(&metadata)) return false;
        if (!metadata->IsArray()) {
            if (!payload.rawScriptArguments) return callable.toObject()->call(args, nullptr, &result) && result.isBoolean() && result.toBoolean();
            auto values = *static_cast<const Arguments*>(payload.rawScriptArguments);
            Value returned;
            return function.As<v8::Function>()->Call(v8::Isolate::GetCurrent()->GetCurrentContext(), v8::Undefined(v8::Isolate::GetCurrent()), 5, values.data()).ToLocal(&returned) && returned->IsTrue();
        }
        auto* isolate = v8::Isolate::GetCurrent();
        v8::TryCatch catcher(isolate);
        Arguments values;
        if (payload.rawScriptArguments)
            values = *static_cast<const Arguments*>(payload.rawScriptArguments);
        else
            for (size_t i = 0; i < values.size(); ++i) se::internal::seToJsValue(isolate, args[i], &values[i]);
        const bool ok = invokeRaw(metadata, callback, target, values);
        if (!ok && catcher.HasCaught()) {
            const auto value = catcher.Exception();
            catcher.Reset();
            se::HandleObject envelope(se::Object::createPlainObject());
            envelope->_getJSObject()->CreateDataProperty(isolate->GetCurrentContext(), key("error"), value).Check();
            capture_native_event_error(envelope.get());
        }
        return ok;
    }
};
bool invokeValues(Object receiver, Value function, const std::vector<Value>& args, Value& result) {
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    const auto values = v8::Array::New(isolate, static_cast<int>(args.size()));
    for (uint32_t i = 0; i < args.size(); ++i)
        if (!values->CreateDataProperty(context, i, args[i]).FromMaybe(false)) return false;
    return native_event_invoke(receiver.IsEmpty() ? Value(v8::Undefined(isolate)) : Value(receiver), function, values, result);
}
bool invoke(Object receiver, Value function, const se::ValueArray& args, Value& result) {
    std::vector<Value> values(args.size());
    for (size_t i = 0; i < args.size(); ++i) se::internal::seToJsValue(v8::Isolate::GetCurrent(), args[i], &values[i]);
    return invokeValues(receiver, function, values, result);
}
// Inspect ordinary storage without invoking accessors. Unusual storage or an
// overridden emit retains the actual script adapter at its original position.
bool ordinaryBoolean(Object owner, const char* name, bool& value) {
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    Value descriptor, data, writable, configurable, enumerable;
    if (!owner->GetOwnPropertyDescriptor(context, key(name)).ToLocal(&descriptor) || !descriptor->IsObject()) return false;
    const auto row = descriptor.As<v8::Object>();
    if (!get(row, "value", data) || !data->IsBoolean() || !get(row, "writable", writable) || !writable->IsTrue() || !get(row, "configurable", configurable) || !configurable->IsTrue() || !get(row, "enumerable", enumerable) || !enumerable->IsTrue()) return false;
    value = data->IsTrue();
    return true;
}
bool ordinaryMethod(Object owner, const char* name, Value expected) {
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    Value descriptor, data;
    for (Value current = owner; current->IsObject() && !current->IsProxy(); current = current.As<v8::Object>()->GetPrototype()) {
        if (!current.As<v8::Object>()->GetOwnPropertyDescriptor(context, key(name)).ToLocal(&descriptor)) return false;
        if (descriptor->IsUndefined()) continue;
        return descriptor->IsObject() && get(descriptor.As<v8::Object>(), "value", data) && data->StrictEquals(expected);
    }
    return false;
}
bool emptyForwardTarget(Object owner, Value type, Object defaults) {
    bool handled, empty;
    if (!empty_private_native_callback_target(owner, type, handled, empty)) return false;
    if (handled) return empty;
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    Value descriptor, table, row, infos;
    bool bound;
    if (!native_callback_storage_get(owner, key("_callbackTable"), table, bound)) return false;
    if (!bound && (!owner->GetOwnPropertyDescriptor(context, key("_callbackTable")).ToLocal(&descriptor) || !descriptor->IsObject() || !get(descriptor.As<v8::Object>(), "value", table))) return false;
    if (!table->IsObject() || table->IsProxy() || has_private_native_callback_storage(table) || !table.As<v8::Object>()->GetPrototype()->IsNull() || !type->IsString() || !table.As<v8::Object>()->GetOwnPropertyDescriptor(context, type.As<v8::String>()).ToLocal(&descriptor)) return false;
    if (descriptor->IsUndefined()) return true;
    if (!descriptor->IsObject() || !get(descriptor.As<v8::Object>(), "value", row)) return false;
    if (row->IsUndefined() || row->IsNull()) return true;
    if (!row->IsObject() || row->IsProxy() || !row.As<v8::Object>()->GetOwnPropertyDescriptor(context, key("callbackInfos")).ToLocal(&descriptor) || !descriptor->IsObject() || !get(descriptor.As<v8::Object>(), "value", infos) || !infos->IsArray() || infos->IsProxy()) return false;
    // Only skip an actually empty list. Sparse/accessor/replaced entries use
    // the adapter rather than silently bypassing a private-storage override.
    if (infos.As<v8::Array>()->Length() != 0) return false;
    bool invoking, canceled;
    if (!ordinaryBoolean(row.As<v8::Object>(), "isInvoking", invoking)) return false;
    if (invoking) return true;
    if (!ordinaryBoolean(row.As<v8::Object>(), "containCanceled", canceled)) return false;
    if (!canceled) return true;
    Value purge;
    if (!get(defaults, "purgeCanceled", purge) || !ordinaryMethod(row.As<v8::Object>(), "purgeCanceled", purge)) return false;
    // The default purge has no elements to visit, but its final flag write is
    // observable when a listener is removed before the next emission.
    return row.As<v8::Object>()->CreateDataProperty(context, key("containCanceled"), v8::False(isolate)).FromMaybe(false);
}
class InputForward final : public cc::RuntimeEventTarget::Listener {
public:
    bool isScriptListener() const override { return true; }
    uint64_t handle;
    explicit InputForward(uint64_t value) : handle(value) {}
    ~InputForward() override {
        const auto table = callbacks(false);
        if (!table.IsEmpty()) table->Delete(v8::Isolate::GetCurrent()->GetCurrentContext(), v8::Number::New(v8::Isolate::GetCurrent(), static_cast<double>(handle))).FromMaybe(false);
    }
    bool invoke(const cc::RuntimeEventTarget::Event& payload) override {
        se::AutoHandleScope handles;
        auto* isolate = v8::Isolate::GetCurrent();
        const auto context = isolate->GetCurrentContext();
        const auto table = callbacks(false);
        Value row, receiver, expected, type, touch, method;
        if (table.IsEmpty() || !table->Get(context, v8::Number::New(isolate, static_cast<double>(handle))).ToLocal(&row) || !row->IsObject()) return false;
        const auto entry = row.As<v8::Object>();
        if (!entry->Get(context, 0).ToLocal(&receiver) || !receiver->IsObject() || !entry->Get(context, 1).ToLocal(&expected) || !entry->Get(context, 2).ToLocal(&type) || !entry->Get(context, 3).ToLocal(&touch) || !get(receiver.As<v8::Object>(), "emit", method)) return false;
        InputPayload event;
        if (payload.scriptArguments)
            event.script = &(*static_cast<const se::ValueArray*>(payload.scriptArguments))[0];
        else if (payload.nodeEvent)
            event.native = payload.nodeEvent->pointer;
        se::Value value;
        Value raw, contact = v8::Undefined(isolate);
        const bool hasView = payload.rawScriptArguments || event.script || (event.native && existing_pointer_event_view(*event.native, value));
        if (payload.rawScriptArguments)
            raw = (*static_cast<const Arguments*>(payload.rawScriptArguments))[0];
        else if (hasView) {
            if (event.script) value = *event.script;
            se::internal::seToJsValue(isolate, value, &raw);
        }
        // e.touch is evaluated before entering emit, even with no listeners.
        if (touch->IsTrue() && hasView) {
            if (!raw->IsObject()) return fail("Touch input event is not an object");
            if (!get(raw.As<v8::Object>(), "touch", contact)) return false;
        }
        Value expectedEmit;
        if (!expected->IsObject() || !get(expected.As<v8::Object>(), "emit", expectedEmit)) return false;
        if (method->StrictEquals(expectedEmit) && emptyForwardTarget(receiver.As<v8::Object>(), type, expected.As<v8::Object>())) return true;
        if (!hasView) {
            if (!event.view(value)) return false;
            se::internal::seToJsValue(isolate, value, &raw);
            if (touch->IsTrue() && (!raw->IsObject() || !get(raw.As<v8::Object>(), "touch", contact))) return false;
        }
        Value arguments[]{type, touch->IsTrue() ? contact : raw, raw};
        bool handled;
        if (!invoke_native_callback_target(receiver.As<v8::Object>(), method, touch->IsTrue() ? 3 : 2, arguments, handled)) return false;
        return (handled || call(method, receiver, touch->IsTrue() ? 3 : 2, arguments)) && event.sync();
    }
};
bool installForward(se::State& state) {
    const auto& args = state.args();
    if (args.size() != 7 || !target.isObject() || !args[0].isString() || !args[3].isObject() || !args[4].isObject() || !args[5].isString()) return false;
    // SystemEvent's first instance is constructed during module bootstrap.
    // Put the methods on its public prototype so deleting an instance override
    // restores the native method, while subclasses keep their own overrides.
    if (!systemPrototype.isObject()) {
        const auto prototype = args[3].toObject()->_getJSObject()->GetPrototype();
        if (!prototype->IsObject() || !install_native_callback_target(prototype.As<v8::Object>())) return false;
        se::Value value;
        se::internal::jsToSeValue(v8::Isolate::GetCurrent(), prototype, &value);
        systemPrototype.setObject(value.toObject(), true);
    }
    if (!install_private_native_callback_storage(args[3].toObject()->_getJSObject())) return false;
    if (events().has(args[0].toString(), args[1].toUint64(), args[2].toUint64())) return true;
    const auto handle = ++nextHandle;
    const auto table = callbacks(true);
    if (table.IsEmpty()) return false;
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    const auto row = v8::Array::New(isolate, 4);
    for (uint32_t i = 0; i < 4; ++i) {
        Value value;
        se::internal::seToJsValue(isolate, args[i + 3], &value);
        if (i == 1) {
            const auto defaults = v8::Object::New(isolate);
            defaults->CreateDataProperty(context, key("emit"), native_callback_emit_method()).Check();
            defaults->CreateDataProperty(context, key("purgeCanceled"), native_callback_purge_method()).Check();
            value = defaults;
        }
        if (!row->CreateDataProperty(context, i, value).FromMaybe(false)) return false;
    }
    if (!table->CreateDataProperty(context, key(std::to_string(handle).c_str()), row).FromMaybe(false)) return false;
    auto* listener = new InputForward(handle);
    listener->addRef();
    listener->callback = args[1].toUint64();
    listener->target = args[2].toUint64();
    events().on(args[0].toString(), listener);
    listener->release();
    return true;
}
SE_BIND_FUNC(installForward)
bool emitGlobal(const std::string& type, const InputPayload& event) {
    se::ValueArray args(5);
    cc::RuntimeEventTarget::Event payload;
    if (event.script) {
        args[0] = *event.script;
        payload.scriptArguments = &args;
    }
    if (event.native) payload.nodeEvent = event.native;
    const bool ok = events().emit(type, payload);
    return event.sync() && ok;
}
bool recover(Object dispatcher, NativeEventScope& error) {
    if (!clear_input_frame_events()) return false;
    Value method;
    if (!get(dispatcher, "onThrowException", method)) return false;
    if (saved(dispatcher, "global") && saved(method, "globalThrow")) return true;
    Value ignored;
    return invoke(dispatcher, method, {}, ignored);
}
bool legacyEmpty(Value type) {
    if (!type->IsString() || !target.isObject()) return false;
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    Value descriptor, table, expected, row;
    if (!target.toObject()->_getJSObject()->GetOwnPropertyDescriptor(context, key("_callbackTable")).ToLocal(&descriptor) || !descriptor->IsObject() || !get(descriptor.As<v8::Object>(), "value", table) || !get(methods.toObject()->_getJSObject(), "legacyTable", expected) || !table->StrictEquals(expected) || !table->IsObject() || table->IsProxy() || !table.As<v8::Object>()->GetPrototype()->IsNull()) return false;
    return table.As<v8::Object>()->GetOwnPropertyDescriptor(context, type.As<v8::String>()).ToLocal(&row) && row->IsUndefined();
}
bool routePointer(const InputPayload& event, NativeEventScope& error, bool& next) {
    auto& dispatcher = cc::Director::getInstance()->getPointerEvents();
    auto* isolate = v8::Isolate::GetCurrent();
    v8::TryCatch catcher(isolate);
    se::Value view;
    bool ok = false;
    if (event.script) {
        ok = dispatch_script_pointer_event(*event.script, next);
    } else if (event.native && existing_pointer_event_view(*event.native, view)) {
        const bool delivered = dispatch_script_pointer_event(view, next);
        ok = event.sync() && delivered;
    } else if (event.native) {
        ok = dispatcher.dispatch(*event.native, next);
    }
    if (ok) return true;
    if (catcher.HasCaught()) {
        const auto value = catcher.Exception();
        catcher.Reset();
        capture(error, value);
    }
    if (!error.failed()) capture(error, v8::Exception::TypeError(key("Native pointer dispatch failed")));
    if (clear_input_frame_events()) {
        dispatcher.onThrowException();
    } else if (catcher.HasCaught()) {
        const auto value = catcher.Exception();
        catcher.Reset();
        capture(error, value);
    }
    return false;
}
bool route(const InputPayload& event, NativeEventScope& error) {
    const auto owner = input.toObject()->_getJSObject();
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    Value list, length;
    if (!get(owner, "_eventDispatcherList", list) || !list->IsObject() || !get(list.As<v8::Object>(), "length", length)) return false;
    bool pointerPending = true;
    for (uint32_t i = 0;; ++i) {
        double count;
        if (!length->NumberValue(context).To(&count)) return false;
        if (!(i < count)) {
            bool next = true;
            return !pointerPending || routePointer(event, error, next);
        }
        Value current, dispatcher;
        // The array object is live; only the original length value is saved.
        // Entry lookup precedes the legacy try/catch recovery boundary.
        if (!get(owner, "_eventDispatcherList", current) || !current->IsObject() || !current.As<v8::Object>()->Get(context, i).ToLocal(&dispatcher)) return false;
        if (pointerPending) {
            // UI priority is 1. Script dispatchers above it retain their place
            // ahead of the native UI route. Equal priorities follow it.
            double priority = 0;
            if (dispatcher->IsObject() && !saved(dispatcher, "global")) {
                Value value;
                if (!get(dispatcher.As<v8::Object>(), "priority", value) || !value->NumberValue(context).To(&priority)) return false;
            }
            if (!(priority > 1)) {
                pointerPending = false;
                bool next = true;
                if (!routePointer(event, error, next)) return false;
                if (!next) return true;
            }
        }
        v8::TryCatch catcher(isolate);
        bool next = true;
        const auto dispatch = [&] {
            if (!dispatcher->IsObject()) return fail("Input dispatcher is not an object");
            const auto object = dispatcher.As<v8::Object>();
            Value method;
            if (!get(object, "dispatchEvent", method)) return false;
            if (saved(dispatcher, "global") && saved(method, "globalDispatch")) {
                Value receiver, emit, type;
                if (!get(object, "_inputEventTarget", receiver)) return false;
                if (!receiver->IsObject()) return fail("Input global target is not an object");
                if (!get(receiver.As<v8::Object>(), "emit", emit)) return false;
                se::Value value;
                if (event.native && !existing_pointer_event_view(*event.native, value))
                    type = key(event.native->type.c_str());
                else {
                    if (event.script) value = *event.script;
                    if (!value.isObject()) return fail("Input event is not an object");
                    if (!get(value.toObject()->_getJSObject(), "type", type)) return false;
                }
                if (matches(receiver, target) && saved(emit, "targetEmit") && legacyEmpty(type)) {
                    se::Value name;
                    se::internal::jsToSeValue(isolate, type, &name);
                    return emitGlobal(name.toString(), event);
                }
                se::Value eventValue;
                Value ignored, rawEvent;
                if (!event.view(eventValue)) return false;
                se::internal::seToJsValue(isolate, eventValue, &rawEvent);
                const bool ok = invokeValues(receiver.As<v8::Object>(), emit, {type, rawEvent}, ignored);
                return event.sync() && ok;
            }
            se::Value value;
            Value result;
            if (!event.view(value) || !invoke(object, method, {value}, result)) return false;
            next = result->BooleanValue(isolate);
            return event.sync();
        };
        const bool ok = dispatch();
        if (ok) {
            if (!next) return true;
            continue;
        }
        if (catcher.HasCaught()) {
            const auto value = catcher.Exception();
            catcher.Reset();
            capture(error, value);
        }
        if (!error.failed()) capture(error, v8::Exception::TypeError(key("Native input dispatch failed")));
        if (dispatcher->IsObject()) {
            const bool recovered = recover(dispatcher.As<v8::Object>(), error);
            if (!recovered && catcher.HasCaught()) {
                const auto value = catcher.Exception();
                catcher.Reset();
                capture(error, value);
            }
        }
        return false;
    }
}
bool dispatch(const InputPayload& event, bool fromScript) {
    se::AutoHandleScope handles;
    auto* isolate = v8::Isolate::GetCurrent();
    bool ok;
    {
        v8::Isolate::SuppressMicrotaskExecutionScope microtasks(isolate);
        NativeEventScope error;
        v8::TryCatch catcher(isolate);
        ok = route(event, error);
        if (catcher.HasCaught()) {
            const auto value = catcher.Exception();
            catcher.Reset();
            capture(error, value);
            ok = false;
        }
        if (error.forwardError()) ok = false;
    }
    if (!fromScript) isolate->PerformMicrotaskCheckpoint();
    return ok;
}
bool targetCommand(se::State& state) {
    const auto& args = state.args();
    if (args.empty() || !args[0].isNumber() || !target.isObject()) return false;
    const auto operation = args[0].toUint32();
    if (operation == 0) {
        if ((args.size() != 7 && args.size() != 8) || !args[1].isString() || !args[4].isObject()) return false;
        if (events().has(args[1].toString(), args[2].toUint64(), args[3].toUint64())) return true;
        const auto handle = ++nextHandle;
        auto* isolate = v8::Isolate::GetCurrent();
        const auto context = isolate->GetCurrentContext();
        const auto row = v8::Array::New(isolate, 3);
        const auto table = callbacks(true);
        if (table.IsEmpty()) return false;
        if (!row->CreateDataProperty(context, 0, args[4].toObject()->_getJSObject()).FromMaybe(false)) return false;
        if (!row->CreateDataProperty(context, 1, v8::Undefined(isolate)).FromMaybe(false)) return false;
        if (args[6].isObject() && args[6].toObject()->getPrivateData() && !row->CreateDataProperty(context, 1, args[6].toObject()->_getJSObject()).FromMaybe(false)) return false;
        if (args.size() == 8 && (!args[7].isObject() || !args[7].toObject()->isArray() || !row->CreateDataProperty(context, 2, args[7].toObject()->_getJSObject()).FromMaybe(false))) return false;
        if (!table->CreateDataProperty(context, key(std::to_string(handle).c_str()), row).FromMaybe(false)) return false;
        auto* listener = new InputListener(handle);
        listener->addRef();
        listener->callback = args[2].toUint64();
        listener->target = args[3].toUint64();
        listener->once = args[5].toBoolean();
        events().on(args[1].toString(), listener);
        listener->release();
    } else if (operation == 1 || operation == 2) {
        if (args.size() != 4 || !args[1].isString()) return false;
        if (operation == 1)
            events().off(args[1].toString(), args[2].toUint64(), args[3].toUint64());
        else
            state.rval().setBoolean(events().has(args[1].toString(), args[2].toUint64(), args[3].toUint64()));
    } else if (operation == 3)
        events().clear();
    else if (operation == 4) {
        if (args.size() != 2) return false;
        events().removeTarget(args[1].toUint64());
    } else if (operation == 5) {
        if (args.size() < 2 || !args[1].isString()) return false;
        se::ValueArray values(5);
        for (size_t i = 2; i < args.size() && i < 7; ++i) values[i - 2] = args[i];
        cc::RuntimeEventTarget::Event payload;
        payload.scriptArguments = &values;
        events().emit(args[1].toString(), payload);
    } else
        return false;
    return true;
}
SE_BIND_FUNC(targetCommand)
bool command(se::State& state) {
    if (state.args().size() != 1 || !input.isObject()) return false;
    dispatch_script_input_event(state.args()[0], true);
    return true;
}
SE_BIND_FUNC(command)
bool callResult(Value function, Value receiver, std::vector<Value> arguments, Value& result) {
    if (!function->IsFunction()) return fail("Input method is not callable");
    return function.As<v8::Function>()->Call(v8::Isolate::GetCurrent()->GetCurrentContext(), receiver, static_cast<int>(arguments.size()), arguments.data()).ToLocal(&result);
}
bool originalMethod(const char* name, Value& value) {
    Value original;
    return get(methods.toObject()->_getJSObject(), "original", original) && original->IsObject() && get(original.As<v8::Object>(), name, value);
}
bool ordinaryOriginal(const char* name) {
    Value function, builtin;
    return originalMethod(name, function) && function->IsObject() && get(methods.toObject()->_getJSObject(), "functionCall", builtin) && ordinaryMethod(function.As<v8::Object>(), "call", builtin);
}
bool originalCall(const char* name, Value receiver, std::vector<Value> arguments, Value& result) {
    Value function, method, builtin;
    if (!originalMethod(name, function) || !function->IsObject() || !get(methods.toObject()->_getJSObject(), "functionCall", builtin)) return false;
    if (ordinaryMethod(function.As<v8::Object>(), "call", builtin)) return callResult(function, receiver, std::move(arguments), result);
    if (!get(function.As<v8::Object>(), "call", method)) return false;
    arguments.insert(arguments.begin(), receiver);
    return callResult(method, function, std::move(arguments), result);
}
bool emptyLegacyTable() {
    if (!target.isObject()) return false;
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    Value descriptor, table, expected;
    if (!target.toObject()->_getJSObject()->GetOwnPropertyDescriptor(context, key("_callbackTable")).ToLocal(&descriptor) || !descriptor->IsObject() || !get(descriptor.As<v8::Object>(), "value", table) || !get(methods.toObject()->_getJSObject(), "legacyTable", expected) || !table->StrictEquals(expected) || !table->IsObject() || table->IsProxy() || !table.As<v8::Object>()->GetPrototype()->IsNull()) return false;
    v8::Local<v8::Array> names;
    return table.As<v8::Object>()->GetOwnPropertyNames(context, static_cast<v8::PropertyFilter>(v8::ONLY_ENUMERABLE | v8::SKIP_SYMBOLS)).ToLocal(&names) && names->Length() == 0;
}
bool validReceiver(Value receiver, bool& cc, bool& valid, bool checkFlags = true) {
    Value constructor, flags, mask;
    valid = true;
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    int32_t bits, excluded;
    if (!get(methods.toObject()->_getJSObject(), "ccObject", constructor) || !constructor->IsObject() || !instanceOf(receiver, constructor.As<v8::Object>(), cc)) return false;
    if (checkFlags && cc && receiver->IsObject() && !receiver->IsFunction()) {
        if (!get(receiver.As<v8::Object>(), "_objFlags", flags) || !flags->Int32Value(context).To(&bits) || !get(methods.toObject()->_getJSObject(), "validityMask", mask) || !mask->Int32Value(context).To(&excluded)) return false;
        valid = !(bits & excluded);
    }
    return true;
}
bool set(Object owner, const char* name, Value value) {
    const auto result = owner->Set(v8::Isolate::GetCurrent()->GetCurrentContext(), key(name), value);
    return result.IsJust() && (result.FromJust() || fail("Cannot assign Input property"));
}
bool runAPI(Operation operation, Value receiver, const std::vector<Value>& arguments, Value& result);
bool dynamicCall(Value receiver, const char* name, Operation expected, std::vector<Value> arguments, Value& result) {
    Value method;
    if (!receiver->IsObject()) return fail("Input receiver is not an object");
    if (!get(receiver.As<v8::Object>(), name, method)) return false;
    if (matches(method, apiFunctions[expected])) return runAPI(expected, receiver, arguments, result);
    return callResult(method, receiver, std::move(arguments), result);
}
bool rethrowScope(NativeEventScope& scope) {
    if (!scope.failed()) return true;
    Value error;
    if (!scope.frame()->_getJSObject()->Get(v8::Isolate::GetCurrent()->GetCurrentContext(), key("error")).ToLocal(&error)) return false;
    scope.restore();
    v8::Isolate::GetCurrent()->ThrowException(error);
    return false;
}
bool runAPI(Operation operation, Value receiver, const std::vector<Value>& arguments, Value& result) {
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    const auto argument = [&](size_t index) -> Value { return index < arguments.size() ? arguments[index] : Value(v8::Undefined(isolate)); };
    const auto type = argument(0), function = argument(1), owner = argument(2);
    Value ignored;
    result = v8::Undefined(isolate);
    if (operation >= INPUT_ON && operation <= INPUT_OFF) {
        if (!receiver->IsObject()) return fail("Input receiver is not an object");
        Value destination, ignored;
        if (!get(receiver.As<v8::Object>(), "_eventTarget", destination)) return false;
        const auto name = operation == INPUT_ON ? "on" : operation == INPUT_ONCE ? "once"
                                                                                 : "off";
        const auto targetOperation = operation == INPUT_ON ? ON : operation == INPUT_ONCE ? ONCE
                                                                                          : OFF;
        if (!dynamicCall(destination, name, targetOperation, {type, function, owner}, ignored)) return false;
        if (operation != INPUT_OFF) result = function;
        return true;
    }
    if (operation == INPUT_EMIT) {
        if (!matches(receiver, input)) return originalCall("inputEmit", receiver, {type}, ignored);
        if (!type->IsObject()) return fail("Input event is not an object");
        se::Value event;
        se::internal::jsToSeValue(isolate, type, &event);
        NativeEventScope scope;
        dispatch_script_input_event(event, true);
        return rethrowScope(scope);
    }
    if (operation == ONCE) return dynamicCall(receiver, "on", ON, {type, function, owner, v8::True(isolate)}, result);
    if (operation == TARGET_OFF) return dynamicCall(receiver, "removeAll", REMOVE_ALL, {type}, ignored);
    if (operation == OFF_CALLBACK) return receiver->IsObject() ? set(receiver.As<v8::Object>(), "_offCallback", type) : fail("Input target is not an object");
    const bool supported = type->IsString() || type->IsNumber();
    const char* name = operation == ON ? "on" : operation == OFF ? "off"
                                            : operation == HAS   ? "hasEventListener"
                                            : operation == EMIT  ? "emit"
                                            : operation == CLEAR ? "clear"
                                                                 : "removeAll";
    if (!matches(receiver, target) || ((operation == ON || operation == OFF || operation == HAS || operation == EMIT) && !supported)) {
        if (operation == ON) return originalCall(name, receiver, {type, function, owner, argument(3)}, result);
        if (operation == OFF || operation == HAS) return originalCall(name, receiver, {type, function, owner}, operation == HAS ? result : ignored);
        if (operation == CLEAR) return originalCall(name, receiver, {}, ignored);
        if (operation == REMOVE_ALL) return originalCall(name, receiver, {type}, ignored);
        auto values = arguments;
        if (values.empty()) values.push_back(type);
        return originalCall(name, receiver, std::move(values), ignored);
    }
    std::string event;
    v8::Local<v8::String> eventKey;
    if (supported) {
        v8::Local<v8::String> text;
        if (!type->ToString(context).ToLocal(&text)) return false;
        eventKey = text;
        v8::String::Utf8Value utf8(isolate, text);
        if (!*utf8) return false;
        event.assign(*utf8, utf8.length());
    }
    if (operation == ON) {
        result = function;
        if (!function->BooleanValue(isolate)) return true;
        Value has;
        if (!dynamicCall(receiver, "hasEventListener", HAS, {type, function, owner}, has)) return false;
        if (has->BooleanValue(isolate)) return true;
        // The preceding JSB implementation read a non-function callback's name
        // when constructing its adapter. Preserve observable getters/conversion.
        if (!function->IsFunction()) {
            const auto boxed = function->ToObject(context);
            Object object;
            Value label;
            v8::Local<v8::String> text;
            if (!boxed.ToLocal(&object) || !get(object, "name", label) || (label->BooleanValue(isolate) && !label->ToString(context).ToLocal(&text))) return false;
        }
        uint64_t callbackId, receiverId;
        bool cc, valid;
        if (!native_event_identity(function, callbackId) || !native_event_identity(owner, receiverId) || !validReceiver(owner, cc, valid, false)) return false;
        if (events().has(event, callbackId, receiverId)) return true;
        const auto handle = ++nextHandle;
        const auto row = v8::Array::New(isolate, 3), metadata = v8::Array::New(isolate, 4);
        const auto table = callbacks(true);
        if (table.IsEmpty()) return false;
        Value fields[]{function, owner, type, v8::Boolean::New(isolate, argument(3)->BooleanValue(isolate))};
        for (uint32_t i = 0; i < 4; ++i)
            if (!metadata->CreateDataProperty(context, i, fields[i]).FromMaybe(false)) return false;
        Value retained = v8::Undefined(isolate);
        if (cc && owner->IsObject()) {
            auto* object = se::internal::getPrivate(isolate, owner);
            if (object && object->getPrivateData()) retained = owner;
        }
        if (!row->CreateDataProperty(context, 0, apiFunctions[ON].toObject()->_getJSObject()).FromMaybe(false) || !row->CreateDataProperty(context, 1, retained).FromMaybe(false) || !row->CreateDataProperty(context, 2, metadata).FromMaybe(false) || !table->CreateDataProperty(context, key(std::to_string(handle).c_str()), row).FromMaybe(false)) return false;
        auto* listener = new InputListener(handle);
        listener->addRef();
        listener->callback = callbackId;
        listener->target = receiverId;
        listener->once = argument(3)->BooleanValue(isolate);
        events().on(event, listener);
        listener->release();
        return true;
    }
    if (operation == OFF || operation == HAS) {
        if (operation == HAS && function->BooleanValue(isolate)) {
            bool cc, valid;
            if (!validReceiver(owner, cc, valid)) return false;
            if (!valid) {
                result = v8::False(isolate);
                return true;
            }
        }
        uint64_t callbackId = 0, receiverId;
        if ((function->BooleanValue(isolate) && !native_event_identity(function, callbackId)) || !native_event_identity(owner, receiverId)) return false;
        if (operation == HAS) {
            if (events().has(event, callbackId, receiverId)) {
                result = v8::True(isolate);
                return true;
            }
            if (legacyEmpty(eventKey) && ordinaryOriginal(name)) {
                result = v8::False(isolate);
                return true;
            }
        } else {
            events().off(event, callbackId, receiverId);
            if (legacyEmpty(eventKey) && ordinaryOriginal(name)) return offHook();
        }
        return originalCall(name, receiver, {type, function, owner}, operation == HAS ? result : ignored);
    }
    if (operation == CLEAR) {
        events().clear();
        return (emptyLegacyTable() && ordinaryOriginal(name)) || originalCall(name, receiver, {}, ignored);
    }
    if (operation == REMOVE_ALL) {
        if (supported) return dynamicCall(receiver, "off", OFF, {type}, ignored);
        if (!type->BooleanValue(isolate)) return true;
        uint64_t identity;
        if (!native_event_identity(type, identity)) return false;
        events().removeTarget(identity);
        return (emptyLegacyTable() && ordinaryOriginal(name)) || originalCall(name, receiver, {type}, ignored);
    }
    if (operation == EMIT) {
        Arguments values;
        for (size_t i = 0; i < 5; ++i) values[i] = argument(i + 1);
        cc::RuntimeEventTarget::Event payload;
        payload.rawScriptArguments = &values;
        NativeEventScope scope;
        const bool ok = events().emit(event, payload);
        if (!rethrowScope(scope) || !ok) return false;
        scope.restore();
        if (legacyEmpty(eventKey) && ordinaryOriginal(name)) return true;
        auto legacyArguments = arguments;
        if (legacyArguments.empty()) legacyArguments.push_back(type);
        return originalCall(name, receiver, std::move(legacyArguments), ignored);
    }
    return false;
}
void apiCallback(const v8::FunctionCallbackInfo<v8::Value>& args) {
    std::vector<Value> arguments;
    arguments.reserve(args.Length());
    for (int i = 0; i < args.Length(); ++i) arguments.push_back(args[i]);
    Value result;
    if (runAPI(static_cast<Operation>(args.Data().As<v8::Integer>()->Value()), args.This(), arguments, result)) args.GetReturnValue().Set(result);
}
bool installAPI() {
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    const auto model = methods.toObject()->_getJSObject();
    const auto destination = target.toObject()->_getJSObject(), source = input.toObject()->_getJSObject();
    Value old;
    const auto prototype = source->GetPrototype();
    if (!prototype->IsObject()) return fail("Input prototype is not an object");
    if (!get(destination, "_callbackTable", old)) return false;
    const auto table = v8::Object::New(isolate);
    // Input's supported events use RuntimeEventTarget; this separate legacy
    // table intentionally remains a compatibility data property.
    if (!table->SetPrototype(context, v8::Null(isolate)).FromMaybe(false) || !destination->DefineOwnProperty(context, key("_callbackTable"), table, v8::None).FromMaybe(false) || !model->CreateDataProperty(context, key("legacyTable"), table).FromMaybe(false)) return false;
    const struct {
        const char* name;
        int length;
    } definitions[]{{"on", 4}, {"once", 3}, {"off", 3}, {"hasEventListener", 3}, {"emit", 1}, {"clear", 0}, {"removeAll", 1}, {"targetOff", 1}, {"_registerOffCallback", 1}, {"on", 3}, {"once", 3}, {"off", 3}, {"_emitEvent", 1}};
    for (unsigned i = 0; i < OPERATION_COUNT; ++i) {
        v8::Local<v8::Function> function;
        if (!v8::Function::New(context, apiCallback, v8::Integer::New(isolate, i), definitions[i].length, v8::ConstructorBehavior::kThrow).ToLocal(&function)) return false;
        function->SetName(key(definitions[i].name));
        se::Value value;
        se::internal::jsToSeValue(isolate, function, &value);
        apiFunctions[i].setObject(value.toObject(), true);
        // Public class methods stay on the prototype with their existing
        // descriptors; they must not become enumerable instance fields.
        const auto owner = i >= INPUT_ON && i <= INPUT_OFF ? prototype.As<v8::Object>() : i == INPUT_EMIT ? source
                                                                                                          : destination;
        if (!set(owner, definitions[i].name, function)) return false;
    }
    for (const auto& field : {std::make_pair("emit", INPUT_EMIT), std::make_pair("targetEmit", EMIT), std::make_pair("targetOff", OFF)}) {
        if (!model->CreateDataProperty(context, key(field.first), apiFunctions[field.second].toObject()->_getJSObject()).FromMaybe(false)) return false;
    }
    if (old->IsObject()) {
        Value reflect, keys;
        if (!get(model, "reflectOwnKeys", reflect) || !callResult(reflect, v8::Undefined(isolate), {old}, keys) || !keys->IsArray()) return false;
        for (uint32_t i = 0; i < keys.As<v8::Array>()->Length(); ++i) {
            Value type, list, infos;
            if (!keys.As<v8::Array>()->Get(context, i).ToLocal(&type) || !old.As<v8::Object>()->Get(context, type).ToLocal(&list) || !list->IsObject() || !get(list.As<v8::Object>(), "callbackInfos", infos) || !infos->IsArray()) return false;
            for (uint32_t j = 0; j < infos.As<v8::Array>()->Length(); ++j) {
                Value info, function, receiver, once, ignored;
                if (!infos.As<v8::Array>()->Get(context, j).ToLocal(&info)) return false;
                if (!info->BooleanValue(isolate)) continue;
                if (!info->IsObject() || !get(info.As<v8::Object>(), "callback", function) || !get(info.As<v8::Object>(), "target", receiver) || !get(info.As<v8::Object>(), "once", once) || !runAPI(ON, destination, {type, function, receiver, once}, ignored)) return false;
            }
            if (!old.As<v8::Object>()->Delete(context, type).FromMaybe(false)) return false;
        }
    }
    return true;
}
bool install(se::State& state) {
    if (state.args().size() != 4) return false;
    for (const auto& value : state.args())
        if (!value.isObject()) return false;
    input.setObject(state.args()[0].toObject(), true);
    target.setObject(state.args()[1].toObject(), true);
    methods.setObject(state.args()[2].toObject(), true);
    const auto prototype = target.toObject()->_getJSObject()->GetPrototype();
    if (!prototype->IsObject() || !configure_native_callback_target(methods.toObject(), prototype.As<v8::Object>())) return false;
    Value original;
    if (!get(methods.toObject()->_getJSObject(), "original", original)) return false;
    if (original->IsObject()) {
        if (!installAPI() || !bind_input_frame(input.toObject())) return false;
        se::HandleObject result(se::Object::createPlainObject());
        result->setProperty("nativeAPI", se::Value(true));
        state.rval().setObject(result.get());
    } else
        state.rval().setBoolean(true);
    return true;
}
SE_BIND_FUNC(install)
} // namespace
bool is_default_input_emit(const se::Value& method) {
    Value value;
    se::internal::seToJsValue(v8::Isolate::GetCurrent(), method, &value);
    return input.isObject() && saved(value, "emit");
}
bool dispatch_script_input_event(const se::Value& event, bool fromScript) { return input.isObject() && dispatch({&event, nullptr}, fromScript); }
bool dispatch_native_input_event(cc::PointerEvent& event, bool fromScript) {
    if (!input.isObject()) return false;
    se::AutoHandleScope handles;
    auto* isolate = v8::Isolate::GetCurrent();
    bool ok;
    {
        v8::Isolate::SuppressMicrotaskExecutionScope microtasks(isolate);
        NativeEventScope error;
        v8::TryCatch catcher(isolate);
        se::Value value;
        Value method, ignored;
        ok = get(input.toObject()->_getJSObject(), "_emitEvent", method);
        if (ok && saved(method, "emit"))
            ok = route({nullptr, &event}, error);
        else if (ok)
            ok = InputPayload{nullptr, &event}.view(value) && invoke(input.toObject()->_getJSObject(), method, {value}, ignored) && InputPayload{nullptr, &event}.sync();
        if (catcher.HasCaught()) {
            const auto failure = catcher.Exception();
            catcher.Reset();
            capture(error, failure);
            ok = false;
        }
        if (error.forwardError()) ok = false;
    }
    if (!fromScript) isolate->PerformMicrotaskCheckpoint();
    return ok;
}
bool register_input_dispatch(se::Object* directorClass) {
    if (!register_native_event_scope(directorClass)) return false;
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        events().clear();
        nextHandle = 0;
        for (auto& value : apiFunctions) value.setUndefined();
        for (auto* value : {&input, &target, &methods, &systemPrototype}) value->setUndefined();
    });
    return directorClass->defineFunction("_installInputDispatch", _SE(install)) && directorClass->defineFunction("_inputTarget", _SE(targetCommand)) && directorClass->defineFunction("_dispatchInput", _SE(command)) && directorClass->defineFunction("_inputForward", _SE(installForward));
}
#else
bool register_input_dispatch(se::Object*) { return true; }
bool is_default_input_emit(const se::Value&) { return false; }
bool dispatch_script_input_event(const se::Value&, bool) { return false; }
bool dispatch_native_input_event(cc::PointerEvent&, bool) { return false; }
#endif
