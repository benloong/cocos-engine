/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeScriptComponentConstructor.h"
#include "bindings/manual/ScriptValueSlots.h"

namespace cc::bindings {
namespace {

using se::Value;
uint64_t anonymousClass{0};

struct Constructor : ScriptValueSlots {
    using ScriptValueSlots::ScriptValueSlots;

    bool read(const Value &owner, const char *name, Value &out) const {
        return get.toObject()->call({owner, Value(name)}, nullptr, &out);
    }

    bool callable(const Value &fn) const {
        if (fn.isObject() && fn.toObject()->isFunction()) return true;
        call("reject", {Value("Node runtime method is not callable")});
        return false;
    }

    bool method(const Value &owner, const char *name, Value &fn) const {
        return read(owner, name, fn) && callable(fn);
    }

    bool nodeMethod(const char *name, Value &owner, Value &fn) const {
        Value ns;
        return read(global, "jsb", ns) && read(ns, "Node", owner) && method(owner, name, fn);
    }

    bool slotTruthy(const Value &slot, bool &truthy) const {
        Value value;
        if (!apply.toObject()->call({boolean, Value::Undefined, slot}, nullptr, &value) || !value.isBoolean()) return false;
        truthy = value.toBoolean();
        return true;
    }

    bool evaluateUnary(const Value &fn, const Value &receiver, const Value &arg,
                       const char *operation, Value &result) const {
        se::HandleObject args(se::Object::createArrayObject(1));
        return args && args->defineOwnProperty("0", arg) &&
               evaluate(apply, {Value::Undefined, fn, receiver, Value(args)}, operation, result);
    }

    bool write(const Value &instance, const char *name, const Value &value) const {
        Value written;
        if (!call("set", {instance, Value(name), value}, &written)) return false;
        if (written.isBoolean() && written.toBoolean()) return true;
        call("reject", {Value("Readonly Node runtime field")});
        return false;
    }

    bool checkExcluded(const Value &classes, const Value &type, const Value &object, const Value &parent) const {
        Value excluded;
        if (!read(classes, "excluded", excluded)) return false;
        Value current = type;
        while (current.isObject() && current.toObject()->isFunction()) {
            Value has, found;
            if (!method(excluded, "has", has) || !evaluateUnary(has, excluded, current, "truth", found) || !found.isBoolean()) return false;
            if (found.toBoolean()) {
                call("reject", {Value(" is excluded from the native frame runtime"), type});
                return false;
            }
            Value next;
            if (!parent.toObject()->call({current}, object.toObject(), &next)) return false;
            current = next;
        }
        return true;
    }

    bool classId(const Value &setup, const Value &type, const Value &protoSlot, const Value &args) const {
        Value proto, own, hasOwn, slot;
        if (!protoSlot.toObject()->getArrayElement(0, &proto)) return false;
        if (proto.isObject()) {
            if (!method(proto, "hasOwnProperty", hasOwn) ||
                !evaluateUnary(hasOwn, proto, Value("__cid__"), "truth", own) || !own.isBoolean()) return false;
        } else if (!call("primitiveMethodTruthy", {protoSlot, Value("hasOwnProperty"), Value("__cid__")}, &own) || !own.isBoolean()) {
            return false;
        }
        if (own.toBoolean()) {
            const Value key("__cid__");
            if (proto.isObject() ? !readSlot(proto, key, proto, slot) : !call("primitiveProperty", {protoSlot, key}, &slot)) return false;
        }
        bool found = false;
        if (slot.isObject() && !slotTruthy(slot, found)) return false;
        if (found) return copyArgument(slot, args, "0");

        Value map, lookup;
        if (!read(setup, "anonymousClasses", map) || !method(map, "get", lookup) ||
            !evaluateUnary(lookup, map, type, "capture", slot) || !slotTruthy(slot, found)) return false;
        if (found) return copyArgument(slot, args, "0");
        Value store;
        Value id(nextScriptComponentClassId());
        return method(map, "set", store) &&
               store.toObject()->call({type, id}, map.toObject(), nullptr) && args.toObject()->defineOwnProperty("0", id);
    }

