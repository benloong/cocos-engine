/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeSpriteConstructor.h"
#include "bindings/manual/ScriptValueSlots.h"

#include <cmath>
#include <string>
#include <utility>

#if defined(CC_NATIVE_COMPONENT_API)
    #include "2d/assets/SpriteAtlas.h"
    #include "2d/components/Sprite.h"
    #include "bindings/auto/jsb_assets_auto.h"
    #include "bindings/manual/jsb_conversions.h"
    #include "bindings/manual/jsb_scene_manual.h"

namespace cc::bindings {
namespace {

constexpr char SUBCLASS_MESSAGE[] = " cannot extend native cc.Sprite. Use composition with node.getComponent(Sprite).";

using se::Value;

struct SpriteAccessors {
    Value proxy;
    Value bind;
    Value describe;
    Value define;
    Value apply;
    Value sameValue;
    Value isUndefined;
    Value raise;
    Value getterTarget;
    Value setterTarget;
    Value getterHandler;
    Value setterHandler;
    Value centerGet;
    Value centerSet;
    Value toNumber;
    Value generatedShell;
    bool (*raisePublicTypeError)(const char *){nullptr};
    bool (*missingMath)(){nullptr};
    bool (*warnMissingAtlas)(unsigned){nullptr};
};

SpriteAccessors spriteAccessors;

struct SpriteFrameAccessors {
    Value get;
    Value box;
    Value call;
    Value array;
    Value capture;
    Value truth;
    Value map;
    Value coordinates;
    Value colorIndexes;
    Value colorChannels;
    Value colorGlobal;
    Value emptyArguments;
    Value undefinedArgument;
    Value nullProjection;
    Value getter;
    Value setter;
};

SpriteFrameAccessors frame;

struct SpriteFacade {
    Value create;
    Value construct;
    Value names;
    Value hasOwn;
    Value has;
    Value set;
    Value apply;
    Value projection;
    Value prepare;
    Value invokeConstructor;
};

SpriteFacade facade;
RendererColorViewTypes colorViewTypes;
Value colorViewBindings;
Value colorViewWrites;
Value materialViewBindings;
decltype(&visitScriptIterable) iterateMaterialValues = nullptr;
VisitScriptIteratorValue guardMaterialIterator = nullptr;
RendererCleanupBoundary runSpriteCleanup = nullptr;
const SpriteShellOperations *shellAdapters = nullptr;
Value legacyShellOperations;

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

bool prepareSpriteBackendCall(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 4 || !args[3].isObject()) return false;
    const auto &method = args[0];
    const auto &invocation = args[3];
    Value invoker, receiver, values, reader, target;
    // Resolve apply before reading this.receiver, even when apply is not callable.
    if (!frame.get.toObject()->call({method, Value("apply")}, nullptr, &invoker) ||
        !invocation.toObject()->getArrayElement(1, &receiver) ||
        !invocation.toObject()->getArrayElement(2, &values)) return false;
    if (!receiver.isObject()) {
        se::HandleObject slot(se::Object::createArrayObject(1));
        bool nullish = false;
        if (!slot || !copySpriteValue(invocation, "1", Value(slot), "0") ||
            !spriteValueIsNullish(Value(slot), receiver, nullish)) return false;
        if (nullish) receiver.setObject(se::ScriptEngine::getInstance()->getGlobalObject());
        else if (!spriteAccessors.apply.toObject()->call({frame.box, Value::Undefined, Value(slot)}, nullptr, &receiver)) return false;
    }
    if (!spriteAccessors.bind.toObject()->call({Value::Undefined, receiver, Value("receiver"), receiver}, frame.get.toObject(), &reader) ||
        !frame.capture.toObject()->call({reader}, nullptr, &target)) return false;
    if (!invoker.isObject() || !invoker.toObject()->isFunction()) {
        return spriteAccessors.raise.toObject()->call({Value("Node runtime method is not callable")}, nullptr);
    }
    se::HandleObject call(se::Object::createArrayObject(3));
    if (!call) return false;
    if (invoker.toObject()->strictEquals(facade.apply.toObject())) {
        Value actual;
        if (!target.toObject()->getArrayElement(0, &actual) || !call->defineOwnProperty("0", method) ||
            !(actual.isObject() ? call->defineOwnProperty("1", actual) : copySpriteValue(target, "0", Value(call), "1")) ||
            !call->defineOwnProperty("2", values)) return false;
    } else {
        se::HandleObject arguments(se::Object::createArrayObject(2));
        if (!arguments || !copySpriteValue(target, "0", Value(arguments), "0") ||
            !arguments->defineOwnProperty("1", values) || !call->defineOwnProperty("0", invoker) ||
            !call->defineOwnProperty("1", method) || !call->defineOwnProperty("2", Value(arguments))) return false;
    }
    state.rval().setObject(call, true);
    return true;
}
SE_BIND_FUNC(prepareSpriteBackendCall)

bool constructSpriteCall(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 4) return false;
    Value instance, returned;
    // Let the VM apply newTarget.prototype and the ordinary constructor return rule.
    if (!facade.construct.toObject()->call({args[1], frame.emptyArguments, args[3]}, nullptr, &instance) ||
        !args[0].toObject()->call({args[1], instance, args[2]}, nullptr, &returned)) return false;
    state.rval() = returned.isObject() ? returned : instance;
    return true;
}
SE_BIND_FUNC(constructSpriteCall)

bool emptySpriteCall(se::State &) {
    return true;
}
SE_BIND_FUNC(emptySpriteCall)

bool createEmptySpriteFunction(const char *name, Value &target) {
    Value functions;
    return facade.create.toObject()->call({Value::Null}, nullptr, &functions) &&
           functions.toObject()->defineFunction("target", _SE(emptySpriteCall)) &&
           functions.toObject()->getProperty("target", &target) &&
           target.toObject()->defineOwnProperty("name", Value(name), false, false, true);
}

bool createSpriteCall(const Value &invoke, Value &result, const char *name = "", uint32_t length = 0) {
    Value handler, target, boundConstructor;
    if (!facade.create.toObject()->call({Value::Null}, nullptr, &handler) || !createEmptySpriteFunction(name, target) ||
        (length != 0 && !target.toObject()->defineOwnProperty("length", Value(length), false, false, true)) ||
        !spriteAccessors.bind.toObject()->call({Value::Undefined, invoke}, facade.invokeConstructor.toObject(), &boundConstructor) ||
        !handler.toObject()->defineOwnProperty("apply", invoke) ||
        !handler.toObject()->defineOwnProperty("construct", boundConstructor)) return false;
    se::HandleObject wrapper(se::Object::createObjectWithConstructor(spriteAccessors.proxy.toObject(), {target, handler}));
    if (!wrapper) return false;
    Value prototype;
    if (!target.toObject()->getProperty("prototype", &prototype) ||
        !prototype.toObject()->defineOwnProperty("constructor", Value(wrapper), true, false, true)) return false;
    result.setObject(wrapper, true);
    return true;
}

bool createSpriteBackendCall(const Value &method, Value &result) {
    Value reader, prepare;
    if (!facade.create.toObject()->call({Value::Null}, nullptr, &reader) ||
        !spriteAccessors.bind.toObject()->call({Value::Undefined, method}, facade.prepare.toObject(), &prepare) ||
        !reader.toObject()->defineOwnProperty("apply", prepare)) return false;
    se::HandleObject select(se::Object::createObjectWithConstructor(spriteAccessors.proxy.toObject(), {spriteAccessors.getterTarget, reader}));
    if (!select) return false;
    se::HandleObject invoke(se::Object::createObjectWithConstructor(spriteAccessors.proxy.toObject(), {Value(select), facade.projection}));
    return invoke && createSpriteCall(Value(invoke), result);
}

bool initializeSpriteFacade(const Value &object, const Value &reflect, const Value &create, const Value &construct) {
    Value prototype, callbacks;
    facade.create = create;
    facade.construct = construct;
    return object.toObject()->getProperty("getOwnPropertyNames", &facade.names) &&
           object.toObject()->getProperty("prototype", &prototype) &&
           prototype.toObject()->getProperty("hasOwnProperty", &facade.hasOwn) &&
           reflect.toObject()->getProperty("has", &facade.has) &&
           reflect.toObject()->getProperty("set", &facade.set) &&
           spriteAccessors.bind.toObject()->getProperty("apply", &facade.apply) &&
           create.toObject()->call({Value::Null}, nullptr, &callbacks) &&
           callbacks.toObject()->defineFunction("prepare", _SE(prepareSpriteBackendCall)) &&
           callbacks.toObject()->getProperty("prepare", &facade.prepare) &&
           callbacks.toObject()->defineFunction("construct", _SE(constructSpriteCall)) &&
           callbacks.toObject()->getProperty("construct", &facade.invokeConstructor);
}

bool getFramePropertyArguments(const Value &slot, const char *name, Value &result) {
    Value receiver;
    bool nullish = false;
    if (!slot.toObject()->getArrayElement(0, &receiver) || !spriteValueIsNullish(slot, receiver, nullish)) return false;
    if (nullish) {
        // Object.prototype.valueOf rejects a nullish receiver with the original ToObject error.
        return spriteAccessors.apply.toObject()->call({spriteAccessors.getterTarget, receiver, frame.emptyArguments}, nullptr);
    }
    Value target = receiver;
    if (!target.isObject() && !spriteAccessors.apply.toObject()->call({frame.box, Value::Undefined, slot}, nullptr, &target)) return false;
    se::HandleObject args(se::Object::createArrayObject(3));
    if (!args || !args->defineOwnProperty("0", target) || !args->defineOwnProperty("1", Value(name)) ||
        !copySpriteValue(slot, "0", Value(args), "2")) return false;
    result.setObject(args, true);
    return true;
}

struct FrameBackend {
    Value slot;
    Value receiver;
    Value method;
    bool absent{false};
};

bool raiseSpriteTypeError(const char *message, bool (*raise)(const char *)) {
    return raise ? raise(message) : spriteAccessors.raise.toObject()->call({Value(message)}, nullptr);
}

bool selectFrameBackend(const Value &invocation, const char *name, FrameBackend &backend, bool (*raise)(const char *) = nullptr) {
    Value receiver, reader;
    if (!invocation.toObject()->getArrayElement(1, &receiver)) return false;
    if (receiver.isObject()) {
        if (!spriteAccessors.bind.toObject()->call({Value::Undefined, receiver, Value("_native"), receiver}, frame.get.toObject(), &reader)) return false;
    } else {
        se::HandleObject slot(se::Object::createArrayObject(1));
        Value args;
        if (!slot || !copySpriteValue(invocation, "1", Value(slot), "0") ||
            !getFramePropertyArguments(Value(slot), "_native", args) ||
            !spriteAccessors.bind.toObject()->call({Value::Undefined, frame.get, Value::Undefined, args}, spriteAccessors.apply.toObject(), &reader)) return false;
    }
    if (!frame.capture.toObject()->call({reader}, nullptr, &backend.slot) || !backend.slot.toObject()->getArrayElement(0, &backend.receiver) ||
        !spriteValueIsNullish(backend.slot, backend.receiver, backend.absent)) return false;
    if (backend.absent) return true;
    if (backend.receiver.isObject()) {
        if (!frame.get.toObject()->call({backend.receiver, Value(name)}, nullptr, &backend.method)) return false;
    } else {
        Value args;
        if (!getFramePropertyArguments(backend.slot, name, args) ||
            !spriteAccessors.apply.toObject()->call({frame.get, Value::Undefined, args}, nullptr, &backend.method)) return false;
    }
    return (backend.method.isObject() && backend.method.toObject()->isFunction()) || raiseSpriteTypeError("Node runtime method is not callable", raise);
}

bool frameCallArguments(const FrameBackend &backend, const Value &args, Value &result) {
    se::HandleObject call(se::Object::createArrayObject(3));
    if (!call || !call->defineOwnProperty("0", backend.method) || !copySpriteValue(backend.slot, "0", Value(call), "1") ||
        !call->defineOwnProperty("2", args)) return false;
    result.setObject(call, true);
    return true;
}

bool readSpriteFrame(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 3 || !args[2].isObject()) return false;
    FrameBackend backend;
    Value reader, value, slot;
    if (!selectFrameBackend(args[2], "getFrame", backend)) return false;
    if (!backend.absent) {
        if (backend.receiver.isObject()) {
            if (!spriteAccessors.bind.toObject()->call({Value::Undefined, backend.method, backend.receiver, frame.emptyArguments},
                                                       spriteAccessors.apply.toObject(), &reader)) return false;
        } else {
            Value call;
            if (!frameCallArguments(backend, frame.emptyArguments, call) ||
                !spriteAccessors.bind.toObject()->call({Value::Undefined, spriteAccessors.apply, Value::Undefined, call},
                                                       spriteAccessors.apply.toObject(), &reader)) return false;
        }
        if (!frame.capture.toObject()->call({reader}, nullptr, &slot) || !slot.toObject()->getArrayElement(0, &value) ||
            !spriteValueIsNullish(slot, value, backend.absent)) return false;
    }
    if (backend.absent) {
        state.rval() = frame.nullProjection;
        return true;
    }
    return projectSlotValue(frame.get, slot, state.rval());
}
SE_BIND_FUNC(readSpriteFrame)

bool firstSpriteArgument(const Value &invocation, Value &values) {
    uint32_t length = 0;
    if (!invocation.toObject()->getArrayElement(2, &values) || !values.toObject()->getArrayLength(&length)) return false;
    if (length == 0) values = frame.undefinedArgument;
    if (length > 1) {
        se::HandleObject first(se::Object::createArrayObject(1));
        if (!first || !copySpriteValue(values, "0", Value(first), "0")) return false;
        values.setObject(first, true);
    }
    return true;
}

bool writeSpriteFrame(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 3 || !args[2].isObject()) return false;
    FrameBackend backend;
    Value values, call;
    if (!selectFrameBackend(args[2], "setFrame", backend)) return false;
    if (backend.absent) return true;
    if (!firstSpriteArgument(args[2], values)) return false;
    if (backend.receiver.isObject()) {
        return spriteAccessors.apply.toObject()->call({backend.method, backend.receiver, values}, nullptr);
    }
    return frameCallArguments(backend, values, call) &&
           spriteAccessors.apply.toObject()->call({spriteAccessors.apply, Value::Undefined, call}, nullptr);
}
SE_BIND_FUNC(writeSpriteFrame)

cc::Sprite *boundSprite(const Value &receiver) {
    return cc::Component::cast<cc::Sprite>(boundComponent(receiver));
}

