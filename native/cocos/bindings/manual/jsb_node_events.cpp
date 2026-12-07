/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "bindings/manual/jsb_node_events.h"
#include "bindings/jswrapper/config.h"
#include "bindings/manual/NativeLegacyBinding.h"
#include "bindings/manual/NativePointerMethods.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <array>
    #include <functional>
    #include <map>
    #include "2d/components/Mask.h"
    #include "2d/framework/UITransform.h"
    #include "2d/framework/Widget.h"
    #include "bindings/auto/jsb_2d_auto.h"
    #include "bindings/auto/jsb_scene_auto.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativeCallbackStorage.h"
    #include "bindings/manual/NativeCallbackTarget.h"
    #include "bindings/manual/NativeEventScope.h"
    #include "bindings/manual/NativeScreenAdapter.h"
    #include "bindings/manual/jsb_conversions.h"
    #include "bindings/manual/jsb_node_shell.h"
    #include "bindings/manual/jsb_pointer_dispatcher.h"
    #include "bindings/manual/jsb_pointer_touch_state.h"
    #include "bindings/manual/jsb_touch.h"
    #include "core/input/PointerEvent.h"
    #include "core/scene-graph/Node.h"
    #include "core/scene-graph/NodeEventProcessor.h"

namespace {
namespace processor_binding {
bool install(v8::Local<v8::Object> metadata);
void initialize(se::Object *nodeClass, const NativeNodeEventListener *listeners);
void cleanup();
bool captureAPIs();

} // namespace processor_binding
uint64_t nextHandle{0};
std::map<cc::Node *, size_t> scriptNodes;
se::Value eventPrototype;
se::Value mousePrototype;
se::Value touchPrototype;

se::Object *liveWrapper(cc::Node *node) {
    auto *engine = se::ScriptEngine::getInstance();
    if (!engine->isValid() || engine->isInCleanup() || engine->isGarbageCollecting() || !se::NativePtrToObjectMap::isValid()) return nullptr;
    return se::NativePtrToObjectMap::findFirst(node);
}

v8::Local<v8::Object> callbackMap(se::Object *owner, bool create) {
    auto *isolate = v8::Isolate::GetCurrent();
    auto context = isolate->GetCurrentContext();
    const auto key = v8::Private::ForApi(isolate, v8::String::NewFromUtf8Literal(isolate, "cc.node-event-callbacks"));
    v8::Local<v8::Value> value;
    if (owner->_getJSObject()->GetPrivate(context, key).ToLocal(&value) && value->IsObject()) return value.As<v8::Object>();
    if (!create) return {};
    // Own data properties avoid executing V8's Map builtins while validating or
    // removing a listener in an otherwise native event dispatch.
    auto map = v8::Object::New(isolate);
    if (!map->SetPrototype(context, v8::Null(isolate)).FromMaybe(false)) return {};
    if (!owner->_getJSObject()->SetPrivate(context, key, map).FromMaybe(false)) return {};
    return map;
}

v8::Local<v8::Object> valueViews(se::Object *owner, bool create) {
    auto *isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    const auto key = v8::Private::ForApi(isolate, v8::String::NewFromUtf8Literal(isolate, "cc.native-value-views"));
    v8::Local<v8::Value> value;
    if (owner->_getJSObject()->GetPrivate(context, key).ToLocal(&value) && value->IsObject()) return value.As<v8::Object>();
    if (!create) return {};
    auto table = v8::Object::New(isolate);
    if (!table->SetPrototype(context, v8::Null(isolate)).FromMaybe(false) || !owner->_getJSObject()->SetPrivate(context, key, table).FromMaybe(false)) return {};
    return table;
}

bool resolveValueView(const cc::RuntimeEventTarget::Vec2View *view, se::Value &result) {
    if (!view) {
        result.setNull();
        return true;
    }
    if (!view->scriptValue) {
        se::Value value;
        if (se::NativePtrToObjectMap::isValid()) {
            if (auto *wrapper = se::NativePtrToObjectMap::findFirst(view->owner)) {
                const auto table = valueViews(wrapper, false);
                v8::Local<v8::Value> cached;
                auto *isolate = v8::Isolate::GetCurrent();
                if (!table.IsEmpty() && table->Get(isolate->GetCurrentContext(), view->slot).ToLocal(&cached) && cached->IsObject()) {
                    se::internal::jsToSeValue(isolate, cached, &value);
                }
            }
        }
        if (!value.isObject() && !nativevalue_to_se(cc::Vec2(static_cast<float>(view->x), static_cast<float>(view->y)), value)) return false;
        // One conversion for the entire native emission, including reentry/GC
        // and destruction between listeners. The emitter releases this root.
        view->scriptValue = new se::Value(value.toObject(), true);
        view->releaseScriptValue = [](void *data) { delete static_cast<se::Value *>(data); };
    }
    result = *static_cast<se::Value *>(view->scriptValue);
    return true;
}

bool installUITransformSignals(se::State &s) {
    if (s.args().empty()) {
        cc::UITransform::setNativeLayoutSignals(true);
        return true;
    }
    if (s.args().size() != 2 || !s.args()[0].isObject() || !s.args()[1].isObject() || s.args()[0].toObject()->_getClass() != __jsb_cc_UITransform_class) return false;
    const auto table = valueViews(s.args()[0].toObject(), true);
    return !table.IsEmpty() && table->Set(v8::Isolate::GetCurrent()->GetCurrentContext(), 0,
                                          s.args()[1].toObject()->_getJSObject())
                                   .FromMaybe(false);
}
SE_BIND_FUNC(installUITransformSignals)

struct ScriptDispatch {
    se::Value event;
    se::Value captures;
    bool failed{false};
    se::Value changedTouches, originalTouch;
};
bool retainPath(cc::NodeEvent &event, const std::vector<cc::Node *> &nodes) {
    auto &script = *static_cast<ScriptDispatch *>(event.scriptData);
    auto *array = se::Object::createArrayObject(nodes.size());
    script.captures.setObject(array, true);
    array->decRef();
    uint32_t index = 0;
    for (auto *node : nodes) {
        se::Value value;
        if (!nativevalue_to_se(node, value) || !array->setArrayElement(index++, value)) return false;
    }
    return true;
}
bool publishEvent(cc::NodeEvent &event, ScriptDispatch &script) {
    auto *object = script.event.toObject();
    se::Value target;
    se::Value current;
    return nativevalue_to_se(event.target, target) && nativevalue_to_se(event.currentTarget, current) && object->setProperty("type", se::Value(event.type)) && object->setProperty("bubbles", se::Value(event.bubbles)) && object->setProperty("target", target) && object->setProperty("currentTarget", current) && object->setProperty("eventPhase", se::Value(static_cast<uint32_t>(event.phase))) && object->setProperty("propagationStopped", se::Value(event.propagationStopped)) && object->setProperty("propagationImmediateStopped", se::Value(event.propagationImmediateStopped));
}
bool readPropagation(cc::NodeEvent &event, const se::Value &value) {
    se::Value stopped;
    se::Value immediate;
    se::Value bubbles;
    se::Value type;
    if (!value.toObject()->getProperty("propagationStopped", &stopped) || !value.toObject()->getProperty("propagationImmediateStopped", &immediate) || !value.toObject()->getProperty("bubbles", &bubbles) || !value.toObject()->getProperty("type", &type) || !type.isString()) return false;
    event.propagationStopped = stopped.isBoolean() && stopped.toBoolean();
    event.propagationImmediateStopped = immediate.isBoolean() && immediate.toBoolean();
    event.bubbles = bubbles.isBoolean() && bubbles.toBoolean();
    event.type = type.toString();
    return true;
}

bool createScriptEvent(cc::NodeEvent &event) {
    if (!eventPrototype.isObject()) return false;
    if (event.pointer && event.pointer->scriptCache) {
        event.scriptData = event.pointer->scriptCache;
        event.retainScriptPath = retainPath;
        event.finishScript = [](cc::NodeEvent &value) {
            publishEvent(value, *static_cast<ScriptDispatch *>(value.scriptData));
            value.scriptData = nullptr;
            value.retainScriptPath = nullptr;
            value.finishScript = nullptr;
        };
        return !event.path || retainPath(event, *event.path);
    }
    auto *object = se::Object::createPlainObject();
    se::Value touchArray;
    auto *isolate = v8::Isolate::GetCurrent();
    auto &prototype = event.pointer && event.pointer->device == cc::PointerEvent::Device::TOUCH && touchPrototype.isObject()   ? touchPrototype
                      : event.pointer && event.pointer->device == cc::PointerEvent::Device::MOUSE && mousePrototype.isObject() ? mousePrototype
                                                                                                                               : eventPrototype;
    bool ok = object->_getJSObject()->SetPrototype(isolate->GetCurrentContext(), prototype.toObject()->_getJSObject()).FromMaybe(false) && object->setProperty("type", se::Value(event.type)) && object->setProperty("bubbles", se::Value(event.bubbles));
    if (event.pointer && event.pointer->device == cc::PointerEvent::Device::MOUSE) {
        const auto &pointer = *event.pointer;
        ok = ok && object->setProperty("_eventType", se::Value(pointer.sourceType.empty() ? event.type : pointer.sourceType)) && object->setProperty("windowId", se::Value(pointer.windowId)) && object->setProperty("_button", se::Value(pointer.button)) && object->setProperty("_x", se::Value(pointer.x)) && object->setProperty("_y", se::Value(pointer.y)) && object->setProperty("_prevX", se::Value(pointer.previousX)) && object->setProperty("_prevY", se::Value(pointer.previousY)) && object->setProperty("_scrollX", se::Value(pointer.scrollX)) && object->setProperty("_scrollY", se::Value(pointer.scrollY)) && object->setProperty("movementX", se::Value(pointer.movementX)) && object->setProperty("movementY", se::Value(pointer.movementY)) && object->setProperty("preventSwallow", se::Value(pointer.preventSwallow));
    }
    if (event.pointer && event.pointer->device == cc::PointerEvent::Device::TOUCH) {
        auto &pointer = *event.pointer;
        se::Value touch;
        se::HandleObject touches(se::Object::createArrayObject(0)), all(se::Object::createArrayObject(0));
        const auto &type = pointer.sourceType.empty() ? event.type : pointer.sourceType;
        ok = ok && native_touch_to_se(pointer.getTouch(), touch);
        if (pointer.hasTouchLists()) {
            uint32_t index = 0;
            for (auto *item : pointer.changedTouches()) {
                se::Value value;
                ok = ok && native_touch_to_se(item, value) && touches->setArrayElement(index++, value);
            }
            index = 0;
            for (auto *item : pointer.allTouches()) {
                se::Value value;
                ok = ok && native_touch_to_se(item, value) && all->setArrayElement(index++, value);
            }
        } else
            ok = ok && touches->setArrayElement(0, touch);
        ok = ok && object->setProperty("touch", touch) && object->setProperty("_eventCode", se::Value(type)) && object->setProperty("_touches", se::Value(touches)) && object->setProperty("_allTouches", se::Value(all)) && object->setProperty("simulate", se::Value(pointer.simulate)) && object->setProperty("windowId", se::Value(pointer.windowId)) && object->setProperty("preventSwallow", se::Value(pointer.preventSwallow));
        if (ok && pointer.overrideHitWorldPoint) ok = initialize_pointer_touch_view(pointer, object);
        touchArray.setObject(touches, true);
        if (event.target) retain_pointer_touch_peer(event.target);
    }
    auto *script = new ScriptDispatch();
    script->changedTouches = touchArray;
    script->event.setObject(object, true);
    object->decRef();
    if (!ok) {
        delete script;
        return false;
    }
    event.scriptData = script;
    event.retainScriptPath = retainPath;
    event.finishScript = [](cc::NodeEvent &value) {
        auto *state = static_cast<ScriptDispatch *>(value.scriptData);
        publishEvent(value, *state);
        if (!value.pointer) delete state;
        value.scriptData = nullptr;
        value.retainScriptPath = nullptr;
        value.finishScript = nullptr;
    };
    if (event.pointer) {
        event.pointer->scriptCache = script;
        if (event.pointer->device == cc::PointerEvent::Device::MOUSE && !event.pointer->readLocation) event.pointer->readLocation = [](cc::PointerEvent &event) {
            auto *object = static_cast<ScriptDispatch *>(event.scriptCache)->event.toObject();
            se::Value x, y, window;
            if (!object->getProperty("_x", &x) || !x.isNumber() || !object->getProperty("_y", &y) || !y.isNumber() || !object->getProperty("windowId", &window) || !window.isNumber()) return false;
            event.x = x.toDouble();
            event.y = y.toDouble();
            event.windowId = window.toUint32();
            return true;
        };
        if (!event.pointer->readSwallow) event.pointer->readSwallow = [](cc::PointerEvent &event) {
            auto *state = static_cast<ScriptDispatch *>(event.scriptCache);
            se::Value value;
            if (!state->event.toObject()->getProperty("preventSwallow", &value)) return false;
            event.preventSwallow = value.isBoolean() && value.toBoolean();
            return true;
        };
        if (!event.pointer->writeSwallow) event.pointer->writeSwallow = [](cc::PointerEvent &event) {
            return static_cast<ScriptDispatch *>(event.scriptCache)->event.toObject()->setProperty("preventSwallow", se::Value(event.preventSwallow));
        };
        event.pointer->releaseScriptCache = [](cc::PointerEvent &value) {
            se::AutoHandleScope scope;
            auto *state = static_cast<ScriptDispatch *>(value.scriptCache);
            auto *object = state->event.toObject();
            // Targets were published while the propagation path was pinned.
            // Only handler changes after propagation need the final flush.
            object->setProperty("type", se::Value(value.type));
            object->setProperty("bubbles", se::Value(value.bubbles));
            object->setProperty("propagationStopped", se::Value(value.propagationStopped));
            object->setProperty("preventSwallow", se::Value(value.preventSwallow));
            delete state;
            value.scriptCache = nullptr;
        };
    }
    return !event.path || retainPath(event, *event.path);
}

class ScriptNodeListener final : public cc::RuntimeEventTarget::Listener {
public:
    bool isScriptListener() const override { return true; }
    cc::Node *owner;
    uint64_t handle;
    ScriptNodeListener(cc::Node *node, uint64_t key) : owner(node), handle(key) { ++scriptNodes[owner]; }
    ~ScriptNodeListener() override {
        if (--scriptNodes[owner] == 0) scriptNodes.erase(owner);
        if (auto *wrapper = liveWrapper(owner)) {
            se::AutoHandleScope scope;
            auto map = callbackMap(wrapper, false);
            if (!map.IsEmpty()) map->Delete(v8::Isolate::GetCurrent()->GetCurrentContext(), v8::Number::New(v8::Isolate::GetCurrent(), static_cast<double>(handle))).FromMaybe(false);
        }
    }
    bool isValid() const override {
        se::AutoHandleScope scope;
        auto *wrapper = liveWrapper(owner);
        if (!wrapper) return false;
        auto *isolate = v8::Isolate::GetCurrent();
        auto context = isolate->GetCurrentContext();
        auto map = callbackMap(wrapper, false);
        v8::Local<v8::Value> value;
        if (map.IsEmpty() || !map->Get(context, v8::Number::New(isolate, static_cast<double>(handle))).ToLocal(&value) || !value->IsArray()) return false;
        v8::Local<v8::Value> target;
        if (!value.As<v8::Array>()->Get(context, 1).ToLocal(&target)) return false;
        if (!target->IsObject()) return true;
        auto *object = se::internal::getPrivate(isolate, target);
        return object && cc::isObjectValid(static_cast<cc::CCObject *>(object->getPrivateData()), true);
    }
    bool invoke(const cc::RuntimeEventTarget::Event &payload) override {
        se::AutoHandleScope scope;
        auto *wrapper = liveWrapper(owner);
        if (!wrapper) return true;
        auto map = callbackMap(wrapper, false);
        auto *isolate = v8::Isolate::GetCurrent();
        v8::Local<v8::Value> entry;
        v8::Local<v8::Value> function;
        auto context = isolate->GetCurrentContext();
        if (map.IsEmpty() || !map->Get(context, v8::Number::New(isolate, static_cast<double>(handle))).ToLocal(&entry) || !entry->IsArray() || !entry.As<v8::Array>()->Get(context, 0).ToLocal(&function) || !function->IsFunction()) return true;
        se::Value callbackValue;
        se::internal::jsToSeValue(isolate, function, &callbackValue);
        se::ValueArray args(5);
        std::vector<cc::NodeEvent *> argumentEvents;
        if (payload.scriptArguments)
            args = *static_cast<const se::ValueArray *>(payload.scriptArguments);
        else if (payload.nodeEvent) {
            auto &event = *payload.nodeEvent;
            if (!event.scriptData && !createScriptEvent(event)) return false;
            auto &script = *static_cast<ScriptDispatch *>(event.scriptData);
            if (!publishEvent(event, script)) return false;
            args[0] = script.event;
            if (event.capturingTargets) args[1] = script.captures;
        } else {
            for (size_t i = 0; i < args.size(); ++i) {
                bool converted = true;
                std::visit([&](const auto &value) {
                    using T = std::decay_t<decltype(value)>;
                    if constexpr (std::is_same_v<T, std::nullptr_t>)
                        args[i].setNull();
                    else if constexpr (std::is_same_v<T, const cc::RuntimeEventTarget::Vec2View *>)
                        converted = resolveValueView(value, args[i]);
                    else if constexpr (std::is_same_v<T, cc::NodeEvent *>) {
                        if (value) {
                            converted = value->scriptData || createScriptEvent(*value);
                            if (converted) {
                                auto &script = *static_cast<ScriptDispatch *>(value->scriptData);
                                converted = publishEvent(*value, script);
                                args[i] = script.event;
                                argumentEvents.push_back(value);
                            }
                        }
                    } else if constexpr (!std::is_same_v<T, std::monostate>)
                        converted = nativevalue_to_se(value, args[i]);
                },
                           payload.arguments[i]);
                if (!converted) return false;
            }
            if (payload.object && !nativevalue_to_se(payload.object, args[0])) return false;
        }
        std::vector<v8::Local<v8::Value>> values(5);
        if (payload.rawScriptArguments) {
            const auto &raw = *static_cast<const std::array<v8::Local<v8::Value>, 5> *>(payload.rawScriptArguments);
            values.assign(raw.begin(), raw.end());
        } else
            for (size_t i = 0; i < values.size(); ++i) se::internal::seToJsValue(isolate, args[i], &values[i]);
        bool handled;
        v8::Local<v8::Value> returned;
        bool ok = invoke_native_node_processor_method(v8::Undefined(isolate), function, values, returned, handled);
        if (ok && handled)
            ok = returned->IsTrue();
        else if (ok) {
            se::Value result;
            ok = callbackValue.toObject()->call(args, nullptr, &result) && result.isBoolean() && result.toBoolean();
        }
        bool stateOk = !payload.nodeEvent || readPropagation(*payload.nodeEvent, static_cast<ScriptDispatch *>(payload.nodeEvent->scriptData)->event);
        for (auto *event : argumentEvents) {
            auto &script = *static_cast<ScriptDispatch *>(event->scriptData);
            if (!readPropagation(*event, script.event)) stateOk = false;
            if (!ok) script.failed = true;
        }
        if (!ok && payload.nodeEvent) static_cast<ScriptDispatch *>(payload.nodeEvent->scriptData)->failed = true;
        return ok && stateOk;
    }
};

cc::Node *nodeArgument(const se::State &state) {
    cc::Node *node = nullptr;
    if (!state.args().empty()) sevalue_to_native(state.args()[0], &node, nullptr);
    return node;
}
bool onNodeEvent(se::State &s) {
    const auto &a = s.args();
    auto *node = nodeArgument(s);
    if (!node || a.size() != 8 || !a[1].isString() || !a[2].isNumber() || !a[3].isNumber() || !a[4].isObject()) return false;
    if (cc::bindings::hasNativeNodeShell() && (a[1].toString() == "child-added" || a[1].toString() == "child-removed")) node->ensureRuntimeChildSignals();
    const auto handle = ++nextHandle;
    auto map = callbackMap(a[0].toObject(), true);
    auto *isolate = v8::Isolate::GetCurrent();
    auto context = isolate->GetCurrentContext();
    auto entry = v8::Array::New(isolate, 2);
    if (!entry->Set(context, 0, a[4].toObject()->_getJSObject()).FromMaybe(false)) return false;
    if (a[7].isObject() && a[7].toObject()->getPrivateData() && !entry->Set(context, 1, a[7].toObject()->_getJSObject()).FromMaybe(false)) return false;
    if (map.IsEmpty() || !map->Set(context, v8::Number::New(isolate, static_cast<double>(handle)), entry).FromMaybe(false)) return false;
    auto *listener = new ScriptNodeListener(node, handle);
    listener->addRef();
    listener->callback = a[2].toUint64();
    listener->target = a[3].toUint64();
    listener->once = a[6].toBoolean();
    node->getRuntimeEventProcessor()->listeners(a[5].toBoolean()).on(a[1].toString(), listener);
    listener->release();
    return true;
}
SE_BIND_FUNC(onNodeEvent)
bool queryNodeEvents(se::State &s, bool remove) {
    const auto &a = s.args();
    auto *node = nodeArgument(s);
    if (!node || a.size() != 5 || !a[1].isString() || !a[2].isNumber() || !a[3].isNumber()) return false;
    auto *processor = node->getRuntimeEventProcessor(false);
    if (remove) {
        if (processor) processor->listeners(a[4].toBoolean()).off(a[1].toString(), a[2].toUint64(), a[3].toUint64());
    } else
        s.rval().setBoolean(processor && processor->listeners(a[4].toBoolean()).has(a[1].toString(), a[2].toUint64(), a[3].toUint64()));
    return true;
}
bool offNodeEvent(se::State &s) { return queryNodeEvents(s, true); }
SE_BIND_FUNC(offNodeEvent)
bool hasNodeEvent(se::State &s) { return queryNodeEvents(s, false); }
SE_BIND_FUNC(hasNodeEvent)
bool clearNodeEvents(se::State &s) {
    auto *node = nodeArgument(s);
    if (!node || s.args().size() != 2) return false;
    if (auto *processor = node->getRuntimeEventProcessor(false)) processor->listeners(s.args()[1].toBoolean()).clear();
    return true;
}
SE_BIND_FUNC(clearNodeEvents)
bool removeNodeEventTarget(se::State &s) {
    auto *node = nodeArgument(s);
    if (!node || (s.args().size() != 3 && s.args().size() != 4) || !s.args()[1].isNumber()) return false;
    if (auto *processor = node->getRuntimeEventProcessor(false)) {
        auto &listeners = processor->listeners(s.args()[2].toBoolean());
        listeners.removeTarget(s.args()[1].toUint64());
        // Built-in listeners use the component's native identity. The optional
        // API object lets targetOff remove these alongside its script listeners.
        if (s.args().size() == 4 && s.args()[3].isObject()) {
            auto *target = s.args()[3].toObject();
            const auto *type = target->_getClass();
            if ((type == __jsb_cc_Widget_class || type == __jsb_cc_Button_class || type == __jsb_cc_Toggle_class || type == __jsb_cc_ToggleContainer_class) && target->getPrivateData())
                listeners.removeTarget(reinterpret_cast<uintptr_t>(target->getPrivateData()));
        }
    }
    return true;
}
SE_BIND_FUNC(removeNodeEventTarget)
bool emitNodeEvent(se::State &s) {
    auto *node = nodeArgument(s);
    if (!node || s.args().size() < 2 || !s.args()[1].isString()) return false;
    if (auto *processor = node->getRuntimeEventProcessor(false)) {
        se::ValueArray args(5);
        for (size_t i = 2; i < s.args().size() && i < 7; ++i) args[i - 2] = s.args()[i];
        cc::RuntimeEventTarget::Event payload;
        payload.scriptArguments = &args;
        for (size_t i = 0; i < args.size(); ++i) {
            const auto &value = args[i];
            if (value.isNull())
                payload.arguments[i] = nullptr;
            else if (value.isBoolean())
                payload.arguments[i] = value.toBoolean();
            else if (value.isNumber())
                payload.arguments[i] = value.toDouble();
            else if (value.isString())
                payload.arguments[i] = value.toString();
            else if (value.isObject() && (value.toObject()->_getClass() == __jsb_cc_Node_class || value.toObject()->_getClass() == __jsb_cc_Scene_class)) {
                auto *native = static_cast<cc::Node *>(value.toObject()->getPrivateData());
                payload.arguments[i] = static_cast<cc::CCObject *>(native);
            }
        }
        processor->emit(s.args()[1].toString(), payload);
    }
    return true;
}
SE_BIND_FUNC(emitNodeEvent)
bool dispatchNodeEvent(se::State &s) {
    auto *node = nodeArgument(s);
    if (!node || s.args().size() != 2 || !s.args()[1].isObject()) return false;
    ScriptDispatch script{s.args()[1], {}};
    se::Value type;
    se::Value bubbles;
    if (!script.event.toObject()->getProperty("type", &type) || !type.isString() || !script.event.toObject()->getProperty("bubbles", &bubbles)) return false;
    cc::NodeEvent event;
    event.type = type.toString();
    event.bubbles = bubbles.isBoolean() && bubbles.toBoolean();
    event.scriptData = &script;
    event.retainScriptPath = retainPath;
    event.finishScript = [](cc::NodeEvent &value) { publishEvent(value, *static_cast<ScriptDispatch *>(value.scriptData)); };
    if (!readPropagation(event, script.event)) return false;
    node->getRuntimeEventProcessor()->dispatch(event);
    return true;
}
SE_BIND_FUNC(dispatchNodeEvent)
bool installEventPrototype(se::State &s) {
    if (s.args().empty() || s.args().size() > 4 || !s.args()[0].isObject()) return false;
    eventPrototype.setObject(s.args()[0].toObject(), true);
    if (s.args().size() >= 2 && s.args()[1].isObject()) mousePrototype.setObject(s.args()[1].toObject(), true);
    if (s.args().size() >= 3 && s.args()[2].isObject()) touchPrototype.setObject(s.args()[2].toObject(), true);
    if (!install_native_pointer_events(eventPrototype.toObject(), mousePrototype.isObject() ? mousePrototype.toObject() : nullptr, touchPrototype.isObject() ? touchPrototype.toObject() : nullptr)) return false;
    return s.args().size() != 4 || (s.args()[3].isObject() && processor_binding::install(s.args()[3].toObject()->_getJSObject()));
}
SE_BIND_FUNC(installEventPrototype)

namespace processor_binding {
using Value = v8::Local<v8::Value>;
using Object = v8::Local<v8::Object>;
using Arguments = std::vector<Value>;
enum Method { ON,
              ONCE,
              OFF,
              EMIT,
              DISPATCH,
              HAS,
              TARGET_OFF,
              IS_TOUCH,
              IS_MOUSE,
              HAS_TOUCH,
              HAS_MOUSE,
              HAS_POINTER,
              TRY_ADD,
              NODE,
              ADAPTER_ON,
              ADAPTER_OFF,
              ADAPTER_HAS,
              ADAPTER_CLEAR,
              ADAPTER_REMOVE,
              CALLBACK,
              MIGRATE,
              PUBLIC_ON,
              PUBLIC_OFF,
              PUBLIC_ONCE,
              PUBLIC_EMIT,
              PUBLIC_DISPATCH,
              PUBLIC_HAS,
              PUBLIC_TARGET_OFF,
              MASK_GET,
              MASK_SET };
se::Value nodeClass, processorClass, reflectGet, reflectSet, applyBuiltin, indexBuiltin, stringBuiltin, touchTypes, mouseTypes;
std::array<se::Value, 7> apiMethods;
std::array<se::Value, 6> signalMethods;
std::array<NativeNodeEventListener, 6> signalListeners{};
se::Value maskGetter, maskSetter;
const char *const signalNames[]{"_registerOnTransformChanged", "_registerOnParentChanged", "_registerOnMobilityChanged", "_registerOnLayerChanged", "_registerOnSiblingOrderChanged", "_registerOnLightProbeBakingChanged"};
v8::Global<v8::Private> methodKey, pairKey;
const char *const apiNames[]{"_onEvent", "_offEvent", "_hasEvent", "_clearEvents", "_removeEventTarget", "_emitEvent", "_dispatchEvent"};
auto *isolate() { return v8::Isolate::GetCurrent(); }
auto context() { return isolate()->GetCurrentContext(); }
auto key(const char *text) { return v8::String::NewFromUtf8(isolate(), text).ToLocalChecked(); }
Value undefined() { return v8::Undefined(isolate()); }
Value js(const se::Value &value) { return value.toObject()->_getJSObject(); }
void root(Value value, se::Value &target) {
    se::internal::jsToSeValue(isolate(), value, &target);
    if (target.isObject()) target.setObject(target.toObject(), true);
}
bool truth(Value value) { return value->BooleanValue(isolate()); }
bool fail(const char *text) {
    isolate()->ThrowException(v8::Exception::TypeError(key(text)));
    return false;
}
bool own(Object object, const char *name, Value &value) {
    Value descriptor, data;
    if (object->IsProxy() || !object->GetOwnPropertyDescriptor(context(), key(name)).ToLocal(&descriptor)) return false;
    if (!descriptor->IsObject() || !descriptor.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("value")).ToLocal(&data) || !data->IsObject()) return false;
    return descriptor.As<v8::Object>()->Get(context(), key("value")).ToLocal(&value);
}
cc::Node *touchOwner(Value receiver) {
    if (!receiver->IsObject() || receiver->IsProxy()) return nullptr;
    const auto object = receiver.As<v8::Object>();
    Value node;
    if (!own(object, "_node", node) || !node->IsObject()) return nullptr;
    // Do not probe inherited descriptor fields when a user replaced a field.
    for (const char *name : {"claimedTouchIdList", "_dispatchingTouch", "shouldHandleEventTouch"}) {
        Value descriptor, getter, setter;
        if (!object->GetOwnPropertyDescriptor(context(), key(name)).ToLocal(&descriptor) || !descriptor->IsObject() || !descriptor.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("get")).ToLocal(&getter) || !getter->IsObject() || !descriptor.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("set")).ToLocal(&setter) || !setter->IsObject()) return nullptr;
    }
    se::Value wrapped;
    se::internal::jsToSeValue(isolate(), receiver, &wrapped);
    if (!has_native_pointer_touch_fields(wrapped.toObject())) return nullptr;
    auto *native = se::internal::getPrivate(isolate(), node);
    return native && (native->_getClass() == __jsb_cc_Node_class || native->_getClass() == __jsb_cc_Scene_class) ? static_cast<cc::Node *>(native->getPrivateData()) : nullptr;
}
bool usesMaskAccessor(Value receiver, bool writing) {
    if (!receiver->IsObject() || !(writing ? maskSetter : maskGetter).isObject()) return false;
    Value current = receiver;
    while (current->IsObject() && !current->IsProxy()) {
        const auto object = current.As<v8::Object>();
        Value descriptor, method;
        if (!object->GetOwnPropertyDescriptor(context(), key("_eventMask")).ToLocal(&descriptor)) return false;
        if (descriptor->IsObject()) return own(descriptor.As<v8::Object>(), writing ? "set" : "get", method) && method->StrictEquals(js(writing ? maskSetter : maskGetter));
        current = object->GetPrototype();
    }
    return false;
}
bool get(Value receiver, const char *name, Value &value) {
    if (receiver->IsObject() && !receiver->IsProxy() && cc::bindings::hasLegacyRuntimeMethodTags()) {
        Value descriptor, getter;
        if (!receiver.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key(name)).ToLocal(&descriptor)) return false;
        if (descriptor->IsObject() && own(descriptor.As<v8::Object>(), "get", getter)) {
            bool handled;
            if (!cc::bindings::invokeLegacyRuntimeMethod(receiver, getter, {}, value, handled)) return false;
            if (handled) return true;
        }
    }
    if (std::string(name) == "_eventMask" && usesMaskAccessor(receiver, false)) {
        Value view;
        return get(receiver, "_sharedUint32Arr", view) && get(view, "0", value);
    }
    if (std::string(name) == "shouldHandleEventTouch")
        if (auto *node = touchOwner(receiver)) {
            value = v8::Boolean::New(isolate(), node->getRuntimeEventProcessor()->shouldHandleTouch());
            return true;
        }
    Object boxed;
    if (!receiver->ToObject(context()).ToLocal(&boxed)) return false;
    if (receiver->IsObject()) return boxed->Get(context(), key(name)).ToLocal(&value);
    Value arguments[]{boxed, key(name), receiver};
    return js(reflectGet).As<v8::Function>()->Call(context(), undefined(), 3, arguments).ToLocal(&value);
}
bool set(Value receiver, const char *name, Value value) {
    if (std::string(name) == "_eventMask" && usesMaskAccessor(receiver, true)) {
        Value view;
        return get(receiver, "_sharedUint32Arr", view) && set(view, "0", value);
    }
    if ((std::string(name) == "0" && receiver->IsUint32Array()) || (std::string(name) == "_registeredNodeEventTypeMask" && receiver->IsObject() && !receiver->IsProxy())) {
        const auto object = receiver.As<v8::Object>();
        Value descriptor, writable;
        if (receiver->IsUint32Array() || (object->GetOwnPropertyDescriptor(context(), key(name)).ToLocal(&descriptor) && descriptor->IsObject() && own(descriptor.As<v8::Object>(), "writable", writable) && writable->IsTrue())) {
            const auto written = object->Set(context(), key(name), value);
            return written.IsJust() && (written.FromJust() || fail("Readonly Node event field"));
        }
    }
    if (std::string(name) == "shouldHandleEventTouch")
        if (auto *node = touchOwner(receiver)) {
            node->getRuntimeEventProcessor()->setShouldHandleTouch(truth(value));
            return true;
        }
    Object boxed;
    if (!receiver->ToObject(context()).ToLocal(&boxed)) return false;
    Value arguments[]{boxed, key(name), value, receiver}, written;
    return js(reflectSet).As<v8::Function>()->Call(context(), undefined(), 4, arguments).ToLocal(&written) && (written->IsTrue() || fail("Readonly Node event field"));
}
bool run(Object data, Value receiver, const Arguments &arguments, Value &result);
bool tagged(Value method, Value &data) {
    data = undefined();
    return !method->IsFunction() || method->IsProxy() || methodKey.IsEmpty() || method.As<v8::Object>()->GetPrivate(context(), methodKey.Get(isolate())).ToLocal(&data);
}
bool call(Value method, Value receiver, Arguments arguments, Value &result) {
    Value data;
    if (!tagged(method, data)) return false;
    if (data->IsArray()) return run(data.As<v8::Object>(), receiver, arguments, result);
    bool handled;
    if (!cc::bindings::invokeLegacyRuntimeMethod(receiver, method, arguments, result, handled)) return false;
    if (handled) return true;
    if (!invoke_native_pointer_dispatcher_method(receiver, method, arguments, result, handled)) return false;
    if (handled) return true;
    if (!invoke_native_callback_method(receiver, method, arguments, result, handled)) return false;
    if (handled) return true;
    if (!invoke_native_window_method(receiver, method, arguments, result, handled)) return false;
    if (handled) return true;
    if (!project_native_callback_storage(receiver)) return false;
    for (auto argument : arguments)
        if (!project_native_callback_storage(argument)) return false;
    return method->IsFunction() ? method.As<v8::Function>()->Call(context(), receiver, static_cast<int>(arguments.size()), arguments.data()).ToLocal(&result) : fail("Node event method is not callable");
}
bool dynamic(Value receiver, const char *name, Arguments arguments, Value &result) {
    Value method;
    return get(receiver, name, method) && call(method, receiver, std::move(arguments), result);
}
bool text(Value value, Value &result) {
    Value method;
    if (!context()->Global()->Get(context(), key("String")).ToLocal(&method)) return false;
    if (method->StrictEquals(js(stringBuiltin)) && !value->IsSymbol()) {
        v8::Local<v8::String> string;
        if (!value->ToString(context()).ToLocal(&string)) return false;
        result = string;
        return true;
    }
    return call(method, undefined(), {value}, result);
}
bool emitRaw(const Arguments &arguments, Value &result) {
    se::ValueArray converted(arguments.size());
    for (size_t i = 0; i < arguments.size(); ++i) se::internal::jsToSeValue(isolate(), arguments[i], &converted[i]);
    se::State state(nullptr, converted);
    auto *node = nodeArgument(state);
    if (!node || arguments.size() < 2 || !arguments[1]->IsString()) return fail("Invalid native Node emit arguments");
    if (auto *processor = node->getRuntimeEventProcessor(false)) {
        std::array<Value, 5> values;
        values.fill(undefined());
        se::ValueArray scalar(5);
        cc::RuntimeEventTarget::Event payload;
        for (size_t i = 0; i < 5; ++i) {
            if (i + 2 < arguments.size()) values[i] = arguments[i + 2];
            se::internal::jsToSeValue(isolate(), values[i], &scalar[i]);
            const auto &value = scalar[i];
            if (value.isNull())
                payload.arguments[i] = nullptr;
            else if (value.isBoolean())
                payload.arguments[i] = value.toBoolean();
            else if (value.isNumber())
                payload.arguments[i] = value.toDouble();
            else if (value.isString())
                payload.arguments[i] = value.toString();
            else if (value.isObject() && (value.toObject()->_getClass() == __jsb_cc_Node_class || value.toObject()->_getClass() == __jsb_cc_Scene_class))
                payload.arguments[i] = static_cast<cc::CCObject *>(static_cast<cc::Node *>(value.toObject()->getPrivateData()));
        }
        payload.scriptArguments = &scalar;
        payload.rawScriptArguments = &values;
        processor->emit(converted[1].toString(), payload);
    }
    result = undefined();
    return true;
}
bool api(unsigned index, const Arguments &arguments, Value &result, Value method = {}) {
    if (method.IsEmpty() && !get(js(nodeClass), apiNames[index], method)) return false;
    if (!apiMethods[index].isObject() || !method->StrictEquals(js(apiMethods[index]))) return call(method, js(nodeClass), arguments, result);
    if (index == 5) return emitRaw(arguments, result);
    se::ValueArray converted(arguments.size());
    for (size_t i = 0; i < arguments.size(); ++i) se::internal::jsToSeValue(isolate(), arguments[i], &converted[i]);
    se::State state(nullptr, converted);
    bool ok = index == 0 ? onNodeEvent(state) : index == 1 ? offNodeEvent(state)
                                            : index == 2   ? hasNodeEvent(state)
                                            : index == 3   ? clearNodeEvents(state)
                                            : index == 4   ? removeNodeEventTarget(state)
                                                           : dispatchNodeEvent(state);
    if (!ok) return fail("Invalid native Node event arguments");
    se::internal::seToJsValue(isolate(), state.rval(), &result);
    return true;
}
bool removed(Value processor) {
    Value flag, value, ignored, callbacks;
    if (!get(processor, "shouldHandleEventTouch", flag)) return false;
    if (truth(flag)) {
        if (!dynamic(processor, "_hasTouchListeners", {}, value)) return false;
        if (!truth(value) && !set(processor, "shouldHandleEventTouch", v8::False(isolate()))) return false;
    }
    if (!get(processor, "shouldHandleEventMouse", flag)) return false;
    if (truth(flag)) {
        if (!dynamic(processor, "_hasMouseListeners", {}, value)) return false;
        if (!truth(value) && !set(processor, "shouldHandleEventMouse", v8::False(isolate()))) return false;
    }
    if (!dynamic(processor, "_hasPointerListeners", {}, value)) return false;
    return truth(value) || (get(js(processorClass), "callbacksInvoker", callbacks) && dynamic(callbacks, "emit", {v8::Integer::New(isolate(), 1), processor}, ignored));
}
bool iterate(Value iterable, const std::function<bool(Value)> &body) {
    Object boxed;
    Value method, iterator, next;
    if (!iterable->ToObject(context()).ToLocal(&boxed) || !boxed->Get(context(), v8::Symbol::GetIterator(isolate())).ToLocal(&method) || !call(method, iterable, {}, iterator)) return false;
    if (!iterator->IsObject()) return fail("Node listener iterator is not an object");
    if (!get(iterator, "next", next)) return false;
    while (true) {
        Value step, done, value, ignored;
        if (!call(next, iterator, {}, step)) return false;
        if (!step->IsObject()) return fail("Node listener iterator result is not an object");
        if (!get(step, "done", done)) return false;
        if (truth(done)) return true;
        if (!get(step, "value", value)) return false;
        v8::TryCatch catcher(isolate());
        if (!body(value)) {
            if (catcher.HasCaught()) {
                const auto error = catcher.Exception();
                catcher.Reset();
                if (get(iterator, "return", method) && !method->IsNullOrUndefined()) call(method, iterator, {}, ignored);
                catcher.Reset();
                isolate()->ThrowException(error);
                if (catcher.HasCaught()) catcher.ReThrow();
            }
            return false;
        }
    }
}
void callback(const v8::FunctionCallbackInfo<v8::Value> &args) {
    Arguments values;
    for (int i = 0; i < args.Length(); ++i) values.push_back(args[i]);
    Value result;
    if (run(args.Data().As<v8::Object>(), args.This(), values, result)) args.GetReturnValue().Set(result);
}
bool make(Method kind, const char *name, int length, Object data, bool constructible, Value &result) {
    v8::Local<v8::Function> function;
    if (!data->CreateDataProperty(context(), 0, v8::Integer::New(isolate(), kind)).FromMaybe(false) || !v8::Function::New(context(), callback, data, length, constructible ? v8::ConstructorBehavior::kAllow : v8::ConstructorBehavior::kThrow).ToLocal(&function)) return false;
    function->SetName(key(name));
    if (!function->SetPrivate(context(), methodKey.Get(isolate()), data).FromMaybe(false)) return false;
    result = function;
    return true;
}
bool adapter(Value processor, bool capture, Value &result) {
    Value owner;
    if (!get(processor, "node", owner)) return false;
    const auto object = v8::Object::New(isolate());
    const char *names[]{"on", "off", "hasEventListener", "clear", "removeAll"};
    const int lengths[]{4, 3, 3, 0, 1};
    for (int i = 0; i < 5; ++i) {
        const auto data = v8::Array::New(isolate(), 5);
        Value method;
        if (!data->CreateDataProperty(context(), 1, processor).FromMaybe(false) || !data->CreateDataProperty(context(), 2, owner).FromMaybe(false) || !data->CreateDataProperty(context(), 3, v8::Boolean::New(isolate(), capture)).FromMaybe(false) || !data->CreateDataProperty(context(), 4, object).FromMaybe(false) || !make(static_cast<Method>(ADAPTER_ON + i), names[i], lengths[i], data, false, method) || !object->CreateDataProperty(context(), key(names[i]), method).FromMaybe(false)) return false;
    }
    result = object;
    return true;
}
bool ensure(Value processor, Value &pair) {
    if (!processor->IsObject()) return fail("Node processor receiver is not an object");
    const auto object = processor.As<v8::Object>();
    if (!object->GetPrivate(context(), pairKey.Get(isolate())).ToLocal(&pair)) return false;
    if (pair->IsObject()) return true;
    Value capture, bubble, oldCapture, oldBubble;
    if (!get(processor, "capturingTarget", oldCapture) || !get(processor, "bubblingTarget", oldBubble) || !adapter(processor, true, capture) || !adapter(processor, false, bubble)) return false;
    const auto created = v8::Object::New(isolate());
    pair = created;
    if (!created->CreateDataProperty(context(), key("capturing"), capture).FromMaybe(false) || !created->CreateDataProperty(context(), key("bubbling"), bubble).FromMaybe(false) || !object->SetPrivate(context(), pairKey.Get(isolate()), pair).FromMaybe(false) || !set(processor, "capturingTarget", capture) || !set(processor, "bubblingTarget", bubble)) return false;
    const auto old = v8::Array::New(isolate(), 2), data = v8::Array::New(isolate(), 2);
    Value method, migration, ignored;
    if (!old->CreateDataProperty(context(), 0, oldCapture).FromMaybe(false) || !old->CreateDataProperty(context(), 1, oldBubble).FromMaybe(false) || !data->CreateDataProperty(context(), 1, pair).FromMaybe(false) || !make(MIGRATE, "", 2, data, false, migration) || !get(old, "forEach", method) || !call(method, old, {migration}, ignored)) return false;
    Value ns, director, bind;
    if (!context()->Global()->Get(context(), key("jsb")).ToLocal(&ns) || !get(ns, "Director", director)) return false;
    if (!director->IsNullOrUndefined()) {
        if (!get(director, "_bindPointerMouseState", bind)) return false;
        if (!bind->IsNullOrUndefined() && !call(bind, director, {processor, capture, bubble}, ignored)) return false;
    }
    return true;
}
bool updateMask(Value receiver, const char *field, int32_t bit, bool adding) {
    Value value;
    int32_t mask;
    return get(receiver, field, value) && value->Int32Value(context()).To(&mask) && set(receiver, field, v8::Integer::New(isolate(), adding ? mask | bit : mask & ~bit));
}
bool enableEvent(Value receiver, Value type) {
    const char *const types[]{"transform-changed", "parent-changed", "mobility-changed", "layer-changed", "sibling-order-changed", "light-probe-baking-changed"};
    if (type->StrictEquals(key("active-changed"))) return updateMask(receiver, "_eventMask", 2, true);
    for (unsigned i = 0; i < signalMethods.size(); ++i) {
        if (!type->StrictEquals(key(types[i]))) continue;
        if (i == 0 && !updateMask(receiver, "_eventMask", 1, true)) return false;
        Value value, method, ignored;
        int32_t mask;
        if (!get(receiver, "_registeredNodeEventTypeMask", value) || !value->Int32Value(context()).To(&mask)) return false;
        const auto bit = static_cast<int32_t>(1U << i);
        if (mask & bit) return true;
        if (!get(receiver, signalNames[i], method)) return false;
        auto *native = receiver->IsObject() && !receiver->IsProxy() ? se::internal::getPrivate(isolate(), receiver) : nullptr;
        if (signalListeners[i] && signalMethods[i].isObject() && method->StrictEquals(js(signalMethods[i])) && native && native->getPrivateData() && (native->_getClass() == __jsb_cc_Node_class || native->_getClass() == __jsb_cc_Scene_class)) {
            signalListeners[i](static_cast<cc::Node *>(native->getPrivateData()));
        } else if (!call(method, receiver, {}, ignored))
            return false;
        return updateMask(receiver, "_registeredNodeEventTypeMask", bit, true);
    }
    return true;
}
bool run(Object data, Value receiver, const Arguments &arguments, Value &result) {
    const auto arg = [&](size_t i) -> Value { return i < arguments.size() ? arguments[i] : undefined(); };
    Value stored;
    if (!data->Get(context(), 0).ToLocal(&stored)) return false;
    const auto kind = static_cast<Method>(stored.As<v8::Int32>()->Value());
    result = undefined();
    Value ignored, value, method, pair, owner, processor, capture, self;
    if (kind == MASK_GET || kind == MASK_SET) {
        if (!get(receiver, "_sharedUint32Arr", value)) return false;
        return kind == MASK_GET ? get(value, "0", result) : set(value, "0", arg(0));
    }
    if (kind >= PUBLIC_ON && kind <= PUBLIC_TARGET_OFF) {
        const auto forward = [&](const char *name, Arguments values, Value &returned) {
            Value actual;
            return get(receiver, "_eventProcessor", actual) && dynamic(actual, name, std::move(values), returned);
        };
        if (kind == PUBLIC_ON || kind == PUBLIC_ONCE) {
            if (!enableEvent(receiver, arg(0))) return false;
            const auto useCapture = kind == PUBLIC_ON && arg(3)->IsUndefined() ? v8::False(isolate()).As<v8::Value>() : arg(3);
            return forward(kind == PUBLIC_ON ? "on" : "once", {arg(0), arg(1), arg(2), useCapture}, ignored);
        }
        if (kind == PUBLIC_EMIT) return forward("emit", {arg(0), arg(1), arg(2), arg(3), arg(4), arg(5)}, ignored);
        if (kind == PUBLIC_DISPATCH) return forward("dispatchEvent", {arg(0)}, ignored);
        if (kind == PUBLIC_HAS) return forward("hasEventListener", {arg(0), arg(1), arg(2)}, result);
        if (kind == PUBLIC_OFF) {
            if (!forward("off", {arg(0), arg(1), arg(2), arg(3)->IsUndefined() ? v8::False(isolate()).As<v8::Value>() : arg(3)}, ignored) || !forward("hasEventListener", {arg(0)}, value)) return false;
            if (truth(value)) return true;
            if (arg(0)->StrictEquals(key("transform-changed"))) return updateMask(receiver, "_eventMask", 1, false);
            if (arg(0)->StrictEquals(key("active-changed"))) return updateMask(receiver, "_eventMask", 2, false);
            return true;
        }
        if (!forward("targetOff", {arg(0)}, ignored)) return false;
        for (const auto &event : {std::pair<const char *, int32_t>{"transform-changed", 1}, {"active-changed", 2}}) {
            int32_t mask;
            if (!get(receiver, "_eventMask", value) || !value->Int32Value(context()).To(&mask)) return false;
            if (!(mask & event.second)) continue;
            if (!forward("hasEventListener", {key(event.first)}, value)) return false;
            if (!truth(value) && !updateMask(receiver, "_eventMask", event.second, false)) return false;
        }
        return true;
    }
    if (kind == NODE) return get(receiver, "_node", result);
    if (kind == IS_TOUCH || kind == IS_MOUSE) {
        const auto types = js(kind == IS_TOUCH ? touchTypes : mouseTypes);
        if (!get(types, "indexOf", method)) return false;
        if (method->StrictEquals(js(indexBuiltin))) {
            const auto array = types.As<v8::Array>();
            bool found = false;
            for (uint32_t i = 0; i < array->Length(); ++i) {
                if (!array->Get(context(), i).ToLocal(&value)) return false;
                if (value->StrictEquals(arg(0))) {
                    found = true;
                    break;
                }
            }
            result = v8::Boolean::New(isolate(), found);
            return true;
        }
        if (!call(method, types, {arg(0)}, value)) return false;
        result = v8::Boolean::New(isolate(), !value->StrictEquals(v8::Integer::New(isolate(), -1)));
        return true;
    }
    if (kind == HAS_TOUCH || kind == HAS_MOUSE) {
        const auto types = js(kind == HAS_TOUCH ? touchTypes : mouseTypes).As<v8::Array>();
        for (uint32_t i = 0; i < types->Length(); ++i) {
            if (!types->Get(context(), i).ToLocal(&value) || !dynamic(receiver, "hasEventListener", {value}, result)) return false;
            if (truth(result)) {
                result = v8::True(isolate());
                return true;
            }
        }
        result = v8::False(isolate());
        return true;
    }
    if (kind == HAS_POINTER) {
        if (!dynamic(receiver, "_hasTouchListeners", {}, result)) return false;
        if (truth(result)) {
            result = v8::True(isolate());
            return true;
        }
        return dynamic(receiver, "_hasMouseListeners", {}, result);
    }
    if (kind == TRY_ADD) {
        Value touch, mouse;
        if (!dynamic(receiver, "_isTouchEvent", {arg(0)}, touch) || !dynamic(receiver, "_isMouseEvent", {arg(0)}, mouse)) return false;
        if (truth(touch)) {
            if (!set(receiver, "shouldHandleEventTouch", v8::True(isolate()))) return false;
        } else if (truth(mouse) && !set(receiver, "shouldHandleEventMouse", v8::True(isolate())))
            return false;
        if (truth(touch) || truth(mouse)) {
            if (!dynamic(receiver, "_hasPointerListeners", {}, value)) return false;
            if (!truth(value) || native_pointer_needs_script_route(touchOwner(receiver))) {
                if (!get(js(processorClass), "callbacksInvoker", value) || !dynamic(value, "emit", {v8::Integer::New(isolate(), 0), receiver}, ignored)) return false;
            }
        }
        return true;
    }
    if (kind == TARGET_OFF) {
        for (const char *field : {"capturingTarget", "bubblingTarget"}) {
            if (!get(receiver, field, value)) return false;
            if (!value->IsNullOrUndefined() && !dynamic(value, "removeAll", {arg(0)}, ignored)) return false;
        }
        return removed(receiver);
    }
    if (kind == EMIT || kind == DISPATCH) {
        NativeEventScope scope;
        if (!get(js(nodeClass), apiNames[kind == EMIT ? 5 : 6], method)) return false;
        if (!get(receiver, "node", owner)) return false;
        if (kind == EMIT) {
            if (!text(arg(0), value)) return false;
            Arguments values{owner, value};
            values.insert(values.end(), arguments.begin() + (arguments.empty() ? 0 : 1), arguments.end());
            if (!api(5, values, ignored, method)) return false;
        } else if (!api(6, {owner, arg(0)}, ignored, method))
            return false;
        if (scope.failed()) {
            if (!scope.frame()->_getJSObject()->Get(context(), key("error")).ToLocal(&value)) return false;
            scope.restore();
            isolate()->ThrowException(value);
            return false;
        }
        return true;
    }
    if (kind <= HAS) {
        if (!ensure(receiver, pair)) return false;
        if (kind == HAS) {
            if (!get(pair, "bubbling", value) || !dynamic(value, "hasEventListener", {arg(0), arg(1), arg(2)}, result)) return false;
            return truth(result) || (get(pair, "capturing", value) && dynamic(value, "hasEventListener", {arg(0), arg(1), arg(2)}, result));
        }
        if (!get(pair, truth(arg(3)) ? "capturing" : "bubbling", value)) return false;
        if (kind == OFF) return dynamic(value, "off", {arg(0), arg(1), arg(2)}, ignored);
        return dynamic(value, "on", kind == ONCE ? Arguments{arg(0), arg(1), arg(2), v8::True(isolate())} : Arguments{arg(0), arg(1), arg(2)}, result);
    }
    if (kind == MIGRATE) {
        if (!truth(arg(0))) return true;
        if (!data->Get(context(), 1).ToLocal(&pair) || !get(pair, arg(1)->StrictEquals(v8::Integer::New(isolate(), 0)) ? "capturing" : "bubbling", self)) return false;
        Value object, keys, table;
        if (!context()->Global()->Get(context(), key("Object")).ToLocal(&object) || !get(object, "keys", method) || !get(arg(0), "_callbackTable", table) || !call(method, object, {table}, keys)) return false;
        if (!iterate(keys, [&](Value type) {
                Value map, list, infos;
                if (!get(arg(0), "_callbackTable", map)) return false;
                Object boxed;
                v8::Local<v8::Name> name;
                if (!map->ToObject(context()).ToLocal(&boxed) || !native_pointer_property_key(type, name) || !boxed->Get(context(), name).ToLocal(&list) || !get(list, "callbackInfos", infos)) return false;
                return iterate(infos, [&](Value info) { Value callback, target, once; return !truth(info) || (get(info, "callback", callback) && get(info, "target", target) && get(info, "once", once) && dynamic(self, "on", {type, callback, target, once}, ignored)); });
            })) return false;
        return dynamic(arg(0), "clear", {}, ignored);
    }
    if (!data->Get(context(), 1).ToLocal(&processor)) return false;
    if (kind == CALLBACK) {
        Value callback, target, once, adapter, type;
        if (!data->Get(context(), 2).ToLocal(&callback) || !data->Get(context(), 3).ToLocal(&target) || !data->Get(context(), 4).ToLocal(&once) || !data->Get(context(), 5).ToLocal(&adapter) || !data->Get(context(), 6).ToLocal(&type)) return false;
        v8::TryCatch catcher(isolate());
        const auto invoke = [&] {
            if (truth(once) && !removed(processor)) return false;
            bool cc, valid;
            if (!native_callback_target_state(target, cc, valid)) return false;
            if (!valid) return dynamic(adapter, "off", {type, callback, target}, ignored);
            if (!get(callback, "apply", method)) return false;
            const auto actualReceiver = truth(target) ? target : undefined();
            if (method->StrictEquals(js(applyBuiltin))) return call(callback, actualReceiver, arguments, ignored);
            const auto array = v8::Array::New(isolate(), static_cast<int>(arguments.size()));
            for (uint32_t i = 0; i < arguments.size(); ++i)
                if (!array->CreateDataProperty(context(), i, arguments[i]).FromMaybe(false)) return false;
            return call(method, callback, {actualReceiver, array}, ignored);
        };
        const bool ok = invoke();
        if (!ok && catcher.HasCaught()) {
            if (!has_native_event_caller()) {
                catcher.ReThrow();
                return false;
            }
            const auto error = catcher.Exception();
            catcher.Reset();
            se::HandleObject envelope(se::Object::createPlainObject());
            envelope->_getJSObject()->CreateDataProperty(context(), key("error"), error).Check();
            capture_native_event_error(envelope.get());
            if (catcher.HasCaught()) {
                catcher.ReThrow();
                return false;
            }
        }
        result = v8::Boolean::New(isolate(), ok);
        return true;
    }
    if (!data->Get(context(), 2).ToLocal(&owner) || !data->Get(context(), 3).ToLocal(&capture) || !data->Get(context(), 4).ToLocal(&self)) return false;
    if (kind == ADAPTER_ON) {
        if (!dynamic(processor, "_tryEmittingAddEvent", {arg(0)}, ignored) || !dynamic(self, "hasEventListener", {arg(0), arg(1), arg(2)}, value)) return false;
        result = arg(1);
        if (truth(value)) return true;
        Value type, callbackName, label;
        const auto stored = v8::Array::New(isolate(), 7);
        Value dispatch;
        if (!stored->CreateDataProperty(context(), 1, processor).FromMaybe(false) || !stored->CreateDataProperty(context(), 2, arg(1)).FromMaybe(false) || !stored->CreateDataProperty(context(), 3, arg(2)).FromMaybe(false) || !stored->CreateDataProperty(context(), 4, arg(3)).FromMaybe(false) || !stored->CreateDataProperty(context(), 5, self).FromMaybe(false) || !stored->CreateDataProperty(context(), 6, arg(0)).FromMaybe(false) || !make(CALLBACK, "", 0, stored, false, dispatch)) return false;
        Value object, define;
        const auto descriptor = v8::Object::New(isolate());
        if (!context()->Global()->Get(context(), key("Object")).ToLocal(&object) || !get(object, "defineProperty", define) || !text(arg(0), type) || !get(arg(1), "name", callbackName)) return false;
        if (!truth(callbackName)) callbackName = key("anonymous");
        v8::Local<v8::String> typeText, nameText;
        if (!type->ToString(context()).ToLocal(&typeText) || !callbackName->ToString(context()).ToLocal(&nameText)) return false;
        label = v8::String::Concat(isolate(), v8::String::Concat(isolate(), v8::String::Concat(isolate(), key("node:"), typeText), key(":")), nameText);
        if (!descriptor->CreateDataProperty(context(), key("value"), label).FromMaybe(false) || !call(define, object, {dispatch, key("name"), descriptor}, ignored) || !get(js(nodeClass), apiNames[0], method) || !text(arg(0), type)) return false;
        uint64_t callbackId, targetId;
        bool cc, valid;
        if (!native_event_identity(arg(1), callbackId) || !native_event_identity(arg(2), targetId) || !native_callback_target_state(arg(2), cc, valid, false)) return false;
        return api(0, {owner, type, v8::Number::New(isolate(), static_cast<double>(callbackId)), v8::Number::New(isolate(), static_cast<double>(targetId)), dispatch, capture, v8::Boolean::New(isolate(), truth(arg(3))), cc ? arg(2) : undefined()}, ignored, method);
    }
    if (kind == ADAPTER_CLEAR) return api(3, {owner, capture}, ignored) && removed(processor);
    if (kind == ADAPTER_REMOVE) {
        if (arg(0)->IsString() || arg(0)->IsNumber()) return dynamic(self, "off", {arg(0)}, ignored);
        if (!truth(arg(0))) return true;
        uint64_t id;
        if (!get(js(nodeClass), apiNames[4], method) || !native_event_identity(arg(0), id)) return false;
        return api(4, {owner, v8::Number::New(isolate(), static_cast<double>(id)), capture, arg(0)}, ignored, method) && removed(processor);
    }
    if (kind == ADAPTER_HAS && truth(arg(1))) {
        bool cc, valid;
        if (!native_callback_target_state(arg(2), cc, valid)) return false;
        if (!valid) {
            result = v8::False(isolate());
            return true;
        }
    }
    Value type;
    uint64_t callbackId = 0, targetId;
    if (!get(js(nodeClass), apiNames[kind == ADAPTER_OFF ? 1 : 2], method) || !text(arg(0), type) || (truth(arg(1)) && !native_event_identity(arg(1), callbackId)) || !native_event_identity(arg(2), targetId) || !api(kind == ADAPTER_OFF ? 1 : 2, {owner, type, v8::Number::New(isolate(), static_cast<double>(callbackId)), v8::Number::New(isolate(), static_cast<double>(targetId)), capture}, result, method)) return false;
    return kind != ADAPTER_OFF || (removed(processor) && (result = undefined(), true));
}
void initialize(se::Object *native, const NativeNodeEventListener *listeners) {
    nodeClass.setObject(native, true);
    methodKey.Reset(isolate(), v8::Private::New(isolate(), key("cc.node.processor.method")));
    pairKey.Reset(isolate(), v8::Private::New(isolate(), key("cc.node.processor.adapters")));
    const auto global = context()->Global();
    Value object, prototype, method;
    global->Get(context(), key("Reflect")).ToLocal(&object);
    get(object, "get", method);
    root(method, reflectGet);
    get(object, "set", method);
    root(method, reflectSet);
    global->Get(context(), key("Function")).ToLocal(&object);
    get(object, "prototype", prototype);
    get(prototype, "apply", method);
    root(method, applyBuiltin);
    global->Get(context(), key("Array")).ToLocal(&object);
    get(object, "prototype", prototype);
    get(prototype, "indexOf", method);
    root(method, indexBuiltin);
    global->Get(context(), key("String")).ToLocal(&method);
    root(method, stringBuiltin);
    for (unsigned i = 0; i < signalMethods.size(); ++i) {
        if (get(__jsb_cc_Node_proto->_getJSObject(), signalNames[i], method)) root(method, signalMethods[i]);
        signalListeners[i] = listeners ? listeners[i] : nullptr;
    }
}
bool install(Object metadata) {
    Value type, prototype, descriptors, expected, current, original, selected, flag;
    if (!get(metadata, "processor", type) || !type->IsObject() || !get(type, "prototype", prototype) || !prototype->IsObject() || !get(metadata, "descriptors", descriptors) || !descriptors->IsObject()) return false;
    root(type, processorClass);

    const char *const touch[]{"touch-start", "touch-move", "touch-end", "touch-cancel"};
    const char *const mouse[]{"mouse-down", "mouse-enter", "mouse-move", "mouse-leave", "mouse-up", "mouse-wheel"};
    for (bool isTouch : {true, false}) {
        const auto array = v8::Array::New(isolate(), isTouch ? 4 : 6);
        for (uint32_t i = 0; i < (isTouch ? 4U : 6U); ++i)
            if (!array->CreateDataProperty(context(), i, key(isTouch ? touch[i] : mouse[i])).FromMaybe(false)) return false;
        root(array, isTouch ? touchTypes : mouseTypes);
    }
    const char *names[]{"on", "once", "off", "emit", "dispatchEvent", "hasEventListener", "targetOff", "_isTouchEvent", "_isMouseEvent", "_hasTouchListeners", "_hasMouseListeners", "_hasPointerListeners", "_tryEmittingAddEvent", "node"};
    const int lengths[]{3, 3, 3, 1, 1, 3, 1, 1, 1, 0, 0, 0, 1, 0};
    for (int i = 0; i <= NODE; ++i) {
        const bool getter = i == NODE;
        if (!get(descriptors, names[i], expected)) return false;
        if (!expected->IsObject()) continue;
        if (!expected.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key(getter ? "get" : "value")).ToLocal(&original)) return false;
        if (!original->IsObject() || !get(expected, getter ? "get" : "value", original) || !prototype.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key(names[i])).ToLocal(&current) || !current->IsObject() || !current.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key(getter ? "get" : "value")).ToLocal(&selected)) continue;
        if (!selected->IsObject() || !get(current, getter ? "get" : "value", selected) || !selected->StrictEquals(original) || !get(current, "configurable", flag) || !flag->IsTrue()) continue;
        Value method, enumerable, writable;
        if (!make(static_cast<Method>(i), getter ? "get node" : i <= HAS ? ""
                                                                         : names[i],
                  lengths[i], v8::Array::New(isolate(), 1), i <= HAS, method) ||
            !get(current, "enumerable", enumerable)) return false;
        if (getter) {
            Value setter;
            if (!get(current, "set", setter)) return false;
            v8::PropertyDescriptor descriptor(method, setter);
            descriptor.set_enumerable(truth(enumerable));
            descriptor.set_configurable(true);
            if (!prototype.As<v8::Object>()->DefineProperty(context(), key(names[i]), descriptor).FromMaybe(false)) return false;
        } else {
            if (!get(current, "writable", writable)) return false;
            v8::PropertyDescriptor descriptor(method, truth(writable));
            descriptor.set_enumerable(truth(enumerable));
            descriptor.set_configurable(true);
            if (!prototype.As<v8::Object>()->DefineProperty(context(), key(names[i]), descriptor).FromMaybe(false)) return false;
        }
    }
    return true;
}
void cleanup() {
    nodeClass.setUndefined();
    processorClass.setUndefined();
    reflectGet.setUndefined();
    reflectSet.setUndefined();
    applyBuiltin.setUndefined();
    indexBuiltin.setUndefined();
    stringBuiltin.setUndefined();
    touchTypes.setUndefined();
    mouseTypes.setUndefined();
    for (auto &method : apiMethods) method.setUndefined();
    for (auto &method : signalMethods) method.setUndefined();
    signalListeners.fill(nullptr);
    maskGetter.setUndefined();
    maskSetter.setUndefined();
    methodKey.Reset();
    pairKey.Reset();
}
bool captureAPIs() {
    Value selected;
    for (unsigned i = 0; i < apiMethods.size(); ++i) {
        if (!get(js(nodeClass), apiNames[i], selected) || !selected->IsFunction()) return false;
        root(selected, apiMethods[i]);
    }
    return true;
}
bool installNodeAPIs(Object metadata) {
    Value prototype, expected;
    if (!get(metadata, "prototype", prototype)) return false;
    if (!prototype->IsUndefined()) {
        if (!prototype->IsObject()) return fail("Invalid Node event prototype");
        const char *const names[]{"on", "off", "once", "emit", "dispatchEvent", "hasEventListener", "targetOff"};
        const int lengths[]{3, 3, 4, 6, 1, 3, 1};
        for (unsigned i = 0; i < 7; ++i) {
            Value method;
            if (!make(static_cast<Method>(PUBLIC_ON + i), "", lengths[i], v8::Array::New(isolate(), 1), true, method) || !set(prototype, names[i], method)) return false;
        }
    }
    if (!get(metadata, "mask", expected)) return false;
    if (expected->IsUndefined()) return true;
    if (!expected->IsObject()) return fail("Invalid Node event mask descriptor");
    Value current, originalGet, originalSet, actualGet, actualSet, configurable, enumerable, getter, setter;
    const auto nodePrototype = __jsb_cc_Node_proto->_getJSObject();
    if (!nodePrototype->GetOwnPropertyDescriptor(context(), key("_eventMask")).ToLocal(&current)) return false;
    if (!current->IsObject() || !own(expected.As<v8::Object>(), "get", originalGet) || !own(expected.As<v8::Object>(), "set", originalSet) || !own(current.As<v8::Object>(), "get", actualGet) || !own(current.As<v8::Object>(), "set", actualSet) || !actualGet->StrictEquals(originalGet) || !actualSet->StrictEquals(originalSet) || !get(current, "configurable", configurable) || !configurable->IsTrue()) return true;
    if (!make(MASK_GET, "get", 0, v8::Array::New(isolate(), 1), false, getter) || !make(MASK_SET, "set", 1, v8::Array::New(isolate(), 1), false, setter) || !get(current, "enumerable", enumerable)) return false;
    v8::PropertyDescriptor descriptor(getter, setter);
    descriptor.set_enumerable(truth(enumerable));
    descriptor.set_configurable(true);
    if (!nodePrototype->DefineProperty(context(), key("_eventMask"), descriptor).FromMaybe(false)) return false;
    root(getter, maskGetter);
    root(setter, maskSetter);
    return true;
}
} // namespace processor_binding

