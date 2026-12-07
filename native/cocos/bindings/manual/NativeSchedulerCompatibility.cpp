/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeSchedulerCompatibility.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativeEventScope.h"
    #include "bindings/manual/NativePointerMethods.h"
    #include "bindings/manual/jsb_scheduler.h"
    #include "bindings/manual/jsb_systems.h"

namespace cc::bindings::scheduler_compat {
namespace {
se::Value schedulerRuntime;
se::Value schedulerClass;
se::Value directorScheduler;
se::Value nativeDirector;

auto* isolate() { return v8::Isolate::GetCurrent(); }
auto context() { return isolate()->GetCurrentContext(); }
Value undefined() { return v8::Undefined(isolate()); }
auto key(const char* name) { return v8::String::NewFromUtf8(isolate(), name).ToLocalChecked(); }
Value js(const se::Value& value) { return value.toObject()->_getJSObject(); }
bool truth(Value value) { return value->BooleanValue(isolate()); }

void root(Value value, se::Value& stored) {
    stored.setUndefined();
    se::internal::jsToSeValue(isolate(), value, &stored);
}

bool fail(const char* message) {
    isolate()->ThrowException(v8::Exception::TypeError(key(message)));
    return false;
}

bool own(Object object, const char* name, Value& result) {
    Value descriptor;
    return object->GetOwnPropertyDescriptor(context(), key(name)).ToLocal(&descriptor) &&
           descriptor->IsObject() && descriptor.As<v8::Object>()->Get(context(), key("value")).ToLocal(&result);
}

bool get(Value receiver, Value name, Value& result) {
    return services().read(receiver, name, result);
}

bool get(Value receiver, const char* name, Value& result) {
    return get(receiver, key(name), result);
}

bool set(Value receiver, const char* name, Value value) {
    return services().write(receiver, key(name), value);
}

bool call(Value method, Value receiver, const Arguments& arguments, Value& result) {
    return services().invoke(method, receiver, arguments, result);
}

bool dynamic(Value receiver, const char* name, const Arguments& arguments, Value& result) {
    Value method;
    return get(receiver, name, method) && call(method, receiver, arguments, result);
}

bool schedulerDiagnostic(const char* name, Arguments args) {
    Value api, method, ignored;
    return get(js(schedulerRuntime), "api", api) && get(api, name, method) && call(method, undefined(), args, ignored);
}

bool schedulerTargetKey(Value target, Value& result) {
    Value value, method;
    result = undefined();
    if (!get(target, "uuid", value)) return false;
    if (!truth(value) && !get(target, "id", value)) return false;
    if (!truth(value)) return schedulerDiagnostic("error", {v8::Integer::New(isolate(), 1510)});
    return services().readGlobal("String", method) && call(method, undefined(), {value}, result);
}
bool schedulerDispatch(Value owner, int operation, Arguments arguments, Value& result) {
    NativeEventScope scope;
    v8::TryCatch catcher(isolate());
    Value method, controller;
    arguments.insert(arguments.begin(), v8::Integer::New(isolate(), operation));
    const bool ok = get(js(schedulerRuntime), "ensure", method) && call(method, undefined(), {owner}, controller) && dynamic(controller, "_dispatch", arguments, result);
    if (!ok) {
        if (catcher.HasCaught()) catcher.ReThrow();
        return false;
    }
    if (!scope.failed()) return true;
    Value error;
    if (!get(scope.frame()->_getJSObject(), "error", error)) return false;
    scope.restore();
    isolate()->ThrowException(error);
    catcher.ReThrow();
    return false;
}
} // namespace

bool hasRuntime() { return schedulerRuntime.isObject(); }
bool hasDirector() { return nativeDirector.isObject(); }
Value boundDirector() { return js(nativeDirector); }

void reset() {
    schedulerRuntime.setUndefined();
    schedulerClass.setUndefined();
    directorScheduler.setUndefined();
    nativeDirector.setUndefined();
}

bool tagAssert(Value method) {
    return services().tag(method, SCHEDULER_ASSERT, {method});
}

bool configure(Object metadata, Value& response) {
    Value setup, type, statics, prototype, descriptors, value;
    if (!get(metadata, "schedulerIdentity", setup)) return false;
    if (setup->IsObject()) {
        services().initialize();
        Value generator, editor, original;
        if (!get(setup, "type", type) || !type->IsObject() || !get(setup, "statics", statics) || !statics->IsObject() || !get(setup, "generator", generator) || !get(setup, "editor", editor) || !get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject() || !get(prototype, "getNewId", original)) return false;
        if (!services().install(type.As<v8::Object>(), statics.As<v8::Object>(), "enableForTarget", SCHEDULER_ENABLE_TARGET, 1, false, NO_SETTER, {generator}, true) || !services().install(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "getNewId", SCHEDULER_NEXT_ID, 0, false, NO_SETTER, {editor, original}, true)) return false;
    }
    if (!get(metadata, "schedulerTracking", setup)) return false;
    if (setup->IsObject()) {
        if (!get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject()) return false;
        if (!services().install(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "schedule", SCHEDULER_TRACK, 0, false, NO_SETTER, {setup, v8::False(isolate())}, false) || !services().install(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "scheduleUpdate", SCHEDULER_TRACK, 3, false, NO_SETTER, {setup, v8::True(isolate())}, false)) return false;
    }
    if (!get(metadata, "schedulerRuntime", setup)) return false;
    if (setup->IsObject()) {
        root(setup, schedulerRuntime);
        if (!get(setup, "type", type)) return false;
        root(type, schedulerClass);
        Value system;
        if (!get(setup, "system", system) || !systems_compat::installSystem(system)) return false;
        if (!get(setup, "ensure", value) || !services().tag(value, SCHEDULER_ENSURE, {}) || !get(setup, "prototype", prototype) || !prototype->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject() || !services().install(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "unscheduleAll", SCHEDULER_UNSCHEDULE_ALL, 0, false, NO_SETTER, {}, true) || !services().install(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "unscheduleAllWithMinPriority", SCHEDULER_UNSCHEDULE_PRIORITY, 1, false, NO_SETTER, {}, false)) return false;
        Value api;
        if (!get(setup, "api", api)) return false;
        if (api->IsObject()) {
            if (!get(api, "assert", value) || !tagAssert(value)) return false;
            const struct {
                const char* name;
                int length;
                int operation;
                bool classMember;
            } entries[]{
                {"setTimeScale", 1, 10, false}, {"getTimeScale", 0, 11, false}, {"update", 1, 12, false}, {"schedule", 6, 0, false}, {"scheduleUpdate", 3, 1, false}, {"unschedule", 2, 2, false}, {"unscheduleUpdate", 1, 3, false}, {"unscheduleAllForTarget", 1, 4, false}, {"pauseAllTargetsWithMinPriority", 1, 6, false}, {"pauseTarget", 1, 13, false}, {"resumeTarget", 1, 14, false}, {"isTargetPaused", 1, 8, false}, {"isScheduled", 2, 9, false}, {"pauseAllTargets", 0, 15, true}, {"resumeTargets", 1, 16, true}};
            for (const auto& entry : entries)
                if (!services().install(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), entry.name, SCHEDULER_PUBLIC, entry.length, false, NO_SETTER, {v8::Integer::New(isolate(), entry.operation)}, entry.classMember)) return false;
        }
        if (!get(setup, "nativeCallbacks", value)) return false;
        if (truth(value)) {
            if (!get(prototype, "update", value) || !value->IsFunction()) return false;
            se::Value update;
            se::internal::jsToSeValue(isolate(), value, &update);
            configure_native_scheduler_callbacks(update.toObject());
        }
        if (setup.As<v8::Object>()->HasOwnProperty(context(), key("constructor")).FromMaybe(false)) {
            Value construction, map, constructTrap, applyTrap, current;
            if (!get(setup, "constructor", construction) || !construction->IsObject() || !get(construction, "map", map) || !services().tag(map, SCHEDULER_MAP, {}) || !get(setup, "type", type) || !type->IsFunction()) return false;
            const auto handler = v8::Object::New(isolate()), packet = v8::Object::New(isolate());
            v8::Local<v8::Proxy> proxy;
            if (!services().make(SCHEDULER_CONSTRUCT, "construct", 3, {construction}, constructTrap) || !services().make(SCHEDULER_CONSTRUCTOR_CALL, "apply", 3, {}, applyTrap) || !handler->CreateDataProperty(context(), key("construct"), constructTrap).FromMaybe(false) || !handler->CreateDataProperty(context(), key("apply"), applyTrap).FromMaybe(false) || !v8::Proxy::New(context(), type.As<v8::Object>(), handler).ToLocal(&proxy)) return false;
            if (!prototype.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("constructor")).ToLocal(&current)) return false;
            Value original, writable, enumerable, configurable;
            if (current->IsObject() && own(current.As<v8::Object>(), "value", original) && original->StrictEquals(type)) {
                if (!get(current, "writable", writable) || !get(current, "enumerable", enumerable) || !get(current, "configurable", configurable)) return false;
                v8::PropertyDescriptor descriptor(proxy, truth(writable));
                descriptor.set_enumerable(truth(enumerable));
                descriptor.set_configurable(truth(configurable));
                if (!prototype.As<v8::Object>()->DefineProperty(context(), key("constructor"), descriptor).FromMaybe(false)) return false;
            }
            if (!packet->CreateDataProperty(context(), key("scheduler"), proxy).FromMaybe(false)) return false;
            root(proxy, schedulerClass);
            response = packet;
        }
    }
    return true;
}

