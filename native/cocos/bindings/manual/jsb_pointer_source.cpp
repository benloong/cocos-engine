/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/jsb_pointer_source.h"
#include "bindings/jswrapper/config.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <algorithm>
    #include <cmath>
    #include "application/ApplicationManager.h"
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativeCallbackStorage.h"
    #include "bindings/manual/NativeCallbackTarget.h"
    #include "bindings/manual/NativeEventScope.h"
    #include "bindings/manual/NativePointerConstructors.h"
    #include "bindings/manual/NativePointerMethods.h"
    #include "bindings/manual/NativePointerSourceMethods.h"
    #include "bindings/manual/NativeScreenAdapter.h"
    #include "bindings/manual/jsb_conversions.h"
    #include "bindings/manual/jsb_input_dispatch.h"
    #include "bindings/manual/jsb_input_frame.h"
    #include "bindings/manual/jsb_node_events.h"
    #include "bindings/manual/jsb_pointer_cache.h"
    #include "bindings/manual/jsb_touch_manager.h"
    #include "core/Director.h"
    #include "platform/BasePlatform.h"
    #include "platform/interfaces/modules/Device.h"
    #include "platform/interfaces/modules/ISystemWindow.h"
    #include "platform/interfaces/modules/ISystemWindowManager.h"

