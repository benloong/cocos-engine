/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeScreenAdapter.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <array>
    #include <string>
    #include <utility>
    #include <vector>
    #include "bindings/auto/jsb_scene_auto.h"
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativeCallbackStorage.h"
    #include "bindings/manual/NativeCallbackTarget.h"
    #include "bindings/manual/NativePointerMethods.h"
    #include "bindings/manual/NativeScreenProjection.h"
    #include "core/Director.h"
namespace {
using Value = v8::Local<v8::Value>;
using Object = v8::Local<v8::Object>;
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
se::Value sizeClass, valueType, reflectGet, reflectSet, reflectConstruct, reflectPrototype;
se::Value rootResize;
auto* isolate() { return v8::Isolate::GetCurrent(); }
auto context() { return isolate()->GetCurrentContext(); }
auto key(const char* name) { return v8::String::NewFromUtf8(isolate(), name).ToLocalChecked(); }
Value undefined() { return v8::Undefined(isolate()); }
Value js(const se::Value& value) { return value.toObject()->_getJSObject(); }
bool fail(const char* message) {
    isolate()->ThrowException(v8::Exception::TypeError(key(message)));
    return false;
}
se::Value toSe(Value value) {
    se::Value converted;
    se::internal::jsToSeValue(isolate(), value, &converted);
    return converted;
}
void root(Value value, se::Value& stored) {
    const auto converted = toSe(value);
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
            const auto receiver = toSe(owner);
            const auto current = toSe(value);
            if (receiver.toObject()->defineOwnProperty(name, current, true, enumerable->IsTrue(), configurable->IsTrue())) return true;
            if (existing) return false;
        }
    }
    // Object::Set follows the API's non-throwing assignment mode. Reflect.set
    // exposes [[Set]] failure so class methods keep strict assignment errors.
    Value args[]{object, key(name), value, owner}, result;
    return js(reflectSet).As<v8::Function>()->Call(context(), undefined(), 4, args).ToLocal(&result) && (result->IsTrue() || fail("Cannot assign screen field"));
}
bool runView(ViewMethod method, Value owner, const std::vector<Value>& args, Value& result);
bool data(Value owner, const char* name, Value& result, bool getter = false);

bool getResizeData(const se::Value& owner, const char* name, se::Value& value) {
    Value member;
    if (!owner.isObject() || !data(js(owner), name, member)) return false;
    value = toSe(member);
    return true;
}

