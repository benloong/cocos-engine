/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "bindings/manual/jsb_systems.h"
#include "bindings/jswrapper/config.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <map>
    #include "bindings/auto/jsb_scene_auto.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativeEventScope.h"
    #include "bindings/manual/NativePointerMethods.h"
    #include "bindings/manual/jsb_conversions.h"
    #include "bindings/manual/jsb_scheduler.h"
    #include "core/Director.h"
    #include "core/Scheduler.h"
    #if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
        #include "bindings/jswrapper/v8/FrameTrace.h"
    #endif

namespace {
se::Value emptyUpdate;
se::Value emptyPostUpdate;

bool invokeReceiver(const se::Value &receiver, cc::core::System::Phase phase, double dt, bool nativeScheduler, bool &handled) {
    handled = true;
    se::AutoHandleScope scope;
    auto *isolate = v8::Isolate::GetCurrent();
    v8::TryCatch catcher(isolate);
    const bool post = phase == cc::core::System::Phase::POST_UPDATE;
    const auto property = post ? v8::String::NewFromUtf8Literal(isolate, "postUpdate")
                               : v8::String::NewFromUtf8Literal(isolate, "update");
    v8::Local<v8::Value> method;
    // Resolve the current method, including script assignment/prototype/getter
    // changes. A native Scheduler keeps its native body unless the user overrides it.
    const bool resolved = receiver.toObject()->_getJSObject()->Get(isolate->GetCurrentContext(), property).ToLocal(&method);
    const auto &empty = post ? emptyPostUpdate : emptyUpdate;
    if (resolved && method->StrictEquals(empty.toObject()->_getJSObject())) return true;
    if (!resolved && !catcher.HasCaught()) return false;
    if (!resolved) {
        const auto error = catcher.Exception();
        catcher.Reset();
        se::HandleObject envelope(se::Object::createPlainObject());
        envelope->_getJSObject()->CreateDataProperty(isolate->GetCurrentContext(), v8::String::NewFromUtf8Literal(isolate, "error"), error).Check();
        capture_native_event_error(envelope.get());
        if (catcher.HasCaught()) catcher.ReThrow();
        return false;
    }
    if (!post && nativeScheduler && method->IsFunction()) {
        se::Value value;
        se::internal::jsToSeValue(isolate, method, &value);
        if (is_native_scheduler_update(value.toObject())) {
            handled = false;
            return true;
        }
    }
    const auto args = v8::Array::New(isolate, 1);
    args->CreateDataProperty(isolate->GetCurrentContext(), 0, v8::Number::New(isolate, dt)).Check();
    v8::Local<v8::Value> result;
    #if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    se::frameTrace::recordDispatch(post ? "system.postUpdate" : "system.update");
    #endif
    const bool ok = native_event_invoke(receiver.toObject()->_getJSObject(), method, args, result);
    if (!ok && catcher.HasCaught()) catcher.ReThrow();
    return ok;
}
class ScriptSystem final : public cc::core::System {
public:
    explicit ScriptSystem(const se::Value &value) { receiver.setObject(value.toObject(), true); }
    se::Value receiver;
    bool invoke(Phase phase, double dt) override {
        bool handled;
        return invokeReceiver(receiver, phase, dt, false, handled);
    }
};
struct Registration {
    Registration(cc::core::System *system, const se::Value &value, cc::core::Scheduler *native)
    : system(system), native(native) {
        system->addRef();
        receiver.setObject(value.toObject(), true);
    }
    ~Registration() {
        if (native) native->setScriptOverride(nullptr);
        system->release();
    }
    cc::core::System *system;
    cc::core::Scheduler *native;
    se::Value receiver;
};
// The map owns binding metadata and one explicit system reference; the Director
// owns each registration slot. Native Scheduler is the actual array entry,
// with its public TS shell retained here and no ScriptSystem proxy in between.
std::map<uint64_t, Registration *> registrations;
cc::SystemScheduler &scheduler() { return cc::Director::getInstance()->getSystems(); }

bool nativeSchedulerOverride(cc::core::Scheduler *system, cc::core::System::Phase phase, double dt, bool &handled) {
    for (const auto &entry : registrations) {
        if (entry.second->system != system) continue;
        const se::Value receiver = entry.second->receiver;
        return invokeReceiver(receiver, phase, dt, true, handled);
    }
    handled = false;
    return true;
}
bool refreshPriorities() {
    struct Snapshot {
        cc::core::System *system;
        se::Value receiver;
    };
    std::vector<Snapshot> systems;
    for (const auto &entry : registrations) {
        entry.second->system->addRef();
        systems.push_back({entry.second->system, entry.second->receiver});
    }
    bool ok = true;
    for (const auto &value : systems) {
        se::Value priority;
        if (!value.receiver.toObject()->getProperty("_priority", &priority) || !priority.isNumber()) {
            if (!value.receiver.toObject()->getProperty("priority", &priority) || !priority.isNumber()) {
                ok = false;
                break;
            }
        }
        value.system->setPriority(priority.toDouble());
    }
    for (const auto &value : systems) value.system->release();
    return ok;
}

} // namespace

