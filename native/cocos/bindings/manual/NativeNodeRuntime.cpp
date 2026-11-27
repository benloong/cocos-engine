/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeNodeRuntime.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <array>
    #include <functional>
    #include "bindings/auto/jsb_scene_auto.h"
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativeCallbackStorage.h"
    #include "bindings/manual/NativeCallbackTarget.h"
    #include "bindings/manual/NativePointerMethods.h"
    #include "bindings/manual/jsb_node_events.h"
    #include "bindings/manual/jsb_pointer_dispatcher.h"

namespace {
using Value = v8::Local<v8::Value>;
using Object = v8::Local<v8::Object>;
using Arguments = std::vector<Value>;
enum Method { FIELD,
              COORDINATE_GET,
              COORDINATE_SET,
              VECTOR_GET,
              VECTOR_SET,
              UI_TRANSFORM,
              MASKS_GET,
              MASKS_SET,
              ENABLED,
              SET_ENABLED,
              REATTACH,
              DESTROY,
              COORDINATE_INSTALL,
              NODE_CTOR,
              CHILDREN_GET,
              CHILDREN_SET,
              NO_SETTER };
struct NativeMethod {
    se::Value function;
    bool (*callback)(se::State&);
    bool instance;
};
std::vector<NativeMethod> nativeMethods;
std::array<se::Value, 10> runtimeGetters;
se::Value sharedProcessor, processorConstructor, uiProperties, vec3, quat, valueType;
se::Value reflectGet, reflectSet, reflectConstruct, defineProperty, objectPrototype, arrayForEach, arrayIncludes;
se::Value legacy, nodeCtorFunction;
v8::Global<v8::Private> methodKey;
const char* const fields[]{"_eventProcessor", "_uiProps", "_lpos", "_lrot", "_lscale", "_euler", "_sharedUint32Arr", "_sharedInt32Arr", "_sharedUint8Arr", "_sharedFloat32Arr"};

auto* isolate() { return v8::Isolate::GetCurrent(); }
auto context() { return isolate()->GetCurrentContext(); }
auto key(const char* name) { return v8::String::NewFromUtf8(isolate(), name).ToLocalChecked(); }
Value undefined() { return v8::Undefined(isolate()); }
Value js(const se::Value& value) { return value.toObject()->_getJSObject(); }
void root(Value value, se::Value& stored) {
    se::internal::jsToSeValue(isolate(), value, &stored);
    if (stored.isObject()) stored.setObject(stored.toObject(), true);
}
bool fail(const char* message) {
    isolate()->ThrowException(v8::Exception::TypeError(key(message)));
    return false;
}
bool truth(Value value) { return value->BooleanValue(isolate()); }
bool run(Object data, Value receiver, const Arguments& arguments, Value& result);
bool tagged(Value method, Value& data) {
    data = undefined();
    return !method->IsFunction() || method->IsProxy() || methodKey.IsEmpty() || method.As<v8::Object>()->GetPrivate(context(), methodKey.Get(isolate())).ToLocal(&data);
}
bool own(Object object, const char* name, Value& result) {
    Value descriptor;
    return object->GetOwnPropertyDescriptor(context(), key(name)).ToLocal(&descriptor) && descriptor->IsObject() && descriptor.As<v8::Object>()->Get(context(), key("value")).ToLocal(&result);
}
bool get(Value receiver, Value name, Value& result) {
    if (receiver->IsObject() && !receiver->IsProxy() && name->IsString()) {
        Value descriptor, getter, data;
        if (!receiver.As<v8::Object>()->GetOwnPropertyDescriptor(context(), name.As<v8::String>()).ToLocal(&descriptor)) return false;
        if (descriptor->IsObject() && own(descriptor.As<v8::Object>(), "get", getter)) {
            if (!tagged(getter, data)) return false;
            if (data->IsArray()) return run(data.As<v8::Object>(), receiver, {}, result);
        }
    }
    Object object;
    if (!receiver->ToObject(context()).ToLocal(&object)) return false;
    v8::Local<v8::Name> property;
    if (!native_pointer_property_key(name, property)) return false;
    if (receiver->IsObject()) return object->Get(context(), property).ToLocal(&result);
    Value args[]{object, property, receiver};
    return js(reflectGet).As<v8::Function>()->Call(context(), undefined(), 3, args).ToLocal(&result);
}
bool get(Value receiver, const char* name, Value& result) { return get(receiver, key(name), result); }
bool set(Value receiver, Value name, Value value) {
    if (receiver->IsObject() && !receiver->IsProxy()) {
        v8::Local<v8::Name> property;
        if (!native_pointer_property_key(name, property)) return false;
        Value descriptor, setter, data, writable;
        if (!receiver.As<v8::Object>()->GetOwnPropertyDescriptor(context(), property).ToLocal(&descriptor)) return false;
        if (descriptor->IsObject()) {
            if (own(descriptor.As<v8::Object>(), "set", setter)) {
                if (!tagged(setter, data)) return false;
                if (data->IsArray()) {
                    Value ignored;
                    return run(data.As<v8::Object>(), receiver, {value}, ignored);
                }
            }
            if (own(descriptor.As<v8::Object>(), "writable", writable) && writable->IsTrue()) {
                const auto written = receiver.As<v8::Object>()->Set(context(), property, value);
                return written.IsJust() && (written.FromJust() || fail("Readonly Node runtime field"));
            }
        }
        if (receiver->IsTypedArray()) {
            const auto written = receiver.As<v8::Object>()->Set(context(), property, value);
            return written.IsJust() && (written.FromJust() || fail("Readonly Node runtime coordinate"));
        }
    }
    Object object;
    if (!receiver->ToObject(context()).ToLocal(&object)) return false;
    Value args[]{object, name, value, receiver}, written;
    return js(reflectSet).As<v8::Function>()->Call(context(), undefined(), 4, args).ToLocal(&written) && (written->IsTrue() || fail("Readonly Node runtime field"));
}
bool set(Value receiver, const char* name, Value value) { return set(receiver, key(name), value); }
bool call(Value method, Value receiver, const Arguments& arguments, Value& result) {
    Value data;
    if (!tagged(method, data)) return false;
    if (data->IsArray()) return run(data.As<v8::Object>(), receiver, arguments, result);
    for (const auto& native : nativeMethods) {
        if (!method->StrictEquals(js(native.function))) continue;
        se::Value wrapped;
        if (native.instance) {
            auto* object = receiver->IsObject() && !receiver->IsProxy() ? se::internal::getPrivate(isolate(), receiver) : nullptr;
            if (!object || !object->getPrivateData() || (object->_getClass() != __jsb_cc_Node_class && object->_getClass() != __jsb_cc_Scene_class)) break;
            se::internal::jsToSeValue(isolate(), receiver, &wrapped);
        }
        se::ValueArray values(arguments.size());
        for (size_t i = 0; i < arguments.size(); ++i) se::internal::jsToSeValue(isolate(), arguments[i], &values[i]);
        se::State state(native.instance ? wrapped.toObject() : nullptr, values);
        v8::TryCatch catcher(isolate());
        native.callback(state);
        if (catcher.HasCaught()) {
            catcher.ReThrow();
            return false;
        }
        se::internal::seToJsValue(isolate(), state.rval(), &result);
        return true;
    }
    bool handled;
    if (!invoke_native_node_processor_method(receiver, method, arguments, result, handled)) return false;
    if (handled) return true;
    if (!invoke_native_pointer_dispatcher_method(receiver, method, arguments, result, handled)) return false;
    if (handled) return true;
    if (!invoke_native_callback_method(receiver, method, arguments, result, handled)) return false;
    if (handled) return true;
    if (!project_native_callback_storage(receiver)) return false;
    for (const auto argument : arguments)
        if (!project_native_callback_storage(argument)) return false;
    if (!method->IsFunction()) return fail("Node runtime method is not callable");
    return method.As<v8::Function>()->Call(context(), receiver, static_cast<int>(arguments.size()), const_cast<Value*>(arguments.data())).ToLocal(&result);
}
bool dynamic(Value receiver, const char* name, Arguments arguments, Value& result) {
    Value method;
    return get(receiver, name, method) && call(method, receiver, arguments, result);
}
bool optional(Value receiver, const char* name, Arguments arguments, Value& result) {
    Value method;
    if (!get(receiver, name, method)) return false;
    result = undefined();
    return method->IsNullOrUndefined() || call(method, receiver, arguments, result);
}
bool globalNode(Value& result) {
    Value ns;
    return get(context()->Global(), "jsb", ns) && get(ns, "Node", result);
}
bool globalDirector(Value& result) {
    Value ns;
    return get(context()->Global(), "jsb", ns) && get(ns, "Director", result);
}
bool input(const char* name, Arguments arguments, Value& result) {
    Value node;
    return globalNode(node) && dynamic(node, name, std::move(arguments), result);
}
bool define(Value owner, Value name, Object descriptor) {
    Value object, method, ignored;
    if (!get(context()->Global(), "Object", object) || !get(object, "defineProperty", method)) return false;
    // Only optimize our own ordinary descriptors without inherited fields.
    bool ordinary = method->StrictEquals(js(defineProperty)) && owner->IsObject();
    for (const char* field : {"enumerable", "configurable", "value", "writable", "get", "set"}) {
        if (!descriptor->HasOwnProperty(context(), key(field)).FromMaybe(false) && js(objectPrototype).As<v8::Object>()->Has(context(), key(field)).FromMaybe(true)) ordinary = false;
    }
    if (!ordinary) return call(method, object, {owner, name, descriptor}, ignored);
    v8::Local<v8::Name> property;
    if (!native_pointer_property_key(name, property)) return false;
    Value value, writable, getter, setter, enumerable, configurable;
    const bool data = own(descriptor, "value", value), hasGet = own(descriptor, "get", getter), hasSet = own(descriptor, "set", setter);
    if (data) {
        if (!get(descriptor, "writable", writable) || !get(descriptor, "enumerable", enumerable) || !get(descriptor, "configurable", configurable)) return false;
        v8::PropertyDescriptor native(value, truth(writable));
        native.set_enumerable(truth(enumerable));
        native.set_configurable(truth(configurable));
        const auto defined = owner.As<v8::Object>()->DefineProperty(context(), property, native);
        return defined.IsJust() && (defined.FromJust() || fail("Cannot define Node runtime field"));
    }
    if (!hasGet && !hasSet) return call(method, object, {owner, name, descriptor}, ignored);
    v8::PropertyDescriptor native(hasGet ? getter : Value(), hasSet ? setter : Value());
    if (own(descriptor, "enumerable", enumerable)) native.set_enumerable(truth(enumerable));
    if (own(descriptor, "configurable", configurable)) native.set_configurable(truth(configurable));
    const auto defined = owner.As<v8::Object>()->DefineProperty(context(), property, native);
    return defined.IsJust() && (defined.FromJust() || fail("Cannot define Node runtime accessor"));
}
bool dataField(Value owner, const char* name, Value value) {
    const auto descriptor = v8::Object::New(isolate());
    for (const char* flag : {"configurable", "enumerable", "writable"}) descriptor->CreateDataProperty(context(), key(flag), v8::True(isolate())).Check();
    descriptor->CreateDataProperty(context(), key("value"), value).Check();
    return define(owner, key(name), descriptor);
}
bool construct(Value constructor, Arguments arguments, Value newTarget, Value& result) {
    const auto values = v8::Array::New(isolate(), static_cast<int>(arguments.size()));
    for (uint32_t i = 0; i < arguments.size(); ++i) values->CreateDataProperty(context(), i, arguments[i]).Check();
    Value args[]{constructor, values, newTarget};
    return js(reflectConstruct).As<v8::Function>()->Call(context(), undefined(), 3, args).ToLocal(&result);
}
bool allocate(Value constructor, Value& result) {
    Value prototype;
    if (!get(constructor, "prototype", prototype)) return false;
    const auto object = v8::Object::New(isolate());
    if (!object->SetPrototype(context(), prototype->IsObject() ? prototype : js(objectPrototype)).FromMaybe(false)) return false;
    result = object;
    return true;
}
bool math(bool rotation, bool scale, Value& result) {
    const auto constructor = js(rotation ? quat : vec3);
    if (constructor.As<v8::Object>()->GetPrototype()->StrictEquals(js(valueType))) {
        if (!allocate(constructor, result)) return false;
    } else if (!construct(constructor.As<v8::Object>()->GetPrototype(), {}, constructor, result))
        return false;
    const auto initial = v8::Integer::New(isolate(), scale ? 1 : 0);
    for (const char* name : {"x", "y", "z"})
        if (!set(result, name, initial)) return false;
    return !rotation || set(result, "w", v8::Integer::New(isolate(), 1));
}
void callback(const v8::FunctionCallbackInfo<v8::Value>& args) {
    Arguments arguments;
    for (int i = 0; i < args.Length(); ++i) arguments.push_back(args[i]);
    Value result;
    if (run(args.Data().As<v8::Object>(), args.This(), arguments, result)) args.GetReturnValue().Set(result);
}
bool make(Method method, const char* name, int length, Arguments captures, Value& result, bool constructible = false) {
    const auto data = v8::Array::New(isolate(), static_cast<int>(captures.size() + 1));
    data->CreateDataProperty(context(), 0, v8::Integer::New(isolate(), method)).Check();
    for (uint32_t i = 0; i < captures.size(); ++i) data->CreateDataProperty(context(), i + 1, captures[i]).Check();
    v8::Local<v8::Function> function;
    if (!v8::Function::New(context(), callback, data, length, constructible ? v8::ConstructorBehavior::kAllow : v8::ConstructorBehavior::kThrow).ToLocal(&function)) return false;
    function->SetName(key(name));
    if (!function->SetPrivate(context(), methodKey.Get(isolate()), data).FromMaybe(false)) return false;
    result = function;
    return true;
}
bool accessor(Value owner, Value name, Method getter, Method setter, Arguments captures, bool configurable = true, bool enumerable = true) {
    Value getMethod, setMethod;
    const auto descriptor = v8::Object::New(isolate());
    if (!make(getter, "get", 0, captures, getMethod)) return false;
    descriptor->CreateDataProperty(context(), key("get"), getMethod).Check();
    if (setter != NO_SETTER) {
        if (!make(setter, "set", 1, captures, setMethod)) return false;
        descriptor->CreateDataProperty(context(), key("set"), setMethod).Check();
    }
    if (configurable || enumerable) {
        descriptor->CreateDataProperty(context(), key("configurable"), v8::Boolean::New(isolate(), configurable)).Check();
        descriptor->CreateDataProperty(context(), key("enumerable"), v8::Boolean::New(isolate(), enumerable)).Check();
    }
    return define(owner, name, descriptor);
}
bool each(Value iterable, const std::function<bool(Value)>& body) {
    Object boxed;
    Value method, iterator, next;
    if (!iterable->ToObject(context()).ToLocal(&boxed) || !boxed->Get(context(), v8::Symbol::GetIterator(isolate())).ToLocal(&method)) return false;
    if (!call(method, iterable, {}, iterator)) return false;
    if (!iterator->IsObject()) return fail("Invalid Node runtime iterator");
    if (!get(iterator, "next", next)) return false;
    while (true) {
        Value step, done, value, ignored;
        if (!call(next, iterator, {}, step)) return false;
        if (!step->IsObject()) return fail("Invalid Node runtime iterator result");
        if (!get(step, "done", done)) return false;
        if (truth(done)) return true;
        if (!get(step, "value", value)) return false;
        v8::TryCatch catcher(isolate());
        if (!body(value)) {
            if (catcher.HasCaught()) {
                const auto error = catcher.Exception();
                catcher.Reset();
                if (get(iterator, "return", method) && !method->IsNullOrUndefined()) call(method, iterator, {}, ignored);
                catcher.Reset();
                isolate()->ThrowException(error);
                if (catcher.HasCaught()) catcher.ReThrow();
            }
            return false;
        }
    }
}
bool coordinates(Value node, Value values) {
    const auto entries = v8::Array::New(isolate(), 3);
    for (int i = 0; i < 3; ++i) {
        const auto tuple = v8::Array::New(isolate(), 3), names = v8::Array::New(isolate(), i == 1 ? 4 : 3);
        const char* axes[]{"x", "y", "z", "w"};
        for (int axis = 0; axis < (i == 1 ? 4 : 3); ++axis) names->CreateDataProperty(context(), axis, key(axes[axis])).Check();
        tuple->CreateDataProperty(context(), 0, key(fields[i + 2])).Check();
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
        for (auto& part : parts) {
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
                if (!array->Get(context(), i).ToLocal(&coordinate) || !accessor(view, coordinate, COORDINATE_GET, COORDINATE_SET, {values, offset, v8::Integer::NewFromUnsigned(isolate(), i)})) return false;
            }
        } else if (!call(method, names, {install}, ignored))
            return false;
        return accessor(node, name, VECTOR_GET, VECTOR_SET, {view, names});
    });
}
bool typedArray(const char* name, Arguments arguments, Value& result) {
    Value constructor;
    if (!get(context()->Global(), name, constructor)) return false;
    // Native typed-array constructors run native code; user replacements are
    // selected at the same position and receive the original argument list.
    return construct(constructor, std::move(arguments), constructor, result);
}
bool mathViews(Value owner) {
    Value value, method, buffer, values;
    if (!math(false, false, value) || !set(owner, "_lpos", value) || !math(true, false, value) || !set(owner, "_lrot", value) || !math(false, true, value) || !set(owner, "_lscale", value) || !get(owner, "_getLocalTransformBuffer", method)) return false;
    if (method->IsFunction()) {
        if (!dynamic(owner, "_getLocalTransformBuffer", {}, buffer) || !typedArray("Float64Array", {buffer}, values) || !coordinates(owner, values)) return false;
    }
    return true;
}
bool constructProcessor(Value node, Value newTarget, Value target, Value& result) {
    const auto parent = target.As<v8::Object>()->GetPrototype();
    if (parent->StrictEquals(js(sharedProcessor))) {
        if (!allocate(newTarget, result)) return false;
        const char* const names[]{"claimedTouchIdList", "maskList", "cachedCameraPriority", "previousMouseIn", "bubblingTarget", "capturingTarget", "shouldHandleEventMouse", "shouldHandleEventTouch", "_dispatchingTouch", "_isEnabled", "_isMouseLeaveWindow", "_node"};
        Arguments values{v8::Array::New(isolate()), v8::Null(isolate()), v8::Integer::New(isolate(), 0), v8::False(isolate()), v8::Null(isolate()), v8::Null(isolate()), v8::False(isolate()), v8::False(isolate()), v8::Null(isolate()), v8::False(isolate()), v8::False(isolate()), node};
        for (size_t i = 0; i < values.size(); ++i)
            if (!set(result, names[i], values[i])) return false;
    } else if (!construct(parent, {node}, newTarget, result))
        return false;
    Value director, ignored, ns, enabled;
    if (!globalDirector(director)) return false;
    if (!director->IsNullOrUndefined() && !optional(director, "_bindPointerMouseState", {result}, ignored)) return false;
    if (!globalDirector(director)) return false;
    if (!director->IsNullOrUndefined() && !optional(director, "_bindPointerTouchState", {result}, ignored)) return false;
    if (!globalNode(ns) || !get(ns, "_inputEnabled", enabled)) return false;
    if (!enabled->IsFunction()) return true;
    const auto state = v8::Array::New(isolate(), 3);
    state->CreateDataProperty(context(), 0, node).Check();
    state->CreateDataProperty(context(), 1, v8::Integer::New(isolate(), -1)).Check();
    state->CreateDataProperty(context(), 2, v8::Null(isolate())).Check();
    return accessor(result, key("maskList"), MASKS_GET, MASKS_SET, {state});
}
void constructTrap(const v8::FunctionCallbackInfo<v8::Value>& args) {
    Value node, result;
    if (!get(args[1], "0", node)) return;
    if (constructProcessor(node, args[2], args[0], result)) args.GetReturnValue().Set(result);
}
bool runtimeViews(Value owner) {
    Value processor, ui, value, ns, create, method, ignored, buffer;
    const auto constructor = js(processorConstructor);
    if (!constructProcessor(owner, constructor, constructor.As<v8::Proxy>()->GetTarget(), processor) || !set(owner, "_eventProcessor", processor) || !get(owner, "_rememberShellProcessor", method)) return false;
    if (!method->IsNullOrUndefined()) {
        if (!get(owner, "_eventProcessor", value) || !call(method, owner, {value}, ignored)) return false;
    }
    if (!allocate(js(uiProperties), ui)) return false;
    const char* const uiFields[]{"_uiComp", "_opacity", "_localOpacity", "colorDirty", "_uiTransformComp", "_uiSkewComp", "_node"};
    Arguments initial{v8::Null(isolate()), v8::Integer::New(isolate(), 1), v8::Integer::New(isolate(), 1), v8::True(isolate()), v8::Null(isolate()), v8::Null(isolate()), owner};
    for (size_t i = 0; i < initial.size(); ++i)
        if (!set(ui, uiFields[i], initial[i])) return false;
    if (!set(owner, "_uiProps", ui) || !globalNode(ns) || !get(ns, "_createUIComponent", create)) return false;
    if (truth(create)) {
        if (!get(owner, "_uiProps", value) || !accessor(value, key("uiTransformComp"), UI_TRANSFORM, NO_SETTER, {owner}, false, false)) return false;
    }
    if (!mathViews(owner) || !math(false, false, value) || !set(owner, "_euler", value) || !dynamic(owner, "_initAndReturnSharedBuffer", {}, buffer)) return false;
    const char* const types[]{"Uint32Array", "Int32Array", "Uint8Array", "Float32Array"};
    const int offsets[]{0, 12, 16, 20}, lengths[]{3, 1, 4, 4};
    for (int i = 0; i < 4; ++i)
        if (!typedArray(types[i], {buffer, v8::Integer::New(isolate(), offsets[i]), v8::Integer::New(isolate(), lengths[i])}, value) || !set(owner, fields[i + 6], value)) return false;
    return optional(owner, "_rememberShellViews", {}, ignored);
}
bool run(Object data, Value receiver, const Arguments& arguments, Value& result) {
    const auto arg = [&](size_t i) -> Value { return i < arguments.size() ? arguments[i] : undefined(); };
    Value kindValue;
    if (!data->Get(context(), 0).ToLocal(&kindValue)) return false;
    const auto kind = static_cast<Method>(kindValue.As<v8::Int32>()->Value());
    result = undefined();
    const auto capture = [&](uint32_t index, Value& value) { return data->Get(context(), index).ToLocal(&value); };
    Value value, other, name, method, ignored;
    if (kind == NODE_CTOR) {
        const auto extras = v8::Object::New(isolate());
        extras->CreateDataProperty(context(), key("editorOnly"), v8::True(isolate())).Check();
        if (!set(receiver, "__nativeRefs", v8::Object::New(isolate())) || !set(receiver, "_parentRef", v8::Null(isolate())) || !set(receiver, "__jsb_ref_id", undefined()) || !set(receiver, "_iN$t", v8::Null(isolate())) || !set(receiver, "__editorExtras__", extras)) return false;
        if (!get(js(legacy), "game", value)) return false;
        if (!value->IsNullOrUndefined()) {
            if (!get(value, "_isCloning", other)) return false;
            if (truth(other) && !set(receiver, "_components", v8::Array::New(isolate()))) return false;
        }
        return runtimeViews(receiver) && dynamic(receiver, "getScene", {}, value) && set(receiver, "_scene", value) && set(receiver, "_prefab", v8::Null(isolate())) && set(receiver, "_originalSceneId", key("")) && set(receiver, "_children", v8::Array::New(isolate())) && set(receiver, "_registeredNodeEventTypeMask", v8::Integer::New(isolate(), 0));
    }
    if (kind == CHILDREN_GET) return dynamic(receiver, "_getChildrenView", {}, result);
    if (kind == CHILDREN_SET) return dynamic(receiver, "_setChildrenView", {arg(0)}, ignored);
    if (kind == FIELD) {
        if (!capture(1, name) || !optional(receiver, "_isShellReleased", {}, value)) return false;
        const auto names = v8::Array::New(isolate(), 3);
        for (int i = 0; i < 3; ++i) names->CreateDataProperty(context(), i, key(fields[i + 2])).Check();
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
            if (!each(names, [&](Value field) { v8::String::Utf8Value text(isolate(), field); return dataField(receiver, *text, v8::Null(isolate())); }) || !mathViews(receiver)) return false;
        } else {
            const auto all = v8::Array::New(isolate(), 10);
            for (int i = 0; i < 10; ++i) all->CreateDataProperty(context(), i, key(fields[i])).Check();
            if (!each(all, [&](Value field) { v8::String::Utf8Value text(isolate(), field); return dataField(receiver, *text, v8::Null(isolate())); }) || !runtimeViews(receiver)) return false;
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
        return capture(1, view) && capture(2, values) && capture(3, offset) && accessor(view, arg(0), COORDINATE_GET, COORDINATE_SET, {values, offset, arg(1)});
    }
    if (kind == VECTOR_GET || kind == VECTOR_SET) {
        if (!capture(1, value)) return false;
        if (kind == VECTOR_GET) {
            result = value;
            return true;
        }
        if (!truth(arg(0))) return true;
        if (!capture(2, other)) return false;
        return each(other, [&](Value coordinate) {
            Value component;
            v8::Local<v8::Name> property;
            return native_pointer_property_key(coordinate, property) && get(arg(0), coordinate, component) && set(value, property, component);
        });
    }
    if (kind == UI_TRANSFORM) return capture(1, value) && dynamic(value, "getComponent", {key("cc.UITransform")}, result);
    if (kind == MASKS_GET || kind == MASKS_SET) {
        Value state, current, previous, node;
        if (!capture(1, state)) return false;
        const auto array = state.As<v8::Array>();
        if (kind == MASKS_SET) {
            if (!array->Set(context(), 2, arg(0)).FromMaybe(false) || !input("_inputOrderRevision", {}, current)) return false;
            return array->Set(context(), 1, current).FromMaybe(false);
        }
        if (!input("_inputOrderRevision", {}, current) || !array->Get(context(), 1).ToLocal(&previous)) return false;
        if (!previous->StrictEquals(current)) {
            if (!array->Get(context(), 0).ToLocal(&node) || !input("_inputMasks", {node}, value) || !array->Set(context(), 2, value).FromMaybe(false) || !array->Set(context(), 1, current).FromMaybe(false)) return false;
        }
        return array->Get(context(), 2).ToLocal(&result);
    }
    if (kind == REATTACH) return true;
    if (!get(receiver, "node", value)) return false;
    if (kind == ENABLED) return input("_inputEnabled", {value}, result);
    if (kind == SET_ENABLED) return input("_setInputEnabled", {value, arg(0), arg(1)->IsUndefined() ? Value(v8::False(isolate())) : arg(1)}, ignored);
    return dynamic(value, "_destroyShellProcessor", {}, ignored);
}
void initialize() {
    if (!methodKey.IsEmpty()) return;
    methodKey.Reset(isolate(), v8::Private::New(isolate(), key("cc.node.runtime.method")));
    Value object, method, prototype;
    context()->Global()->Get(context(), key("Reflect")).ToLocal(&object);
    for (const auto& entry : {std::pair<const char*, se::Value*>{"get", &reflectGet}, {"set", &reflectSet}, {"construct", &reflectConstruct}}) {
        get(object, entry.first, method);
        root(method, *entry.second);
    }
    get(context()->Global(), "Object", object);
    get(object, "prototype", prototype);
    root(prototype, objectPrototype);
    get(object, "defineProperty", method);
    root(method, defineProperty);
    get(context()->Global(), "Array", object);
    get(object, "prototype", prototype);
    get(prototype, "forEach", method);
    root(method, arrayForEach);
    get(prototype, "includes", method);
    root(method, arrayIncludes);
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        nativeMethods.clear();
        for (auto& value : runtimeGetters) value.setUndefined();
        for (auto* value : {&sharedProcessor, &processorConstructor, &uiProperties, &vec3, &quat, &valueType, &reflectGet, &reflectSet, &reflectConstruct, &defineProperty, &objectPrototype, &arrayForEach, &arrayIncludes, &legacy, &nodeCtorFunction}) value->setUndefined();
        methodKey.Reset();
    });
}
} // namespace

