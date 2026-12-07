/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeFrameMaintenanceCompatibility.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativePointerMethods.h"
    #include "bindings/manual/jsb_frame_maintenance.h"

namespace cc::bindings::frame_maintenance_compat {
namespace {
auto* isolate() { return v8::Isolate::GetCurrent(); }
auto context() { return isolate()->GetCurrentContext(); }
Value undefined() { return v8::Undefined(isolate()); }
auto key(const char* name) { return v8::String::NewFromUtf8(isolate(), name).ToLocalChecked(); }
Value js(const se::Value& value) { return value.toObject()->_getJSObject(); }
bool truth(Value value) { return value->BooleanValue(isolate()); }

void root(Value value, se::Value& stored) {
    stored.setUndefined();
    se::internal::jsToSeValue(isolate(), value, &stored);
}

bool fail(const char* message) {
    isolate()->ThrowException(v8::Exception::TypeError(key(message)));
    return false;
}

bool own(Object object, const char* name, Value& result) {
    Value descriptor;
    return object->GetOwnPropertyDescriptor(context(), key(name)).ToLocal(&descriptor) &&
           descriptor->IsObject() && descriptor.As<v8::Object>()->Get(context(), key("value")).ToLocal(&result);
}

bool get(Value receiver, Value name, Value& result) {
    return services().read(receiver, name, result);
}

bool get(Value receiver, const char* name, Value& result) {
    return get(receiver, key(name), result);
}

bool set(Value receiver, Value name, Value value) {
    return services().write(receiver, name, value);
}

bool set(Value receiver, const char* name, Value value) {
    return set(receiver, key(name), value);
}

bool call(Value method, Value receiver, const Arguments& arguments, Value& result) {
    return services().invoke(method, receiver, arguments, result);
}

bool dynamic(Value receiver, const char* name, const Arguments& arguments, Value& result) {
    Value method;
    return get(receiver, name, method) && call(method, receiver, arguments, result);
}

bool installPoolMethods(Object owner, Value manager) {
    Value descriptor, original;
    const struct {
        const char* name;
        Method kind;
        int length;
    } operations[]{
        {"alloc", POOL_ALLOC, 0},
        {"free", POOL_FREE, 1},
        {"freeArray", POOL_FREE_ARRAY, 1},
        {"tryShrink", POOL_SHRINK, 0},
    };
    for (const auto& operation : operations) {
        if (!owner->GetOwnPropertyDescriptor(context(), key(operation.name)).ToLocal(&descriptor)) return false;
        if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "value", original)) continue;
        const auto snapshot = v8::Object::New(isolate());
        if (!snapshot->CreateDataProperty(context(), key(operation.name), descriptor).FromMaybe(false) || !services().install(owner, snapshot, operation.name, operation.kind, operation.length, {}, true)) return false;
    }
    if (!owner->GetOwnPropertyDescriptor(context(), key("destroy")).ToLocal(&descriptor)) return false;
    if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "value", original)) return true;
    const auto snapshot = v8::Object::New(isolate());
    if (!snapshot->CreateDataProperty(context(), key("destroy"), descriptor).FromMaybe(false) || !services().install(owner, snapshot, "destroy", POOL_DESTROY, 0, {owner}, true)) return false;
    Value parent = owner->GetPrototype();
    if (!parent->IsObject() || parent->IsProxy()) return true;
    const auto base = parent.As<v8::Object>();
    if (!base->GetOwnPropertyDescriptor(context(), key("destroy")).ToLocal(&descriptor)) return false;
    if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "value", original)) return true;
    const auto baseSnapshot = v8::Object::New(isolate());
    return baseSnapshot->CreateDataProperty(context(), key("destroy"), descriptor).FromMaybe(false) && services().install(base, baseSnapshot, "destroy", SCALABLE_DESTROY, 0, {manager}, true);
}
bool poolConstructorCall(Object data, const Arguments& arguments, Value& result) {
    Value setup, expected, manager, parent, ctor, batch, destructor, threshold, value, method, storage, ignored;
    if (!data->Get(context(), 1).ToLocal(&setup) ||
        !get(setup, "parent", expected) || !get(setup, "manager", manager)) return false;
    const auto target = arguments[0], inputs = arguments[1], newTarget = arguments[2];
    const auto input = [&](uint32_t index, Value& output) {
        if (index >= inputs.As<v8::Array>()->Length()) {
            output = undefined();
            return true;
        }
        return get(inputs, v8::Integer::New(isolate(), index), output);
    };
    if (!input(0, ctor) || !input(1, batch) || !input(2, destructor) || !input(3, threshold)) return false;
    parent = target.As<v8::Object>()->GetPrototype();
    if (parent->StrictEquals(expected)) {
        if (!services().allocate(newTarget, result) || !set(result, "_poolHandle", v8::Integer::New(isolate(), -1)) || !dynamic(manager, "addContainer", {result}, ignored)) return false;
    } else if (!services().construct(parent, {}, newTarget, result))
        return false;
    if (!set(result, "_freePool", v8::Array::New(isolate())) || !set(result, "_ctor", ctor) || !set(result, "_dtor", truth(destructor) ? destructor : Value(v8::Null(isolate())))) return false;
    Value math;
    const auto one = v8::Integer::New(isolate(), 1);
    if (!services().readGlobal("Math", math) || !get(math, "max", method) || !call(method, math, {batch, one}, value) || !set(result, "_elementsPerBatch", value)) return false;
    if (truth(threshold)) {
        const auto integer = [&](Value input, int32_t& output) {
            Value number;
            return subtract_native_pointer_values(input, v8::Integer::New(isolate(), 0), number) && number->Int32Value(context()).To(&output);
        };
        int32_t inner, outer;
        int order;
        bool unordered;
        if (!integer(threshold, inner) || !compare_native_pointer_values(threshold, one, order, unordered) || !integer(threshold, outer)) return false;
        value = v8::Integer::New(isolate(), outer ^ ((inner ^ 1) & (!unordered && order < 0 ? -1 : 0)));
    } else if (!get(result, "_elementsPerBatch", value))
        return false;
    if (!set(result, "_shrinkThreshold", value) || !get(result, "_elementsPerBatch", value) || !subtract_native_pointer_values(value, one, value) || !set(result, "_nextAvail", value)) return false;
    for (double index = 0;; ++index) {
        int order;
        bool unordered;
        if (!get(result, "_elementsPerBatch", batch) || !compare_native_pointer_values(v8::Number::New(isolate(), index), batch, order, unordered)) return false;
        if (unordered || order >= 0) return true;
        if (!get(result, "_freePool", storage) || !get(storage, "push", method) || !call(ctor, undefined(), {}, value) || !call(method, storage, {value}, ignored)) return false;
    }
}
bool frameMaintenanceCall(Method kind, const Arguments& arguments) {
    return services().directorScope([&] {
        Value jsb, director, ignored;
        Arguments values{v8::Integer::New(isolate(), kind == FRAME_MAINTENANCE_UPDATE ? 0 : 1)};
        if (kind == FRAME_MAINTENANCE_UPDATE) values.push_back(arguments.empty() ? undefined() : arguments[0]);
        return get(context()->Global(), "jsb", jsb) && get(jsb, "Director", director) && dynamic(director, "_frameMaintenance", values, ignored);
    });
}
bool poolShrinkCall(Value receiver) {
    Value endpoint, threshold, free, half, count, difference, index, method, storage, item, ignored;
    const auto one = v8::Integer::New(isolate(), 1);
    int order;
    bool unordered;
    if (!get(receiver, "_nextAvail", endpoint) || !add_native_pointer_values(endpoint, one, free) || !get(receiver, "_shrinkThreshold", threshold) || !compare_native_pointer_values(free, threshold, order, unordered)) return false;
    if (!unordered && order <= 0) return true;
    const auto shift = [&]() {
        int32_t integer;
        if (free->IsBigInt()) return fail("Cannot mix BigInt and other types, use explicit conversions");
        if (!free->Int32Value(context()).To(&integer)) return false;
        half = v8::Integer::New(isolate(), integer >> 1);
        return true;
    };
    if (!shift() || !get(receiver, "_shrinkThreshold", threshold) || !compare_native_pointer_values(half, threshold, order, unordered)) return false;
    if (!unordered && order >= 0) {
        if (!shift()) return false;
        count = half;
    } else {
        Value math, floor;
        if (!services().readGlobal("Math", math) || !get(math, "floor", floor) || !get(receiver, "_shrinkThreshold", threshold) || !subtract_native_pointer_values(free, threshold, difference) || !add_native_pointer_values(difference, one, difference) || !divide_native_pointer_values(difference, v8::Integer::New(isolate(), 2), difference) || !call(floor, math, {difference}, count)) return false;
    }
    if (!get(receiver, "_dtor", method)) return false;
    if (truth(method)) {
        if (!get(receiver, "_nextAvail", endpoint) || !subtract_native_pointer_values(endpoint, count, index) || !add_native_pointer_values(index, one, index)) return false;
        for (;;) {
            if (!get(receiver, "_nextAvail", endpoint) || !compare_native_pointer_values(index, endpoint, order, unordered)) return false;
            if (unordered || order > 0) break;
            if (!get(receiver, "_dtor", method) || !get(receiver, "_freePool", storage) || !get(storage, index, item) || !call(method, receiver, {item}, ignored) || !increment_native_pointer_value(index, index)) return false;
        }
    }
    if (!get(receiver, "_nextAvail", endpoint) || !subtract_native_pointer_values(endpoint, count, endpoint) || !set(receiver, "_nextAvail", endpoint) || !get(receiver, "_freePool", storage) || !get(receiver, "_nextAvail", endpoint) || !add_native_pointer_values(endpoint, one, endpoint)) return false;
    return set(storage, "length", endpoint);
}
bool poolDestroyCall(Object data, Value receiver, const Arguments& arguments) {
    Value prototype, destructor, endpoint, storage, item, method, ignored;
    if (!data->Get(context(), 1).ToLocal(&prototype)) return false;
    const auto explicitDestructor = arguments.empty() ? undefined() : arguments[0];
    if (truth(explicitDestructor)) {
        if (!services().warn(14100, {})) return false;
        destructor = explicitDestructor;
    } else if (!get(receiver, "_dtor", destructor))
        return false;
    if (truth(destructor)) {
        for (double index = 0;; ++index) {
            int order;
            bool unordered;
            if (!get(receiver, "_nextAvail", endpoint) || !compare_native_pointer_values(v8::Number::New(isolate(), index), endpoint, order, unordered)) return false;
            if (unordered || order > 0) break;
            if (!get(receiver, "_freePool", storage) || !get(storage, v8::Number::New(isolate(), index), item) || !call(destructor, undefined(), {item}, ignored)) return false;
        }
    }
    if (!get(receiver, "_freePool", storage) || !set(storage, "length", v8::Integer::New(isolate(), 0)) || !set(receiver, "_nextAvail", v8::Integer::New(isolate(), -1)) || !services().readParentDestroy(prototype, receiver, method)) return false;
    return call(method, receiver, {}, ignored);
}
bool poolOperationCall(Method kind, Value receiver, const Arguments& arguments, Value& result) {
    const auto arg = [&](size_t index) { return index < arguments.size() ? arguments[index] : undefined(); };
    Value ignored;
    Value storage, endpoint, updated, previous, batch, item;
    if (kind == POOL_ALLOC) {
        int order;
        bool unordered;
        if (!get(receiver, "_nextAvail", endpoint) || !compare_native_pointer_values(endpoint, v8::Integer::New(isolate(), 0), order, unordered)) return false;
        if (!unordered && order < 0) {
            if (!get(receiver, "_freePool", storage) || !get(receiver, "_elementsPerBatch", batch) || !set(storage, "length", batch)) return false;
            for (double index = 0;; ++index) {
                if (!get(receiver, "_elementsPerBatch", batch) || !compare_native_pointer_values(v8::Number::New(isolate(), index), batch, order, unordered)) return false;
                if (unordered || order >= 0) break;
                // Keep the assignment target across a reentrant factory.
                if (!get(receiver, "_freePool", storage) || !dynamic(receiver, "_ctor", {}, item) || !set(storage, v8::Number::New(isolate(), index), item)) return false;
            }
            if (!get(receiver, "_elementsPerBatch", batch) || !subtract_native_pointer_values(batch, v8::Integer::New(isolate(), 1), updated) || !set(receiver, "_nextAvail", updated)) return false;
        }
        return get(receiver, "_freePool", storage) && get(receiver, "_nextAvail", endpoint) && decrement_native_pointer_value(endpoint, updated, &previous) && set(receiver, "_nextAvail", updated) && get(storage, previous, result);
    }
    if (kind == POOL_FREE) return get(receiver, "_freePool", storage) && get(receiver, "_nextAvail", endpoint) && increment_native_pointer_value(endpoint, updated) && set(receiver, "_nextAvail", updated) && set(storage, updated, arg(0));
    if (!get(receiver, "_freePool", storage) || !get(receiver, "_nextAvail", endpoint) || !add_native_pointer_values(endpoint, v8::Integer::New(isolate(), 1), updated) || !set(storage, "length", updated)) return false;
    Value array, prototype, push, apply, length;
    if (!services().readGlobal("Array", array) || !get(array, "prototype", prototype) || !get(prototype, "push", push) || !get(push, "apply", apply) || !get(receiver, "_freePool", storage) || !call(apply, push, {storage, arg(0)}, ignored)) return false;
    return get(receiver, "_nextAvail", endpoint) && get(arg(0), "length", length) && add_native_pointer_values(endpoint, length, updated) && set(receiver, "_nextAvail", updated);
}

} // namespace

