/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeLegacyNodeQueries.h"
#include "bindings/jswrapper/config.h"
#include "bindings/manual/NativeComponentQuery.h"
#if SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8 && !defined(CC_NATIVE_DIRECTOR)
    #include <string_view>
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"

namespace {
using Value = v8::Local<v8::Value>;
using Object = v8::Local<v8::Object>;
auto* isolate() { return v8::Isolate::GetCurrent(); }
auto context() { return isolate()->GetCurrentContext(); }
auto key(const char* name) { return v8::String::NewFromUtf8(isolate(), name).ToLocalChecked(); }
bool get(Value owner, const char* name, Value& value) {
    Object object;
    return owner->ToObject(context()).ToLocal(&object) && object->Get(context(), key(name)).ToLocal(&value);
}
void findComponents(const v8::FunctionCallbackInfo<v8::Value>& info) {
    const auto data = info.Data().As<v8::Array>();
    Value multipleValue, nativeAPI;
    if (!data->Get(context(), 0).ToLocal(&multipleValue) || !data->Get(context(), 1).ToLocal(&nativeAPI)) return;
    const bool multiple = multipleValue->IsTrue();
    Value findSlot;
    if (!data->Get(context(), 2).ToLocal(&findSlot)) return;
    if (!multiple && findSlot->IsFunction()) {
        Value args[]{info[0], info[1]};
        Value slot;
        if (!findSlot.As<v8::Function>()->Call(context(), v8::Undefined(isolate()), 2, args).ToLocal(&slot)) return;
        Value result = slot;
        if (!slot->IsNull() && !get(slot, "0", result)) return;
        info.GetReturnValue().Set(result);
        return;
    }
    const auto args = v8::Array::New(isolate(), 3);
    for (uint32_t i = 0; i < 3; ++i) {
        if (!args->CreateDataProperty(context(), i, info[i]).FromMaybe(false)) return;
    }
    se::Value arguments, slot;
    se::internal::jsToSeValue(isolate(), args, &arguments);
    v8::TryCatch catcher(isolate());
    const bool ok = cc::bindings::findLegacyComponents(arguments, multiple, !nativeAPI->IsTrue(), true, slot);
    if (catcher.HasCaught()) {
        catcher.ReThrow();
        return;
    }
    if (!ok || multiple) return;
    Value result;
    if (slot.isNull()) result = v8::Null(isolate());
    else if (!slot.isObject() || !get(slot.toObject()->_getJSObject(), "0", result)) return;
    info.GetReturnValue().Set(result);
}
bool install(se::State& state) {
    if (state.args().size() < 2 || !state.args()[1].isObject()) return true;
    bool installed = false;
    if (!cc::bindings::installFirstComponentQueries(state.args()[1].toObject(), "legacyNodeQueries", installed)) return false;
    if (installed) {
        state.rval().setBoolean(true);
        return true;
    }
    const auto metadata = state.args()[1].toObject()->_getJSObject();
    Value setup, owner, descriptors, nativeAPI;
    if (!get(metadata, "legacyNodeQueries", setup)) return false;
    if (!setup->IsObject()) return true;
    if (!get(setup, "type", owner) || !owner->IsObject() || !get(setup, "descriptors", descriptors) || !descriptors->IsObject() || !get(setup, "nativeComponentAPI", nativeAPI)) return false;
    Value generated, findSlot;
    if (!get(setup, "hasGeneratedFindComponents", generated) || !get(setup, "findComponentSlot", findSlot)) return false;
    for (const auto* name : {"_findComponent", "_findComponents"}) {
        if ((generated->IsTrue() || findSlot->IsFunction()) && std::string_view(name) == "_findComponents") continue;
        Value expected, current, previous, actual;
        if (!get(descriptors, name, expected) || !expected->IsObject() || !owner.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key(name)).ToLocal(&current)) return false;
        if (!current->IsObject() || !get(expected, "value", previous) || !get(current, "value", actual)) return false;
        if (!actual->StrictEquals(previous)) continue;
        const auto data = v8::Array::New(isolate(), 3);
        if (!data->CreateDataProperty(context(), 2, findSlot).FromMaybe(false)) return false;
        if (!data->CreateDataProperty(context(), 0, v8::Boolean::New(isolate(), std::string_view(name) == "_findComponents")).FromMaybe(false) || !data->CreateDataProperty(context(), 1, nativeAPI).FromMaybe(false)) return false;
        v8::Local<v8::Function> method;
        if (!v8::Function::New(context(), findComponents, data, std::string_view(name) == "_findComponents" ? 3 : 2, v8::ConstructorBehavior::kThrow).ToLocal(&method)) return false;
        v8::PropertyDescriptor property(method, true);
        Value enumerable, configurable;
        if (!get(current, "enumerable", enumerable) || !get(current, "configurable", configurable)) return false;
        property.set_enumerable(enumerable->BooleanValue(isolate()));
        property.set_configurable(configurable->BooleanValue(isolate()));
        if (!owner.As<v8::Object>()->DefineProperty(context(), key(name), property).FromMaybe(false)) return false;
    }
    state.rval().setBoolean(true);
    return true;
}
SE_BIND_FUNC(install)
} // namespace
bool register_legacy_node_queries(se::Object* nodeClass) {
    return cc::bindings::initializeLegacyComponentQueries() && nodeClass->defineFunction("_installNativeShell", _SE(install));
}
#else
bool register_legacy_node_queries(se::Object*) { return false; }
#endif
