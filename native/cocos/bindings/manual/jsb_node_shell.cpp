/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/jsb_node_shell.h"
#include "bindings/jswrapper/config.h"
#include "bindings/manual/NativeComponentQuery.h"
#include "bindings/manual/NativeComponentOwnership.h"
#include "bindings/manual/NativeNodeRuntime.h"
#include "bindings/manual/jsb_node_events.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include "bindings/auto/jsb_scene_auto.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativeComponentMount.h"
    #include "bindings/manual/NativeEventScope.h"
    #include "bindings/manual/jsb_conversions.h"
    #include "bindings/manual/jsb_pointer_dispatcher.h"
    #include "core/Director.h"
    #include "core/scene-graph/Node.h"
    #include "core/scene-graph/NodeEventProcessor.h"
    #include "core/scene-graph/Scene.h"

namespace cc::bindings {
namespace {
const char* const runtimeFields[]{"_eventProcessor", "_uiProps", "_lpos", "_lrot", "_lscale", "_euler",
                                  "_sharedUint32Arr", "_sharedInt32Arr", "_sharedUint8Arr", "_sharedFloat32Arr"};
std::vector<se::Value> runtimeGetters;
se::Value defaultOrderMethod;
se::Value orderCallback;
se::Value nativeDestructMethod, fieldDestructMethod, processorDestructMethod, legacyProcessorDestruct, hookCallback;
se::Value hoveredPeer;
bool nativeCleanup{false};
void (*installListeners)(Node*){nullptr};

// A view can refer back to its Node. Use a weak key so the state does
// not keep an otherwise unreachable Node and its graph alive.
struct NodeShellState {
    se::Value map;
    se::Value get;
    se::Value set;
    se::Value create;
    se::Value reflectGet;
    se::Value descriptor;
    se::Value assign;
    se::Value isExtensible;

    bool initialize() {
        auto *global = se::ScriptEngine::getInstance()->getGlobalObject();
        se::Value weakMap, object, reflect;
        if (!global->getProperty("WeakMap", &weakMap) || !weakMap.isObject() ||
            !global->getProperty("Object", &object) || !object.isObject() ||
            !global->getProperty("Reflect", &reflect) || !reflect.isObject() ||
            !reflect.toObject()->getProperty("get", &reflectGet) || !reflectGet.isObject() ||
            !object.toObject()->getProperty("getOwnPropertyDescriptor", &descriptor) || !descriptor.isObject() ||
            !object.toObject()->getProperty("assign", &assign) || !assign.isObject() ||
            !object.toObject()->getProperty("isExtensible", &isExtensible) || !isExtensible.isObject() ||
            !object.toObject()->getProperty("create", &create) || !create.isObject()) return false;
        se::HandleObject storage(se::Object::createObjectWithConstructor(weakMap.toObject()));
        if (!storage || !storage->getProperty("get", &get) || !storage->getProperty("set", &set)) return false;
        map.setObject(storage, true);
        return true;
    }

    bool read(se::Object *owner, const char *name, se::Value &value) const {
        value.setUndefined();
        se::Value fields;
        if (!map.isObject()) return true;
        return get.toObject()->call({se::Value(owner)}, map.toObject(), &fields) &&
               (!fields.isObject() || readField(fields.toObject(), name, value));
    }

    bool write(se::Object *owner, const char *name, const se::Value &value) const {
        const se::Value target(owner);
        se::Value fields;
        if (!get.toObject()->call({target}, map.toObject(), &fields)) return false;
        if (!fields.isObject() && (!createTable(fields) || !set.toObject()->call({target, fields}, map.toObject()))) return false;
        return fields.toObject()->defineOwnProperty(name, value);
    }

    bool createTable(se::Value &table) const {
        return create.toObject()->call({se::Value::Null}, nullptr, &table) && table.isObject();
    }

