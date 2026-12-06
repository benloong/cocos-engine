/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/jsb_touch.h"
#include "bindings/jswrapper/config.h"
#include "bindings/manual/NativeCallbackTarget.h"
#include "bindings/manual/NativePointerConstructors.h"
#include "bindings/manual/NativePointerMethods.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <cmath>
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/jsb_conversions.h"
    #include "core/Director.h"
    #include "core/input/Touch.h"

namespace {
se::Class* touchClass{nullptr};
se::Class* pointClass{nullptr};
se::Value touchPrototype, idMethod, locationMethod;
se::Value pointNamespace, touchInstaller;
bool publicConstructor{false};
se::Value pointMethod, previousMethod, infoMethod, currentGetter, modifiedGetter, publicModifiedGetter, pointGetters[2];
void (*peerObserver)(cc::input::Touch*, se::Object*){nullptr};
using Touch = cc::input::Touch;
using Point = cc::input::TouchPoint;
bool propertyPart(v8::Local<v8::Object> object, const char* name, bool getter, v8::Local<v8::Value>& result) {
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    const auto field = v8::String::NewFromUtf8(isolate, name).ToLocalChecked();
    while (!object.IsEmpty()) {
        if (object->IsProxy()) return false;
        v8::Local<v8::Value> descriptor;
        if (!object->GetOwnPropertyDescriptor(context, field).ToLocal(&descriptor)) return false;
        if (descriptor->IsObject()) return descriptor.As<v8::Object>()->Get(context,
                                                                            v8::String::NewFromUtf8(isolate, getter ? "get" : "value").ToLocalChecked())
            .ToLocal(&result);
        const auto parent = object->GetPrototype();
        object = parent->IsObject() ? parent.As<v8::Object>() : v8::Local<v8::Object>();
    }
    return false;
}
bool capturePart(se::Object* object, const char* name, se::Value& result, bool getter = false) {
    v8::Local<v8::Value> value;
    se::Value converted;
    if (!propertyPart(object->_getJSObject(), name, getter, value) || !value->IsFunction()) return false;
    se::internal::jsToSeValue(v8::Isolate::GetCurrent(), value, &converted);
    result.setObject(converted.toObject(), true);
    return true;
}
bool matchesPart(se::Object* object, const char* name, const se::Value& expected, bool getter = false) {
    v8::Local<v8::Value> value;
    return object && expected.isObject() && propertyPart(object->_getJSObject(), name, getter, value) && value->StrictEquals(expected.toObject()->_getJSObject());
}
template <class T>
T* receiver(se::State& state, se::Class* expected) {
    auto* object = state.thisObject();
    if (object && object->_getClass() == expected && object->getPrivateData()) return static_cast<T*>(object->getPrivateData());
    auto* isolate = v8::Isolate::GetCurrent();
    isolate->ThrowException(v8::Exception::TypeError(v8::String::NewFromUtf8Literal(isolate, "Invalid native Touch receiver")));
    return nullptr;
}
bool pointValue(Point* point, se::Value& value) {
    if (auto* peer = se::NativePtrToObjectMap::findFirst(point)) {
        value.setObject(peer, true);
        return true;
    }
    auto* object = se::Object::createObjectWithClass(pointClass);
    // Native-class wrappers keep their initial se::Object reference until GC.
    point->addRef();
    object->setRawPrivateData(point);
    value.setObject(object, true);
    return true;
}
bool finalizeTouch(se::State& state) {
    static_cast<Touch*>(state.nativeThisObject())->release();
    return true;
}
SE_BIND_FINALIZE_FUNC(finalizeTouch)
bool constructTouch(se::State& state) {
    auto* touch = new Touch();
    touch->addRef();
    state.thisObject()->setRawPrivateData(touch);
    return true;
}
void constructTouchRegistry(const v8::FunctionCallbackInfo<v8::Value>& args) {
    if (!args.IsConstructCall()) {
        args.GetIsolate()->ThrowException(v8::Exception::TypeError(v8::String::NewFromUtf8Literal(args.GetIsolate(), "Touch constructor requires new")));
        return;
    }
    JsbInvokeScope("constructTouch");
    {
        v8::TryCatch catcher(args.GetIsolate());
        jsbConstructorWrapper(args, constructTouch, _SE(finalizeTouch), touchClass, "constructTouch");
        if (catcher.HasCaught()) {
            catcher.ReThrow();
            return;
        }
    }
    if (!publicConstructor) return;
    auto* isolate = args.GetIsolate();
    const auto context = isolate->GetCurrentContext();
    v8::Local<v8::Value> method, ignored;
    if (!args.This()->Get(context, v8::String::NewFromUtf8Literal(isolate, "setTouchInfo")).ToLocal(&method)) return;
    if (!method->IsFunction()) {
        isolate->ThrowException(v8::Exception::TypeError(v8::String::NewFromUtf8Literal(isolate, "setTouchInfo is not callable")));
        return;
    }
    const auto arg = [&](int i) -> v8::Local<v8::Value> { return i < args.Length() ? args[i] : v8::Local<v8::Value>(v8::Undefined(isolate)); };
    v8::Local<v8::Value> values[]{arg(2)->IsUndefined() ? v8::Local<v8::Value>(v8::Integer::New(isolate, 0)) : arg(2), arg(0), arg(1)};
    method.As<v8::Function>()->Call(context, args.This(), 3, values).ToLocal(&ignored);
}
bool finalizePoint(se::State& state) {
    static_cast<Point*>(state.nativeThisObject())->release();
    return true;
}
SE_BIND_FINALIZE_FUNC(finalizePoint)
bool constructPoint(se::State& state) {
    auto* point = new Point();
    point->addRef();
    state.thisObject()->setRawPrivateData(point);
    return true;
}
SE_BIND_CTOR(constructPoint, pointClass, finalizePoint)
bool getX(se::State& state) {
    if (auto* point = receiver<Point>(state, pointClass)) state.rval().setDouble(point->x);
    return true;
}
SE_BIND_PROP_GET(getX)
bool getY(se::State& state) {
    if (auto* point = receiver<Point>(state, pointClass)) state.rval().setDouble(point->y);
    return true;
}
SE_BIND_PROP_GET(getY)
bool setX(se::State& state) {
    if (state.args().size() != 1 || !state.args()[0].isNumber()) return false;
    if (auto* point = receiver<Point>(state, pointClass)) point->x = state.args()[0].toDouble();
    return true;
}
SE_BIND_PROP_SET(setX)
bool setY(se::State& state) {
    if (state.args().size() != 1 || !state.args()[0].isNumber()) return false;
    if (auto* point = receiver<Point>(state, pointClass)) point->y = state.args()[0].toDouble();
    return true;
}
SE_BIND_PROP_SET(setY)
bool currentPoint(se::State& state) {
    auto* touch = receiver<Touch>(state, touchClass);
    return !touch || pointValue(touch->point(), state.rval());
}
SE_BIND_PROP_GET(currentPoint)
bool previousPoint(se::State& state) {
    auto* touch = receiver<Touch>(state, touchClass);
    return !touch || pointValue(touch->previousPoint(), state.rval());
}
SE_BIND_PROP_GET(previousPoint)
bool startPoint(se::State& state) {
    auto* touch = receiver<Touch>(state, touchClass);
    return !touch || pointValue(touch->startPoint(), state.rval());
}
SE_BIND_PROP_GET(startPoint)
bool lastModified(se::State& state) {
    if (auto* touch = receiver<Touch>(state, touchClass)) state.rval().setDouble(touch->getLastModified());
    return true;
}
SE_BIND_PROP_GET(lastModified)
bool getID(se::State& state) {
    if (auto* touch = receiver<Touch>(state, touchClass)) state.rval().setDouble(touch->getID());
    return true;
}
SE_BIND_FUNC(getID)
double normalized(double value) { return value == 0 || std::isnan(value) ? 0 : value; }
bool setInfo(se::State& state) {
    auto* touch = receiver<Touch>(state, touchClass);
    if (!touch) return true;
    double fields[3]{};
    for (size_t i = 0; i < 3 && i < state.args().size(); ++i) {
        if (state.args()[i].isUndefined()) continue;
        if (!state.args()[i].isNumber()) return false;
        fields[i] = state.args()[i].toDouble();
    }
    touch->setTouchInfo(fields[0], fields[1], fields[2]);
    return true;
}
SE_BIND_FUNC(setInfo)
bool numeric(v8::Local<v8::Value> value, double& number) {
    if (value->IsNumber()) {
        number = value.As<v8::Number>()->Value();
        return true;
    }
    v8::Isolate::GetCurrent()->ThrowException(v8::Exception::TypeError(v8::String::NewFromUtf8Literal(v8::Isolate::GetCurrent(), "Touch coordinates must be numbers")));
    return false;
}
bool member(v8::Local<v8::Object> object, const char* name, double& number) {
    auto* isolate = v8::Isolate::GetCurrent();
    v8::Local<v8::Value> value;
    return object->Get(isolate->GetCurrentContext(), v8::String::NewFromUtf8(isolate, name).ToLocalChecked()).ToLocal(&value) && numeric(value, number);
}
void writePoint(const v8::FunctionCallbackInfo<v8::Value>& args, bool previous) {
    auto* object = se::internal::getPrivate(args.GetIsolate(), args.This());
    auto* touch = get_native_touch(object);
    if (!touch) {
        args.GetIsolate()->ThrowException(v8::Exception::TypeError(v8::String::NewFromUtf8Literal(args.GetIsolate(), "Invalid native Touch receiver")));
        return;
    }
    double x = 0, y = 0;
    if (args.Length() && args[0]->IsObject()) {
        const auto object = args[0].As<v8::Object>();
        if (previous) {
            if (!member(object, "x", x) || !member(object, "y", y)) return;
            touch->setPreviousPoint(x, y, cc::Director::getInstance()->getFrameStartTime());
        } else {
            // Resolve each left-hand point before invoking that coordinate's
            // getter. A getter may replace the touch point or throw midway.
            auto* point = touch->point();
            point->addRef();
            bool ok = member(object, "x", x);
            if (ok) point->x = x;
            point->release();
            if (!ok) return;
            point = touch->point();
            point->addRef();
            ok = member(object, "y", y);
            if (ok) point->y = y;
            point->release();
            if (!ok) return;
            touch->markModified(cc::Director::getInstance()->getFrameStartTime());
        }
        return;
    }
    if (args.Length() && !args[0]->IsUndefined() && !numeric(args[0], x)) return;
    if (args.Length() > 1 && !args[1]->IsUndefined() && !numeric(args[1], y)) return;
    const auto time = cc::Director::getInstance()->getFrameStartTime();
    if (previous)
        touch->setPreviousPoint(normalized(x), normalized(y), time);
    else
        touch->setPoint(normalized(x), normalized(y), time);
}
void setPoint(const v8::FunctionCallbackInfo<v8::Value>& args) { writePoint(args, false); }
void setPrevious(const v8::FunctionCallbackInfo<v8::Value>& args) { writePoint(args, true); }
bool install(se::State& state) {
    if ((state.args().size() != 2 && state.args().size() != 3) || !state.args()[0].isObject() || !state.args()[1].isObject()) return false;
    publicConstructor = state.args().size() == 3 && state.args()[2].isBoolean() && state.args()[2].toBoolean();
    touchPrototype.setObject(state.args()[0].toObject(), true);
    if (!configure_native_pointer_math(state.args()[0].toObject(), state.args()[1].toObject())) return false;
    se::Value location;
    if (!touchPrototype.toObject()->getProperty("getLocation", &location) || !location.isObject()) return false;
    locationMethod.setObject(location.toObject(), true);
    if (!capturePart(touchPrototype.toObject(), "lastModified", publicModifiedGetter, true)) return false;
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    if (!pointClass->getProto()->_getJSObject()->SetPrototype(context, state.args()[1].toObject()->_getJSObject()).FromMaybe(false) || !pointClass->getProto()->_getJSObject()->Delete(context, v8::String::NewFromUtf8Literal(isolate, "constructor")).FromMaybe(false)) return false;
    if (publicConstructor) {
        se::Value ns, director;
        if (!se::ScriptEngine::getInstance()->getGlobalObject()->getProperty("jsb", &ns) || !ns.isObject() || !ns.toObject()->getProperty("Director", &director) || !director.isObject()) return false;
        auto *owner = director.toObject();
        if (!owner->deleteProperty("_Touch")) return false;
        se::Value selected;
        if (touchInstaller.isObject() && owner->getProperty("_installNativeTouch", &selected) && selected.isObject() &&
            selected.toObject()->strictEquals(touchInstaller.toObject()) && owner->deleteProperty("_installNativeTouch")) {
            touchInstaller.setUndefined();
        }
    }
    return true;
}
SE_BIND_FUNC(install)
} // namespace

