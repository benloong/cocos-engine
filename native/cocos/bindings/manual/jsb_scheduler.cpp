/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "bindings/manual/jsb_scheduler.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include "bindings/auto/jsb_scene_auto.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativeEventScope.h"
    #include "bindings/manual/NativeSchedulerCompatibility.h"
    #include "bindings/manual/jsb_conversions.h"
    #include "core/Director.h"
    #include "core/Scheduler.h"

namespace {
se::Value schedulerUpdate;
se::Value callbackBridge;
bool nativeCallbacks{false};
bool generatedRegistration{false};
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

// The callback adapters retain script targets in the controller's existing
// VM-owned table. Both generated methods and the legacy protocol use it.
bool scheduleTimer(cc::core::Scheduler *scheduler, se::Object *owner, const se::Value *args, se::Value &result) {
    if (!args[0].isString() || !args[1].isObject()) return false;
    auto target = cc::IntrusivePtr<ScriptTarget>(new ScriptTarget(args[0].toString(), scheduler, store(owner, args[1])));
    auto callback = cc::IntrusivePtr<ScriptCallback>(new ScriptCallback(scheduler, store(owner, args[1], args[3]), false));
    callback->identity = args[2].toUint64();
    const auto scheduled = scheduler->schedule(target.get(), callback.get(), args[4].toDouble(), args[5].toDouble(),
                                               args[6].toDouble(), args[7].toBoolean());
    se::HandleObject array(se::Object::createArrayObject(3));
    array->setArrayElement(0, se::Value(scheduled.updated));
    array->setArrayElement(1, se::Value(scheduled.previous));
    array->setArrayElement(2, se::Value(scheduled.pauseMismatch));
    result.setObject(array.get());
    return true;
}

bool scheduleUpdate(cc::core::Scheduler *scheduler, se::Object *owner, const se::Value *args, se::Value &result) {
    if (!args[0].isString() || !args[1].isObject()) return false;
    auto target = cc::IntrusivePtr<ScriptTarget>(new ScriptTarget(args[0].toString(), scheduler, store(owner, args[1])));
    auto callback = cc::IntrusivePtr<ScriptCallback>(new ScriptCallback(scheduler, store(owner, args[1]), true));
    result.setBoolean(scheduler->scheduleUpdate(target.get(), callback.get(), args[2].toDouble(), args[3].toBoolean()));
    return true;
}

bool pauseTargets(cc::core::Scheduler *scheduler, double priority, se::Value &result) {
    const auto targets = scheduler->pauseAllTargetsWithMinPriority(priority);
    se::HandleObject array(se::Object::createArrayObject(targets.size()));
    auto *isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    uint32_t index = 0;
    for (auto *value : targets) {
        auto data = entry(scheduler, static_cast<ScriptTarget *>(value)->handle);
        v8::Local<v8::Value> receiver;
        se::Value target;
        if (!data.IsEmpty() && data->Get(context, 0).ToLocal(&receiver)) se::internal::jsToSeValue(isolate, receiver, &target);
        array->setArrayElement(index++, target);
    }
    result.setObject(array.get());
    return true;
}
} // namespace

namespace cc::bindings {
bool scheduleScriptTimer(se::State &s) {
    auto *scheduler = get_native_scheduler(s.thisObject());
    return scheduler && s.args().size() == 8 && scheduleTimer(scheduler, s.thisObject(), s.args().data(), s.rval());
}

bool scheduleScriptUpdate(se::State &s) {
    auto *scheduler = get_native_scheduler(s.thisObject());
    return scheduler && s.args().size() == 4 && scheduleUpdate(scheduler, s.thisObject(), s.args().data(), s.rval());
}

bool pauseScriptTargets(se::State &s) {
    auto *scheduler = get_native_scheduler(s.thisObject());
    return scheduler && s.args().size() == 1 && pauseTargets(scheduler, s.args()[0].toDouble(), s.rval());
}

bool dispatchLegacyScheduler(se::State &s) {
    auto *scheduler = get_native_scheduler(s.thisObject());
    const auto &a = s.args();
    if (!scheduler || a.empty() || !a[0].isNumber()) return false;
    const auto op = a[0].toInt32();
    if (op == 0) return a.size() == 9 && scheduleTimer(scheduler, s.thisObject(), a.data() + 1, s.rval());
    if (op == 1) return a.size() == 5 && scheduleUpdate(scheduler, s.thisObject(), a.data() + 1, s.rval());
    if (op == 5) {
        if (a.size() < 2) return false;
        scheduler->unscheduleAllWithMinPriority(a[1].toDouble());
        return true;
    }
    if (op == 6) return a.size() >= 2 && pauseTargets(scheduler, a[1].toDouble(), s.rval());
    if (op == 10) {
        if (a.size() < 2) return false;
        scheduler->setTimeScale(a[1].toDouble());
        return true;
    }
    if (op == 11) {
        s.rval().setDouble(scheduler->getTimeScale());
        return true;
    }
    if (op == 12) {
        if (a.size() < 2) return false;
        s.rval().setBoolean(scheduler->tick(a[1].toDouble()));
        return true;
    }
    if (a.size() < 2 || !a[1].isString()) return false;
    if ((op == 2 || op == 7 || op == 9) && a.size() < 3) return false;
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
} // namespace cc::bindings

namespace {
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
    if (!cc::bindings::registerLegacyBindingMethod(__jsb_cc_core_Scheduler_proto, "_dispatch", cc::bindings::dispatchLegacyScheduler, true, [](se::Object *owner) { return get_native_scheduler(owner) != nullptr; })) return false;
    jsb->defineFunction("_installScheduler", _SE(install));
    __jsb_cc_Director_proto->defineFunction("_setScheduler", _SE(setDirectorScheduler));
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        if (se::NativePtrToObjectMap::isValid()) {
            for (const auto &entry : se::NativePtrToObjectMap::instance()) {
                if (auto *scheduler = get_native_scheduler(entry.second)) scheduler->clear();
            }
        }
        schedulerUpdate.setUndefined();
        callbackBridge.setUndefined();
        nativeCallbacks = false;
        generatedRegistration = false;
        cc::bindings::scheduler_compat::reset();
    });
    return true;
}
cc::core::Scheduler *get_native_scheduler(se::Object *object) {
    return object && __jsb_cc_core_Scheduler_class && object->_getClass() == __jsb_cc_core_Scheduler_class
               ? static_cast<cc::core::Scheduler *>(object->getPrivateData())
               : nullptr;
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
bool scheduleScriptTimer(se::State &) { return false; }
bool scheduleScriptUpdate(se::State &) { return false; }
bool pauseScriptTargets(se::State &) { return false; }
bool dispatchLegacyScheduler(se::State &) { return false; }
}
#endif
