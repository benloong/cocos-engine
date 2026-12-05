/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeScreenAdapter.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <array>
    #include <cmath>
    #include <limits>
    #include <string>
    #include <utility>
    #include <vector>
    #include "2d/framework/Canvas.h"
    #include "2d/framework/Widget.h"
    #include "bindings/auto/jsb_2d_auto.h"
    #include "bindings/auto/jsb_scene_auto.h"
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativeCallbackStorage.h"
    #include "bindings/manual/NativeCallbackTarget.h"
    #include "bindings/manual/NativePointerMethods.h"
    #include "core/Director.h"
    #include "core/Root.h"
    #include "core/ViewLayout.h"
    #include "core/scene-graph/Node.h"
    #include "core/scene-graph/Scene.h"
    #include "platform/interfaces/modules/Device.h"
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
enum ViewMethod {
    V_INIT,
    V_RESIZE,
    V_CALLBACK,
    V_UPDATE_POLICY,
    V_SET_POLICY,
    V_DESIGN,
    V_GET_DESIGN,
    V_REAL,
    V_VIEWPORT,
    V_SCALE_X,
    V_SCALE_Y,
    V_RATIO,
    V_UI,
    V_ADAPT,
    V_GET_VISIBLE,
    V_COUNT
};
std::array<se::Value, V_COUNT> viewMethods;
se::Value viewScreen, viewAdapter, viewSettings, viewLegacy, viewVisible, viewSize, viewPolicy, viewSingleton, viewError, viewAssert;
bool viewEditor{false};
enum PolicyMethod {
    P_CONTAINER_PRE,
    P_CONTAINER_APPLY,
    P_CONTAINER_POST,
    P_CANVAS,
    P_STRATEGY,
    P_CONTENT_PRE,
    P_CONTENT_APPLY,
    P_CONTENT_POST,
    P_BUILD,
    P_EQUAL,
    P_PROPORTIONAL,
    P_EXACT,
    P_SHOW,
    P_BORDER,
    P_HEIGHT,
    P_WIDTH,
    P_CANVAS_SIZE,
    P_PRE,
    P_APPLY,
    P_POST,
    P_SET_CONTAINER,
    P_SET_CONTENT,
    P_GET_CONTENT,
    P_VISIBLE,
    P_ROOT,
    P_COUNT
};
std::array<se::Value, P_COUNT> policyMethods;
se::Value policyRect;
enum WidgetMethod { W_INIT,
                    W_ADD,
                    W_REMOVE,
                    W_RESIZED,
                    W_REFRESH,
                    W_ALIGN,
                    W_OFFSETS,
                    W_ALIGN_GET,
                    W_ALIGN_SET,
                    W_ORDER_GET,
                    W_ORDER_SET,
                    W_SETUP,
                    W_COUNT };
std::array<se::Value, W_COUNT> widgetMethods;
se::Value widgetManager, widgetView, widgetScreen, widgetVisible, widgetOperation, widgetInstall, functionCall;
se::Value sizeClass, valueType, orientations, warn, warnID, reflectGet, reflectSet, reflectConstruct, reflectPrototype;
se::Value deviceRatio, mathAbs, mathRound, rootResize;
struct ResizeProjection {
    se::Value window;
    se::Value screen;
    se::Value canvas;
    se::Value viewport;
    se::Value visible;
    std::array<se::Value, 9> visiblePoints;
};
ResizeProjection resizeProjection;
constexpr const char* visiblePointNames[]{"bottomLeft", "bottom", "bottomRight", "left", "center", "right", "topLeft", "top", "topRight"};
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
bool ownDescriptor(Object object, const char* name, Value& descriptor) {
    return object->GetOwnPropertyDescriptor(context(), key(name)).ToLocal(&descriptor);
}
bool own(Object object, const char* name, Value& result) {
    Value descriptor;
    if (!ownDescriptor(object, name, descriptor)) return false;
    result = undefined();
    return !descriptor->IsObject() || get(object, name, result);
}
bool canDefineFreshField(Object owner, const char* name) {
    for (Value prototype = owner->GetPrototype(); prototype->IsObject(); prototype = prototype.As<v8::Object>()->GetPrototype()) {
        if (prototype->IsProxy()) return false;
        Value descriptor;
        if (!ownDescriptor(prototype.As<v8::Object>(), name, descriptor) || !descriptor->IsUndefined()) return false;
    }
    return true;
}
bool set(Value owner, const char* name, Value value, bool fresh = false) {
    Object object;
    if (!owner->ToObject(context()).ToLocal(&object)) return false;
    // Ordinary numeric fields can use the existing se data write. Keep
    // strict Set for accessors, proxies, and alternative constructors.
    if (value->IsNumber() && owner->IsObject() && !object->IsProxy()) {
        Value descriptor, writable;
        if (!ownDescriptor(object, name, descriptor)) return false;
        if (descriptor->IsObject() && !own(descriptor.As<v8::Object>(), "writable", writable)) return false;
        const bool existing = !writable.IsEmpty() && writable->IsTrue();
        const bool create = fresh && descriptor->IsUndefined() && canDefineFreshField(object, name);
        if (existing || create) {
            Value enumerable = v8::True(isolate()), configurable = enumerable;
            if (existing && (!get(descriptor, "enumerable", enumerable) || !get(descriptor, "configurable", configurable))) return false;
            se::Value receiver, current;
            se::internal::jsToSeValue(isolate(), owner, &receiver);
            se::internal::jsToSeValue(isolate(), value, &current);
            if (receiver.toObject()->defineOwnProperty(name, current, true, enumerable->IsTrue(), configurable->IsTrue())) return true;
            if (existing) return false;
        }
    }
    // Object::Set follows the API's non-throwing assignment mode. Reflect.set
    // exposes [[Set]] failure so class methods keep strict assignment errors.
    Value args[]{object, key(name), value, owner}, result;
    return js(reflectSet).As<v8::Function>()->Call(context(), undefined(), 4, args).ToLocal(&result) && (result->IsTrue() || fail("Cannot assign screen field"));
}
bool run(Method method, Value owner, const std::vector<Value>& args, Value& result);
bool runFacade(Facade method, Value owner, const std::vector<Value>& args, Value& result);
bool runView(ViewMethod method, Value owner, const std::vector<Value>& args, Value& result);
bool runPolicy(PolicyMethod method, Value owner, const std::vector<Value>& args, Value& result);
bool runWidget(WidgetMethod method, const std::vector<Value>& args, Value& result);
bool data(Value owner, const char* name, Value& result, bool getter = false);

bool getResizeData(const se::Value& owner, const char* name, se::Value& value) {
    Value member;
    if (!owner.isObject() || !data(js(owner), name, member)) return false;
    se::internal::jsToSeValue(isolate(), member, &value);
    return true;
}

void writeResizeMetric(const se::Value& target, const char* name, double value) {
    if (target.isObject() && !target.toObject()->isProxy()) {
        target.toObject()->defineOwnProperty(name, se::Value(value));
    }
}

