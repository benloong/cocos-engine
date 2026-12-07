/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativePointerMethods.h"
#include "bindings/jswrapper/config.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <algorithm>
    #include <array>
    #include <cmath>
    #include <utility>
    #include <vector>
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativeLegacyBinding.h"
    #include "bindings/manual/jsb_pointer_dispatcher.h"
    #include "bindings/manual/jsb_touch.h"
    #include "core/input/Touch.h"
namespace {
using Value = v8::Local<v8::Value>;
using Object = v8::Local<v8::Object>;
enum Method {
    UNUSE,
    REUSE,
    STOPPED,
    TARGET,
    TYPE,
    SCROLL_SET,
    SCROLL_X,
    SCROLL_Y,
    LOCATION_SET,
    LOCATION,
    PREVIOUS,
    DELTA,
    DELTA_X,
    DELTA_Y,
    UI_DELTA,
    UI_DELTA_X,
    UI_DELTA_Y,
    LOCATION_X,
    LOCATION_Y,
    UI_LOCATION,
    UI_LOCATION_X,
    UI_LOCATION_Y,
    IN_VIEW,
    UI_PREVIOUS,
    BUTTON_SET,
    BUTTON,
    TOUCH_LOCATION,
    TOUCH_X,
    TOUCH_Y,
    TOUCH_UI,
    TOUCH_UI_X,
    TOUCH_UI_Y,
    TOUCH_PREVIOUS,
    TOUCH_UI_PREVIOUS,
    TOUCH_START,
    TOUCH_UI_START,
    TOUCH_DELTA,
    TOUCH_UI_DELTA,
    TOUCH_IN_VIEW,
    TOUCH_PREVIOUS_VIEW,
    TOUCH_START_VIEW,
    MODIFIED,
    CLONE,
    CODE,
    TOUCHES,
    ALL_TOUCHES,
    EVENT_SET_LOCATION,
    EVENT_LOCATION,
    EVENT_UI,
    EVENT_IN_VIEW,
    EVENT_PREVIOUS,
    EVENT_START,
    EVENT_UI_START,
    EVENT_ID,
    EVENT_DELTA,
    EVENT_UI_DELTA,
    EVENT_DELTA_X,
    EVENT_DELTA_Y,
    EVENT_X,
    EVENT_Y,
    COUNT
};
std::array<se::Value, COUNT> methods;
se::Value vecPrototype, vecConstructor, staticSet, instanceSet, subtract, divide, legacy, eventClass;
se::Value touchTemp, eventTemp, viewViewport, viewScaleX, viewScaleY, viewConvert;
bool registered{false};
auto* isolate() { return v8::Isolate::GetCurrent(); }
auto context() { return isolate()->GetCurrentContext(); }
auto key(const char* name) { return v8::String::NewFromUtf8(isolate(), name).ToLocalChecked(); }
Value undefined() { return v8::Undefined(isolate()); }
Value js(const se::Value& value) { return value.isObject() ? Value(value.toObject()->_getJSObject()) : undefined(); }
bool truth(Value value) { return value->BooleanValue(isolate()); }
bool fail(const char* message, bool range = false) {
    isolate()->ThrowException(range ? v8::Exception::RangeError(key(message)) : v8::Exception::TypeError(key(message)));
    return false;
}
bool get(Value owner, Value name, Value& result) {
    Object object;
    return owner->ToObject(context()).ToLocal(&object) && object->Get(context(), name).ToLocal(&result);
}
bool get(Value owner, const char* name, Value& result) { return get(owner, key(name), result); }
bool put(Value owner, const char* name, Value value) {
    if (!owner->IsObject()) return fail("Cannot assign pointer value");
    const auto written = owner.As<v8::Object>()->Set(context(), key(name), value);
    return written.IsJust() && (written.FromJust() || fail("Cannot assign pointer value"));
}
void root(Value value, se::Value& destination) {
    se::Value converted;
    se::internal::jsToSeValue(isolate(), value, &converted);
    destination.setUndefined();
    destination.setObject(converted.toObject(), true);
}
bool run(Method method, Value receiver, const std::vector<Value>& arguments, Value& result);
bool call(Value method, Value receiver, const std::vector<Value>& arguments, Value& result) {
    for (size_t i = 0; i < methods.size(); ++i)
        if (methods[i].isObject() && method->StrictEquals(js(methods[i]))) return run(static_cast<Method>(i), receiver, arguments, result);
    if (!method->IsFunction()) return fail("Pointer method is not callable");
    return method.As<v8::Function>()->Call(context(), receiver, static_cast<int>(arguments.size()), const_cast<Value*>(arguments.data())).ToLocal(&result);
}
bool invoke(Value owner, const char* name, const std::vector<Value>& arguments, Value& result) {
    Value method;
    return get(owner, name, method) && call(method, owner, arguments, result);
}

// ECMAScript ToNumeric, including BigInt and user coercion order. Arithmetic
// stays native rather than compiling an operator thunk in the VM.
bool primitive(Value value, Value& result, bool stringHint = false, bool defaultHint = false) {
    result = value;
    if (!value->IsObject()) return true;
    Value method;
    if (!get(value, v8::Symbol::GetToPrimitive(isolate()), method)) return false;
    if (!method->IsNullOrUndefined()) {
        if (!call(method, value, {key(defaultHint ? "default" : stringHint ? "string"
                                                                           : "number")},
                  result)) return false;
        return !result->IsObject() || fail("Cannot convert object to primitive value");
    }
    for (const auto* name : {stringHint ? "toString" : "valueOf", stringHint ? "valueOf" : "toString"}) {
        if (!get(value, name, method)) return false;
        if (method->IsFunction()) {
            if (!call(method, value, {}, result)) return false;
            if (!result->IsObject()) return true;
        }
    }
    return fail("Cannot convert object to primitive value");
}
using Words = std::vector<uint64_t>;
void trim(Words& value) {
    while (!value.empty() && value.back() == 0) value.pop_back();
}
int compare(const Words& a, const Words& b) {
    if (a.size() != b.size()) return a.size() > b.size() ? 1 : -1;
    for (size_t i = a.size(); i > 0; --i)
        if (a[i - 1] != b[i - 1]) return a[i - 1] > b[i - 1] ? 1 : -1;
    return 0;
}
Words minus(const Words& a, const Words& b) {
    Words result(a.size());
    uint64_t borrow = 0;
    for (size_t i = 0; i < a.size(); ++i) {
        const auto value = i < b.size() ? b[i] : 0;
        const auto first = a[i] - value;
        result[i] = first - borrow;
        borrow = a[i] < value || first < borrow;
    }
    trim(result);
    return result;
}
Words plus(const Words& a, const Words& b) {
    Words result(std::max(a.size(), b.size()));
    uint64_t carry = 0;
    for (size_t i = 0; i < result.size(); ++i) {
        const auto x = i < a.size() ? a[i] : 0, y = i < b.size() ? b[i] : 0;
        const auto sum = x + y;
        result[i] = sum + carry;
        carry = sum < x || result[i] < sum;
    }
    if (carry) result.push_back(carry);
    return result;
}
bool arithmetic(Value first, Value second, bool division, Value& result) {
    Value a, b;
    double x = 0, y = 0;
    if (!primitive(first, a) || (!a->IsBigInt() && !a->NumberValue(context()).To(&x)) || !primitive(second, b) || (!b->IsBigInt() && !b->NumberValue(context()).To(&y))) return false;
    if (a->IsBigInt() || b->IsBigInt()) {
        if (!a->IsBigInt() || !b->IsBigInt()) return fail("Cannot mix BigInt and other types, use explicit conversions");
        int sa = 0, sb = 0, na = a.As<v8::BigInt>()->WordCount(), nb = b.As<v8::BigInt>()->WordCount();
        Words wa(na), wb(nb), output;
        a.As<v8::BigInt>()->ToWordsArray(&sa, &na, wa.data());
        b.As<v8::BigInt>()->ToWordsArray(&sb, &nb, wb.data());
        int sign;
        if (division) {
            if (wb.empty()) return fail("Division by zero", true);
            output.resize(wa.size());
            Words remainder;
            for (size_t bit = wa.size() * 64; bit > 0; --bit) {
                uint64_t carry = (wa[(bit - 1) / 64] >> ((bit - 1) % 64)) & 1;
                for (auto& word : remainder) {
                    const auto high = word >> 63;
                    word = (word << 1) | carry;
                    carry = high;
                }
                if (carry) remainder.push_back(carry);
                if (compare(remainder, wb) >= 0) {
                    remainder = minus(remainder, wb);
                    output[(bit - 1) / 64] |= uint64_t(1) << ((bit - 1) % 64);
                }
            }
            sign = sa != sb;
        } else if (sa != sb) {
            output = plus(wa, wb);
            sign = sa;
        } else if (compare(wa, wb) >= 0) {
            output = minus(wa, wb);
            sign = sa;
        } else {
            output = minus(wb, wa);
            sign = !sa;
        }
        trim(output);
        v8::Local<v8::BigInt> value;
        if (!v8::BigInt::NewFromWords(context(), output.empty() ? 0 : sign, static_cast<int>(output.size()), output.data()).ToLocal(&value)) return false;
        result = value;
        return true;
    }
    result = v8::Number::New(isolate(), division ? x / y : x - y);
    return true;
}
bool axis(Value owner, const char* point, const char* name, Value& result) {
    Value value;
    return get(owner, point, value) && get(value, name, result);
}
bool difference(Value owner, const char* a, const char* b, Value& result) {
    Value x, y;
    return get(owner, a, x) && get(owner, b, y) && arithmetic(x, y, false, result);
}
bool newVector(Value& result) {
    if (!vecPrototype.isObject()) return fail("Pointer vector metadata is unavailable");
    const auto object = v8::Object::New(isolate());
    if (!object->SetPrototype(context(), js(vecPrototype)).FromMaybe(false) || !put(object, "x", v8::Integer::New(isolate(), 0)) || !put(object, "y", v8::Integer::New(isolate(), 0))) return false;
    result = object;
    return true;
}
bool vectorSet(Value method, Value owner, const std::vector<Value>& arguments, bool isStatic) {
    Value ignored;
    if (!method->StrictEquals(js(isStatic ? staticSet : instanceSet))) {
        bool handled = false;
        if (!cc::bindings::invokeLegacyRuntimeMethod(owner, method, arguments, ignored, handled)) return false;
        return handled || call(method, owner, arguments, ignored);
    }
    const auto out = isStatic ? arguments[0] : owner;
    const auto x = arguments[isStatic ? 1 : 0];
    if (!isStatic && x->IsObject() && !x->IsFunction()) {
        Value value;
        return get(x, "x", value) && put(out, "x", value) && get(x, "y", value) && put(out, "y", value);
    }
    if (!isStatic && x->IsNull()) return fail("Cannot read properties of null");
    const auto y = arguments.size() > (isStatic ? 2U : 1U) ? arguments[isStatic ? 2 : 1] : undefined();
    return put(out, "x", isStatic || truth(x) ? x : v8::Integer::New(isolate(), 0)) && put(out, "y", isStatic || truth(y) ? y : v8::Integer::New(isolate(), 0));
}
bool vectorSubtract(Value owner, Value method, Value other) {
    Value ignored;
    if (!method->StrictEquals(js(subtract))) return call(method, owner, {other}, ignored);
    for (const auto* name : {"x", "y"}) {
        Value a, b, value;
        if (!get(owner, name, a) || !get(other, name, b) || !arithmetic(a, b, false, value) || !put(owner, name, value)) return false;
    }
    return true;
}
bool currentView(Value& result) { return legacy.isObject() && get(js(legacy), "view", result); }
bool viewCall(Value view, const char* name, const se::Value& expected, const char* field, Value& result) {
    Value method;
    if (!get(view, name, method)) return false;
    return expected.isObject() && method->StrictEquals(js(expected)) ? get(view, field, result) : call(method, view, {}, result);
}
bool convertUI(Value view, Value point) {
    Value method, viewport, ignored;
    if (!get(view, "_convertToUISpace", method)) return false;
    if (!viewConvert.isObject() || !method->StrictEquals(js(viewConvert))) return call(method, view, {point}, ignored);
    if (!get(view, "_viewportRect", viewport)) return false;
    for (const auto* name : {"x", "y"}) {
        Value a, b, value, scale;
        if (!get(point, name, a) || !get(viewport, name, b) || !arithmetic(a, b, false, value) || !get(view, name[0] == 'x' ? "_scaleX" : "_scaleY", scale) || !arithmetic(value, scale, true, value) || !put(point, name, value)) return false;
    }
    return true;
}
bool scaled(Value view, Value value, bool x, Value& result) {
    Value scale;
    return viewCall(view, x ? "getScaleX" : "getScaleY", x ? viewScaleX : viewScaleY, x ? "_scaleX" : "_scaleY", scale) && arithmetic(value, scale, true, result);
}
bool run(Method method, Value receiver, const std::vector<Value>& args, Value& result) {
    const auto arg = [&](size_t i) { return i < args.size() ? args[i] : undefined(); };
    result = undefined();
    Value a, b, value, out, setter, view, ignored;
    if (method == UNUSE) return get(js(eventClass), "NO_TYPE", value) && put(receiver, "type", value) && put(receiver, "target", v8::Null(isolate())) && put(receiver, "currentTarget", v8::Null(isolate())) && get(js(eventClass), "NONE", value) && put(receiver, "eventPhase", value) && put(receiver, "propagationStopped", v8::False(isolate())) && put(receiver, "propagationImmediateStopped", v8::False(isolate()));
    if (method == REUSE) return put(receiver, "type", arg(0)) && put(receiver, "bubbles", truth(arg(1)) ? arg(1) : v8::False(isolate()));
    if (method == STOPPED) {
        if (!get(receiver, "propagationStopped", result)) return false;
        return truth(result) || get(receiver, "propagationImmediateStopped", result);
    }
    if (method == TARGET || method == TYPE || method == MODIFIED) return get(receiver, method == TARGET ? "currentTarget" : method == TYPE ? "type"
                                                                                                                                           : "_lastModified",
                                                                             result);
    if (method == SCROLL_SET || method == LOCATION_SET || method == BUTTON_SET) return put(receiver, method == SCROLL_SET ? "_scrollX" : method == LOCATION_SET ? "_x"
                                                                                                                                                                : "_button",
                                                                                           arg(0)) &&
                                                                                       (method == BUTTON_SET || put(receiver, method == SCROLL_SET ? "_scrollY" : "_y", arg(1)));
    if (method == SCROLL_X || method == SCROLL_Y || method == LOCATION_X || method == LOCATION_Y || method == BUTTON || method == CODE || method == TOUCHES || method == ALL_TOUCHES)
        return get(receiver, method == SCROLL_X ? "_scrollX" : method == SCROLL_Y ? "_scrollY"
                                                           : method == LOCATION_X ? "_x"
                                                           : method == LOCATION_Y ? "_y"
                                                           : method == BUTTON     ? "_button"
                                                           : method == CODE       ? "_eventCode"
                                                           : method == TOUCHES    ? "_touches"
                                                                                  : "_allTouches",
                   result);
    if (method >= EVENT_SET_LOCATION) {
        if (!get(receiver, "touch", value)) return false;
        if (!truth(value)) {
            if (method == EVENT_SET_LOCATION) return true;
            if (method == EVENT_ID) {
                result = v8::Null(isolate());
                return true;
            }
            if (method == EVENT_DELTA_X || method == EVENT_DELTA_Y || method == EVENT_X || method == EVENT_Y) {
                result = v8::Integer::New(isolate(), 0);
                return true;
            }
            return newVector(result);
        }
        if (!get(receiver, "touch", value)) return false;
        if (method == EVENT_SET_LOCATION) {
            Value id, touch, info;
            return get(value, "setTouchInfo", info) && get(receiver, "touch", touch) && invoke(touch, "getID", {}, id) && call(info, value, {id, arg(0), arg(1)}, ignored);
        }
        const char* name = method == EVENT_LOCATION ? "getLocation" : method == EVENT_UI                                                        ? "getUILocation"
                                                                  : method == EVENT_IN_VIEW                                                     ? "getLocationInView"
                                                                  : method == EVENT_PREVIOUS                                                    ? "getPreviousLocation"
                                                                  : method == EVENT_START                                                       ? "getStartLocation"
                                                                  : method == EVENT_UI_START                                                    ? "getUIStartLocation"
                                                                  : method == EVENT_ID                                                          ? "getID"
                                                                  : method == EVENT_DELTA || method == EVENT_DELTA_X || method == EVENT_DELTA_Y ? "getDelta"
                                                                  : method == EVENT_UI_DELTA                                                    ? "getUIDelta"
                                                                  : method == EVENT_X                                                           ? "getLocationX"
                                                                                                                                                : "getLocationY";
        if (!invoke(value, name, method == EVENT_ID || method == EVENT_X || method == EVENT_Y ? std::vector<Value>{} : std::vector<Value>{method == EVENT_DELTA_X || method == EVENT_DELTA_Y ? js(eventTemp) : arg(0)}, result)) return false;
        return method != EVENT_DELTA_X && method != EVENT_DELTA_Y || get(result, method == EVENT_DELTA_X ? "x" : "y", result);
    }
    const bool touch = method >= TOUCH_LOCATION;
    if (method == TOUCH_X || method == TOUCH_Y) return axis(receiver, "_point", method == TOUCH_X ? "x" : "y", result);
    if (method == CLONE) {
        Value id, point, startX, startY;
        if (!invoke(receiver, "getID", {}, id) || !newVector(point) || !invoke(receiver, "getStartLocation", {point}, ignored) || !get(point, "x", startX) || !get(point, "y", startY)) return false;
        auto* copied = new cc::input::Touch();
        copied->addRef();
        se::Value peer;
        const bool created = native_touch_to_se(copied, peer);
        copied->release();
        if (!created) return false;
        const auto clone = peer.toObject()->_getJSObject();
        if (!invoke(clone, "setTouchInfo", {id, startX, startY}, ignored) || !invoke(receiver, "getLocation", {point}, ignored) || !get(point, "x", a) || !get(point, "y", b) || !invoke(clone, "setPoint", {a, b}, ignored) || !invoke(receiver, "getPreviousLocation", {point}, ignored) || !invoke(clone, "setPrevPoint", {point}, ignored)) return false;
        result = clone;
        return true;
    }
    const bool uiScalar = method == UI_LOCATION_X || method == UI_LOCATION_Y || method == TOUCH_UI_X || method == TOUCH_UI_Y;
    const bool scalarDelta = method == DELTA_X || method == DELTA_Y || method == UI_DELTA_X || method == UI_DELTA_Y;
    if (uiScalar) {
        Value viewport;
        const bool x = method == UI_LOCATION_X || method == TOUCH_UI_X;
        if (!currentView(view) || !viewCall(view, "getViewportRect", viewViewport, "_viewportRect", viewport) || !(touch ? axis(receiver, "_point", x ? "x" : "y", a) : get(receiver, x ? "_x" : "_y", a)) || !get(viewport, x ? "x" : "y", b) || !arithmetic(a, b, false, value)) return false;
        return scaled(view, value, x, result);
    }
    if (scalarDelta) {
        const bool x = method == DELTA_X || method == UI_DELTA_X;
        if (!difference(receiver, x ? "_x" : "_y", x ? "_prevX" : "_prevY", result)) return false;
        return method == DELTA_X || method == DELTA_Y || (currentView(view) && scaled(view, result, x, result));
    }
    out = arg(0);
    if (!truth(out) && !newVector(out)) return false;
    result = out;
    const auto* pointName = method == TOUCH_PREVIOUS || method == TOUCH_UI_PREVIOUS || method == TOUCH_PREVIOUS_VIEW ? "_prevPoint"
                            : method == TOUCH_START || method == TOUCH_UI_START || method == TOUCH_START_VIEW        ? "_startPoint"
                                                                                                                     : "_point";
    if (method == TOUCH_UI_DELTA) {
        const auto temp = js(touchTemp);
        if (!get(temp, "set", setter) || !get(receiver, "_point", value) || !vectorSet(setter, temp, {value}, false) || !get(temp, "subtract", setter) || !get(receiver, "_prevPoint", value) || !vectorSubtract(temp, setter, value) || !currentView(view) || !get(out, "set", setter) || !viewCall(view, "getScaleX", viewScaleX, "_scaleX", a) || !viewCall(view, "getScaleY", viewScaleY, "_scaleY", b) || !vectorSet(setter, out, {a, b}, false) || !get(js(vecConstructor), "divide", setter)) return false;
        if (!setter->StrictEquals(js(divide))) return call(setter, js(vecConstructor), {out, temp, out}, ignored);
        for (const auto* name : {"x", "y"})
            if (!get(temp, name, a) || !get(out, name, b) || !arithmetic(a, b, true, value) || !put(out, name, value)) return false;
        return true;
    }
    if (touch && method == TOUCH_DELTA) {
        return get(out, "set", setter) && get(receiver, "_point", value) && vectorSet(setter, out, {value}, false) && get(out, "subtract", setter) && get(receiver, "_prevPoint", value) && vectorSubtract(out, setter, value);
    }
    if (method == UI_DELTA && !currentView(view)) return false;
    if (!get(touch ? out : js(vecConstructor), "set", setter)) return false;
    if (touch) {
        if (!axis(receiver, pointName, "x", a)) return false;
    } else if (method == DELTA || method == UI_DELTA) {
        if (!difference(receiver, "_x", "_prevX", a)) return false;
    } else if (!get(receiver, method == PREVIOUS || method == UI_PREVIOUS ? "_prevX" : "_x", a))
        return false;
    if (method == UI_DELTA && !scaled(view, a, true, a)) return false;
    const bool inView = method == IN_VIEW || method == TOUCH_IN_VIEW || method == TOUCH_PREVIOUS_VIEW || method == TOUCH_START_VIEW;
    if (inView) {
        Value size;
        if (!currentView(view) || !get(view, "_designResolutionSize", size) || !get(size, "height", value) || !(touch ? axis(receiver, pointName, "y", b) : get(receiver, "_y", b)) || !arithmetic(value, b, false, b)) return false;
    } else if (touch) {
        if (!axis(receiver, pointName, "y", b)) return false;
    } else if (method == DELTA || method == UI_DELTA) {
        if (!difference(receiver, "_y", "_prevY", b)) return false;
    } else if (!get(receiver, method == PREVIOUS || method == UI_PREVIOUS ? "_prevY" : "_y", b))
        return false;
    if (method == UI_DELTA && !scaled(view, b, false, b)) return false;
    if (!vectorSet(setter, touch ? out : js(vecConstructor), touch ? std::vector<Value>{a, b} : std::vector<Value>{out, a, b}, !touch)) return false;
    const bool ui = method == UI_LOCATION || method == UI_PREVIOUS || method == TOUCH_UI || method == TOUCH_UI_PREVIOUS || method == TOUCH_UI_START;
    return !ui || (currentView(view) && convertUI(view, out));
}
void callback(const v8::FunctionCallbackInfo<v8::Value>& args) {
    std::vector<Value> values;
    for (int i = 0; i < args.Length(); ++i) values.push_back(args[i]);
    Value result;
    if (run(static_cast<Method>(args.Data().As<v8::Integer>()->Value()), args.This(), values, result)) args.GetReturnValue().Set(result);
}
bool install(Object prototype, const char* name, Method method, int length, bool getter = false) {
    v8::Local<v8::Function> function;
    if (!v8::Function::New(context(), callback, v8::Integer::New(isolate(), method), length, v8::ConstructorBehavior::kThrow).ToLocal(&function)) return false;
    function->SetName(getter ? key("get lastModified") : key(name));
    root(function, methods[method]);
    if (!getter) {
        Value previous;
        if ((method == LOCATION || method == EVENT_LOCATION) && !get(prototype, name, previous)) return false;
        return prototype->DefineOwnProperty(context(), key(name), function, v8::DontEnum).FromMaybe(false) && ((method != LOCATION && method != EVENT_LOCATION) || refresh_native_pointer_location(prototype, previous, function));
    }
    v8::PropertyDescriptor descriptor(function, undefined());
    descriptor.set_configurable(true);
    descriptor.set_enumerable(false);
    return prototype->DefineProperty(context(), key(name), descriptor).FromMaybe(false);
}
void cleanup() {
    for (auto& method : methods) method.setUndefined();
    for (auto* value : {&vecPrototype, &vecConstructor, &staticSet, &instanceSet, &subtract, &divide, &legacy, &eventClass, &touchTemp, &eventTemp, &viewViewport, &viewScaleX, &viewScaleY, &viewConvert}) value->setUndefined();
    registered = false;
}
void setup() {
    if (!registered) {
        registered = true;
        se::ScriptEngine::getInstance()->addBeforeCleanupHook(cleanup);
    }
}
} // namespace
bool configure_native_pointer_math(se::Object* touch, se::Object* vec2) {
    setup();
    root(vec2->_getJSObject(), vecPrototype);
    Value constructor, value;
    if (!get(js(vecPrototype), "constructor", constructor)) return false;
    root(constructor, vecConstructor);
    for (const auto& field : {std::make_pair("set", &staticSet), std::make_pair("divide", &divide)}) {
        if (!get(constructor, field.first, value)) return false;
        root(value, *field.second);
    }
    if (!get(js(vecPrototype), "set", value)) return false;
    root(value, instanceSet);
    if (!get(js(vecPrototype), "subtract", value)) return false;
    root(value, subtract);
    if (!get(se::ScriptEngine::getInstance()->getGlobalObject()->_getJSObject(), "cc", value)) return false;
    root(value, legacy);
    if (!newVector(value)) return false;
    root(value, touchTemp);
    if (!newVector(value)) return false;
    root(value, eventTemp);
    const struct {
        const char* name;
        Method method;
        int length;
    } entries[]{
        {"getLocation", TOUCH_LOCATION, 1}, {"getLocationX", TOUCH_X, 0}, {"getLocationY", TOUCH_Y, 0}, {"getUILocation", TOUCH_UI, 1}, {"getUILocationX", TOUCH_UI_X, 0}, {"getUILocationY", TOUCH_UI_Y, 0}, {"getPreviousLocation", TOUCH_PREVIOUS, 1}, {"getUIPreviousLocation", TOUCH_UI_PREVIOUS, 1}, {"getStartLocation", TOUCH_START, 1}, {"getUIStartLocation", TOUCH_UI_START, 1}, {"getDelta", TOUCH_DELTA, 1}, {"getUIDelta", TOUCH_UI_DELTA, 1}, {"getLocationInView", TOUCH_IN_VIEW, 1}, {"getPreviousLocationInView", TOUCH_PREVIOUS_VIEW, 1}, {"getStartLocationInView", TOUCH_START_VIEW, 1}, {"clone", CLONE, 0}};
    for (const auto& entry : entries)
        if (!install(touch->_getJSObject(), entry.name, entry.method, entry.length)) return false;
    return install(touch->_getJSObject(), "lastModified", MODIFIED, 0, true);
}
bool configure_native_pointer_view(se::Object *owner) {
    const auto view = owner->_getJSObject();
    Value value;
    for (const auto& field : {std::make_pair("getViewportRect", &viewViewport), std::make_pair("getScaleX", &viewScaleX), std::make_pair("getScaleY", &viewScaleY), std::make_pair("_convertToUISpace", &viewConvert)}) {
        if (!get(view, field.first, value) || !value->IsFunction()) return false;
        root(value, *field.second);
    }
    return true;
}
se::Object* native_pointer_vec2_prototype() { return vecPrototype.isObject() ? vecPrototype.toObject() : nullptr; }
bool compare_native_pointer_values(Value first, Value second, int& order, bool& unordered) {
    Value a, b;
    order = 0;
    unordered = false;
    if (!primitive(first, a) || !primitive(second, b)) return false;
    if (a->IsString() && b->IsString()) {
        const v8::String::Value left(isolate(), a), right(isolate(), b);
        const auto n = std::min(left.length(), right.length());
        for (int i = 0; i < n; ++i)
            if ((*left)[i] != (*right)[i]) {
                order = (*left)[i] < (*right)[i] ? -1 : 1;
                return true;
            }
        order = left.length() < right.length() ? -1 : left.length() > right.length() ? 1
                                                                                     : 0;
        return true;
    }
    if ((a->IsBigInt() && b->IsString()) || (b->IsBigInt() && a->IsString())) {
        auto& text = a->IsString() ? a : b;
        v8::Local<v8::BigInt> parsed;
        v8::TryCatch catcher(isolate());
        if (!text->ToBigInt(context()).ToLocal(&parsed)) {
            if (catcher.HasTerminated()) return false;
            catcher.Reset();
            unordered = true;
            return true;
        }
        text = parsed;
    }
    if (a->IsBigInt() && b->IsBigInt()) {
        int sa, sb, na = a.As<v8::BigInt>()->WordCount(), nb = b.As<v8::BigInt>()->WordCount();
        Words wa(na), wb(nb);
        a.As<v8::BigInt>()->ToWordsArray(&sa, &na, wa.data());
        b.As<v8::BigInt>()->ToWordsArray(&sb, &nb, wb.data());
        order = sa != sb ? (sa ? -1 : 1) : (sa ? -compare(wa, wb) : compare(wa, wb));
        return true;
    }
    if (!a->IsBigInt() && !b->IsBigInt()) {
        double x, y;
        if (!a->NumberValue(context()).To(&x) || !b->NumberValue(context()).To(&y)) return false;
        unordered = std::isnan(x) || std::isnan(y);
        order = x < y ? -1 : x > y ? 1
                                   : 0;
        return true;
    }
    const bool firstBig = a->IsBigInt();
    const auto big = (firstBig ? a : b).As<v8::BigInt>();
    double number;
    if (!(firstBig ? b : a)->NumberValue(context()).To(&number)) return false;
    if (std::isnan(number)) {
        unordered = true;
        return true;
    }
    int sign, n = big->WordCount();
    Words words(n);
    big->ToWordsArray(&sign, &n, words.data());
    if (std::isinf(number))
        order = number > 0 ? -1 : 1;
    else if (sign != (number < 0))
        order = sign ? -1 : 1;
    else {
        const auto absolute = std::abs(number), integral = std::floor(absolute);
        int exponent;
        const auto fraction = std::frexp(integral, &exponent);
        auto bits = static_cast<uint64_t>(std::ldexp(fraction, 53));
        const int shift = exponent - 53;
        Words converted;
        if (shift < 0)
            converted.push_back(bits >> -shift);
        else {
            converted.resize(shift / 64 + 2);
            converted[shift / 64] = bits << (shift % 64);
            if (shift % 64) converted[shift / 64 + 1] = bits >> (64 - shift % 64);
        }
        trim(converted);
        order = compare(words, converted);
        if (!order && integral != absolute) order = -1;
        if (sign) order = -order;
    }
    if (!firstBig) order = -order;
    return true;
}
bool native_pointer_property_key(Value value, v8::Local<v8::Name>& result) {
    Value converted;
    if (!primitive(value, converted, true)) return false;
    if (converted->IsSymbol()) {
        result = converted.As<v8::Name>();
        return true;
    }
    v8::Local<v8::String> string;
    if (!converted->ToString(context()).ToLocal(&string)) return false;
    result = string;
    return true;
}
bool increment_native_pointer_value(Value value, Value& result) {
    Value number;
    if (!primitive(value, number)) return false;
    return arithmetic(number, number->IsBigInt() ? Value(v8::BigInt::New(isolate(), -1)) : Value(v8::Number::New(isolate(), -1)), false, result);
}
bool decrement_native_pointer_value(Value value, Value& result, Value* previous) {
    Value number;
    if (!primitive(value, number)) return false;
    if (previous) {
        if (!number->IsBigInt()) {
            v8::Local<v8::Number> converted;
            if (!number->ToNumber(context()).ToLocal(&converted)) return false;
            number = converted;
        }
        *previous = number;
    }
    return arithmetic(number, number->IsBigInt() ? Value(v8::BigInt::New(isolate(), 1)) : Value(v8::Number::New(isolate(), 1)), false, result);
}
bool negate_native_pointer_value(Value value, Value& result) {
    Value number;
    if (!primitive(value, number)) return false;
    if (number->IsBigInt()) {
        int sign, count = number.As<v8::BigInt>()->WordCount();
        Words words(count);
        number.As<v8::BigInt>()->ToWordsArray(&sign, &count, words.data());
        v8::Local<v8::BigInt> negative;
        if (!v8::BigInt::NewFromWords(context(), count == 0 ? 0 : !sign, count, words.data()).ToLocal(&negative)) return false;
        result = negative;
        return true;
    }
    double converted;
    if (!number->NumberValue(context()).To(&converted)) return false;
    result = v8::Number::New(isolate(), -converted);
    return true;
}
bool subtract_native_pointer_values(Value a, Value b, Value& result) {
    return arithmetic(a, b, false, result);
}
bool add_native_pointer_values(Value first, Value second, Value& result) {
    Value a, b;
    if (!primitive(first, a, false, true) || !primitive(second, b, false, true)) return false;
    if (a->IsString() || b->IsString()) {
        v8::Local<v8::String> left, right;
        if (!a->ToString(context()).ToLocal(&left) || !b->ToString(context()).ToLocal(&right)) return false;
        result = v8::String::Concat(isolate(), left, right);
        return true;
    }
    if (a->IsBigInt() && b->IsBigInt()) {
        int sign, count = b.As<v8::BigInt>()->WordCount();
        Words words(count);
        b.As<v8::BigInt>()->ToWordsArray(&sign, &count, words.data());
        v8::Local<v8::BigInt> negative;
        if (!v8::BigInt::NewFromWords(context(), words.empty() ? 0 : !sign, count, words.data()).ToLocal(&negative)) return false;
        return arithmetic(a, negative, false, result);
    }
    double x = 0, y = 0;
    if ((!a->IsBigInt() && !a->NumberValue(context()).To(&x)) || (!b->IsBigInt() && !b->NumberValue(context()).To(&y))) return false;
    if (a->IsBigInt() || b->IsBigInt()) return fail("Cannot mix BigInt and other types, use explicit conversions");
    result = v8::Number::New(isolate(), x + y);
    return true;
}
bool divide_native_pointer_values(Value a, Value b, Value& result) {
    return arithmetic(a, b, true, result);
}
bool multiply_native_pointer_values(Value first, Value second, Value& result) {
    Value a, b;
    double x = 0, y = 0;
    if (!primitive(first, a) || (!a->IsBigInt() && !a->NumberValue(context()).To(&x)) || !primitive(second, b) || (!b->IsBigInt() && !b->NumberValue(context()).To(&y))) return false;
    if (!a->IsBigInt() && !b->IsBigInt()) {
        result = v8::Number::New(isolate(), x * y);
        return true;
    }
    if (!a->IsBigInt() || !b->IsBigInt()) return fail("Cannot mix BigInt and other types, use explicit conversions");
    int leftSign, rightSign, leftCount = a.As<v8::BigInt>()->WordCount(), rightCount = b.As<v8::BigInt>()->WordCount();
    Words left(leftCount), right(rightCount);
    a.As<v8::BigInt>()->ToWordsArray(&leftSign, &leftCount, left.data());
    b.As<v8::BigInt>()->ToWordsArray(&rightSign, &rightCount, right.data());
    // Base 2^32 keeps each product plus the existing digit and carry in uint64_t.
    std::vector<uint32_t> digits((left.size() + right.size()) * 2);
    for (size_t i = 0; i < left.size() * 2; ++i) {
        const auto digit = static_cast<uint32_t>(left[i / 2] >> ((i % 2) * 32));
        uint64_t carry = 0;
        for (size_t j = 0; j < right.size() * 2; ++j) {
            const auto other = static_cast<uint32_t>(right[j / 2] >> ((j % 2) * 32));
            const auto product = static_cast<uint64_t>(digit) * other + digits[i + j] + carry;
            digits[i + j] = static_cast<uint32_t>(product);
            carry = product >> 32;
        }
        digits[i + right.size() * 2] = static_cast<uint32_t>(carry);
    }
    Words product(left.size() + right.size());
    for (size_t i = 0; i < product.size(); ++i) product[i] = digits[i * 2] | (static_cast<uint64_t>(digits[i * 2 + 1]) << 32);
    trim(product);
    v8::Local<v8::BigInt> value;
    if (!v8::BigInt::NewFromWords(context(), product.empty() ? 0 : leftSign != rightSign, static_cast<int>(product.size()), product.data()).ToLocal(&value)) return false;
    result = value;
    return true;
}
bool bitwise_native_pointer_values(Value first, Value second, bool disjunction, Value& result) {
    Value a, b;
    double x = 0, y = 0;
    if (!primitive(first, a) || (!a->IsBigInt() && !a->NumberValue(context()).To(&x)) || !primitive(second, b) || (!b->IsBigInt() && !b->NumberValue(context()).To(&y))) return false;
    if (!a->IsBigInt() && !b->IsBigInt()) {
        int32_t left, right;
        if (!v8::Number::New(isolate(), x)->Int32Value(context()).To(&left) || !v8::Number::New(isolate(), y)->Int32Value(context()).To(&right)) return false;
        result = v8::Integer::New(isolate(), disjunction ? left | right : left & right);
        return true;
    }
    if (!a->IsBigInt() || !b->IsBigInt()) return fail("Cannot mix BigInt and other types, use explicit conversions");
    int leftSign = 0, rightSign = 0, leftCount = a.As<v8::BigInt>()->WordCount(), rightCount = b.As<v8::BigInt>()->WordCount();
    Words left(leftCount), right(rightCount);
    a.As<v8::BigInt>()->ToWordsArray(&leftSign, &leftCount, left.data());
    b.As<v8::BigInt>()->ToWordsArray(&rightSign, &rightCount, right.data());
    const auto count = std::max(left.size(), right.size()) + 1;
    const auto complement = [](Words& words) {
        uint64_t carry = 1;
        for (auto& word : words) {
            word = ~word + carry;
            carry = carry && word == 0;
        }
    };
    left.resize(count);
    right.resize(count);
    if (leftSign) complement(left);
    if (rightSign) complement(right);
    for (size_t i = 0; i < count; ++i) left[i] = disjunction ? left[i] | right[i] : left[i] & right[i];
    const auto sign = static_cast<int>(left.back() >> 63);
    if (sign) complement(left);
    trim(left);
    v8::Local<v8::BigInt> value;
    if (!v8::BigInt::NewFromWords(context(), left.empty() ? 0 : sign, static_cast<int>(left.size()), left.data()).ToLocal(&value)) return false;
    result = value;
    return true;
}
bool install_native_pointer_events(se::Object* event, se::Object* mouse, se::Object* touch) {
    setup();
    Value constructor;
    if (!get(event->_getJSObject(), "constructor", constructor)) return false;
    root(constructor, eventClass);
    const struct {
        const char* name;
        Method method;
        int length;
    } base[]{{"unuse", UNUSE, 0}, {"reuse", REUSE, 2}, {"isStopped", STOPPED, 0}, {"getCurrentTarget", TARGET, 0}, {"getType", TYPE, 0}};
    for (const auto& entry : base)
        if (!install(event->_getJSObject(), entry.name, entry.method, entry.length)) return false;
    const struct {
        const char* name;
        Method method;
        int length;
    } mouseMethods[]{
        {"setScrollData", SCROLL_SET, 2}, {"getScrollX", SCROLL_X, 0}, {"getScrollY", SCROLL_Y, 0}, {"setLocation", LOCATION_SET, 2}, {"getLocation", LOCATION, 1}, {"getPreviousLocation", PREVIOUS, 1}, {"getDelta", DELTA, 1}, {"getDeltaX", DELTA_X, 0}, {"getDeltaY", DELTA_Y, 0}, {"getUIDelta", UI_DELTA, 1}, {"getUIDeltaX", UI_DELTA_X, 0}, {"getUIDeltaY", UI_DELTA_Y, 0}, {"getLocationX", LOCATION_X, 0}, {"getLocationY", LOCATION_Y, 0}, {"getUILocation", UI_LOCATION, 1}, {"getUILocationX", UI_LOCATION_X, 0}, {"getUILocationY", UI_LOCATION_Y, 0}, {"getLocationInView", IN_VIEW, 1}, {"getUIPreviousLocation", UI_PREVIOUS, 1}, {"setButton", BUTTON_SET, 1}, {"getButton", BUTTON, 0}};
    if (mouse)
        for (const auto& entry : mouseMethods)
            if (!install(mouse->_getJSObject(), entry.name, entry.method, entry.length)) return false;
    const struct {
        const char* name;
        Method method;
        int length;
    } touchMethods[]{
        {"getEventCode", CODE, 0}, {"getTouches", TOUCHES, 0}, {"getAllTouches", ALL_TOUCHES, 0}, {"setLocation", EVENT_SET_LOCATION, 2}, {"getLocation", EVENT_LOCATION, 1}, {"getUILocation", EVENT_UI, 1}, {"getLocationInView", EVENT_IN_VIEW, 1}, {"getPreviousLocation", EVENT_PREVIOUS, 1}, {"getStartLocation", EVENT_START, 1}, {"getUIStartLocation", EVENT_UI_START, 1}, {"getID", EVENT_ID, 0}, {"getDelta", EVENT_DELTA, 1}, {"getUIDelta", EVENT_UI_DELTA, 1}, {"getDeltaX", EVENT_DELTA_X, 0}, {"getDeltaY", EVENT_DELTA_Y, 0}, {"getLocationX", EVENT_X, 0}, {"getLocationY", EVENT_Y, 0}};
    if (touch)
        for (const auto& entry : touchMethods)
            if (!install(touch->_getJSObject(), entry.name, entry.method, entry.length)) return false;
    return true;
}
#else
bool configure_native_pointer_math(se::Object*, se::Object*) { return true; }
se::Object* native_pointer_vec2_prototype() { return nullptr; }
bool configure_native_pointer_view(se::Object*) { return true; }
bool install_native_pointer_events(se::Object*, se::Object*, se::Object*) { return true; }
#endif
