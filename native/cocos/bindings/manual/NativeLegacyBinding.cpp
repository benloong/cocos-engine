/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeLegacyBinding.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include "bindings/auto/jsb_scene_auto.h"
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"

namespace cc::bindings {
namespace {
struct RegisteredMethod {
    se::Value method;
    bool (*callback)(se::State &);
    bool instance;
    bool (*receiverCheck)(se::Object *);
};

std::vector<RegisteredMethod> methods;
} // namespace

bool registerLegacyBindingMethod(se::Object *owner, const char *name, bool (*callback)(se::State &),
                                 bool instance, bool (*receiverCheck)(se::Object *)) {
    se::Value method;
    if (!owner->getProperty(name, &method) || !method.isObject()) {
        return false;
    }
    if (methods.empty()) {
        se::ScriptEngine::getInstance()->addBeforeCleanupHook([] { methods.clear(); });
    }
    methods.push_back({se::Value(method.toObject(), true), callback, instance, receiverCheck});
    return true;
}

bool invokeLegacyBindingMethod(LegacyBindingValue receiver, LegacyBindingValue method,
                               const LegacyBindingArguments &arguments, LegacyBindingValue &result, bool &handled) {
    handled = false;
    auto *isolate = v8::Isolate::GetCurrent();
    for (const auto &entry : methods) {
        if (!method->StrictEquals(entry.method.toObject()->_getJSObject())) {
            continue;
        }
        se::Object *owner = nullptr;
        se::Value wrapped;
        if (entry.instance) {
            auto *object = receiver->IsObject() && !receiver->IsProxy() ? se::internal::getPrivate(isolate, receiver) : nullptr;
            if (!object || !object->getPrivateData()) {
                return true;
            }
            const bool valid = entry.receiverCheck ? entry.receiverCheck(object)
                                                   : object->_getClass() == __jsb_cc_Node_class || object->_getClass() == __jsb_cc_Scene_class;
            if (!valid) {
                return true;
            }
            se::internal::jsToSeValue(isolate, receiver, &wrapped);
            owner = wrapped.toObject();
        }
        handled = true;
        se::ValueArray values(arguments.size());
        for (size_t i = 0; i < arguments.size(); ++i) {
            se::internal::jsToSeValue(isolate, arguments[i], &values[i]);
        }
        se::State state(owner, values);
        v8::TryCatch catcher(isolate);
        entry.callback(state);
        if (catcher.HasCaught()) {
            catcher.ReThrow();
            return false;
        }
        se::internal::seToJsValue(isolate, state.rval(), &result);
        return true;
    }
    return true;
}
} // namespace cc::bindings
#endif
