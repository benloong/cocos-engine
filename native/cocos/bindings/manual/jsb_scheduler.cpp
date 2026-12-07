/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "bindings/manual/jsb_scheduler.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <set>
    #include "bindings/auto/jsb_scene_auto.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativeEventScope.h"
    #include "bindings/manual/NativeSchedulerCompatibility.h"
    #include "bindings/manual/jsb_conversions.h"
    #include "core/Director.h"
    #include "core/Scheduler.h"

namespace {
se::Class *controllerClass{nullptr};
se::Value schedulerUpdate;
se::Value callbackBridge;
bool nativeCallbacks{false};
bool generatedRegistration{false};
std::set<cc::core::Scheduler *> controllers;
uint64_t nextHandle{0};

se::Object *wrapper(cc::core::Scheduler *scheduler) {
    auto *engine = se::ScriptEngine::getInstance();
    if (!engine->isValid() || engine->isInCleanup() || engine->isGarbageCollecting() || !se::NativePtrToObjectMap::isValid()) return nullptr;
    return se::NativePtrToObjectMap::findFirst(scheduler);
}
v8::Local<v8::Object> table(se::Object *owner, bool create) {
    auto *isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    const auto key = v8::Private::ForApi(isolate, v8::String::NewFromUtf8Literal(isolate, "cc.scheduler.callbacks"));
    v8::Local<v8::Value> value;
    if (owner->_getJSObject()->GetPrivate(context, key).ToLocal(&value) && value->IsObject()) return value.As<v8::Object>();
    if (!create) return {};
    auto result = v8::Object::New(isolate);
    result->SetPrototype(context, v8::Null(isolate)).Check();
    owner->_getJSObject()->SetPrivate(context, key, result).Check();
    return result;
}
uint64_t store(se::Object *owner, const se::Value &target, const se::Value &callback = se::Value()) {
    auto *isolate = v8::Isolate::GetCurrent();
    auto context = isolate->GetCurrentContext();
    auto entry = v8::Array::New(isolate, 2);
    entry->Set(context, 0, target.toObject()->_getJSObject()).Check();
    v8::Local<v8::Value> method;
    se::internal::seToJsValue(isolate, callback, &method);
    entry->Set(context, 1, method).Check();
    const auto handle = ++nextHandle;
    table(owner, true)->Set(context, v8::Number::New(isolate, static_cast<double>(handle)), entry).Check();
    return handle;
}
void forget(cc::core::Scheduler *scheduler, uint64_t handle) {
    auto *owner = wrapper(scheduler);
    if (!owner) return;
    se::AutoHandleScope scope;
    auto data = table(owner, false);
    if (!data.IsEmpty()) {
        auto *isolate = v8::Isolate::GetCurrent();
        data->Delete(isolate->GetCurrentContext(), v8::Number::New(isolate, static_cast<double>(handle))).FromMaybe(false);
    }
}
v8::Local<v8::Array> entry(cc::core::Scheduler *scheduler, uint64_t handle) {
    auto *owner = wrapper(scheduler);
    if (!owner) return {};
    auto data = table(owner, false);
    if (data.IsEmpty()) return {};
    auto *isolate = v8::Isolate::GetCurrent();
    v8::Local<v8::Value> value;
    if (!data->Get(isolate->GetCurrentContext(), v8::Number::New(isolate, static_cast<double>(handle))).ToLocal(&value) || !value->IsArray()) return {};
    return value.As<v8::Array>();
}
struct ScriptTarget final : cc::core::Scheduler::Target {
    ScriptTarget(std::string key, cc::core::Scheduler *owner, uint64_t handle) : Target(std::move(key)), owner(owner), handle(handle) {}
    ~ScriptTarget() override { forget(owner, handle); }
    cc::core::Scheduler *owner;
    uint64_t handle;
};
struct ScriptCallback final : cc::core::Scheduler::Callback {
    ScriptCallback(cc::core::Scheduler *owner, uint64_t handle, bool update) : owner(owner), handle(handle), update(update) {}
    ~ScriptCallback() override { forget(owner, handle); }
    cc::core::Scheduler *owner;
    uint64_t handle;
    bool update;
    bool invoke(double elapsed) override {
        se::AutoHandleScope scope;
        auto data = entry(owner, handle);
        if (data.IsEmpty()) return true;
        auto *isolate = v8::Isolate::GetCurrent();
        const auto context = isolate->GetCurrentContext();
        v8::Local<v8::Value> target, method;
        if (!data->Get(context, 0).ToLocal(&target)) return false;
        v8::TryCatch catcher(isolate);
        const bool resolved = update ? target.As<v8::Object>()->Get(context, v8::String::NewFromUtf8Literal(isolate, "update")).ToLocal(&method)
                                     : data->Get(context, 1).ToLocal(&method);
        if (resolved && update && method->IsNullOrUndefined()) return true;
        if (!resolved && !catcher.HasCaught()) return false;
        if (nativeCallbacks) {
            if (!resolved) {
                const auto error = catcher.Exception();
                catcher.Reset();
                se::HandleObject envelope(se::Object::createPlainObject());
                envelope->_getJSObject()->CreateDataProperty(context, v8::String::NewFromUtf8Literal(isolate, "error"), error).Check();
                capture_native_event_error(envelope.get());
                if (catcher.HasCaught()) catcher.ReThrow();
                return false;
            }
            const auto args = v8::Array::New(isolate, 1);
            args->CreateDataProperty(context, 0, v8::Number::New(isolate, elapsed)).Check();
            v8::Local<v8::Value> result;
            const bool ok = native_event_invoke(target, method, args, result);
            if (!ok && catcher.HasCaught()) catcher.ReThrow();
            return ok;
        }
        se::Value receiver, function;
        se::internal::jsToSeValue(isolate, target, &receiver);
        se::internal::jsToSeValue(isolate, resolved ? method : catcher.Exception(), &function);
        catcher.Reset();
        se::Value result;
        const se::Value args[]{receiver, function, se::Value(elapsed), se::Value(!resolved)};
        return callbackBridge.toObject()->call(args, 4, nullptr, &result) && result.isBoolean() && result.toBoolean();
    }
};

bool finalizeController(se::State &s) {
    auto *scheduler = static_cast<cc::core::Scheduler *>(s.nativeThisObject());
    controllers.erase(scheduler);
    scheduler->clear();
    scheduler->release();
    return true;
}
SE_BIND_FINALIZE_FUNC(finalizeController)
bool constructController(se::State &s) {
    auto *scheduler = new cc::core::Scheduler();
    scheduler->addRef();
    s.thisObject()->setRawPrivateData(scheduler);
    controllers.insert(scheduler);
    return true;
}
SE_BIND_CTOR(constructController, controllerClass, finalizeController)

bool dispatch(se::State &s) {
    auto *scheduler = static_cast<cc::core::Scheduler *>(s.nativeThisObject());
    const auto &a = s.args();
    if (a.empty() || !a[0].isNumber()) return false;
    const auto op = a[0].toInt32();
    if (op == 0 || op == 1) {
        if (a.size() != (op == 0 ? 9 : 5) || !a[1].isString() || !a[2].isObject()) return false;
        auto *target = new ScriptTarget(a[1].toString(), scheduler, store(s.thisObject(), a[2]));
        target->addRef();
        auto *callback = new ScriptCallback(scheduler, store(s.thisObject(), a[2], op == 0 ? a[4] : se::Value()), op == 1);
        callback->addRef();
        if (op == 0) {
            callback->identity = a[3].toUint64();
            const auto result = scheduler->schedule(target, callback, a[5].toDouble(), a[6].toDouble(), a[7].toDouble(), a[8].toBoolean());
            auto *array = se::Object::createArrayObject(3);
            array->setArrayElement(0, se::Value(result.updated));
            array->setArrayElement(1, se::Value(result.previous));
            array->setArrayElement(2, se::Value(result.pauseMismatch));
            s.rval().setObject(array);
            array->decRef();
        } else
            s.rval().setBoolean(scheduler->scheduleUpdate(target, callback, a[3].toDouble(), a[4].toBoolean()));
        callback->release();
        target->release();
        return true;
    }
    if (op == 5) {
        scheduler->unscheduleAllWithMinPriority(a[1].toDouble());
        return true;
    }
    if (op == 6) {
        const auto targets = scheduler->pauseAllTargetsWithMinPriority(a[1].toDouble());
        auto *array = se::Object::createArrayObject(targets.size());
        uint32_t i = 0;
        for (auto *value : targets) {
            auto data = entry(scheduler, static_cast<ScriptTarget *>(value)->handle);
            v8::Local<v8::Value> receiver;
            se::Value result;
            if (!data.IsEmpty() && data->Get(v8::Isolate::GetCurrent()->GetCurrentContext(), 0).ToLocal(&receiver)) se::internal::jsToSeValue(v8::Isolate::GetCurrent(), receiver, &result);
            array->setArrayElement(i++, result);
        }
        s.rval().setObject(array);
        array->decRef();
        return true;
    }
    if (op == 10) {
        scheduler->setTimeScale(a[1].toDouble());
        return true;
    }
    if (op == 11) {
        s.rval().setDouble(scheduler->getTimeScale());
        return true;
    }
    if (op == 12) {
        s.rval().setBoolean(scheduler->tick(a[1].toDouble()));
        return true;
    }
    if (a.size() < 2 || !a[1].isString()) return false;
    const auto key = a[1].toString();
    switch (op) {
        case 2: scheduler->unschedule(key, a[2].toUint64()); break;
        case 3: scheduler->unscheduleUpdate(key); break;
        case 4: scheduler->unscheduleAllForTarget(key); break;
        case 7: scheduler->setPaused(key, a[2].toBoolean()); break;
        case 8: s.rval().setBoolean(scheduler->isTargetPaused(key)); break;
        case 9: s.rval().setBoolean(scheduler->isScheduled(key, a[2].toUint64())); break;
        default: return false;
    }
    return true;
}
SE_BIND_FUNC(dispatch)

bool install(se::State &s) {
    if (s.args().size() != 2) return false;
    for (const auto &value : s.args())
        if (!value.isObject() || !value.toObject()->isFunction()) return false;
    schedulerUpdate.setObject(s.args()[0].toObject(), true);
    callbackBridge.setObject(s.args()[1].toObject(), true);
    return true;
}
SE_BIND_FUNC(install)
bool setDirectorScheduler(se::State &s) {
    if (s.args().size() != 1 || !s.args()[0].isObject()) return false;
    auto *scheduler = get_native_scheduler(s.args()[0].toObject());
    if (!scheduler) return false;
    cc::Director::getInstance()->setScheduler(scheduler);
    return true;
}
SE_BIND_FUNC(setDirectorScheduler)
} // namespace
bool register_native_scheduler(se::Object *jsb) {
    auto *cls = se::Class::create("_Scheduler", jsb, nullptr, _SE(constructController));
    cls->defineFinalizeFunction(_SE(finalizeController));
    cls->defineFunction("_dispatch", _SE(dispatch));
    cls->install();
    controllerClass = cls;
    if (!cc::bindings::registerLegacyBindingMethod(cls->getProto(), "_dispatch", dispatch, true, [](se::Object *owner) { return get_native_scheduler(owner) != nullptr; })) return false;
    jsb->defineFunction("_installScheduler", _SE(install));
    __jsb_cc_Director_proto->defineFunction("_setScheduler", _SE(setDirectorScheduler));
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        for (auto *scheduler : controllers) scheduler->clear();
        schedulerUpdate.setUndefined();
        callbackBridge.setUndefined();
        controllerClass = nullptr;
        nativeCallbacks = false;
        generatedRegistration = false;
        cc::bindings::scheduler_compat::reset();
    });
    return true;
}
cc::core::Scheduler *get_native_scheduler(se::Object *object) {
    return object && object->_getClass() == controllerClass ? static_cast<cc::core::Scheduler *>(object->getPrivateData()) : nullptr;
}
bool is_native_scheduler_update(se::Object *method) {
    return schedulerUpdate.isObject() && method && method->strictEquals(schedulerUpdate.toObject());
}
void configure_native_scheduler_callbacks(se::Object *update) {
    schedulerUpdate.setObject(update, true);
    nativeCallbacks = true;
}
namespace cc::bindings {
bool registerDirectorScheduler(se::State &s) {
    const auto &args = s.args();
    if (args.size() != 1 || !args[0].isObject() || !args[0].toObject()->isFunction()) return false;
    configure_native_scheduler_callbacks(args[0].toObject());
    generatedRegistration = true;
    return true;
}

bool bindDirectorScheduler(se::State &s) { return setDirectorScheduler(s); }
bool usesGeneratedDirectorScheduler() { return generatedRegistration; }
} // namespace cc::bindings
#else
bool register_native_scheduler(se::Object *) { return true; }
cc::core::Scheduler *get_native_scheduler(se::Object *) { return nullptr; }
bool is_native_scheduler_update(se::Object *) { return false; }
void configure_native_scheduler_callbacks(se::Object *) {}
namespace cc::bindings {
bool registerDirectorScheduler(se::State &) { return false; }
bool bindDirectorScheduler(se::State &) { return false; }
bool usesGeneratedDirectorScheduler() { return false; }
}
#endif