namespace {
using Object = v8::Local<v8::Object>;
using Value = v8::Local<v8::Value>;
using Input = cc::input::PointerInput;
se::Value model, touchDispatch, simulateDispatch, sourceEmit, touchesGetter;
bool legacyFields[4]{};
bool nativeSetup{false};
auto& input() { return cc::Director::getInstance()->getPointerInput(); }
auto key(const char* name) { return v8::String::NewFromUtf8(v8::Isolate::GetCurrent(), name).ToLocalChecked(); }
bool get(Object owner, v8::Local<v8::String> name, Value& value) {
    bool handled;
    return native_callback_storage_get(owner, name, value, handled) && (handled || owner->Get(v8::Isolate::GetCurrent()->GetCurrentContext(), name).ToLocal(&value));
}
bool get(Object owner, const char* name, Value& value) { return get(owner, key(name), value); }
bool arrayLength(v8::Local<v8::Array> array, uint32_t& length) {
    if (!has_private_native_callback_storage(array)) {
        length = array->Length();
        return true;
    }
    Value value;
    if (!get(array, "length", value) || !value->IsUint32()) return false;
    length = value.As<v8::Uint32>()->Value();
    return true;
}
bool arrayGet(v8::Local<v8::Array> array, uint32_t index, Value& value) { return get(array, key(std::to_string(index).c_str()), value); }
bool data(Object owner, v8::Local<v8::String> name, Value& value) {
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    bool handled;
    if (!native_callback_storage_get(owner, name, value, handled)) return false;
    if (handled) return true;
    Value descriptor, stored;
    for (Value current = owner; current->IsObject(); current = current.As<v8::Object>()->GetPrototype()) {
        current = native_pointer_constructor_target(current);
        if (current->IsProxy() || !current.As<v8::Object>()->GetOwnPropertyDescriptor(context, name).ToLocal(&descriptor)) return false;
        if (descriptor->IsUndefined()) continue;
        return descriptor->IsObject() && descriptor.As<v8::Object>()->GetOwnPropertyDescriptor(context, key("value")).ToLocal(&stored) && stored->IsObject() && get(descriptor.As<v8::Object>(), "value", value);
    }
    value = v8::Undefined(isolate);
    return true;
}
bool data(Object owner, const char* name, Value& value) { return data(owner, key(name), value); }
bool sameField(Object owner, const char* name, Value expected) {
    Value value;
    return data(owner, name, value) && value->StrictEquals(expected);
}
bool descriptor(Object owner, v8::Local<v8::String> name, Value& result) {
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    for (Value current = owner; current->IsObject(); current = current.As<v8::Object>()->GetPrototype()) {
        current = native_pointer_constructor_target(current);
        if (current->IsProxy() || !current.As<v8::Object>()->GetOwnPropertyDescriptor(context, name).ToLocal(&result)) return false;
        if (!result->IsUndefined()) return result->IsObject();
    }
    result = v8::Undefined(v8::Isolate::GetCurrent());
    return true;
}
bool checks(Value rows) {
    if (!rows->IsArray()) return false;
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    for (uint32_t i = 0; i < rows.As<v8::Array>()->Length(); ++i) {
        Value row, owner, name, expected, actual;
        if (!rows.As<v8::Object>()->Get(context, i).ToLocal(&row) || !row->IsArray() || !row.As<v8::Object>()->Get(context, 0).ToLocal(&owner) || !owner->IsObject() || !row.As<v8::Object>()->Get(context, 1).ToLocal(&name) || !name->IsString() || !row.As<v8::Object>()->Get(context, 2).ToLocal(&expected) || !descriptor(owner.As<v8::Object>(), name.As<v8::String>(), actual)) return false;
        if (expected->IsUndefined() && actual->IsUndefined()) continue;
        if (!expected->IsObject() || !actual->IsObject()) return false;
        for (const auto* field : {"value", "get", "set"}) {
            Value a, b, ownA, ownB;
            const auto property = key(field);
            if (!actual.As<v8::Object>()->GetOwnPropertyDescriptor(context, property).ToLocal(&ownA) || !expected.As<v8::Object>()->GetOwnPropertyDescriptor(context, property).ToLocal(&ownB)) return false;
            const bool hasA = ownA->IsObject(), hasB = ownB->IsObject();
            if (hasA != hasB || (hasA && (!get(actual.As<v8::Object>(), field, a) || !get(expected.As<v8::Object>(), field, b) || !a->StrictEquals(b)))) return false;
        }
    }
    return true;
}
bool prototypeChain(Value rows) {
    if (!rows->IsArray()) return false;
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    for (uint32_t i = 0; i < rows.As<v8::Array>()->Length(); ++i) {
        Value row, owner, expected;
        if (!rows.As<v8::Object>()->Get(context, i).ToLocal(&row) || !row->IsArray() || !row.As<v8::Object>()->Get(context, 0).ToLocal(&owner) || !owner->IsObject()) return false;
        owner = native_pointer_constructor_target(owner);
        if (owner->IsProxy() || !row.As<v8::Object>()->Get(context, 1).ToLocal(&expected) || !owner.As<v8::Object>()->GetPrototype()->StrictEquals(expected)) return false;
    }
    return true;
}
bool number(Object owner, const char* name, double& value, bool optional = false) {
    Value result;
    if (!data(owner, name, result)) return false;
    if (optional && result->IsUndefined()) {
        value = 0;
        return true;
    }
    if (!result->IsNumber()) return false;
    value = result.As<v8::Number>()->Value();
    return true;
}
bool windowId(Value value, uint32_t& result) {
    if (!value->IsNumber()) return false;
    const auto id = value.As<v8::Number>()->Value();
    if (!std::isfinite(id) || id < 0 || id > UINT32_MAX || std::floor(id) != id) return false;
    result = static_cast<uint32_t>(id);
    return true;
}
bool writableBoolean(Object owner, const char* name, bool& value) {
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    Value desc, result, writable;
    if (has_private_native_callback_storage(owner)) {
        if (!get(owner, name, result) || !result->IsBoolean()) return false;
        value = result->IsTrue();
        return true;
    }
    if (!owner->GetOwnPropertyDescriptor(context, key(name)).ToLocal(&desc) || !desc->IsObject() || !data(desc.As<v8::Object>(), "value", result) || !result->IsBoolean() || !data(desc.As<v8::Object>(), "writable", writable) || !writable->IsTrue()) return false;
    value = result->IsTrue();
    return true;
}
bool sourceList(Object source, Object settings, v8::Local<v8::String> type, Object& list, bool& forward, bool& root) {
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    Value target, expected, table, rows, baseline, row, infos;
    if (!get(settings, "source", expected) || !source->StrictEquals(expected) || !get(settings, "target", target) || !target->IsObject() || !sameField(source, "_ccprivate$_eventTarget", target) || !get(settings, "emit", expected) || !sameField(target.As<v8::Object>(), "emit", expected) || !get(settings, "table", table) || !table->IsObject() || !sameField(target.As<v8::Object>(), "_callbackTable", table) || !get(settings, "rows", rows) || !rows->IsObject() || !data(rows.As<v8::Object>(), type, baseline) || !baseline->IsArray() || !data(table.As<v8::Object>(), type, row)) return false;
    const auto count = baseline.As<v8::Array>()->Length();
    if (count > 1) return false;
    forward = count == 1;
    root = false;
    if (!row->IsObject()) return row->IsUndefined() && count == 0;
    uint32_t size;
    if (row->IsProxy() || !data(row.As<v8::Object>(), "callbackInfos", infos) || !infos->IsArray() || infos->IsProxy() || !arrayLength(infos.As<v8::Array>(), size) || size != count) return false;
    bool invoking;
    if (!writableBoolean(row.As<v8::Object>(), "isInvoking", invoking)) return false;
    root = !invoking;
    list = row.As<v8::Object>();
    for (uint32_t i = 0; i < count; ++i) {
        Value info, saved, actual, value;
        // Dense data entries only; no proxy/accessor is inspected speculatively.
        if (!data(infos.As<v8::Object>(), key(std::to_string(i).c_str()), info) || !info->IsObject() || info->IsProxy() || !baseline.As<v8::Object>()->Get(context, i).ToLocal(&saved) || !saved->IsArray()) return false;
        uint32_t index = 0;
        for (const auto* name : {"callback", "target", "once", "check"}) {
            if (!data(info.As<v8::Object>(), name, actual) || !saved.As<v8::Object>()->Get(context, index++).ToLocal(&value) || !actual->StrictEquals(value)) return false;
        }
        if (!data(info.As<v8::Object>(), "target", actual) || !actual->IsUndefined() || !data(info.As<v8::Object>(), "once", actual) || !actual->IsFalse()) return false;
    }
    return true;
}
bool invoke(Object receiver, Value method, const se::ValueArray& args = {}) {
    auto* isolate = v8::Isolate::GetCurrent();
    const auto current = isolate->GetCurrentContext();
    const auto values = v8::Array::New(isolate, static_cast<int>(args.size()));
    Value result;
    for (uint32_t i = 0; i < args.size(); ++i) {
        Value value;
        se::internal::seToJsValue(isolate, args[i], &value);
        if (!values->CreateDataProperty(current, i, value).FromMaybe(false)) return false;
    }
    return native_event_invoke(receiver, method, values, result);
}
bool writeFlag(Object owner, const char* name, bool value) {
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    bool handled;
    if (!native_callback_storage_set(owner, key(name), v8::Boolean::New(isolate, value), handled)) return false;
    if (handled) return true;
    Value descriptor, writable, enumerable, configurable;
    if (!owner->IsProxy() && !owner->GetOwnPropertyDescriptor(context, key(name)).ToLocal(&descriptor)) return false;
    if (!owner->IsProxy() && descriptor->IsObject() && get(descriptor.As<v8::Object>(), "writable", writable) && writable->IsTrue() && get(descriptor.As<v8::Object>(), "enumerable", enumerable) && get(descriptor.As<v8::Object>(), "configurable", configurable)) {
        const auto flags = static_cast<v8::PropertyAttribute>((enumerable->IsTrue() ? 0 : v8::DontEnum) | (configurable->IsTrue() ? 0 : v8::DontDelete));
        return owner->DefineOwnProperty(context, key(name), v8::Boolean::New(isolate, value), flags).FromMaybe(false);
    }
    const auto result = owner->Set(context, key(name), v8::Boolean::New(isolate, value));
    if (result.IsNothing()) return false;
    if (result.FromJust()) return true;
    isolate->ThrowException(v8::Exception::TypeError(key("Cannot write source event flag")));
    return false;
}
struct Context {
    Input::Environment environment;
    Object list;
    bool forward{false}, root{false}, started{false};
    Object target, settings;
    bool general{false}, touch{false};
    cc::PointerEvent* event{nullptr};
    Context* previous;
    explicit Context(Context*& current) : previous(current) { current = this; }
};
Context* active{nullptr};
struct Scope final : Context {
    Scope() : Context(active) {}
    ~Scope() { active = previous; }
};
bool readEnvironment(uint32_t, Input::Environment& result) {
    if (!active) return false;
    result = active->environment;
    return true;
}
bool deliver(cc::PointerEvent& event) {
    if (!active) return false;
    if (!active->started && !active->list.IsEmpty()) {
        if (!writeFlag(active->list, "isInvoking", true)) return false;
        active->started = true;
    }
    if (!active->forward) return true;
    if (event.device == cc::PointerEvent::Device::MOUSE) {
        Value owner, method, expected;
        const auto settings = model.toObject()->_getJSObject();
        if (!get(settings, "input", owner) || !owner->IsObject() || !get(owner.As<v8::Object>(), "_dispatchEventMouse", method) || !get(settings, "dispatchMouse", expected)) return false;
        if (!method->StrictEquals(expected)) {
            se::Value value;
            if (!existing_pointer_event_view(event, value) && !ensure_pointer_event_view(event, value)) return false;
            return invoke(owner.As<v8::Object>(), method, {value}) && read_pointer_event_view(event, value);
        }
    }
    return dispatch_native_input_event(event, true);
}
bool callRaw(Object owner, Value method, const std::vector<Value>& arguments, Value& result) {
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    const auto values = v8::Array::New(isolate, static_cast<int>(arguments.size()));
    for (uint32_t i = 0; i < arguments.size(); ++i)
        if (!values->CreateDataProperty(context, i, arguments[i]).FromMaybe(false)) return false;
    return native_event_invoke(owner, method, values, result);
}
bool dispatchRoleInput(Object event, Object receiver = Object()) {
    Value singleton, method, ignored;
    if (!get(model.toObject()->_getJSObject(), "input", singleton) || !singleton->IsObject()) return false;
    const auto owner = receiver.IsEmpty() ? singleton.As<v8::Object>() : receiver;
    if (!get(owner, "_emitEvent", method)) return false;
    if (!owner->StrictEquals(singleton) || !method->StrictEquals(sourceEmit.toObject()->_getJSObject())) return callRaw(owner, method, {event}, ignored);
    se::Value value;
    se::internal::jsToSeValue(v8::Isolate::GetCurrent(), event, &value);
    return dispatch_script_input_event(value, true);
}
bool dispatchRoleTouches(Object event, Object receiver = Object()) {
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    Value method, touches, length;
    if (!get(event, "getTouches", method)) return false;
    if (method->StrictEquals(touchesGetter.toObject()->_getJSObject())) {
        if (!get(event, "_touches", touches)) return false;
    } else if (!callRaw(event, method, {}, touches))
        return false;
    Object array;
    if (!touches->ToObject(context).ToLocal(&array) || !get(array, "length", length)) return false;
    for (uint32_t i = 0;; ++i) {
        double count;
        if (!length->NumberValue(context).To(&count)) return false;
        if (!(i < count)) return true;
        Value touch;
        if (!array->Get(context, i).ToLocal(&touch)) return false;
        const auto assigned = event->Set(context, key("touch"), touch);
        if (assigned.IsNothing()) return false;
        if (!assigned.FromJust()) {
            isolate->ThrowException(v8::Exception::TypeError(key("Cannot assign event touch")));
            return false;
        }
        // The chained JS assignment writes the immediate flag first.
        if (!writeFlag(event, "propagationImmediateStopped", false) || !writeFlag(event, "propagationStopped", false) || !dispatchRoleInput(event, receiver)) return false;
    }
}
bool forwardRoleTouch(Object event) {
    Value owner, method, ignored;
    if (!get(model.toObject()->_getJSObject(), "input", owner) || !owner->IsObject() || !get(owner.As<v8::Object>(), "_dispatchEventTouch", method)) return false;
    return method->StrictEquals(touchDispatch.toObject()->_getJSObject()) ? dispatchRoleTouches(event) : callRaw(owner.As<v8::Object>(), method, {event}, ignored);
}
bool forwardSimulatedBatch(cc::PointerEvent& event) {
    se::Value value;
    return ensure_pointer_event_view(event, value) && forwardRoleTouch(value.toObject()->_getJSObject());
}
bool sameCommonMethod(Object owner, const char* name, uint32_t index) {
    Value common, row, saved, expected;
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    return get(model.toObject()->_getJSObject(), "common", common) && common->IsArray() && common.As<v8::Array>()->Get(context, index).ToLocal(&row) && row->IsArray() && row.As<v8::Array>()->Get(context, 2).ToLocal(&saved) && saved->IsObject() && get(saved.As<v8::Object>(), "value", expected) && sameField(owner, name, expected);
}
bool simulateRole(Object event) {
    Value owner, method, ignored, type, window;
    if (!get(model.toObject()->_getJSObject(), "input", owner) || !owner->IsObject() || !get(owner.As<v8::Object>(), "_simulateEventTouch", method)) return false;
    cc::PointerEvent mouse;
    if (method->StrictEquals(simulateDispatch.toObject()->_getJSObject()) && active && sameCommonMethod(event, "getLocationX", 5) && sameCommonMethod(event, "getLocationY", 6) && data(event, "type", type) && type->IsString() && number(event, "_x", mouse.x) && number(event, "_y", mouse.y) && data(event, "windowId", window) && windowId(window, mouse.windowId) && prepare_native_touch_manager(&active->environment)) {
        v8::String::Utf8Value name(v8::Isolate::GetCurrent(), type);
        mouse.type = *name;
        if (mouse.type == "mouse-down" || mouse.type == "mouse-up" || mouse.type == "mouse-move")
            return input().simulateTouch(mouse, active->environment, forwardSimulatedBatch);
    }
    return callRaw(owner.As<v8::Object>(), method, {event}, ignored);
}
bool sourceCallback(Value callback, Value receiver, Value argument, bool& handled) {
    handled = false;
    // Match the engine callback and its original argument without replacing
    // the function held in the live list. Other listeners remain untouched.
    if (!active || !active->general || !active->event || receiver->BooleanValue(v8::Isolate::GetCurrent()) || !argument->IsObject()) return true;
    se::Value peer;
    if (!existing_pointer_event_view(*active->event, peer) || !argument->StrictEquals(peer.toObject()->_getJSObject())) return true;
    Value rows, baseline, row, expected;
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    if (!get(active->settings, "rows", rows) || !rows->IsObject() || !get(rows.As<v8::Object>(), active->event->sourceType.c_str(), baseline) || !baseline->IsArray() || baseline.As<v8::Array>()->Length() != 1 || !baseline.As<v8::Array>()->Get(context, 0).ToLocal(&row) || !row->IsArray() || !row.As<v8::Array>()->Get(context, 0).ToLocal(&expected)) return true;
    if (!callback->StrictEquals(expected)) return true;
    // An earlier listener may replace the native state accessors. Let the
    // actual callback observe those overrides at its original read/write sites.
    Value state;
    if (!active->touch && (!get(model.toObject()->_getJSObject(), "state", state) || !checks(state))) return true;
    handled = true;
    if (active->touch) return forwardRoleTouch(argument.As<v8::Object>());
    const auto& type = active->event->sourceType;
    bool simulate = false;
    if (type == "mouse-down" && active->environment.simulateMouseTouch) {
        auto state = input().mouseState();
        state.simulateMove = true;
        input().setMouseState(state);
        simulate = true;
    } else if (type == "mouse-up" && active->environment.simulateMouseTouch) {
        auto state = input().mouseState();
        state.simulateMove = false;
        input().setMouseState(state);
        simulate = true;
    } else if (type == "mouse-move")
        simulate = input().mouseState().simulateMove;
    if (simulate && !simulateRole(argument.As<v8::Object>())) return false;
    Value owner, method, expectedMouse, ignored;
    if (!get(model.toObject()->_getJSObject(), "input", owner) || !owner->IsObject() || !get(owner.As<v8::Object>(), "_dispatchEventMouse", method) || !get(model.toObject()->_getJSObject(), "dispatchMouse", expectedMouse)) return false;
    return method->StrictEquals(expectedMouse) ? dispatchRoleInput(argument.As<v8::Object>()) : callRaw(owner.As<v8::Object>(), method, {argument}, ignored);
}
bool deliverSource(cc::PointerEvent& event) {
    if (!active) return false;
    active->event = &event;
    se::Value peer;
    Value method;
    if (!ensure_pointer_event_view(event, peer) || !get(active->target, "emit", method)) return false;
    Value arguments[]{key(event.sourceType.c_str()), peer.toObject()->_getJSObject()};
    bool handled;
    return invoke_native_callback_target(active->target, method, 2, arguments, handled, sourceCallback) && handled;
}
bool generalSource(Object source, Object settings, Context& scope) {
    Value target, expected, table;
    if (!get(settings, "source", expected) || !source->StrictEquals(expected) || !get(settings, "target", target) || !target->IsObject() || !sameField(source, "_ccprivate$_eventTarget", target) || !get(settings, "emit", expected) || !expected->StrictEquals(native_callback_emit_method()) || !sameField(target.As<v8::Object>(), "emit", expected) || !get(settings, "table", table) || !table->IsObject() || !sameField(target.As<v8::Object>(), "_callbackTable", table)) return false;
    scope.general = true;
    scope.forward = true;
    scope.list = Object();
    scope.root = false;
    scope.target = target.As<v8::Object>();
    return true;
}
void dispatchInputMethod(const v8::FunctionCallbackInfo<v8::Value>& args) {
    if (args.Length() == 0 || !args[0]->IsObject()) {
        args.GetIsolate()->ThrowException(v8::Exception::TypeError(key("Input event must be an object")));
        return;
    }
    NativeEventScope scope;
    const bool ok = args.Data()->IsTrue() ? dispatchRoleTouches(args[0].As<v8::Object>(), args.This()) : dispatchRoleInput(args[0].As<v8::Object>(), args.This());
    if (scope.failed()) {
        Value error;
        if (!get(scope.frame()->_getJSObject(), "error", error)) return;
        scope.restore();
        args.GetIsolate()->ThrowException(error);
        return;
    }
    (void)ok; // An ordinary property/call failure keeps its pending VM exception.
}
bool installInputMethods(Object owner, Object settings) {
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    Value common;
    if (!get(settings, "common", common) || !common->IsArray()) return false;
    for (uint32_t i = 0; i < 2; ++i) {
        const auto* name = i == 0 ? "_dispatchEventMouse" : "_dispatchEventTouch";
        v8::Local<v8::Function> method;
        if (!v8::Function::New(context, dispatchInputMethod, v8::Boolean::New(v8::Isolate::GetCurrent(), i != 0), 1, v8::ConstructorBehavior::kThrow).ToLocal(&method)) return false;
        method->SetName(key(name));
        if (!owner->DefineOwnProperty(context, key(name), method, v8::DontEnum).FromMaybe(false)) return false;
        Value row, actual;
        if (!common.As<v8::Array>()->Get(context, i).ToLocal(&row) || !row->IsArray() || !owner->GetOwnPropertyDescriptor(context, key(name)).ToLocal(&actual) || !row.As<v8::Object>()->CreateDataProperty(context, 2, actual).FromMaybe(false)) return false;
        if (i == 0) {
            if (!settings->CreateDataProperty(context, key("dispatchMouse"), method).FromMaybe(false)) return false;
        } else {
            se::Value value;
            se::internal::jsToSeValue(v8::Isolate::GetCurrent(), method, &value);
            touchDispatch.setUndefined();
            touchDispatch.setObject(value.toObject(), true);
        }
    }
    return true;
}
bool finish(Context& state) {
    if (!state.started || !state.root) return true;
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    Value canceled, purge, expected, infos;
    if (!writeFlag(state.list, "isInvoking", false) || !get(state.list, "containCanceled", canceled)) return false;
    if (!canceled->BooleanValue(isolate)) return true;
    if (!get(state.list, "purgeCanceled", purge) || !get(model.toObject()->_getJSObject(), "purge", expected)) return false;
    if (has_private_native_callback_storage(state.list) && purge->StrictEquals(expected)) return purge_private_native_callback_list(state.list);
    if (!purge->StrictEquals(expected) || !data(state.list, "callbackInfos", infos) || !infos->IsArray() || infos->IsProxy()) return invoke(state.list, purge);
    const auto array = infos.As<v8::Array>();
    for (uint32_t i = array->Length(); i > 0; --i) {
        Value value;
        if (!array->Get(context, i - 1).ToLocal(&value)) return false;
        if (!value->BooleanValue(isolate)) {
            const auto length = array->Length();
            Value last;
            if (!array->Get(context, length - 1).ToLocal(&last) || !array->Set(context, i - 1, last).FromMaybe(false) || !array->Set(context, key("length"), v8::Integer::NewFromUnsigned(isolate, length - 1)).FromMaybe(false)) return false;
        }
    }
    return writeFlag(state.list, "containCanceled", false);
}
bool admission(const std::vector<Input::Contact>& contacts, bool release, const Input::Environment& env) {
    std::vector<double> ids;
    for (const auto& entry : input().touchEntries()) ids.push_back(entry.id);
    const double maximum = env.multiTouch ? env.maxTouches : 1;
    for (const auto& contact : contacts) {
        const auto found = std::find_if(ids.begin(), ids.end(), [&](double id) { return id == contact.id || (std::isnan(id) && std::isnan(contact.id)); });
        if (found == ids.end()) {
            // Capacity diagnostics and unusual admission retain the manager's
            // actual adapter before any contact in this packet is changed.
            if (!(ids.size() < maximum)) return false;
            if (!release) ids.push_back(contact.id);
        } else if (release)
            ids.erase(found);
    }
    return true;
}
bool environment(Object source, uint32_t id, Input::Environment& result) {
    const auto settings = model.toObject()->_getJSObject();
    Value manager, expected;
    if (!get(settings, "manager", manager) || !manager->IsObject() || !sameField(source, "_ccprivate$_windowManager", manager) || !get(settings, "getWindow", expected) || !sameField(manager.As<v8::Object>(), "getWindow", expected)) return false;
    auto* window = CC_GET_PLATFORM_INTERFACE(cc::ISystemWindowManager)->getWindow(id);
    if (!window) return false;
    if (se::NativePtrToObjectMap::isValid())
        if (auto* peer = se::NativePtrToObjectMap::findFirst(window)) {
            if (!get(settings, "getViewSize", expected) || !sameField(peer->_getJSObject(), "getViewSize", expected)) return false;
        }
    result.height = window->getViewSize().height;
    result.pixelRatio = cc::Device::getDevicePixelRatio();
    if (!result.pixelRatio) result.pixelRatio = 1;
    Value factor;
    if (!get(settings, "wheelX", factor) || !factor->IsNumber()) return false;
    result.wheelFactorX = factor.As<v8::Number>()->Value();
    if (!get(settings, "wheelY", factor) || !factor->IsNumber()) return false;
    result.wheelFactorY = factor.As<v8::Number>()->Value();
    if (!get(settings, "simulate", factor)) return false;
    result.simulateMouseTouch = factor->IsTrue();
    return true;
}
void fieldGet(const v8::FunctionCallbackInfo<v8::Value>& args) {
    const auto field = args.Data().As<v8::Int32>()->Value();
    if (legacyFields[field]) {
        Value values, value;
        if (get(model.toObject()->_getJSObject(), "legacy", values) && values->IsArray() && values.As<v8::Object>()->Get(args.GetIsolate()->GetCurrentContext(), field).ToLocal(&value)) args.GetReturnValue().Set(value);
        return;
    }
    const auto state = input().mouseState();
    switch (field) {
        case 0: args.GetReturnValue().Set(state.x); break;
        case 1: args.GetReturnValue().Set(state.y); break;
        case 2: args.GetReturnValue().Set(state.pressed); break;
        case 3: args.GetReturnValue().Set(state.simulateMove); break;
    }
}
void fieldSet(const v8::FunctionCallbackInfo<v8::Value>& args) {
    if (!args.Length()) return;
    auto state = input().mouseState();
    const int field = args.Data().As<v8::Int32>()->Value();
    const bool ordinary = field < 2 ? args[0]->IsNumber() : args[0]->IsBoolean();
    legacyFields[field] = !ordinary;
    Value values;
    if (!get(model.toObject()->_getJSObject(), "legacy", values) || !values->IsArray()) return;
    if (!values.As<v8::Object>()->CreateDataProperty(args.GetIsolate()->GetCurrentContext(), field,
                                                     ordinary ? v8::Local<v8::Value>(v8::Undefined(args.GetIsolate())) : args[0])
             .FromMaybe(false)) return;
    if (!ordinary) {
        return;
    }
    if (field < 2) {
        const auto value = args[0].As<v8::Number>()->Value();
        if (field == 0)
            state.x = value;
        else
            state.y = value;
    } else if (field == 2)
        state.pressed = args[0]->BooleanValue(args.GetIsolate());
    else
        state.simulateMove = args[0]->BooleanValue(args.GetIsolate());
    input().setMouseState(state);
}
bool put(Object owner, const char* name, Value value) { return owner->CreateDataProperty(v8::Isolate::GetCurrent()->GetCurrentContext(), key(name), value).FromMaybe(false); }
bool capture(v8::Local<v8::Array> rows, Object owner, const char* name) {
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    Value saved;
    if (!descriptor(owner, key(name), saved)) return false;
    const auto row = v8::Array::New(isolate, 3);
    return row->CreateDataProperty(context, 0, owner).FromMaybe(false) && row->CreateDataProperty(context, 1, key(name)).FromMaybe(false) && row->CreateDataProperty(context, 2, saved).FromMaybe(false) && rows->CreateDataProperty(context, rows->Length(), row).FromMaybe(false);
}
bool member(Object owner, const char* name, Object& result) {
    Value value;
    if (!get(owner, name, value) || !value->IsObject()) return false;
    result = value.As<v8::Object>();
    return true;
}
bool save(Object settings, const char* name, Object owner, const char* field) {
    Value value;
    return get(owner, field, value) && put(settings, name, value);
}
bool snapshot(Object source, const std::vector<const char*>& names, Object& result) {
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    Object target, table;
    result = v8::Object::New(isolate);
    const auto rows = v8::Object::New(isolate);
    if (!member(source, "_ccprivate$_eventTarget", target) || !member(target, "_callbackTable", table) || !put(result, "source", source) || !put(result, "target", target) || !put(result, "table", table) || !save(result, "emit", target, "emit") || !put(result, "rows", rows)) return false;
    for (const auto* name : names) {
        Value list, infos;
        const auto saved = v8::Array::New(isolate);
        if (!get(table, name, list)) return false;
        if (!list->IsNullOrUndefined()) {
            if (!list->IsObject() || !get(list.As<v8::Object>(), "callbackInfos", infos)) return false;
            if (infos->BooleanValue(isolate)) {
                if (!infos->IsArray() || infos->IsProxy()) return false;
                uint32_t count;
                if (!arrayLength(infos.As<v8::Array>(), count)) return false;
                if (!saved->Set(context, key("length"), v8::Integer::NewFromUnsigned(isolate, count)).FromMaybe(false)) return false;
                for (uint32_t i = 0; i < count; ++i) {
                    const auto exists = has_private_native_callback_storage(infos) ? v8::Just(true) : infos.As<v8::Array>()->Has(context, i);
                    Value info;
                    if (exists.IsNothing()) return false;
                    if (!exists.FromJust()) continue;
                    if (!arrayGet(infos.As<v8::Array>(), i, info)) return false;
                    if (info->BooleanValue(isolate)) {
                        if (!info->IsObject()) return false;
                        const auto row = v8::Array::New(isolate, 4);
                        uint32_t index = 0;
                        for (const auto* field : {"callback", "target", "once", "check"}) {
                            Value value;
                            if (!get(info.As<v8::Object>(), field, value) || !row->CreateDataProperty(context, index++, value).FromMaybe(false)) return false;
                        }
                        info = row;
                    }
                    if (!saved->CreateDataProperty(context, i, info).FromMaybe(false)) return false;
                }
            }
        }
        if (!put(rows, name, saved)) return false;
    }
    return true;
}
bool bootstrap(Object owner, Object metadata, se::Value& result, Object& mouse, Object& touch) {
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    Object mouseClass, touchClass, mouseProto, touchProto, screen, system, ns, device, point, manager;
    if (!member(metadata, "EventMouse", mouseClass) || !member(metadata, "EventTouch", touchClass) || !member(mouseClass, "prototype", mouseProto) || !member(touchClass, "prototype", touchProto) || !member(metadata, "screenAdapter", screen) || !member(metadata, "systemInfo", system) || !member(context->Global(), "jsb", ns) || !member(ns, "device", device) || !member(owner, "_mouseInput", mouse) || !member(owner, "_touchInput", touch) || !member(mouse, "_ccprivate$_preMousePos", point) || !member(mouse, "_ccprivate$_windowManager", manager)) return false;
    const auto settings = v8::Object::New(isolate);
    if (!put(settings, "screen", screen)) return false;
    Object mouseModel, touchModel;
    if (!snapshot(mouse, {"mouse-down", "mouse-move", "mouse-up", "mouse-wheel", "mouse-leave-window", "mouse-enter-window"}, mouseModel) || !snapshot(touch, {"touch-start", "touch-move", "touch-end", "touch-cancel"}, touchModel)) return false;
    const auto common = v8::Array::New(isolate), mouseChecks = v8::Array::New(isolate), touchChecks = v8::Array::New(isolate), chain = v8::Array::New(isolate);
    for (const auto* name : {"_dispatchEventMouse", "_dispatchEventTouch", "_simulateEventTouch", "_emitEvent"})
        if (!capture(common, owner, name)) return false;
    if (!capture(common, touchProto, "getTouches")) return false;
    for (const auto* name : {"getLocationX", "getLocationY"})
        if (!capture(common, mouseProto, name)) return false;
    if (!capture(common, screen, "devicePixelRatio") || !capture(common, device, "getDevicePixelRatio") || !capture(common, system, "os")) return false;
    for (const auto* name : {"setLocation", "setButton", "setScrollData"})
        if (!capture(common, mouseProto, name)) return false;
    if (!capture(common, mouseClass, "BUTTON_MISSING")) return false;
    for (const auto prototype : {mouseProto, touchProto}) {
        for (const auto* name : {"type", "bubbles", "target", "currentTarget", "eventPhase", "propagationStopped", "propagationImmediateStopped"})
            if (!capture(common, prototype, name)) return false;
        const auto names = prototype == mouseProto ? std::vector<const char*>{"movementX", "movementY", "windowId", "preventSwallow", "_eventType", "_button", "_x", "_y", "_prevX", "_prevY", "_scrollX", "_scrollY"}
                                                   : std::vector<const char*>{"touch", "simulate", "windowId", "preventSwallow", "_eventCode", "_touches", "_allTouches"};
        for (const auto* name : names)
            if (!capture(common, prototype, name)) return false;
    }
    for (const auto prototype : {mouseClass, touchClass, mouseProto, touchProto}) {
        const auto row = v8::Array::New(isolate, 2);
        const auto actual = native_pointer_constructor_target(prototype).As<v8::Object>();
        if (!row->CreateDataProperty(context, 0, prototype).FromMaybe(false) || !row->CreateDataProperty(context, 1, actual->GetPrototype()).FromMaybe(false) || !chain->CreateDataProperty(context, chain->Length(), row).FromMaybe(false)) return false;
    }
    if (!capture(mouseChecks, mouse, "_ccprivate$_getLocation") || !capture(mouseChecks, point, "set")) return false;
    for (const auto* name : {"_ccprivate$_dispatchEvent", "_ccprivate$_dispatchMouseWheel", "_ccprivate$_dispatchWindowEnter", "_ccprivate$_dispatchWindowLeave"})
        if (!capture(mouseChecks, mouse, name)) return false;
    for (const auto* name : {"_ccprivate$_getLocation", "_ccprivate$_dispatchEvent"})
        if (!capture(touchChecks, touch, name)) return false;
    Value getWindow, window, feature, os;
    Value id[]{v8::Integer::New(isolate, 1)};
    if (!get(manager, "getWindow", getWindow) || !getWindow->IsFunction() || !getWindow.As<v8::Function>()->Call(context, manager, 1, id).ToLocal(&window) || !get(metadata, "inputTouch", feature) || !get(system, "os", os)) return false;
    if (window->IsObject() && !capture(common, window.As<v8::Object>()->GetPrototype().As<v8::Object>(), "getViewSize")) return false;
    if (!put(settings, "input", owner) || !put(settings, "mouse", mouseModel) || !put(settings, "touch", touchModel) || !put(settings, "point", point) || !put(settings, "common", common) || !put(settings, "chain", chain) || !put(settings, "mouseChecks", mouseChecks) || !put(settings, "touchChecks", touchChecks) || !put(settings, "manager", manager) || !put(settings, "getWindow", getWindow) || !put(settings, "simulate", v8::Boolean::New(isolate, !feature->BooleanValue(isolate))) || !put(settings, "wheelX", v8::Integer::New(isolate, os->StrictEquals(key("OpenHarmony")) ? 1 : 120)) || !put(settings, "wheelY", v8::Integer::New(isolate, os->StrictEquals(key("OpenHarmony")) ? 5 : 120))) return false;
    if (window->IsObject()) {
        if (!save(settings, "getViewSize", window.As<v8::Object>(), "getViewSize")) return false;
    } else if (!put(settings, "getViewSize", v8::Undefined(isolate)))
        return false;
    if (!save(settings, "dispatchMouse", owner, "_dispatchEventMouse") || !save(settings, "touchMethod", touch, "_ccprivate$_dispatchEvent") || !save(settings, "pointSet", point, "set")) return false;
    const char* fields[]{"mouseMethod", "wheelMethod", "enterMethod", "leaveMethod"};
    uint32_t index = 0;
    for (const auto* name : {"_ccprivate$_dispatchEvent", "_ccprivate$_dispatchMouseWheel", "_ccprivate$_dispatchWindowEnter", "_ccprivate$_dispatchWindowLeave"})
        if (!save(settings, fields[index++], mouse, name)) return false;
    se::internal::jsToSeValue(isolate, settings, &result);
    return true;
}
bool bootstrapCaches(Object mouse, Object touch) {
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    Object ns, array, arrayPrototype, constructor, reflect;
    if (!member(context->Global(), "jsb", ns) || !member(context->Global(), "Array", array) || !member(array, "prototype", arrayPrototype) || !member(context->Global(), "Object", constructor) || !member(context->Global(), "Reflect", reflect)) return false;
    se::ValueArray models;
    for (const bool isTouch : {false, true}) {
        const auto source = isTouch ? touch : mouse;
        Object cache;
        const auto row = v8::Object::New(isolate), callbacks = v8::Object::New(isolate);
        const auto names = isTouch ? std::vector<const char*>{"onTouchStart", "onTouchMove", "onTouchEnd", "onTouchCancel"}
                                   : std::vector<const char*>{"onMouseDown", "onMouseMove", "onMouseUp", "onMouseWheel", "onWindowEnter", "onWindowLeave"};
        for (const auto* name : names)
            if (!save(callbacks, name, ns, name)) return false;
        if (!member(source, "_ccprivate$_cache", cache) || !put(row, "source", source) || !put(row, "cache", cache) || !put(row, "entryPrototype", v8::Object::New(isolate)) || !put(row, "privatePrototype", v8::True(isolate)) || !save(row, "arrayPush", arrayPrototype, "push") || !put(row, "callbacks", callbacks) || !put(row, "objectConstructor", constructor) || !save(row, "assign", constructor, "assign") || !put(row, "nativeCallbacks", v8::True(isolate)) || !save(row, "reflectGet", reflect, "get")) return false;
        se::Value value;
        se::internal::jsToSeValue(isolate, row, &value);
        models.push_back(value);
    }
    se::Value installed;
    if (!configure_native_pointer_caches(models, installed) || !installed.isObject()) return false;
    for (const auto pair : {std::make_pair("callbacks", ns), std::make_pair("mouse", mouse)}) {
        Object fields;
        if (!member(installed.toObject()->_getJSObject(), pair.first, fields)) return false;
        v8::Local<v8::Array> names;
        if (!fields->GetOwnPropertyNames(context).ToLocal(&names)) return false;
        for (uint32_t i = 0; i < names->Length(); ++i) {
            Value name, value;
            if (!names->Get(context, i).ToLocal(&name) || !fields->Get(context, name).ToLocal(&value)) return false;
            const auto written = pair.second->Set(context, name, value);
            if (written.IsNothing() || !written.FromJust()) return false;
        }
    }
    return true;
}
bool install(se::State& state) {
    if (state.args().size() == 2 && state.args()[0].isObject() && state.args()[1].isString() && state.args()[1].toString() == "callbacks-invoker") {
        Value constructor;
        if (!create_native_callback_invoker(state.args()[0].toObject()->_getJSObject(), constructor)) return false;
        se::internal::jsToSeValue(v8::Isolate::GetCurrent(), constructor, &state.rval());
        return true;
    }
    if (state.args().size() == 2 && state.args()[0].isObject() && state.args()[1].isString() && state.args()[1].toString() == "eventify") {
        const bool installed = configure_native_eventify(state.args()[0].toObject()->_getJSObject());
        state.rval().setBoolean(installed);
        return installed;
    }
    if (state.args().size() == 2 && state.args()[0].isObject() && state.args()[1].isString() && state.args()[1].toString() == "view") {
        const bool installed = install_native_view_methods(state.args()[0].toObject()->_getJSObject());
        state.rval().setBoolean(installed);
        return installed;
    }
    if (state.args().size() == 2 && state.args()[0].isObject() && state.args()[1].isString() && state.args()[1].toString() == "screen-facade") {
        const bool installed = install_native_screen_facade_methods(state.args()[0].toObject()->_getJSObject());
        state.rval().setBoolean(installed);
        return installed;
    }
    if (state.args().size() == 2 && state.args()[0].isObject() && state.args()[1].isString() && state.args()[1].toString() == "screen") {
        const bool installed = install_native_screen_adapter_methods(state.args()[0].toObject()->_getJSObject());
        state.rval().setBoolean(installed);
        return installed;
    }
    if (state.args().size() == 2 && state.args()[0].isObject() && state.args()[1].isBoolean()) {
        const bool installed = install_native_pointer_source_methods(state.args()[0].toObject()->_getJSObject(), state.args()[1].toBoolean());
        state.rval().setBoolean(installed);
        return installed;
    }
    if (state.args().size() != 3 || !state.args()[0].isObject() || !state.args()[1].isObject()) return false;
    if (nativeSetup) {
        state.rval().setBoolean(true);
        return true;
    }
    se::Value configuration;
    Object mouseSource, touchSource;
    if (!bootstrap(state.args()[0].toObject()->_getJSObject(), state.args()[1].toObject()->_getJSObject(), configuration, mouseSource, touchSource)) return false;
    if (!configure_native_pointer_view()) return false;
    model.setObject(configuration.toObject(), true);
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    const auto settings = model.toObject()->_getJSObject();
    Value owner, method, common, row, descriptor;
    if (!get(settings, "input", owner) || !owner->IsObject()) return false;
    for (const auto& entry : {std::make_pair("_dispatchEventTouch", &touchDispatch), std::make_pair("_simulateEventTouch", &simulateDispatch), std::make_pair("_emitEvent", &sourceEmit)}) {
        if (!get(owner.As<v8::Object>(), entry.first, method) || !method->IsObject()) return false;
        se::Value value;
        se::internal::jsToSeValue(isolate, method, &value);
        entry.second->setUndefined();
        entry.second->setObject(value.toObject(), true);
    }
    if (!get(settings, "common", common) || !common->IsArray() || !common.As<v8::Array>()->Get(context, 4).ToLocal(&row) || !row->IsArray() || !row.As<v8::Array>()->Get(context, 2).ToLocal(&descriptor) || !descriptor->IsObject() || !get(descriptor.As<v8::Object>(), "value", method) || !method->IsObject()) return false;
    {
        se::Value value;
        se::internal::jsToSeValue(isolate, method, &value);
        touchesGetter.setUndefined();
        touchesGetter.setObject(value.toObject(), true);
    }
    if (!installInputMethods(owner.As<v8::Object>(), settings)) return false;
    for (const auto* kind : {"mouse", "touch"}) {
        Value snapshot, target, table, rows;
        if (!get(settings, kind, snapshot) || !snapshot->IsObject() || !get(snapshot.As<v8::Object>(), "target", target) || !target->IsObject() || !install_native_callback_target(target.As<v8::Object>()) || !get(snapshot.As<v8::Object>(), "table", table) || !table->IsObject() || !get(snapshot.As<v8::Object>(), "rows", rows) || !rows->IsObject()) return false;
        Value emit;
        if (!get(target.As<v8::Object>(), "emit", emit) || !snapshot.As<v8::Object>()->CreateDataProperty(context, key("emit"), emit).FromMaybe(false)) return false;
        v8::Local<v8::Array> names;
        if (!rows.As<v8::Object>()->GetOwnPropertyNames(context).ToLocal(&names)) return false;
        for (uint32_t i = 0; i < names->Length(); ++i) {
            Value name, saved, list, infos;
            if (!names->Get(context, i).ToLocal(&name) || !rows.As<v8::Object>()->Get(context, name).ToLocal(&saved) || !saved->IsArray() || !get(table.As<v8::Object>(), name.As<v8::String>(), list)) return false;
            if (!list->IsObject()) continue;
            if (!get(list.As<v8::Object>(), "callbackInfos", infos) || !infos->IsArray()) return false;
            for (uint32_t j = 0; j < saved.As<v8::Array>()->Length(); ++j) {
                Value row, info, check;
                if (!saved.As<v8::Array>()->Get(context, j).ToLocal(&row)) return false;
                if (!row->IsArray()) continue;
                if (!arrayGet(infos.As<v8::Array>(), j, info) || !info->IsObject() || !get(info.As<v8::Object>(), "check", check) || !row.As<v8::Object>()->CreateDataProperty(context, 3, check).FromMaybe(false)) return false;
            }
        }
    }
    if (!settings->CreateDataProperty(context, key("purge"), native_callback_purge_method()).FromMaybe(false)) return false;
    Value point, mouse, source;
    if (!get(settings, "point", point) || !point->IsObject() || !get(settings, "input", owner) || !owner->IsObject() || !get(settings, "mouse", mouse) || !mouse->IsObject() || !get(mouse.As<v8::Object>(), "source", source) || !source->IsObject()) return false;
    Input::MouseState initial;
    Value value;
    if (!number(point.As<v8::Object>(), "x", initial.x) || !number(point.As<v8::Object>(), "y", initial.y) || !data(source.As<v8::Object>(), "_ccprivate$_isPressed", value) || !value->IsBoolean()) return false;
    initial.pressed = value->IsTrue();
    if (!data(owner.As<v8::Object>(), "_needSimulateTouchMoveEvent", value) || !value->IsBoolean()) return false;
    initial.simulateMove = value->IsTrue();
    input().setMouseState(initial);
    if (!settings->CreateDataProperty(context, key("legacy"), v8::Array::New(isolate, 4)).FromMaybe(false)) return false;
    const auto rows = v8::Array::New(isolate, 4);
    const Object objects[]{point.As<v8::Object>(), point.As<v8::Object>(), source.As<v8::Object>(), owner.As<v8::Object>()};
    const char* names[]{"x", "y", "_ccprivate$_isPressed", "_needSimulateTouchMoveEvent"};
    for (uint32_t i = 0; i < 4; ++i) {
        const auto data = v8::Integer::New(isolate, i);
        const auto getter = v8::Function::New(context, fieldGet, data).ToLocalChecked(), setter = v8::Function::New(context, fieldSet, data).ToLocalChecked();
        v8::PropertyDescriptor property(getter, setter);
        property.set_configurable(true);
        property.set_enumerable(true);
        if (!objects[i]->DefineProperty(context, key(names[i]), property).FromMaybe(false)) return false;
        Value saved;
        if (!objects[i]->GetOwnPropertyDescriptor(context, key(names[i])).ToLocal(&saved)) return false;
        const auto row = v8::Array::New(isolate, 3);
        row->CreateDataProperty(context, 0, objects[i]).Check();
        row->CreateDataProperty(context, 1, key(names[i])).Check();
        row->CreateDataProperty(context, 2, saved).Check();
        rows->CreateDataProperty(context, i, row).Check();
    }
    if (!settings->CreateDataProperty(context, key("state"), rows).FromMaybe(false)) return false;
    if (!bootstrapCaches(mouseSource, touchSource)) return false;
    se::Value mouseValue, touchValue;
    se::internal::jsToSeValue(isolate, mouseSource, &mouseValue);
    se::internal::jsToSeValue(isolate, touchSource, &touchValue);
    if (!bind_input_frame(state.args()[0].toObject(), mouseValue.toObject(), touchValue.toObject())) return false;
    Object ns, director;
    if (!member(context->Global(), "jsb", ns) || !member(ns, "Director", director) ||
        !director->Delete(context, key("_installPointerSources")).FromMaybe(false)) return false;
    nativeSetup = true;
    state.rval().setBoolean(true);
    return true;
}
SE_BIND_FUNC(install)
} // namespace
static bool dispatchSource(se::Object* owner, const se::Value& method, const se::Value& eventType,
                           const se::Value& payload, const se::Value& eventWindow, bool touch, bool& handled,
                           const Input::MousePacket* cachedMouse = nullptr, const Input::TouchPacket* cachedTouch = nullptr) {
    handled = false;
    if (!model.isObject() || !eventType.isString()) return true;
    for (const bool value : legacyFields)
        if (value) return true;
    se::AutoHandleScope handles;
    const auto settings = model.toObject()->_getJSObject();
    Value list, common, specific, expected, actual;
    const auto type = eventType.toString();
    const auto* methodName = touch ? "touchMethod" : type == "mouse-wheel"      ? "wheelMethod"
                                                 : type == "mouse-enter-window" ? "enterMethod"
                                                 : type == "mouse-leave-window" ? "leaveMethod"
                                                                                : "mouseMethod";
    se::internal::seToJsValue(v8::Isolate::GetCurrent(), method, &actual);
    // The cache reads the callee before its arguments. A payload/type getter
    // can restore a default property after a custom callee was already saved.
    if (!get(settings, methodName, expected) || !actual->StrictEquals(expected)) return true;
    Value screen;
    if (data(settings, "screen", screen) && screen->IsObject() && !default_native_screen_pixel_ratio(screen.As<v8::Object>())) return true;
    if (!get(settings, touch ? "touch" : "mouse", list) || !list->IsObject() || !get(settings, "common", common) || !checks(common) || !get(settings, "chain", common) || !prototypeChain(common) || !get(settings, touch ? "touchChecks" : "mouseChecks", specific) || !checks(specific) || !get(settings, "state", common) || !checks(common)) return true;
    Scope scope;
    scope.settings = list.As<v8::Object>();
    scope.touch = touch;
    if (!sourceList(owner->_getJSObject(), scope.settings, key(type.c_str()), scope.list, scope.forward, scope.root) && !generalSource(owner->_getJSObject(), scope.settings, scope)) return true;
    Value point;
    if (!touch && (!scope.forward || !get(settings, "point", point) || !sameField(owner->_getJSObject(), "_ccprivate$_preMousePos", point))) return true;
    Input::TouchPacket touches{Input::TouchType::START, {}, 0};
    Input::MousePacket mouse;
    if (touch) {
        if (type == "touch-start")
            touches.type = Input::TouchType::START;
        else if (type == "touch-move")
            touches.type = Input::TouchType::MOVE;
        else if (type == "touch-end")
            touches.type = Input::TouchType::END;
        else if (type == "touch-cancel")
            touches.type = Input::TouchType::CANCEL;
        else
            return true;
        if (cachedTouch)
            touches = *cachedTouch;
        else {
            Value window;
            se::internal::seToJsValue(v8::Isolate::GetCurrent(), eventWindow, &window);
            if (!windowId(window, touches.windowId) || !payload.isObject() || !payload.toObject()->isArray()) return true;
            const auto contacts = payload.toObject()->_getJSObject();
            if (contacts->IsProxy()) return true;
            for (uint32_t i = 0; i < contacts.As<v8::Array>()->Length(); ++i) {
                Value row, id;
                Input::Contact contact{};
                if (!data(contacts, key(std::to_string(i).c_str()), row) || !row->IsObject() || row->IsProxy() || !data(row.As<v8::Object>(), "identifier", id)) return true;
                if (id->IsNull()) continue;
                if (!id->IsNumber() || !number(row.As<v8::Object>(), "clientX", contact.x) || !number(row.As<v8::Object>(), "clientY", contact.y)) return true;
                contact.id = id.As<v8::Number>()->Value();
                touches.contacts.push_back(contact);
            }
        }
        if (!environment(owner->_getJSObject(), touches.windowId, scope.environment)) return true;
        if (!touches.contacts.empty() && (!prepare_native_touch_manager(&scope.environment) || !admission(touches.contacts, touches.type == Input::TouchType::END || touches.type == Input::TouchType::CANCEL, scope.environment))) return true;
    } else {
        if (type == "mouse-down")
            mouse.type = Input::MouseType::DOWN;
        else if (type == "mouse-move")
            mouse.type = Input::MouseType::MOVE;
        else if (type == "mouse-up")
            mouse.type = Input::MouseType::UP;
        else if (type == "mouse-wheel")
            mouse.type = Input::MouseType::WHEEL;
        else if (type == "mouse-leave-window")
            mouse.type = Input::MouseType::LEAVE;
        else if (type == "mouse-enter-window")
            mouse.type = Input::MouseType::ENTER;
        else
            return true;
        if (cachedMouse) mouse = *cachedMouse;
        if (mouse.type != Input::MouseType::LEAVE && mouse.type != Input::MouseType::ENTER) {
            if (!cachedMouse) {
                if (!payload.isObject() || payload.toObject()->_getJSObject()->IsProxy()) return true;
                const auto raw = payload.toObject()->_getJSObject();
                Value window;
                double button;
                if (!data(raw, "windowId", window) || !windowId(window, mouse.windowId) || !number(raw, "x", mouse.x) || !number(raw, "y", mouse.y) || !number(raw, "button", button) || !std::isfinite(button) || button < INT32_MIN || button > INT32_MAX || std::floor(button) != button || !number(raw, "xDelta", mouse.deltaX, true) || !number(raw, "yDelta", mouse.deltaY, true)) return true;
                mouse.button = static_cast<int>(button);
                if (mouse.type == Input::MouseType::WHEEL && (!number(raw, "wheelDeltaX", mouse.wheelX) || !number(raw, "wheelDeltaY", mouse.wheelY))) return true;
            }
            if (!environment(owner->_getJSObject(), mouse.windowId, scope.environment)) return true;
            const bool simulate = (mouse.type == Input::MouseType::DOWN || mouse.type == Input::MouseType::UP) ? scope.environment.simulateMouseTouch
                                                                                                               : mouse.type == Input::MouseType::MOVE && input().mouseState().simulateMove;
            if (simulate && (!prepare_native_touch_manager(&scope.environment) || !admission({{0, 0, 0}}, mouse.type == Input::MouseType::UP, scope.environment))) return true;
        }
    }
    handled = true;
    input().configure(readEnvironment, deliver, select_pointer_input_touch, scope.general ? deliverSource : nullptr);
    const bool ok = touch ? input().dispatchTouch(touches) : input().dispatchMouse(mouse);
    return ok && finish(scope);
}
bool dispatch_native_pointer_source(se::Object* owner, const se::Value& method, const se::Value& type,
                                    const se::Value& payload, const se::Value& window, bool touch, bool& handled) {
    return dispatchSource(owner, method, type, payload, window, touch, handled);
}
bool dispatch_native_pointer_cache_entry(se::Object* owner, bool touch, size_t index, bool& handled) {
    handled = false;
    if (!model.isObject()) return true;
    const auto* mouse = touch ? nullptr : input().mouseCache().at(index);
    const auto* contacts = touch ? input().touchCache().at(index) : nullptr;
    if (!mouse && !contacts) return true;
    const char* mouseNames[]{"mouse-down", "mouse-up", "mouse-move", "mouse-wheel", "mouse-leave-window", "mouse-enter-window"};
    const char* touchNames[]{"touch-start", "touch-move", "touch-end", "touch-cancel"};
    const auto* name = touch ? touchNames[static_cast<unsigned>(contacts->type)] : mouseNames[static_cast<unsigned>(mouse->type)];
    const auto* methodName = touch ? "touchMethod" : mouse->type == Input::MouseType::WHEEL ? "wheelMethod"
                                                 : mouse->type == Input::MouseType::LEAVE   ? "leaveMethod"
                                                 : mouse->type == Input::MouseType::ENTER   ? "enterMethod"
                                                                                            : "mouseMethod";
    Value function;
    se::Value method;
    if (!get(model.toObject()->_getJSObject(), methodName, function)) return true;
    se::internal::jsToSeValue(v8::Isolate::GetCurrent(), function, &method);
    return dispatchSource(owner, method, se::Value(name), se::Value(), se::Value(), touch, handled, mouse, contacts);
}
bool register_native_pointer_source(se::Object* directorClass) {
    if (!register_native_pointer_source_methods() || !register_native_screen_adapter_methods()) return false;
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        active = nullptr;
        model.setUndefined();
        nativeSetup = false;
        for (auto* value : {&touchDispatch, &simulateDispatch, &sourceEmit, &touchesGetter}) value->setUndefined();
        for (bool& field : legacyFields) field = false;
    });
    se::Value method;
    return directorClass->defineFunction("_installPointerSources", _SE(install)) && directorClass->getProperty("_installPointerSources", &method) && method.isObject() && method.toObject()->_getJSObject()->DefineOwnProperty(v8::Isolate::GetCurrent()->GetCurrentContext(), key("length"), v8::Integer::New(v8::Isolate::GetCurrent(), 9), static_cast<v8::PropertyAttribute>(v8::ReadOnly | v8::DontEnum)).FromMaybe(false);
}
#else
bool register_native_pointer_source(se::Object*) { return true; }
bool dispatch_native_pointer_source(se::Object*, const se::Value&, const se::Value&, const se::Value&, const se::Value&, bool, bool& handled) {
    handled = false;
    return true;
}
bool dispatch_native_pointer_cache_entry(se::Object*, bool, size_t, bool& handled) {
    handled = false;
    return true;
}
#endif
