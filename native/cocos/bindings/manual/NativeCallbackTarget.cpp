/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeCallbackTarget.h"
#include "bindings/manual/NativeCallbackStorage.h"
#include "bindings/manual/NativeLegacyBinding.h"
#include "bindings/manual/NativeScreenAdapter.h"
#include "bindings/manual/jsb_node_events.h"
#include "bindings/manual/jsb_pointer_dispatcher.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <array>
    #include <vector>
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativePointerMethods.h"
    #include "core/data/Object.h"
namespace {
using Value = v8::Local<v8::Value>;
using Object = v8::Local<v8::Object>;
enum Method { ON,
              ONCE,
              OFF,
              HAS,
              EMIT,
              REMOVE_ALL,
              TARGET_OFF,
              CLEAR,
              OFF_HOOK,
              INFO_SET,
              INFO_RESET,
              INFO_CHECK,
              CANCEL,
              CANCEL_ALL,
              PURGE,
              LIST_CLEAR,
              REMOVE_CALLBACK,
              REMOVE_TARGET,
              EMPTY,
              COUNT };
se::Value config, basePrototype, infoPrototype, listPrototype, eventConstructor, constructBuiltin, setBuiltin, getBuiltin, iteratorBuiltin;
se::Value invokerPrototype, createBuiltin;
v8::Global<v8::Private> methodKey;
std::array<se::Value, COUNT> functions;
// Only free, reset entries are rooted here. Active listeners belong to their
// target's VM table, so a standalone target/callback cycle can be collected.
std::vector<se::Value> freeInfos, freeLists;
bool cleaning{false};
NativeCallbackOverride callbackOverride{nullptr};
auto* isolate() { return v8::Isolate::GetCurrent(); }
auto context() { return isolate()->GetCurrentContext(); }
auto key(const char* name) { return v8::String::NewFromUtf8(isolate(), name).ToLocalChecked(); }
Value undefined() { return v8::Undefined(isolate()); }
bool truth(Value value) { return value->BooleanValue(isolate()); }
bool fail(const char* message) {
    isolate()->ThrowException(v8::Exception::TypeError(key(message)));
    return false;
}
bool get(Value owner, Value name, Value& value) {
    bool handled;
    if (!native_callback_storage_get(owner, name, value, handled)) return false;
    if (handled) return true;
    Object object;
    if (!owner->ToObject(context()).ToLocal(&object)) return false;
    if (!owner->IsObject()) {
        Value parameters[]{object, name, owner};
        return getBuiltin.toObject()->_getJSObject().As<v8::Function>()->Call(context(), undefined(), 3, parameters).ToLocal(&value);
    }
    if (has_private_native_callback_storage(owner)) {
        // User getters/methods see a complete compatibility object. The
        // default native methods operate on its unexposed C++ fields.
        bool known = false;
        Value descriptor, method;
        for (Value current = object; current->IsObject() && !current->IsProxy(); current = current.As<v8::Object>()->GetPrototype()) {
            if (!current.As<v8::Object>()->GetOwnPropertyDescriptor(context(), name.As<v8::Name>()).ToLocal(&descriptor)) return false;
            if (descriptor->IsUndefined()) continue;
            if (descriptor->IsObject() && descriptor.As<v8::Object>()->Get(context(), key("value")).ToLocal(&method)) {
                known = is_native_callback_storage_push(method);
                for (auto& function : functions)
                    if (function.isObject() && method->StrictEquals(function.toObject()->_getJSObject())) known = true;
            }
            break;
        }
        if (!known && !project_native_callback_storage(owner)) return false;
    }
    return object->Get(context(), name).ToLocal(&value);
}
bool get(Value owner, const char* name, Value& value) { return get(owner, key(name), value); }
bool set(Value owner, Value name, Value value) {
    bool handled;
    if (!native_callback_storage_set(owner, name, value, handled)) return false;
    if (handled) return true;
    Object object;
    if (!owner->ToObject(context()).ToLocal(&object)) return false;
    if (!owner->IsObject()) {
        Value parameters[]{object, name, value, owner}, written;
        if (!setBuiltin.toObject()->_getJSObject().As<v8::Function>()->Call(context(), undefined(), 4, parameters).ToLocal(&written)) return false;
        return written->IsTrue() || fail("Cannot assign primitive event storage");
    }
    // Preserve ordinary descriptors without entering the Set builtin. Proxies,
    // inherited setters and coercible keys take their actual operation once.
    if (!object->IsProxy() && name->IsName()) {
        Value descriptor, writable, enumerable, configurable;
        if (!object->GetOwnPropertyDescriptor(context(), name.As<v8::Name>()).ToLocal(&descriptor)) return false;
        if (descriptor->IsObject() && get(descriptor, "writable", writable) && writable->IsTrue()) {
            if (!get(descriptor, "enumerable", enumerable) || !get(descriptor, "configurable", configurable)) return false;
            const auto attributes = static_cast<v8::PropertyAttribute>((truth(enumerable) ? 0 : v8::DontEnum) | (truth(configurable) ? 0 : v8::DontDelete));
            return object->DefineOwnProperty(context(), name.As<v8::Name>(), value, attributes).FromMaybe(false);
        }
    }
    const auto result = object->Set(context(), name, value);
    return result.IsJust() && (result.FromJust() || fail("Cannot assign event storage"));
}
bool set(Value owner, const char* name, Value value) { return set(owner, key(name), value); }
bool erase(Value owner, Value name) {
    bool handled;
    if (!native_callback_storage_erase(owner, name, handled)) return false;
    if (handled) return true;
    Object object;
    if (!owner->ToObject(context()).ToLocal(&object)) return false;
    const auto result = object->Delete(context(), name);
    return result.IsJust() && (result.FromJust() || fail("Cannot delete event storage"));
}
Value function(Method method) { return functions[method].toObject()->_getJSObject(); }
bool run(Method method, Value receiver, const std::vector<Value>& arguments, Value& result);
bool call(Value method, Value receiver, std::vector<Value> arguments, Value& result) {
    bool handled;
    if (!cc::bindings::invokeLegacyRuntimeMethod(receiver, method, arguments, result, handled)) return false;
    if (handled) return true;
    if (!invoke_native_node_processor_method(receiver, method, arguments, result, handled)) return false;
    if (handled) return true;
    if (!invoke_native_pointer_dispatcher_method(receiver, method, arguments, result, handled)) return false;
    if (handled) return true;
    if (!invoke_native_window_method(receiver, method, arguments, result, handled)) return false;
    if (handled) return true;
    if (!native_callback_storage_push(method, receiver, arguments, result, handled)) return false;
    if (handled) return true;
    if (!project_native_callback_storage(receiver)) return false;
    for (const auto argument : arguments)
        if (!project_native_callback_storage(argument)) return false;
    if (!method->IsFunction()) return fail("Event method is not callable");
    return method.As<v8::Function>()->Call(context(), receiver, static_cast<int>(arguments.size()), arguments.data()).ToLocal(&result);
}
bool dynamic(Value receiver, const char* name, Method expected, const std::vector<Value>& arguments, Value& result) {
    Value method;
    if (!get(receiver, name, method)) return false;
    return method->StrictEquals(function(expected)) ? run(expected, receiver, arguments, result) : call(method, receiver, arguments, result);
}
bool guardedList(Value owner, Value event, Value& list) {
    Value table;
    if (!get(owner, "_callbackTable", table)) return false;
    if (!truth(table)) {
        list = table;
        return true;
    }
    // Legacy short-circuit reads the table a second time.
    return get(owner, "_callbackTable", table) && get(table, event, list);
}
bool length(Value array, double& count) {
    Value value;
    return get(array, "length", value) && value->NumberValue(context()).To(&count);
}
bool fastRemove(Value array, uint32_t index) {
    double count;
    Value last;
    if (!length(array, count)) return false;
    if (index >= count) return true;
    return get(array, v8::Number::New(isolate(), count - 1), last) && set(array, v8::Integer::NewFromUnsigned(isolate(), index), last) && set(array, "length", v8::Number::New(isolate(), count - 1));
}
bool poolFree(Value value, bool info) {
    if (!value->IsObject()) return fail("Invalid event pool entry");
    se::Value object;
    se::internal::jsToSeValue(isolate(), value, &object);
    (info ? freeInfos : freeLists).emplace_back(object.toObject(), true);
    return true;
}
bool poolAlloc(bool info, Value& value, bool privateStorage = false) {
    auto& pool = info ? freeInfos : freeLists;
    if (!pool.empty()) {
        value = pool.back().toObject()->_getJSObject();
        pool.pop_back();
        return privateStorage || project_native_callback_storage(value);
    }
    const auto object = v8::Object::New(isolate());
    if (!object->SetPrototype(context(), (info ? infoPrototype : listPrototype).toObject()->_getJSObject()).FromMaybe(false)) return false;
    if (privateStorage) {
        if (!create_private_native_callback_storage(object, info ? NativeCallbackStorageKind::INFO : NativeCallbackStorageKind::LIST)) return false;
        if (info) {
            if (!set(object, "callback", function(EMPTY)) || !set(object, "target", undefined()) || !set(object, "once", v8::False(isolate()))) return false;
        } else {
            const auto array = v8::Array::New(isolate());
            if (!create_private_native_callback_storage(array, NativeCallbackStorageKind::ARRAY) || !set(object, "callbackInfos", array) || !set(object, "isInvoking", v8::False(isolate())) || !set(object, "containCanceled", v8::False(isolate()))) return false;
        }
        value = object;
        return true;
    }
    if (info) {
        if (!object->CreateDataProperty(context(), key("callback"), function(EMPTY)).FromMaybe(false) || !object->CreateDataProperty(context(), key("target"), undefined()).FromMaybe(false) || !object->CreateDataProperty(context(), key("once"), v8::False(isolate())).FromMaybe(false)) return false;
    } else {
        if (!object->CreateDataProperty(context(), key("callbackInfos"), v8::Array::New(isolate())).FromMaybe(false) || !object->CreateDataProperty(context(), key("isInvoking"), v8::False(isolate())).FromMaybe(false) || !object->CreateDataProperty(context(), key("containCanceled"), v8::False(isolate())).FromMaybe(false)) return false;
    }
    value = object;
    return true;
}
bool resetInfo(Value info) {
    Value ignored;
    return dynamic(info, "reset", INFO_RESET, {}, ignored);
}
bool ccInstance(Value value, Value constructor, bool& result) {
    Value expected, descriptor, method, prototype;
    if (!get(config.toObject()->_getJSObject(), "functionHasInstance", expected)) return false;
    bool ordinary = false;
    const auto symbol = v8::Symbol::GetHasInstance(isolate());
    for (Value current = constructor; current->IsObject() && !current->IsProxy(); current = current.As<v8::Object>()->GetPrototype()) {
        if (!current.As<v8::Object>()->GetOwnPropertyDescriptor(context(), symbol).ToLocal(&descriptor)) return false;
        if (descriptor->IsUndefined()) continue;
        ordinary = descriptor->IsObject() && get(descriptor, "value", method) && method->StrictEquals(expected);
        break;
    }
    if (ordinary && constructor.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("prototype")).ToLocal(&descriptor) && descriptor->IsObject() && get(descriptor, "value", prototype) && prototype->IsObject()) {
        if (!value->IsObject()) {
            result = false;
            return true;
        }
        for (Value current = value; current->IsObject();) {
            if (current->IsProxy()) break;
            current = current.As<v8::Object>()->GetPrototype();
            if (current->StrictEquals(prototype)) {
                result = true;
                return true;
            }
            if (!current->IsObject()) {
                result = false;
                return true;
            }
        }
    }
    return value->InstanceOf(context(), constructor.As<v8::Object>()).To(&result);
}
bool offHook(Value owner) {
    Value hook, ignored;
    if (!get(owner, "_offCallback", hook)) return false;
    return hook->IsNullOrUndefined() || call(hook, owner, {}, ignored);
}
bool keys(Value owner, v8::Local<v8::Array>& result) {
    Value table;
    Object object;
    if (!get(owner, "_callbackTable", table)) return false;
    // for-in over null/undefined is empty, including borrowed clear/removeAll.
    if (table->IsNullOrUndefined()) {
        result = v8::Array::New(isolate());
        return true;
    }
    if (!table->ToObject(context()).ToLocal(&object)) return false;
    bool handled;
    if (!native_callback_storage_keys(table, result, handled)) return false;
    if (handled) return true;
    return object->GetPropertyNames(context(), v8::KeyCollectionMode::kIncludePrototypes,
                                    static_cast<v8::PropertyFilter>(v8::ONLY_ENUMERABLE | v8::SKIP_SYMBOLS), v8::IndexFilter::kIncludeIndices, v8::KeyConversionMode::kConvertToString)
        .ToLocal(&result);
}
bool run(Method method, Value receiver, const std::vector<Value>& arguments, Value& result) {
    const auto arg = [&](size_t index) -> Value { return index < arguments.size() ? arguments[index] : undefined(); };
    const auto event = arg(0), callback = arg(1), target = arg(2);
    result = undefined();
    Value ignored, list, infos, info, value, other;
    if (method == EMPTY) return true;
    if (method == INFO_SET) return set(receiver, "callback", truth(event) ? event : function(EMPTY)) && set(receiver, "target", callback) && set(receiver, "once", v8::Boolean::New(isolate(), truth(target)));
    if (method == INFO_RESET) return set(receiver, "target", undefined()) && set(receiver, "callback", function(EMPTY)) && set(receiver, "once", v8::False(isolate()));
    if (method == INFO_CHECK) {
        Value constructor, actual;
        bool cc;
        if (!config.isObject() || !config.toObject()->_getJSObject()->Get(context(), key("ccObject")).ToLocal(&constructor) || !constructor->IsObject() || !get(receiver, "target", value) || !ccInstance(value, constructor, cc)) return false;
        bool valid = true;
        if (cc) {
            if (!get(receiver, "target", actual)) return false;
            if (actual->IsNullOrUndefined())
                valid = false;
            else if (actual->IsObject() && !actual->IsFunction()) {
                int32_t flags, mask;
                if (!get(actual, "_objFlags", value) || !value->Int32Value(context()).To(&flags) || !get(config.toObject()->_getJSObject(), "validityMask", value) || !value->Int32Value(context()).To(&mask)) return false;
                valid = !(flags & mask);
            }
        }
        result = v8::Boolean::New(isolate(), valid);
        return true;
    }
    if (method == ONCE) return dynamic(receiver, "on", ON, {event, callback, target, v8::True(isolate())}, result);
    if (method == TARGET_OFF) return dynamic(receiver, "removeAll", REMOVE_ALL, {event}, ignored);
    if (method == OFF_HOOK) return set(receiver, "_offCallback", event);
    if (method >= CANCEL && method <= REMOVE_TARGET) {
        if (!get(receiver, "callbackInfos", infos)) return false;
        if (method == CANCEL) {
            uint32_t index;
            if (!event->Uint32Value(context()).To(&index) || !get(infos, event, info)) return false;
            if (truth(info)) {
                if (!resetInfo(info) || !get(receiver, "isInvoking", value) || !get(receiver, "callbackInfos", infos)) return false;
                if (truth(value) ? !set(infos, event, v8::Null(isolate())) : !fastRemove(infos, index)) return false;
                if (!poolFree(info, true)) return false;
            }
            return set(receiver, "containCanceled", v8::True(isolate()));
        }
        if (method == LIST_CLEAR) {
            if (!dynamic(receiver, "cancelAll", CANCEL_ALL, {}, ignored) || !get(receiver, "callbackInfos", infos) || !set(infos, "length", v8::Integer::New(isolate(), 0)) || !set(receiver, "isInvoking", v8::False(isolate()))) return false;
            return set(receiver, "containCanceled", v8::False(isolate()));
        }
        if (method == PURGE) {
            double count;
            if (!length(infos, count)) return false;
            for (int64_t i = static_cast<int64_t>(count) - 1; i >= 0; --i) {
                if (!get(receiver, "callbackInfos", infos) || !get(infos, v8::Number::New(isolate(), static_cast<double>(i)), info)) return false;
                if (!truth(info) && (!get(receiver, "callbackInfos", infos) || !fastRemove(infos, static_cast<uint32_t>(i)))) return false;
            }
            return set(receiver, "containCanceled", v8::False(isolate()));
        }
        for (uint32_t i = 0;; ++i) {
            double count;
            if (!get(receiver, "callbackInfos", infos) || !length(infos, count)) return false;
            if (!(i < count)) break;
            if (!get(receiver, "callbackInfos", infos) || !get(infos, v8::Integer::NewFromUnsigned(isolate(), i), info)) return false;
            if (!truth(info)) continue;
            if (method != CANCEL_ALL && (!get(info, method == REMOVE_CALLBACK ? "callback" : "target", value))) return false;
            if (method != CANCEL_ALL && !value->StrictEquals(event)) continue;
            if (!resetInfo(info) || !poolFree(info, true) || !get(receiver, "callbackInfos", infos)) return false;
            if (method == CANCEL_ALL) {
                if (!set(infos, v8::Integer::NewFromUnsigned(isolate(), i), v8::Null(isolate()))) return false;
            } else {
                if (!fastRemove(infos, i)) return false;
                --i;
            }
        }
        return method != CANCEL_ALL || set(receiver, "containCanceled", v8::True(isolate()));
    }
    if (method == ON) {
        if (!dynamic(receiver, "hasEventListener", HAS, {event, callback, target}, value)) return false;
        if (!truth(value)) {
            if (!get(receiver, "_callbackTable", other) || !get(other, event, list)) return false;
            if (!truth(list) && (!get(receiver, "_callbackTable", other) || !poolAlloc(false, list, uses_private_native_callback_storage(receiver)) || !set(other, event, list))) return false;
            if (!poolAlloc(true, info, uses_private_native_callback_storage(receiver)) || !dynamic(info, "set", INFO_SET, {callback, target, arg(3)}, ignored) || !get(list, "callbackInfos", infos) || !get(infos, "push", value) || !call(value, infos, {info}, ignored)) return false;
        }
        result = callback;
        return true;
    }
    if (method == HAS || method == OFF || method == EMIT) {
        if (!guardedList(receiver, event, list)) return false;
        if (method == OFF) {
            if (truth(list)) {
                if (!get(list, "callbackInfos", infos)) return false;
                if (!truth(callback)) {
                    if (!dynamic(receiver, "removeAll", REMOVE_ALL, {event}, ignored)) return false;
                } else
                    for (uint32_t i = 0;; ++i) {
                        double count;
                        if (!length(infos, count)) return false;
                        if (!(i < count)) break;
                        if (!get(infos, v8::Integer::NewFromUnsigned(isolate(), i), info)) return false;
                        if (!truth(info) || !get(info, "callback", value)) {
                            if (!truth(info)) continue;
                            return false;
                        }
                        if (value->StrictEquals(callback)) {
                            if (!get(info, "target", value)) return false;
                            if (value->StrictEquals(target)) {
                                if (!dynamic(list, "cancel", CANCEL, {v8::Integer::NewFromUnsigned(isolate(), i)}, ignored)) return false;
                                break;
                            }
                        }
                    }
            }
            return offHook(receiver);
        }
        if (!truth(list)) {
            if (method == HAS) result = v8::False(isolate());
            return true;
        }
        if (method == HAS) {
            if (!get(list, "callbackInfos", infos)) return false;
            if (!truth(callback)) {
                if (!get(list, "isInvoking", value)) return false;
                if (!truth(value)) {
                    double count;
                    if (!length(infos, count)) return false;
                    result = v8::Boolean::New(isolate(), count > 0);
                    return true;
                }
            }
            for (uint32_t i = 0;; ++i) {
                double count;
                if (!length(infos, count)) return false;
                if (!(i < count)) break;
                if (!get(infos, v8::Integer::NewFromUnsigned(isolate(), i), info)) return false;
                if (!truth(info)) continue;
                if (!truth(callback)) {
                    result = v8::True(isolate());
                    return true;
                }
                if (!dynamic(info, "check", INFO_CHECK, {}, value)) return false;
                if (!truth(value)) continue;
                if (!get(info, "callback", value)) return false;
                if (!value->StrictEquals(callback)) continue;
                if (!get(info, "target", value)) return false;
                if (value->StrictEquals(target)) {
                    result = v8::True(isolate());
                    return true;
                }
            }
            result = v8::False(isolate());
            return true;
        }
        Value invoking, savedLength;
        if (!get(list, "isInvoking", invoking) || !set(list, "isInvoking", v8::True(isolate())) || !get(list, "callbackInfos", infos) || !get(infos, "length", savedLength)) return false;
        for (uint32_t i = 0;; ++i) {
            double count;
            if (!savedLength->NumberValue(context()).To(&count)) return false;
            if (!(i < count)) break;
            if (!get(infos, v8::Integer::NewFromUnsigned(isolate(), i), info)) return false;
            if (!truth(info)) continue;
            Value captured, owner, once;
            if (!get(info, "callback", captured) || !get(info, "target", owner) || !get(info, "once", once)) return false;
            if (truth(once) && !dynamic(receiver, "off", OFF, {event, captured, owner}, ignored)) return false;
            if (!dynamic(info, "check", INFO_CHECK, {}, value)) return false;
            if (!truth(value)) {
                if (!dynamic(receiver, "off", OFF, {event, captured, owner}, ignored)) return false;
            } else {
                bool handled = false;
                if (callbackOverride && !callbackOverride(captured, owner, arg(1), handled)) return false;
                if (handled) continue;
                std::vector<Value> values{arg(1), arg(2), arg(3), arg(4), arg(5)};
                if (truth(owner)) {
                    Value method;
                    if (!get(captured, "call", method)) return false;
                    values.insert(values.begin(), owner);
                    if (!call(method, captured, std::move(values), ignored)) return false;
                } else if (!captured->StrictEquals(function(EMPTY)) && !call(captured, undefined(), std::move(values), ignored))
                    return false;
            }
        }
        // Deliberately no finally: exceptions leave the legacy invocation flags.
        if (!truth(invoking)) {
            if (!set(list, "isInvoking", v8::False(isolate())) || !get(list, "containCanceled", value)) return false;
            if (truth(value) && !dynamic(list, "purgeCanceled", PURGE, {}, ignored)) return false;
        }
        return true;
    }
    if (method == REMOVE_ALL || method == CLEAR) {
        if (method == REMOVE_ALL && (event->IsString() || event->IsNumber())) {
            if (!guardedList(receiver, event, list)) return false;
            if (!truth(list)) return true;
            if (!get(list, "isInvoking", value)) return false;
            if (truth(value)) return dynamic(list, "cancelAll", CANCEL_ALL, {}, ignored);
            return dynamic(list, "clear", LIST_CLEAR, {}, ignored) && poolFree(list, false) && get(receiver, "_callbackTable", other) && erase(other, event);
        }
        if (method == REMOVE_ALL && !truth(event)) return true;
        v8::Local<v8::Array> names;
        if (!keys(receiver, names)) return false;
        for (uint32_t i = 0; i < names->Length(); ++i) {
            Value name;
            if (!names->Get(context(), i).ToLocal(&name) || !get(receiver, "_callbackTable", other) || !get(other, name, list)) return false;
            if (method == CLEAR) {
                if (truth(list) && (!dynamic(list, "clear", LIST_CLEAR, {}, ignored) || !poolFree(list, false) || !get(receiver, "_callbackTable", other) || !erase(other, name))) return false;
            } else {
                if (!get(list, "isInvoking", value)) return false;
                if (!truth(value)) {
                    if (!dynamic(list, "removeByTarget", REMOVE_TARGET, {event}, ignored)) return false;
                } else {
                    if (!get(list, "callbackInfos", infos)) return false;
                    for (uint32_t j = 0;; ++j) {
                        double count;
                        if (!length(infos, count)) return false;
                        if (!(j < count)) break;
                        if (!get(infos, v8::Integer::NewFromUnsigned(isolate(), j), info)) return false;
                        if (truth(info)) {
                            if (!get(info, "target", value)) return false;
                            if (value->StrictEquals(event) && !dynamic(list, "cancel", CANCEL, {v8::Integer::NewFromUnsigned(isolate(), j)}, ignored)) return false;
                        }
                    }
                }
            }
        }
        return true;
    }
    return false;
}
void methodCallback(const v8::FunctionCallbackInfo<v8::Value>& args) {
    std::vector<Value> values;
    const auto supplied = args[2].As<v8::Array>();
    for (uint32_t i = 0; i < supplied->Length(); ++i) {
        Value value;
        if (!supplied->Get(context(), i).ToLocal(&value)) return;
        values.push_back(value);
    }
    Value result;
    if (run(static_cast<Method>(args.Data().As<v8::Integer>()->Value()), args[1], values, result)) args.GetReturnValue().Set(result);
}
bool setup() {
    if (infoPrototype.isObject()) return true;
    methodKey.Reset(isolate(), v8::Private::New(isolate(), key("native.eventified.method")));
    const auto info = v8::Object::New(isolate()), list = v8::Object::New(isolate());
    se::Value value;
    se::internal::jsToSeValue(isolate(), info, &value);
    infoPrototype.setObject(value.toObject(), true);
    se::internal::jsToSeValue(isolate(), list, &value);
    listPrototype.setObject(value.toObject(), true);
    const struct {
        const char* name;
        int length;
    } descriptions[]{
        {"on", 4}, {"once", 3}, {"off", 3}, {"hasEventListener", 3}, {"emit", 6}, {"removeAll", 1}, {"targetOff", 1}, {"clear", 0}, {"_registerOffCallback", 1}, {"set", 3}, {"reset", 0}, {"check", 0}, {"cancel", 1}, {"cancelAll", 0}, {"purgeCanceled", 0}, {"clear", 0}, {"removeByCallback", 1}, {"removeByTarget", 1}, {"empty", 0}};
    for (int i = 0; i < COUNT; ++i) {
        v8::Local<v8::Function> method;
        const auto unused = [](const v8::FunctionCallbackInfo<v8::Value>&) {};
        if (!v8::Function::New(context(), unused, v8::Local<v8::Value>(), descriptions[i].length, v8::ConstructorBehavior::kThrow).ToLocal(&method)) return false;
        method->SetName(key(descriptions[i].name));
        const auto handler = v8::Object::New(isolate());
        v8::Local<v8::Function> apply;
        v8::Local<v8::Proxy> proxy;
        if (!v8::Function::New(context(), methodCallback, v8::Integer::New(isolate(), i), 3, v8::ConstructorBehavior::kThrow).ToLocal(&apply) || !handler->CreateDataProperty(context(), key("apply"), apply).FromMaybe(false) || !v8::Proxy::New(context(), method, handler).ToLocal(&proxy)) return false;
        se::internal::jsToSeValue(isolate(), proxy, &value);
        functions[i].setObject(value.toObject(), true);
        if (i >= INFO_SET && i < EMPTY && !(i <= INFO_CHECK ? info : list)->DefineOwnProperty(context(), key(descriptions[i].name), proxy, v8::DontEnum).FromMaybe(false)) return false;
    }
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        cleaning = true;
        callbackOverride = nullptr;
        freeInfos.clear();
        freeLists.clear();
        for (auto& method : functions) method.setUndefined();
        infoPrototype.setUndefined();
        listPrototype.setUndefined();
        config.setUndefined();
        basePrototype.setUndefined();
        eventConstructor.setUndefined();
        constructBuiltin.setUndefined();
        setBuiltin.setUndefined();
        getBuiltin.setUndefined();
        iteratorBuiltin.setUndefined();
        invokerPrototype.setUndefined();
        createBuiltin.setUndefined();
        methodKey.Reset();
        cleaning = false;
    });
    return true;
}
void constructEmpty(const v8::FunctionCallbackInfo<v8::Value>& args) {
    if (!args.IsConstructCall()) fail("Class constructor Empty cannot be invoked without new");
}
void rejectConstructCall(const v8::FunctionCallbackInfo<v8::Value>&) { fail("Class constructor Eventified cannot be invoked without new"); }
bool strictSet(Value owner, Value name, Value value) {
    Object object;
    if (!owner->ToObject(context()).ToLocal(&object)) return false;
    Value args[]{object, name, value, owner}, written;
    return setBuiltin.toObject()->_getJSObject().As<v8::Function>()->Call(context(), undefined(), 4, args).ToLocal(&written) && (written->IsTrue() || fail("Cannot assign Eventified field"));
}
bool newCallbackTable(Value& result, bool& native) {
    Value object, method;
    if (!get(context()->Global(), "Object", object) || !get(object, "create", method)) return false;
    native = createBuiltin.isObject() && method->StrictEquals(createBuiltin.toObject()->_getJSObject());
    if (native) {
        const auto map = v8::Object::New(isolate());
        if (!map->SetPrototype(context(), v8::Null(isolate())).FromMaybe(false)) return false;
        result = map;
    } else if (!call(method, object, {v8::Null(isolate())}, result))
        return false;
    for (const char* field : {".", "/"})
        if (!strictSet(result, key(field), v8::Integer::New(isolate(), 1))) return false;
    for (const char* field : {".", "/"}) {
        Object target;
        if (!result->ToObject(context()).ToLocal(&target)) return false;
        const auto removed = target->Delete(context(), key(field));
        if (removed.IsNothing()) return false;
        if (!removed.FromJust()) return fail("Cannot delete Eventified map field");
    }
    return true;
}
bool passiveOffCallback(Object object, bool& passive) {
    passive = false;
    for (Value current = object; current->IsObject(); current = current.As<v8::Object>()->GetPrototype()) {
        if (current->IsProxy()) return true;
        Value descriptor, data, writable;
        if (!current.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("_offCallback")).ToLocal(&descriptor)) return false;
        if (!descriptor->IsObject()) continue;
        if (!descriptor.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("value")).ToLocal(&data)) return false;
        if (data->IsObject()) {
            if (!get(descriptor, "writable", writable)) return false;
            passive = writable->IsTrue();
        }
        return true;
    }
    passive = true;
    return true;
}
bool initializeCallbackTable(Object object, bool invoker = false) {
    Value table;
    bool native, passive, offPassive = true;
    if (!newCallbackTable(table, native) || !native_callback_table_assignment_is_passive(object, passive)) return false;
    if (invoker && !passiveOffCallback(object, offPassive)) return false;
    const bool owned = native && passive && offPassive;
    if (owned && !create_private_native_callback_storage(table.As<v8::Object>(), NativeCallbackStorageKind::TABLE)) return false;
    // The emitted class initializes both fields, including its optional hook.
    // A user hook setter must observe the original ordinary callback table.
    return strictSet(object, key("_callbackTable"), table) && (!invoker || strictSet(object, key("_offCallback"), undefined())) && (!owned || install_private_native_callback_storage(object));
}
void constructCallbackInvoker(const v8::FunctionCallbackInfo<v8::Value>& args) {
    if (!args.IsConstructCall()) {
        fail("Class constructor CallbacksInvoker cannot be invoked without new");
        return;
    }
    if (initializeCallbackTable(args.This(), true)) args.GetReturnValue().Set(args.This());
}
void constructEventTarget(const v8::FunctionCallbackInfo<v8::Value>& args) {
    // Eventified is a derived class. The actual super constructor decides
    // when newTarget.prototype is read and may return a replacement object.
    Value supplied = args[1], method, returned;
    const auto parent = args[0].As<v8::Object>()->GetPrototype();
    // Preserve the emitted constructor's super(...args), including a host's
    // replacement of the rest array's iterator and its original exceptions.
    bool plainIterator = false;
    for (Value current = supplied; current->IsObject() && !current->IsProxy(); current = current.As<v8::Object>()->GetPrototype()) {
        Value descriptor, field;
        if (!current.As<v8::Object>()->GetOwnPropertyDescriptor(context(), v8::Symbol::GetIterator(isolate())).ToLocal(&descriptor)) return;
        if (!descriptor->IsObject()) continue;
        if (!descriptor.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("value")).ToLocal(&field)) return;
        if (field->IsObject()) {
            if (!get(descriptor, "value", field)) return;
            plainIterator = field->StrictEquals(iteratorBuiltin.toObject()->_getJSObject());
        }
        break;
    }
    if (!get(supplied, v8::Symbol::GetIterator(isolate()), method)) return;
    if (!plainIterator || !method->StrictEquals(iteratorBuiltin.toObject()->_getJSObject())) {
        Value iterator, next;
        if (!call(method, supplied, {}, iterator)) return;
        if (!iterator->IsObject()) {
            fail("EventTarget argument iterator must be an object");
            return;
        }
        if (!get(iterator, "next", next)) return;
        const auto values = v8::Array::New(isolate());
        for (uint32_t i = 0;; ++i) {
            Value step, done, value;
            if (!call(next, iterator, {}, step)) return;
            if (!step->IsObject()) {
                fail("EventTarget iterator result must be an object");
                return;
            }
            if (!get(step, "done", done)) return;
            if (truth(done)) break;
            if (!get(step, "value", value) || !values->CreateDataProperty(context(), i, value).FromMaybe(false)) return;
        }
        supplied = values;
    }
    Value parameters[]{parent, supplied, args[2]};
    if (!constructBuiltin.toObject()->_getJSObject().As<v8::Function>()->Call(context(), undefined(), 3, parameters).ToLocal(&returned)) return;
    if (!args.Data().IsEmpty() && args.Data()->IsTrue()) {
        if (initializeCallbackTable(returned.As<v8::Object>())) args.GetReturnValue().Set(returned);
        return;
    }
    const auto object = returned.As<v8::Object>(), table = v8::Object::New(isolate());
    if (!table->SetPrototype(context(), v8::Null(isolate())).FromMaybe(false)) return;
    const auto created = object->CreateDataProperty(context(), key("_callbackTable"), table);
    if (created.IsNothing()) return;
    if (!created.FromJust()) {
        fail("Cannot define EventTarget callback table");
        return;
    }
    if (install_private_native_callback_storage(object)) args.GetReturnValue().Set(object);
}
bool freshEventifiedMethod(Method kind, Value& result) {
    v8::Local<v8::Function> target, apply;
    v8::Local<v8::Proxy> proxy;
    if (!v8::Function::New(
             context(), [](const v8::FunctionCallbackInfo<v8::Value>&) {}, {}, kind == ONCE ? 3 : 1, v8::ConstructorBehavior::kThrow)
             .ToLocal(&target)) return false;
    target->SetName(key(kind == ONCE ? "once" : "targetOff"));
    if (!target->SetPrivate(context(), methodKey.Get(isolate()), v8::Integer::New(isolate(), kind)).FromMaybe(false)) return false;
    const auto handler = v8::Object::New(isolate());
    if (!v8::Function::New(context(), methodCallback, v8::Integer::New(isolate(), kind), 3, v8::ConstructorBehavior::kThrow).ToLocal(&apply) || !handler->CreateDataProperty(context(), key("apply"), apply).FromMaybe(false) || !v8::Proxy::New(context(), target, handler).ToLocal(&proxy)) return false;
    result = proxy;
    return true;
}
bool taggedMethod(Value method, int& kind) {
    kind = -1;
    if (methodKey.IsEmpty() || !method->IsProxy()) return true;
    const auto target = method.As<v8::Proxy>()->GetTarget();
    if (!target->IsFunction() || target->IsProxy()) return true;
    Value value;
    if (!target.As<v8::Object>()->GetPrivate(context(), methodKey.Get(isolate())).ToLocal(&value)) return false;
    if (value->IsInt32() && (value.As<v8::Int32>()->Value() == ONCE || value.As<v8::Int32>()->Value() == TARGET_OFF)) kind = value.As<v8::Int32>()->Value();
    return true;
}
bool objectCall(const char* name, const std::vector<Value>& args, Value& result) {
    Value object, method;
    return get(context()->Global(), "Object", object) && get(object, name, method) && call(method, object, args, result);
}
void eventify(const v8::FunctionCallbackInfo<v8::Value>& args) {
    const auto base = args.Length() ? args[0] : undefined();
    if (!invokerPrototype.isObject()) {
        fail("Eventify metadata is unavailable");
        return;
    }
    Value parent = v8::Null(isolate());
    if (!base->IsNull()) {
        if (!base->IsObject() || !base.As<v8::Object>()->IsConstructor()) {
            fail("Class extends value is not a constructor or null");
            return;
        }
        if (!get(base, "prototype", parent)) return;
        if (!parent->IsNull() && !parent->IsObject()) {
            fail("Class extends value has an invalid prototype");
            return;
        }
    }
    v8::Local<v8::Function> target, trap;
    if (!v8::Function::New(context(), rejectConstructCall, {}, 0).ToLocal(&target) || !v8::Function::New(context(), constructEventTarget, v8::True(isolate()), 3, v8::ConstructorBehavior::kThrow).ToLocal(&trap)) return;
    target->SetName(key("Eventified"));
    Value prototype;
    if (!get(target, "prototype", prototype)) return;
    const auto attributes = static_cast<v8::PropertyAttribute>(v8::ReadOnly | v8::DontEnum | v8::DontDelete);
    if (!target->DefineOwnProperty(context(), key("prototype"), prototype, attributes).FromMaybe(false) || (!base->IsNull() && !target->SetPrototype(context(), base).FromMaybe(false)) || !prototype.As<v8::Object>()->SetPrototype(context(), parent).FromMaybe(false)) return;
    const auto handler = v8::Object::New(isolate());
    v8::Local<v8::Proxy> constructor;
    if (!handler->CreateDataProperty(context(), key("construct"), trap).FromMaybe(false) || !v8::Proxy::New(context(), target, handler).ToLocal(&constructor) || !prototype.As<v8::Object>()->DefineOwnProperty(context(), key("constructor"), constructor, v8::DontEnum).FromMaybe(false)) return;
    for (const auto kind : {ONCE, TARGET_OFF}) {
        Value method;
        if (!freshEventifiedMethod(kind, method) || !prototype.As<v8::Object>()->DefineOwnProperty(context(), key(kind == ONCE ? "once" : "targetOff"), method, v8::DontEnum).FromMaybe(false)) return;
    }
    const auto invoker = invokerPrototype.toObject()->_getJSObject();
    Value names, concat, symbols, keys;
    if (!objectCall("getOwnPropertyNames", {invoker}, names) || !get(names, "concat", concat) || !objectCall("getOwnPropertySymbols", {invoker}, symbols) || !call(concat, names, {symbols}, keys)) return;
    for (double index = 0;; ++index) {
        Value length, name, descriptor, ignored;
        int order;
        bool unordered;
        if (!get(keys, "length", length) || !compare_native_pointer_values(v8::Number::New(isolate(), index), length, order, unordered)) return;
        if (unordered || order >= 0) break;
        v8::Local<v8::Name> property;
        if (!get(keys, v8::Number::New(isolate(), index), name) || !native_pointer_property_key(name, property)) return;
        const auto inherited = prototype.As<v8::Object>()->Has(context(), property);
        if (inherited.IsNothing()) return;
        if (inherited.FromJust()) continue;
        if (!objectCall("getOwnPropertyDescriptor", {invoker, name}, descriptor)) return;
        if (truth(descriptor) && !objectCall("defineProperty", {prototype, name, descriptor}, ignored)) return;
    }
    args.GetReturnValue().Set(constructor);
}
} // namespace
bool register_native_event_target(se::Object* publicNamespace) {
    if (!setup()) return false;
    const auto scope = publicNamespace->_getJSObject();
    Value ccObject, functionClass, functionPrototype, hasInstance, reflect, construct, set, read, arrayClass, arrayPrototype, iterator;
    if (!get(scope, "CCObject", ccObject) || !get(context()->Global(), "Function", functionClass) || !get(functionClass, "prototype", functionPrototype) || !get(functionPrototype, v8::Symbol::GetHasInstance(isolate()), hasInstance) || !get(context()->Global(), "Reflect", reflect) || !get(reflect, "construct", construct) || !get(reflect, "set", set) || !get(reflect, "get", read)) return false;
    const auto defaults = v8::Object::New(isolate());
    const auto mask = static_cast<int32_t>(cc::CCObject::Flags::DESTROYED) | static_cast<int32_t>(cc::CCObject::Flags::TO_DESTROY);
    if (!defaults->CreateDataProperty(context(), key("ccObject"), ccObject).FromMaybe(false) || !defaults->CreateDataProperty(context(), key("functionHasInstance"), hasInstance).FromMaybe(false) || !defaults->CreateDataProperty(context(), key("validityMask"), v8::Integer::New(isolate(), mask)).FromMaybe(false)) return false;
    se::Value value;
    se::internal::jsToSeValue(isolate(), defaults, &value);
    config.setObject(value.toObject(), true);
    se::internal::jsToSeValue(isolate(), construct, &value);
    constructBuiltin.setObject(value.toObject(), true);
    se::internal::jsToSeValue(isolate(), set, &value);
    setBuiltin.setObject(value.toObject(), true);
    se::internal::jsToSeValue(isolate(), read, &value);
    getBuiltin.setObject(value.toObject(), true);
    if (!get(context()->Global(), "Array", arrayClass) || !get(arrayClass, "prototype", arrayPrototype) || !get(arrayPrototype, v8::Symbol::GetIterator(isolate()), iterator)) return false;
    se::internal::jsToSeValue(isolate(), iterator, &value);
    iteratorBuiltin.setObject(value.toObject(), true);
    v8::Local<v8::Function> empty, target, trap;
    if (!v8::Function::New(context(), constructEmpty, v8::Local<v8::Value>(), 0).ToLocal(&empty) || !v8::Function::New(context(), rejectConstructCall, v8::Local<v8::Value>(), 0).ToLocal(&target) || !v8::Function::New(context(), constructEventTarget, v8::Local<v8::Value>(), 3, v8::ConstructorBehavior::kThrow).ToLocal(&trap)) return false;
    empty->SetName(key("Empty"));
    target->SetName(key("Eventified"));
    Value emptyPrototype, prototype;
    if (!get(empty, "prototype", emptyPrototype) || !get(target, "prototype", prototype)) return false;
    const auto classAttributes = static_cast<v8::PropertyAttribute>(v8::ReadOnly | v8::DontEnum | v8::DontDelete);
    if (!empty->DefineOwnProperty(context(), key("prototype"), emptyPrototype, classAttributes).FromMaybe(false) || !target->DefineOwnProperty(context(), key("prototype"), prototype, classAttributes).FromMaybe(false) || !target->SetPrototype(context(), empty).FromMaybe(false) || !prototype.As<v8::Object>()->SetPrototype(context(), emptyPrototype).FromMaybe(false)) return false;
    const auto handler = v8::Object::New(isolate());
    v8::Local<v8::Proxy> constructor;
    if (!handler->CreateDataProperty(context(), key("construct"), trap).FromMaybe(false) || !v8::Proxy::New(context(), target, handler).ToLocal(&constructor) || !prototype.As<v8::Object>()->DefineOwnProperty(context(), key("constructor"), constructor, v8::DontEnum).FromMaybe(false)) return false;
    const std::pair<const char*, Method> methods[]{{"once", ONCE}, {"targetOff", TARGET_OFF}, {"on", ON}, {"hasEventListener", HAS}, {"removeAll", REMOVE_ALL}, {"off", OFF}, {"emit", EMIT}, {"clear", CLEAR}, {"_registerOffCallback", OFF_HOOK}};
    for (const auto& entry : methods)
        if (!prototype.As<v8::Object>()->DefineOwnProperty(context(), key(entry.first), function(entry.second), v8::DontEnum).FromMaybe(false)) return false;
    se::internal::jsToSeValue(isolate(), prototype, &value);
    basePrototype.setObject(value.toObject(), true);
    se::internal::jsToSeValue(isolate(), constructor, &value);
    eventConstructor.setObject(value.toObject(), true);
    v8::Local<v8::Function> factory;
    if (!v8::Function::New(context(), eventify, {}, 1).ToLocal(&factory)) return false;
    factory->SetName(key("Eventify"));
    Value object, create;
    if (!get(context()->Global(), "Object", object) || !get(object, "create", create)) return false;
    se::internal::jsToSeValue(isolate(), create, &value);
    createBuiltin.setObject(value.toObject(), true);
    return scope->CreateDataProperty(context(), key("EventTarget"), constructor).FromMaybe(false) && scope->CreateDataProperty(context(), key("Eventify"), factory).FromMaybe(false);
}
bool configure_native_eventify(Object metadata) {
    Value prototype, descriptors;
    if (!get(metadata, "prototype", prototype) || !prototype->IsObject() || !get(metadata, "descriptors", descriptors) || !descriptors->IsObject()) return false;
    if (!install_native_eventified_methods(prototype.As<v8::Object>(), descriptors.As<v8::Object>())) return false;
    se::Value value;
    se::internal::jsToSeValue(isolate(), prototype, &value);
    invokerPrototype.setObject(value.toObject(), true);
    return true;
}
bool native_callback_target_state(Value target, bool& instance, bool& valid, bool checkValidity) {
    Value constructor, value;
    valid = true;
    if (!config.isObject() || !get(config.toObject()->_getJSObject(), "ccObject", constructor) || !constructor->IsObject() || !ccInstance(target, constructor, instance)) return false;
    if (!instance || !checkValidity) return true;
    if (target->IsNullOrUndefined()) {
        valid = false;
        return true;
    }
    if (target->IsObject() && !target->IsFunction()) {
        int32_t flags, mask;
        if (!get(target, "_objFlags", value) || !value->Int32Value(context()).To(&flags) || !get(config.toObject()->_getJSObject(), "validityMask", value) || !value->Int32Value(context()).To(&mask)) return false;
        valid = !(flags & mask);
    }
    return true;
}
bool create_native_callback_invoker(Object metadata, Value& result) {
    Value legacy, prototype, descriptors, expected, current, original, selected, writable, enumerable, configurable;
    if (!get(metadata, "constructor", legacy) || !legacy->IsFunction() || !get(metadata, "prototype", prototype) || !prototype->IsObject() || !get(metadata, "descriptors", descriptors) || !descriptors->IsObject() || !configure_native_eventify(metadata)) return false;
    v8::Local<v8::Function> constructor;
    if (!v8::Function::New(context(), constructCallbackInvoker, {}, 0).ToLocal(&constructor)) return false;
    constructor->SetName(key("CallbacksInvoker"));
    const auto attributes = static_cast<v8::PropertyAttribute>(v8::ReadOnly | v8::DontEnum | v8::DontDelete);
    if (!constructor->DefineOwnProperty(context(), key("prototype"), prototype, attributes).FromMaybe(false) || !constructor->SetPrototype(context(), legacy.As<v8::Object>()->GetPrototype()).FromMaybe(false)) return false;
    // Keep the internal module's original prototype and any user replacement
    // of its constructor descriptor; only the unchanged class entry is adapted.
    if (!get(descriptors, "constructor", expected) || !prototype.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("constructor")).ToLocal(&current)) return false;
    if (expected->IsObject() && current->IsObject()) {
        if (!expected.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("value")).ToLocal(&original) || !current.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("value")).ToLocal(&selected)) return false;
        if (original->IsObject() && selected->IsObject()) {
            if (!get(expected, "value", original) || !get(current, "value", selected) || !get(current, "writable", writable) || !get(current, "enumerable", enumerable) || !get(current, "configurable", configurable)) return false;
            if (original->StrictEquals(legacy) && selected->StrictEquals(legacy) && configurable->IsTrue()) {
                v8::PropertyDescriptor descriptor(constructor, truth(writable));
                descriptor.set_enumerable(truth(enumerable));
                descriptor.set_configurable(true);
                if (!prototype.As<v8::Object>()->DefineProperty(context(), key("constructor"), descriptor).FromMaybe(false)) return false;
            }
        }
    }
    result = constructor;
    return true;
}
bool configure_native_callback_target(se::Object* defaults, Object prototype) {
    config.setObject(defaults, true);
    se::Value value;
    se::internal::jsToSeValue(isolate(), prototype, &value);
    basePrototype.setObject(value.toObject(), true);
    return setup();
}
bool install_native_callback_target(Object owner) {
    if (!config.isObject() || !setup()) return false;
    const char* names[]{"on", "once", "off", "hasEventListener", "emit", "removeAll", "targetOff", "clear", "_registerOffCallback"};
    for (int i = 0; i < INFO_SET; ++i) {
        Value expected, descriptor, actual;
        if (!get(basePrototype.toObject()->_getJSObject(), names[i], expected)) return false;
        // Do not evaluate a user's getter, or overwrite a subclass method.
        for (Value current = owner; current->IsObject() && !current->IsProxy(); current = current.As<v8::Object>()->GetPrototype()) {
            if (!current.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key(names[i])).ToLocal(&descriptor)) return false;
            if (descriptor->IsUndefined()) continue;
            if (get(descriptor, "value", actual) && (actual->StrictEquals(expected) || actual->StrictEquals(function(static_cast<Method>(i))))) {
                if (!owner->DefineOwnProperty(context(), key(names[i]), function(static_cast<Method>(i)), v8::DontEnum).FromMaybe(false)) return false;
            }
            break;
        }
    }
    Value table;
    if (!get(owner, "_callbackTable", table)) return false;
    if (has_private_native_callback_storage(table)) return true;
    if (table->IsObject()) {
        v8::Local<v8::Array> names;
        if (!table.As<v8::Object>()->GetOwnPropertyNames(context(), v8::ALL_PROPERTIES).ToLocal(&names)) return false;
        for (uint32_t i = 0; i < names->Length(); ++i) {
            Value name, list, infos;
            if (!names->Get(context(), i).ToLocal(&name) || !get(table, name, list)) return false;
            if (!truth(list)) continue;
            if (!list->IsObject() || !list.As<v8::Object>()->SetPrototype(context(), listPrototype.toObject()->_getJSObject()).FromMaybe(false) || !get(list, "callbackInfos", infos) || !infos->IsArray()) return false;
            for (uint32_t j = 0; j < infos.As<v8::Array>()->Length(); ++j) {
                Value info;
                if (!infos.As<v8::Array>()->Get(context(), j).ToLocal(&info)) return false;
                if (truth(info) && (!info->IsObject() || !info.As<v8::Object>()->SetPrototype(context(), infoPrototype.toObject()->_getJSObject()).FromMaybe(false))) return false;
            }
        }
    }
    return true;
}
bool install_native_eventified_methods(Object prototype, Object descriptors) {
    if (prototype->IsProxy() || !setup()) return false;
    const char* names[]{"on", "once", "off", "hasEventListener", "emit", "removeAll", "targetOff", "clear", "_registerOffCallback"};
    for (int i = 0; i < INFO_SET; ++i) {
        Value expected, current, original, selected, configurable, enumerable, writable;
        if (!get(descriptors, names[i], expected)) return false;
        if (expected->IsUndefined()) continue;
        if (!expected->IsObject() || !expected.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("value")).ToLocal(&original) || !original->IsObject() || !get(expected, "value", original) || !original->IsFunction() || !prototype->GetOwnPropertyDescriptor(context(), key(names[i])).ToLocal(&current)) return false;
        int kind;
        if (!taggedMethod(original, kind)) return false;
        if (kind == i) continue;
        if (!current->IsObject()) continue;
        const auto descriptor = current.As<v8::Object>();
        Value field;
        if (!descriptor->GetOwnPropertyDescriptor(context(), key("value")).ToLocal(&field)) return false;
        if (!field->IsObject()) continue;
        if (!get(descriptor, "value", selected) || !selected->StrictEquals(original) || !get(descriptor, "configurable", configurable) || !configurable->IsTrue()) continue;
        if (!get(descriptor, "enumerable", enumerable) || !get(descriptor, "writable", writable)) return false;
        const auto flags = static_cast<v8::PropertyAttribute>((enumerable->IsTrue() ? 0 : v8::DontEnum) | (writable->IsTrue() ? 0 : v8::ReadOnly));
        if (!prototype->DefineOwnProperty(context(), key(names[i]), function(static_cast<Method>(i)), flags).FromMaybe(false)) return false;
    }
    return true;
}
bool invoke_native_callback_method(Value owner, Value method, const std::vector<Value>& arguments, Value& result, bool& handled) {
    handled = false;
    if (cleaning) return true;
    for (int i = 0; i < COUNT; ++i) {
        if (functions[i].isObject() && method->StrictEquals(function(static_cast<Method>(i)))) {
            handled = true;
            return run(static_cast<Method>(i), owner, arguments, result);
        }
    }
    int kind;
    if (!taggedMethod(method, kind)) return false;
    if (kind >= 0) {
        handled = true;
        return run(static_cast<Method>(kind), owner, arguments, result);
    }
    return true;
}
bool invoke_native_callback_target(Object owner, Value method, int count, Value* arguments, bool& handled, NativeCallbackOverride overrideCallback) {
    handled = false;
    if (cleaning || !functions[EMIT].isObject() || !method->StrictEquals(function(EMIT))) return true;
    struct Scope {
        NativeCallbackOverride previous;
        explicit Scope(NativeCallbackOverride current) : previous(callbackOverride) { callbackOverride = current; }
        ~Scope() { callbackOverride = previous; }
    } scope(overrideCallback);
    handled = true;
    Value ignored;
    return run(EMIT, owner, std::vector<Value>(arguments, arguments + count), ignored);
}
Value native_callback_purge_method() { return function(PURGE); }
Value native_callback_emit_method() { return function(EMIT); }
bool is_native_callback_emit_method(se::Object *method) {
    return functions[EMIT].isObject() && method->strictEquals(functions[EMIT].toObject());
}
bool purge_private_native_callback_list(Object list) {
    Value ignored;
    return run(PURGE, list, {}, ignored);
}
bool empty_private_native_callback_target(Object owner, Value type, bool& handled, bool& empty) {
    handled = uses_private_native_callback_storage(owner);
    empty = false;
    if (!handled) return true;
    Value list, infos, count, invoking, canceled, ignored;
    if (!guardedList(owner, type, list)) return false;
    if (!truth(list)) {
        empty = true;
        return true;
    }
    if (!has_private_native_callback_storage(list)) {
        handled = false;
        return true;
    }
    if (!get(list, "callbackInfos", infos) || !has_private_native_callback_storage(infos)) {
        handled = false;
        return true;
    }
    if (!get(infos, "length", count)) return false;
    if (!count->IsNumber() || count.As<v8::Number>()->Value() != 0) return true;
    if (!get(list, "isInvoking", invoking)) return false;
    if (truth(invoking)) {
        empty = true;
        return true;
    }
    if (!get(list, "containCanceled", canceled)) return false;
    if (truth(canceled) && !dynamic(list, "purgeCanceled", PURGE, {}, ignored)) return false;
    empty = true;
    return true;
}
#else
bool register_native_event_target(se::Object*) { return true; }
#endif
