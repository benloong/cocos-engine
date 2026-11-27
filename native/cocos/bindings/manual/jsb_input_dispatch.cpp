/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/jsb_input_dispatch.h"
#include "bindings/jswrapper/config.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
#include "bindings/jswrapper/SeApi.h"
#include "bindings/jswrapper/v8/Utils.h"
#include "bindings/manual/jsb_conversions.h"
#include "bindings/manual/jsb_input_frame.h"
#include "bindings/manual/jsb_node_events.h"
#include "bindings/manual/jsb_pointer_dispatcher.h"
#include "bindings/manual/NativeEventScope.h"
#include "core/Director.h"
#include "core/data/Object.h"

namespace {
using Object = v8::Local<v8::Object>;
using Value = v8::Local<v8::Value>;
se::Value input, target, methods, callback, pointer, pointerDispatch, pointerThrow;
uint64_t nextHandle{0};
auto& events() { return cc::Director::getInstance()->getInputEvents(); }
auto key(const char* text) { return v8::String::NewFromUtf8(v8::Isolate::GetCurrent(), text).ToLocalChecked(); }
bool get(Object object, const char* name, Value& value) { return object->Get(v8::Isolate::GetCurrent()->GetCurrentContext(), key(name)).ToLocal(&value); }
bool fail(const char* message) { v8::Isolate::GetCurrent()->ThrowException(v8::Exception::TypeError(key(message))); return false; }
bool matches(Value value, const se::Value& expected) { return expected.isObject() && value->StrictEquals(expected.toObject()->_getJSObject()); }
bool saved(Value value, const char* name) { Value expected; return methods.isObject() && get(methods.toObject()->_getJSObject(), name, expected) && value->StrictEquals(expected); }
Object callbacks(bool create) {
    if (!target.isObject()) return {};
    auto* isolate = v8::Isolate::GetCurrent(); const auto context = isolate->GetCurrentContext(); Value table;
    const auto property = v8::Private::ForApi(isolate, key("cc.input.callbacks"));
    if (!target.toObject()->_getJSObject()->GetPrivate(context, property).ToLocal(&table)) return {};
    if (table->IsObject()) return table.As<v8::Object>();
    if (!create) return {};
    const auto object = v8::Object::New(isolate);
    if (!object->SetPrototype(context, v8::Null(isolate)).FromMaybe(false) || !target.toObject()->_getJSObject()->SetPrivate(context, property, object).FromMaybe(false)) return {};
    return object;
}
struct InputPayload {
    const se::Value* script{nullptr}; cc::PointerEvent* native{nullptr};
    bool view(se::Value& value) const {
        if (script) { value = *script; return true; }
        return native && (existing_pointer_event_view(*native, value) || ensure_pointer_event_view(*native, value));
    }
    bool sync() const {
        if (!native) return true;
        se::Value value; return !existing_pointer_event_view(*native, value) || read_pointer_event_view(*native, value);
    }
};
class InputListener final : public cc::RuntimeEventTarget::Listener {
public:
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
        se::AutoHandleScope scope; Value row, value;
        if (!entry(row) || !row.As<v8::Object>()->Get(v8::Isolate::GetCurrent()->GetCurrentContext(), 1).ToLocal(&value)) return false;
        if (!value->IsObject()) return true;
        Value descriptor, hook;
        const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
        for (Value owner = ::target.toObject()->_getJSObject(); owner->IsObject(); owner = owner.As<v8::Object>()->GetPrototype()) {
            if (!owner.As<v8::Object>()->GetOwnPropertyDescriptor(context, key("_offCallback")).ToLocal(&descriptor)) return true;
            if (!descriptor->IsObject()) continue;
            if (!descriptor.As<v8::Object>()->HasOwnProperty(context, key("value")).FromMaybe(false)
                || !get(descriptor.As<v8::Object>(), "value", hook) || !hook->IsUndefined()) return true;
            break;
        }
        auto* object = se::internal::getPrivate(v8::Isolate::GetCurrent(), value);
        return object && object->getPrivateData() && cc::isObjectValid(static_cast<cc::CCObject*>(object->getPrivateData()), true);
    }
    bool invoke(const cc::RuntimeEventTarget::Event& payload) override {
        se::AutoHandleScope scope; Value row, function;
        if (!entry(row) || !row.As<v8::Object>()->Get(v8::Isolate::GetCurrent()->GetCurrentContext(), 0).ToLocal(&function) || !function->IsFunction()) return true;
        se::Value callable, result; se::internal::jsToSeValue(v8::Isolate::GetCurrent(), function, &callable);
        se::ValueArray args(5);
        if (payload.scriptArguments) args = *static_cast<const se::ValueArray*>(payload.scriptArguments);
        else if (payload.nodeEvent && payload.nodeEvent->pointer) {
            InputPayload value{nullptr, payload.nodeEvent->pointer}; if (!value.view(args[0])) return false;
        }
        const bool ok = callable.toObject()->call(args, nullptr, &result) && result.isBoolean() && result.toBoolean();
        return ok;
    }
};
bool invoke(Object receiver, Value function, const se::ValueArray& args, se::Value& result, bool failed = false) {
    se::Value owner, method, returned, ok;
    if (!receiver.IsEmpty()) se::internal::jsToSeValue(v8::Isolate::GetCurrent(), receiver, &owner);
    se::internal::jsToSeValue(v8::Isolate::GetCurrent(), function, &method);
    se::HandleObject values(se::Object::createArrayObject(args.size()));
    for (uint32_t i = 0; i < args.size(); ++i) values->setArrayElement(i, args[i]);
    return callback.isObject() && callback.toObject()->call({owner, method, se::Value(values), se::Value(failed)}, nullptr, &returned)
        && returned.isObject() && returned.toObject()->getArrayElement(0, &ok) && ok.isBoolean() && ok.toBoolean()
        && returned.toObject()->getArrayElement(1, &result);
}
bool emitGlobal(const std::string& type, const InputPayload& event) {
    se::ValueArray args(5); cc::RuntimeEventTarget::Event payload;
    if (event.script) { args[0] = *event.script; payload.scriptArguments = &args; }
    if (event.native) payload.nodeEvent = event.native;
    const bool ok = events().emit(type, payload); return event.sync() && ok;
}
bool recover(Object dispatcher, NativeEventScope& error) {
    if (!clear_input_frame_events()) return false;
    Value method;
    if (!get(dispatcher, "onThrowException", method)) return false;
    if (matches(dispatcher, pointer) && matches(method, pointerThrow)) { cc::Director::getInstance()->getPointerEvents().onThrowException(); return true; }
    if (saved(dispatcher, "global") && saved(method, "globalThrow")) return true;
    se::Value ignored; return invoke(dispatcher, method, {}, ignored);
}
bool legacyEmpty(Value type) {
    if (!type->IsString() || !target.isObject()) return false;
    auto* isolate = v8::Isolate::GetCurrent(); const auto context = isolate->GetCurrentContext(); Value descriptor, table, expected, row;
    if (!target.toObject()->_getJSObject()->GetOwnPropertyDescriptor(context, key("_callbackTable")).ToLocal(&descriptor) || !descriptor->IsObject()
        || !get(descriptor.As<v8::Object>(), "value", table) || !get(methods.toObject()->_getJSObject(), "legacyTable", expected)
        || !table->StrictEquals(expected) || !table->IsObject() || table->IsProxy()) return false;
    return table.As<v8::Object>()->GetOwnPropertyDescriptor(context, type.As<v8::String>()).ToLocal(&row) && row->IsUndefined();
}
bool route(const InputPayload& event, NativeEventScope& error) {
    const auto owner = input.toObject()->_getJSObject(); auto* isolate = v8::Isolate::GetCurrent(); const auto context = isolate->GetCurrentContext();
    Value list, length;
    if (!get(owner, "_eventDispatcherList", list) || !list->IsObject() || !get(list.As<v8::Object>(), "length", length)) return false;
    for (uint32_t i = 0;; ++i) {
        double count; if (!length->NumberValue(context).To(&count)) return false;
        if (!(i < count)) return true;
        Value current, dispatcher;
        // The array object is live; only the original length value is saved.
        // Entry lookup precedes the legacy try/catch recovery boundary.
        if (!get(owner, "_eventDispatcherList", current) || !current->IsObject() || !current.As<v8::Object>()->Get(context, i).ToLocal(&dispatcher)) return false;
        v8::TryCatch catcher(isolate); bool next = true;
        const auto dispatch = [&] {
            if (!dispatcher->IsObject()) return fail("Input dispatcher is not an object");
            const auto object = dispatcher.As<v8::Object>(); Value method;
            if (!get(object, "dispatchEvent", method)) return false;
            if (matches(dispatcher, pointer) && matches(method, pointerDispatch)) {
                se::Value value;
                if (event.script) return dispatch_script_pointer_event(*event.script, next);
                if (event.native && existing_pointer_event_view(*event.native, value)) {
                    const bool ok = dispatch_script_pointer_event(value, next); return event.sync() && ok;
                }
                return event.native && cc::Director::getInstance()->getPointerEvents().dispatch(*event.native, next);
            }
            if (saved(dispatcher, "global") && saved(method, "globalDispatch")) {
                Value receiver, emit, type;
                if (!get(object, "_inputEventTarget", receiver)) return false;
                if (!receiver->IsObject()) return fail("Input global target is not an object");
                if (!get(receiver.As<v8::Object>(), "emit", emit)) return false;
                se::Value value;
                if (event.native && !existing_pointer_event_view(*event.native, value)) type = key(event.native->type.c_str());
                else {
                    if (event.script) value = *event.script;
                    if (!value.isObject()) return fail("Input event is not an object");
                    if (!get(value.toObject()->_getJSObject(), "type", type)) return false;
                }
                if (matches(receiver, target) && saved(emit, "targetEmit") && legacyEmpty(type)) {
                    se::Value name; se::internal::jsToSeValue(isolate, type, &name); return emitGlobal(name.toString(), event);
                }
                se::Value eventValue, typeValue, ignored;
                if (!event.view(eventValue)) return false;
                se::internal::jsToSeValue(isolate, type, &typeValue);
                const bool ok = invoke(receiver.As<v8::Object>(), emit, {typeValue, eventValue}, ignored); return event.sync() && ok;
            }
            se::Value value, result;
            if (!event.view(value) || !invoke(object, method, {value}, result)) return false;
            Value returned; se::internal::seToJsValue(isolate, result, &returned); next = returned->BooleanValue(isolate);
            return event.sync();
        };
        const bool ok = dispatch();
        if (ok) { if (!next) return true; continue; }
        if (catcher.HasCaught()) { se::Value value; se::internal::jsToSeValue(isolate, catcher.Exception(), &value); catcher.Reset(); error.capture(value); }
        if (!error.failed()) { se::Value value; se::internal::jsToSeValue(isolate, v8::Exception::TypeError(key("Native input dispatch failed")), &value); error.capture(value); }
        if (dispatcher->IsObject()) {
            const bool recovered = recover(dispatcher.As<v8::Object>(), error);
            if (!recovered && catcher.HasCaught()) { se::Value value; se::internal::jsToSeValue(isolate, catcher.Exception(), &value); catcher.Reset(); error.capture(value); }
        }
        return false;
    }
}
bool dispatch(const InputPayload& event, bool fromScript) {
    se::AutoHandleScope handles; auto* isolate = v8::Isolate::GetCurrent(); bool ok;
    {
        v8::Isolate::SuppressMicrotaskExecutionScope microtasks(isolate);
        NativeEventScope error; v8::TryCatch catcher(isolate);
        ok = route(event, error);
        if (catcher.HasCaught()) { se::Value value; se::internal::jsToSeValue(isolate, catcher.Exception(), &value); catcher.Reset(); error.capture(value); ok = false; }
        se::Value value;
        if (error.error(value)) {
            error.restore(); Value failure; se::Value ignored; se::internal::seToJsValue(isolate, value, &failure);
            invoke({}, failure, {}, ignored, true); ok = false;
        }
    }
    if (!fromScript) isolate->PerformMicrotaskCheckpoint();
    return ok;
}
bool targetCommand(se::State& state) {
    const auto& args = state.args(); if (args.empty() || !args[0].isNumber() || !target.isObject()) return false;
    const auto operation = args[0].toUint32();
    if (operation == 0) {
        if (args.size() != 7 || !args[1].isString() || !args[4].isObject()) return false;
        if (events().has(args[1].toString(), args[2].toUint64(), args[3].toUint64())) return true;
        const auto handle = ++nextHandle; auto* isolate = v8::Isolate::GetCurrent(); const auto context = isolate->GetCurrentContext();
        const auto row = v8::Array::New(isolate, 2); const auto table = callbacks(true); if (table.IsEmpty()) return false;
        if (!row->CreateDataProperty(context, 0, args[4].toObject()->_getJSObject()).FromMaybe(false)) return false;
        if (!row->CreateDataProperty(context, 1, v8::Undefined(isolate)).FromMaybe(false)) return false;
        if (args[6].isObject() && args[6].toObject()->getPrivateData() && !row->CreateDataProperty(context, 1, args[6].toObject()->_getJSObject()).FromMaybe(false)) return false;
        if (!table->CreateDataProperty(context, key(std::to_string(handle).c_str()), row).FromMaybe(false)) return false;
        auto* listener = new InputListener(handle); listener->addRef(); listener->callback = args[2].toUint64(); listener->target = args[3].toUint64(); listener->once = args[5].toBoolean();
        events().on(args[1].toString(), listener); listener->release();
    } else if (operation == 1 || operation == 2) {
        if (args.size() != 4 || !args[1].isString()) return false;
        if (operation == 1) events().off(args[1].toString(), args[2].toUint64(), args[3].toUint64());
        else state.rval().setBoolean(events().has(args[1].toString(), args[2].toUint64(), args[3].toUint64()));
    } else if (operation == 3) events().clear();
    else if (operation == 4) { if (args.size() != 2) return false; events().removeTarget(args[1].toUint64()); }
    else if (operation == 5) {
        if (args.size() < 2 || !args[1].isString()) return false;
        se::ValueArray values(5); for (size_t i = 2; i < args.size() && i < 7; ++i) values[i - 2] = args[i];
        cc::RuntimeEventTarget::Event payload; payload.scriptArguments = &values;
        events().emit(args[1].toString(), payload);
    } else return false;
    return true;
}
SE_BIND_FUNC(targetCommand)
bool command(se::State& state) {
    if (state.args().size() != 1 || !input.isObject()) return false;
    dispatch_script_input_event(state.args()[0], true); return true;
}
SE_BIND_FUNC(command)
bool install(se::State& state) {
    if (state.args().size() != 4) return false;
    for (const auto& value : state.args()) if (!value.isObject()) return false;
    input.setObject(state.args()[0].toObject(), true); target.setObject(state.args()[1].toObject(), true);
    methods.setObject(state.args()[2].toObject(), true); callback.setObject(state.args()[3].toObject(), true); return true;
}
SE_BIND_FUNC(install)
bool installPointer(se::State& state) {
    if (state.args().size() != 3) return false;
    for (const auto& value : state.args()) if (!value.isObject()) return false;
    pointer.setObject(state.args()[0].toObject(), true); pointerDispatch.setObject(state.args()[1].toObject(), true); pointerThrow.setObject(state.args()[2].toObject(), true); return true;
}
SE_BIND_FUNC(installPointer)
} // namespace
bool is_default_input_emit(const se::Value& method) { Value value; se::internal::seToJsValue(v8::Isolate::GetCurrent(), method, &value); return input.isObject() && saved(value, "emit"); }
bool dispatch_script_input_event(const se::Value& event, bool fromScript) { return input.isObject() && dispatch({&event, nullptr}, fromScript); }
bool dispatch_native_input_event(cc::PointerEvent& event, bool fromScript) {
    if (!input.isObject()) return false;
    se::AutoHandleScope handles; auto* isolate = v8::Isolate::GetCurrent(); bool ok;
    {
        v8::Isolate::SuppressMicrotaskExecutionScope microtasks(isolate);
        NativeEventScope error; v8::TryCatch catcher(isolate); se::Value value, ignored; Value method;
        ok = get(input.toObject()->_getJSObject(), "_emitEvent", method);
        if (ok && saved(method, "emit")) ok = route({nullptr, &event}, error);
        else if (ok) ok = InputPayload{nullptr, &event}.view(value) && invoke(input.toObject()->_getJSObject(), method, {value}, ignored) && InputPayload{nullptr, &event}.sync();
        if (catcher.HasCaught()) { se::Value failure; se::internal::jsToSeValue(isolate, catcher.Exception(), &failure); catcher.Reset(); error.capture(failure); ok = false; }
        se::Value failure;
        if (error.error(failure)) { error.restore(); Value data; se::internal::seToJsValue(isolate, failure, &data); invoke({}, data, {}, ignored, true); ok = false; }
    }
    if (!fromScript) isolate->PerformMicrotaskCheckpoint();
    return ok;
}
bool register_input_dispatch(se::Object* directorClass) {
    if (!register_native_event_scope(directorClass)) return false;
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        events().clear(); nextHandle = 0;
        for (auto* value : {&input, &target, &methods, &callback, &pointer, &pointerDispatch, &pointerThrow}) value->setUndefined();
    });
    return directorClass->defineFunction("_installInputDispatch", _SE(install)) && directorClass->defineFunction("_installInputPointerRoute", _SE(installPointer))
        && directorClass->defineFunction("_inputTarget", _SE(targetCommand)) && directorClass->defineFunction("_dispatchInput", _SE(command));
}
#else
bool register_input_dispatch(se::Object*) { return true; }
bool is_default_input_emit(const se::Value&) { return false; }
bool dispatch_script_input_event(const se::Value&, bool) { return false; }
bool dispatch_native_input_event(cc::PointerEvent&, bool) { return false; }
#endif
