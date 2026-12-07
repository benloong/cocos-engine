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
    #include "bindings/manual/jsb_conversions.h"
    #include "bindings/manual/jsb_node_shell.h"
    #include "bindings/manual/jsb_pointer_dispatcher.h"
    #include "bindings/manual/jsb_pointer_touch_state.h"
    #include "bindings/manual/jsb_touch.h"
    #include "core/input/PointerEvent.h"
    #include "core/scene-graph/Node.h"
    #include "core/scene-graph/NodeEventProcessor.h"

namespace {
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

bool resolveValueView(const cc::RuntimeEventTarget::Vec2View *view, se::Value &result) {
    if (!view) {
        result.setNull();
        return true;
    }
    if (!view->scriptValue) {
        se::Value value;
        if (se::NativePtrToObjectMap::isValid()) {
            if (auto *wrapper = se::NativePtrToObjectMap::findFirst(view->owner)) {
                if (view->slot == 0 && wrapper->_getClass() == __jsb_cc_UITransform_class &&
                    !wrapper->getProperty("_anchorPoint", &value)) return false;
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
        if (payload.scriptArgumentArray) {
            const auto &array = *static_cast<const se::Value *>(payload.scriptArgumentArray);
            se::Value callback, result;
            return callbackValue.toObject()->getProperty("invokeWithArguments", &callback) && callback.isObject() &&
                   callback.toObject()->call({array}, nullptr, &result) && result.isBoolean() && result.toBoolean();
        }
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
        se::Value result;
        const bool ok = callbackValue.toObject()->call(args, nullptr, &result) && result.isBoolean() && result.toBoolean();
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
    const auto &type = a[1].toString();
    if (type.rfind("touch-", 0) == 0 || type.rfind("mouse-", 0) == 0) {
        se::Value processor;
        if (cc::bindings::getNativeNodeProcessor(node, processor) && processor.isObject()) {
            return set_pointer_processor_registered(processor.toObject(), true);
        }
    }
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
        const bool boxed = s.args().size() == 3 && s.args()[2].isObject() && s.args()[2].toObject()->isArray();
        if (boxed) {
            for (size_t i = 0; i < args.size(); ++i) s.args()[2].toObject()->getArrayElement(i, &args[i]);
        } else {
            for (size_t i = 2; i < s.args().size() && i < 7; ++i) args[i - 2] = s.args()[i];
        }
        cc::RuntimeEventTarget::Event payload;
        payload.scriptArguments = &args;
        if (boxed) payload.scriptArgumentArray = &s.args()[2];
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

void bind_node_event_prototypes(se::Object *event, se::Object *mouse, se::Object *touch) {
    eventPrototype.setObject(event, true);
    mousePrototype.setObject(mouse, true);
    touchPrototype.setObject(touch, true);
}

bool register_node_events(se::Object *nodeClass) {
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        while (!scriptNodes.empty()) scriptNodes.begin()->first->getRuntimeEventProcessor(false)->clear();
        nextHandle = 0;
        eventPrototype.setUndefined();
        mousePrototype.setUndefined();
        touchPrototype.setUndefined();
    });
    if (!nodeClass->defineFunction("_inputEnabled", _SE(nodeInputEnabled)) || !nodeClass->defineFunction("_setInputEnabled", _SE(setNodeInputEnabled)) || !nodeClass->defineFunction("_inputOrderRevision", _SE(inputOrderRevision)) || !nodeClass->defineFunction("_inputMasks", _SE(nodeInputMasks)) || !nodeClass->defineFunction("_onEvent", _SE(onNodeEvent)) || !nodeClass->defineFunction("_offEvent", _SE(offNodeEvent)) || !nodeClass->defineFunction("_hasEvent", _SE(hasNodeEvent)) || !nodeClass->defineFunction("_clearEvents", _SE(clearNodeEvents)) || !nodeClass->defineFunction("_removeEventTarget", _SE(removeNodeEventTarget)) || !nodeClass->defineFunction("_emitEvent", _SE(emitNodeEvent)) || !nodeClass->defineFunction("_dispatchEvent", _SE(dispatchNodeEvent))) return false;
    if (!cc::bindings::registerLegacyBindingMethod(nodeClass, "_inputEnabled", nodeInputEnabled) || !cc::bindings::registerLegacyBindingMethod(nodeClass, "_setInputEnabled", setNodeInputEnabled) || !cc::bindings::registerLegacyBindingMethod(nodeClass, "_inputOrderRevision", inputOrderRevision) || !cc::bindings::registerLegacyBindingMethod(nodeClass, "_inputMasks", nodeInputMasks)) return false;
    return true;
}
#else
bool ensure_bound_node_event_view(cc::NodeEvent &, se::Value &) { return false; }
bool read_bound_node_event_view(cc::NodeEvent &, const se::Value &) { return false; }
bool register_node_events(se::Object *) { return false; }
void bind_node_event_prototypes(se::Object *, se::Object *, se::Object *) {}
bool dispatch_bound_node_event(cc::Node *, cc::NodeEvent &, const se::Value &, bool &) { return false; }
bool ensure_pointer_event_view(cc::PointerEvent &, se::Value &) { return false; }
bool existing_pointer_event_view(cc::PointerEvent &, se::Value &) { return false; }
bool select_pointer_input_touch(cc::PointerEvent &, size_t) { return false; }
bool pointer_original_touch_view(cc::PointerEvent &, se::Value &) { return false; }
bool read_pointer_event_view(cc::PointerEvent &, const se::Value &) { return false; }
#endif