void captureResizeView(Value owner) {
    capture_native_view_resize(toSe(owner), getResizeData);
}
bool call(Value owner, Value method, const std::vector<Value>& args, Value& result) {
    bool handled;
    if (!invoke_native_callback_method(owner, method, args, result, handled)) return false;
    if (handled) return true;
    for (unsigned i = 0; i < V_COUNT; ++i)
        if (viewMethods[i].isObject() && method->StrictEquals(js(viewMethods[i]))) return runView(static_cast<ViewMethod>(i), owner, args, result);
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
    // Match only the generated Root method and ordinary numeric arguments.
    // The compatibility call retains the original receiver and coerces values.
    if (owner->IsObject() && method->IsObject() && width->IsNumber() && height->IsNumber() && windowId->IsNumber()) {
        const std::array<double, 3> dimensions{toSe(width).toDouble(), toSe(height).toDouble(), toSe(windowId).toDouble()};
        if (resize_native_screen_root(toSe(owner), toSe(method), rootResize, dimensions)) return true;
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
    if (!get(owner, "_visibleRect", rectangle)) return false;
    if (js(viewVisible)->BooleanValue(isolate()) &&
        (!get(js(viewVisible), "init", selected) || !call(js(viewVisible), selected, {rectangle}, ignored))) return false;

    const auto source = toSe(rectangle);
    if (!source.isObject()) return false;
    auto* rect = source.toObject();
    se::Value x, y, width, height;
    if (!rect->getProperty("x", &x) || !rect->getProperty("y", &y) ||
        !rect->getProperty("width", &width) || !rect->getProperty("height", &height)) return false;
    if (x.isNumber() && y.isNumber() && width.isNumber() && height.isNumber()) {
        auto* director = cc::Director::getInstance();
        auto& widgets = director->getWidgets();
        widgets.setVisibleRect(x.toDouble(), y.toDouble(), width.toDouble(), height.toDouble());
        widgets.onResized(director->getScene());
    }
    return true;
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
    if (runView(static_cast<ViewMethod>(code), args[1], values, result)) args.GetReturnValue().Set(result);
}
struct Entry {
    const char* name;
    const char* part;
    int length;
};
const Entry viewEntries[]{
    {"init", "value", 0}, {"resizeWithBrowserSize", "value", 1}, {"setResizeCallback", "value", 1}, {"_updateResolutionPolicy", "value", 1}, {"setResolutionPolicy", "value", 1}, {"setDesignResolutionSize", "value", 3}, {"getDesignResolutionSize", "value", 0}, {"setRealPixelResolution", "value", 3}, {"getViewportRect", "value", 0}, {"getScaleX", "value", 0}, {"getScaleY", "value", 0}, {"getDevicePixelRatio", "value", 0}, {"_convertToUISpace", "value", 1}, {"_updateAdaptResult", "value", 3}, {"getVisibleSize", "value", 0}};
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
            if (!toSe(prototype).toObject()->defineOwnProperty(entry.name, functions[i], writable->IsTrue(), enumerable->IsTrue(), true)) return false;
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

bool register_native_view_methods() {
    Value reflect, value;
    if (!get(context()->Global(), "Reflect", reflect)) return false;
    for (const auto& pair : {std::make_pair("get", &reflectGet), std::make_pair("set", &reflectSet), std::make_pair("construct", &reflectConstruct), std::make_pair("getPrototypeOf", &reflectPrototype)}) {
        if (!get(reflect, pair.first, value)) return false;
        root(value, *pair.second);
    }
    if (__jsb_cc_Root_proto) __jsb_cc_Root_proto->getProperty("resize", &rootResize);
    for (unsigned i = 0; i < V_COUNT; ++i) {
        const auto& entry = viewEntries[i];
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
        root(proxy, viewMethods[i]);
    }
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        clear_native_screen_projection();
        for (auto& method : viewMethods) method.setUndefined();
        for (auto* value : {&viewScreen, &viewAdapter, &viewSettings, &viewLegacy, &viewVisible, &viewSize, &viewPolicy, &viewSingleton, &viewError, &viewAssert}) value->setUndefined();
        viewEditor = false;
        for (auto* value : {&sizeClass, &valueType, &reflectGet, &reflectSet, &reflectConstruct, &reflectPrototype, &rootResize}) value->setUndefined();
    });
    return true;
}
bool install_native_view_methods(Object metadata) {
    Value prototype, snapshot, value;
    if (!get(metadata, "prototype", prototype) || !prototype->IsObject() || prototype->IsProxy() || !get(metadata, "descriptors", snapshot) || !snapshot->IsObject()) return false;
    const char* fields[]{"screen", "adapter", "settings", "legacyCC", "visibleRect", "localWinSize", "ResolutionPolicy", "view", "errorID", "assert", "Size", "ValueType"};
    se::Value* targets[]{&viewScreen, &viewAdapter, &viewSettings, &viewLegacy, &viewVisible, &viewSize, &viewPolicy, &viewSingleton, &viewError, &viewAssert, &sizeClass, &valueType};
    for (size_t i = 0; i < std::size(fields); ++i) {
        if (!get(metadata, fields[i], value) || !value->IsObject()) return false;
        root(value, *targets[i]);
    }
    if (!get(metadata, "EDITOR", value) || !value->IsBoolean()) return false;
    viewEditor = value->IsTrue();
    se::Value ns;
    if (!viewEditor) se::ScriptEngine::getInstance()->getGlobalObject()->getProperty("jsb", &ns);
    bind_native_screen_projection(ns, viewSingleton, viewVisible, viewSize, getResizeData);
    return installEntries(prototype, snapshot, viewEntries, viewMethods) &&
           configure_native_pointer_view(viewSingleton.toObject());
}
#else
bool register_native_view_methods() { return true; }
#endif
