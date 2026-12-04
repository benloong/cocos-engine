/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeComponentFlags.h"
#include "bindings/manual/ScriptValueSlots.h"

#if defined(CC_NATIVE_COMPONENT_API)
    #include <array>
    #include <string>
    #include <string_view>
    #include "bindings/manual/NativeComponentMount.h"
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

struct StateGetterHandler {
    se::Value state;
    se::Value native;
    se::Value handler;
};

struct FieldCleanupMetadata {
    se::Value setup;
    se::Value legacy;
    se::Value classTest;
    se::Value attrs;
    se::Value inheritance;
    se::Value value;
    bool jit{true};
};

enum class StateGetter { NODE, LOCAL_ENABLED, ENABLED, OBJECT_FLAGS, HIERARCHY, LIFECYCLE, RAW_NODE, RAW_LOCAL_ENABLED };
enum class ComponentStateProperty { NODE, LOCAL_ENABLED, OBJECT_FLAGS, ENABLED, RAW_NODE, RAW_LOCAL_ENABLED };

struct FlagAccessors {
    se::Value generated;
    se::Value generatedActivation;
    bool (*activate)(se::State &){nullptr};
    se::Value activationDispatcher;
    se::Value activationCallerState;
    ComponentActivationHook invokeActivationWithCompatibility{nullptr};
    se::Value activationState;
    se::Value callerReader;
    se::Value callerWriter;
    se::Value reflectGet;
    se::Value frameLookup;
    se::Value reflectSet;
    se::Value reflectApply;
    se::Value reflectConstruct;
    se::Value reflectHas;
    se::Value ownKeys;
    se::Value getPrototypeOf;
    se::Value testValue;
    se::Value captureValue;
    se::Value descriptor;
    se::Value objectKeys;
    se::Value hasOwn;
    se::Value reflectDefine;
    se::Value defineProperty;
    se::Value callFunction;
    se::Value boolean;
    se::Value box;
    se::Value int32;
    se::Value float64;
    se::Value number;
    se::Value concat;
    se::Value regexp;
    se::Value toPrimitive;
    se::Value hasInstanceKey;
    se::Value ordinaryHasInstance;
    se::Value readClassName;
    se::Value emptyString;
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
    se::Value prepareGetter;
    se::Value prepareSetter;
    se::Value prepareLifecycleGetter;
    se::Value projectionHandler;
    se::Value raiseTypeError;
    std::array<StateGetterHandler, 4> stateGetterHandlers;
    std::array<StateGetterHandler, 4> stateSetterHandlers;
    se::Value hierarchyGetter;
    se::Value trueProjection;
    se::Value falseProjection;
    se::Value nullProjection;
    se::Value setters;
    se::Value localEnabledGetters;
    se::Value localEnabledSetters;
    se::Value nodeCoordinateSetters;
    se::Value typedArrayByteOffset;
    bool (*raiseNodeCoordinateTypeError)(const char *){nullptr};
    bool (*visitNodeVectorCoordinates)(const se::Value &, const se::Value &){nullptr};
    bool (*raiseNodeVectorTypeError)(const char *){nullptr};
    se::Value nodeFieldRules;
    se::Value weakMap;
    se::Value weakGet;
    se::Value weakSet;
    const ComponentStateOperations *stateOperations{nullptr};
    bool (*throwScriptValue)(const se::Value &){nullptr};
    FieldCleanupMetadata fields;
    se::Value nodeProcessorBase;
    se::Value scriptNodeLegacy;
    ScriptNodeShellOperations scriptNodeOperations{};
    se::Value sceneNodeClass;
    se::Value sceneArguments;
    se::Value functionApply;
    bool (*raiseSceneShellTypeError)(const char *){nullptr};
    bool (*raiseNodeProcessorTypeError)(const char *){nullptr};
    bool (*raiseFieldTypeError)(const char *){nullptr};
    bool (*raiseFlagTypeError)(const char *){nullptr};
    const se::Value *helperState{nullptr};
    const se::Value *helperClassOperations{nullptr};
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

bool captureStrictProperty(const Value &owner, const char *name, Value &result,
                           bool (*raiseTypeError)(const char *));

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
                         ComponentAccessorValue &result, bool (*raiseTypeError)(const char *),
                         const Value *nativeSlot = nullptr) {
    Value reader, method, methodSlot, invoker;
    if (nativeSlot) {
        Value callSlot;
        if (!captureStrictProperty(*nativeSlot, getter.name, methodSlot, raiseTypeError) ||
            !methodSlot.toObject()->getArrayElement(0, &method) ||
            !captureStrictProperty(methodSlot, "call", callSlot, raiseTypeError) ||
            !callSlot.toObject()->getArrayElement(0, &invoker)) return false;
    } else if (!native.toObject()->isProxy()) {
        // Read an own object-valued data property directly. Other cases keep
        // the original method value in a VM slot.
        Value descriptor, data;
        if (!accessors.descriptor.toObject()->call({native, Value(getter.name)}, nullptr, &descriptor)) return false;
        if (descriptor.isObject() &&
            (!accessors.hasOwn.toObject()->call({Value("value")}, descriptor.toObject(), &data) ||
             (data.isBoolean() && data.toBoolean() && !descriptor.toObject()->getProperty("value", &method)))) return false;
    }
    if (!nativeSlot && !method.isObject()) {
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
    if (!nativeSlot && !readCall(method, methodSlot, invoker)) return false;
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

bool copyArgument(const Value &source, const char *from, const Value &target, const char *to) {
    Value descriptor, defined;
    return accessors.descriptor.toObject()->call({source, Value(from)}, nullptr, &descriptor) &&
           accessors.reflectDefine.toObject()->call({target, Value(to), descriptor}, nullptr, &defined) &&
           defined.isBoolean() && defined.toBoolean();
}

bool raiseAccessorTypeError(const char *message) {
    return accessors.raiseTypeError.toObject()->call({Value(message)}, nullptr);
}

bool readAccessorReceiver(const Value &arguments, Value &receiver) {
    if (!arguments.toObject()->getArrayElement(1, &receiver)) return false;
    if (receiver.isObject()) return true;
    // Native callbacks historically use the global object for nullish this
    // values and box other primitives. Read the original value from the VM.
    bool useGlobal = receiver.isNull();
    se::HandleObject slot(se::Object::createArrayObject(1));
    if (!slot || !copyArgument(arguments, "1", Value(slot), "0")) return false;
    if (receiver.isUndefined()) {
        Value absent;
        if (!accessors.reflectApply.toObject()->call({accessors.isUndefined, Value::Undefined, Value(slot)}, nullptr, &absent) ||
            !absent.isBoolean()) return false;
        useGlobal = absent.toBoolean();
    }
    if (useGlobal) {
        receiver.setObject(se::ScriptEngine::getInstance()->getGlobalObject());
        return true;
    }
    return accessors.reflectApply.toObject()->call({accessors.box, Value::Undefined, Value(slot)}, nullptr, &receiver) && receiver.isObject();
}

bool readStrictHierarchy(const Value &arguments, ComponentAccessorValue &result) {
    Value receiver;
    if (!arguments.toObject()->getArrayElement(1, &receiver)) return false;
    if (receiver.isObject()) return getComponentEnabled(receiver, true, result, raiseAccessorTypeError);
    se::HandleObject owner(se::Object::createArrayObject(1));
    if (!owner || !copyArgument(arguments, "1", Value(owner), "0")) return false;
    Value nullish;
    if (receiver.isNull()) return raiseAccessorTypeError("Cannot convert undefined or null to object");
    if (receiver.isUndefined()) {
        if (!accessors.reflectApply.toObject()->call({accessors.isUndefined, Value::Undefined, Value(owner)}, nullptr, &nullish)) return false;
        if (nullish.toBoolean()) return raiseAccessorTypeError("Cannot convert undefined or null to object");
    }
    result.captured = true;
    bool truthy = false;
    if (!capturePropertyFromSlot(Value(owner), "_enabled", result.value) || !slotTruthy(result.value, truthy)) return false;
    if (!truthy) return true;
    if (!capturePropertyFromSlot(Value(owner), "node", result.value) || !slotTruthy(result.value, truthy)) return false;
    if (!truthy) return true;
    Value node;
    return capturePropertyFromSlot(Value(owner), "node", node) && capturePropertyFromSlot(node, "activeInHierarchy", result.value);
}

bool projectStateGetter(ComponentAccessorValue &value, Value &result) {
    if (!value.captured) {
        if (value.value.isBoolean() && accessors.trueProjection.isObject()) {
            result = value.value.toBoolean() ? accessors.trueProjection : accessors.falseProjection;
            return true;
        }
        if (value.value.isNull() && accessors.nullProjection.isObject()) {
            result = accessors.nullProjection;
            return true;
        }
        se::HandleObject slot(se::Object::createArrayObject(1));
        if (!slot || !slot->defineOwnProperty("0", value.value)) return false;
        value.value.setObject(slot, true);
    }
    return projectSlotValue(accessors.reflectGet, value.value, result);
}

bool captureStrictProperty(const Value &owner, const char *name, Value &result,
                           bool (*raiseTypeError)(const char *)) {
    Value receiver;
    if (!owner.toObject()->getArrayElement(0, &receiver)) return false;
    if (receiver.isObject()) return captureProperty(receiver, name, result);
    Value undefined(false);
    if (receiver.isUndefined() &&
        !accessors.reflectApply.toObject()->call({accessors.isUndefined, Value::Undefined, owner}, nullptr, &undefined)) return false;
    if (receiver.isNull() || undefined.toBoolean()) return raiseTypeError("Cannot convert undefined or null to object");
    return capturePropertyFromSlot(owner, name, result);
}

bool makeStrictCall(const Value &method, const Value &receiverSlot, const Value &arguments, Value &result) {
    se::HandleObject call(se::Object::createArrayObject(3));
    if (!call || !call->defineOwnProperty("0", method) ||
        !copySlotValue(receiverSlot, Value(call), "1") || !call->defineOwnProperty("2", arguments)) return false;
    result.setObject(call, true);
    return true;
}

bool writeStrictProperty(const Value &receiver, const char *name, const Value &value,
                         bool (*raiseTypeError)(const char *)) {
    se::HandleObject arguments(se::Object::createArrayObject(4));
    Value target, written;
    if (!arguments ||
        !accessors.reflectApply.toObject()->call({accessors.box, Value::Undefined, receiver}, nullptr, &target) ||
        !arguments->defineOwnProperty("0", target) || !arguments->defineOwnProperty("1", Value(name)) ||
        !copySlotValue(value, Value(arguments), "2") || !copySlotValue(receiver, Value(arguments), "3") ||
        !accessors.reflectApply.toObject()->call({accessors.reflectSet, Value::Undefined, Value(arguments)}, nullptr, &written)) return false;
    return (written.isBoolean() && written.toBoolean()) || raiseTypeError("Readonly Node runtime field");
}

bool captureInvocation(const Value &method, const Value &receiver, const Value &arguments, Value &result) {
    Value invocation, bound;
    return makeStrictCall(method, receiver, arguments, invocation) &&
           accessors.bind.toObject()->call({Value::Undefined, accessors.reflectApply, Value::Undefined, invocation},
                                          accessors.reflectApply.toObject(), &bound) &&
           accessors.captureValue.toObject()->call({bound}, nullptr, &result);
}

bool makeValueSlot(const Value &value, Value &slot) {
    se::HandleObject array(se::Object::createArrayObject(1));
    if (!array || !array->defineOwnProperty("0", value)) return false;
    slot.setObject(array, true);
    return true;
}

bool captureNamedInvocation(const Value &receiver, const char *name, const Value &arguments, Value &result,
                            bool (*raiseTypeError)(const char *)) {
    Value slot, method;
    if (!captureStrictProperty(receiver, name, slot, raiseTypeError) ||
        !slot.toObject()->getArrayElement(0, &method)) return false;
    if (!method.isObject() || !method.toObject()->isFunction()) return raiseTypeError("Node runtime method is not callable");
    return captureInvocation(method, receiver, arguments, result);
}

bool captureClassName(const Value &input, Value &result, bool (*raiseTypeError)(const char *)) {
    Value value, name;
    if (!input.toObject()->getArrayElement(0, &value)) return false;
    result = accessors.emptyString;
    if (!value.isObject() || !value.toObject()->isFunction()) {
        bool present = false;
        if (!slotTruthy(input, present)) return false;
        if (!present) return true;
        if (!captureStrictProperty(input, "constructor", name, raiseTypeError) || !slotTruthy(name, present)) return false;
        // Recursing through the VM preserves its maximum call depth check.
        return !present || (captureStrictProperty(input, "constructor", name, raiseTypeError) &&
                            accessors.readClassName.toObject()->call({name}, nullptr, &result));
    }

    se::HandleObject empty(se::Object::createArrayObject(0));
    Value prototype, arguments, own;
    bool present = false;
    if (!empty || !captureProperty(value, "prototype", prototype) || !slotTruthy(prototype, present)) return false;
    if (present) {
        if (!makeValueSlot(Value("__classname__"), arguments) ||
            !captureNamedInvocation(prototype, "hasOwnProperty", arguments, own, raiseTypeError) ||
            !slotTruthy(own, present)) return false;
        if (present) {
            if (!captureStrictProperty(prototype, "__classname__", name, raiseTypeError) || !slotTruthy(name, present)) return false;
            if (present) return captureStrictProperty(prototype, "__classname__", result, raiseTypeError);
        }
    }
    if (!captureProperty(value, "name", name) || !slotTruthy(name, present)) return false;
    if (present) {
        if (!captureProperty(value, "name", result)) return false;
    } else {
        if (!captureProperty(value, "toString", name) || !slotTruthy(name, present)) return false;
        if (present) {
            Value source, first, marker, patternSlot, match, length, count;
            if (!captureNamedInvocation(input, "toString", Value(empty), source, raiseTypeError) ||
                !makeValueSlot(Value(0), arguments) ||
                !captureNamedInvocation(source, "charAt", arguments, first, raiseTypeError) ||
                !first.toObject()->getArrayElement(0, &marker)) return false;
            const char *pattern = marker.isString() && marker.toString() == "[" ? R"(\[\w+\s*(\w+)\])" : R"(^function\s*(\w+))";
            se::HandleObject regexp(se::Object::createObjectWithConstructor(accessors.regexp.toObject(), {Value(pattern)}));
            if (!regexp || !makeValueSlot(Value(regexp), patternSlot) ||
                !captureNamedInvocation(patternSlot, "exec", source, match, raiseTypeError) || !slotTruthy(match, present)) return false;
            if (present &&
                (!captureStrictProperty(match, "length", length, raiseTypeError) ||
                 !length.toObject()->getArrayElement(0, &count) ||
                 (count.isNumber() && count.toDouble() == 2 && !captureStrictProperty(match, "1", result, raiseTypeError)))) return false;
        }
    }
    Value resolved;
    if (!result.toObject()->getArrayElement(0, &resolved)) return false;
    if (resolved.isString() && resolved.toString() == "Object") result = accessors.emptyString;
    return true;
}

bool captureClassNameCallback(se::State &s) {
    const auto &args = s.args();
    const auto raiseTypeError = accessors.stateOperations ? accessors.stateOperations->raiseTypeError : raiseAccessorTypeError;
    return args.size() == 1 && args[0].isObject() && captureClassName(args[0], s.rval(), raiseTypeError);
}
SE_BIND_FUNC(captureClassNameCallback)

bool capturePrimitiveValue(const Value &slot, const char *hint, Value &primitive,
                            bool (*raiseTypeError)(const char *)) {
    Value value;
    if (!slot.toObject()->getArrayElement(0, &value)) return false;
    if (!value.isObject()) {
        primitive = slot;
        return true;
    }
    se::HandleObject key(se::Object::createArrayObject(2));
    se::HandleObject empty(se::Object::createArrayObject(0));
    Value methodSlot, method, absent;
    if (!key || !empty || !key->defineOwnProperty("0", value) ||
        !copySlotValue(accessors.toPrimitive, Value(key), "1") ||
        !captureInvocation(accessors.reflectGet, accessors.emptyString, Value(key), methodSlot) ||
        !methodSlot.toObject()->getArrayElement(0, &method) ||
        !accessors.reflectApply.toObject()->call({accessors.isUndefined, Value::Undefined, methodSlot}, nullptr, &absent)) return false;
    if (!method.isNull() && !absent.toBoolean()) {
        Value arguments, returned;
        if (!method.isObject() || !method.toObject()->isFunction()) return raiseTypeError("Pointer method is not callable");
        return makeValueSlot(Value(hint), arguments) && captureInvocation(method, slot, arguments, primitive) &&
               primitive.toObject()->getArrayElement(0, &returned) &&
               (!returned.isObject() || raiseTypeError("Cannot convert object to primitive value"));
    }
    const bool stringHint = std::string_view(hint) == "string";
    const char *methods[] = {stringHint ? "toString" : "valueOf", stringHint ? "valueOf" : "toString"};
    for (const char *name : methods) {
        Value selected, returned;
        if (!captureStrictProperty(slot, name, methodSlot, raiseTypeError) ||
            !methodSlot.toObject()->getArrayElement(0, &selected)) return false;
        if (!selected.isObject() || !selected.toObject()->isFunction()) continue;
        if (!captureInvocation(selected, slot, Value(empty), primitive) ||
            !primitive.toObject()->getArrayElement(0, &returned)) return false;
        if (!returned.isObject()) return true;
    }
    return raiseTypeError("Cannot convert object to primitive value");
}

bool trimComponentName(const Value &offset, Value &name, bool (*raiseTypeError)(const char *)) {
    Value primitive, numeric;
    if (!capturePrimitiveValue(offset, "number", primitive, raiseTypeError) ||
        !accessors.reflectApply.toObject()->call({accessors.number, Value::Undefined, primitive}, nullptr, &numeric) ||
        !numeric.isNumber()) return false;
    if (!(numeric.toDouble() >= 0)) return true;

    // The comparison and addition each perform their own coercion.
    Value method, next, value, arguments;
    if (!captureStrictProperty(name, "slice", method, raiseTypeError) ||
        !capturePrimitiveValue(offset, "default", primitive, raiseTypeError) ||
        !primitive.toObject()->getArrayElement(0, &value)) return false;
    if (value.isString()) {
        if (!makeValueSlot(Value("1"), arguments) || !captureInvocation(accessors.concat, primitive, arguments, next)) return false;
    } else {
        if (value.isBigInt()) return raiseTypeError("Cannot mix BigInt and other types, use explicit conversions");
        if (!accessors.reflectApply.toObject()->call({accessors.number, Value::Undefined, primitive}, nullptr, &numeric) ||
            !numeric.isNumber() || !makeValueSlot(Value(numeric.toDouble() + 1), next)) return false;
    }
    if (!method.toObject()->getArrayElement(0, &value)) return false;
    if (!value.isObject() || !value.toObject()->isFunction()) return raiseTypeError("Node runtime method is not callable");
    return captureInvocation(value, name, next, name);
}

bool projectComponentName(const Value &receiver, Value &rval, bool (*raiseTypeError)(const char *)) {
    Value name;
    bool present = false;
    if (!captureStrictProperty(receiver, "_name", name, raiseTypeError) || !slotTruthy(name, present)) return false;
    if (present) {
        return captureStrictProperty(receiver, "_name", name, raiseTypeError) &&
               projectSlotValue(accessors.reflectGet, name, rval);
    }
    Value delimiter, offset, node;
    if (!captureClassName(receiver, name, raiseTypeError) || !makeValueSlot(Value("."), delimiter) ||
        !captureNamedInvocation(name, "lastIndexOf", delimiter, offset, raiseTypeError) ||
        !trimComponentName(offset, name, raiseTypeError) ||
        !captureStrictProperty(receiver, "node", node, raiseTypeError) || !slotTruthy(node, present)) return false;
    if (!present) return projectSlotValue(accessors.reflectGet, name, rval);

    se::HandleObject parts(se::Object::createArrayObject(4));
    Value nodeName;
    return parts && captureStrictProperty(receiver, "node", node, raiseTypeError) &&
           captureStrictProperty(node, "name", nodeName, raiseTypeError) &&
           copySlotValue(nodeName, Value(parts), "0") && parts->defineOwnProperty("1", Value("<")) &&
           copySlotValue(name, Value(parts), "2") && parts->defineOwnProperty("3", Value(">")) &&
           makeStrictCall(accessors.concat, accessors.emptyString, Value(parts), rval);
}

bool makeRestoredStateCall(const Value &state, const char *name, const Value &arguments, Value &invocation,
                           bool (*raiseTypeError)(const char *)) {
    Value map, slot, method;
    if (!captureProperty(state, "restoredNodes", map) ||
        !captureStrictProperty(map, name, slot, raiseTypeError) ||
        !slot.toObject()->getArrayElement(0, &method)) return false;
    if (!method.isObject() || !method.toObject()->isFunction()) return raiseTypeError("Node runtime method is not callable");
    return makeStrictCall(method, map, arguments, invocation);
}

bool prepareLegacyFlagCall(const Value &receiver, const Value *value, Value &result) {
    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    Value ns, node, slot, method;
    if (!captureProperty(global, "jsb", ns) ||
        !captureStrictProperty(ns, "Node", node, accessors.raiseFlagTypeError) ||
        !captureStrictProperty(node, "_componentFlags", slot, accessors.raiseFlagTypeError) ||
        !slot.toObject()->getArrayElement(0, &method)) return false;
    if (!method.isObject() || !method.toObject()->isFunction()) return accessors.raiseFlagTypeError("Node runtime method is not callable");
    se::HandleObject arguments(se::Object::createArrayObject(value ? 2 : 1));
    return arguments && arguments->defineOwnProperty("0", receiver) &&
           (!value || copySlotValue(*value, Value(arguments), "1")) &&
           makeStrictCall(method, node, Value(arguments), result);
}

bool projectLifecycleGetter(const Value &invocation, const Value &cache, const Value &field, Value &result) {
    Value receiver;
    if (!invocation.toObject()->getArrayElement(1, &receiver)) return false;
    const bool objectReceiver = receiver.isObject();
    if (objectReceiver) {
        if (!accessors.weakGet.toObject()->call({receiver}, cache.toObject(), &result)) return false;
        if (result.isObject()) return true;
    }
    se::HandleObject arguments(se::Object::createArrayObject(objectReceiver ? 2 : 3));
    se::HandleObject call(se::Object::createArrayObject(3));
    if (!arguments || !call) return false;
    Value function = accessors.reflectGet;
    if (!objectReceiver) {
        se::HandleObject slot(se::Object::createArrayObject(1));
        Value isUndefined(false);
        if (!slot || !copyArgument(invocation, "1", Value(slot), "0") ||
            (receiver.isUndefined() &&
             !accessors.reflectApply.toObject()->call({accessors.isUndefined, Value::Undefined, Value(slot)}, nullptr, &isUndefined))) return false;
        if (receiver.isNull() || isUndefined.toBoolean()) {
            function = accessors.raiseTypeError;
            if (!arguments->setProperty("length", Value(1)) ||
                !arguments->defineOwnProperty("0", Value("Cannot convert undefined or null to object"))) return false;
        } else if (!accessors.reflectApply.toObject()->call({accessors.box, Value::Undefined, Value(slot)}, nullptr, &receiver) ||
                   !copyArgument(invocation, "1", Value(arguments), "2")) return false;
    }
    if (receiver.isObject() &&
        (!arguments->defineOwnProperty("0", receiver) || !arguments->defineOwnProperty("1", field))) return false;
    // Leave the property read in the VM, including its return value or exception.
    if (!call->defineOwnProperty("0", function) || !call->defineOwnProperty("1", Value::Undefined) ||
        !call->defineOwnProperty("2", Value(arguments))) return false;
    result.setObject(call, true);
    // The record contains the receiver and field, but never a property's value.
    // WeakMap does not keep a receiver alive through its value.
    return !objectReceiver || accessors.weakSet.toObject()->call({receiver, result}, cache.toObject());
}

bool prepareLifecycleGetter(se::State &s) {
    const auto &args = s.args();
    return args.size() == 5 && args[0].isObject() && args[4].isObject() &&
           projectLifecycleGetter(args[4], args[0], args[1], s.rval());
}
SE_BIND_FUNC(prepareLifecycleGetter)

bool prepareStateGetter(se::State &s) {
    const auto &args = s.args();
    if (args.size() != 4 || !args[0].isObject() || !args[3].isObject()) return false;
    auto *packet = args[0].toObject();
    Value receiver, kind, native, state;
    if (!packet->getProperty("kind", &kind)) return false;
    const auto property = static_cast<StateGetter>(kind.toUint32());
    if (property != StateGetter::HIERARCHY && !readAccessorReceiver(args[3], receiver)) return false;
    const auto raiseTypeError = accessors.stateOperations ? accessors.stateOperations->raiseTypeError : raiseAccessorTypeError;
    ComponentAccessorValue value;
    switch (property) {
        case StateGetter::NODE:
        case StateGetter::RAW_NODE:
            if (!packet->getProperty("native", &native) || !packet->getProperty("state", &state) ||
                !getComponentNode(state, native, receiver, value, raiseTypeError,
                                  property == StateGetter::RAW_NODE ? &native : nullptr)) return false;
            break;
        case StateGetter::LOCAL_ENABLED:
        case StateGetter::RAW_LOCAL_ENABLED:
            if (!packet->getProperty("native", &native) ||
                !getLocalComponentEnabled(native, receiver, value, raiseTypeError,
                                          property == StateGetter::RAW_LOCAL_ENABLED ? &native : nullptr)) return false;
            break;
        case StateGetter::ENABLED:
            if (!getComponentEnabled(receiver, false, value, raiseTypeError)) return false;
            break;
        case StateGetter::OBJECT_FLAGS:
            return prepareLegacyFlagCall(receiver, nullptr, s.rval());
        case StateGetter::HIERARCHY:
            if (!readStrictHierarchy(args[3], value)) return false;
            break;
        case StateGetter::LIFECYCLE:
            return false;
    }
    // Return an invocation record. Reflect.get then projects the raw result
    // inside the VM, including symbols and BigInts wider than se::Value.
    return projectStateGetter(value, s.rval());
}
SE_BIND_FUNC(prepareStateGetter)

bool firstSetterArgument(const Value &arguments, Value &first) {
    uint32_t count = 0;
    if (!arguments.toObject()->getArrayLength(&count)) return false;
    if (count == 1) {
        first = arguments;
        return true;
    }
    se::HandleObject single(se::Object::createArrayObject(1));
    if (!single || !(count == 0 ? single->defineOwnProperty("0", Value::Undefined)
                                : copySlotValue(arguments, Value(single), "0"))) return false;
    first.setObject(single, true);
    return true;
}

bool prepareComponentForwarding(se::State &s) {
    const auto &args = s.args();
    if (args.size() != 4 || !args[0].isString() || !args[3].isObject()) return false;
    const auto name = args[0].toString();
    if (name == "__scriptAsset") {
        s.rval() = accessors.nullProjection;
        return true;
    }
    const auto raiseTypeError = accessors.stateOperations ? accessors.stateOperations->raiseTypeError : raiseAccessorTypeError;
    se::HandleObject receiver(se::Object::createArrayObject(1));
    Value target, slot, method, parameters;
    if (!receiver || !copyArgument(args[3], "1", Value(receiver), "0")) return false;
    if (name == "name") return projectComponentName(Value(receiver), s.rval(), raiseTypeError);
    if (name == "enabled") {
        return captureStrictProperty(Value(receiver), "_enabled", slot, raiseTypeError) &&
               projectSlotValue(accessors.reflectGet, slot, s.rval());
    }
    if (name == "_isOnLoadCalled") {
        Value converted, flags;
        if (!captureStrictProperty(Value(receiver), "_objFlags", slot, raiseTypeError) ||
            !accessors.reflectApply.toObject()->call({accessors.int32, Value::Undefined, slot}, nullptr, &converted) ||
            !readProperty(converted, "0", flags) || !flags.isNumber()) return false;
        ComponentAccessorValue loaded{Value(flags.toInt32() & static_cast<int32_t>(CCObject::Flags::IS_ON_LOAD_CALLED))};
        return projectStateGetter(loaded, s.rval());
    }
    if (name == "_getRenderScene") {
        bool overridden = false;
        if (!captureStrictProperty(Value(receiver), "_sceneGetter", slot, raiseTypeError) ||
            !slotTruthy(slot, overridden)) return false;
        if (!overridden) {
            return captureStrictProperty(Value(receiver), "node", target, raiseTypeError) &&
                   captureStrictProperty(target, "scene", slot, raiseTypeError) &&
                   captureStrictProperty(slot, "renderScene", target, raiseTypeError) &&
                   projectSlotValue(accessors.reflectGet, target, s.rval());
        }
        target.setObject(receiver, true);
        se::HandleObject empty(se::Object::createArrayObject(0));
        if (!empty) return false;
        parameters.setObject(empty, true);
    } else {
        Value supplied;
        if (!captureStrictProperty(Value(receiver), "node", target, raiseTypeError) ||
            !args[3].toObject()->getArrayElement(2, &supplied) || !supplied.isObject() ||
            !firstSetterArgument(supplied, parameters)) return false;
    }
    if (!captureStrictProperty(target, name == "_getRenderScene" ? "_sceneGetter" : name.c_str(), slot, raiseTypeError) ||
        !slot.toObject()->getArrayElement(0, &method)) return false;
    if (!method.isObject() || !method.toObject()->isFunction()) return raiseTypeError("Node runtime method is not callable");
    return makeStrictCall(method, target, parameters, s.rval());
}
SE_BIND_FUNC(prepareComponentForwarding)

bool writeDefaultComponentEnabled(se::State &s) {
    const auto &args = s.args();
    if (args.size() != 4 || !args[0].isObject() || !args[3].isObject() || !accessors.stateOperations) return false;
    const auto raiseTypeError = accessors.stateOperations->raiseTypeError;
    se::HandleObject receiver(se::Object::createArrayObject(1));
    Value supplied, enabled, current, node, active;
    bool same = false;
    bool inHierarchy = false;
    if (!receiver || !copyArgument(args[3], "1", Value(receiver), "0") ||
        !args[3].toObject()->getArrayElement(2, &supplied) || !supplied.isObject() ||
        !firstSetterArgument(supplied, enabled) ||
        !captureStrictProperty(Value(receiver), "_enabled", current, raiseTypeError) ||
        !sameEnabledValue({current, true}, enabled, same)) return false;
    if (same) return true;
    if (!writeStrictProperty(Value(receiver), "_enabled", enabled, raiseTypeError) ||
        !captureStrictProperty(Value(receiver), "node", node, raiseTypeError) ||
        !captureStrictProperty(node, "activeInHierarchy", active, raiseTypeError) ||
        !slotTruthy(active, inHierarchy)) return false;
    if (!inHierarchy) return true;

    Value legacy, director, scheduler, slot, method, invocation;
    bool enabling = false;
    if (!captureProperty(args[0], "legacy", legacy) ||
        !captureStrictProperty(legacy, "director", director, raiseTypeError) ||
        !captureStrictProperty(director, "_compScheduler", scheduler, raiseTypeError) ||
        !slotTruthy(enabled, enabling) ||
        !captureStrictProperty(scheduler, enabling ? "enableComp" : "disableComp", slot, raiseTypeError) ||
        !slot.toObject()->getArrayElement(0, &method)) return false;
    if (!method.isObject() || !method.toObject()->isFunction()) return raiseTypeError("Node runtime method is not callable");
    return makeStrictCall(method, scheduler, Value(receiver), invocation) &&
           accessors.reflectApply.toObject()->call({accessors.reflectApply, Value::Undefined, invocation}, nullptr);
}
SE_BIND_FUNC(writeDefaultComponentEnabled)

bool writeComponentName(se::State &s) {
    const auto &args = s.args();
    if (args.size() != 3 || !args[2].isObject() || !accessors.stateOperations) return false;
    const auto raiseTypeError = accessors.stateOperations->raiseTypeError;
    se::HandleObject receiver(se::Object::createArrayObject(1));
    Value supplied, first, previous, absent;
    if (!receiver || !copyArgument(args[2], "1", Value(receiver), "0") ||
        !args[2].toObject()->getArrayElement(2, &supplied) || !supplied.isObject() ||
        !firstSetterArgument(supplied, first) ||
        !receiver->getArrayElement(0, &previous)) return false;
    if (previous.isNull()) return raiseTypeError("Cannot convert undefined or null to object");
    if (previous.isUndefined()) {
        if (!accessors.reflectApply.toObject()->call({accessors.isUndefined, Value::Undefined, Value(receiver)}, nullptr, &absent)) return false;
        if (absent.toBoolean()) return raiseTypeError("Cannot convert undefined or null to object");
    }
    return writeStrictProperty(Value(receiver), "_name", first, raiseTypeError);
}
SE_BIND_FUNC(writeComponentName)

bool prepareStateSetter(se::State &s) {
    using Property = ComponentStateProperty;
    const auto &args = s.args();
    if (args.size() != 4 || !args[0].isObject() || !args[3].isObject()) return false;
    auto *packet = args[0].toObject();
    Value receiver, kind, native, state, arguments, first;
    if (!packet->getProperty("kind", &kind) || !readAccessorReceiver(args[3], receiver) ||
        !args[3].toObject()->getArrayElement(2, &arguments) || !firstSetterArgument(arguments, first)) return false;
    const auto property = static_cast<Property>(kind.toUint32());
    if (property == Property::OBJECT_FLAGS) {
        Value invocation;
        return prepareLegacyFlagCall(receiver, &first, invocation) &&
               accessors.reflectApply.toObject()->call({accessors.reflectApply, Value::Undefined, invocation}, nullptr);
    }
    if (!accessors.stateOperations) return false;
    const auto &operations = *accessors.stateOperations;
    switch (property) {
        case Property::NODE:
        case Property::RAW_NODE:
            return packet->getProperty("native", &native) && packet->getProperty("state", &state) &&
                   setComponentNode(state, native, receiver, first, operations.raiseTypeError, operations.raiseError,
                                    property == Property::RAW_NODE ? &native : nullptr);
        case Property::LOCAL_ENABLED:
        case Property::RAW_LOCAL_ENABLED:
            return packet->getProperty("native", &native) &&
                   setLocalComponentEnabled(native, receiver, first, operations.raiseTypeError,
                                            property == Property::RAW_LOCAL_ENABLED ? &native : nullptr);
        case Property::ENABLED: {
            Value activation;
            return prepareComponentEnabledWrite(receiver, first, activation, operations.raiseTypeError) &&
                   (!activation.isObject() || operations.activate(activation));
        }
        case Property::OBJECT_FLAGS:
            return false;
    }
    return false;
}
SE_BIND_FUNC(prepareStateSetter)

bool initializeGetterProjection(const Value &arrayPrototype) {
    Value reduce;
    if (!getFunction(arrayPrototype.toObject(), "reduce", reduce) ||
        !createCallProjection(accessors.bind, accessors.reflectApply, accessors.reflectGet, accessors.callFunction,
                              accessors.create, accessors.proxy, reduce, accessors.projectionHandler)) return false;
    se::HandleObject functions(se::Object::createPlainObject());
    ComponentAccessorValue yes{Value(true)}, no{Value(false)}, null{Value::Null};
    Value trueProjection, falseProjection;
    if (!functions || !functions->defineFunction("prepare", _SE(prepareStateGetter)) ||
        !functions->defineFunction("prepareSetter", _SE(prepareStateSetter)) ||
        !functions->defineFunction("prepareLifecycle", _SE(prepareLifecycleGetter)) ||
        !getFunction(functions, "prepareLifecycle", accessors.prepareLifecycleGetter) ||
        !getFunction(functions, "prepareSetter", accessors.prepareSetter) ||
        !getFunction(functions, "prepare", accessors.prepareGetter) || !projectStateGetter(yes, trueProjection) ||
        !projectStateGetter(no, falseProjection) || !projectStateGetter(null, accessors.nullProjection)) return false;
    accessors.trueProjection = trueProjection;
    accessors.falseProjection = falseProjection;
    constexpr char raise[] = "((TypeError) => message => { throw new TypeError(message); })(TypeError)";
    return se::ScriptEngine::getInstance()->evalString(raise, 0, &accessors.raiseTypeError, "jsb/component-accessor-error.js");
}

bool captureBuiltinSymbol(const Value &symbol, const char *name, Value &result) {
    se::HandleObject key(se::Object::createArrayObject(1));
    Value descriptor, defined;
    if (!key || !accessors.descriptor.toObject()->call({symbol, Value(name)}, nullptr, &descriptor) ||
        !accessors.reflectDefine.toObject()->call({Value(key), Value("0"), descriptor}, nullptr, &defined) ||
        !defined.isBoolean() || !defined.toBoolean()) return false;
    result.setObject(key, true);
    return true;
}

bool initializeComponentNames(se::Object *global, const Value &functionPrototype) {
    se::HandleObject callbacks(se::Object::createPlainObject());
    se::HandleObject arguments(se::Object::createArrayObject(2));
    Value string, prototype, symbol;
    if (!callbacks || !arguments || !getFunction(global, "String", string) ||
        !string.toObject()->getProperty("prototype", &prototype) || !prototype.isObject() ||
        !getFunction(prototype.toObject(), "concat", accessors.concat) ||
        !getFunction(global, "Number", accessors.number) || !getFunction(global, "RegExp", accessors.regexp) ||
        !getFunction(global, "Symbol", symbol) ||
        !captureBuiltinSymbol(symbol, "toPrimitive", accessors.toPrimitive) ||
        !captureBuiltinSymbol(symbol, "hasInstance", accessors.hasInstanceKey) ||
        !arguments->defineOwnProperty("0", functionPrototype) || !copySlotValue(accessors.hasInstanceKey, Value(arguments), "1") ||
        !accessors.reflectApply.toObject()->call({accessors.reflectGet, Value::Undefined, Value(arguments)}, nullptr, &accessors.ordinaryHasInstance) ||
        !accessors.ordinaryHasInstance.isObject() || !accessors.ordinaryHasInstance.toObject()->isFunction() ||
        !callbacks->defineFunction("captureClassName", _SE(captureClassNameCallback)) ||
        !getFunction(callbacks, "captureClassName", accessors.readClassName) ||
        !makeValueSlot(Value(""), accessors.emptyString)) return false;
    return true;
}

bool createStrictSetterHandler(const Value &call, Value &handler) {
    Value trap;
    if (!accessors.create.toObject()->call({Value::Null}, nullptr, &trap) ||
        !trap.toObject()->defineOwnProperty("apply", call)) return false;
    se::HandleObject prepare(se::Object::createObjectWithConstructor(accessors.proxy.toObject(), {accessors.setterTarget, trap}));
    return prepare && accessors.create.toObject()->call({Value::Null}, nullptr, &handler) &&
           handler.toObject()->defineOwnProperty("apply", Value(prepare));
}

bool createStateSetterHandler(ComponentStateProperty kind, const Value &state, const Value &native, Value &handler) {
    se::HandleObject packet(se::Object::createPlainObject());
    Value call;
    return packet && packet->defineOwnProperty("kind", Value(static_cast<uint32_t>(kind))) &&
           packet->defineOwnProperty("native", native) && packet->defineOwnProperty("state", state) &&
           accessors.bind.toObject()->call({Value::Undefined, Value(packet)}, accessors.prepareSetter.toObject(), &call) &&
           createStrictSetterHandler(call, handler);
}

bool instantiateStateSetter(const Value &handler, Value &setter, const char *name = "set") {
    Value target;
    if (!bindTarget(accessors.setterTarget, target) ||
        !target.toObject()->defineOwnProperty("name", Value(name), false, false, true)) return false;
    se::HandleObject proxy(se::Object::createObjectWithConstructor(accessors.proxy.toObject(), {target, handler}));
    if (!proxy) return false;
    setter.setObject(proxy, true);
    return true;
}

bool createStateSetter(ComponentStateProperty kind, const Value &state, const Value &native, Value &setter) {
    auto &entry = accessors.stateSetterHandlers[static_cast<size_t>(kind)];
    Value handler;
    const bool sameNative = native.isObject() && entry.native.isObject()
                                ? native.toObject()->strictEquals(entry.native.toObject())
                                : native.isUndefined() && entry.native.isUndefined();
    if (entry.handler.isObject() && sameNative && state.toObject()->strictEquals(entry.state.toObject())) {
        handler = entry.handler;
    } else {
        if (!createStateSetterHandler(kind, state, native, handler)) return false;
        if (!entry.handler.isObject()) entry = {state, native, handler};
    }
    return instantiateStateSetter(handler, setter) &&
           (kind != ComponentStateProperty::LOCAL_ENABLED ||
            accessors.weakSet.toObject()->call({setter, native}, accessors.localEnabledSetters.toObject()));
}

bool createProjectedGetterHandler(const Value &call, Value &handler) {
    Value trap;
    if (!accessors.create.toObject()->call({Value::Null}, nullptr, &trap) ||
        !trap.toObject()->defineOwnProperty("apply", call)) return false;
    // A nested Proxy delivers the original argument array to the se callback.
    se::HandleObject prepare(se::Object::createObjectWithConstructor(accessors.proxy.toObject(), {accessors.getterTarget, trap}));
    if (!prepare) return false;
    // Make the reducer-backed function the outer getter's apply trap.
    se::HandleObject projection(se::Object::createObjectWithConstructor(accessors.proxy.toObject(), {Value(prepare), accessors.projectionHandler}));
    return projection && accessors.create.toObject()->call({Value::Null}, nullptr, &handler) &&
           handler.toObject()->defineOwnProperty("apply", Value(projection));
}

bool createStateGetterHandler(StateGetter kind, const Value &state, const Value &native, Value &handler) {
    Value call;
    if (kind == StateGetter::LIFECYCLE) {
        se::HandleObject cache(se::Object::createObjectWithConstructor(accessors.weakMap.toObject()));
        if (!cache || !accessors.bind.toObject()->call({Value::Undefined, Value(cache), native}, accessors.prepareLifecycleGetter.toObject(), &call)) return false;
    } else {
        se::HandleObject packet(se::Object::createPlainObject());
        if (!packet || !packet->defineOwnProperty("kind", Value(static_cast<uint32_t>(kind))) ||
            !packet->defineOwnProperty("native", native) || !packet->defineOwnProperty("state", state) ||
            !accessors.bind.toObject()->call({Value::Undefined, Value(packet)}, accessors.prepareGetter.toObject(), &call)) return false;
    }
    return createProjectedGetterHandler(call, handler);
}

bool instantiateStateGetter(const Value &handler, const char *name, Value &getter, uint32_t length = 0) {
    Value target;
    if (!bindTarget(accessors.getterTarget, target) ||
        !target.toObject()->defineOwnProperty("name", Value(name), false, false, true) ||
        (length != 0 && !target.toObject()->defineOwnProperty("length", Value(length), false, false, true))) return false;
    se::HandleObject proxy(se::Object::createObjectWithConstructor(accessors.proxy.toObject(), {target, handler}));
    if (!proxy) return false;
    getter.setObject(proxy, true);
    return true;
}

bool createStateGetter(StateGetter kind, const Value &state, const Value &native, Value &getter) {
    auto &entry = accessors.stateGetterHandlers[static_cast<size_t>(kind)];
    Value handler;
    const bool sameNative = native.isObject() && entry.native.isObject()
                                ? native.toObject()->strictEquals(entry.native.toObject())
                                : native.isUndefined() && entry.native.isUndefined();
    if (entry.handler.isObject() && sameNative && state.toObject()->strictEquals(entry.state.toObject())) {
        handler = entry.handler;
    } else {
        if (!createStateGetterHandler(kind, state, native, handler)) return false;
        if (!entry.handler.isObject()) entry = {state, native, handler};
    }
    return instantiateStateGetter(handler, "get", getter);
}

bool testProperty(const se::Value &owner, const char *name, bool &enabled) {
    se::Value getter, result;
    if (!accessors.bind.toObject()->call({se::Value::Undefined, owner, se::Value(name), owner}, accessors.reflectGet.toObject(), &getter) ||
        !accessors.testValue.toObject()->call({getter}, nullptr, &result) || !result.isBoolean()) return false;
    enabled = result.toBoolean();
    return true;
}

bool makeStateDescriptorValue(const Value &getter, const Value &setter, bool enumerable, Value &result) {
    se::HandleObject descriptor(se::Object::createPlainObject());
    if (!descriptor || !descriptor->defineOwnProperty("configurable", Value(true)) ||
        (enumerable && !descriptor->defineOwnProperty("enumerable", Value(true))) ||
        !descriptor->defineOwnProperty("get", getter) || !descriptor->defineOwnProperty("set", setter)) return false;
    result.setObject(descriptor, true);
    return true;
}

bool makeStateDescriptor(StateGetter getterKind, ComponentStateProperty setterKind, const Value &state,
                         const Value &native, bool enumerable, Value &result) {
    Value getter, setter;
    return createStateGetter(getterKind, state, native, getter) &&
           createStateSetter(setterKind, state, native, setter) &&
           makeStateDescriptorValue(getter, setter, enumerable, result) &&
           (getterKind != StateGetter::LOCAL_ENABLED ||
            accessors.weakSet.toObject()->call({getter, native}, accessors.localEnabledGetters.toObject()));
}
    #endif
} // namespace

    #if defined(CC_NATIVE_DIRECTOR)
bool initializeComponentFlagAccessors(se::Object *node) {
    auto *engine = se::ScriptEngine::getInstance();
    auto *global = engine->getGlobalObject();
    engine->addBeforeCleanupHook([] { accessors = {}; });
    se::Value function, functionPrototype, prototype, object, reflect, getter, setter, weakMap, array, arrayPrototype, some, mapValue, same;
    if (!getFunction(global, "Function", function) || !function.toObject()->getProperty("prototype", &functionPrototype) || !functionPrototype.isObject() ||
        !getFunction(functionPrototype.toObject(), "bind", accessors.bind) || !getFunction(global, "Proxy", accessors.proxy) ||
        !getFunction(functionPrototype.toObject(), "call", accessors.callFunction) || !getFunction(global, "Boolean", accessors.boolean) ||
        !getFunction(global, "Object", object) || !object.toObject()->getProperty("prototype", &prototype) || !prototype.isObject() ||
        !getFunction(node, "_componentFlags", accessors.generated) || !global->getProperty("Reflect", &reflect) || !reflect.isObject() ||
        !getFunction(reflect.toObject(), "get", accessors.reflectGet) || !bindTarget(accessors.reflectGet, accessors.frameLookup) ||
        !getFunction(reflect.toObject(), "set", accessors.reflectSet) ||
        !getFunction(reflect.toObject(), "apply", accessors.reflectApply) ||
        !getFunction(reflect.toObject(), "construct", accessors.reflectConstruct) ||
        !getFunction(reflect.toObject(), "has", accessors.reflectHas) ||
        !getFunction(reflect.toObject(), "ownKeys", accessors.ownKeys) ||
        !getFunction(reflect.toObject(), "getPrototypeOf", accessors.getPrototypeOf) ||
        !getFunction(reflect.toObject(), "defineProperty", accessors.reflectDefine) ||
        !getFunction(object.toObject(), "getOwnPropertyDescriptor", accessors.descriptor) ||
        !getFunction(object.toObject(), "keys", accessors.objectKeys) ||
        !getFunction(object.toObject(), "defineProperty", accessors.defineProperty) ||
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
    accessors.weakMap = weakMap;
    se::HandleObject map(se::Object::createObjectWithConstructor(weakMap.toObject()));
    se::HandleObject localEnabled(se::Object::createObjectWithConstructor(weakMap.toObject()));
    se::HandleObject localEnabledSetters(se::Object::createObjectWithConstructor(weakMap.toObject()));
    se::HandleObject nodeFieldRules(se::Object::createObjectWithConstructor(weakMap.toObject()));
    se::HandleObject nodeCoordinateSetters(se::Object::createObjectWithConstructor(weakMap.toObject()));
    if (!map || !localEnabled || !localEnabledSetters || !nodeFieldRules || !nodeCoordinateSetters ||
        !getFunction(map, "set", accessors.weakSet) || !getFunction(map, "get", accessors.weakGet)) return false;
    accessors.setters.setObject(map, true);
    accessors.localEnabledGetters.setObject(localEnabled, true);
    accessors.localEnabledSetters.setObject(localEnabledSetters, true);
    accessors.nodeFieldRules.setObject(nodeFieldRules, true);
    accessors.nodeCoordinateSetters.setObject(nodeCoordinateSetters, true);
    const auto bindArrayConversion = [&](const char *name, Value &result) {
        Value type, convert;
        return getFunction(global, name, type) && getFunction(type.toObject(), "of", convert) &&
               accessors.bind.toObject()->call({type}, convert.toObject(), &result);
    };
    Value float64, prototype64, typedArrayPrototype, offset;
    return getFunction(global, "Float64Array", float64) && readProperty(float64, "prototype", prototype64) &&
           accessors.getPrototypeOf.toObject()->call({prototype64}, nullptr, &typedArrayPrototype) &&
           accessors.descriptor.toObject()->call({typedArrayPrototype, Value("byteOffset")}, nullptr, &offset) &&
           offset.isObject() && getFunction(offset.toObject(), "get", accessors.typedArrayByteOffset) &&
           bindArrayConversion("Int32Array", accessors.int32) &&
           bindArrayConversion("Float64Array", accessors.float64) &&
           initializeGetterProjection(arrayPrototype) && initializeComponentNames(global, functionPrototype);
}

bool createComponentCleanupIntrinsics(Value &result) {
    se::HandleObject operations(se::Object::createPlainObject());
    if (!operations || !operations->defineOwnProperty("get", accessors.reflectGet) ||
        !operations->defineOwnProperty("apply", accessors.reflectApply) ||
        !operations->defineOwnProperty("bind", accessors.bind) ||
        !operations->defineOwnProperty("capture", accessors.captureValue) ||
        !operations->defineOwnProperty("int32", accessors.int32)) return false;
    result.setObject(operations, true);
    return true;
}

bool accessScriptComponentOwner(const Value &receiver, bool remove) {
    Value ownerSlot, owner;
    if (!captureProperty(receiver, "node", ownerSlot) || !ownerSlot.toObject()->getArrayElement(0, &owner)) return false;
    const char *member = remove ? "_removeComponent" : "activeInHierarchy";
    bool undefined = false;
    if (owner.isUndefined()) {
        Value absent;
        if (!accessors.reflectApply.toObject()->call({accessors.isUndefined, Value::Undefined, ownerSlot}, nullptr, &absent)) return false;
        undefined = absent.toBoolean();
    }
    if (owner.isNull() || undefined) {
        const auto message = ccstd::string("Cannot read properties of ") + (undefined ? "undefined" : "null") + " (reading '" + member + "')";
        return raiseAccessorTypeError(message.c_str());
    }
    Value ignored;
    if (!remove) return capturePropertyFromSlot(ownerSlot, member, ignored);
    Value arguments;
    return makeValueSlot(receiver, arguments) && captureNamedInvocation(ownerSlot, member, arguments, ignored, raiseAccessorTypeError);
}

namespace {
bool readLegacyConstructorProperty(se::State &state) {
    const auto &args = state.args();
    return args.size() == 2 && args[0].isObject() && args[1].isString() &&
           captureStrictProperty(args[0], args[1].toString().c_str(), state.rval(), accessors.stateOperations->raiseTypeError);
}
SE_BIND_FUNC(readLegacyConstructorProperty)

bool callLegacyConstructorProperty(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 3 || !args[0].isObject() || !args[1].isString()) return false;
    Value arguments, returned;
    bool truthy = false;
    if (!makeValueSlot(args[2], arguments) ||
        !captureNamedInvocation(args[0], args[1].toString().c_str(), arguments, returned, accessors.stateOperations->raiseTypeError) ||
        !slotTruthy(returned, truthy)) return false;
    state.rval().setBoolean(truthy);
    return true;
}
SE_BIND_FUNC(callLegacyConstructorProperty)

bool rejectLegacyConstructor(se::State &state) {
    const auto &args = state.args();
    const auto raiseTypeError = accessors.stateOperations->raiseTypeError;
    if (args.empty() || !args[0].isString()) return false;
    if (args.size() == 1) return raiseTypeError(args[0].toString().c_str());
    if (args.size() != 2 || !args[1].isObject() || !accessors.throwScriptValue) return false;

    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    se::HandleObject messageArgs(se::Object::createArrayObject(2));
    se::HandleObject constructArgs(se::Object::createArrayObject(3));
    Value name, primitive, message, constructor, thrown;
    return messageArgs && constructArgs && captureProperty(args[1], "name", name) &&
           capturePrimitiveValue(name, "default", primitive, raiseTypeError) &&
           copySlotValue(primitive, Value(messageArgs), "0") && messageArgs->defineOwnProperty("1", args[0]) &&
           captureInvocation(accessors.concat, accessors.emptyString, Value(messageArgs), message) &&
           captureProperty(global, "TypeError", constructor) && copySlotValue(constructor, Value(constructArgs), "0") &&
           constructArgs->defineOwnProperty("1", message) && copySlotValue(constructor, Value(constructArgs), "2") &&
           captureInvocation(accessors.reflectConstruct, accessors.emptyString, Value(constructArgs), thrown) &&
           accessors.throwScriptValue(thrown);
}
SE_BIND_FUNC(rejectLegacyConstructor)
} // namespace

bool createLegacyScriptConstructorIntrinsics(Value &result, bool (*throwScriptValue)(const Value &)) {
    if (!accessors.stateOperations) return false;
    accessors.throwScriptValue = throwScriptValue;
    se::HandleObject operations(se::Object::createPlainObject());
    if (!operations || !operations->defineOwnProperty("get", accessors.reflectGet) ||
        !operations->defineOwnProperty("set", accessors.reflectSet) ||
        !operations->defineOwnProperty("apply", accessors.reflectApply) ||
        !operations->defineOwnProperty("construct", accessors.reflectConstruct) ||
        !operations->defineOwnProperty("bind", accessors.bind) ||
        !operations->defineOwnProperty("boolean", accessors.boolean) ||
        !operations->defineOwnProperty("isUndefined", accessors.isUndefined) ||
        !operations->defineOwnProperty("capture", accessors.captureValue) ||
        !operations->defineOwnProperty("truth", accessors.testValue) ||
        !operations->defineOwnProperty("descriptor", accessors.descriptor) ||
        !operations->defineOwnProperty("define", accessors.defineProperty) ||
        !operations->defineOwnProperty("defineData", accessors.reflectDefine) ||
        !operations->defineFunction("reject", _SE(rejectLegacyConstructor)) ||
        !operations->defineFunction("primitiveProperty", _SE(readLegacyConstructorProperty)) ||
        !operations->defineFunction("primitiveMethodTruthy", _SE(callLegacyConstructorProperty))) return false;
    result.setObject(operations, true);
    return true;
}

bool storeRestoredComponentNode(const Value &state, const Value &component, const Value &owner,
                                bool (*raiseTypeError)(const char *)) {
    se::HandleObject arguments(se::Object::createArrayObject(2));
    Value invocation;
    return arguments && arguments->defineOwnProperty("0", component) && arguments->defineOwnProperty("1", owner) &&
           makeRestoredStateCall(state, "set", Value(arguments), invocation, raiseTypeError) &&
           accessors.reflectApply.toObject()->call({accessors.reflectApply, Value::Undefined, invocation}, nullptr);
}

bool rememberComponentGetters(se::Object *prototype) {
    return getFunction(prototype, accessors.node.name, accessors.node.generated) &&
           getFunction(prototype, accessors.localEnabled.name, accessors.localEnabled.generated);
}

namespace {
bool matchesComponentSlot(const Value &expected, const Value &current, const char *slot, bool &matches) {
    Value own, original, selected;
    matches = false;
    if (!accessors.hasOwn.toObject()->call({Value(slot)}, expected.toObject(), &own)) return false;
    if (!own.toBoolean()) return true;
    if (!accessors.hasOwn.toObject()->call({Value(slot)}, current.toObject(), &own)) return false;
    if (!own.toBoolean()) return true;
    if (!expected.toObject()->getProperty(slot, &original) || !current.toObject()->getProperty(slot, &selected)) return false;
    matches = original.isObject() && selected.isObject() && original.toObject()->strictEquals(selected.toObject());
    return true;
}

bool selectComponentMember(const Value &prototype, const Value &descriptors, const char *property,
                           const char *slot, Value &selectedDescriptor, Value *expectedDescriptor = nullptr) {
    const Value name(property);
    Value expected, current, configurable;
    if (!readProperty(descriptors, property, expected)) return false;
    if (!expected.isObject()) return true;
    if (!accessors.descriptor.toObject()->call({prototype, name}, nullptr, &current)) return false;
    if (!current.isObject()) return true;
    bool matches = false;
    if (!matchesComponentSlot(expected, current, slot, matches)) return false;
    if (!matches) return true;
    if (!current.toObject()->getProperty("configurable", &configurable)) return false;
    if (configurable.isBoolean() && configurable.toBoolean()) {
        selectedDescriptor = current;
        if (expectedDescriptor) *expectedDescriptor = expected;
    }
    return true;
}

bool installComponentGetter(const Value &prototype, const Value &descriptors, const char *property,
                            StateGetter kind, const Value &field, Value &installed) {
    Value current;
    if (!selectComponentMember(prototype, descriptors, property, "get", current)) return false;
    if (!current.isObject()) return true;
    Value handler, getter, defined;
    const ccstd::string getterName = ccstd::string("get ") + property;
    if (!createStateGetterHandler(kind, Value::Undefined, field, handler) ||
        !instantiateStateGetter(handler, getterName.c_str(), getter) ||
        !current.toObject()->defineOwnProperty("get", getter) ||
        !accessors.reflectDefine.toObject()->call({prototype, Value(property), current}, nullptr, &defined) ||
        !defined.toBoolean()) return false;
    installed = getter;
    return true;
}
} // namespace

bool installComponentPublicAdapters(const Value &prototype, const Value &descriptors, const Value &state,
                                    const ComponentStateOperations &operations) {
    accessors.stateOperations = &operations;
    se::HandleObject callbacks(se::Object::createPlainObject());
    Value prepare, writeEnabled, writeName;
    if (!callbacks || !callbacks->defineFunction("prepare", _SE(prepareComponentForwarding)) ||
        !callbacks->defineFunction("writeEnabled", _SE(writeDefaultComponentEnabled)) ||
        !callbacks->defineFunction("writeName", _SE(writeComponentName)) ||
        !getFunction(callbacks, "prepare", prepare) || !getFunction(callbacks, "writeEnabled", writeEnabled) ||
        !getFunction(callbacks, "writeName", writeName)) return false;
    const auto install = [&](const char *name, const char *slot, const char *displayName, uint32_t length) {
        const bool enabled = std::string_view(name) == "enabled";
        const bool named = std::string_view(name) == "name";
        Value descriptor, expected;
        if (!selectComponentMember(prototype, descriptors, name, slot, descriptor, (enabled || named) ? &expected : nullptr)) return false;
        if (!descriptor.isObject()) return true;
        Value bound, handler, replacement, defined;
        if (!accessors.bind.toObject()->call({Value::Undefined, Value(name)}, prepare.toObject(), &bound) ||
            !createProjectedGetterHandler(bound, handler) ||
            !instantiateStateGetter(handler, displayName, replacement, length) ||
            !descriptor.toObject()->defineOwnProperty(slot, replacement)) return false;
        if (enabled || named) {
            bool matched = false;
            if (!matchesComponentSlot(expected, descriptor, "set", matched)) return false;
            if (matched) {
                bound = writeName;
                if (enabled && !accessors.bind.toObject()->call({Value::Undefined, state}, writeEnabled.toObject(), &bound)) return false;
                if (!createStrictSetterHandler(bound, handler) ||
                    !instantiateStateSetter(handler, replacement, enabled ? "set enabled" : "set name") ||
                    !descriptor.toObject()->defineOwnProperty("set", replacement)) return false;
            }
        }
        return accessors.reflectDefine.toObject()->call({prototype, Value(name), descriptor}, nullptr, &defined) &&
               defined.isBoolean() && defined.toBoolean();
    };
    for (const char *name : {"addComponent", "getComponent", "getComponents", "getComponentInChildren", "getComponentsInChildren"}) {
        if (!install(name, "value", name, 1)) return false;
    }
    return install("_getRenderScene", "value", "_getRenderScene", 0) &&
           install("__scriptAsset", "get", "get __scriptAsset", 0) &&
           install("name", "get", "get name", 0) &&
           install("enabled", "get", "get enabled", 0) &&
           install("_isOnLoadCalled", "get", "get _isOnLoadCalled", 0);
}

namespace {
enum class DestructionReceiver { COMPONENT, NODE, NODE_CONSTRUCTOR_ALIAS };

bool readDestructionReceiver(const Value &slot, Value &receiver) {
    if (!slot.toObject()->getArrayElement(0, &receiver)) return false;
    if (receiver.isObject()) return true;
    Value undefined(false);
    if (receiver.isUndefined() &&
        !accessors.reflectApply.toObject()->call({accessors.isUndefined, Value::Undefined, slot}, nullptr, &undefined)) return false;
    // The original non-strict native callback boxes primitives and receives
    // the VM global object for undefined or null.
    if (receiver.isNull() || undefined.toBoolean()) {
        receiver.setObject(se::ScriptEngine::getInstance()->getGlobalObject());
        return true;
    }
    return accessors.reflectApply.toObject()->call({accessors.box, Value::Undefined, slot}, nullptr, &receiver);
}

bool prepareDestructionRequest(const Value &receiver, bool immediate, DestructionReceiver kind, Value &invocation,
                               bool (*raiseTypeError)(const char *)) {
    const bool isComponent = kind == DestructionReceiver::COMPONENT;
    const char *methodName = isComponent ? "_requestDestruction" : "_destroyNode";
    Value target = receiver;
    Value arguments, slot, method;
    if (!isComponent) {
        if (!makeValueSlot(Value(immediate), arguments)) return false;
        if (kind == DestructionReceiver::NODE_CONSTRUCTOR_ALIAS) {
            Value boxed;
            if (!readDestructionReceiver(receiver, boxed) || !makeValueSlot(boxed, target)) return false;
        }
    } else {
        const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
        se::HandleObject pair(se::Object::createArrayObject(2));
        Value boxed, ns;
        if (!pair || !readDestructionReceiver(receiver, boxed) ||
            !captureProperty(global, "jsb", ns) || !captureStrictProperty(ns, "Node", target, raiseTypeError) ||
            !pair->defineOwnProperty("0", boxed) || !pair->defineOwnProperty("1", Value(immediate))) return false;
        arguments.setObject(pair, true);
    }
    if (!captureStrictProperty(target, methodName, slot, raiseTypeError) ||
        !slot.toObject()->getArrayElement(0, &method)) return false;
    if (!method.isObject() || !method.toObject()->isFunction()) return raiseTypeError("Node runtime method is not callable");
    return makeStrictCall(method, target, arguments, invocation);
}

bool applyDestructionShell(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 5 || !args[4].isObject() || !accessors.stateOperations) return false;
    se::HandleObject receiver(se::Object::createArrayObject(1));
    Value invocation;
    const bool immediate = args[0].toBoolean();
    const auto kind = static_cast<DestructionReceiver>(args[1].toUint32());
    if (!receiver || !copyArgument(args[4], "1", Value(receiver), "0") ||
        !prepareDestructionRequest(Value(receiver), immediate, kind, invocation, accessors.stateOperations->raiseTypeError)) return false;
    if (!immediate) {
        state.rval() = invocation;
        return true;
    }
    if (!accessors.reflectApply.toObject()->call({accessors.reflectApply, Value::Undefined, invocation}, nullptr)) return false;
    ComponentAccessorValue discarded{Value::Undefined};
    return projectStateGetter(discarded, state.rval());
}
SE_BIND_FUNC(applyDestructionShell)

bool constructDestructionShell(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 5 || !accessors.stateOperations) return false;
    const bool immediate = args[0].toBoolean();
    const auto kind = static_cast<DestructionReceiver>(args[1].toUint32());
    se::HandleObject empty(se::Object::createArrayObject(0));
    Value invocation, receiver, returned;
    if (!empty || !accessors.reflectConstruct.toObject()->call({args[2], Value(empty), args[4]}, nullptr, &state.rval()) ||
        !makeValueSlot(state.rval(), receiver) ||
        !prepareDestructionRequest(receiver, immediate, kind, invocation, accessors.stateOperations->raiseTypeError) ||
        !accessors.reflectApply.toObject()->call({accessors.reflectApply, Value::Undefined, invocation}, nullptr,
                                                immediate ? nullptr : &returned)) return false;
    if (returned.isObject()) state.rval() = returned;
    return true;
}
SE_BIND_FUNC(constructDestructionShell)

