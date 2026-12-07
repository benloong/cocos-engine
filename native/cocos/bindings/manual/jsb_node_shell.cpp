/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/jsb_node_shell.h"
#include "bindings/jswrapper/config.h"
#include "bindings/manual/NativeComponentQuery.h"
#include "bindings/manual/NativeNodeRuntime.h"
#include "bindings/manual/jsb_node_events.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include "bindings/auto/jsb_scene_auto.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativeComponentFlags.h"
    #include "bindings/manual/NativeComponentMount.h"
    #include "bindings/manual/NativeEventScope.h"
    #include "bindings/manual/jsb_conversions.h"
    #include "bindings/manual/jsb_pointer_dispatcher.h"
    #include "bindings/manual/jsb_scene_manual.h"
    #include "core/Director.h"
    #include "core/scene-graph/Node.h"
    #include "core/scene-graph/NodeEventProcessor.h"
    #include "core/scene-graph/Scene.h"

namespace cc::bindings {
namespace {
const char* const runtimeFields[]{"_eventProcessor", "_uiProps", "_lpos", "_lrot", "_lscale", "_euler",
                                  "_sharedUint32Arr", "_sharedInt32Arr", "_sharedUint8Arr", "_sharedFloat32Arr"};
std::vector<se::Value> runtimeGetters;
se::Value runtimeAccessorDescriptors;
se::Value nodeConstructor;
se::Value defaultOrderMethod;
se::Value orderCallback;
se::Value runtimeSceneMethod;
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
    se::Value getPrototype;
    se::Value defineProperty;
    se::Value defineProperties;
    se::Value assign;
    se::Value isExtensible;

