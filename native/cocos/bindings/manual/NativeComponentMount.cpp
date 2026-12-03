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

bool readMethod(const ScriptValueSlots &ops, const Value &owner, const char *name, Value &method) {
    if (!ops.get.toObject()->call({owner, Value(name)}, nullptr, &method)) return false;
    if (method.isObject() && method.toObject()->isFunction()) return true;
    ops.call("reject", {Value("Node runtime method is not callable")});
    return false;
}
} // namespace

bool rememberComponentMountMethod(se::Object *prototype) {
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] { generatedMount.setUndefined(); });
    return prototype->getProperty("_mountComponent", &generatedMount) && generatedMount.isObject() && generatedMount.toObject()->isFunction();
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
