/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeEventScope.h"
#include "bindings/jswrapper/config.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
#include "bindings/jswrapper/SeApi.h"
#include "bindings/jswrapper/v8/Utils.h"
#include <utility>
namespace {
using se::Value;
se::Value primitiveIdentities;
uint64_t nextIdentity{0};
constexpr const char *EVENT_ERROR_FRAME = "nativeEventErrorFrame";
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

bool readEventReporter(Value &reporter) {
    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    return properties.read(global, "cc", reporter) && reporter.isObject();
}

bool readEventFrame(Value &host, Value &frame) {
    Value reporter;
    return readEventReporter(reporter) && properties.read(reporter, "internal", host) &&
           host.isObject() && properties.read(host, EVENT_ERROR_FRAME, frame);
}

bool forward(const Value &error, const Value &caller) {
    if (caller.isObject()) return properties.writeSlot(caller, "error", error);
    Value reporter, method;
    if (!readEventReporter(reporter) || !properties.read(reporter, "_throw", method)) return false;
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
bool capture_native_event_error(se::Object *envelope) {
    Value error, host, caller;
    if (!envelope || !properties.readSlot(Value(envelope), "error", error) || !readEventFrame(host, caller)) {
        return false;
    }
    return forward(error, caller);
}

struct NativeEventScope::State {
    se::Value host;
    se::Value previous;
    se::Value frame;
    bool restored{false};
};

bool has_native_event_caller() {
    se::AutoHandleScope handles;
    Value host, caller;
    return readEventFrame(host, caller) && caller.isObject();
}

NativeEventScope::NativeEventScope() {
    Value host, previous;
    if (!readEventFrame(host, previous)) {
        return;
    }
    if (previous.isObject()) {
        previous = Value(previous.toObject(), true);
    }
    se::HandleObject frame(se::Object::createPlainObject());
    if (frame && properties.setPrototype.toObject()->call({Value(frame), Value::Null}, nullptr) &&
        host.toObject()->defineOwnProperty(EVENT_ERROR_FRAME, Value(frame), true, false, true)) {
        _state = new State{Value(host.toObject(), true), std::move(previous), Value(frame.get(), true)};
    }
}

se::Object *NativeEventScope::frame() const {
    return _state ? _state->frame.toObject() : nullptr;
}

bool NativeEventScope::failed() const {
    Value descriptor;
    return _state && properties.descriptor.toObject()->call({_state->frame, Value("error")}, nullptr, &descriptor) &&
           descriptor.isObject();
}

bool NativeEventScope::forwardError() {
    if (!failed()) {
        return false;
    }
    Value value;
    if (!properties.readSlot(_state->frame, "error", value)) {
        return false;
    }
    restore();
    forward(value, _state->previous);
    return true;
}

void NativeEventScope::restore() {
    if (_state && !_state->restored) {
        _state->restored = _state->host.toObject()->defineOwnProperty(EVENT_ERROR_FRAME, _state->previous, true, false, true);
    }
}

NativeEventScope::~NativeEventScope() {
    restore();
    delete _state;
}

bool initialize_native_event_scope() {
    if (!properties.initialize()) {
        return false;
    }
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        primitiveIdentities.setUndefined();
        nextIdentity = 0;
        properties = {};
    });
    return true;
}
#else
NativeEventScope::NativeEventScope() = default;
NativeEventScope::~NativeEventScope() = default;
bool NativeEventScope::failed() const { return false; }
void NativeEventScope::restore() {}
bool initialize_native_event_scope() { return true; }
bool has_native_event_caller() { return false; }
bool capture_native_event_error(se::Object*) { return false; }
se::Object* NativeEventScope::frame() const { return nullptr; }
bool NativeEventScope::forwardError() { return false; }
#endif
