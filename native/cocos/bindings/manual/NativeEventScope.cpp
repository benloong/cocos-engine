/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeEventScope.h"
#include "bindings/jswrapper/config.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
#include "bindings/jswrapper/SeApi.h"
#include "bindings/jswrapper/v8/Utils.h"
#include <vector>
namespace {
using se::Value;
se::Value context;
se::Value primitiveIdentities;
uint64_t nextIdentity{0};
std::vector<se::Value> frames;
size_t depth{0};
auto key(const char* value) { return v8::String::NewFromUtf8(v8::Isolate::GetCurrent(), value).ToLocalChecked(); }
struct EventScopeProperties {
    Value get;
    Value apply;
    Value define;
    Value descriptor;
    Value setPrototype;
    Value bind;
    Value capture;

    bool initialize() {
        auto *global = se::ScriptEngine::getInstance()->getGlobalObject();
        Value reflect, object, function, functionProto, array, arrayProto, map;
        se::HandleObject seed(se::Object::createPlainObject());
        return seed && seed->defineOwnProperty("0", Value::Undefined) &&
               seed->defineOwnProperty("length", Value(1)) &&
               global->getProperty("Reflect", &reflect) && reflect.isObject() &&
               global->getProperty("Object", &object) && object.isObject() &&
               global->getProperty("Function", &function) && function.isObject() &&
               global->getProperty("Array", &array) && array.isObject() &&
               function.toObject()->getProperty("prototype", &functionProto) && functionProto.isObject() &&
               array.toObject()->getProperty("prototype", &arrayProto) && arrayProto.isObject() &&
               functionProto.toObject()->getProperty("bind", &bind) && bind.isObject() &&
               arrayProto.toObject()->getProperty("map", &map) && map.isObject() &&
               reflect.toObject()->getProperty("get", &get) && get.isObject() &&
               reflect.toObject()->getProperty("apply", &apply) && apply.isObject() &&
               reflect.toObject()->getProperty("defineProperty", &define) && define.isObject() &&
               reflect.toObject()->getProperty("setPrototypeOf", &setPrototype) && setPrototype.isObject() &&
               object.toObject()->getProperty("getOwnPropertyDescriptor", &descriptor) && descriptor.isObject() &&
               bind.toObject()->call({Value(seed)}, map.toObject(), &capture);
    }

    bool read(const Value &target, const char *name, Value &value) const {
        return get.toObject()->call({target, Value(name)}, nullptr, &value);
    }

    bool readSlot(const Value &target, const char *name, Value &slot) const {
        Value getter;
        return bind.toObject()->call({Value::Undefined, target, Value(name)}, get.toObject(), &getter) &&
               capture.toObject()->call({getter}, nullptr, &slot) && slot.isObject();
    }

    bool writeSlot(const Value &target, const char *name, const Value &slot) const {
        Value entry, written;
        return descriptor.toObject()->call({slot, Value("0")}, nullptr, &entry) &&
               setPrototype.toObject()->call({entry, Value::Null}, nullptr) &&
               define.toObject()->call({target, Value(name), entry}, nullptr, &written) &&
               written.isBoolean() && written.toBoolean();
    }
};
EventScopeProperties properties;

bool forward(const Value &error, const Value &caller) {
    if (caller.isObject()) return properties.writeSlot(caller, "error", error);
    Value reporter, method;
    if (!context.isObject() || !properties.read(context, "reporter", reporter) || !reporter.isObject()) {
        const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
        if (!properties.read(global, "cc", reporter) || !reporter.isObject()) return false;
    }
    if (!properties.read(reporter, "_throw", method)) return false;
    if (!method.isObject() || !method.toObject()->isFunction()) {
        v8::Isolate::GetCurrent()->ThrowException(v8::Exception::TypeError(key("Event error reporter is not callable")));
        return false;
    }
    return properties.apply.toObject()->call({method, reporter, error}, nullptr);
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
    Value caller, slot;
    const auto arguments = v8::Array::New(isolate, 1);
    if (!arguments->CreateDataProperty(isolate->GetCurrentContext(), 0, error).FromMaybe(false)) return;
    se::internal::jsToSeValue(isolate, arguments, &slot);
    if (!context.isObject() || !properties.read(context, "caller", caller) || !forward(slot, caller)) {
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
    Value error, caller;
    if (!envelope || !properties.readSlot(Value(envelope), "error", error)) return false;
    if (context.isObject() && !properties.read(context, "caller", caller)) return false;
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
    Value value;
    if (!properties.readSlot(Value(frame()), "error", value)) return false;
    restore();
    forward(value, _state->previous);
    return true;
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
    if (!properties.initialize()) return false;
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        frames.clear(); context.setUndefined(); primitiveIdentities.setUndefined(); nextIdentity = 0; depth = 0;
        properties = {};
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