bool installPoolLifecycle(se::Object *manager, se::Value *update, se::Value *shrinkManager) {
    services().initialize();
    const auto instance = manager->_getJSObject();
    const auto prototype = instance->GetPrototype();
    if (!prototype->IsObject() || prototype->IsProxy()) return true;
    const auto owner = prototype.As<v8::Object>(), snapshot = v8::Object::New(isolate());
    const struct {
        const char* name;
        Method kind;
    } entries[]{
        {"addContainer", CONTAINER_ADD},
        {"removeContainer", CONTAINER_REMOVE},
    };
    for (const auto& entry : entries) {
        Value descriptor, original;
        if (!owner->GetOwnPropertyDescriptor(context(), key(entry.name)).ToLocal(&descriptor)) return false;
        if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "value", original) ||
            !original->IsFunction() || original->IsProxy()) continue;
        if (!snapshot->CreateDataProperty(context(), key(entry.name), descriptor).FromMaybe(false) ||
            !services().install(owner, snapshot, entry.name, entry.kind, 1,
                                {}, true)) return false;
    }
    const struct {
        const char* name;
        Method kind;
        int length;
        se::Value* selected;
    } adapters[]{
        {"update", FRAME_MAINTENANCE_UPDATE, 1, update},
        {"tryShrink", FRAME_MAINTENANCE_SHRINK, 0, shrinkManager},
    };
    for (const auto& adapter : adapters) {
        Value descriptor, original, selected;
        if (!instance->GetOwnPropertyDescriptor(context(), key(adapter.name)).ToLocal(&descriptor)) return false;
        if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "value", original)) continue;
        if (!adapter.selected || !adapter.selected->isObject() || !original->StrictEquals(js(*adapter.selected))) continue;
        if (!snapshot->CreateDataProperty(context(), key(adapter.name), descriptor).FromMaybe(false) || !services().install(instance, snapshot, adapter.name, adapter.kind, adapter.length, {}, false)) return false;
        if (adapter.selected && adapter.selected->isObject() && original->StrictEquals(js(*adapter.selected)) && services().passiveProperty(instance, key(adapter.name), "value", selected) && !selected->StrictEquals(original)) root(selected, *adapter.selected);
    }
    return true;
}

