/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeComponentQuery.h"

namespace cc {
namespace bindings {
namespace {

// The packet is private to the bound Node method. No function or script
// object is cached across VM lifetimes.
struct Query {
    explicit Query(se::Object *packet) : packet(packet) {}

    bool function(const char *name, se::Value &value) const {
        return packet->getProperty(name, &value) && value.isObject() && value.toObject()->isFunction();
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

    bool match(const se::Value &slot, const se::Value &type, bool exact, bool &matches) const {
        se::Value value;
        if (exact) {
            if (!slot.toObject()->getArrayElement(0, &value)) return false;
            if (value.isObject()) {
                se::Value constructor;
                if (!call("get", {value, se::Value("constructor")}, &constructor)) return false;
                matches = type.isObject() && constructor.isObject() && constructor.toObject()->strictEquals(type.toObject());
                return true;
            }
            if (!call("exactPrimitive", {slot, type}, &value)) return false;
        } else {
            se::Value methods;
            if (!evaluate(apply, {se::Value::Undefined, get, se::Value::Undefined, matcherArgs}, "capture", methods) || !methods.isObject() ||
                !methods.toObject()->getArrayElement(0, &value)) return false;
            if (value.isObject() && value.toObject()->isFunction()) {
                const se::ValueArray args{value, type, slot};
                if (value.toObject()->strictEquals(ordinary.toObject())) {
                    if (!apply.toObject()->call(args, nullptr, &value)) return false;
                } else if (!evaluate(apply, {se::Value::Undefined, args[0], type, slot}, "truth", value)) {
                    return false;
                }
            } else if (!call("otherMatcher", {methods, type, slot}, &value)) {
                return false;
            }
        }
        if (!value.isBoolean()) return false;
        matches = value.toBoolean();
        return true;
    }

    se::Object *packet;
    se::Value get;
    se::Value apply;
    se::Value bind;
    se::Value ordinary;
    se::Value matcherArgs;
};

} // namespace

bool findComponentsInView(const se::Value &intrinsics, const se::Value &node,
                          const se::Value &type, const se::Value *output, se::Value &result) {
    if (!intrinsics.isObject()) return false;
    if (output == nullptr) result.setNull();
    Query query(intrinsics.toObject());
    se::Value target;
    se::Value view;
    if (!query.propertyTarget(node, target) || !query.call("get", {target, se::Value("_components"), node}, &view)) return false;
    if (!query.function("get", query.get) || !query.function("apply", query.apply) ||
        !query.function("bind", query.bind) || !query.function("ordinary", query.ordinary)) return false;
    se::Value exact;
    if (!query.propertyTarget(type, target) ||
        !query.evaluate(query.get, {se::Value::Undefined, target, se::Value("_sealed"), type}, "truth", exact) || !exact.isBoolean()) return false;
    if (!exact.toBoolean()) {
        se::Value prototype;
        if (!query.packet->getProperty("matcherArgs", &prototype) ||
            !query.call("create", {prototype}, &query.matcherArgs) || !query.matcherArgs.isObject() ||
            !query.matcherArgs.toObject()->defineOwnProperty("0", type)) return false;
    }
    const bool array = view.isObject() && !view.toObject()->isProxy() && view.toObject()->isArray();
    if (!query.propertyTarget(view, target)) return false;
    for (double index = 0;; ++index) {
        if (array) {
            uint32_t length = 0;
            if (!view.toObject()->getArrayLength(&length)) return false;
            if (index >= length) return true;
        } else {
            se::Value inside;
            if (!query.call("inside", {view, se::Value(index)}, &inside) || !inside.isBoolean()) return false;
            if (!inside.toBoolean()) return true;
        }
        se::Value slot;
        if (!query.evaluate(query.get, {se::Value::Undefined, target, se::Value(index), view}, "capture", slot) || !slot.isObject()) return false;
        bool matches = false;
        if (!query.match(slot, type, exact.toBoolean(), matches)) return false;
        if (matches) {
            if (output == nullptr) {
                result = slot;
                return true;
            }
            se::Value push;
            if (!query.call("get", {*output, se::Value("push")}, &push) ||
                !query.apply.toObject()->call({push, *output, slot}, nullptr)) return false;
        }
    }
}

} // namespace bindings
} // namespace cc