    bool allocate(const Value &setup, const Value &type, const Value &protoSlot, Value &instance) const {
        se::HandleObject arguments(se::Object::createArrayObject(2));
        Value args(arguments), order, factory, node;
        bool ordered = false;
        if (!arguments || !classId(setup, type, protoSlot, args) || !readSlot(type, Value("_executionOrder"), type, order) ||
            !slotTruthy(order, ordered)) return false;
        if (ordered) {
            if (!copyArgument(order, args, "1")) return false;
        } else if (!arguments->defineOwnProperty("1", Value(0))) {
            return false;
        }
        return nodeMethod("_createScriptComponent", node, factory) && apply.toObject()->call({factory, node, args}, nullptr, &instance);
    }

    bool initializeWrapper(const Value &setup, const Value &install, const Value &protoSlot, const Value &instance) const {
        Value object, setProto, info, node, readInfo, id, descriptor, defined;
        se::HandleObject args(se::Object::createArrayObject(2));
        if (!args || !read(global, "Object", object) || !method(object, "setPrototypeOf", setProto) ||
            !args->defineOwnProperty("0", instance) || !copyArgument(protoSlot, Value(args), "1") ||
            !apply.toObject()->call({setProto, object, Value(args)}, nullptr, nullptr) ||
            !write(instance, "_objFlags", Value(0)) || !write(instance, "_name", Value(""))) return false;
        Value extrasSlot, isUndefined, absent;
        if (!readSlot(setup, Value("extras"), setup, extrasSlot) || !function("isUndefined", isUndefined) ||
            !apply.toObject()->call({isUndefined, Value::Undefined, extrasSlot}, nullptr, &absent) || !absent.isBoolean()) return false;
        if (!absent.toBoolean()) {
            se::HandleObject extras(se::Object::createPlainObject());
            Value set, written;
            if (!extras || !function("set", set) || !copyArgument(extrasSlot, Value(args), "1") ||
                !args->defineOwnProperty("2", Value(extras)) || !apply.toObject()->call({set, Value::Undefined, Value(args)}, nullptr, &written)) return false;
            if (!written.isBoolean() || !written.toBoolean()) {
                call("reject", {Value("Readonly Node runtime field")});
                return false;
            }
        }
        if (!install.toObject()->call({instance}, nullptr) || !write(instance, "node", Value::Null) ||
            !write(instance, "_enabled", Value(true)) || !write(instance, "__prefab", Value::Null) ||
            !write(instance, "_sceneGetter", Value::Null) || !nodeMethod("_componentBindingInfo", node, readInfo) ||
            !readInfo.toObject()->call({instance}, node.toObject(), &info) ||
            !readSlot(info, Value("id"), info, id) || !call("descriptor", {id, Value("0")}, &descriptor) ||
            !call("defineData", {instance, Value("_id"), descriptor}, &defined)) return false;
        return defined.isBoolean() && defined.toBoolean();
    }

