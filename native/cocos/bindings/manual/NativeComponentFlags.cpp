/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeComponentFlags.h"

#if defined(CC_NATIVE_COMPONENT_API)
    #include "bindings/manual/jsb_scene_manual.h"
    #include "core/component/Component.h"

namespace cc::bindings {
namespace {

bool readOrWriteFlags(Component *component, const se::Value *value, se::Value &result) {
    if (value) {
        if (!value->isNumber()) return false;
        component->setObjectFlags(value->toUint32());
    }
    result.setUint32(static_cast<uint32_t>(component->_objFlags));
    return true;
}

    #if defined(CC_NATIVE_DIRECTOR)
struct ComponentGetter {
    const char *name;
    se::Value generated;
    se::Value lookupOwner;
    se::Value reader;
};

struct FlagAccessors {
    se::Value generated;
    se::Value generatedActivation;
    bool (*activate)(se::State &){nullptr};
    se::Value activationState;
    se::Value callerReader;
    se::Value callerWriter;
    se::Value reflectGet;
    se::Value reflectSet;
    se::Value reflectApply;
    se::Value reflectHas;
    se::Value testValue;
    se::Value captureValue;
    se::Value descriptor;
    se::Value hasOwn;
    se::Value reflectDefine;
    se::Value callFunction;
    se::Value boolean;
    se::Value box;
    se::Value isUndefined;
    se::Value sameValue;
    ComponentGetter node{"getNode"};
    ComponentGetter localEnabled{"isEnabled"};
    se::Value enabledLookupOwner;
    se::Value enabledReader;
    se::Value create;
    se::Value assign;
    se::Value setPrototypeOf;
    se::Value objectPrototype;
    se::Value bind;
    se::Value proxy;
    se::Value getterTarget;
    se::Value setterTarget;
    se::Value getterHandler;
    se::Value setterHandler;
    se::Value setters;
    se::Value localEnabledGetters;
    se::Value weakGet;
    se::Value weakSet;
};

FlagAccessors accessors;

bool getFunction(se::Object *owner, const char *name, se::Value &result) {
    return owner->getProperty(name, &result) && result.isObject() && result.toObject()->isFunction();
}

bool getFlagAccessor(se::State &s) {
    const auto &args = s.args();
    if (args.size() != 3) return false;
    auto *component = boundComponent(args[1]);
    return component && readOrWriteFlags(component, nullptr, s.rval());
}
SE_BIND_FUNC(getFlagAccessor)

bool setFlagAccessor(se::State &s) {
    const auto &args = s.args();
    if (args.size() != 3 || !args[2].isObject()) return false;
    auto *component = boundComponent(args[1]);
    uint32_t count = 0;
    se::Value value;
    return component && args[2].toObject()->getArrayLength(&count) && count > 0 &&
           args[2].toObject()->getArrayElement(0, &value) && readOrWriteFlags(component, &value, s.rval());
}
SE_BIND_FUNC(setFlagAccessor)

bool makeHandler(const se::Value &create, bool write, se::Value &result) {
    // Proxy traps must not be inherited from a user-modifiable Object.prototype.
    return create.toObject()->call({se::Value::Null}, nullptr, &result) && result.isObject() &&
           result.toObject()->defineFunction("apply", write ? _SE(setFlagAccessor) : _SE(getFlagAccessor));
}

bool bindTarget(const se::Value &function, se::Value &target) {
    return accessors.bind.toObject()->call({se::Value::Undefined}, function.toObject(), &target) && target.isObject();
}

bool makeAccessor(const se::Value &builtin, const se::Value &handler, se::Value &result) {
    // A fresh bound, nonconstructible target preserves function identity and
    // per-accessor properties. The trap receives the caller's actual receiver.
    se::Value target;
    if (!bindTarget(builtin, target) ||
        !target.toObject()->defineOwnProperty("name", se::Value(""), false, false, true)) return false;
    se::HandleObject fn(se::Object::createObjectWithConstructor(accessors.proxy.toObject(), {target, handler}));
    if (!fn) return false;
    result.setObject(fn, true);
    return true;
}

bool createFlagDescriptor(se::Value &result, bool instanceProperty = false) {
    se::Value getter, setter;
    se::HandleObject descriptor(se::Object::createPlainObject());
    if (!descriptor) return false;
    if (instanceProperty && (!descriptor->defineOwnProperty("configurable", se::Value(true)) ||
                             !descriptor->defineOwnProperty("enumerable", se::Value(true)))) return false;
    if (!makeAccessor(accessors.getterTarget, accessors.getterHandler, getter) ||
        !makeAccessor(accessors.setterTarget, accessors.setterHandler, setter) ||
        !markComponentPrefabSetter(setter, Prefab::CacheNativeField::COMPONENT_FLAGS) ||
        !descriptor->defineOwnProperty("get", getter) || !descriptor->defineOwnProperty("set", setter)) return false;
    result.setObject(descriptor);
    return true;
}

bool readProperty(const se::Value &owner, const char *name, se::Value &result) {
    return accessors.reflectGet.toObject()->call({owner, se::Value(name)}, nullptr, &result);
}

using se::Value;

bool readCall(const Value &method, const Value &slot, Value &invoker) {
    if (method.isObject() || method.isNull()) return readProperty(method, "call", invoker);
    if (method.isUndefined()) {
        Value absent;
        if (!accessors.reflectApply.toObject()->call({accessors.isUndefined, Value::Undefined, slot}, nullptr, &absent)) return false;
        if (absent.isBoolean() && absent.toBoolean()) return readProperty(method, "call", invoker);
    }
    Value boxed, reader;
    return accessors.reflectApply.toObject()->call({accessors.box, Value::Undefined, slot}, nullptr, &boxed) &&
           accessors.bind.toObject()->call({Value::Undefined, boxed, Value("call")}, accessors.reflectGet.toObject(), &reader) &&
           accessors.reflectApply.toObject()->call({reader, Value::Undefined, slot}, nullptr, &invoker);
}

bool captureCall(const Value &method, const Value &receiver, const Value &args, Value &slot,
                 bool (*raiseTypeError)(const char *)) {
    if (!method.isObject() || !method.toObject()->isFunction()) return raiseTypeError("Node runtime method is not callable");
    Value callback;
    return accessors.bind.toObject()->call({Value::Undefined, method, receiver, args}, accessors.reflectApply.toObject(), &callback) &&
           accessors.captureValue.toObject()->call({callback}, nullptr, &slot);
}

bool readComponentGetter(ComponentGetter &getter, const Value &native, const Value &receiver,
                         ComponentAccessorValue &result, bool (*raiseTypeError)(const char *)) {
    Value reader, method, methodSlot, invoker;
    if (!native.toObject()->isProxy()) {
        // Read an own object-valued data property directly. Other cases keep
        // the original method value in a VM slot.
        Value descriptor, data;
        if (!accessors.descriptor.toObject()->call({native, Value(getter.name)}, nullptr, &descriptor)) return false;
        if (descriptor.isObject() &&
            (!accessors.hasOwn.toObject()->call({Value("value")}, descriptor.toObject(), &data) ||
             (data.isBoolean() && data.toBoolean() && !descriptor.toObject()->getProperty("value", &method)))) return false;
    }
    if (!method.isObject()) {
        if (getter.lookupOwner.isObject() && native.toObject()->strictEquals(getter.lookupOwner.toObject())) {
            reader = getter.reader;
        } else {
            if (!accessors.bind.toObject()->call({Value::Undefined, native, Value(getter.name), native}, accessors.reflectGet.toObject(), &reader)) return false;
            if (!getter.lookupOwner.isObject() && !native.toObject()->isProxy() && boundComponent(receiver)) {
                getter.lookupOwner = native;
                getter.reader = reader;
            }
        }
        if (!accessors.captureValue.toObject()->call({reader}, nullptr, &methodSlot) ||
            !methodSlot.toObject()->getArrayElement(0, &method)) return false;
    }
    if (!readCall(method, methodSlot, invoker)) return false;
    const bool originalCall = invoker.isObject() && invoker.toObject()->strictEquals(accessors.callFunction.toObject());
    if (originalCall && method.isObject() && getter.generated.isObject() &&
        method.toObject()->strictEquals(getter.generated.toObject())) {
        return method.toObject()->call({}, receiver.toObject(), &result.value);
    }
    se::HandleObject args(se::Object::createArrayObject(originalCall ? 0 : 1));
    if (!args) return false;
    result.captured = true;
    if (originalCall) return captureCall(method, receiver, Value(args), result.value, raiseTypeError);
    if (!args->defineOwnProperty("0", receiver)) return false;
    if (method.isObject()) return captureCall(invoker, method, Value(args), result.value, raiseTypeError);
    if (!invoker.isObject() || !invoker.toObject()->isFunction()) return raiseTypeError("Node runtime method is not callable");
    Value bound;
    return accessors.reflectApply.toObject()->call({accessors.bind, invoker, methodSlot}, nullptr, &bound) &&
           captureCall(bound, Value::Undefined, Value(args), result.value, raiseTypeError);
}

bool slotTruthy(const Value &slot, bool &truthy) {
    Value result;
    if (!slot.toObject()->getArrayElement(0, &result)) return false;
    if (result.isObject() || result.isNull()) {
        truthy = result.isObject();
        return true;
    }
    if (!accessors.reflectApply.toObject()->call({accessors.boolean, Value::Undefined, slot}, nullptr, &result) ||
        !result.isBoolean()) return false;
    truthy = result.toBoolean();
    return true;
}

bool copySlotValue(const Value &slot, const Value &args, const char *index) {
    Value descriptor, defined;
    return accessors.descriptor.toObject()->call({slot, Value("0")}, nullptr, &descriptor) &&
           accessors.reflectDefine.toObject()->call({args, Value(index), descriptor}, nullptr, &defined) &&
           defined.isBoolean() && defined.toBoolean();
}

bool sameEnabledValue(const ComponentAccessorValue &current, const Value &slot, bool &same) {
    Value value = current.value;
    Value supplied;
    if (current.captured && !current.value.toObject()->getArrayElement(0, &value)) return false;
    if (!slot.toObject()->getArrayElement(0, &supplied)) return false;
    if (value.isNumber() && supplied.isNumber()) {
        // Strict equality treats signed zeros as equal and NaN as unequal.
        same = value.toDouble() == supplied.toDouble();
        return true;
    }
    if (!current.captured && value.isBoolean()) {
        same = supplied.isBoolean() && value.toBoolean() == supplied.toBoolean();
        return true;
    }
    se::HandleObject pair(se::Object::createArrayObject(2));
    Value identical;
    if (!pair || !(current.captured ? copySlotValue(current.value, Value(pair), "0") : pair->defineOwnProperty("0", value)) ||
        !copySlotValue(slot, Value(pair), "1") ||
        !accessors.reflectApply.toObject()->call({accessors.sameValue, Value::Undefined, Value(pair)}, nullptr, &identical) ||
        !identical.isBoolean()) return false;
    same = identical.toBoolean();
    return true;
}

bool nodeValueTruthy(const ComponentAccessorValue &node, bool &truthy) {
    if (node.captured) return slotTruthy(node.value, truthy);
    truthy = node.value.isObject();
    return true;
}

bool captureProperty(const Value &owner, const char *name, Value &slot) {
    Value reader;
    return accessors.bind.toObject()->call({Value::Undefined, owner, Value(name), owner}, accessors.reflectGet.toObject(), &reader) &&
           accessors.captureValue.toObject()->call({reader}, nullptr, &slot);
}

bool capturePropertyFromSlot(const Value &ownerSlot, const char *name, Value &slot) {
    Value owner;
    if (!ownerSlot.toObject()->getArrayElement(0, &owner)) return false;
    if (owner.isObject() || owner.isNull()) return captureProperty(owner, name, slot);
    if (owner.isUndefined()) {
        Value absent;
        if (!accessors.reflectApply.toObject()->call({accessors.isUndefined, Value::Undefined, ownerSlot}, nullptr, &absent)) return false;
        if (absent.isBoolean() && absent.toBoolean()) return captureProperty(owner, name, slot);
    }
    Value boxed, getter, reader;
    return accessors.reflectApply.toObject()->call({accessors.box, Value::Undefined, ownerSlot}, nullptr, &boxed) &&
           accessors.bind.toObject()->call({Value::Undefined, boxed, Value(name)}, accessors.reflectGet.toObject(), &getter) &&
           accessors.bind.toObject()->call({Value::Undefined, getter, Value::Undefined, ownerSlot}, accessors.reflectApply.toObject(), &reader) &&
           accessors.captureValue.toObject()->call({reader}, nullptr, &slot);
}

bool testProperty(const se::Value &owner, const char *name, bool &enabled) {
    se::Value getter, result;
    if (!accessors.bind.toObject()->call({se::Value::Undefined, owner, se::Value(name), owner}, accessors.reflectGet.toObject(), &getter) ||
        !accessors.testValue.toObject()->call({getter}, nullptr, &result) || !result.isBoolean()) return false;
    enabled = result.toBoolean();
    return true;
}

bool makeStateDescriptor(ComponentStateProperty kind, const se::Value &native, bool enumerable,
                         const ComponentStateOperations &operations, se::Value &result) {
    se::HandleObject descriptor(se::Object::createPlainObject());
    se::Value getter, setter;
    if (!descriptor || !operations.createAccessors(kind, native, getter, setter) ||
        !descriptor->defineOwnProperty("configurable", se::Value(true)) ||
        (enumerable && !descriptor->defineOwnProperty("enumerable", se::Value(true))) ||
        !descriptor->defineOwnProperty("get", getter) || !descriptor->defineOwnProperty("set", setter)) return false;
    if (kind == ComponentStateProperty::LOCAL_ENABLED &&
        !accessors.weakSet.toObject()->call({getter, native}, accessors.localEnabledGetters.toObject())) return false;
    result.setObject(descriptor, true);
    return true;
}
    #endif
} // namespace

