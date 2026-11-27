/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/jsb_pointer_dispatcher.h"
#include "bindings/jswrapper/config.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <cmath>
    #include <map>
    #include "2d/framework/UITransform.h"
    #include "bindings/auto/jsb_2d_auto.h"
    #include "bindings/auto/jsb_scene_auto.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/jsb_conversions.h"
    #include "bindings/manual/jsb_node_events.h"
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
se::Value callbacks;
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
    return true;
}
SE_BIND_FUNC(installTransformMethods)
bool installTouchMethods(se::State& state) {
    if (state.args().size() != 1 || !state.args()[0].isObject()) return false;
    touchMethods.setObject(state.args()[0].toObject(), true);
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
    const auto peer = nodeObject(node);
    if (peer.IsEmpty()) return {};
    Value value;
    auto* isolate = v8::Isolate::GetCurrent();
    if (!peer->GetPrivate(isolate->GetCurrentContext(), v8::Private::ForApi(isolate, key("cc.node-input-processor"))).ToLocal(&value)) return {};
    return value->IsObject() ? value.As<v8::Object>() : Object();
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
    se::Value receiver;
    ScriptProcessor(cc::Node* node, se::Object* object) : NodePointerProcessor(node, registry()), receiver(object, true) { processors[node] = this; }
    ~ScriptProcessor() override { processors.erase(node()); }
    bool accepts(bool touch, bool& value) override {
        se::AutoHandleScope scope;
        if (touch && has_native_pointer_touch_fields(receiver.toObject())) {
            value = node()->getRuntimeEventProcessor()->shouldHandleTouch();
            return true;
        }
        Value flag;
        if (!get(receiver.toObject()->_getJSObject(), touch ? "shouldHandleEventTouch" : "shouldHandleEventMouse", flag)) return false;
        value = flag->BooleanValue(v8::Isolate::GetCurrent());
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
    if (state.args().size() != 1 || !state.args()[0].isObject() || !state.args()[0].toObject()->isFunction()) return false;
    callbacks.setObject(state.args()[0].toObject(), true);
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
bool command(se::State& state) {
    if (state.args().empty() || !state.args()[0].isNumber()) return false;
    auto* isolate = v8::Isolate::GetCurrent();
    v8::TryCatch catcher(isolate);
    FailureScope failure;
    const auto run = [&] {
        const auto op = state.args()[0].toUint32();
        if (op <= 1) {
            if (state.args().size() != 2) return false;
            auto* node = owner(state.args()[1]);
            if (!node) return false;
            auto found = processors.find(node);
            if (op == 0) {
                auto* value = found == processors.end() ? new ScriptProcessor(node, state.args()[1].toObject()) : found->second;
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
            state.rval().setInt32(registry().depth());
        } else if (op == 5) {
            state.rval().setBoolean(registry().dirty());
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
            state.rval().setObject(list);
            list->decRef();
        } else if (op == 11) {
            if (state.args().size() != 2 || !state.args()[1].isObject()) return false;
            bool next = true;
            if (!dispatchScriptPointer(state.args()[1], next)) return false;
            state.rval().setBoolean(next);
        } else
            return false;
        return true;
    };
    const bool result = run();
    if (!result && catcher.HasCaught()) {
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
SE_BIND_FUNC(command)
} // namespace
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
bool clean_native_pointer_processor(cc::Node* node, se::Object* processor) {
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
    if (!state->destroyInput()) return true; // Cancellation already reported the original script failure.
    auto* isolate = v8::Isolate::GetCurrent();
    if (!write(receiver, "shouldHandleEventMouse", v8::False(isolate))) return false;
    if (touchState) {
        state->setShouldHandleTouch(false);
        return true;
    }
    return write(receiver, "shouldHandleEventTouch", v8::False(isolate));
}
bool register_pointer_dispatcher(se::Object* directorClass) {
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
    return directorClass->defineFunction("_installPointerDispatcher", _SE(install)) && directorClass->defineFunction("_installNodePointerMethods", _SE(installNodeMethods)) && directorClass->defineFunction("_installPointerTransformMethods", _SE(installTransformMethods)) && directorClass->defineFunction("_installPointerTouchMethods", _SE(installTouchMethods)) && directorClass->defineFunction("_bindPointerMouseState", _SE(bindMouseState)) && directorClass->defineFunction("_pointerDispatcher", _SE(command));
}
#else
bool register_pointer_dispatcher(se::Object*) { return false; }
bool clean_native_pointer_processor(cc::Node*, se::Object*) { return false; }
bool initialize_pointer_touch_view(cc::PointerEvent&, se::Object*) { return false; }
bool dispatch_script_pointer_event(const se::Value&, bool&) { return false; }
#endif
