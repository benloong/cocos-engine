/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeNodeRuntime.h"
#include "bindings/manual/NativeLegacyBinding.h"
#include "bindings/manual/NativeSceneAssetCompatibility.h"
#include "bindings/manual/jsb_node_views.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <algorithm>
    #include <array>
    #include <cmath>
    #include <cstring>
    #include <functional>
    #include <limits>
    #include <string_view>
    #include <unordered_set>
    #include "2d/components/Graphics.h"
    #include "2d/components/Label.h"
    #include "2d/components/RichText.h"
    #include "2d/components/Sprite.h"
    #include "2d/framework/Button.h"
    #include "2d/framework/Canvas.h"
    #include "2d/framework/Toggle.h"
    #include "2d/framework/ToggleContainer.h"
    #include "bindings/auto/jsb_2d_auto.h"
    #include "bindings/auto/jsb_assets_auto.h"
    #include "bindings/auto/jsb_render_auto.h"
    #include "bindings/auto/jsb_scene_auto.h"
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativeCallbackStorage.h"
    #include "bindings/manual/NativeComponentFlags.h"
    #include "bindings/manual/NativeComponentMount.h"
    #include "bindings/manual/NativeComponentQuery.h"
    #include "bindings/manual/NativeSpriteConstructor.h"
    #include "bindings/manual/NativeCallbackTarget.h"
    #include "bindings/manual/NativeEventScope.h"
    #include "bindings/manual/NativePointerMethods.h"
    #include "bindings/manual/NativePrefabPlan.h"
    #include "bindings/manual/jsb_conversions.h"
    #include "bindings/manual/jsb_frame_maintenance.h"
    #include "bindings/manual/jsb_node_events.h"
    #include "bindings/manual/jsb_node_shell.h"
    #include "bindings/manual/jsb_pointer_dispatcher.h"
    #include "bindings/manual/jsb_scene_manual.h"
    #include "bindings/manual/jsb_systems.h"
    #include "core/Director.h"
    #include "core/Root.h"
    #include "core/assets/Material.h"
    #include "core/assets/Prefab.h"
    #include "core/data/Object.h"
    #include "core/scene-graph/Node.h"
    #include "core/scene-graph/NodeCloneContext.h"
    #include "core/scene-graph/NodeCloneTopology.h"
    #include "core/scene-graph/NodeScriptTransformState.h"
    #include "renderer/pipeline/custom/NativePipelineTypes.h"
    #include "renderer/pipeline/custom/NativePipelineFrame.h"
    #include "scene/DirectionalLight.h"
    #include "scene/ReflectionProbe.h"
    #include "scene/ReflectionProbeManager.h"
    #include "scene/RenderWindow.h"
    #include "scene/SpotLight.h"