bool register_native_node_runtime_method(se::Object* owner, const char* name, bool (*function)(se::State&), bool instance) {
    initialize();
    se::Value method;
    if (!owner->getProperty(name, &method) || !method.isObject()) return false;
    nativeMethods.push_back({se::Value(method.toObject(), true), function, instance});
    return true;
}
bool configure_native_node_runtime(Object metadata, Value& constructor) {
    initialize();
    Value value;
    for (const auto& entry : {std::pair<const char*, se::Value*>{"processor", &sharedProcessor}, {"ui", &uiProperties}, {"vec3", &vec3}, {"quat", &quat}, {"valueType", &valueType}}) {
        if (!get(metadata, entry.first, value) || !value->IsFunction()) return fail("Invalid Node runtime metadata");
        root(value, *entry.second);
    }
    if (!get(metadata, "legacy", value) || !value->IsObject()) return fail("Invalid Node legacy namespace");
    root(value, legacy);
    v8::Local<v8::Function> target, trap;
    if (!v8::Function::New(
             context(), [](const v8::FunctionCallbackInfo<v8::Value>&) { fail("Class constructor NodeEventProcessor requires new"); }, {}, 1)
             .ToLocal(&target) ||
        !v8::Function::New(context(), constructTrap, {}, 3, v8::ConstructorBehavior::kThrow).ToLocal(&trap)) return false;
    target->SetName(key("NodeEventProcessor"));
    const auto prototype = v8::Object::New(isolate()), handler = v8::Object::New(isolate());
    Value sharedPrototype;
    if (!get(js(sharedProcessor), "prototype", sharedPrototype) || !prototype->SetPrototype(context(), sharedPrototype).FromMaybe(false) || !target->SetPrototype(context(), js(sharedProcessor)).FromMaybe(false)) return false;
    if (!target->DefineOwnProperty(context(), key("prototype"), prototype, static_cast<v8::PropertyAttribute>(v8::ReadOnly | v8::DontEnum | v8::DontDelete)).FromMaybe(false) || !handler->CreateDataProperty(context(), key("construct"), trap).FromMaybe(false)) return false;
    v8::Local<v8::Proxy> proxy;
    if (!v8::Proxy::New(context(), target, handler).ToLocal(&proxy) || !prototype->DefineOwnProperty(context(), key("constructor"), proxy, v8::DontEnum).FromMaybe(false)) return false;
    const struct {
        const char* name;
        Method method;
        int length;
    } methods[]{{"setEnabled", SET_ENABLED, 1}, {"reattach", REATTACH, 0}, {"destroy", DESTROY, 0}};
    for (const auto& entry : methods) {
        if (!make(entry.method, entry.name, entry.length, {}, value) || !prototype->DefineOwnProperty(context(), key(entry.name), value, static_cast<v8::PropertyAttribute>(0)).FromMaybe(false)) return false;
    }
    if (!make(ENABLED, "get", 0, {}, value)) return false;
    v8::PropertyDescriptor enabled(value, undefined());
    enabled.set_configurable(true);
    if (!prototype->DefineProperty(context(), key("isEnabled"), enabled).FromMaybe(false)) return false;
    for (size_t i = 0; i < runtimeGetters.size(); ++i) {
        if (!make(FIELD, "", 0, {key(fields[i])}, value)) return false;
        root(value, runtimeGetters[i]);
    }
    root(proxy, processorConstructor);
    const auto runtime = v8::Object::New(isolate()), getters = v8::Object::New(isolate());
    for (size_t i = 0; i < runtimeGetters.size(); ++i) getters->CreateDataProperty(context(), key(fields[i]), js(runtimeGetters[i])).Check();
    runtime->CreateDataProperty(context(), key("getters"), getters).Check();
    runtime->CreateDataProperty(context(), key("processor"), proxy).Check();
    if (!make(NODE_CTOR, "", 1, {}, value, true) || !runtime->CreateDataProperty(context(), key("ctor"), value).FromMaybe(false)) return false;
    root(value, nodeCtorFunction);
    constructor = runtime;
    return true;
}
bool configure_native_node_runtime_accessors(Object metadata) {
    if (!processorConstructor.isObject()) return true;
    const auto prototype = __jsb_cc_Node_proto->_getJSObject();
    for (const auto& entry : {std::pair<const char*, const char*>{"nodeCtor", "_ctor"}, {"children", "_children"}}) {
        Value expected, current, original, selected, configurable, enumerable, writable, method;
        if (!get(metadata, entry.first, expected)) return false;
        if (!expected->IsObject()) continue;
        if (!prototype->GetOwnPropertyDescriptor(context(), key(entry.second)).ToLocal(&current)) return false;
        if (!current->IsObject() || !get(current, "configurable", configurable) || !configurable->IsTrue()) continue;
        const bool ctor = std::string(entry.first) == "nodeCtor";
        if (!own(expected.As<v8::Object>(), ctor ? "value" : "get", original) || !own(current.As<v8::Object>(), ctor ? "value" : "get", selected) || !original->StrictEquals(selected)) continue;
        if (!get(current, "enumerable", enumerable)) return false;
        if (ctor) {
            method = js(nodeCtorFunction);
            if (!get(current, "writable", writable)) return false;
            v8::PropertyDescriptor descriptor(method, truth(writable));
            descriptor.set_configurable(true);
            descriptor.set_enumerable(truth(enumerable));
            if (!prototype->DefineProperty(context(), key(entry.second), descriptor).FromMaybe(false)) return false;
        } else {
            Value setter, expectedSetter;
            if (!own(expected.As<v8::Object>(), "set", expectedSetter) || !own(current.As<v8::Object>(), "set", setter) || !setter->StrictEquals(expectedSetter)) continue;
            if (!make(CHILDREN_GET, "get", 0, {}, method) || !make(CHILDREN_SET, "set", 1, {}, setter)) return false;
            v8::PropertyDescriptor descriptor(method, setter);
            descriptor.set_configurable(true);
            descriptor.set_enumerable(truth(enumerable));
            if (!prototype->DefineProperty(context(), key(entry.second), descriptor).FromMaybe(false)) return false;
        }
    }
    return true;
}
bool invoke_native_node_runtime_method(Value receiver, Value method, const Arguments& arguments, Value& result, bool& handled) {
    Value data;
    handled = false;
    if (!tagged(method, data)) return false;
    if (!data->IsArray()) return true;
    handled = true;
    return run(data.As<v8::Object>(), receiver, arguments, result);
}
bool get_native_node_runtime_field(Value receiver, const char* name, Value& result, bool& handled) {
    handled = false;
    if (!receiver->IsObject() || receiver->IsProxy() || methodKey.IsEmpty()) return true;
    Value descriptor, getter;
    if (!receiver.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key(name)).ToLocal(&descriptor)) return false;
    if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "get", getter)) return true;
    return invoke_native_node_runtime_method(receiver, getter, {}, result, handled);
}
#endif
