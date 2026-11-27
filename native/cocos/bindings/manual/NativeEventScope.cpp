/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeEventScope.h"
#include "bindings/jswrapper/config.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
#include "bindings/jswrapper/SeApi.h"
#include "bindings/jswrapper/v8/Utils.h"
#include <vector>
namespace {
se::Value context;
std::vector<se::Value> frames;
size_t depth{0};
auto key(const char* value) { return v8::String::NewFromUtf8(v8::Isolate::GetCurrent(), value).ToLocalChecked(); }
bool install(se::State& state) {
    if (state.args().size() != 1 || !state.args()[0].isObject()) return false;
    context.setObject(state.args()[0].toObject(), true); return true;
}
SE_BIND_FUNC(install)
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
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] { frames.clear(); context.setUndefined(); depth = 0; });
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
