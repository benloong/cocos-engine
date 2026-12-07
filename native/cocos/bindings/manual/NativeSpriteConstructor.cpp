/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeSpriteConstructor.h"
#include "bindings/manual/ScriptValueSlots.h"

#include <string>

#if defined(CC_NATIVE_COMPONENT_API)
    #include "2d/components/Sprite.h"
    #include "bindings/manual/NativeComponentMount.h"
    #include "bindings/manual/jsb_scene_manual.h"

namespace cc::bindings {
namespace {

constexpr char SUBCLASS_MESSAGE[] = " cannot extend native cc.Sprite. Use composition with node.getComponent(Sprite).";

using se::Value;

struct SpriteAccessors {
    Value bind;
    Value describe;
    Value define;
    Value apply;
    Value sameValue;
    Value isUndefined;
    Value raise;
    Value toNumber;
    Value objectValueOf;
    bool (*raisePublicTypeError)(const char *){nullptr};
};

SpriteAccessors spriteAccessors;

struct SpriteFrameAccessors {
    Value get;
    Value box;
    Value capture;
    Value truth;
    Value emptyArguments;
};

SpriteFrameAccessors frame;

struct SpriteFacade {
    Value hasOwn;
    Value set;
};

SpriteFacade facade;
Value materialSlotOperations;

bool copySpriteValue(const Value &source, const char *sourceIndex, const Value &target, const char *targetIndex) {
    Value descriptor, defined;
    return spriteAccessors.describe.toObject()->call({source, Value(sourceIndex)}, nullptr, &descriptor) &&
           spriteAccessors.define.toObject()->call({target, Value(targetIndex), descriptor}, nullptr, &defined) && defined.toBoolean();
}

bool spriteValueIsNullish(const Value &slot, const Value &value, bool &nullish) {
    nullish = value.isNull();
    if (!value.isUndefined()) return true;
    Value result;
    if (!spriteAccessors.apply.toObject()->call({spriteAccessors.isUndefined, Value::Undefined, slot}, nullptr, &result)) return false;
    nullish = result.toBoolean();
    return true;
}

bool getReceiverPropertyArguments(const Value &slot, const char *name, Value &result) {
    Value receiver;
    bool nullish = false;
    if (!slot.toObject()->getArrayElement(0, &receiver) || !spriteValueIsNullish(slot, receiver, nullish)) return false;
    if (nullish) {
        // Object.prototype.valueOf rejects a nullish receiver with the original ToObject error.
        return spriteAccessors.apply.toObject()->call({spriteAccessors.objectValueOf, receiver, frame.emptyArguments}, nullptr);
    }
    Value target = receiver;
    if (!target.isObject() && !spriteAccessors.apply.toObject()->call({frame.box, Value::Undefined, slot}, nullptr, &target)) return false;
    se::HandleObject args(se::Object::createArrayObject(3));
    if (!args || !args->defineOwnProperty("0", target) || !args->defineOwnProperty("1", Value(name)) ||
        !copySpriteValue(slot, "0", Value(args), "2")) return false;
    result.setObject(args, true);
    return true;
}

bool raiseSpriteTypeError(const char *message, bool (*raise)(const char *)) {
    return raise ? raise(message) : spriteAccessors.raise.toObject()->call({Value(message)}, nullptr);
}

bool initializeRendererMaterials(se::Object *global, const Value &reflect, const Value &get, const Value &object,
                                 const Value &create, const Value &describe, const Value &bind, const Value &raise) {
    spriteAccessors.bind = bind;
    spriteAccessors.describe = describe;
    spriteAccessors.raise = raise;
    frame.get = get;
    frame.box = object;
    Value prototype, array, arrayPrototype, map, some, math, boolean;
    se::HandleObject seed(se::Object::createPlainObject());
    se::HandleObject emptyArguments(se::Object::createArrayObject(0));
    se::HandleObject operations(se::Object::createPlainObject());
    if (!seed || !emptyArguments || !operations || !seed->defineOwnProperty("length", Value(1)) ||
        !seed->defineOwnProperty("0", Value::Undefined) ||
        !object.toObject()->getProperty("prototype", &prototype) ||
        !prototype.toObject()->getProperty("valueOf", &spriteAccessors.objectValueOf) ||
        !prototype.toObject()->getProperty("hasOwnProperty", &facade.hasOwn) ||
        !object.toObject()->getProperty("is", &spriteAccessors.sameValue) ||
        !reflect.toObject()->getProperty("defineProperty", &spriteAccessors.define) ||
        !reflect.toObject()->getProperty("apply", &spriteAccessors.apply) ||
        !reflect.toObject()->getProperty("set", &facade.set) ||
        !bind.toObject()->call({Value::Undefined, Value::Undefined}, spriteAccessors.sameValue.toObject(), &spriteAccessors.isUndefined) ||
        !global->getProperty("Array", &array) || !array.toObject()->getProperty("prototype", &arrayPrototype) ||
        !arrayPrototype.toObject()->getProperty("map", &map) || !arrayPrototype.toObject()->getProperty("some", &some) ||
        !bind.toObject()->call({Value(seed)}, map.toObject(), &frame.capture) ||
        !bind.toObject()->call({Value(seed)}, some.toObject(), &frame.truth) ||
        !global->getProperty("Boolean", &boolean) || !global->getProperty("Math", &math) ||
        !math.toObject()->getProperty("min", &spriteAccessors.toNumber) ||
        !operations->defineOwnProperty("get", get) || !operations->defineOwnProperty("set", facade.set) ||
        !operations->defineOwnProperty("apply", spriteAccessors.apply) || !operations->defineOwnProperty("bind", bind) ||
        !operations->defineOwnProperty("box", object) || !operations->defineOwnProperty("create", create) ||
        !operations->defineOwnProperty("capture", frame.capture) || !operations->defineOwnProperty("truth", frame.truth) ||
        !operations->defineOwnProperty("boolean", boolean)) return false;
    frame.emptyArguments.setObject(emptyArguments, true);
    materialSlotOperations.setObject(operations, true);
    return true;
}

bool reject(se::Object *handler, const se::Value &target) {
    se::Value name("");
    if (target.isObject() && !target.toObject()->isProxy()) {
        // An error diagnostic must not invoke a user-defined name getter.
        se::Value describe, descriptor, data;
        if (!handler->getProperty("describe", &describe) ||
            !describe.toObject()->call({target, se::Value("name")}, nullptr, &descriptor)) return false;
        if (descriptor.isObject() && descriptor.toObject()->getProperty("value", &data) && data.isString()) name = data;
    }
    se::Value raise;
    if (!handler->getProperty("raise", &raise)) return false;
    raise.toObject()->call({se::Value(name.toString() + SUBCLASS_MESSAGE)}, nullptr);
    return false;
}

} // namespace

bool dispatchSpriteConstruction(const Value &configuration, const Value &target, const Value &arguments,
                                const Value &newTarget, Value &result) {
    if (!configuration.isObject() || !newTarget.isObject()) return false;
    auto *handler = configuration.toObject();
    se::Value published, construct;
    if (!handler->getProperty("published", &published)) return false;
    if (!newTarget.toObject()->strictEquals(published.toObject())) {
        se::Value get, expected, actual;
        if (!handler->getProperty("reflectGet", &get) || !handler->getProperty("prototype", &expected) ||
            !get.toObject()->call({newTarget, se::Value("prototype")}, nullptr, &actual)) return false;
        if (!actual.isObject() || !actual.toObject()->strictEquals(expected.toObject())) return reject(handler, newTarget);
    }
    // The generated constructor owns allocation and _ctor. An admitted alias
    // has the same prototype. Do not read its prototype a second time.
    return handler->getProperty("constructNative", &construct) &&
           construct.toObject()->call({target, arguments}, nullptr, &result);
}

bool registerSpriteConstructor(se::Object *global) {
    se::Value ns, sprite, prototype, reflect, get, construct, object, create, describe, proxyType, handler, raise;
    if (!global->getProperty("n2d", &ns) || !ns.toObject()->getProperty("Sprite", &sprite) ||
        !sprite.toObject()->getProperty("prototype", &prototype) ||
        !global->getProperty("Reflect", &reflect) || !reflect.toObject()->getProperty("get", &get) ||
        !reflect.toObject()->getProperty("construct", &construct) || !global->getProperty("Object", &object) ||
        !object.toObject()->getProperty("create", &create) || !object.toObject()->getProperty("getOwnPropertyDescriptor", &describe) ||
        !global->getProperty("Proxy", &proxyType) || !create.toObject()->call({se::Value::Null}, nullptr, &handler)) return false;
    // se::throwException creates Error. Keep the public TypeError and its
    // constructor private to this VM. Only rejection executes this function.
    constexpr char raiseTypeError[] = "((TypeError) => message => { throw new TypeError(message); })(TypeError)";
    if (!se::ScriptEngine::getInstance()->evalString(raiseTypeError, 0, &raise, "jsb/sprite-constructor-error.js")) return false;
    auto *traps = handler.toObject();
    se::Value bind, check, constructTrap, callTrap;
    // Capture the SWIG callbacks before the public Sprite constructor is published.
    const auto takeCallback = [&](const char *name, Value &callback) {
        return sprite.toObject()->getProperty(name, &callback) && callback.isObject() &&
               callback.toObject()->isFunction() && sprite.toObject()->deleteProperty(name);
    };
    if (!takeCallback("_dispatchSpriteConstruction", check)) return false;
    if (!traps->defineOwnProperty("prototype", prototype) || !traps->defineOwnProperty("reflectGet", get) ||
        !traps->defineOwnProperty("constructNative", construct) || !traps->defineOwnProperty("describe", describe) ||
        !traps->defineOwnProperty("raise", raise) || !check.toObject()->getProperty("bind", &bind) ||
        !bind.toObject()->call({se::Value::Undefined, handler}, check.toObject(), &constructTrap) ||
        !bind.toObject()->call({se::Value::Undefined, se::Value(SUBCLASS_MESSAGE)}, raise.toObject(), &callTrap) ||
        !traps->defineOwnProperty("construct", constructTrap) || !traps->defineOwnProperty("apply", callTrap)) return false;
    se::HandleObject proxy(se::Object::createObjectWithConstructor(proxyType.toObject(), {sprite, handler}));
    if (!proxy) return false;
    const se::Value published(proxy);
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        materialSlotOperations.setUndefined();
        facade = {};
        frame = {};
        spriteAccessors = {};
    });
    if (!initializeRendererMaterials(global, reflect, get, object, create, describe, bind, raise)) return false;
    return traps->defineOwnProperty("published", published) && prototype.toObject()->setProperty("constructor", published) &&
           ns.toObject()->setProperty("Sprite", published);
}

