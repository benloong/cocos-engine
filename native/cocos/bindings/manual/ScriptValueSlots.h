/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include "bindings/jswrapper/SeApi.h"

namespace cc::bindings {

using VisitScriptIteratorValue = bool (*)(void *data, bool (*visit)(void *), bool (*close)(void *));

bool visitScriptIterable(const se::Value &operations, const se::Value &iterableSlot, VisitScriptIteratorValue guard,
                         bool (*raiseTypeError)(const char *), void *data, bool (*visit)(void *, const se::Value &));

// Execute an invocation record and its returned record entirely in the VM.
// The second call can return values that se::Value cannot represent.
inline bool createCallProjection(const se::Value &bind, const se::Value &apply, const se::Value &get,
                                 const se::Value &call, const se::Value &create, const se::Value &proxy,
                                 const se::Value &reduce, se::Value &handler) {
    using se::Value;
    Value invoke, steps, reducer, trap;
    if (!bind.toObject()->call({Value::Undefined, apply, Value::Undefined}, apply.toObject(), &invoke) ||
        !bind.toObject()->call({Value::Undefined}, invoke.toObject(), &handler) ||
        !bind.toObject()->call({Value::Undefined}, get.toObject(), &steps) ||
        !steps.toObject()->defineOwnProperty("length", Value(2), false, false, true) ||
        !steps.toObject()->defineOwnProperty("0", Value(0)) || !steps.toObject()->defineOwnProperty("1", Value(1)) ||
        !bind.toObject()->call({reduce}, call.toObject(), &reducer) ||
        !create.toObject()->call({Value::Null}, nullptr, &trap) || !trap.toObject()->defineOwnProperty("apply", reducer)) return false;
    se::HandleObject iterator(se::Object::createObjectWithConstructor(proxy.toObject(), {steps, trap}));
    return iterator && handler.toObject()->defineOwnProperty("apply", Value(iterator));
}

inline bool projectSlotValue(const se::Value &get, const se::Value &slot, se::Value &result) {
    using se::Value;
    se::HandleObject arguments(se::Object::createArrayObject(2));
    se::HandleObject call(se::Object::createArrayObject(3));
    if (!arguments || !call || !arguments->defineOwnProperty("0", slot) || !arguments->defineOwnProperty("1", Value("0")) ||
        !call->defineOwnProperty("0", get) || !call->defineOwnProperty("1", Value::Undefined) ||
        !call->defineOwnProperty("2", Value(arguments))) return false;
    result.setObject(call, true);
    return true;
}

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
