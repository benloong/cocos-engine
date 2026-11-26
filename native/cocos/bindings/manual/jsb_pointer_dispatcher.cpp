/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/jsb_pointer_dispatcher.h"
#include "bindings/jswrapper/config.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
#include "bindings/auto/jsb_scene_auto.h"
#include "bindings/manual/jsb_conversions.h"
#include "bindings/jswrapper/v8/Utils.h"
#include "core/Director.h"
#include "core/scene-graph/Node.h"
#include <map>

namespace {
using Registry = cc::PointerEventDispatcher;
using Object = v8::Local<v8::Object>;
using Value = v8::Local<v8::Value>;
se::Value callbacks;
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
bool call(unsigned operation, Object receiver, const se::Value& event, se::Value& result) {
    se::Value target; se::internal::jsToSeValue(v8::Isolate::GetCurrent(), receiver, &target);
    se::Value returned;
    if (!callbacks.toObject()->call({se::Value(operation), target, event}, nullptr, &returned) || !returned.isObject()) return false;
    se::Value ok;
    const bool success = returned.toObject()->getArrayElement(0, &ok) && ok.isBoolean() && ok.toBoolean()
        && returned.toObject()->getArrayElement(1, &result);
    if (!success && ok.isBoolean() && !ok.toBoolean() && activeFailure) activeFailure->reported = true;
    return success;
}
struct ScriptEvent { se::Value value, touch; };
bool read(Registry::Event& event) {
    const auto& value = static_cast<ScriptEvent*>(event.data)->value;
    se::Value type;
    if (!value.toObject()->getProperty("type", &type) || !type.isString()) return false;
    event.type = type.toString(); return true;
}
bool publish(Registry::Event& event) {
    return static_cast<ScriptEvent*>(event.data)->value.toObject()->setProperty("preventSwallow", se::Value(event.preventSwallow));
}
class ScriptProcessor final : public Registry::Processor {
public:
    se::Value receiver;
    ScriptProcessor(cc::Node* node, se::Object* object) : Processor(node), receiver(object, true) { processors[node] = this; }
    ~ScriptProcessor() override { processors.erase(node()); }
    bool accepts(bool touch, bool& value) override {
        Value flag;
        if (!get(receiver.toObject()->_getJSObject(), touch ? "shouldHandleEventTouch" : "shouldHandleEventMouse", flag)) return false;
        value = flag->BooleanValue(v8::Isolate::GetCurrent()); return true;
    }
    bool refreshPriority() override {
        se::Value result;
        if (!call(0, receiver.toObject()->_getJSObject(), {}, result)) return false;
        if (!result.isUndefined()) {
            Value value; se::internal::seToJsValue(v8::Isolate::GetCurrent(), result, &value);
            if (!value->NumberValue(v8::Isolate::GetCurrent()->GetCurrentContext()).To(&cachedCameraPriority)) return false;
        }
        return receiver.toObject()->setProperty("cachedCameraPriority", se::Value(cachedCameraPriority));
    }
    bool handle(Registry::Event& event, bool touch, bool& handled) override {
        se::Value result;
        if (!call(touch ? 2 : 1, receiver.toObject()->_getJSObject(), static_cast<ScriptEvent*>(event.data)->value, result)) return false;
        Value value; se::internal::seToJsValue(v8::Isolate::GetCurrent(), result, &value);
        handled = value->BooleanValue(v8::Isolate::GetCurrent());
        return read(event);
    }
    bool cancel(Registry::Event& event) override {
        se::Value result;
        return call(3, receiver.toObject()->_getJSObject(), static_cast<ScriptEvent*>(event.data)->value, result);
    }
    bool claims(Registry::Claim op, double id, size_t& index, bool& value) override {
        auto* isolate = v8::Isolate::GetCurrent(); const auto context = isolate->GetCurrentContext();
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
                    Value item; if (!list->Get(context, i).ToLocal(&item)) return false;
                    if (item->StrictEquals(v8::Number::New(isolate, id))) { value = true; index = i; break; }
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
    Value stored; se::Value node; cc::Node* value = nullptr;
    // Shared NodeEventProcessor owns this data field. Do not execute its TS
    // node getter for a no-op removal (including ordinary non-pointer once).
    if (processor.isObject() && get(processor.toObject()->_getJSObject(), "_node", stored)) {
        se::internal::jsToSeValue(v8::Isolate::GetCurrent(), stored, &node);
        if (node.isObject() && (node.toObject()->_getClass() == __jsb_cc_Node_class || node.toObject()->_getClass() == __jsb_cc_Scene_class))
            sevalue_to_native(node, &value, nullptr);
        else v8::Isolate::GetCurrent()->ThrowException(v8::Exception::TypeError(key("Pointer processor requires a native Node")));
    }
    return value;
}
bool install(se::State& state) {
    if (state.args().size() != 1 || !state.args()[0].isObject() || !state.args()[0].toObject()->isFunction()) return false;
    callbacks.setObject(state.args()[0].toObject(), true); return true;
}
SE_BIND_FUNC(install)
bool command(se::State& state) {
    if (state.args().empty() || !state.args()[0].isNumber()) return false;
    auto* isolate = v8::Isolate::GetCurrent(); v8::TryCatch catcher(isolate);
    FailureScope failure;
    const auto run = [&] {
        const auto op = state.args()[0].toUint32();
        if (op <= 1) {
            if (state.args().size() != 2) return false;
            auto* node = owner(state.args()[1]); if (!node) return false;
            auto found = processors.find(node);
            if (op == 0) {
                auto* value = found == processors.end() ? new ScriptProcessor(node, state.args()[1].toObject()) : found->second;
                value->addRef(); registry().add(value); value->release();
            } else if (found != processors.end()) registry().remove(found->second);
        } else if (op == 2) registry().markDirty();
        else if (op == 3) registry().onThrowException();
        else if (op == 4) { state.rval().setInt32(registry().depth()); }
        else if (op == 5) { state.rval().setBoolean(registry().dirty()); }
        else if (op == 6) registry().flush();
        else if (op == 7) { if (!registry().sort()) return false; }
        else if (op >= 8 && op <= 10) {
            const auto& entries = registry().list(op - 8); auto* list = se::Object::createArrayObject(0); uint32_t index = 0;
            for (auto* entry : entries) if (auto* script = dynamic_cast<ScriptProcessor*>(entry)) list->setArrayElement(index++, script->receiver);
            state.rval().setObject(list); list->decRef();
        } else if (op == 11) {
            if (state.args().size() != 2 || !state.args()[1].isObject()) return false;
            ScriptEvent script{state.args()[1]}; Registry::Event event; event.data = &script;
            if (!read(event)) return false;
            event.prepareTouch = [](Registry::Event& event) {
                auto& script = *static_cast<ScriptEvent*>(event.data);
                return script.value.toObject()->getProperty("touch", &script.touch);
            };
            event.readTouchId = [](Registry::Event& event) {
                auto& script = *static_cast<ScriptEvent*>(event.data); se::Value result;
                if (!script.touch.isObject() || !call(4, script.touch.toObject()->_getJSObject(), {}, result) || !result.isNumber()) return false;
                event.touchId = result.toDouble(); return true;
            };
            event.readSwallow = [](Registry::Event& event) {
                Value value;
                if (!get(static_cast<ScriptEvent*>(event.data)->value.toObject()->_getJSObject(), "preventSwallow", value)) return false;
                event.preventSwallow = value->BooleanValue(v8::Isolate::GetCurrent()); return true;
            };
            event.writeSwallow = publish;
            bool next = true;
            if (!registry().dispatch(event, next)) return false;
            state.rval().setBoolean(next);
        } else return false;
        return true;
    };
    const bool result = run();
    if (!result && catcher.HasCaught()) {
        se::Value error, ignored; se::internal::jsToSeValue(isolate, catcher.Exception(), &error); catcher.Reset();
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
}
bool register_pointer_dispatcher(se::Object* directorClass) {
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] { registry().clear(); callbacks.setUndefined(); });
    return directorClass->defineFunction("_installPointerDispatcher", _SE(install))
        && directorClass->defineFunction("_pointerDispatcher", _SE(command));
}
#else
bool register_pointer_dispatcher(se::Object*) { return false; }
#endif