bool emptyShellTarget(se::State &) { return true; }
SE_BIND_FUNC(emptyShellTarget)

bool destroyAllNodeChildren(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 3 || !args[2].isObject() || !accessors.stateOperations) return false;
    const auto raiseTypeError = accessors.stateOperations->raiseTypeError;
    se::HandleObject receiver(se::Object::createArrayObject(1));
    se::HandleObject empty(se::Object::createArrayObject(0));
    Value children, length, limit;
    if (!receiver || !empty || !copyArgument(args[2], "1", Value(receiver), "0") ||
        !captureStrictProperty(Value(receiver), "_children", children, raiseTypeError) ||
        !captureStrictProperty(children, "length", length, raiseTypeError) ||
        !length.toObject()->getArrayElement(0, &limit)) return false;

    const bool numeric = limit.isNumber();
    for (double i = 0;; ++i) {
        if (!numeric) {
            // Keep the original length, but convert it on every comparison.
            // Float64Array applies ToNumber, including errors for BigInt and Symbol.
            Value converted;
            if (!accessors.reflectApply.toObject()->call({accessors.float64, Value::Undefined, length}, nullptr, &converted) ||
                !readProperty(converted, "0", limit) || !limit.isNumber()) return false;
        }
        if (!(i < limit.toDouble())) return true;

        const auto index = std::to_string(static_cast<uint64_t>(i));
        Value child, slot, method, invocation;
        if (!captureStrictProperty(children, index.c_str(), child, raiseTypeError) ||
            !captureStrictProperty(child, "destroy", slot, raiseTypeError) ||
            !slot.toObject()->getArrayElement(0, &method)) return false;
        if (!method.isObject() || !method.toObject()->isFunction()) return raiseTypeError("Node runtime method is not callable");
        if (!makeStrictCall(method, child, Value(empty), invocation) ||
            !accessors.reflectApply.toObject()->call({accessors.reflectApply, Value::Undefined, invocation}, nullptr)) return false;
    }
}
SE_BIND_FUNC(destroyAllNodeChildren)