namespace {
using Value = v8::Local<v8::Value>;
using Object = v8::Local<v8::Object>;
using Arguments = std::vector<Value>;
se::Value vec3, quat, valueType;
se::Value reflectGet, reflectSet, reflectConstruct, defineProperty, objectPrototype;
se::Value legacy, applyBuiltin;
se::Value uiVec2, callBuiltin, booleanBuiltin;
se::Value reflectPrototype;
se::Value cloneCleanup, cloneNestedCallback;
se::Value componentClasses, componentClassOperations;
v8::Global<v8::Private> rootPoolViewKey;
struct RootFactoryType {
    se::Class* type{nullptr};
    se::Value constructor;
    se::Value initialize;
    se::Value destroy;
};
std::array<RootFactoryType, 6> rootFactoryTypes;
se::Value registeredModelCtor, registeredModelDevices;

auto* isolate() { return v8::Isolate::GetCurrent(); }
auto context() { return isolate()->GetCurrentContext(); }
auto key(const char* name) { return v8::String::NewFromUtf8(isolate(), name).ToLocalChecked(); }
Value undefined() { return v8::Undefined(isolate()); }
Value js(const se::Value& value) { return value.toObject()->_getJSObject(); }
void root(Value value, se::Value& stored) {
    // jsToSeValue already roots an object. Release the previous root first:
    // se::Value::setObject on the same wrapper would otherwise root it twice.
    stored.setUndefined();
    se::internal::jsToSeValue(isolate(), value, &stored);
}
bool fail(const char* message) {
    isolate()->ThrowException(v8::Exception::TypeError(key(message)));
    return false;
}
bool truth(Value value) { return value->BooleanValue(isolate()); }
bool builtinPingPong(Value previous, Value prefix, Value id, Value& result);
bool assetGlobal(const char* name, Value& result);
bool own(Object object, const char* name, Value& result) {
    Value descriptor;
    return object->GetOwnPropertyDescriptor(context(), key(name)).ToLocal(&descriptor) && descriptor->IsObject() && descriptor.As<v8::Object>()->Get(context(), key("value")).ToLocal(&result);
}
bool get(Value receiver, Value name, Value& result) {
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
        Value descriptor, writable;
        if (!receiver.As<v8::Object>()->GetOwnPropertyDescriptor(context(), property).ToLocal(&descriptor)) return false;
        if (descriptor->IsObject()) {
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
    bool handled;
    if (!cc::bindings::invokeLegacyBindingMethod(receiver, method, arguments, result, handled)) return false;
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
// Read a data field without invoking getters or Proxy traps.
bool passiveProperty(Value object, Value name, const char* field, Value& result, bool allowMissing = false) {
    while (object->IsObject()) {
        if (object->IsProxy()) return false;
        Value descriptor;
        v8::Local<v8::Name> property;
        if (!name->IsName()) return false;
        property = name.As<v8::Name>();
        if (!object.As<v8::Object>()->GetOwnPropertyDescriptor(context(), property).ToLocal(&descriptor)) return false;
        if (descriptor->IsObject()) {
            const auto data = descriptor.As<v8::Object>();
            return own(data, field, result);
        }
        object = object.As<v8::Object>()->GetPrototype();
    }
    result = undefined();
    return allowMissing;
}
bool allocate(Value constructor, Value& result) {
    Value prototype;
    if (!get(constructor, "prototype", prototype)) return false;
    const auto object = v8::Object::New(isolate());
    if (!object->SetPrototype(context(), prototype->IsObject() ? prototype : js(objectPrototype)).FromMaybe(false)) return false;
    result = object;
    return true;
}
bool each(Value iterable, const std::function<bool(Value)>& body, bool* stop = nullptr) {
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
        if (stop && *stop) {
            if (!get(iterator, "return", method)) return false;
            if (method->IsNullOrUndefined()) return true;
            if (!call(method, iterator, {}, ignored)) return false;
            return ignored->IsObject() || fail("Invalid Node runtime iterator return");
        }
    }
}
bool objectMethod(const char* name, Value& object, Value& method) {
    return get(context()->Global(), "Object", object) && get(object, name, method);
}
bool defineAll(Value owner, Object descriptors) {
    Value object, method, ignored;
    return objectMethod("defineProperties", object, method) && call(method, object, {owner, descriptors}, ignored);
}
Object descriptor(bool enumerable = false) {
    const auto result = v8::Object::New(isolate());
    result->CreateDataProperty(context(), key("configurable"), v8::True(isolate())).Check();
    if (enumerable) result->CreateDataProperty(context(), key("enumerable"), v8::True(isolate())).Check();
    return result;
}
bool booleanValue(Value value, Value& result) {
    Value boolean;
    if (!get(context()->Global(), "Boolean", boolean)) return false;
    if (boolean->StrictEquals(js(booleanBuiltin))) {
        result = v8::Boolean::New(isolate(), truth(value));
        return true;
    }
    return call(boolean, undefined(), {value}, result);
}
bool selectComponentCall(Value native, const char* name, Value& method, Value& invoker) {
    return get(native, name, method) && get(method, "call", invoker);
}
bool invokeCall(Value method, Value invoker, Value receiver, Arguments arguments, Value& result) {
    if (invoker->StrictEquals(js(callBuiltin))) return call(method, receiver, arguments, result);
    arguments.insert(arguments.begin(), receiver);
    return call(invoker, method, arguments, result);
}
bool componentCall(Value native, const char* name, Value receiver, Arguments arguments, Value& result) {
    Value method, invoker;
    return selectComponentCall(native, name, method, invoker) && invokeCall(method, invoker, receiver, std::move(arguments), result);
}
bool error(const char* message) {
    Value constructor, result;
    if (!get(context()->Global(), "Error", constructor) || !construct(constructor, {key(message)}, constructor, result)) return false;
    isolate()->ThrowException(result);
    return false;
}
bool captureComponentScriptValue(Value thrown, se::Value& supplied) {
    const auto args = v8::Array::New(isolate(), 1);
    if (!args->CreateDataProperty(context(), 0, thrown).FromMaybe(false)) return false;
    root(args, supplied);
    return true;
}
bool readUIVectorType() {
    if (uiVec2.isObject()) return true;
    if (!legacy.isObject()) return false;
    auto *runtime = legacy.toObject();
    se::Value vector;
    if (!runtime->getProperty("Vec2", &vector) || !vector.isObject() || !vector.toObject()->isFunction()) return false;
    uiVec2.setObject(vector.toObject(), true);
    return true;
}
bool componentValue(Value constructor, Value& result) {
    Value parent;
    if (constructor->IsProxy()) {
        if (!call(js(reflectPrototype), undefined(), {constructor}, parent)) return false;
    } else
        parent = constructor.As<v8::Object>()->GetPrototype();
    return parent->StrictEquals(js(valueType)) ? allocate(constructor, result) : construct(parent, {}, constructor, result);
}
bool colorValue(const Arguments &arguments, Value &result) {
    Value type;
    return legacy.isObject() && get(js(legacy), "Color", type) && construct(type, arguments, type, result);
}
bool loopLength(Value list, uint32_t index, bool& inside);
bool restoreSlotValue(const se::Value& slot, Value& value) {
    return get(js(slot), v8::Integer::New(isolate(), 0), value);
}
bool packRestoreValue(Value value, se::Value& slot) {
    const auto array = v8::Array::New(isolate(), 1);
    if (!array->CreateDataProperty(context(), 0, value).FromMaybe(false)) return false;
    root(array, slot);
    return true;
}
bool restoreCommit(Value node) {
    Value internal, commit, ignored;
    return legacy.isObject() && get(js(legacy), "internal", internal) &&
           get(internal, "commitNativeComponentAssembly", commit) && call(commit, undefined(), {node}, ignored);
}
bool loopLength(Value list, uint32_t index, bool& inside) {
    Value length;
    int order;
    bool unordered;
    if (!get(list, "length", length) || !compare_native_pointer_values(v8::Number::New(isolate(), index), length, order, unordered)) return false;
    inside = !unordered && order < 0;
    return true;
}
bool classOwn(Value ctor, const char* name, Value& result, bool optionalCall = false) {
    result = undefined();
    if (optionalCall && ctor->IsNullOrUndefined()) return true;
    Value method;
    if (!get(ctor, "hasOwnProperty", method)) return false;
    return optionalCall && method->IsNullOrUndefined() ? true : call(method, ctor, {key(name)}, result);
}
bool classAttrs(Value ctor, Value& result) {
    Value classes, attributes, getAttributes;
    return legacy.isObject() && get(js(legacy), "Class", classes) && get(classes, "Attr", attributes) &&
           get(attributes, "getClassAttrs", getAttributes) && call(getAttributes, attributes, {ctor}, result);
}

bool passive(Value receiver, const char* name, Value& value) {
    for (Value current = receiver; current->IsObject() && !current->IsProxy(); current = current.As<v8::Object>()->GetPrototype()) {
        Value descriptor;
        if (!current.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key(name)).ToLocal(&descriptor)) return false;
        if (descriptor->IsUndefined()) continue;
        return descriptor->IsObject() && own(descriptor.As<v8::Object>(), "value", value);
    }
    return false;
}
bool assetGlobal(const char* name, Value& result) {
    bool present;
    if (!context()->Global()->Has(context(), key(name)).To(&present)) return false;
    if (!present) {
        isolate()->ThrowException(v8::Exception::ReferenceError(key((std::string(name) + " is not defined").c_str())));
        return false;
    }
    return get(context()->Global(), name, result);
}
bool controlClassName(Value value, Value& result) {
    se::Value input, name;
    return captureComponentScriptValue(value, input) && cc::bindings::getComponentClassName(input, name, fail) &&
           js(name).As<v8::Array>()->Get(context(), 0).ToLocal(&result);
}
bool cloneObjectValue(Value value) {
    return value->IsObject() && !value.As<v8::Object>()->IsCallable();
}
bool cloneConstruct(Value constructor, const Arguments& arguments, Value& result) {
    return construct(constructor, arguments, constructor, result);
}
bool cloneDefaultValue(Value definition, Value &result) {
    return call(definition, undefined(), {}, result);
}
bool cloneMathEquals(Value method, Value receiver, Value other, Value& result) {
    return call(method, receiver, {other}, result);
}
bool cloneInstance(Value value, const char *name, bool &instance) {
    Value type;
    if (!legacy.isObject() || !get(js(legacy), name, type)) return false;
    if (!type->IsObject()) return fail("Invalid clone instance type");
    return value->InstanceOf(context(), type.As<v8::Object>()).To(&instance);
}
bool cloneClass(Value constructor, bool& supported) {
    Value value;
    if (!classOwn(constructor, "__values__", value, true)) return false;
    supported = truth(value);
    return true;
}
bool cloneArrayTest(Value value, bool view, bool& matches) {
    Value type, result;
    if (!get(context()->Global(), view ? "ArrayBuffer" : "Array", type) || !dynamic(type, view ? "isView" : "isArray", {value}, result)) return false;
    matches = truth(result);
    return true;
}
struct NativeCloneBinding {
    cc::NodeCloneContext* context{nullptr};
    Value source;
    bool copying{false};
    std::vector<std::pair<se::Value, se::Value>> values;
    NativeCloneBinding* previous;
    inline static NativeCloneBinding* active{nullptr};
    explicit NativeCloneBinding(Value source) : source(source), previous(active) { active = this; }
    ~NativeCloneBinding() { active = previous; }
};
struct NativeCloneEntry {
    NativeCloneBinding* binding{NativeCloneBinding::active};
    bool copying{binding && binding->copying};
    NativeCloneEntry() {
        if (binding) binding->copying = false;
    }
    ~NativeCloneEntry() {
        if (binding) binding->copying = copying;
    }
};
bool cloneMark(Value source, Value target, bool define) {
    if (auto* binding = NativeCloneBinding::active; binding && binding->copying) {
        se::Value from, to;
        root(source, from);
        root(target, to);
        binding->values.emplace_back(std::move(from), std::move(to));
        return true;
    }
    Value ignored;
    if (!define) {
        if (!set(source, "_iN$t", target)) return false;
    } else {
        Value helpers, method;
        if (!get(js(legacy), "js", helpers) || !get(helpers, "value", method) ||
            !call(method, helpers, {source, key("_iN$t"), target, v8::True(isolate())}, ignored)) return false;
    }
    return dynamic(js(cloneCleanup), "push", {source}, ignored);
}
bool cloneNativeReference(Value source, Value& result, bool& handled) {
    handled = false;
    if (!NativeCloneBinding::active || !NativeCloneBinding::active->context || !NativeCloneBinding::active->copying) return true;
    for (const auto& pair : NativeCloneBinding::active->values) {
        if (source->StrictEquals(js(pair.first))) {
            handled = true;
            result = js(pair.second);
            return true;
        }
    }
    auto* wrapper = se::internal::getPrivate(isolate(), source);
    if (!wrapper || !wrapper->getPrivateData()) return true;
    cc::CCObject* target = nullptr;
    auto& graph = *NativeCloneBinding::active->context;
    if (wrapper->_getClass() == __jsb_cc_Node_class || wrapper->_getClass() == __jsb_cc_Scene_class)
        target = graph.resolve(static_cast<cc::Node*>(wrapper->getPrivateData()));
    else if (auto* component = get_native_bound_component(wrapper))
        target = graph.resolve(component);
    if (!target) return true;
    handled = true;
    auto* mapped = se::NativePtrToObjectMap::findFirst(target);
    if (!mapped) return fail("Missing native clone wrapper");
    result = mapped->_getJSObject();
    return true;
}
bool cloneNested(Value source, Value parent, Value& result);
bool cloneRecurse(Value source, Value parent, Value& result) {
    Value arguments[]{source, parent};
    if (!cloneNestedCallback.isObject()) {
        v8::Local<v8::Function> callback;
        if (!v8::Function::New(context(), [](const v8::FunctionCallbackInfo<v8::Value> &args) {
                Value value;
                if (cloneNested(args[0], args[1], value)) args.GetReturnValue().Set(value);
            }, {}, 2, v8::ConstructorBehavior::kThrow).ToLocal(&callback)) return false;
        root(callback, cloneNestedCallback);
    }
    return js(cloneNestedCallback).As<v8::Function>()->Call(context(), undefined(), 2, arguments).ToLocal(&result);
}
bool cloneReference(Value value, Value parent, Value& result) {
    bool handled;
    if (!cloneNativeReference(value, result, handled)) return false;
    if (handled) return true;
    if (!get(value, "_iN$t", result)) return false;
    return truth(result) || cloneRecurse(value, parent, result);
}
bool cloneForIn(Value source, const std::function<bool(Value)>& body) {
    Object object;
    if (!source->ToObject(context()).ToLocal(&object)) return false;
    Arguments keys, visited;
    auto current = object;
    while (!current.IsEmpty()) {
        v8::Local<v8::Array> names;
        if (!current->GetOwnPropertyNames(context(), static_cast<v8::PropertyFilter>(v8::ALL_PROPERTIES | v8::SKIP_SYMBOLS), v8::KeyConversionMode::kConvertToString).ToLocal(&names)) return false;
        for (uint32_t i = 0; i < names->Length(); ++i) {
            Value name, property, enumerable;
            if (!names->Get(context(), i).ToLocal(&name)) return false;
            bool duplicate = false;
            for (auto previous : visited)
                if (previous->StrictEquals(name)) duplicate = true;
            if (duplicate) continue;
            visited.push_back(name);
            if (current->IsProxy())
                keys.push_back(name);
            else {
                if (!current->GetOwnPropertyDescriptor(context(), name.As<v8::Name>()).ToLocal(&property)) return false;
                if (property->IsObject()) {
                    if (!get(property, "enumerable", enumerable)) return false;
                    if (truth(enumerable)) keys.push_back(name);
                }
            }
        }
        Value parent;
        if (!call(js(reflectPrototype), undefined(), {current}, parent)) return false;
        current = parent->IsObject() ? parent.As<v8::Object>() : Object();
    }
    for (auto name : keys) {
        current = object;
        while (!current.IsEmpty()) {
            Value property, enumerable, parent;
            if (!current->GetOwnPropertyDescriptor(context(), name.As<v8::Name>()).ToLocal(&property)) return false;
            if (property->IsObject()) {
                if (!get(property, "enumerable", enumerable)) return false;
                if ((!object->IsProxy() || truth(enumerable)) && !body(name)) return false;
                break;
            }
            if (!call(js(reflectPrototype), undefined(), {current}, parent)) return false;
            current = parent->IsObject() ? parent.As<v8::Object>() : Object();
        }
    }
    return true;
}
bool cloneEnumerate(Value source, Value target, Value parent, bool nativeNodePayload = false) {
    if (!cloneMark(source, target, true)) return false;
    Value constructor;
    bool supported;
    if (!get(source, "constructor", constructor) || !cloneClass(constructor, supported)) return false;
    const auto nativeProperty = [&](Value name, bool& skip) {
        skip = false;
        if (nativeNodePayload) {
            for (const auto* field : cc::bindings::NODE_RUNTIME_FIELDS)
                if (name->StrictEquals(key(field))) skip = true;
            for (const auto* field : {"_id", "_scene", "_parentRef", "_originalSceneId", "_registeredNodeEventTypeMask"})
                if (name->StrictEquals(key(field))) skip = true;
            Value base, inherited, contains;
            if (!get(js(legacy), "Node", base) || !get(base, "__values__", inherited) || !dynamic(inherited, "includes", {name}, contains)) return false;
            skip = skip || truth(contains);
        }
        return true;
    };
    if (supported) {
        Value props;
        if (!get(constructor, "__values__", props)) return false;
        for (uint32_t i = 0;; ++i) {
            bool inside, valueType;
            Value name, value, initial, first, second, ignored;
            if (!loopLength(props, i, inside)) return false;
            if (!inside) break;
            if (!get(props, v8::Integer::NewFromUnsigned(isolate(), i), name)) return false;
            bool skip;
            if (!nativeProperty(name, skip)) return false;
            if (skip) continue;
            if (!get(source, name, value)) return false;
            if (cloneObjectValue(value)) {
                if (!get(target, name, initial) || !cloneInstance(initial, "ValueType", valueType)) return false;
                if (valueType) {
                    if (!get(initial, "constructor", first) || !get(value, "constructor", second)) return false;
                    if (first->StrictEquals(second)) {
                        if (!dynamic(initial, "set", {value}, ignored)) return false;
                        continue;
                    }
                }
                if (!cloneReference(value, parent, value)) return false;
            }
            if (!set(target, name, value)) return false;
        }
    } else if (!cloneForIn(source, [&](Value name) {
                   Value own, value, character, second;
                   if (!dynamic(source, "hasOwnProperty", {name}, own)) return false;
                   if (!truth(own)) return true;
                   bool skip;
                   if (!nativeProperty(name, skip)) return false;
                   if (skip) return true;
                   if (!dynamic(name, "charCodeAt", {v8::Integer::New(isolate(), 0)}, character)) return false;
                   if (character->StrictEquals(v8::Integer::New(isolate(), 95))) {
                       if (!dynamic(name, "charCodeAt", {v8::Integer::New(isolate(), 1)}, second)) return false;
                       if (second->StrictEquals(v8::Integer::New(isolate(), 95)) && !name->StrictEquals(key("__type__")) && !name->StrictEquals(key("__prefab"))) return true;
                   }
                   if (!get(source, name, value)) return false;
                   if (cloneObjectValue(value)) {
                       if (value->StrictEquals(target)) return true;
                       if (!cloneReference(value, parent, value)) return false;
                   }
                   return set(target, name, value);
               }))
        return false;
    bool ccObject;
    if (!cloneInstance(source, "Object", ccObject)) return false;
    if (ccObject) {
        Value flags;
        const auto mask = v8::Integer::NewFromUnsigned(isolate(), static_cast<uint32_t>(cc::CCObject::Flags::PERSISTENT_MASK));
        if (!get(target, "_objFlags", flags) || !bitwise_native_pointer_values(flags, mask, false, flags) || !set(target, "_objFlags", flags)) return false;
    }
    return true;
}
bool cloneMounted(Value source, bool& mounted) {
    Value extras, root;
    mounted = false;
    if (!get(source, "__editorExtras__", extras)) return false;
    if (cloneObjectValue(extras) || extras->IsNull()) {
        if (!get(extras, "mountedRoot", root)) return false;
        mounted = truth(root);
    }
    return true;
}
bool cloneNested(Value source, Value parent, Value& result) {
    bool matches;
    Value ignored, length, constructor, flags;
    if (!cloneInstance(source, "ValueType", matches)) return false;
    if (matches) return dynamic(source, "clone", {}, result);
    if (!cloneInstance(source, "Asset", matches)) return false;
    if (matches) {
        result = source;
        return true;
    }
    bool view, array;
    if (!cloneArrayTest(source, true, view)) return false;
    array = false;
    if (!view && !cloneArrayTest(source, false, array)) return false;
    if (view || array) {
        if (!get(source, "length", length)) return false;
        if (!(view ? get(source, "constructor", constructor) : get(context()->Global(), "Array", constructor)) || !construct(constructor, {length}, constructor, result) || !cloneMark(source, result, false)) return false;
        for (uint32_t i = 0;; ++i) {
            int order;
            bool unordered;
            Value index = v8::Integer::NewFromUnsigned(isolate(), i), value;
            if (!compare_native_pointer_values(index, length, order, unordered)) return false;
            if (unordered || order >= 0) break;
            if (!get(source, index, value)) return false;
            if (array && cloneObjectValue(value) && !cloneReference(value, parent, value)) return false;
            if (!set(result, index, value)) return false;
        }
        return true;
    }
    if (!get(source, "_objFlags", flags) || !bitwise_native_pointer_values(flags, v8::Integer::New(isolate(), 1), false, flags)) return false;
    if (truth(flags)) {
        result = v8::Null(isolate());
        return true;
    }
    bool supported;
    if (!get(source, "constructor", constructor) || !cloneClass(constructor, supported)) return false;
    if (supported) {
        if (truth(parent)) {
            if (!cloneInstance(parent, "Component", matches)) return false;
            if (matches) {
                if (!cloneInstance(source, "Node", matches)) return false;
                if (!matches && !cloneInstance(source, "Component", matches)) return false;
                if (matches) {
                    result = source;
                    return true;
                }
            } else {
                if (!cloneInstance(parent, "Node", matches)) return false;
                if (matches) {
                    if (!cloneInstance(source, "Node", matches)) return false;
                    if (matches) {
                        Value child;
                        if (!dynamic(source, "isChildOf", {parent}, child)) return false;
                        bool mounted = false;
                        if (!truth(child) && !cloneMounted(source, mounted)) return false;
                        if (!truth(child) && !mounted) {
                            result = source;
                            return true;
                        }
                    } else {
                        if (!cloneInstance(source, "Component", matches)) return false;
                        if (matches) {
                            Value node, child;
                            if (!get(source, "node", node)) return false;
                            if (truth(node)) {
                                if (!get(source, "node", node) || !dynamic(node, "isChildOf", {parent}, child)) return false;
                                if (!truth(child)) {
                                    result = source;
                                    return true;
                                }
                            }
                        }
                    }
                }
            }
        }
        if (!cloneConstruct(constructor, {}, result)) return false;
    } else {
        Value object;
        if (!get(context()->Global(), "Object", object)) return false;
        if (constructor->StrictEquals(object))
            result = v8::Object::New(isolate());
        else if (!truth(constructor)) {
            if (!dynamic(object, "create", {v8::Null(isolate())}, result)) return false;
        } else {
            result = source;
            return true;
        }
    }
    return cloneEnumerate(source, result, parent);
}
bool cloneDoInstantiate(Value source, Value parent, Value& result) {
    Value value, constructor;
    if (!get(source, "_iN$t", value)) return false;
    if (truth(value)) {
        if (!get(source, "_iN$t", result)) return false;
    } else {
        if (!get(source, "constructor", constructor)) return false;
        if (truth(constructor)) {
            if (!get(source, "constructor", constructor) || !cloneConstruct(constructor, {}, result)) return false;
        } else {
            Value object;
            if (!get(context()->Global(), "Object", object) || !dynamic(object, "create", {v8::Null(isolate())}, result)) return false;
        }
    }
    return cloneEnumerate(source, result, parent);
}

bool clearCloneMarkers() {
    Value value;
    Value length;
    if (!get(js(cloneCleanup), "length", length)) return false;
    for (uint32_t i = 0;; ++i) {
        int order;
        bool unordered;
        if (!compare_native_pointer_values(v8::Integer::NewFromUnsigned(isolate(), i), length, order, unordered)) return false;
        if (unordered || order >= 0) break;
        if (!get(js(cloneCleanup), v8::Integer::NewFromUnsigned(isolate(), i), value) || !set(value, "_iN$t", v8::Null(isolate()))) return false;
    }
    return set(js(cloneCleanup), "length", v8::Integer::New(isolate(), 0));
}
bool nativeCloneValue(cc::CCObject* object, Value& result) {
    if (auto* wrapper = se::NativePtrToObjectMap::findFirst(object)) {
        result = wrapper->_getJSObject();
        return true;
    }
    se::Value value;
    // Unexported C++ Node subclasses keep their native type and share the
    // public Node projection, just like other native-created Node wrappers.
    auto* node = cc::CCObject::cast<cc::Node>(object);
    const bool ok = node ? native_ptr_to_seval(node, &value) : native_ptr_to_seval(object, &value);
    if (!ok || !value.isObject()) return false;
    result = js(value);
    return true;
}
Value nativeCloneSource(const cc::CCObject* object) {
    auto* wrapper = se::NativePtrToObjectMap::findFirst(const_cast<cc::CCObject*>(object));
    return wrapper ? Value(wrapper->_getJSObject()) : undefined();
}
bool prepareNativeClone(void*, cc::NodeCloneContext& context) {
    return context.visitObjects(nullptr, [](void*, const cc::CCObject* source, cc::CCObject* target) {
        Value wrapper;
        if (!nativeCloneValue(target, wrapper)) return false;
        if (cc::CCObject::cast<const cc::Node>(source)) {
            Value ignored;
            return dynamic(wrapper, "_shellState", {v8::Integer::New(isolate(), 0), undefined()}, ignored) && dynamic(wrapper, "_shellState", {v8::Integer::New(isolate(), 1), undefined()}, ignored);
        }
        return true;
    });
}
cc::Node* createNativeCloneNode(void*, const cc::Node* source, cc::NodeCloneContext&, bool& handled) {
    handled = false;
    const auto from = nativeCloneSource(source);
    if (!from->IsObject()) return nullptr;
    Value constructor, base, value;
    if (!get(from, "constructor", constructor) || !get(js(legacy), "Node", base)) {
        handled = true;
        return nullptr;
    }
    if (constructor->StrictEquals(base)) return nullptr;
    handled = true;
    if (!construct(constructor, {}, constructor, value)) return nullptr;
    auto* wrapper = se::internal::getPrivate(isolate(), value);
    if (!wrapper || wrapper->_getClass() != __jsb_cc_Node_class || !wrapper->getPrivateData()) {
        fail("User Node constructor did not return a native Node");
        return nullptr;
    }
    auto* target = static_cast<cc::Node*>(wrapper->getPrivateData());
    if (target == source || !cc::isObjectValid(target, true)) {
        fail("User Node constructor returned an invalid clone identity");
        return nullptr;
    }
    target->addRef();
    return target;
}
bool nativeCloneMetadata(Value source, Value target, const char* name, NativeCloneBinding& binding) {
    Value value;
    if (!get(source, name, value)) return false;
    binding.copying = true;
    const bool ok = (!cloneObjectValue(value) || cloneReference(value, binding.source, value)) && set(target, name, value);
    binding.copying = false;
    return ok;
}
bool nativeCloneAsset(cc::CCObject* asset, Value& result) {
    if (!asset) {
        result = v8::Null(isolate());
        return true;
    }
    return nativeCloneValue(asset, result);
}
bool nativeCloneColor(const cc::Color& color, Value& result) {
    return colorValue({v8::Integer::New(isolate(), color.r), v8::Integer::New(isolate(), color.g), v8::Integer::New(isolate(), color.b), v8::Integer::New(isolate(), color.a)}, result);
}
bool nativeCloneColor(const std::array<float, 4>& color, Value& result) {
    Arguments channels;
    for (const auto channel : color) channels.push_back(v8::Number::New(isolate(), channel * 255.0));
    return colorValue(std::move(channels), result);
}
bool copyNativeCloneViews(cc::Component* target, Value receiver) {
    Value value;
    if (auto* renderer = cc::Component::cast<cc::UIRenderer>(target)) {
        if (!nativeCloneAsset(renderer->getMaterial(), value) || !set(receiver, "_customMaterial", value)) return false;
    }
    if (auto* label = cc::Component::cast<cc::Label>(target)) {
        if (!nativeCloneAsset(label->getFontAsset(), value) || !set(receiver, "_font", value) || !set(receiver, "_isSystemFontUsed", v8::Boolean::New(isolate(), !label->getFontAsset()))) return false;
        if (!nativeCloneColor(label->getOutlineColor(), value) || !set(receiver, "_outlineColor", value) || !nativeCloneColor(label->getShadowColor(), value) || !set(receiver, "_shadowColor", value)) return false;
        if (!readUIVectorType() || !componentValue(js(uiVec2), value) || !set(value, "x", v8::Number::New(isolate(), label->getShadowOffsetX())) || !set(value, "y", v8::Number::New(isolate(), label->getShadowOffsetY())) || !set(receiver, "_shadowOffset", value)) return false;
    } else if (auto* graphics = cc::Component::cast<cc::Graphics>(target)) {
        const auto& geometry = graphics->getGeometry();
        if (!nativeCloneColor(geometry.strokeColor, value) || !set(receiver, "_strokeColor", value) || !nativeCloneColor(geometry.fillColor, value) || !set(receiver, "_fillColor", value)) return false;
    } else if (auto* rich = cc::Component::cast<cc::RichText>(target)) {
        if (!nativeCloneAsset(rich->getFontAsset(), value) || !set(receiver, "_font", value) || !set(receiver, "_isSystemFontUsed", v8::Boolean::New(isolate(), !rich->getFontAsset())) || !nativeCloneAsset(rich->getImageAtlas(), value) || !set(receiver, "_imageAtlas", value) || !nativeCloneColor(rich->getFontColor(), value) || !set(receiver, "_fontColor", value)) return false;
    }
    return true;
}
bool copyNativeCloneNode(void* data, const cc::Node* source, cc::Node* target, cc::NodeCloneContext&) {
    auto& binding = *static_cast<NativeCloneBinding*>(data);
    Value from, to;
    if (!nativeCloneValue(const_cast<cc::Node*>(source), from) || !nativeCloneValue(target, to)) return false;
    if (!nativeCloneMetadata(from, to, "_prefab", binding)) return false;
    Value constructor, base;
    if (!get(from, "constructor", constructor) || !get(js(legacy), "Node", base)) return false;
    if (constructor->StrictEquals(base)) return true;
    binding.copying = true;
    const bool copied = cloneEnumerate(from, to, binding.source, true);
    binding.copying = false;
    return copied;
}
bool copyNativeCloneComponent(void* data, const cc::Component* source, cc::Component* target, cc::NodeCloneContext&) {
    auto& binding = *static_cast<NativeCloneBinding*>(data);
    Value to;
    if (!nativeCloneValue(target, to)) return false;
    auto* wrapper = se::internal::getPrivate(isolate(), to);
    if (auto* sprite = cc::Component::cast<cc::Sprite>(target)) {
        auto* original = se::NativePtrToObjectMap::findFirst(const_cast<cc::Component*>(source));
        if (!cc::bindings::synchronizeClonedSprite(*sprite, original, wrapper)) return false;
    }
    if (!copyNativeCloneViews(target, to)) return false;
    const auto from = nativeCloneSource(source);
    if (!from->IsObject()) return true;
    if (!nativeCloneMetadata(from, to, "__prefab", binding)) return false;
    if (cc::Component::cast<cc::Button>(target) && !nativeCloneMetadata(from, to, "clickEvents", binding)) return false;
    if ((cc::Component::cast<cc::Toggle>(target) || cc::Component::cast<cc::ToggleContainer>(target)) && !nativeCloneMetadata(from, to, "checkEvents", binding)) return false;
    return true;
}
bool prepareNativeCloneSource(cc::Node* node) {
    se::Value pending;
    const cc::NodeCloneTopology::Projection projection{
        &pending,
        [](void* data, cc::Node* node, bool& staged) {
            auto& pending = *static_cast<se::Value*>(data);
            if (!cc::bindings::getPendingNativeNodeChildrenView(node, pending)) return false;
            staged = !pending.isUndefined();
            return true;
        },
        [](void* data, cc::Node*, uint32_t index, bool& inside, cc::Node*& node) {
            const auto& pending = *static_cast<se::Value*>(data);
            if (!pending.isObject()) return true;
            const auto array = js(pending).As<v8::Array>();
            inside = index < array->Length();
            if (!inside) return true;
            Value child;
            if (!array->Get(context(), index).ToLocal(&child)) return false;
            auto* wrapper = se::internal::getPrivate(isolate(), child);
            if (!wrapper || (wrapper->_getClass() != __jsb_cc_Node_class && wrapper->_getClass() != __jsb_cc_Scene_class) || !wrapper->getPrivateData()) return fail("Invalid Node in staged children");
            node = static_cast<cc::Node*>(wrapper->getPrivateData());
            return true;
        },
        [](void* data, cc::Node* node) { return cc::bindings::finishNativeNodeChildrenView(node, *static_cast<se::Value*>(data)); },
        [](void*, cc::Node* node) {
            const auto source = nativeCloneSource(node);
            return !source->IsObject() || restoreCommit(source);
        }};
    using Error = cc::NodeCloneTopology::Error;
    switch (cc::NodeCloneTopology::import(node, projection)) {
        case Error::NONE: return true;
        case Error::REPEATED_NODE: return fail("Invalid repeated Node in staged hierarchy");
        case Error::REPEATED_CHILD: return fail("Invalid repeated Node in staged children");
        case Error::INVALID_NODE: return fail("Invalid Node in staged children");
        case Error::PROJECTION_FAILED: return false;
    }
    return false;
}
bool cloneNativeNode(Value source, Value& result) {
    auto* wrapper = se::internal::getPrivate(isolate(), source);
    if (!wrapper || wrapper->_getClass() != __jsb_cc_Node_class) return fail("Invalid native Node clone source");
    // The deserializer stages JSB references. Import those references once;
    // live native hierarchy mutations remain authoritative over cached views.
    if (!prepareNativeCloneSource(static_cast<cc::Node*>(wrapper->getPrivateData()))) return false;
    NativeCloneBinding binding(source);
    v8::TryCatch catcher(isolate());
    Value thrown;
    bool ok = false;
    {
        cc::NodeCloneContext graph({&binding, nullptr, nullptr, prepareNativeClone, copyNativeCloneNode, copyNativeCloneComponent, createNativeCloneNode});
        binding.context = &graph;
        if (auto* target = graph.clone(static_cast<cc::Node*>(wrapper->getPrivateData()))) {
            ok = nativeCloneValue(target, result);
            target->release();
        }
        // Keep the original user exception across retirement of a partial graph.
        if (catcher.HasCaught()) {
            thrown = catcher.Exception();
            catcher.Reset();
        }
    }
    binding.context = nullptr;
    if (!thrown.IsEmpty()) {
        catcher.Reset();
        isolate()->ThrowException(thrown);
        catcher.ReThrow();
        return false;
    }
    if (catcher.HasCaught()) {
        catcher.ReThrow();
        return false;
    }
    if (!ok) {
        fail("Native Node clone failed: unsupported type or invalid graph");
        if (catcher.HasCaught()) catcher.ReThrow();
    }
    return ok;
}
bool syncNativeNodeValues(Value receiver) {
    Value method, ignored;
    Value vector;
    for (const auto& entry : {std::pair<const char*, const char*>{"_lpos", "setPositionForJS"}, {"_lscale", "setScaleForJS"}, {"_lrot", "setRotationForJS"}, {"_euler", "setRotationFromEulerForJS"}}) {
        if (!get(receiver, entry.first, vector) || !get(receiver, entry.second, method)) return false;
        Arguments values;
        for (const auto* field : {"x", "y", "z"}) {
            Value coordinate;
            if (!get(vector, field, coordinate)) return false;
            values.push_back(coordinate);
        }
        if (std::string(entry.first) == "_lrot") {
            Value coordinate;
            if (!get(vector, "w", coordinate)) return false;
            values.push_back(coordinate);
        }
        if (!call(method, receiver, values, ignored)) return false;
    }
    return true;
}
bool withNativeCloneState(Value runtime, const std::function<bool()>& body) {
    Value game, previous, thrown;
    if (!get(runtime, "game", game) || !get(game, "_isCloning", previous) || !set(game, "_isCloning", v8::True(isolate()))) return false;
    v8::TryCatch catcher(isolate());
    bool ok;
    bool restored;
    {
        struct RestoreCloning {
            Value game;
            Value previous;
            bool& restored;
            ~RestoreCloning() { restored = set(game, "_isCloning", previous); }
        } restore{game, previous, restored};
        ok = body();
        if (catcher.HasCaught()) {
            thrown = catcher.Exception();
            catcher.Reset();
        }
    }
    if (!thrown.IsEmpty()) {
        catcher.Reset();
        isolate()->ThrowException(thrown);
        catcher.ReThrow();
        return false;
    }
    if (catcher.HasCaught()) {
        catcher.ReThrow();
        return false;
    }
    return ok && restored;
}
template <class T>
void updateRootPoolView(cc::Root* owner, T* object) {
    auto* engine = se::ScriptEngine::getInstance();
    if (rootPoolViewKey.IsEmpty() || !engine->isValid() || engine->isInCleanup() || engine->isGarbageCollecting() || !se::NativePtrToObjectMap::isValid()) return;
    auto* wrapper = se::NativePtrToObjectMap::findFirst(owner);
    if (!wrapper) return;
    se::AutoHandleScope scope;
    Value value;
    if (!wrapper->_getJSObject()->GetPrivate(context(), rootPoolViewKey.Get(isolate())).ToLocal(&value) || !value->IsObject()) return;
    const auto views = value.As<v8::Object>();
    const auto pointer = key(std::to_string(reinterpret_cast<uintptr_t>(object)).c_str());
    const bool retained = [&] {
        if constexpr (std::is_base_of_v<cc::scene::Model, T>)
            return owner->hasPooledModel(object);
        else
            return owner->hasPooledLight(object);
    }();
    if (!retained) {
        views->Delete(context(), pointer).FromMaybe(false);
    } else if (auto* view = se::NativePtrToObjectMap::findFirst(object)) {
        views->CreateDataProperty(context(), pointer, view->_getJSObject()).FromMaybe(false);
    }
}
template <class T>
bool shrinkRootPoolView(T* object) {
    auto* engine = se::ScriptEngine::getInstance();
    auto* view = engine->isValid() && !engine->isInCleanup() && !engine->isGarbageCollecting() && se::NativePtrToObjectMap::isValid() ? se::NativePtrToObjectMap::findFirst(object) : nullptr;
    if (!view) {
        object->destroy();
        return true;
    }
    se::AutoHandleScope scope;
    const auto receiver = view->_getJSObject();
    Value method, ignored;
    if (!get(receiver, "destroy", method)) return false;
    const auto first = std::is_base_of_v<cc::scene::Model, T> ? 0U : 1U;
    const auto end = first == 0 ? 1U : rootFactoryTypes.size();
    for (size_t index = first; index < end; ++index) {
        const auto& destroy = rootFactoryTypes[index].destroy;
        if (destroy.isObject() && method->StrictEquals(js(destroy))) {
            object->destroy();
            return true;
        }
    }
    return call(method, receiver, {}, ignored);
}
bool configureRootPoolViews(cc::Root* owner) {
    return owner->setPoolViews(updateRootPoolView<cc::scene::Model>, updateRootPoolView<cc::scene::Light>, shrinkRootPoolView<cc::scene::Model>, shrinkRootPoolView<cc::scene::Light>, register_root_pool_maintenance, unregister_root_pool_maintenance);
}
bool initializeModelDevice(Value receiver, Value devices) {
    Value device;
    return get(devices, "gfxDevice", device) && set(receiver, "_device", device);
}

bool checkBuiltin2DFrameBindings(const ccstd::vector<cc::scene::Camera*>& cameras) {
    if (!watched_native_callback_slots_empty()) {
        return false;
    }
    const auto* root = cc::Director::getInstance()->getRoot();
    if (!root || &root->getCameraList() != &cameras) return false;
    return std::none_of(cameras.begin(), cameras.end(), [](cc::scene::Camera* camera) {
        return cc::bindings::scriptCameraHasPipelineSettings(*camera);
    });
}

cc::Node* prefabNode(Value value) {
    auto* wrapper = value->IsObject() && !value->IsProxy() ? se::internal::getPrivate(isolate(), value) : nullptr;
    return wrapper && (wrapper->_getClass() == __jsb_cc_Node_class || wrapper->_getClass() == __jsb_cc_Scene_class) ? static_cast<cc::Node*>(wrapper->getPrivateData()) : nullptr;
}
cc::CCObject* prefabNativeObject(Value value) {
    if (!value->IsObject() || value->IsProxy()) return nullptr;
    auto* wrapper = se::internal::getPrivate(isolate(), value);
    if (!wrapper) return nullptr;
    if (wrapper->_getClass() == __jsb_cc_Node_class || wrapper->_getClass() == __jsb_cc_Scene_class) return static_cast<cc::Node*>(wrapper->getPrivateData());
    return get_native_bound_component(wrapper);
}
cc::Node* prepareNativePrefabNode(Value value) {
    auto* node = prefabNode(value);
    if (!node) return nullptr;
    if (!prepareNativeCloneSource(node)) return nullptr;
    node->addRef();
    return node;
}
bool prefabNativeField(Value receiver, Value name, cc::Prefab::CacheNativeField field, cc::CCObject* instance) {
    using Native = cc::Prefab::CacheNativeField;
    if (field >= Native::NODE_POSITION_X && field <= Native::NODE_SCALE_Z) {
        auto* node = cc::CCObject::cast<cc::Node>(instance);
        if (!node || !node->peekScriptTransformState()) return false;
        const auto coordinate = static_cast<uint32_t>(field) - static_cast<uint32_t>(Native::NODE_POSITION_X);
        const uint32_t offset = coordinate < 3 ? 0 : coordinate < 7 ? 3
                                                                    : 7;
        const char* axes[]{"x", "y", "z", "w"};
        Value setter;
        if (!passiveProperty(receiver, key(axes[coordinate - offset]), "set", setter)) return false;
        se::Value wrapper;
        root(setter, wrapper);
        return cc::bindings::isNodePrefabCoordinateSetter(wrapper, offset, coordinate - offset,
                                                        node->peekScriptTransformState()->values);
    }
    if (field == Native::COMPONENT_ENABLED || field == Native::COMPONENT_FLAGS) {
        auto* component = cc::CCObject::cast<cc::Component>(instance);
        if (!component || prefabNativeObject(receiver) != component) return false;
        Value setter;
        if (!passiveProperty(receiver, name, "set", setter)) return false;
        const auto isComponentSetter = [field](Value function) {
            if (!function->IsFunction()) return false;
            se::Value wrapper;
            root(function, wrapper);
            return cc::bindings::isComponentPrefabSetter(wrapper, field);
        };
        if (field == Native::COMPONENT_FLAGS) return isComponentSetter(setter);
        if (!setter->IsFunction()) return false;
        se::Value function, prototype;
        root(setter, function);
        if (!cc::bindings::getLocalEnabledSetterPrototype(function, prototype) || !prototype.isObject()) return false;
        Value method, invoker, boolean;
        return passiveProperty(js(prototype), key("setEnabled"), "value", method) && isComponentSetter(method) &&
               passiveProperty(method, key("call"), "value", invoker) && invoker->StrictEquals(js(callBuiltin)) &&
               passiveProperty(context()->Global(), key("Boolean"), "value", boolean) && boolean->StrictEquals(js(booleanBuiltin));
    }
    auto* node = cc::CCObject::cast<cc::Node>(instance);
    if (!node || prefabNativeObject(receiver) != node) return false;
    const char* bufferName = nullptr;
    const char* fieldName = nullptr;
    int offset = 0, index = 0;
    switch (field) {
        case Native::NODE_ACTIVE:
            fieldName = "_active";
            bufferName = "_sharedUint8Arr";
            offset = 16;
            break;
        case Native::NODE_STATIC:
            fieldName = "_static";
            bufferName = "_sharedUint8Arr";
            offset = 16;
            break;
        case Native::NODE_LAYER:
            fieldName = "_layer";
            bufferName = "_sharedUint32Arr";
            index = 1;
            break;
        case Native::NODE_SKEW_TYPE:
            fieldName = "_skewType";
            bufferName = "_sharedUint8Arr";
            offset = 16;
            index = 1;
            break;
        case Native::NODE_SKEW_X:
            fieldName = "_skewX";
            bufferName = "_sharedFloat32Arr";
            offset = 20;
            break;
        case Native::NODE_SKEW_Y:
            fieldName = "_skewY";
            bufferName = "_sharedFloat32Arr";
            offset = 20;
            index = 1;
            break;
        default: return false;
    }
    Value setter, selected;
    if (!passiveProperty(receiver, name, "set", setter) || !legacy.isObject()) return false;
    se::Value binding, internal, matches, result;
    root(setter, binding);
    if (!binding.isObject() || !binding.toObject()->isFunction() ||
        !legacy.toObject()->getProperty("internal", &internal) || !internal.isObject() ||
        !internal.toObject()->getProperty("matchesPrefabNodeScalarSetter", &matches) || !matches.isObject() ||
        !matches.toObject()->call({se::Value(fieldName), binding}, internal.toObject(), &result) ||
        !result.isBoolean() || !result.toBoolean()) return false;
    // Only bypass a standard accessor whose view still points at this Node.
    if (!passiveProperty(receiver, key(bufferName), "value", selected) || !selected->IsArrayBufferView() || selected->IsProxy()) return false;
    if ((field == Native::NODE_LAYER && !selected->IsUint32Array()) ||
        ((field == Native::NODE_SKEW_X || field == Native::NODE_SKEW_Y) && !selected->IsFloat32Array()) ||
        ((field == Native::NODE_ACTIVE || field == Native::NODE_STATIC || field == Native::NODE_SKEW_TYPE) && !selected->IsUint8Array())) return false;
    const auto view = selected.As<v8::ArrayBufferView>();
    auto* shared = node->_getSharedArrayBufferObject();
    const auto width = field == Native::NODE_LAYER || field == Native::NODE_SKEW_X || field == Native::NODE_SKEW_Y ? 4U : 1U;
    return shared && view->ByteOffset() == offset && view->ByteLength() >= (index + 1) * width &&
           !view->Buffer()->WasDetached() && view->Buffer()->StrictEquals(shared->_getJSObject());
}
cc::Node* runScopedCloneOperation(cc::Prefab* prefab, cc::NodeCloneContext& graph, cc::Prefab::InstantiateOperation operation) {
    v8::HandleScope handles(isolate());
    v8::Context::Scope entered(se::ScriptEngine::getInstance()->_getContext());
    NativeCloneEntry entry;
    if (!legacy.isObject()) return nullptr;
    const auto runtime = js(legacy);
    cc::Node* result = nullptr;
    v8::TryCatch catcher(isolate());
    const bool ok = withNativeCloneState(runtime, [&] { result = operation(prefab, graph); return result != nullptr; });
    if (catcher.HasCaught()) {
        const auto thrown = catcher.Exception();
        catcher.Reset();
        graph.rollback();
        catcher.Reset();
        if (result) result->release();
        isolate()->ThrowException(thrown);
        catcher.ReThrow();
        return nullptr;
    }
    if (!ok) {
        graph.rollback();
        if (result) result->release();
        return nullptr;
    }
    return result;
}
cc::Node* cloneNativeGraph(cc::Node* source, cc::NodeCloneContext& graph) {
    if (!prepareNativeCloneSource(source)) return nullptr;
    NativeCloneBinding binding(nativeCloneSource(source));
    binding.context = &graph;
    v8::TryCatch catcher(isolate());
    auto* result = graph.cloneWithAdapter(source, {&binding, nullptr, nullptr, prepareNativeClone, copyNativeCloneNode, copyNativeCloneComponent, createNativeCloneNode});
    if (catcher.HasCaught()) {
        const auto thrown = catcher.Exception();
        catcher.Reset();
        graph.rollback();
        catcher.Reset();
        if (result) result->release();
        isolate()->ThrowException(thrown);
        catcher.ReThrow();
        return nullptr;
    }
    if (!result) graph.rollback();
    return result;
}
bool synchronizeCloneFields(cc::Node* node) {
    v8::HandleScope handles(isolate());
    v8::Context::Scope entered(se::ScriptEngine::getInstance()->_getContext());
    return syncNativeNodeValues(nativeCloneSource(node));
}
void initialize() {
    if (!rootPoolViewKey.IsEmpty()) return;
    rootPoolViewKey.Reset(isolate(), v8::Private::New(isolate(), key("cc.root.pool.views")));
    Value object, method, prototype;
    context()->Global()->Get(context(), key("Reflect")).ToLocal(&object);
    for (const auto& entry : {std::pair<const char*, se::Value*>{"get", &reflectGet}, {"set", &reflectSet}, {"construct", &reflectConstruct}}) {
        get(object, entry.first, method);
        root(method, *entry.second);
    }
    get(object, "getPrototypeOf", method);
    root(method, reflectPrototype);
    get(context()->Global(), "Function", object);
    get(object, "prototype", prototype);
    get(prototype, "apply", method);
    root(method, applyBuiltin);
    get(prototype, "call", method);
    root(method, callBuiltin);
    get(context()->Global(), "Boolean", method);
    root(method, booleanBuiltin);
    get(context()->Global(), "Object", object);
    get(object, "prototype", prototype);
    root(prototype, objectPrototype);
    get(object, "defineProperty", method);
    root(method, defineProperty);
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        for (auto* value : {&vec3, &quat, &valueType, &reflectGet, &reflectSet, &reflectConstruct, &defineProperty, &objectPrototype, &legacy, &applyBuiltin, &uiVec2, &callBuiltin, &booleanBuiltin, &reflectPrototype, &cloneCleanup, &cloneNestedCallback}) value->setUndefined();
        watch_native_callback_slots(nullptr, "", "");
        cc::render::setBuiltinFrameSelected(false);
        rootPoolViewKey.Reset();
        registeredModelCtor.setUndefined();
        registeredModelDevices.setUndefined();
        for (auto& entry : rootFactoryTypes) {
            entry.constructor.setUndefined();
            entry.initialize.setUndefined();
            entry.destroy.setUndefined();
            entry.type = nullptr;
        }
    });
}
} // namespace

