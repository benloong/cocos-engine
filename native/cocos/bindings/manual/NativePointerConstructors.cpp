/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativePointerConstructors.h"
#include "bindings/jswrapper/config.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <array>
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativePointerMethods.h"
    #include "bindings/manual/jsb_node_events.h"
namespace {
using Value = v8::Local<v8::Value>;
using Object = v8::Local<v8::Object>;
std::array<se::Value, 3> constructors;
se::Value constructBuiltin;
auto* isolate() { return v8::Isolate::GetCurrent(); }
auto context() { return isolate()->GetCurrentContext(); }
auto key(const char* name) { return v8::String::NewFromUtf8(isolate(), name).ToLocalChecked(); }
Value js(const se::Value& value) { return value.toObject()->_getJSObject(); }
bool get(Object object, const char* name, Value& result) { return object->Get(context(), key(name)).ToLocal(&result); }
bool set(Object object, const char* name, Value value) {
    const auto result = object->Set(context(), key(name), value);
    if (result.IsNothing()) return false;
    if (result.FromJust()) return true;
    isolate()->ThrowException(v8::Exception::TypeError(key("Cannot initialize event field")));
    return false;
}
void root(Value value, se::Value& result) {
    se::Value converted;
    se::internal::jsToSeValue(isolate(), value, &converted);
    result.setObject(converted.toObject(), true);
}
bool base(Object object, Value type, Value bubbles) {
    return set(object, "target", v8::Null(isolate())) && set(object, "currentTarget", v8::Null(isolate())) && set(object, "eventPhase", v8::Integer::New(isolate(), 0)) && set(object, "propagationStopped", v8::False(isolate())) && set(object, "propagationImmediateStopped", v8::False(isolate())) && set(object, "type", type) && set(object, "bubbles", v8::Boolean::New(isolate(), bubbles->BooleanValue(isolate())));
}
void construct(const v8::FunctionCallbackInfo<v8::Value>& args) {
    const int encoded = args.Data().As<v8::Integer>()->Value();
    const bool derived = encoded >= 3;
    if (!derived && !args.IsConstructCall()) {
        isolate()->ThrowException(v8::Exception::TypeError(key("Event constructors require new")));
        return;
    }
    const int kind = derived ? encoded - 3 : encoded;
    std::array<Value, 4> supplied;
    for (int i = 0; i < 4; ++i) {
        if (derived) {
            if (!args[1].As<v8::Array>()->Get(context(), i).ToLocal(&supplied[i])) return;
        } else
            supplied[i] = i < args.Length() ? args[i] : v8::Local<v8::Value>(v8::Undefined(isolate()));
    }
    const auto arg = [&](int index) -> Value { return supplied[index]; };
    const auto type = arg(kind == 2 ? 2 : 0), bubbles = arg(1);
    Object object = args.This();
    if (kind != 0) {
        const auto constructor = js(constructors[kind]);
        const auto target = constructor->IsProxy() ? constructor.As<v8::Proxy>()->GetTarget() : constructor;
        const auto parent = target.As<v8::Object>()->GetPrototype();
        const auto values = v8::Array::New(isolate(), 2);
        Value returned;
        if (!values->CreateDataProperty(context(), 0, type).FromMaybe(false) || !values->CreateDataProperty(context(), 1, bubbles).FromMaybe(false)) return;
        Value parameters[]{parent, values, derived ? args[2] : args.NewTarget()};
        if (!js(constructBuiltin).As<v8::Function>()->Call(context(), v8::Undefined(isolate()), 3, parameters).ToLocal(&returned)) return;
        object = returned.As<v8::Object>();
    } else if (!base(object, type, bubbles))
        return;
    if (kind == 1) {
        Value missing, value;
        if (!set(object, "movementX", v8::Integer::New(isolate(), 0)) || !set(object, "movementY", v8::Integer::New(isolate(), 0)) || !set(object, "windowId", v8::Integer::New(isolate(), 0)) || !set(object, "preventSwallow", v8::False(isolate())) || !get(js(constructors[1]).As<v8::Object>(), "BUTTON_MISSING", missing) || !set(object, "_button", missing)) return;
        for (const auto* name : {"_x", "_y", "_prevX", "_prevY", "_scrollX", "_scrollY"})
            if (!set(object, name, v8::Integer::New(isolate(), 0))) return;
        if (!set(object, "_eventType", type)) return;
        if (arg(2)->BooleanValue(isolate())) {
            v8::Local<v8::Object> previous;
            if (!arg(2)->ToObject(context()).ToLocal(&previous) || !get(previous, "x", value) || !set(object, "_prevX", value) || !get(previous, "y", value) || !set(object, "_prevY", value)) return;
        }
        if (arg(3)->IsNullOrUndefined()) {
            if (!get(object, "windowId", value)) return;
        } else
            value = arg(3);
        if (!set(object, "windowId", value)) return;
    } else if (kind == 2) {
        Value changed = arg(0), all = arg(3);
        if (!changed->BooleanValue(isolate())) changed = v8::Array::New(isolate());
        if (all->IsUndefined()) all = v8::Array::New(isolate());
        if (!set(object, "touch", v8::Null(isolate())) || !set(object, "simulate", v8::False(isolate())) || !set(object, "windowId", v8::Integer::New(isolate(), 0)) || !set(object, "preventSwallow", v8::False(isolate())) || !set(object, "_eventCode", type) || !set(object, "_touches", changed) || !set(object, "_allTouches", all)) return;
    }
    args.GetReturnValue().Set(object);
}
} // namespace
v8::Local<v8::Value> native_pointer_constructor_target(v8::Local<v8::Value> value) {
    if (value->IsProxy())
        for (int i = 1; i < 3; ++i) {
            if (constructors[i].isObject() && value->StrictEquals(js(constructors[i]))) return value.As<v8::Proxy>()->GetTarget();
        }
    return value;
}
bool register_native_pointer_constructors(se::Object* publicNamespace) {
    const auto scope = publicNamespace->_getJSObject();
    Value reflect, builtin;
    if (!get(context()->Global(), "Reflect", reflect) || !reflect->IsObject() || !get(reflect.As<v8::Object>(), "construct", builtin)) return false;
    root(builtin, constructBuiltin);
    std::array<Object, 3> prototypes;
    const char* names[]{"Event", "EventMouse", "EventTouch"};
    const int lengths[]{2, 4, 3};
    for (int i = 0; i < 3; ++i) {
        v8::Local<v8::Function> function;
        Value prototype;
        if (!v8::Function::New(context(), construct, v8::Integer::New(isolate(), i), lengths[i]).ToLocal(&function) || !get(function, "prototype", prototype) || !prototype->IsObject()) return false;
        function->SetName(key(names[i]));
        prototypes[i] = prototype.As<v8::Object>();
        if (!function->DefineOwnProperty(context(), key("prototype"), prototype, static_cast<v8::PropertyAttribute>(v8::ReadOnly | v8::DontEnum | v8::DontDelete)).FromMaybe(false)) return false;
        if (i && (!function->SetPrototype(context(), js(constructors[0])).FromMaybe(false) || !prototypes[i]->SetPrototype(context(), prototypes[0]).FromMaybe(false))) return false;
        Value publicConstructor = function;
        if (i) {
            // A native Function is a base constructor and allocates this too early
            // for JS derived-class semantics. A private native construct trap lets
            // the actual super constructor decide if/when newTarget.prototype is read.
            const auto handler = v8::Object::New(isolate());
            v8::Local<v8::Function> trap;
            v8::Local<v8::Proxy> proxy;
            if (!v8::Function::New(context(), construct, v8::Integer::New(isolate(), i + 3), 3, v8::ConstructorBehavior::kThrow).ToLocal(&trap) || !handler->CreateDataProperty(context(), key("construct"), trap).FromMaybe(false) || !v8::Proxy::New(context(), function, handler).ToLocal(&proxy)) return false;
            publicConstructor = proxy;
            if (!prototypes[i]->DefineOwnProperty(context(), key("constructor"), proxy, v8::DontEnum).FromMaybe(false)) return false;
        }
        root(publicConstructor, constructors[i]);
        if (!scope->CreateDataProperty(context(), key(names[i]), publicConstructor).FromMaybe(false)) return false;
    }
    for (const auto& item : {std::pair{"NO_TYPE", "no_type"}, {"TOUCH", "touch"}, {"MOUSE", "mouse"}, {"KEYBOARD", "keyboard"}, {"ACCELERATION", "acceleration"}})
        if (!set(js(constructors[0]).As<v8::Object>(), item.first, key(item.second))) return false;
    const char* phases[]{"NONE", "CAPTURING_PHASE", "AT_TARGET", "BUBBLING_PHASE"};
    for (int i = 0; i < 4; ++i)
        if (!set(js(constructors[0]).As<v8::Object>(), phases[i], v8::Integer::New(isolate(), i))) return false;
    const char* buttons[]{"BUTTON_MISSING", "BUTTON_LEFT", "BUTTON_RIGHT", "BUTTON_MIDDLE", "BUTTON_4", "BUTTON_5", "BUTTON_6", "BUTTON_7", "BUTTON_8"};
    const int values[]{-1, 0, 2, 1, 3, 4, 5, 6, 7};
    for (int i = 0; i < 9; ++i)
        if (!set(js(constructors[1]).As<v8::Object>(), buttons[i], v8::Integer::New(isolate(), values[i]))) return false;
    if (!set(js(constructors[2]).As<v8::Object>(), "MAX_TOUCHES", v8::Integer::New(isolate(), 5))) return false;
    const auto eventType = v8::Function::New(
                               context(), [](const v8::FunctionCallbackInfo<v8::Value>& args) {
                                   Value value;
                                   if (get(args.This(), "_eventType", value)) args.GetReturnValue().Set(value);
                               },
                               v8::Local<v8::Value>(), 0, v8::ConstructorBehavior::kThrow)
                               .ToLocalChecked();
    eventType->SetName(key("get eventType"));
    v8::PropertyDescriptor descriptor(eventType, v8::Undefined(isolate()));
    descriptor.set_configurable(true);
    descriptor.set_enumerable(false);
    if (!prototypes[1]->DefineProperty(context(), key("eventType"), descriptor).FromMaybe(false)) return false;
    se::Value base, mouse, touch;
    se::internal::jsToSeValue(isolate(), prototypes[0], &base);
    se::internal::jsToSeValue(isolate(), prototypes[1], &mouse);
    se::internal::jsToSeValue(isolate(), prototypes[2], &touch);
    if (!install_native_pointer_events(base.toObject(), mouse.toObject(), touch.toObject())) return false;
    bind_node_event_prototypes(base.toObject(), mouse.toObject(), touch.toObject());
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] { for (auto& value : constructors) value.setUndefined(); constructBuiltin.setUndefined(); });
    return true;
}
#else
bool register_native_pointer_constructors(se::Object*) { return true; }
#endif
