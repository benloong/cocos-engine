/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeComponentCleanup.h"

#if defined(CC_NATIVE_DIRECTOR)
    #include <limits>
    #include <string_view>
    #include "bindings/manual/NativeComponentFlags.h"
    #include "bindings/manual/ScriptValueSlots.h"
    #include "bindings/manual/jsb_scene_manual.h"
    #include "core/component/Component.h"
    #include "core/data/Object.h"

namespace cc::bindings {
namespace {

using se::Value;

Value preDestroy;
Value operations;
Value restoredNodes;
Value legacyOperations;
bool immediateEnabled{false};

struct Cleanup : ScriptValueSlots {
    Cleanup(se::Object *intrinsics, bool (*raiseTypeError)(const char *) = nullptr)
    : ScriptValueSlots(intrinsics), raiseTypeError(raiseTypeError) {}

    bool invoke(const Value &receiver, const char *name, const se::ValueArray &args = {}) const {
        Value fn;
        if (!get.toObject()->call({receiver, Value(name)}, nullptr, &fn)) return false;
        if (!fn.isObject() || !fn.toObject()->isFunction()) {
            if (raiseTypeError) return raiseTypeError("Node runtime method is not callable");
            call("invalidMethod", {});
            return false;
        }
        // The public generated hook returns undefined. Keep the underlying
        // native completion result when this is the actual selected method.
        if (!raiseTypeError && preDestroy.isObject() && fn.toObject()->strictEquals(preDestroy.toObject()) && args.empty()) {
            if (auto *component = boundComponent(receiver)) return component->preDestroyBase();
        }
        return fn.toObject()->call(args, receiver.toObject());
    }

    bool hasFlag(const Value &receiver, CCObject::Flags flag, bool &present) const {
        // ToInt32 may call user valueOf or throw (Symbol and BigInt). Keep the
        // getter result in the VM until conversion, reading it exactly once.
        Value slot, flags;
        if (!readSlot(receiver, Value("_objFlags"), receiver, slot) || !slot.toObject()->getArrayElement(0, &flags)) return false;
        if (!(flags.isNumber() && flags.toNumber() >= std::numeric_limits<int32_t>::min() &&
              flags.toNumber() <= std::numeric_limits<int32_t>::max())) {
            Value array, convert;
            if (!function("int32", convert) || !apply.toObject()->call({convert, Value::Undefined, slot}, nullptr, &array) ||
                !get.toObject()->call({array, Value("0")}, nullptr, &flags) || !flags.isNumber()) return false;
        }
        present = (flags.toInt32() & static_cast<int32_t>(flag)) != 0;
        return true;
    }

    bool finish(const Value &receiver, std::string_view stage, const Value &owner, const Value &restored) const {
        if (stage == "timers") return invoke(receiver, "unscheduleAllCallbacks");
        if (stage == "preDestroy") return invoke(receiver, "_onPreDestroy");
        if (stage == "immediate") {
            bool destroyed = false;
            return hasFlag(receiver, CCObject::Flags::DESTROYED, destroyed) && (destroyed || invoke(receiver, "_destroyImmediate"));
        }
        if (owner.isObject()) {
            if (stage != "destruct" && !invoke(owner, "_shellState", {Value(1), Value::Undefined})) return false;
            // Older SDKs read the live restoredNodes property after _shellState.
            if (raiseTypeError ? !storeRestoredComponentNode(restored, receiver, owner, raiseTypeError)
                               : !invoke(restored, "set", {receiver, owner})) return false;
            if (stage != "destruct") {
                bool destroying = false;
                if (!hasFlag(owner, CCObject::Flags::DESTROYING, destroying) ||
                    (!destroying && !invoke(owner, "emit", {Value("component-removed"), receiver}))) return false;
            }
        }
        return stage == "removed" || invoke(receiver, "_destruct");
    }

private:
    bool (*raiseTypeError)(const char *);
};

} // namespace

bool rememberComponentPreDestroy(se::Object *prototype) {
    if (!prototype || !prototype->getProperty("_onPreDestroy", &preDestroy) || !preDestroy.isObject()) return false;
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        preDestroy.setUndefined();
        restoredNodes.setUndefined();
        operations.setUndefined();
        legacyOperations.setUndefined();
        immediateEnabled = false;
    });
    return true;
}

void enableImmediateObjectCleanup() {
    immediateEnabled = true;
}

bool installComponentCleanup(const Value &intrinsics, const Value &state) {
    Value restored;
    if (!state.isObject() || !state.toObject()->getProperty("restoredNodes", &restored) || !restored.isObject()) return false;
    operations = intrinsics;
    restoredNodes = restored;
    return true;
}

bool dispatchComponentCleanup(se::Object *receiver, const char *stage, se::Object *owner, bool &handled) {
    const std::string_view name(stage);
    handled = operations.isObject() && ((name == "immediate" && immediateEnabled) || name == "timers" || name == "preDestroy" ||
                                        name == "removed" || name == "release" || name == "destruct");
    if (!handled) return true;
    Cleanup cleanup(operations.toObject());
    return cleanup.initialize() && cleanup.finish(Value(receiver), name, owner ? Value(owner) : Value::Null, restoredNodes);
}

bool dispatchLegacyComponentCleanup(se::Object *receiver, const char *stage, se::Object *owner,
                                    const Value &state, bool (*raiseTypeError)(const char *)) {
    if (!legacyOperations.isObject() && !createComponentCleanupIntrinsics(legacyOperations)) return false;
    Cleanup cleanup(legacyOperations.toObject(), raiseTypeError);
    return cleanup.initialize() && cleanup.finish(Value(receiver), stage, owner ? Value(owner) : Value::Null, state);
}

} // namespace cc::bindings
#endif
