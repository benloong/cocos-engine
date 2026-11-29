/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "bindings/manual/jsb_frame_maintenance.h"
#include "bindings/jswrapper/config.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <cmath>
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"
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
    return setNumber(data, "length", next + 1);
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
    return setNumber(recycle ? data : destination, "length", target);
}
bool shrinkContainers() {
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
bool shrinkRegistered() {
    Value method;
    const auto receiver = manager.toObject()->_getJSObject();
    if (!get(receiver, "tryShrink", method)) return false;
    if (!(same(method, 1) ? shrinkContainers() : invoke(receiver, method))) return false;
    if (auto *root = cc::Director::getInstance()->getRoot()) root->tryShrinkPools();
    return true;
}
bool updateFromFrame(double dt) {
    return checked([&] {
        Value method;
        const auto receiver = manager.toObject()->_getJSObject();
        if (!get(receiver, "update", method)) return false;
        if (!same(method, 0)) return invoke(receiver, method, v8::Number::New(v8::Isolate::GetCurrent(), dt));
        return maintenanceClock.update(dt);
    });
}
bool install(se::State &s) {
    const auto &args = s.args();
    if (args.size() != 9 || !args[0].isObject() || !args[7].isNumber() || !args[8].isNumber()) return false;
    for (unsigned index = 1; index <= 6; ++index) {
        if (!args[index].isObject() || !args[index].toObject()->isFunction()) return false;
    }
    manager.setObject(args[0].toObject(), true);
    for (unsigned index = 0; index < 5; ++index) methods[index].setObject(args[index + 1].toObject(), true);
    callbackBridge.setObject(args[6].toObject(), true);
    maintenanceClock.initialize(args[7].toDouble(), args[8].toDouble(), shrinkRegistered);
    cc::Director::getInstance()->setFrameMaintenance(updateFromFrame);
    return true;
}
SE_BIND_FUNC(install)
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
} // namespace
bool register_frame_maintenance(se::Object *directorClass) {
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        cc::Director::getInstance()->setFrameMaintenance(nullptr);
        maintenanceClock.reset();
        manager.setUndefined();
        callbackBridge.setUndefined();
        for (auto &method : methods) method.setUndefined();
    });
    return directorClass->defineFunction("_installFrameMaintenance", _SE(install)) && directorClass->defineFunction("_frameMaintenance", _SE(dispatch));
}
bool update_frame_maintenance(double dt) { return manager.isObject() && updateFromFrame(dt); }
#else
bool register_frame_maintenance(se::Object *) { return true; }
bool update_frame_maintenance(double) { return false; }
#endif