bool readSpriteAtlas(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 3) return false;
    auto *sprite = boundSprite(args[1]);
    if (!sprite) return true;
    auto *asset = sprite->getAtlas();
    if (!asset) {
        state.rval().setNull();
        return true;
    }
    if (auto *wrapper = se::NativePtrToObjectMap::findFirst(asset)) {
        state.rval().setObject(wrapper);
        return true;
    }
    // SpriteAtlas is final and has exactly one generated class.
    return native_ptr_to_seval(asset, __jsb_cc_SpriteAtlas_class, &state.rval()) && state.rval().isObject();
}
SE_BIND_FUNC(readSpriteAtlas)

bool writeSpriteAtlas(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 3 || !args[2].isObject()) return false;
    Value receiver, values;
    // Preserve the receiver in the VM. A Symbol and undefined both become
    // undefined in se::Value, but only nullish receivers use the global object.
    const Value &invocation = args[2];
    if (!invocation.toObject()->getArrayElement(1, &receiver) ||
        !invocation.toObject()->getArrayElement(2, &values) || !values.isObject()) return false;
    if (auto *sprite = boundSprite(receiver)) {
        Value input;
        uint32_t count = 0;
        cc::SpriteAtlas *asset = nullptr;
        if (!values.toObject()->getArrayLength(&count) || (count > 0 && !values.toObject()->getArrayElement(0, &input))) return false;
        if (!sevalue_to_native(input, &asset, nullptr)) return spriteAccessors.raise.toObject()->call({Value("Sprite atlas must be a native SpriteAtlas")}, nullptr);
        sprite->setAtlas(asset);
        return true;
    }
    if (receiver.isUndefined()) {
        Value raw, absent;
        se::HandleObject slot(se::Object::createArrayObject(1));
        if (!slot || !spriteAccessors.describe.toObject()->call({invocation, Value("1")}, nullptr, &raw) ||
            !spriteAccessors.define.toObject()->call({Value(slot), Value("0"), raw}, nullptr, &absent) || !absent.toBoolean() ||
            !spriteAccessors.apply.toObject()->call({spriteAccessors.isUndefined, Value::Undefined, Value(slot)}, nullptr, &absent)) return false;
        if (!absent.toBoolean()) return true;
    } else if (!receiver.isObject() && !receiver.isNull()) {
        // The old callback assigned an own property on a transient primitive wrapper.
        return true;
    }
    if (!receiver.isObject()) receiver.setObject(se::ScriptEngine::getInstance()->getGlobalObject());
    Value descriptor, written;
    if (!spriteAccessors.describe.toObject()->call({values, Value("0")}, nullptr, &descriptor)) return false;
    if (descriptor.isUndefined()) {
        se::HandleObject empty(se::Object::createPlainObject());
        if (!empty || !empty->defineOwnProperty("value", Value::Undefined) || !empty->defineOwnProperty("writable", Value(true)) ||
            !empty->defineOwnProperty("enumerable", Value(true)) || !empty->defineOwnProperty("configurable", Value(true))) return false;
        descriptor.setObject(empty, true);
    }
    return spriteAccessors.define.toObject()->call({receiver, Value("_atlas"), descriptor}, nullptr, &written) && written.toBoolean();
}
SE_BIND_FUNC(writeSpriteAtlas)

bool initializeSpriteAtlasAccessors(se::Object *global, const Value &proxy, const Value &bind, const Value &create,
                                   const Value &describe, const Value &raise) {
    Value object, prototype, reflect, same, writer;
    spriteAccessors.proxy = proxy;
    spriteAccessors.bind = bind;
    spriteAccessors.describe = describe;
    spriteAccessors.raise = raise;
    if (!global->getProperty("Object", &object) || !object.toObject()->getProperty("prototype", &prototype) ||
        !prototype.toObject()->getProperty("valueOf", &spriteAccessors.getterTarget) ||
        !prototype.toObject()->getProperty("isPrototypeOf", &spriteAccessors.setterTarget) ||
        !global->getProperty("Reflect", &reflect) || !reflect.toObject()->getProperty("defineProperty", &spriteAccessors.define) ||
        !reflect.toObject()->getProperty("apply", &spriteAccessors.apply) || !object.toObject()->getProperty("is", &same) ||
        !bind.toObject()->call({Value::Undefined, Value::Undefined}, same.toObject(), &spriteAccessors.isUndefined) ||
        !create.toObject()->call({Value::Null}, nullptr, &spriteAccessors.getterHandler) ||
        !create.toObject()->call({Value::Null}, nullptr, &spriteAccessors.setterHandler) ||
        !create.toObject()->call({Value::Null}, nullptr, &writer) ||
        !spriteAccessors.getterHandler.toObject()->defineFunction("apply", _SE(readSpriteAtlas)) ||
        !writer.toObject()->defineFunction("apply", _SE(writeSpriteAtlas))) return false;
    spriteAccessors.sameValue = same;
    // The inner Proxy supplies the original receiver and setter arguments
    // together without converting their elements at the se boundary.
    se::HandleObject setter(se::Object::createObjectWithConstructor(proxy.toObject(), {spriteAccessors.setterTarget, writer}));
    return setter && spriteAccessors.setterHandler.toObject()->defineOwnProperty("apply", Value(setter));
}

bool createSpriteAccessor(const Value &builtin, const Value &handler, const char *name, Value &result) {
    Value target;
    if (!spriteAccessors.bind.toObject()->call({Value::Undefined}, builtin.toObject(), &target) ||
        !target.toObject()->defineOwnProperty("name", Value(name), false, false, true)) return false;
    se::HandleObject proxy(se::Object::createObjectWithConstructor(spriteAccessors.proxy.toObject(), {target, handler}));
    if (!proxy) return false;
    result.setObject(proxy, true);
    return true;
}

bool createSpritePropertyList(std::initializer_list<const char *> names, Value &list) {
    // Use an array-like object so collection does not consult Array species.
    se::HandleObject entries(se::Object::createPlainObject());
    if (!entries || !entries->defineOwnProperty("length", Value(static_cast<uint32_t>(names.size())))) return false;
    uint32_t index = 0;
    for (const char *name : names) {
        se::HandleObject argument(se::Object::createArrayObject(1));
        const auto key = std::to_string(index++);
        if (!argument || !argument->defineOwnProperty("0", Value(name)) || !entries->defineOwnProperty(key.c_str(), Value(argument))) return false;
    }
    list.setObject(entries, true);
    return true;
}

bool initializeSpriteFrameAccessors(se::Object *global, const Value &get, const Value &box, const Value &create) {
    frame.get = get;
    frame.box = box;
    Value array, prototype, some, reduce, call, reader, writer, getter, setter;
    se::HandleObject seed(se::Object::createPlainObject());
    se::HandleObject emptyArguments(se::Object::createArrayObject(0));
    se::HandleObject undefinedArgument(se::Object::createArrayObject(1));
    se::HandleObject nullValue(se::Object::createArrayObject(1));
    se::HandleObject colorGlobal(se::Object::createArrayObject(1));
    se::HandleObject coordinates(se::Object::createPlainObject());
    se::HandleObject x(se::Object::createArrayObject(1));
    se::HandleObject y(se::Object::createArrayObject(1));
    if (!seed || !emptyArguments || !undefinedArgument || !nullValue || !coordinates || !x || !y ||
        !colorGlobal || !colorGlobal->defineOwnProperty("0", Value(global)) ||
        !seed->defineOwnProperty("length", Value(1)) || !seed->defineOwnProperty("0", Value::Undefined) ||
        !undefinedArgument->defineOwnProperty("0", Value::Undefined) ||
        !nullValue->defineOwnProperty("0", Value::Null) ||
        !x->defineOwnProperty("0", Value("x")) || !y->defineOwnProperty("0", Value("y")) ||
        !coordinates->defineOwnProperty("length", Value(2)) ||
        !coordinates->defineOwnProperty("0", Value(x)) || !coordinates->defineOwnProperty("1", Value(y)) ||
        !createSpritePropertyList({"0", "1", "2", "3"}, frame.colorIndexes) ||
        !createSpritePropertyList({"r", "g", "b", "a"}, frame.colorChannels) ||
        !global->getProperty("Array", &array) || !array.toObject()->getProperty("prototype", &prototype) ||
        !prototype.toObject()->getProperty("map", &frame.map) || !prototype.toObject()->getProperty("some", &some) ||
        !prototype.toObject()->getProperty("reduce", &reduce) ||
        !spriteAccessors.bind.toObject()->getProperty("call", &call) ||
        !spriteAccessors.bind.toObject()->call({Value(seed)}, frame.map.toObject(), &frame.capture) ||
        !spriteAccessors.bind.toObject()->call({Value(seed)}, some.toObject(), &frame.truth) ||
        !projectSlotValue(get, Value(nullValue), frame.nullProjection) ||
        !createCallProjection(spriteAccessors.bind, spriteAccessors.apply, get, call, create, spriteAccessors.proxy, reduce, facade.projection) ||
        !create.toObject()->call({Value::Null}, nullptr, &reader) || !reader.toObject()->defineFunction("apply", _SE(readSpriteFrame)) ||
        !create.toObject()->call({Value::Null}, nullptr, &writer) || !writer.toObject()->defineFunction("apply", _SE(writeSpriteFrame)) ||
        !create.toObject()->call({Value::Null}, nullptr, &getter) || !create.toObject()->call({Value::Null}, nullptr, &setter)) return false;
    frame.emptyArguments.setObject(emptyArguments, true);
    frame.undefinedArgument.setObject(undefinedArgument, true);
    frame.array = array;
    frame.coordinates.setObject(coordinates, true);
    frame.call = call;
    frame.colorGlobal.setObject(colorGlobal, true);
    se::HandleObject prepare(se::Object::createObjectWithConstructor(spriteAccessors.proxy.toObject(), {spriteAccessors.getterTarget, reader}));
    se::HandleObject write(se::Object::createObjectWithConstructor(spriteAccessors.proxy.toObject(), {spriteAccessors.setterTarget, writer}));
    if (!prepare || !write) return false;
    se::HandleObject read(se::Object::createObjectWithConstructor(spriteAccessors.proxy.toObject(), {Value(prepare), facade.projection}));
    return read && getter.toObject()->defineOwnProperty("apply", Value(read)) && setter.toObject()->defineOwnProperty("apply", Value(write)) &&
           createSpriteAccessor(spriteAccessors.getterTarget, getter, "get", frame.getter) &&
           createSpriteAccessor(spriteAccessors.setterTarget, setter, "set", frame.setter);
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
    se::Value bind, check, shell, constructTrap, callTrap;
    // Capture the SWIG callbacks before the public Sprite constructor is published.
    const auto takeCallback = [&](const char *name, Value &callback) {
        return sprite.toObject()->getProperty(name, &callback) && callback.isObject() &&
               callback.toObject()->isFunction() && sprite.toObject()->deleteProperty(name);
    };
    if (!takeCallback("_dispatchSpriteConstruction", check) || !takeCallback("_dispatchSpriteShell", shell)) return false;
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
        shellAdapters = nullptr;
        legacyShellOperations.setUndefined();
        facade = {};
        colorViewTypes = {};
        colorViewBindings.setUndefined();
        colorViewWrites.setUndefined();
        materialViewBindings.setUndefined();
        iterateMaterialValues = nullptr;
        guardMaterialIterator = nullptr;
        runSpriteCleanup = nullptr;
        frame = {};
        spriteAccessors = {};
    });
    spriteAccessors.generatedShell = shell;
    if (!initializeSpriteAtlasAccessors(global, proxyType, bind, create, describe, raise) ||
        !initializeSpriteFrameAccessors(global, get, object, create) ||
        !initializeSpriteFacade(object, reflect, create, construct)) return false;
    // SDKs predating the operations packet use the same shell with captured intrinsics.
    se::HandleObject operations(se::Object::createPlainObject());
    Value boolean, math;
    if (!operations || !global->getProperty("Boolean", &boolean) ||
        !global->getProperty("Math", &math) || !math.toObject()->getProperty("min", &spriteAccessors.toNumber) ||
        !operations->defineOwnProperty("get", get) || !operations->defineOwnProperty("set", facade.set) ||
        !operations->defineOwnProperty("apply", spriteAccessors.apply) || !operations->defineOwnProperty("bind", bind) ||
        !operations->defineOwnProperty("box", object) || !operations->defineOwnProperty("create", create) ||
        !operations->defineOwnProperty("capture", frame.capture) || !operations->defineOwnProperty("truth", frame.truth) ||
        !operations->defineOwnProperty("boolean", boolean)) return false;
    legacyShellOperations.setObject(operations, true);
    return traps->defineOwnProperty("published", published) && prototype.toObject()->setProperty("constructor", published) &&
           ns.toObject()->setProperty("Sprite", published);
}

bool configureSpriteBackendFacade(const Value &calls, const Value &backend) {
    if (!calls.isObject() || !backend.isObject()) return false;
    Value names;
    uint32_t count = 0;
    if (!facade.names.toObject()->call({backend}, nullptr, &names) || !names.toObject()->getArrayLength(&count)) return false;
    for (uint32_t i = 0; i < count; ++i) {
        Value name, descriptor, method, own, wrapper, written;
        if (!names.toObject()->getArrayElement(i, &name) || !frame.get.toObject()->call({backend, name}, nullptr, &descriptor) ||
            !frame.get.toObject()->call({descriptor, Value("value")}, nullptr, &method)) return false;
        if (!method.isObject() || !method.toObject()->isFunction()) continue;
        if (!facade.hasOwn.toObject()->call({name}, calls.toObject(), &own)) return false;
        if (!own.toBoolean()) continue;
        if (!createSpriteBackendCall(method, wrapper) || !facade.set.toObject()->call({calls, name, wrapper}, nullptr, &written)) return false;
        if (!written.toBoolean()) return spriteAccessors.raise.toObject()->call({Value("Readonly Node runtime field")}, nullptr);
    }
    return true;
}

bool createSpriteDescriptor(const Value &getter, const Value &setter, Value &descriptor) {
    se::HandleObject property(se::Object::createPlainObject());
    if (!property || !property->defineOwnProperty("get", getter) || !property->defineOwnProperty("set", setter) ||
        !property->defineOwnProperty("configurable", Value(true)) || !property->defineOwnProperty("enumerable", Value(true))) return false;
    descriptor.setObject(property, true);
    return true;
}

bool createSpriteAtlasDescriptor(Value &descriptor) {
    Value getter, setter;
    return createSpriteAccessor(spriteAccessors.getterTarget, spriteAccessors.getterHandler, "get", getter) &&
           createSpriteAccessor(spriteAccessors.setterTarget, spriteAccessors.setterHandler, "set", setter) &&
           createSpriteDescriptor(getter, setter, descriptor);
}

bool createSpriteFrameDescriptor(Value &descriptor) {
    return createSpriteDescriptor(frame.getter, frame.setter, descriptor);
}