bool installDirectorView(Value setup, Value& owner, Value& prototype, Value& descriptors) {
    Value descriptor, value;
    if (!get(setup, "native", value)) return false;
    root(value, nativeDirector);
    if (!get(setup, "current", value)) return false;
    root(value, directorScheduler);
    if (!get(setup, "director", owner) || !owner->IsObject() || !get(setup, "descriptor", descriptor)) return false;
    const auto fields = v8::Object::New(isolate());
    return fields->CreateDataProperty(context(), key("_scheduler"), descriptor).FromMaybe(false) &&
           services().install(owner.As<v8::Object>(), fields, "_scheduler", DIRECTOR_SCHEDULER_GET, 0, true, DIRECTOR_SCHEDULER_SET, {}, false) &&
           get(setup, "prototype", prototype) && prototype->IsObject() && get(setup, "descriptors", descriptors) && descriptors->IsObject() &&
           services().install(prototype.As<v8::Object>(), descriptors.As<v8::Object>(), "getScheduler", DIRECTOR_SCHEDULER_VIEW, 0, false, NO_SETTER, {}, true);
}

bool installDirectorSetScheduler(Object prototype, Object descriptors, Value type) {
    return services().install(prototype, descriptors, "setScheduler", DIRECTOR_SET_SCHEDULER, 1, false, NO_SETTER, {type}, true);
}

