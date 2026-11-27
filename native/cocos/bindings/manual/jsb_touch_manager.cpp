/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/jsb_touch_manager.h"
#include "bindings/jswrapper/config.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <array>
    #include <chrono>
    #include <cmath>
    #include <map>
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativePointerMethods.h"
    #include "bindings/manual/jsb_conversions.h"
    #include "bindings/manual/jsb_touch.h"
    #include "core/Director.h"

namespace {
using Input = cc::input::PointerInput;
using Object = v8::Local<v8::Object>;
using Value = v8::Local<v8::Value>;
se::Value manager, settings, originals, defaults, callback;
enum Method {
    GET,
    ALL,
    COUNT,
    RELEASE,
    GET_OR_CREATE,
    CREATE,
    UPDATE,
    CAPACITY,
    METHOD_COUNT
};
std::array<se::Value, METHOD_COUNT> rawMethods;
se::Value rawMacro, rawTemp, rawTouch, rawLog, rawReflectGet, rawConstruct;
se::Value rawArrayPrototype, rawArrayPush;
bool rawReady{false};
se::Value mapGetter, mapSetter;
std::map<std::string, se::Value> mapMethods;
struct FailureScope;
FailureScope* activeFailure{nullptr};
struct FailureScope {
    FailureScope* previous{activeFailure};
    bool reported{false};
    FailureScope() { activeFailure = this; }
    ~FailureScope() { activeFailure = previous; }
};
bool exposed{false}, legacyView{false}, mirroring{false};
// Weak native addresses only. JS ownership lives in the manager's private
// table, so removing a touch also releases its script fields and cycles.
std::map<cc::input::Touch*, bool> peers;
Input& input() { return cc::Director::getInstance()->getPointerInput(); }
v8::Local<v8::String> key(const char* name) { return v8::String::NewFromUtf8(v8::Isolate::GetCurrent(), name).ToLocalChecked(); }
v8::Local<v8::Private> privateKey(const char* name) { return v8::Private::ForApi(v8::Isolate::GetCurrent(), key(name)); }
bool get(Object object, const char* name, Value& value) { return object->Get(v8::Isolate::GetCurrent()->GetCurrentContext(), key(name)).ToLocal(&value); }
bool ownPart(Object object, const char* name, Value& value) {
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    Value descriptor;
    if (!object->GetOwnPropertyDescriptor(context, key(name)).ToLocal(&descriptor)) return false;
    value = v8::Undefined(v8::Isolate::GetCurrent());
    return !descriptor->IsObject() || get(object, name, value);
}
bool ownValue(Object object, const char* name, Value& value) {
    if (object->IsProxy()) return false;
    Value desc, writable;
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    return object->GetOwnPropertyDescriptor(context, key(name)).ToLocal(&desc) && desc->IsObject() && ownPart(desc.As<v8::Object>(), "writable", writable) && writable->IsBoolean() && ownPart(desc.As<v8::Object>(), "value", value);
}
bool same(Value first, Value second) { return first->SameValue(second) || (first->IsNumber() && second->IsNumber() && first.As<v8::Number>()->Value() == 0 && second.As<v8::Number>()->Value() == 0); }
Object privateObject(const char* name, bool create) {
    if (!manager.isObject()) return {};
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    Value value;
    const auto object = manager.toObject()->_getJSObject();
    if (!object->GetPrivate(context, privateKey(name)).ToLocal(&value)) return {};
    if (value->IsObject()) return value.As<v8::Object>();
    if (!create) return {};
    auto table = v8::Object::New(isolate);
    if (!table->SetPrototype(context, v8::Null(isolate)).FromMaybe(false) || !object->SetPrivate(context, privateKey(name), table).FromMaybe(false)) return {};
    return table;
}
Value activeMap() {
    auto* isolate = v8::Isolate::GetCurrent();
    Value result;
    if (!manager.isObject() || !manager.toObject()->_getJSObject()->GetPrivate(isolate->GetCurrentContext(), privateKey("cc.touch-map.active")).ToLocal(&result)) return v8::Undefined(isolate);
    return result;
}
v8::Local<v8::Map> nativeMap() {
    auto* isolate = v8::Isolate::GetCurrent();
    Value value;
    if (!manager.isObject() || !manager.toObject()->_getJSObject()->GetPrivate(isolate->GetCurrentContext(), privateKey("cc.touch-map.native")).ToLocal(&value) || !value->IsMap()) return {};
    return value.As<v8::Map>();
}
bool activeIsNative() {
    const auto original = nativeMap();
    return !original.IsEmpty() && activeMap()->StrictEquals(original);
}
bool defaultMapField() {
    if (!manager.isObject() || !mapGetter.isObject() || !mapSetter.isObject()) return false;
    Value descriptor, getter, setter;
    return manager.toObject()->_getJSObject()->GetOwnPropertyDescriptor(v8::Isolate::GetCurrent()->GetCurrentContext(), key("_ccprivate$_touchMap")).ToLocal(&descriptor) && descriptor->IsObject() && ownPart(descriptor.As<v8::Object>(), "get", getter) && ownPart(descriptor.As<v8::Object>(), "set", setter) && getter->StrictEquals(mapGetter.toObject()->_getJSObject()) && setter->StrictEquals(mapSetter.toObject()->_getJSObject());
}
bool isActive(cc::input::Touch* touch) {
    for (const auto& entry : input().touchEntries())
        if (entry.touch == touch) return true;
    return false;
}
v8::Local<v8::String> peerKey(cc::input::Touch* touch) { return key(std::to_string(reinterpret_cast<uintptr_t>(touch)).c_str()); }
void retainPeer(cc::input::Touch* touch, se::Object* peer) {
    if (!manager.isObject() || !isActive(touch)) return;
    const auto table = privateObject("cc.touch-map.peers", true);
    if (table.IsEmpty()) return;
    if (table->CreateDataProperty(v8::Isolate::GetCurrent()->GetCurrentContext(), peerKey(touch), peer->_getJSObject()).FromMaybe(false)) peers[touch] = true;
}
bool mirror() {
    if (!exposed || legacyView || !activeIsNative() || mirroring) return true;
    const auto map = nativeMap();
    if (map.IsEmpty()) return false;
    struct Guard {
        Guard() { mirroring = true; }
        ~Guard() { mirroring = false; }
    } guard;
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    // Delete only removed keys. Clearing/reinserting would revisit surviving
    // entries when a script Map.forEach releases touches during iteration.
    const auto previous = map->AsArray();
    for (uint32_t i = 0; i < previous->Length(); i += 2) {
        Value id;
        if (!previous->Get(context, i).ToLocal(&id)) return false;
        bool present = false;
        for (const auto& entry : input().touchEntries())
            if (same(id, v8::Number::New(isolate, entry.id))) {
                present = true;
                break;
            }
        if (!present && map->Delete(context, id).IsNothing()) return false;
    }
    for (const auto& entry : input().touchEntries()) {
        se::Value value;
        if (!native_touch_to_se(entry.touch, value)) return false;
        const auto id = v8::Number::New(isolate, entry.id);
        Value current;
        if (!map->Get(context, id).ToLocal(&current)) return false;
        if (!current->StrictEquals(value.toObject()->_getJSObject()) && map->Set(context, id, value.toObject()->_getJSObject()).IsEmpty()) return false;
    }
    return true;
}
void tableChanged(Input& source) {
    if (!manager.isObject()) return;
    se::AutoHandleScope scope;
    for (const auto& entry : source.touchEntries())
        if (auto* peer = se::NativePtrToObjectMap::findFirst(entry.touch)) retainPeer(entry.touch, peer);
    if (!source.inTouchBatch()) {
        const auto table = privateObject("cc.touch-map.peers", false);
        const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
        for (auto iter = peers.begin(); iter != peers.end();) {
            if (isActive(iter->first)) {
                ++iter;
                continue;
            }
            if (!table.IsEmpty()) table->Delete(context, peerKey(iter->first)).FromMaybe(false);
            iter = peers.erase(iter);
        }
    }
    mirror();
}
bool syncView() {
    if (!manager.isObject()) return true;
    if (!activeIsNative()) {
        legacyView = true;
        return true;
    }
    if (!exposed && !legacyView) return true;
    const auto map = nativeMap();
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    const auto values = map->AsArray();
    std::vector<Input::TouchEntry> entries;
    for (uint32_t i = 0; i < values->Length(); i += 2) {
        Value id, value;
        se::Value converted;
        if (!values->Get(context, i).ToLocal(&id) || !values->Get(context, i + 1).ToLocal(&value)) return false;
        if (!id->IsNumber() || !value->IsObject()) {
            legacyView = true;
            return true;
        }
        se::internal::jsToSeValue(isolate, value, &converted);
        auto* touch = get_native_touch(converted.toObject());
        if (!touch) {
            legacyView = true;
            return true;
        }
        entries.push_back({id.As<v8::Number>()->Value(), touch});
    }
    bool equal = entries.size() == input().touchEntries().size();
    if (equal)
        for (size_t i = 0; i < entries.size(); ++i) {
            const auto& first = entries[i];
            const auto& second = input().touchEntries()[i];
            if (!same(v8::Number::New(isolate, first.id), v8::Number::New(isolate, second.id)) || first.touch != second.touch) {
                equal = false;
                break;
            }
        }
    legacyView = false;
    if (!equal) {
        const bool previous = mirroring;
        mirroring = true;
        input().replaceTouches(entries);
        mirroring = previous;
    }
    return true;
}
void mapGet(const v8::FunctionCallbackInfo<v8::Value>& args) {
    if (!syncView()) return;
    if (activeIsNative()) {
        exposed = true;
        if (!mirror()) return;
    }
    args.GetReturnValue().Set(activeMap());
}
void mapSet(const v8::FunctionCallbackInfo<v8::Value>& args) {
    if (!args.Length() || !manager.isObject()) return;
    manager.toObject()->_getJSObject()->SetPrivate(args.GetIsolate()->GetCurrentContext(), privateKey("cc.touch-map.active"), args[0]).FromMaybe(false);
    syncView();
}
bool defaultMethod(const char* name, const char* expected) {
    Value method, saved;
    auto object = manager.toObject()->_getJSObject();
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    while (!object.IsEmpty()) {
        if (object->IsProxy()) return false;
        Value descriptor;
        if (!object->GetOwnPropertyDescriptor(context, key(name)).ToLocal(&descriptor)) return false;
        if (descriptor->IsObject()) return ownPart(descriptor.As<v8::Object>(), "value", method) && get(defaults.toObject()->_getJSObject(), expected, saved) && method->StrictEquals(saved);
        auto parent = object->GetPrototype();
        object = parent->IsObject() ? parent.As<v8::Object>() : Object();
    }
    return false;
}
bool defaultHelpers() {
    return defaultMethod("getTouch", "get") && defaultMethod("_ccprivate$_createTouch", "create") && defaultMethod("_ccprivate$_updateTouch", "update") && defaultMethod("_ccprivate$_checkTouchMapSizeMoreThanMax", "capacity");
}
bool readAdmission(Input::Environment& result) {
    auto* isolate = v8::Isolate::GetCurrent();
    Value multi, maximum;
    if (!ownValue(settings.toObject()->_getJSObject(), "ENABLE_MULTI_TOUCH", multi)) return false;
    result.multiTouch = multi->BooleanValue(isolate);
    if (result.multiTouch) {
        if (!ownValue(manager.toObject()->_getJSObject(), "_ccprivate$_maxTouches", maximum) || !maximum->IsNumber()) return false;
        result.maxTouches = maximum.As<v8::Number>()->Value();
    }
    return true;
}
bool readProducerEnvironment(Input::Environment& result) {
    Value multi, timeout, maximum;
    if (!ownValue(settings.toObject()->_getJSObject(), "ENABLE_MULTI_TOUCH", multi) || !ownValue(settings.toObject()->_getJSObject(), "TOUCH_TIMEOUT", timeout) || !timeout->IsNumber()) return false;
    result.multiTouch = multi->BooleanValue(v8::Isolate::GetCurrent());
    result.touchTimeout = timeout.As<v8::Number>()->Value();
    if (result.multiTouch) {
        if (!ownValue(manager.toObject()->_getJSObject(), "_ccprivate$_maxTouches", maximum) || !maximum->IsNumber()) return false;
        result.maxTouches = maximum.As<v8::Number>()->Value();
    }
    result.frameTime = cc::Director::getInstance()->getFrameStartTime();
    result.now = std::chrono::duration_cast<std::chrono::microseconds>(std::chrono::steady_clock::now() - se::ScriptEngine::getInstance()->getStartTime()).count() * .001;
    return true;
}
bool defaultMapMethods() {
    const auto value = activeMap();
    if (!value->IsMap()) return false;
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    for (const auto& expected : mapMethods) {
        auto object = value.As<v8::Object>();
        bool matched = false;
        while (!object.IsEmpty()) {
            if (object->IsProxy()) return false;
            Value descriptor, method;
            if (!object->GetOwnPropertyDescriptor(context, key(expected.first.c_str())).ToLocal(&descriptor)) return false;
            if (descriptor->IsObject()) {
                if (!ownPart(descriptor.As<v8::Object>(), expected.first == "size" ? "get" : "value", method) || !method->StrictEquals(expected.second.toObject()->_getJSObject())) return false;
                matched = true;
                break;
            }
            auto parent = object->GetPrototype();
            object = parent->IsObject() ? parent.As<v8::Object>() : Object();
        }
        if (!matched) return false;
    }
    return true;
}
bool defaultUpdates(double id, const Input::Environment& environment) {
    if (auto* value = input().getTouch(id)) {
        auto* peer = se::NativePtrToObjectMap::findFirst(value);
        return !peer || has_native_touch_update(peer);
    }
    if (!native_touch_creation_is_default()) return false;
    // Keep the existing diagnostic log hooks for capacity/timeout handling.
    // Their native delivery is part of platform frontend integration.
    if (!(input().touchCount() < (environment.multiTouch ? environment.maxTouches : 1))) return false;
    return true;
}
bool invokeOriginal(unsigned operation, const se::Value& receiver, const se::ValueArray& args, se::Value& result, bool failed = false) {
    se::Value method;
    if (failed)
        method = receiver;
    else if (!originals.toObject()->getArrayElement(operation, &method))
        return false;
    se::HandleObject values(se::Object::createArrayObject(args.size()));
    for (uint32_t i = 0; i < args.size(); ++i) values->setArrayElement(i, args[i]);
    se::Value returned, ok;
    if (!callback.toObject()->call({receiver, method, se::Value(values), se::Value(failed)}, nullptr, &returned) || !returned.isObject() || !returned.toObject()->getArrayElement(0, &ok) || !ok.isBoolean()) return false;
    if (!ok.toBoolean()) {
        if (activeFailure) activeFailure->reported = true;
        return false;
    }
    if (!returned.toObject()->getArrayElement(1, &result)) return false;
    return true;
}
auto* isolate() { return v8::Isolate::GetCurrent(); }
auto context() { return isolate()->GetCurrentContext(); }
Value undefined() { return v8::Undefined(isolate()); }
Value js(const se::Value& value) { return value.toObject()->_getJSObject(); }
void root(Value value, se::Value& stored) {
    se::Value converted;
    se::internal::jsToSeValue(isolate(), value, &converted);
    stored.setObject(converted.toObject(), true);
}
bool rawFail(const char* message) {
    isolate()->ThrowException(v8::Exception::TypeError(key(message)));
    return false;
}
bool rawGet(Value owner, const char* name, Value& value) {
    Object object;
    if (!owner->ToObject(context()).ToLocal(&object)) return false;
    if (owner->IsObject()) return get(object, name, value);
    Value args[]{object, key(name), owner};
    return js(rawReflectGet).As<v8::Function>()->Call(context(), undefined(), 3, args).ToLocal(&value);
}
bool rawRun(Method method, Value owner, const std::vector<Value>& args, Value& result);
bool rawCall(Value owner, Value method, const std::vector<Value>& args, Value& result) {
    for (unsigned i = 0; i < METHOD_COUNT; ++i)
        if (rawMethods[i].isObject() && method->StrictEquals(js(rawMethods[i]))) return rawRun(static_cast<Method>(i), owner, args, result);
    if (!method->IsFunction()) return rawFail("TouchManager method is not callable");
    return method.As<v8::Function>()->Call(context(), owner, static_cast<int>(args.size()), const_cast<Value*>(args.data())).ToLocal(&result);
}
bool rawInvoke(Value owner, const char* name, const std::vector<Value>& args, Value& result) {
    Value method;
    return rawGet(owner, name, method) && rawCall(owner, method, args, result);
}
bool rawMap(Value owner, const char* name, const std::vector<Value>& args, Value& result) {
    Value map;
    return rawGet(owner, "_ccprivate$_touchMap", map) && rawInvoke(map, name, args, result);
}
bool rawCompare(Value a, Value b, int& order, bool& unordered) { return compare_native_pointer_values(a, b, order, unordered); }
bool rawNativeArray() {
    Value descriptor, push;
    const auto prototype = js(rawArrayPrototype).As<v8::Object>();
    if (!prototype->GetOwnPropertyDescriptor(context(), key("push")).ToLocal(&descriptor) || !descriptor->IsObject() || !ownPart(descriptor.As<v8::Object>(), "value", push) || !push->StrictEquals(js(rawArrayPush))) return false;
    for (Value current = prototype; current->IsObject(); current = current.As<v8::Object>()->GetPrototype()) {
        if (current->IsProxy()) return false;
        v8::Local<v8::Array> names;
        if (!current.As<v8::Object>()->GetOwnPropertyNames(context(), v8::ALL_PROPERTIES).ToLocal(&names)) return false;
        for (uint32_t i = 0; i < names->Length(); ++i) {
            Value name;
            if (!names->Get(context(), i).ToLocal(&name)) return false;
            if (name->IsUint32()) return false;
            if (!name->IsString()) continue;
            const v8::String::Utf8Value text(isolate(), name);
            if (text.length() && (*text)[0] >= '0' && (*text)[0] <= '9') return false;
        }
    }
    return true;
}
bool rawTyped(Method method, Value owner, const std::vector<Value>& args, Value& result, bool& handled) {
    handled = false;
    if (method > GET_OR_CREATE || !manager.isObject() || !owner->StrictEquals(js(manager)) || !defaultMapField()) return true;
    if (!syncView()) return false;
    if (legacyView || !activeIsNative() || !defaultMapMethods()) return true;
    // Keep the canonical table private for ordinary queries. User push methods
    // and inherited indices need the actual array algorithm and live Map view.
    if (method == ALL && !rawNativeArray()) return true;
    Input::Environment environment;
    environment.frameTime = cc::Director::getInstance()->getFrameStartTime();
    const bool validId = !args.empty() && args[0]->IsNumber();
    if ((method == GET || method == RELEASE) && !validId) return true;
    if (method == GET_OR_CREATE) {
        if (!validId || args.size() < 3 || !args[1]->IsNumber() || !args[2]->IsNumber() || !defaultHelpers()) return true;
        if (!input().getTouch(args[0].As<v8::Number>()->Value()) && !readAdmission(environment)) return true;
        if (!defaultUpdates(args[0].As<v8::Number>()->Value(), environment)) return true;
    }
    handled = true;
    cc::input::Touch* touch = nullptr;
    if (method == GET)
        touch = input().getTouch(args[0].As<v8::Number>()->Value());
    else if (method == RELEASE)
        input().releaseTouch(args[0].As<v8::Number>()->Value());
    else if (method == GET_OR_CREATE)
        touch = input().getOrCreateTouch(args[0].As<v8::Number>()->Value(), args[1].As<v8::Number>()->Value(), args[2].As<v8::Number>()->Value(), environment);
    else if (method == COUNT)
        result = v8::Number::New(isolate(), input().touchCount());
    else {
        const auto values = v8::Array::New(isolate());
        uint32_t index = 0;
        for (auto* entry : input().getAllTouches()) {
            se::Value value;
            if (!native_touch_to_se(entry, value) || !values->CreateDataProperty(context(), index++, js(value)).FromMaybe(false)) return false;
        }
        result = values;
    }
    if (touch) {
        se::Value value;
        if (!native_touch_to_se(touch, value)) return false;
        result = js(value);
    }
    return true;
}
void rawVisitor(const v8::FunctionCallbackInfo<v8::Value>& args) {
    const auto data = args.Data().As<v8::Array>();
    Value owner, now, expire, touch = args.Length() ? args[0] : undefined(), ignored;
    if (!data->Get(context(), 0).ToLocal(&owner) || !data->Get(context(), 1).ToLocal(&now) || !data->Get(context(), 2).ToLocal(&expire)) return;
    if (!expire->IsTrue()) {
        if (touch->BooleanValue(isolate())) rawInvoke(owner, "push", {touch}, ignored);
        return;
    }
    Value modified, elapsed, timeout, id, method;
    int order;
    bool unordered;
    if (!rawGet(touch, "lastModified", modified) || !subtract_native_pointer_values(now, modified, elapsed) || !rawGet(js(rawMacro), "TOUCH_TIMEOUT", timeout) || !rawCompare(elapsed, timeout, order, unordered) || unordered || order <= 0) return;
    if (!rawInvoke(touch, "getID", {}, id) || !rawCall(undefined(), js(rawLog), {v8::Integer::New(isolate(), 2302), id}, ignored) || !rawGet(owner, "releaseTouch", method) || !rawInvoke(touch, "getID", {}, id)) return;
    rawCall(owner, method, {id}, ignored);
}
bool rawForEach(Value owner, Value callbackOwner, Value now = Value()) {
    Value map, method, ignored;
    if (!rawGet(owner, "_ccprivate$_touchMap", map) || !rawGet(map, "forEach", method)) return false;
    const auto data = v8::Array::New(isolate(), 3);
    if (!data->CreateDataProperty(context(), 0, callbackOwner).FromMaybe(false) || !data->CreateDataProperty(context(), 1, now.IsEmpty() ? undefined() : now).FromMaybe(false) || !data->CreateDataProperty(context(), 2, v8::Boolean::New(isolate(), !now.IsEmpty())).FromMaybe(false)) return false;
    v8::Local<v8::Function> visitor;
    return v8::Function::New(context(), rawVisitor, data, 1, v8::ConstructorBehavior::kThrow).ToLocal(&visitor) && rawCall(map, method, {visitor}, ignored);
}
bool rawRun(Method method, Value owner, const std::vector<Value>& args, Value& result) {
    result = undefined();
    const auto arg = [&](size_t i) { return i < args.size() ? args[i] : undefined(); };
    bool handled;
    if (!rawTyped(method, owner, args, result, handled)) return false;
    if (handled) return true;
    Value value, ignored, map, maximum, multi, clock, now;
    if (method == GET) return rawMap(owner, "get", {arg(0)}, result);
    if (method == COUNT) return rawGet(owner, "_ccprivate$_touchMap", map) && rawGet(map, "size", result);
    if (method == RELEASE) return rawMap(owner, "has", {arg(0)}, value) && (!value->BooleanValue(isolate()) || rawMap(owner, "delete", {arg(0)}, ignored));
    if (method == ALL) {
        result = v8::Array::New(isolate());
        return rawForEach(owner, result);
    }
    if (method == GET_OR_CREATE) {
        if (!rawInvoke(owner, "getTouch", {arg(0)}, result)) return false;
        return result->BooleanValue(isolate()) ? rawInvoke(owner, "_ccprivate$_updateTouch", {result, arg(1), arg(2)}, ignored) : rawInvoke(owner, "_ccprivate$_createTouch", {arg(0), arg(1), arg(2)}, result);
    }
    if (method == UPDATE) return rawInvoke(arg(0), "getLocation", {js(rawTemp)}, ignored) && rawInvoke(arg(0), "setPrevPoint", {js(rawTemp)}, ignored) && rawInvoke(arg(0), "setPoint", {arg(1), arg(2)}, ignored);
    if (!rawMap(owner, "has", {arg(0)}, value)) return false;
    if (method == CREATE) {
        if (value->BooleanValue(isolate())) return rawCall(undefined(), js(rawLog), {v8::Integer::New(isolate(), 2301)}, ignored);
        if (!rawInvoke(owner, "_ccprivate$_checkTouchMapSizeMoreThanMax", {arg(0)}, value)) return false;
        if (value->BooleanValue(isolate())) return rawCall(undefined(), js(rawLog), {v8::Integer::New(isolate(), 2300)}, ignored);
        const auto values = v8::Array::New(isolate(), 3);
        if (!values->CreateDataProperty(context(), 0, arg(1)).FromMaybe(false) || !values->CreateDataProperty(context(), 1, arg(2)).FromMaybe(false) || !values->CreateDataProperty(context(), 2, arg(0)).FromMaybe(false)) return false;
        Value parameters[]{js(rawTouch), values};
        if (!js(rawConstruct).As<v8::Function>()->Call(context(), undefined(), 2, parameters).ToLocal(&result)) return false;
        return rawMap(owner, "set", {arg(0), result}, ignored) && rawInvoke(owner, "_ccprivate$_updateTouch", {result, arg(1), arg(2)}, ignored);
    }
    if (value->BooleanValue(isolate())) {
        result = v8::False(isolate());
        return true;
    }
    if (!rawGet(js(rawMacro), "ENABLE_MULTI_TOUCH", multi)) return false;
    maximum = v8::Integer::New(isolate(), 1);
    if (multi->BooleanValue(isolate()) && !rawGet(owner, "_ccprivate$_maxTouches", maximum)) return false;
    int order;
    bool unordered;
    if (!rawGet(owner, "_ccprivate$_touchMap", map) || !rawGet(map, "size", value) || !rawCompare(value, maximum, order, unordered)) return false;
    if (!unordered && order < 0) {
        result = v8::False(isolate());
        return true;
    }
    if (!rawGet(context()->Global(), "performance", clock) || !rawInvoke(clock, "now", {}, now) || !rawForEach(owner, owner, now) || !rawGet(owner, "_ccprivate$_touchMap", map) || !rawGet(map, "size", value) || !rawCompare(maximum, value, order, unordered)) return false;
    result = v8::Boolean::New(isolate(), !unordered && order >= 0);
    return true;
}
void rawMethod(const v8::FunctionCallbackInfo<v8::Value>& args) {
    const auto supplied = args[2].As<v8::Array>();
    std::vector<Value> values;
    for (uint32_t i = 0; i < supplied->Length(); ++i) {
        Value value;
        if (!supplied->Get(context(), i).ToLocal(&value)) return;
        values.push_back(value);
    }
    v8::TryCatch catcher(isolate());
    Value result, error;
    bool ok = rawRun(static_cast<Method>(args.Data().As<v8::Integer>()->Value()), args[1], values, result);
    if (catcher.HasCaught()) {
        error = catcher.Exception();
        catcher.Reset();
    }
    const bool synced = !manager.isObject() || !rawReady || syncView();
    if (!error.IsEmpty()) {
        isolate()->ThrowException(error);
        catcher.ReThrow();
        return;
    }
    if (catcher.HasCaught()) {
        catcher.ReThrow();
        return;
    }
    if (ok && synced)
        args.GetReturnValue().Set(result);
    else {
        rawFail("Native TouchManager operation failed");
        catcher.ReThrow();
    }
}
const char* rawNames[]{"getTouch", "getAllTouches", "getTouchCount", "releaseTouch", "getOrCreateTouch", "_ccprivate$_createTouch", "_ccprivate$_updateTouch", "_ccprivate$_checkTouchMapSizeMoreThanMax"};
bool installRaw(Object metadata) {
    Value prototype, methods;
    if (!get(metadata, "prototype", prototype) || !prototype->IsObject() || prototype->IsProxy() || !get(metadata, "methods", methods) || !methods->IsArray() || methods.As<v8::Array>()->Length() != METHOD_COUNT) return false;
    const char* fields[]{"macro", "tempVec2", "Touch", "logID"};
    se::Value* targets[]{&rawMacro, &rawTemp, &rawTouch, &rawLog};
    for (unsigned i = 0; i < 4; ++i) {
        Value value;
        if (!get(metadata, fields[i], value) || !value->IsObject()) return false;
        root(value, *targets[i]);
    }
    for (unsigned i = 0; i < METHOD_COUNT; ++i) {
        Value original, descriptor, value, writable, configurable, enumerable;
        if (!methods.As<v8::Array>()->Get(context(), i).ToLocal(&original) || !prototype.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key(rawNames[i])).ToLocal(&descriptor)) return false;
        if (!descriptor->IsObject()) continue;
        const auto desc = descriptor.As<v8::Object>();
        if (!ownPart(desc, "value", value) || !value->StrictEquals(original) || !ownPart(desc, "configurable", configurable) || !configurable->IsTrue()) continue;
        if (!ownPart(desc, "writable", writable) || !ownPart(desc, "enumerable", enumerable)) return false;
        const auto flags = static_cast<v8::PropertyAttribute>((writable->IsTrue() ? 0 : v8::ReadOnly) | (enumerable->IsTrue() ? 0 : v8::DontEnum));
        if (!prototype.As<v8::Object>()->DefineOwnProperty(context(), key(rawNames[i]), js(rawMethods[i]), flags).FromMaybe(false)) return false;
    }
    rawReady = true;
    return true;
}
bool command(se::State& state) {
    if (state.args().size() < 2 || !state.args()[0].isNumber() || !manager.isObject()) return false;
    auto* isolate = v8::Isolate::GetCurrent();
    v8::TryCatch catcher(isolate);
    FailureScope failure;
    const auto operation = state.args()[0].toUint32();
    if (operation > 4) return false;
    se::ValueArray args(state.args().begin() + 2, state.args().end());
    const auto receiver = state.args()[1];
    const auto run = [&] {
        if (!receiver.isObject() || !receiver.toObject()->_getJSObject()->StrictEquals(manager.toObject()->_getJSObject()))
            return invokeOriginal(operation, receiver, args, state.rval());
        if (!defaultMapField()) return invokeOriginal(operation, receiver, args, state.rval());
        if (!syncView()) return false;
        bool native = !legacyView && activeIsNative() && defaultMapMethods();
        Input::Environment environment;
        environment.frameTime = cc::Director::getInstance()->getFrameStartTime();
        const bool validId = !args.empty() && args[0].isNumber();
        if (operation == 4 && native) {
            native = validId && args.size() >= 3 && args[1].isNumber() && args[2].isNumber() && defaultHelpers();
            if (native) {
                if (!input().getTouch(args[0].toDouble())) native = readAdmission(environment);
                if (native) native = defaultUpdates(args[0].toDouble(), environment);
            }
        }
        if ((operation == 0 || operation == 3) && !validId) native = false;
        if (!native) {
            // Legacy methods read this live Map view. Adopt ordinary native
            // values after the call; explicit script values stay in their view.
            const bool ok = invokeOriginal(operation, receiver, args, state.rval());
            return syncView() && ok;
        }
        if (operation == 0) {
            auto* value = input().getTouch(args[0].toDouble());
            if (value) return native_touch_to_se(value, state.rval());
        } else if (operation == 1) {
            se::HandleObject result(se::Object::createArrayObject(0));
            uint32_t index = 0;
            for (auto* touch : input().getAllTouches()) {
                se::Value value;
                if (!native_touch_to_se(touch, value) || !result->setArrayElement(index++, value)) return false;
            }
            state.rval().setObject(result);
        } else if (operation == 2)
            state.rval().setDouble(input().touchCount());
        else if (operation == 3)
            input().releaseTouch(args[0].toDouble());
        else {
            auto* value = input().getOrCreateTouch(args[0].toDouble(), args[1].toDouble(), args[2].toDouble(), environment);
            if (value) return native_touch_to_se(value, state.rval());
        }
        return true;
    };
    const bool ok = run();
    if (catcher.HasCaught()) {
        se::Value error, ignored;
        se::internal::jsToSeValue(isolate, catcher.Exception(), &error);
        catcher.Reset();
        invokeOriginal(0, error, {}, ignored, true);
    } else if (!ok && !failure.reported) {
        se::Value error, ignored;
        se::internal::jsToSeValue(isolate, v8::Exception::TypeError(key("Native touch manager operation failed")), &error);
        invokeOriginal(0, error, {}, ignored, true);
    }
    // invokeScriptEvent already carries the actual error to the public caller.
    return true;
}
SE_BIND_FUNC(command)
bool install(se::State& state) {
    if (state.args().size() == 1 && state.args()[0].isObject()) return installRaw(state.args()[0].toObject()->_getJSObject());
    const bool native = state.args().size() == 2 && rawReady;
    if (!native && state.args().size() != 5) return false;
    for (const auto& arg : state.args())
        if (!arg.isObject()) return false;
    manager.setObject(state.args()[0].toObject(), true);
    settings.setObject(state.args()[1].toObject(), true);
    if (native) {
        const auto object = v8::Object::New(isolate());
        const char* names[]{"get", "all", "count", "release", "getOrCreate", "create", "update", "capacity"};
        for (unsigned i = 0; i < METHOD_COUNT; ++i)
            if (!object->CreateDataProperty(context(), key(names[i]), js(rawMethods[i])).FromMaybe(false)) return false;
        root(object, defaults);
        for (unsigned i = 0; i <= GET_OR_CREATE; ++i) {
            Value selected;
            if (!get(js(manager).As<v8::Object>(), rawNames[i], selected)) return false;
            if (selected->StrictEquals(js(rawMethods[i])) && !js(manager).As<v8::Object>()->CreateDataProperty(context(), key(rawNames[i]), selected).FromMaybe(false)) return false;
        }
    } else {
        originals.setObject(state.args()[2].toObject(), true);
        defaults.setObject(state.args()[3].toObject(), true);
        callback.setObject(state.args()[4].toObject(), true);
    }
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    Value map;
    const auto owner = manager.toObject()->_getJSObject();
    if (!ownValue(owner, "_ccprivate$_touchMap", map) || !map->IsMap()) return false;
    if (!owner->SetPrivate(context, privateKey("cc.touch-map.native"), map).FromMaybe(false) || !owner->SetPrivate(context, privateKey("cc.touch-map.active"), map).FromMaybe(false)) return false;
    exposed = map.As<v8::Map>()->Size() != 0;
    legacyView = false;
    auto getter = v8::Function::New(context, mapGet).ToLocalChecked(), setter = v8::Function::New(context, mapSet).ToLocalChecked();
    se::Value value;
    se::internal::jsToSeValue(isolate, getter, &value);
    mapGetter.setObject(value.toObject(), true);
    se::internal::jsToSeValue(isolate, setter, &value);
    mapSetter.setObject(value.toObject(), true);
    v8::PropertyDescriptor descriptor(getter, setter);
    descriptor.set_configurable(true);
    descriptor.set_enumerable(true);
    if (!owner->DefineProperty(context, key("_ccprivate$_touchMap"), descriptor).FromMaybe(false)) return false;
    input().setTouchTableObserver(tableChanged);
    set_native_touch_peer_observer(retainPeer);
    if (!syncView()) return false;
    if (native) {
        Value ns, director;
        if (!get(context->Global(), "jsb", ns) || !ns->IsObject() || !get(ns.As<v8::Object>(), "Director", director) || !director->IsObject()) return false;
        return director.As<v8::Object>()->Delete(context, key("_touchManager")).FromMaybe(false) && director.As<v8::Object>()->Delete(context, key("_installNativeTouchManager")).FromMaybe(false);
    }
    return true;
}
SE_BIND_FUNC(install)
} // namespace

