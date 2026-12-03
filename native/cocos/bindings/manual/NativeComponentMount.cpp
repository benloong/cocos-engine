/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeComponentMount.h"

#if defined(CC_NATIVE_DIRECTOR)
    #include "bindings/manual/ScriptValueSlots.h"
    #include "bindings/manual/jsb_scene_manual.h"
    #include "core/component/Component.h"
    #include "core/scene-graph/Node.h"

namespace cc::bindings {
namespace {
using se::Value;
Value generatedMount;
Value box;

bool readMethod(const ScriptValueSlots &ops, const Value &owner, const char *name, Value &method) {
    if (!ops.get.toObject()->call({owner, Value(name)}, nullptr, &method)) return false;
    if (method.isObject() && method.toObject()->isFunction()) return true;
    ops.call("reject", {Value("Node runtime method is not callable")});
    return false;
}

struct ClassLookup : ScriptValueSlots {
    using ScriptValueSlots::ScriptValueSlots;

    bool setup() {
        return initialize() && function("boolean", boolean);
    }

    bool unpack(const Value &slot, Value &value, bool &present) const {
        if (!slot.toObject()->getArrayElement(0, &value)) return false;
        if (value.isObject()) {
            present = true;
            return true;
        }
        Value truth;
        if (!apply.toObject()->call({boolean, Value::Undefined, slot}, nullptr, &truth) || !truth.isBoolean()) return false;
        present = truth.toBoolean();
        return true;
    }

    bool member(const Value &owner, const Value &ownerSlot, const char *name, Value &result) const {
        if (owner.isObject()) return readSlot(owner, Value(name), owner, result);
        // A user-defined prototype or constructor getter may return a
        // primitive. Box the property target but retain the original receiver.
        Value boxed, read;
        return apply.toObject()->call({box, Value::Undefined, ownerSlot}, nullptr, &boxed) &&
               bind.toObject()->call({Value::Undefined, boxed, Value(name)}, get.toObject(), &read) &&
               evaluate(apply, {Value::Undefined, read, Value::Undefined, ownerSlot}, "capture", result);
    }

    bool parent(const Value &prototypeSlot, Value &result) {
        Value global(se::ScriptEngine::getInstance()->getGlobalObject());
        Value ownerSlot, owner, methodSlot, method;
        if (!readSlot(global, Value("Object"), global, ownerSlot) || !ownerSlot.toObject()->getArrayElement(0, &owner)) return false;
        if (owner.isObject()) {
            if (!get.toObject()->call({owner, Value("getPrototypeOf")}, nullptr, &method)) return false;
        } else if (!member(owner, ownerSlot, "getPrototypeOf", methodSlot) || !methodSlot.toObject()->getArrayElement(0, &method)) {
            return false;
        }
        if (!method.isObject() || !method.toObject()->isFunction()) {
            failure = ComponentClassMatch::NOT_CALLABLE;
            return false;
        }
        if (owner.isObject()) return evaluate(apply, {Value::Undefined, method, owner, prototypeSlot}, "capture", result);
        Value bound;
        return apply.toObject()->call({bind, method, ownerSlot}, nullptr, &bound) &&
               evaluate(apply, {Value::Undefined, bound, Value::Undefined, prototypeSlot}, "capture", result);
    }

