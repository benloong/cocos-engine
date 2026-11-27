/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeEventScope.h"
#include "bindings/jswrapper/config.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
#include "bindings/jswrapper/SeApi.h"
#include "bindings/jswrapper/v8/Utils.h"
#include <vector>
namespace {
se::Value context;
se::Value primitiveIdentities;
uint64_t nextIdentity{0};
std::vector<se::Value> frames;
size_t depth{0};
auto key(const char* value) { return v8::String::NewFromUtf8(v8::Isolate::GetCurrent(), value).ToLocalChecked(); }
bool forward(v8::Local<v8::Value> error, v8::Local<v8::Value> caller) {
    auto* isolate = v8::Isolate::GetCurrent(); const auto current = isolate->GetCurrentContext();
    if (caller->IsObject()) return caller.As<v8::Object>()->CreateDataProperty(current, key("error"), error).FromMaybe(false);
    v8::Local<v8::Value> reporter, method, ignored;
    if (!context.isObject() || !context.toObject()->_getJSObject()->Get(current, key("reporter")).ToLocal(&reporter) || !reporter->IsObject()) {
        if (!current->Global()->Get(current, key("cc")).ToLocal(&reporter) || !reporter->IsObject()) return false;
    }
    if (!reporter.As<v8::Object>()->Get(current, key("_throw")).ToLocal(&method)) return false;
    if (!method->IsFunction()) { isolate->ThrowException(v8::Exception::TypeError(key("Event error reporter is not callable"))); return false; }
    return method.As<v8::Function>()->Call(current, reporter, 1, &error).ToLocal(&ignored);
}
bool identityValue(v8::Local<v8::Value> value, v8::Local<v8::Value>& id) {
    auto* isolate = v8::Isolate::GetCurrent(); const auto current = isolate->GetCurrentContext();
    if (value->IsObject()) {
        // VM-private storage neither exposes an implementation object nor keeps
        // a global strong reference to a listener/receiver. It also works on
        // frozen objects and does not run Proxy traps or script accessors.
        const auto property = v8::Private::ForApi(isolate, key("cc.event.identity"));
        const auto object = value.As<v8::Object>();
        if (!object->GetPrivate(current, property).ToLocal(&id)) return false;
        if (id->IsUndefined()) {
            id = v8::Number::New(isolate, static_cast<double>(++nextIdentity));
            if (!object->SetPrivate(current, property, id).FromMaybe(false)) return false;
        }
    } else {
        if (!primitiveIdentities.isObject()) {
            se::Value map; se::internal::jsToSeValue(isolate, v8::Map::New(isolate), &map);
            primitiveIdentities.setObject(map.toObject(), true);
        }
        const auto map = primitiveIdentities.toObject()->_getJSObject().As<v8::Map>();
        if (!map->Get(current, value).ToLocal(&id)) return false;
        if (id->IsUndefined()) {
            id = v8::Number::New(isolate, static_cast<double>(++nextIdentity));
            if (map->Set(current, value, id).IsEmpty()) return false;
        }
    }
    return true;
}
void identity(const v8::FunctionCallbackInfo<v8::Value>& args) {
    v8::Local<v8::Value> id;
    if (identityValue(args.Length() ? args[0] : v8::Local<v8::Value>(v8::Undefined(args.GetIsolate())), id)) args.GetReturnValue().Set(id);
}
bool callCallback(v8::Local<v8::Value> callback) {
    auto* isolate = v8::Isolate::GetCurrent();
    if (!callback->IsFunction()) { isolate->ThrowException(v8::Exception::TypeError(key("Event callback is not callable"))); return false; }
    v8::Local<v8::Value> ignored;
    return callback.As<v8::Function>()->Call(isolate->GetCurrentContext(), v8::Undefined(isolate), 0, nullptr).ToLocal(&ignored);
}
void invokeScript(const v8::FunctionCallbackInfo<v8::Value>& args) {
    auto* isolate = args.GetIsolate(); v8::TryCatch catcher(isolate);
    if (callCallback(args.Length() ? args[0] : v8::Local<v8::Value>(v8::Undefined(isolate)))) {
        args.GetReturnValue().Set(true); return;
    }
    if (!catcher.HasCaught()) return;
    const auto error = catcher.Exception(); catcher.Reset();
    v8::Local<v8::Value> caller = v8::Undefined(isolate);
    if (!context.isObject() || !context.toObject()->_getJSObject()->Get(isolate->GetCurrentContext(), key("caller")).ToLocal(&caller)
        || !forward(error, caller)) {
        if (catcher.HasCaught()) catcher.ReThrow(); return;
    }
    args.GetReturnValue().Set(false);
}
void callNative(const v8::FunctionCallbackInfo<v8::Value>& args) {
    auto* isolate = args.GetIsolate(); NativeEventScope scope; v8::TryCatch catcher(isolate);
    if (!callCallback(args.Length() ? args[0] : v8::Local<v8::Value>(v8::Undefined(isolate)))) {
        if (catcher.HasCaught()) catcher.ReThrow(); return;
    }
    if (scope.failed()) {
        v8::Local<v8::Value> error;
        if (scope.frame()->_getJSObject()->Get(isolate->GetCurrentContext(), key("error")).ToLocal(&error)) {
            scope.restore(); isolate->ThrowException(error);
        }
        if (catcher.HasCaught()) catcher.ReThrow();
    }
}
bool install(se::State& state) {
    if (state.args().size() != 1 || !state.args()[0].isObject()) return false;
    context.setObject(state.args()[0].toObject(), true);
    auto* isolate = v8::Isolate::GetCurrent(); const auto current = isolate->GetCurrentContext();
    const auto bridge = v8::Object::New(isolate);
    const struct { const char* name; v8::FunctionCallback callback; } functions[]{
        {"eventIdentity", identity}, {"invokeScriptEvent", invokeScript}, {"callNativeEvent", callNative},
    };
    for (const auto& entry : functions) {
        v8::Local<v8::Function> function;
        if (!v8::Function::New(current, entry.callback, {}, 1, v8::ConstructorBehavior::kThrow).ToLocal(&function)) return false;
        function->SetName(key(entry.name));
        if (!bridge->CreateDataProperty(current, key(entry.name), function).FromMaybe(false)) return false;
    }
    if (!bridge->CreateDataProperty(current, key("nativeCalls"), v8::True(isolate)).FromMaybe(false)) return false;
    se::internal::jsToSeValue(isolate, bridge, &state.rval()); return true;
}
SE_BIND_FUNC(install)
}
bool native_event_identity(v8::Local<v8::Value> value, uint64_t& result) {
    v8::Local<v8::Value> id;
    if (!identityValue(value, id)) return false;
    result = static_cast<uint64_t>(id.As<v8::Number>()->Value()); return true;
}
bool native_event_invoke(v8::Local<v8::Value> receiver, v8::Local<v8::Value> method,
                         v8::Local<v8::Array> arguments, v8::Local<v8::Value>& result) {
    auto* isolate = v8::Isolate::GetCurrent(); const auto current = isolate->GetCurrentContext();
    v8::TryCatch catcher(isolate); v8::Local<v8::Value> reflect, apply;
    bool ok = current->Global()->Get(current, key("Reflect")).ToLocal(&reflect);
    if (ok) {
        v8::Local<v8::Object> object;
        ok = reflect->ToObject(current).ToLocal(&object) && object->Get(current, key("apply")).ToLocal(&apply);
        if (ok) {
            if (!apply->IsFunction()) { isolate->ThrowException(v8::Exception::TypeError(key("Reflect.apply is not callable"))); ok = false; }
            else {
                v8::Local<v8::Value> values[]{method, receiver, arguments};
                ok = apply.As<v8::Function>()->Call(current, reflect, 3, values).ToLocal(&result);
            }
        }
    }
    if (!ok && catcher.HasCaught()) {
        const auto error = catcher.Exception(); catcher.Reset();
        se::HandleObject envelope(se::Object::createPlainObject());
        envelope->_getJSObject()->CreateDataProperty(current, key("error"), error).Check();
        capture_native_event_error(envelope.get());
        if (catcher.HasCaught()) catcher.ReThrow();
    }
    return ok;
}
bool capture_native_event_error(se::Object* envelope) {
    auto* isolate = v8::Isolate::GetCurrent(); const auto current = isolate->GetCurrentContext();
    v8::Local<v8::Value> error, caller = v8::Undefined(isolate);
    if (!envelope || !envelope->_getJSObject()->Get(current, key("error")).ToLocal(&error)) return false;
    if (context.isObject() && !context.toObject()->_getJSObject()->Get(current, key("caller")).ToLocal(&caller)) return false;
    return forward(error, caller);
}
struct NativeEventScope::State { size_t index; se::Value previous; bool restored{false}; };
bool has_native_event_caller() {
    se::AutoHandleScope handles;
    if (!context.isObject()) return false;
    v8::Local<v8::Value> caller;
    return context.toObject()->_getJSObject()->Get(v8::Isolate::GetCurrent()->GetCurrentContext(), key("caller")).ToLocal(&caller) && caller->IsObject();
}
NativeEventScope::NativeEventScope() {
    if (!context.isObject()) return;
    _state = new State{depth++};
    if (_state->index == frames.size()) {
        se::HandleObject frame(se::Object::createPlainObject());
        frame->_getJSObject()->SetPrototype(v8::Isolate::GetCurrent()->GetCurrentContext(), v8::Null(v8::Isolate::GetCurrent())).Check();
        frames.emplace_back(frame.get(), true);
    }
    auto* isolate = v8::Isolate::GetCurrent(); const auto current = isolate->GetCurrentContext(); v8::Local<v8::Value> previous;
    if (context.toObject()->_getJSObject()->Get(current, key("caller")).ToLocal(&previous)) {
        se::internal::jsToSeValue(isolate, previous, &_state->previous);
        if (_state->previous.isObject()) _state->previous = se::Value(_state->previous.toObject(), true);
    }
    frames[_state->index].toObject()->_getJSObject()->Delete(current, key("error")).FromMaybe(false);
    context.toObject()->_getJSObject()->CreateDataProperty(current, key("caller"), frames[_state->index].toObject()->_getJSObject()).Check();
}
se::Object* NativeEventScope::frame() const { return _state ? frames[_state->index].toObject() : nullptr; }
bool NativeEventScope::failed() const {
    v8::Local<v8::Value> descriptor;
    return _state && frame()->_getJSObject()->GetOwnPropertyDescriptor(v8::Isolate::GetCurrent()->GetCurrentContext(), key("error")).ToLocal(&descriptor) && descriptor->IsObject();
}
bool NativeEventScope::forwardError() {
    if (!failed()) return false;
    auto* isolate = v8::Isolate::GetCurrent(); v8::Local<v8::Value> value, previous;
    if (!frame()->_getJSObject()->Get(isolate->GetCurrentContext(), key("error")).ToLocal(&value)) return false;
    restore(); se::internal::seToJsValue(isolate, _state->previous, &previous);
    forward(value, previous); return true;
}
void NativeEventScope::restore() {
    if (!_state || _state->restored) return;
    auto* isolate = v8::Isolate::GetCurrent(); v8::Local<v8::Value> previous;
    se::internal::seToJsValue(isolate, _state->previous, &previous);
    context.toObject()->_getJSObject()->CreateDataProperty(isolate->GetCurrentContext(), key("caller"), previous).Check();
    _state->restored = true;
}
NativeEventScope::~NativeEventScope() {
    if (!_state) return;
    restore();
    frames[_state->index].toObject()->_getJSObject()->Delete(v8::Isolate::GetCurrent()->GetCurrentContext(), key("error")).FromMaybe(false);
    --depth; delete _state;
}
bool register_native_event_scope(se::Object* directorClass) {
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        frames.clear(); context.setUndefined(); primitiveIdentities.setUndefined(); nextIdentity = 0; depth = 0;
    });
    return directorClass->defineFunction("_installNativeEventContext", _SE(install));
}
#else
NativeEventScope::NativeEventScope() = default;
NativeEventScope::~NativeEventScope() = default;
bool NativeEventScope::failed() const { return false; }
void NativeEventScope::restore() {}
bool register_native_event_scope(se::Object*) { return true; }
bool has_native_event_caller() { return false; }
bool capture_native_event_error(se::Object*) { return false; }
se::Object* NativeEventScope::frame() const { return nullptr; }
bool NativeEventScope::forwardError() { return false; }
#endif