bool installNodeChildrenDestruction(const Value &prototype, const Value &descriptors) {
    constexpr const char *name = "destroyAllChildren";
    Value descriptor;
    if (!selectComponentMember(prototype, descriptors, name, "value", descriptor)) return false;
    if (!descriptor.isObject()) return true;
    se::HandleObject callbacks(se::Object::createPlainObject());
    Value callback, handler, method, defined;
    return callbacks && callbacks->defineFunction(name, _SE(destroyAllNodeChildren)) &&
           getFunction(callbacks, name, callback) && createStrictSetterHandler(callback, handler) &&
           instantiateStateGetter(handler, name, method) &&
           descriptor.toObject()->defineOwnProperty("value", method) &&
           accessors.reflectDefine.toObject()->call({prototype, Value(name), descriptor}, nullptr, &defined) &&
           defined.isBoolean() && defined.toBoolean();
}

bool createDestructionProxy(const Value &target, const Value &apply, const Value &construct,
                            bool immediate, DestructionReceiver receiver, Value &result) {
    Value bound, handler, constructTrap;
    const se::ValueArray arguments{Value::Undefined, Value(immediate), Value(static_cast<uint32_t>(receiver))};
    if (!accessors.bind.toObject()->call(arguments, apply.toObject(), &bound) ||
        !createProjectedGetterHandler(bound, handler) ||
        !accessors.bind.toObject()->call(arguments, construct.toObject(), &constructTrap) ||
        !handler.toObject()->defineOwnProperty("construct", constructTrap)) return false;
    se::HandleObject proxy(se::Object::createObjectWithConstructor(accessors.proxy.toObject(), {target, handler}));
    if (!proxy) return false;
    result.setObject(proxy, true);
    return true;
}

