/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/jsb_node_views.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/manual/NativeComponentFlags.h"
    #include "bindings/manual/NativeComponentMount.h"

namespace cc::bindings {
namespace {
using se::Value;

Value vec3, quat, valueType;

bool publishAccessor(se::Object *owner, const char *name, const Value &getter, const Value &setter) {
    se::HandleObject arguments(se::Object::createArrayObject(3));
    return arguments && arguments->defineOwnProperty("0", Value(owner)) &&
           arguments->defineOwnProperty("1", Value(name)) &&
           publishNodeTransformAccessor(Value(arguments), getter, setter, raiseComponentTypeError);
}

bool visitCoordinates(const Value &keys, const Value &mapper) {
    Value names;
    uint32_t count = 0;
    if (!keys.toObject()->getArrayElement(0, &names) || !names.isObject() ||
        !names.toObject()->getArrayLength(&count)) return false;
    for (uint32_t index = 0; index < count; ++index) {
        Value name;
        se::HandleObject slot(se::Object::createArrayObject(1));
        if (!slot || !names.toObject()->getArrayElement(index, &name) || !slot->defineOwnProperty("0", name) ||
            !mapper.toObject()->call({Value(slot)}, nullptr)) return false;
    }
    return true;
}

bool installCoordinates(const Value &owner, const Value &values) {
    const char *const axes[]{"x", "y", "z", "w"};
    const struct {
        const char *name;
        uint32_t offset;
        uint32_t count;
    } fields[]{{"_lpos", 0, 3}, {"_lrot", 3, 4}, {"_lscale", 7, 3}};
    for (const auto &field : fields) {
        Value view;
        if (!owner.toObject()->getProperty(field.name, &view) || !view.isObject()) return false;
        se::HandleObject names(se::Object::createArrayObject(field.count));
        se::HandleObject keys(se::Object::createArrayObject(1));
        se::HandleObject receiver(se::Object::createArrayObject(1));
        if (!names || !keys || !receiver || !keys->defineOwnProperty("0", Value(names)) ||
            !receiver->defineOwnProperty("0", view)) return false;
        Value getter, setter;
        for (uint32_t index = 0; index < field.count; ++index) {
            if (!names->setArrayElement(index, Value(axes[index])) ||
                !createNodeCoordinateAccessors(values, field.offset, index, getter, setter, raiseComponentTypeError) ||
                !publishAccessor(view.toObject(), axes[index], getter, setter)) return false;
        }
        if (!createNodeVectorAccessors(Value(receiver), Value(keys), getter, setter, visitCoordinates, raiseComponentTypeError) ||
            !publishAccessor(owner.toObject(), field.name, getter, setter)) return false;
    }
    return true;
}

bool createView(const char *name, se::Object *owner, Value &result) {
    auto *global = se::ScriptEngine::getInstance()->getGlobalObject();
    Value cc, internal, factory;
    return global->getProperty("cc", &cc) && cc.isObject() &&
           cc.toObject()->getProperty("internal", &internal) && internal.isObject() &&
           internal.toObject()->getProperty(name, &factory) && factory.isObject() &&
           factory.toObject()->call({Value(owner)}, internal.toObject(), &result) && result.isObject();
}

bool createProcessor(se::Object *owner, Value &result) {
    return createView("createNodeEventView", owner, result);
}

bool createUIProperties(se::Object *owner, Value &result) {
    return createView("createNodeUIProperties", owner, result);
}

bool initializeTransforms(se::Object *owner, bool includeEuler) {
    if (!vec3.isObject()) {
        auto *global = se::ScriptEngine::getInstance()->getGlobalObject();
        Value cc;
        if (!global->getProperty("cc", &cc) || !cc.isObject() ||
            !cc.toObject()->getProperty("Vec3", &vec3) || !vec3.isObject() ||
            !cc.toObject()->getProperty("Quat", &quat) || !quat.isObject() ||
            !cc.toObject()->getProperty("ValueType", &valueType) || !valueType.isObject()) return false;
    }
    return initializeNodeTransformViews(Value(owner), vec3, quat, valueType, includeEuler, installCoordinates, raiseComponentTypeError);
}

bool createTransforms(se::Object *owner) {
    return initializeTransforms(owner, true);
}

template <size_t Index>
bool readView(se::State &state) {
    auto *owner = state.thisObject();
    Value released, predicate;
    if (!owner || !owner->getProperty("_isShellReleased", &predicate) ||
        !predicate.isObject() || !predicate.toObject()->call({}, owner, &released)) return false;
    constexpr bool math = Index >= 2 && Index < 5;
    if (math && released.isBoolean() && released.toBoolean()) {
        for (size_t i = 2; i < 5; ++i) {
            if (!owner->defineOwnProperty(NODE_RUNTIME_FIELDS[i], Value::Null)) return false;
        }
        if (!initializeTransforms(owner, false)) return false;
    } else {
        for (const auto *field : NODE_RUNTIME_FIELDS) {
            if (!owner->defineOwnProperty(field, Value::Null)) return false;
        }
        const ScriptNodeViewOperations operations{createProcessor, createUIProperties, createTransforms};
        if (!initializeScriptNodeRuntimeViews(owner, operations, raiseComponentTypeError)) return false;
    }
    return owner->getProperty(NODE_RUNTIME_FIELDS[Index], &state.rval());
}

#define CC_NODE_VIEW_GETTER(Index)                         \
    bool readView##Index(se::State &state) {              \
        return readView<Index>(state);                    \
    }                                                     \
    SE_BIND_FUNC(readView##Index)
CC_NODE_VIEW_GETTER(0)
CC_NODE_VIEW_GETTER(1)
CC_NODE_VIEW_GETTER(2)
CC_NODE_VIEW_GETTER(3)
CC_NODE_VIEW_GETTER(4)
CC_NODE_VIEW_GETTER(5)
CC_NODE_VIEW_GETTER(6)
CC_NODE_VIEW_GETTER(7)
CC_NODE_VIEW_GETTER(8)
CC_NODE_VIEW_GETTER(9)
#undef CC_NODE_VIEW_GETTER
} // namespace

bool initializeNativeNodeViewFactories(std::vector<Value> &getters) {
    se::HandleObject functions(se::Object::createPlainObject());
    if (!functions) return false;
    const auto callbacks = {_SE(readView0), _SE(readView1), _SE(readView2), _SE(readView3), _SE(readView4),
                            _SE(readView5), _SE(readView6), _SE(readView7), _SE(readView8), _SE(readView9)};
    size_t index = 0;
    for (const auto callback : callbacks) {
        const auto *name = NODE_RUNTIME_FIELDS[index++];
        Value getter;
        if (!functions->defineFunction(name, callback) || !functions->getProperty(name, &getter) || !getter.isObject()) return false;
        getters.emplace_back(getter.toObject(), true);
    }
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        vec3.setUndefined();
        quat.setUndefined();
        valueType.setUndefined();
    });
    return true;
}

} // namespace cc::bindings
#endif