bool nodeInputEnabled(se::State &s) {
    auto *node = nodeArgument(s);
    if (!node || s.args().size() != 1) return false;
    const auto *processor = node->getRuntimeEventProcessor(false);
    s.rval().setBoolean(processor && processor->isEnabled());
    return true;
}
SE_BIND_FUNC(nodeInputEnabled)

bool setNodeInputEnabled(se::State &s) {
    auto *node = nodeArgument(s);
    if (!node || s.args().size() != 3 || !s.args()[1].isBoolean() || !s.args()[2].isBoolean()) return false;
    node->getRuntimeEventProcessor()->setEnabled(s.args()[1].toBoolean(), s.args()[2].toBoolean());
    return true;
}
SE_BIND_FUNC(setNodeInputEnabled)

bool inputOrderRevision(se::State &s) {
    s.rval().setDouble(static_cast<double>(cc::NodeEventProcessor::getInputOrderRevision()));
    return true;
}
SE_BIND_FUNC(inputOrderRevision)

bool nodeInputMasks(se::State &s) {
    auto *node = nodeArgument(s);
    if (!node || s.args().size() != 1) return false;
    se::HandleObject list(se::Object::createArrayObject(0));
    uint32_t index = 0, count = 0;
    for (auto *current = node; current; current = current->getParent(), ++index) {
        auto *mask = current->getUIComponent(cc::Mask::TYPE_ID);
        if (!mask) continue;
        se::Value component;
        if (!native_ptr_to_seval(static_cast<cc::Mask *>(mask), &component)) return false;
        se::HandleObject item(se::Object::createPlainObject());
        item->setProperty("index", se::Value(index));
        item->setProperty("comp", component);
        list->setArrayElement(count++, se::Value(item));
    }
    if (count)
        s.rval().setObject(list);
    else
        s.rval().setNull();
    return true;
}
SE_BIND_FUNC(nodeInputMasks)
} // namespace