bool installDestructionShells(const Value &prototype, const Value &descriptors, const Value *componentSetup,
                              const ComponentStateOperations &operations) {
    accessors.stateOperations = &operations;
    se::HandleObject callbacks(se::Object::createPlainObject());
    Value apply, construct;
    if (!callbacks || !callbacks->defineFunction("apply", _SE(applyDestructionShell)) ||
        !callbacks->defineFunction("construct", _SE(constructDestructionShell)) ||
        !getFunction(callbacks, "apply", apply) || !getFunction(callbacks, "construct", construct)) return false;
    const auto install = [&](const char *name, bool immediate, bool preDestroy) {
        Value descriptor, target;
        if (!selectComponentMember(prototype, descriptors, name, "value", descriptor)) return false;
        if (!descriptor.isObject()) return true;
        if (!callbacks->defineFunction(name, _SE(emptyShellTarget)) || !getFunction(callbacks, name, target) ||
            !target.toObject()->defineOwnProperty("name", Value(""), false, false, true)) return false;
        if (!preDestroy) {
            const auto receiver = componentSetup ? DestructionReceiver::COMPONENT : DestructionReceiver::NODE;
            Value proxy, alias, instancePrototype;
            if (!createDestructionProxy(target, apply, construct, immediate, receiver, proxy) ||
                !readProperty(target, "prototype", instancePrototype) || !instancePrototype.isObject()) return false;
            alias = proxy;
            // The original Node proxy exposed its non-strict target as the
            // prototype constructor. Component exposed the function itself.
            if (!componentSetup &&
                !createDestructionProxy(target, apply, construct, immediate, DestructionReceiver::NODE_CONSTRUCTOR_ALIAS, alias)) return false;
            if (!instancePrototype.toObject()->defineOwnProperty("constructor", alias, true, false, true)) return false;
            target = proxy;
        }
        Value defined;
        return descriptor.toObject()->defineOwnProperty("value", target) &&
               accessors.reflectDefine.toObject()->call({prototype, Value(name), descriptor}, nullptr, &defined) &&
               defined.isBoolean() && defined.toBoolean();
    };
    if (!install("destroy", false, false) || !install("_destroyImmediate", true, false)) return false;
    if (!componentSetup) return true;
    Value preDestroy;
    return readProperty(*componentSetup, "nativePreDestroy", preDestroy) &&
           ((preDestroy.isObject() && preDestroy.toObject()->isFunction()) || install("_onPreDestroy", false, true));
}
} // namespace

bool installComponentDestructionShell(const Value &prototype, const Value &descriptors, const Value &setup,
                                      const ComponentStateOperations &operations) {
    return installDestructionShells(prototype, descriptors, &setup, operations);
}

bool installNodeDestructionShell(const Value &prototype, const Value &descriptors,
                                 const ComponentStateOperations &operations) {
    return installDestructionShells(prototype, descriptors, nullptr, operations) &&
           installNodeChildrenDestruction(prototype, descriptors);
}

namespace {
bool compileAndCacheFieldDestructor(const Value &receiver, const Value &ctor, Value &method);

bool dispatchFieldDestructor(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 4 || !args[3].isObject() || !accessors.raiseFieldTypeError) return false;
    const auto raiseTypeError = accessors.raiseFieldTypeError;
    se::HandleObject rawReceiver(se::Object::createArrayObject(1));
    Value receiver, boxed, ctor, object, prototype, own, invoker, present;
    if (!rawReceiver || !copyArgument(args[3], "1", Value(rawReceiver), "0")) return false;
    receiver.setObject(rawReceiver, true);
    if (!args[0].toBoolean() && (!readDestructionReceiver(receiver, boxed) || !makeValueSlot(boxed, receiver))) return false;
    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    if (!captureStrictProperty(receiver, "constructor", ctor, raiseTypeError) ||
        !captureProperty(global, "Object", object) ||
        !captureStrictProperty(object, "prototype", prototype, raiseTypeError) ||
        !captureStrictProperty(prototype, "hasOwnProperty", own, raiseTypeError) ||
        !captureStrictProperty(own, "call", invoker, raiseTypeError)) return false;

    Value call, method;
    if (!invoker.toObject()->getArrayElement(0, &call)) return false;
    if (!call.isObject() || !call.toObject()->isFunction()) return raiseTypeError("Node runtime method is not callable");
    if (call.toObject()->strictEquals(accessors.callFunction.toObject())) {
        Value original, arguments;
        if (!own.toObject()->getArrayElement(0, &original)) return false;
        if (!original.isObject() || !original.toObject()->isFunction()) return raiseTypeError("Node runtime method is not callable");
        if (!makeValueSlot(Value("__destruct__"), arguments) || !captureInvocation(original, ctor, arguments, present)) return false;
    } else {
        se::HandleObject callArgs(se::Object::createArrayObject(2));
        if (!callArgs || !copySlotValue(ctor, Value(callArgs), "0") ||
            !callArgs->defineOwnProperty("1", Value("__destruct__")) ||
            !captureInvocation(call, own, Value(callArgs), present)) return false;
    }
    bool cached = false;
    if (!slotTruthy(present, cached)) return false;
    if (cached) {
        Value slot;
        if (!captureStrictProperty(ctor, "__destruct__", slot, raiseTypeError) || !slot.toObject()->getArrayElement(0, &method)) return false;
    } else if (!compileAndCacheFieldDestructor(receiver, ctor, method)) {
        return false;
    }
    if (!method.isObject() || !method.toObject()->isFunction()) return raiseTypeError("Node runtime method is not callable");
    return accessors.reflectApply.toObject()->call({method, Value::Undefined, receiver}, nullptr, nullptr);
}
SE_BIND_FUNC(dispatchFieldDestructor)

bool fieldTarget(const Value &slot, Value &target, bool &nullish) {
    if (!slot.toObject()->getArrayElement(0, &target)) return false;
    Value absent(false);
    if (target.isUndefined() &&
        !accessors.reflectApply.toObject()->call({accessors.isUndefined, Value::Undefined, slot}, nullptr, &absent)) return false;
    nullish = target.isNull() || absent.toBoolean();
    return nullish || target.isObject() ||
           accessors.reflectApply.toObject()->call({accessors.box, Value::Undefined, slot}, nullptr, &target);
}

bool prepareFieldWrite(const Value &receiver, const Value &write) {
    Value target;
    bool nullish = false;
    if (!fieldTarget(receiver, target, nullish)) return false;
    if (nullish) return accessors.raiseFieldTypeError("Cannot convert undefined or null to object");
    return write.toObject()->defineOwnProperty("0", target) && copySlotValue(receiver, write, "3");
}

bool applyFieldCleanupPlan(const Value &plan, const Value &arguments) {
    uint32_t count = 0;
    if (!plan.toObject()->getArrayLength(&count)) return false;
    if (count == 0) return true;
    Value receiver;
    se::HandleObject write(se::Object::createArrayObject(4));
    if (!write || !firstSetterArgument(arguments, receiver) || !prepareFieldWrite(receiver, Value(write))) return false;
    for (uint32_t i = 0; i < count; ++i) {
        Value rule;
        if (!plan.toObject()->getArrayElement(i, &rule) ||
            !copyArgument(rule, "0", Value(write), "1") || !copyArgument(rule, "1", Value(write), "2") ||
            !accessors.reflectApply.toObject()->call({accessors.reflectSet, Value::Undefined, Value(write)}, nullptr)) return false;
    }
    return true;
}

bool callFieldCleanupPlan(se::State &state) {
    const auto &args = state.args();
    return args.size() == 4 && args[0].isObject() && args[3].isObject() && applyFieldCleanupPlan(args[0], args[3]);
}
SE_BIND_FUNC(callFieldCleanupPlan)

bool constructFieldCleanupPlan(se::State &state) {
    const auto &args = state.args();
    se::HandleObject empty(se::Object::createArrayObject(0));
    return args.size() == 4 && empty && args[0].isObject() && args[2].isObject() &&
           accessors.reflectConstruct.toObject()->call({args[1], Value(empty), args[3]}, nullptr, &state.rval()) &&
           applyFieldCleanupPlan(args[0], args[2]);
}
SE_BIND_FUNC(constructFieldCleanupPlan)

bool callEnumeratedFieldCleanup(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 4 || !args[0].isObject() || !args[3].isObject()) return false;
    se::HandleObject read(se::Object::createArrayObject(2));
    se::HandleObject write(se::Object::createArrayObject(4));
    Value receiver, rules;
    if (!read || !write || !firstSetterArgument(args[3], receiver) || !makeValueSlot(args[0], rules) ||
        !read->defineOwnProperty("0", args[0])) return false;
    bool prepared = false;
    return visitFieldKeys(rules, [&](const Value &key) {
        Value value, written;
        if (!copySlotValue(key, Value(read), "1") ||
            !captureInvocation(accessors.reflectGet, accessors.emptyString, Value(read), value)) return false;
        if (!prepared && !prepareFieldWrite(receiver, Value(write))) return false;
        prepared = true;
        if (!copySlotValue(key, Value(write), "1") || !copySlotValue(value, Value(write), "2") ||
            !accessors.reflectApply.toObject()->call({accessors.reflectSet, Value::Undefined, Value(write)}, nullptr, &written)) return false;
        return (written.isBoolean() && written.toBoolean()) || accessors.raiseFieldTypeError("Readonly Node runtime field");
    });
}
SE_BIND_FUNC(callEnumeratedFieldCleanup)
} // namespace

bool visitFieldKeys(const Value &receiver, const std::function<bool(const Value &)> &visit) {
    Value object;
    bool nullish = false;
    if (!fieldTarget(receiver, object, nullish)) return false;
    if (nullish) return true;

    Value visited, marker;
    se::HandleObject arguments(se::Object::createArrayObject(2));
    se::HandleObject mark(se::Object::createArrayObject(3));
    se::HandleObject keySlot(se::Object::createArrayObject(1));
    if (!arguments || !mark || !keySlot ||
        !accessors.create.toObject()->call({Value::Null}, nullptr, &visited) ||
        !accessors.create.toObject()->call({Value::Null}, nullptr, &marker) ||
        !marker.toObject()->defineOwnProperty("value", Value(true)) ||
        !mark->defineOwnProperty("0", visited) || !mark->defineOwnProperty("2", marker)) return false;
    while (object.isObject()) {
        Value keys;
        uint32_t count = 0;
        if (!accessors.ownKeys.toObject()->call({object}, nullptr, &keys) ||
            !keys.isObject() || !keys.toObject()->getArrayLength(&count)) return false;
        for (uint32_t i = 0; i < count; ++i) {
            Value key, redundant, descriptor, enumerable, stored;
            if (!keys.toObject()->getArrayElement(i, &key)) return false;
            if (!key.isString()) continue;
            const auto index = std::to_string(i);
            if (!copyArgument(keys, index.c_str(), Value(keySlot), "0") ||
                !arguments->defineOwnProperty("0", visited) || !copySlotValue(Value(keySlot), Value(arguments), "1") ||
                !accessors.reflectApply.toObject()->call({accessors.reflectHas, Value::Undefined, Value(arguments)}, nullptr, &redundant) ||
                !redundant.isBoolean()) return false;
            if (redundant.toBoolean()) continue;
            if (!arguments->defineOwnProperty("0", object) ||
                !accessors.reflectApply.toObject()->call({accessors.descriptor, Value::Undefined, Value(arguments)}, nullptr, &descriptor)) return false;
            // A deleted key does not shadow its inherited counterpart.
            // A non-enumerable key does, even though it is not visited.
            if (!descriptor.isObject()) continue;
            if (!copySlotValue(Value(keySlot), Value(mark), "1") ||
                !accessors.reflectApply.toObject()->call({accessors.reflectDefine, Value::Undefined, Value(mark)}, nullptr, &stored) ||
                !stored.isBoolean() || !stored.toBoolean() ||
                !readProperty(descriptor, "enumerable", enumerable)) return false;
            if (enumerable.toBoolean() && !visit(Value(keySlot))) return false;
        }
        Value parent;
        if (!accessors.getPrototypeOf.toObject()->call({object}, nullptr, &parent)) return false;
        object = parent;
    }
    return true;
}

namespace {
struct FieldRules {
    bool (*raise)(const char *) = accessors.raiseFieldTypeError;

    bool nullish(const Value &slot, bool &result) const {
        Value value, absent(false);
        if (!slot.toObject()->getArrayElement(0, &value) ||
            (value.isUndefined() &&
             !accessors.reflectApply.toObject()->call({accessors.isUndefined, Value::Undefined, slot}, nullptr, &absent))) return false;
        result = value.isNull() || absent.toBoolean();
        return true;
    }

    bool member(const Value &owner, const Value &key, Value &result) const {
        Value target;
        bool absent = false;
        if (!fieldTarget(owner, target, absent)) return false;
        if (absent) return raise("Cannot convert undefined or null to object");
        se::HandleObject args(se::Object::createArrayObject(3));
        return args && args->defineOwnProperty("0", target) && copySlotValue(key, Value(args), "1") &&
               copySlotValue(owner, Value(args), "2") &&
               captureInvocation(accessors.reflectGet, accessors.emptyString, Value(args), result);
    }

    bool index(const Value &owner, double indexValue, Value &result) const {
        Value key;
        return makeValueSlot(Value(indexValue), key) && member(owner, key, result);
    }

    bool invoke(const Value &receiver, const Value &slot, const Value &args, Value &result) const {
        Value fn;
        if (!slot.toObject()->getArrayElement(0, &fn)) return false;
        if (!fn.isObject() || !fn.toObject()->isFunction()) return raise("Node runtime method is not callable");
        return captureInvocation(fn, receiver, args, result);
    }

    bool sameFunction(const Value &slot, const Value &expected) const {
        Value fn;
        return slot.toObject()->getArrayElement(0, &fn) && fn.isObject() && expected.isObject() &&
               fn.toObject()->strictEquals(expected.toObject());
    }

    bool own(const Value &owner, const Value &key, bool &present, bool optional = false) const {
        present = false;
        Value method, result;
        bool absent = false;
        if (optional) {
            if (!nullish(owner, absent)) return false;
            if (absent) return true;
        }
        if (!captureStrictProperty(owner, "hasOwnProperty", method, raise)) return false;
        if (optional) {
            if (!nullish(method, absent)) return false;
            if (absent) return true;
        }
        return invoke(owner, method, key, result) && slotTruthy(result, present);
    }

    bool objectSlot(Value &object) const {
        const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
        return captureProperty(global, "Object", object);
    }

    bool classValue(const Value &owner, const char *key, const Value &value, bool writable) const {
        Value helpers, method, ignored;
        if (!captureProperty(accessors.fields.setup, "helpers", helpers) ||
            !captureStrictProperty(helpers, "value", method, raise)) return false;
        if (!sameFunction(method, accessors.fields.value)) {
            se::HandleObject arguments(se::Object::createArrayObject(writable ? 4 : 3));
            return arguments && copySlotValue(owner, Value(arguments), "0") && arguments->defineOwnProperty("1", Value(key)) &&
                   copySlotValue(value, Value(arguments), "2") && (!writable || arguments->defineOwnProperty("3", Value(true))) &&
                   invoke(helpers, method, Value(arguments), ignored);
        }
        se::HandleObject descriptor(se::Object::createPlainObject());
        se::HandleObject arguments(se::Object::createArrayObject(3));
        Value object;
        return descriptor && arguments && copySlotValue(owner, Value(arguments), "0") &&
               arguments->defineOwnProperty("1", Value(key)) && arguments->defineOwnProperty("2", Value(descriptor)) &&
               descriptor->defineOwnProperty("configurable", Value(true)) && copySlotValue(value, Value(descriptor), "value") &&
               descriptor->defineOwnProperty("enumerable", Value::Undefined) &&
               descriptor->defineOwnProperty("writable", writable ? Value(true) : Value::Undefined) &&
               objectSlot(object) && captureNamedInvocation(object, "defineProperty", Value(arguments), ignored, raise);
    }

    bool inheritance(Value ctor, Value &result) const {
        Value classes, method;
        if (!captureProperty(accessors.fields.legacy, "Class", classes) ||
            !captureStrictProperty(classes, "getInheritanceChain", method, raise)) return false;
        if (!sameFunction(method, accessors.fields.inheritance)) return invoke(classes, method, ctor, result);
        se::HandleObject chain(se::Object::createArrayObject(0));
        if (!chain) return false;
        uint32_t count = 0;
        while (true) {
            Value prototype, parent, object;
            bool present = false, same = false;
            if (!captureStrictProperty(ctor, "prototype", prototype, raise) || !slotTruthy(prototype, present)) return false;
            parent = prototype;
            if (present && (!objectSlot(object) ||
                            !captureNamedInvocation(object, "getPrototypeOf", prototype, parent, raise))) return false;
            ctor = parent;
            if (!slotTruthy(parent, present)) return false;
            if (present && !captureStrictProperty(parent, "constructor", ctor, raise)) return false;
            if (!slotTruthy(ctor, present)) return false;
            if (!present) return makeValueSlot(Value(chain), result);
            if (!objectSlot(object) || !sameEnabledValue({ctor, true}, object, same)) return false;
            if (!same) {
                const auto index = std::to_string(count++);
                if (!copySlotValue(ctor, Value(chain), index.c_str())) return false;
            }
        }
    }