    Value global;
    Value boolean;
};

} // namespace

std::string nextScriptComponentClassId() {
    return "UnregisteredScript.Native." + std::to_string(++anonymousClass);
}

void resetScriptComponentClassIds() {
    anonymousClass = 0;
}

bool installScriptComponentConstructor(const Value &setup, const Value &operations, const Value &classes,
                                       const Value &state, const Value &packet) {
    if (!operations.isObject() || !packet.isObject()) return false;
    Constructor ctor(operations.toObject());
    ctor.global.setObject(se::ScriptEngine::getInstance()->getGlobalObject());
    Value type, prototype, node, factory, install, trap, proxyType;
    se::HandleObject handler(se::Object::createPlainObject());
    if (!handler || !ctor.initialize() || !ctor.method(setup, "type", type) ||
        !ctor.read(type, "prototype", prototype) || !prototype.isObject() ||
        !ctor.nodeMethod("_createScriptComponent", node, factory) || !ctor.method(packet, "installBoundState", install) ||
        !ctor.bind.toObject()->call({Value::Undefined, setup, classes, install}, factory.toObject(), &trap) ||
        !handler->defineOwnProperty("construct", trap) || !handler->defineOwnProperty("apply", Value::Undefined) ||
        !ctor.method(ctor.global, "Proxy", proxyType)) return false;
    // With an absent apply trap the actual Component class supplies its own no-new TypeError.
    se::HandleObject proxy(se::Object::createObjectWithConstructor(proxyType.toObject(), {type, Value(handler)}));
    if (!proxy) return false;
    const Value wrapper(proxy);
    Value descriptor, data, original;
    if (!ctor.call("descriptor", {prototype, Value("constructor")}, &descriptor)) return false;
    if (descriptor.isObject()) {
        if (!ctor.call("descriptor", {descriptor, Value("value")}, &data)) return false;
        if (data.isObject() && !ctor.read(data, "value", original)) return false;
        if (original.isObject() && original.toObject()->strictEquals(type.toObject())) {
            Value writable, enumerable, configurable;
            if (!ctor.read(descriptor, "writable", writable) || !ctor.read(descriptor, "enumerable", enumerable) ||
                !ctor.read(descriptor, "configurable", configurable) ||
                !prototype.toObject()->defineOwnProperty("constructor", wrapper, writable.toBoolean(),
                                                         enumerable.toBoolean(), configurable.toBoolean())) return false;
        }
    }
    const auto publish = [&](const Value &source, const char *table, const char *key) {
        Value registry, current;
        if (!ctor.read(source, table, registry) || !ctor.read(registry, key, current)) return false;
        return !current.isObject() || !current.toObject()->strictEquals(type.toObject()) || ctor.write(registry, key, wrapper);
    };
    return publish(setup, "ids", "cc.Component") && publish(setup, "names", "cc.Component") &&
           publish(state, "legacy", "Component") && packet.toObject()->defineOwnProperty("Component", wrapper);
}

bool constructScriptComponent(const Value &setup, const Value &classes, const Value &install,
                              const Value &target, const Value &arguments, const Value &newTarget, Value &result) {
    Value ops;
    if (!setup.isObject() || !classes.isObject() || !install.isObject() || !install.toObject()->isFunction() ||
        !target.isObject() || !target.toObject()->isFunction() || !arguments.isObject() ||
        !newTarget.isObject() || !newTarget.toObject()->isFunction() ||
        !setup.toObject()->getProperty("operations", &ops) || !ops.isObject()) return false;
    Constructor ctor(ops.toObject());
    Value declared, expected, object, getParent, parent;
    ctor.global.setObject(se::ScriptEngine::getInstance()->getGlobalObject());
    if (!ctor.initialize() || !ctor.function("boolean", ctor.boolean) ||
        !ctor.read(setup, "type", declared) || !ctor.read(setup, "base", expected) ||
        !ctor.read(ctor.global, "Object", object) || !ctor.method(object, "getPrototypeOf", getParent) ||
        !getParent.toObject()->call({declared}, object.toObject(), &parent)) return false;
    if (!parent.isObject() || !expected.isObject() || !parent.toObject()->strictEquals(expected.toObject())) {
        return ctor.call("construct", {target, arguments, newTarget}, &result);
    }
    Value protoSlot, instance;
    if (!ctor.checkExcluded(classes, newTarget, object, getParent) ||
        !ctor.readSlot(newTarget, Value("prototype"), newTarget, protoSlot) ||
        !ctor.allocate(setup, newTarget, protoSlot, instance) ||
        !ctor.initializeWrapper(setup, install, protoSlot, instance)) return false;
    result = instance;
    return true;
}

} // namespace cc::bindings