namespace {
bool registerBuiltin2D(se::State &state) {
    const auto &args = state.args();
    if (args.size() == 1 && args[0].isObject()) {
        cc::render::markBuiltin2DBuilderReady(args[0]);
        return true;
    }
    if (args.size() != 4 || !args[0].isObject() || !args[1].isObject() ||
        !args[2].isString() || !args[3].isString()) return false;
    if (!cc::render::rememberBuiltin2DBuilder(args[0])) return true;
    auto *emitter = args[1].toObject();
    se::Value emit;
    if (emitter->getProperty("emit", &emit) && emit.isObject() && is_native_callback_emit_method(emit.toObject())) {
        watch_native_callback_slots(emitter, args[2].toString().c_str(), args[3].toString().c_str());
    } else {
        watch_native_callback_slots(nullptr, "", "");
    }
    return true;
}
SE_BIND_FUNC(registerBuiltin2D)

bool registerModelConstructor(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 3 || !args[0].isObject() || !args[1].isObject() || !args[2].isObject() ||
        !rootFactoryTypes[0].constructor.isObject() ||
        !args[0].toObject()->strictEquals(rootFactoryTypes[0].constructor.toObject()) ||
        !args[1].toObject()->isFunction() || args[1].toObject()->isProxy()) return false;
    if (registeredModelCtor.isObject()) return true;
    initialize();
    registeredModelCtor.setObject(args[1].toObject(), true);
    registeredModelDevices.setObject(args[2].toObject(), true);
    return true;
}
SE_BIND_FUNC(registerModelConstructor)

} // namespace