    bool initialize() {
        auto *global = se::ScriptEngine::getInstance()->getGlobalObject();
        se::Value weakMap, object, reflect;
        if (!global->getProperty("WeakMap", &weakMap) || !weakMap.isObject() ||
            !global->getProperty("Object", &object) || !object.isObject() ||
            !global->getProperty("Reflect", &reflect) || !reflect.isObject() ||
            !reflect.toObject()->getProperty("get", &reflectGet) || !reflectGet.isObject() ||
            !reflect.toObject()->getProperty("defineProperty", &defineProperty) || !defineProperty.isObject() ||
            !object.toObject()->getProperty("getOwnPropertyDescriptor", &descriptor) || !descriptor.isObject() ||
            !object.toObject()->getProperty("getPrototypeOf", &getPrototype) || !getPrototype.isObject() ||
            !object.toObject()->getProperty("defineProperties", &defineProperties) || !defineProperties.isObject() ||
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

bool readOwnData(const se::Value &owner, const char *name, se::Value &value) {
    se::Value descriptor;
    return shell.descriptor.toObject()->call({owner, se::Value(name)}, nullptr, &descriptor) &&
           descriptor.isObject() && descriptor.toObject()->getProperty("value", &value);
}

// Inspect only ordinary objects. A compatibility getter or Proxy is handled by
// the existing dynamic call path.
bool readShellData(se::Object *owner, const char *name, se::Value &value) {
    se::Value current(owner);
    const se::Value field(name);
    while (current.isObject() && !current.toObject()->isProxy()) {
        se::Value descriptor;
        if (!shell.descriptor.toObject()->call({current, field}, nullptr, &descriptor)) return false;
        if (descriptor.isObject()) return readOwnData(descriptor, "value", value);
        se::Value parent;
        if (!shell.getPrototype.toObject()->call({current}, nullptr, &parent)) return false;
        current = std::move(parent);
    }
    return false;
}

v8::Local<v8::String> key(const char* name) {
    return v8::String::NewFromUtf8(v8::Isolate::GetCurrent(), name, v8::NewStringType::kInternalized).ToLocalChecked();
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
    v8::TryCatch catcher(v8::Isolate::GetCurrent());
    if (!owner->defineOwnProperty(name, value)) reportCaught(catcher);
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
    auto* owner = state.thisObject();
    const auto* type = owner->_getClass();
    auto* node = type == __jsb_cc_Node_class || type == __jsb_cc_Scene_class
        ? static_cast<Node*>(state.nativeThisObject()) : nullptr;
    uint64_t identity = 0;
    if (node && !native_event_identity(state.args()[0].toObject()->_getJSObject(), identity)) return false;
    if (!shell.write(owner, "processor", state.args()[0])) return false;
    if (node) node->getRuntimeEventProcessor()->setScriptViewIdentity(identity);
    return true;
}
SE_BIND_FUNC(rememberProcessor)
bool rememberViews(se::State& state) {
    const se::Value owner(state.thisObject());
    se::HandleObject table(se::Object::createPlainObject());
    if (!table) return false;
    for (const auto *name : runtimeFields) {
        se::Value descriptor, getter;
        if (!shell.descriptor.toObject()->call({owner, se::Value(name)}, nullptr, &descriptor)) return false;
        if (!descriptor.isObject()) continue;
        if (!shell.reflectGet.toObject()->call({descriptor, se::Value("get")}, nullptr, &getter)) return false;
        if (getter.isObject() && getter.toObject()->isFunction() && !table->defineOwnProperty(name, descriptor)) return false;
    }
    return shell.write(state.thisObject(), "runtimeViews", se::Value(table));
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
bool matchesShellMethod(const se::Value &method, const se::Value &expected) {
    return method.isObject() && expected.isObject() && method.toObject()->strictEquals(expected.toObject());
}
bool invokeHook(const se::Value &receiver, const se::Value &method) {
    se::Value result;
    return hookCallback.toObject()->call({receiver, method, se::Value(false)}, nullptr, &result) &&
           result.isBoolean() && result.toBoolean();
}
bool resetFields(Node* node) {
    auto *peer = wrapper(node);
    if (!peer) return true;
    v8::TryCatch catcher(v8::Isolate::GetCurrent());
    se::Value views;
    bool invokedCustom = false;
    if (shell.read(peer, "runtimeViews", views) &&
        resetNodeShellFields(se::Value(peer), views, runtimeFields, runtimeGetters, hookCallback, invokedCustom)) return true;
    return invokedCustom ? false : reportCaught(catcher);
}
bool cleanProcessor(Node* node, const se::Value* resolved = nullptr) {
    auto* peer = wrapper(node);
    auto& input = Director::getInstance()->getPointerEvents();
    if (input.hovered() == node) input.setHovered(nullptr);
    if (peer) {
        v8::TryCatch catcher(v8::Isolate::GetCurrent());
        se::Value view;
        if (resolved) view = *resolved;
        else if (!getNativeNodeProcessor(node, view)) {
            return reportCaught(catcher);
        }
        if (view.isObject()) {
            bool handled;
            const bool completed = clean_native_pointer_processor(node, view.toObject(), handled);
            if (catcher.HasCaught()) return reportCaught(catcher);
            if (handled) return completed;
            bool hasState = false;
            if (!readNodeProcessorCleanupFlags(view, hasState)) return reportCaught(catcher);
            if (hasState) {
                const bool completed = invokeHook(view, legacyProcessorDestruct);
                return catcher.HasCaught() ? reportCaught(catcher) : completed;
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
bool describeRuntimeViews(const std::vector<se::Value> &getters, se::Value &descriptors) {
    se::Value views;
    if (!shell.createTable(views)) return false;
    for (size_t i = 0; i < getters.size(); ++i) {
        se::Value descriptor;
        if (!shell.createTable(descriptor) ||
            !descriptor.toObject()->defineOwnProperty("get", getters[i]) ||
            !descriptor.toObject()->defineOwnProperty("enumerable", se::Value(true)) ||
            !descriptor.toObject()->defineOwnProperty("configurable", se::Value(true)) ||
            !views.toObject()->defineOwnProperty(runtimeFields[i], descriptor)) return false;
    }
    descriptors.setObject(views.toObject(), true);
    return true;
}

bool installNodeConstructor(const se::Value &runtime, const se::Value &legacy) {
    const ScriptNodeShellOperations operations{
        [](se::Object *owner) {
            const auto *type = owner->_getClass();
            if (owner->getPrivateData() && (type == __jsb_cc_Node_class || type == __jsb_cc_Scene_class)) {
                static_cast<Node *>(owner->getPrivateData())->ensureRuntimeChildSignals();
            }
        },
        initialize_native_node_runtime_views,
        resolveNativeNodeShellScene,
        raiseComponentTypeError,
    };
    return createScriptNodeShellConstructor(legacy, operations, nodeConstructor) &&
           runtime.toObject()->defineOwnProperty("ctor", nodeConstructor);
}

bool installNodeAccessors(const se::Value &metadata) {
    if (!nodeConstructor.isObject()) return true;
    const se::Value prototype(__jsb_cc_Node_proto);
    for (const bool constructor : {true, false}) {
        const se::Value key(constructor ? "_ctor" : "_children");
        const char *member = constructor ? "value" : "get";
        se::Value expected, current, configurable, original, selected;
        if (!shell.reflectGet.toObject()->call({metadata, se::Value(constructor ? "nodeCtor" : "children")}, nullptr, &expected)) return false;
        if (!expected.isObject()) continue;
        if (!shell.descriptor.toObject()->call({prototype, key}, nullptr, &current)) return false;
        if (!current.isObject()) continue;
        auto *descriptor = current.toObject();
        if (!descriptor->getProperty("configurable", &configurable) || !configurable.toBoolean() ||
            !readOwnData(expected, member, original) || !readOwnData(current, member, selected) ||
            !matchesShellMethod(selected, original)) continue;
        if (constructor) {
            if (!descriptor->defineOwnProperty("value", nodeConstructor)) return false;
        } else {
            se::Value originalSetter, selectedSetter, getter, setter;
            if (!readOwnData(expected, "set", originalSetter) || !readOwnData(current, "set", selectedSetter) ||
                !matchesShellMethod(selectedSetter, originalSetter)) continue;
            if (!create_native_node_children_accessors(getter, setter) ||
                !descriptor->defineOwnProperty("get", getter) || !descriptor->defineOwnProperty("set", setter)) return false;
        }
        se::Value installed;
        if (!shell.defineProperty.toObject()->call({prototype, key, current}, nullptr, &installed) ||
            !installed.isBoolean() || !installed.toBoolean()) return false;
    }
    return true;
}

bool installShell(se::State& state) {
    if (state.args().size() == 2) {
        if (state.args()[1].isObject()) {
            v8::Local<v8::Value> runtime;
            auto* isolate = v8::Isolate::GetCurrent();
            if (!state.args()[1].toObject()->_getJSObject()->Get(isolate->GetCurrentContext(), key("runtime")).ToLocal(&runtime)) return false;
            if (runtime->IsObject()) {
                v8::Local<v8::Value> configured;
                se::Value legacy;
                if (!configure_native_node_runtime(runtime.As<v8::Object>(), configured, legacy)) return false;
                se::internal::jsToSeValue(isolate, configured, &state.rval());
                return installNodeConstructor(state.rval(), legacy);
            }
        }
        v8::Local<v8::Value> response;
        if (!state.args()[1].isObject()) return false;
        auto* metadata = state.args()[1].toObject();
        bool generatedFirst = false;
        if (!install_native_node_event_apis(metadata->_getJSObject()) || !installNodeAccessors(se::Value(metadata)) ||
            !installFirstComponentQueries(metadata, "nodeViews", generatedFirst) ||
            !configure_native_node_views(metadata->_getJSObject(), response, generatedFirst) ||
            !installNativeSceneShell(se::Value(metadata), shell.reflectGet)) return false;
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
    se::Value descriptors;
    if (!describeRuntimeViews(getters, descriptors)) return false;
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
    runtimeAccessorDescriptors = std::move(descriptors);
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
    if (!owner) return true;
    // The Node wrapper already owns its view. Confirm the registered
    // identity before using that data field instead of the legacy WeakMap.
    auto* processor = node->getRuntimeEventProcessor(false);
    if (!processor || processor->getScriptViewIdentity() == 0) return true;
    se::Value candidate;
    uint64_t identity = 0;
    if (readShellData(owner, "_eventProcessor", candidate) && candidate.isObject() &&
        native_event_identity(candidate.toObject()->_getJSObject(), identity) && identity == processor->getScriptViewIdentity()) {
        value = std::move(candidate);
        return true;
    }
    return shell.read(owner, "processor", value);
}

bool resolveNativeNodeShellScene(se::Object* owner, const se::Value& method, se::Value& result, bool& handled) {
    handled = matchesShellMethod(method, runtimeSceneMethod) && owner->getPrivateData() &&
              (owner->_getClass() == __jsb_cc_Node_class || owner->_getClass() == __jsb_cc_Scene_class);
    return !handled || nativevalue_to_se(static_cast<Node*>(owner->getPrivateData())->getScene(), result);
}

bool initializeNativeNodeShell(se::Object* object) {
    if (!hasNativeNodeShell() || (object->_getClass() != __jsb_cc_Node_class && object->_getClass() != __jsb_cc_Scene_class)) return false;
    auto* node = static_cast<Node*>(object->getPrivateData());
    node->ensureRuntimeChildSignals();
    // Publish the owning array before recursively exposing parents or children.
    se::Value childView;
    if (!ensureChildren(object, childView) ||
        !shell.defineProperties.toObject()->call({se::Value(object), runtimeAccessorDescriptors}, nullptr)) return false;
    se::HandleObject refs(se::Object::createPlainObject());
    se::HandleObject extras(se::Object::createPlainObject());
    if (!refs || !extras ||
        !object->defineOwnProperty("__nativeRefs", se::Value(refs)) ||
        !object->defineOwnProperty("__jsb_ref_id", se::Value::Undefined) ||
        !object->defineOwnProperty("_iN$t", se::Value::Null) ||
        !extras->defineOwnProperty("editorOnly", se::Value(true)) ||
        !object->defineOwnProperty("__editorExtras__", se::Value(extras)) ||
        !object->defineOwnProperty("_prefab", se::Value::Null) ||
        !object->defineOwnProperty("_originalSceneId", se::Value("")) ||
        !object->defineOwnProperty("_registeredNodeEventTypeMask", se::Value(0))) return false;
    if (object->_getClass() == __jsb_cc_Scene_class) {
        if (!object->defineOwnProperty("_inited", se::Value(false)) ||
            !object->defineOwnProperty("_renderSceneInternal", se::Value::Null) ||
            !object->defineOwnProperty("_globalRef", se::Value::Null) ||
            !object->defineOwnProperty("_prefabSyncedInLiveReload", se::Value(false))) return false;
    }
    installListeners(node);
    setNodeReference(object, "_parentRef", node->getParent());
    setNodeReference(object, "_scene", node->getScene());
    synchronizeNativeChildren(node);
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
    se::Value value, method, result;
    if (!shell.read(owner, "processor", value)) return false;
    if (!value.isObject()) return true;
    if (!shell.reflectGet.toObject()->call({value, se::Value("onUpdatingSiblingIndex")}, nullptr, &method)) return false;
    if (matchesShellMethod(method, defaultOrderMethod)) return true;
    return orderCallback.toObject()->call({value}, nullptr, &result) && result.isBoolean() && result.toBoolean();
}
void releaseNativeNodeShell(Node* node) {
    auto* owner = wrapper(node);
    if (!owner || !hasNativeNodeShell()) return;
    se::AutoHandleScope scope;
    shell.write(owner, "children", se::Value::Null);
    shell.write(owner, "processor", se::Value::Undefined);
    if (auto* processor = node->getRuntimeEventProcessor(false)) processor->setScriptViewIdentity(0);
    shell.write(owner, "state", se::Value::Undefined);
    shell.write(owner, "released", se::Value(true));
}
bool destroyNativeNodeInput(Node* node) {
    se::AutoHandleScope scope;
    se::Value view;
    auto* owner = wrapper(node);
    if (owner) {
        se::Value retained(owner, true);
        v8::TryCatch catcher(v8::Isolate::GetCurrent());
        se::Value method;
        if (!getNativeNodeProcessor(node, view)) {
            return reportCaught(catcher);
        }
        if (view.isObject()) {
            if (!readShellData(view.toObject(), "destroy", method) || !matchesShellMethod(method, processorDestructMethod)) {
                if (!shell.reflectGet.toObject()->call({view, se::Value("destroy")}, nullptr, &method)) return reportCaught(catcher);
                if (!matchesShellMethod(method, processorDestructMethod)) {
                    const bool completed = invokeHook(view, method);
                    if (catcher.HasCaught()) return reportCaught(catcher);
                    return completed;
                }
            }
        }
    }
    return cleanProcessor(node, &view);
}
bool destructNativeNodeShell(Node* node) {
    auto* owner = wrapper(node);
    if (!owner) {
        node->destruct();
        return true;
    }
    se::AutoHandleScope scope;
    se::Value retained(owner, true);
    v8::TryCatch catcher(v8::Isolate::GetCurrent());
    if (!shell.write(owner, "state", se::Value::Undefined)) return reportCaught(catcher);
    se::Value method;
    bool missing = false;
    if (!readOptionalNodeDestruct(retained, method, missing)) {
        return reportCaught(catcher);
    }
    if (matchesShellMethod(method, nativeDestructMethod))
        node->destruct();
    else if (!missing && !invokeHook(retained, method)) {
        if (catcher.HasCaught()) return reportCaught(catcher);
        return false;
    }
    if (!shell.reflectGet.toObject()->call({retained, se::Value("_destruct")}, nullptr, &method)) {
        return reportCaught(catcher);
    }
    if (matchesShellMethod(method, fieldDestructMethod)) {
        if (!resetFields(node)) return false;
    } else if (!invokeHook(retained, method)) {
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
        runtimeAccessorDescriptors.setUndefined();
        nodeConstructor.setUndefined();
        defaultOrderMethod.setUndefined();
        orderCallback.setUndefined();
        runtimeSceneMethod.setUndefined();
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
    if (!register_native_node_runtime_method(__jsb_cc_Node_proto, "getScene", runtimeScene, true) ||
        !__jsb_cc_Node_proto->getProperty("getScene", &runtimeSceneMethod) ||
        !register_native_node_runtime_method(__jsb_cc_Node_proto, "_getChildrenView", getChildrenView, true) ||
        !register_native_node_runtime_method(__jsb_cc_Node_proto, "_setChildrenView", setChildrenView, true)) return false;
    if (!register_native_node_runtime_method(__jsb_cc_Node_proto, "_shellState", shellState, true) || !rememberComponentShellState(__jsb_cc_Node_proto)) return false;
    return nodeClass->getProperty("_installNativeShell", &setup) && setup.isObject() && setup.toObject()->_getJSObject()->DefineOwnProperty(isolate->GetCurrentContext(), key("length"), v8::Integer::New(isolate, 5), static_cast<v8::PropertyAttribute>(v8::ReadOnly | v8::DontEnum)).FromMaybe(false);
}
} // namespace cc::bindings
#else
namespace cc::bindings {
bool initializeNativeNodeShell(se::Object*) { return false; }
bool resolveNativeNodeShellScene(se::Object*, const se::Value&, se::Value&, bool& handled) { handled = false; return true; }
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