bool configurePool(Value setup, Value& response) {
    if (setup->IsObject()) {
        services().initialize();
        Value type, prototype;
        Value parent, manager, registration, max;
        if (!get(setup, "type", type) || !get(setup, "parent", parent) || !get(setup, "manager", manager)) return false;
        const bool registered = services().passiveProperty(setup, key("registered"), "value", registration) && registration->IsTrue();
        const bool declaredPool = registered && type->IsFunction() && !type->IsProxy() &&
                                  parent->IsFunction() && !parent->IsProxy() && manager->IsObject() && !manager->IsProxy() &&
                                  services().passiveProperty(setup, key("max"), "value", max) && max->IsFunction() && !max->IsProxy() &&
                                  type.As<v8::Object>()->GetPrototype()->StrictEquals(parent);
        if (declaredPool && services().passiveProperty(type, key("prototype"), "value", prototype) && prototype->IsObject() && !prototype->IsProxy()) {
            Value constructTrap, applyTrap, descriptor, original, writable, enumerable, configurable;
            const auto handler = v8::Object::New(isolate()), packet = v8::Object::New(isolate());
            v8::Local<v8::Proxy> proxy;
            if (!services().makePoolConstructor(setup, constructTrap, applyTrap) || !handler->CreateDataProperty(context(), key("construct"), constructTrap).FromMaybe(false) || !handler->CreateDataProperty(context(), key("apply"), applyTrap).FromMaybe(false) || !v8::Proxy::New(context(), type.As<v8::Object>(), handler).ToLocal(&proxy)) return false;
            if (!prototype.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("constructor")).ToLocal(&descriptor)) return false;
            if (descriptor->IsObject() && own(descriptor.As<v8::Object>(), "value", original) && original->StrictEquals(type)) {
                if (!get(descriptor, "writable", writable) || !get(descriptor, "enumerable", enumerable) || !get(descriptor, "configurable", configurable)) return false;
                v8::PropertyDescriptor replacement(proxy, truth(writable));
                replacement.set_enumerable(truth(enumerable));
                replacement.set_configurable(truth(configurable));
                if (!prototype.As<v8::Object>()->DefineProperty(context(), key("constructor"), replacement).FromMaybe(false)) return false;
            }
            if (!installPoolMethods(prototype.As<v8::Object>(), manager)) return false;
            if (!packet->CreateDataProperty(context(), key("type"), proxy).FromMaybe(false)) return false;
            response = packet;
        }
    }
    return true;
}

