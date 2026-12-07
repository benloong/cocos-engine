/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeComponentCleanup.h"

#if defined(CC_NATIVE_DIRECTOR)
    #include <limits>
    #include "bindings/manual/NativeComponentFlags.h"
    #include "bindings/manual/NativeComponentMount.h"
    #include "bindings/manual/ScriptValueSlots.h"
    #include "bindings/manual/jsb_scene_manual.h"
    #include "core/component/Component.h"
    #include "core/data/Object.h"

namespace cc::bindings {
namespace {

using se::Value;

Value preDestroy;
Value operations;

struct Cleanup : ScriptValueSlots {
    explicit Cleanup(se::Object *intrinsics) : ScriptValueSlots(intrinsics) {}

    bool invoke(const Value &receiver, const char *name, const se::ValueArray &args = {}) const {
        Value fn;
        if (!get.toObject()->call({receiver, Value(name)}, nullptr, &fn)) return false;
        if (!fn.isObject() || !fn.toObject()->isFunction()) {
            return raiseComponentTypeError("Node runtime method is not callable");
        }
        // The public generated hook returns undefined. Keep the underlying
        // native completion result when this is the actual selected method.
        if (preDestroy.isObject() && fn.toObject()->strictEquals(preDestroy.toObject()) && args.empty()) {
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

    bool finish(const Value &receiver, WrapperCleanup stage, const Value &owner) const {
        if (stage == WrapperCleanup::TIMERS) return invoke(receiver, "unscheduleAllCallbacks");
        if (stage == WrapperCleanup::PRE_DESTROY) return invoke(receiver, "_onPreDestroy");
        if (stage == WrapperCleanup::IMMEDIATE) {
            bool destroyed = false;
            return hasFlag(receiver, CCObject::Flags::DESTROYED, destroyed) && (destroyed || invoke(receiver, "_destroyImmediate"));
        }
        if (owner.isObject()) {
            if (!invoke(owner, "_shellState", {Value(1), Value::Undefined})) return false;
            if (!receiver.toObject()->setProperty("node", owner)) return false;
            bool destroying = false;
            if (!hasFlag(owner, CCObject::Flags::DESTROYING, destroying) ||
                (!destroying && !invoke(owner, "emit", {Value("component-removed"), receiver}))) return false;
        }
        return stage == WrapperCleanup::REMOVED || invoke(receiver, "_destruct");
    }

};

} // namespace

bool rememberComponentPreDestroy(se::Object *prototype) {
    if (!prototype || !prototype->getProperty("_onPreDestroy", &preDestroy) || !preDestroy.isObject()) return false;
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        preDestroy.setUndefined();
        operations.setUndefined();
    });
    return true;
}

bool dispatchComponentCleanup(se::Object *receiver, WrapperCleanup stage, se::Object *owner) {
    if (!operations.isObject() && !createComponentCleanupIntrinsics(operations)) return false;
    Cleanup cleanup(operations.toObject());
    return cleanup.initialize() && cleanup.finish(Value(receiver), stage, owner ? Value(owner) : Value::Null);
}

} // namespace cc::bindings
#endif
