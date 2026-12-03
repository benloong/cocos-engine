/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeSpriteConstructor.h"
#include "bindings/manual/ScriptValueSlots.h"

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

struct SpriteAtlasAccessors {
    Value proxy;
    Value bind;
    Value describe;
    Value define;
    Value apply;
    Value isUndefined;
    Value raise;
    Value getterTarget;
    Value setterTarget;
    Value getterHandler;
    Value setterHandler;
};

SpriteAtlasAccessors atlas;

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
        if (!sevalue_to_native(input, &asset, nullptr)) return atlas.raise.toObject()->call({Value("Sprite atlas must be a native SpriteAtlas")}, nullptr);
        sprite->setAtlas(asset);
        return true;
    }
    if (receiver.isUndefined()) {
        Value raw, absent;
        se::HandleObject slot(se::Object::createArrayObject(1));
        if (!slot || !atlas.describe.toObject()->call({invocation, Value("1")}, nullptr, &raw) ||
            !atlas.define.toObject()->call({Value(slot), Value("0"), raw}, nullptr, &absent) || !absent.toBoolean() ||
            !atlas.apply.toObject()->call({atlas.isUndefined, Value::Undefined, Value(slot)}, nullptr, &absent)) return false;
        if (!absent.toBoolean()) return true;
    } else if (!receiver.isObject() && !receiver.isNull()) {
        // The old callback assigned an own property on a transient primitive wrapper.
        return true;
    }
    if (!receiver.isObject()) receiver.setObject(se::ScriptEngine::getInstance()->getGlobalObject());
    Value descriptor, written;
    if (!atlas.describe.toObject()->call({values, Value("0")}, nullptr, &descriptor)) return false;
    if (descriptor.isUndefined()) {
        se::HandleObject empty(se::Object::createPlainObject());
        if (!empty || !empty->defineOwnProperty("value", Value::Undefined) || !empty->defineOwnProperty("writable", Value(true)) ||
            !empty->defineOwnProperty("enumerable", Value(true)) || !empty->defineOwnProperty("configurable", Value(true))) return false;
        descriptor.setObject(empty, true);
    }
    return atlas.define.toObject()->call({receiver, Value("_atlas"), descriptor}, nullptr, &written) && written.toBoolean();
}
SE_BIND_FUNC(writeSpriteAtlas)

bool initializeSpriteAtlasAccessors(se::Object *global, const Value &proxy, const Value &bind, const Value &create,
                                   const Value &describe, const Value &raise) {
    Value object, prototype, reflect, same, writer;
    atlas.proxy = proxy;
    atlas.bind = bind;
    atlas.describe = describe;
    atlas.raise = raise;
    if (!global->getProperty("Object", &object) || !object.toObject()->getProperty("prototype", &prototype) ||
        !prototype.toObject()->getProperty("valueOf", &atlas.getterTarget) ||
        !prototype.toObject()->getProperty("isPrototypeOf", &atlas.setterTarget) ||
        !global->getProperty("Reflect", &reflect) || !reflect.toObject()->getProperty("defineProperty", &atlas.define) ||
        !reflect.toObject()->getProperty("apply", &atlas.apply) || !object.toObject()->getProperty("is", &same) ||
        !bind.toObject()->call({Value::Undefined, Value::Undefined}, same.toObject(), &atlas.isUndefined) ||
        !create.toObject()->call({Value::Null}, nullptr, &atlas.getterHandler) ||
        !create.toObject()->call({Value::Null}, nullptr, &atlas.setterHandler) ||
        !create.toObject()->call({Value::Null}, nullptr, &writer) ||
        !atlas.getterHandler.toObject()->defineFunction("apply", _SE(readSpriteAtlas)) ||
        !writer.toObject()->defineFunction("apply", _SE(writeSpriteAtlas))) return false;
    // The inner Proxy supplies the original receiver and setter arguments
    // together without converting their elements at the se boundary.
    se::HandleObject setter(se::Object::createObjectWithConstructor(proxy.toObject(), {atlas.setterTarget, writer}));
    return setter && atlas.setterHandler.toObject()->defineOwnProperty("apply", Value(setter));
}

bool createSpriteAtlasAccessor(const Value &builtin, const Value &handler, const char *name, Value &result) {
    Value target;
    if (!atlas.bind.toObject()->call({Value::Undefined}, builtin.toObject(), &target) ||
        !target.toObject()->defineOwnProperty("name", Value(name), false, false, true)) return false;
    se::HandleObject proxy(se::Object::createObjectWithConstructor(atlas.proxy.toObject(), {target, handler}));
    if (!proxy) return false;
    result.setObject(proxy, true);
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
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] { atlas = {}; });
    return initializeSpriteAtlasAccessors(global, proxyType, bind, create, describe, raise) &&
           traps->defineOwnProperty("published", published) && prototype.toObject()->setProperty("constructor", published) &&
           ns.toObject()->setProperty("Sprite", published);
}

bool createSpriteAtlasDescriptor(Value &descriptor) {
    se::HandleObject property(se::Object::createPlainObject());
    Value getter, setter;
    if (!property || !createSpriteAtlasAccessor(atlas.getterTarget, atlas.getterHandler, "get", getter) ||
        !createSpriteAtlasAccessor(atlas.setterTarget, atlas.setterHandler, "set", setter) ||
        !property->defineOwnProperty("get", getter) || !property->defineOwnProperty("set", setter) ||
        !property->defineOwnProperty("configurable", Value(true)) || !property->defineOwnProperty("enumerable", Value(true))) return false;
    descriptor.setObject(property, true);
    return true;
}

namespace {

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

    bool installAtlas(const Value &global, const Value &receiver) const {
        Value descriptor, object, define;
        return createSpriteAtlasDescriptor(descriptor) &&
               read(global, "Object", object) && read(object, "defineProperty", define) &&
               invoke(object, define, {receiver, Value("_atlas"), descriptor});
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
    if (!shell.installAtlas(global, receiver)) return false;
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