namespace {

bool selectSpriteMethod(const Value &owner, const char *name, Value &method);
bool captureSpriteReceiver(const Value &invocation, Value &owner);
bool writeSpriteField(const Value &owner, const char *field, const Value &value, bool (*raise)(const char *));

struct SpriteShell : ScriptValueSlots {
    SpriteShell(const Value &operations, const SpriteShellOperations &adapters, const Value &receiver, const Value &receiverSlot)
    : ScriptValueSlots(operations.toObject()), adapters(adapters), receiver(receiver), receiverSlot(receiverSlot) {}

    bool read(const Value &owner, const char *name, Value &value) const {
        Value target;
        return propertyTarget(owner, target) && get.toObject()->call({target, Value(name), owner}, nullptr, &value);
    }

    bool invoke(const Value &owner, const Value &method, const se::ValueArray &args, Value *result = nullptr) const {
        if (!method.isObject() || !method.toObject()->isFunction()) return adapters.raiseTypeError("Node runtime method is not callable");
        if (!owner.isObject()) {
            se::HandleObject array(se::Object::createArrayObject(args.size()));
            if (!array) return false;
            for (uint32_t i = 0; i < args.size(); ++i) {
                if (!array->setArrayElement(i, args[i])) return false;
            }
            return apply.toObject()->call({method, owner, Value(array)}, nullptr, result);
        }
        return method.toObject()->call(args, owner.toObject(), result);
    }

    bool write(const Value &owner, const char *name, const Value &value) const {
        Value result;
        return set.toObject()->call({owner, Value(name), value}, nullptr, &result) && written(result);
    }

    bool readReceiver(const char *name, Value &value) const {
        return receiver.isObject() ? read(receiver, name, value) : selectSpriteMethod(receiverSlot, name, value);
    }

    bool writeReceiver(const char *name, const Value &value) const {
        if (receiver.isObject()) return write(receiver, name, value);
        se::HandleObject slot(se::Object::createArrayObject(1));
        return slot && slot->defineOwnProperty("0", value) && writeReceiverSlot(name, Value(slot));
    }

    bool writeReceiverSlot(const char *name, const Value &slot) const {
        return receiver.isObject() ? writeSlot(slot, receiver, name)
                                   : writeSpriteField(receiverSlot, name, slot, adapters.raiseTypeError);
    }

    bool invokeWithReceiver(const Value &owner, const Value &method, const se::ValueArray &rest = {}) const {
        if (receiver.isObject()) {
            se::ValueArray args{receiver};
            for (const auto &arg : rest) {
                args.emplace_back(arg);
            }
            return invoke(owner, method, args);
        }
        if (!method.isObject() || !method.toObject()->isFunction()) return adapters.raiseTypeError("Node runtime method is not callable");
        if (rest.empty()) return apply.toObject()->call({method, owner, receiverSlot}, nullptr);
        se::HandleObject args(se::Object::createArrayObject(rest.size() + 1));
        if (!args || !copySpriteValue(receiverSlot, "0", Value(args), "0")) return false;
        for (uint32_t i = 0; i < rest.size(); ++i) {
            if (!args->setArrayElement(i + 1, rest[i])) return false;
        }
        return apply.toObject()->call({method, owner, Value(args)}, nullptr);
    }

    bool callReceiverMethod(const Value &method) const {
        if (receiver.isObject()) return invoke(receiver, method, {});
        if (!method.isObject() || !method.toObject()->isFunction()) return adapters.raiseTypeError("Node runtime method is not callable");
        se::HandleObject call(se::Object::createArrayObject(3));
        return call && call->defineOwnProperty("0", method) && copySpriteValue(receiverSlot, "0", Value(call), "1") &&
               call->defineOwnProperty("2", frame.emptyArguments) && apply.toObject()->call({apply, Value::Undefined, Value(call)}, nullptr);
    }

    bool assignBorrowed(const Value &object, const Value &assign, const Value &metadata) const {
        Value methods;
        if (!captureField(metadata, "calls", methods)) return false;
        if (!assign.isObject() || !assign.toObject()->isFunction()) return adapters.raiseTypeError("Node runtime method is not callable");
        se::HandleObject args(se::Object::createArrayObject(2));
        return args && copySpriteValue(receiverSlot, "0", Value(args), "0") && copySpriteValue(methods, "0", Value(args), "1") &&
               apply.toObject()->call({assign, object, Value(args)}, nullptr);
    }

    bool captureField(const Value &from, const char *key, Value &slot) const {
        Value target;
        // Field overrides can return script values wider than se::Value.
        return propertyTarget(from, target) && readSlot(target, Value(key), from, slot);
    }

    bool writeSlot(const Value &slot, const Value &owner, const char *field) const {
        Value setter, result;
        return bind.toObject()->call({Value::Undefined, owner, Value(field)}, set.toObject(), &setter) &&
               apply.toObject()->call({setter, Value::Undefined, slot}, nullptr, &result) && written(result);
    }

    bool copyToReceiver(const Value &from, const char *key, const char *field) const {
        Value slot;
        return captureField(from, key, slot) && writeReceiverSlot(field, slot);
    }

    bool written(const Value &result) const {
        return (result.isBoolean() && result.toBoolean()) || adapters.raiseTypeError("Readonly Node runtime field");
    }

    bool test(const Value &owner, const Value &method, const Value &arguments, Value &slot, bool &result) const {
        if (!method.isObject() || !method.toObject()->isFunction()) return adapters.raiseTypeError("Node runtime method is not callable");
        if (!evaluate(apply, {Value::Undefined, method, owner, arguments}, "capture", slot)) return false;
        return slotTruthy(slot, result);
    }

    bool slotTruthy(const Value &slot, bool &result) const {
        Value truth;
        Value boolean;
        if (!function("boolean", boolean) || !apply.toObject()->call({boolean, Value::Undefined, slot}, nullptr, &truth) || !truth.isBoolean()) return false;
        result = truth.toBoolean();
        return true;
    }

    bool createFillCenter(const Value &type, Value &result) const {
        Value parent;
        if (!adapters.getPrototype.toObject()->call({type}, nullptr, &parent)) return false;
        if (parent.isObject() && adapters.valueType.isObject() && parent.toObject()->strictEquals(adapters.valueType.toObject())) {
            Value prototype;
            if (!read(type, "prototype", prototype) ||
                !call("create", {prototype.isObject() ? prototype : adapters.objectPrototype}, &result)) return false;
        } else {
            se::HandleObject empty(se::Object::createArrayObject(0));
            if (!empty || !adapters.construct.toObject()->call({parent, Value(empty), type}, nullptr, &result)) return false;
        }
        return write(result, "x", Value(0)) && write(result, "y", Value(0));
    }

    bool installAtlas(const Value &global) const {
        Value descriptor, object, define;
        return createSpriteAtlasDescriptor(descriptor) &&
               read(global, "Object", object) && read(object, "defineProperty", define) &&
               invokeWithReceiver(object, define, {Value("_atlas"), descriptor});
    }

    bool initializeRenderEntity(const Value &metadata, const Value &type, const Value &entity) const {
        se::HandleObject drawInfo(se::Object::createArrayObject(0));
        Value white, clone, value, native, init;
        if (!drawInfo || !write(entity, "_renderEntityType", Value(0)) || !write(entity, "_dynamicDrawInfoArr", Value(drawInfo)) ||
            !write(entity, "_node", Value::Null) || !write(entity, "_renderTransform", Value::Null) ||
            !write(entity, "_stencilStage", Value(0)) || !write(entity, "_colorDirty", Value(true)) ||
            !write(entity, "_enabled", Value(false)) || !write(entity, "_useLocal", Value(false)) ||
            !write(entity, "_maskMode", Value(0)) || !read(adapters.color, "WHITE", white) ||
            !read(white, "clone", clone) || !invoke(white, clone, {}, &value) || !write(entity, "_color", value) ||
            !captureField(entity, "_nativeObj", native)) return false;
        bool hasNative = false;
        if (!slotTruthy(native, hasNative)) return false;
        if (!hasNative) {
            Value constructor;
            if (!read(metadata, "nativeEntity", constructor) ||
                !adapters.construct.toObject()->call({constructor, type, constructor}, nullptr, &value) ||
                !write(entity, "_nativeObj", value)) return false;
        }
        return writeSlot(type, entity, "_renderEntityType") &&
               read(entity, "initSharedBuffer", init) && invoke(entity, init, {});
    }

    bool installRenderEntity(const Value &global, const Value &info, const Value &metadata) const {
        Value constructor, target, object, create, prototype, native, reflect, construct, type;
        if (!read(metadata, "entity", constructor) || !createEmptySpriteFunction("BoundRenderEntity", target) ||
            !read(global, "Object", object) || !read(object, "create", create) ||
            !read(constructor, "prototype", prototype) || !captureField(info, "entity", native)) return false;
        se::HandleObject descriptor(se::Object::createPlainObject());
        se::HandleObject properties(se::Object::createPlainObject());
        if (!descriptor || !properties || !copySpriteValue(native, "0", Value(descriptor), "value") ||
            !properties->defineOwnProperty("_nativeObj", Value(descriptor)) ||
            !invoke(object, create, {prototype, Value(properties)}, &prototype) || !write(target, "prototype", prototype) ||
            !read(global, "Reflect", reflect) || !read(reflect, "construct", construct) ||
            !captureField(metadata, "type", type)) return false;
        if (!construct.isObject() || !construct.toObject()->strictEquals(adapters.construct.toObject())) {
            if (!construct.isObject() || !construct.toObject()->isFunction()) return adapters.raiseTypeError("Node runtime method is not callable");
            se::HandleObject args(se::Object::createArrayObject(3));
            Value result;
            return args && args->defineOwnProperty("0", constructor) && args->defineOwnProperty("1", type) &&
                   args->defineOwnProperty("2", target) &&
                   evaluate(apply, {Value::Undefined, construct, reflect, Value(args)}, "capture", result) &&
                   writeReceiverSlot("_renderEntity", result);
        }
        Value entity;
        return read(target, "prototype", prototype) &&
               call("create", {prototype.isObject() ? prototype : adapters.objectPrototype}, &entity) &&
               initializeRenderEntity(metadata, type, entity) && writeReceiver("_renderEntity", entity);
    }

    const SpriteShellOperations &adapters;
    const Value &receiver;
    const Value &receiverSlot;
    Value set;
};

bool initializeSpriteShell(const Value &operations, const Value &receiver, const Value &receiverSlot, const Value &metadata,
                           const SpriteShellOperations &adapters) {
    SpriteShell shell(operations, adapters, receiver, receiverSlot);
    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    Value initialized, method, slot, binding, node, info, object, value, facade;
    if (!shell.initialize() || !shell.function("set", shell.set) ||
        !shell.read(metadata, "initialized", initialized) || !shell.read(initialized, "has", method)) return false;
    bool present = false;
    if (!shell.test(initialized, method, receiverSlot, slot, present)) return false;
    if (present) return true;
    if (!shell.read(global, "jsb", binding) || !shell.read(binding, "Node", node) ||
        !shell.read(node, "_componentBindingInfo", method) || !shell.test(node, method, receiverSlot, slot, present)) return false;
    if (!present) {
        return shell.read(global, "Object", object) && shell.read(object, "assign", method) &&
               shell.assignBorrowed(object, method, metadata);
    }
    if (!slot.toObject()->getArrayElement(0, &info) || !shell.read(initialized, "add", method) || !shell.invokeWithReceiver(initialized, method) ||
        !shell.read(global, "Object", object) || !shell.read(object, "create", method) || !shell.read(metadata, "methods", value) ||
        !shell.invoke(object, method, {value}, &facade) || !shell.writeReceiver("_native", facade) ||
        !shell.readReceiver("_native", facade) ||
        !(receiver.isObject() ? shell.write(facade, "receiver", receiver) : shell.writeSlot(receiverSlot, facade, "receiver")) ||
        !shell.copyToReceiver(info, "id", "_id") || !shell.writeReceiver("_objFlags", Value(0)) ||
        !shell.writeReceiver("_name", Value("")) || !shell.writeReceiver("_sceneGetter", Value::Null) ||
        !shell.writeReceiver("__prefab", Value::Null)) return false;
    for (const char *field : {"_materials", "_materialInstances"}) {
        se::HandleObject array(se::Object::createArrayObject(0));
        if (!array || !shell.writeReceiver(field, Value(array))) return false;
    }
    if (!shell.installAtlas(global)) return false;
    for (const char *field : {"_mask", "_atlas", "_customMaterial"}) {
        if (!shell.writeReceiver(field, Value::Null)) return false;
    }
    Value frameDescriptor;
    if (!shell.read(global, "Object", object) || !shell.read(object, "defineProperty", method) || !createSpriteFrameDescriptor(frameDescriptor) ||
        !shell.invokeWithReceiver(object, method, {Value("_spriteFrame"), frameDescriptor}) || !installRendererColorView(receiverSlot) ||
        !shell.copyToReceiver(metadata, "src", "_srcBlendFactor") || !shell.copyToReceiver(metadata, "dst", "_dstBlendFactor")) return false;
    for (const char *field : {"_internalId", "_dirtyVersion", "_instanceMaterialType", "_flagChangedVersion"}) {
        if (!shell.writeReceiver(field, Value(-1))) return false;
    }
    for (const char *field : {"_renderData", "_assembler", "_postAssembler", "_lastParent"}) {
        if (!shell.writeReceiver(field, Value::Null)) return false;
    }
    if (!shell.writeReceiver("_renderFlag", Value(true))) return false;
    for (const auto &field : {std::pair{"fillRange", "_fillRange"}, std::pair{"fillStart", "_fillStart"}, std::pair{"fillType", "_fillType"},
                              std::pair{"type", "_type"}, std::pair{"priority", "_priority"}, std::pair{"sizeMode", "_sizeMode"}}) {
        if (!shell.copyToReceiver(info, field.first, field.second)) return false;
    }
    Value type;
    return shell.writeReceiver("_isTrimmedMode", Value(true)) && shell.writeReceiver("_useGrayscale", Value(false)) &&
           shell.read(metadata, "vec2", type) && shell.createFillCenter(type, value) && shell.writeReceiver("_fillCenter", value) &&
           shell.writeReceiver("_fillCenterView", Value::Null) &&
           shell.installRenderEntity(global, info, metadata) && shell.readReceiver("_bindFillCenter", method) &&
           shell.callReceiverMethod(method) && adapters.installState(receiverSlot);
}

} // namespace

bool dispatchSpriteShell(const Value &metadata, const Value &invocation) {
    if (!invocation.isObject() || !shellAdapters) return false;
    Value operations, receiver, receiverSlot;
    if (!frame.get.toObject()->call({metadata, Value("operations")}, nullptr, &operations) ||
        !captureSpriteReceiver(invocation, receiverSlot) || !receiverSlot.toObject()->getArrayElement(0, &receiver)) return false;
    const auto &selected = receiver.isObject() && operations.isObject() ? operations : legacyShellOperations;
    return initializeSpriteShell(selected, receiver, receiverSlot, metadata, *shellAdapters);
}

