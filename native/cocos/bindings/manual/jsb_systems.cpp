/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "bindings/manual/jsb_systems.h"
#include "bindings/jswrapper/config.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <algorithm>
    #include <vector>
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
se::Value schedulerUpdate;

bool readDefaults() {
    if (schedulerUpdate.isObject()) return true;
    auto *global = se::ScriptEngine::getInstance()->getGlobalObject();
    se::Value legacy, internal, defaults, update, post, tick;
    if (!global->getProperty("cc", &legacy) || !legacy.isObject() ||
        !legacy.toObject()->getProperty("internal", &internal) || !internal.isObject() ||
        !internal.toObject()->getProperty("nativeSystemDefaults", &defaults) || !defaults.isObject() ||
        !defaults.toObject()->getArrayElement(0, &update) || !update.isObject() || !update.toObject()->isFunction() ||
        !defaults.toObject()->getArrayElement(1, &post) || !post.isObject() || !post.toObject()->isFunction() ||
        !defaults.toObject()->getArrayElement(2, &tick) || !tick.isObject() || !tick.toObject()->isFunction()) return false;
    emptyUpdate.setObject(update.toObject(), true);
    emptyPostUpdate.setObject(post.toObject(), true);
    schedulerUpdate.setObject(tick.toObject(), true);
    return true;
}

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
        if (value.toObject()->strictEquals(schedulerUpdate.toObject())) {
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
// The registry owns binding metadata and one explicit system reference; the Director
// owns each registration slot. Native Scheduler is the actual array entry,
// with its public TS shell retained here and no ScriptSystem proxy in between.
std::vector<Registration *> registrations;

auto findRegistration(se::Object *object) {
    return std::find_if(registrations.begin(), registrations.end(), [object](const Registration *entry) {
        return entry->receiver.toObject()->strictEquals(object);
    });
}

bool nativeSchedulerOverride(cc::core::Scheduler *system, cc::core::System::Phase phase, double dt, bool &handled) {
    for (const auto &entry : registrations) {
        if (entry->system != system) continue;
        const se::Value receiver = entry->receiver;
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
        entry->system->addRef();
        systems.push_back({entry->system, entry->receiver});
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

bool readDirectorSystems(const cc::SystemScheduler &scheduler, se::Value &result) {
    se::HandleObject array(se::Object::createArrayObject(scheduler.getSystems().size()));
    if (!array) return false;
    uint32_t index = 0;
    for (auto *system : scheduler.getSystems()) {
        for (const auto *entry : registrations) {
            if (entry->system == system) {
                if (!array->setArrayElement(index++, entry->receiver)) return false;
                break;
            }
        }
    }
    result.setObject(array.get());
    return true;
}
} // namespace

namespace cc::bindings {
bool registerDirectorSystem(Director &director, se::State &s) {
    const auto &args = s.args();
    if (args.size() != 4 || !args[0].isString() || !args[1].isObject() || !args[2].isNumber() ||
        !readDefaults() || !refreshPriorities()) return false;
    auto found = findRegistration(args[1].toObject());
    if (found == registrations.end()) {
        auto *native = args[3].isObject() ? get_native_scheduler(args[3].toObject()) : nullptr;
        auto *system = native ? static_cast<core::System *>(native) : new ScriptSystem(args[1]);
        if (native) native->setScriptOverride(nativeSchedulerOverride);
        found = registrations.insert(registrations.end(), new Registration(system, args[1], native));
    }
    auto *system = (*found)->system;
    system->setId(args[0].toString());
    system->setPriority(args[2].toDouble());
    auto &scheduler = director.getSystems();
    director.enableNativeSystems();
    scheduler.add(system);
    return readDirectorSystems(scheduler, s.rval());
}

bool unregisterDirectorSystem(Director &director, se::State &s) {
    if (s.args().size() != 1 || !refreshPriorities()) return false;
    auto &scheduler = director.getSystems();
    const auto &receiver = s.args()[0];
    const auto found = receiver.isObject() ? findRegistration(receiver.toObject()) : registrations.end();
    if (found != registrations.end()) {
        auto *registration = *found;
        scheduler.remove(registration->system);
        if (!scheduler.contains(registration->system)) {
            registrations.erase(found);
            delete registration;
        }
    } else {
        scheduler.sort();
    }
    return readDirectorSystems(scheduler, s.rval());
}
} // namespace cc::bindings

bool register_director_systems(se::Object *) {
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        cc::Director::getInstance()->getSystems().clear();
        const auto systems = std::move(registrations);
        registrations.clear();
        for (auto *entry : systems) delete entry;
        emptyUpdate.setUndefined();
        emptyPostUpdate.setUndefined();
        schedulerUpdate.setUndefined();
    });
    return true;
}
#else
bool register_director_systems(se::Object *) { return true; }
namespace cc::bindings {
bool registerDirectorSystem(Director &, se::State &) { return false; }
bool unregisterDirectorSystem(Director &, se::State &) { return false; }
}
#endif