bool register_native_builtin_2d_binding(se::Object *jsb) {
    return jsb->defineFunction("_registerBuiltin2D", _SE(registerBuiltin2D));
}

bool register_native_model_constructor_binding(se::Object *jsb) {
    return jsb->defineFunction("_registerModelConstructor", _SE(registerModelConstructor));
}

bool remember_native_render_frame_methods(se::Object*) {
    cc::render::setBuiltinFrameEligibility(checkBuiltin2DFrameBindings);
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] { cc::render::setBuiltinFrameEligibility(nullptr); });
    return true;
}

bool configure_native_root_pool_views(cc::Root *root, se::Object *wrapper) {
    initialize();
    const auto owner = wrapper->_getJSObject();
    Value views;
    if (!owner->GetPrivate(context(), rootPoolViewKey.Get(isolate())).ToLocal(&views)) return false;
    if (!views->IsObject()) {
        const auto table = v8::Object::New(isolate(), v8::Null(isolate()), nullptr, nullptr, 0);
        if (!owner->SetPrivate(context(), rootPoolViewKey.Get(isolate()), table).FromMaybe(false)) return false;
    }
    return configureRootPoolViews(root);
}

void retain_native_root_pool_view(cc::Root *root, cc::scene::Model *model) {
    updateRootPoolView(root, model);
}