namespace {
bool readOwnSpriteValue(const Value &descriptor, Value &value) {
    if (!descriptor.isObject()) return true;
    Value own;
    if (!facade.hasOwn.toObject()->call({Value("value")}, descriptor.toObject(), &own)) return false;
    return !own.toBoolean() || descriptor.toObject()->getProperty("value", &value);
}

bool getReplaceableSpriteMethod(const Value &prototype, const Value &descriptors, const Value &name, Value &current) {
    Value expected, actual, original, selected, configurable;
    if (!frame.get.toObject()->call({descriptors, name}, nullptr, &expected)) return false;
    if (!expected.isObject()) return true;
    if (!spriteAccessors.describe.toObject()->call({prototype, name}, nullptr, &actual) ||
        !readOwnSpriteValue(expected, original) || !readOwnSpriteValue(actual, selected)) return false;
    if (!original.isObject() || !selected.isObject() || !original.toObject()->strictEquals(selected.toObject())) return true;
    if (!actual.toObject()->getProperty("configurable", &configurable)) return false;
    if (configurable.toBoolean()) current = actual;
    return true;
}

bool bindSpriteProperty(const Value &owner, const char *name, Value &getter) {
    Value receiver;
    if (!owner.toObject()->getArrayElement(0, &receiver)) return false;
    if (receiver.isObject()) {
        return spriteAccessors.bind.toObject()->call({Value::Undefined, receiver, Value(name), receiver}, frame.get.toObject(), &getter);
    }
    Value args;
    return getFramePropertyArguments(owner, name, args) &&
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
    if (!legacyShellOperations.toObject()->getProperty("boolean", &boolean) ||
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
    return getFramePropertyArguments(owner, name, args) &&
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
        if (!getFramePropertyArguments(owner, field, propertyArgs) ||
            !propertyArgs.toObject()->getArrayElement(0, &receiver)) return false;
    }
    if (!args->defineOwnProperty("0", receiver) || !args->defineOwnProperty("1", Value(field)) ||
        !copySpriteValue(value, "0", Value(args), "2") || !copySpriteValue(owner, "0", Value(args), "3") ||
        !spriteAccessors.apply.toObject()->call({facade.set, Value::Undefined, Value(args)}, nullptr, &result)) return false;
    return result.toBoolean() || raiseSpriteTypeError("Readonly Node runtime field", raise);
}

bool captureSpriteReceiver(const Value &invocation, Value &owner) {
    se::HandleObject slot(se::Object::createArrayObject(1));
    Value receiver;
    if (!slot || !invocation.toObject()->getArrayElement(1, &receiver) ||
        !(receiver.isObject() ? slot->defineOwnProperty("0", receiver) : copySpriteValue(invocation, "1", Value(slot), "0"))) return false;
    owner.setObject(slot, true);
    return true;
}

bool readSpritePublicField(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 4 || !args[0].isString() || !args[3].isObject()) return false;
    if (args[0].toString().empty()) {
        Value owner, method;
        return captureSpriteReceiver(args[3], owner) && selectSpriteMethod(owner, "_bindFillCenter", method) &&
               makeSpriteMethodCall(owner, method, frame.emptyArguments, state.rval(), spriteAccessors.raisePublicTypeError);
    }
    Value receiver, arguments;
    if (!args[3].toObject()->getArrayElement(1, &receiver)) return false;
    if (receiver.isObject()) {
        if (!frame.array.toObject()->call({receiver, args[0]}, nullptr, &arguments)) return false;
    } else {
        Value owner;
        if (!captureSpriteReceiver(args[3], owner) || !getFramePropertyArguments(owner, args[0].toString().c_str(), arguments)) return false;
    }
    // Let the existing call projection return the lookup result directly to
    // the VM, without converting the property value or reading it again.
    return frame.array.toObject()->call({frame.get, Value::Undefined, arguments}, nullptr, &state.rval());
}
SE_BIND_FUNC(readSpritePublicField)

bool captureSpriteProperties(const Value &value, const Value &list, std::initializer_list<const char *> names, Value &result) {
    Value receiver;
    if (!value.toObject()->getArrayElement(0, &receiver)) return false;
    if (receiver.isObject()) {
        // Reflect.apply ignores the extra map arguments, and Reflect.get
        // defaults the receiver to the input object.
        Value get, apply;
        return spriteAccessors.bind.toObject()->call({Value::Undefined, receiver}, frame.get.toObject(), &get) &&
               spriteAccessors.bind.toObject()->call({Value::Undefined, get, Value::Undefined}, spriteAccessors.apply.toObject(), &apply) &&
               frame.map.toObject()->call({apply}, list.toObject(), &result);
    }

    se::HandleObject values(se::Object::createArrayObject(names.size()));
    if (!values) return false;
    uint32_t index = 0;
    for (const char *name : names) {
        Value slot;
        const auto key = std::to_string(index++);
        if (!captureSpriteProperty(value, name, slot) || !copySpriteValue(slot, "0", Value(values), key.c_str())) return false;
    }
    result.setObject(values, true);
    return true;
}

bool writeSpritePublicCenter(const Value &owner, const Value &value) {
    Value backend, method;
    bool hasBackend = false;
    if (!spritePropertyTruthy(owner, "_native", hasBackend)) return false;
    if (!hasBackend) {
        Value center;
        return captureSpriteProperty(owner, "_fillCenter", center) && selectSpriteMethod(center, "set", method) &&
               invokeSpritePublicMethod(center, method, value);
    }

    // Reread the backend before selecting the method. Coordinate access can
    // throw even when the selected method cannot be called.
    Value arguments;
    return captureSpriteProperty(owner, "_native", backend) && selectSpriteMethod(backend, "setFillCenter", method) &&
           captureSpriteProperties(value, frame.coordinates, {"x", "y"}, arguments) && invokeSpritePublicMethod(backend, method, arguments);
}

bool writeSpritePublicField(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 5 || !args[0].isString() || !args[1].isString() || !args[4].isObject()) return false;
    const auto &invocation = args[4];
    Value owner, value;
    if (!captureSpriteReceiver(invocation, owner) || !firstSpriteArgument(invocation, value)) return false;
    const auto &field = args[0].toString();
    if (field.empty()) return writeSpritePublicCenter(owner, value);
    if (!writeSpriteField(owner, field.c_str(), value, spriteAccessors.raisePublicTypeError)) return false;
    if (field == "_customMaterial") {
        Value method;
        return selectSpriteMethod(owner, "_syncMaterial", method) && invokeSpritePublicMethod(owner, method, frame.emptyArguments);
    }
    const auto &backend = args[1].toString();
    if (backend.empty()) return true;
    FrameBackend selected;
    Value call;
    if (!selectFrameBackend(invocation, backend.c_str(), selected, spriteAccessors.raisePublicTypeError)) return false;
    if (selected.absent) return true;
    if (selected.receiver.isObject()) return spriteAccessors.apply.toObject()->call({selected.method, selected.receiver, value}, nullptr);
    return frameCallArguments(selected, value, call) && invokeSpriteMethod(call);
}
SE_BIND_FUNC(writeSpritePublicField)

bool writeSpritePublicFrame(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 4 || !args[0].isObject() || !args[3].isObject()) return false;
    const auto &setup = args[0];
    const auto &invocation = args[3];
    Value owner, next, previous;
    bool unchanged = false;
    if (!captureSpriteReceiver(invocation, owner) || !firstSpriteArgument(invocation, next) ||
        !captureSpriteProperty(owner, "_spriteFrame", previous) || !sameSpriteSlots(previous, next, unchanged)) return false;
    if (unchanged) return true;

    bool editor = false;
    if (!writeSpriteField(owner, "_spriteFrame", next, spriteAccessors.raisePublicTypeError) || !spritePropertyTruthy(setup, "editor", editor)) return false;
    if (!editor) return true;
    Value node, method, events, event;
    se::HandleObject arguments(se::Object::createArrayObject(2));
    return arguments && captureSpriteProperty(owner, "node", node) && selectSpriteMethod(node, "emit", method) &&
           captureSpriteProperty(setup, "events", events) && captureSpriteProperty(events, "SPRITE_FRAME_CHANGED", event) &&
           copySpriteValue(event, "0", Value(arguments), "0") && copySpriteValue(owner, "0", Value(arguments), "1") &&
           invokeSpritePublicMethod(node, method, Value(arguments));
}
SE_BIND_FUNC(writeSpritePublicFrame)

bool captureSpriteMath(Value &result) {
    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    const Value name("Math");
    Value present, reader;
    if (!facade.has.toObject()->call({global, name}, nullptr, &present)) return false;
    if (!present.toBoolean()) return spriteAccessors.missingMath();
    return spriteAccessors.bind.toObject()->call({Value::Undefined, global, name}, frame.get.toObject(), &reader) &&
           frame.capture.toObject()->call({reader}, nullptr, &result);
}

bool writeSpriteClampedField(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 6 || !args[0].isString() || !args[1].isString() || !args[2].isNumber() || !args[5].isObject()) return false;
    const auto &invocation = args[5];
    const auto &field = args[0].toString();
    Value owner, input, outer, inner, min, max, floor, clamped;
    se::HandleObject maxArgs(se::Object::createArrayObject(2));
    se::HandleObject minArgs(se::Object::createArrayObject(2));
    // Select min before resolving Math again for max. Callability of min
    // is checked only after max has run.
    if (!maxArgs || !minArgs || !captureSpriteReceiver(invocation, owner) || !firstSpriteArgument(invocation, input) ||
        !captureSpriteMath(outer) || !selectSpriteMethod(outer, "min", min) ||
        !captureSpriteMath(inner) || !selectSpriteMethod(inner, "max", max) ||
        !maxArgs->defineOwnProperty("0", args[2]) || !copySpriteValue(input, "0", Value(maxArgs), "1") ||
        !captureSpritePublicCall(inner, max, Value(maxArgs), floor) ||
        !minArgs->defineOwnProperty("0", Value(1)) || !copySpriteValue(floor, "0", Value(minArgs), "1") ||
        !captureSpritePublicCall(outer, min, Value(minArgs), clamped) ||
        !writeSpriteField(owner, field.c_str(), clamped, spriteAccessors.raisePublicTypeError)) return false;

    Value backend, receiver, method, current;
    bool absent = false;
    if (!captureSpriteProperty(owner, "_native", backend) || !backend.toObject()->getArrayElement(0, &receiver) ||
        !spriteValueIsNullish(backend, receiver, absent)) return false;
    return absent || (selectSpriteMethod(backend, args[1].toString().c_str(), method) &&
                      captureSpriteProperty(owner, field.c_str(), current) && invokeSpritePublicMethod(backend, method, current));
}
SE_BIND_FUNC(writeSpriteClampedField)

bool changeSpriteFrameFromAtlas(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 4 || !args[0].isObject() || !args[3].isObject()) return false;
    const auto &setup = args[0];
    const auto &invocation = args[3];
    Value owner, atlas, method, input, next;
    bool hasAtlas = false;
    if (!captureSpriteReceiver(invocation, owner) || !spritePropertyTruthy(owner, "_atlas", hasAtlas)) return false;
    if (hasAtlas) {
        return captureSpriteProperty(owner, "_atlas", atlas) && selectSpriteMethod(atlas, "getSpriteFrame", method) &&
               firstSpriteArgument(invocation, input) && captureSpritePublicCall(atlas, method, input, next) &&
               writeSpriteField(owner, "spriteFrame", next, spriteAccessors.raisePublicTypeError);
    }

    constexpr unsigned MISSING_ATLAS = 16377;
    bool debug = false;
    if (!spritePropertyTruthy(setup, "debug", debug)) return false;
    if (!debug) return spriteAccessors.warnMissingAtlas(MISSING_ATLAS);
    se::HandleObject warning(se::Object::createArrayObject(1));
    return selectSpriteMethod(setup, "warn", method) && warning && warning->defineOwnProperty("0", Value(MISSING_ATLAS)) &&
           invokeSpritePublicMethod(frame.undefinedArgument, method, Value(warning));
}
SE_BIND_FUNC(changeSpriteFrameFromAtlas)

bool changeSpriteMaterialForDefine(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 3 || !args[2].isObject()) return false;
    Value owner, backend, receiver, method;
    bool absent = false;
    if (!captureSpriteReceiver(args[2], owner) || !captureSpriteProperty(owner, "_native", backend) ||
        !backend.toObject()->getArrayElement(0, &receiver) || !spriteValueIsNullish(backend, receiver, absent)) return false;
    return absent || (selectSpriteMethod(backend, "refreshMaterial", method) &&
                      invokeSpritePublicMethod(backend, method, frame.emptyArguments));
}
SE_BIND_FUNC(changeSpriteMaterialForDefine)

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
    return iterateMaterialValues(legacyShellOperations, iterable, guardMaterialIterator, spriteAccessors.raisePublicTypeError,
                                 &visitor, [](void *data, const Value &value) { return (*static_cast<Visitor *>(data))(value); });
}