void writeResizeSize(const se::Value& target, double width, double height) {
    writeResizeMetric(target, "width", width);
    writeResizeMetric(target, "height", height);
}

void captureResizeView(Value owner) {
    se::Value receiver;
    se::internal::jsToSeValue(isolate(), owner, &receiver);
    if (!receiver.isObject() || !viewSingleton.isObject() || !receiver.toObject()->strictEquals(viewSingleton.toObject())) return;

    auto* director = cc::Director::getInstance();
    director->setViewResizePolicy(cc::ViewScaleMode::SHOW_ALL, 0, 0);
    se::Value selected, design, width, height;
    if (!getResizeData(receiver, "_resolutionPolicy", selected) || !selected.isObject() ||
        !getResizeData(receiver, "_designResolutionSize", design) ||
        !getResizeData(design, "width", width) || !width.isNumber() ||
        !getResizeData(design, "height", height) || !height.isNumber() ||
        !getResizeData(receiver, "_viewportRect", resizeProjection.viewport) ||
        !getResizeData(receiver, "_visibleRect", resizeProjection.visible)) return;

    constexpr std::pair<const char*, cc::ViewScaleMode> modes[]{
        {"_rpExactFit", cc::ViewScaleMode::EXACT_FIT}, {"_rpNoBorder", cc::ViewScaleMode::NO_BORDER},
        {"_rpShowAll", cc::ViewScaleMode::SHOW_ALL}, {"_rpFixedHeight", cc::ViewScaleMode::FIXED_HEIGHT},
        {"_rpFixedWidth", cc::ViewScaleMode::FIXED_WIDTH},
    };
    for (const auto& [name, mode] : modes) {
        se::Value policy;
        if (getResizeData(receiver, name, policy) && policy.isObject() && selected.toObject()->strictEquals(policy.toObject())) {
            director->setViewResizePolicy(mode, width.toDouble(), height.toDouble());
            return;
        }
    }
}
bool call(Value owner, Value method, const std::vector<Value>& args, Value& result) {
    bool handled;
    if (!invoke_native_window_method(owner, method, args, result, handled)) return false;
    if (handled) return true;
    if (!invoke_native_callback_method(owner, method, args, result, handled)) return false;
    if (handled) return true;
    for (unsigned i = 0; i < COUNT; ++i)
        if (methods[i].isObject() && method->StrictEquals(js(methods[i]))) return run(static_cast<Method>(i), owner, args, result);
    for (unsigned i = 0; i < F_COUNT; ++i)
        if (facadeMethods[i].isObject() && method->StrictEquals(js(facadeMethods[i]))) return runFacade(static_cast<Facade>(i), owner, args, result);
    for (unsigned i = 0; i < V_COUNT; ++i)
        if (viewMethods[i].isObject() && method->StrictEquals(js(viewMethods[i]))) return runView(static_cast<ViewMethod>(i), owner, args, result);
    for (unsigned i = 0; i < P_COUNT; ++i)
        if (policyMethods[i].isObject() && method->StrictEquals(js(policyMethods[i]))) return runPolicy(static_cast<PolicyMethod>(i), owner, args, result);
    if (!method->IsFunction()) return fail("Screen method is not callable");
    if (!project_native_callback_storage(owner)) return false;
    for (const auto& value : args)
        if (!project_native_callback_storage(value)) return false;
    return method.As<v8::Function>()->Call(context(), owner, static_cast<int>(args.size()), const_cast<Value*>(args.data())).ToLocal(&result);
}
bool invoke(Value owner, const char* name, const std::vector<Value>& args, Value& result) {
    Value method;
    return get(owner, name, method) && call(owner, method, args, result);
}
bool resizeRoot(Value owner, Value width, Value height, Value windowId) {
    Value method, ignored;
    if (!get(owner, "resize", method)) return false;
    if (rootResize.isObject()) {
        se::Value selected;
        se::internal::jsToSeValue(isolate(), method, &selected);
        if (selected.isObject() && selected.toObject()->strictEquals(rootResize.toObject())) {
            se::Value receiver;
            se::internal::jsToSeValue(isolate(), owner, &receiver);
            auto* wrapper = receiver.isObject() ? receiver.toObject() : nullptr;
            if (wrapper && wrapper->_getClass() == __jsb_cc_Root_class && wrapper->getPrivateData()) {
                std::array<uint32_t, 3> dimensions{};
                const std::array<Value, 3> arguments{width, height, windowId};
                for (size_t i = 0; i < arguments.size(); ++i) {
                    se::Value entry;
                    se::internal::jsToSeValue(isolate(), arguments[i], &entry);
                    if (!entry.isNumber()) return call(owner, method, {width, height, windowId}, ignored);
                    const double number = entry.toDouble();
                    if (!(number >= 0 && number <= std::numeric_limits<uint32_t>::max() && std::trunc(number) == number)) {
                        return call(owner, method, {width, height, windowId}, ignored);
                    }
                    dimensions[i] = static_cast<uint32_t>(number);
                }
                static_cast<cc::Root*>(wrapper->getPrivateData())->resize(dimensions[0], dimensions[1], dimensions[2]);
                return true;
            }
        }
    }
    return call(owner, method, {width, height, windowId}, ignored);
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
    Value parent;
    if (constructor->IsProxy()) {
        Value inputs[]{constructor};
        if (!js(reflectPrototype).As<v8::Function>()->Call(context(), undefined(), 1, inputs).ToLocal(&parent)) return false;
    } else
        parent = constructor.As<v8::Object>()->GetPrototype();
    const bool fresh = parent->StrictEquals(js(valueType));
    if (fresh) {
        Value prototype;
        if (!get(constructor, "prototype", prototype)) return false;
        const auto object = v8::Object::New(isolate());
        if (prototype->IsObject() && !object->SetPrototype(context(), prototype).FromMaybe(false)) return false;
        result = object;
    } else if (!construct(parent, {}, result, constructor))
        return false;
    if ((width->IsObject() && !width.As<v8::Object>()->IsCallable()) || width->IsNull()) {
        Value value;
        return get(width, "width", value) && set(result, "width", value, fresh) && get(width, "height", value) && set(result, "height", value, fresh);
    }
    return set(result, "width", width->BooleanValue(isolate()) ? width : Value(v8::Integer::New(isolate(), 0)), fresh) &&
           set(result, "height", height->BooleanValue(isolate()) ? height : Value(v8::Integer::New(isolate(), 0)), fresh);
}
bool device(const char* name, Value& result) {
    Value ns, owner, method;
    if (!get(context()->Global(), "jsb", ns) || !get(ns, "device", owner) || !get(owner, name, method)) return false;
    if (deviceRatio.isObject() && method->StrictEquals(js(deviceRatio))) {
        result = v8::Number::New(isolate(), cc::Device::getDevicePixelRatio());
        return true;
    }
    return call(owner, method, {}, result);
}
bool windowField(const char* name, Value& result) {
    Value ns, window;
    return get(context()->Global(), "jsb", ns) && get(ns, "window", window) && get(window, name, result);
}
bool evaluateMath(Value math, Value method, Value value, Value& result) {
    if (value->IsNumber()) {
        const double number = value.As<v8::Number>()->Value();
        if (mathAbs.isObject() && method->StrictEquals(js(mathAbs))) {
            result = v8::Number::New(isolate(), std::abs(number));
            return true;
        }
        if (mathRound.isObject() && method->StrictEquals(js(mathRound))) {
            double rounded;
            // Match Math.round, including negative zero and half ties.
            const double fraction = std::modf(number, &rounded);
            if (fraction >= 0.5) {
                ++rounded;
            } else if (fraction < -0.5) {
                --rounded;
            }
            result = v8::Number::New(isolate(), rounded);
            return true;
        }
    }
    return call(math, method, {value}, result);
}
bool round(Value value, Value& result) {
    Value math, method;
    return get(context()->Global(), "Math", math) && get(math, "round", method) && evaluateMath(math, method, value, result);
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
bool positive(Value value, bool& result) {
    int order;
    bool unordered;
    if (!compare_native_pointer_values(value, v8::Integer::New(isolate(), 0), order, unordered)) return false;
    result = !unordered && order > 0;
    return true;
}
bool syncVisible(Value owner) {
    Value rectangle, value, selected, ignored;
    for (const char* field : {"width", "height"})
        if (!get(owner, "_visibleRect", rectangle) || !get(rectangle, field, value) || !set(js(viewSize), field, value)) return false;
    return !js(viewVisible)->BooleanValue(isolate()) || (get(js(viewVisible), "init", selected) && get(owner, "_visibleRect", rectangle) && call(js(viewVisible), selected, {rectangle}, ignored));
}
bool runView(ViewMethod method, Value owner, const std::vector<Value>& args, Value& result) {
    const auto arg = [&](size_t i) { return i < args.size() ? args[i] : undefined(); };
    result = undefined();
    Value value, selected, width, height, policy, rectangle, viewport, visible, item, scale, ignored;
    if (method == V_RESIZE) return set(js(viewAdapter), "handleResizeEvent", arg(0));
    if (method == V_CALLBACK) return (!arg(0)->IsFunction() && !arg(0)->IsNullOrUndefined()) || set(owner, "_resizeCallback", arg(0));
    if (method == V_VIEWPORT || method == V_SCALE_X || method == V_SCALE_Y) return get(owner, method == V_VIEWPORT ? "_viewportRect" : method == V_SCALE_X ? "_scaleX"
                                                                                                                                                           : "_scaleY",
                                                                                       result);
    if (method == V_RATIO) return get(js(viewAdapter), "devicePixelRatio", result);
    if (method == V_REAL) return invoke(owner, "setDesignResolutionSize", {arg(0), arg(1), arg(2)}, ignored);
    if (method == V_GET_DESIGN) return get(owner, "_designResolutionSize", rectangle) && get(rectangle, "width", width) && get(owner, "_designResolutionSize", rectangle) && get(rectangle, "height", height) && size(width, height, result);
    if (method == V_GET_VISIBLE) return get(owner, "_visibleRect", rectangle) && get(rectangle, "width", width) && get(owner, "_visibleRect", rectangle) && get(rectangle, "height", height) && size(width, height, result);
    if (method == V_UI) {
        if (!get(owner, "_viewportRect", viewport)) return false;
        for (const char* field : {"x", "y"})
            if (!get(arg(0), field, value) || !get(viewport, field, item) || !subtract_native_pointer_values(value, item, value) || !get(owner, field[0] == 'x' ? "_scaleX" : "_scaleY", scale) || !divide_native_pointer_values(value, scale, value) || !set(arg(0), field, value)) return false;
        return true;
    }
    if (method == V_UPDATE_POLICY) {
        const auto type = js(viewPolicy);
        const auto instance = arg(0)->InstanceOf(context(), type.As<v8::Object>());
        if (instance.IsNothing()) return false;
        if (instance.FromJust()) return set(owner, "_resolutionPolicy", arg(0));
        const char* constants[]{"EXACT_FIT", "SHOW_ALL", "NO_BORDER", "FIXED_HEIGHT", "FIXED_WIDTH"};
        const char* fields[]{"_rpExactFit", "_rpShowAll", "_rpNoBorder", "_rpFixedHeight", "_rpFixedWidth"};
        for (unsigned i = 0; i < 5; ++i) {
            if (!get(type, constants[i], value)) return false;
            if (arg(0)->StrictEquals(value) && (!get(owner, fields[i], value) || !set(owner, "_resolutionPolicy", value))) return false;
        }
        return true;
    }
    if (method == V_SET_POLICY) {
        const auto view = js(viewSingleton);
        if (!invoke(owner, "_updateResolutionPolicy", {arg(0)}, ignored) || !invoke(view, "getDesignResolutionSize", {}, rectangle) || !get(view, "setDesignResolutionSize", selected) || !get(rectangle, "width", width) || !get(rectangle, "height", height)) return false;
        return call(view, selected, {width, height, arg(0)}, ignored);
    }
    if (method == V_INIT) {
        if (!get(js(viewScreen), "windowSize", rectangle) || !get(rectangle, "width", width) || !get(rectangle, "height", height)) return false;
        for (const char* field : {"_designResolutionSize", "_viewportRect", "_visibleRect"})
            if (!get(owner, field, value) || !set(value, "width", width) || !get(owner, field, value) || !set(value, "height", height)) return false;
        if (!syncVisible(owner)) return false;
        if (!viewEditor) {
            if (!invoke(owner, "resizeWithBrowserSize", {v8::True(isolate())}, ignored) || !invoke(js(viewSettings), "querySettings", {key("screen"), key("designResolution")}, rectangle)) return false;
            if (rectangle->BooleanValue(isolate())) {
                if (!get(owner, "setDesignResolutionSize", selected) || !get(context()->Global(), "Number", value) || !get(rectangle, "width", item) || !call(undefined(), value, {item}, width) || !get(context()->Global(), "Number", value) || !get(rectangle, "height", item) || !call(undefined(), value, {item}, height) || !get(rectangle, "policy", policy)) return false;
                if (!policy->BooleanValue(isolate()) && !get(js(viewPolicy), "FIXED_HEIGHT", policy)) return false;
                if (!call(owner, selected, {width, height, policy}, ignored)) return false;
            }
        }
        for (const char* name : {"window-resize", "fullscreen-change"})
            if (!get(js(viewScreen), "on", selected) || !get(owner, "_updateAdaptResult", value) || !call(js(viewScreen), selected, {key(name), value, owner}, ignored)) return false;
        captureResizeView(owner);
        return true;
    }
    if (method == V_ADAPT) {
        const auto id = arg(2);
        const auto windowId = id->IsUndefined() || id->StrictEquals(v8::Integer::New(isolate(), 0))
            ? Value(v8::Integer::New(isolate(), 1)) : id;
        if (!get(js(viewLegacy), "director", value) || !get(value, "root", value) ||
            !resizeRoot(value, arg(0), arg(1), windowId) ||
            !get(owner, "_designResolutionSize", rectangle) || !get(rectangle, "width", width) || !get(rectangle, "height", height)) return false;
        bool valid;
        if (!positive(arg(0), valid) || (valid && !positive(arg(1), valid))) return false;
        if (valid) {
            if (!get(owner, "setDesignResolutionSize", selected) || !get(owner, "_resolutionPolicy", policy) || !call(owner, selected, {width, height, policy}, ignored)) return false;
        } else if (!call(undefined(), js(viewAssert), {v8::False(isolate()), key("_updateAdaptResult Invalid size.")}, ignored))
            return false;
        if (!invoke(owner, "emit", {key("canvas-resize")}, ignored) || !get(owner, "_resizeCallback", value)) return false;
        return !value->BooleanValue(isolate()) || invoke(owner, "_resizeCallback", {}, ignored);
    }
    bool valid;
    if (!positive(arg(0), valid) || (valid && !positive(arg(1), valid))) return false;
    if (!valid) return call(undefined(), js(viewError), {v8::Integer::New(isolate(), 2200)}, ignored);
    if (!invoke(owner, "_updateResolutionPolicy", {arg(2)}, ignored) || !get(owner, "_resolutionPolicy", policy)) return false;
    if (policy->BooleanValue(isolate()) && !invoke(policy, "preApply", {owner}, ignored)) return false;
    if (!get(owner, "_designResolutionSize", rectangle) || !set(rectangle, "width", arg(0)) || !get(owner, "_designResolutionSize", rectangle) || !set(rectangle, "height", arg(1)) || !get(policy, "apply", selected) || !get(owner, "_designResolutionSize", rectangle) || !call(policy, selected, {owner, rectangle}, value)) return false;
    if (!get(value, "scale", scale)) return false;
    if (scale->BooleanValue(isolate())) {
        if (!get(value, "scale", scale) || !get(scale, "length", item)) return false;
        if (item->StrictEquals(v8::Integer::New(isolate(), 2)))
            for (const char* field : {"_scaleX", "_scaleY"})
                if (!get(value, "scale", scale) || !get(scale, field[6] == 'X' ? "0" : "1", item) || !set(owner, field, item)) return false;
    }
    if (!get(value, "viewport", item)) return false;
    if (item->BooleanValue(isolate())) {
        if (!get(owner, "_viewportRect", viewport) || !get(owner, "_visibleRect", visible) || !get(value, "viewport", rectangle)) return false;
        for (const char* field : {"x", "y", "width", "height"})
            if (!get(rectangle, field, item) || !set(viewport, field, item)) return false;
        if (!set(visible, "x", v8::Integer::New(isolate(), 0)) || !set(visible, "y", v8::Integer::New(isolate(), 0))) return false;
        for (const char* field : {"width", "height"})
            if (!get(rectangle, field, item) || !get(owner, field[0] == 'w' ? "_scaleX" : "_scaleY", scale) || !divide_native_pointer_values(item, scale, item) || !set(visible, field, item)) return false;
    }
    if (!invoke(policy, "postApply", {owner}, ignored) || !syncVisible(owner)) return false;
    captureResizeView(owner);
    return invoke(owner, "emit", {key("design-resolution-changed")}, ignored);
}
bool arrayPair(Value a, Value b, Value& result) {
    const auto array = v8::Array::New(isolate(), 2);
    if (!array->CreateDataProperty(context(), 0, a).FromMaybe(false) || !array->CreateDataProperty(context(), 1, b).FromMaybe(false)) return false;
    result = array;
    return true;
}
bool rectangle(Value x, Value y, Value width, Value height, Value& result) {
    const auto constructor = js(policyRect);
    Value parent;
    if (constructor->IsProxy()) {
        Value inputs[]{constructor};
        if (!js(reflectPrototype).As<v8::Function>()->Call(context(), undefined(), 1, inputs).ToLocal(&parent)) return false;
    } else
        parent = constructor.As<v8::Object>()->GetPrototype();
    const bool fresh = parent->StrictEquals(js(valueType));
    if (fresh) {
        Value prototype;
        if (!get(constructor, "prototype", prototype)) return false;
        const auto object = v8::Object::New(isolate());
        if (prototype->IsObject() && !object->SetPrototype(context(), prototype).FromMaybe(false)) return false;
        result = object;
    } else if (!construct(parent, {}, result, constructor))
        return false;
    const char* fields[]{"x", "y", "width", "height"};
    Value values[]{x, y, width, height};
    const bool object = (x->IsObject() && !x->IsFunction()) || x->IsNull();
    for (unsigned i = 0; i < 4; ++i) {
        Value value;
        if (object) {
            if (!get(x, fields[i], value)) return false;
        } else
            value = values[i]->BooleanValue(isolate()) ? values[i] : Value(v8::Integer::New(isolate(), 0));
        if (!set(result, fields[i], value, fresh)) return false;
    }
    return true;
}
bool mathDifference(const char* name, Value a, Value b, bool half, Value& result) {
    Value math, method, value;
    return get(context()->Global(), "Math", math) && get(math, name, method) && subtract_native_pointer_values(a, b, value) && (!half || divide_native_pointer_values(value, v8::Integer::New(isolate(), 2), value)) && evaluateMath(math, method, value, result);
}
bool runVisible(Value owner, Value rectangle) {
    Value width, height, left, bottom, top, right;
    if (!get(rectangle, "width", width) || !set(owner, "width", width) || !get(rectangle, "height", height) || !set(owner, "height", height) || !get(rectangle, "x", left) || !get(rectangle, "y", bottom) || !add_native_pointer_values(bottom, height, top) || !add_native_pointer_values(left, width, right)) return false;
    struct Assignment {
        const char* point;
        const char* axis;
        Value value;
        bool center;
    };
    const Assignment assignments[]{
        {"topLeft", "x", left, false}, {"topLeft", "y", top, false}, {"topRight", "x", right, false}, {"topRight", "y", top, false}, {"top", "x", left, true}, {"top", "y", top, false}, {"bottomLeft", "x", left, false}, {"bottomLeft", "y", bottom, false}, {"bottomRight", "x", right, false}, {"bottomRight", "y", bottom, false}, {"bottom", "x", left, true}, {"bottom", "y", bottom, false}, {"center", "x", left, true}, {"center", "y", bottom, true}, {"left", "x", left, false}, {"left", "y", bottom, true}, {"right", "x", right, false}, {"right", "y", bottom, true}};
    for (const auto& assignment : assignments) {
        Value target, value = assignment.value, half;
        if (!get(owner, assignment.point, target)) return false;
        if (assignment.center && (!divide_native_pointer_values(assignment.axis[0] == 'x' ? width : height, v8::Integer::New(isolate(), 2), half) || !add_native_pointer_values(value, half, value))) return false;
        if (!set(target, assignment.axis, value)) return false;
    }
    return true;
}
bool calculateBuiltinViewLayout(PolicyMethod method, Value design, Value width, Value height, cc::ViewLayout& layout) {
    static constexpr cc::ViewScaleMode modes[]{
        cc::ViewScaleMode::EXACT_FIT, cc::ViewScaleMode::SHOW_ALL, cc::ViewScaleMode::NO_BORDER,
        cc::ViewScaleMode::FIXED_HEIGHT, cc::ViewScaleMode::FIXED_WIDTH,
    };
    if (method < P_EXACT || method > P_WIDTH || !width->IsNumber() || !height->IsNumber()) return false;

    // Accessors and numeric coercion stay on the public policy path.
    Value designWidth = width;
    Value designHeight = height;
    if ((method != P_HEIGHT && (!data(design, "width", designWidth) || !designWidth->IsNumber())) ||
        (method != P_WIDTH && (!data(design, "height", designHeight) || !designHeight->IsNumber()))) return false;

    const double w = width.As<v8::Number>()->Value();
    const double h = height.As<v8::Number>()->Value();
    const double dw = designWidth.As<v8::Number>()->Value();
    const double dh = designHeight.As<v8::Number>()->Value();
    if (w <= 0 || h <= 0 || dw <= 0 || dh <= 0 ||
        !std::isfinite(w) || !std::isfinite(h) || !std::isfinite(dw) || !std::isfinite(dh)) return false;
    layout = cc::calculateViewLayout(modes[method - P_EXACT], w, h, dw, dh);
    return true;
}
bool runPolicy(PolicyMethod method, Value owner, const std::vector<Value>& args, Value& result) {
    const auto arg = [&](size_t i) { return i < args.size() ? args[i] : undefined(); };
    result = undefined();
    Value value, width, height, contentWidth, contentHeight, designWidth, designHeight, scaleX, scaleY, scale, selected, viewport, ignored;
    if (method == P_CONTAINER_PRE || method == P_CONTAINER_APPLY || method == P_CONTAINER_POST || method == P_CONTENT_PRE || method == P_CONTENT_POST) return true;
    if (method == P_STRATEGY || method == P_GET_CONTENT) return get(owner, method == P_STRATEGY ? "_strategy" : "_contentStrategy", result);
    if (method == P_SET_CONTAINER || method == P_SET_CONTENT) return set(owner, method == P_SET_CONTAINER ? "_containerStrategy" : "_contentStrategy", arg(0));
    if (method == P_CANVAS_SIZE) return get(js(viewScreen), "windowSize", result);
    if (method == P_PRE || method == P_POST) return get(owner, "_contentStrategy", value) && invoke(value, method == P_PRE ? "preApply" : "postApply", {arg(0)}, ignored);
    if (method == P_APPLY) return get(owner, "_containerStrategy", value) && invoke(value, "apply", {arg(0), arg(1)}, ignored) && get(owner, "_contentStrategy", value) && invoke(value, "apply", {arg(0), arg(1)}, result);
    if (method == P_EQUAL || method == P_PROPORTIONAL) return set(js(viewAdapter), "isProportionalToFrame", v8::Boolean::New(isolate(), method == P_PROPORTIONAL)) && invoke(owner, "_setupCanvas", {}, ignored);
    if (method == P_CANVAS) {
        if (!get(js(viewLegacy), "game", value) || !get(value, "canvas", value)) return false;
        if (!value->BooleanValue(isolate())) return true;
        if (!get(js(viewScreen), "windowSize", viewport)) return false;
        for (const char* field : {"width", "height"}) {
            if (!get(value, field, width) || !get(viewport, field, height)) return false;
            if (!width->StrictEquals(height) && (!get(viewport, field, height) || !set(value, field, height))) return false;
        }
        return true;
    }
    if (method == P_VISIBLE) return runVisible(owner, arg(0));
    if (method == P_ROOT) return get(owner, "_root", result);
    if (method == P_CONTENT_APPLY) {
        const auto object = v8::Object::New(isolate());
        if (!arrayPair(v8::Integer::New(isolate(), 1), v8::Integer::New(isolate(), 1), value) || !object->CreateDataProperty(context(), key("scale"), value).FromMaybe(false)) return false;
        result = object;
        return true;
    }
    if (method == P_BUILD) {
        width = arg(2);
        height = arg(3);
        for (unsigned i = 0; i < 2; ++i) {
            int order;
            bool unordered;
            if (!mathDifference("abs", arg(i), i ? height : width, false, value) || !compare_native_pointer_values(value, v8::Integer::New(isolate(), 2), order, unordered)) return false;
            if (!unordered && order < 0) (i ? height : width) = arg(i);
        }
        if (!mathDifference("round", arg(0), width, true, contentWidth) || !mathDifference("round", arg(1), height, true, contentHeight) || !rectangle(contentWidth, contentHeight, width, height, viewport) || !get(owner, "_result", result) || !arrayPair(arg(4), arg(5), value)) return false;
        return set(result, "scale", value) && set(result, "viewport", viewport);
    }
    if (!get(js(viewScreen), "windowSize", value) || !get(value, "width", width) || !get(value, "height", height)) return false;
    cc::ViewLayout builtinLayout{};
    if (calculateBuiltinViewLayout(method, arg(1), width, height, builtinLayout)) {
        return invoke(owner, "_buildResult", {width, height, v8::Number::New(isolate(), builtinLayout.contentWidth),
                          v8::Number::New(isolate(), builtinLayout.contentHeight), v8::Number::New(isolate(), builtinLayout.scaleX),
                          v8::Number::New(isolate(), builtinLayout.scaleY)}, result);
    }
    contentWidth = width;
    contentHeight = height;
    if (method == P_HEIGHT || method == P_WIDTH) {
        if (!get(arg(1), method == P_HEIGHT ? "height" : "width", value) || !divide_native_pointer_values(method == P_HEIGHT ? height : width, value, scale)) return false;
        scaleX = scaleY = scale;
    } else if (method == P_EXACT) {
        if (!get(arg(1), "width", value) || !divide_native_pointer_values(width, value, scaleX) || !get(arg(1), "height", value) || !divide_native_pointer_values(height, value, scaleY)) return false;
    } else {
        if (!get(arg(1), "width", designWidth) || !get(arg(1), "height", designHeight) || !divide_native_pointer_values(width, designWidth, scaleX) || !divide_native_pointer_values(height, designHeight, scaleY)) return false;
        int order;
        bool unordered;
        if (!compare_native_pointer_values(scaleX, scaleY, order, unordered)) return false;
        const bool horizontal = (!unordered && order < 0) == (method == P_SHOW);
        scale = horizontal ? scaleX : scaleY;
        if (horizontal) {
            if (!multiply_native_pointer_values(designHeight, scale, contentHeight)) return false;
        } else if (!multiply_native_pointer_values(designWidth, scale, contentWidth))
            return false;
        scaleX = scaleY = scale;
    }
    return invoke(owner, "_buildResult", {width, height, contentWidth, contentHeight, scaleX, scaleY}, result);
}
bool widgetDispatch(const char* operation, const std::vector<Value>& args, Value& result) {
    Value ns, type, method;
    if (!get(context()->Global(), "jsb", ns) || !get(ns, "Director", type) || !get(type, "_widgetManager", method)) return false;
    if (widgetOperation.isObject() && method->StrictEquals(js(widgetOperation))) {
        auto* director = cc::Director::getInstance();
        auto& manager = director->getWidgets();
        const std::string command(operation);
        result = undefined();
        if (command == "metrics" && args.size() == 4) {
            bool numbers = true;
            for (const auto& value : args) numbers = numbers && value->IsNumber();
            if (numbers) {
                manager.setVisibleRect(args[0].As<v8::Number>()->Value(), args[1].As<v8::Number>()->Value(), args[2].As<v8::Number>()->Value(), args[3].As<v8::Number>()->Value());
                return true;
            }
        } else if (command == "aligning" || command == "orderDirty") {
            if (args.size() == 1 && args[0]->IsBoolean()) {
                if (command == "aligning")
                    manager.setAligning(args[0]->IsTrue());
                else
                    manager.setOrderDirty(args[0]->IsTrue());
            }
            result = v8::Boolean::New(isolate(), command == "aligning" ? manager.isAligning() : manager.isOrderDirty());
            return true;
        } else if (command == "resize" && args.empty()) {
            manager.onResized(director->getScene());
            return true;
        } else if (!args.empty() && args[0]->IsObject() && !args[0]->IsProxy()) {
            se::Value value;
            se::internal::jsToSeValue(isolate(), args[0], &value);
            auto* object = value.toObject();
            auto* native = object->getPrivateData();
            const auto* cls = object->_getClass();
            if (native && (cls == __jsb_cc_Node_class || cls == __jsb_cc_Scene_class) && args.size() == 1 && (command == "align" || command == "resize")) {
                if (command == "align")
                    manager.updateAlignment(static_cast<cc::Node*>(native));
                else
                    manager.onResized(static_cast<cc::Node*>(native));
                return true;
            }
            if (native && cls == __jsb_cc_Widget_class) {
                auto* widget = static_cast<cc::Widget*>(native);
                if (args.size() == 1 && command == "add") {
                    manager.add(widget);
                    return true;
                }
                if (args.size() == 1 && command == "remove") {
                    manager.remove(widget);
                    return true;
                }
                if (args.size() == 2 && command == "offsets" && (args[1]->IsInt32() || args[1]->IsUint32())) {
                    widget->updateOffsetsToStayPut(args[1]->Uint32Value(context()).FromJust());
                    return true;
                }
            }
        }
    }
    auto values = args;
    values.insert(values.begin(), key(operation));
    return call(type, method, values, result);
}
bool widgetMetrics() {
    Value value, left, bottom, width, height, ignored;
    const auto visible = js(widgetVisible);
    return get(visible, "left", value) && get(value, "x", left) && get(visible, "bottom", value) && get(value, "y", bottom) && get(visible, "width", width) && get(visible, "height", height) && widgetDispatch("metrics", {left, bottom, width, height}, ignored);
}
bool installWidget(Value metadata) {
    const char* fields[]{"manager", "View", "screenAdapter", "visibleRect"};
    se::Value* roots[]{&widgetManager, &widgetView, &widgetScreen, &widgetVisible};
    Value value;
    for (unsigned i = 0; i < 4; ++i) {
        if (!get(metadata, fields[i], value) || !value->IsObject()) return false;
        root(value, *roots[i]);
    }
    const char* methods[]{"init", "add", "remove", "onResized", "refreshWidgetOnResized", "updateAlignment", "updateOffsetsToStayPut"};
    for (unsigned i = 0; i < 7; ++i)
        if (!set(js(widgetManager), methods[i], js(widgetMethods[i]))) return false;
    for (unsigned i = 0; i < 2; ++i) {
        v8::PropertyDescriptor property(js(widgetMethods[W_ALIGN_GET + i * 2]), js(widgetMethods[W_ALIGN_SET + i * 2]));
        property.set_configurable(true);
        property.set_enumerable(true);
        const auto defined = js(widgetManager).As<v8::Object>()->DefineProperty(context(), key(i ? "_nodesOrderDirty" : "isAligning"), property);
        if (defined.IsNothing()) return false;
        if (!defined.FromJust()) return fail("Cannot define Widget manager property");
    }
    return true;
}
bool runWidget(WidgetMethod method, const std::vector<Value>& args, Value& result) {
    const auto arg = [&](size_t i) { return i < args.size() ? args[i] : undefined(); };
    result = undefined();
    Value ns, type, selected, value, resized, ignored;
    if (method == W_SETUP) {
        if (args.size() == 1 && arg(0)->IsObject()) {
            if (!installWidget(arg(0))) return false;
            result = v8::True(isolate());
        } else {
            auto* director = cc::Director::getInstance();
            director->getWidgets().install(director->getEvents());
        }
        return true;
    }
    if (method == W_ALIGN_GET || method == W_ORDER_GET) return widgetDispatch(method == W_ALIGN_GET ? "aligning" : "orderDirty", {}, result);
    if (method == W_ALIGN_SET || method == W_ORDER_SET) return widgetDispatch(method == W_ALIGN_SET ? "aligning" : "orderDirty", {arg(0)}, ignored);
    if (method == W_ADD || method == W_REMOVE || method == W_REFRESH || method == W_ALIGN) return widgetDispatch(method == W_ADD ? "add" : method == W_REMOVE ? "remove"
                                                                                                                                       : method == W_ALIGN    ? "align"
                                                                                                                                                              : "resize",
                                                                                                                 {arg(0)}, ignored);
    if (method == W_OFFSETS) return widgetDispatch("offsets", {arg(0), arg(1)->BooleanValue(isolate()) ? arg(1) : Value(v8::Integer::New(isolate(), 0))}, ignored);
    if (!widgetMetrics()) return false;
    if (method == W_RESIZED) return widgetDispatch("resize", {}, ignored);
    if (!get(context()->Global(), "jsb", ns) || !get(ns, "Director", type) || !invoke(type, "_installNativeWidgets", {}, ignored)) return false;
    const auto manager = js(widgetManager);
    if (!get(js(widgetView), "instance", value) || !get(value, "on", selected) || !get(manager, "onResized", resized) || !call(value, selected, {key("design-resolution-changed"), resized, manager}, ignored) || !get(manager, "onResized", resized) || !invoke(resized, "bind", {manager}, resized)) return false;
    if (!get(js(widgetView), "instance", value) || !invoke(value, "on", {key("canvas-resize"), resized}, ignored)) return false;
    return invoke(js(widgetScreen), "on", {key("window-resize"), resized}, ignored);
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
    const bool ok = code < COUNT ? run(static_cast<Method>(code), args[1], values, result) : code < COUNT + F_COUNT                   ? runFacade(static_cast<Facade>(code - COUNT), args[1], values, result)
                                                                                         : code < COUNT + F_COUNT + V_COUNT           ? runView(static_cast<ViewMethod>(code - COUNT - F_COUNT), args[1], values, result)
                                                                                         : code < COUNT + F_COUNT + V_COUNT + P_COUNT ? runPolicy(static_cast<PolicyMethod>(code - COUNT - F_COUNT - V_COUNT), args[1], values, result)
                                                                                                                                      : runWidget(static_cast<WidgetMethod>(code - COUNT - F_COUNT - V_COUNT - P_COUNT), values, result);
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
const Entry viewEntries[]{
    {"init", "value", 0}, {"resizeWithBrowserSize", "value", 1}, {"setResizeCallback", "value", 1}, {"_updateResolutionPolicy", "value", 1}, {"setResolutionPolicy", "value", 1}, {"setDesignResolutionSize", "value", 3}, {"getDesignResolutionSize", "value", 0}, {"setRealPixelResolution", "value", 3}, {"getViewportRect", "value", 0}, {"getScaleX", "value", 0}, {"getScaleY", "value", 0}, {"getDevicePixelRatio", "value", 0}, {"_convertToUISpace", "value", 1}, {"_updateAdaptResult", "value", 3}, {"getVisibleSize", "value", 0}};
const Entry policyEntries[]{
    {"preApply", "value", 1}, {"apply", "value", 2}, {"postApply", "value", 1}, {"_setupCanvas", "value", 0}, {"strategy", "get", 0}, {"preApply", "value", 1}, {"apply", "value", 2}, {"postApply", "value", 1}, {"_buildResult", "value", 6}, {"apply", "value", 2}, {"apply", "value", 2}, {"apply", "value", 2}, {"apply", "value", 2}, {"apply", "value", 2}, {"apply", "value", 2}, {"apply", "value", 2}, {"canvasSize", "get", 0}, {"preApply", "value", 1}, {"apply", "value", 2}, {"postApply", "value", 1}, {"setContainerStrategy", "value", 1}, {"setContentStrategy", "value", 1}, {"getContentStrategy", "value", 0}, {"init", "value", 1}, {"root", "get", 0}};
const Entry widgetEntries[]{{"", "value", 0}, {"", "value", 1}, {"", "value", 1}, {"", "value", 0}, {"", "value", 1}, {"", "value", 1}, {"", "value", 2}, {"get", "value", 0}, {"set", "value", 1}, {"get", "value", 0}, {"set", "value", 1}, {"_installNativeWidgets", "value", 1}};
bool data(Value owner, const char* name, Value& result, bool getter) {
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
bool installEntries(Value prototype, Value snapshot, const Entry (&entries)[N], const std::array<se::Value, N>& functions, size_t first = 0, size_t count = N) {
    for (size_t i = first; i < first + count; ++i) {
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

void project_native_window_resize(double cssWidth, double cssHeight, const cc::ViewResize* layout) {
    if (!resizeProjection.window.isObject()) return;
    se::AutoHandleScope scope;
    for (const auto* name : {"innerWidth", "outerWidth", "clientWidth"}) writeResizeMetric(resizeProjection.window, name, cssWidth);
    for (const auto* name : {"innerHeight", "outerHeight", "clientHeight"}) writeResizeMetric(resizeProjection.window, name, cssHeight);
    writeResizeSize(resizeProjection.screen, cssWidth, cssHeight);
    writeResizeMetric(resizeProjection.screen, "availWidth", cssWidth);
    writeResizeMetric(resizeProjection.screen, "availHeight", cssHeight);
    writeResizeMetric(resizeProjection.canvas, "_width", cssWidth);
    writeResizeMetric(resizeProjection.canvas, "_height", cssHeight);

    if (!layout) return;
    writeResizeMetric(viewSingleton, "_scaleX", layout->scaleX);
    writeResizeMetric(viewSingleton, "_scaleY", layout->scaleY);
    writeResizeMetric(resizeProjection.viewport, "x", layout->viewportX);
    writeResizeMetric(resizeProjection.viewport, "y", layout->viewportY);
    writeResizeSize(resizeProjection.viewport, layout->viewportWidth, layout->viewportHeight);
    writeResizeMetric(resizeProjection.visible, "x", 0);
    writeResizeMetric(resizeProjection.visible, "y", 0);
    for (const auto* size : {&resizeProjection.visible, &viewSize, &viewVisible}) {
        writeResizeSize(*size, layout->visibleWidth, layout->visibleHeight);
    }
    for (size_t i = 0; i < resizeProjection.visiblePoints.size(); ++i) {
        writeResizeMetric(resizeProjection.visiblePoints[i], "x", layout->visibleWidth * (i % 3) * 0.5);
        writeResizeMetric(resizeProjection.visiblePoints[i], "y", layout->visibleHeight * (i / 3) * 0.5);
    }
}

bool invoke_native_window_method(Value owner, Value method, const std::vector<Value>& arguments, Value& result, bool& handled) {
    handled = false;
    Value target = method;
    const bool viaCall = functionCall.isObject() && method->StrictEquals(js(functionCall));
    if (viaCall) {
        target = owner;
    }
    for (unsigned i = 0; i < W_COUNT; ++i) {
        if (widgetMethods[i].isObject() && target->StrictEquals(js(widgetMethods[i]))) {
            handled = true;
            if (i == W_RESIZED) return runWidget(W_RESIZED, {}, result);
            const std::vector<Value> args = viaCall && !arguments.empty() ? std::vector<Value>(arguments.begin() + 1, arguments.end()) : arguments;
            return runWidget(static_cast<WidgetMethod>(i), args, result);
        }
    }
    // The installed onResized is an arrow: all bound this/arguments are ignored.
    // Inspecting V8's bound target does not invoke a user property or proxy trap.
    if (widgetMethods[W_RESIZED].isObject()) {
        while (target->IsFunction()) {
            target = target.As<v8::Function>()->GetBoundFunction();
            if (target->StrictEquals(js(widgetMethods[W_RESIZED]))) {
                handled = true;
                return runWidget(W_RESIZED, {}, result);
            }
        }
    }
    return true;
}
bool register_native_screen_adapter_methods() {
    Value reflect, value;
    if (!get(context()->Global(), "Reflect", reflect)) return false;
    for (const auto& pair : {std::make_pair("get", &reflectGet), std::make_pair("set", &reflectSet), std::make_pair("construct", &reflectConstruct), std::make_pair("getPrototypeOf", &reflectPrototype)}) {
        if (!get(reflect, pair.first, value)) return false;
        root(value, *pair.second);
    }
    Value ns, deviceClass, type, prototype;
    if (__jsb_cc_Root_proto) __jsb_cc_Root_proto->getProperty("resize", &rootResize);
    if (get(context()->Global(), "jsb", ns) && ns->IsObject() && get(ns, "Device", deviceClass) && deviceClass->IsObject() && get(deviceClass, "getDevicePixelRatio", value) && value->IsFunction()) root(value, deviceRatio);
    Value math;
    if (!get(context()->Global(), "Math", math) || !get(math, "abs", value) || !value->IsFunction()) return false;
    root(value, mathAbs);
    if (!get(math, "round", value) || !value->IsFunction()) return false;
    root(value, mathRound);
    if (!get(context()->Global(), "Function", type) || !get(type, "prototype", prototype) || !get(prototype, "call", value)) return false;
    root(value, functionCall);
    if (!get(context()->Global(), "jsb", ns) || !get(ns, "Director", type) || !get(type, "_widgetManager", value)) return false;
    root(value, widgetOperation);
    if (!get(type, "_installNativeWidgets", value)) return false;
    root(value, widgetInstall);
    for (unsigned i = 0; i < COUNT + F_COUNT + V_COUNT + P_COUNT + W_COUNT; ++i) {
        const auto& entry = i < COUNT ? entries[i] : i < COUNT + F_COUNT                   ? facadeEntries[i - COUNT]
                                                 : i < COUNT + F_COUNT + V_COUNT           ? viewEntries[i - COUNT - F_COUNT]
                                                 : i < COUNT + F_COUNT + V_COUNT + P_COUNT ? policyEntries[i - COUNT - F_COUNT - V_COUNT]
                                                                                           : widgetEntries[i - COUNT - F_COUNT - V_COUNT - P_COUNT];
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
        root(proxy, i < COUNT ? methods[i] : i < COUNT + F_COUNT                   ? facadeMethods[i - COUNT]
                                         : i < COUNT + F_COUNT + V_COUNT           ? viewMethods[i - COUNT - F_COUNT]
                                         : i < COUNT + F_COUNT + V_COUNT + P_COUNT ? policyMethods[i - COUNT - F_COUNT - V_COUNT]
                                                                                   : widgetMethods[i - COUNT - F_COUNT - V_COUNT - P_COUNT]);
    }
    if (!set(type, "_installNativeWidgets", js(widgetMethods[W_SETUP]))) return false;
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        resizeProjection = {};
        cc::Director::getInstance()->setViewResizePolicy(cc::ViewScaleMode::SHOW_ALL, 0, 0);
        for (auto& method : methods) method.setUndefined();
        for (auto& method : facadeMethods) method.setUndefined();
        for (auto& method : viewMethods) method.setUndefined();
        for (auto& method : policyMethods) method.setUndefined();
        for (auto& method : widgetMethods) method.setUndefined();
        for (auto* value : {&widgetManager, &widgetView, &widgetScreen, &widgetVisible, &widgetOperation, &widgetInstall, &functionCall}) value->setUndefined();
        policyRect.setUndefined();
        for (auto* value : {&viewScreen, &viewAdapter, &viewSettings, &viewLegacy, &viewVisible, &viewSize, &viewPolicy, &viewSingleton, &viewError, &viewAssert}) value->setUndefined();
        viewEditor = false;
        for (auto* value : {&facadeAdapter, &facadeSettings, &facadeLegacy, &facadeError, &facadeWarn, &facadeWarnID, &facadeGetError}) value->setUndefined();
        for (auto* value : {&sizeClass, &valueType, &orientations, &warn, &warnID, &reflectGet, &reflectSet, &reflectConstruct, &reflectPrototype, &deviceRatio, &mathAbs, &mathRound, &rootResize}) value->setUndefined();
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
bool install_native_view_methods(Object metadata) {
    Value prototype, snapshot, value;
    if (!get(metadata, "prototype", prototype) || !prototype->IsObject() || prototype->IsProxy() || !get(metadata, "descriptors", snapshot) || !snapshot->IsObject()) return false;
    const char* fields[]{"screen", "adapter", "settings", "legacyCC", "visibleRect", "localWinSize", "ResolutionPolicy", "view", "errorID", "assert"};
    se::Value* targets[]{&viewScreen, &viewAdapter, &viewSettings, &viewLegacy, &viewVisible, &viewSize, &viewPolicy, &viewSingleton, &viewError, &viewAssert};
    for (unsigned i = 0; i < 10; ++i) {
        if (!get(metadata, fields[i], value) || !value->IsObject()) return false;
        root(value, *targets[i]);
    }
    if (!get(metadata, "EDITOR", value) || !value->IsBoolean()) return false;
    viewEditor = value->IsTrue();
    if (!viewEditor) {
        se::Value ns;
        if (se::ScriptEngine::getInstance()->getGlobalObject()->getProperty("jsb", &ns) &&
            getResizeData(ns, "window", resizeProjection.window)) {
            getResizeData(resizeProjection.window, "screen", resizeProjection.screen);
            getResizeData(resizeProjection.window, "__canvas", resizeProjection.canvas);
            for (size_t i = 0; i < resizeProjection.visiblePoints.size(); ++i) {
                getResizeData(viewVisible, visiblePointNames[i], resizeProjection.visiblePoints[i]);
            }
        }
    }
    if (!installEntries(prototype, snapshot, viewEntries, viewMethods) || !own(metadata, "policies", value)) return false;
    if (value->IsUndefined()) return true;
    if (!value->IsObject()) return false;
    metadata = value.As<v8::Object>();
    if (!get(metadata, "Rect", value) || !value->IsObject()) return false;
    root(value, policyRect);
    struct Group {
        const char* name;
        size_t first;
        size_t count;
    };
    const Group groups[]{{"container", P_CONTAINER_PRE, 4}, {"content", P_STRATEGY, 5}, {"equal", P_EQUAL, 1}, {"proportional", P_PROPORTIONAL, 1}, {"exact", P_EXACT, 1}, {"show", P_SHOW, 1}, {"border", P_BORDER, 1}, {"height", P_HEIGHT, 1}, {"width", P_WIDTH, 1}, {"policy", P_CANVAS_SIZE, 7}, {"visible", P_VISIBLE, 1}};
    for (const auto& group : groups) {
        if (!get(metadata, group.name, value) || !get(value, "prototype", prototype) || !prototype->IsObject() || prototype->IsProxy() || !get(value, "descriptors", snapshot) || !snapshot->IsObject() || !installEntries(prototype, snapshot, policyEntries, policyMethods, group.first, group.count)) return false;
    }
    if (!own(metadata, "director", value)) return false;
    if (value->IsObject()) {
        if (!get(value, "prototype", prototype) || !prototype->IsObject() || !get(value, "descriptors", snapshot) || !snapshot->IsObject() || !installEntries(prototype, snapshot, policyEntries, policyMethods, P_ROOT, 1)) return false;
    }
    if (!own(metadata, "eventified", value)) return false;
    if (value->IsObject()) {
        if (!get(value, "prototype", prototype) || !prototype->IsObject() || !get(value, "descriptors", snapshot) || !snapshot->IsObject() || !install_native_eventified_methods(prototype.As<v8::Object>(), snapshot.As<v8::Object>())) return false;
    }
    return true;
}
#else
bool register_native_screen_adapter_methods() { return true; }
    #if defined(CC_NATIVE_DIRECTOR)
void project_native_window_resize(double, double, const cc::ViewResize*) {}
    #endif
#endif
