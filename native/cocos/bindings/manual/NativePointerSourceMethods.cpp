/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativePointerSourceMethods.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <array>
    #include <vector>
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/jsb_pointer_source.h"
namespace {
using Value = v8::Local<v8::Value>;
using Object = v8::Local<v8::Object>;
enum Method { ON,
              CREATE,
              REGISTER,
              DISPATCH,
              DOWN,
              MOVE,
              UP,
              SCROLL,
              COUNT };
enum Closure { CACHE,
               VISITOR,
               POINTER_LOCK };
std::array<std::array<se::Value, COUNT>, 2> methods;
se::Value reflectGet, reflectSet;
v8::Global<v8::Private> closureKey;
auto* isolate() { return v8::Isolate::GetCurrent(); }
auto context() { return isolate()->GetCurrentContext(); }
auto key(const char* name) { return v8::String::NewFromUtf8(isolate(), name).ToLocalChecked(); }
Value undefined() { return v8::Undefined(isolate()); }
Value js(const se::Value& value) { return value.toObject()->_getJSObject(); }
void root(Value value, se::Value& stored) {
    se::Value converted;
    se::internal::jsToSeValue(isolate(), value, &converted);
    stored.setObject(converted.toObject(), true);
}
bool fail(const char* message) {
    isolate()->ThrowException(v8::Exception::TypeError(key(message)));
    return false;
}
bool get(Value owner, const char* name, Value& result) {
    Object object;
    if (!owner->ToObject(context()).ToLocal(&object)) return false;
    if (owner->IsObject()) return object->Get(context(), key(name)).ToLocal(&result);
    Value args[]{object, key(name), owner};
    return js(reflectGet).As<v8::Function>()->Call(context(), undefined(), 3, args).ToLocal(&result);
}
bool set(Value owner, const char* name, Value value) {
    Object object;
    if (!owner->ToObject(context()).ToLocal(&object)) return false;
    if (owner->IsObject()) {
        const auto written = object->Set(context(), key(name), value);
        return written.IsJust() && (written.FromJust() || fail("Cannot assign pointer source field"));
    }
    Value args[]{object, key(name), value, owner}, written;
    return js(reflectSet).As<v8::Function>()->Call(context(), undefined(), 4, args).ToLocal(&written) && (written->IsTrue() || fail("Cannot assign primitive pointer source field"));
}
bool run(bool touch, Method method, Value owner, const std::vector<Value>& args, Value& result);
bool runClosure(v8::Local<v8::Array> data, const std::vector<Value>& args, Value& result);
bool call(Value owner, Value method, const std::vector<Value>& args, Value& result) {
    for (unsigned touch = 0; touch < methods.size(); ++touch)
        for (unsigned code = 0; code < COUNT; ++code)
            if (methods[touch][code].isObject() && method->StrictEquals(js(methods[touch][code]))) return run(touch != 0, static_cast<Method>(code), owner, args, result);
    if (!method->IsFunction()) return fail("Pointer source method is not callable");
    if (!method->IsProxy()) {
        Value data;
        if (!method.As<v8::Object>()->GetPrivate(context(), closureKey.Get(isolate())).ToLocal(&data)) return false;
        if (data->IsArray()) return runClosure(data.As<v8::Array>(), args, result);
    }
    return method.As<v8::Function>()->Call(context(), owner, static_cast<int>(args.size()), const_cast<Value*>(args.data())).ToLocal(&result);
}
bool invoke(Value owner, const char* name, const std::vector<Value>& args, Value& result) {
    Value method;
    return get(owner, name, method) && call(owner, method, args, result);
}
bool nativeDispatch(Value owner, Value method, Value type, Value payload, Value window, bool touch, bool& handled) {
    handled = false;
    if (!owner->IsObject() || !type->IsString()) return true;
    const bool windowEvent = type->StrictEquals(key("mouse-leave-window")) || type->StrictEquals(key("mouse-enter-window"));
    if ((!windowEvent && !payload->IsObject()) || (touch && !window->IsNumber())) return true;
    se::Value receiver, function, eventType, event, id;
    se::internal::jsToSeValue(isolate(), owner, &receiver);
    se::internal::jsToSeValue(isolate(), method, &function);
    se::internal::jsToSeValue(isolate(), type, &eventType);
    se::internal::jsToSeValue(isolate(), payload, &event);
    se::internal::jsToSeValue(isolate(), window, &id);
    return dispatch_native_pointer_source(receiver.toObject(), function, eventType, event, id, touch, handled);
}
bool visit(bool touch, Value owner, Value entry, Value& result) {
    Value type, method, payload, window = undefined();
    if (touch) {
        // Retain the selected callee before any entry getter runs.
        if (!get(owner, "_ccprivate$_dispatchEvent", method) || !get(entry, "type", type) || !get(entry, "changedTouches", payload) || !get(entry, "windowId", window)) return false;
    } else {
        if (!get(entry, "type", type)) return false;
        const bool leave = type->StrictEquals(key("mouse-leave-window")), enter = type->StrictEquals(key("mouse-enter-window")), wheel = type->StrictEquals(key("mouse-wheel"));
        const char* name = leave ? "_ccprivate$_dispatchWindowLeave" : enter ? "_ccprivate$_dispatchWindowEnter"
                                                                   : wheel   ? "_ccprivate$_dispatchMouseWheel"
                                                                             : "_ccprivate$_dispatchEvent";
        if (!get(owner, name, method)) return false;
        if (!leave && !enter) {
            // The default arm reads e.type again after selecting the method.
            if (!wheel && !get(entry, "type", type)) return false;
            if (!get(entry, "mouseEvent", payload)) return false;
        } else
            payload = undefined();
        bool handled;
        if (!nativeDispatch(owner, method, type, payload, window, false, handled)) return false;
        if (handled) return true;
        return call(owner, method, leave || enter ? std::vector<Value>{} : wheel ? std::vector<Value>{payload}
                                                                                 : std::vector<Value>{type, payload},
                    result);
    }
    bool handled;
    return nativeDispatch(owner, method, type, payload, window, true, handled) && (handled || call(owner, method, {type, payload, window}, result));
}
void closureCallback(const v8::FunctionCallbackInfo<v8::Value>& args) {
    std::vector<Value> values;
    for (int i = 0; i < args.Length(); ++i) values.push_back(args[i]);
    Value result;
    if (runClosure(args.Data().As<v8::Array>(), values, result)) args.GetReturnValue().Set(result);
}
bool closure(bool touch, Closure kind, Value owner, Value type, Value& result) {
    const auto data = v8::Array::New(isolate(), 4);
    if (!data->CreateDataProperty(context(), 0, owner).FromMaybe(false) || !data->CreateDataProperty(context(), 1, v8::Boolean::New(isolate(), touch)).FromMaybe(false) || !data->CreateDataProperty(context(), 2, v8::Integer::New(isolate(), kind)).FromMaybe(false) || !data->CreateDataProperty(context(), 3, type).FromMaybe(false)) return false;
    v8::Local<v8::Function> callback;
    if (!v8::Function::New(context(), closureCallback, data, kind == CACHE && touch ? 2 : 1, v8::ConstructorBehavior::kThrow).ToLocal(&callback) || !callback->SetPrivate(context(), closureKey.Get(isolate()), data).FromMaybe(false)) return false;
    result = callback;
    return true;
}
bool runClosure(v8::Local<v8::Array> data, const std::vector<Value>& args, Value& result) {
    Value owner, touchValue, code, type;
    result = undefined();
    if (!data->Get(context(), 0).ToLocal(&owner) || !data->Get(context(), 1).ToLocal(&touchValue) || !data->Get(context(), 2).ToLocal(&code) || !data->Get(context(), 3).ToLocal(&type)) return false;
    const auto arg = [&](size_t index) { return index < args.size() ? args[index] : undefined(); };
    if (code.As<v8::Int32>()->Value() == POINTER_LOCK) return set(owner, "_ccprivate$_pointLocked", arg(0));
    if (code.As<v8::Int32>()->Value() == VISITOR) {
        Value ignored;
        return visit(touchValue->IsTrue(), owner, arg(0), ignored);
    }
    Value cache, ignored;
    return get(owner, "_ccprivate$_cache", cache) && invoke(cache, "push", touchValue->IsTrue() ? std::vector<Value>{type, arg(0), arg(1)} : std::vector<Value>{type, arg(0)}, ignored);
}
bool run(bool touch, Method method, Value owner, const std::vector<Value>& args, Value& result) {
    result = undefined();
    const auto arg = [&](size_t index) { return index < args.size() ? args[index] : undefined(); };
    Value value, ignored, callback, ns;
    if (method == ON) return get(owner, "_ccprivate$_eventTarget", value) && invoke(value, "on", {arg(0), arg(1), arg(2)}, ignored);
    if (method == CREATE) return closure(touch, CACHE, owner, arg(0), result);
    if (method == DISPATCH) {
        Value visitor;
        return get(owner, "_ccprivate$_cache", value) && get(value, "forEach", callback) && closure(touch, VISITOR, owner, undefined(), visitor) && call(value, callback, {visitor}, ignored) && invoke(value, "clear", {}, ignored);
    }
    if (method >= DOWN) {
        const char* names[]{"_ccprivate$_handleMouseDown", "_ccprivate$_handleMouseMove", "_ccprivate$_handleMouseUp", "_ccprivate$_handleMouseWheel"};
        return invoke(owner, names[method - DOWN], {arg(0)}, ignored);
    }
    const char* callbackNames[]{"onMouseDown", "onMouseMove", "onMouseUp", "onMouseWheel", "onPointerlockChange", "onWindowLeave", "onWindowEnter"};
    const char* fields[]{"_ccprivate$_handleMouseDown", "_ccprivate$_handleMouseMove", "_ccprivate$_handleMouseUp", "_ccprivate$_handleMouseWheel", "", "_ccprivate$_handleWindowLeave", "_ccprivate$_handleWindowEnter"};
    const char *touchNames[]{"onTouchStart", "onTouchMove", "onTouchEnd", "onTouchCancel"}, *types[]{"touch-start", "touch-move", "touch-end", "touch-cancel"};
    for (unsigned i = 0; i < (touch ? 4U : 7U); ++i) {
        if (!get(context()->Global(), "jsb", ns)) return false;
        if (touch) {
            if (!invoke(owner, "_ccprivate$_createEventCacheCallback", {key(types[i])}, callback)) return false;
        } else if (i == 4) {
            if (!closure(false, POINTER_LOCK, owner, undefined(), callback)) return false;
        } else if (!get(owner, fields[i], callback))
            return false;
        if (!set(ns, touch ? touchNames[i] : callbackNames[i], callback)) return false;
    }
    return true;
}
void methodCallback(const v8::FunctionCallbackInfo<v8::Value>& args) {
    const int code = args.Data().As<v8::Int32>()->Value();
    const auto supplied = args[2].As<v8::Array>();
    std::vector<Value> values;
    for (uint32_t i = 0; i < supplied->Length(); ++i) {
        Value value;
        if (!supplied->Get(context(), i).ToLocal(&value)) return;
        values.push_back(value);
    }
    Value result;
    if (run(code >= COUNT, static_cast<Method>(code % COUNT), args[1], values, result)) args.GetReturnValue().Set(result);
}
} // namespace
bool register_native_pointer_source_methods() {
    Value reflect, value;
    if (!get(context()->Global(), "Reflect", reflect) || !get(reflect, "get", value)) return false;
    root(value, reflectGet);
    if (!get(reflect, "set", value)) return false;
    root(value, reflectSet);
    closureKey.Reset(isolate(), v8::Private::New(isolate(), key("cc.pointer-source.closure")));
    const char* names[]{"on", "_ccprivate$_createEventCacheCallback", "_ccprivate$_registerEvent", "dispatchEventsInCache", "dispatchMouseDownEvent", "dispatchMouseMoveEvent", "dispatchMouseUpEvent", "dispatchScrollEvent"};
    const int lengths[]{3, 1, 0, 0, 1, 1, 1, 1};
    for (unsigned touch = 0; touch < 2; ++touch)
        for (unsigned code = 0; code < (touch ? 4U : COUNT); ++code) {
            v8::Local<v8::Function> target, apply;
            v8::Local<v8::Proxy> proxy;
            const auto handler = v8::Object::New(isolate());
            if (!v8::Function::New(
                     context(), [](const v8::FunctionCallbackInfo<v8::Value>&) {}, Value(), lengths[code], v8::ConstructorBehavior::kThrow)
                     .ToLocal(&target) ||
                !v8::Function::New(context(), methodCallback, v8::Integer::New(isolate(), touch * COUNT + code), 3, v8::ConstructorBehavior::kThrow).ToLocal(&apply)) return false;
            target->SetName(key(names[code]));
            if (!handler->CreateDataProperty(context(), key("apply"), apply).FromMaybe(false) || !v8::Proxy::New(context(), target, handler).ToLocal(&proxy)) return false;
            root(proxy, methods[touch][code]);
        }
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        for (auto& family : methods)
            for (auto& method : family) method.setUndefined();
        reflectGet.setUndefined();
        reflectSet.setUndefined();
        closureKey.Reset();
    });
    return true;
}
bool install_native_pointer_source_methods(Object metadata, bool touch) {
    Value prototype, defaults;
    if (!get(metadata, "prototype", prototype) || !prototype->IsObject() || prototype->IsProxy() || !get(metadata, "methods", defaults) || !defaults->IsArray()) return false;
    const char* names[]{"on", "_ccprivate$_createEventCacheCallback", "_ccprivate$_registerEvent", "dispatchEventsInCache", "dispatchMouseDownEvent", "dispatchMouseMoveEvent", "dispatchMouseUpEvent", "dispatchScrollEvent"};
    for (unsigned i = 0; i < (touch ? 4U : COUNT); ++i) {
        Value descriptor, original, actual, configurable, writable, enumerable, ownValue;
        if (!defaults.As<v8::Array>()->Get(context(), i).ToLocal(&original) || !prototype.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key(names[i])).ToLocal(&descriptor)) return false;
        if (!descriptor->IsObject()) continue;
        if (!descriptor.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("value")).ToLocal(&ownValue)) return false;
        if (!ownValue->IsObject() || !get(descriptor, "value", actual) || !actual->StrictEquals(original) || !get(descriptor, "configurable", configurable) || !configurable->IsTrue()) continue;
        if (!get(descriptor, "writable", writable) || !get(descriptor, "enumerable", enumerable)) return false;
        const auto flags = static_cast<v8::PropertyAttribute>((writable->IsTrue() ? 0 : v8::ReadOnly) | (enumerable->IsTrue() ? 0 : v8::DontEnum));
        if (!prototype.As<v8::Object>()->DefineOwnProperty(context(), key(names[i]), js(methods[touch][i]), flags).FromMaybe(false)) return false;
    }
    return true;
}
#else
bool register_native_pointer_source_methods() { return true; }
#endif
