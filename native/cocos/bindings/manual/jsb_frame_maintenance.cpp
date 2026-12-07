/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "bindings/manual/jsb_frame_maintenance.h"
#include "bindings/jswrapper/config.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <cmath>
    #include <unordered_map>
    #include <vector>
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativeEventScope.h"
    #include "bindings/manual/NativeFrameMaintenanceCompatibility.h"
    #include "bindings/manual/NativeLegacyBinding.h"
    #include "core/Director.h"
    #include "core/FrameMaintenance.h"
    #include "core/Root.h"
    #if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
        #include "bindings/jswrapper/v8/FrameTrace.h"
    #endif

namespace {
cc::FrameMaintenance maintenanceClock;
se::Value manager;
se::Value methods[5]; // manager update/shrink, Pool, RecyclePool, CachedArray
se::Value callbackBridge;
bool nativeCallbacks{false};
struct NativePoolView {
    se::Value view;
    se::Value shrink;
};
std::unordered_map<cc::RootObjectPoolBase *, NativePoolView> nativePools;
std::vector<se::Value> retiredPoolViews;
v8::Global<v8::Private> nativePoolKey;
using Object = v8::Local<v8::Object>;
using Value = v8::Local<v8::Value>;

v8::Local<v8::String> key(const char *name) {
    return v8::String::NewFromUtf8(v8::Isolate::GetCurrent(), name).ToLocalChecked();
}
bool get(Object object, const char *name, Value &value) {
    return object->Get(v8::Isolate::GetCurrent()->GetCurrentContext(), key(name)).ToLocal(&value);
}
bool fail(const char *message) {
    v8::Isolate::GetCurrent()->ThrowException(v8::Exception::TypeError(key(message)));
    return false;
}
bool number(Object object, const char *name, double &value) {
    Value field;
    return get(object, name, field) && field->NumberValue(v8::Isolate::GetCurrent()->GetCurrentContext()).To(&value);
}
bool setNumber(Object object, const char *name, double value) {
    const auto written = object->Set(v8::Isolate::GetCurrent()->GetCurrentContext(), key(name),
                                     v8::Number::New(v8::Isolate::GetCurrent(), value));
    if (written.IsNothing()) return false;
    return written.FromJust() || fail("Cannot assign container storage property");
}
bool setArrayLength(Object storage, double length) {
    // A cache at its minimum capacity has nothing to truncate. A write to
    // a proxy or a read-only length still has the original assignment semantics.
    if (storage->IsArray() && !storage->IsProxy() && storage.As<v8::Array>()->Length() == length) {
        auto *isolate = v8::Isolate::GetCurrent();
        Value descriptor, writable;
        if (!storage->GetOwnPropertyDescriptor(isolate->GetCurrentContext(), key("length")).ToLocal(&descriptor) ||
            !descriptor->IsObject() || !get(descriptor.As<v8::Object>(), "writable", writable)) {
            return false;
        }
        if (writable->IsTrue()) return true;
    }
    return setNumber(storage, "length", length);
}
bool array(Object object, const char *name, Object &value) {
    Value field;
    if (!get(object, name, field)) return false;
    if (!field->IsObject()) return fail("Container storage is not an object");
    value = field.As<v8::Object>();
    return true;
}
bool same(Value method, unsigned index) {
    return methods[index].isObject() && method->StrictEquals(methods[index].toObject()->_getJSObject());
}
bool invoke(Object receiver, Value method, Value argument = {}, bool failed = false) {
    const bool hasArgument = !argument.IsEmpty();
    se::Value args[5];
    auto *isolate = v8::Isolate::GetCurrent();
    if (failed && (nativeCallbacks || has_native_event_caller())) {
        // Keep the original script value in an object slot across se. A
        // direct conversion would lose values such as Symbol.
        se::HandleObject envelope(se::Object::createPlainObject());
        if (!envelope->_getJSObject()->CreateDataProperty(isolate->GetCurrentContext(), key("error"), method).FromMaybe(false)) return false;
        return capture_native_event_error(envelope.get());
    }
    if (nativeCallbacks) {
        const auto context = isolate->GetCurrentContext();
        const auto values = v8::Array::New(isolate, hasArgument ? 1 : 0);
        if (hasArgument && !values->CreateDataProperty(context, 0, argument).FromMaybe(false)) return false;
        Value result;
        return native_event_invoke(receiver.IsEmpty() ? Value(v8::Undefined(isolate)) : Value(receiver), method, values, result);
    }
    if (!receiver.IsEmpty()) se::internal::jsToSeValue(isolate, receiver, &args[0]);
    se::internal::jsToSeValue(isolate, method, &args[1]);
    if (hasArgument) se::internal::jsToSeValue(isolate, argument, &args[2]);
    args[3].setBoolean(hasArgument);
    args[4].setBoolean(failed);
    se::Value result;
    #if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    se::frameTrace::recordDispatch("container.callback");
    #endif
    return callbackBridge.isObject() && callbackBridge.toObject()->call(args, 5, nullptr, &result) && result.isBoolean() && result.toBoolean();
}
template <class Operation>
bool checked(Operation operation) {
    se::AutoHandleScope scope;
    auto *isolate = v8::Isolate::GetCurrent();
    v8::TryCatch catcher(isolate);
    const bool ok = operation();
    if (!ok && catcher.HasCaught()) {
        const auto error = catcher.Exception();
        catcher.Reset();
        invoke({}, error, {}, true);
    }
    return ok;
}
cc::RootObjectPoolBase *nativePool(Object view) {
    if (nativePoolKey.IsEmpty()) return nullptr;
    Value value;
    auto *isolate = v8::Isolate::GetCurrent();
    if (!view->GetPrivate(isolate->GetCurrentContext(), nativePoolKey.Get(isolate)).ToLocal(&value) || !value->IsExternal()) return nullptr;
    auto *pool = static_cast<cc::RootObjectPoolBase *>(value.As<v8::External>()->Value());
    const auto found = nativePools.find(pool);
    return found != nativePools.end() && found->second.view.toObject()->_getJSObject()->StrictEquals(view) ? pool : nullptr;
}
bool shrinkNativePool(cc::RootObjectPoolBase *pool) {
    if (!pool) return true;
    pool->addRef();
    cc::RootObjectPoolBase::ShrinkResult result;
    try {
        result = pool->tryShrink();
    } catch (...) {
        pool->release();
        throw;
    }
    pool->release();
    if (result == cc::RootObjectPoolBase::ShrinkResult::INVALID_SIZE) {
        v8::Isolate::GetCurrent()->ThrowException(v8::Exception::RangeError(key("Invalid array length")));
        return false;
    }
    return result == cc::RootObjectPoolBase::ShrinkResult::COMPLETE;
}
void shrinkNativePoolView(const v8::FunctionCallbackInfo<v8::Value> &args) {
    v8::TryCatch catcher(args.GetIsolate());
    if (!shrinkNativePool(nativePool(args.This())) && catcher.HasCaught()) catcher.ReThrow();
}
// Equivalent to the JS signed >> operators for array lengths/counts.
double shift(double value, unsigned bits) {
    const auto number = v8::Number::New(v8::Isolate::GetCurrent(), value);
    const auto integer = number->Int32Value(v8::Isolate::GetCurrent()->GetCurrentContext()).FromJust();
    return integer >> bits;
}
bool destroyRange(Object pool, const char *storage, double begin, const char *endField, bool endIsLength) {
    // Read the current destructor, endpoint and storage on each iteration, as
    // the TS loop does. A callback can destroy/remove/resize this very pool.
    for (double index = begin;; ++index) {
        Object data;
        double end;
        if (endIsLength) {
            if (!array(pool, storage, data) || !number(data, "length", end)) return false;
            if (!(index < end)) return true;
        } else {
            if (!number(pool, endField, end)) return false;
            if (!(index <= end)) return true;
        }
        Value destructor, element;
        if (!get(pool, "_dtor", destructor) || !array(pool, storage, data) || !data->Get(v8::Isolate::GetCurrent()->GetCurrentContext(), static_cast<uint32_t>(index)).ToLocal(&element) || !invoke(pool, destructor, element)) return false;
    }
}
bool shrinkPool(Object pool) {
    double next, threshold;
    if (!number(pool, "_nextAvail", next) || !number(pool, "_shrinkThreshold", threshold)) return false;
    const auto free = next + 1;
    if (free <= threshold) return true;
    // Keep the original integer shift and threshold/rounding rules.
    const auto count = shift(free, 1) >= threshold ? shift(free, 1) : std::floor((free - threshold + 1) / 2);
    Value destructor;
    if (!get(pool, "_dtor", destructor)) return false;
    if (destructor->BooleanValue(v8::Isolate::GetCurrent())) {
        if (!number(pool, "_nextAvail", next) || !destroyRange(pool, "_freePool", next - count + 1, "_nextAvail", false)) return false;
    }
    if (!number(pool, "_nextAvail", next) || !setNumber(pool, "_nextAvail", next - count)) return false;
    Object data;
    if (!array(pool, "_freePool", data) || !number(pool, "_nextAvail", next)) return false;
    return setArrayLength(data, next + 1);
}
bool shrinkArray(Object pool, bool recycle) {
    const char *storage = recycle ? "_data" : "array";
    Object data;
    double length, used, initial;
    if (!array(pool, storage, data) || !number(data, "length", length) || !number(pool, recycle ? "_count" : "length", used)) return false;
    if (!(shift(length, 2) > used)) return true;
    Object destination;
    if (!recycle && !array(pool, storage, destination)) return false;
    if (!number(pool, "_initSize", initial) || !array(pool, storage, data) || !number(data, "length", length)) return false;
    const auto half = shift(length, 1);
    const auto target = std::isnan(initial) || initial > half ? initial : half;
    if (recycle) {
        Value destructor;
        if (!get(pool, "_dtor", destructor)) return false;
        if (destructor->BooleanValue(v8::Isolate::GetCurrent()) && !destroyRange(pool, storage, target, nullptr, true)) return false;
        // RecyclePool rereads storage after calling element destructors.
        if (!array(pool, storage, data)) return false;
    }
    return setArrayLength(recycle ? data : destination, target);
}
bool shrinkContainers() {
    flush_retired_root_pool_views();
    const auto receiver = manager.toObject()->_getJSObject();
    Value method;
    // No snapshot: removal uses fastRemoveAt, so the moved entry is skipped in
    // this pass; newly appended entries are visited, matching the original loop.
    for (uint32_t index = 0;; ++index) {
        Object pools;
        double length;
        Value entry;
        if (!array(receiver, "_pools", pools) || !number(pools, "length", length)) return false;
        if (index >= length) return true;
        if (!pools->Get(v8::Isolate::GetCurrent()->GetCurrentContext(), index).ToLocal(&entry)) return false;
        if (!entry->IsObject()) return fail("Container entry is not an object");
        const auto pool = entry.As<v8::Object>();
        if (!get(pool, "tryShrink", method)) return false;
        auto *native = nativePool(pool);
        const auto found = nativePools.find(native);
        if (found != nativePools.end() && method->StrictEquals(found->second.shrink.toObject()->_getJSObject())) {
            if (!shrinkNativePool(native)) return false;
        } else {
            bool handled = false;
            Value ignored;
            if (!cc::bindings::invokeLegacyRuntimeMethod(pool, method, {}, ignored, handled)) return false;
            if (handled) continue;
            if (same(method, 2)) {
                if (!shrinkPool(pool)) return false;
            } else if (same(method, 3)) {
                if (!shrinkArray(pool, true)) return false;
            } else if (same(method, 4)) {
                if (!shrinkArray(pool, false)) return false;
            } else if (!invoke(pool, method))
                return false;
        }
    }
}
bool shrinkRegistered() {
    Value method;
    const auto receiver = manager.toObject()->_getJSObject();
    if (!get(receiver, "tryShrink", method)) return false;
    if (!(same(method, 1) ? shrinkContainers() : invoke(receiver, method))) return false;
    return true;
}
bool updateFromFrame(double dt) {
    return checked([&] {
        flush_retired_root_pool_views();
        Value method;
        const auto receiver = manager.toObject()->_getJSObject();
        if (!get(receiver, "update", method)) return false;
        if (!same(method, 0)) return invoke(receiver, method, v8::Number::New(v8::Isolate::GetCurrent(), dt));
        return maintenanceClock.update(dt);
    });
}
bool installMaintenance(se::State &s, bool registered) {
    const auto &args = s.args();
    if (args.size() != (registered ? 10U : 9U) || !args[0].isObject() || !args[7].isNumber() || !args[8].isNumber() ||
        (registered && !args[9].isBoolean())) return false;
    for (unsigned index = 1; index <= 6; ++index) {
        if (!args[index].isObject() || !args[index].toObject()->isFunction()) return false;
    }
    manager.setObject(args[0].toObject(), true);
    for (unsigned index = 0; index < 5; ++index) methods[index].setObject(args[index + 1].toObject(), true);
    callbackBridge.setObject(args[6].toObject(), true);
    nativeCallbacks = registered ? args[9].toBoolean() : cc::bindings::frame_maintenance_compat::usesLegacyCallbackBridge(args[6].toObject());
    if (!cc::bindings::frame_maintenance_compat::installPoolLifecycle(args[0].toObject(), args[3].toObject(), &methods[0], &methods[1], registered)) return false;
    maintenanceClock.initialize(args[7].toDouble(), args[8].toDouble(), shrinkRegistered);
    cc::Director::getInstance()->setFrameMaintenance(updateFromFrame);
    return true;
}
bool install(se::State &s) { return installMaintenance(s, false); }
SE_BIND_FUNC(install)
bool registerMaintenance(se::State &s) { return installMaintenance(s, true); }
SE_BIND_FUNC(registerMaintenance)
bool dispatch(se::State &s) {
    const auto &args = s.args();
    if (!manager.isObject() || args.empty() || !args[0].isNumber()) return false;
    switch (args[0].toInt32()) {
        case 0:
            if (args.size() != 2 || !args[1].isNumber()) return false;
            checked([&] { return maintenanceClock.update(args[1].toDouble()); });
            return true;
        case 1: checked(shrinkContainers); return true;
        case 2: s.rval().setDouble(maintenanceClock.getElapsed()); return true;
        case 3:
            if (args.size() != 2 || !args[1].isNumber()) return false;
            maintenanceClock.setElapsed(args[1].toDouble());
            return true;
        case 4: s.rval().setDouble(maintenanceClock.getInterval()); return true;
        case 5:
            if (args.size() != 2 || !args[1].isNumber()) return false;
            maintenanceClock.setInterval(args[1].toDouble());
            return true;
        default: return false;
    }
}
SE_BIND_FUNC(dispatch)
void detachPoolView(const se::Value &retained) {
    se::AutoHandleScope scope;
    auto *isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    const auto view = retained.toObject()->_getJSObject();
    view->SetPrivate(context, nativePoolKey.Get(isolate), v8::Null(isolate)).FromMaybe(false);
    Object pools;
    double length, handle;
    if (manager.isObject() && array(manager.toObject()->_getJSObject(), "_pools", pools) && pools->IsArray() && number(pools, "length", length) && number(view, "_poolHandle", handle) && handle >= 0 && handle < length) {
        Value current, last;
        if (pools->Get(context, static_cast<uint32_t>(handle)).ToLocal(&current) && current->StrictEquals(view) && pools->Get(context, static_cast<uint32_t>(length - 1)).ToLocal(&last) && last->IsObject()) {
            if (setNumber(last.As<v8::Object>(), "_poolHandle", handle) && pools->Set(context, static_cast<uint32_t>(handle), last).FromMaybe(false)) setNumber(pools, "length", length - 1);
        }
    }
    setNumber(view, "_poolHandle", -1);
}
} // namespace
void flush_retired_root_pool_views() {
    if (retiredPoolViews.empty()) return;
    auto *engine = se::ScriptEngine::getInstance();
    if (nativePoolKey.IsEmpty() || !engine->isValid() || engine->isInCleanup() || engine->isGarbageCollecting()) return;
    auto retired = std::move(retiredPoolViews);
    retiredPoolViews.clear();
    for (const auto &view : retired) {
        detachPoolView(view);
    }
}
bool register_root_pool_maintenance(cc::RootObjectPoolBase *pool) {
    flush_retired_root_pool_views();
    if (!manager.isObject() || nativePools.find(pool) != nativePools.end()) return true;
    se::AutoHandleScope scope;
    auto *isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    Object pools;
    double length;
    Value descriptor, registry;
    if (!manager.toObject()->_getJSObject()->GetOwnPropertyDescriptor(context, key("_pools")).ToLocal(&descriptor) || !descriptor->IsObject() || !descriptor.As<v8::Object>()->HasOwnProperty(context, key("value")).FromMaybe(false) || !descriptor.As<v8::Object>()->Get(context, key("value")).ToLocal(&registry) || !registry->IsArray() || registry->IsProxy()) return fail("Native pool registry requires an array data field");
    pools = registry.As<v8::Object>();
    if (!number(pools, "length", length)) return false;
    NativePoolView entry;
    entry.view.setObject(se::Object::createPlainObject(), true);
    auto *view = entry.view.toObject();
    if (!view->defineFunction("tryShrink", shrinkNativePoolView) || !view->getProperty("tryShrink", &entry.shrink)) return false;
    entry.shrink.setObject(entry.shrink.toObject(), true);
    if (!view->_getJSObject()->SetPrivate(context, nativePoolKey.Get(isolate), v8::External::New(isolate, pool)).FromMaybe(false) || !setNumber(view->_getJSObject(), "_poolHandle", length)) return false;
    const auto inserted = nativePools.emplace(pool, std::move(entry));
    if (!pools->CreateDataProperty(context, static_cast<uint32_t>(length), view->_getJSObject()).FromMaybe(false)) {
        nativePools.erase(inserted.first);
        return false;
    }
    pool->addRef();
    return true;
}
void unregister_root_pool_maintenance(cc::RootObjectPoolBase *pool) {
    const auto found = nativePools.find(pool);
    if (found == nativePools.end()) return;
    auto &engine = *se::ScriptEngine::getInstance();
    se::Value retained = std::move(found->second.view);
    nativePools.erase(found);
    if (!nativePoolKey.IsEmpty() && engine.isValid() && !engine.isInCleanup()) {
        if (engine.isGarbageCollecting()) {
            // Finalizers retire the native pool immediately. The registry is
            // updated at the next safe maintenance or registration boundary.
            retiredPoolViews.emplace_back(std::move(retained));
        } else {
            detachPoolView(retained);
        }
    }
    pool->release();
}
bool register_frame_maintenance(se::Object *directorClass) {
    auto *isolate = v8::Isolate::GetCurrent();
    nativePoolKey.Reset(isolate, v8::Private::New(isolate, key("cc.root.pool.maintenance")));
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        cc::Director::getInstance()->setFrameMaintenance(nullptr);
        maintenanceClock.reset();
        manager.setUndefined();
        callbackBridge.setUndefined();
        nativeCallbacks = false;
        retiredPoolViews.clear();
        for (auto &method : methods) method.setUndefined();
        auto pools = std::move(nativePools);
        nativePools.clear();
        for (const auto &entry : pools) entry.first->release();
        pools.clear();
        nativePoolKey.Reset();
    });
    return directorClass->defineFunction("_installFrameMaintenance", _SE(install)) &&
           directorClass->defineFunction("_registerFrameMaintenance", _SE(registerMaintenance)) &&
           directorClass->defineFunction("_frameMaintenance", _SE(dispatch));
}
bool update_frame_maintenance(double dt) { return manager.isObject() && updateFromFrame(dt); }
#else
bool register_root_pool_maintenance(cc::RootObjectPoolBase *) { return true; }
void unregister_root_pool_maintenance(cc::RootObjectPoolBase *) {}
void flush_retired_root_pool_views() {}
bool register_frame_maintenance(se::Object *) { return true; }
bool update_frame_maintenance(double) { return false; }
#endif
