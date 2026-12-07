/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/jsb_pointer_dispatcher.h"
#include "bindings/jswrapper/config.h"
#include "bindings/manual/NativeLegacyBinding.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <algorithm>
    #include <cmath>
    #include <map>
    #include "2d/framework/UITransform.h"
    #include "bindings/auto/jsb_2d_auto.h"
    #include "bindings/auto/jsb_scene_auto.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativeCallbackTarget.h"
    #include "bindings/manual/NativeEventScope.h"
    #include "bindings/manual/jsb_conversions.h"
    #include "bindings/manual/jsb_input_dispatch.h"
    #include "bindings/manual/jsb_node_events.h"
    #include "bindings/manual/jsb_node_shell.h"
    #include "bindings/manual/jsb_pointer_touch_state.h"
    #include "bindings/manual/jsb_touch.h"
    #include "bindings/manual/jsb_touch_manager.h"
    #include "core/Director.h"
    #include "core/input/NodePointerProcessor.h"
    #include "core/scene-graph/Node.h"

namespace {
using Registry = cc::PointerEventDispatcher;
using Object = v8::Local<v8::Object>;
using Value = v8::Local<v8::Value>;
se::Value callbacks, facade, commandBuiltin, callBuiltin, getBuiltin;
se::Value facadeInstaller, routeInstaller;
se::Value nodeInstaller, transformInstaller, touchMethodsInstaller;
v8::Global<v8::Private> facadeMethodKey;
bool nativeCallbacks{false};
bool metadataFacadeInstalled{false};
void retirePointerMetadata(se::Object *director);
bool runFacadeOperation(unsigned operation, Value receiver, Value event, Value& result);
bool installFacade(Object metadata);
bool executePointerCommand(const se::ValueArray& arguments, se::Value& returned);
se::Value nodeMethods, transformMethods, touchMethods;
std::map<Registry::Event*, std::vector<se::Value>> touchEndValues;
se::Value mouseGetters[2], mouseSetters[2];
struct FailureScope;
FailureScope* activeFailure{nullptr};
struct FailureScope {
    FailureScope* previous{activeFailure};
    bool reported{false};
    FailureScope() { activeFailure = this; }
    ~FailureScope() { activeFailure = previous; }
};
std::map<cc::Node*, class ScriptProcessor*> processors;
Registry& registry() { return cc::Director::getInstance()->getPointerEvents(); }
v8::Local<v8::String> key(const char* text) { return v8::String::NewFromUtf8(v8::Isolate::GetCurrent(), text).ToLocalChecked(); }
bool get(Object object, const char* field, Value& result) {
    return object->Get(v8::Isolate::GetCurrent()->GetCurrentContext(), key(field)).ToLocal(&result);
}
bool write(Object object, const char* field, Value value) {
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    Value descriptor;
    if (!object->GetOwnPropertyDescriptor(context, key(field)).ToLocal(&descriptor)) return false;
    Value writable;
    if (descriptor->IsObject() && get(descriptor.As<v8::Object>(), "writable", writable) && writable->IsBoolean()) {
        if (!writable->IsTrue()) {
            isolate->ThrowException(v8::Exception::TypeError(key("Readonly pointer event field")));
            return false;
        }
        Value enumerable, configurable;
        if (!get(descriptor.As<v8::Object>(), "enumerable", enumerable) || !get(descriptor.As<v8::Object>(), "configurable", configurable)) return false;
        const auto flags = static_cast<v8::PropertyAttribute>((enumerable->IsTrue() ? 0 : v8::DontEnum) | (configurable->IsTrue() ? 0 : v8::DontDelete));
        return object->DefineOwnProperty(context, key(field), value, flags).FromMaybe(false);
    }
    const auto result = object->Set(context, key(field), value);
    if (result.IsNothing()) return false;
    if (!result.FromJust()) {
        isolate->ThrowException(v8::Exception::TypeError(key("Cannot assign pointer event field")));
        return false;
    }
    return true;
}
bool standard(Object object, const char* field, const se::Value& methods, const char* name, bool getter = false) {
    if (!methods.isObject()) return false;
    Value expected;
    if (!get(methods.toObject()->_getJSObject(), name, expected) || !expected->IsFunction()) return false;
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    while (!object.IsEmpty()) {
        if (object->IsProxy()) return false;
        Value descriptor;
        if (!object->GetOwnPropertyDescriptor(context, key(field)).ToLocal(&descriptor)) return false;
        if (descriptor->IsObject()) {
            Value value;
            return get(descriptor.As<v8::Object>(), getter ? "get" : "value", value) && value->StrictEquals(expected);
        }
        const auto parent = object->GetPrototype();
        object = parent->IsObject() ? parent.As<v8::Object>() : Object();
    }
    return false;
}
bool call(unsigned operation, Object receiver, const se::Value& event, se::Value& result) {
    if (nativeCallbacks) {
        auto* isolate = v8::Isolate::GetCurrent();
        v8::TryCatch catcher(isolate);
        Value raw, returned;
        se::internal::seToJsValue(isolate, event, &raw);
        if (runFacadeOperation(operation, receiver, raw, returned)) {
            se::internal::jsToSeValue(isolate, returned, &result);
            return true;
        }
        if (catcher.HasCaught()) {
            const auto error = catcher.Exception();
            catcher.Reset();
            se::HandleObject envelope(se::Object::createPlainObject());
            envelope->_getJSObject()->CreateDataProperty(isolate->GetCurrentContext(), key("error"), error).Check();
            capture_native_event_error(envelope.get());
            if (catcher.HasCaught()) catcher.ReThrow();
        }
        if (activeFailure) activeFailure->reported = true;
        return false;
    }
    se::Value target;
    se::internal::jsToSeValue(v8::Isolate::GetCurrent(), receiver, &target);
    se::Value returned;
    if (!callbacks.toObject()->call({se::Value(operation), target, event}, nullptr, &returned) || !returned.isObject()) return false;
    se::Value ok;
    const bool success = returned.toObject()->getArrayElement(0, &ok) && ok.isBoolean() && ok.toBoolean() && returned.toObject()->getArrayElement(1, &result);
    if (!success && ok.isBoolean() && !ok.toBoolean() && activeFailure) activeFailure->reported = true;
    return success;
}
struct ScriptEvent {
    se::Value value, touch;
};
bool read(Registry::Event& event);
bool readMouseState(Registry::Event& event, const se::Value& value) {
    const auto object = value.toObject()->_getJSObject();
    Value type, bubbles, stopped, immediate;
    if (!get(object, "type", type) || !type->IsString() || !get(object, "bubbles", bubbles) || !get(object, "propagationStopped", stopped) || !get(object, "propagationImmediateStopped", immediate)) return false;
    se::Value text;
    se::internal::jsToSeValue(v8::Isolate::GetCurrent(), type, &text);
    event.type = text.toString();
    event.bubbles = bubbles->BooleanValue(v8::Isolate::GetCurrent());
    event.propagationStopped = stopped->BooleanValue(v8::Isolate::GetCurrent());
    event.propagationImmediateStopped = immediate->BooleanValue(v8::Isolate::GetCurrent());
    return true;
}
cc::Node* owner(const se::Value& processor);
cc::Node* processorNode(Object receiver) {
    se::Value value;
    se::internal::jsToSeValue(v8::Isolate::GetCurrent(), receiver, &value);
    return owner(value);
}
void mouseFieldGet(const v8::FunctionCallbackInfo<v8::Value>& args) {
    auto* node = processorNode(args.This());
    if (!node) return;
    auto* state = node->getRuntimeEventProcessor();
    args.GetReturnValue().Set(args.Data().As<v8::Int32>()->Value() == 0 ? state->isMouseInside() : state->isMouseOutsideWindow());
}
void mouseFieldSet(const v8::FunctionCallbackInfo<v8::Value>& args) {
    auto* node = processorNode(args.This());
    if (!node || !args.Length()) return;
    auto* state = node->getRuntimeEventProcessor();
    const bool value = args[0]->BooleanValue(args.GetIsolate());
    if (args.Data().As<v8::Int32>()->Value() == 0)
        state->setMouseInside(value);
    else
        state->setMouseOutsideWindow(value);
}
bool installNodeMethods(se::State& state) {
    if (state.args().size() != 1 || !state.args()[0].isObject()) return false;
    nodeMethods.setObject(state.args()[0].toObject(), true);
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    for (int i = 0; i < 2; ++i) {
        const auto getter = v8::Function::New(context, mouseFieldGet, v8::Int32::New(isolate, i)).ToLocalChecked();
        const auto setter = v8::Function::New(context, mouseFieldSet, v8::Int32::New(isolate, i)).ToLocalChecked();
        se::internal::jsToSeValue(isolate, getter, &mouseGetters[i]);
        se::internal::jsToSeValue(isolate, setter, &mouseSetters[i]);
        mouseGetters[i].toObject()->root();
        mouseSetters[i].toObject()->root();
    }
    retirePointerMetadata(state.thisObject());
    return true;
}
SE_BIND_FUNC(installNodeMethods)
bool bindMouseState(se::State& state) {
    if ((state.args().size() != 1 && state.args().size() != 3) || !state.args()[0].isObject()) return false;
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    const auto receiver = state.args()[0].toObject()->_getJSObject();
    if (state.args().size() == 3) {
        for (int i = 0; i < 2; ++i) {
            if (!state.args()[i + 1].isObject()) return false;
            const auto adapter = state.args()[i + 1].toObject()->_getJSObject();
            Value clear;
            if (!get(adapter, "clear", clear)) return false;
            const auto snapshot = v8::Array::New(isolate, 2);
            if (!snapshot->CreateDataProperty(context, 0, adapter).FromMaybe(false) || !snapshot->CreateDataProperty(context, 1, clear).FromMaybe(false) || !receiver->SetPrivate(context, v8::Private::ForApi(isolate, key(i == 0 ? "cc.pointer.capture" : "cc.pointer.bubble")), snapshot).FromMaybe(false)) return false;
        }
        return true;
    }
    if (!nodeMethods.isObject()) return true;
    for (int i = 0; i < 2; ++i) {
        v8::PropertyDescriptor descriptor(mouseGetters[i].toObject()->_getJSObject(), mouseSetters[i].toObject()->_getJSObject());
        descriptor.set_configurable(true);
        descriptor.set_enumerable(true);
        if (!receiver->DefineProperty(context, key(i == 0 ? "previousMouseIn" : "_isMouseLeaveWindow"), descriptor).FromMaybe(false)) return false;
    }
    return true;
}
SE_BIND_FUNC(bindMouseState)
bool installTransformMethods(se::State& state) {
    if (state.args().size() != 1 || !state.args()[0].isObject()) return false;
    transformMethods.setObject(state.args()[0].toObject(), true);
    retirePointerMetadata(state.thisObject());
    return true;
}
SE_BIND_FUNC(installTransformMethods)
bool installTouchMethods(se::State& state) {
    if (state.args().size() != 1 || !state.args()[0].isObject()) return false;
    touchMethods.setObject(state.args()[0].toObject(), true);
    retirePointerMetadata(state.thisObject());
    return true;
}
SE_BIND_FUNC(installTouchMethods)
bool nativeMouseFields(Object receiver) {
    if (!mouseGetters[0].isObject()) return false;
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    for (int i = 0; i < 2; ++i) {
        Value descriptor, getter, setter;
        if (!receiver->GetOwnPropertyDescriptor(context, key(i == 0 ? "previousMouseIn" : "_isMouseLeaveWindow")).ToLocal(&descriptor) || !descriptor->IsObject() || !get(descriptor.As<v8::Object>(), "get", getter) || !getter->StrictEquals(mouseGetters[i].toObject()->_getJSObject()) || !get(descriptor.As<v8::Object>(), "set", setter) || !setter->StrictEquals(mouseSetters[i].toObject()->_getJSObject())) return false;
    }
    return true;
}
Object nodeObject(cc::Node* node) {
    auto* peer = se::NativePtrToObjectMap::findFirst(node);
    return peer ? peer->_getJSObject() : Object();
}
bool nativeTransform(cc::Node* node, bool priority) {
    const auto peer = nodeObject(node);
    if (peer.IsEmpty() || !standard(peer, "_getUITransformComp", nodeMethods, "ui")) return false;
    auto* transform = node->getUIComponent(cc::UITransform::TYPE_ID);
    if (!transform) return false;
    auto* wrapper = transform ? se::NativePtrToObjectMap::findFirst(transform) : nullptr;
    const auto object = wrapper ? wrapper->_getJSObject() : __jsb_cc_UITransform_proto->_getJSObject();
    return standard(object, priority ? "cameraPriority" : "hitTest", transformMethods, priority ? "camera" : "hit", priority);
}
bool publishMouse(Registry::Event& event, const se::Value& value) {
    auto* isolate = v8::Isolate::GetCurrent();
    const auto object = value.toObject()->_getJSObject();
    return write(object, "type", key(event.type.c_str())) && write(object, "bubbles", v8::Boolean::New(isolate, event.bubbles)) && write(object, "propagationStopped", v8::Boolean::New(isolate, event.propagationStopped));
}
bool eventView(Registry::Event& event, se::Value& value) {
    if (event.scriptOrigin) {
        value = static_cast<ScriptEvent*>(event.data)->value;
        return true;
    }
    return existing_pointer_event_view(event, value);
}
bool dataField(Object object, const char* name, Value& value, bool writable = false) {
    if (object->IsProxy()) return false;
    Value descriptor, flag;
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    return object->GetOwnPropertyDescriptor(context, key(name)).ToLocal(&descriptor) && descriptor->IsObject() && get(descriptor.As<v8::Object>(), "writable", flag) && flag->IsBoolean() && (!writable || flag->IsTrue()) && get(descriptor.As<v8::Object>(), "value", value);
}
bool readCurrentTouch(Registry::Event& event) {
    se::Value view, touch;
    if (!eventView(event, view)) return !event.scriptOrigin;
    if (!view.toObject()->getProperty("touch", &touch)) return false;
    auto* native = touch.isObject() ? get_native_touch(touch.toObject()) : nullptr;
    if (!native && !touch.isNull() && !touch.isUndefined()) return false;
    event.setTouch(native);
    return true;
}
bool readTouchLocation(Registry::Event& event) {
    if (!readCurrentTouch(event)) return false;
    const auto normalize = [](double value) { return value == 0 || std::isnan(value) ? 0 : value; };
    event.x = event.getTouch() ? normalize(event.getTouch()->point()->x) : 0;
    event.y = event.getTouch() ? normalize(event.getTouch()->point()->y) : 0;
    se::Value view;
    Value window;
    return !eventView(event, view) || (get(view.toObject()->_getJSObject(), "windowId", window) && window->Uint32Value(v8::Isolate::GetCurrent()->GetCurrentContext()).To(&event.windowId));
}
bool setTouchWorld(Registry::Event& event, se::Object* object) {
    auto* isolate = v8::Isolate::GetCurrent();
    Value value = v8::Null(isolate);
    if (event.hasHitWorldPoint) {
        Value prototype;
        if (!touchMethods.isObject() || !get(touchMethods.toObject()->_getJSObject(), "vec2Prototype", prototype) || !prototype->IsObject()) return false;
        const auto point = v8::Object::New(isolate);
        const auto context = isolate->GetCurrentContext();
        if (!point->SetPrototype(context, prototype).FromMaybe(false) || !point->CreateDataProperty(context, key("x"), v8::Number::New(isolate, event.hitWorldX)).FromMaybe(false) || !point->CreateDataProperty(context, key("y"), v8::Number::New(isolate, event.hitWorldY)).FromMaybe(false)) return false;
        value = point;
    }
    return write(object->_getJSObject(), "_hitTestWorldPoint", value);
}
bool beginTouchEnd(Registry::Event& event) {
    se::Value view, previous;
    if (eventView(event, view)) {
        // This field is optional on script-created EventTouch instances.
        // Object::getProperty reports a missing field as failure, whereas a
        // script property read yields undefined and must still dispatch end.
        Value value;
        if (!get(view.toObject()->_getJSObject(), "_hitTestWorldPoint", value)) return false;
        se::internal::jsToSeValue(v8::Isolate::GetCurrent(), value, &previous);
    }
    se::Value saved;
    if (previous.isObject())
        saved.setObject(previous.toObject(), true);
    else
        saved = previous;
    touchEndValues[&event].push_back(saved);
    if (view.isObject() && !setTouchWorld(event, view.toObject())) {
        auto& values = touchEndValues[&event];
        values.pop_back();
        if (values.empty()) touchEndValues.erase(&event);
        return false;
    }
    return true;
}
bool finishTouchEnd(Registry::Event& event) {
    auto found = touchEndValues.find(&event);
    if (found == touchEndValues.end()) return false;
    auto previous = found->second.back();
    found->second.pop_back();
    if (found->second.empty()) touchEndValues.erase(found);
    se::Value view;
    Value value;
    if (!eventView(event, view)) return true;
    se::internal::seToJsValue(v8::Isolate::GetCurrent(), previous, &value);
    return write(view.toObject()->_getJSObject(), "_hitTestWorldPoint", value);
}
Object processorObject(cc::Node* node) {
    se::Value value;
    return cc::bindings::getNativeNodeProcessor(node, value) && value.isObject()
               ? value.toObject()->_getJSObject()
               : Object();
}
bool deliverPointer(Registry::Event& event, cc::Node* node) {
    const auto peer = nodeObject(node), processor = processorObject(node);
    se::Value value;
    const bool exists = eventView(event, value);
    if (exists && !publishMouse(event, value)) return false;
    Object custom;
    if (!event.processorOnly && !peer.IsEmpty() && !standard(peer, "dispatchEvent", nodeMethods, "dispatch"))
        custom = peer;
    else if (!processor.IsEmpty() && !standard(processor, "dispatchEvent", touchMethods, "processorDispatch"))
        custom = processor;
    if (!custom.IsEmpty()) {
        se::Value ignored;
        if (!exists && !ensure_pointer_event_view(event, value)) return false;
        if (!call(6, custom, value, ignored)) return false;
        return readMouseState(event, value);
    }
    if (!exists) return node->getRuntimeEventProcessor()->dispatch(event);
    bool reported = false;
    const bool ok = dispatch_bound_node_event(node, event, value, reported);
    if (reported && activeFailure) activeFailure->reported = true;
    return ok;
}
bool defaultTouchEvent(Registry::Event& event, const se::Value& value, bool location) {
    if (!value.isObject()) {
        auto* peer = event.getTouch() ? se::NativePtrToObjectMap::findFirst(event.getTouch()) : nullptr;
        return !location || !peer || has_native_touch_location(peer);
    }
    const auto object = value.toObject()->_getJSObject();
    Value touch, ignored;
    if (!dataField(object, "touch", touch) || !dataField(object, "type", ignored, true) || !dataField(object, "bubbles", ignored, true)) return false;
    se::Value wrapped;
    se::internal::jsToSeValue(v8::Isolate::GetCurrent(), touch, &wrapped);
    if (!touch->IsNull() && !touch->IsUndefined() && (!wrapped.isObject() || !get_native_touch(wrapped.toObject()))) return false;
    return !location || (dataField(object, "windowId", ignored) && ignored->IsNumber() && standard(object, "getLocation", touchMethods, "location") && (!wrapped.isObject() || has_native_touch_location(wrapped.toObject())));
}
bool deliverMouse(Registry::Event& event, cc::Node* node) {
    auto& script = *static_cast<ScriptEvent*>(event.data);
    if (!publishMouse(event, script.value)) return false;
    const auto peer = nodeObject(node);
    if (peer.IsEmpty()) return false;
    if (!standard(peer, "dispatchEvent", nodeMethods, "dispatch")) {
        se::Value result;
        if (!call(6, peer, script.value, result)) return false;
        return readMouseState(event, script.value);
    }
    bool reported = false;
    const bool ok = dispatch_bound_node_event(node, event, script.value, reported);
    if (reported && activeFailure) activeFailure->reported = true;
    return ok;
}
bool deliverNativeMouse(Registry::Event& event, cc::Node* node) {
    const auto peer = nodeObject(node);
    if (peer.IsEmpty() || standard(peer, "dispatchEvent", nodeMethods, "dispatch")) return node->getRuntimeEventProcessor()->dispatch(event);
    se::Value value, ignored;
    if (!ensure_pointer_event_view(event, value) || !call(6, peer, value, ignored)) return false;
    return readMouseState(event, value);
}
bool read(Registry::Event& event) {
    const auto& value = static_cast<ScriptEvent*>(event.data)->value;
    se::Value type;
    if (!value.toObject()->getProperty("type", &type) || !type.isString()) return false;
    event.type = type.toString();
    return true;
}
bool publish(Registry::Event& event) {
    return static_cast<ScriptEvent*>(event.data)->value.toObject()->setProperty("preventSwallow", se::Value(event.preventSwallow));
}
class ScriptProcessor final : public cc::NodePointerProcessor {
public:
    bool isScriptAdapter() const override { return true; }

public:
    se::Value receiver;
    ScriptProcessor(cc::Node* node, se::Object* object) : NodePointerProcessor(node, registry()), receiver(object, true) { processors[node] = this; }
    ~ScriptProcessor() override { processors.erase(node()); }
    bool accepts(bool touch, bool& value) override {
        se::AutoHandleScope scope;
        bool native = false;
        if (registry().hasNativeNode(node()) && !NodePointerProcessor::accepts(touch, native)) return false;
        if (touch && has_native_pointer_touch_fields(receiver.toObject())) {
            value = node()->getRuntimeEventProcessor()->shouldHandleTouch() || native;
            return true;
        }
        Value flag;
        if (!get(receiver.toObject()->_getJSObject(), touch ? "shouldHandleEventTouch" : "shouldHandleEventMouse", flag)) return false;
        value = flag->BooleanValue(v8::Isolate::GetCurrent()) || native;
        return true;
    }
    bool refreshPriority() override {
        se::AutoHandleScope scope;
        if (nativeMouseFields(receiver.toObject()->_getJSObject()) && nativeTransform(node(), true)) {
            if (!Processor::refreshPriority()) return false;
            return write(receiver.toObject()->_getJSObject(), "cachedCameraPriority", v8::Number::New(v8::Isolate::GetCurrent(), cachedCameraPriority));
        }
        se::Value result;
        if (!call(0, receiver.toObject()->_getJSObject(), {}, result)) return false;
        if (!result.isUndefined()) {
            Value value;
            se::internal::seToJsValue(v8::Isolate::GetCurrent(), result, &value);
            if (!value->NumberValue(v8::Isolate::GetCurrent()->GetCurrentContext()).To(&cachedCameraPriority)) return false;
        }
        return receiver.toObject()->setProperty("cachedCameraPriority", se::Value(cachedCameraPriority));
    }
    bool handle(Registry::Event& event, bool touch, bool& handled) override {
        se::AutoHandleScope scope;
        const auto target = receiver.toObject()->_getJSObject();
        const bool nativeOrigin = !event.scriptOrigin;
        se::Value script;
        if (!nativeOrigin)
            script = static_cast<ScriptEvent*>(event.data)->value;
        else if (event.scriptCache && !existing_pointer_event_view(event, script))
            return false;
        if (touch) {
            if (nativeOrigin && !event.readTouchId) event.readTouchId = [](Registry::Event& event) {
                auto* touch = event.getOriginalTouch();
                if (!touch) {
                    se::Value original, result;
                    if (!pointer_original_touch_view(event, original) || !original.isObject() || !call(4, original.toObject()->_getJSObject(), {}, result) || !result.isNumber()) return false;
                    event.touchId = result.toDouble();
                    return true;
                }
                auto* peer = se::NativePtrToObjectMap::findFirst(touch);
                if (!peer || has_native_touch_id(peer)) {
                    event.touchId = touch->getID();
                    return true;
                }
                se::Value result;
                if (!call(4, peer->_getJSObject(), {}, result) || !result.isNumber()) return false;
                event.touchId = result.toDouble();
                return true;
            };
            const bool location = event.type == "touch-start" || event.type == "touch-end";
            const char* method = event.type == "touch-start" ? "_handleTouchStart" : event.type == "touch-move" ? "_handleTouchMove"
                                                                                 : event.type == "touch-end"    ? "_handleTouchEnd"
                                                                                                                : "_handleTouchCancel";
            const char* hook = event.type == "touch-start" ? "tstart" : event.type == "touch-move" ? "tmove"
                                                                    : event.type == "touch-end"    ? "tend"
                                                                                                   : "tcancel";
            Value prototype;
            const bool defaultLocation = !location || script.isObject() || (touchMethods.isObject() && get(touchMethods.toObject()->_getJSObject(), "prototype", prototype) && prototype->IsObject() && standard(prototype.As<v8::Object>(), "getLocation", touchMethods, "location"));
            if (has_native_pointer_touch_fields(receiver.toObject()) && !has_legacy_dispatching_touch(node()) && standard(target, "_handleEventTouch", nodeMethods, "touch") && standard(target, method, nodeMethods, hook) && nativeTransform(node(), false) && defaultLocation && defaultTouchEvent(event, script, location)) {
                event.deliver = deliverPointer;
                event.readCurrentTouch = readCurrentTouch;
                event.readLocation = location ? readTouchLocation : nullptr;
                event.beginTouchEnd = beginTouchEnd;
                event.finishTouchEnd = finishTouchEnd;
                if (!NodePointerProcessor::handle(event, true, handled)) return false;
                return nativeOrigin || publishMouse(event, script);
            }
        }
        const char* hook = event.type == "mouse-down" ? "down" : event.type == "mouse-up"         ? "up"
                                                             : event.type == "mouse-move"         ? "move"
                                                             : event.type == "mouse-wheel"        ? "wheel"
                                                             : event.type == "mouse-enter-window" ? "enter"
                                                                                                  : "leave";
        const char* method = event.type == "mouse-down" ? "_handleMouseDown" : event.type == "mouse-up"         ? "_handleMouseUp"
                                                                           : event.type == "mouse-move"         ? "_handleMouseMove"
                                                                           : event.type == "mouse-wheel"        ? "_handleMouseWheel"
                                                                           : event.type == "mouse-enter-window" ? "_handleMouseEnter"
                                                                                                                : "_handleMouseLeave";
        Value mouseProto;
        const bool location = !touch && (!script.isObject() ? nodeMethods.isObject() && get(nodeMethods.toObject()->_getJSObject(), "mousePrototype", mouseProto) && mouseProto->IsObject() && standard(mouseProto.As<v8::Object>(), "getLocation", nodeMethods, "location")
                                                            : standard(script.toObject()->_getJSObject(), "getLocation", nodeMethods, "location"));
        if (!touch && nativeMouseFields(target) && standard(target, "_handleEventMouse", nodeMethods, "mouse") && standard(target, method, nodeMethods, hook) && nativeTransform(node(), false) && location) {
            if (!nativeOrigin || !event.deliver) event.deliver = nativeOrigin ? deliverNativeMouse : deliverMouse;
            if (!nativeOrigin) event.readLocation = +[](Registry::Event& event) {
                const auto object = static_cast<ScriptEvent*>(event.data)->value.toObject()->_getJSObject();
                Value x, y, window;
                const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
                return get(object, "_x", x) && x->NumberValue(context).To(&event.x) && get(object, "_y", y) && y->NumberValue(context).To(&event.y) && get(object, "windowId", window) && window->Uint32Value(context).To(&event.windowId);
            };
            if (!NodePointerProcessor::handle(event, false, handled)) return false;
            return nativeOrigin || publishMouse(event, script);
        }
        if (nativeOrigin && !ensure_pointer_event_view(event, script)) return false;
        se::Value result;
        if (!call(touch ? 2 : 1, receiver.toObject()->_getJSObject(), script, result)) return false;
        Value value;
        se::internal::seToJsValue(v8::Isolate::GetCurrent(), result, &value);
        handled = value->BooleanValue(v8::Isolate::GetCurrent());
        ScriptEvent adapted{script};
        auto* previous = event.data;
        event.data = &adapted;
        const bool ok = touch ? read(event) : readMouseState(event, script);
        event.data = previous;
        return ok;
    }
    bool cancel(Registry::Event& event) override {
        se::AutoHandleScope scope;
        se::Value view;
        if (touchMethods.isObject() && (!eventView(event, view) || defaultTouchEvent(event, view, false)) && has_native_pointer_touch_fields(receiver.toObject()) && !has_legacy_dispatching_touch(node())) {
            event.deliver = deliverPointer;
            event.readCurrentTouch = readCurrentTouch;
            return NodePointerProcessor::cancel(event);
        }
        if (!event.scriptOrigin && !ensure_pointer_event_view(event, view)) return false;
        if (event.scriptOrigin) view = static_cast<ScriptEvent*>(event.data)->value;
        se::Value result;
        return call(3, receiver.toObject()->_getJSObject(), view, result);
    }
    bool claims(Registry::Claim op, double id, size_t& index, bool& value) override {
        se::AutoHandleScope scope;
        if (uses_native_touch_claims(receiver.toObject())) return NodePointerProcessor::claims(op, id, index, value);
        auto* isolate = v8::Isolate::GetCurrent();
        const auto context = isolate->GetCurrentContext();
        Value stored, count;
        if (!get(receiver.toObject()->_getJSObject(), "claimedTouchIdList", stored) || !stored->IsObject()) return false;
        const auto list = stored.As<v8::Object>();
        if (!get(list, "length", count)) return false;
        uint32_t size;
        if (!count->Uint32Value(context).To(&size)) return false;
        value = false;
        switch (op) {
            case Registry::Claim::EMPTY: value = size == 0; return true;
            case Registry::Claim::FIND:
                for (uint32_t i = 0; i < size; ++i) {
                    Value item;
                    if (!list->Get(context, i).ToLocal(&item)) return false;
                    if (item->StrictEquals(v8::Number::New(isolate, id))) {
                        value = true;
                        index = i;
                        break;
                    }
                }
                return true;
            case Registry::Claim::ADD:
                return list->CreateDataProperty(context, size, v8::Number::New(isolate, id)).FromMaybe(false);
            case Registry::Claim::REMOVE:
                if (index >= size) return true;
                for (uint32_t i = static_cast<uint32_t>(index); i + 1 < size; ++i) {
                    Value item;
                    if (!list->Get(context, i + 1).ToLocal(&item) || !list->Set(context, i, item).FromMaybe(false)) return false;
                }
                return list->Set(context, key("length"), v8::Integer::NewFromUnsigned(isolate, size - 1)).FromMaybe(false);
            case Registry::Claim::CLEAR: return list->Set(context, key("length"), v8::Integer::New(isolate, 0)).FromMaybe(false);
        }
        return false;
    }
};
cc::Node* owner(const se::Value& processor) {
    Value stored;
    se::Value node;
    cc::Node* value = nullptr;
    // Shared NodeEventProcessor owns this data field. Do not execute its TS
    // node getter for a no-op removal (including ordinary non-pointer once).
    if (processor.isObject() && get(processor.toObject()->_getJSObject(), "_node", stored)) {
        se::internal::jsToSeValue(v8::Isolate::GetCurrent(), stored, &node);
        if (node.isObject() && (node.toObject()->_getClass() == __jsb_cc_Node_class || node.toObject()->_getClass() == __jsb_cc_Scene_class))
            sevalue_to_native(node, &value, nullptr);
        else
            v8::Isolate::GetCurrent()->ThrowException(v8::Exception::TypeError(key("Pointer processor requires a native Node")));
    }
    return value;
}
bool install(se::State& state) {
    if (state.args().size() == 1 && state.args()[0].isObject() && !state.args()[0].toObject()->isFunction()) {
        v8::TryCatch catcher(v8::Isolate::GetCurrent());
        const bool result = installFacade(state.args()[0].toObject()->_getJSObject());
        if (!result && catcher.HasCaught()) {
            catcher.ReThrow();
            return true;
        }
        state.rval().setBoolean(result);
        return result;
    }
    if (state.args().size() != 1 || !state.args()[0].isObject() || !state.args()[0].toObject()->isFunction()) return false;
    callbacks.setObject(state.args()[0].toObject(), true);
    nativeCallbacks = false;
    return true;
}
SE_BIND_FUNC(install)
bool dispatchScriptPointer(const se::Value& value, bool& next) {
    ScriptEvent script{value};
    Registry::Event event;
    event.data = &script;
    event.scriptOrigin = true;
    if (!read(event)) return false;
    event.prepareTouch = [](Registry::Event& event) {
        auto& script = *static_cast<ScriptEvent*>(event.data);
        if (!script.value.toObject()->getProperty("touch", &script.touch)) return false;
        event.setOriginalTouch(script.touch.isObject() ? get_native_touch(script.touch.toObject()) : nullptr);
        event.setTouch(event.getOriginalTouch());
        return true;
    };
    event.readTouchId = [](Registry::Event& event) {
        auto& script = *static_cast<ScriptEvent*>(event.data);
        se::Value result;
        if (script.touch.isObject() && has_native_touch_id(script.touch.toObject())) {
            event.touchId = event.getOriginalTouch()->getID();
            return true;
        }
        if (!script.touch.isObject() || !call(4, script.touch.toObject()->_getJSObject(), {}, result) || !result.isNumber()) return false;
        event.touchId = result.toDouble();
        return true;
    };
    event.readSwallow = [](Registry::Event& event) {
        Value value;
        if (!get(static_cast<ScriptEvent*>(event.data)->value.toObject()->_getJSObject(), "preventSwallow", value)) return false;
        event.preventSwallow = value->BooleanValue(v8::Isolate::GetCurrent());
        return true;
    };
    event.writeSwallow = publish;
    if (!registry().dispatch(event, next)) return false;
    return true;
}
bool executePointerCommand(const se::ValueArray& arguments, se::Value& returned) {
    if (arguments.empty() || !arguments[0].isNumber()) return false;
    auto* isolate = v8::Isolate::GetCurrent();
    v8::TryCatch catcher(isolate);
    FailureScope failure;
    const auto run = [&] {
        const auto op = arguments[0].toUint32();
        if (op <= 1) {
            if (arguments.size() != 2) return false;
            auto* node = owner(arguments[1]);
            if (!node) return false;
            auto found = processors.find(node);
            if (op == 0) {
                auto* value = found == processors.end() ? new ScriptProcessor(node, arguments[1].toObject()) : found->second;
                value->addRef();
                registry().add(value);
                value->release();
            } else if (found != processors.end())
                registry().remove(found->second);
        } else if (op == 2)
            registry().markDirty();
        else if (op == 3)
            registry().onThrowException();
        else if (op == 4) {
            returned.setInt32(registry().depth());
        } else if (op == 5) {
            returned.setBoolean(registry().dirty());
        } else if (op == 6)
            registry().flush();
        else if (op == 7) {
            if (!registry().sort()) return false;
        } else if (op >= 8 && op <= 10) {
            const auto& entries = registry().list(op - 8);
            auto* list = se::Object::createArrayObject(0);
            uint32_t index = 0;
            for (auto* entry : entries)
                if (auto* script = dynamic_cast<ScriptProcessor*>(entry)) list->setArrayElement(index++, script->receiver);
            returned.setObject(list);
            list->decRef();
        } else if (op == 11) {
            if (arguments.size() != 2 || !arguments[1].isObject()) return false;
            bool next = true;
            if (!dispatchScriptPointer(arguments[1], next)) return false;
            returned.setBoolean(next);
        } else
            return false;
        return true;
    };
    const bool result = run();
    if (!result && catcher.HasCaught()) {
        if (nativeCallbacks) {
            const auto error = catcher.Exception();
            catcher.Reset();
            se::HandleObject envelope(se::Object::createPlainObject());
            envelope->_getJSObject()->CreateDataProperty(isolate->GetCurrentContext(), key("error"), error).Check();
            capture_native_event_error(envelope.get());
            if (catcher.HasCaught()) {
                catcher.ReThrow();
                return false;
            }
            return true;
        }
        se::Value error, ignored;
        se::internal::jsToSeValue(isolate, catcher.Exception(), &error);
        catcher.Reset();
        // Use the shared exception bridge to preserve identity for a JS caller
        // and avoid dropping a raw getter exception in native dispatch.
        call(5, v8::Object::New(isolate), error, ignored);
    } else if (!result && !failure.reported) {
        se::Value error, ignored;
        se::internal::jsToSeValue(isolate, v8::Exception::TypeError(key("Native pointer dispatch failed")), &error);
        call(5, v8::Object::New(isolate), error, ignored);
    }
    // Script failures are already recorded by invokeScriptEvent. Returning a
    // failed JSB invocation here would replace the original exception object.
    return true;
}
bool command(se::State& state) { return executePointerCommand(state.args(), state.rval()); }
SE_BIND_FUNC(command)

Value undefined() { return v8::Undefined(v8::Isolate::GetCurrent()); }
bool rawGet(Value object, const char* name, Value& result) {
    Object boxed;
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    if (!object->ToObject(context).ToLocal(&boxed)) return false;
    if (object->IsObject()) return boxed->Get(context, key(name)).ToLocal(&result);
    Value arguments[]{boxed, key(name), object};
    return getBuiltin.toObject()->_getJSObject().As<v8::Function>()->Call(context, undefined(), 3, arguments).ToLocal(&result);
}
bool rawCall(Value method, Value receiver, std::vector<Value> arguments, Value& result) {
    bool handled;
    if (!cc::bindings::invokeLegacyRuntimeMethod(receiver, method, arguments, result, handled)) return false;
    if (handled) return true;
    if (!invoke_native_node_processor_method(receiver, method, arguments, result, handled)) return false;
    if (handled) return true;
    if (!invoke_native_callback_method(receiver, method, arguments, result, handled)) return false;
    if (handled) return true;
    if (!method->IsFunction()) {
        v8::Isolate::GetCurrent()->ThrowException(v8::Exception::TypeError(key("Pointer service method is not callable")));
        return false;
    }
    return method.As<v8::Function>()->Call(v8::Isolate::GetCurrent()->GetCurrentContext(), receiver, static_cast<int>(arguments.size()), arguments.data()).ToLocal(&result);
}
bool runFacadeOperation(unsigned operation, Value receiver, Value event, Value& result) {
    result = undefined();
    Value owner, method, value, ignored;
    switch (operation) {
        case 0:
            if (!rawGet(receiver, "node", owner) || !rawGet(owner, "_uiProps", value)) return false;
            if (!value->BooleanValue(v8::Isolate::GetCurrent())) return true;
            return rawGet(receiver, "node", owner) && rawGet(owner, "_getUITransformComp", method) && rawCall(method, owner, {}, value) && rawGet(value, "cameraPriority", result);
        case 1:
        case 2:
            return rawGet(receiver, operation == 1 ? "_handleEventMouse" : operation == 2 ? "_handleEventTouch"
                                                                                          : "dispatchEvent",
                          method) &&
                   rawCall(method, receiver, {event}, result);
        case 6:
            return rawGet(receiver, "dispatchEvent", method) && rawCall(method, receiver, {event}, ignored);
        case 3: {
            auto* isolate = v8::Isolate::GetCurrent();
            const auto context = isolate->GetCurrentContext();
            if (!rawGet(facade.toObject()->_getJSObject(), "EventTouch", method)) return false;
            const auto touches = v8::Array::New(isolate, 1);
            if (!rawGet(event, "touch", value) || !touches->CreateDataProperty(context, 0, value).FromMaybe(false) || !rawGet(facade.toObject()->_getJSObject(), "touchCancel", value)) return false;
            if (!method->IsFunction() || !method.As<v8::Object>()->IsConstructor()) {
                isolate->ThrowException(v8::Exception::TypeError(key("EventTouch is not a constructor")));
                return false;
            }
            v8::Local<v8::Object> cancel;
            Value arguments[]{touches, v8::True(isolate), value};
            if (!method.As<v8::Function>()->NewInstance(context, 3, arguments).ToLocal(&cancel) || !rawGet(event, "touch", value) || !write(cancel, "touch", value) || !rawGet(receiver, "dispatchEvent", method) || !rawCall(method, receiver, {cancel}, ignored)) return false;
            return true;
        }
        case 4:
            return rawGet(receiver, "getID", method) && rawCall(method, receiver, {}, result);
        case 5:
            v8::Isolate::GetCurrent()->ThrowException(event);
            return false;
        default: return true;
    }
}
bool sourceCommand(unsigned operation, Value value, Value& result) {
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    NativeEventScope scope;
    Value ns, director, selected;
    // The old arrow resolves the global namespace inside callNativeEvent.
    if (!context->Global()->Get(context, key("jsb")).ToLocal(&ns) || !rawGet(ns, "Director", director) || !rawGet(director, "_pointerDispatcher", selected)) return false;
    if (commandBuiltin.isObject() && selected->StrictEquals(commandBuiltin.toObject()->_getJSObject())) {
        se::Value argument, returned;
        se::internal::jsToSeValue(isolate, value, &argument);
        if (!executePointerCommand({se::Value(operation), argument}, returned)) return false;
        se::internal::seToJsValue(isolate, returned, &result);
    } else if (!rawCall(selected, director, {v8::Integer::NewFromUnsigned(isolate, operation), value}, result))
        return false;
    if (scope.failed()) {
        Value error;
        if (!scope.frame()->_getJSObject()->Get(context, key("error")).ToLocal(&error)) return false;
        scope.restore();
        isolate->ThrowException(error);
        return false;
    }
    return true;
}
void facadeMethod(const v8::FunctionCallbackInfo<v8::Value>& args) {
    Value result;
    const auto operation = args.Data().As<v8::Uint32>()->Value();
    const bool argument = operation == 0 || operation == 1 || operation == 11;
    if (!sourceCommand(operation, argument && args.Length() ? args[0] : undefined(), result)) return;
    if (operation >= 4 && operation != 6 && operation != 7) args.GetReturnValue().Set(result);
}
bool makeFacadeMethod(unsigned operation, const char* name, int length, Value& result) {
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    v8::Local<v8::Function> method;
    if (!v8::Function::New(context, facadeMethod, v8::Integer::NewFromUnsigned(isolate, operation), length, v8::ConstructorBehavior::kThrow).ToLocal(&method)) return false;
    method->SetName(key(name));
    if (!method->SetPrivate(context, facadeMethodKey.Get(isolate), v8::Integer::NewFromUnsigned(isolate, operation)).FromMaybe(false)) return false;
    result = method;
    return true;
}
void retirePointerInstaller(se::Object *director, const char *name, se::Value &builtin) {
    Value raw;
    if (!builtin.isObject() || !dataField(director->_getJSObject(), name, raw) || !raw->IsObject()) return;
    se::Value selected;
    se::internal::jsToSeValue(v8::Isolate::GetCurrent(), raw, &selected);
    if (selected.toObject()->strictEquals(builtin.toObject()) && director->deleteProperty(name)) {
        builtin.setUndefined();
    }
}

void retirePointerMetadata(se::Object *director) {
    // The old function-form bootstrap can still probe these installers. In
    // the metadata path, wait for the EventTouch reader before retiring them.
    if (!director || !metadataFacadeInstalled || !touchMethods.isObject()) return;
    if (nodeMethods.isObject()) retirePointerInstaller(director, "_installNodePointerMethods", nodeInstaller);
    if (transformMethods.isObject()) retirePointerInstaller(director, "_installPointerTransformMethods", transformInstaller);
    retirePointerInstaller(director, "_installPointerTouchMethods", touchMethodsInstaller);
}

bool installFacade(Object metadata) {
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    se::internal::jsToSeValue(isolate, metadata, &facade);
    Value source, processor, invoker, list, method, current, ignored;
    if (!get(metadata, "source", source) || !source->IsObject() || !get(metadata, "processor", processor) || !rawGet(processor, "callbacksInvoker", invoker) || !rawGet(source, "_pointerEventProcessorList", list) || !rawGet(list, "slice", method) || !rawCall(method, list, {}, current)) return false;
    const char* names[]{"addPointerEventProcessor", "removePointerEventProcessor", "_markListDirty", "onThrowException", "_updatePointerEventProcessorList", "_sortPointerEventProcessorList", "dispatchEvent"};
    const unsigned operations[]{0, 1, 2, 3, 6, 7, 11};
    for (unsigned i = 0; i < 3; ++i) {
        Value callback;
        if (!rawGet(invoker, "off", method) || !rawGet(source, names[i], callback) || !rawCall(method, invoker, {v8::Integer::NewFromUnsigned(isolate, i), callback, source}, ignored)) return false;
    }
    nativeCallbacks = true;
    for (unsigned i = 0; i < 7; ++i) {
        if (!makeFacadeMethod(operations[i], "", i < 2 || i == 6 ? 1 : 0, method) || !write(source.As<v8::Object>(), names[i], method)) return false;
    }
    Value ns, director, install;
    if (!context->Global()->Get(context, key("jsb")).ToLocal(&ns) || !rawGet(ns, "Director", director) || !rawGet(director, "_installInputPointerRoute", install)) return false;
    if (!install->IsNullOrUndefined()) {
        Value dispatch, onThrow;
        if (!rawGet(source, "dispatchEvent", dispatch) || !rawGet(source, "onThrowException", onThrow)) return false;
        se::Value route;
        se::internal::jsToSeValue(isolate, install, &route);
        if (route.isObject() && routeInstaller.isObject() && route.toObject()->strictEquals(routeInstaller.toObject())) {
            se::Value receiver, dispatchValue, throwValue;
            se::internal::jsToSeValue(isolate, source, &receiver);
            se::internal::jsToSeValue(isolate, dispatch, &dispatchValue);
            se::internal::jsToSeValue(isolate, onThrow, &throwValue);
            if (!configure_input_pointer_route(receiver, dispatchValue, throwValue)) return false;
        } else if (!rawCall(install, director, {source, dispatch, onThrow}, ignored)) {
            return false;
        }
    }
    const char* fields[]{"_inDispatchCount", "_isListDirty", "_pointerEventProcessorList", "_processorListToAdd", "_processorListToRemove"};
    for (unsigned i = 0; i < 5; ++i) {
        if (!makeFacadeMethod(i == 0 ? 4 : i == 1 ? 5
                                                  : i + 6,
                              "get", 0, method)) return false;
        // Use the actual Object.defineProperty, including user replacement.
        Value object, define;
        const auto descriptor = v8::Object::New(isolate);
        if (!descriptor->CreateDataProperty(context, key("configurable"), v8::True(isolate)).FromMaybe(false) || !descriptor->CreateDataProperty(context, key("get"), method).FromMaybe(false) || !context->Global()->Get(context, key("Object")).ToLocal(&object) || !rawGet(object, "defineProperty", define) || !rawCall(define, object, {source, key(fields[i]), descriptor}, ignored)) return false;
    }
    for (unsigned i = 0; i < 3; ++i) {
        Value callback;
        if (!rawGet(invoker, "on", method) || !rawGet(source, names[i], callback) || !rawCall(method, invoker, {v8::Integer::NewFromUnsigned(isolate, i), callback, source}, ignored)) return false;
    }
    // The snapshot is iterated after registration. Honor its actual iterator.
    Value iteratorKey, iterator, next;
    Object boxed;
    if (!current->ToObject(context).ToLocal(&boxed) || !boxed->Get(context, v8::Symbol::GetIterator(isolate)).ToLocal(&method) || !rawCall(method, current, {}, iterator)) return false;
    if (!iterator->IsObject()) {
        isolate->ThrowException(v8::Exception::TypeError(key("Pointer processor iterator is not an object")));
        return false;
    }
    if (!rawGet(iterator, "next", next)) return false;
    while (true) {
        Value step, done, value;
        if (!rawCall(next, iterator, {}, step)) return false;
        if (!step->IsObject()) {
            isolate->ThrowException(v8::Exception::TypeError(key("Pointer processor iterator result is not an object")));
            return false;
        }
        if (!rawGet(step, "done", done)) return false;
        if (done->BooleanValue(isolate)) break;
        if (!rawGet(step, "value", value)) return false;
        v8::TryCatch catcher(isolate);
        if (!rawGet(source, "addPointerEventProcessor", method) || !rawCall(method, source, {value}, ignored)) {
            if (!catcher.HasCaught()) return false;
            const auto error = catcher.Exception();
            catcher.Reset();
            // for-of closes on a body failure; the original throw wins over
            // an exception from the iterator's return getter or call.
            Value close;
            if (rawGet(iterator, "return", close) && !close->IsNullOrUndefined()) rawCall(close, iterator, {}, ignored);
            catcher.Reset();
            isolate->ThrowException(error);
            catcher.ReThrow();
            return false;
        }
    }
    se::Value host;
    se::internal::jsToSeValue(isolate, director, &host);
    if (host.isObject()) {
        metadataFacadeInstalled = true;
        retirePointerInstaller(host.toObject(), "_installInputPointerRoute", routeInstaller);
        retirePointerInstaller(host.toObject(), "_installPointerDispatcher", facadeInstaller);
        retirePointerMetadata(host.toObject());
    }
    return true;
}
} // namespace
bool invoke_native_pointer_dispatcher_method(Value receiver, Value method, const std::vector<Value>& arguments, Value& result, bool& handled) {
    handled = false;
    if (facadeMethodKey.IsEmpty()) return true;
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    const bool call = callBuiltin.isObject() && method->StrictEquals(callBuiltin.toObject()->_getJSObject());
    const auto selected = call ? receiver : method;
    if (!selected->IsFunction() || selected->IsProxy()) return true;
    Value operation;
    if (!selected.As<v8::Object>()->GetPrivate(context, facadeMethodKey.Get(isolate)).ToLocal(&operation)) return false;
    if (!operation->IsUint32()) return true;
    handled = true;
    const auto index = call ? 1U : 0U;
    const auto op = operation.As<v8::Uint32>()->Value();
    const bool argument = op == 0 || op == 1 || op == 11;
    if (!sourceCommand(op, argument && arguments.size() > index ? arguments[index] : undefined(), result)) return false;
    if (op < 4 || op == 6 || op == 7) result = undefined();
    return true;
}
bool refresh_native_pointer_location(Object prototype, Value previous, Value replacement) {
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    for (auto* methods : {&nodeMethods, &touchMethods}) {
        if (!methods->isObject()) continue;
        Value registered, expected;
        const auto table = methods->toObject()->_getJSObject();
        if (!get(table, methods == &nodeMethods ? "mousePrototype" : "prototype", registered) || !get(table, "location", expected)) return false;
        if (registered->StrictEquals(prototype) && expected->StrictEquals(previous) && !table->CreateDataProperty(context, key("location"), replacement).FromMaybe(false)) return false;
    }
    return true;
}
bool dispatch_script_pointer_event(const se::Value& value, bool& next) {
    se::AutoHandleScope scope;
    auto* isolate = v8::Isolate::GetCurrent();
    v8::TryCatch catcher(isolate);
    FailureScope failure;
    const bool ok = value.isObject() && dispatchScriptPointer(value, next);
    if (!ok && catcher.HasCaught()) {
        se::Value error, ignored;
        se::internal::jsToSeValue(isolate, catcher.Exception(), &error);
        catcher.Reset();
        call(5, v8::Object::New(isolate), error, ignored);
    } else if (!ok && !failure.reported) {
        se::Value error, ignored;
        se::internal::jsToSeValue(isolate, v8::Exception::TypeError(key("Native pointer dispatch failed")), &error);
        call(5, v8::Object::New(isolate), error, ignored);
    }
    return ok;
}
bool initialize_pointer_touch_view(cc::PointerEvent& event, se::Object* object) { return setTouchWorld(event, object); }
bool clean_native_pointer_processor(cc::Node* node, se::Object* processor, bool& handled) {
    handled = false;
    const auto receiver = processor->_getJSObject();
    if (!nativeMouseFields(receiver)) return false;
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    for (int i = 0; i < 2; ++i) {
        Value snapshot, descriptor, adapter, expected, clearDescriptor, clear;
        auto* isolate = v8::Isolate::GetCurrent();
        if (!dataField(receiver, i == 0 ? "capturingTarget" : "bubblingTarget", adapter)) return false;
        if (adapter->IsNull()) continue; // A cold processor has no listener adapters to clear.
        if (!receiver->GetPrivate(context, v8::Private::ForApi(isolate, key(i == 0 ? "cc.pointer.capture" : "cc.pointer.bubble"))).ToLocal(&snapshot) || !snapshot->IsArray() || !snapshot.As<v8::Object>()->Get(context, 0).ToLocal(&expected) || !receiver->GetOwnPropertyDescriptor(context, key(i == 0 ? "capturingTarget" : "bubblingTarget")).ToLocal(&descriptor) || !descriptor->IsObject() || !get(descriptor.As<v8::Object>(), "value", adapter) || !adapter->StrictEquals(expected) || !adapter->IsObject() || !adapter.As<v8::Object>()->GetOwnPropertyDescriptor(context, key("clear")).ToLocal(&clearDescriptor) || !clearDescriptor->IsObject() || !get(clearDescriptor.As<v8::Object>(), "value", clear) || !snapshot.As<v8::Object>()->Get(context, 1).ToLocal(&expected) || !clear->StrictEquals(expected)) return false;
    }
    // Custom fields/adapters retain their observable script cleanup path.
    const bool touchState = has_native_pointer_touch_fields(processor);
    auto* state = node->getRuntimeEventProcessor();
    if (touchState && has_legacy_dispatching_touch(node)) return false;
    if (state->getDispatchingTouch() && !touchMethods.isObject()) return false;
    for (const auto* name : {"shouldHandleEventTouch", "shouldHandleEventMouse", "_dispatchingTouch"}) {
        if (touchState && std::string(name) != "shouldHandleEventMouse") continue;
        Value descriptor, value, writable;
        if (!receiver->GetOwnPropertyDescriptor(context, key(name)).ToLocal(&descriptor) || !descriptor->IsObject() || !get(descriptor.As<v8::Object>(), "writable", writable) || !writable->IsTrue() || !get(descriptor.As<v8::Object>(), "value", value)) return false;
        if (std::string(name) != "shouldHandleEventMouse" && value->BooleanValue(v8::Isolate::GetCurrent())) return false;
    }
    handled = true;
    if (!state->destroyInput()) return false;
    auto* isolate = v8::Isolate::GetCurrent();
    if (!write(receiver, "shouldHandleEventMouse", v8::False(isolate))) return false;
    if (touchState) {
        state->setShouldHandleTouch(false);
        return true;
    }
    return write(receiver, "shouldHandleEventTouch", v8::False(isolate));
}
bool native_pointer_needs_script_route(cc::Node* node) {
    if (!node || !registry().hasNativeNode(node)) return false;
    const auto found = processors.find(node);
    if (found == processors.end()) return true;
    const auto contains = [&](unsigned list) {
        const auto& values = registry().list(list);
        return std::find(values.begin(), values.end(), found->second) != values.end();
    };
    return contains(2) || (!contains(0) && !contains(1));
}
bool register_pointer_dispatcher(se::Object* directorClass) {
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    facadeMethodKey.Reset(isolate, v8::Private::New(isolate, key("cc.pointer.facade-method")));
    Value function, prototype, method;
    if (!context->Global()->Get(context, key("Function")).ToLocal(&function) || !rawGet(function, "prototype", prototype) || !rawGet(prototype, "call", method)) return false;
    se::internal::jsToSeValue(isolate, method, &callBuiltin);
    Value reflect;
    if (!context->Global()->Get(context, key("Reflect")).ToLocal(&reflect) || !rawGet(reflect, "get", method)) return false;
    se::internal::jsToSeValue(isolate, method, &getBuiltin);
    if (!register_native_touch(directorClass)) return false;
    if (!register_native_touch_manager(directorClass)) return false;
    if (!register_pointer_touch_state(directorClass)) return false;
    cc::NodeEventProcessor::setPointerDelivery([](cc::Node* node, cc::PointerEvent& event) {
        se::AutoHandleScope scope;
        return deliverPointer(event, node);
    });
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        cc::NodeEventProcessor::setPointerDelivery(nullptr);
        registry().clear();
        callbacks.setUndefined();
        facade.setUndefined();
        commandBuiltin.setUndefined();
        facadeInstaller.setUndefined();
        routeInstaller.setUndefined();
        nodeInstaller.setUndefined();
        transformInstaller.setUndefined();
        touchMethodsInstaller.setUndefined();
        callBuiltin.setUndefined();
        getBuiltin.setUndefined();
        facadeMethodKey.Reset();
        nativeCallbacks = false;
        metadataFacadeInstalled = false;
        nodeMethods.setUndefined();
        transformMethods.setUndefined();
        touchMethods.setUndefined();
        touchEndValues.clear();
        for (int i = 0; i < 2; ++i) {
            if (mouseGetters[i].isObject()) mouseGetters[i].toObject()->unroot();
            if (mouseSetters[i].isObject()) mouseSetters[i].toObject()->unroot();
            mouseGetters[i].setUndefined();
            mouseSetters[i].setUndefined();
        }
    });
    if (!directorClass->defineFunction("_installPointerDispatcher", _SE(install)) || !directorClass->defineFunction("_installNodePointerMethods", _SE(installNodeMethods)) || !directorClass->defineFunction("_installPointerTransformMethods", _SE(installTransformMethods)) || !directorClass->defineFunction("_installPointerTouchMethods", _SE(installTouchMethods)) || !directorClass->defineFunction("_bindPointerMouseState", _SE(bindMouseState)) || !directorClass->defineFunction("_pointerDispatcher", _SE(command))) return false;
    if (!cc::bindings::registerLegacyBindingMethod(directorClass, "_bindPointerMouseState", bindMouseState)) return false;
    return directorClass->getProperty("_pointerDispatcher", &commandBuiltin) &&
           directorClass->getProperty("_installInputPointerRoute", &routeInstaller) &&
           directorClass->getProperty("_installNodePointerMethods", &nodeInstaller) &&
           directorClass->getProperty("_installPointerTransformMethods", &transformInstaller) &&
           directorClass->getProperty("_installPointerTouchMethods", &touchMethodsInstaller) &&
           directorClass->getProperty("_installPointerDispatcher", &facadeInstaller) && facadeInstaller.isObject() &&
           facadeInstaller.toObject()->_getJSObject()->DefineOwnProperty(context, key("length"), v8::Integer::New(isolate, 2), static_cast<v8::PropertyAttribute>(v8::ReadOnly | v8::DontEnum)).FromMaybe(false);
}
#else
bool native_pointer_needs_script_route(cc::Node*) { return false; }
bool register_pointer_dispatcher(se::Object*) { return false; }
bool clean_native_pointer_processor(cc::Node*, se::Object*, bool& handled) {
    handled = false;
    return true;
}
bool initialize_pointer_touch_view(cc::PointerEvent&, se::Object*) { return false; }
bool dispatch_script_pointer_event(const se::Value&, bool&) { return false; }
#endif