bool invoke_native_node_processor_method(v8::Local<v8::Value> receiver, v8::Local<v8::Value> method, const std::vector<v8::Local<v8::Value>> &arguments, v8::Local<v8::Value> &result, bool &handled) {
    v8::Local<v8::Value> data;
    handled = false;
    if (!processor_binding::tagged(method, data)) return false;
    if (!data->IsArray()) return true;
    handled = true;
    return processor_binding::run(data.As<v8::Object>(), receiver, arguments, result);
}
bool install_native_node_event_apis(v8::Local<v8::Object> metadata) {
    return processor_binding::installNodeAPIs(metadata);
}

bool dispatch_bound_node_event(cc::Node *node, cc::NodeEvent &event, const se::Value &value, bool &scriptFailed) {
    ScriptDispatch script{value, {}};
    struct Restore {
        cc::NodeEvent &event;
        void *data;
        decltype(event.retainScriptPath) retain;
        decltype(event.finishScript) finish;
        ~Restore() {
            event.scriptData = data;
            event.retainScriptPath = retain;
            event.finishScript = finish;
        }
    } restore{event, event.scriptData, event.retainScriptPath, event.finishScript};
    event.scriptData = &script;
    event.retainScriptPath = retainPath;
    event.finishScript = [](cc::NodeEvent &event) { publishEvent(event, *static_cast<ScriptDispatch *>(event.scriptData)); };
    const bool ok = readPropagation(event, value) && node->getRuntimeEventProcessor()->dispatch(event);
    scriptFailed = script.failed;
    return ok;
}
bool ensure_bound_node_event_view(cc::NodeEvent &event, se::Value &value) {
    if (!event.scriptData && !createScriptEvent(event)) return false;
    auto &script = *static_cast<ScriptDispatch *>(event.scriptData);
    if (!publishEvent(event, script)) return false;
    value = script.event;
    return true;
}
bool read_bound_node_event_view(cc::NodeEvent &event, const se::Value &value) {
    return readPropagation(event, value);
}
bool ensure_pointer_event_view(cc::PointerEvent &event, se::Value &value) {
    if (!event.scriptCache) {
        if (!createScriptEvent(event)) return false;
        event.scriptData = nullptr;
        event.retainScriptPath = nullptr;
        event.finishScript = nullptr;
    }
    auto &script = *static_cast<ScriptDispatch *>(event.scriptCache);
    if (!publishEvent(event, script)) return false;
    value = script.event;
    return true;
}
bool existing_pointer_event_view(cc::PointerEvent &event, se::Value &value) {
    if (!event.scriptCache) return false;
    value = static_cast<ScriptDispatch *>(event.scriptCache)->event;
    return true;
}
bool select_pointer_input_touch(cc::PointerEvent &event, size_t index) {
    if (!event.scriptCache) return true;
    auto &script = *static_cast<ScriptDispatch *>(event.scriptCache);
    se::Value touch;
    if (!script.changedTouches.isObject() || index > UINT32_MAX || !script.changedTouches.toObject()->getArrayElement(static_cast<uint32_t>(index), &touch)) return false;
    // Keep the array captured before the first listener, even when a callback
    // replaces event._touches. Entries within that captured array remain live.
    if (touch.isObject())
        script.originalTouch.setObject(touch.toObject(), true);
    else
        script.originalTouch = touch;
    event.setTouch(touch.isObject() ? get_native_touch(touch.toObject()) : nullptr);
    return script.event.toObject()->setProperty("touch", touch) && script.event.toObject()->setProperty("propagationStopped", se::Value(false)) && script.event.toObject()->setProperty("propagationImmediateStopped", se::Value(false));
}
bool pointer_original_touch_view(cc::PointerEvent &event, se::Value &value) {
    if (!event.scriptCache) return false;
    value = static_cast<ScriptDispatch *>(event.scriptCache)->originalTouch;
    return true;
}
bool read_pointer_event_view(cc::PointerEvent &event, const se::Value &value) {
    v8::Local<v8::Value> swallow;
    if (!readPropagation(event, value) || !value.toObject()->_getJSObject()->Get(v8::Isolate::GetCurrent()->GetCurrentContext(),
                                                                                 v8::String::NewFromUtf8Literal(v8::Isolate::GetCurrent(), "preventSwallow"))
                                               .ToLocal(&swallow)) return false;
    event.preventSwallow = swallow->BooleanValue(v8::Isolate::GetCurrent());
    return true;
}

