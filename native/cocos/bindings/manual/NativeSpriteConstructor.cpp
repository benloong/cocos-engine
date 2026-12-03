/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeSpriteConstructor.h"
#include "bindings/manual/ScriptValueSlots.h"

#include <utility>

#if defined(CC_NATIVE_COMPONENT_API)
namespace cc::bindings {
namespace {

constexpr char SUBCLASS_MESSAGE[] = " cannot extend native cc.Sprite. Use composition with node.getComponent(Sprite).";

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

bool constructSprite(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 4 || !args[0].isObject() || !args[3].isObject()) return false;
    auto *handler = args[0].toObject();
    se::Value published, construct;
    if (!handler->getProperty("published", &published)) return false;
    if (!args[3].toObject()->strictEquals(published.toObject())) {
        se::Value get, expected, actual;
        if (!handler->getProperty("reflectGet", &get) || !handler->getProperty("prototype", &expected) ||
            !get.toObject()->call({args[3], se::Value("prototype")}, nullptr, &actual)) return false;
        if (!actual.isObject() || !actual.toObject()->strictEquals(expected.toObject())) return reject(handler, args[3]);
    }
    // The generated constructor owns allocation and _ctor. An admitted alias
    // has the same prototype. Do not read its prototype a second time.
    return handler->getProperty("constructNative", &construct) &&
           construct.toObject()->call({args[1], args[2]}, nullptr, &state.rval());
}
SE_BIND_FUNC(constructSprite)

} // namespace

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
    if (!traps->defineOwnProperty("prototype", prototype) || !traps->defineOwnProperty("reflectGet", get) ||
        !traps->defineOwnProperty("constructNative", construct) || !traps->defineOwnProperty("describe", describe) ||
        !traps->defineOwnProperty("raise", raise) || !traps->defineFunction("construct", _SE(constructSprite)) ||
        !traps->getProperty("construct", &check) || !check.toObject()->getProperty("bind", &bind) ||
        !bind.toObject()->call({se::Value::Undefined, handler}, check.toObject(), &constructTrap) ||
        !bind.toObject()->call({se::Value::Undefined, se::Value(SUBCLASS_MESSAGE)}, raise.toObject(), &callTrap) ||
        !traps->defineOwnProperty("construct", constructTrap) || !traps->defineOwnProperty("apply", callTrap)) return false;
    se::HandleObject proxy(se::Object::createObjectWithConstructor(proxyType.toObject(), {sprite, handler}));
    if (!proxy) return false;
    const se::Value published(proxy);
    return traps->defineOwnProperty("published", published) && prototype.toObject()->setProperty("constructor", published) &&
           ns.toObject()->setProperty("Sprite", published);
}

namespace {

using se::Value;

struct SpriteShell : ScriptValueSlots {
    SpriteShell(const Value &operations, const SpriteShellOperations &adapters)
    : ScriptValueSlots(operations.toObject()), adapters(adapters) {}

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

    bool copy(const Value &from, const char *key, const Value &owner, const char *field) const {
        Value target, slot, setter, result;
        // Field overrides can return script values wider than se::Value.
        return propertyTarget(from, target) && readSlot(target, Value(key), from, slot) &&
               bind.toObject()->call({Value::Undefined, owner, Value(field)}, set.toObject(), &setter) &&
               apply.toObject()->call({setter, Value::Undefined, slot}, nullptr, &result) && written(result);
    }

    bool written(const Value &result) const {
        return (result.isBoolean() && result.toBoolean()) || adapters.raiseTypeError("Readonly Node runtime field");
    }

