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

bool installPoolMethods(Object owner, Value manager, bool registered) {
    Value descriptor, original;
    const struct {
        const char* name;
        Method kind;
        int length;
        const char* source;
    } operations[]{
        {"alloc", POOL_ALLOC, 0, "alloc(){if(this._nextAvail<0){this._freePool.length=this._elementsPerBatch;for(leti=0;i<this._elementsPerBatch;i++){this._freePool[i]=this._ctor();}this._nextAvail=this._elementsPerBatch-1;}returnthis._freePool[this._nextAvail--];}"},
        {"free", POOL_FREE, 1, "free(obj){this._freePool[++this._nextAvail]=obj;}"},
        {"freeArray", POOL_FREE_ARRAY, 1, "freeArray(objs){this._freePool.length=this._nextAvail+1;Array.prototype.push.apply(this._freePool,objs);this._nextAvail+=objs.length;}"},
        {"tryShrink", POOL_SHRINK, 0, "tryShrink(){constfreeObjectNumber=this._nextAvail+1;if(freeObjectNumber<=this._shrinkThreshold){return;}letobjectNumberToShrink=0;if(freeObjectNumber>>1>=this._shrinkThreshold){objectNumberToShrink=freeObjectNumber>>1;}else{objectNumberToShrink=Math.floor((freeObjectNumber-this._shrinkThreshold+1)/2);}if(this._dtor){for(leti=this._nextAvail-objectNumberToShrink+1;i<=this._nextAvail;++i){this._dtor(this._freePool[i]);}}this._nextAvail-=objectNumberToShrink;this._freePool.length=this._nextAvail+1;}"},
    };
    for (const auto& operation : operations) {
        if (!owner->GetOwnPropertyDescriptor(context(), key(operation.name)).ToLocal(&descriptor)) return false;
        if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "value", original) || (!registered && !services().sourceMatches(original, operation.source))) continue;
        const auto snapshot = v8::Object::New(isolate());
        if (!snapshot->CreateDataProperty(context(), key(operation.name), descriptor).FromMaybe(false) || !services().install(owner, snapshot, operation.name, operation.kind, operation.length, {}, true)) return false;
    }
    if (!owner->GetOwnPropertyDescriptor(context(), key("destroy")).ToLocal(&descriptor)) return false;
    if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "value", original) || (!registered && !services().sourceMatches(original, "destroy(){constdtor=arguments.length>0?arguments[0]:null;if(dtor){warnID(14100);}constreadDtor=dtor||this._dtor;if(readDtor){for(leti=0;i<=this._nextAvail;i++){readDtor(this._freePool[i]);}}this._freePool.length=0;this._nextAvail=-1;super.destroy();}"))) return true;
    const auto snapshot = v8::Object::New(isolate());
    if (!snapshot->CreateDataProperty(context(), key("destroy"), descriptor).FromMaybe(false) || !services().install(owner, snapshot, "destroy", POOL_DESTROY, 0, {owner}, true)) return false;
    Value parent = owner->GetPrototype();
    if (!parent->IsObject() || parent->IsProxy()) return true;
    const auto base = parent.As<v8::Object>();
    if (!base->GetOwnPropertyDescriptor(context(), key("destroy")).ToLocal(&descriptor)) return false;
    if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "value", original) || (!registered && !services().sourceMatches(original, "destroy(){scalableContainerManager.removeContainer(this);}"))) return true;
    const auto baseSnapshot = v8::Object::New(isolate());
    return baseSnapshot->CreateDataProperty(context(), key("destroy"), descriptor).FromMaybe(false) && services().install(base, baseSnapshot, "destroy", SCALABLE_DESTROY, 0, {manager}, true);
}
bool installPoolDestroy(Value manager, Value instance, Value shrink) {
    if (!instance->IsObject() || instance->IsProxy()) return true;
    Value method;
    if (!services().passiveProperty(instance, key("tryShrink"), "value", method) || !method->StrictEquals(shrink)) return true;
    Value prototype = instance.As<v8::Object>()->GetPrototype();
    while (prototype->IsObject() && !prototype->IsProxy()) {
        Value descriptor;
        const auto owner = prototype.As<v8::Object>();
        if (!owner->GetOwnPropertyDescriptor(context(), key("tryShrink")).ToLocal(&descriptor)) return false;
        if (descriptor->IsObject() && own(descriptor.As<v8::Object>(), "value", method) && method->StrictEquals(shrink)) {
            return installPoolMethods(owner, manager, false);
        }
        prototype = owner->GetPrototype();
    }
    return true;
}
bool poolConstructorCall(Object data, const Arguments& arguments, Value& result) {
    Value setup, registration, expected, manager, parent, ctor, batch, destructor, threshold, value, method, storage, ignored;
    if (!data->Get(context(), 1).ToLocal(&setup) || !data->Get(context(), 2).ToLocal(&registration) ||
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
        if (!get(setup, "max", method)) return false;
        if (registration->IsTrue() || services().sourceMatches(method, "functionmax$9(x,y){returnx^(x^y)&-(x<y);}")) {
            const auto integer = [&](Value input, int32_t& output) {
                Value number;
                return subtract_native_pointer_values(input, v8::Integer::New(isolate(), 0), number) && number->Int32Value(context()).To(&output);
            };
            int32_t inner, outer;
            int order;
            bool unordered;
            if (!integer(threshold, inner) || !compare_native_pointer_values(threshold, one, order, unordered) || !integer(threshold, outer)) return false;
            value = v8::Integer::New(isolate(), outer ^ ((inner ^ 1) & (!unordered && order < 0 ? -1 : 0)));
        } else if (!call(method, undefined(), {threshold, one}, value))
            return false;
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

bool usesLegacyCallbackBridge(se::Object* callback) {
    return callback && services().sourceMatches(callback->_getJSObject(), "(receiver,method,argument,hasArgument,failed)=>invokeScriptEvent(()=>{if(failed)throwmethod;Reflect.apply(method,receiver,hasArgument?[argument]:[]);})");
}

bool installPoolLifecycle(se::Object* manager, se::Object* shrink, se::Value* update, se::Value* shrinkManager, bool registered) {
    services().initialize();
    const auto instance = manager->_getJSObject();
    const auto prototype = instance->GetPrototype();
    if (!prototype->IsObject() || prototype->IsProxy()) return true;
    const auto owner = prototype.As<v8::Object>(), snapshot = v8::Object::New(isolate());
    const struct {
        const char* name;
        Method kind;
        const char* source;
    } entries[]{
        {"addContainer", CONTAINER_ADD, "addContainer(pool){if(pool._poolHandle!==-1)return;pool._poolHandle=this._pools.length;this._pools.push(pool);}"},
        {"removeContainer", CONTAINER_REMOVE, "removeContainer(pool){if(pool._poolHandle===-1)return;this._pools[this._pools.length-1]._poolHandle=pool._poolHandle;fastRemoveAt$2(this._pools,pool._poolHandle);pool._poolHandle=-1;}"},
    };
    for (const auto& entry : entries) {
        Value descriptor, original;
        if (!owner->GetOwnPropertyDescriptor(context(), key(entry.name)).ToLocal(&descriptor)) return false;
        if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "value", original) ||
            !original->IsFunction() || original->IsProxy() || (!registered && !services().sourceMatches(original, entry.source))) continue;
        if (!snapshot->CreateDataProperty(context(), key(entry.name), descriptor).FromMaybe(false) ||
            !services().install(owner, snapshot, entry.name, entry.kind, 1,
                                {instance, shrink->_getJSObject(), v8::Boolean::New(isolate(), registered)}, true)) return false;
    }
    const struct {
        const char* name;
        Method kind;
        int length;
        const char* source;
        se::Value* selected;
    } adapters[]{
        {"update", FRAME_MAINTENANCE_UPDATE, 1, "dt=>callNativeEvent(()=>jsb.Director._frameMaintenance(0,dt))", update},
        {"tryShrink", FRAME_MAINTENANCE_SHRINK, 0, "()=>callNativeEvent(()=>jsb.Director._frameMaintenance(1))", shrinkManager},
    };
    for (const auto& adapter : adapters) {
        Value descriptor, original, selected;
        if (!instance->GetOwnPropertyDescriptor(context(), key(adapter.name)).ToLocal(&descriptor)) return false;
        if (!descriptor->IsObject() || !own(descriptor.As<v8::Object>(), "value", original)) continue;
        if (registered) {
            if (!adapter.selected || !adapter.selected->isObject() || !original->StrictEquals(js(*adapter.selected))) continue;
        } else if (!services().sourceMatches(original, adapter.source)) {
            continue;
        }
        if (!snapshot->CreateDataProperty(context(), key(adapter.name), descriptor).FromMaybe(false) || !services().install(instance, snapshot, adapter.name, adapter.kind, adapter.length, {}, false)) return false;
        if (adapter.selected && adapter.selected->isObject() && original->StrictEquals(js(*adapter.selected)) && services().passiveProperty(instance, key(adapter.name), "value", selected) && !selected->StrictEquals(original)) root(selected, *adapter.selected);
    }
    if (registered) return true;
    Value pools;
    if (!services().passiveProperty(instance, key("_pools"), "value", pools) || !pools->IsArray()) return true;
    const auto list = pools.As<v8::Array>();
    for (uint32_t index = 0; index < list->Length(); ++index) {
        Value pool;
        if (!list->Get(context(), index).ToLocal(&pool) || !installPoolDestroy(instance, pool, shrink->_getJSObject())) return false;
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
        constexpr const char* POOL_CONSTRUCTOR_SOURCE = R"JS(classPoolextendsScalableContainer{constructor(ctor,elementsPerBatch,dtor,shrinkThreshold){super();this._freePool=[];this._ctor=ctor;this._dtor=dtor||null;this._elementsPerBatch=Math.max(elementsPerBatch,1);this._shrinkThreshold=shrinkThreshold?max$9(shrinkThreshold,1):this._elementsPerBatch;this._nextAvail=this._elementsPerBatch-1;for(leti=0;i<this._elementsPerBatch;++i){this._freePool.push(ctor());}}alloc(){if(this._nextAvail<0){this._freePool.length=this._elementsPerBatch;for(leti=0;i<this._elementsPerBatch;i++){this._freePool[i]=this._ctor();}this._nextAvail=this._elementsPerBatch-1;}returnthis._freePool[this._nextAvail--];}free(obj){this._freePool[++this._nextAvail]=obj;}freeArray(objs){this._freePool.length=this._nextAvail+1;Array.prototype.push.apply(this._freePool,objs);this._nextAvail+=objs.length;}tryShrink(){constfreeObjectNumber=this._nextAvail+1;if(freeObjectNumber<=this._shrinkThreshold){return;}letobjectNumberToShrink=0;if(freeObjectNumber>>1>=this._shrinkThreshold){objectNumberToShrink=freeObjectNumber>>1;}else{objectNumberToShrink=Math.floor((freeObjectNumber-this._shrinkThreshold+1)/2);}if(this._dtor){for(leti=this._nextAvail-objectNumberToShrink+1;i<=this._nextAvail;++i){this._dtor(this._freePool[i]);}}this._nextAvail-=objectNumberToShrink;this._freePool.length=this._nextAvail+1;}destroy(){constdtor=arguments.length>0?arguments[0]:null;if(dtor){warnID(14100);}constreadDtor=dtor||this._dtor;if(readDtor){for(leti=0;i<=this._nextAvail;i++){readDtor(this._freePool[i]);}}this._freePool.length=0;this._nextAvail=-1;super.destroy();}})JS";
        constexpr const char* CONTAINER_SOURCE = "classScalableContainer{constructor(){this._poolHandle=-1;scalableContainerManager.addContainer(this);}destroy(){scalableContainerManager.removeContainer(this);}}";
        if ((registered ? declaredPool : services().sourceMatches(type, POOL_CONSTRUCTOR_SOURCE) && services().sourceMatches(parent, CONTAINER_SOURCE)) &&
            services().passiveProperty(type, key("prototype"), "value", prototype) && prototype->IsObject() && !prototype->IsProxy()) {
            Value constructTrap, applyTrap, descriptor, original, writable, enumerable, configurable, shrink;
            const auto handler = v8::Object::New(isolate()), packet = v8::Object::New(isolate());
            v8::Local<v8::Proxy> proxy;
            if (!services().makePoolConstructor(setup, registered, constructTrap, applyTrap) || !handler->CreateDataProperty(context(), key("construct"), constructTrap).FromMaybe(false) || !handler->CreateDataProperty(context(), key("apply"), applyTrap).FromMaybe(false) || !v8::Proxy::New(context(), type.As<v8::Object>(), handler).ToLocal(&proxy)) return false;
            if (!prototype.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("constructor")).ToLocal(&descriptor)) return false;
            if (descriptor->IsObject() && own(descriptor.As<v8::Object>(), "value", original) && original->StrictEquals(type)) {
                if (!get(descriptor, "writable", writable) || !get(descriptor, "enumerable", enumerable) || !get(descriptor, "configurable", configurable)) return false;
                v8::PropertyDescriptor replacement(proxy, truth(writable));
                replacement.set_enumerable(truth(enumerable));
                replacement.set_configurable(truth(configurable));
                if (!prototype.As<v8::Object>()->DefineProperty(context(), key("constructor"), replacement).FromMaybe(false)) return false;
            }
            if (registered) {
                if (!installPoolMethods(prototype.As<v8::Object>(), manager, true)) return false;
            } else {
                if (!get(prototype, "tryShrink", shrink)) return false;
                se::Value managerView, shrinkView;
                se::internal::jsToSeValue(isolate(), manager, &managerView);
                se::internal::jsToSeValue(isolate(), shrink, &shrinkView);
                if (!managerView.isObject() || !shrinkView.isObject() ||
                    !installPoolLifecycle(managerView.toObject(), shrinkView.toObject(), nullptr, nullptr, false)) return false;
            }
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
        Value manager, shrink, registered, pools, length, handle, last;
        if (!capture(1, manager) || !capture(2, shrink) || !capture(3, registered)) return false;
        if (kind == CONTAINER_ADD && !registered->IsTrue() && !installPoolDestroy(manager, arg(0), shrink)) return false;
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