bool dispatch(Method kind, Object data, Value receiver, const Arguments& arguments, Value& result) {
    // Legacy void methods and ensure(nonScheduler) return JS undefined.
    result = undefined();
    const auto arg = [&](size_t index) { return index < arguments.size() ? arguments[index] : undefined(); };
    const auto capture = [&](uint32_t index, Value& value) { return data->Get(context(), index).ToLocal(&value); };
    Value value, other, method, ignored;
    if (kind == DIRECTOR_SET_SCHEDULER) {
        if (!get(receiver, "_scheduler", value)) return false;
        if (value->StrictEquals(arg(0))) return true;
        if (!get(receiver, "unregisterSystem", method) || !get(receiver, "_scheduler", value) || !call(method, receiver, {value}, ignored) || !set(receiver, "_scheduler", arg(0)) || !get(receiver, "registerSystem", method) || !capture(1, value) || !get(value, "ID", value)) return false;
        return call(method, receiver, {value, arg(0), v8::Integer::New(isolate(), 200)}, ignored);
    }
    if (kind == SCHEDULER_ENABLE_TARGET) {
        if (!get(arg(0), "uuid", value)) return false;
        if (truth(value)) return true;
        if (!get(arg(0), "id", value)) return false;
        if (truth(value)) return true;
        return capture(1, value) && dynamic(value, "getNewId", {}, value) && set(arg(0), "id", value);
    }
    if (kind == SCHEDULER_NEXT_ID) {
        Value editor, original, prefix;
        if (!capture(1, editor) || !capture(2, original)) return false;
        if (truth(editor)) return original.As<v8::Function>()->Call(context(), receiver, static_cast<int>(arguments.size()), const_cast<Value*>(arguments.data())).ToLocal(&result);
        return get(receiver, "prefix", prefix) && get(receiver, "id", value) && increment_native_pointer_value(value, value) && set(receiver, "id", value) && dynamic(value, "toString", {}, value) && add_native_pointer_values(prefix, value, result);
    }
    if (kind == SCHEDULER_ASSERT) {
        if (truth(arg(0))) return true;
        if (!capture(1, method)) return false;
        return method.As<v8::Function>()->Call(context(), undefined(), static_cast<int>(arguments.size()), const_cast<Value*>(arguments.data())).ToLocal(&ignored);
    }
    if (kind == SCHEDULER_PUBLIC) {
        Value operation;
        if (!capture(1, operation)) return false;
        const auto op = operation.As<v8::Int32>()->Value();
        if (op == 10 || op == 11 || op == 12) return schedulerDispatch(receiver, op, op == 11 ? Arguments{} : Arguments{arg(0)}, op == 11 ? result : ignored);
        if (op == 6) return schedulerDispatch(receiver, 6, {arg(0)}, result);
        if (op == 15) return dynamic(receiver, "pauseAllTargetsWithMinPriority", {v8::Number::New(isolate(), 2147483648.0)}, result);
        if (op == 16) {
            if (!truth(arg(0))) return true;
            for (double i = 0;; ++i) {
                bool before;
                if (!get(arg(0), "length", value) || !services().indexBefore(i, value, before)) return false;
                if (!before) return true;
                if (!get(receiver, "resumeTarget", method) || !get(arg(0), v8::Number::New(isolate(), i), value) || !call(method, receiver, {value}, ignored)) return false;
            }
        }
        Value target, callback, id, interval, repeat, delay, paused;
        uint64_t identity;
        if (op == 0) {
            callback = arg(0);
            target = arg(1);
            interval = arg(2);
            repeat = arg(3);
            delay = arg(4);
            paused = arg(5);
            if (!callback->IsObject() || !callback.As<v8::Object>()->IsCallable()) {
                if (!schedulerDiagnostic("warn", {v8::Integer::New(isolate(), 1514)})) return false;
                callback = arg(1);
                target = arg(0);
            }
            if (arguments.size() >= 3 && arguments.size() <= 5) {
                paused = v8::Boolean::New(isolate(), truth(repeat));
                delay = v8::Integer::New(isolate(), 0);
                Value api, legacy, macro;
                if (!get(js(schedulerRuntime), "api", api) || !get(api, "legacy", legacy) || !get(legacy, "macro", macro) || !get(macro, "REPEAT_FOREVER", repeat)) return false;
            }
            if (!services().booleanValue(target, value) || !schedulerDiagnostic("assert", {value, v8::Integer::New(isolate(), 1502)}) || !schedulerTargetKey(target, id)) return false;
            if (id->IsUndefined()) return true;
            if (!native_event_identity(callback, identity) || !services().booleanValue(paused, paused)) return false;
            if (repeat->IsNullOrUndefined()) repeat = v8::Integer::New(isolate(), 0);
            if (delay->IsNullOrUndefined()) delay = v8::Integer::New(isolate(), 0);
            if (!schedulerDispatch(receiver, 0, {id, target, v8::Number::New(isolate(), static_cast<double>(identity)), callback, interval, repeat, delay, paused}, value) || !get(value, "2", other)) return false;
            if (truth(other) && !schedulerDiagnostic("warn", {v8::Integer::New(isolate(), 1511)})) return false;
            if (!get(value, "0", other)) return false;
            return !truth(other) || (get(value, "1", other) && schedulerDiagnostic("log", {v8::Integer::New(isolate(), 1507), other, interval}));
        }
        if (op == 9) {
            callback = arg(0);
            target = arg(1);
            if (!services().booleanValue(callback, value) || !schedulerDiagnostic("assert", {value, v8::Integer::New(isolate(), 1508)}) || !services().booleanValue(target, value) || !schedulerDiagnostic("assert", {value, v8::Integer::New(isolate(), 1509)})) return false;
        } else
            target = op == 2 ? arg(1) : arg(0);
        if (op == 2) {
            if (!truth(target) || !truth(arg(0))) return true;
            callback = arg(0);
        }
        if ((op == 3 || op == 4) && !truth(target)) return true;
        if (op == 8 || op == 13 || op == 14) {
            if (!services().booleanValue(target, value) || !schedulerDiagnostic("assert", {value, v8::Integer::New(isolate(), op == 13 ? 1503 : op == 14 ? 1504
                                                                                                                                                         : 1505)})) return false;
        }
        if (!schedulerTargetKey(target, id)) return false;
        if (id->IsUndefined()) {
            if (op == 8 || op == 9) result = v8::False(isolate());
            return true;
        }
        if (op == 1) {
            if (!services().booleanValue(arg(2), paused) || !schedulerDispatch(receiver, 1, {id, target, arg(1), paused}, value)) return false;
            return !truth(value) || schedulerDiagnostic("log", {v8::Integer::New(isolate(), 1506)});
        }
        if (op == 2 || op == 9) return native_event_identity(callback, identity) && schedulerDispatch(receiver, op, {id, v8::Number::New(isolate(), static_cast<double>(identity))}, op == 9 ? result : ignored);
        if (op == 13 || op == 14) return schedulerDispatch(receiver, 7, {id, v8::Boolean::New(isolate(), op == 13)}, ignored);
        return schedulerDispatch(receiver, op, {id}, op == 8 ? result : ignored);
    }
    if (kind == SCHEDULER_TRACK) {
        Value setup, operation, target, type, tracked, id, previous, native;
        if (!capture(1, setup) || !capture(2, operation)) return false;
        const bool update = operation->IsTrue();
        target = update || !arg(0)->IsObject() || !arg(0).As<v8::Object>()->IsCallable() ? arg(0) : arg(1);
        bool component;
        if (!get(setup, "type", type) || !type->IsObject() || !target->InstanceOf(context(), type.As<v8::Object>()).To(&component)) return false;
        if (component) {
            if (!get(setup, "nativeTimers", native)) return false;
            id = key("");
            if (truth(native)) {
                if (!get(target, "uuid", id)) return false;
                if (!truth(id)) id = key("");
                if (!services().readGlobal("String", method) || !call(method, undefined(), {id}, id)) return false;
            }
            if (!get(setup, "tracked", tracked) || !dynamic(tracked, "get", {target}, previous)) return false;
            if (!previous->StrictEquals(id)) {
                if (!get(setup, "namespace", value) || !dynamic(value, "_trackComponentTimers", truth(native) ? Arguments{target, id} : Arguments{target}, ignored) || !dynamic(tracked, "set", {target, id}, ignored)) return false;
            }
        }
        if (!get(setup, update ? "scheduleUpdate" : "schedule", value)) return false;
        if (update) return dynamic(value, "call", {receiver, arg(0), arg(1), arg(2)}, result);
        const auto args = v8::Array::New(isolate(), static_cast<int>(arguments.size()));
        for (uint32_t i = 0; i < arguments.size(); ++i)
            if (!args->CreateDataProperty(context(), i, arguments[i]).FromMaybe(false)) return false;
        return dynamic(value, "apply", {receiver, args}, result);
    }
    if (kind == SCHEDULER_CONSTRUCTOR_CALL) return fail("Class constructor Scheduler cannot be invoked without 'new'");
    if (kind == SCHEDULER_MAP) {
        Value object;
        if (!services().objectMethod("create", object, method) || !call(method, object, {v8::Null(isolate())}, result)) return false;
        return !truth(arg(0)) || (set(result, ".", v8::Integer::New(isolate(), 1)) && set(result, "/", v8::Integer::New(isolate(), 1)) && services().deleteProperty(result, key(".")) && services().deleteProperty(result, key("/")));
    }
    if (kind == SCHEDULER_CONSTRUCT) {
        Value setup, parent, expected, map;
        if (!capture(1, setup) || !get(setup, "parent", expected)) return false;
        const auto target = arg(0), newTarget = arg(2);
        if (!services().readParent(target, parent)) return false;
        if (parent->StrictEquals(expected)) {
            if (!services().allocate(newTarget, result) || !set(result, "_id", key("")) || !set(result, "_priority", v8::Integer::New(isolate(), 0)) || !set(result, "_executeInEditMode", v8::False(isolate()))) return false;
        } else if (!services().construct(parent, {}, newTarget, result))
            return false;
        const char* const fields[]{"_timeScale", "_updatesNegList", "_updates0List", "_updatesPosList", "_hashForUpdates", "_hashForTimers", "_currentTarget", "_currentTargetSalvaged", "_updateHashLocked", "_arrayForTimers"};
        for (const auto* field : fields)
            if (!set(result, field, undefined())) return false;
        if (!set(result, "_timeScale", v8::Integer::New(isolate(), 1))) return false;
        for (const auto* field : {"_updatesNegList", "_updates0List", "_updatesPosList"})
            if (!set(result, field, v8::Array::New(isolate()))) return false;
        for (const auto* field : {"_hashForUpdates", "_hashForTimers"}) {
            if (!get(setup, "map", map) || !call(map, undefined(), {v8::True(isolate())}, value) || !set(result, field, value)) return false;
        }
        return set(result, "_currentTarget", v8::Null(isolate())) && set(result, "_currentTargetSalvaged", v8::False(isolate())) && set(result, "_updateHashLocked", v8::False(isolate())) && set(result, "_arrayForTimers", v8::Array::New(isolate()));
    }
    if (kind == DIRECTOR_SCHEDULER_GET) {
        result = js(directorScheduler);
        return true;
    }
    if (kind == DIRECTOR_SCHEDULER_VIEW) return get(receiver, "_scheduler", result);
    if (kind == SCHEDULER_ENSURE) {
        Value type, controllers, controller, space;
        bool instance;
        type = js(schedulerClass);
        if (!arg(0)->InstanceOf(context(), type.As<v8::Object>()).To(&instance)) return false;
        if (!instance) return true;
        if (!get(js(schedulerRuntime), "controllers", controllers) || !dynamic(controllers, "get", {arg(0)}, controller)) return false;
        if (!truth(controller)) {
            if (!get(js(schedulerRuntime), "namespace", space) || !get(space, "_Scheduler", type) || !services().construct(type, {}, type, controller) || !dynamic(controllers, "set", {arg(0), controller}, ignored)) return false;
        }
        result = controller;
        return true;
    }
    if (kind == DIRECTOR_SCHEDULER_SET) {
        if (!get(js(schedulerRuntime), "ensure", method) || !call(method, undefined(), {arg(0)}, value) || !dynamic(js(nativeDirector), "_setScheduler", {value}, ignored)) return false;
        root(arg(0), directorScheduler);
        return true;
    }
    if (kind == SCHEDULER_UNSCHEDULE_ALL) return dynamic(receiver, "unscheduleAllWithMinPriority", {v8::Number::New(isolate(), 2147483648.0)}, ignored);
    if (kind == SCHEDULER_UNSCHEDULE_PRIORITY) {
        return schedulerDispatch(receiver, 5, {arg(0)}, ignored);
    }
    return false;
}
} // namespace cc::bindings::scheduler_compat
#endif