    bool allocateAttrs(const Value &owner, const Value &parent, Value &result) const {
        bool inherited = false;
        if (!slotTruthy(parent, inherited)) return false;
        if (inherited) {
            Value object;
            if (!objectSlot(object) || !captureNamedInvocation(object, "create", parent, result, raise)) return false;
        } else {
            se::HandleObject plain(se::Object::createPlainObject());
            if (!plain || !makeValueSlot(Value(plain), result)) return false;
        }
        return classValue(owner, "__attrs__", result, false);
    }

    bool classAttrs(const Value &ctor, Value &result) const {
        Value classes, attrs, method, key, constructor;
        bool present = false;
        if (!captureProperty(accessors.fields.legacy, "Class", classes) ||
            !captureStrictProperty(classes, "Attr", attrs, raise) ||
            !captureStrictProperty(attrs, "getClassAttrs", method, raise)) return false;
        if (!sameFunction(method, accessors.fields.attrs)) return invoke(attrs, method, ctor, result);
        if (!makeValueSlot(Value("__attrs__"), key) || !own(ctor, key, present)) return false;
        if (present) {
            if (!captureStrictProperty(ctor, "__attrs__", result, raise) || !slotTruthy(result, present)) return false;
            if (present) return true;
        }
        if (!ctor.toObject()->getArrayElement(0, &constructor)) return false;
        if (!constructor.isObject() || !constructor.toObject()->isFunction()) {
            Value parent, inherited;
            return captureStrictProperty(ctor, "constructor", parent, raise) &&
                   classAttrs(parent, inherited) && allocateAttrs(ctor, inherited, result);
        }
        Value chain, length, converted, count;
        if (!inheritance(ctor, chain) || !captureStrictProperty(chain, "length", length, raise) ||
            !accessors.reflectApply.toObject()->call({accessors.float64, Value::Undefined, length}, nullptr, &converted) ||
            !readProperty(converted, "0", count) || !count.isNumber()) return false;
        for (double i = count.toDouble() - 1; i >= 0; --i) {
            Value base, inherited, parent, ignored;
            if (!index(chain, i, base) || !own(base, key, present)) return false;
            if (!present && !makeValueSlot(Value(false), inherited)) return false;
            if (present && !captureStrictProperty(base, "__attrs__", inherited, raise)) return false;
            if (!slotTruthy(inherited, present)) return false;
            if (!present && (!index(chain, i + 1, parent) || !parentAttrs(parent, inherited) ||
                            !allocateAttrs(base, inherited, ignored))) return false;
        }
        Value parent, inherited;
        return index(chain, 0, parent) && parentAttrs(parent, inherited) &&
               allocateAttrs(ctor, inherited, result) && captureStrictProperty(ctor, "__attrs__", result, raise);
    }

    bool parentAttrs(const Value &parent, Value &result) const {
        bool present = false;
        if (!slotTruthy(parent, present)) return false;
        result = parent;
        return !present || captureStrictProperty(parent, "__attrs__", result, raise);
    }

    bool instanceOf(const Value &receiver, const char *name, bool &matches) const {
        Value type, declaration, method, selected, result;
        bool absent = false;
        if (!captureProperty(accessors.fields.legacy, name, declaration) ||
            !declaration.toObject()->getArrayElement(0, &type)) return false;
        if (!type.isObject()) return raise("Invalid cleanup base class");
        if (!member(declaration, accessors.hasInstanceKey, method) || !nullish(method, absent)) return false;
        if (absent) {
            if (!type.toObject()->isFunction()) return raise("Right-hand side of 'instanceof' is not callable");
            selected = accessors.ordinaryHasInstance;
        } else {
            if (!method.toObject()->getArrayElement(0, &selected)) return false;
            if (!selected.isObject() || !selected.toObject()->isFunction()) {
                // Let the VM raise the TypeError without coercing the invalid matcher.
                return accessors.reflectApply.toObject()->call({accessors.testValue, Value::Undefined, method}, nullptr, &result);
            }
        }
        return captureInvocation(selected, declaration, receiver, result) && slotTruthy(result, matches);
    }

    bool record(const Value &rules, const Value &key, const Value &slot, bool fromAttrs) const {
        Value value, replacement;
        if (!slot.toObject()->getArrayElement(0, &value)) return false;
        if (value.isString()) {
            replacement.setString("");
        } else if (value.isNull() || value.isObject()) {
            replacement.setNull();
        } else {
            Value absent;
            if (!fromAttrs || !value.isUndefined()) return true;
            if (!accessors.reflectApply.toObject()->call({accessors.isUndefined, Value::Undefined, slot}, nullptr, &absent)) return false;
            if (!absent.toBoolean()) return true;
        }
        se::HandleObject arguments(se::Object::createArrayObject(3));
        Value property, written;
        if (!arguments || !capturePrimitiveValue(key, "string", property, raise) ||
            !arguments->defineOwnProperty("0", rules) || !copySlotValue(property, Value(arguments), "1") ||
            !arguments->defineOwnProperty("2", replacement) ||
            !accessors.reflectApply.toObject()->call({accessors.reflectSet, Value::Undefined, Value(arguments)}, nullptr, &written)) return false;
        return (written.isBoolean() && written.toBoolean()) || raise("Readonly Node runtime field");
    }

    bool isId(const Value &slot) const {
        Value key;
        return slot.toObject()->getArrayElement(0, &key) && key.isString() && key.toString() == "_id";
    }

    bool classIsDecorated(const Value &ctor, bool &result) const {
        Value classes, method, args, value;
        if (!captureProperty(accessors.fields.setup, "classes", classes) ||
            !captureStrictProperty(classes, "_isCCClass", method, raise)) return false;
        if (sameFunction(method, accessors.fields.classTest)) {
            return makeValueSlot(Value("__ctors__"), args) && own(ctor, args, result, true);
        }
        return invoke(classes, method, ctor, value) && slotTruthy(value, result);
    }

    bool indexBefore(const Value &list, uint32_t i, bool &inside) const {
        Value length, primitive, number;
        if (!captureStrictProperty(list, "length", length, raise) ||
            !capturePrimitiveValue(length, "number", primitive, raise) ||
            !accessors.reflectApply.toObject()->call({accessors.number, Value::Undefined, primitive}, nullptr, &number) ||
            !number.isNumber()) return false;
        // Indexes fit exactly in Number. Wider BigInts cannot be close to this boundary.
        inside = static_cast<double>(i) < number.toDouble();
        return true;
    }

    bool applyAttrs(const Value &ctor, const Value &rules, bool skipId) const {
        Value attrs, props;
        if (!classAttrs(ctor, attrs) || !captureStrictProperty(ctor, "__props__", props, raise)) return false;
        for (uint32_t i = 0;; ++i) {
            bool inside = false;
            if (!indexBefore(props, i, inside)) return false;
            if (!inside) return true;
            Value key, text, target, present, value;
            bool absent = false;
            se::HandleObject args(se::Object::createArrayObject(2));
            if (!args || !index(props, i, key) || !captureInvocation(accessors.concat, accessors.emptyString, key, text) ||
                !fieldTarget(attrs, target, absent)) return false;
            if (absent) return raise("Cannot convert undefined or null to object");
            if (!args->defineOwnProperty("0", target) || !copySlotValue(text, Value(args), "1") ||
                !accessors.reflectApply.toObject()->call({accessors.reflectHas, Value::Undefined, Value(args)}, nullptr, &present) ||
                !present.isBoolean()) return false;
            if (!present.toBoolean() || (skipId && isId(key))) continue;
            if (!member(attrs, text, value) || !record(rules, key, value, true)) return false;
        }
    }
};

bool compileAndCacheFieldDestructor(const Value &receiver, const Value &ctor, Value &method) {
    const FieldRules compiler;
    bool skipId = false;
    if (!compiler.instanceOf(receiver, "Node", skipId) ||
        (!skipId && !compiler.instanceOf(receiver, "Component", skipId))) return false;
    se::HandleObject rules(se::Object::createPlainObject());
    Value rulesSlot, plan, methodSlot;
    bool decorated = false;
    if (!rules || !makeValueSlot(Value(rules), rulesSlot) ||
        !visitFieldKeys(receiver, [&](const Value &key) {
            Value value;
            bool own = false;
            return compiler.own(receiver, key, own) &&
                   (!own || (skipId && compiler.isId(key)) ||
                    (compiler.member(receiver, key, value) && compiler.record(Value(rules), key, value, false)));
        }) || !compiler.classIsDecorated(ctor, decorated) ||
        (decorated && !compiler.applyAttrs(ctor, Value(rules), skipId))) return false;
    if (accessors.fields.jit) {
        se::HandleObject list(se::Object::createArrayObject(0));
        uint32_t count = 0;
        if (!list || !visitFieldKeys(rulesSlot, [&](const Value &key) {
                se::HandleObject pair(se::Object::createArrayObject(2));
                Value value;
                const auto index = std::to_string(count++);
                return pair && compiler.member(rulesSlot, key, value) && copySlotValue(key, Value(pair), "0") &&
                       copySlotValue(value, Value(pair), "1") && list->defineOwnProperty(index.c_str(), Value(pair));
            })) return false;
        plan.setObject(list, true);
    } else {
        plan.setObject(rules, true);
    }
    return createFieldCleanupExecutor(plan, !accessors.fields.jit, method) && makeValueSlot(method, methodSlot) &&
           compiler.classValue(ctor, "__destruct__", methodSlot, true);
}
} // namespace

bool configureFieldCleanup(const Value &setup, const Value &legacy, bool (*raiseTypeError)(const char *)) {
    auto &metadata = accessors.fields;
    metadata.setup = setup;
    metadata.legacy = legacy;
    accessors.raiseFieldTypeError = raiseTypeError;
    const auto captureMethod = [&](const char *name, Value &method) {
        return readProperty(setup, name, method) && method.isObject() && method.toObject()->isFunction();
    };
    return captureMethod("classTest", metadata.classTest) &&
           captureMethod("getAttrs", metadata.attrs) &&
           captureMethod("inheritance", metadata.inheritance) &&
           captureMethod("value", metadata.value) &&
           testProperty(setup, "jit", metadata.jit);
}

bool getFieldClassAttrs(const Value &ctor, Value &result) {
    return accessors.fields.setup.isObject() && FieldRules{}.classAttrs(ctor, result);
}

namespace {
struct NodeFieldRules {
    const Value &owner;
    const Value &runtimeViews;
    const char *const *runtimeNames;
    const std::vector<Value> &runtimeGetters;

    // Keep the name in a script array while passing it to the VM. Reading
    // it as a C++ string would collapse some distinct UTF-16 property keys.
    bool property(const Value &target, const Value &key, const Value &method, Value &result) const {
        se::HandleObject args(se::Object::createArrayObject(2));
        return args && args->defineOwnProperty("0", target) && copySlotValue(key, Value(args), "1") &&
               accessors.reflectApply.toObject()->call({method, Value::Undefined, Value(args)}, nullptr, &result);
    }

    bool define(const Value &target, const Value &key, const Value &value, bool enumerable = true,
                bool configurable = true, bool requireDefinition = false) const {
        se::HandleObject args(se::Object::createArrayObject(3));
        se::HandleObject descriptor(se::Object::createPlainObject());
        Value defined;
        return args && descriptor && descriptor->defineOwnProperty("value", value) &&
               descriptor->defineOwnProperty("writable", Value(true)) &&
               descriptor->defineOwnProperty("enumerable", Value(enumerable)) &&
               descriptor->defineOwnProperty("configurable", Value(configurable)) &&
               args->defineOwnProperty("0", target) && copySlotValue(key, Value(args), "1") &&
               args->defineOwnProperty("2", Value(descriptor)) &&
               accessors.reflectApply.toObject()->call({accessors.reflectDefine, Value::Undefined, Value(args)}, nullptr, &defined) &&
               (!requireDefinition || (defined.isBoolean() && defined.toBoolean()));
    }

    bool ownsView(const Value &key, std::string_view name, const Value &descriptor, bool &owned) const {
        owned = false;
        if (!descriptor.isObject()) return true;
        Value own, getter;
        const Value get("get");
        if (!accessors.descriptor.toObject()->call({descriptor, get}, nullptr, &own)) return false;
        if (!own.isObject()) return true;
        if (!readProperty(descriptor, "get", getter)) return false;
        if (!getter.isObject() || !getter.toObject()->isFunction()) return true;
        for (size_t i = 0; i < runtimeGetters.size(); ++i) {
            if (name == runtimeNames[i] && getter.toObject()->strictEquals(runtimeGetters[i].toObject())) {
                owned = true;
                return true;
            }
        }
        if (!runtimeViews.isObject()) return true;
        Value saved, original;
        if (!property(runtimeViews, key, accessors.reflectGet, saved)) return false;
        if (!saved.isObject()) return true;
        if (!readProperty(saved, "get", original)) return false;
        owned = original.isObject() && getter.toObject()->strictEquals(original.toObject());
        return true;
    }

    template <typename Visit>
    bool visitKeys(const Value &target, Visit visit) const {
        Value keys;
        uint32_t count = 0;
        se::HandleObject slot(se::Object::createArrayObject(1));
        if (!slot || !accessors.objectKeys.toObject()->call({target}, nullptr, &keys) || !keys.isObject() ||
            !keys.toObject()->getArrayLength(&count)) return false;
        for (uint32_t i = 0; i < count; ++i) {
            Value key;
            const auto index = std::to_string(i);
            if (!copyArgument(keys, index.c_str(), Value(slot), "0") || !slot->getArrayElement(0, &key) ||
                !key.isString() || !visit(Value(slot), key.toString())) return false;
        }
        return true;
    }

    bool compile(const Value &ctor, Value &rules) const {
        se::HandleObject table(se::Object::createPlainObject());
        if (!table) return false;
        rules.setObject(table);
        if (!visitKeys(owner, [&](const Value &key, std::string_view name) {
                if (name == "_id") return true;
                Value descriptor, value;
                bool view = false;
                if (!property(owner, key, accessors.descriptor, descriptor) || !descriptor.isObject() ||
                    !ownsView(key, name, descriptor, view)) return false;
                if (view) return define(rules, key, Value::Null, true, true, true);
                if (!property(owner, key, accessors.reflectGet, value)) return false;
                if (value.isString()) return define(rules, key, Value(""), true, true, true);
                return (!value.isObject() && !value.isNull()) || define(rules, key, Value::Null, true, true, true);
            })) return false;
        return addAttrs(ctor, rules);
    }

    bool addAttrs(const Value &ctor, const Value &rules) const {
        Value tag, props, attrs;
        if (!accessors.descriptor.toObject()->call({ctor, Value("__ctors__")}, nullptr, &tag)) return false;
        if (!tag.isObject()) return true;
        if (!readProperty(ctor, "__props__", props)) return false;
        if (!props.isObject() || !props.toObject()->isArray()) return true;
        if (!readProperty(ctor, "__attrs__", attrs)) return false;
        if (!attrs.isObject()) return true;
        for (uint32_t i = 0;; ++i) {
            uint32_t count = 0;
            if (!props.toObject()->getArrayLength(&count)) return false;
            if (i >= count) return true;
            Value key, name;
            const auto index = std::to_string(i);
            if (!captureProperty(props, index.c_str(), key) || !key.toObject()->getArrayElement(0, &name)) return false;
            if (!name.isString() || name.toString() == "_id") continue;
            Value current = attrs, descriptor;
            while (current.isObject()) {
                if (!property(current, key, accessors.descriptor, descriptor)) return false;
                // The original lookup reads the proxy's own descriptor but
                // does not traverse its reported prototype.
                if (descriptor.isObject() || current.toObject()->isProxy()) break;
                Value parent;
                if (!accessors.getPrototypeOf.toObject()->call({current}, nullptr, &parent)) return false;
                current = parent;
            }
            if (!descriptor.isObject()) continue;
            se::HandleObject args(se::Object::createArrayObject(2));
            Value raw, value, absent;
            if (!args || !args->defineOwnProperty("0", attrs) || !copySlotValue(key, Value(args), "1") ||
                !captureInvocation(accessors.reflectGet, accessors.emptyString, Value(args), raw) ||
                !raw.toObject()->getArrayElement(0, &value)) return false;
            if (value.isString() && !define(rules, key, Value(""), true, true, true)) return false;
            if ((value.isObject() || value.isNull()) && !define(rules, key, Value::Null, true, true, true)) return false;
            if (value.isUndefined() &&
                (!accessors.reflectApply.toObject()->call({accessors.isUndefined, Value::Undefined, raw}, nullptr, &absent) ||
                 (absent.toBoolean() && !define(rules, key, Value::Undefined, true, true, true)))) return false;
        }
    }

    bool execute(const Value &rules) const {
        if (!visitKeys(rules, [&](const Value &key, std::string_view name) {
                Value value, descriptor, writable;
                bool view = false;
                if (!property(rules, key, accessors.reflectGet, value) ||
                    !property(owner, key, accessors.descriptor, descriptor) || !ownsView(key, name, descriptor, view)) return false;
                if (view) {
                    // The transform setters ignore null, and untouched views stay lazy.
                    return name == "_lpos" || name == "_lrot" || name == "_lscale" ||
                           define(owner, key, value, true, true, true);
                }
                if (descriptor.isObject() && !readProperty(descriptor, "writable", writable)) return false;
                if (writable.isBoolean()) {
                    if (!writable.toBoolean()) return true;
                    Value enumerable, configurable;
                    return readProperty(descriptor, "enumerable", enumerable) &&
                           readProperty(descriptor, "configurable", configurable) &&
                           define(owner, key, value, enumerable.isBoolean() && enumerable.toBoolean(),
                                  configurable.isBoolean() && configurable.toBoolean());
                }
                se::HandleObject args(se::Object::createArrayObject(3));
                return args && args->defineOwnProperty("0", owner) && copySlotValue(key, Value(args), "1") &&
                       args->defineOwnProperty("2", value) &&
                       accessors.reflectApply.toObject()->call({accessors.reflectSet, Value::Undefined, Value(args)}, nullptr);
            })) return false;
        // The inherited accessor projects the C++ component array while live.
        Value present, key;
        return accessors.hasOwn.toObject()->call({Value("_components")}, owner.toObject(), &present) &&
               (present.toBoolean() ||
                (makeValueSlot(Value("_components"), key) && define(owner, key, Value::Null)));
    }
};
} // namespace

bool resetNodeShellFields(const Value &owner, const Value &runtimeViews, const char *const *runtimeNames,
                          const std::vector<Value> &runtimeGetters, const Value &hook, bool &invokedCustom) {
    Value ctor, custom, rules;
    if (!readProperty(owner, "constructor", ctor) || !ctor.isObject() ||
        !accessors.descriptor.toObject()->call({ctor, Value("__destruct__")}, nullptr, &custom)) return false;
    if (custom.isObject()) {
        se::HandleObject arguments(se::Object::createArrayObject(3));
        Value selected, result;
        if (!arguments || !captureProperty(ctor, "__destruct__", selected) ||
            !arguments->defineOwnProperty("0", owner) || !copySlotValue(selected, Value(arguments), "1") ||
            !arguments->defineOwnProperty("2", Value(true))) return false;
        invokedCustom = true;
        return accessors.reflectApply.toObject()->call({hook, Value::Undefined, Value(arguments)}, nullptr, &result) &&
               result.isBoolean() && result.toBoolean();
    }
    const NodeFieldRules cleanup{owner, runtimeViews, runtimeNames, runtimeGetters};
    const auto &cache = accessors.nodeFieldRules;
    return accessors.weakGet.toObject()->call({ctor}, cache.toObject(), &rules) &&
           (rules.isObject() ||
            (cleanup.compile(ctor, rules) && accessors.weakSet.toObject()->call({ctor, rules}, cache.toObject()))) &&
           cleanup.execute(rules);
}

bool readOptionalNodeDestruct(const Value &owner, Value &method, bool &missing) {
    Value slot, undefined;
    if (!captureProperty(owner, "destruct", slot) || !slot.toObject()->getArrayElement(0, &method)) return false;
    if (method.isUndefined() &&
        !accessors.reflectApply.toObject()->call({accessors.isUndefined, Value::Undefined, slot}, nullptr, &undefined)) return false;
    // A raw Symbol can appear as undefined in se::Value, but it still
    // selects the overridden-method path.
    missing = method.isNull() || (undefined.isBoolean() && undefined.toBoolean());
    return true;
}

bool readNodeProcessorCleanupFlags(const Value &processor, bool &hasState) {
    for (const auto *name : {"shouldHandleEventTouch", "shouldHandleEventMouse", "_dispatchingTouch"}) {
        if (!testProperty(processor, name, hasState)) return false;
        if (hasState) break;
    }
    return true;
}

