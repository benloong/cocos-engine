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

void root(Value value, se::Value& stored) {
    stored.setUndefined();
    se::internal::jsToSeValue(isolate(), value, &stored);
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

bool frameMaintenanceCall(Method kind, const Arguments& arguments) {
    return services().directorScope([&] {
        Value jsb, director, ignored;
        Arguments values{v8::Integer::New(isolate(), kind == FRAME_MAINTENANCE_UPDATE ? 0 : 1)};
        if (kind == FRAME_MAINTENANCE_UPDATE) values.push_back(arguments.empty() ? undefined() : arguments[0]);
        return get(context()->Global(), "jsb", jsb) && get(jsb, "Director", director) && dynamic(director, "_frameMaintenance", values, ignored);
    });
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

bool dispatch(Method kind, Value receiver, const Arguments& arguments) {
    const auto arg = [&](size_t index) { return index < arguments.size() ? arguments[index] : undefined(); };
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
    if (kind == FRAME_MAINTENANCE_UPDATE || kind == FRAME_MAINTENANCE_SHRINK) return frameMaintenanceCall(kind, arguments);
    return false;
}
} // namespace cc::bindings::frame_maintenance_compat
#endif
