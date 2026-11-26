/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "bindings/manual/jsb_systems.h"
#include "bindings/jswrapper/config.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
#include <map>
#include "bindings/auto/jsb_scene_auto.h"
#include "bindings/manual/jsb_conversions.h"
#include "bindings/jswrapper/v8/Utils.h"
#include "core/Director.h"
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    #include "bindings/jswrapper/v8/FrameTrace.h"
#endif

namespace {
se::Value systemCallback;
se::Value emptyUpdate;
se::Value emptyPostUpdate;

class ScriptSystem final : public cc::core::System {
public:
    explicit ScriptSystem(const se::Value &value) { receiver.setObject(value.toObject(), true); }
    se::Value receiver;

    bool invoke(Phase phase, double dt) override {
        se::AutoHandleScope scope;
        auto *isolate = v8::Isolate::GetCurrent();
        v8::TryCatch catcher(isolate);
        const bool post = phase == Phase::POST_UPDATE;
        const auto property = post ? v8::String::NewFromUtf8Literal(isolate, "postUpdate")
                                   : v8::String::NewFromUtf8Literal(isolate, "update");
        v8::Local<v8::Value> method;
        // Read the current method, preserving assignment/prototype/getter changes
        // after registration. Raw property lookup avoids StringPool's Map calls.
        const bool resolved = receiver.toObject()->_getJSObject()->Get(isolate->GetCurrentContext(), property).ToLocal(&method);
        const auto &empty = post ? emptyPostUpdate : emptyUpdate;
        if (resolved && method->StrictEquals(empty.toObject()->_getJSObject())) return true;
        se::Value value;
        se::internal::jsToSeValue(isolate, resolved ? method : catcher.Exception(), &value);
        catcher.Reset();
        const se::Value args[]{receiver, value, se::Value(dt), se::Value(!resolved)};
        se::Value result;
        #if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
        se::frameTrace::recordDispatch(post ? "system.postUpdate" : "system.update");
        #endif
        return systemCallback.toObject()->call(args, 4, nullptr, &result)
            && result.isBoolean() && result.toBoolean();
    }
};

// Registered systems intentionally keep their script receiver alive. The map
// owns one explicit reference and the Director owns one per registration slot.
// Removing the final slot and VM shutdown release both owners.
std::map<uint64_t, ScriptSystem *> scriptSystems;

cc::SystemScheduler &scheduler() { return cc::Director::getInstance()->getSystems(); }

bool refreshPriorities() {
    std::vector<ScriptSystem *> systems;
    for (const auto &entry : scriptSystems) { entry.second->addRef(); systems.push_back(entry.second); }
    bool ok = true;
    for (auto *system : systems) {
        se::Value priority;
        if (!system->receiver.toObject()->getProperty("_priority", &priority) || !priority.isNumber()) {
            // Plain-object systems are accepted by the existing public API too.
            if (!system->receiver.toObject()->getProperty("priority", &priority) || !priority.isNumber()) { ok = false; break; }
        }
        system->setPriority(priority.toDouble());
    }
    for (auto *system : systems) system->release();
    return ok;
}

bool installSystems(se::State &s) {
    const auto &args = s.args();
    if (args.size() != 3) return false;
    for (const auto &arg : args) if (!arg.isObject() || !arg.toObject()->isFunction()) return false;
    systemCallback.setObject(args[0].toObject(), true);
    emptyUpdate.setObject(args[1].toObject(), true);
    emptyPostUpdate.setObject(args[2].toObject(), true);
    cc::Director::getInstance()->enableNativeSystems();
    return true;
}
SE_BIND_FUNC(installSystems)

bool registerSystem(se::State &s) {
    const auto &a = s.args();
    if (a.size() != 4 || !a[0].isNumber() || !a[1].isString() || !a[2].isNumber() || !a[3].isObject()) return false;
    const auto token = a[0].toUint64();
    if (!refreshPriorities()) return false;
    auto found = scriptSystems.find(token);
    if (found == scriptSystems.end()) {
        auto *system = new ScriptSystem(a[3]);
        system->addRef();
        found = scriptSystems.emplace(token, system).first;
    }
    auto *system = found->second;
    system->setId(a[1].toString());
    system->setPriority(a[2].toDouble());
    scheduler().add(system);
    return true;
}
SE_BIND_FUNC(registerSystem)

bool unregisterSystem(se::State &s) {
    if (s.args().size() != 1 || !s.args()[0].isNumber()) return false;
    if (!refreshPriorities()) return false;
    const auto found = scriptSystems.find(s.args()[0].toUint64());
    if (found != scriptSystems.end()) {
        auto *system = found->second;
        scheduler().remove(system);
        if (!scheduler().contains(system)) {
            scriptSystems.erase(found);
            system->release();
        }
    } else scheduler().sort();
    return true;
}
SE_BIND_FUNC(unregisterSystem)

bool getSystems(se::State &s) {
    auto *array = se::Object::createArrayObject(scheduler().getSystems().size());
    uint32_t i = 0;
    for (auto *system : scheduler().getSystems()) {
        // This accessor is JSB's script-system view. Native systems are queried
        // through their own thin shells when those systems are migrated.
        for (const auto &entry : scriptSystems) {
            if (entry.second == system) { array->setArrayElement(i++, entry.second->receiver); break; }
        }
    }
    s.rval().setObject(array);
    array->decRef();
    return true;
}
SE_BIND_FUNC(getSystems)
}

bool register_director_systems(se::Object *directorClass) {
    directorClass->defineFunction("_installSystems", _SE(installSystems));
    __jsb_cc_Director_proto->defineFunction("_registerSystem", _SE(registerSystem));
    __jsb_cc_Director_proto->defineFunction("_unregisterSystem", _SE(unregisterSystem));
    __jsb_cc_Director_proto->defineFunction("_getSystems", _SE(getSystems));
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        scheduler().clear();
        const auto systems = std::move(scriptSystems);
        scriptSystems.clear();
        for (const auto &entry : systems) entry.second->release();
        systemCallback.setUndefined();
        emptyUpdate.setUndefined();
        emptyPostUpdate.setUndefined();
    });
    return true;
}
#else
bool register_director_systems(se::Object *) { return true; }
#endif
