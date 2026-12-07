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
se::Value systemCallback;
se::Value emptyUpdate;
se::Value emptyPostUpdate;
bool nativeCallbacks{false};
bool directRegistration{false};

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
    if (nativeCallbacks) {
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
    se::Value value;
    se::internal::jsToSeValue(isolate, resolved ? method : catcher.Exception(), &value);
    catcher.Reset();
    if (!post && resolved && nativeScheduler && value.isObject() && is_native_scheduler_update(value.toObject())) {
        handled = false;
        return true;
    }
    const se::Value args[]{receiver, value, se::Value(dt), se::Value(!resolved)};
    se::Value result;
    #if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    se::frameTrace::recordDispatch(post ? "system.postUpdate" : "system.update");
    #endif
    return systemCallback.toObject()->call(args, 4, nullptr, &result) && result.isBoolean() && result.toBoolean();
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

bool installSystems(se::State &s) {
    const auto &args = s.args();
    if (args.size() != 3) return false;
    for (const auto &arg : args)
        if (!arg.isObject() || !arg.toObject()->isFunction()) return false;
    systemCallback.setObject(args[0].toObject(), true);
    emptyUpdate.setObject(args[1].toObject(), true);
    emptyPostUpdate.setObject(args[2].toObject(), true);
    cc::Director::getInstance()->enableNativeSystems();
    return true;
}
SE_BIND_FUNC(installSystems)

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
    nativeCallbacks = true;
    directRegistration = true;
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

namespace {
bool registerLegacySystem(se::State &s) { return cc::bindings::addDirectorSystem(s); }
SE_BIND_FUNC(registerLegacySystem)
} // namespace

bool register_director_systems(se::Object *directorClass) {
    directorClass->defineFunction("_installSystems", _SE(installSystems));
    __jsb_cc_Director_proto->defineFunction("_registerSystem", _SE(registerLegacySystem));
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        scheduler().clear();
        const auto systems = std::move(registrations);
        registrations.clear();
        for (const auto &entry : systems) delete entry.second;
        systemCallback.setUndefined();
        emptyUpdate.setUndefined();
        emptyPostUpdate.setUndefined();
        nativeCallbacks = false;
        directRegistration = false;
    });
    return true;
}
namespace cc::bindings::systems_compat {
bool usesDirectRegistration() { return directRegistration; }

namespace {
auto *isolate() { return v8::Isolate::GetCurrent(); }
auto context() { return isolate()->GetCurrentContext(); }
auto key(const char *name) { return v8::String::NewFromUtf8(isolate(), name).ToLocalChecked(); }
Value undefined() { return v8::Undefined(isolate()); }
bool truth(Value value) { return value->BooleanValue(isolate()); }

bool get(Value receiver, Value name, Value &result) {
    return services().read(receiver, name, result);
}

bool get(Value receiver, const char *name, Value &result) {
    return get(receiver, key(name), result);
}

bool set(Value receiver, Value name, Value value) {
    return services().write(receiver, name, value);
}

bool set(Value receiver, const char *name, Value value) {
    return set(receiver, key(name), value);
}

bool call(Value method, Value receiver, const Arguments &arguments, Value &result) {
    return services().invoke(method, receiver, arguments, result);
}

bool dynamic(Value receiver, const char *name, const Arguments &arguments, Value &result) {
    Value method;
    return get(receiver, name, method) && call(method, receiver, arguments, result);
}
} // namespace

bool installSystem(Value system) {
    if (system->IsObject()) {
        Value systemType, systemPrototype, systemDescriptors, systemStatics;
        if (!get(system, "type", systemType) || !systemType->IsObject() || !get(system, "prototype", systemPrototype) || !systemPrototype->IsObject() || !get(system, "descriptors", systemDescriptors) || !systemDescriptors->IsObject() || !get(system, "statics", systemStatics) || !systemStatics->IsObject()) return false;
        for (const auto *field : {"priority", "id"}) {
            const auto member = std::string("_") + field;
            if (!services().install(systemPrototype.As<v8::Object>(), systemDescriptors.As<v8::Object>(), field, SYSTEM_GET, 0, true, SYSTEM_SET, {key(member.c_str())}, true)) return false;
        }
        for (const auto *member : {"init", "update", "postUpdate", "destroy"})
            if (!services().install(systemPrototype.As<v8::Object>(), systemDescriptors.As<v8::Object>(), member, SYSTEM_EMPTY, std::string(member) == "update" || std::string(member) == "postUpdate" ? 1 : 0, false, NO_SETTER, {}, true)) return false;
        if (!services().install(systemType.As<v8::Object>(), systemStatics.As<v8::Object>(), "sortByPriority", SYSTEM_SORT, 2, false, NO_SETTER, {}, true)) return false;
        nativeCallbacks = true;
    }
    return true;
}
bool installDirectorRegistration(Object owner, Object descriptors, Object prototype, Object prototypeDescriptors,
                                 Value director, Value runtime) {
    return services().install(owner, descriptors, "registerSystem", DIRECTOR_REGISTER, 3, false, NO_SETTER, {director, runtime}, false) &&
           services().install(owner, descriptors, "unregisterSystem", DIRECTOR_UNREGISTER, 1, false, NO_SETTER, {director, runtime}, false) &&
           services().install(prototype, prototypeDescriptors, "getSystem", DIRECTOR_SYSTEM_FIND, 1, false, NO_SETTER, {}, true);
}

bool installDirectorList(Object owner, Object descriptors, Value director) {
    return services().install(owner, descriptors, "_systems", DIRECTOR_SYSTEMS_VIEW, 0, true, NO_SETTER, {director}, false);
}

bool dispatch(Method kind, Object data, Value receiver, const Arguments &arguments, Value &result) {
    result = undefined();
    const auto arg = [&](size_t index) { return index < arguments.size() ? arguments[index] : undefined(); };
    const auto capture = [&](uint32_t index, Value &value) { return data->Get(context(), index).ToLocal(&value); };
    Value value, other, name, method, ignored;
    if (kind == DIRECTOR_SYSTEM_MATCH) {
        if (!capture(1, value) || !get(arg(0), "id", other)) return false;
        result = v8::Boolean::New(isolate(), value->StrictEquals(other));
        return true;
    }
    if (kind == DIRECTOR_SYSTEM_FIND) {
        return get(receiver, "_systems", value) && services().make(DIRECTOR_SYSTEM_MATCH, "", 1, {arg(0)}, other) && dynamic(value, "find", {other}, result);
    }
    if (kind == DIRECTOR_REGISTER || kind == DIRECTOR_UNREGISTER) {
        Value native, runtime, controller, target = kind == DIRECTOR_REGISTER ? arg(1) : arg(0);
        if (!capture(1, native) || !capture(2, runtime)) return false;
        if (kind == DIRECTOR_REGISTER && (!set(target, "id", arg(0)) || !set(target, "priority", arg(2)) || !get(runtime, "ensure", method) || !call(method, undefined(), {target}, controller))) return false;
        return services().directorScope([&] {
            uint64_t identity;
            if (!get(native, kind == DIRECTOR_REGISTER ? "_registerSystem" : "_unregisterSystem", method) || !native_event_identity(target, identity)) return false;
            Arguments args{v8::Number::New(isolate(), static_cast<double>(identity))};
            if (kind == DIRECTOR_REGISTER) {
                args.insert(args.end(), {arg(0), arg(2), target});
                if (truth(controller)) args.push_back(controller);
            }
            return call(method, native, args, ignored);
        });
    }
    if (kind == SYSTEM_EMPTY) return true;
    if (kind == SYSTEM_GET || kind == SYSTEM_SET) {
        if (!capture(1, name)) return false;
        return kind == SYSTEM_GET ? get(receiver, name, result) : set(receiver, name, arg(0));
    }
    if (kind == SYSTEM_SORT) {
        Value a, b;
        int order;
        bool unordered;
        if (!get(arg(0), "_priority", a) || !get(arg(1), "_priority", b) || !compare_native_pointer_values(a, b, order, unordered)) return false;
        if (!unordered && order < 0) {
            result = v8::Integer::New(isolate(), 1);
            return true;
        }
        if (!get(arg(0), "_priority", a) || !get(arg(1), "priority", b) || !compare_native_pointer_values(a, b, order, unordered)) return false;
        result = v8::Integer::New(isolate(), !unordered && order > 0 ? -1 : 0);
        return true;
    }
    if (kind == DIRECTOR_SYSTEMS_VIEW) return capture(1, value) && dynamic(value, "_getSystems", {}, result);
    return false;
}
} // namespace cc::bindings::systems_compat
#else
bool register_director_systems(se::Object *) { return true; }
namespace cc::bindings {
bool registerDirectorSystems(se::State &) { return false; }
bool addDirectorSystem(se::State &) { return false; }
bool removeDirectorSystem(se::State &) { return false; }
bool readDirectorSystems(se::State &) { return false; }
}
#endif
