/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeSceneAssetCompatibility.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativeEventScope.h"
    #include "bindings/manual/NativePointerMethods.h"
    #include "core/Director.h"

namespace {
using namespace cc::bindings::scene_asset_compat;

v8::Isolate *isolate() { return v8::Isolate::GetCurrent(); }
v8::Local<v8::Context> context() { return isolate()->GetCurrentContext(); }
v8::Local<v8::String> key(const char *name) {
    return v8::String::NewFromUtf8(isolate(), name, v8::NewStringType::kInternalized).ToLocalChecked();
}
Value undefined() { return v8::Undefined(isolate()); }
bool truth(Value value) { return value->BooleanValue(isolate()); }
bool fail(const char *message) {
    isolate()->ThrowException(v8::Exception::TypeError(key(message)));
    return false;
}
bool get(Value owner, Value name, Value &result) { return read(owner, name, result); }
bool get(Value owner, const char *name, Value &result) { return read(owner, key(name), result); }
bool set(Value owner, Value name, Value value) { return write(owner, name, value); }
bool set(Value owner, const char *name, Value value) { return write(owner, key(name), value); }
bool call(Value method, Value receiver, const Arguments &arguments, Value &result) {
    return invoke(method, receiver, arguments, result);
}
bool dynamic(Value receiver, const char *name, const Arguments &arguments, Value &result) {
    Value method;
    return get(receiver, name, method) && call(method, receiver, arguments, result);
}

bool legacySceneLoading{false};
bool own(Object object, const char *name, Value &result) {
    Value descriptor;
    return object->GetOwnPropertyDescriptor(context(), key(name)).ToLocal(&descriptor) &&
           descriptor->IsObject() && descriptor.As<v8::Object>()->Get(context(), key("value")).ToLocal(&result);
}

bool sceneType(Value setup, Value input, bool assertPresent, Value &result) {
    Value type, method, ignored, condition;
    bool instance;
    result = input;
    if (!get(setup, "asset", type) || !type->IsObject() || !result->InstanceOf(context(), type.As<v8::Object>()).To(&instance)) return false;
    if (instance && !get(result, "scene", result)) return false;
    if (!get(setup, "assert", method)) return false;
    if (assertPresent && (!booleanValue(result, condition) || !call(method, undefined(), {condition, v8::Integer::New(isolate(), 1205)}, ignored))) return false;
    return get(setup, "scene", type) && type->IsObject() && result->InstanceOf(context(), type.As<v8::Object>()).To(&instance) && call(method, undefined(), {v8::Boolean::New(isolate(), instance), v8::Integer::New(isolate(), 1216)}, ignored);
}
bool sceneTimer(const char *name, Value sceneName) {
    Value console, method, ignored;
    v8::Local<v8::String> label;
    return get(context()->Global(), "console", console) && get(console, name, method) && sceneName->ToString(context()).ToLocal(&label) && call(method, console, {v8::String::Concat(isolate(), key("LoadScene "), label)}, ignored);
}
} // namespace