bool releaseMaterialViews(const Value &owner) {
    Value shared, instances;
    se::HandleObject sources(se::Object::createArrayObject(2));
    se::HandleObject iterable(se::Object::createArrayObject(1));
    se::HandleObject nullOwner(se::Object::createArrayObject(1));
    if (!iterateMaterialValues || !guardMaterialIterator || !legacyShellOperations.isObject() || !sources || !iterable || !nullOwner ||
        !captureSpriteProperty(owner, "_materials", shared) || !captureSpriteProperty(owner, "_materialInstances", instances) ||
        !copySpriteValue(shared, "0", Value(sources), "0") || !copySpriteValue(instances, "0", Value(sources), "1") ||
        !iterable->defineOwnProperty("0", Value(sources)) || !nullOwner->defineOwnProperty("0", Value::Null)) return false;
    if (!visitMaterialSlots(Value(iterable), [&](const Value &slots) {
            Value method, binding;
            bool present = false;
            return selectSpriteMethod(materialViewBindings, "get", method) &&
                   captureSpritePublicCall(materialViewBindings, method, slots, binding) && spriteSlotTruthy(binding, present) &&
                   (!present || writeSpriteField(binding, "owner", Value(nullOwner), spriteAccessors.raisePublicTypeError));
        }) ||
        !captureSpriteProperty(owner, "_materialInstances", instances) ||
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

bool syncSpriteMaterial(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 3 || !args[2].isObject()) return false;
    Value owner, backend, method, material;
    bool installed = false, hasCustomMaterial = false;
    if (!captureSpriteReceiver(args[2], owner) || !spritePropertyTruthy(owner, "_native", installed)) return false;
    if (!installed) return true;
    if (!captureSpriteProperty(owner, "_native", backend) || !selectSpriteMethod(backend, "setMaterial", method) ||
        !captureSpriteProperty(owner, "_customMaterial", material) || !invokeSpritePublicMethod(backend, method, material) ||
        !spritePropertyTruthy(owner, "_customMaterial", hasCustomMaterial)) return false;
    if (!hasCustomMaterial) {
        Value mask;
        bool absent = false;
        if (!captureSpriteProperty(owner, "_mask", mask) || !spriteSlotIsNullish(mask, absent)) return false;
        if (!absent) {
            se::HandleObject maskType(se::Object::createArrayObject(1));
            if (!selectSpriteMethod(mask, "setType", method) || !maskType || !maskType->defineOwnProperty("0", Value(3)) ||
                !invokeSpritePublicMethod(mask, method, Value(maskType))) return false;
        }
    }
    return syncMaterialViews(owner);
}
SE_BIND_FUNC(syncSpriteMaterial)

bool invokeSpriteHook(const Value &owner, const char *name) {
    Value method;
    return selectSpriteMethod(owner, name, method) && invokeSpritePublicMethod(owner, method, frame.emptyArguments);
}

bool restoreSpriteColor(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 3 || !args[2].isObject()) return false;
    Value owner, backend, method;
    bool hasBackend = false;
    if (!captureSpriteReceiver(args[2], owner) || !spritePropertyTruthy(owner, "_native", hasBackend)) return false;
    if (!hasBackend) return true;
    se::HandleObject channels(se::Object::createArrayObject(4));
    if (!channels || !selectSpriteBackendMethod(owner, "setColorRGBA", backend, method)) return false;
    uint32_t index = 0;
    for (const char *channel : {"r", "g", "b", "a"}) {
        Value color, value;
        const auto key = std::to_string(index++);
        if (!captureSpriteProperty(owner, "_color", color) || !captureSpriteProperty(color, channel, value) ||
            !copySpriteValue(value, "0", Value(channels), key.c_str())) return false;
    }
    return invokeSpritePublicMethod(backend, method, Value(channels));
}
SE_BIND_FUNC(restoreSpriteColor)

bool restoreSpriteFrame(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 3 || !args[2].isObject()) return false;
    Value owner, frameValue, backend, method;
    bool hasBackend = false, hasFrame = false;
    if (!captureSpriteReceiver(args[2], owner) || !spritePropertyTruthy(owner, "_native", hasBackend)) return false;
    if (!hasBackend) return true;
    return captureSpriteProperty(owner, "_spriteFrame", frameValue) && spriteSlotTruthy(frameValue, hasFrame) &&
           selectSpriteBackendMethod(owner, hasFrame ? "setFrame" : "clearFrame", backend, method) &&
           invokeSpritePublicMethod(backend, method, hasFrame ? frameValue : frame.emptyArguments);
}
SE_BIND_FUNC(restoreSpriteFrame)

uint32_t colorBitsToUint32(double number) {
    constexpr double RANGE = 4294967296.0;
    if (number >= 0 && number < RANGE) return static_cast<uint32_t>(number);
    if (!std::isfinite(number)) return 0;
    const double remainder = std::fmod(std::trunc(number), RANGE);
    return static_cast<uint32_t>(remainder < 0 ? remainder + RANGE : remainder);
}

bool readColorOwner(const Value &binding, Value &owner, bool &absent) {
    return captureSpriteProperty(binding, "owner", owner) && spriteSlotIsNullish(owner, absent);
}

bool syncPlainColorBytes(const Value &binding, const Value &bits, bool &handled) {
    Value number, object, descriptor, bytes;
    if (!bits.toObject()->getArrayElement(0, &number) || !binding.toObject()->getArrayElement(0, &object)) return false;
    if (!number.isNumber() || !object.isObject() || object.toObject()->isProxy()) return true;
    if (!spriteAccessors.describe.toObject()->call({object, Value("bytes")}, nullptr, &descriptor)) return false;
    if (!descriptor.isObject()) return true;
    Value hasValue;
    if (!facade.hasOwn.toObject()->call({Value("value")}, descriptor.toObject(), &hasValue)) return false;
    if (!hasValue.toBoolean()) return true;
    if (!descriptor.toObject()->getProperty("value", &bytes)) return false;
    if (!bytes.isObject() || !bytes.toObject()->isTypedArray() ||
        bytes.toObject()->getTypedArrayType() != se::Object::TypedArrayType::UINT8_CLAMPED) return true;
    // The own data descriptor and numeric conversion cannot run a hook.
    // Keep the VM's typed-array writes, including detached or shared buffers.
    const uint32_t packed = colorBitsToUint32(number.toDouble());
    for (uint32_t i = 0; i < 4; ++i) {
        Value written;
        if (!facade.set.toObject()->call({bytes, Value(i), Value((packed >> (8 * i)) & 255U)}, nullptr, &written)) return false;
        if (!written.toBoolean()) return raiseSpriteTypeError("Readonly Node runtime coordinate", spriteAccessors.raisePublicTypeError);
    }
    handled = true;
    return true;
}

bool syncColorChannels(const Value &binding) {
    Value owner, backend, method, bits;
    bool absent = false, hasBackend = false;
    if (!readColorOwner(binding, owner, absent)) return false;
    if (absent) return true;
    if (!spritePropertyTruthy(owner, "_native", hasBackend)) return false;
    if (!hasBackend) return true;
    if (!captureSpriteProperty(binding, "owner", owner) || !captureSpriteProperty(owner, "_native", backend) ||
        !selectSpriteMethod(backend, "getColorBits", method) ||
        !captureSpritePublicCall(backend, method, frame.emptyArguments, bits)) return false;
    bool handled = false;
    if (!syncPlainColorBytes(binding, bits, handled)) return false;
    if (handled) return true;
    se::HandleObject channel(se::Object::createArrayObject(1));
    if (!channel) return false;
    for (uint32_t i = 0; i < 4; ++i) {
        Value bytes;
        double value = 0;
        const auto index = std::to_string(i);
        if (!captureSpriteProperty(binding, "bytes", bytes) || !readSpriteNumber(bits, value)) return false;
        const uint32_t packed = colorBitsToUint32(value);
        if (!channel->defineOwnProperty("0", Value((packed >> (8 * i)) & 255U)) ||
            !writeSpriteField(bytes, index.c_str(), Value(channel), spriteAccessors.raisePublicTypeError)) return false;
    }
    return true;
}

bool publishColorChannels(const Value &binding) {
    Value bytes, owner, backend, method;
    bool absent = false;
    if (!captureSpriteProperty(binding, "bytes", bytes) || !readColorOwner(binding, owner, absent)) return false;
    if (absent) return true;
    if (!captureSpriteProperty(owner, "_native", backend) || !spriteSlotIsNullish(backend, absent)) return false;
    if (absent) return true;
    if (!selectSpriteMethod(backend, "setColorRGBA", method)) return false;
    Value channels;
    return captureSpriteProperties(bytes, frame.colorIndexes, {"0", "1", "2", "3"}, channels) &&
           invokeSpritePublicMethod(backend, method, channels);
}

bool writeColorChannels(const Value &binding, const Value &source) {
    Value method, bytes, channels;
    if (!captureSpriteProperty(binding, "bytes", bytes) || !selectSpriteMethod(bytes, "set", method) ||
        !captureSpriteProperties(source, frame.colorChannels, {"r", "g", "b", "a"}, channels)) return false;
    se::HandleObject values(se::Object::createArrayObject(1));
    return values && values->defineOwnProperty("0", channels) &&
           invokeSpritePublicMethod(bytes, method, Value(values)) && publishColorChannels(binding);
}

bool defineRendererColorData(const Value &color, const Value &storage, bool binding) {
    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    se::HandleObject args(se::Object::createArrayObject(3));
    se::HandleObject descriptor(se::Object::createPlainObject());
    se::HandleObject objectSlot(se::Object::createArrayObject(1));
    Value object, method, bytes = storage;
    return args && descriptor && objectSlot && global.toObject()->getProperty("Object", &object) &&
           objectSlot->defineOwnProperty("0", object) && selectSpriteMethod(Value(objectSlot), "defineProperty", method) &&
           (!binding || captureSpriteProperty(storage, "bytes", bytes)) &&
           descriptor->defineOwnProperty("configurable", Value(true)) && descriptor->defineOwnProperty("writable", Value(true)) &&
           copySpriteValue(bytes, "0", Value(descriptor), "value") && copySpriteValue(color, "0", Value(args), "0") &&
           args->defineOwnProperty("1", Value("_data")) && args->defineOwnProperty("2", Value(descriptor)) &&
           invokeSpritePublicMethod(Value(objectSlot), method, Value(args));
}

bool detachColorView(const Value &bindings, const Value &binding, const Value &color) {
    bool present = false;
    if (!spriteSlotTruthy(binding, present)) return false;
    if (!present) return true;
    se::HandleObject nullOwner(se::Object::createArrayObject(1));
    Value method;
    if (!nullOwner || !nullOwner->defineOwnProperty("0", Value::Null) || !syncColorChannels(binding) ||
        !writeSpriteField(binding, "owner", Value(nullOwner), spriteAccessors.raisePublicTypeError) ||
        !defineRendererColorData(color, binding, true)) return false;
    return selectSpriteMethod(bindings, "delete", method) && invokeSpritePublicMethod(bindings, method, color);
}

bool copySpriteArgument(const Value &source, uint32_t index, const Value &target, const char *name) {
    uint32_t count = 0;
    if (!source.toObject()->getArrayLength(&count)) return false;
    if (index >= count) return target.toObject()->defineOwnProperty(name, Value::Undefined);
    const auto key = std::to_string(index);
    return copySpriteValue(source, key.c_str(), target, name);
}

bool captureRestoreCoordinate(const Value &owner, const Value &arguments, uint32_t index, const char *name, Value &coordinate) {
    se::HandleObject slot(se::Object::createArrayObject(1));
    Value value;
    if (!slot || !copySpriteArgument(arguments, index, Value(slot), "0") || !slot->getArrayElement(0, &value)) return false;
    bool missing = false;
    if (value.isUndefined() && !spriteValueIsNullish(Value(slot), value, missing)) return false;
    if (!missing) {
        coordinate.setObject(slot, true);
        return true;
    }
    Value center;
    return captureSpriteProperty(owner, "_fillCenter", center) && captureSpriteProperty(center, name, coordinate);
}

bool restoreSpriteNativeProperties(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 3 || !args[2].isObject()) return false;
    Value owner, arguments, x, y, backend, method;
    if (!captureSpriteReceiver(args[2], owner) || !args[2].toObject()->getArrayElement(2, &arguments) ||
        !captureRestoreCoordinate(owner, arguments, 0, "x", x) || !captureRestoreCoordinate(owner, arguments, 1, "y", y) ||
        !invokeSpriteHook(owner, "_updateColor") || !bindMaterialViews(owner)) return false;
    for (const auto &field : {std::pair{"setTrim", "_isTrimmedMode"}, std::pair{"setGrayscale", "_useGrayscale"},
                              std::pair{"setType", "_type"}, std::pair{"setFillType", "_fillType"},
                              std::pair{"setFillStart", "_fillStart"}, std::pair{"setFillRange", "_fillRange"}}) {
        if (!restoreSpriteBackendField(owner, field.first, field.second)) return false;
    }
    se::HandleObject coordinates(se::Object::createArrayObject(2));
    if (!coordinates || !selectSpriteBackendMethod(owner, "setFillCenter", backend, method) ||
        !copySpriteValue(x, "0", Value(coordinates), "0") || !copySpriteValue(y, "0", Value(coordinates), "1") ||
        !invokeSpritePublicMethod(backend, method, Value(coordinates)) || !invokeSpriteHook(owner, "_bindFillCenter")) return false;
    for (const auto &field : {std::pair{"setSizeMode", "_sizeMode"}, std::pair{"setSrcBlendFactor", "_srcBlendFactor"},
                              std::pair{"setDstBlendFactor", "_dstBlendFactor"}, std::pair{"setPriority", "priority"}}) {
        if (!restoreSpriteBackendField(owner, field.first, field.second)) return false;
    }
    return invokeSpriteHook(owner, "_syncFrame");
}
SE_BIND_FUNC(restoreSpriteNativeProperties)

bool accessSpritePriority(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 6 || !args[5].isObject()) return false;
    const bool write = args[2].toBoolean();
    const auto &invocation = args[5];
    Value parent, owner;
    se::HandleObject reflectArgs(se::Object::createArrayObject(write ? 4 : 3));
    if (!reflectArgs || !args[1].toObject()->call({args[0]}, nullptr, &parent) || !captureSpriteReceiver(invocation, owner) ||
        !reflectArgs->defineOwnProperty("0", parent) || !reflectArgs->defineOwnProperty("1", Value("priority"))) return false;
    if (!write) {
        return copySpriteValue(owner, "0", Value(reflectArgs), "2") &&
               frame.array.toObject()->call({frame.get, Value::Undefined, Value(reflectArgs)}, nullptr, &state.rval());
    }
    Value first, written, backend, method;
    bool absent = false;
    if (!firstSpriteArgument(invocation, first) || !copySpriteValue(first, "0", Value(reflectArgs), "2") ||
        !copySpriteValue(owner, "0", Value(reflectArgs), "3") ||
        !spriteAccessors.apply.toObject()->call({facade.set, Value::Undefined, Value(reflectArgs)}, nullptr, &written)) return false;
    if (!written.toBoolean()) return raiseSpriteTypeError("Readonly renderer priority", spriteAccessors.raisePublicTypeError);
    if (!captureSpriteProperty(owner, "_native", backend) || !spriteSlotIsNullish(backend, absent)) return false;
    return (absent || (selectSpriteMethod(backend, "setPriority", method) && invokeSpritePublicMethod(backend, method, first))) &&
           projectSlotValue(frame.get, frame.undefinedArgument, state.rval());
}
SE_BIND_FUNC(accessSpritePriority)

bool isExactColorKey(const Value &arguments, const Value &key, bool &matches) {
    se::HandleObject pair(se::Object::createArrayObject(2));
    Value same;
    if (!pair || !pair->defineOwnProperty("0", key) || !copySpriteArgument(arguments, 1, Value(pair), "1") ||
        !spriteAccessors.apply.toObject()->call({spriteAccessors.sameValue, Value::Undefined, Value(pair)}, nullptr, &same)) return false;
    matches = same.toBoolean();
    return true;
}

bool selectColorReflectMethod(const char *name, Value &reflect, Value &method) {
    return captureSpriteProperty(frame.colorGlobal, "Reflect", reflect) && selectSpriteMethod(reflect, name, method);
}

bool captureColorReflectCall(const char *name, const Value &arguments, Value &result) {
    Value reflect, method;
    return selectColorReflectMethod(name, reflect, method) && captureSpritePublicCall(reflect, method, arguments, result);
}

