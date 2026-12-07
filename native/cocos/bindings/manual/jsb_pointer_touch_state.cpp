/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/jsb_pointer_touch_state.h"
#include "bindings/jswrapper/config.h"
#include "bindings/manual/NativeLegacyBinding.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <set>
    #include "bindings/auto/jsb_scene_auto.h"
    #include "bindings/jswrapper/MappingUtils.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/jsb_touch.h"
    #include "core/input/Touch.h"
    #include "core/input/TouchClaims.h"
    #include "core/scene-graph/Node.h"
    #include "core/scene-graph/NodeEventProcessor.h"

namespace {
using Object = v8::Local<v8::Object>;
using Value = v8::Local<v8::Value>;
using Claims = cc::input::TouchClaims;
using Change = Claims::Change;
using Operation = Claims::Operation;
se::Class* viewClass{nullptr};
se::Value viewNamespace;
se::Value getters[3], setters[3];
se::Value preventExtensionsMethod, reflectSetMethod;
const char* const fields[]{"claimedTouchIdList", "_dispatchingTouch", "shouldHandleEventTouch"};
v8::Local<v8::String> key(const char* text) { return v8::String::NewFromUtf8(v8::Isolate::GetCurrent(), text).ToLocalChecked(); }
v8::Local<v8::Private> privateKey(const char* text) { return v8::Private::ForApi(v8::Isolate::GetCurrent(), key(text)); }
bool get(Object object, const char* name, Value& value) { return object->Get(v8::Isolate::GetCurrent()->GetCurrentContext(), key(name)).ToLocal(&value); }
bool privateValue(Object object, const char* name, Value& value) { return object->GetPrivate(v8::Isolate::GetCurrent()->GetCurrentContext(), privateKey(name)).ToLocal(&value); }
Object peer(cc::Node* node) {
    auto* engine = se::ScriptEngine::getInstance();
    auto* object = engine->isValid() && !engine->isInCleanup() && !engine->isGarbageCollecting() && se::NativePtrToObjectMap::isValid()
                       ? se::NativePtrToObjectMap::findFirst(node)
                       : nullptr;
    return object ? object->_getJSObject() : Object();
}
cc::Node* owner(Object processor) {
    Value value;
    if (!get(processor, "_node", value) || !value->IsObject()) return nullptr;
    auto* object = se::internal::getPrivate(v8::Isolate::GetCurrent(), value);
    if (!object || (object->_getClass() != __jsb_cc_Node_class && object->_getClass() != __jsb_cc_Scene_class)) return nullptr;
    return static_cast<cc::Node*>(object->getPrivateData());
}
struct ClaimsView;
std::set<ClaimsView*> views;
std::set<cc::Node*> touchingNodes;
std::set<cc::Node*> boundNodes;
struct ClaimsView {
    Claims* claims;
    v8::Global<v8::Proxy> proxy;
    bool legacy{false};
    explicit ClaimsView(Claims* value) : claims(value) {
        claims->addRef();
        views.insert(this);
    }
    ~ClaimsView() {
        if (claims->view == this) {
            claims->view = nullptr;
            claims->publish = nullptr;
        }
        proxy.Reset();
        views.erase(this);
        claims->release();
    }
    Object target() { return proxy.IsEmpty() ? Object() : proxy.Get(v8::Isolate::GetCurrent())->GetTarget().As<v8::Object>(); }
};
bool finalizeView(se::State& state) {
    delete static_cast<ClaimsView*>(state.nativeThisObject());
    return true;
}
SE_BIND_FINALIZE_FUNC(finalizeView)
ClaimsView* view(const v8::FunctionCallbackInfo<v8::Value>& args) {
    auto* object = se::internal::getPrivate(args.GetIsolate(), args.Data());
    return object ? static_cast<ClaimsView*>(object->getPrivateData()) : nullptr;
}
bool index(Value property, uint32_t& value) {
    if (!property->IsString()) return false;
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    if (!property->Uint32Value(context).To(&value) || value == UINT32_MAX) return false;
    return property->StrictEquals(v8::Integer::NewFromUnsigned(isolate, value)->ToString(context).ToLocalChecked());
}
bool publish(Claims& claims, const Change& change) {
    auto& binding = *static_cast<ClaimsView*>(claims.view);
    auto target = binding.target();
    if (target.IsEmpty()) return true;
    if (binding.legacy) return false;
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    switch (change.operation) {
        case Operation::SET: return target->CreateDataProperty(context, change.index, v8::Number::New(isolate, change.value)).FromMaybe(false);
        case Operation::RESIZE: return target->DefineOwnProperty(context, key("length"), v8::Integer::NewFromUnsigned(isolate, change.index),
                                                                 static_cast<v8::PropertyAttribute>(v8::DontEnum | v8::DontDelete))
            .FromMaybe(false);
        case Operation::ERASE: return target->Delete(context, change.index).FromMaybe(false);
        case Operation::REMOVE:
            for (uint32_t i = change.index; i + 1 < claims.size(); ++i) {
                Value value;
                if (!target->Get(context, i + 1).ToLocal(&value) || !target->CreateDataProperty(context, i, value).FromMaybe(false)) return false;
            }
            return target->DefineOwnProperty(context, key("length"), v8::Integer::NewFromUnsigned(isolate, claims.size() - 1),
                                             static_cast<v8::PropertyAttribute>(v8::DontEnum | v8::DontDelete))
                .FromMaybe(false);
    }
    return false;
}
void set(const v8::FunctionCallbackInfo<v8::Value>& args) {
    auto* binding = view(args);
    if (!binding) return;
    const auto target = args[0].As<v8::Object>();
    const auto property = args[1].As<v8::Name>();
    auto* isolate = args.GetIsolate();
    const auto context = isolate->GetCurrentContext();
    uint32_t slot;
    if (!binding->legacy && index(property, slot) && !target->HasOwnProperty(context, slot).FromMaybe(false)) {
        auto parent = target->GetPrototype();
        while (parent->IsObject()) {
            auto object = parent.As<v8::Object>();
            Value descriptor;
            if (object->IsProxy() || !object->GetOwnPropertyDescriptor(context, property).ToLocal(&descriptor) || descriptor->IsObject()) {
                binding->legacy = true;
                break;
            }
            parent = object->GetPrototype();
        }
    }
    if (!binding->legacy && index(property, slot) && args[2]->IsNumber()) {
        args.GetReturnValue().Set(binding->claims->set(slot, args[2].As<v8::Number>()->Value()));
        return;
    }
    if (!binding->legacy && property->StrictEquals(key("length")) && args[2]->IsUint32()) {
        args.GetReturnValue().Set(binding->claims->resize(args[2].As<v8::Uint32>()->Value()));
        return;
    }
    if (index(property, slot) || property->StrictEquals(key("length"))) binding->legacy = true;
    Value values[]{target, property, args[2], args[3]}, result;
    if (reflectSetMethod.toObject()->_getJSObject().As<v8::Function>()->Call(context, v8::Undefined(isolate), 4, values).ToLocal(&result)) args.GetReturnValue().Set(result);
}
void erase(const v8::FunctionCallbackInfo<v8::Value>& args) {
    auto* binding = view(args);
    if (!binding) return;
    uint32_t slot;
    if (!binding->legacy && index(args[1], slot)) {
        args.GetReturnValue().Set(binding->claims->erase(slot));
        return;
    }
    const auto ok = args[0].As<v8::Object>()->Delete(args.GetIsolate()->GetCurrentContext(), args[1].As<v8::Name>());
    if (!ok.IsNothing()) args.GetReturnValue().Set(ok.FromJust());
}
void define(const v8::FunctionCallbackInfo<v8::Value>& args) {
    auto* binding = view(args);
    if (!binding) return;
    // Unusual descriptors are explicit user storage overrides. Keep the real
    // Array target and use the existing script adapter from this point on.
    binding->legacy = true;
    auto* isolate = args.GetIsolate();
    const auto context = isolate->GetCurrentContext();
    auto desc = args[2].As<v8::Object>();
    Value value, getter, setter;
    const auto has = [&](const char* name) { return desc->HasOwnProperty(context, key(name)).FromMaybe(false); };
    const bool accessor = has("get") || has("set");
    if (accessor) {
        if ((has("get") && !get(desc, "get", getter)) || (has("set") && !get(desc, "set", setter))) return;
    } else if (has("value") && !get(desc, "value", value))
        return;
    const auto apply = [&](v8::PropertyDescriptor& descriptor) {
        if (has("enumerable")) {
            Value flag;
            if (!get(desc, "enumerable", flag)) return;
            descriptor.set_enumerable(flag->IsTrue());
        }
        if (has("configurable")) {
            Value flag;
            if (!get(desc, "configurable", flag)) return;
            descriptor.set_configurable(flag->IsTrue());
        }
        const auto ok = args[0].As<v8::Object>()->DefineProperty(context, args[1].As<v8::Name>(), descriptor);
        if (!ok.IsNothing()) args.GetReturnValue().Set(ok.FromJust());
    };
    if (accessor) {
        v8::PropertyDescriptor descriptor(getter, setter);
        apply(descriptor);
    } else if (has("writable")) {
        Value flag;
        if (!get(desc, "writable", flag)) return;
        v8::PropertyDescriptor descriptor(value, flag->IsTrue());
        apply(descriptor);
    } else if (has("value")) {
        v8::PropertyDescriptor descriptor(value);
        apply(descriptor);
    } else {
        v8::PropertyDescriptor descriptor;
        apply(descriptor);
    }
}
void preventExtensions(const v8::FunctionCallbackInfo<v8::Value>& args) {
    auto* binding = view(args);
    if (!binding) return;
    binding->legacy = true;
    // Reflect.preventExtensions is a built-in; this only delivers an explicit
    // user request, never a native frame operation.
    const auto context = args.GetIsolate()->GetCurrentContext();
    Value target = args[0], result;
    if (preventExtensionsMethod.toObject()->_getJSObject().As<v8::Function>()->Call(context, v8::Undefined(args.GetIsolate()), 1, &target).ToLocal(&result)) args.GetReturnValue().Set(result);
}
void setPrototype(const v8::FunctionCallbackInfo<v8::Value>& args) {
    auto* binding = view(args);
    if (!binding) return;
    binding->legacy = true;
    const auto ok = args[0].As<v8::Object>()->SetPrototype(args.GetIsolate()->GetCurrentContext(), args[1]);
    if (!ok.IsNothing()) args.GetReturnValue().Set(ok.FromJust());
}
bool makeView(Claims* claims, Value& result) {
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    if (auto* existing = static_cast<ClaimsView*>(claims->view); existing && !existing->proxy.IsEmpty()) {
        result = existing->proxy.Get(isolate);
        return true;
    }
    auto target = v8::Array::New(isolate);
    if (!target->Set(context, key("length"), v8::Integer::NewFromUnsigned(isolate, claims->size())).FromMaybe(false)) return false;
    for (const auto& entry : claims->numbers())
        if (!target->CreateDataProperty(context, entry.first, v8::Number::New(isolate, entry.second)).FromMaybe(false)) return false;
    auto* controller = se::Object::createObjectWithClass(viewClass);
    auto* binding = new ClaimsView(claims);
    controller->setRawPrivateData(binding);
    se::Value retained(controller, true);
    auto handler = v8::Object::New(isolate);
    for (const auto& entry : {std::pair{"set", set}, {"deleteProperty", erase}, {"defineProperty", define}, {"preventExtensions", preventExtensions}, {"setPrototypeOf", setPrototype}}) {
        auto function = v8::Function::New(context, entry.second, controller->_getJSObject()).ToLocalChecked();
        if (!handler->CreateDataProperty(context, key(entry.first), function).FromMaybe(false)) return false;
    }
    v8::Local<v8::Proxy> proxy;
    if (!v8::Proxy::New(context, target, handler).ToLocal(&proxy)) return false;
    binding->proxy.Reset(isolate, proxy);
    binding->proxy.SetWeak();
    claims->view = binding;
    claims->publish = publish;
    result = proxy;
    return true;
}
void changedTouch(cc::Node* node, cc::input::Touch* touch) {
    if (touch)
        touchingNodes.insert(node);
    else
        touchingNodes.erase(node);
    const auto object = peer(node);
    if (object.IsEmpty()) return;
    se::AutoHandleScope scope;
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    object->DeletePrivate(context, privateKey("cc.touch.legacy")).FromMaybe(false);
    auto* wrapper = touch ? se::NativePtrToObjectMap::findFirst(touch) : nullptr;
    object->SetPrivate(context, privateKey("cc.touch.peer"), wrapper ? Value(wrapper->_getJSObject()) : Value(v8::Null(isolate))).FromMaybe(false);
}
void fieldGet(const v8::FunctionCallbackInfo<v8::Value>& args) {
    auto* node = owner(args.This());
    if (!node) return;
    auto* input = node->getRuntimeEventProcessor();
    const auto context = args.GetIsolate()->GetCurrentContext();
    const int field = args.Data().As<v8::Int32>()->Value();
    Value value;
    if (field == 0) {
        if (!privateValue(args.This(), "cc.claims.override", value)) return;
        if (value->IsArray()) {
            if (value.As<v8::Array>()->Get(context, 0).ToLocal(&value)) args.GetReturnValue().Set(value);
            return;
        }
        if (!makeView(input->getTouchClaims(), value)) return;
        args.This()->SetPrivate(context, privateKey("cc.claims.view"), value).FromMaybe(false);
        args.GetReturnValue().Set(value);
    } else if (field == 1) {
        const auto object = peer(node);
        if (!object.IsEmpty() && privateValue(object, "cc.touch.legacy", value) && value->IsArray()) {
            if (value.As<v8::Array>()->Get(context, 0).ToLocal(&value)) args.GetReturnValue().Set(value);
            return;
        }
        se::Value touch;
        if (!native_touch_to_se(input->getDispatchingTouch(), touch)) return;
        se::internal::seToJsValue(args.GetIsolate(), touch, &value);
        if (!object.IsEmpty()) object->SetPrivate(context, privateKey("cc.touch.peer"), value).FromMaybe(false);
        args.GetReturnValue().Set(value);
    } else
        args.GetReturnValue().Set(input->shouldHandleTouch());
}
void fieldSet(const v8::FunctionCallbackInfo<v8::Value>& args) {
    if (!args.Length()) return;
    auto* node = owner(args.This());
    if (!node) return;
    auto* input = node->getRuntimeEventProcessor();
    auto* isolate = args.GetIsolate();
    const auto context = isolate->GetCurrentContext();
    const int field = args.Data().As<v8::Int32>()->Value();
    if (field == 0) {
        auto* binding = static_cast<ClaimsView*>(input->getTouchClaims()->view);
        if (binding && !binding->proxy.IsEmpty() && args[0]->StrictEquals(binding->proxy.Get(isolate))) {
            args.This()->DeletePrivate(context, privateKey("cc.claims.override")).FromMaybe(false);
            return;
        }
        const auto stored = v8::Array::New(isolate, 1);
        stored->CreateDataProperty(context, 0, args[0]).FromMaybe(false);
        args.This()->SetPrivate(context, privateKey("cc.claims.override"), stored).FromMaybe(false);
    } else if (field == 1) {
        auto* wrapper = args[0]->IsObject() ? se::internal::getPrivate(isolate, args[0]) : nullptr;
        auto* touch = get_native_touch(wrapper);
        input->setDispatchingTouch(touch);
        const auto object = peer(node);
        if (object.IsEmpty()) return;
        if (touch || args[0]->IsNull()) {
            object->DeletePrivate(context, privateKey("cc.touch.legacy")).FromMaybe(false);
            object->SetPrivate(context, privateKey("cc.touch.peer"), args[0]).FromMaybe(false);
        } else {
            const auto stored = v8::Array::New(isolate, 1);
            stored->CreateDataProperty(context, 0, args[0]).FromMaybe(false);
            object->SetPrivate(context, privateKey("cc.touch.legacy"), stored).FromMaybe(false);
        }
    } else
        input->setShouldHandleTouch(args[0]->BooleanValue(isolate));
}
bool bind(se::State& state) {
    if (state.args().size() != 1 || !state.args()[0].isObject()) return false;
    auto object = state.args()[0].toObject()->_getJSObject();
    auto* node = owner(object);
    if (!node) return false;
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    // Only replace the ordinary fields initialized by the shared constructor.
    // Prototype setters or non-default constructor state retain their adapter.
    for (int i = 0; i < 3; ++i) {
        Value desc, value, writable, configurable;
        if (!object->GetOwnPropertyDescriptor(context, key(fields[i])).ToLocal(&desc) || !desc->IsObject() || !get(desc.As<v8::Object>(), "value", value) || !get(desc.As<v8::Object>(), "writable", writable) || !writable->IsTrue() || !get(desc.As<v8::Object>(), "configurable", configurable) || !configurable->IsTrue()) return true;
        if ((i == 0 && (!value->IsArray() || value.As<v8::Array>()->Length() != 0)) || (i == 1 && !value->IsNull()) || (i == 2 && !value->IsFalse())) return true;
    }
    for (int i = 0; i < 3; ++i) {
        v8::PropertyDescriptor descriptor(getters[i].toObject()->_getJSObject(), setters[i].toObject()->_getJSObject());
        descriptor.set_configurable(true);
        descriptor.set_enumerable(true);
        if (!object->DefineProperty(context, key(fields[i]), descriptor).FromMaybe(false)) return false;
    }
    // The processor destructor removes the weak entry even if no field has
    // been read and no listener has ever been installed on this node.
    node->getRuntimeEventProcessor();
    boundNodes.insert(node);
    return true;
}
SE_BIND_FUNC(bind)
} // namespace
bool has_native_pointer_touch_fields(se::Object* processor) {
    const auto object = processor->_getJSObject();
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    for (int i = 0; i < 3; ++i) {
        Value desc, getter, setter;
        if (!getters[i].isObject() || !object->GetOwnPropertyDescriptor(context, key(fields[i])).ToLocal(&desc) || !desc->IsObject() || !get(desc.As<v8::Object>(), "get", getter) || !get(desc.As<v8::Object>(), "set", setter) || !getter->StrictEquals(getters[i].toObject()->_getJSObject()) || !setter->StrictEquals(setters[i].toObject()->_getJSObject())) return false;
    }
    return true;
}
bool uses_native_touch_claims(se::Object* processor) {
    if (!has_native_pointer_touch_fields(processor)) return false;
    Value override;
    if (!privateValue(processor->_getJSObject(), "cc.claims.override", override) || override->IsArray()) return false;
    auto* node = owner(processor->_getJSObject());
    if (!node) return false;
    auto* claims = node->getRuntimeEventProcessor()->getTouchClaims();
    auto* binding = static_cast<ClaimsView*>(claims->view);
    if (binding && !binding->legacy && !binding->proxy.IsEmpty() && claims->numbers().size() != claims->size()) {
        auto target = binding->target();
        auto parent = target->GetPrototype();
        const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
        while (parent->IsObject()) {
            auto object = parent.As<v8::Object>();
            if (object->IsProxy()) {
                binding->legacy = true;
                break;
            }
            v8::Local<v8::Array> names;
            if (!object->GetOwnPropertyNames(context).ToLocal(&names)) {
                binding->legacy = true;
                break;
            }
            for (uint32_t i = 0; i < names->Length(); ++i) {
                Value name;
                uint32_t slot;
                if (!names->Get(context, i).ToLocal(&name)) {
                    binding->legacy = true;
                    break;
                }
                if (index(name, slot) && slot < claims->size() && !target->HasOwnProperty(context, slot).FromMaybe(false)) {
                    binding->legacy = true;
                    break;
                }
            }
            if (binding->legacy) break;
            parent = object->GetPrototype();
        }
    }
    return !binding || !binding->legacy;
}
bool has_legacy_dispatching_touch(cc::Node* node) {
    const auto object = peer(node);
    Value stored, value;
    return !object.IsEmpty() && privateValue(object, "cc.touch.legacy", stored) && stored->IsArray() && stored.As<v8::Array>()->Get(v8::Isolate::GetCurrent()->GetCurrentContext(), 0).ToLocal(&value) && value->BooleanValue(v8::Isolate::GetCurrent());
}
void retain_pointer_touch_peer(cc::Node* node) {
    if (auto* input = node->getRuntimeEventProcessor(false)) changedTouch(node, input->getDispatchingTouch());
}
bool register_pointer_touch_state(se::Object* directorClass) {
    se::HandleObject privateNamespace(se::Object::createPlainObject());
    if (!privateNamespace) return false;
    viewNamespace.setObject(privateNamespace.get(), true);
    viewClass = se::Class::create("_TouchClaimsView", viewNamespace.toObject(), nullptr, nullptr);
    viewClass->defineFinalizeFunction(_SE(finalizeView));
    if (!viewClass->install()) return false;
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    Value reflect, method;
    if (!get(context->Global(), "Reflect", reflect) || !get(reflect.As<v8::Object>(), "preventExtensions", method)) return false;
    se::internal::jsToSeValue(isolate, method, &preventExtensionsMethod);
    if (!get(reflect.As<v8::Object>(), "set", method)) return false;
    se::internal::jsToSeValue(isolate, method, &reflectSetMethod);
    for (int i = 0; i < 3; ++i) {
        se::internal::jsToSeValue(isolate, v8::Function::New(context, fieldGet, v8::Int32::New(isolate, i)).ToLocalChecked(), &getters[i]);
        se::internal::jsToSeValue(isolate, v8::Function::New(context, fieldSet, v8::Int32::New(isolate, i)).ToLocalChecked(), &setters[i]);
    }
    cc::NodeEventProcessor::setTouchObserver(changedTouch, [](cc::Node* node) { touchingNodes.erase(node); boundNodes.erase(node); });
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        cc::NodeEventProcessor::setTouchObserver(nullptr);
        for (auto* binding : views) {
            if (binding->claims->view == binding) {
                binding->claims->view = nullptr;
                binding->claims->publish = nullptr;
            }
            binding->proxy.Reset();
        }
        const auto clear = [](cc::Node* node) {
            if (auto* input = node->getRuntimeEventProcessor(false)) {
                input->setDispatchingTouch(nullptr);
                input->setShouldHandleTouch(false);
                if (auto* claims = input->peekTouchClaims()) claims->resize(0);
            }
        };
        for (auto* node : boundNodes) clear(node);
        for (auto* node : touchingNodes) clear(node);
        touchingNodes.clear();
        boundNodes.clear();
        for (int i = 0; i < 3; ++i) {
            getters[i].setUndefined();
            setters[i].setUndefined();
        }
        preventExtensionsMethod.setUndefined();
        reflectSetMethod.setUndefined();
        viewNamespace.setUndefined();
        viewClass = nullptr;
    });
    return directorClass->defineFunction("_bindPointerTouchState", _SE(bind)) && cc::bindings::registerLegacyBindingMethod(directorClass, "_bindPointerTouchState", bind);
}
#else
bool register_pointer_touch_state(se::Object*) { return true; }
bool has_native_pointer_touch_fields(se::Object*) { return false; }
bool uses_native_touch_claims(se::Object*) { return false; }
bool has_legacy_dispatching_touch(cc::Node*) { return false; }
void retain_pointer_touch_peer(cc::Node*) {}
#endif
