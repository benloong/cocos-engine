/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeSpriteConstructor.h"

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

} // namespace cc::bindings
#endif
