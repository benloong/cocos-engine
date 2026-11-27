/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeScreenAdapter.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <array>
    #include <string>
    #include <utility>
    #include <vector>
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativePointerMethods.h"
namespace {
using Value = v8::Local<v8::Value>;
using Object = v8::Local<v8::Object>;
enum Method {
    SUPPORT,
    FULL_SCREEN,
    PIXEL_RATIO,
    WINDOW_GET,
    WINDOW_SET,
    RESOLUTION,
    SCALE_GET,
    SCALE_SET,
    ORIENTATION_GET,
    ORIENTATION_SET,
    SAFE_AREA,
    PROPORTIONAL_GET,
    PROPORTIONAL_SET,
    INIT,
    REQUEST,
    EXIT,
    REGISTER,
    COUNT
};
std::array<se::Value, COUNT> methods;
enum Facade {
    F_INIT,
    F_RATIO,
    F_WINDOW_GET,
    F_WINDOW_SET,
    F_RESOLUTION,
    F_SUPPORT,
    F_FULL,
    F_REQUEST,
    F_EXIT,
    F_AUTO,
    F_DISABLE,
    F_ON,
    F_ONCE,
    F_OFF,
    F_COUNT
};
enum FacadeCallback { SHADING,
                      CHANGE,
                      FAILURE,
                      AUTO_FAILURE };
std::array<se::Value, F_COUNT> facadeMethods;
se::Value facadeAdapter, facadeSettings, facadeLegacy, facadeError, facadeWarn, facadeWarnID, facadeGetError;
se::Value sizeClass, valueType, orientations, warn, warnID, reflectGet, reflectSet, reflectConstruct;
se::Value deviceRatio;
bool editor{false}, installed{false};
auto* isolate() { return v8::Isolate::GetCurrent(); }
auto context() { return isolate()->GetCurrentContext(); }
auto key(const char* name) { return v8::String::NewFromUtf8(isolate(), name).ToLocalChecked(); }
Value undefined() { return v8::Undefined(isolate()); }
Value js(const se::Value& value) { return value.toObject()->_getJSObject(); }
bool fail(const char* message) {
    isolate()->ThrowException(v8::Exception::TypeError(key(message)));
    return false;
}
void root(Value value, se::Value& stored) {
    se::Value converted;
    se::internal::jsToSeValue(isolate(), value, &converted);
    stored.setObject(converted.toObject(), true);
}
bool get(Value owner, Value name, Value& result) {
    Object object;
    if (!owner->ToObject(context()).ToLocal(&object)) return false;
    if (owner->IsObject()) return object->Get(context(), name).ToLocal(&result);
    Value args[]{object, name, owner};
    return js(reflectGet).As<v8::Function>()->Call(context(), undefined(), 3, args).ToLocal(&result);
}
bool get(Value owner, const char* name, Value& result) { return get(owner, key(name), result); }
bool set(Value owner, const char* name, Value value) {
    Object object;
    if (!owner->ToObject(context()).ToLocal(&object)) return false;
    // Object::Set follows the API's non-throwing assignment mode. Reflect.set
    // exposes [[Set]] failure so class methods keep strict assignment errors.
    Value args[]{object, key(name), value, owner}, result;
    return js(reflectSet).As<v8::Function>()->Call(context(), undefined(), 4, args).ToLocal(&result) && (result->IsTrue() || fail("Cannot assign screen field"));
}
bool run(Method method, Value owner, const std::vector<Value>& args, Value& result);
bool runFacade(Facade method, Value owner, const std::vector<Value>& args, Value& result);
bool call(Value owner, Value method, const std::vector<Value>& args, Value& result) {
    for (unsigned i = 0; i < COUNT; ++i)
        if (methods[i].isObject() && method->StrictEquals(js(methods[i]))) return run(static_cast<Method>(i), owner, args, result);
    for (unsigned i = 0; i < F_COUNT; ++i)
        if (facadeMethods[i].isObject() && method->StrictEquals(js(facadeMethods[i]))) return runFacade(static_cast<Facade>(i), owner, args, result);
    if (!method->IsFunction()) return fail("Screen method is not callable");
    return method.As<v8::Function>()->Call(context(), owner, static_cast<int>(args.size()), const_cast<Value*>(args.data())).ToLocal(&result);
}
bool invoke(Value owner, const char* name, const std::vector<Value>& args, Value& result) {
    Value method;
    return get(owner, name, method) && call(owner, method, args, result);
}
bool construct(Value constructor, const std::vector<Value>& args, Value& result, Value newTarget = Value()) {
    const auto values = v8::Array::New(isolate(), static_cast<int>(args.size()));
    for (uint32_t i = 0; i < args.size(); ++i)
        if (!values->CreateDataProperty(context(), i, args[i]).FromMaybe(false)) return false;
    Value parameters[]{constructor, values, newTarget.IsEmpty() ? constructor : newTarget};
    return js(reflectConstruct).As<v8::Function>()->Call(context(), undefined(), 3, parameters).ToLocal(&result);
}
bool size(Value width, Value height, Value& result) {
    const auto constructor = js(sizeClass);
    const auto parent = constructor.As<v8::Object>()->GetPrototype();
    if (parent->StrictEquals(js(valueType))) {
        Value prototype;
        if (!get(constructor, "prototype", prototype)) return false;
        const auto object = v8::Object::New(isolate());
        if (prototype->IsObject() && !object->SetPrototype(context(), prototype).FromMaybe(false)) return false;
        result = object;
    } else if (!construct(parent, {}, result, constructor))
        return false;
    return set(result, "width", width->BooleanValue(isolate()) ? width : Value(v8::Integer::New(isolate(), 0))) && set(result, "height", height->BooleanValue(isolate()) ? height : Value(v8::Integer::New(isolate(), 0)));
}
bool device(const char* name, Value& result) {
    Value ns, owner;
    return get(context()->Global(), "jsb", ns) && get(ns, "device", owner) && invoke(owner, name, {}, result);
}
bool windowField(const char* name, Value& result) {
    Value ns, window;
    return get(context()->Global(), "jsb", ns) && get(ns, "window", window) && get(window, name, result);
}
bool round(Value value, Value& result) {
    Value math;
    return get(context()->Global(), "Math", math) && invoke(math, "round", {value}, result);
}
void platformCallback(const v8::FunctionCallbackInfo<v8::Value>& args) {
    Value owner, resize, event = args.Length() ? args[0] : undefined(), width, height, ratio, target, method, id, ignored;
    const auto data = args.Data().As<v8::Array>();
    if (!data->Get(context(), 0).ToLocal(&owner) || !data->Get(context(), 1).ToLocal(&resize)) return;
    if (resize->IsTrue()) {
        if (!get(event, "width", width) || width->StrictEquals(v8::Integer::New(isolate(), 0))) return;
        if (!get(event, "height", height) || height->StrictEquals(v8::Integer::New(isolate(), 0))) return;
        if (!get(context()->Global(), "window", target) || !get(target, "resize", method) || !get(event, "width", width) || !get(owner, "devicePixelRatio", ratio) || !divide_native_pointer_values(width, ratio, width) || !get(event, "height", height) || !get(owner, "devicePixelRatio", ratio) || !divide_native_pointer_values(height, ratio, height) || !call(target, method, {width, height}, ignored)) return;
        if (!get(owner, "emit", method) || !get(event, "width", width) || !get(event, "height", height) || !get(event, "windowId", id)) return;
        call(owner, method, {key("window-resize"), width, height, id}, ignored);
    } else if (get(owner, "emit", method) && get(owner, "orientation", id))
        call(owner, method, {key("orientation-change"), id}, ignored);
}
bool makeCallback(Value owner, bool resize, Value& result) {
    const auto data = v8::Array::New(isolate(), 2);
    if (!data->CreateDataProperty(context(), 0, owner).FromMaybe(false) || !data->CreateDataProperty(context(), 1, v8::Boolean::New(isolate(), resize)).FromMaybe(false)) return false;
    v8::Local<v8::Function> function;
    if (!v8::Function::New(context(), platformCallback, data, 1, v8::ConstructorBehavior::kThrow).ToLocal(&function)) return false;
    result = function;
    return true;
}
bool run(Method method, Value owner, const std::vector<Value>& args, Value& result) {
    const auto arg = [&](size_t i) { return i < args.size() ? args[i] : undefined(); };
    result = undefined();
    Value ratio, value, width, height, x, y, callback, ns, ignored;
    if (method == SUPPORT || method == FULL_SCREEN) {
        result = v8::False(isolate());
        return true;
    }
    if (method == PROPORTIONAL_SET) return true;
    if (method == PIXEL_RATIO) {
        if (!device("getDevicePixelRatio", result)) return false;
        if (!result->BooleanValue(isolate())) result = v8::Integer::New(isolate(), 1);
        return true;
    }
    if (method == WINDOW_GET) return get(owner, "devicePixelRatio", ratio) && windowField("innerWidth", width) && windowField("innerHeight", height) && round(width, width) && round(height, height) && multiply_native_pointer_values(width, ratio, width) && multiply_native_pointer_values(height, ratio, height) && size(width, height, result);
    if (method == WINDOW_SET) return call(undefined(), js(warn), {key("Setting window size is not supported yet.")}, ignored);
    if (method == RESOLUTION) return get(owner, "windowSize", value) && get(owner, "resolutionScale", ratio) && get(value, "width", width) && multiply_native_pointer_values(width, ratio, width) && get(value, "height", height) && multiply_native_pointer_values(height, ratio, height) && size(width, height, result);
    if (method == SCALE_GET || method == PROPORTIONAL_GET) return get(owner, method == SCALE_GET ? "_ccprivate$_resolutionScale" : "_ccprivate$_isProportionalToFrame", result);
    if (method == SCALE_SET) {
        if (!get(owner, "_ccprivate$_resolutionScale", value)) return false;
        if (value->StrictEquals(arg(0))) return true;
        if (!set(owner, "_ccprivate$_resolutionScale", arg(0)) || !get(owner, "_ccprivate$_cbToUpdateFrameBuffer", callback)) return false;
        // Match the existing Native bundle's lowered optional call, including
        // the selected function's observable .call property.
        return callback->IsNullOrUndefined() || invoke(callback, "call", {owner}, ignored);
    }
    if (method == ORIENTATION_GET) {
        v8::Local<v8::Name> property;
        return device("getDeviceOrientation", value) && native_pointer_property_key(value, property) && get(js(orientations), property, result);
    }
    if (method == ORIENTATION_SET) return call(undefined(), js(warnID), {v8::Integer::New(isolate(), 1221)}, ignored);
    if (method == SAFE_AREA) {
        if (!device("getSafeAreaEdge", value) || !get(owner, "devicePixelRatio", ratio)) return false;
        const char* fields[]{"x", "z", "y", "w"};
        std::array<Value, 4> edges;
        for (unsigned i = 0; i < 4; ++i)
            if (!get(value, fields[i], edges[i]) || !multiply_native_pointer_values(edges[i], ratio, edges[i])) return false;
        const auto object = v8::Object::New(isolate());
        const char* names[]{"top", "bottom", "left", "right"};
        for (unsigned i = 0; i < 4; ++i)
            if (!object->CreateDataProperty(context(), key(names[i]), edges[i]).FromMaybe(false)) return false;
        result = object;
        return true;
    }
    if (method == INIT) return set(owner, "_ccprivate$_cbToUpdateFrameBuffer", arg(1)) && (editor || invoke(owner, "_ccprivate$_cbToUpdateFrameBuffer", {}, ignored));
    if (method == REQUEST || method == EXIT) {
        Value promise, reject, errorClass, error;
        return get(context()->Global(), "Promise", promise) && get(promise, "reject", reject) && get(context()->Global(), "Error", errorClass) && construct(errorClass, {key(method == REQUEST ? "request fullscreen has not been supported yet on this platform." : "exit fullscreen has not been supported yet on this platform.")}, error) && call(promise, reject, {error}, result);
    }
    for (const bool resize : {true, false}) {
        if (!get(context()->Global(), "jsb", ns) || !makeCallback(owner, resize, value) || !set(ns, resize ? "onResize" : "onOrientationChanged", value)) return false;
    }
    return true;
}
void facadeCallback(const v8::FunctionCallbackInfo<v8::Value>& args) {
    const auto data = args.Data().As<v8::Array>();
    Value code, callback, director, current, pipeline, value, method, ignored;
    if (!data->Get(context(), 0).ToLocal(&code) || !data->Get(context(), 1).ToLocal(&callback)) return;
    const auto kind = static_cast<FacadeCallback>(code.As<v8::Integer>()->Value());
    if (kind == SHADING) {
        if (!get(js(facadeLegacy), "director", director) || !get(director, "root", current)) return;
        value = undefined();
        if (!current->IsNullOrUndefined() && !get(current, "pipeline", value)) return;
        if (!value->BooleanValue(isolate())) {
            call(undefined(), js(facadeWarnID), {v8::Integer::New(isolate(), 1220)}, ignored);
            return;
        }
        if (get(director, "root", current) && get(current, "pipeline", pipeline) && get(js(facadeAdapter), "resolutionScale", value)) set(pipeline, "shadingScale", value);
        return;
    }
    if (kind == AUTO_FAILURE) {
        call(undefined(), js(facadeWarn), {args.Length() ? args[0] : undefined()}, ignored);
        return;
    }
    if (kind == FAILURE && !call(undefined(), js(facadeError), {args.Length() ? args[0] : undefined()}, ignored)) return;
    if (callback->IsNullOrUndefined()) return;
    // .call is selected before the global document argument is evaluated.
    if (get(callback, "call", method) && get(context()->Global(), "document", value)) call(callback, method, {value}, ignored);
}
bool makeFacadeCallback(FacadeCallback kind, Value callback, Value& result) {
    const auto data = v8::Array::New(isolate(), 2);
    if (!data->CreateDataProperty(context(), 0, v8::Integer::New(isolate(), kind)).FromMaybe(false) || !data->CreateDataProperty(context(), 1, callback).FromMaybe(false)) return false;
    v8::Local<v8::Function> function;
    if (!v8::Function::New(context(), facadeCallback, data, kind == SHADING || kind == CHANGE ? 0 : 1, v8::ConstructorBehavior::kThrow).ToLocal(&function)) return false;
    result = function;
    return true;
}
bool runFacade(Facade method, Value owner, const std::vector<Value>& args, Value& result) {
    const auto arg = [&](size_t i) { return i < args.size() ? args[i] : undefined(); };
    const auto adapter = js(facadeAdapter);
    result = undefined();
    Value value, selected, maximum, exactFit, orientation, mode, options, callback, ignored, message, constructor;
    if (method == F_INIT) {
        const auto settings = js(facadeSettings);
        if (!invoke(settings, "querySettings", {key("screen"), key("maxDevicePixelRatio")}, maximum) || !invoke(settings, "querySettings", {key("screen"), key("exactFitScreen")}, exactFit) || !invoke(settings, "querySettings", {key("screen"), key("orientation")}, orientation) || !invoke(settings, "querySettings", {key("rendering"), key("renderMode")}, mode)) return false;
        const auto object = v8::Object::New(isolate());
        if (!object->CreateDataProperty(context(), key("exactFitScreen"), exactFit->IsNullOrUndefined() ? Value(v8::True(isolate())) : exactFit).FromMaybe(false) || !object->CreateDataProperty(context(), key("configOrientation"), orientation->IsNullOrUndefined() ? Value(key("auto")) : orientation).FromMaybe(false) || !object->CreateDataProperty(context(), key("isHeadlessMode"), v8::Boolean::New(isolate(), mode->StrictEquals(v8::Integer::New(isolate(), 3)))).FromMaybe(false)) return false;
        if (!maximum->IsNullOrUndefined() && !object->CreateDataProperty(context(), key("maxDevicePixelRatio"), maximum).FromMaybe(false)) return false;
        if (!get(adapter, "init", selected) || !makeFacadeCallback(SHADING, undefined(), callback) || !call(adapter, selected, {object, callback}, ignored)) return false;
        if (maximum->IsNullOrUndefined()) return true;
        Object target;
        if (!adapter->ToObject(context()).ToLocal(&target)) return false;
        const auto has = target->Has(context(), key("maxDevicePixelRatio"));
        if (has.IsNothing()) return false;
        if (!has.FromJust()) return true;
        if (!get(adapter, "maxDevicePixelRatio", value)) return false;
        if (value->StrictEquals(maximum)) return true;
        if (!get(context()->Global(), "Error", constructor) || !call(undefined(), js(facadeGetError), {v8::Integer::New(isolate(), 9205)}, message) || !construct(constructor, {message}, value)) return false;
        isolate()->ThrowException(value);
        return false;
    }
    if (method == F_RATIO || method == F_WINDOW_GET || method == F_RESOLUTION || method == F_SUPPORT || method == F_FULL) {
        const char* name = method == F_RATIO ? "devicePixelRatio" : method == F_WINDOW_GET ? "windowSize"
                                                                : method == F_RESOLUTION   ? "resolution"
                                                                : method == F_SUPPORT      ? "supportFullScreen"
                                                                                           : "isFullScreen";
        return get(adapter, name, result);
    }
    if (method == F_WINDOW_SET) return set(adapter, "windowSize", arg(0));
    if (method == F_EXIT) return invoke(adapter, "exitFullScreen", {}, result);
    if (method == F_DISABLE) return true;
    if (method == F_ON || method == F_ONCE || method == F_OFF) return invoke(adapter, method == F_ON ? "on" : method == F_ONCE ? "once"
                                                                                                                               : "off",
                                                                             {arg(0), arg(1), arg(2)}, ignored);
    if (method == F_REQUEST) {
        if (!args.empty() && !call(undefined(), js(facadeWarnID), {v8::Integer::New(isolate(), 1400), key("screen.requestFullScreen(element, onFullScreenChange?, onFullScreenError?)"), key("screen.requestFullScreen(): Promise")}, ignored)) return false;
        if (!invoke(adapter, "requestFullScreen", {}, value) || !get(value, "then", selected) || !makeFacadeCallback(CHANGE, arg(1), callback) || !call(value, selected, {callback}, value) || !get(value, "catch", selected) || !makeFacadeCallback(FAILURE, arg(2), callback)) return false;
        return call(value, selected, {callback}, result);
    }
    if (!invoke(owner, "requestFullScreen", {arg(0), arg(1)}, value)) return false;
    if (value->IsNullOrUndefined()) return true;
    return get(value, "catch", selected) && makeFacadeCallback(AUTO_FAILURE, undefined(), callback) && call(value, selected, {callback}, ignored);
}
void methodCallback(const v8::FunctionCallbackInfo<v8::Value>& args) {
    const auto supplied = args[2].As<v8::Array>();
    std::vector<Value> values;
    for (uint32_t i = 0; i < supplied->Length(); ++i) {
        Value value;
        if (!supplied->Get(context(), i).ToLocal(&value)) return;
        values.push_back(value);
    }
    Value result;
    const int code = args.Data().As<v8::Integer>()->Value();
    const bool ok = code < COUNT ? run(static_cast<Method>(code), args[1], values, result) : runFacade(static_cast<Facade>(code - COUNT), args[1], values, result);
    if (ok) args.GetReturnValue().Set(result);
}
struct Entry {
    const char* name;
    const char* part;
    int length;
};
const Entry entries[]{
    {"supportFullScreen", "get", 0}, {"isFullScreen", "get", 0}, {"devicePixelRatio", "get", 0}, {"windowSize", "get", 0}, {"windowSize", "set", 1}, {"resolution", "get", 0}, {"resolutionScale", "get", 0}, {"resolutionScale", "set", 1}, {"orientation", "get", 0}, {"orientation", "set", 1}, {"safeAreaEdge", "get", 0}, {"isProportionalToFrame", "get", 0}, {"isProportionalToFrame", "set", 1}, {"init", "value", 2}, {"requestFullScreen", "value", 0}, {"exitFullScreen", "value", 0}, {"_ccprivate$_registerEvent", "value", 0}};
const Entry facadeEntries[]{
    {"init", "value", 0}, {"devicePixelRatio", "get", 0}, {"windowSize", "get", 0}, {"windowSize", "set", 1}, {"resolution", "get", 0}, {"supportsFullScreen", "get", 0}, {"fullScreen", "value", 0}, {"requestFullScreen", "value", 3}, {"exitFullScreen", "value", 0}, {"autoFullScreen", "value", 2}, {"disableAutoFullScreen", "value", 1}, {"on", "value", 3}, {"once", "value", 3}, {"off", "value", 3}};
bool own(Object object, const char* name, Value& result) {
    Value descriptor;
    if (!object->GetOwnPropertyDescriptor(context(), key(name)).ToLocal(&descriptor)) return false;
    result = undefined();
    return !descriptor->IsObject() || get(object, name, result);
}
bool data(Value owner, const char* name, Value& result, bool getter = false) {
    for (Value current = owner; current->IsObject(); current = current.As<v8::Object>()->GetPrototype()) {
        if (current->IsProxy()) return false;
        Value descriptor;
        if (!current.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key(name)).ToLocal(&descriptor)) return false;
        if (descriptor->IsUndefined()) continue;
        return descriptor->IsObject() && own(descriptor.As<v8::Object>(), getter ? "get" : "value", result);
    }
    return false;
}
template <size_t N>
bool installEntries(Value prototype, Value snapshot, const Entry (&entries)[N], const std::array<se::Value, N>& functions) {
    for (unsigned i = 0; i < N; ++i) {
        const auto& entry = entries[i];
        Value expected, current, original, selected, configurable, enumerable, writable;
        if (!get(snapshot, entry.name, expected) || !expected->IsObject() || !own(expected.As<v8::Object>(), entry.part, original) || !original->IsFunction() || !prototype.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key(entry.name)).ToLocal(&current)) return false;
        if (!current->IsObject()) continue;
        const auto descriptor = current.As<v8::Object>();
        if (!own(descriptor, entry.part, selected) || !selected->StrictEquals(original) || !own(descriptor, "configurable", configurable) || !configurable->IsTrue()) continue;
        if (!own(descriptor, "enumerable", enumerable)) return false;
        if (std::string(entry.part) == "value") {
            if (!own(descriptor, "writable", writable)) return false;
            const auto flags = static_cast<v8::PropertyAttribute>((writable->IsTrue() ? 0 : v8::ReadOnly) | (enumerable->IsTrue() ? 0 : v8::DontEnum));
            if (!prototype.As<v8::Object>()->DefineOwnProperty(context(), key(entry.name), js(functions[i]), flags).FromMaybe(false)) return false;
        } else {
            Value getter, setter;
            if (!own(descriptor, "get", getter) || !own(descriptor, "set", setter)) return false;
            v8::PropertyDescriptor property(std::string(entry.part) == "get" ? js(functions[i]) : getter, std::string(entry.part) == "set" ? js(functions[i]) : setter);
            property.set_configurable(true);
            property.set_enumerable(enumerable->IsTrue());
            if (!prototype.As<v8::Object>()->DefineProperty(context(), key(entry.name), property).FromMaybe(false)) return false;
        }
    }
    return true;
}
} // namespace
bool register_native_screen_adapter_methods() {
    Value reflect, value;
    if (!get(context()->Global(), "Reflect", reflect)) return false;
    for (const auto& pair : {std::make_pair("get", &reflectGet), std::make_pair("set", &reflectSet), std::make_pair("construct", &reflectConstruct)}) {
        if (!get(reflect, pair.first, value)) return false;
        root(value, *pair.second);
    }
    Value ns, deviceClass;
    if (get(context()->Global(), "jsb", ns) && ns->IsObject() && get(ns, "Device", deviceClass) && deviceClass->IsObject() && get(deviceClass, "getDevicePixelRatio", value) && value->IsFunction()) root(value, deviceRatio);
    for (unsigned i = 0; i < COUNT + F_COUNT; ++i) {
        const auto& entry = i < COUNT ? entries[i] : facadeEntries[i - COUNT];
        v8::Local<v8::Function> target, apply;
        v8::Local<v8::Proxy> proxy;
        const auto handler = v8::Object::New(isolate());
        if (!v8::Function::New(
                 context(), [](const v8::FunctionCallbackInfo<v8::Value>&) {}, {}, entry.length, v8::ConstructorBehavior::kThrow)
                 .ToLocal(&target) ||
            !v8::Function::New(context(), methodCallback, v8::Integer::New(isolate(), i), 3, v8::ConstructorBehavior::kThrow).ToLocal(&apply)) return false;
        const std::string name = std::string(entry.part) == "value" ? entry.name : std::string(entry.part) + " " + entry.name;
        target->SetName(key(name.c_str()));
        if (!handler->CreateDataProperty(context(), key("apply"), apply).FromMaybe(false) || !v8::Proxy::New(context(), target, handler).ToLocal(&proxy)) return false;
        root(proxy, i < COUNT ? methods[i] : facadeMethods[i - COUNT]);
    }
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        for (auto& method : methods) method.setUndefined();
        for (auto& method : facadeMethods) method.setUndefined();
        for (auto* value : {&facadeAdapter, &facadeSettings, &facadeLegacy, &facadeError, &facadeWarn, &facadeWarnID, &facadeGetError}) value->setUndefined();
        for (auto* value : {&sizeClass, &valueType, &orientations, &warn, &warnID, &reflectGet, &reflectSet, &reflectConstruct, &deviceRatio}) value->setUndefined();
        editor = installed = false;
    });
    return true;
}
bool default_native_screen_pixel_ratio(Object screen) {
    if (!installed) return true;
    Value getter, ns, device, ratio;
    return deviceRatio.isObject() && data(screen, "devicePixelRatio", getter, true) && getter->StrictEquals(js(methods[PIXEL_RATIO])) && data(context()->Global(), "jsb", ns) && data(ns, "device", device) && data(device, "getDevicePixelRatio", ratio) && ratio->StrictEquals(js(deviceRatio));
}
bool install_native_screen_adapter_methods(Object metadata) {
    Value prototype, snapshot, value;
    if (!get(metadata, "prototype", prototype) || !prototype->IsObject() || prototype->IsProxy() || !get(metadata, "descriptors", snapshot) || !snapshot->IsObject()) return false;
    const char* fields[]{"Size", "ValueType", "orientationMap", "warn", "warnID"};
    se::Value* targets[]{&sizeClass, &valueType, &orientations, &warn, &warnID};
    for (unsigned i = 0; i < 5; ++i) {
        if (!get(metadata, fields[i], value) || !value->IsObject()) return false;
        root(value, *targets[i]);
    }
    if (!get(metadata, "EDITOR", value) || !value->IsBoolean()) return false;
    editor = value->IsTrue();
    if (!installEntries(prototype, snapshot, entries, methods)) return false;
    installed = true;
    return true;
}
bool install_native_screen_facade_methods(Object metadata) {
    Value prototype, snapshot, value;
    if (!get(metadata, "prototype", prototype) || !prototype->IsObject() || prototype->IsProxy() || !get(metadata, "descriptors", snapshot) || !snapshot->IsObject()) return false;
    const char* fields[]{"adapter", "settings", "legacyCC", "error", "warn", "warnID", "getError"};
    se::Value* targets[]{&facadeAdapter, &facadeSettings, &facadeLegacy, &facadeError, &facadeWarn, &facadeWarnID, &facadeGetError};
    for (unsigned i = 0; i < 7; ++i) {
        if (!get(metadata, fields[i], value) || !value->IsObject()) return false;
        root(value, *targets[i]);
    }
    return installEntries(prototype, snapshot, facadeEntries, facadeMethods);
}
#else
bool register_native_screen_adapter_methods() { return true; }
#endif