namespace {
bool writeNodeRuntimeProperty(const Value &owner, const char *name, const Value &value,
                              bool (*raiseTypeError)(const char *)) {
    Value written;
    return accessors.reflectSet.toObject()->call({owner, Value(name), value}, nullptr, &written) &&
           ((written.isBoolean() && written.toBoolean()) || raiseTypeError("Readonly Node runtime field"));
}

bool invokeNodeViewHook(const Value &owner, const char *name, const char *argument,
                        bool (*raiseTypeError)(const char *)) {
    Value selected, method;
    bool absent = false;
    if (!captureProperty(owner, name, selected) || !FieldRules{}.nullish(selected, absent)) return false;
    if (absent) return true;
    se::HandleObject args(se::Object::createArrayObject(argument ? 1 : 0));
    if (!args) return false;
    if (argument) {
        Value slot;
        if (!captureProperty(owner, argument, slot) || !copySlotValue(slot, Value(args), "0")) return false;
    }
    if (!selected.toObject()->getArrayElement(0, &method)) return false;
    if (!method.isObject() || !method.toObject()->isFunction()) return raiseTypeError("Node runtime method is not callable");
    return accessors.reflectApply.toObject()->call({method, owner, Value(args)}, nullptr);
}

bool constructGlobalNodeView(const char *name, const Value &arguments, Value &result) {
    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    Value invocation;
    return captureProperty(global, name, invocation) &&
           invocation.toObject()->defineOwnProperty("1", arguments) &&
           accessors.reflectApply.toObject()->call({accessors.reflectConstruct, Value::Undefined, invocation}, nullptr, &result);
}

bool publishNodeSharedViews(const Value &owner, bool (*raiseTypeError)(const char *)) {
    se::HandleObject empty(se::Object::createArrayObject(0));
    Value receiver, arguments;
    if (!empty || !makeValueSlot(owner, receiver) ||
        !captureNamedInvocation(receiver, "_initAndReturnSharedBuffer", Value(empty), arguments, raiseTypeError)) return false;

    const struct {
        const char *constructor;
        const char *field;
        uint32_t offset;
        uint32_t length;
    } views[]{
        {"Uint32Array", "_sharedUint32Arr", 0, 3},
        {"Int32Array", "_sharedInt32Arr", 12, 1},
        {"Uint8Array", "_sharedUint8Arr", 16, 4},
        {"Float32Array", "_sharedFloat32Arr", 20, 4},
    };
    for (const auto &view : views) {
        // Keep the hook result in the VM while appending the view arguments.
        Value value;
        if (!arguments.toObject()->defineOwnProperty("1", Value(view.offset)) ||
            !arguments.toObject()->defineOwnProperty("2", Value(view.length)) ||
            !constructGlobalNodeView(view.constructor, arguments, value) ||
            !writeNodeRuntimeProperty(owner, view.field, value, raiseTypeError)) return false;
    }
    return true;
}
} // namespace

bool allocateNodeView(const Value &constructor, Value &result) {
    Value prototype;
    return readProperty(constructor, "prototype", prototype) &&
           accessors.create.toObject()->call({prototype.isObject() ? prototype : accessors.objectPrototype}, nullptr, &result);
}

bool createNodeMathView(const Value &constructor, const Value &base, bool rotation, bool scale,
                        Value &result, bool (*raiseTypeError)(const char *)) {
    Value parent;
    if (!accessors.getPrototypeOf.toObject()->call({constructor}, nullptr, &parent)) return false;
    if (parent.isObject() && parent.toObject()->strictEquals(base.toObject())) {
        if (!allocateNodeView(constructor, result)) return false;
    } else {
        se::HandleObject args(se::Object::createArrayObject(0));
        if (!args || !accessors.reflectConstruct.toObject()->call({parent, Value(args), constructor}, nullptr, &result)) return false;
    }
    const Value initial(scale ? 1 : 0);
    for (const auto *name : {"x", "y", "z"}) {
        if (!writeNodeRuntimeProperty(result, name, initial, raiseTypeError)) return false;
    }
    return !rotation || writeNodeRuntimeProperty(result, "w", Value(1), raiseTypeError);
}

bool initializeNodeTransformViews(const Value &owner, const Value &vec3, const Value &quat, const Value &base,
                                  bool includeEuler, bool (*installCoordinates)(const Value &, const Value &),
                                  bool (*raiseTypeError)(const char *)) {
    Value view, method;
    if (!createNodeMathView(vec3, base, false, false, view, raiseTypeError) ||
        !writeNodeRuntimeProperty(owner, "_lpos", view, raiseTypeError) ||
        !createNodeMathView(quat, base, true, false, view, raiseTypeError) ||
        !writeNodeRuntimeProperty(owner, "_lrot", view, raiseTypeError) ||
        !createNodeMathView(vec3, base, false, true, view, raiseTypeError) ||
        !writeNodeRuntimeProperty(owner, "_lscale", view, raiseTypeError) ||
        !readProperty(owner, "_getLocalTransformBuffer", method)) return false;

    if (method.isObject() && method.toObject()->isFunction()) {
        se::HandleObject empty(se::Object::createArrayObject(0));
        Value receiver, buffer;
        // The first read checks callability. Invoke the method from the second read.
        if (!empty || !makeValueSlot(owner, receiver) ||
            !captureNamedInvocation(receiver, "_getLocalTransformBuffer", Value(empty), buffer, raiseTypeError) ||
            !constructGlobalNodeView("Float64Array", buffer, view) ||
            !installCoordinates(owner, view)) return false;
    }

    return !includeEuler || (createNodeMathView(vec3, base, false, false, view, raiseTypeError) &&
                             writeNodeRuntimeProperty(owner, "_euler", view, raiseTypeError));
}

namespace {
bool writeNodeCoordinate(se::State &state) {
    const auto &args = state.args();
    Value arguments, supplied, written;
    se::HandleObject invocation(se::Object::createArrayObject(4));
    if (args.size() != 5 || !invocation || !args[4].toObject()->getArrayElement(2, &arguments) ||
        !firstSetterArgument(arguments, supplied) ||
        !invocation->defineOwnProperty("0", args[0]) || !invocation->defineOwnProperty("1", args[1]) ||
        !copySlotValue(supplied, Value(invocation), "2") || !invocation->defineOwnProperty("3", args[0])) return false;
    if (accessors.reflectApply.toObject()->call({accessors.reflectSet, Value::Undefined, Value(invocation)}, nullptr, &written) &&
        (!written.isBoolean() || !written.toBoolean())) {
        accessors.raiseNodeCoordinateTypeError("Readonly Node runtime field");
    }
    return true; // Leave the original exception pending.
}
SE_BIND_FUNC(writeNodeCoordinate)
} // namespace

bool createNodeCoordinateAccessors(const Value &values, uint32_t offset, uint32_t index, Value &getter, Value &setter,
                                    bool (*raiseTypeError)(const char *)) {
    accessors.raiseNodeCoordinateTypeError = raiseTypeError;
    se::HandleObject callbacks(se::Object::createPlainObject());
    se::HandleObject field(se::Object::createArrayObject(3));
    const auto key = std::to_string(static_cast<uint64_t>(offset) + index);
    const Value property(key.c_str());
    Value writer, bound, handler;
    return callbacks && field &&
           accessors.bind.toObject()->call({Value::Undefined, values, property, values}, accessors.reflectGet.toObject(), &getter) &&
           getter.toObject()->defineOwnProperty("name", Value("get"), false, false, true) &&
           callbacks->defineFunction("write", _SE(writeNodeCoordinate)) && getFunction(callbacks, "write", writer) &&
           accessors.bind.toObject()->call({Value::Undefined, values, property}, writer.toObject(), &bound) &&
           createStrictSetterHandler(bound, handler) && instantiateStateSetter(handler, setter) &&
           field->defineOwnProperty("0", values) && field->defineOwnProperty("1", Value(offset)) &&
           field->defineOwnProperty("2", Value(index)) &&
           accessors.weakSet.toObject()->call({setter, Value(field)}, accessors.nodeCoordinateSetters.toObject());
}

bool isNodePrefabCoordinateSetter(const Value &setter, uint32_t offset, uint32_t index, const double *storage) {
    Value field, values, savedOffset, savedIndex, byteOffset;
    if (!setter.isObject() || !accessors.weakGet.toObject()->call({setter}, accessors.nodeCoordinateSetters.toObject(), &field) ||
        !field.isObject() || !field.toObject()->getArrayElement(0, &values) || !values.isObject() ||
        !values.toObject()->isTypedArray() ||
        values.toObject()->getTypedArrayType() != se::Object::TypedArrayType::FLOAT64 ||
        !field.toObject()->getArrayElement(1, &savedOffset) || !savedOffset.isNumber() || savedOffset.toDouble() != offset ||
        !field.toObject()->getArrayElement(2, &savedIndex) || !savedIndex.isNumber() || savedIndex.toDouble() != index ||
        !accessors.typedArrayByteOffset.toObject()->call({}, values.toObject(), &byteOffset) ||
        !byteOffset.isNumber() || byteOffset.toDouble() != 0) return false;
    uint8_t *data = nullptr;
    size_t bytes = 0;
    return values.toObject()->getTypedArrayData(&data, &bytes) && data == reinterpret_cast<const uint8_t *>(storage) &&
           bytes / sizeof(double) > static_cast<uint64_t>(offset) + index;
}

namespace {
bool captureNodeVectorProperty(const Value &key, Value &property) {
    Value original;
    if (!key.toObject()->getArrayElement(0, &original)) return false;
    if (original.isString()) {
        property = key;
        return true;
    }
    se::HandleObject marker(se::Object::createPlainObject());
    se::HandleObject operation(se::Object::createArrayObject(3));
    Value descriptor, defined;
    return marker && operation && accessors.create.toObject()->call({Value::Null}, nullptr, &descriptor) &&
           descriptor.toObject()->defineOwnProperty("value", Value::Undefined) &&
           operation->defineOwnProperty("0", Value(marker)) && copySlotValue(key, Value(operation), "1") &&
           operation->defineOwnProperty("2", descriptor) &&
           accessors.reflectApply.toObject()->call({accessors.reflectDefine, Value::Undefined, Value(operation)}, nullptr, &defined) &&
           defined.isBoolean() && defined.toBoolean() &&
           accessors.ownKeys.toObject()->call({Value(marker)}, nullptr, &property);
}

bool copyNodeVectorCoordinate(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 3) return false;
    const auto &view = args[0];
    const auto &source = args[1];
    const auto &key = args[2];

    // Preserve the separate property key coercions for the write and read.
    se::HandleObject operation(se::Object::createArrayObject(4));
    Value property, value, target, written;
    const auto raiseTypeError = accessors.raiseNodeVectorTypeError;
    bool absent = false;
    if (!operation || !captureNodeVectorProperty(key, property) ||
        !FieldRules{raiseTypeError}.member(source, key, value) ||
        !fieldTarget(view, target, absent)) return false;
    if (absent) return raiseTypeError("Cannot convert undefined or null to object");
    if (!operation->defineOwnProperty("0", target) || !copySlotValue(property, Value(operation), "1") ||
        !copySlotValue(value, Value(operation), "2") || !copySlotValue(view, Value(operation), "3") ||
        !accessors.reflectApply.toObject()->call({accessors.reflectSet, Value::Undefined, Value(operation)}, nullptr, &written)) return false;
    return (written.isBoolean() && written.toBoolean()) || raiseTypeError("Readonly Node runtime field");
}
SE_BIND_FUNC(copyNodeVectorCoordinate)

bool writeNodeVector(se::State &state) {
    const auto &args = state.args();
    Value arguments, source;
    bool truthy = false;
    if (args.size() != 6 || !args[5].toObject()->getArrayElement(2, &arguments) ||
        !firstSetterArgument(arguments, source) || !slotTruthy(source, truthy)) return false;
    if (truthy) {
        Value mapper;
        if (!accessors.bind.toObject()->call({Value::Undefined, args[0], source}, args[2].toObject(), &mapper)) return false;
        accessors.visitNodeVectorCoordinates(args[1], mapper);
    }
    return true; // IteratorClose may have left the original exception pending.
}
SE_BIND_FUNC(writeNodeVector)
} // namespace

bool createNodeVectorAccessors(const Value &view, const Value &keys, Value &getter, Value &setter,
                                bool (*visitCoordinates)(const Value &, const Value &),
                                bool (*raiseTypeError)(const char *)) {
    accessors.visitNodeVectorCoordinates = visitCoordinates;
    accessors.raiseNodeVectorTypeError = raiseTypeError;
    se::HandleObject callbacks(se::Object::createPlainObject());
    Value writer, copy, bound, handler;
    return callbacks && accessors.bind.toObject()->call({Value::Undefined, view, Value("0"), view}, accessors.reflectGet.toObject(), &getter) &&
           getter.toObject()->defineOwnProperty("name", Value("get"), false, false, true) &&
           callbacks->defineFunction("write", _SE(writeNodeVector)) &&
           callbacks->defineFunction("copy", _SE(copyNodeVectorCoordinate)) &&
           getFunction(callbacks, "write", writer) && getFunction(callbacks, "copy", copy) &&
           accessors.bind.toObject()->call({Value::Undefined, view, keys, copy}, writer.toObject(), &bound) &&
           createStrictSetterHandler(bound, handler) && instantiateStateSetter(handler, setter);
}

bool publishNodeTransformAccessor(const Value &arguments, const Value &getter, const Value &setter,
                                   bool (*raiseTypeError)(const char *)) {
    se::HandleObject descriptor(se::Object::createPlainObject());
    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    Value object, methodSlot, method, owner;
    if (!descriptor || !descriptor->defineOwnProperty("get", getter) || !descriptor->defineOwnProperty("set", setter) ||
        !descriptor->defineOwnProperty("configurable", Value(true)) || !descriptor->defineOwnProperty("enumerable", Value(true)) ||
        !arguments.toObject()->defineOwnProperty("2", Value(descriptor)) ||
        !captureProperty(global, "Object", object) || !captureStrictProperty(object, "defineProperty", methodSlot, raiseTypeError) ||
        !methodSlot.toObject()->getArrayElement(0, &method) || !arguments.toObject()->getArrayElement(0, &owner)) return false;
    if (!method.isObject() || !method.toObject()->isFunction()) return raiseTypeError("Node runtime method is not callable");

    bool ordinary = owner.isObject() && method.toObject()->strictEquals(accessors.defineProperty.toObject());
    if (ordinary) {
        for (const char *name : {"value", "writable"}) {
            Value inherited;
            if (!accessors.reflectHas.toObject()->call({accessors.objectPrototype, Value(name)}, nullptr, &inherited) ||
                !inherited.isBoolean()) return false;
            ordinary = ordinary && !inherited.toBoolean();
        }
    }
    if (!ordinary) {
        Value invocation;
        return makeStrictCall(method, object, arguments, invocation) &&
               accessors.reflectApply.toObject()->call({accessors.reflectApply, Value::Undefined, invocation}, nullptr);
    }
    Value defined;
    return accessors.reflectApply.toObject()->call({accessors.reflectDefine, Value::Undefined, arguments}, nullptr, &defined) &&
           ((defined.isBoolean() && defined.toBoolean()) || raiseTypeError("Cannot define Node runtime accessor"));
}

namespace {
bool allocateNodeProcessorView(const Value &target, const Value &newTarget, const Value &nodeSlot,
                               const Value &base, Value &result, bool (*raiseTypeError)(const char *)) {
    Value parent;
    if (!accessors.getPrototypeOf.toObject()->call({target}, nullptr, &parent)) return false;
    if (!parent.isObject() || !parent.toObject()->strictEquals(base.toObject())) {
        return accessors.reflectConstruct.toObject()->call({parent, nodeSlot, newTarget}, nullptr, &result);
    }
    if (!allocateNodeView(newTarget, result)) return false;
    se::HandleObject claimed(se::Object::createArrayObject(0));
    if (!claimed) return false;
    const struct {
        const char *name;
        Value value;
    } defaults[]{
        {"claimedTouchIdList", Value(claimed)},
        {"maskList", Value::Null},
        {"cachedCameraPriority", Value(0)},
        {"previousMouseIn", Value(false)},
        {"bubblingTarget", Value::Null},
        {"capturingTarget", Value::Null},
        {"shouldHandleEventMouse", Value(false)},
        {"shouldHandleEventTouch", Value(false)},
        {"_dispatchingTouch", Value::Null},
        {"_isEnabled", Value(false)},
        {"_isMouseLeaveWindow", Value(false)},
    };
    for (const auto &field : defaults) {
        if (!writeNodeRuntimeProperty(result, field.name, field.value, raiseTypeError)) return false;
    }
    Value receiver;
    return makeValueSlot(result, receiver) && writeStrictProperty(receiver, "_node", nodeSlot, raiseTypeError);
}

bool rejectNodeProcessorCall(se::State &) {
    accessors.raiseNodeProcessorTypeError("Class constructor NodeEventProcessor requires new");
    return true; // The VM carries the pending script exception.
}
SE_BIND_FUNC(rejectNodeProcessorCall)

bool constructNodeProcessorView(se::State &state) {
    const auto &args = state.args();
    Value slot, processor;
    if (args.size() == 3 && captureProperty(args[1], "0", slot) &&
        createNodeProcessorView(args[0], args[2], slot, accessors.nodeProcessorBase,
                                processor, accessors.raiseNodeProcessorTypeError)) {
        state.rval() = processor;
    }
    return true; // Keep pending errors and the Proxy's normal return checks.
}
SE_BIND_FUNC(constructNodeProcessorView)
} // namespace

bool createNodeProcessorConstructor(const Value &base, Value &target, Value &prototype, Value &constructor,
                                    bool (*raiseTypeError)(const char *)) {
    accessors.nodeProcessorBase = base;
    accessors.raiseNodeProcessorTypeError = raiseTypeError;
    se::HandleObject callbacks(se::Object::createPlainObject());
    se::HandleObject instancePrototype(se::Object::createPlainObject());
    se::HandleObject handler(se::Object::createPlainObject());
    Value inherited, construct;
    if (!callbacks || !instancePrototype || !handler ||
        !callbacks->defineFunction("target", _SE(rejectNodeProcessorCall)) ||
        !callbacks->defineFunction("construct", _SE(constructNodeProcessorView)) ||
        !getFunction(callbacks, "target", target) || !getFunction(callbacks, "construct", construct) ||
        !readProperty(base, "prototype", inherited) ||
        !accessors.setPrototypeOf.toObject()->call({Value(instancePrototype), inherited}, nullptr) ||
        !accessors.setPrototypeOf.toObject()->call({target, base}, nullptr) ||
        !target.toObject()->defineOwnProperty("name", Value("NodeEventProcessor"), false, false, true) ||
        !target.toObject()->defineOwnProperty("length", Value(1), false, false, true) ||
        !target.toObject()->defineOwnProperty("prototype", Value(instancePrototype), false, false, false) ||
        !handler->defineOwnProperty("construct", construct)) return false;
    se::HandleObject proxy(se::Object::createObjectWithConstructor(accessors.proxy.toObject(), {target, Value(handler)}));
    if (!proxy || !instancePrototype->defineOwnProperty("constructor", Value(proxy), true, false, true)) return false;
    prototype.setObject(instancePrototype, true);
    constructor.setObject(proxy, true);
    return true;
}

namespace {
bool captureNodeBindingClass(const char *name, Value &result, bool (*raiseTypeError)(const char *)) {
    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    Value binding;
    return captureProperty(global, "jsb", binding) && captureStrictProperty(binding, name, result, raiseTypeError);
}

bool callNodeMaskBinding(const char *name, const Value &arguments, Value &result) {
    const auto raise = accessors.raiseNodeProcessorTypeError;
    Value node;
    return captureNodeBindingClass("Node", node, raise) && captureNamedInvocation(node, name, arguments, result, raise);
}

bool readNodeProcessorMasks(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 4 || !args[0].isObject()) return false;
    const auto &cache = args[0];
    se::HandleObject empty(se::Object::createArrayObject(0));
    Value revision, previous;
    bool same = false;
    if (!empty || !callNodeMaskBinding("_inputOrderRevision", Value(empty), revision) ||
        !captureProperty(cache, "1", previous) || !sameEnabledValue({previous, true}, revision, same)) return false;
    if (!same) {
        se::HandleObject node(se::Object::createArrayObject(1));
        Value masks;
        if (!node || !copyArgument(cache, "0", Value(node), "0") ||
            !callNodeMaskBinding("_inputMasks", Value(node), masks) ||
            !copySlotValue(masks, cache, "2") || !copySlotValue(revision, cache, "1")) return false;
    }
    Value result;
    return captureProperty(cache, "2", result) && projectSlotValue(accessors.reflectGet, result, state.rval());
}
SE_BIND_FUNC(readNodeProcessorMasks)

bool writeNodeProcessorMasks(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 4 || !args[0].isObject()) return false;
    Value arguments, supplied, revision;
    se::HandleObject empty(se::Object::createArrayObject(0));
    return empty && args[3].toObject()->getArrayElement(2, &arguments) &&
           firstSetterArgument(arguments, supplied) && copySlotValue(supplied, args[0], "2") &&
           callNodeMaskBinding("_inputOrderRevision", Value(empty), revision) &&
           copySlotValue(revision, args[0], "1");
}
SE_BIND_FUNC(writeNodeProcessorMasks)

bool createNodeProcessorMaskAccessors(const Value &nodeSlot, Value &getter, Value &setter) {
    se::HandleObject cache(se::Object::createArrayObject(3));
    se::HandleObject callbacks(se::Object::createPlainObject());
    Value reader, writer, read, write, get, set;
    return cache && callbacks && copySlotValue(nodeSlot, Value(cache), "0") &&
           cache->defineOwnProperty("1", Value(-1)) && cache->defineOwnProperty("2", Value::Null) &&
           callbacks->defineFunction("read", _SE(readNodeProcessorMasks)) &&
           callbacks->defineFunction("write", _SE(writeNodeProcessorMasks)) &&
           getFunction(callbacks, "read", reader) && getFunction(callbacks, "write", writer) &&
           accessors.bind.toObject()->call({Value::Undefined, Value(cache)}, reader.toObject(), &read) &&
           accessors.bind.toObject()->call({Value::Undefined, Value(cache)}, writer.toObject(), &write) &&
           createProjectedGetterHandler(read, get) && createStrictSetterHandler(write, set) &&
           instantiateStateGetter(get, "get", getter) && instantiateStateSetter(set, setter);
}