bool invokeColorByteMethod(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 5 || !args[4].isObject()) return false;
    const auto &binding = args[0];
    auto *metadata = args[1].toObject();
    Value target, method, property, box, supplied, result;
    if (!syncColorChannels(binding) || !metadata->getProperty("target", &target) ||
        !metadata->getProperty("method", &method) || !metadata->getProperty("property", &property) ||
        !metadata->getProperty("box", &box) || !args[4].toObject()->getArrayElement(2, &supplied)) return false;
    se::HandleObject reflectArgs(se::Object::createArrayObject(3));
    if (!reflectArgs || !reflectArgs->defineOwnProperty("0", method) || !reflectArgs->defineOwnProperty("1", target) ||
        !reflectArgs->defineOwnProperty("2", supplied) || !captureColorReflectCall("apply", Value(reflectArgs), result)) return false;
    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    Value has, stringify, key, writes, returned;
    bool publish = false;
    if (!selectSpriteMethod(colorViewWrites, "has", has) || !global.toObject()->getProperty("String", &stringify) ||
        !captureSpritePublicCall(frame.undefinedArgument, stringify, property, key) ||
        !captureSpritePublicCall(colorViewWrites, has, key, writes) || !spriteSlotTruthy(writes, publish) ||
        (publish && !publishColorChannels(binding)) || !result.toObject()->getArrayElement(0, &returned)) return false;
    if (returned.isObject() && target.isObject() && returned.toObject()->strictEquals(target.toObject()) &&
        !captureSpriteProperty(box, "proxy", result)) return false;
    return projectSlotValue(frame.get, result, state.rval());
}
SE_BIND_FUNC(invokeColorByteMethod)

bool applyColorByteTrap(se::State &state);
SE_BIND_FUNC(applyColorByteTrap)

bool createSpriteProjectedCallback(decltype(_SE(invokeColorByteMethod)) callback, const se::ValueArray &captures,
                                   const char *name, uint32_t length, Value &result, bool project = true) {
    Value traps, method, bound, handler;
    if (!facade.create.toObject()->call({Value::Null}, nullptr, &traps) || !traps.toObject()->defineFunction("apply", callback) ||
        !traps.toObject()->getProperty("apply", &method) || !spriteAccessors.bind.toObject()->call(captures, method.toObject(), &bound) ||
        !traps.toObject()->defineOwnProperty("apply", bound)) return false;
    se::HandleObject prepare(se::Object::createObjectWithConstructor(spriteAccessors.proxy.toObject(), {spriteAccessors.getterTarget, traps}));
    if (!prepare) return false;
    Value apply(prepare);
    if (project) {
        se::HandleObject projection(se::Object::createObjectWithConstructor(spriteAccessors.proxy.toObject(), {apply, facade.projection}));
        if (!projection) return false;
        apply.setObject(projection, true);
    }
    return facade.create.toObject()->call({Value::Null}, nullptr, &handler) &&
           handler.toObject()->defineOwnProperty("apply", apply) &&
           createSpriteAccessor(spriteAccessors.getterTarget, handler, name, result) &&
           (length == 0 || result.toObject()->defineOwnProperty("length", Value(length), false, false, true));
}

bool applyColorByteIndex(const Value &arguments, const Value &method, const Value &binding, bool write,
                         Value &result, bool &handled) {
    const auto &builtin = write ? facade.set : frame.get;
    if (!method.isObject() || !method.toObject()->strictEquals(builtin.toObject())) return true;
    uint32_t count = 0;
    Value target, key, input;
    if (!arguments.toObject()->getArrayLength(&count)) return false;
    if (count < (write ? 3U : 2U)) return true;
    if (!arguments.toObject()->getArrayElement(0, &target) || !arguments.toObject()->getArrayElement(1, &key)) return false;
    if (!target.isObject() || !target.toObject()->isTypedArray() || !key.isString() ||
        target.toObject()->getTypedArrayType() != se::Object::TypedArrayType::UINT8_CLAMPED) return true;
    const auto &name = key.toString();
    if (name.size() != 1 || name.front() < '0' || name.front() > '3') return true;
    // A string projected to se::Value can lose content after an embedded NUL.
    bool exact = false;
    if (!isExactColorKey(arguments, key, exact)) return false;
    if (!exact) return true;
    Value value;
    if (write) {
        if (!arguments.toObject()->getArrayElement(2, &input)) return false;
        if (!input.isNumber()) return true;
        if (!method.toObject()->call({target, key, input, target}, nullptr, &value) ||
            (value.toBoolean() && !publishColorChannels(binding))) return false;
    } else if (!method.toObject()->call({target, key, target}, nullptr, &value)) {
        return false;
    }
    // The built-in typed-array lookup yields only a byte or undefined, and
    // the numeric write yields a boolean. Other keys and overrides stay raw.
    se::HandleObject slot(se::Object::createArrayObject(1));
    if (!slot || !slot->defineOwnProperty("0", value)) return false;
    handled = true;
    return projectSlotValue(frame.get, Value(slot), result);
}

bool applyColorByteTrap(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 6 || !args[5].isObject()) return false;
    const auto &binding = args[0];
    const bool write = args[2].toBoolean();
    Value arguments, reflect, selected, result;
    bool handled = false;
    if (!syncColorChannels(binding) || !args[5].toObject()->getArrayElement(2, &arguments) ||
        !selectColorReflectMethod(write ? "set" : "get", reflect, selected) ||
        !applyColorByteIndex(arguments, selected, binding, write, state.rval(), handled)) return false;
    if (handled) return true;
    se::HandleObject reflectArgs(se::Object::createArrayObject(write ? 4 : 3));
    if (!reflectArgs || !copySpriteArgument(arguments, 0, Value(reflectArgs), "0") ||
        !copySpriteArgument(arguments, 1, Value(reflectArgs), "1")) return false;
    if (write) {
        bool written = false;
        return copySpriteArgument(arguments, 2, Value(reflectArgs), "2") && copySpriteArgument(arguments, 0, Value(reflectArgs), "3") &&
               captureSpritePublicCall(reflect, selected, Value(reflectArgs), result) && spriteSlotTruthy(result, written) &&
               (!written || publishColorChannels(binding)) && projectSlotValue(frame.get, result, state.rval());
    }
    if (!copySpriteArgument(arguments, 0, Value(reflectArgs), "2") ||
        !captureSpritePublicCall(reflect, selected, Value(reflectArgs), result)) return false;
    Value method, property;
    if (!result.toObject()->getArrayElement(0, &method) || !reflectArgs->getArrayElement(1, &property)) return false;
    if (!method.isObject() || !method.toObject()->isFunction()) {
        return projectSlotValue(frame.get, result, state.rval());
    }
    if (property.isString() && property.toString() == "constructor") {
        bool plainConstructor = false;
        if (!isExactColorKey(arguments, property, plainConstructor)) return false;
        if (plainConstructor) return projectSlotValue(frame.get, result, state.rval());
    }
    se::HandleObject name(se::Object::createArrayObject(1));
    se::HandleObject metadata(se::Object::createPlainObject());
    se::HandleObject wrapped(se::Object::createArrayObject(1));
    Value target, function;
    return name && metadata && wrapped && copySpriteArgument(arguments, 1, Value(name), "0") &&
           reflectArgs->getArrayElement(0, &target) && metadata->defineOwnProperty("target", target) &&
           metadata->defineOwnProperty("method", method) && metadata->defineOwnProperty("property", Value(name)) &&
           metadata->defineOwnProperty("box", args[1]) &&
           createSpriteProjectedCallback(_SE(invokeColorByteMethod), {Value::Undefined, binding, Value(metadata)}, "", 0, function) &&
           wrapped->defineOwnProperty("0", function) && projectSlotValue(frame.get, Value(wrapped), state.rval());
}

bool constructColorBytes(Value &bytes) {
    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    se::HandleObject length(se::Object::createArrayObject(1));
    Value type;
    return length && length->defineOwnProperty("0", Value(4)) &&
           global.toObject()->getProperty("Uint8ClampedArray", &type) &&
           facade.construct.toObject()->call({type, Value(length), type}, nullptr, &bytes);
}

bool createNativeColorView(const Value &owner, Value &view) {
    Value parent, prototype, bytes;
    const auto &type = colorViewTypes.color;
    if (!colorViewTypes.getPrototype.toObject()->call({type}, nullptr, &parent)) return false;
    if (parent.isObject() && parent.toObject()->strictEquals(colorViewTypes.base.toObject())) {
        if (!frame.get.toObject()->call({type, Value("prototype")}, nullptr, &prototype) ||
            !facade.create.toObject()->call({prototype.isObject() ? prototype : colorViewTypes.objectPrototype}, nullptr, &view)) return false;
    } else if (!facade.construct.toObject()->call({parent, frame.emptyArguments, type}, nullptr, &view)) {
        return false;
    }
    se::HandleObject viewSlot(se::Object::createArrayObject(1));
    se::HandleObject bytesSlot(se::Object::createArrayObject(1));
    Value set;
    if (!viewSlot || !bytesSlot || !viewSlot->defineOwnProperty("0", view) || !constructColorBytes(bytes) ||
        !bytesSlot->defineOwnProperty("0", bytes) || !writeSpriteField(Value(viewSlot), "_data", Value(bytesSlot), spriteAccessors.raisePublicTypeError) ||
        !selectSpriteMethod(Value(viewSlot), "set", set) ||
        !invokeSpritePublicMethod(Value(viewSlot), set, frame.undefinedArgument) || !constructColorBytes(bytes)) return false;

    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    se::HandleObject binding(se::Object::createPlainObject());
    se::HandleObject bindingSlot(se::Object::createArrayObject(1));
    se::HandleObject box(se::Object::createPlainObject());
    se::HandleObject boxSlot(se::Object::createArrayObject(1));
    se::HandleObject handler(se::Object::createPlainObject());
    se::HandleObject arguments(se::Object::createArrayObject(2));
    Value proxyType, get, proxy, store;
    if (!binding || !bindingSlot || !box || !boxSlot || !handler || !arguments ||
        !copySpriteValue(owner, "0", Value(binding), "owner") || !binding->defineOwnProperty("bytes", bytes) ||
        !bindingSlot->defineOwnProperty("0", Value(binding)) || !boxSlot->defineOwnProperty("0", Value(box)) ||
        !global.toObject()->getProperty("Proxy", &proxyType) ||
        !createSpriteProjectedCallback(_SE(applyColorByteTrap), {Value::Undefined, Value(bindingSlot), Value(boxSlot), Value(false)}, "get", 2, get) ||
        !createSpriteProjectedCallback(_SE(applyColorByteTrap), {Value::Undefined, Value(bindingSlot), Value(boxSlot), Value(true)}, "set", 3, set) ||
        !handler->defineOwnProperty("get", get) || !handler->defineOwnProperty("set", set) ||
        !arguments->defineOwnProperty("0", bytes) || !arguments->defineOwnProperty("1", Value(handler)) ||
        !facade.construct.toObject()->call({proxyType, Value(arguments), proxyType}, nullptr, &proxy) ||
        !box->defineOwnProperty("proxy", proxy) || !bytesSlot->defineOwnProperty("0", proxy) ||
        !defineRendererColorData(Value(viewSlot), Value(bytesSlot), false)) return false;
    return selectSpriteMethod(colorViewBindings, "set", store) && arguments->defineOwnProperty("0", view) &&
           arguments->defineOwnProperty("1", Value(binding)) && invokeSpritePublicMethod(colorViewBindings, store, Value(arguments));
}

enum class ColorViewOperation { CREATE, WRITE, DETACH };

bool dispatchColorView(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 4 || !args[0].isNumber() || !args[3].isObject()) return false;
    const auto operation = static_cast<ColorViewOperation>(args[0].toUint32());
    const auto &invocation = args[3];
    Value color, method, binding;
    if (!firstSpriteArgument(invocation, color)) return false;
    if (operation == ColorViewOperation::CREATE) return createNativeColorView(color, state.rval());
    if (!selectSpriteMethod(colorViewBindings, "get", method) ||
        !captureSpritePublicCall(colorViewBindings, method, color, binding)) return false;
    if (operation == ColorViewOperation::DETACH) return detachColorView(colorViewBindings, binding, color);

    Value arguments;
    uint32_t count = 0;
    if (!invocation.toObject()->getArrayElement(2, &arguments) || !arguments.toObject()->getArrayLength(&count)) return false;
    if (count < 2) return writeColorChannels(binding, frame.undefinedArgument);
    se::HandleObject source(se::Object::createArrayObject(1));
    return source && copySpriteValue(arguments, "1", Value(source), "0") && writeColorChannels(binding, Value(source));
}
SE_BIND_FUNC(dispatchColorView)

bool writeRendererOwnerColor(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 4 || !args[0].isObject() || !args[3].isObject()) return false;
    const auto &callbacks = args[0];
    const auto &invocation = args[3];
    Value owner, method, value, view;
    bool present = false;
    if (!captureSpriteReceiver(invocation, owner) || !firstSpriteArgument(invocation, value) ||
        !spritePropertyTruthy(owner, "_colorValue", present)) return false;
    if (!present &&
        (!callbacks.toObject()->getProperty("create", &method) ||
         !captureSpritePublicCall(frame.undefinedArgument, method, owner, view) ||
         !writeSpriteField(owner, "_colorValue", view, spriteAccessors.raisePublicTypeError))) return false;
    se::HandleObject arguments(se::Object::createArrayObject(2));
    return arguments && callbacks.toObject()->getProperty("write", &method) && captureSpriteProperty(owner, "_colorValue", view) &&
           copySpriteValue(view, "0", Value(arguments), "0") && copySpriteValue(value, "0", Value(arguments), "1") &&
           invokeSpritePublicMethod(frame.undefinedArgument, method, Value(arguments));
}
SE_BIND_FUNC(writeRendererOwnerColor)

bool createRendererOperationCallback(decltype(_SE(dispatchColorView)) callback, uint32_t operation, const char *name,
                                     uint32_t length, Value &result) {
    Value traps, method, bound;
    if (!facade.create.toObject()->call({Value::Null}, nullptr, &traps) ||
        !traps.toObject()->defineFunction("apply", callback) || !traps.toObject()->getProperty("apply", &method) ||
        !spriteAccessors.bind.toObject()->call({Value::Undefined, Value(operation)}, method.toObject(), &bound) ||
        !traps.toObject()->defineOwnProperty("apply", bound)) return false;
    se::HandleObject invoke(se::Object::createObjectWithConstructor(spriteAccessors.proxy.toObject(), {spriteAccessors.setterTarget, traps}));
    return invoke && createSpriteCall(Value(invoke), result, name, length);
}

enum class MaterialViewOperation { BIND, SYNC, RELEASE };