bool register_node_events(se::Object *nodeClass, const NativeNodeEventListener *listeners) {
    processor_binding::initialize(nodeClass, listeners);
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        while (!scriptNodes.empty()) scriptNodes.begin()->first->getRuntimeEventProcessor(false)->clear();
        nextHandle = 0;
        eventPrototype.setUndefined();
        mousePrototype.setUndefined();
        touchPrototype.setUndefined();
        processor_binding::cleanup();
    });
    if (!nodeClass->defineFunction("_inputEnabled", _SE(nodeInputEnabled)) || !nodeClass->defineFunction("_setInputEnabled", _SE(setNodeInputEnabled)) || !nodeClass->defineFunction("_inputOrderRevision", _SE(inputOrderRevision)) || !nodeClass->defineFunction("_inputMasks", _SE(nodeInputMasks)) || !nodeClass->defineFunction("_installEventPrototype", _SE(installEventPrototype)) || !nodeClass->defineFunction("_installUITransformSignals", _SE(installUITransformSignals)) || !nodeClass->defineFunction("_onEvent", _SE(onNodeEvent)) || !nodeClass->defineFunction("_offEvent", _SE(offNodeEvent)) || !nodeClass->defineFunction("_hasEvent", _SE(hasNodeEvent)) || !nodeClass->defineFunction("_clearEvents", _SE(clearNodeEvents)) || !nodeClass->defineFunction("_removeEventTarget", _SE(removeNodeEventTarget)) || !nodeClass->defineFunction("_emitEvent", _SE(emitNodeEvent)) || !nodeClass->defineFunction("_dispatchEvent", _SE(dispatchNodeEvent))) return false;
    se::Value setup;
    auto *isolate = v8::Isolate::GetCurrent();
    if (!cc::bindings::registerLegacyBindingMethod(nodeClass, "_inputEnabled", nodeInputEnabled) || !cc::bindings::registerLegacyBindingMethod(nodeClass, "_setInputEnabled", setNodeInputEnabled) || !cc::bindings::registerLegacyBindingMethod(nodeClass, "_inputOrderRevision", inputOrderRevision) || !cc::bindings::registerLegacyBindingMethod(nodeClass, "_inputMasks", nodeInputMasks)) return false;
    if (!cc::bindings::registerLegacyBindingMethod(nodeClass, "_installUITransformSignals", installUITransformSignals)) return false;
    return processor_binding::captureAPIs() && nodeClass->getProperty("_installEventPrototype", &setup) && setup.isObject() && setup.toObject()->_getJSObject()->DefineOwnProperty(isolate->GetCurrentContext(), v8::String::NewFromUtf8Literal(isolate, "length"), v8::Integer::New(isolate, 4), static_cast<v8::PropertyAttribute>(v8::ReadOnly | v8::DontEnum)).FromMaybe(false);
}
#else
bool ensure_bound_node_event_view(cc::NodeEvent &, se::Value &) { return false; }
bool read_bound_node_event_view(cc::NodeEvent &, const se::Value &) { return false; }
bool register_node_events(se::Object *, const NativeNodeEventListener *) { return false; }
bool dispatch_bound_node_event(cc::Node *, cc::NodeEvent &, const se::Value &, bool &) { return false; }
bool ensure_pointer_event_view(cc::PointerEvent &, se::Value &) { return false; }
bool existing_pointer_event_view(cc::PointerEvent &, se::Value &) { return false; }
bool select_pointer_input_touch(cc::PointerEvent &, size_t) { return false; }
bool pointer_original_touch_view(cc::PointerEvent &, se::Value &) { return false; }
bool read_pointer_event_view(cc::PointerEvent &, const se::Value &) { return false; }
#endif
