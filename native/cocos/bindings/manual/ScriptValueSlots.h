/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include "bindings/jswrapper/SeApi.h"

namespace cc::bindings {

// Keep script values that se cannot represent in one-element script arrays.
struct ScriptValueSlots {
    explicit ScriptValueSlots(se::Object *packet) : packet(packet) {}

    bool function(const char *name, se::Value &value) const {
        return packet->getProperty(name, &value) && value.isObject() && value.toObject()->isFunction();
    }

    bool initialize() {
        return function("get", get) && function("apply", apply) && function("bind", bind);
    }

    bool call(const char *name, const se::ValueArray &args, se::Value *result = nullptr) const {
        se::Value method;
        return function(name, method) && method.toObject()->call(args, nullptr, result);
    }

    bool propertyTarget(const se::Value &receiver, se::Value &target) const {
        if (!receiver.isObject() && !receiver.isNullOrUndefined()) return call("box", {receiver}, &target);
        target = receiver;
        return true;
    }

    // Invoke a bound intrinsic inside map/some on a private one-element
    // array-like object. Its raw result stays in the VM until it is packed
    // in an array or converted by ECMAScript ToBoolean.
    bool evaluate(const se::Value &function, const se::ValueArray &boundArgs,
                  const char *operation, se::Value &result) const {
        se::Value callback;
        return bind.toObject()->call(boundArgs, function.toObject(), &callback) && callback.isObject() &&
               call(operation, {callback}, &result);
    }

    bool readSlot(const se::Value &target, const se::Value &key, const se::Value &receiver, se::Value &slot) const {
        return evaluate(get, {se::Value::Undefined, target, key, receiver}, "capture", slot) && slot.isObject();
    }

    // A fresh argument array can contain a Symbol or a BigInt wider than
    // se::Value. Copy its own data descriptor without converting the value.
    bool copyArgument(const se::Value &source, const se::Value &target, const char *index) const {
        se::Value descriptor;
        return call("descriptor", {source, se::Value("0")}, &descriptor) &&
               call("define", {target, se::Value(index), descriptor});
    }

    se::Object *packet;
    se::Value get;
    se::Value apply;
    se::Value bind;
};

} // namespace cc::bindings
