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
    se::Value generated;
    se::Value reflectGet;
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
    #endif
} // namespace

    #if defined(CC_NATIVE_DIRECTOR)
bool initializeComponentFlagAccessors(se::Object *node) {
    auto *engine = se::ScriptEngine::getInstance();
    auto *global = engine->getGlobalObject();
    engine->addBeforeCleanupHook([] { accessors = {}; });
    se::Value function, prototype, object, reflect, getter, setter, weakMap;
    if (!getFunction(global, "Function", function) || !function.toObject()->getProperty("prototype", &prototype) || !prototype.isObject() ||
        !getFunction(prototype.toObject(), "bind", accessors.bind) || !getFunction(global, "Proxy", accessors.proxy) ||
        !getFunction(global, "Object", object) || !object.toObject()->getProperty("prototype", &prototype) || !prototype.isObject() ||
        !getFunction(node, "_componentFlags", accessors.generated) || !global->getProperty("Reflect", &reflect) || !reflect.isObject() ||
        !getFunction(reflect.toObject(), "get", accessors.reflectGet) ||
        !getFunction(object.toObject(), "create", accessors.create) || !getFunction(object.toObject(), "assign", accessors.assign) ||
        !getFunction(object.toObject(), "setPrototypeOf", accessors.setPrototypeOf) ||
        !getFunction(prototype.toObject(), "valueOf", getter) || !bindTarget(getter, accessors.getterTarget) ||
        !getFunction(prototype.toObject(), "isPrototypeOf", setter) || !bindTarget(setter, accessors.setterTarget) ||
        !makeHandler(accessors.create, false, accessors.getterHandler) || !makeHandler(accessors.create, true, accessors.setterHandler) ||
        !getFunction(global, "WeakMap", weakMap)) return false;
    accessors.objectPrototype = prototype;
    se::HandleObject map(se::Object::createObjectWithConstructor(weakMap.toObject()));
    if (!map || !getFunction(map, "set", accessors.weakSet) || !getFunction(map, "get", accessors.weakGet)) return false;
    accessors.setters.setObject(map, true);
    return true;
}

ComponentFlagInstallResult installComponentFlagProperty(const se::Value &receiver) {
    using Result = ComponentFlagInstallResult;
    const auto read = [](const se::Value &owner, const char *name, se::Value &result) {
        return accessors.reflectGet.toObject()->call({owner, se::Value(name)}, nullptr, &result);
    };
    se::Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    se::Value object, define, ns, node, factory, descriptor;
    if (!read(global, "Object", object) || !read(object, "defineProperty", define) ||
        !read(global, "jsb", ns) || !read(ns, "Node", node) || !read(node, "_componentFlags", factory)) return Result::SCRIPT_ERROR;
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