bool dispatch(Method kind, Object data, Value receiver, const Arguments& arguments, Value& result) {
    const auto arg = [&](size_t index) { return index < arguments.size() ? arguments[index] : undefined(); };
    const auto capture = [&](uint32_t index, Value& value) { return data->Get(context(), index).ToLocal(&value); };
    Value value, ignored;
    if (kind == CONTAINER_ADD || kind == CONTAINER_REMOVE) {
        flush_retired_root_pool_views();
        Value pools, length, handle, last;
        if (!get(arg(0), "_poolHandle", handle)) return false;
        const bool absent = handle->StrictEquals(v8::Integer::New(isolate(), -1));
        if ((kind == CONTAINER_ADD && !absent) || (kind == CONTAINER_REMOVE && absent)) return true;
        if (kind == CONTAINER_ADD) {
            if (!get(receiver, "_pools", pools) || !get(pools, "length", length) || !set(arg(0), "_poolHandle", length) || !get(receiver, "_pools", pools)) return false;
            return dynamic(pools, "push", {arg(0)}, ignored);
        }
        // Keep the two reads of _pools, the live handle and the imported fast
        // removal order; setters may change the list before the next step.
        if (!get(receiver, "_pools", pools) || !get(receiver, "_pools", value) || !get(value, "length", length) || !subtract_native_pointer_values(length, v8::Integer::New(isolate(), 1), last) || !get(pools, last, value) || !get(arg(0), "_poolHandle", handle) || !set(value, "_poolHandle", handle) || !get(receiver, "_pools", pools) || !get(arg(0), "_poolHandle", handle) || !services().removeElement(pools, handle)) return false;
        return set(arg(0), "_poolHandle", v8::Integer::New(isolate(), -1));
    }
    if (kind == SCALABLE_DESTROY) return capture(1, value) && dynamic(value, "removeContainer", {receiver}, ignored);
    if (kind == POOL_ALLOC || kind == POOL_FREE || kind == POOL_FREE_ARRAY) return poolOperationCall(kind, receiver, arguments, result);
    if (kind == FRAME_MAINTENANCE_UPDATE || kind == FRAME_MAINTENANCE_SHRINK) return frameMaintenanceCall(kind, arguments);
    if (kind == POOL_CONSTRUCT) return poolConstructorCall(data, arguments, result);
    if (kind == POOL_SHRINK) return poolShrinkCall(receiver);
    if (kind == POOL_DESTROY) return poolDestroyCall(data, receiver, arguments);
    return false;
}
} // namespace cc::bindings::frame_maintenance_compat
#endif