namespace cc::bindings::scene_asset_compat {
bool installDirectorLoadingState(Object owner, Object descriptors) {
    Value expected, current, previous, value, configurable, enumerable, writable;
    if (!get(descriptors, "_loadingScene", expected) || !owner->GetOwnPropertyDescriptor(context(), key("_loadingScene")).ToLocal(&current)) return false;
    // Only replace the unchanged bootstrap data field. User accessors and
    // alternate shells keep their existing boundary behavior.
    if (!expected->IsObject() || !current->IsObject() || !own(expected.As<v8::Object>(), "value", previous) || !own(current.As<v8::Object>(), "value", value) || !previous->StrictEquals(value) || !value->IsString()) return true;
    if (!get(current, "configurable", configurable) || !get(current, "enumerable", enumerable) || !get(current, "writable", writable)) return false;
    if (!configurable->IsTrue() || !writable->IsTrue()) return true;
    Value getter, setter;
    if (!makeMethod(DIRECTOR_LOADING_GET, "get", 0, {}, getter, false, true) || !makeMethod(DIRECTOR_LOADING_SET, "set", 1, {}, setter, false, true)) return false;
    const v8::String::Value characters(isolate(), value);
    if (!*characters) return false;
    cc::Director::getInstance()->setLoadingScene(std::u16string(*characters, *characters + characters.length()));
    v8::PropertyDescriptor descriptor(getter, setter);
    descriptor.set_enumerable(truth(enumerable));
    descriptor.set_configurable(true);
    return owner->DefineProperty(context(), key("_loadingScene"), descriptor).FromMaybe(false);
}

bool installLegacyDirectorSceneMethods(Object owner, Object own, Object prototype, Object descriptors, Value scenes, Value native) {
    if (!installMember(owner, own, "runSceneImmediate", DIRECTOR_SCENE_IMMEDIATE, 3, false, NO_SETTER, {scenes, native}, false, true)) return false;
    for (const auto &[name, kind] : {std::pair<const char *, Method>{"runScene", DIRECTOR_SCENE_DEFERRED},
                                     {"loadScene", DIRECTOR_SCENE_LOAD},
                                     {"preloadScene", DIRECTOR_SCENE_PRELOAD}}) {
        if (!installMember(prototype, descriptors, name, kind, 3, false, NO_SETTER, {scenes, native}, true, true)) return false;
    }
    return true;
}

bool dispatchScene(Method kind, Object data, Value receiver, const Arguments &arguments, Value &result) {
    const auto arg = [&](size_t index) { return index < arguments.size() ? arguments[index] : undefined(); };
    const auto capture = [&](uint32_t index, Value &value) { return data->Get(context(), index).ToLocal(&value); };
    Value value, method, ignored, other;
    result = undefined();
    if (kind == DIRECTOR_SCENE_BEFORE || kind == DIRECTOR_SCENE_AFTER) {
        if (!capture(1, method)) return false;
        const bool ok = sceneCallback([&] { return call(method, undefined(), kind == DIRECTOR_SCENE_BEFORE ? Arguments{} : Arguments{v8::Null(isolate()), arg(0)}, ignored); });
        result = v8::Boolean::New(isolate(), ok);
        return true;
    }
    if (kind == DIRECTOR_SCENE_LATER) {
        Value owner, scene, before, launched;
        return capture(1, owner) && capture(2, scene) && capture(3, before) && capture(4, launched) && dynamic(owner, "runSceneImmediate", {scene, before, launched}, ignored);
    }
    if (kind == DIRECTOR_SCENE_IMMEDIATE || kind == DIRECTOR_SCENE_DEFERRED) {
        Value setup, native, scene;
        if (!capture(1, setup) || !capture(2, native) || !sceneType(setup, arg(0), kind == DIRECTOR_SCENE_DEFERRED, scene)) return false;
        if (kind == DIRECTOR_SCENE_DEFERRED) {
            Value event;
            return get(receiver, "once", method) && get(setup, "events", event) && get(event, "END_FRAME", event) && makeMethod(DIRECTOR_SCENE_LATER, "", 0, {receiver, scene, arg(1), arg(2)}, value) && call(method, receiver, {event, value}, ignored);
        }
        return directorScope([&] {
            Value before = undefined(), after = undefined();
            if (!get(native, "_runSceneImmediate", method)) return false;
            if (truth(arg(1)) && !makeMethod(DIRECTOR_SCENE_BEFORE, "", 0, {arg(1)}, before)) return false;
            if (truth(arg(2)) && !makeMethod(DIRECTOR_SCENE_AFTER, "", 1, {arg(2)}, after)) return false;
            return call(method, native, {scene, before, after}, ignored);
        });
    }
    if (kind == DIRECTOR_SCENE_BUNDLE) {
        if (!capture(1, value) || !dynamic(arg(0), "getSceneInfo", {value}, other)) return false;
        result = v8::Boolean::New(isolate(), truth(other));
        return true;
    }
    if (kind == DIRECTOR_LOADING_GET || kind == DIRECTOR_LOADING_SET) {
        auto *director = cc::Director::getInstance();
        if (kind == DIRECTOR_LOADING_GET) {
            const auto &scene = director->getLoadingScene();
            if (scene.empty()) {
                result = key("");
                return true;
            }
            const std::vector<uint16_t> characters(scene.begin(), scene.end());
            v8::Local<v8::String> value;
            if (!v8::String::NewFromTwoByte(isolate(), characters.data(), v8::NewStringType::kNormal, static_cast<int>(characters.size())).ToLocal(&value)) return false;
            result = value;
            return true;
        }
        if (!arg(0)->IsString()) return fail("Director loading scene must be a string");
        const v8::String::Value characters(isolate(), arg(0));
        if (!*characters) return false;
        director->setLoadingScene(std::u16string(*characters, *characters + characters.length()));
        return true;
    }
    if (kind == DIRECTOR_SCENE_LOADED) {
        Value setup, owner, sceneName, launched, unloaded;
        if (!capture(1, setup) || !capture(2, owner) || !capture(3, sceneName) || !capture(4, launched) || !capture(5, unloaded) || !sceneTimer("timeEnd", sceneName) || !set(owner, "_loadingScene", key(""))) return false;
        if (!truth(arg(0))) return dynamic(owner, "runSceneImmediate", {arg(1), unloaded, launched}, ignored);
        if (!get(setup, "error", method) || !call(method, undefined(), {arg(0)}, ignored)) return false;
        return !truth(launched) || call(launched, undefined(), {arg(0)}, ignored);
    }
    if (kind == DIRECTOR_SCENE_LOAD || kind == DIRECTOR_SCENE_PRELOAD) {
        Value setup, manager, bundle;
        if (!capture(1, setup)) return false;
        if (kind == DIRECTOR_SCENE_LOAD) {
            if (!get(receiver, "_loadingScene", value)) return false;
            if (truth(value)) {
                result = v8::False(isolate());
                return get(setup, "warn", method) && get(receiver, "_loadingScene", value) && call(method, undefined(), {v8::Integer::New(isolate(), 1208), arg(0), value}, ignored);
            }
        }
        if (!get(setup, "manager", manager) || !get(manager, "bundles", value) || !get(value, "find", method) || !makeMethod(DIRECTOR_SCENE_BUNDLE, "", 1, {arg(0)}, other) || !call(method, value, {other}, bundle)) return false;
        if (truth(bundle)) {
            if (kind == DIRECTOR_SCENE_PRELOAD) return dynamic(bundle, "preloadScene", {arg(0), v8::Null(isolate()), arg(1), arg(2)}, ignored);
            Value event;
            if (!get(receiver, "emit", method) || !get(setup, "events", event) || !get(event, "BEFORE_SCENE_LOADING", event) || !call(method, receiver, {event, arg(0)}, ignored) || !set(receiver, "_loadingScene", arg(0)) || !sceneTimer("time", arg(0)) || !get(bundle, "loadScene", method) || !makeMethod(DIRECTOR_SCENE_LOADED, "", 2, {setup, receiver, arg(0), arg(1), arg(2)}, value) || !call(method, bundle, {arg(0), value}, ignored)) return false;
            result = v8::True(isolate());
            return true;
        }
        if (kind == DIRECTOR_SCENE_LOAD) {
            result = v8::False(isolate());
            return get(setup, "errorID", method) && call(method, undefined(), {v8::Integer::New(isolate(), 1209), arg(0)}, ignored);
        }
        v8::Local<v8::String> sceneName;
        if (!arg(0)->ToString(context()).ToLocal(&sceneName)) return false;
        const auto message = v8::String::Concat(isolate(), v8::String::Concat(isolate(), key("Can not preload the scene \""), sceneName), key("\" because it is not in the build settings."));
        if (truth(arg(2))) {
            Value type, error;
            if (!get(context()->Global(), "Error", type) || !constructValue(type, {message}, type, error) || !call(arg(2), undefined(), {error}, ignored)) return false;
        }
        return get(setup, "error", method) && call(method, undefined(), {v8::String::Concat(isolate(), key("preloadScene: "), message)}, ignored);
    }
    if (kind == SCENE_LOAD) {
        Value setup, editor, test;
        if (!capture(1, setup) || !set(receiver, "_scene", receiver) || !get(receiver, "_inited", value)) return false;
        if (!truth(value)) {
            if (!get(setup, "test", test) || !get(setup, "editor", editor)) return false;
            if (truth(test) && (!get(setup, "assert", method) || !get(receiver, "_activeInHierarchy", value) || !call(method, undefined(), {v8::Boolean::New(isolate(), !truth(value)), key("Should deactivate ActionManager and EventManager by default")}, ignored))) return false;
            if (!get(setup, "expand", method) || !call(method, undefined(), {receiver}, ignored) || !get(setup, "overrides", method) || !call(method, undefined(), {receiver}, ignored) || !get(receiver, "_onBatchCreated", method)) return false;
            value = v8::False(isolate());
            if (truth(editor) && !get(receiver, "_prefabSyncedInLiveReload", value)) return false;
            if (!call(method, receiver, {value}, ignored) || !set(receiver, "_inited", v8::True(isolate()))) return false;
        }
        return get(setup, "children", method) && call(method, undefined(), {receiver}, ignored) && get(setup, "load", value) && dynamic(value, "call", {receiver}, ignored);
    }
    if (kind == SCENE_BATCH) {
        Value setup;
        if (!capture(1, setup)) return false;
        if (!get(receiver, "_parent", value)) return false;
        if (truth(value) && (!get(receiver, "_parent", value) || !get(value, "children", value) || !dynamic(value, "indexOf", {receiver}, value) || !set(receiver, "_siblingIndex", value))) return false;
        Value children, length;
        if (!get(receiver, "_children", children) || !get(children, "length", length)) return false;
        for (double i = 0;; ++i) {
            int order;
            bool unordered;
            if (!compare_native_pointer_values(v8::Number::New(isolate(), i), length, order, unordered)) return false;
            if (unordered || order >= 0) break;
            Value child;
            if (!get(children, v8::Number::New(isolate(), i), child) || !set(child, "_siblingIndex", v8::Number::New(isolate(), i)) || !dynamic(child, "_onBatchCreated", {arg(0)}, ignored)) return false;
        }
        return true;
    }
    return false;
}
} // namespace cc::bindings::scene_asset_compat