void retain_native_root_pool_view(cc::Root *root, cc::scene::Light *light) {
    updateRootPoolView(root, light);
}

bool remember_native_root_factories() {
    const std::array<se::Class*, 6> classes{{__jsb_cc_scene_Model_class, __jsb_cc_scene_DirectionalLight_class, __jsb_cc_scene_SphereLight_class, __jsb_cc_scene_SpotLight_class, __jsb_cc_scene_PointLight_class, __jsb_cc_scene_RangedDirectionalLight_class}};
    for (size_t index = 0; index < classes.size(); ++index) {
        auto* type = classes[index];
        if (!type) return false;
        auto& entry = rootFactoryTypes[index];
        entry.type = type;
        se::Value constructor;
        if (!type->getProto()->getProperty("constructor", &constructor) || !constructor.isObject() || !constructor.toObject()->isFunction()) return false;
        entry.constructor.setObject(constructor.toObject(), true);
        se::Value initialize, destroy;
        if (!type->getProto()->getProperty("initialize", &initialize) || !type->getProto()->getProperty("destroy", &destroy)) return false;
        entry.initialize = std::move(initialize);
        entry.destroy = std::move(destroy);
    }
    return true;
}
bool adapt_native_model_constructor(se::Object* receiver, se::Object* method, bool& handled) {
    handled = false;
    if (registeredModelCtor.isObject()) {
        if (!receiver || !method || !method->strictEquals(registeredModelCtor.toObject())) return true;
        handled = true;
        return initializeModelDevice(receiver->_getJSObject(), js(registeredModelDevices));
    }
    return true;
}
bool register_native_node_runtime_method(se::Object* owner, const char* name, bool (*function)(se::State&), bool instance, bool (*receiverCheck)(se::Object*)) {
    initialize();
    return cc::bindings::registerLegacyBindingMethod(owner, name, function, instance, receiverCheck);
}
bool cc::bindings::initializeNativeNodeScriptTypes() {
    if (legacy.isObject()) return true;
    initialize();
    auto *global = se::ScriptEngine::getInstance()->getGlobalObject();
    se::Value object;
    if (!global->getProperty("cc", &object) || !object.isObject()) return false;
    auto *scope = object.toObject();
    if (!scope->getProperty("Vec3", &vec3) || !vec3.isObject() ||
        !scope->getProperty("Quat", &quat) || !quat.isObject() ||
        !scope->getProperty("ValueType", &valueType) || !valueType.isObject()) return false;
    legacy = object;
    return true;
}