    #if defined(CC_NATIVE_DIRECTOR)
bool initializeComponentFlagAccessors(se::Object *node) {
    auto *engine = se::ScriptEngine::getInstance();
    auto *global = engine->getGlobalObject();
    engine->addBeforeCleanupHook([] { accessors = {}; });
    se::Value function, prototype, object, reflect, getter, setter, weakMap, array, arrayPrototype, some, mapValue, same;
    if (!getFunction(global, "Function", function) || !function.toObject()->getProperty("prototype", &prototype) || !prototype.isObject() ||
        !getFunction(prototype.toObject(), "bind", accessors.bind) || !getFunction(global, "Proxy", accessors.proxy) ||
        !getFunction(prototype.toObject(), "call", accessors.callFunction) || !getFunction(global, "Boolean", accessors.boolean) ||
        !getFunction(global, "Object", object) || !object.toObject()->getProperty("prototype", &prototype) || !prototype.isObject() ||
        !getFunction(node, "_componentFlags", accessors.generated) || !global->getProperty("Reflect", &reflect) || !reflect.isObject() ||
        !getFunction(reflect.toObject(), "get", accessors.reflectGet) ||
        !getFunction(reflect.toObject(), "set", accessors.reflectSet) ||
        !getFunction(reflect.toObject(), "apply", accessors.reflectApply) ||
        !getFunction(reflect.toObject(), "has", accessors.reflectHas) ||
        !getFunction(reflect.toObject(), "defineProperty", accessors.reflectDefine) ||
        !getFunction(object.toObject(), "getOwnPropertyDescriptor", accessors.descriptor) ||
        !getFunction(prototype.toObject(), "hasOwnProperty", accessors.hasOwn) ||
        !getFunction(object.toObject(), "is", same) ||
        !getFunction(object.toObject(), "create", accessors.create) || !getFunction(object.toObject(), "assign", accessors.assign) ||
        !getFunction(object.toObject(), "setPrototypeOf", accessors.setPrototypeOf) ||
        !getFunction(prototype.toObject(), "valueOf", getter) || !bindTarget(getter, accessors.getterTarget) ||
        !getFunction(prototype.toObject(), "isPrototypeOf", setter) || !bindTarget(setter, accessors.setterTarget) ||
        !makeHandler(accessors.create, false, accessors.getterHandler) || !makeHandler(accessors.create, true, accessors.setterHandler) ||
        !getFunction(global, "WeakMap", weakMap) || !getFunction(global, "Array", array) ||
        !array.toObject()->getProperty("prototype", &arrayPrototype) || !arrayPrototype.isObject() ||
        !getFunction(arrayPrototype.toObject(), "some", some) || !getFunction(arrayPrototype.toObject(), "map", mapValue)) return false;
    // Run ToBoolean inside the VM when an observed metadata getter returns a raw value.
    se::HandleObject seed(se::Object::createPlainObject());
    if (!seed || !seed->defineOwnProperty("length", se::Value(1)) || !seed->defineOwnProperty("0", se::Value::Undefined) ||
        !accessors.bind.toObject()->call({se::Value(seed)}, some.toObject(), &accessors.testValue) ||
        !accessors.bind.toObject()->call({se::Value(seed)}, mapValue.toObject(), &accessors.captureValue) ||
        !accessors.bind.toObject()->call({se::Value::Undefined, se::Value::Undefined}, same.toObject(), &accessors.isUndefined)) return false;
    accessors.objectPrototype = prototype;
    accessors.box = object;
    accessors.sameValue = same;
    se::HandleObject map(se::Object::createObjectWithConstructor(weakMap.toObject()));
    se::HandleObject localEnabled(se::Object::createObjectWithConstructor(weakMap.toObject()));
    if (!map || !localEnabled || !getFunction(map, "set", accessors.weakSet) || !getFunction(map, "get", accessors.weakGet)) return false;
    accessors.setters.setObject(map, true);
    accessors.localEnabledGetters.setObject(localEnabled, true);
    return true;
}

bool rememberComponentGetters(se::Object *prototype) {
    return getFunction(prototype, accessors.node.name, accessors.node.generated) &&
           getFunction(prototype, accessors.localEnabled.name, accessors.localEnabled.generated);
}

bool rememberComponentActivation(se::Object *node, bool (*callback)(se::State &)) {
    accessors.activate = callback;
    return getFunction(node, "_componentActivation", accessors.generatedActivation);
}

ComponentFlagInstallResult installComponentFlagProperty(const se::Value &receiver) {
    using Result = ComponentFlagInstallResult;
    se::Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    se::Value object, define, ns, node, factory, descriptor;
    if (!readProperty(global, "Object", object) || !readProperty(object, "defineProperty", define) ||
        !readProperty(global, "jsb", ns) || !readProperty(ns, "Node", node) || !readProperty(node, "_componentFlags", factory)) return Result::SCRIPT_ERROR;
    if (!factory.isObject() || !factory.toObject()->isFunction()) return Result::NOT_CALLABLE;
    if (factory.toObject()->strictEquals(accessors.generated.toObject()) && boundComponent(receiver)) {
        if (!createFlagDescriptor(descriptor, true)) return Result::SCRIPT_ERROR;
    } else {
        // Copy enumerable own properties, including symbols, without running
        // setters inherited by the destination. The object passed to the live
        // Object.defineProperty has the normal descriptor prototype.
        se::Value source;
        if (!factory.toObject()->call({receiver, se::Value("accessors")}, node.toObject(), &source) ||
            !accessors.create.toObject()->call({se::Value::Null}, nullptr, &descriptor) || !descriptor.isObject() ||
            !descriptor.toObject()->defineOwnProperty("configurable", se::Value(true)) ||
            !descriptor.toObject()->defineOwnProperty("enumerable", se::Value(true)) ||
            !accessors.assign.toObject()->call({descriptor, source}, nullptr) ||
            !accessors.setPrototypeOf.toObject()->call({descriptor, accessors.objectPrototype}, nullptr)) return Result::SCRIPT_ERROR;
    }
    if (!define.isObject() || !define.toObject()->isFunction()) return Result::NOT_CALLABLE;
    return define.toObject()->call({receiver, se::Value("_objFlags"), descriptor}, object.toObject()) ? Result::INSTALLED : Result::SCRIPT_ERROR;
}

bool installComponentStateProperties(const se::Value &state, const se::Value &receiver,
                                     const ComponentStateOperations &operations) {
    using Property = ComponentStateProperty;
    const se::Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    const auto call = [&](const se::Value &owner, const se::Value &method, const se::ValueArray &args) {
        if (!method.isObject() || !method.toObject()->isFunction()) return operations.raiseTypeError("Node runtime method is not callable");
        return method.toObject()->call(args, owner.toObject());
    };
    se::Value initial, native, object, define, property;
    if (!readProperty(receiver, "_enabled", initial) || !readProperty(state, "nativeNamespace", native) ||
        !readProperty(native, "Component", native) || !readProperty(native, "prototype", native)) return false;
    se::HandleObject descriptors(se::Object::createPlainObject());
    if (!descriptors || !makeStateDescriptor(Property::NODE, native, true, operations, property) ||
        !descriptors->defineOwnProperty("node", property) ||
        !makeStateDescriptor(Property::LOCAL_ENABLED, native, true, operations, property) ||
        !descriptors->defineOwnProperty("_enabled", property) ||
        !readProperty(global, "Object", object) || !readProperty(object, "defineProperties", define) ||
        !call(object, define, {receiver, se::Value(descriptors)})) return false;
    bool activation = false;
    if (!testProperty(state, "nativeActivation", activation)) return false;
    if (activation) {
        bool nativeFlags = false;
        if (!testProperty(state, "nativeFlagAccessors", nativeFlags)) return false;
        if (nativeFlags) {
            const auto installed = installComponentFlagProperty(receiver);
            if (installed == ComponentFlagInstallResult::NOT_CALLABLE) return operations.raiseTypeError("Node runtime method is not callable");
            if (installed != ComponentFlagInstallResult::INSTALLED) return false;
        } else if (!readProperty(global, "Object", object) || !readProperty(object, "defineProperty", define) ||
                   !makeStateDescriptor(Property::OBJECT_FLAGS, se::Value::Undefined, true, operations, property) ||
                   !call(object, define, {receiver, se::Value("_objFlags"), property})) {
            return false;
        }
        if (!readProperty(global, "Object", object) || !readProperty(object, "defineProperty", define) ||
            !makeStateDescriptor(Property::ENABLED, se::Value::Undefined, false, operations, property) ||
            !call(object, define, {receiver, se::Value("enabled"), property})) return false;
    }
    if (!initial.isBoolean() || initial.toBoolean()) return true;
    se::Value written;
    if (!accessors.reflectSet.toObject()->call({receiver, se::Value("_enabled"), se::Value(false)}, nullptr, &written)) return false;
    return (written.isBoolean() && written.toBoolean()) || operations.raiseTypeError("Readonly Node runtime field");
}

bool setLocalComponentEnabled(const se::Value &native, const se::Value &receiver, const se::Value &arguments,
                              bool (*raiseTypeError)(const char *message)) {
    using se::Value;
    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    Value methodSlot, method, invoker, boolean, reader;
    if (accessors.enabledLookupOwner.isObject() &&
        native.toObject()->strictEquals(accessors.enabledLookupOwner.toObject())) {
        reader = accessors.enabledReader;
    } else {
        if (!accessors.bind.toObject()->call({Value::Undefined, native, Value("setEnabled"), native}, accessors.reflectGet.toObject(), &reader)) return false;
        if (!accessors.enabledLookupOwner.isObject() && !native.toObject()->isProxy() && boundComponent(receiver)) {
            // Cache only the lookup function. Read the selected method on every write.
            accessors.enabledLookupOwner = native;
            accessors.enabledReader = reader;
        }
    }
    if (!accessors.captureValue.toObject()->call({reader}, nullptr, &methodSlot) || !methodSlot.toObject()->getArrayElement(0, &method)) return false;
    if (!readCall(method, methodSlot, invoker)) return false;
    if (!readProperty(global, "Boolean", boolean)) return false;
    if (!boolean.isObject() || !boolean.toObject()->isFunction()) return raiseTypeError("Node runtime method is not callable");

    const bool originalCall = invoker.isObject() && invoker.toObject()->strictEquals(accessors.callFunction.toObject());
    const auto &selected = originalCall ? method : invoker;
    const auto &target = originalCall ? receiver : method;
    // Resolve the two methods before coercing the input. An overridden Boolean
    // may return an arbitrary script value which must reach the selected call.
    Value values;
    if (boolean.toObject()->strictEquals(accessors.boolean.toObject()) && originalCall) {
        Value enabled;
        if (!accessors.reflectApply.toObject()->call({boolean, Value::Undefined, arguments}, nullptr, &enabled)) return false;
        if (!selected.isObject() || !selected.toObject()->isFunction()) return raiseTypeError("Node runtime method is not callable");
        return selected.toObject()->call({enabled}, target.toObject());
    }
    Value callback;
    if (!accessors.bind.toObject()->call({Value::Undefined, boolean, Value::Undefined, arguments}, accessors.reflectApply.toObject(), &callback) ||
        !accessors.captureValue.toObject()->call({callback}, nullptr, &values)) return false;
    if (!selected.isObject() || !selected.toObject()->isFunction()) return raiseTypeError("Node runtime method is not callable");
    if (originalCall) return accessors.reflectApply.toObject()->call({selected, target, values}, nullptr);

    se::HandleObject callArgs(se::Object::createArrayObject(2));
    if (!callArgs || !callArgs->defineOwnProperty("0", receiver) ||
        !copySlotValue(values, Value(callArgs), "1")) return false;
    if (method.isObject()) return accessors.reflectApply.toObject()->call({selected, target, Value(callArgs)}, nullptr);
    // Use the original primitive as this when its prototype supplies a custom .call.
    Value bound;
    return accessors.reflectApply.toObject()->call({accessors.bind, selected, methodSlot}, nullptr, &bound) &&
           accessors.reflectApply.toObject()->call({bound, Value::Undefined, Value(callArgs)}, nullptr);
}

bool getLocalComponentEnabled(const Value &native, const Value &receiver,
                              ComponentAccessorValue &result, bool (*raiseTypeError)(const char *message)) {
    return readComponentGetter(accessors.localEnabled, native, receiver, result, raiseTypeError);
}

bool getComponentEnabled(const Value &receiver, bool inHierarchy, ComponentAccessorValue &result, bool (*raiseTypeError)(const char *)) {
    Value native;
    if (!receiver.toObject()->isProxy()) {
        // Only a still-installed engine getter can reuse its original native
        // prototype. An override or inherited accessor takes the live read.
        Value descriptor, own, getter;
        if (!accessors.descriptor.toObject()->call({receiver, Value("_enabled")}, nullptr, &descriptor)) return false;
        if (descriptor.isObject() &&
            (!accessors.hasOwn.toObject()->call({Value("get")}, descriptor.toObject(), &own) ||
             (own.isBoolean() && own.toBoolean() && !descriptor.toObject()->getProperty("get", &getter)))) return false;
        if (getter.isObject() && !accessors.weakGet.toObject()->call({getter}, accessors.localEnabledGetters.toObject(), &native)) return false;
    }
    if (native.isObject()) {
        if (!getLocalComponentEnabled(native, receiver, result, raiseTypeError)) return false;
    } else {
        result.captured = true;
        if (!captureProperty(receiver, "_enabled", result.value)) return false;
    }
    if (!inHierarchy) return true;
    bool truthy = result.value.isBoolean() && result.value.toBoolean();
    if (result.captured && !slotTruthy(result.value, truthy)) return false;
    if (!truthy) return true;
    result.captured = true;
    if (!captureProperty(receiver, "node", result.value) || !slotTruthy(result.value, truthy)) return false;
    if (!truthy) return true;
    // The short-circuit expression reads node again before accessing the owner.
    Value owner;
    return captureProperty(receiver, "node", owner) && capturePropertyFromSlot(owner, "activeInHierarchy", result.value);
}

bool prepareComponentEnabledWrite(const Value &receiver, const Value &arguments, Value &activationArguments,
                                  bool (*raiseTypeError)(const char *)) {
    ComponentAccessorValue current;
    bool same = false;
    if (!getComponentEnabled(receiver, false, current, raiseTypeError) || !sameEnabledValue(current, arguments, same)) return false;
    if (same) return true;
    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    Value boolean, normalized;
    if (!readProperty(global, "Boolean", boolean)) return false;
    se::HandleObject args(se::Object::createArrayObject(3));
    if (!args || !args->defineOwnProperty("0", receiver)) return false;
    if (boolean.isObject() && boolean.toObject()->strictEquals(accessors.boolean.toObject())) {
        if (!accessors.reflectApply.toObject()->call({boolean, Value::Undefined, arguments}, nullptr, &normalized) ||
            !args->defineOwnProperty("1", normalized)) return false;
    } else if (!captureCall(boolean, Value::Undefined, arguments, normalized, raiseTypeError) ||
               !copySlotValue(normalized, Value(args), "1")) {
        return false;
    }
    if (!args->defineOwnProperty("2", Value(true))) return false;
    activationArguments.setObject(args, true);
    return true;
}

bool beginComponentActivation(const Value &componentState, ComponentActivationScope &scope,
                              bool (*raiseTypeError)(const char *)) {
    Value state, reader;
    if (!readProperty(componentState, "activationState", state)) return false;
    if (state.isObject() && accessors.activationState.isObject() && state.toObject()->strictEquals(accessors.activationState.toObject())) {
        reader = accessors.callerReader;
        scope.callerWriter = accessors.callerWriter;
    } else {
        if (!accessors.bind.toObject()->call({Value::Undefined, state, Value("caller"), state}, accessors.reflectGet.toObject(), &reader) ||
            !accessors.bind.toObject()->call({Value::Undefined, state, Value("caller")}, accessors.reflectSet.toObject(), &scope.callerWriter)) return false;
        if (state.isObject() && !state.toObject()->isProxy() && !accessors.activationState.isObject()) {
            // Bind the state object only. Both functions still use its live caller descriptor.
            accessors.activationState = state;
            accessors.callerReader = reader;
            accessors.callerWriter = scope.callerWriter;
        }
    }
    if (!accessors.captureValue.toObject()->call({reader}, nullptr, &scope.previous)) return false;
    se::HandleObject envelope(se::Object::createPlainObject());
    if (!envelope) return false;
    scope.envelope.setObject(envelope, true);
    Value written;
    if (!scope.callerWriter.toObject()->call({scope.envelope}, nullptr, &written)) return false;
    return (written.isBoolean() && written.toBoolean()) || raiseTypeError("Readonly Node runtime field");
}

bool dispatchComponentActivation(const Value &arguments, ComponentAccessorValue &returned, bool (*raiseTypeError)(const char *)) {
    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    Value binding, node, method;
    if (!readProperty(global, "jsb", binding) || !readProperty(binding, "Node", node) ||
        !readProperty(node, "_componentActivation", method)) return false;
    const bool native = method.isObject() && accessors.generatedActivation.isObject() &&
                        method.toObject()->strictEquals(accessors.generatedActivation.toObject());
    if (native) {
        se::ValueArray values(3);
        for (uint32_t i = 0; i < values.size(); ++i) {
            if (!arguments.toObject()->getArrayElement(i, &values[i])) return false;
        }
        se::State state(nullptr, values);
        accessors.activate(state);
        returned.value = state.rval();
        return true;
    }
    returned.captured = true;
    return captureCall(method, node, arguments, returned.value, raiseTypeError);
}

bool readComponentActivationResult(const ComponentActivationScope &scope, const ComponentAccessorValue &returned,
                                   Value &thrown, bool &success) {
    Value hasError;
    if (!accessors.reflectHas.toObject()->call({scope.envelope, Value("error")}, nullptr, &hasError) ||
        !hasError.isBoolean()) return false;
    if (hasError.toBoolean()) return captureProperty(scope.envelope, "error", thrown);
    if (!returned.captured) {
        success = returned.value.isBoolean() && returned.value.toBoolean();
        return true;
    }
    return slotTruthy(returned.value, success);
}

bool restoreComponentActivation(const ComponentActivationScope &scope, bool (*raiseTypeError)(const char *)) {
    Value written;
    if (!accessors.reflectApply.toObject()->call({scope.callerWriter, Value::Undefined, scope.previous}, nullptr, &written)) return false;
    return (written.isBoolean() && written.toBoolean()) || raiseTypeError("Readonly Node runtime field");
}

bool getComponentNode(const Value &state, const Value &native, const Value &receiver,
                      ComponentAccessorValue &result, bool (*raiseTypeError)(const char *message)) {
    bool found = false;
    if (!readComponentGetter(accessors.node, native, receiver, result, raiseTypeError) || !nodeValueTruthy(result, found)) return false;
    if (found) return true;
    Value restored, lookup;
    se::HandleObject args(se::Object::createArrayObject(1));
    if (!args || !args->defineOwnProperty("0", receiver) ||
        !readProperty(state, "restoredNodes", restored) || !readProperty(restored, "get", lookup) ||
        !captureCall(lookup, restored, Value(args), result.value, raiseTypeError) || !slotTruthy(result.value, found)) return false;
    result.captured = found;
    if (!found) result.value.setNull();
    return true;
}

bool setComponentNode(const Value &state, const Value &native, const Value &receiver,
                      const Value &arguments, bool (*raiseTypeError)(const char *message),
                      bool (*raiseError)(const char *message)) {
    ComponentAccessorValue owner;
    bool mounted = false;
    if (!readComponentGetter(accessors.node, native, receiver, owner, raiseTypeError) || !nodeValueTruthy(owner, mounted)) return false;
    if (mounted && !owner.captured) {
        Value argument;
        if (!arguments.toObject()->getArrayElement(0, &argument)) return false;
        if (!argument.isObject() || !owner.value.toObject()->strictEquals(argument.toObject())) return raiseError("Cannot reassign a mounted Component.node");
    } else if (mounted) {
        se::HandleObject pair(se::Object::createArrayObject(2));
        Value identical;
        // A truthy owner excludes signed zero and NaN, so SameValue has the
        // same result as strict equality for the two original script values.
        if (!pair || !copySlotValue(owner.value, Value(pair), "0") || !copySlotValue(arguments, Value(pair), "1") ||
            !accessors.reflectApply.toObject()->call({accessors.sameValue, Value::Undefined, Value(pair)}, nullptr, &identical)) return false;
        if (!identical.isBoolean() || !identical.toBoolean()) return raiseError("Cannot reassign a mounted Component.node");
    }
    Value restored, method;
    bool present = false;
    if (!readProperty(state, "restoredNodes", restored) || !slotTruthy(arguments, present) ||
        !readProperty(restored, present ? "set" : "delete", method)) return false;
    if (!method.isObject() || !method.toObject()->isFunction()) return raiseTypeError("Node runtime method is not callable");
    if (!present) return method.toObject()->call({receiver}, restored.toObject());
    se::HandleObject args(se::Object::createArrayObject(2));
    return args && args->defineOwnProperty("0", receiver) && copySlotValue(arguments, Value(args), "1") &&
           accessors.reflectApply.toObject()->call({method, restored, Value(args)}, nullptr);
}

bool markComponentPrefabSetter(const se::Value &setter, Prefab::CacheNativeField field) {
    return accessors.setters.isObject() && setter.isObject() && setter.toObject()->isFunction() &&
           accessors.weakSet.toObject()->call({setter, se::Value(static_cast<uint32_t>(field))}, accessors.setters.toObject());
}

bool isComponentPrefabSetter(const se::Value &setter, Prefab::CacheNativeField field) {
    se::Value stored;
    return accessors.setters.isObject() && setter.isObject() &&
           accessors.weakGet.toObject()->call({setter}, accessors.setters.toObject(), &stored) && stored.isNumber() &&
           stored.toUint32() == static_cast<uint32_t>(field);
}
    #endif

bool componentFlags(se::State &s) {
    const auto &args = s.args();
    if (args.empty() || args.size() > 2) return false;
    auto *component = boundComponent(args[0]);
    if (!component) return false;
    if (args.size() == 2 && args[1].isString() && args[1].toString() == "accessors") {
    #if defined(CC_NATIVE_DIRECTOR)
        return createFlagDescriptor(s.rval());
    #else
        s.rval().setUndefined();
        return true;
    #endif
    }
    return readOrWriteFlags(component, args.size() == 2 ? &args[1] : nullptr, s.rval());
}

} // namespace cc::bindings
#endif
