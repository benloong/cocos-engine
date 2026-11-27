/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/jsb_touch_manager.h"
#include "bindings/jswrapper/config.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <chrono>
    #include <cmath>
    #include <map>
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/jsb_conversions.h"
    #include "bindings/manual/jsb_touch.h"
    #include "core/Director.h"

namespace {
using Input = cc::input::PointerInput;
using Object = v8::Local<v8::Object>;
using Value = v8::Local<v8::Value>;
se::Value manager, settings, originals, defaults, callback;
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
bool ownValue(Object object, const char* name, Value& value) {
    if (object->IsProxy()) return false;
    Value desc, writable;
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    return object->GetOwnPropertyDescriptor(context, key(name)).ToLocal(&desc) && desc->IsObject() && get(desc.As<v8::Object>(), "writable", writable) && writable->IsBoolean() && get(desc.As<v8::Object>(), "value", value);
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
    return manager.toObject()->_getJSObject()->GetOwnPropertyDescriptor(v8::Isolate::GetCurrent()->GetCurrentContext(), key("_ccprivate$_touchMap")).ToLocal(&descriptor) && descriptor->IsObject() && get(descriptor.As<v8::Object>(), "get", getter) && get(descriptor.As<v8::Object>(), "set", setter) && getter->StrictEquals(mapGetter.toObject()->_getJSObject()) && setter->StrictEquals(mapSetter.toObject()->_getJSObject());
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
        if (descriptor->IsObject()) return get(descriptor.As<v8::Object>(), "value", method) && get(defaults.toObject()->_getJSObject(), expected, saved) && method->StrictEquals(saved);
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
    if (!exposed) return true;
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
                if (!get(descriptor.As<v8::Object>(), expected.first == "size" ? "get" : "value", method) || !method->StrictEquals(expected.second.toObject()->_getJSObject())) return false;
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
    if (state.args().size() != 5) return false;
    for (const auto& arg : state.args())
        if (!arg.isObject()) return false;
    manager.setObject(state.args()[0].toObject(), true);
    settings.setObject(state.args()[1].toObject(), true);
    originals.setObject(state.args()[2].toObject(), true);
    defaults.setObject(state.args()[3].toObject(), true);
    callback.setObject(state.args()[4].toObject(), true);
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
    return syncView();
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
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        input().setTouchTableObserver(nullptr);
        set_native_touch_peer_observer(nullptr);
        peers.clear();
        exposed = legacyView = mirroring = false;
        mapMethods.clear();
        for (auto* value : {&manager, &settings, &originals, &defaults, &callback, &mapGetter, &mapSetter}) value->setUndefined();
    });
    return directorClass->defineFunction("_installNativeTouchManager", _SE(install)) && directorClass->defineFunction("_touchManager", _SE(command));
}
#else
bool register_native_touch_manager(se::Object*) { return true; }
bool prepare_native_touch_manager(cc::input::PointerInput::Environment*) { return true; }
#endif