cc::input::Touch* get_native_touch(se::Object* object) {
    return object && object->_getClass() == touchClass ? static_cast<Touch*>(object->getPrivateData()) : nullptr;
}
bool hasTouchMethod(se::Object* object, const char* name, const se::Value& expected) {
    return get_native_touch(object) && matchesPart(object, name, expected);
}
bool has_native_touch_id(se::Object* object) { return hasTouchMethod(object, "getID", idMethod); }
bool has_native_touch_location(se::Object* object) {
    auto* touch = get_native_touch(object);
    if (!touch || !hasTouchMethod(object, "getLocation", locationMethod) || !matchesPart(object, "_point", currentGetter, true)) return false;
    auto* point = se::NativePtrToObjectMap::findFirst(touch->point());
    return !point || (matchesPart(point, "x", pointGetters[0], true) && matchesPart(point, "y", pointGetters[1], true));
}
bool has_native_touch_update(se::Object* object) {
    return has_native_touch_location(object) && hasTouchMethod(object, "setPoint", pointMethod) && hasTouchMethod(object, "setPrevPoint", previousMethod);
}
bool has_native_touch_expiry(se::Object* object) {
    return has_native_touch_id(object) && matchesPart(object, "lastModified", publicModifiedGetter, true) && matchesPart(object, "_lastModified", modifiedGetter, true);
}
bool native_touch_creation_is_default() { return touchPrototype.isObject() && matchesPart(touchPrototype.toObject(), "setTouchInfo", infoMethod); }
void set_native_touch_peer_observer(void (*observer)(cc::input::Touch*, se::Object*)) { peerObserver = observer; }
bool native_touch_to_se(cc::input::Touch* touch, se::Value& value) {
    if (!touch) {
        value.setNull();
        return true;
    }
    if (auto* peer = se::NativePtrToObjectMap::findFirst(touch)) {
        value.setObject(peer, true);
        if (peerObserver) peerObserver(touch, peer);
        return true;
    }
    if (!touchClass || !touchPrototype.isObject()) return false;
    auto* object = se::Object::createObjectWithClass(touchClass);
    touch->addRef();
    object->setRawPrivateData(touch);
    auto* isolate = v8::Isolate::GetCurrent();
    if (!object->_getJSObject()->SetPrototype(isolate->GetCurrentContext(), touchPrototype.toObject()->_getJSObject()).FromMaybe(false)) return false;
    value.setObject(object, true);
    if (peerObserver) peerObserver(touch, object);
    return true;
}
bool register_native_touch(se::Object* directorClass) {
    se::Value ns;
    if (!se::ScriptEngine::getInstance()->getGlobalObject()->getProperty("jsb", &ns) || !ns.isObject() || !register_native_pointer_constructors(ns.toObject()) || !register_native_event_target(ns.toObject())) return false;
    touchClass = se::Class::create("Touch", ns.toObject(), nullptr, _SE(constructTouch));
    touchClass->defineFinalizeFunction(_SE(finalizeTouch));
    touchClass->defineFunction("getID", _SE(getID));
    touchClass->defineFunction("setTouchInfo", _SE(setInfo));
    touchClass->defineFunction("setPoint", setPoint);
    touchClass->defineFunction("setPrevPoint", setPrevious);
    touchClass->defineProperty("_point", _SE(currentPoint), nullptr);
    touchClass->defineProperty("_prevPoint", _SE(previousPoint), nullptr);
    touchClass->defineProperty("_startPoint", _SE(startPoint), nullptr);
    touchClass->defineProperty("_lastModified", _SE(lastModified), nullptr);
    se::Value method;
    if (!touchClass->install() || !touchClass->getProto()->getProperty("getID", &method)) return false;
    {
        se::Value constructor;
        if (!ns.toObject()->getProperty("Touch", &constructor) || !constructor.isObject() || !directorClass->setProperty("_Touch", constructor)) return false;
        if (!constructor.toObject()->_getJSObject()->DefineOwnProperty(v8::Isolate::GetCurrent()->GetCurrentContext(), v8::String::NewFromUtf8Literal(v8::Isolate::GetCurrent(), "length"), v8::Integer::New(v8::Isolate::GetCurrent(), 2), static_cast<v8::PropertyAttribute>(v8::ReadOnly | v8::DontEnum)).FromMaybe(false)) return false;
    }
    idMethod.setObject(method.toObject(), true);
    if (!capturePart(touchClass->getProto(), "setPoint", pointMethod) || !capturePart(touchClass->getProto(), "setPrevPoint", previousMethod) || !capturePart(touchClass->getProto(), "setTouchInfo", infoMethod) || !capturePart(touchClass->getProto(), "_point", currentGetter, true) || !capturePart(touchClass->getProto(), "_lastModified", modifiedGetter, true)) return false;
    {
        se::HandleObject value(se::Object::createPlainObject());
        pointNamespace.setObject(value.get(), true);
    }
    pointClass = se::Class::create("_TouchPoint", pointNamespace.toObject(), nullptr, _SE(constructPoint));
    pointClass->defineFinalizeFunction(_SE(finalizePoint));
    pointClass->defineProperty("x", _SE(getX), _SE(setX));
    pointClass->defineProperty("y", _SE(getY), _SE(setY));
    if (!pointClass->install() || !directorClass->defineFunction("_installNativeTouch", _SE(install)) ||
        !directorClass->getProperty("_installNativeTouch", &touchInstaller)) return false;
    if (!capturePart(pointClass->getProto(), "x", pointGetters[0], true) || !capturePart(pointClass->getProto(), "y", pointGetters[1], true)) return false;
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        peerObserver = nullptr;
        publicConstructor = false;
        touchInstaller.setUndefined();
        pointNamespace.setUndefined();
        for (auto* value : {&touchPrototype, &idMethod, &locationMethod, &pointMethod, &previousMethod, &infoMethod, &currentGetter,
                            &modifiedGetter, &publicModifiedGetter, &pointGetters[0], &pointGetters[1]}) value->setUndefined();
        touchClass = pointClass = nullptr;
    });
    return true;
}
#else
bool register_native_touch(se::Object*) { return true; }
cc::input::Touch* get_native_touch(se::Object*) { return nullptr; }
bool has_native_touch_id(se::Object*) { return false; }
bool has_native_touch_location(se::Object*) { return false; }
bool has_native_touch_update(se::Object*) { return false; }
bool has_native_touch_expiry(se::Object*) { return false; }
bool native_touch_creation_is_default() { return false; }
void set_native_touch_peer_observer(void (*)(cc::input::Touch*, se::Object*)) {}
bool native_touch_to_se(cc::input::Touch*, se::Value&) { return false; }
#endif
