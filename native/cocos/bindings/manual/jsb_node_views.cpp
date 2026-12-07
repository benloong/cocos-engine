/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/jsb_node_views.h"
#include "bindings/manual/jsb_node_events.h"
#include "bindings/manual/jsb_pointer_dispatcher.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <array>
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativeComponentFlags.h"
    #include "bindings/manual/NativeNodeRuntime.h"
    #include "bindings/manual/NativePointerMethods.h"

namespace cc::bindings {
namespace {
using Value = v8::Local<v8::Value>;
using Object = v8::Local<v8::Object>;
using Arguments = std::vector<Value>;

enum Method {
    FIELD,
    COORDINATE_GET,
    COORDINATE_SET,
    COORDINATE_INSTALL,
    UI_TRANSFORM,
    ENABLED,
    SET_ENABLED,
    REATTACH,
    DESTROY,
    CHILDREN_GET,
    CHILDREN_SET,
};

se::Value sharedProcessor, processorTarget, processorConstructor, uiProperties, vec3, quat, valueType;
se::Value arrayForEach, arrayIncludes;

v8::Isolate *isolate() { return v8::Isolate::GetCurrent(); }
v8::Local<v8::Context> context() { return isolate()->GetCurrentContext(); }
v8::Local<v8::String> key(const char *name) {
    return v8::String::NewFromUtf8(isolate(), name, v8::NewStringType::kInternalized).ToLocalChecked();
}
Value undefined() { return v8::Undefined(isolate()); }
bool truth(Value value) { return value->BooleanValue(isolate()); }
Value js(const se::Value &value) { return value.toObject()->_getJSObject(); }
void root(Value value, se::Value &stored) {
    stored.setUndefined();
    se::internal::jsToSeValue(isolate(), value, &stored);
}
bool fail(const char *message) {
    isolate()->ThrowException(v8::Exception::TypeError(key(message)));
    return false;
}
bool get(Value owner, Value name, Value &value) {
    return nativeNodeViewCompatibility().read(owner, name, value);
}
bool get(Value owner, const char *name, Value &value) { return get(owner, key(name), value); }
bool set(Value owner, Value name, Value value) {
    return nativeNodeViewCompatibility().write(owner, name, value);
}
bool call(Value method, Value receiver, const Arguments &arguments, Value &result) {
    return nativeNodeViewCompatibility().call(method, receiver, arguments, result);
}
bool dynamic(Value receiver, const char *name, const Arguments &arguments, Value &result) {
    Value method;
    return get(receiver, name, method) && call(method, receiver, arguments, result);
}
bool optional(Value receiver, const char *name, const Arguments &arguments, Value &result) {
    Value method;
    if (!get(receiver, name, method)) return false;
    result = undefined();
    return method->IsNullOrUndefined() || call(method, receiver, arguments, result);
}
bool each(Value iterable, const std::function<bool(Value)> &visit) {
    return nativeNodeViewCompatibility().iterate(iterable, visit);
}
bool dataField(Value owner, const char *name, Value value) {
    return nativeNodeViewCompatibility().dataField(owner, name, value);
}

// These accessors retain raw receivers, keys and values on the compatible VM
// path. The tag lets existing native callers invoke them without re-entering a binding.
void callback(const v8::FunctionCallbackInfo<v8::Value> &args) {
    Arguments arguments;
    for (int i = 0; i < args.Length(); ++i) arguments.push_back(args[i]);
    Value result;
    if (dispatchNativeNodeViewMethod(args.Data().As<v8::Array>(), args.This(), arguments, result)) {
        args.GetReturnValue().Set(result);
    }
}

bool make(Method method, const char *name, int length, const Arguments &captures, Value &result) {
    const auto data = v8::Array::New(isolate(), static_cast<int>(captures.size() + 2));
    if (!data->CreateDataProperty(context(), 1, v8::Integer::New(isolate(), method)).FromMaybe(false)) return false;
    for (uint32_t i = 0; i < captures.size(); ++i) {
        if (!data->CreateDataProperty(context(), i + 2, captures[i]).FromMaybe(false)) return false;
    }
    v8::Local<v8::Function> function;
    if (!v8::Function::New(context(), callback, data, length, v8::ConstructorBehavior::kThrow).ToLocal(&function)) return false;
    function->SetName(key(name));
    if (!tagNativeNodeViewMethod(function, data)) return false;
    result = function;
    return true;
}

bool initializeViews(Value receiver) {
    se::Value owner;
    root(receiver, owner);
    return owner.isObject() && initializeScriptNodeViews(owner.toObject());
}

bool publishTransformAccessor(Value owner, Value name, const se::Value &getter, const se::Value &setter) {
    const auto arguments = v8::Array::New(isolate(), 3);
    se::Value slots;
    if (!arguments->CreateDataProperty(context(), 0, owner).FromMaybe(false) ||
        !arguments->CreateDataProperty(context(), 1, name).FromMaybe(false)) return false;
    root(arguments, slots);
    return cc::bindings::publishNodeTransformAccessor(slots, getter, setter, fail);
}

bool visitNodeVectorCoordinates(const se::Value &keys, const se::Value &mapper) {
    Value selected;
    if (!js(keys).As<v8::Array>()->Get(context(), 0).ToLocal(&selected)) return false;
    return each(selected, [&](Value coordinate) {
        const auto slot = v8::Array::New(isolate(), 1);
        se::Value raw;
        if (!slot->CreateDataProperty(context(), 0, coordinate).FromMaybe(false)) return false;
        root(slot, raw);
        return mapper.toObject()->call({raw}, nullptr);
    });
}

bool installNodeCoordinate(Value view, Value name, Value values, Value offset, Value index) {
    se::Value buffer, get, set;
    if (offset->IsUint32() && index->IsUint32()) {
        root(values, buffer);
        if (!cc::bindings::createNodeCoordinateAccessors(buffer, offset.As<v8::Uint32>()->Value(),
                                                         index.As<v8::Uint32>()->Value(), get, set, fail)) return false;
    } else {
        Value getter, setter;
        const Arguments captures{values, offset, index};
        if (!make(COORDINATE_GET, "get", 0, captures, getter) ||
            !make(COORDINATE_SET, "set", 1, captures, setter)) return false;
        root(getter, get);
        root(setter, set);
    }
    return publishTransformAccessor(view, name, get, set);
}

bool coordinates(Value node, Value values) {
    const auto entries = v8::Array::New(isolate(), 3);
    for (int i = 0; i < 3; ++i) {
        const auto tuple = v8::Array::New(isolate(), 3), names = v8::Array::New(isolate(), i == 1 ? 4 : 3);
        const char *axes[]{"x", "y", "z", "w"};
        for (int axis = 0; axis < (i == 1 ? 4 : 3); ++axis) names->CreateDataProperty(context(), axis, key(axes[axis])).Check();
        tuple->CreateDataProperty(context(), 0, key(NODE_RUNTIME_FIELDS[i + 2])).Check();
        tuple->CreateDataProperty(context(), 1, names).Check();
        tuple->CreateDataProperty(context(), 2, v8::Integer::New(isolate(), i == 0 ? 0 : i == 1 ? 3
                                                                                                : 7))
            .Check();
        entries->CreateDataProperty(context(), i, tuple).Check();
    }
    return each(entries, [&](Value tuple) {
        std::array<Value, 3> parts;
        Object boxed;
        Value iteratorMethod, iterator, next;
        if (!tuple->ToObject(context()).ToLocal(&boxed) || !boxed->Get(context(), v8::Symbol::GetIterator(isolate())).ToLocal(&iteratorMethod) || !call(iteratorMethod, tuple, {}, iterator)) return false;
        if (!iterator->IsObject()) return fail("Invalid Node transform tuple iterator");
        if (!get(iterator, "next", next)) return false;
        bool done = false;
        for (auto &part : parts) {
            part = undefined();
            if (done) continue;
            Value step, finished;
            if (!call(next, iterator, {}, step)) return false;
            if (!step->IsObject()) return fail("Invalid Node transform tuple result");
            if (!get(step, "done", finished)) return false;
            done = truth(finished);
            if (!done && !get(step, "value", part)) return false;
        }
        if (!done) {
            Value closing, ignored;
            if (!get(iterator, "return", closing)) return false;
            if (!closing->IsNullOrUndefined()) {
                if (!call(closing, iterator, {}, ignored)) return false;
                if (!ignored->IsObject()) return fail("Invalid Node transform tuple close");
            }
        }
        const auto name = parts[0], names = parts[1], offset = parts[2];
        Value view, method, install, ignored;
        if (!get(node, name, view) || !get(names, "forEach", method) || !make(COORDINATE_INSTALL, "", 2, {view, values, offset}, install)) return false;
        if (method->StrictEquals(js(arrayForEach)) && names->IsArray()) {
            const auto array = names.As<v8::Array>();
            for (uint32_t i = 0; i < array->Length(); ++i) {
                Value coordinate;
                if (!array->Get(context(), i).ToLocal(&coordinate) ||
                    !installNodeCoordinate(view, coordinate, values, offset, v8::Integer::NewFromUnsigned(isolate(), i))) return false;
            }
        } else if (!call(method, names, {install}, ignored))
            return false;
        return installNativeNodeVectorAccessor(node, name, view, names);
    });
}
bool installNodeCoordinates(const se::Value &owner, const se::Value &values) {
    return coordinates(js(owner), js(values));
}
bool createNodeProcessor(se::Object *owner, se::Value &result) {
    se::HandleObject nodeSlot(se::Object::createArrayObject(1));
    return nodeSlot && nodeSlot->defineOwnProperty("0", se::Value(owner)) &&
           cc::bindings::createNodeProcessorView(processorTarget, processorConstructor, se::Value(nodeSlot),
                                                 sharedProcessor, result, fail);
}

bool createNodeUIProps(se::Value &result) {
    return cc::bindings::allocateNodeView(uiProperties, result);
}

bool installNodeUIAccessor(se::Object *object) {
    const auto owner = object->_getJSObject();
    Value props;
    Value getter;
    const auto descriptor = v8::Object::New(isolate());
    return get(owner, "_uiProps", props) && make(UI_TRANSFORM, "get", 0, {owner}, getter) &&
           descriptor->CreateDataProperty(context(), key("get"), getter).FromMaybe(false) &&
           nativeNodeViewCompatibility().define(props, key("uiTransformComp"), descriptor);
}

bool installNodeTransformViews(se::Object *object) {
    return cc::bindings::initializeNodeTransformViews(se::Value(object), vec3, quat, valueType, true, installNodeCoordinates, fail);
}

} // namespace

bool dispatchNativeNodeViewMethod(v8::Local<v8::Array> data, Value receiver,
                                  const Arguments &arguments, Value &result) {
    Value operation, name, value, method, ignored;
    if (!data->Get(context(), 1).ToLocal(&operation)) return false;
    const auto kind = static_cast<Method>(operation.As<v8::Int32>()->Value());
    const auto arg = [&](size_t i) { return i < arguments.size() ? arguments[i] : undefined(); };
    const auto capture = [&](uint32_t i, Value &target) { return data->Get(context(), i + 1).ToLocal(&target); };
    result = undefined();
    if (kind == CHILDREN_GET) return dynamic(receiver, "_getChildrenView", {}, result);
    if (kind == CHILDREN_SET) return dynamic(receiver, "_setChildrenView", {arg(0)}, ignored);
    if (kind == FIELD) {
        if (!capture(1, name) || !optional(receiver, "_isShellReleased", {}, value)) return false;
        const auto names = v8::Array::New(isolate(), 3);
        for (int i = 0; i < 3; ++i) names->CreateDataProperty(context(), i, key(NODE_RUNTIME_FIELDS[i + 2])).Check();
        bool releasedMath = false;
        if (truth(value)) {
            if (!get(names, "includes", method)) return false;
            if (method->StrictEquals(js(arrayIncludes)))
                releasedMath = name->StrictEquals(key("_lpos")) || name->StrictEquals(key("_lrot")) || name->StrictEquals(key("_lscale"));
            else {
                if (!call(method, names, {name}, value)) return false;
                releasedMath = truth(value);
            }
        }
        if (releasedMath) {
            se::Value owner;
            if (!each(names, [&](Value field) { v8::String::Utf8Value text(isolate(), field); return dataField(receiver, *text, v8::Null(isolate())); })) return false;
            root(receiver, owner);
            if (!cc::bindings::initializeNodeTransformViews(owner, vec3, quat, valueType, false, installNodeCoordinates, fail)) return false;
        } else {
            const auto all = v8::Array::New(isolate(), 10);
            for (int i = 0; i < 10; ++i) all->CreateDataProperty(context(), i, key(NODE_RUNTIME_FIELDS[i])).Check();
            if (!each(all, [&](Value field) { v8::String::Utf8Value text(isolate(), field); return dataField(receiver, *text, v8::Null(isolate())); }) || !initializeViews(receiver)) return false;
        }
        return get(receiver, name, result);
    }
    if (kind == COORDINATE_GET || kind == COORDINATE_SET) {
        Value values, offset, index, property;
        if (!capture(1, values) || !capture(2, offset) || !capture(3, index) || !add_native_pointer_values(offset, index, property)) return false;
        return kind == COORDINATE_GET ? get(values, property, result) : set(values, property, arg(0));
    }
    if (kind == COORDINATE_INSTALL) {
        Value view, values, offset;
        return capture(1, view) && capture(2, values) && capture(3, offset) && installNodeCoordinate(view, arg(0), values, offset, arg(1));
    }
    if (kind == UI_TRANSFORM) return capture(1, value) && dynamic(value, "getComponent", {key("cc.UITransform")}, result);
    if (kind == REATTACH) return true;
    if (!get(receiver, "node", value)) return false;
    if (kind == ENABLED) return nativeNodeViewCompatibility().input("_inputEnabled", {value}, result);
    if (kind == SET_ENABLED) return nativeNodeViewCompatibility().input("_setInputEnabled", {value, arg(0), arg(1)->IsUndefined() ? Value(v8::False(isolate())) : arg(1)}, ignored);
    return dynamic(value, "_destroyShellProcessor", {}, ignored);
}

bool installNativeNodeVectorAccessor(Value owner, Value name, Value view, Value keys) {
    se::Value viewSlot, keySlot, getter, setter;
    const auto viewArray = v8::Array::New(isolate(), 1);
    const auto keyArray = v8::Array::New(isolate(), 1);
    if (!viewArray->CreateDataProperty(context(), 0, view).FromMaybe(false) ||
        !keyArray->CreateDataProperty(context(), 0, keys).FromMaybe(false)) return false;
    root(viewArray, viewSlot);
    root(keyArray, keySlot);
    return cc::bindings::createNodeVectorAccessors(viewSlot, keySlot, getter, setter, visitNodeVectorCoordinates, fail) &&
           publishTransformAccessor(owner, name, getter, setter);
}

bool initializeScriptNodeViews(se::Object *owner) {
    const ScriptNodeViewOperations operations{
        createNodeProcessor, createNodeUIProps, installNodeUIAccessor, installNodeTransformViews};
    return initializeScriptNodeRuntimeViews(owner, operations, fail);
}

bool initializeNativeNodeViewFactories() {
    auto *global = se::ScriptEngine::getInstance()->getGlobalObject();
    se::Value array, prototype;
    if (!global->getProperty("Array", &array) || !array.isObject() ||
        !array.toObject()->getProperty("prototype", &prototype) || !prototype.isObject() ||
        !prototype.toObject()->getProperty("forEach", &arrayForEach) ||
        !prototype.toObject()->getProperty("includes", &arrayIncludes)) return false;
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        for (auto *value : {&sharedProcessor, &processorTarget, &processorConstructor, &uiProperties,
                            &vec3, &quat, &valueType, &arrayForEach, &arrayIncludes}) {
            value->setUndefined();
        }
    });
    return true;
}