bool initialize_native_component_class_lookup() {
    auto *engine = se::ScriptEngine::getInstance();
    auto *global = engine->getGlobalObject();
    se::Value scene, native2D;
    se::HandleObject namespaces(se::Object::createPlainObject());
    if (!namespaces || !global->getProperty("jsb", &scene) || !scene.isObject() ||
        !global->getProperty("n2d", &native2D) || !native2D.isObject() ||
        !namespaces->defineOwnProperty("binding", scene) ||
        !namespaces->defineOwnProperty("namespace", native2D)) {
        return false;
    }
    const auto &operations = cc::bindings::componentClassMatchOperations();
    if (!operations.isObject()) {
        return false;
    }
    componentClasses.setObject(namespaces.get(), true);
    componentClassOperations.setObject(operations.toObject(), true);
    engine->addBeforeCleanupHook([] {
        componentClasses.setUndefined();
        componentClassOperations.setUndefined();
    });
    return true;
}

bool is_native_component_hierarchy_getter(Value method) {
    se::Value getter;
    root(method, getter);
    return cc::bindings::isComponentHierarchyGetter(getter);
}

bool cc::bindings::instantiate(const se::Value &source, const se::Value &parent, se::Value &result) {
    if (!legacy.isObject()) return false;
    NativeCloneEntry entry;
    const auto previous = cloneCleanup;
    root(v8::Array::New(isolate()), cloneCleanup);
    v8::Local<v8::Value> arguments[2];
    se::internal::seToJsValue(isolate(), source, &arguments[0]);
    se::internal::seToJsValue(isolate(), parent, &arguments[1]);
    v8::Local<v8::Value> clone, failure;
    v8::TryCatch catcher(isolate());
    const bool nativeNode = arguments[0]->StrictEquals(arguments[1]) && prefabNode(arguments[0]);
    const bool success = nativeNode ? cloneNativeNode(arguments[0], clone) : cloneDoInstantiate(arguments[0], arguments[1], clone);
    if (catcher.HasCaught()) {
        failure = catcher.Exception();
        catcher.Reset();
    }
    const bool cleared = clearCloneMarkers();
    cloneCleanup = previous;
    if (!failure.IsEmpty()) {
        catcher.Reset();
        isolate()->ThrowException(failure);
    }
    if (catcher.HasCaught()) {
        catcher.ReThrow();
        return false;
    }
    if (!success || !cleared) return false;
    se::internal::jsToSeValue(isolate(), clone, &result);
    return true;
}