namespace {
bool readOwnSpriteValue(const Value &descriptor, Value &value) {
    if (!descriptor.isObject()) return true;
    Value own;
    if (!facade.hasOwn.toObject()->call({Value("value")}, descriptor.toObject(), &own)) return false;
    return !own.toBoolean() || descriptor.toObject()->getProperty("value", &value);
}

bool bindSpriteProperty(const Value &owner, const char *name, Value &getter) {
    Value receiver;
    if (!owner.toObject()->getArrayElement(0, &receiver)) return false;
    if (receiver.isObject()) {
        return spriteAccessors.bind.toObject()->call({Value::Undefined, receiver, Value(name), receiver}, frame.get.toObject(), &getter);
    }
    Value args;
    return getReceiverPropertyArguments(owner, name, args) &&
           spriteAccessors.bind.toObject()->call({Value::Undefined, frame.get, Value::Undefined, args}, spriteAccessors.apply.toObject(), &getter);
}

bool captureSpriteProperty(const Value &owner, const char *name, Value &result) {
    Value getter;
    return bindSpriteProperty(owner, name, getter) && frame.capture.toObject()->call({getter}, nullptr, &result);
}

bool spritePropertyTruthy(const Value &owner, const char *name, bool &truthy) {
    Value getter, result;
    if (!bindSpriteProperty(owner, name, getter) || !frame.truth.toObject()->call({getter}, nullptr, &result)) return false;
    truthy = result.toBoolean();
    return true;
}

bool spriteSlotTruthy(const Value &slot, bool &truthy) {
    Value boolean, result;
    if (!materialSlotOperations.toObject()->getProperty("boolean", &boolean) ||
        !spriteAccessors.apply.toObject()->call({boolean, Value::Undefined, slot}, nullptr, &result)) return false;
    truthy = result.toBoolean();
    return true;
}

bool sameSpriteSlots(const Value &left, const Value &right, bool &same) {
    Value a, b, result;
    if (!left.toObject()->getArrayElement(0, &a) || !right.toObject()->getArrayElement(0, &b)) return false;
    if (a.isNumber() && b.isNumber()) {
        same = a.toDouble() == b.toDouble();
        return true;
    }
    if (a.isObject() || b.isObject()) {
        same = a.isObject() && b.isObject() && a.toObject()->strictEquals(b.toObject());
        return true;
    }
    se::HandleObject args(se::Object::createArrayObject(2));
    if (!args || !copySpriteValue(left, "0", Value(args), "0") || !copySpriteValue(right, "0", Value(args), "1") ||
        !spriteAccessors.apply.toObject()->call({spriteAccessors.sameValue, Value::Undefined, Value(args)}, nullptr, &result)) return false;
    same = result.toBoolean();
    return true;
}

bool selectSpriteMethod(const Value &owner, const char *name, Value &method) {
    Value receiver;
    if (!owner.toObject()->getArrayElement(0, &receiver)) return false;
    if (receiver.isObject()) {
        return frame.get.toObject()->call({receiver, Value(name)}, nullptr, &method);
    }
    Value args;
    return getReceiverPropertyArguments(owner, name, args) &&
           spriteAccessors.apply.toObject()->call({frame.get, Value::Undefined, args}, nullptr, &method);
}

bool makeSpriteMethodCall(const Value &owner, const Value &method, const Value &arguments, Value &result, bool (*raise)(const char *) = nullptr) {
    if (!method.isObject() || !method.toObject()->isFunction()) {
        return raiseSpriteTypeError("Node runtime method is not callable", raise);
    }
    se::HandleObject call(se::Object::createArrayObject(3));
    Value receiver;
    if (!call || !owner.toObject()->getArrayElement(0, &receiver) || !call->defineOwnProperty("0", method) ||
        !(receiver.isObject() ? call->defineOwnProperty("1", receiver) : copySpriteValue(owner, "0", Value(call), "1")) ||
        !call->defineOwnProperty("2", arguments)) return false;
    result.setObject(call, true);
    return true;
}

bool invokeSpriteMethod(const Value &call) {
    return spriteAccessors.apply.toObject()->call({spriteAccessors.apply, Value::Undefined, call}, nullptr);
}

bool invokeSpritePublicMethod(const Value &owner, const Value &method, const Value &arguments) {
    if (!method.isObject() || !method.toObject()->isFunction()) {
        return raiseSpriteTypeError("Node runtime method is not callable", spriteAccessors.raisePublicTypeError);
    }
    Value receiver, call;
    if (!owner.toObject()->getArrayElement(0, &receiver)) return false;
    if (receiver.isObject()) return spriteAccessors.apply.toObject()->call({method, receiver, arguments}, nullptr);
    return makeSpriteMethodCall(owner, method, arguments, call, spriteAccessors.raisePublicTypeError) && invokeSpriteMethod(call);
}

bool captureSpritePublicCall(const Value &owner, const Value &method, const Value &arguments, Value &result) {
    if (!method.isObject() || !method.toObject()->isFunction()) {
        return raiseSpriteTypeError("Node runtime method is not callable", spriteAccessors.raisePublicTypeError);
    }
    Value receiver, invoke;
    if (!owner.toObject()->getArrayElement(0, &receiver)) return false;
    if (receiver.isObject()) {
        if (!spriteAccessors.bind.toObject()->call({Value::Undefined, method, receiver, arguments}, spriteAccessors.apply.toObject(), &invoke)) return false;
    } else {
        Value call;
        if (!makeSpriteMethodCall(owner, method, arguments, call, spriteAccessors.raisePublicTypeError) ||
            !spriteAccessors.bind.toObject()->call({Value::Undefined, spriteAccessors.apply, Value::Undefined, call}, spriteAccessors.apply.toObject(), &invoke)) return false;
    }
    return frame.capture.toObject()->call({invoke}, nullptr, &result);
}

bool writeSpriteField(const Value &owner, const char *field, const Value &value, bool (*raise)(const char *) = nullptr) {
    Value receiver, input, result;
    if (!owner.toObject()->getArrayElement(0, &receiver) || !value.toObject()->getArrayElement(0, &input)) return false;
    if (receiver.isObject() && (input.isObject() || input.isNull() || input.isBoolean() || input.isNumber())) {
        return facade.set.toObject()->call({receiver, Value(field), input}, nullptr, &result) &&
               (result.toBoolean() || raiseSpriteTypeError("Readonly Node runtime field", raise));
    }
    se::HandleObject args(se::Object::createArrayObject(4));
    if (!args) return false;
    if (!receiver.isObject()) {
        Value propertyArgs;
        if (!getReceiverPropertyArguments(owner, field, propertyArgs) ||
            !propertyArgs.toObject()->getArrayElement(0, &receiver)) return false;
    }
    if (!args->defineOwnProperty("0", receiver) || !args->defineOwnProperty("1", Value(field)) ||
        !copySpriteValue(value, "0", Value(args), "2") || !copySpriteValue(owner, "0", Value(args), "3") ||
        !spriteAccessors.apply.toObject()->call({facade.set, Value::Undefined, Value(args)}, nullptr, &result)) return false;
    return result.toBoolean() || raiseSpriteTypeError("Readonly Node runtime field", raise);
}

bool spriteSlotIsNullish(const Value &slot, bool &nullish) {
    Value value;
    return slot.toObject()->getArrayElement(0, &value) && spriteValueIsNullish(slot, value, nullish);
}

bool readSpriteNumber(const Value &slot, double &number) {
    Value value;
    if (!slot.toObject()->getArrayElement(0, &value)) return false;
    // A single argument to the saved Math.min performs ToNumber, including
    // valueOf on user objects and the original rejection of Symbol and BigInt.
    if (!value.isNumber() &&
        !spriteAccessors.apply.toObject()->call({spriteAccessors.toNumber, Value::Undefined, slot}, nullptr, &value)) return false;
    number = value.toDouble();
    return true;
}

bool materialIndexBefore(double index, const Value &limit, bool &before) {
    double number = 0;
    if (!readSpriteNumber(limit, number)) return false;
    before = index < number;
    return true;
}

bool selectSpriteBackendMethod(const Value &owner, const char *name, Value &backend, Value &method) {
    return captureSpriteProperty(owner, "_native", backend) && selectSpriteMethod(backend, name, method);
}

bool captureBackendMaterialValue(const Value &owner, const char *name, const Value &args, Value &value) {
    Value backend, method;
    return selectSpriteBackendMethod(owner, name, backend, method) && captureSpritePublicCall(backend, method, args, value);
}

bool restoreSpriteBackendField(const Value &owner, const char *name, const char *field) {
    Value backend, method, argument;
    return selectSpriteBackendMethod(owner, name, backend, method) && captureSpriteProperty(owner, field, argument) &&
           invokeSpritePublicMethod(backend, method, argument);
}

bool setMaterialViewField(const Value &owner, const char *view, const char *key, const Value &value) {
    Value target;
    return captureSpriteProperty(owner, view, target) && writeSpriteField(target, key, value, spriteAccessors.raisePublicTypeError);
}

bool updateMaterialViewSlot(const Value &owner, const char *view, const char *key, const Value &previous,
                            const Value &current, const Value &nullSlot) {
    bool nullish = false, same = false;
    return spriteSlotIsNullish(previous, nullish) && sameSpriteSlots(nullish ? nullSlot : previous, current, same) &&
           (same || setMaterialViewField(owner, view, key, current));
}

bool detachMaterialInstance(const Value &owner, const Value &index, const Value &previous,
                            const Value &current, const Value &nullSlot) {
    bool truthy = false, same = false;
    if (!spriteSlotTruthy(previous, truthy)) return false;
    if (!truthy) return true;
    if (!sameSpriteSlots(previous, current, same)) return false;
    if (same) return true;
    Value previousOwner, previousIndex;
    if (!captureSpriteProperty(previous, "_owner", previousOwner) || !sameSpriteSlots(previousOwner, owner, same)) return false;
    if (!same) return true;
    return captureSpriteProperty(previous, "_subModelIdx", previousIndex) && sameSpriteSlots(previousIndex, index, same) &&
           (!same || writeSpriteField(previous, "_owner", nullSlot, spriteAccessors.raisePublicTypeError));
}

bool attachMaterialInstance(const Value &global, const Value &owner, const Value &index, const Value &current) {
    bool nullish = false, hasParent = false, hasOwner = false;
    if (!spriteSlotIsNullish(current, nullish)) return false;
    if (nullish) return true;
    if (!spritePropertyTruthy(current, "parent", hasParent)) return false;
    if (!hasParent) return true;
    if (!spritePropertyTruthy(current, "_owner", hasOwner)) return false;
    if (hasOwner) return true;
    Value object, assign;
    se::HandleObject fields(se::Object::createPlainObject());
    se::HandleObject args(se::Object::createArrayObject(2));
    return captureSpriteProperty(global, "Object", object) && selectSpriteMethod(object, "assign", assign) && fields && args &&
           copySpriteValue(owner, "0", Value(fields), "_owner") && copySpriteValue(index, "0", Value(fields), "_subModelIdx") &&
           copySpriteValue(current, "0", Value(args), "0") && args->defineOwnProperty("1", Value(fields)) &&
           invokeSpritePublicMethod(object, assign, Value(args));
}

bool syncMaterialViews(const Value &owner) {
    constexpr const char *INSTANCES = "_materialInstances";
    constexpr const char *SHARED = "_materials";
    se::HandleObject globalSlot(se::Object::createArrayObject(1));
    se::HandleObject nullSlot(se::Object::createArrayObject(1));
    se::HandleObject indexSlot(se::Object::createArrayObject(1));
    se::HandleObject maximumArgs(se::Object::createArrayObject(2));
    Value sharedCount, instanceCount, view, current, previous;
    if (!globalSlot || !nullSlot || !indexSlot || !maximumArgs ||
        !globalSlot->defineOwnProperty("0", Value(se::ScriptEngine::getInstance()->getGlobalObject())) ||
        !nullSlot->defineOwnProperty("0", Value::Null) ||
        !captureBackendMaterialValue(owner, "getSharedMaterialCount", frame.emptyArguments, sharedCount) ||
        !captureBackendMaterialValue(owner, "getMaterialInstanceCount", frame.emptyArguments, instanceCount) ||
        !copySpriteValue(instanceCount, "0", Value(maximumArgs), "0")) return false;

    const Value nullValue(nullSlot);
    for (double i = 0;; ++i) {
        Value math, max, length, maximum;
        bool before = false;
        if (!captureSpriteProperty(Value(globalSlot), "Math", math) || !selectSpriteMethod(math, "max", max) ||
            !captureSpriteProperty(owner, INSTANCES, view) || !captureSpriteProperty(view, "length", length) ||
            !copySpriteValue(length, "0", Value(maximumArgs), "1") ||
            !captureSpritePublicCall(math, max, Value(maximumArgs), maximum) || !materialIndexBefore(i, maximum, before)) return false;
        if (!before) break;
        const auto key = std::to_string(static_cast<uint64_t>(i));
        if (!indexSlot->defineOwnProperty("0", Value(i)) || !materialIndexBefore(i, instanceCount, before)) return false;
        current = nullValue;
        if (before && !captureBackendMaterialValue(owner, "getMaterialInstanceSlot", Value(indexSlot), current)) return false;
        if (!captureSpriteProperty(owner, INSTANCES, view) || !captureSpriteProperty(view, key.c_str(), previous) ||
            !detachMaterialInstance(owner, Value(indexSlot), previous, current, Value(nullSlot)) ||
            !updateMaterialViewSlot(owner, INSTANCES, key.c_str(), previous, current, Value(nullSlot))) return false;
    }
    if (!setMaterialViewField(owner, INSTANCES, "length", instanceCount) || !setMaterialViewField(owner, SHARED, "length", sharedCount)) return false;
    for (double i = 0;; ++i) {
        bool before = false;
        if (!materialIndexBefore(i, sharedCount, before)) return false;
        if (!before) break;
        const auto key = std::to_string(static_cast<uint64_t>(i));
        if (!indexSlot->defineOwnProperty("0", Value(i)) ||
            !captureBackendMaterialValue(owner, "getSharedMaterial", Value(indexSlot), current) ||
            !captureSpriteProperty(owner, SHARED, view) || !captureSpriteProperty(view, key.c_str(), previous) ||
            !updateMaterialViewSlot(owner, SHARED, key.c_str(), previous, current, Value(nullSlot))) return false;
    }
    for (double i = 0;; ++i) {
        bool before = false;
        if (!materialIndexBefore(i, instanceCount, before)) return false;
        if (!before) break;
        const auto key = std::to_string(static_cast<uint64_t>(i));
        if (!indexSlot->defineOwnProperty("0", Value(i)) ||
            !captureSpriteProperty(owner, INSTANCES, view) || !captureSpriteProperty(view, key.c_str(), current) ||
            !attachMaterialInstance(Value(globalSlot), owner, Value(indexSlot), current)) return false;
    }
    return true;
}

bool copyMaterialSlots(const Value &owner, const char *name, Value &copy) {
    Value source, slice;
    return captureSpriteProperty(owner, name, source) && selectSpriteMethod(source, "slice", slice) &&
           captureSpritePublicCall(source, slice, frame.emptyArguments, copy);
}

bool bindMaterialViews(const Value &owner) {
    Value shared, instances, length, backend, method, material;
    if (!copyMaterialSlots(owner, "_materials", shared) || !copyMaterialSlots(owner, "_materialInstances", instances) ||
        !restoreSpriteBackendField(owner, "setMaterial", "_customMaterial")) return false;
    for (double i = 0;; ++i) {
        bool before = false;
        if (!captureSpriteProperty(shared, "length", length) || !materialIndexBefore(i, length, before)) return false;
        if (!before) break;
        if (i == 0) {
            bool custom = false;
            if (!spritePropertyTruthy(owner, "_customMaterial", custom)) return false;
            if (custom) continue;
        }
        const auto index = std::to_string(static_cast<uint64_t>(i));
        se::HandleObject arguments(se::Object::createArrayObject(2));
        if (!arguments || !selectSpriteBackendMethod(owner, "setSharedMaterial", backend, method) ||
            !captureSpriteProperty(shared, index.c_str(), material) || !copySpriteValue(material, "0", Value(arguments), "0") ||
            !arguments->defineOwnProperty("1", Value(i)) || !invokeSpritePublicMethod(backend, method, Value(arguments))) return false;
    }
    for (double i = 0;; ++i) {
        bool before = false;
        if (!captureSpriteProperty(instances, "length", length) || !materialIndexBefore(i, length, before)) return false;
        if (!before) break;
        const auto index = std::to_string(static_cast<uint64_t>(i));
        bool present = false;
        if (!spritePropertyTruthy(instances, index.c_str(), present)) return false;
        if (!present) continue;
        se::HandleObject arguments(se::Object::createArrayObject(3));
        if (!arguments || !selectSpriteBackendMethod(owner, "writeMaterialSlot", backend, method) ||
            !captureSpriteProperty(instances, index.c_str(), material) || !arguments->defineOwnProperty("0", Value(false)) ||
            !arguments->defineOwnProperty("1", Value(i)) || !copySpriteValue(material, "0", Value(arguments), "2") ||
            !invokeSpritePublicMethod(backend, method, Value(arguments))) return false;
    }
    return syncMaterialViews(owner);
}

template <class Visitor>
bool visitMaterialSlots(const Value &iterable, Visitor visitor) {
#if defined(CC_NATIVE_DIRECTOR)
    return visitScriptIterable(materialSlotOperations, iterable, visitComponentIteratorValue, spriteAccessors.raisePublicTypeError,
                               &visitor, [](void *data, const Value &value) { return (*static_cast<Visitor *>(data))(value); });
#else
    return false;
#endif
}

bool releaseMaterialViews(const Value &owner) {
    Value shared, instances, bindings;
    se::HandleObject nullOwner(se::Object::createArrayObject(1));
    if (!materialSlotOperations.isObject() || !nullOwner || !nullOwner->defineOwnProperty("0", Value::Null) ||
        !captureSpriteProperty(owner, "_materials", shared) || !captureSpriteProperty(owner, "_materialInstances", instances) ||
        !captureSpriteProperty(owner, "_materialViewBindings", bindings)) return false;
    bool hasBindings = false;
    if (!spriteSlotTruthy(bindings, hasBindings)) return false;
    if (hasBindings) {
        const auto detachView = [&](const char *name, const Value &slots) {
            Value binding, backingSlots;
            bool present = false;
            bool same = false;
            return captureSpriteProperty(bindings, name, binding) && spriteSlotTruthy(binding, present) &&
                   (!present || (captureSpriteProperty(binding, "slots", backingSlots) && sameSpriteSlots(backingSlots, slots, same) &&
                                 (!same || writeSpriteField(binding, "owner", Value(nullOwner), spriteAccessors.raisePublicTypeError))));
        };
        if (!detachView("shared", shared) || !detachView("instances", instances) ||
            !writeSpriteField(owner, "_materialViewBindings", Value(nullOwner), spriteAccessors.raisePublicTypeError)) return false;
    }
    if (!captureSpriteProperty(owner, "_materialInstances", instances) ||
        !visitMaterialSlots(instances, [&](const Value &instance) {
            Value instanceOwner;
            bool present = false, same = false;
            return spriteSlotTruthy(instance, present) &&
                   (!present || (captureSpriteProperty(instance, "_owner", instanceOwner) && sameSpriteSlots(instanceOwner, owner, same) &&
                                 (!same || writeSpriteField(instance, "_owner", Value(nullOwner), spriteAccessors.raisePublicTypeError))));
        })) return false;
    Value backend, method;
    bool absent = false;
    se::HandleObject zero(se::Object::createArrayObject(1));
    if (!zero || !zero->defineOwnProperty("0", Value(0)) ||
        !captureSpriteProperty(owner, "_native", backend) || !spriteSlotIsNullish(backend, absent)) return false;
    if (!absent && (!selectSpriteMethod(backend, "resizeMaterials", method) ||
                    !invokeSpritePublicMethod(backend, method, Value(zero)))) return false;
    return captureSpriteProperty(owner, "_materials", shared) && captureSpriteProperty(owner, "_materialInstances", instances) &&
           writeSpriteField(instances, "length", Value(zero), spriteAccessors.raisePublicTypeError) &&
           writeSpriteField(shared, "length", Value(zero), spriteAccessors.raisePublicTypeError);
}

} // namespace