bool prepare_native_touch_manager(Input::Environment* environment) {
    if (!manager.isObject()) return true;
    if (!defaultMapField() || !syncView() || legacyView || !activeIsNative() || !defaultMapMethods() || !defaultHelpers() || !native_touch_creation_is_default() || !defaultMethod("getOrCreateTouch", "getOrCreate") || !defaultMethod("releaseTouch", "release") || !defaultMethod("getAllTouches", "all")) return false;
    for (const auto& entry : input().touchEntries())
        if (auto* peer = se::NativePtrToObjectMap::findFirst(entry.touch))
            if (!has_native_touch_update(peer) || !has_native_touch_expiry(peer)) return false;
    return !environment || readProducerEnvironment(*environment);
}
bool register_native_touch_manager(se::Object* directorClass) {
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    const auto prototype = v8::Map::New(isolate)->GetPrototype().As<v8::Object>();
    for (const auto* name : {"get", "has", "set", "delete", "forEach", "size"}) {
        Value descriptor, method;
        se::Value converted;
        if (!prototype->GetOwnPropertyDescriptor(context, key(name)).ToLocal(&descriptor) || !descriptor->IsObject() || !get(descriptor.As<v8::Object>(), std::string(name) == "size" ? "get" : "value", method) || !method->IsFunction()) return false;
        se::internal::jsToSeValue(isolate, method, &converted);
        mapMethods[name].setObject(converted.toObject(), true);
    }
    Value reflect, method;
    if (!get(context->Global(), "Reflect", reflect) || !reflect->IsObject() || !get(reflect.As<v8::Object>(), "get", method)) return false;
    root(method, rawReflectGet);
    if (!get(reflect.As<v8::Object>(), "construct", method)) return false;
    root(method, rawConstruct);
    const auto arrayPrototype = v8::Array::New(isolate)->GetPrototype().As<v8::Object>();
    root(arrayPrototype, rawArrayPrototype);
    if (!get(arrayPrototype, "push", method)) return false;
    root(method, rawArrayPush);
    const int lengths[]{1, 0, 0, 1, 3, 3, 3, 1};
    for (unsigned i = 0; i < METHOD_COUNT; ++i) {
        v8::Local<v8::Function> target, apply;
        v8::Local<v8::Proxy> proxy;
        const auto handler = v8::Object::New(isolate);
        if (!v8::Function::New(
                 context, [](const v8::FunctionCallbackInfo<v8::Value>&) {}, {}, lengths[i], v8::ConstructorBehavior::kThrow)
                 .ToLocal(&target) ||
            !v8::Function::New(context, rawMethod, v8::Integer::New(isolate, i), 3, v8::ConstructorBehavior::kThrow).ToLocal(&apply)) return false;
        target->SetName(key(rawNames[i]));
        if (!handler->CreateDataProperty(context, key("apply"), apply).FromMaybe(false) || !v8::Proxy::New(context, target, handler).ToLocal(&proxy)) return false;
        root(proxy, rawMethods[i]);
    }
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        input().setTouchTableObserver(nullptr);
        set_native_touch_peer_observer(nullptr);
        peers.clear();
        exposed = legacyView = mirroring = false;
        mapMethods.clear();
        rawReady = false;
        for (auto& method : rawMethods) method.setUndefined();
        for (auto* value : {&rawMacro, &rawTemp, &rawTouch, &rawLog, &rawReflectGet, &rawConstruct, &rawArrayPrototype, &rawArrayPush}) value->setUndefined();
        for (auto* value : {&manager, &settings, &originals, &defaults, &callback, &mapGetter, &mapSetter}) value->setUndefined();
    });
    se::Value installer;
    return directorClass->defineFunction("_installNativeTouchManager", _SE(install)) && directorClass->defineFunction("_touchManager", _SE(command)) && directorClass->getProperty("_installNativeTouchManager", &installer) && installer.isObject() && installer.toObject()->_getJSObject()->DefineOwnProperty(context, key("length"), v8::Integer::New(isolate, 2), static_cast<v8::PropertyAttribute>(v8::ReadOnly | v8::DontEnum)).FromMaybe(false);
}
#else
bool register_native_touch_manager(se::Object*) { return true; }
bool prepare_native_touch_manager(cc::input::PointerInput::Environment*) { return true; }
#endif