bool configureNativeNodeViews(const se::Value &metadata, const se::Value &reflectGet,
                              se::Value &runtime) {
    const auto read = [&](const char *field, se::Value &result) {
        return reflectGet.toObject()->call({metadata, se::Value(field)}, nullptr, &result);
    };
    for (const auto &[field, value] : {std::pair<const char *, se::Value *>{"processor", &sharedProcessor},
                                       {"ui", &uiProperties},
                                       {"vec3", &vec3},
                                       {"quat", &quat},
                                       {"valueType", &valueType}}) {
        if (!read(field, *value) || !value->isObject() || !value->toObject()->isFunction()) return fail("Invalid Node runtime metadata");
    }
    se::Value legacy;
    if (!read("legacy", legacy) || !legacy.isObject()) return fail("Invalid Node legacy namespace");
    publishSharedNodeRuntimeTypes(legacy, vec3, quat, valueType);

    se::Value prototype;
    if (!bind_node_event_processor(sharedProcessor.toObject()) ||
        !createNodeProcessorConstructor(sharedProcessor, processorTarget, prototype, processorConstructor, fail)) return false;
    auto owner = js(prototype).As<v8::Object>();
    const struct {
        const char *name;
        Method method;
        int length;
    } methods[]{{"setEnabled", SET_ENABLED, 1}, {"reattach", REATTACH, 0}, {"destroy", DESTROY, 0}};
    Value method;
    for (const auto &entry : methods) {
        if (!make(entry.method, entry.name, entry.length, {}, method) ||
            !owner->DefineOwnProperty(context(), key(entry.name), method, v8::None).FromMaybe(false)) return false;
    }
    if (!make(ENABLED, "get", 0, {}, method)) return false;
    v8::PropertyDescriptor enabled(method, undefined());
    enabled.set_configurable(true);
    if (!owner->DefineProperty(context(), key("isEnabled"), enabled).FromMaybe(false)) return false;

    se::HandleObject packet(se::Object::createPlainObject());
    se::HandleObject getters(se::Object::createPlainObject());
    if (!packet || !getters) return false;
    for (const auto *field : NODE_RUNTIME_FIELDS) {
        se::Value getter;
        if (!make(FIELD, "", 0, {key(field)}, method)) return false;
        root(method, getter);
        if (!getters->defineOwnProperty(field, getter)) return false;
    }
    if (!packet->defineOwnProperty("getters", se::Value(getters)) ||
        !packet->defineOwnProperty("processor", processorConstructor)) return false;
    runtime.setObject(packet, true);
    return true;
}

bool createNativeNodeChildrenAccessors(se::Value &getter, se::Value &setter) {
    Value getChildren, setChildren;
    if (!make(CHILDREN_GET, "get", 0, {}, getChildren) || !make(CHILDREN_SET, "set", 1, {}, setChildren)) return false;
    root(getChildren, getter);
    root(setChildren, setter);
    return true;
}
bool bindNativeNodePointerViews(se::Object *nodePrototype) {
    if (!processorConstructor.isObject()) return true;
    se::Value prototype;
    return processorConstructor.toObject()->getProperty("prototype", &prototype) && prototype.isObject() &&
           bind_pointer_node_views(nodePrototype, prototype.toObject());
}
} // namespace cc::bindings
#endif
