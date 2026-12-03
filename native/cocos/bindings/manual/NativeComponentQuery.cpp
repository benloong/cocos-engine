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

    bool initialize() {
        return function("get", get) && function("apply", apply) && function("bind", bind);
    }

    bool prepareMatcher(const se::Value &type) {
        se::Value prototype;
        return function("ordinary", ordinary) && packet->getProperty("matcherArgs", &prototype) &&
               call("create", {prototype}, &matcherArgs) && matcherArgs.isObject() &&
               matcherArgs.toObject()->defineOwnProperty("0", type);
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

    bool hasIndex(const se::Value &view, double index, bool &inside) const {
        if (view.isObject() && !view.toObject()->isProxy() && view.toObject()->isArray()) {
            uint32_t length = 0;
            if (!view.toObject()->getArrayLength(&length)) return false;
            inside = index < length;
            return true;
        }
        se::Value value;
        if (!call("inside", {view, se::Value(index)}, &value) || !value.isBoolean()) return false;
        inside = value.toBoolean();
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

bool validateConstructedComponent(const se::Value &intrinsics, const se::Value &instance,
                                  const se::Value &constructor) {
    if (!intrinsics.isObject()) return false;
    Query query(intrinsics.toObject());
    se::HandleObject slot(se::Object::createArrayObject(1));
    bool matches = false;
    if (!slot || !slot->defineOwnProperty("0", instance) || !query.initialize() ||
        !query.prepareMatcher(constructor) || !query.match(se::Value(slot), constructor, false, matches)) return false;
    if (matches) return true;
    query.call("rejectComponentInstance", {});
    return false;
}

bool queryNodeComponents(const se::Value &intrinsics, bool first, bool descendants, const se::Value &receiver,
                         const se::Value &arguments, se::Value &result) {
    if (!intrinsics.isObject() || !arguments.isObject() || !arguments.toObject()->isArray()) return false;
    if (first) {
        result.setNull();
    } else {
        se::HandleObject output(se::Object::createArrayObject(0));
        if (!output) return false;
        result.setObject(output, true);
    }
    Query query(intrinsics.toObject());
    se::Value owner;
    se::Value boolean;
    if (!query.packet->getProperty("owner", &owner) || !owner.isObject() || !query.initialize() || !query.function("boolean", boolean)) return false;
    uint32_t argc = 0;
    if (!arguments.toObject()->getArrayLength(&argc)) return false;
    if (argc == 0) return true;
    se::Value type;
    se::Value slot = arguments;
    if (!arguments.toObject()->getArrayElement(0, &type)) return false;
    se::Value truth;
    if (!type.isObject()) {
        if (!query.readSlot(arguments, se::Value("0"), arguments, slot) ||
            !query.apply.toObject()->call({boolean, se::Value::Undefined, slot}, nullptr, &truth) || !truth.isBoolean()) return false;
        if (!truth.toBoolean()) return true;
    }
    se::HandleObject callArgs(se::Object::createArrayObject(first ? 2 : 3));
    if (!callArgs) return false;
    const se::Value args(callArgs);
    if (type.isString()) {
        se::HandleObject lookup(se::Object::createArrayObject(2));
        se::Value registry;
        if (!lookup || !query.packet->getProperty("registry", &registry) ||
            !lookup->defineOwnProperty("0", registry) || !query.copyArgument(arguments, se::Value(lookup), "1") ||
            !query.evaluate(query.apply, {se::Value::Undefined, query.get, se::Value::Undefined, se::Value(lookup)}, "capture", slot) || !slot.isObject() ||
            !query.apply.toObject()->call({boolean, se::Value::Undefined, slot}, nullptr, &truth) || !truth.isBoolean()) return false;
        if (!truth.toBoolean()) return true;
    }
    if (!query.copyArgument(slot, args, "1") || (!first && !callArgs->defineOwnProperty("2", result))) return false;
    const auto invoke = [&](const se::Value &method) {
        if (!first) return query.apply.toObject()->call({method, owner, args}, nullptr);
        return query.evaluate(query.apply, {se::Value::Undefined, method, owner, args}, "capture", result) && result.isObject();
    };
    se::Value method;
    if (!descendants || !first) {
        if (!callArgs->defineOwnProperty("0", receiver) ||
            !query.call("get", {owner, se::Value(first ? "_findComponent" : "_findComponents")}, &method) || !invoke(method)) return false;
    }
    if (!descendants) return true;
    se::Value target;
    se::Value children;
    return query.call("get", {owner, se::Value(first ? "_findChildComponent" : "_findChildComponents")}, &method) &&
           query.propertyTarget(receiver, target) && query.readSlot(target, se::Value("_children"), receiver, children) &&
           query.copyArgument(children, args, "0") && invoke(method);
}

bool findComponentsInView(const se::Value &intrinsics, const se::Value &node,
                          const se::Value &type, const se::Value *output, se::Value &result) {
    if (!intrinsics.isObject()) return false;
    if (output == nullptr) result.setNull();
    Query query(intrinsics.toObject());
    se::Value target;
    se::Value view;
    if (!query.propertyTarget(node, target) || !query.call("get", {target, se::Value("_components"), node}, &view)) return false;
    if (!query.initialize()) return false;
    se::Value exact;
    if (!query.propertyTarget(type, target) ||
        !query.evaluate(query.get, {se::Value::Undefined, target, se::Value("_sealed"), type}, "truth", exact) || !exact.isBoolean()) return false;
    if (!exact.toBoolean() && !query.prepareMatcher(type)) return false;
    if (!query.propertyTarget(view, target)) return false;
    for (double index = 0;; ++index) {
        bool inside = false;
        if (!query.hasIndex(view, index, inside)) return false;
        if (!inside) return true;
        se::Value slot;
        if (!query.readSlot(target, se::Value(index), view, slot)) return false;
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

bool findComponentsInChildren(const se::Value &intrinsics, const se::Value &children,
                              const se::Value &type, const se::Value *output, se::Value &result) {
    if (!intrinsics.isObject()) return false;
    Query query(intrinsics.toObject());
    se::Value owner;
    se::Value boolean;
    se::Value target;
    if (!query.packet->getProperty("owner", &owner) || !owner.isObject() ||
        !query.initialize() || !query.function("boolean", boolean) ||
        !query.propertyTarget(children, target)) return false;
    const bool first = output == nullptr;
    if (first) result.setNull();

    // A user override can return any ECMAScript value. Preserve it in a slot
    // until the caller extracts the first truthy result.
    const auto visit = [&](const se::Value &method, const se::Value &args, bool &found) {
        if (!args.isObject() || !args.toObject()->defineOwnProperty("1", type)) return false;
        if (!first) {
            return args.toObject()->defineOwnProperty("2", *output) &&
                   query.apply.toObject()->call({method, owner, args}, nullptr);
        }
        se::Value slot;
        se::Value truth;
        if (!query.evaluate(query.apply, {se::Value::Undefined, method, owner, args}, "capture", slot) || !slot.isObject() ||
            !query.apply.toObject()->call({boolean, se::Value::Undefined, slot}, nullptr, &truth) || !truth.isBoolean()) return false;
        found = truth.toBoolean();
        if (found) result = slot;
        return true;
    };
    for (double index = 0;; ++index) {
        bool inside = false;
        if (!query.hasIndex(children, index, inside)) return false;
        if (!inside) return true;
        se::Value args;
        se::Value node;
        se::Value method;
        bool found = false;
        if (!query.readSlot(target, se::Value(index), children, args) || !args.toObject()->getArrayElement(0, &node) ||
            !query.call("get", {owner, se::Value(first ? "_findComponent" : "_findComponents")}, &method) ||
            !visit(method, args, found)) return false;
        if (found) return true;

        const auto readChildren = [&](se::Value &slot) {
            if (node.isObject()) return query.readSlot(node, se::Value("_children"), node, slot);
            return query.call("childSlot", {args}, &slot) && slot.isObject();
        };
        se::Value childSlot;
        se::Value childView;
        if (!readChildren(childSlot) || !childSlot.toObject()->getArrayElement(0, &childView)) return false;
        if (childView.isObject()) {
            if (!query.hasIndex(childView, 0, inside)) return false;
        } else {
            se::Value nonempty;
            if (!query.call("hasChildren", {childSlot}, &nonempty) || !nonempty.isBoolean()) return false;
            inside = nonempty.toBoolean();
        }
        if (!inside) continue;
        // Web looks up the recursive helper before reading _children again.
        if (!query.call("get", {owner, se::Value(first ? "_findChildComponent" : "_findChildComponents")}, &method) ||
            !readChildren(childSlot) || !visit(method, childSlot, found)) return false;
        if (found) return true;
    }
}

} // namespace bindings
} // namespace cc