    static bool readField(se::Object *fields, const char *name, se::Value &value) {
        // These tables have null prototypes and only contain own data properties.
        fields->getProperty(name, &value);
        return true;
    }
};
NodeShellState shell;

v8::Local<v8::String> key(const char* name) {
    return v8::String::NewFromUtf8(v8::Isolate::GetCurrent(), name, v8::NewStringType::kInternalized).ToLocalChecked();
}
v8::Local<v8::Private> privateKey(const char* name) { return v8::Private::ForApi(v8::Isolate::GetCurrent(), key(name)); }
v8::Local<v8::Value> jsValue(const se::Value& value) {
    auto* isolate = v8::Isolate::GetCurrent();
    v8::Local<v8::Value> result;
    se::internal::seToJsValue(isolate, value, &result);
    return result;
}
bool reportShellError(v8::Local<v8::Value> error) {
    auto* isolate = v8::Isolate::GetCurrent();
    se::HandleObject envelope(se::Object::createPlainObject());
    if (!envelope->_getJSObject()->CreateDataProperty(isolate->GetCurrentContext(), key("error"), error).FromMaybe(false)) return false;
    capture_native_event_error(envelope.get());
    return false;
}
bool reportReadOnlyView() {
    return reportShellError(v8::Exception::TypeError(key("Native Node hierarchy view is not writable")));
}
bool reportCaught(v8::TryCatch& catcher) {
    if (catcher.HasCaught()) {
        const auto error = catcher.Exception();
        catcher.Reset();
        reportShellError(error);
    } else {
        reportReadOnlyView();
    }
    if (catcher.HasCaught()) catcher.ReThrow();
    return false;
}
bool reportChildrenWriteFailure(const se::Value &array, uint32_t index, bool writingLength, v8::TryCatch &catcher) {
    if (!catcher.HasCaught()) {
        se::Value descriptor, writable, length, extensible;
        if ((writingLength || (shell.isExtensible.toObject()->call({array}, nullptr, &extensible) &&
                               extensible.isBoolean() && extensible.toBoolean())) &&
            shell.descriptor.toObject()->call({array, se::Value("length")}, nullptr, &descriptor) &&
            descriptor.isObject() && descriptor.toObject()->getProperty("writable", &writable) &&
            writable.isBoolean() && !writable.toBoolean() && descriptor.toObject()->getProperty("value", &length) &&
            (writingLength || index >= length.toUint32())) {
            // se can report a rejected index definition without raising the
            // array-length error. A strict write to the read-only length raises it.
            se::HandleObject source(se::Object::createPlainObject());
            if (source && source->defineOwnProperty("length", length)) {
                shell.assign.toObject()->call({array, se::Value(source)}, nullptr);
            }
        }
    }
    return reportCaught(catcher);
}
se::Object* wrapper(Node* node) {
    const auto* engine = se::ScriptEngine::getInstance();
    return node && se::NativePtrToObjectMap::isValid() && !engine->isInCleanup() && !engine->isGarbageCollecting()
               ? se::NativePtrToObjectMap::findFirst(node)
               : nullptr;
}
bool ensureChildren(se::Object *owner, se::Value &value) {
    if (!shell.read(owner, "children", value)) return false;
    if (value.isObject()) return true;
    se::HandleObject array(se::Object::createArrayObject(0));
    if (!array) return false;
    value.setObject(array);
    return shell.write(owner, "children", value);
}
void setNodeReference(se::Object* owner, const char* name, Node* node) {
    se::Value value;
    native_ptr_to_seval(node, &value);
    auto* isolate = v8::Isolate::GetCurrent();
    v8::TryCatch catcher(isolate);
    if (!owner->_getJSObject()->CreateDataProperty(isolate->GetCurrentContext(), key(name), jsValue(value)).FromMaybe(false)) reportCaught(catcher);
}
bool getChildrenView(se::State& state) {
    auto* node = static_cast<Node*>(state.nativeThisObject());
    if (!node || !state.args().empty()) return false;
    auto *owner = state.thisObject();
    if (!shell.read(owner, "children", state.rval())) return false;
    if (state.rval().isObject() || state.rval().isNull()) return true;
    if (!ensureChildren(owner, state.rval())) return false;
    synchronizeNativeChildren(node);
    return true;
}
SE_BIND_FUNC(getChildrenView)
bool setChildrenView(se::State& state) {
    if (!state.nativeThisObject() || state.args().size() != 1 || (!state.args()[0].isNull() && (!state.args()[0].isObject() || !state.args()[0].toObject()->isArray()))) return false;
    return shell.write(state.thisObject(), "children", state.args()[0]) &&
           shell.write(state.thisObject(), "pending", state.args()[0]);
}
SE_BIND_FUNC(setChildrenView)
bool rememberProcessor(se::State& state) {
    if (state.args().size() != 1 || !state.args()[0].isObject()) return false;
    return shell.write(state.thisObject(), "processor", state.args()[0]);
}
SE_BIND_FUNC(rememberProcessor)
bool rememberViews(se::State& state) {
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    const auto owner = state.thisObject()->_getJSObject();
    auto table = v8::Object::New(isolate);
    for (auto* name : runtimeFields) {
        v8::Local<v8::Value> descriptor;
        if (!owner->GetOwnPropertyDescriptor(context, key(name)).ToLocal(&descriptor)) return false;
        v8::Local<v8::Value> getter;
        if (descriptor->IsObject() && descriptor.As<v8::Object>()->Get(context, key("get")).ToLocal(&getter) && getter->IsFunction())
            table->CreateDataProperty(context, key(name), descriptor).Check();
    }
    return owner->SetPrivate(context, privateKey("cc.node-runtime-views"), table).FromMaybe(false);
}
SE_BIND_FUNC(rememberViews)
bool shellState(se::State& state) {
    if (state.args().empty() || !state.args()[0].isNumber() || state.args().size() > 2) return false;
    auto *owner = state.thisObject();
    se::Value stored;
    if (!shell.read(owner, "state", stored)) return false;
    const auto index = std::to_string(state.args()[0].toUint32());
    if (state.args().size() == 1) {
        return !stored.isObject() || shell.reflectGet.toObject()->call({stored, se::Value(index)}, nullptr, &state.rval());
    }
    if (!stored.isObject()) {
        se::HandleObject table(se::Object::createPlainObject());
        if (!table) return false;
        stored.setObject(table);
        if (!shell.write(owner, "state", stored)) return false;
    }
    return stored.toObject()->defineOwnProperty(index.c_str(), state.args()[1]);
}
SE_BIND_FUNC(shellState)
bool hoveredNode(se::State& state) {
    auto& input = Director::getInstance()->getPointerEvents();
    if (state.args().empty()) {
        return nativevalue_to_se(input.hovered(), state.rval());
    }
    if (state.args().size() != 1) return false;
    const auto& value = state.args()[0];
    if (value.isNull())
        input.setHovered(nullptr);
    else if (value.isObject() && (value.toObject()->_getClass() == __jsb_cc_Node_class || value.toObject()->_getClass() == __jsb_cc_Scene_class))
        input.setHovered(static_cast<Node*>(value.toObject()->getPrivateData()));
    else
        return false;
    return true;
}
SE_BIND_FUNC(hoveredNode)
bool invokeHook(v8::Local<v8::Object> receiver, v8::Local<v8::Value> method, bool argument = false) {
    se::Value target, callback, result;
    auto* isolate = v8::Isolate::GetCurrent();
    se::internal::jsToSeValue(isolate, receiver, &target);
    se::internal::jsToSeValue(isolate, method, &callback);
    return hookCallback.toObject()->call({target, callback, se::Value(argument)}, nullptr, &result) && result.isBoolean() && result.toBoolean();
}
bool ownedRuntimeAccessor(v8::Local<v8::Object> owner, v8::Local<v8::String> name, v8::Local<v8::Object> descriptor) {
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    v8::Local<v8::Value> getter, getterDescriptor;
    if (!descriptor->GetOwnPropertyDescriptor(context, key("get")).ToLocal(&getterDescriptor) || !getterDescriptor->IsObject() || !descriptor->Get(context, key("get")).ToLocal(&getter) || !getter->IsFunction()) return false;
    for (size_t i = 0; i < runtimeGetters.size(); ++i) {
        if (name->StrictEquals(key(runtimeFields[i])) && getter->StrictEquals(runtimeGetters[i].toObject()->_getJSObject())) return true;
    }
    v8::Local<v8::Value> table, entry, original;
    return owner->GetPrivate(context, privateKey("cc.node-runtime-views")).ToLocal(&table) && table->IsObject() && table.As<v8::Object>()->Get(context, name).ToLocal(&entry) && entry->IsObject() && entry.As<v8::Object>()->Get(context, key("get")).ToLocal(&original) && getter->StrictEquals(original);
}
bool resetFields(Node* node) {
    auto* peer = wrapper(node);
    if (!peer) return true;
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    v8::TryCatch catcher(isolate);
    const auto owner = peer->_getJSObject();
    v8::Local<v8::Value> ctorValue, cached;
    if (!owner->Get(context, key("constructor")).ToLocal(&ctorValue)) return reportCaught(catcher);
    if (!ctorValue->IsObject()) return reportReadOnlyView();
    const auto ctor = ctorValue.As<v8::Object>();
    v8::Local<v8::Value> customDescriptor;
    if (!ctor->GetOwnPropertyDescriptor(context, key("__destruct__")).ToLocal(&customDescriptor)) return reportCaught(catcher);
    if (customDescriptor->IsObject()) {
        v8::Local<v8::Value> custom;
        if (!ctor->Get(context, key("__destruct__")).ToLocal(&custom)) return reportCaught(catcher);
        return invokeHook(owner, custom, true);
    }
    if (!ctor->GetPrivate(context, privateKey("cc.node-destruct-rules")).ToLocal(&cached)) return reportCaught(catcher);
    if (!cached->IsObject()) {
        const auto rules = v8::Object::New(isolate);
        v8::Local<v8::Array> names;
        if (!owner->GetOwnPropertyNames(context, static_cast<v8::PropertyFilter>(v8::ONLY_ENUMERABLE | v8::SKIP_SYMBOLS)).ToLocal(&names)) return reportCaught(catcher);
        for (uint32_t i = 0; i < names->Length(); ++i) {
            v8::Local<v8::Value> name, descriptor, value;
            if (!names->Get(context, i).ToLocal(&name)) return reportCaught(catcher);
            if (!name->IsString()) {
                v8::Local<v8::String> text;
                if (!name->ToString(context).ToLocal(&text)) return reportCaught(catcher);
                name = text;
            }
            if (name->StrictEquals(key("_id"))) continue;
            if (!owner->GetOwnPropertyDescriptor(context, name.As<v8::String>()).ToLocal(&descriptor) || !descriptor->IsObject()) return reportCaught(catcher);
            int kind = 0;
            if (!ownedRuntimeAccessor(owner, name.As<v8::String>(), descriptor.As<v8::Object>())) {
                if (!owner->Get(context, name).ToLocal(&value)) return reportCaught(catcher);
                if (value->IsString())
                    kind = 1;
                else if (!value->IsObject() && !value->IsNull())
                    continue;
            }
            rules->CreateDataProperty(context, name.As<v8::String>(), v8::Integer::New(isolate, kind)).Check();
        }
        // Preserve explicit cleanup metadata without running the serializer.
        v8::Local<v8::Value> tag, props, attrs;
        if (!ctor->GetOwnPropertyDescriptor(context, key("__ctors__")).ToLocal(&tag)) return reportCaught(catcher);
        if (tag->IsObject() && ctor->Get(context, key("__props__")).ToLocal(&props) && props->IsArray() && ctor->Get(context, key("__attrs__")).ToLocal(&attrs) && attrs->IsObject()) {
            for (uint32_t i = 0; i < props.As<v8::Array>()->Length(); ++i) {
                v8::Local<v8::Value> name, value;
                if (!props.As<v8::Array>()->Get(context, i).ToLocal(&name) || !name->IsString()) continue;
                if (name->StrictEquals(key("_id"))) continue;
                bool present = false;
                auto current = attrs.As<v8::Object>();
                while (!current.IsEmpty()) {
                    v8::Local<v8::Value> descriptor;
                    if (!current->GetOwnPropertyDescriptor(context, name.As<v8::String>()).ToLocal(&descriptor)) return reportCaught(catcher);
                    if (descriptor->IsObject()) {
                        present = true;
                        break;
                    }
                    const auto parent = current->GetPrototype();
                    if (parent.IsEmpty()) return reportCaught(catcher);
                    current = parent->IsObject() ? parent.As<v8::Object>() : v8::Local<v8::Object>();
                }
                if (!present) continue;
                if (!attrs.As<v8::Object>()->Get(context, name).ToLocal(&value)) return reportCaught(catcher);
                const int kind = value->IsString() ? 1 : value->IsUndefined()               ? 2
                                                     : value->IsObject() || value->IsNull() ? 0
                                                                                            : -1;
                if (kind >= 0) rules->CreateDataProperty(context, name.As<v8::String>(), v8::Integer::New(isolate, kind)).Check();
            }
        }
        if (catcher.HasCaught()) return reportCaught(catcher);
        cached = rules;
        ctor->SetPrivate(context, privateKey("cc.node-destruct-rules"), rules).Check();
    }
    v8::Local<v8::Array> names;
    if (!cached.As<v8::Object>()->GetOwnPropertyNames(context).ToLocal(&names)) return reportCaught(catcher);
    for (uint32_t i = 0; i < names->Length(); ++i) {
        v8::Local<v8::Value> name, kind, descriptor;
        if (!names->Get(context, i).ToLocal(&name)) return reportCaught(catcher);
        if (!name->IsString()) {
            v8::Local<v8::String> text;
            if (!name->ToString(context).ToLocal(&text)) return reportCaught(catcher);
            name = text;
        }
        if (!cached.As<v8::Object>()->Get(context, name).ToLocal(&kind) || !owner->GetOwnPropertyDescriptor(context, name.As<v8::String>()).ToLocal(&descriptor)) return reportCaught(catcher);
        const auto value = kind.As<v8::Int32>()->Value() == 1   ? v8::Local<v8::Value>(key(""))
                           : kind.As<v8::Int32>()->Value() == 2 ? v8::Local<v8::Value>(v8::Undefined(isolate))
                                                                : v8::Local<v8::Value>(v8::Null(isolate));
        if (descriptor->IsObject() && ownedRuntimeAccessor(owner, name.As<v8::String>(), descriptor.As<v8::Object>())) {
            // Existing transform-view setters ignore null. Cold views can stay
            // lazy without constructing an input processor merely to destroy it.
            if (name->StrictEquals(key("_lpos")) || name->StrictEquals(key("_lrot")) || name->StrictEquals(key("_lscale"))) continue;
            owner->CreateDataProperty(context, name.As<v8::String>(), value).Check();
        } else {
            v8::Local<v8::Value> writable;
            if (descriptor->IsObject() && descriptor.As<v8::Object>()->Get(context, key("writable")).ToLocal(&writable) && writable->IsBoolean()) {
                if (writable->IsTrue()) {
                    v8::Local<v8::Value> enumerable, configurable;
                    if (!descriptor.As<v8::Object>()->Get(context, key("enumerable")).ToLocal(&enumerable) || !descriptor.As<v8::Object>()->Get(context, key("configurable")).ToLocal(&configurable)) return reportCaught(catcher);
                    const auto attributes = static_cast<v8::PropertyAttribute>((enumerable->IsTrue() ? 0 : v8::DontEnum) | (configurable->IsTrue() ? 0 : v8::DontDelete));
                    if (!owner->DefineOwnProperty(context, name.As<v8::String>(), value, attributes).FromMaybe(false) && catcher.HasCaught()) return reportCaught(catcher);
                }
            } else if (!owner->Set(context, name, value).FromMaybe(false) && catcher.HasCaught())
                return reportCaught(catcher);
        }
    }
    #if defined(CC_NATIVE_COMPONENT_API)
    // The live component list is projected by an inherited accessor. Web
    // resets its own list field to null when the default destruct completes.
    const auto field = key("_components");
    bool hasOwn;
    if (!owner->HasOwnProperty(context, field).To(&hasOwn)) return reportCaught(catcher);
    if (!hasOwn && !owner->CreateDataProperty(context, field, v8::Null(isolate)).FromMaybe(false) && catcher.HasCaught()) return reportCaught(catcher);
    #endif
    return true;
}
bool cleanProcessor(Node* node) {
    auto* peer = wrapper(node);
    auto& input = Director::getInstance()->getPointerEvents();
    if (input.hovered() == node) input.setHovered(nullptr);
    if (peer) {
        auto* isolate = v8::Isolate::GetCurrent();
        const auto context = isolate->GetCurrentContext();
        v8::TryCatch catcher(isolate);
        se::Value view;
        if (!shell.read(peer, "processor", view)) {
            return reportCaught(catcher);
        }
        if (view.isObject()) {
            const auto processor = view.toObject()->_getJSObject();
            bool handled;
            const bool completed = clean_native_pointer_processor(node, view.toObject(), handled);
            if (catcher.HasCaught()) return reportCaught(catcher);
            if (handled) return completed;
            for (auto* field : {"shouldHandleEventTouch", "shouldHandleEventMouse", "_dispatchingTouch"}) {
                v8::Local<v8::Value> value;
                if (!processor->Get(context, key(field)).ToLocal(&value)) {
                    return reportCaught(catcher);
                }
                if (value->BooleanValue(isolate)) {
                    const bool completed = invokeHook(processor, legacyProcessorDestruct.toObject()->_getJSObject());
                    if (catcher.HasCaught()) return reportCaught(catcher);
                    return completed;
                }
            }
        }
    }
    if (auto* processor = node->getRuntimeEventProcessor(false)) {
        if (!processor->destroyInput()) return false;
    }
    NodeEventProcessor::markInputOrderDirty();
    return true;
}
bool destructFields(se::State& state) {
    auto* node = static_cast<Node*>(state.nativeThisObject());
    if (!node) return false;
    if (!resetFields(node)) return false;
    releaseNativeNodeShell(node);
    return true;
}
SE_BIND_FUNC(destructFields)
bool destroyProcessor(se::State& state) {
    auto* node = static_cast<Node*>(state.nativeThisObject());
    if (!node) return false;
    return cleanProcessor(node);
}
SE_BIND_FUNC(destroyProcessor)
bool shellReleased(se::State& state) {
    se::Value value;
    if (!shell.read(state.thisObject(), "released", value)) return false;
    state.rval().setBoolean(value.isBoolean() && value.toBoolean());
    return true;
}
SE_BIND_FUNC(shellReleased)
bool runtimeScene(se::State& state) {
    return nativevalue_to_se(static_cast<Node*>(state.nativeThisObject())->getScene(), state.rval());
}
bool installShell(se::State& state) {
    if (state.args().size() == 2) {
        if (state.args()[1].isObject()) {
            v8::Local<v8::Value> runtime;
            auto* isolate = v8::Isolate::GetCurrent();
            if (!state.args()[1].toObject()->_getJSObject()->Get(isolate->GetCurrentContext(), key("runtime")).ToLocal(&runtime)) return false;
            if (runtime->IsObject()) {
                v8::Local<v8::Value> constructor;
                if (!configure_native_node_runtime(runtime.As<v8::Object>(), constructor)) return false;
                se::internal::jsToSeValue(v8::Isolate::GetCurrent(), constructor, &state.rval());
                return true;
            }
        }
        v8::Local<v8::Value> response;
        if (!state.args()[1].isObject()) return false;
        auto* metadata = state.args()[1].toObject();
        bool generatedFirst = false;
        if (!install_native_node_event_apis(metadata->_getJSObject()) || !configure_native_node_runtime_accessors(metadata->_getJSObject()) ||
            !installFirstComponentQueries(metadata, "nodeViews", generatedFirst) || !configure_native_node_views(metadata->_getJSObject(), response, generatedFirst)) return false;
        se::internal::jsToSeValue(v8::Isolate::GetCurrent(), response, &state.rval());
        if (state.args()[0].isUndefined()) {
            return true;
        }
    }
    if (state.args().empty() || state.args().size() > 2 || !state.args()[0].isObject()) return false;
    std::vector<se::Value> getters;
    for (auto* name : runtimeFields) {
        se::Value value;
        if (!state.args()[0].toObject()->getProperty(name, &value) || !value.isObject() || !value.toObject()->isFunction()) return false;
        getters.emplace_back(value.toObject(), true);
    }
    se::Value method, callback;
    if (!state.args()[0].toObject()->getProperty("orderMethod", &method) || !method.isObject() || !method.toObject()->isFunction() || !state.args()[0].toObject()->getProperty("orderCallback", &callback) || !callback.isObject() || !callback.toObject()->isFunction()) return false;
    defaultOrderMethod.setObject(method.toObject(), true);
    orderCallback.setObject(callback.toObject(), true);
    const char* names[]{"nativeDestructMethod", "fieldDestructMethod", "processorDestructMethod", "legacyProcessorDestruct", "hookCallback"};
    se::Value* values[]{&nativeDestructMethod, &fieldDestructMethod, &processorDestructMethod, &legacyProcessorDestruct, &hookCallback};
    se::Value first;
    state.args()[0].toObject()->getProperty(names[0], &first);
    const bool cleanup = !first.isUndefined();
    if (cleanup) {
        for (unsigned i = 0; i < 5; ++i) {
            se::Value value;
            if (!state.args()[0].toObject()->getProperty(names[i], &value) || !value.isObject() || !value.toObject()->isFunction()) return false;
            values[i]->setObject(value.toObject(), true);
        }
    }
    nativeCleanup = cleanup;
    runtimeGetters = std::move(getters);
    return true;
}
SE_BIND_FUNC(installShell)
} // namespace

bool hasNativeNodeShell() { return !runtimeGetters.empty(); }
bool hasNativeNodeCleanup() { return nativeCleanup; }

bool getPendingNativeNodeChildrenView(Node* node, se::Value& value) {
    value.setUndefined();
    auto* owner = wrapper(node);
    if (!owner) return true;
    se::Value pending;
    if (!shell.read(owner, "pending", pending)) return false;
    value = pending.isObject() ? se::Value(pending.toObject(), true) : pending;
    return true;
}

bool finishNativeNodeChildrenView(Node* node, const se::Value& value) {
    auto* owner = wrapper(node);
    if (!owner) return true;
    se::Value pending;
    if (!shell.read(owner, "pending", pending)) return false;
    const bool same = pending.isObject() ? value.isObject() && pending.toObject()->strictEquals(value.toObject())
                                        : pending.getType() == value.getType();
    return !same || shell.write(owner, "pending", se::Value::Undefined);
}

bool getNativeNodeProcessor(Node* node, se::Value& value) {
    value.setUndefined();
    auto *owner = wrapper(node);
    return !owner || shell.read(owner, "processor", value);
}

bool initializeNativeNodeShell(se::Object* object) {
    if (!hasNativeNodeShell() || (object->_getClass() != __jsb_cc_Node_class && object->_getClass() != __jsb_cc_Scene_class)) return false;
    auto* node = static_cast<Node*>(object->getPrivateData());
    node->ensureRuntimeChildSignals();
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    const auto target = object->_getJSObject();
    // Publish the owning array before recursively exposing parents or children.
    se::Value childView;
    if (!ensureChildren(object, childView)) return false;
    for (size_t i = 0; i < runtimeGetters.size(); ++i) {
        target->SetAccessorProperty(key(runtimeFields[i]), runtimeGetters[i].toObject()->_getJSObject().As<v8::Function>());
    }
    const auto set = [&](const char* name, v8::Local<v8::Value> value) { target->CreateDataProperty(context, key(name), value).Check(); };
    set("__nativeRefs", v8::Object::New(isolate));
    set("__jsb_ref_id", v8::Undefined(isolate));
    set("_iN$t", v8::Null(isolate));
    auto extras = v8::Object::New(isolate);
    extras->CreateDataProperty(context, key("editorOnly"), v8::True(isolate)).Check();
    set("__editorExtras__", extras);
    set("_prefab", v8::Null(isolate));
    set("_originalSceneId", key(""));
    set("_registeredNodeEventTypeMask", v8::Integer::New(isolate, 0));
    if (object->_getClass() == __jsb_cc_Scene_class) {
        set("_inited", v8::False(isolate));
        set("_renderSceneInternal", v8::Null(isolate));
        set("_globalRef", v8::Null(isolate));
        set("_prefabSyncedInLiveReload", v8::False(isolate));
    }
    installListeners(node);
    setNodeReference(object, "_parentRef", node->getParent());
    setNodeReference(object, "_scene", node->getScene());
    synchronizeNativeChildren(node);
    rememberNativeNodeOwner(node);
    return true;
}

bool synchronizeNativeChildren(Node* node) {
    auto* owner = wrapper(node);
    if (!owner) return true;
    se::AutoHandleScope scope;
    se::Value retained(owner, true);
    v8::TryCatch catcher(v8::Isolate::GetCurrent());
    se::Value array;
    if (!ensureChildren(owner, array)) return reportCaught(catcher);
    // A native mutation supersedes a staged serialization view, including
    // when publishing into a frozen script array subsequently fails.
    if (!shell.write(owner, "pending", se::Value::Undefined)) return reportCaught(catcher);
    uint32_t index = 0;
    for (const auto& child : node->getChildren()) {
        se::Value value;
        native_ptr_to_seval(child.get(), &value);
        const auto name = std::to_string(index++);
        if (!array.toObject()->defineOwnProperty(name.c_str(), value)) {
            return reportChildrenWriteFailure(array, index - 1, false, catcher);
        }
    }
    // The array's own length is data, never an inherited setter. Defining it
    // directly also avoids V8's generic Set builtin during native mutations.
    if (!array.toObject()->defineOwnProperty("length", se::Value(index), true, false, false)) {
        return reportChildrenWriteFailure(array, index, true, catcher);
    }
    return true;
}
void synchronizeNativeParent(Node* node) {
    if (auto* owner = wrapper(node)) {
        se::AutoHandleScope scope;
        setNodeReference(owner, "_parentRef", node->getParent());
        rememberNativeNodeOwner(node);
    }
}
void synchronizeNativeScene(Node* node) {
    if (auto* owner = wrapper(node)) {
        se::AutoHandleScope scope;
        setNodeReference(owner, "_scene", node->getScene());
    }
}
bool notifyNativeInputOrder(Node* node) {
    auto* owner = wrapper(node);
    if (!owner) return true;
    se::AutoHandleScope scope;
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    v8::Local<v8::Value> method;
    se::Value value, result;
    if (!shell.read(owner, "processor", value)) return false;
    if (!value.isObject()) return true;
    if (!value.toObject()->_getJSObject()->Get(context, key("onUpdatingSiblingIndex")).ToLocal(&method)) return false;
    if (method->StrictEquals(defaultOrderMethod.toObject()->_getJSObject())) return true;
    return orderCallback.toObject()->call({value}, nullptr, &result) && result.isBoolean() && result.toBoolean();
}
void releaseNativeNodeShell(Node* node) {
    auto* owner = wrapper(node);
    if (!owner || !hasNativeNodeShell()) return;
    se::AutoHandleScope scope;
    shell.write(owner, "children", se::Value::Null);
    shell.write(owner, "processor", se::Value::Undefined);
    shell.write(owner, "state", se::Value::Undefined);
    shell.write(owner, "released", se::Value(true));
}
bool destroyNativeNodeInput(Node* node) {
    auto* owner = wrapper(node);
    if (owner) {
        se::AutoHandleScope scope;
        se::Value retained(owner, true);
        auto* isolate = v8::Isolate::GetCurrent();
        const auto context = isolate->GetCurrentContext();
        v8::TryCatch catcher(isolate);
        v8::Local<v8::Value> method;
        se::Value view;
        if (!shell.read(owner, "processor", view)) {
            return reportCaught(catcher);
        }
        if (view.isObject()) {
            const auto processor = view.toObject()->_getJSObject();
            if (!processor->Get(context, key("destroy")).ToLocal(&method)) {
                return reportCaught(catcher);
            }
            if (!method->StrictEquals(processorDestructMethod.toObject()->_getJSObject())) {
                const bool completed = invokeHook(processor, method);
                if (catcher.HasCaught()) return reportCaught(catcher);
                return completed;
            }
        }
    }
    return cleanProcessor(node);
}
bool destructNativeNodeShell(Node* node) {
    auto* owner = wrapper(node);
    if (!owner) {
        node->destruct();
        return true;
    }
    se::AutoHandleScope scope;
    se::Value retained(owner, true);
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    v8::TryCatch catcher(isolate);
    const auto target = owner->_getJSObject();
    if (!shell.write(owner, "state", se::Value::Undefined)) return reportCaught(catcher);
    v8::Local<v8::Value> method;
    if (!target->Get(context, key("destruct")).ToLocal(&method)) {
        return reportCaught(catcher);
    }
    if (method->StrictEquals(nativeDestructMethod.toObject()->_getJSObject()))
        node->destruct();
    else if (!method->IsNullOrUndefined() && !invokeHook(target, method)) {
        if (catcher.HasCaught()) return reportCaught(catcher);
        return false;
    }
    if (!target->Get(context, key("_destruct")).ToLocal(&method)) {
        return reportCaught(catcher);
    }
    if (method->StrictEquals(fieldDestructMethod.toObject()->_getJSObject())) {
        if (!resetFields(node)) return false;
    } else if (!invokeHook(target, method)) {
        if (catcher.HasCaught()) return reportCaught(catcher);
        return false;
    }
    releaseNativeNodeShell(node);
    return true;
}
bool registerNativeNodeShell(se::Object* nodeClass, void (*listeners)(Node*)) {
    if (!shell.initialize()) return false;
    installListeners = listeners;
    Node::setChildrenViewObserver(synchronizeNativeChildren);
    Director::getInstance()->getPointerEvents().setHoverObserver([](Node* node) {
        se::AutoHandleScope scope;
        auto* peer = node ? wrapper(node) : nullptr;
        if (peer)
            hoveredPeer.setObject(peer, true);
        else
            hoveredPeer.setNull();
    });
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        Node::setChildrenViewObserver(nullptr);
        Director::getInstance()->getPointerEvents().setHovered(nullptr);
        Director::getInstance()->getPointerEvents().setHoverObserver(nullptr);
        runtimeGetters.clear();
        defaultOrderMethod.setUndefined();
        orderCallback.setUndefined();
        nativeDestructMethod.setUndefined();
        fieldDestructMethod.setUndefined();
        processorDestructMethod.setUndefined();
        legacyProcessorDestruct.setUndefined();
        hookCallback.setUndefined();
        hoveredPeer.setUndefined();
        nativeCleanup = false;
        installListeners = nullptr;
        shell = {};
    });
    const bool installed = nodeClass->defineFunction("_installNativeShell", _SE(installShell)) && nodeClass->defineFunction("_hoveredNode", _SE(hoveredNode)) && __jsb_cc_Node_proto->defineFunction("_getChildrenView", _SE(getChildrenView)) && __jsb_cc_Node_proto->defineFunction("_rememberShellProcessor", _SE(rememberProcessor)) && __jsb_cc_Node_proto->defineFunction("_rememberShellViews", _SE(rememberViews)) && __jsb_cc_Node_proto->defineFunction("_shellState", _SE(shellState)) && __jsb_cc_Node_proto->defineFunction("_destructShell", _SE(destructFields)) && __jsb_cc_Node_proto->defineFunction("_destroyShellProcessor", _SE(destroyProcessor)) && __jsb_cc_Node_proto->defineFunction("_isShellReleased", _SE(shellReleased)) && __jsb_cc_Node_proto->defineFunction("_setChildrenView", _SE(setChildrenView));
    if (!installed) return false;
    se::Value setup;
    auto* isolate = v8::Isolate::GetCurrent();
    if (!register_native_node_runtime_method(__jsb_cc_Node_proto, "_rememberShellProcessor", rememberProcessor, true) || !register_native_node_runtime_method(__jsb_cc_Node_proto, "_rememberShellViews", rememberViews, true) || !register_native_node_runtime_method(__jsb_cc_Node_proto, "_isShellReleased", shellReleased, true) || !register_native_node_runtime_method(__jsb_cc_Node_proto, "_destroyShellProcessor", destroyProcessor, true)) return false;
    if (!register_native_node_runtime_method(__jsb_cc_Node_proto, "getScene", runtimeScene, true) || !register_native_node_runtime_method(__jsb_cc_Node_proto, "_getChildrenView", getChildrenView, true) || !register_native_node_runtime_method(__jsb_cc_Node_proto, "_setChildrenView", setChildrenView, true)) return false;
    if (!register_native_node_runtime_method(__jsb_cc_Node_proto, "_shellState", shellState, true) || !rememberComponentShellState(__jsb_cc_Node_proto)) return false;
    return nodeClass->getProperty("_installNativeShell", &setup) && setup.isObject() && setup.toObject()->_getJSObject()->DefineOwnProperty(isolate->GetCurrentContext(), key("length"), v8::Integer::New(isolate, 5), static_cast<v8::PropertyAttribute>(v8::ReadOnly | v8::DontEnum)).FromMaybe(false);
}
} // namespace cc::bindings
#else
namespace cc::bindings {
bool initializeNativeNodeShell(se::Object*) { return false; }
bool hasNativeNodeShell() { return false; }
bool hasNativeNodeCleanup() { return false; }
bool registerNativeNodeShell(se::Object*, void (*)(Node*)) { return false; }
bool synchronizeNativeChildren(Node*) { return true; }
bool getPendingNativeNodeChildrenView(Node*, se::Value&) { return false; }
bool finishNativeNodeChildrenView(Node*, const se::Value&) { return false; }
bool getNativeNodeProcessor(Node*, se::Value&) { return false; }
void synchronizeNativeParent(Node*) {}
void synchronizeNativeScene(Node*) {}
bool notifyNativeInputOrder(Node*) { return true; }
void releaseNativeNodeShell(Node*) {}
bool destroyNativeNodeInput(Node*) { return true; }
bool destructNativeNodeShell(Node*) { return true; }
} // namespace cc::bindings
#endif