bool dispatchMaterialView(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 4 || !args[0].isNumber() || !args[3].isObject()) return false;
    Value owner;
    if (!firstSpriteArgument(args[3], owner)) return false;
    switch (static_cast<MaterialViewOperation>(args[0].toUint32())) {
        case MaterialViewOperation::BIND:
            return bindMaterialViews(owner);
        case MaterialViewOperation::SYNC:
            return syncMaterialViews(owner);
        case MaterialViewOperation::RELEASE:
            return releaseMaterialViews(owner);
    }
    return false;
}
SE_BIND_FUNC(dispatchMaterialView)

bool callRendererParentCleanup(const Value &setup, const Value &owner) {
    Value parent, prototype, method, invoker;
    if (!captureSpriteProperty(setup, "parent", parent) || !captureSpriteProperty(parent, "prototype", prototype) ||
        !captureSpriteProperty(prototype, "_onPreDestroy", method) || !selectSpriteMethod(method, "call", invoker)) return false;
    if (!invoker.isObject() || !invoker.toObject()->strictEquals(frame.call.toObject())) {
        return invokeSpritePublicMethod(method, invoker, owner);
    }
    Value cleanup;
    return method.toObject()->getArrayElement(0, &cleanup) && invokeSpritePublicMethod(owner, cleanup, frame.emptyArguments);
}

bool cleanupRenderer(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 4 || !args[0].isObject() || !args[3].isObject()) return false;
    const auto &setup = args[0];
    Value owner, view, method, type, declared;
    bool hasView = false, ownType = false;
    if (!captureSpriteReceiver(args[3], owner) || !captureSpriteProperty(owner, "_colorValue", view) ||
        !spriteSlotTruthy(view, hasView)) return false;
    if (hasView && (!selectSpriteMethod(setup, "detach", method) ||
                    !invokeSpritePublicMethod(frame.undefinedArgument, method, view))) return false;
    if (!callRendererParentCleanup(setup, owner) || !captureSpriteProperty(owner, "constructor", type) ||
        !captureSpriteProperty(setup, "type", declared) || !sameSpriteSlots(type, declared, ownType)) return false;
    if (!ownType) return true;
    se::HandleObject nullBackend(se::Object::createArrayObject(1));
    return selectSpriteMethod(setup, "release", method) && invokeSpritePublicMethod(frame.undefinedArgument, method, owner) &&
           nullBackend && nullBackend->defineOwnProperty("0", Value::Null) &&
           writeSpriteField(owner, "_native", Value(nullBackend), spriteAccessors.raisePublicTypeError);
}
SE_BIND_FUNC(cleanupRenderer)

bool cleanupSprite(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 5 || !args[0].isObject() || !args[1].isObject() || !args[4].isObject() || !runSpriteCleanup) return false;
    const auto &setup = args[0];
    Value owner, home;
    if (!captureSpriteReceiver(args[4], owner) || !captureSpriteProperty(setup, "home", home)) return false;
    return runSpriteCleanup([&] {
        Value parent, method;
        se::HandleObject lookup(se::Object::createArrayObject(3));
        if (!lookup || !spriteAccessors.apply.toObject()->call({args[1], Value::Undefined, home}, nullptr, &parent) ||
            !lookup->defineOwnProperty("0", parent) || !lookup->defineOwnProperty("1", Value("_onPreDestroy")) ||
            !copySpriteValue(owner, "0", Value(lookup), "2") ||
            !spriteAccessors.apply.toObject()->call({frame.get, Value::Undefined, Value(lookup)}, nullptr, &method) ||
            !invokeSpritePublicMethod(owner, method, frame.emptyArguments)) return false;
        bool destroy = false;
        return spritePropertyTruthy(setup, "nativeDestruction", destroy) &&
               (!destroy || (selectSpriteMethod(setup, "release", method) &&
                             invokeSpritePublicMethod(frame.undefinedArgument, method, owner)));
    }, [&] { return invokeSpriteHook(owner, "_releaseFillCenterView"); });
}
SE_BIND_FUNC(cleanupSprite)

bool createSpritePublicFieldAccessor(const Value &metadata, const char *name, const char *field, const char *backend, bool getter,
                                     Value &result, bool classMember = true) {
    Value reader, callback, bound, handler;
    const auto &target = getter ? spriteAccessors.getterTarget : spriteAccessors.setterTarget;
    auto action = getter ? _SE(readSpritePublicField) : _SE(writeSpritePublicField);
    se::ValueArray boundArgs{Value::Undefined, Value(field)};
    if (!getter) {
        const std::string member(field);
        if (member == "_spriteFrame") {
            se::HandleObject setup(se::Object::createArrayObject(1));
            if (!setup || !setup->defineOwnProperty("0", metadata)) return false;
            boundArgs[1].setObject(setup, true);
            action = _SE(writeSpritePublicFrame);
        } else if (member == "_colorValue") {
            boundArgs[1] = metadata;
            action = _SE(writeRendererOwnerColor);
        } else {
            boundArgs.emplace_back(backend);
            if (member == "_fillStart" || member == "_fillRange") {
                boundArgs.emplace_back(member == "_fillRange" ? -1 : 0);
                action = _SE(writeSpriteClampedField);
            }
        }
    }
    if (!facade.create.toObject()->call({Value::Null}, nullptr, &reader) ||
        !reader.toObject()->defineFunction("apply", action) ||
        !reader.toObject()->getProperty("apply", &callback) || !spriteAccessors.bind.toObject()->call(boundArgs, callback.toObject(), &bound) ||
        !reader.toObject()->defineOwnProperty("apply", bound) || !facade.create.toObject()->call({Value::Null}, nullptr, &handler)) return false;
    se::HandleObject prepare(se::Object::createObjectWithConstructor(spriteAccessors.proxy.toObject(), {target, reader}));
    if (!prepare) return false;
    Value apply(prepare);
    if (getter) {
        se::HandleObject project(se::Object::createObjectWithConstructor(spriteAccessors.proxy.toObject(), {apply, facade.projection}));
        if (!project) return false;
        apply.setObject(project, true);
    }
    const auto accessorName = classMember ? std::string(getter ? "get " : "set ") + name : getter ? "get" : "set";
    return handler.toObject()->defineOwnProperty("apply", apply) && createSpriteAccessor(target, handler, accessorName.c_str(), result);
}

bool readSpriteCenter(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 7) return false;
    const Value &owner = args[0];
    const Value &cache = args[2];
    const bool x = args[3].toBoolean();
    bool hasNative = false;
    Value native, slot, method;
    if (!captureSpriteProperty(owner, "_native", native) || !spriteSlotTruthy(native, hasNative)) return false;
    if (!hasNative) return cache.toObject()->getProperty(x ? "x" : "y", &slot) && projectSlotValue(frame.get, slot, state.rval());
    return captureSpriteProperty(owner, "_native", native) &&
           selectSpriteMethod(native, x ? "getFillCenterX" : "getFillCenterY", method) &&
           makeSpriteMethodCall(native, method, frame.emptyArguments, state.rval());
}
SE_BIND_FUNC(readSpriteCenter)

bool writeCenterArgument(const Value &slot, const Value &arguments, const char *key) {
    Value value;
    return slot.toObject()->getArrayElement(0, &value) &&
           (value.isNumber() ? arguments.toObject()->defineOwnProperty(key, value) : copySpriteValue(slot, "0", arguments, key));
}

bool writeSpriteCenter(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 7 || !args[6].isObject()) return false;
    const Value &owner = args[0];
    const Value &center = args[1];
    const Value &cache = args[2];
    const bool x = args[3].toBoolean();
    Value supplied = args[6];
    uint32_t count = 0;
    if (!supplied.toObject()->getArrayLength(&count)) return false;
    if (count == 0) supplied = frame.undefinedArgument;
    Value native, receiver, method, other, call;
    bool nullish = false;
    if (!cache.toObject()->defineOwnProperty(x ? "x" : "y", supplied) ||
        !captureSpriteProperty(owner, "_native", native) || !native.toObject()->getArrayElement(0, &receiver) ||
        !spriteValueIsNullish(native, receiver, nullish)) return false;
    if (nullish) return true;
    if (!selectSpriteMethod(native, "setFillCenter", method) ||
        !captureSpriteProperty(center, x ? "y" : "x", other)) return false;
    se::HandleObject values(se::Object::createArrayObject(2));
    return values && writeCenterArgument(x ? supplied : other, Value(values), "0") &&
           writeCenterArgument(x ? other : supplied, Value(values), "1") &&
           makeSpriteMethodCall(native, method, Value(values), call) && invokeSpriteMethod(call);
}
SE_BIND_FUNC(writeSpriteCenter)

bool createCenterAccessor(const Value &owner, const Value &center, const Value &cache, bool x, Value &descriptor) {
    Value boundRead, boundWrite, getterHandler, setterHandler, getter, setter;
    const se::ValueArray capture{Value::Undefined, owner, center, cache, Value(x)};
    if (!spriteAccessors.bind.toObject()->call(capture, spriteAccessors.centerGet.toObject(), &boundRead) ||
        !spriteAccessors.bind.toObject()->call(capture, spriteAccessors.centerSet.toObject(), &boundWrite) ||
        !facade.create.toObject()->call({Value::Null}, nullptr, &getterHandler) ||
        !facade.create.toObject()->call({Value::Null}, nullptr, &setterHandler)) return false;
    se::HandleObject project(se::Object::createObjectWithConstructor(spriteAccessors.proxy.toObject(), {boundRead, facade.projection}));
    se::HandleObject property(se::Object::createPlainObject());
    // The live Object.defineProperties can observe descriptor key order.
    if (!project || !property || !getterHandler.toObject()->defineOwnProperty("apply", Value(project)) ||
        !setterHandler.toObject()->defineOwnProperty("apply", boundWrite) ||
        !createSpriteAccessor(spriteAccessors.getterTarget, getterHandler, "get", getter) ||
        !createSpriteAccessor(spriteAccessors.setterTarget, setterHandler, "set", setter) ||
        !property->defineOwnProperty("configurable", Value(true)) || !property->defineOwnProperty("enumerable", Value(true)) ||
        !property->defineOwnProperty("get", getter) || !property->defineOwnProperty("set", setter)) return false;
    descriptor.setObject(property, true);
    return true;
}

bool selectSpriteDefineProperties(Value &object, Value &method) {
    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    return frame.get.toObject()->call({global, Value("Object")}, nullptr, &object) &&
           frame.get.toObject()->call({object, Value("defineProperties")}, nullptr, &method);
}

bool defineSpriteCenterProperties(const Value &object, const Value &method, const Value &center, const Value &properties) {
    if (!method.isObject() || !method.toObject()->isFunction()) {
        return spriteAccessors.raise.toObject()->call({Value("Node runtime method is not callable")}, nullptr);
    }
    se::HandleObject args(se::Object::createArrayObject(2));
    return args && copySpriteValue(center, "0", Value(args), "0") && args->defineOwnProperty("1", properties) &&
           spriteAccessors.apply.toObject()->call({method, object, Value(args)}, nullptr);
}

bool bindSpriteCenter(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 3 || !args[2].isObject()) return false;
    Value owner, center, view;
    bool same = false;
    if (!captureSpriteReceiver(args[2], owner) || !captureSpriteProperty(owner, "_fillCenter", center) ||
        !captureSpriteProperty(owner, "_fillCenterView", view) || !sameSpriteSlots(center, view, same)) return false;
    if (same) return projectSlotValue(frame.get, center, state.rval());
    Value release, call, x, y, object, define;
    if (!selectSpriteMethod(owner, "_releaseFillCenterView", release) ||
        !makeSpriteMethodCall(owner, release, frame.emptyArguments, call) || !invokeSpriteMethod(call) ||
        !captureSpriteProperty(center, "x", x) || !captureSpriteProperty(center, "y", y) ||
        !selectSpriteDefineProperties(object, define)) return false;
    se::HandleObject cache(se::Object::createPlainObject());
    se::HandleObject properties(se::Object::createPlainObject());
    Value xProperty, yProperty;
    return cache && properties && cache->defineOwnProperty("x", x) && cache->defineOwnProperty("y", y) &&
           createCenterAccessor(owner, center, Value(cache), true, xProperty) &&
           createCenterAccessor(owner, center, Value(cache), false, yProperty) &&
           properties->defineOwnProperty("x", xProperty) && properties->defineOwnProperty("y", yProperty) &&
           defineSpriteCenterProperties(object, define, center, Value(properties)) && writeSpriteField(owner, "_fillCenterView", center) &&
           projectSlotValue(frame.get, center, state.rval());
}
SE_BIND_FUNC(bindSpriteCenter)

bool releaseSpriteCenter(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 3 || !args[2].isObject()) return false;
    Value owner, center, object, define;
    bool hasView = false;
    if (!captureSpriteReceiver(args[2], owner) || !captureSpriteProperty(owner, "_fillCenterView", center) ||
        !spriteSlotTruthy(center, hasView)) return false;
    if (!hasView) return true;
    if (!selectSpriteDefineProperties(object, define)) return false;
    se::HandleObject properties(se::Object::createPlainObject());
    if (!properties) return false;
    for (const char *name : {"x", "y"}) {
        Value slot;
        se::HandleObject descriptor(se::Object::createPlainObject());
        if (!descriptor || !captureSpriteProperty(center, name, slot) ||
            !copySpriteValue(slot, "0", Value(descriptor), "value") || !descriptor->defineOwnProperty("writable", Value(true)) ||
            !properties->defineOwnProperty(name, Value(descriptor))) return false;
    }
    se::HandleObject nullValue(se::Object::createArrayObject(1));
    return nullValue && nullValue->defineOwnProperty("0", Value::Null) &&
           defineSpriteCenterProperties(object, define, center, Value(properties)) && writeSpriteField(owner, "_fillCenterView", Value(nullValue));
}
SE_BIND_FUNC(releaseSpriteCenter)

bool installSpriteCenterMethod(const Value &prototype, const Value &descriptors, const char *name, bool bindCenter) {
    const Value key(name);
    Value current, reader, handler, replacement, installed;
    if (!getReplaceableSpriteMethod(prototype, descriptors, key, current)) return false;
    if (!current.isObject()) return true;
    if (!facade.create.toObject()->call({Value::Null}, nullptr, &reader) ||
        !reader.toObject()->defineFunction("apply", bindCenter ? _SE(bindSpriteCenter) : _SE(releaseSpriteCenter)) ||
        !facade.create.toObject()->call({Value::Null}, nullptr, &handler)) return false;
    se::HandleObject prepare(se::Object::createObjectWithConstructor(spriteAccessors.proxy.toObject(), {spriteAccessors.getterTarget, reader}));
    if (!prepare) return false;
    Value apply(prepare);
    if (bindCenter) {
        se::HandleObject project(se::Object::createObjectWithConstructor(spriteAccessors.proxy.toObject(), {apply, facade.projection}));
        if (!project) return false;
        apply.setObject(project, true);
    }
    return handler.toObject()->defineOwnProperty("apply", apply) &&
           createSpriteAccessor(spriteAccessors.getterTarget, handler, name, replacement) &&
           current.toObject()->defineOwnProperty("value", replacement) &&
           spriteAccessors.define.toObject()->call({prototype, key, current}, nullptr, &installed) && installed.toBoolean();
}