namespace cc::bindings {
bool registerDirectorSystems(se::State &s) {
    const auto &args = s.args();
    if (args.size() != 2) return false;
    for (const auto &method : args) {
        if (!method.isObject() || !method.toObject()->isFunction()) return false;
    }
    emptyUpdate.setObject(args[0].toObject(), true);
    emptyPostUpdate.setObject(args[1].toObject(), true);
    cc::Director::getInstance()->enableNativeSystems();
    return true;
}

bool addDirectorSystem(se::State &s) {
    const auto &a = s.args();
    if ((a.size() != 4 && a.size() != 5) || !a[0].isNumber() || !a[1].isString() || !a[2].isNumber() || !a[3].isObject()) return false;
    const auto token = a[0].toUint64();
    if (!refreshPriorities()) return false;
    auto found = registrations.find(token);
    if (found == registrations.end()) {
        auto *native = a.size() == 5 && a[4].isObject() ? get_native_scheduler(a[4].toObject()) : nullptr;
        auto *system = native ? static_cast<cc::core::System *>(native) : new ScriptSystem(a[3]);
        if (native) native->setScriptOverride(nativeSchedulerOverride);
        found = registrations.emplace(token, new Registration(system, a[3], native)).first;
    }
    auto *system = found->second->system;
    system->setId(a[1].toString());
    system->setPriority(a[2].toDouble());
    scheduler().add(system);
    return true;
}
bool removeDirectorSystem(se::State &s) {
    if (s.args().size() != 1 || !s.args()[0].isNumber()) return false;
    if (!refreshPriorities()) return false;
    const auto found = registrations.find(s.args()[0].toUint64());
    if (found != registrations.end()) {
        auto *system = found->second->system;
        scheduler().remove(system);
        if (!scheduler().contains(system)) {
            auto *registration = found->second;
            registrations.erase(found);
            delete registration;
        }
    } else
        scheduler().sort();
    return true;
}
bool readDirectorSystems(se::State &s) {
    auto *array = se::Object::createArrayObject(scheduler().getSystems().size());
    uint32_t i = 0;
    for (auto *system : scheduler().getSystems()) {
        // Return the original script receiver or the native system's thin shell.
        for (const auto &entry : registrations) {
            if (entry.second->system == system) {
                array->setArrayElement(i++, entry.second->receiver);
                break;
            }
        }
    }
    s.rval().setObject(array);
    array->decRef();
    return true;
}
} // namespace cc::bindings

bool register_director_systems(se::Object *) {
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        scheduler().clear();
        const auto systems = std::move(registrations);
        registrations.clear();
        for (const auto &entry : systems) delete entry.second;
        emptyUpdate.setUndefined();
        emptyPostUpdate.setUndefined();
    });
    return true;
}
#else
bool register_director_systems(se::Object *) { return true; }
namespace cc::bindings {
bool registerDirectorSystems(se::State &) { return false; }
bool addDirectorSystem(se::State &) { return false; }
bool removeDirectorSystem(se::State &) { return false; }
bool readDirectorSystems(se::State &) { return false; }
}
#endif