bool bindNodeProcessorPointerState(const Value &processor, const char *name, bool (*raiseTypeError)(const char *)) {
    Value director, selected, method;
    bool absent = false;
    if (!captureNodeBindingClass("Director", director, raiseTypeError) || !FieldRules{}.nullish(director, absent)) return false;
    if (absent) return true;
    if (!captureStrictProperty(director, name, selected, raiseTypeError) || !FieldRules{}.nullish(selected, absent)) return false;
    if (absent) return true;
    if (!selected.toObject()->getArrayElement(0, &method)) return false;
    if (!method.isObject() || !method.toObject()->isFunction()) return raiseTypeError("Node runtime method is not callable");
    Value arguments, call;
    return makeValueSlot(processor, arguments) && makeStrictCall(method, director, arguments, call) &&
           accessors.reflectApply.toObject()->call({accessors.reflectApply, Value::Undefined, call}, nullptr);
}

bool installNodeProcessorMasks(const Value &processor, const Value &nodeSlot, bool (*raiseTypeError)(const char *)) {
    Value node, slot, enabled;
    if (!captureNodeBindingClass("Node", node, raiseTypeError) ||
        !captureStrictProperty(node, "_inputEnabled", slot, raiseTypeError) ||
        !slot.toObject()->getArrayElement(0, &enabled)) return false;
    if (!enabled.isObject() || !enabled.toObject()->isFunction()) return true;

    se::HandleObject descriptor(se::Object::createPlainObject());
    se::HandleObject args(se::Object::createArrayObject(3));
    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    Value getter, setter, object, method, call;
    return descriptor && args && createNodeProcessorMaskAccessors(nodeSlot, getter, setter) &&
           descriptor->defineOwnProperty("get", getter) && descriptor->defineOwnProperty("set", setter) &&
           descriptor->defineOwnProperty("configurable", Value(true)) &&
           descriptor->defineOwnProperty("enumerable", Value(true)) &&
           args->defineOwnProperty("0", processor) && args->defineOwnProperty("1", Value("maskList")) &&
           args->defineOwnProperty("2", Value(descriptor)) &&
           captureProperty(global, "Object", object) &&
           captureStrictProperty(object, "defineProperty", method, raiseTypeError) &&
           method.toObject()->getArrayElement(0, &slot) &&
           ((slot.isObject() && slot.toObject()->isFunction()) || raiseTypeError("Node runtime method is not callable")) &&
           makeStrictCall(slot, object, Value(args), call) &&
           accessors.reflectApply.toObject()->call({accessors.reflectApply, Value::Undefined, call}, nullptr);
}
} // namespace

bool createNodeProcessorView(const Value &target, const Value &newTarget, const Value &nodeSlot,
                             const Value &base, Value &result, bool (*raiseTypeError)(const char *)) {
    return allocateNodeProcessorView(target, newTarget, nodeSlot, base, result, raiseTypeError) &&
           bindNodeProcessorPointerState(result, "_bindPointerMouseState", raiseTypeError) &&
           bindNodeProcessorPointerState(result, "_bindPointerTouchState", raiseTypeError) &&
           installNodeProcessorMasks(result, nodeSlot, raiseTypeError);
}

bool initializeScriptNodeRuntimeViews(se::Object *owner, const ScriptNodeViewOperations &operations,
                                      bool (*raiseTypeError)(const char *)) {
    const Value receiver(owner);
    Value processor, ui;
    if (!operations.createProcessor(owner, processor) ||
        !writeNodeRuntimeProperty(receiver, "_eventProcessor", processor, raiseTypeError) ||
        !invokeNodeViewHook(receiver, "_rememberShellProcessor", "_eventProcessor", raiseTypeError) ||
        !operations.createUIProps(ui)) return false;

    const struct {
        const char *name;
        Value value;
    } defaults[]{
        {"_uiComp", Value::Null},
        {"_opacity", Value(1)},
        {"_localOpacity", Value(1)},
        {"colorDirty", Value(true)},
        {"_uiTransformComp", Value::Null},
        {"_uiSkewComp", Value::Null},
        {"_node", receiver},
    };
    for (const auto &field : defaults) {
        if (!writeNodeRuntimeProperty(ui, field.name, field.value, raiseTypeError)) return false;
    }
    if (!writeNodeRuntimeProperty(receiver, "_uiProps", ui, raiseTypeError)) return false;

    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    Value binding, node, create;
    bool hasFactory = false;
    return captureProperty(global, "jsb", binding) &&
           captureStrictProperty(binding, "Node", node, raiseTypeError) &&
           captureStrictProperty(node, "_createUIComponent", create, raiseTypeError) &&
           slotTruthy(create, hasFactory) &&
           (!hasFactory || operations.installUIAccessor(owner)) &&
           operations.installTransforms(owner) && publishNodeSharedViews(receiver, raiseTypeError) &&
           invokeNodeViewHook(receiver, "_rememberShellViews", nullptr, raiseTypeError);
}

namespace {
bool initializeScriptNodeFields(const Value &owner) {
    const auto &operations = accessors.scriptNodeOperations;
    const auto raiseTypeError = operations.raiseTypeError;
    operations.prepareOwner(owner.toObject());
    const auto write = [&](const char *name, const Value &value) {
        return writeNodeRuntimeProperty(owner, name, value, raiseTypeError);
    };
    se::HandleObject refs(se::Object::createPlainObject());
    se::HandleObject extras(se::Object::createPlainObject());
    if (!refs || !extras || !extras->defineOwnProperty("editorOnly", Value(true)) ||
        !write("__nativeRefs", Value(refs)) || !write("_parentRef", Value::Null) ||
        !write("__jsb_ref_id", Value::Undefined) || !write("_iN$t", Value::Null) ||
        !write("__editorExtras__", Value(extras))) return false;

    Value game, cloning;
    bool absent = false;
    bool isCloning = false;
    if (!captureProperty(accessors.scriptNodeLegacy, "game", game) || !FieldRules{}.nullish(game, absent) ||
        (!absent && (!captureStrictProperty(game, "_isCloning", cloning, raiseTypeError) ||
                     !slotTruthy(cloning, isCloning)))) return false;
    if (isCloning) {
        se::HandleObject components(se::Object::createArrayObject(0));
        if (!components || !write("_components", Value(components))) return false;
    }
    if (!operations.initializeViews(owner.toObject())) return false;

    Value method, scene;
    bool nativeScene = false;
    if (!readProperty(owner, "getScene", method) || !operations.resolveScene(owner.toObject(), method, scene, nativeScene)) return false;
    if (nativeScene) {
        if (!write("_scene", scene)) return false;
    } else {
        if (!method.isObject() || !method.toObject()->isFunction()) return raiseTypeError("Node runtime method is not callable");
        se::HandleObject args(se::Object::createArrayObject(0));
        Value receiver, slot;
        if (!args || !makeValueSlot(owner, receiver) || !captureInvocation(method, receiver, Value(args), slot) ||
            !writeStrictProperty(receiver, "_scene", slot, raiseTypeError)) return false;
    }
    if (!write("_prefab", Value::Null) || !write("_originalSceneId", Value(""))) return false;
    se::HandleObject children(se::Object::createArrayObject(0));
    return children && write("_children", Value(children)) && write("_registeredNodeEventTypeMask", Value(0));
}

bool applyScriptNodeShell(se::State &state) {
    const auto &args = state.args();
    Value receiver;
    if (args.size() == 3 && args[2].isObject() && readAccessorReceiver(args[2], receiver)) {
        initializeScriptNodeFields(receiver);
    }
    return true; // Preserve a pending script exception.
}
SE_BIND_FUNC(applyScriptNodeShell)

bool constructScriptNodeShell(se::State &state) {
    const auto &args = state.args();
    se::HandleObject empty(se::Object::createArrayObject(0));
    if (args.size() == 3 && empty &&
        accessors.reflectConstruct.toObject()->call({args[0], Value(empty), args[2]}, nullptr, &state.rval()) &&
        state.rval().isObject()) {
        initializeScriptNodeFields(state.rval());
    }
    return true; // The allocated receiver is the implicit constructor result.
}
SE_BIND_FUNC(constructScriptNodeShell)

bool createNodeShellProxy(se::Object *callbacks, uint32_t length, Value &result) {
    Value target, prototype, apply, construct, handler;
    if (!callbacks->defineFunction("target", _SE(emptyShellTarget)) || !getFunction(callbacks, "target", target) ||
        !getFunction(callbacks, "apply", apply) || !getFunction(callbacks, "construct", construct) ||
        !readProperty(target, "prototype", prototype) ||
        !target.toObject()->defineOwnProperty("name", Value(""), false, false, true) ||
        !target.toObject()->defineOwnProperty("length", Value(length), false, false, true) ||
        !createStrictSetterHandler(apply, handler) || !handler.toObject()->defineOwnProperty("construct", construct)) return false;
    se::HandleObject proxy(se::Object::createObjectWithConstructor(accessors.proxy.toObject(), {target, handler}));
    if (!proxy || !prototype.toObject()->defineOwnProperty("constructor", Value(proxy), true, false, true)) return false;
    result.setObject(proxy, true);
    return true;
}

bool initializeScriptSceneFields(const Value &owner, const Value &arguments) {
    const auto raise = accessors.raiseSceneShellTypeError;
    Value prototype, constructor, applySlot, apply;
    if (!captureProperty(accessors.sceneNodeClass, "prototype", prototype) ||
        !captureStrictProperty(prototype, "_ctor", constructor, raise) ||
        !captureStrictProperty(constructor, "apply", applySlot, raise) ||
        !applySlot.toObject()->getArrayElement(0, &apply)) return false;
    if (!apply.isObject() || !apply.toObject()->isFunction()) return raise("Node runtime method is not callable");
    if (apply.toObject()->strictEquals(accessors.functionApply.toObject())) {
        Value target;
        if (!constructor.toObject()->getArrayElement(0, &target) || !target.isObject() || !target.toObject()->isFunction())
            return raise("Node runtime method is not callable");
        if (!accessors.reflectApply.toObject()->call({target, owner, arguments}, nullptr)) return false;
    } else {
        se::HandleObject inputs(se::Object::createArrayObject(2));
        Value originalArguments, invocation;
        // The legacy override receives the Scene function's strict Arguments object.
        if (!inputs || !accessors.reflectApply.toObject()->call({accessors.sceneArguments, Value::Undefined, arguments}, nullptr, &originalArguments) ||
            !inputs->defineOwnProperty("0", owner) || !inputs->defineOwnProperty("1", originalArguments) ||
            !makeStrictCall(apply, constructor, Value(inputs), invocation) ||
            !accessors.reflectApply.toObject()->call({accessors.reflectApply, Value::Undefined, invocation}, nullptr)) return false;
    }
    return writeNodeRuntimeProperty(owner, "_inited", Value(false), raise) &&
           writeNodeRuntimeProperty(owner, "_renderSceneInternal", Value::Null, raise) &&
           writeNodeRuntimeProperty(owner, "_globalRef", Value::Null, raise) &&
           writeNodeRuntimeProperty(owner, "_prefabSyncedInLiveReload", Value(false), raise);
}

bool applyScriptSceneShell(se::State &state) {
    const auto &args = state.args();
    Value receiver, arguments;
    if (args.size() == 3 && args[2].isObject() && readAccessorReceiver(args[2], receiver) &&
        args[2].toObject()->getArrayElement(2, &arguments)) {
        initializeScriptSceneFields(receiver, arguments);
    }
    return true; // Preserve a pending script exception.
}
SE_BIND_FUNC(applyScriptSceneShell)

bool constructScriptSceneShell(se::State &state) {
    const auto &args = state.args();
    se::HandleObject empty(se::Object::createArrayObject(0));
    if (args.size() == 3 && empty &&
        accessors.reflectConstruct.toObject()->call({args[0], Value(empty), args[2]}, nullptr, &state.rval()) &&
        state.rval().isObject()) {
        initializeScriptSceneFields(state.rval(), args[1]);
    }
    return true;
}
SE_BIND_FUNC(constructScriptSceneShell)
} // namespace

bool createScriptNodeShellConstructor(const Value &legacy, const ScriptNodeShellOperations &operations, Value &result) {
    se::HandleObject callbacks(se::Object::createPlainObject());
    if (!callbacks || !callbacks->defineFunction("apply", _SE(applyScriptNodeShell)) ||
        !callbacks->defineFunction("construct", _SE(constructScriptNodeShell)) ||
        !createNodeShellProxy(callbacks, 1, result)) return false;
    accessors.scriptNodeLegacy = legacy;
    accessors.scriptNodeOperations = operations;
    return true;
}

bool installScriptSceneShellConstructor(const Value &prototype, const Value &descriptors,
                                        const Value &nodeClass, bool (*raiseTypeError)(const char *)) {
    Value selected;
    if (!selectComponentMember(prototype, descriptors, "_ctor", "value", selected)) return false;
    if (!selected.isObject()) return true;
    se::HandleObject callbacks(se::Object::createPlainObject());
    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    Value function, functionPrototype, replacement, defined;
    constexpr char makeArguments[] = "(function () { 'use strict'; return arguments; })";
    if (!callbacks || !getFunction(global.toObject(), "Function", function) || !readProperty(function, "prototype", functionPrototype) ||
        !functionPrototype.isObject() || !getFunction(functionPrototype.toObject(), "apply", accessors.functionApply) ||
        !se::ScriptEngine::getInstance()->evalString(makeArguments, 0, &accessors.sceneArguments, "jsb/scene-shell-arguments.js") ||
        !callbacks->defineFunction("apply", _SE(applyScriptSceneShell)) ||
        !callbacks->defineFunction("construct", _SE(constructScriptSceneShell)) ||
        !createNodeShellProxy(callbacks, 0, replacement) ||
        !selected.toObject()->defineOwnProperty("value", replacement)) return false;
    accessors.sceneNodeClass = nodeClass;
    accessors.raiseSceneShellTypeError = raiseTypeError;
    return accessors.reflectDefine.toObject()->call({prototype, Value("_ctor"), selected}, nullptr, &defined) &&
           defined.isBoolean() && defined.toBoolean();
}

namespace {
bool prepareSceneViewGetter(se::State &state) {
    const auto &args = state.args();
    const auto raise = accessors.raiseSceneShellTypeError;
    se::HandleObject empty(se::Object::createArrayObject(0));
    Value owner, receiver, result;
    if (args.size() != 4 || !empty || !readAccessorReceiver(args[3], owner) || !makeValueSlot(owner, receiver)) return false;
    if (args[0].toBoolean()) {
        constexpr auto field = "_renderSceneInternal";
        Value cached;
        bool present = false;
        if (!captureProperty(owner, field, cached) || !slotTruthy(cached, present)) return false;
        if (!present) {
            Value view;
            if (!captureNamedInvocation(receiver, "getRenderScene", Value(empty), view, raise) ||
                !writeStrictProperty(receiver, field, view, raise)) return false;
        }
        if (!captureProperty(owner, field, result)) return false;
    } else if (!captureNamedInvocation(receiver, "getSceneGlobals", Value(empty), result, raise)) {
        return false;
    }
    return projectSlotValue(accessors.reflectGet, result, state.rval());
}
SE_BIND_FUNC(prepareSceneViewGetter)

bool writeSceneGlobals(se::State &state) {
    const auto &args = state.args();
    const auto raise = accessors.raiseSceneShellTypeError;
    Value owner, receiver, arguments, raw, discarded;
    return args.size() == 3 && readAccessorReceiver(args[2], owner) && makeValueSlot(owner, receiver) &&
           args[2].toObject()->getArrayElement(2, &arguments) && firstSetterArgument(arguments, raw) &&
           writeStrictProperty(receiver, "_globalRef", raw, raise) &&
           captureNamedInvocation(receiver, "setSceneGlobals", raw, discarded, raise);
}
SE_BIND_FUNC(writeSceneGlobals)
} // namespace

bool installScriptSceneViewAccessors(const Value &prototype, const Value &descriptors,
                                     bool (*raiseTypeError)(const char *)) {
    accessors.raiseSceneShellTypeError = raiseTypeError;
    se::HandleObject callbacks(se::Object::createPlainObject());
    Value read, write;
    if (!callbacks || !callbacks->defineFunction("get", _SE(prepareSceneViewGetter)) ||
        !callbacks->defineFunction("set", _SE(writeSceneGlobals)) ||
        !getFunction(callbacks, "get", read) || !getFunction(callbacks, "set", write)) return false;
    const struct {
        const char *name;
        bool render;
        bool writable;
    } views[]{
        {"_globals", false, true},
        {"globals", false, false},
        {"_renderScene", true, false},
        {"renderScene", true, false},
    };
    for (const auto &view : views) {
        Value current, expected;
        if (!selectComponentMember(prototype, descriptors, view.name, "get", current, &expected)) return false;
        if (!current.isObject()) continue;
        Value reader, handler, getter, defined;
        if (!accessors.bind.toObject()->call({Value::Undefined, Value(view.render)}, read.toObject(), &reader) ||
            !createProjectedGetterHandler(reader, handler) || !instantiateStateGetter(handler, "get", getter) ||
            !current.toObject()->defineOwnProperty("get", getter)) return false;
        if (view.writable) {
            bool matches = false;
            if (!matchesComponentSlot(expected, current, "set", matches)) return false;
            if (matches) {
                Value setterHandler, setter;
                if (!createStrictSetterHandler(write, setterHandler) || !instantiateStateSetter(setterHandler, setter) ||
                    !current.toObject()->defineOwnProperty("set", setter)) return false;
            }
        }
        if (!accessors.reflectDefine.toObject()->call({prototype, Value(view.name), current}, nullptr, &defined) ||
            !defined.isBoolean() || !defined.toBoolean()) return false;
    }
    return true;
}

bool createFieldDestructor(bool strictReceiver, bool (*raiseTypeError)(const char *), Value &result) {
    accessors.raiseFieldTypeError = raiseTypeError;
    se::HandleObject callbacks(se::Object::createPlainObject());
    Value callback, bound, handler;
    return callbacks && callbacks->defineFunction("destruct", _SE(dispatchFieldDestructor)) &&
           getFunction(callbacks, "destruct", callback) &&
           accessors.bind.toObject()->call({Value::Undefined, Value(strictReceiver)}, callback.toObject(), &bound) &&
           createStrictSetterHandler(bound, handler) && instantiateStateGetter(handler, "_destruct", result);
}

bool installObjectFieldDestructor(const Value &prototype, const Value &descriptors,
                                  bool (*raiseTypeError)(const char *)) {
    Value descriptor;
    if (!selectComponentMember(prototype, descriptors, "_destruct", "value", descriptor)) return false;
    if (!descriptor.isObject()) return true;
    Value method, defined;
    return createFieldDestructor(true, raiseTypeError, method) &&
           descriptor.toObject()->defineOwnProperty("value", method) &&
           accessors.reflectDefine.toObject()->call({prototype, Value("_destruct"), descriptor}, nullptr, &defined) &&
           defined.isBoolean() && defined.toBoolean();
}

bool createFieldCleanupExecutor(const Value &plan, bool enumerate, Value &result) {
    se::HandleObject callbacks(se::Object::createPlainObject());
    Value apply, construct, target, handler, applied, constructed, prototype;
    const se::ValueArray arguments{Value::Undefined, plan};
    if (!callbacks || !callbacks->defineFunction("apply", enumerate ? _SE(callEnumeratedFieldCleanup) : _SE(callFieldCleanupPlan)) ||
        !getFunction(callbacks, "apply", apply) ||
        !accessors.bind.toObject()->call(arguments, apply.toObject(), &applied) ||
        !accessors.create.toObject()->call({Value::Null}, nullptr, &handler) ||
        !handler.toObject()->defineOwnProperty("apply", applied)) return false;
    if (enumerate) return instantiateStateGetter(handler, "", result, 1);
    if (!callbacks->defineFunction("construct", _SE(constructFieldCleanupPlan)) ||
        !callbacks->defineFunction("target", _SE(emptyShellTarget)) ||
        !getFunction(callbacks, "construct", construct) ||
        !getFunction(callbacks, "target", target) ||
        !target.toObject()->defineOwnProperty("name", Value("anonymous"), false, false, true) ||
        !target.toObject()->defineOwnProperty("length", Value(1), false, false, true) ||
        !accessors.bind.toObject()->call(arguments, construct.toObject(), &constructed) ||
        !handler.toObject()->defineOwnProperty("construct", constructed) ||
        !readProperty(target, "prototype", prototype) || !prototype.isObject()) return false;
    se::HandleObject proxy(se::Object::createObjectWithConstructor(accessors.proxy.toObject(), {target, handler}));
    if (!proxy || !prototype.toObject()->defineOwnProperty("constructor", Value(proxy), true, false, true)) return false;
    result.setObject(proxy, true);
    return true;
}

bool getComponentClassName(const Value &input, Value &result, bool (*raiseTypeError)(const char *)) {
    return captureClassName(input, result, raiseTypeError);
}

bool installComponentUuidGetter(const Value &prototype, const Value &descriptors) {
    Value installed;
    return installComponentGetter(prototype, descriptors, "uuid", StateGetter::LIFECYCLE, Value("_id"), installed);
}

bool installComponentHierarchyGetter(const Value &prototype, const Value &descriptors) {
    return installComponentGetter(prototype, descriptors, "enabledInHierarchy", StateGetter::HIERARCHY,
                                  Value::Undefined, accessors.hierarchyGetter);
}