    bool test(const Value &owner, const Value &method, const Value &arguments, Value &slot, bool &result) const {
        if (!method.isObject() || !method.toObject()->isFunction()) return adapters.raiseTypeError("Node runtime method is not callable");
        if (!evaluate(apply, {Value::Undefined, method, owner, arguments}, "capture", slot)) return false;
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

    const SpriteShellOperations &adapters;
    Value set;
};

} // namespace

bool initializeSpriteShell(const Value &operations, const Value &receiver, const Value &metadata,
                           const Value &frameGetter, const Value &frameSetter, const SpriteShellOperations &adapters) {
    SpriteShell shell(operations, adapters);
    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    Value initialized, method, slot, binding, node, info, object, value, facade;
    se::HandleObject arguments(se::Object::createArrayObject(1));
    if (!arguments || !arguments->defineOwnProperty("0", receiver) || !shell.initialize() || !shell.function("set", shell.set) ||
        !shell.read(metadata, "initialized", initialized) || !shell.read(initialized, "has", method)) return false;
    const Value args(arguments);
    bool present = false;
    if (!shell.test(initialized, method, args, slot, present)) return false;
    if (present) return true;
    if (!shell.read(global, "jsb", binding) || !shell.read(binding, "Node", node) ||
        !shell.read(node, "_componentBindingInfo", method) || !shell.test(node, method, args, slot, present)) return false;
    if (!present) {
        return shell.read(global, "Object", object) && shell.read(object, "assign", method) &&
               shell.read(metadata, "calls", value) && shell.invoke(object, method, {receiver, value});
    }
    if (!slot.toObject()->getArrayElement(0, &info) || !shell.read(initialized, "add", method) || !shell.invoke(initialized, method, {receiver}) ||
        !shell.read(global, "Object", object) || !shell.read(object, "create", method) || !shell.read(metadata, "methods", value) ||
        !shell.invoke(object, method, {value}, &facade) || !shell.write(receiver, "_native", facade) ||
        !shell.read(receiver, "_native", facade) || !shell.write(facade, "receiver", receiver) ||
        !shell.copy(info, "id", receiver, "_id") || !shell.write(receiver, "_objFlags", Value(0)) ||
        !shell.write(receiver, "_name", Value("")) || !shell.write(receiver, "_sceneGetter", Value::Null) ||
        !shell.write(receiver, "__prefab", Value::Null)) return false;
    for (const char *field : {"_materials", "_materialInstances"}) {
        se::HandleObject array(se::Object::createArrayObject(0));
        if (!array || !shell.write(receiver, field, Value(array))) return false;
    }
    if (!adapters.installAtlas(receiver)) return false;
    for (const char *field : {"_mask", "_atlas", "_customMaterial"}) {
        if (!shell.write(receiver, field, Value::Null)) return false;
    }
    se::HandleObject frame(se::Object::createPlainObject());
    if (!shell.read(global, "Object", object) || !shell.read(object, "defineProperty", method) || !frame ||
        !frame->defineOwnProperty("configurable", Value(true)) || !frame->defineOwnProperty("enumerable", Value(true)) ||
        !frame->defineOwnProperty("get", frameGetter) || !frame->defineOwnProperty("set", frameSetter) ||
        !shell.invoke(object, method, {receiver, Value("_spriteFrame"), Value(frame)}) || !adapters.installColor(receiver) ||
        !shell.copy(metadata, "src", receiver, "_srcBlendFactor") || !shell.copy(metadata, "dst", receiver, "_dstBlendFactor")) return false;
    for (const char *field : {"_internalId", "_dirtyVersion", "_instanceMaterialType", "_flagChangedVersion"}) {
        if (!shell.write(receiver, field, Value(-1))) return false;
    }
    for (const char *field : {"_renderData", "_assembler", "_postAssembler", "_lastParent"}) {
        if (!shell.write(receiver, field, Value::Null)) return false;
    }
    if (!shell.write(receiver, "_renderFlag", Value(true))) return false;
    for (const auto &field : {std::pair{"fillRange", "_fillRange"}, std::pair{"fillStart", "_fillStart"}, std::pair{"fillType", "_fillType"},
                              std::pair{"type", "_type"}, std::pair{"priority", "_priority"}, std::pair{"sizeMode", "_sizeMode"}}) {
        if (!shell.copy(info, field.first, receiver, field.second)) return false;
    }
    Value type;
    return shell.write(receiver, "_isTrimmedMode", Value(true)) && shell.write(receiver, "_useGrayscale", Value(false)) &&
           shell.read(metadata, "vec2", type) && shell.createFillCenter(type, value) && shell.write(receiver, "_fillCenter", value) &&
           shell.write(receiver, "_fillCenterView", Value::Null) && adapters.createRenderEntity(info, metadata, value) &&
           shell.write(receiver, "_renderEntity", value) && shell.read(receiver, "_bindFillCenter", method) &&
           shell.invoke(receiver, method, {}) && adapters.installState(receiver);
}

} // namespace cc::bindings
#endif