bool captureSpriteDescriptorMember(const Value &descriptor, const char *name, Value &slot) {
    Value member, getter;
    if (!spriteAccessors.describe.toObject()->call({descriptor, Value(name)}, nullptr, &member)) return false;
    if (!member.isObject()) return true;
    return spriteAccessors.bind.toObject()->call({Value::Undefined, member, Value("value")}, frame.get.toObject(), &getter) &&
           frame.capture.toObject()->call({getter}, nullptr, &slot);
}

} // namespace

namespace {

template <class CreateAccessor>
bool installSpriteAccessorPair(const Value &prototype, const Value &descriptors, const char *name, const CreateAccessor &createAccessor) {
    const Value key(name);
    Value expected, current, oldGetter, getter, configurable;
    if (!frame.get.toObject()->call({descriptors, key}, nullptr, &expected)) return false;
    if (!expected.isObject()) return true;
    if (!spriteAccessors.describe.toObject()->call({prototype, key}, nullptr, &current)) return false;
    if (!current.isObject()) return true;
    if (!captureSpriteDescriptorMember(expected, "get", oldGetter) || !captureSpriteDescriptorMember(current, "get", getter)) return false;
    if (!oldGetter.isObject() || !getter.isObject()) return true;
    bool same = false;
    if (!sameSpriteSlots(oldGetter, getter, same) || !current.toObject()->getProperty("configurable", &configurable)) return false;
    if (!same || !configurable.toBoolean()) return true;

    Value replacement, oldSetter, setter, installed;
    if (!createAccessor(true, replacement) ||
        !current.toObject()->defineOwnProperty("get", replacement) || !captureSpriteDescriptorMember(expected, "set", oldSetter)) return false;
    if (oldSetter.isObject()) {
        if (!captureSpriteDescriptorMember(current, "set", setter) || !sameSpriteSlots(oldSetter, setter, same)) return false;
        if (same &&
            (!createAccessor(false, replacement) || !current.toObject()->defineOwnProperty("set", replacement))) return false;
    }
    return spriteAccessors.define.toObject()->call({prototype, key, current}, nullptr, &installed) && installed.toBoolean();
}

} // namespace

bool installSpriteFieldAccessors(const Value &prototype, const Value &descriptors, const Value &metadata, const char *name, const char *field,
                                 const char *backend, bool (*raiseTypeError)(const char *), bool (*missingMath)()) {
    spriteAccessors.raisePublicTypeError = raiseTypeError;
    spriteAccessors.missingMath = missingMath;
    return installSpriteAccessorPair(prototype, descriptors, name, [&](bool getter, Value &accessor) {
        return createSpritePublicFieldAccessor(metadata, name, field, backend, getter, accessor);
    });
}

bool installRendererColorAccessors(const Value &prototype, const Value &descriptors, const Value &create, const Value &write,
                                   bool (*raiseTypeError)(const char *)) {
    spriteAccessors.raisePublicTypeError = raiseTypeError;
    se::HandleObject callbacks(se::Object::createPlainObject());
    return callbacks && callbacks->defineOwnProperty("create", create) && callbacks->defineOwnProperty("write", write) &&
           installSpriteAccessorPair(prototype, descriptors, "_color", [&](bool getter, Value &accessor) {
               return createSpritePublicFieldAccessor(Value(callbacks), "_color", "_colorValue", "", getter, accessor, false);
           }) &&
           installSpriteAccessorPair(prototype, descriptors, "color", [&](bool getter, Value &accessor) {
               return createSpritePublicFieldAccessor(Value::Undefined, "color", "_color", "", getter, accessor, false);
           });
}

namespace {

bool installSpritePublicMethod(const Value &prototype, const Value &descriptors, const char *name,
                               decltype(_SE(syncSpriteMaterial)) action, const Value &metadata,
                               bool (*raiseTypeError)(const char *)) {
    const Value key(name);
    Value current, reader, handler, replacement, installed;
    if (!getReplaceableSpriteMethod(prototype, descriptors, key, current)) return false;
    if (!current.isObject()) return true;
    spriteAccessors.raisePublicTypeError = raiseTypeError;
    const auto &target = metadata.isObject() ? spriteAccessors.setterTarget : spriteAccessors.getterTarget;
    if (!facade.create.toObject()->call({Value::Null}, nullptr, &reader) ||
        !reader.toObject()->defineFunction("apply", action) ||
        !facade.create.toObject()->call({Value::Null}, nullptr, &handler)) return false;
    if (metadata.isObject()) {
        se::HandleObject setup(se::Object::createArrayObject(1));
        Value callback, bound;
        if (!setup || !setup->defineOwnProperty("0", metadata) ||
            !reader.toObject()->getProperty("apply", &callback) ||
            !spriteAccessors.bind.toObject()->call({Value::Undefined, Value(setup)}, callback.toObject(), &bound) ||
            !reader.toObject()->defineOwnProperty("apply", bound)) return false;
    }
    se::HandleObject prepare(se::Object::createObjectWithConstructor(spriteAccessors.proxy.toObject(), {target, reader}));
    return prepare && handler.toObject()->defineOwnProperty("apply", Value(prepare)) &&
           createSpriteAccessor(target, handler, name, replacement) && current.toObject()->defineOwnProperty("value", replacement) &&
           spriteAccessors.define.toObject()->call({prototype, key, current}, nullptr, &installed) && installed.toBoolean();
}

} // namespace

bool installSpriteAtlasMethod(const Value &prototype, const Value &descriptors, const Value &metadata,
                              bool (*raiseTypeError)(const char *), bool (*warnMissingAtlas)(unsigned)) {
    spriteAccessors.warnMissingAtlas = warnMissingAtlas;
    return installSpritePublicMethod(prototype, descriptors, "changeSpriteFrameFromAtlas", _SE(changeSpriteFrameFromAtlas),
                                     metadata, raiseTypeError);
}

bool installSpriteMaterialSync(const Value &prototype, const Value &descriptors, bool (*raiseTypeError)(const char *)) {
    return installSpritePublicMethod(prototype, descriptors, "_syncMaterial", _SE(syncSpriteMaterial), Value::Undefined, raiseTypeError);
}

bool installSpriteMaterialRefresh(const Value &prototype, const Value &descriptors, bool (*raiseTypeError)(const char *)) {
    return installSpritePublicMethod(prototype, descriptors, "changeMaterialForDefine", _SE(changeSpriteMaterialForDefine),
                                     Value::Undefined, raiseTypeError);
}

bool installSpriteRestoration(const Value &prototype, const Value &descriptors, const Value &home, const Value &getPrototype,
                              bool (*raiseTypeError)(const char *)) {
    spriteAccessors.raisePublicTypeError = raiseTypeError;
    if (home.isObject() && !installSpriteAccessorPair(prototype, descriptors, "priority", [&](bool getter, Value &accessor) {
            return createSpriteProjectedCallback(_SE(accessSpritePriority), {Value::Undefined, home, getPrototype, Value(!getter)},
                                                 getter ? "get priority" : "set priority", getter ? 0 : 1, accessor);
        })) return false;
    return installSpritePublicMethod(prototype, descriptors, "_restoreNativeProperties", _SE(restoreSpriteNativeProperties),
                                     Value::Undefined, raiseTypeError) &&
           installSpritePublicMethod(prototype, descriptors, "_updateColor", _SE(restoreSpriteColor), Value::Undefined, raiseTypeError) &&
           installSpritePublicMethod(prototype, descriptors, "_syncFrame", _SE(restoreSpriteFrame), Value::Undefined, raiseTypeError);
}

bool syncRendererMaterialViews(const Value &ownerSlot, bool (*raiseTypeError)(const char *)) {
    spriteAccessors.raisePublicTypeError = raiseTypeError;
    return syncMaterialViews(ownerSlot);
}

bool bindRendererMaterialViews(const Value &ownerSlot, bool (*raiseTypeError)(const char *)) {
    spriteAccessors.raisePublicTypeError = raiseTypeError;
    return bindMaterialViews(ownerSlot);
}

bool configureRendererMaterialCallbacks(const Value &views, decltype(&visitScriptIterable) iterate, VisitScriptIteratorValue guard,
                                       Value &bind, Value &sync, Value &release, bool (*raiseTypeError)(const char *)) {
    se::HandleObject slot(se::Object::createArrayObject(1));
    if (!slot || !slot->defineOwnProperty("0", views)) return false;
    materialViewBindings.setObject(slot, true);
    iterateMaterialValues = iterate;
    guardMaterialIterator = guard;
    spriteAccessors.raisePublicTypeError = raiseTypeError;
    return createRendererOperationCallback(_SE(dispatchMaterialView), static_cast<uint32_t>(MaterialViewOperation::BIND),
                                           "bindNativeMaterialSlots", 1, bind) &&
           createRendererOperationCallback(_SE(dispatchMaterialView), static_cast<uint32_t>(MaterialViewOperation::SYNC),
                                           "syncNativeMaterialSlots", 1, sync) &&
           createRendererOperationCallback(_SE(dispatchMaterialView), static_cast<uint32_t>(MaterialViewOperation::RELEASE),
                                           "releaseNativeMaterialSlots", 1, release);
}

bool releaseRendererMaterialViews(const Value &ownerSlot, bool (*raiseTypeError)(const char *)) {
    spriteAccessors.raisePublicTypeError = raiseTypeError;
    return releaseMaterialViews(ownerSlot);
}

namespace {

bool installRendererCleanupMethod(const Value &prototype, const Value &descriptors,
                                  decltype(_SE(cleanupRenderer)) callback, const se::ValueArray &captures, const char *name) {
    const Value key("_onPreDestroy");
    Value descriptor, replacement, installed;
    if (!getReplaceableSpriteMethod(prototype, descriptors, key, descriptor)) return false;
    if (!descriptor.isObject()) return true;
    return createSpriteProjectedCallback(callback, captures, name, 0, replacement, false) &&
           descriptor.toObject()->defineOwnProperty("value", replacement) &&
           spriteAccessors.define.toObject()->call({prototype, key, descriptor}, nullptr, &installed) && installed.toBoolean();
}

} // namespace

bool installRendererCleanup(const Value &prototype, const Value &descriptors, const Value &setup,
                            bool (*raiseTypeError)(const char *)) {
    spriteAccessors.raisePublicTypeError = raiseTypeError;
    se::HandleObject slot(se::Object::createArrayObject(1));
    return slot && slot->defineOwnProperty("0", setup) &&
           installRendererCleanupMethod(prototype, descriptors, _SE(cleanupRenderer), {Value::Undefined, Value(slot)}, "");
}

bool installSpriteCleanup(const Value &prototype, const Value &descriptors, const Value &setup, const Value &getPrototype,
                          RendererCleanupBoundary runCleanup, bool (*raiseTypeError)(const char *)) {
    runSpriteCleanup = runCleanup;
    spriteAccessors.raisePublicTypeError = raiseTypeError;
    se::HandleObject slot(se::Object::createArrayObject(1));
    return slot && slot->defineOwnProperty("0", setup) &&
           installRendererCleanupMethod(prototype, descriptors, _SE(cleanupSprite),
                                        {Value::Undefined, Value(slot), getPrototype}, "_onPreDestroy");
}

bool configureRendererColorViews(const RendererColorViewTypes &types, const Value &bindings, const Value &writes,
                                 Value &create, Value &write, Value &detach, bool (*raiseTypeError)(const char *)) {
    spriteAccessors.raisePublicTypeError = raiseTypeError;
    se::HandleObject bindingsSlot(se::Object::createArrayObject(1));
    se::HandleObject writesSlot(se::Object::createArrayObject(1));
    if (!bindingsSlot || !writesSlot || !bindingsSlot->defineOwnProperty("0", bindings) ||
        !writesSlot->defineOwnProperty("0", writes)) return false;
    colorViewTypes = types;
    colorViewBindings.setObject(bindingsSlot, true);
    colorViewWrites.setObject(writesSlot, true);
    return createRendererOperationCallback(_SE(dispatchColorView), static_cast<uint32_t>(ColorViewOperation::CREATE), "nativeColorView", 1, create) &&
           createRendererOperationCallback(_SE(dispatchColorView), static_cast<uint32_t>(ColorViewOperation::WRITE), "writeNativeColor", 2, write) &&
           createRendererOperationCallback(_SE(dispatchColorView), static_cast<uint32_t>(ColorViewOperation::DETACH), "detachNativeColor", 1, detach);
}

bool installRendererColorView(const Value &ownerSlot) {
    Value view;
    se::HandleObject slot(se::Object::createArrayObject(1));
    // C++ may configure the renderer before its script wrapper is constructed.
    return slot && createNativeColorView(ownerSlot, view) && slot->defineOwnProperty("0", view) &&
           writeSpriteField(ownerSlot, "_colorValue", Value(slot), spriteAccessors.raisePublicTypeError);
}

bool installSpriteCenterMethods(const Value &prototype, const Value &descriptors) {
    Value functions;
    return facade.create.toObject()->call({Value::Null}, nullptr, &functions) &&
           functions.toObject()->defineFunction("get", _SE(readSpriteCenter)) && functions.toObject()->getProperty("get", &spriteAccessors.centerGet) &&
           functions.toObject()->defineFunction("set", _SE(writeSpriteCenter)) && functions.toObject()->getProperty("set", &spriteAccessors.centerSet) &&
           installSpriteCenterMethod(prototype, descriptors, "_bindFillCenter", true) &&
           installSpriteCenterMethod(prototype, descriptors, "_releaseFillCenterView", false);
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

bool installSpriteShellConstructor(const Value &prototype, const Value &descriptors, const Value &metadata,
                                   const SpriteShellOperations &adapters) {
    const Value name("_ctor");
    Value current;
    if (!getReplaceableSpriteMethod(prototype, descriptors, name, current)) return false;
    if (!current.isObject()) return true;
    Value reader, bound, replacement, installed;
    if (!facade.create.toObject()->call({Value::Null}, nullptr, &reader) ||
        !spriteAccessors.bind.toObject()->call({Value::Undefined, metadata}, spriteAccessors.generatedShell.toObject(), &bound) ||
        !reader.toObject()->defineOwnProperty("apply", bound)) return false;
    se::HandleObject invoke(se::Object::createObjectWithConstructor(spriteAccessors.proxy.toObject(), {spriteAccessors.getterTarget, reader}));
    if (!invoke || !createSpriteCall(Value(invoke), replacement) || !current.toObject()->defineOwnProperty("value", replacement)) return false;
    shellAdapters = &adapters;
    return spriteAccessors.define.toObject()->call({prototype, name, current}, nullptr, &installed) && installed.toBoolean();
}

} // namespace cc::bindings
#endif