namespace cc::bindings::scene_asset_compat {

bool read(Value receiver, Value key, Value &result) { return get(receiver, key, result); }
bool write(Value receiver, Value key, Value value) { return set(receiver, key, value); }
bool invoke(Value method, Value receiver, const Arguments &arguments, Value &result) {
    return call(method, receiver, arguments, result);
}

bool hasCloneTypes() { return legacy.isObject(); }
const NativePrefabPlanServices &prefabPlanServices() {
    static const NativePrefabPlanServices services{
        cloneClass, classAttrs,
        cloneInstance,
        cloneArrayTest, controlClassName, ::cloneConstruct, cloneForIn,
        cloneDefaultValue, cloneMathEquals, prefabNativeObject, prefabNativeField, prepareNativePrefabNode,
    };
    return services;
}
bool cloneValue(CCObject *object, Value &result) { return nativeCloneValue(object, result); }
Value cloneSource(const CCObject *object) { return nativeCloneSource(object); }
Node *runCloneOperation(Prefab *prefab, NodeCloneContext &graph, Prefab::InstantiateOperation operation) {
    return runScopedCloneOperation(prefab, graph, operation);
}
Node *cloneGraph(Node *source, NodeCloneContext &graph) { return cloneNativeGraph(source, graph); }
bool syncCloneFields(Node *node) { return synchronizeCloneFields(node); }
} // namespace cc::bindings::scene_asset_compat
#endif