bool installComponentLifecycleGetter(const Value &prototype, const Value &descriptors, const char *name, const char *field, Value &installed) {
    return installComponentGetter(prototype, descriptors, name, StateGetter::LIFECYCLE, Value(field), installed);
}

bool isComponentHierarchyGetter(const se::Value &getter) {
    return getter.isObject() && accessors.hierarchyGetter.isObject() &&
           getter.toObject()->strictEquals(accessors.hierarchyGetter.toObject());
}

bool rememberComponentActivation(se::Object *node, bool (*callback)(se::State &)) {
    accessors.activate = callback;
    return getFunction(node, "_componentActivation", accessors.generatedActivation);
}

void configureComponentActivationHooks(const Value &dispatcher, const Value &callerState,
                                       ComponentActivationHook invokeWithCompatibility) {
    accessors.activationDispatcher = dispatcher;
    accessors.activationCallerState = callerState;
    accessors.invokeActivationWithCompatibility = invokeWithCompatibility;
}

static bool canPropagateActivationFailure(bool &direct) {
    direct = false;
    const auto &state = accessors.activationCallerState;
    if (!state.isObject() || state.toObject()->isProxy()) return true;

    // Classify the caller slot without invoking a getter on the success path.
    // Accessors and inherited slots keep the compatibility delivery contract.
    Value descriptor;
    if (!accessors.descriptor.toObject()->call({state, Value("caller")}, nullptr, &descriptor)) return false;
    if (!descriptor.isObject()) return true;
    Value ownsValue;
    if (!accessors.hasOwn.toObject()->call({Value("value")}, descriptor.toObject(), &ownsValue)) return false;
    if (!ownsValue.toBoolean()) return true;
    Value slot;
    bool hasCaller = false;
    if (!captureProperty(descriptor, "value", slot) || !slotTruthy(slot, hasCaller)) return false;
    direct = !hasCaller;
    return true;
}

bool dispatchComponentActivationHook(const Value &dispatcher, const Value &receiver, const char *name,
                                     ComponentActivationHookMode mode, bool &handled) {
    handled = accessors.invokeActivationWithCompatibility && accessors.activationDispatcher.isObject() && dispatcher.isObject() &&
              dispatcher.toObject()->strictEquals(accessors.activationDispatcher.toObject());
    if (!handled) return true;
    bool direct = false;
    if (mode != ComponentActivationHookMode::REPORT_FAILURE && !canPropagateActivationFailure(direct)) return false;
    return direct ? invokeComponentActivationHook(receiver, name, mode, raiseAccessorTypeError)
                  : accessors.invokeActivationWithCompatibility(receiver, name, mode);
}

bool invokeComponentActivationHook(const Value &receiver, const char *name, ComponentActivationHookMode mode,
                                   bool (*raiseTypeError)(const char *)) {
    if (mode == ComponentActivationHookMode::DESTROY) {
        Value slot, converted, flags;
        bool present = false;
        if (!captureProperty(receiver, name, slot) || !slotTruthy(slot, present)) return false;
        if (!present) return true;
        // The getter can mutate the load flag. Only then select the method to call.
        if (!captureProperty(receiver, "_objFlags", slot) ||
            !accessors.reflectApply.toObject()->call({accessors.int32, Value::Undefined, slot}, nullptr, &converted) ||
            !readProperty(converted, "0", flags) || !flags.isNumber()) return false;
        if (!(flags.toInt32() & static_cast<int32_t>(CCObject::Flags::IS_ON_LOAD_CALLED))) return true;
    }
    return invokeComponentHook(receiver, name, {}, raiseTypeError);
}

bool bindComponentHookReader(const Value &receiver, const Value &name, Value &reader) {
    return accessors.bind.toObject()->call({Value::Undefined, receiver, name}, accessors.frameLookup.toObject(), &reader) &&
           reader.isObject();
}

bool invokeComponentHook(const Value &receiver, const char *name, const se::ValueArray &arguments,
                         bool (*raiseTypeError)(const char *), const Value *reader) {
    Value method;
    if (reader ? !reader->toObject()->call({}, nullptr, &method) : !readProperty(receiver, name, method)) return false;
    if (!method.isObject() || !method.toObject()->isFunction()) {
        return raiseTypeError((ccstd::string("receiver.") + name + " is not a function").c_str());
    }
    return method.toObject()->call(arguments, receiver.toObject());
}

bool deliverComponentActivationError(const Value &state, const Value &thrown,
                                     bool &rethrowOriginal, bool (*raiseTypeError)(const char *)) {
    rethrowOriginal = false;
    Value activation, caller;
    bool hasCaller = false;
    if (!captureProperty(state, "activationState", activation) ||
        !captureStrictProperty(activation, "caller", caller, raiseTypeError) ||
        !slotTruthy(caller, hasCaller)) return false;
    if (!hasCaller) {
        rethrowOriginal = true;
        return true;
    }

    // The first read tests for a caller. A getter can return a different
    // receiver on the second read used for the assignment.
    Value target;
    if (!captureStrictProperty(activation, "caller", caller, raiseTypeError) ||
        !caller.toObject()->getArrayElement(0, &target)) return false;
    if (target.isObject()) {
        se::HandleObject source(se::Object::createPlainObject());
        // Object.assign performs a strict write, including inherited setters
        // and Proxy traps. Copy the descriptor without converting the error.
        return source && copyArgument(thrown, "0", Value(source), "error") &&
               accessors.assign.toObject()->call({target, Value(source)}, nullptr);
    }

    Value undefined(false);
    if (target.isUndefined() &&
        !accessors.reflectApply.toObject()->call({accessors.isUndefined, Value::Undefined, caller}, nullptr, &undefined)) return false;
    if (target.isNull() || undefined.toBoolean()) return raiseTypeError("Cannot convert undefined or null to object");
    return writeStrictProperty(caller, "error", thrown, raiseTypeError);
}

bool reportComponentActivationFailure(const Value &state, const Value &arguments, bool (*raiseTypeError)(const char *)) {
    Value reporter, method;
    if (!readProperty(state, "legacy", reporter) || !readProperty(reporter, "_throw", method)) return false;
    if (!method.isObject() || !method.toObject()->isFunction()) return raiseTypeError("legacyCC._throw is not a function");
    return accessors.reflectApply.toObject()->call({method, reporter, arguments}, nullptr);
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

namespace {
bool createLegacyComponentFlagDescriptor(const Value &state, bool (*raiseTypeError)(const char *), Value &result) {
    accessors.raiseFlagTypeError = raiseTypeError;
    se::HandleObject descriptor(se::Object::createPlainObject());
    Value getter, setter;
    if (!descriptor ||
        !createStateGetter(StateGetter::OBJECT_FLAGS, state, Value::Undefined, getter) ||
        !createStateSetter(ComponentStateProperty::OBJECT_FLAGS, state, Value::Undefined, setter) ||
        !descriptor->defineOwnProperty("configurable", Value(true)) ||
        !descriptor->defineOwnProperty("enumerable", Value(true)) ||
        !descriptor->defineOwnProperty("get", getter) || !descriptor->defineOwnProperty("set", setter)) return false;
    result.setObject(descriptor, true);
    return true;
}
} // namespace

bool installComponentStateProperties(const se::Value &state, const se::Value &receiver,
                                     const ComponentStateOperations &operations) {
    using Property = ComponentStateProperty;
    accessors.stateOperations = &operations;
    const se::Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    const auto call = [&](const se::Value &owner, const se::Value &method, const se::ValueArray &args) {
        if (!method.isObject() || !method.toObject()->isFunction()) return operations.raiseTypeError("Node runtime method is not callable");
        return method.toObject()->call(args, owner.toObject());
    };
    se::Value initial, native, object, define, property;
    if (!readProperty(receiver, "_enabled", initial) || !readProperty(state, "nativeNamespace", native) ||
        !readProperty(native, "Component", native) || !readProperty(native, "prototype", native)) return false;
    if (!native.isObject()) return operations.raiseTypeError("Node runtime component prototype is not an object");
    se::HandleObject descriptors(se::Object::createPlainObject());
    if (!descriptors || !makeStateDescriptor(StateGetter::NODE, Property::NODE, state, native, true, property) ||
        !descriptors->defineOwnProperty("node", property) ||
        !makeStateDescriptor(StateGetter::LOCAL_ENABLED, Property::LOCAL_ENABLED, state, native, true, property) ||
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
                   !createLegacyComponentFlagDescriptor(state, operations.raiseTypeError, property) ||
                   !call(object, define, {receiver, se::Value("_objFlags"), property})) {
            return false;
        }
        if (!readProperty(global, "Object", object) || !readProperty(object, "defineProperty", define) ||
            !makeStateDescriptor(StateGetter::ENABLED, Property::ENABLED, state, Value::Undefined, false, property) ||
            !call(object, define, {receiver, se::Value("enabled"), property})) return false;
    }
    if (!initial.isBoolean() || initial.toBoolean()) return true;
    se::Value written;
    if (!accessors.reflectSet.toObject()->call({receiver, se::Value("_enabled"), se::Value(false)}, nullptr, &written)) return false;
    return (written.isBoolean() && written.toBoolean()) || operations.raiseTypeError("Readonly Node runtime field");
}

bool installBorrowedComponentStateProperties(const Value &state, const Value &receiverSlot,
                                             const ComponentStateOperations &operations) {
    using Property = ComponentStateProperty;
    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    const auto strictRead = [&](const Value &owner, const char *name, Value &result) {
        return captureStrictProperty(owner, name, result, operations.raiseTypeError);
    };
    const auto describe = [&](StateGetter getterKind, Property setterKind, const Value &native,
                              bool enumerable, Value &result) {
        Value getHandler, setHandler, getter, setter;
        return createStateGetterHandler(getterKind, state, native, getHandler) &&
               createStateSetterHandler(setterKind, state, native, setHandler) &&
               instantiateStateGetter(getHandler, "get", getter) && instantiateStateSetter(setHandler, setter) &&
               makeStateDescriptorValue(getter, setter, enumerable, result) &&
               (setterKind != Property::LOCAL_ENABLED ||
                accessors.weakSet.toObject()->call({setter, native}, accessors.localEnabledSetters.toObject()));
    };
    Value object, method;
    const auto lookupDefinition = [&](const char *name) {
        Value slot;
        return captureProperty(global, "Object", object) && strictRead(object, name, slot) &&
               slot.toObject()->getArrayElement(0, &method);
    };
    const auto define = [&](const char *name, const Value &descriptor) {
        if (!method.isObject() || !method.toObject()->isFunction()) return operations.raiseTypeError("Node runtime method is not callable");
        se::HandleObject args(se::Object::createArrayObject(name ? 3 : 2));
        Value call;
        return args && copySlotValue(receiverSlot, Value(args), "0") &&
               (!name || args->defineOwnProperty("1", Value(name))) &&
               args->defineOwnProperty(name ? "2" : "1", descriptor) &&
               makeStrictCall(method, object, Value(args), call) &&
               accessors.reflectApply.toObject()->call({accessors.reflectApply, Value::Undefined, call}, nullptr);
    };
    Value initialSlot, initial, ns, type, nativeSlot, native, property;
    if (!strictRead(receiverSlot, "_enabled", initialSlot) || !initialSlot.toObject()->getArrayElement(0, &initial) ||
        !captureProperty(state, "nativeNamespace", ns) || !strictRead(ns, "Component", type) ||
        !strictRead(type, "prototype", nativeSlot) || !nativeSlot.toObject()->getArrayElement(0, &native)) return false;
    const bool raw = !native.isObject();
    const auto &prototype = raw ? nativeSlot : native;
    se::HandleObject descriptors(se::Object::createPlainObject());
    if (!descriptors || !describe(raw ? StateGetter::RAW_NODE : StateGetter::NODE,
                                  raw ? Property::RAW_NODE : Property::NODE, prototype, true, property) ||
        !descriptors->defineOwnProperty("node", property) ||
        !describe(raw ? StateGetter::RAW_LOCAL_ENABLED : StateGetter::LOCAL_ENABLED,
                  raw ? Property::RAW_LOCAL_ENABLED : Property::LOCAL_ENABLED, prototype, true, property) ||
        !descriptors->defineOwnProperty("_enabled", property) ||
        !lookupDefinition("defineProperties") || !define(nullptr, Value(descriptors))) return false;
    bool activation = false;
    if (!testProperty(state, "nativeActivation", activation)) return false;
    if (activation) {
        bool flags = false;
        if (!testProperty(state, "nativeFlagAccessors", flags)) return false;
        if (flags) {
            Value converted;
            if (!receiverSlot.toObject()->getArrayElement(0, &converted)) return false;
            const auto installed = installComponentFlagProperty(converted);
            if (installed == ComponentFlagInstallResult::NOT_CALLABLE) return operations.raiseTypeError("Node runtime method is not callable");
            if (installed != ComponentFlagInstallResult::INSTALLED) return false;
        } else if (!lookupDefinition("defineProperty") ||
                   !createLegacyComponentFlagDescriptor(state, operations.raiseTypeError, property) ||
                   !define("_objFlags", property)) return false;
        if (!lookupDefinition("defineProperty") || !describe(StateGetter::ENABLED, Property::ENABLED, Value::Undefined, false, property) ||
            !define("enabled", property)) return false;
    }
    if (!initial.isBoolean() || initial.toBoolean()) return true;
    se::HandleObject args(se::Object::createArrayObject(4));
    Value boxed, written;
    if (!args || !accessors.reflectApply.toObject()->call({accessors.box, Value::Undefined, receiverSlot}, nullptr, &boxed) ||
        !args->defineOwnProperty("0", boxed) || !args->defineOwnProperty("1", Value("_enabled")) ||
        !args->defineOwnProperty("2", Value(false)) || !copySlotValue(receiverSlot, Value(args), "3") ||
        !accessors.reflectApply.toObject()->call({accessors.reflectSet, Value::Undefined, Value(args)}, nullptr, &written)) return false;
    return (written.isBoolean() && written.toBoolean()) || operations.raiseTypeError("Readonly Node runtime field");
}

bool clearComponentStateSlot(const Value &state, const Value &classOperations, const Value &slot,
                             bool (*raiseTypeError)(const char *)) {
    Value receiver;
    if (!slot.toObject()->getArrayElement(0, &receiver)) return false;
    if (receiver.isObject() && classOperations.isObject() && state.isObject()) {
        return clearRestoredComponentNode(classOperations, state, receiver);
    }
    Value invocation;
    return makeRestoredStateCall(state, "delete", slot, invocation, raiseTypeError) &&
           accessors.reflectApply.toObject()->call({accessors.reflectApply, Value::Undefined, invocation}, nullptr);
}

namespace {
bool dispatchStateHelper(const Value &arguments, bool install) {
    Value slot, receiver;
    if (!arguments.isObject() || !firstSetterArgument(arguments, slot)) return false;
    const auto &state = *accessors.helperState;
    const auto &operations = *accessors.stateOperations;
    if (!install) return clearComponentStateSlot(state, *accessors.helperClassOperations, slot, operations.raiseTypeError);
    if (!slot.toObject()->getArrayElement(0, &receiver)) return false;
    return receiver.isObject() ? installComponentStateProperties(state, receiver, operations)
                               : installBorrowedComponentStateProperties(state, slot, operations);
}

bool stateHelperTarget(se::State &) { return true; }
SE_BIND_FUNC(stateHelperTarget)

bool applyStateHelper(se::State &state) {
    const auto &args = state.args();
    return args.size() == 4 && dispatchStateHelper(args[3], args[0].toBoolean());
}
SE_BIND_FUNC(applyStateHelper)

bool constructStateHelper(se::State &state) {
    const auto &args = state.args();
    se::HandleObject empty(se::Object::createArrayObject(0));
    // Allocate with newTarget before running the installer, as the ordinary
    // native constructor did before entering its callback.
    return args.size() == 4 && empty &&
           accessors.reflectConstruct.toObject()->call({args[1], Value(empty), args[3]}, nullptr, &state.rval()) &&
           dispatchStateHelper(args[2], args[0].toBoolean());
}
SE_BIND_FUNC(constructStateHelper)
} // namespace

bool installComponentStateHelpers(const Value &packet, const Value &state, const Value &classOperations,
                                  const ComponentStateOperations &operations) {
    accessors.helperState = &state;
    accessors.helperClassOperations = &classOperations;
    accessors.stateOperations = &operations;
    Value functions, apply, construct;
    if (!accessors.create.toObject()->call({Value::Null}, nullptr, &functions) ||
        !functions.toObject()->defineFunction("apply", _SE(applyStateHelper)) ||
        !functions.toObject()->defineFunction("construct", _SE(constructStateHelper)) ||
        !getFunction(functions.toObject(), "apply", apply) || !getFunction(functions.toObject(), "construct", construct)) return false;
    const auto publish = [&](const char *name, bool install) {
        Value target, prototype, handler, applyTrap, constructTrap;
        const se::ValueArray bound{Value::Undefined, Value(install)};
        if (!functions.toObject()->defineFunction(name, _SE(stateHelperTarget)) || !getFunction(functions.toObject(), name, target) ||
            !target.toObject()->defineOwnProperty("name", Value(name), false, false, true) ||
            !target.toObject()->defineOwnProperty("length", Value(1), false, false, true) ||
            !target.toObject()->getProperty("prototype", &prototype) || !prototype.isObject() ||
            !accessors.bind.toObject()->call(bound, apply.toObject(), &applyTrap) ||
            !accessors.bind.toObject()->call(bound, construct.toObject(), &constructTrap) ||
            !accessors.create.toObject()->call({Value::Null}, nullptr, &handler) ||
            !handler.toObject()->defineOwnProperty("apply", applyTrap) ||
            !handler.toObject()->defineOwnProperty("construct", constructTrap)) return false;
        se::HandleObject proxy(se::Object::createObjectWithConstructor(accessors.proxy.toObject(), {target, handler}));
        return proxy && prototype.toObject()->defineOwnProperty("constructor", Value(proxy), true, false, true) &&
               packet.toObject()->defineOwnProperty(name, Value(proxy));
    };
    return publish("installBoundState", true) && publish("clearRestoredNode", false);
}

bool getLocalEnabledSetterPrototype(const Value &setter, Value &prototype) {
    return accessors.weakGet.toObject()->call({setter}, accessors.localEnabledSetters.toObject(), &prototype);
}

bool setLocalComponentEnabled(const se::Value &native, const se::Value &receiver, const se::Value &arguments,
                              bool (*raiseTypeError)(const char *message), const Value *nativeSlot) {
    using se::Value;
    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    Value methodSlot, method, invoker, boolean, reader;
    if (nativeSlot) {
        Value callSlot;
        if (!captureStrictProperty(*nativeSlot, "setEnabled", methodSlot, raiseTypeError) ||
            !methodSlot.toObject()->getArrayElement(0, &method) ||
            !captureStrictProperty(methodSlot, "call", callSlot, raiseTypeError) ||
            !callSlot.toObject()->getArrayElement(0, &invoker)) return false;
    } else {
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
        if (!accessors.captureValue.toObject()->call({reader}, nullptr, &methodSlot) ||
            !methodSlot.toObject()->getArrayElement(0, &method) || !readCall(method, methodSlot, invoker)) return false;
    }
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
                              ComponentAccessorValue &result, bool (*raiseTypeError)(const char *message), const Value *nativeSlot) {
    return readComponentGetter(accessors.localEnabled, native, receiver, result, raiseTypeError, nativeSlot);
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
                      ComponentAccessorValue &result, bool (*raiseTypeError)(const char *message),
                      const Value *nativeSlot) {
    bool found = false;
    if (!readComponentGetter(accessors.node, native, receiver, result, raiseTypeError, nativeSlot) || !nodeValueTruthy(result, found)) return false;
    if (found) return true;
    Value restored, lookup;
    se::HandleObject args(se::Object::createArrayObject(1));
    if (!args || !args->defineOwnProperty("0", receiver)) return false;
    if (nativeSlot) {
        Value invocation;
        if (!makeRestoredStateCall(state, "get", Value(args), invocation, raiseTypeError) ||
            !captureCall(accessors.reflectApply, Value::Undefined, invocation, result.value, raiseTypeError)) return false;
    } else if (!readProperty(state, "restoredNodes", restored) || !readProperty(restored, "get", lookup) ||
               !captureCall(lookup, restored, Value(args), result.value, raiseTypeError)) return false;
    if (!slotTruthy(result.value, found)) return false;
    result.captured = found;
    if (!found) result.value.setNull();
    return true;
}

bool setComponentNode(const Value &state, const Value &native, const Value &receiver,
                      const Value &arguments, bool (*raiseTypeError)(const char *message),
                      bool (*raiseError)(const char *message), const Value *nativeSlot) {
    ComponentAccessorValue owner;
    bool mounted = false;
    if (!readComponentGetter(accessors.node, native, receiver, owner, raiseTypeError, nativeSlot) || !nodeValueTruthy(owner, mounted)) return false;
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
    if (nativeSlot) {
        if (!slotTruthy(arguments, present)) return false;
        se::HandleObject args(se::Object::createArrayObject(present ? 2 : 1));
        Value invocation;
        return args && args->defineOwnProperty("0", receiver) && (!present || copySlotValue(arguments, Value(args), "1")) &&
               makeRestoredStateCall(state, present ? "set" : "delete", Value(args), invocation, raiseTypeError) &&
               accessors.reflectApply.toObject()->call({accessors.reflectApply, Value::Undefined, invocation}, nullptr);
    }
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