bool syncRendererMaterialViews(const Value &ownerSlot, bool (*raiseTypeError)(const char *)) {
    spriteAccessors.raisePublicTypeError = raiseTypeError;
    return syncMaterialViews(ownerSlot);
}

bool bindRendererMaterialViews(const Value &ownerSlot, bool (*raiseTypeError)(const char *)) {
    spriteAccessors.raisePublicTypeError = raiseTypeError;
    return bindMaterialViews(ownerSlot);
}

bool releaseRendererMaterialViews(const Value &ownerSlot, bool (*raiseTypeError)(const char *)) {
    spriteAccessors.raisePublicTypeError = raiseTypeError;
    return releaseMaterialViews(ownerSlot);
}

bool synchronizeClonedSprite(const Sprite &sprite, se::Object *source, se::Object *wrapper) {
    // Clone preparation creates the wrapper before copyCloneState runs.
    // Refresh the serialized scalar fields from the finished native clone.
    const Value receiver(wrapper);
    const struct {
        const char *name;
        Value value;
        bool preservePrecision{false};
    } fields[]{
        {"_type", Value(sprite.getType())},
        {"_fillType", Value(sprite.getFillType())},
        {"_fillStart", Value(sprite.getFillStart()), true},
        {"_fillRange", Value(sprite.getFillRange()), true},
        {"_sizeMode", Value(sprite.getSizeMode())},
        {"_isTrimmedMode", Value(sprite.isTrimmed())},
        {"_useGrayscale", Value(sprite.isGrayscale())},
    };
    for (const auto &field : fields) {
        const Value name(field.name);
        Value value = field.value;
        if (source && field.preservePrecision) {
            // Preserve the JS Number when it represents the same native float.
            Value descriptor, original;
            if (!spriteAccessors.describe.toObject()->call({Value(source), name}, nullptr, &descriptor) ||
                !readOwnSpriteValue(descriptor, original)) return false;
            if (original.isNumber() && static_cast<float>(original.toDouble()) == value.toDouble()) value = original;
        }
        Value written;
        if (!facade.set.toObject()->call({receiver, name, value}, nullptr, &written) || !written.toBoolean()) return false;
    }
    return true;
}

} // namespace cc::bindings
#endif
