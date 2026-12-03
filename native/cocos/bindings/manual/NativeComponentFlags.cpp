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
struct FlagAccessors {
    se::Value bind;
    se::Value proxy;
    se::Value getterTarget;
    se::Value setterTarget;
    se::Value getterHandler;
    se::Value setterHandler;
    se::Value setters;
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

bool createFlagDescriptor(se::Value &result) {
    se::Value getter, setter;
    se::HandleObject descriptor(se::Object::createPlainObject());
    if (!descriptor || !makeAccessor(accessors.getterTarget, accessors.getterHandler, getter) ||
        !makeAccessor(accessors.setterTarget, accessors.setterHandler, setter) ||
        !markComponentPrefabSetter(setter, Prefab::CacheNativeField::COMPONENT_FLAGS) ||
        !descriptor->defineOwnProperty("get", getter) || !descriptor->defineOwnProperty("set", setter)) return false;
    result.setObject(descriptor);
    return true;
}
    #endif
} // namespace

    #if defined(CC_NATIVE_DIRECTOR)
bool initializeComponentFlagAccessors() {
    auto *engine = se::ScriptEngine::getInstance();
    auto *global = engine->getGlobalObject();
    engine->addBeforeCleanupHook([] { accessors = {}; });
    se::Value function, prototype, object, create, getter, setter, weakMap;
    if (!getFunction(global, "Function", function) || !function.toObject()->getProperty("prototype", &prototype) || !prototype.isObject() ||
        !getFunction(prototype.toObject(), "bind", accessors.bind) || !getFunction(global, "Proxy", accessors.proxy) ||
        !getFunction(global, "Object", object) || !object.toObject()->getProperty("prototype", &prototype) || !prototype.isObject() ||
        !getFunction(object.toObject(), "create", create) ||
        !getFunction(prototype.toObject(), "valueOf", getter) || !bindTarget(getter, accessors.getterTarget) ||
        !getFunction(prototype.toObject(), "isPrototypeOf", setter) || !bindTarget(setter, accessors.setterTarget) ||
        !makeHandler(create, false, accessors.getterHandler) || !makeHandler(create, true, accessors.setterHandler) ||
        !getFunction(global, "WeakMap", weakMap)) return false;
    se::HandleObject map(se::Object::createObjectWithConstructor(weakMap.toObject()));
    if (!map || !getFunction(map, "set", accessors.weakSet) || !getFunction(map, "get", accessors.weakGet)) return false;
    accessors.setters.setObject(map, true);
    return true;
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
