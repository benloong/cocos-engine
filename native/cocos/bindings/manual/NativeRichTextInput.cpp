/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeRichTextInput.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <map>
    #include "2d/components/RichText.h"
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativeEventScope.h"
    #include "bindings/manual/NativeNodeRuntime.h"
    #include "bindings/manual/NativeLegacyBinding.h"
    #include "bindings/manual/jsb_conversions.h"
    #include "bindings/manual/jsb_node_events.h"
    #include "core/input/PointerEvent.h"
namespace {
using Value = v8::Local<v8::Value>;
using Arguments = std::vector<Value>;
bool (*resolveReceiver)(cc::Component *, se::Value &, bool){nullptr};
v8::Isolate *isolate() { return v8::Isolate::GetCurrent(); }
v8::Local<v8::Context> context() { return isolate()->GetCurrentContext(); }
v8::Local<v8::String> key(const char *name) { return v8::String::NewFromUtf8(isolate(), name).ToLocalChecked(); }
v8::Local<v8::String> text(const std::string &value) { return v8::String::NewFromUtf8(isolate(), value.data(), v8::NewStringType::kNormal, static_cast<int>(value.size())).ToLocalChecked(); }
bool get(Value owner, v8::Local<v8::Name> property, Value &result) {
    bool handled;
    Value current = owner;
    while (current->IsObject() && !current->IsProxy()) {
        Value descriptor;
        if (!current.As<v8::Object>()->GetOwnPropertyDescriptor(context(), property).ToLocal(&descriptor)) return false;
        if (descriptor->IsObject()) {
            if (descriptor.As<v8::Object>()->HasOwnProperty(context(), key("get")).FromMaybe(false)) {
                Value getter;
                if (!descriptor.As<v8::Object>()->Get(context(), key("get")).ToLocal(&getter) || !cc::bindings::invokeLegacyRuntimeMethod(owner, getter, {}, result, handled)) return false;
                if (handled) return true;
            }
            break;
        }
        current = current.As<v8::Object>()->GetPrototype();
    }
    v8::Local<v8::Object> object;
    return owner->ToObject(context()).ToLocal(&object) && object->Get(context(), property).ToLocal(&result);
}
bool get(Value owner, const char *name, Value &result) { return get(owner, key(name), result); }
bool call(Value method, Value receiver, const Arguments &arguments, Value &result) {
    bool handled;
    if (!cc::bindings::invokeLegacyRuntimeMethod(receiver, method, arguments, result, handled)) return false;
    if (handled) return true;
    if (!method->IsFunction()) {
        isolate()->ThrowException(v8::Exception::TypeError(key("RichText handler call is not callable")));
        return false;
    }
    return method.As<v8::Function>()->Call(context(), receiver, static_cast<int>(arguments.size()), const_cast<Value *>(arguments.data())).ToLocal(&result);
}
cc::NodeEvent *nodeEvent(const cc::RuntimeEventTarget::Event &event) {
    if (event.nodeEvent) return event.nodeEvent;
    const auto *value = std::get_if<cc::NodeEvent *>(&event.arguments[0]);
    return value ? *value : nullptr;
}
bool eventValue(const cc::RuntimeEventTarget::Event &event, Value &result) {
    if (event.rawScriptArguments) {
        result = (*static_cast<const std::array<Value, 5> *>(event.rawScriptArguments))[0];
        return true;
    }
    se::Value value;
    if (auto *node = nodeEvent(event)) {
        if (!ensure_bound_node_event_view(*node, value)) return false;
    } else if (event.scriptArguments) {
        const auto &arguments = *static_cast<const se::ValueArray *>(event.scriptArguments);
        if (!arguments.empty()) value = arguments[0];
    }
    se::internal::seToJsValue(isolate(), value, &result);
    return true;
}
template <class Action>
bool guarded(Action action) {
    se::AutoHandleScope scope;
    v8::TryCatch catcher(isolate());
    const bool ok = action();
    if (!ok && catcher.HasCaught()) {
        const auto error = catcher.Exception();
        catcher.Reset();
        se::HandleObject envelope(se::Object::createPlainObject());
        envelope->_getJSObject()->CreateDataProperty(context(), key("error"), error).Check();
        capture_native_event_error(envelope.get());
    }
    return ok;
}
struct Receivers {
    std::map<cc::Component *, se::Value> values;
    void retain(cc::Component *component, const se::Value &value) {
        se::Value rooted;
        rooted.setObject(value.toObject(), true);
        values.emplace(component, std::move(rooted));
    }
};
bool needsReceiver(Value prototype, v8::Local<v8::Name> name, bool hierarchy = false) {
    while (prototype->IsObject()) {
        if (prototype->IsProxy()) return true;
        Value descriptor, getter;
        if (!prototype.As<v8::Object>()->GetOwnPropertyDescriptor(context(), name).ToLocal(&descriptor)) return true;
        if (descriptor->IsObject()) {
            return !hierarchy || !descriptor.As<v8::Object>()->HasOwnProperty(context(), key("get")).FromMaybe(false) ||
                   !descriptor.As<v8::Object>()->Get(context(), key("get")).ToLocal(&getter) || !is_native_component_hierarchy_getter(getter);
        }
        prototype = prototype.As<v8::Object>()->GetPrototype();
    }
    return false;
}
bool location(const cc::RuntimeEventTarget::Event &payload, double &x, double &y) {
    return guarded([&] {
        Value event, point, touch, method;
        if (!eventValue(payload, event) || !get(event, "_hitTestWorldPoint", point)) return false;
        if (point->IsNullOrUndefined()) {
            if (!get(event, "touch", touch) || !get(touch, "getUILocation", method) || !call(method, touch, {}, point)) return false;
        }
        Value xx, yy;
        return get(point, "x", xx) && xx->NumberValue(context()).To(&x) && get(point, "y", yy) && yy->NumberValue(context()).To(&y);
    });
}
bool stopPropagation(const cc::RuntimeEventTarget::Event &payload) {
    auto *node = nodeEvent(payload);
    if (node && !node->scriptData && !(node->pointer && node->pointer->scriptCache)) return true;
    return guarded([&] {
        Value event;
        if (!eventValue(payload, event)) return false;
        if (!event->IsObject()) {
            isolate()->ThrowException(v8::Exception::TypeError(key("Invalid RichText touch event")));
            return false;
        }
        if (!event.As<v8::Object>()->Set(context(), key("propagationStopped"), v8::True(isolate())).FromMaybe(false)) return false;
        se::Value value;
        se::internal::jsToSeValue(isolate(), event, &value);
        return !node || read_bound_node_event_view(*node, value);
    });
}
bool invoke(void *state, cc::Component *component, const std::string &name, const cc::RuntimeEventTarget::Event &payload, const std::string &param) {
    return guarded([&] {
        auto &receivers = *static_cast<Receivers *>(state);
        auto found = receivers.values.find(component);
        if (found == receivers.values.end()) {
            // Missing callbacks on an unexposed native component need no JS
            // receiver, event view, or wrapper constructor.
            auto *type = JSBClassType::findClass(component);
            if (!type) return true;
            const auto prototype = type->getProto()->_getJSObject();
            if (!needsReceiver(prototype, text(name)) && !needsReceiver(prototype, key("enabledInHierarchy"), true)) return true;
            se::Value value;
            if (!resolveReceiver(component, value, true)) return false;
            if (!value.isObject()) return true;
            receivers.retain(component, value);
            found = receivers.values.find(component);
        }
        Value receiver, handler, enabled, method, event, ignored;
        se::internal::seToJsValue(isolate(), found->second, &receiver);
        // Preserve the original lookup before testing enabledInHierarchy.
        if (!get(receiver, text(name), handler) || !get(receiver, "enabledInHierarchy", enabled)) return false;
        if (!enabled->BooleanValue(isolate()) || !handler->BooleanValue(isolate())) return true;
        if (!get(handler, "call", method) || !eventValue(payload, event)) return false;
        if (!call(method, handler, {receiver, event, text(param)}, ignored)) return false;
        se::Value value;
        se::internal::jsToSeValue(isolate(), event, &value);
        auto *node = nodeEvent(payload);
        return !node || read_bound_node_event_view(*node, value);
    });
}
} // namespace
void install_native_richtext_input(bool (*receiver)(cc::Component *, se::Value &, bool)) {
    resolveReceiver = receiver;
    cc::RichText::setTouchListenerChange(nullptr);
    cc::RichText::setTouchCallbacks({location, stopPropagation,
                                     [](const std::vector<cc::Component *> &components) -> void * {
                                         auto *snapshot = new Receivers();
                                         for (auto *component : components) {
                                             se::Value value;
                                             if (resolveReceiver(component, value, false) && value.isObject()) snapshot->retain(component, value);
                                         }
                                         return snapshot;
                                     },
                                     [](void *snapshot) { delete static_cast<Receivers *>(snapshot); }, invoke});
}
#endif