    Value boolean;
    ComponentClassMatch failure{ComponentClassMatch::SCRIPT_ERROR};
};
} // namespace

bool initializeComponentMount(se::Object *prototype) {
    auto *engine = se::ScriptEngine::getInstance();
    engine->addBeforeCleanupHook([] {
        generatedMount.setUndefined();
        box.setUndefined();
    });
    // Object.prototype.valueOf applies ToObject, including the error for
    // nullish receivers. Bind Function.prototype.call before loading the SDK.
    Value object, objectPrototype, valueOf, call, bind;
    return engine->getGlobalObject()->getProperty("Object", &object) && object.isObject() &&
           object.toObject()->getProperty("prototype", &objectPrototype) && objectPrototype.isObject() &&
           objectPrototype.toObject()->getProperty("valueOf", &valueOf) && valueOf.isObject() &&
           valueOf.toObject()->getProperty("call", &call) && call.isObject() && call.toObject()->getProperty("bind", &bind) &&
           bind.isObject() && bind.toObject()->isFunction() && bind.toObject()->call({valueOf}, call.toObject(), &box) && box.isObject() &&
           prototype->getProperty("_mountComponent", &generatedMount) && generatedMount.isObject() && generatedMount.toObject()->isFunction();
}

bool resolveNamedComponent(const Value &operations, const Value &registry, const Value &nameSlot, Value &constructor, bool &found) {
    ClassLookup lookup(operations.toObject());
    Value read, result;
    return lookup.setup() && lookup.bind.toObject()->call({Value::Undefined, registry}, lookup.get.toObject(), &read) &&
           lookup.evaluate(lookup.apply, {Value::Undefined, read, Value::Undefined, nameSlot}, "capture", result) &&
           lookup.unpack(result, constructor, found);
}

ComponentClassMatch matchScriptComponentClass(const Value &operations, const Value &type, const Value &base) {
    using Match = ComponentClassMatch;
    ClassLookup lookup(operations.toObject());
    if (!lookup.setup()) return Match::SCRIPT_ERROR;
    Value current = type;
    Value currentSlot;
    for (;;) {
        if (current.isObject() && base.isObject() && current.toObject()->strictEquals(base.toObject())) {
            return Match::MATCH;
        }
        Value prototypeSlot, prototype, parentSlot, parent;
        bool present = false;
        if (!lookup.member(current, currentSlot, "prototype", prototypeSlot) || !lookup.unpack(prototypeSlot, prototype, present)) return Match::SCRIPT_ERROR;
        if (!present) return Match::NO_MATCH;
        if (!lookup.parent(prototypeSlot, parentSlot) || !lookup.unpack(parentSlot, parent, present)) return lookup.failure;
        if (!present) return Match::NO_MATCH;
        if (!lookup.member(parent, parentSlot, "constructor", currentSlot) || !lookup.unpack(currentSlot, current, present)) return Match::SCRIPT_ERROR;
        if (!present) return Match::NO_MATCH;
    }
}

bool readComponentMountHooks(const Value &get, const Value &component, uint8_t &hooks) {
    static constexpr struct {
        const char *name;
        Component::Hook hook;
    } entries[] = {
        {"__preload", Component::PRELOAD},
        {"onLoad", Component::LOAD},
        {"onEnable", Component::ENABLE},
        {"start", Component::START},
        {"update", Component::UPDATE},
        {"lateUpdate", Component::LATE_UPDATE},
        {"onDisable", Component::DISABLE},
        {"onDestroy", Component::DESTROY},
    };
    uint8_t found = 0;
    for (const auto &entry : entries) {
        Value method;
        if (!get.toObject()->call({component, Value(entry.name)}, nullptr, &method)) return false;
        if (method.isObject() && method.toObject()->isFunction()) found |= entry.hook;
    }
    hooks = found;
    return true;
}

bool invokeComponentMount(const Value &operations, const Value &node, const Value &component, uint8_t hooks, bool &attached) {
    ScriptValueSlots ops(operations.toObject());
    Value method, result;
    if (!ops.function("get", ops.get) || !readMethod(ops, node, "_mountComponent", method)) return false;
    if (method.toObject()->strictEquals(generatedMount.toObject())) {
        IntrusivePtr<Node> owner(boundNode(node));
        attached = false;
        return !owner || mountComponent(owner.get(), component, hooks, attached);
    }
    // An override can return any script value. Apply ToBoolean inside the
    // VM, before crossing se's value representation.
    se::HandleObject args(se::Object::createArrayObject(2));
    if (!args || !ops.function("bind", ops.bind) || !ops.function("apply", ops.apply) ||
        !args->defineOwnProperty("0", component) || !args->defineOwnProperty("1", Value(hooks)) ||
        !ops.evaluate(ops.apply, {Value::Undefined, method, node, Value(args)}, "truth", result) || !result.isBoolean()) return false;
    attached = result.toBoolean();
    return true;
}

bool clearRestoredComponentNode(const Value &operations, const Value &state, const Value &component) {
    ScriptValueSlots ops(operations.toObject());
    Value owners, remove;
    return ops.function("get", ops.get) && state.toObject()->getProperty("restoredNodes", &owners) &&
           readMethod(ops, owners, "delete", remove) && remove.toObject()->call({component}, owners.toObject());
}

} // namespace cc::bindings
#endif