namespace cc::bindings {
bool installLegacySceneLoading(const se::Value &prototype, const se::Value &descriptors, const se::Value &loading) {
    using namespace scene_asset_compat;
    if (!legacySceneLoading) {
        se::ScriptEngine::getInstance()->addBeforeCleanupHook([] { legacySceneLoading = false; });
        legacySceneLoading = true;
    }
    const auto owner = prototype.toObject()->_getJSObject();
    const auto snapshot = descriptors.toObject()->_getJSObject();
    return installMember(owner, snapshot, "_load", SCENE_LOAD, 0, false, NO_SETTER, {loading.toObject()->_getJSObject()}, false, true) &&
           installMember(owner, snapshot, "_onBatchCreated", SCENE_BATCH, 1, false, NO_SETTER, {loading.toObject()->_getJSObject()}, false, true);
}

bool adaptLegacySceneLoading(const se::Value &scene, bool &handled) {
    handled = legacySceneLoading;
    if (!handled) return true;
    v8::TryCatch catcher(isolate());
    scene_asset_compat::Value owner, ignored;
    se::internal::seToJsValue(isolate(), scene, &owner);
    const bool ok = dynamic(owner, "_load", {}, ignored);
    if (!ok && catcher.HasCaught()) {
        const auto error = catcher.Exception();
        catcher.Reset();
        se::HandleObject envelope(se::Object::createPlainObject());
        envelope->_getJSObject()->CreateDataProperty(context(), key("error"), error).Check();
        capture_native_event_error(envelope.get());
        if (catcher.HasCaught()) catcher.ReThrow();
    }
    return ok;
}
} // namespace cc::bindings
#endif
