/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/jsb_pointer_cache.h"
#include "bindings/jswrapper/config.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <cmath>
    #include <cstring>
    #include <limits>
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativePointerMethods.h"
    #include "core/Director.h"

namespace {
using Object = v8::Local<v8::Object>;
using Value = v8::Local<v8::Value>;
using Input = cc::input::PointerInput;
struct Binding {
    se::Value owner, source, data, entryPrototype, arrayPush, objectConstructor, assign, nativePush, callbacks, reflectGet, getter[2], setter[2];
    bool exposed{false}, opaqueLength{false};
};
Binding bindings[2];
se::Value reflectSet;
struct Route {
    const char* callback;
    const char* type;
    bool touch;
};
constexpr Route routes[]{
    {"onMouseDown", "mouse-down", false},
    {"onMouseMove", "mouse-move", false},
    {"onMouseUp", "mouse-up", false},
    {"onMouseWheel", "mouse-wheel", false},
    {"onWindowEnter", "mouse-enter-window", false},
    {"onWindowLeave", "mouse-leave-window", false},
    {"onTouchStart", "touch-start", true},
    {"onTouchMove", "touch-move", true},
    {"onTouchEnd", "touch-end", true},
    {"onTouchCancel", "touch-cancel", true},
};
constexpr uint32_t routeCount = sizeof(routes) / sizeof(routes[0]);
constexpr const char* handles[]{"_ccprivate$_handleMouseDown", "_ccprivate$_handleMouseMove", "_ccprivate$_handleMouseUp", "_ccprivate$_handleMouseWheel", "_ccprivate$_handleWindowEnter", "_ccprivate$_handleWindowLeave"};
bool bound(Binding& binding, uint32_t field);
auto& input() { return cc::Director::getInstance()->getPointerInput(); }
auto key(const char* value) { return v8::String::NewFromUtf8(v8::Isolate::GetCurrent(), value).ToLocalChecked(); }
bool get(Object owner, const char* name, Value& value) { return owner->Get(v8::Isolate::GetCurrent()->GetCurrentContext(), key(name)).ToLocal(&value); }
bool own(Object owner, v8::Local<v8::Name> name, Value& value) {
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    Value desc, data;
    return !owner->IsProxy() && owner->GetOwnPropertyDescriptor(context, name).ToLocal(&desc) && desc->IsObject() && desc.As<v8::Object>()->GetOwnPropertyDescriptor(context, key("value")).ToLocal(&data) && data->IsObject() && get(desc.As<v8::Object>(), "value", value);
}
bool put(Object owner, const char* name, Value value) { return owner->CreateDataProperty(v8::Isolate::GetCurrent()->GetCurrentContext(), key(name), value).FromMaybe(false); }
bool error(const char* text) {
    v8::Isolate::GetCurrent()->ThrowException(v8::Exception::TypeError(key(text)));
    return false;
}
size_t length(bool touch) { return touch ? input().touchCache().size() : input().mouseCache().size(); }
size_t capacity(bool touch) { return touch ? input().touchCache().capacity() : input().mouseCache().capacity(); }
void setLength(bool touch, size_t value) {
    if (touch)
        input().touchCache().setLength(value);
    else
        input().mouseCache().setLength(value);
}
const char* typeName(Input::MouseType type) {
    switch (type) {
        case Input::MouseType::DOWN: return "mouse-down";
        case Input::MouseType::UP: return "mouse-up";
        case Input::MouseType::MOVE: return "mouse-move";
        case Input::MouseType::WHEEL: return "mouse-wheel";
        case Input::MouseType::ENTER: return "mouse-enter-window";
        case Input::MouseType::LEAVE: return "mouse-leave-window";
    }
    return "";
}
const char* typeName(Input::TouchType type) {
    switch (type) {
        case Input::TouchType::START: return "touch-start";
        case Input::TouchType::MOVE: return "touch-move";
        case Input::TouchType::END: return "touch-end";
        case Input::TouchType::CANCEL: return "touch-cancel";
    }
    return "";
}
bool mouseType(Value value, Input::MouseType& result) {
    if (!value->IsString()) return false;
    for (auto type : {Input::MouseType::DOWN, Input::MouseType::UP, Input::MouseType::MOVE, Input::MouseType::WHEEL, Input::MouseType::ENTER, Input::MouseType::LEAVE})
        if (value->StrictEquals(key(typeName(type)))) {
            result = type;
            return true;
        }
    return false;
}
bool touchType(Value value, Input::TouchType& result) {
    if (!value->IsString()) return false;
    for (auto type : {Input::TouchType::START, Input::TouchType::MOVE, Input::TouchType::END, Input::TouchType::CANCEL})
        if (value->StrictEquals(key(typeName(type)))) {
            result = type;
            return true;
        }
    return false;
}
Object object() {
    auto* isolate = v8::Isolate::GetCurrent();
    return v8::Object::New(isolate);
}
Object entryObject(bool touch) {
    const auto result = object();
    auto& binding = bindings[touch];
    if (binding.entryPrototype.isObject()) result->SetPrototype(v8::Isolate::GetCurrent()->GetCurrentContext(), binding.entryPrototype.toObject()->_getJSObject()).Check();
    return result;
}
bool mouseEntry(const Input::MousePacket& packet, Object& entry) {
    auto* isolate = v8::Isolate::GetCurrent();
    entry = entryObject(false);
    const auto payload = object();
    const char* names[]{"x", "y", "xDelta", "yDelta", "button", "windowId", "wheelDeltaX", "wheelDeltaY"};
    const double values[]{packet.x, packet.y, packet.deltaX, packet.deltaY, static_cast<double>(packet.button), static_cast<double>(packet.windowId), packet.wheelX, packet.wheelY};
    for (uint32_t i = 0; i < 8; ++i)
        if (!put(payload, names[i], v8::Number::New(isolate, values[i]))) return false;
    return put(entry, "type", key(typeName(packet.type))) && put(entry, "mouseEvent", payload);
}
bool touchEntry(const Input::TouchPacket& packet, Object& entry) {
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    entry = entryObject(true);
    const auto contacts = v8::Array::New(isolate, static_cast<int>(packet.contacts.size()));
    for (uint32_t i = 0; i < packet.contacts.size(); ++i) {
        const auto row = object();
        const auto& contact = packet.contacts[i];
        if (!put(row, "identifier", v8::Number::New(isolate, contact.id)) || !put(row, "clientX", v8::Number::New(isolate, contact.x)) || !put(row, "clientY", v8::Number::New(isolate, contact.y)) || (contact.hasPageX && !put(row, "pageX", v8::Number::New(isolate, contact.pageX))) || (contact.hasPageY && !put(row, "pageY", v8::Number::New(isolate, contact.pageY))) || !contacts->CreateDataProperty(context, i, row).FromMaybe(false)) return false;
    }
    return put(entry, "type", key(typeName(packet.type))) && put(entry, "changedTouches", contacts) && put(entry, "windowId", v8::Integer::NewFromUnsigned(isolate, packet.windowId));
}
bool project(bool touch, Value& result) {
    auto& binding = bindings[touch];
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    if (binding.exposed) return get(binding.data.toObject()->_getJSObject(), "events", result);
    const auto rows = v8::Array::New(v8::Isolate::GetCurrent(), static_cast<int>(capacity(touch)));
    for (uint32_t i = 0; i < capacity(touch); ++i) {
        Object row;
        if (!(touch ? touchEntry(*input().touchCache().at(i), row) : mouseEntry(*input().mouseCache().at(i), row)) || !rows->CreateDataProperty(context, i, row).FromMaybe(false)) return false;
    }
    if (!put(binding.data.toObject()->_getJSObject(), "events", rows)) return false;
    binding.exposed = true;
    result = rows;
    return true;
}
bool read(Value owner, Value name, Value& value) {
    Object target;
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    return owner->ToObject(context).ToLocal(&target) && target->Get(context, name).ToLocal(&value);
}
bool read(Value owner, const char* name, Value& value) { return read(owner, key(name), value); }
bool invoke(Value method, Value receiver, std::vector<Value> arguments) {
    if (!method->IsFunction()) return error("Pointer cache method is not callable");
    Value result;
    return method.As<v8::Function>()->Call(v8::Isolate::GetCurrent()->GetCurrentContext(), receiver,
                                           static_cast<int>(arguments.size()), arguments.data())
        .ToLocal(&result);
}
bool assign(Value owner, Value name, Value value) {
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    Object target;
    if (!owner->ToObject(context).ToLocal(&target)) return false;
    if (owner->IsObject()) {
        const auto written = target->Set(context, name, value);
        return written.IsJust() && (written.FromJust() || error("Cannot assign pointer cache field"));
    }
    Value values[]{target, name, value, owner}, result;
    if (!reflectSet.toObject()->_getJSObject().As<v8::Function>()->Call(context, v8::Undefined(v8::Isolate::GetCurrent()), 4, values).ToLocal(&result)) return false;
    return result->IsTrue() || error("Cannot assign primitive cache field");
}
bool assign(Value owner, const char* name, Value value) { return assign(owner, key(name), value); }
bool relation(Value left, Value right, bool greaterEqual, bool& result) {
    int order;
    bool unordered;
    if (!compare_native_pointer_values(left, right, order, unordered)) return false;
    result = !unordered && (greaterEqual ? order >= 0 : order < 0);
    return true;
}
bool copy(Value target, Value source) {
    Value constructor, method;
    return read(v8::Isolate::GetCurrent()->GetCurrentContext()->Global(), "Object", constructor) && read(constructor, "assign", method) && invoke(method, constructor, {target, source});
}
// Complete legacy cache operations on actual values. Only user methods and
// native builtins are invoked; no saved TS cache/element constructor is called.
bool generic(bool touch, uint32_t operation, Value receiver, const std::vector<Value>& arguments) {
    auto* isolate = v8::Isolate::GetCurrent();
    const auto arg = [&](size_t i) -> Value { return i < arguments.size() ? arguments[i] : Value(v8::Undefined(isolate)); };
    if (operation == 1) return assign(receiver, "_ccprivate$_length", v8::Integer::New(isolate, 0));
    Value events, count, value, entry, payload, method;
    bool test;
    if (operation == 2) {
        if (!read(receiver, "_ccprivate$_length", count)) return false;
        for (double i = 0;; ++i) {
            if (!relation(v8::Number::New(isolate, i), count, false, test)) return false;
            if (!test) return true;
            if (!read(receiver, "_ccprivate$_events", events) || !read(events, v8::Number::New(isolate, i), entry) || !invoke(arg(0), v8::Undefined(isolate), {entry})) return false;
        }
    }
    if (!read(receiver, "_ccprivate$_events", events) || !read(receiver, "_ccprivate$_length", count) || !read(events, "length", value) || !relation(count, value, true, test)) return false;
    if (test) {
        Object created;
        if (!read(events, "push", method) || !(touch ? touchEntry(Input::TouchPacket{}, created) : mouseEntry(Input::MousePacket{}, created)) || !put(created, "type", v8::Null(isolate)) || !invoke(method, events, {created})) return false;
    }
    if (!read(events, count, entry)) return false;
    if (touch) {
        if (!read(entry, "changedTouches", payload) || !assign(entry, "type", arg(0)) || !read(arg(1), "length", value) || !assign(payload, "length", value) || !assign(entry, "windowId", arg(2)) || !read(arg(1), "length", count)) return false;
        for (double i = 0;; ++i) {
            if (!relation(v8::Number::New(isolate, i), count, false, test)) return false;
            if (!test) break;
            Value src, dst;
            const auto index = v8::Number::New(isolate, i);
            if (!read(arg(1), index, src) || !read(payload, index, dst)) return false;
            if (!dst->BooleanValue(isolate)) {
                dst = object();
                if (!assign(payload, index, dst)) return false;
            }
            if (!copy(dst, src)) return false;
        }
    } else {
        if (!assign(entry, "type", arg(0)) || !read(entry, "mouseEvent", payload)) return false;
        if (arg(1)->BooleanValue(isolate)) {
            if (!copy(payload, arg(1))) return false;
        } else
            for (const auto* name : {"yDelta", "xDelta", "y", "x", "wheelDeltaY", "wheelDeltaX", "windowId", "button"})
                if (!assign(payload, name, v8::Integer::New(isolate, 0))) return false;
    }
    return read(receiver, "_ccprivate$_length", count) && increment_native_pointer_value(count, value) && assign(receiver, "_ccprivate$_length", value);
}
// The default cache copies enumerable own values, and only the standard data
// fields can be represented without keeping a script payload. Accessors,
// symbols and extension properties retain Object.assign's actual adapter.
void readField(v8::Isolate*, Value value, Value& result) { result = value; }
void readField(v8::Isolate* isolate, Value value, se::Value& result) { se::internal::jsToSeValue(isolate, value, &result); }

template <class Fields>
bool fields(Object value, const std::vector<const char*>& names, Fields& results) {
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    if (value->IsProxy() || value->InternalFieldCount() != 0) return false;
    v8::Local<v8::Array> keys;
    if (!value->GetOwnPropertyNames(context, v8::ALL_PROPERTIES).ToLocal(&keys)) return false;
    typename Fields::value_type missing;
    readField(isolate, v8::Undefined(isolate), missing);
    results.assign(names.size(), missing);
    for (uint32_t i = 0; i < keys->Length(); ++i) {
        Value name, desc, enumerable, content;
        if (!keys->Get(context, i).ToLocal(&name) || !name->IsName() || !value->GetOwnPropertyDescriptor(context, name.As<v8::Name>()).ToLocal(&desc) || !desc->IsObject() || !get(desc.As<v8::Object>(), "enumerable", enumerable)) return false;
        if (!enumerable->IsTrue()) continue;
        size_t index = 0;
        for (; index < names.size(); ++index)
            if (name->StrictEquals(key(names[index]))) break;
        if (index == names.size() || !own(value, name.As<v8::Name>(), content) || !content->IsNumber()) return false;
        readField(isolate, content, results[index]);
    }
    return true;
}
bool integer(const se::Value& value, double low, double high, double& result) {
    if (!value.isNumber()) return false;
    result = value.toDouble();
    return std::isfinite(result) && result >= low && result <= high && std::floor(result) == result;
}
bool integer(Value value, double low, double high, double& result) {
    se::Value number;
    se::internal::jsToSeValue(v8::Isolate::GetCurrent(), value, &number);
    return integer(number, low, high, result);
}
bool writable(Object owner, v8::Local<v8::Name> name) {
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    Value descriptor, value, stored;
    for (Value current = owner; current->IsObject(); current = current.As<v8::Object>()->GetPrototype()) {
        if (current->IsProxy() || !current.As<v8::Object>()->GetOwnPropertyDescriptor(context, name).ToLocal(&descriptor)) return false;
        if (descriptor->IsUndefined()) continue;
        return descriptor->IsObject() && get(descriptor.As<v8::Object>(), "writable", value) && value->IsTrue();
    }
    return true;
}
bool defaultAssign(Binding& binding) {
    Value constructor, assign;
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    return binding.objectConstructor.isObject() && binding.assign.isObject() && own(context->Global(), key("Object"), constructor) && constructor->StrictEquals(binding.objectConstructor.toObject()->_getJSObject()) && own(constructor.As<v8::Object>(), key("assign"), assign) && assign->StrictEquals(binding.assign.toObject()->_getJSObject());
}
bool write(Object owner, v8::Local<v8::Name> name, Value value) {
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    Value descriptor, enumerable, configurable;
    if (!owner->GetOwnPropertyDescriptor(context, name).ToLocal(&descriptor)) return false;
    auto flags = v8::None;
    if (descriptor->IsObject()) {
        if (!get(descriptor.As<v8::Object>(), "enumerable", enumerable) || !get(descriptor.As<v8::Object>(), "configurable", configurable)) return false;
        flags = static_cast<v8::PropertyAttribute>((enumerable->IsTrue() ? 0 : v8::DontEnum) | (configurable->IsTrue() ? 0 : v8::DontDelete));
    }
    return owner->DefineOwnProperty(context, name, value, flags).FromMaybe(false) || error("Cannot write pointer cache data");
}
bool projectedPush(bool touch, const Value* args, int argumentCount, bool& handled) {
    handled = false;
    auto& binding = bindings[touch];
    if (!binding.exposed || binding.opaqueLength || !bound(binding, 0) || !bound(binding, 1) || argumentCount < (touch ? 3 : 2)) return true;
    if (!defaultAssign(binding)) return true;
    Value view;
    if (!get(binding.data.toObject()->_getJSObject(), "events", view) || !view->IsArray() || view->IsProxy()) return true;
    const auto rows = view.As<v8::Array>();
    const size_t index = length(touch);
    if (index > rows->Length() || index >= UINT32_MAX) return true;
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    const auto position = key(std::to_string(index).c_str());
    const bool create = index == rows->Length();
    Object entry;
    Value value;
    if (create) {
        Value push;
        // A custom push getter must run at the original call site, once.
        Value descriptor;
        for (Value current = rows; current->IsObject(); current = current.As<v8::Object>()->GetPrototype()) {
            if (current->IsProxy() || !current.As<v8::Object>()->GetOwnPropertyDescriptor(context, key("push")).ToLocal(&descriptor)) return true;
            if (descriptor->IsUndefined()) continue;
            if (!get(descriptor.As<v8::Object>(), "value", push) || !push->StrictEquals(binding.arrayPush.toObject()->_getJSObject())) return true;
            break;
        }
        if (!writable(rows, position) || !writable(rows, key("length"))) return true;
        for (const auto* name : touch ? std::vector<const char*>{"type", "changedTouches", "windowId"} : std::vector<const char*>{"type", "mouseEvent"})
            if (!writable(binding.entryPrototype.toObject()->_getJSObject(), key(name))) return true;
        if (touch) {
            Input::TouchPacket packet;
            if (!touchEntry(packet, entry)) return false;
        } else {
            Input::MousePacket packet;
            if (!mouseEntry(packet, entry)) return false;
        }
    } else if (!own(rows, position, value) || !value->IsObject() || value->IsProxy())
        return true;
    else
        entry = value.As<v8::Object>();
    if (!writable(entry, key("type"))) return true;
    std::vector<Value> changes;
    const std::vector<const char*> names = touch ? std::vector<const char*>{"identifier", "clientX", "clientY", "pageX", "pageY"}
                                                 : std::vector<const char*>{"x", "y", "xDelta", "yDelta", "button", "windowId", "wheelDeltaX", "wheelDeltaY"};
    Value payload;
    if (!own(entry, key(touch ? "changedTouches" : "mouseEvent"), payload) || !payload->IsObject() || payload->IsProxy()) return true;
    if (!touch) {
        if (!args[1]->BooleanValue(isolate))
            changes.assign(8, v8::Integer::New(isolate, 0));
        else if (!args[1]->IsObject() || !fields(args[1].As<v8::Object>(), names, changes))
            return true;
        for (uint32_t i = 0; i < changes.size(); ++i)
            if (!changes[i]->IsUndefined() && !writable(payload.As<v8::Object>(), key(names[i]))) return true;
        handled = true;
        if (create && !write(rows, position, entry)) return false;
        if (!write(entry, key("type"), args[0])) return false;
        for (uint32_t i = 0; i < changes.size(); ++i)
            if (!changes[i]->IsUndefined() && !write(payload.As<v8::Object>(), key(names[i]), changes[i])) return false;
    } else {
        if (!payload->IsArray() || !args[1]->IsArray() || args[1]->IsProxy() || !writable(entry, key("windowId")) || !writable(payload.As<v8::Object>(), key("length"))) return true;
        const auto incoming = args[1].As<v8::Array>(), target = payload.As<v8::Array>();
        std::vector<std::vector<Value>> values;
        std::vector<Object> objects;
        std::vector<bool> fresh;
        for (uint32_t i = 0; i < incoming->Length(); ++i) {
            Value src, dst;
            std::vector<Value> row;
            if (!own(incoming, key(std::to_string(i).c_str()), src) || !src->IsObject() || !fields(src.As<v8::Object>(), names, row)) return true;
            const auto item = key(std::to_string(i).c_str());
            bool newItem = i >= target->Length();
            if (!newItem && (!own(target, item, dst) || !dst->IsObject() || dst->IsProxy())) return true;
            const auto object = newItem ? ::object() : dst.As<v8::Object>();
            if (newItem && !writable(target, item)) return true;
            for (uint32_t field = 0; field < row.size(); ++field)
                if (!row[field]->IsUndefined() && !writable(object, key(names[field]))) return true;
            values.push_back(row);
            objects.push_back(object);
            fresh.push_back(newItem);
        }
        handled = true;
        if (create && !write(rows, position, entry)) return false;
        if (!write(entry, key("type"), args[0]) || !write(target, key("length"), v8::Integer::NewFromUnsigned(isolate, incoming->Length())) || !write(entry, key("windowId"), args[2])) return false;
        for (uint32_t i = 0; i < objects.size(); ++i) {
            if (fresh[i] && !write(target, key(std::to_string(i).c_str()), objects[i])) return false;
            for (uint32_t field = 0; field < values[i].size(); ++field)
                if (!values[i][field]->IsUndefined() && !write(objects[i], key(names[field]), values[i][field])) return false;
        }
    }
    setLength(touch, index + 1);
    return true;
}
bool pushNative(bool touch, const Value* args, int argumentCount) {
    auto& binding = bindings[touch];
    if (!bound(binding, 0) || !bound(binding, 1) || binding.exposed || binding.opaqueLength || length(touch) > capacity(touch) || argumentCount < 2) return false;
    if (!defaultAssign(binding)) return false;
    if (!touch) {
        Input::MousePacket packet;
        if (const auto* previous = input().mouseCache().at(length(false))) packet = *previous;
        if (!mouseType(args[0], packet.type)) return false;
        if (!args[1]->BooleanValue(v8::Isolate::GetCurrent())) {
            const auto type = packet.type;
            packet = {};
            packet.type = type;
        } else {
            if (!args[1]->IsObject()) return false;
            se::ValueArray values;
            if (!fields(args[1].As<v8::Object>(), {"x", "y", "xDelta", "yDelta", "button", "windowId", "wheelDeltaX", "wheelDeltaY"}, values)) return false;
            double* doubles[]{&packet.x, &packet.y, &packet.deltaX, &packet.deltaY, nullptr, nullptr, &packet.wheelX, &packet.wheelY};
            for (uint32_t i = 0; i < 8; ++i)
                if (!values[i].isUndefined()) {
                    double value;
                    if (i == 4) {
                        if (!integer(values[i], INT32_MIN, INT32_MAX, value)) return false;
                        packet.button = static_cast<int>(value);
                    } else if (i == 5) {
                        if (!integer(values[i], 0, UINT32_MAX, value)) return false;
                        packet.windowId = static_cast<uint32_t>(value);
                    } else
                        *doubles[i] = values[i].toDouble();
                }
        }
        return input().enqueueMouse(packet);
    }
    Input::TouchPacket packet;
    double id;
    if (argumentCount < 3 || !touchType(args[0], packet.type) || !args[1]->IsArray() || args[1]->IsProxy() || !integer(args[2], 0, UINT32_MAX, id)) return false;
    packet.windowId = static_cast<uint32_t>(id);
    const auto rows = args[1].As<v8::Array>();
    Value prototype;
    if (!own(binding.objectConstructor.toObject()->_getJSObject(), key("prototype"), prototype) || !prototype->IsObject()) return false;
    for (const auto* field : {"identifier", "clientX", "clientY", "pageX", "pageY"})
        if (!writable(prototype.As<v8::Object>(), key(field))) return false;
    for (uint32_t i = 0; i < rows->Length(); ++i) {
        Value row;
        se::ValueArray values;
        if (!own(rows, key(std::to_string(i).c_str()), row) || !row->IsObject() || !fields(row.As<v8::Object>(), {"identifier", "clientX", "clientY", "pageX", "pageY"}, values)) return false;
        if (!values[0].isNumber() || !values[1].isNumber() || !values[2].isNumber()) return false;
        Input::Contact contact{};
        if (const auto* previous = input().touchCache().at(length(true)); previous && i < previous->contacts.size()) contact = previous->contacts[i];
        contact.id = values[0].toDouble();
        contact.x = values[1].toDouble();
        contact.y = values[2].toDouble();
        if (values[3].isNumber()) {
            contact.hasPageX = true;
            contact.pageX = values[3].toDouble();
        }
        if (values[4].isNumber()) {
            contact.hasPageY = true;
            contact.pageY = values[4].toDouble();
        }
        packet.contacts.push_back(contact);
    }
    return input().enqueueTouch(packet);
}
bool produce(uint32_t index, const v8::FunctionCallbackInfo<v8::Value>& args) {
    const auto& route = routes[index];
    auto& binding = bindings[route.touch];
    if (!binding.source.isObject()) return true;
    auto* isolate = args.GetIsolate();
    const auto context = isolate->GetCurrentContext();
    Value values[]{key(route.type), args.Length() ? args[0] : Value(v8::Undefined(isolate)),
                   args.Length() > 1 ? args[1] : Value(v8::Undefined(isolate))};
    const int count = route.touch ? 3 : 2;
    Value cache, push;
    if (own(binding.source.toObject()->_getJSObject(), key("_ccprivate$_cache"), cache) && cache->StrictEquals(binding.owner.toObject()->_getJSObject()) && own(cache.As<v8::Object>(), key("push"), push) && push->StrictEquals(binding.nativePush.toObject()->_getJSObject())) {
        if (pushNative(route.touch, values, count)) return true;
        bool handled = false;
        if (!projectedPush(route.touch, values, count, handled)) return false;
        if (handled) return true;
    }
    // Evaluate the member once, retain its actual receiver, and keep raw V8
    // arguments (including Symbol/BigInt) until the selected call.
    if (!get(binding.source.toObject()->_getJSObject(), "_ccprivate$_cache", cache)) return false;
    v8::Local<v8::Object> owner;
    if (!cache->ToObject(context).ToLocal(&owner)) return false;
    if (cache->IsObject()) {
        if (!get(owner, "push", push)) return false;
    } else {
        Value lookup[]{owner, key("push"), cache};
        if (!binding.reflectGet.toObject()->_getJSObject().As<v8::Function>()->Call(context, v8::Undefined(isolate), 3, lookup).ToLocal(&push)) return false;
    }
    if (!push->IsFunction()) return error("Pointer input cache push is not callable");
    Value result;
    return push.As<v8::Function>()->Call(context, cache, count, values).ToLocal(&result);
}
void producer(const v8::FunctionCallbackInfo<v8::Value>& args) {
    const auto code = args.Data().As<v8::Uint32>()->Value();
    if (code < routeCount) {
        produce(code, args);
        return;
    }
    const auto index = code - routeCount;
    Value method, expected;
    auto& binding = bindings[0];
    if (!binding.source.isObject()) return;
    if (args.This()->StrictEquals(binding.source.toObject()->_getJSObject()) && own(args.This(), key(handles[index]), method) && own(binding.callbacks.toObject()->_getJSObject(), key(routes[index].callback), expected) && method->StrictEquals(expected)) {
        produce(index, args);
        return;
    }
    if (!get(args.This(), handles[index], method)) return;
    if (!method->IsFunction()) {
        error("Pointer input handler is not callable");
        return;
    }
    Value payload = args.Length() ? args[0] : Value(v8::Undefined(args.GetIsolate()));
    Value result;
    if (!method.As<v8::Function>()->Call(args.GetIsolate()->GetCurrentContext(), args.This(), 1, &payload).ToLocal(&result)) return;
}
void method(const v8::FunctionCallbackInfo<v8::Value>& args) {
    const int encoded = args.Data().As<v8::Int32>()->Value();
    const bool apply = encoded >= 6;
    const int code = apply ? encoded - 6 : encoded;
    const bool touch = code / 3 != 0;
    const uint32_t operation = code % 3;
    const Value receiver = apply ? args[1] : Value(args.This());
    std::vector<Value> arguments;
    if (apply) {
        const auto values = args[2].As<v8::Array>();
        for (uint32_t i = 0; i < values->Length(); ++i) {
            Value value;
            if (!values->Get(args.GetIsolate()->GetCurrentContext(), i).ToLocal(&value)) return;
            arguments.push_back(value);
        }
    } else
        for (int i = 0; i < args.Length(); ++i) arguments.push_back(args[i]);
    auto& binding = bindings[touch];
    const auto context = args.GetIsolate()->GetCurrentContext();
    if (!binding.owner.isObject()) return;
    if (!receiver->StrictEquals(binding.owner.toObject()->_getJSObject())) {
        generic(touch, operation, receiver, arguments);
        return;
    }
    if (operation == 0) {
        const Value values[]{arguments.empty() ? Value(v8::Undefined(args.GetIsolate())) : arguments[0],
                             arguments.size() > 1 ? arguments[1] : Value(v8::Undefined(args.GetIsolate())), arguments.size() > 2 ? arguments[2] : Value(v8::Undefined(args.GetIsolate()))};
        if (!pushNative(touch, values, static_cast<int>(arguments.size()))) {
            bool handled = false;
            if (!projectedPush(touch, values, static_cast<int>(arguments.size()), handled) || handled) return;
            if (bound(binding, 0)) {
                Value ignored;
                if (!project(touch, ignored)) return;
            }
            generic(touch, operation, receiver, arguments);
        }
    } else if (operation == 1) {
        if (!bound(binding, 1)) {
            generic(touch, operation, receiver, arguments);
            return;
        }
        setLength(touch, 0);
        binding.opaqueLength = false;
        put(binding.data.toObject()->_getJSObject(), "length", v8::Undefined(args.GetIsolate()));
    } else {
        generic(touch, operation, receiver, arguments);
    }
}
void fieldGet(const v8::FunctionCallbackInfo<v8::Value>& args) {
    const int code = args.Data().As<v8::Int32>()->Value();
    const bool touch = code / 2 != 0;
    auto& binding = bindings[touch];
    Value value;
    if (code % 2 == 0) {
        if (project(touch, value)) args.GetReturnValue().Set(value);
    } else if (binding.opaqueLength) {
        if (get(binding.data.toObject()->_getJSObject(), "length", value)) args.GetReturnValue().Set(value);
    } else
        args.GetReturnValue().Set(static_cast<double>(length(touch)));
}
void fieldSet(const v8::FunctionCallbackInfo<v8::Value>& args) {
    if (!args.Length()) return;
    const int code = args.Data().As<v8::Int32>()->Value();
    const bool touch = code / 2 != 0;
    auto& binding = bindings[touch];
    if (code % 2 == 0) {
        if (put(binding.data.toObject()->_getJSObject(), "events", args[0])) binding.exposed = true;
    } else {
        double value;
        if (integer(args[0], 0, UINT32_MAX, value)) {
            setLength(touch, static_cast<size_t>(value));
            binding.opaqueLength = false;
            put(binding.data.toObject()->_getJSObject(), "length", v8::Undefined(args.GetIsolate()));
        } else if (put(binding.data.toObject()->_getJSObject(), "length", args[0]))
            binding.opaqueLength = true;
    }
}
bool bound(Binding& binding, uint32_t field) {
    if (!binding.owner.isObject()) return false;
    Value desc, getter, setter;
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    return binding.owner.toObject()->_getJSObject()->GetOwnPropertyDescriptor(context, key(field ? "_ccprivate$_length" : "_ccprivate$_events")).ToLocal(&desc) && desc->IsObject() && get(desc.As<v8::Object>(), "get", getter) && getter->StrictEquals(binding.getter[field].toObject()->_getJSObject()) && get(desc.As<v8::Object>(), "set", setter) && setter->StrictEquals(binding.setter[field].toObject()->_getJSObject());
}
bool install(se::State& state) {
    if (state.args().size() != 2) return false;
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    if (!reflectSet.isObject()) {
        Value reflect, method;
        if (!get(context->Global(), "Reflect", reflect) || !reflect->IsObject() || !get(reflect.As<v8::Object>(), "set", method) || !method->IsFunction()) return false;
        se::Value value;
        se::internal::jsToSeValue(isolate, method, &value);
        reflectSet.setObject(value.toObject(), true);
    }
    bool nativeCallbacks[2]{};
    for (uint32_t i = 0; i < 2; ++i) {
        if (!state.args()[i].isObject()) return false;
        auto& binding = bindings[i];
        const auto row = state.args()[i].toObject();
        se::Value cache, source, push, each, clear, prototype, arrayPush, callbacks, constructor, assign, enabled, reflectGet;
        if (!row->getProperty("cache", &cache) || !cache.isObject() || !row->getProperty("source", &source) || !source.isObject() || !cache.toObject()->getProperty("push", &push) || !push.isObject() || !cache.toObject()->getProperty("forEach", &each) || !each.isObject() || !cache.toObject()->getProperty("clear", &clear) || !clear.isObject() || !row->getProperty("entryPrototype", &prototype) || !prototype.isObject() || !row->getProperty("arrayPush", &arrayPush) || !arrayPush.isObject()) return false;
        Value events, count;
        double initial;
        if (!own(cache.toObject()->_getJSObject(), key("_ccprivate$_events"), events) || !events->IsArray() || events->IsProxy() || !own(cache.toObject()->_getJSObject(), key("_ccprivate$_length"), count) || !integer(count, 0, UINT32_MAX, initial)) return false;
        binding.owner.setObject(cache.toObject(), true);
        binding.source.setObject(source.toObject(), true);
        binding.entryPrototype.setObject(prototype.toObject(), true);
        binding.arrayPush.setObject(arrayPush.toObject(), true);
        se::Value privatePrototype;
        if (row->getProperty("privatePrototype", &privatePrototype) && privatePrototype.isBoolean() && privatePrototype.toBoolean()) {
            // Packets may already have been queued during module loading. Drop
            // only the old engine element prototype, preserving payload identity
            // and any explicitly supplied custom prototype.
            for (uint32_t j = 0; j < events.As<v8::Array>()->Length(); ++j) {
                Value entry, constructor, descriptor;
                if (!events.As<v8::Array>()->Get(context, j).ToLocal(&entry)) return false;
                if (!entry->IsObject() || entry->IsProxy()) continue;
                const auto previous = entry.As<v8::Object>()->GetPrototype();
                if (!previous->IsObject() || previous->IsProxy()) continue;
                if (!previous.As<v8::Object>()->GetOwnPropertyDescriptor(context, key("constructor")).ToLocal(&descriptor)) return false;
                if (!descriptor->IsObject() || !get(descriptor.As<v8::Object>(), "value", constructor) || !constructor->IsFunction() || constructor->IsProxy()) continue;
                if (constructor.As<v8::Function>()->GetName()->StrictEquals(key(i ? "TouchEventElement" : "MouseEventElement")) && !entry.As<v8::Object>()->SetPrototype(context, prototype.toObject()->_getJSObject()).FromMaybe(false)) return false;
            }
        }
        if (row->getProperty("callbacks", &callbacks) && callbacks.isObject()) binding.callbacks.setObject(callbacks.toObject(), true);
        if (row->getProperty("objectConstructor", &constructor) && constructor.isObject() && row->getProperty("assign", &assign) && assign.isObject()) {
            binding.objectConstructor.setObject(constructor.toObject(), true);
            binding.assign.setObject(assign.toObject(), true);
        }
        if (row->getProperty("nativeCallbacks", &enabled) && enabled.isBoolean() && enabled.toBoolean()) {
            if (!row->getProperty("reflectGet", &reflectGet) || !reflectGet.isObject() || !reflectGet.toObject()->isFunction()) return false;
            binding.reflectGet.setObject(reflectGet.toObject(), true);
            nativeCallbacks[i] = true;
        }
        const auto data = object();
        se::internal::jsToSeValue(isolate, data, &binding.data);
        binding.data = se::Value(binding.data.toObject(), true);
        binding.exposed = events.As<v8::Array>()->Length() != 0;
        if (binding.exposed && !put(data, "events", events)) return false;
        setLength(i != 0, static_cast<size_t>(initial));
        for (uint32_t field = 0; field < 2; ++field) {
            const auto id = v8::Integer::New(isolate, i * 2 + field);
            const auto getter = v8::Function::New(context, fieldGet, id).ToLocalChecked(), setter = v8::Function::New(context, fieldSet, id).ToLocalChecked();
            se::internal::jsToSeValue(isolate, getter, &binding.getter[field]);
            se::internal::jsToSeValue(isolate, setter, &binding.setter[field]);
            binding.getter[field] = se::Value(binding.getter[field].toObject(), true);
            binding.setter[field] = se::Value(binding.setter[field].toObject(), true);
            v8::PropertyDescriptor descriptor(getter, setter);
            descriptor.set_enumerable(true);
            descriptor.set_configurable(true);
            if (!cache.toObject()->_getJSObject()->DefineProperty(context, key(field ? "_ccprivate$_length" : "_ccprivate$_events"), descriptor).FromMaybe(false)) return false;
        }
        uint32_t op = 0;
        for (const auto* name : {"push", "clear", "forEach"}) {
            const auto function = v8::Function::New(context, method, v8::Integer::New(isolate, i * 3 + op), op == 0 ? (i ? 3 : 2) : op == 1 ? 0
                                                                                                                                            : 1,
                                                    v8::ConstructorBehavior::kThrow)
                                      .ToLocalChecked();
            function->SetName(key(name));
            const auto handler = object();
            v8::Local<v8::Function> apply;
            v8::Local<v8::Proxy> proxy;
            if (!v8::Function::New(context, method, v8::Integer::New(isolate, i * 3 + op + 6), 3, v8::ConstructorBehavior::kThrow).ToLocal(&apply) || !put(handler, "apply", apply) || !v8::Proxy::New(context, function, handler).ToLocal(&proxy) || !put(cache.toObject()->_getJSObject(), name, proxy)) return false;
            ++op;
            if (op == 1) {
                se::internal::jsToSeValue(isolate, proxy, &binding.nativePush);
                binding.nativePush = se::Value(binding.nativePush.toObject(), true);
            }
        }
        if (privatePrototype.isBoolean() && privatePrototype.toBoolean()) {
            const auto previous = cache.toObject()->_getJSObject()->GetPrototype();
            Value descriptor, constructor;
            if (previous->IsObject() && !previous->IsProxy()) {
                if (!previous.As<v8::Object>()->GetOwnPropertyDescriptor(context, key("constructor")).ToLocal(&descriptor)) return false;
                if (descriptor->IsObject() && get(descriptor.As<v8::Object>(), "value", constructor) && constructor->IsFunction() && !constructor->IsProxy() && constructor.As<v8::Function>()->GetName()->StrictEquals(key(i ? "TouchEventCache" : "MouseEventCache")) && !cache.toObject()->_getJSObject()->SetPrototype(context, object()).FromMaybe(false)) return false;
            }
        }
    }
    if (nativeCallbacks[0] && nativeCallbacks[1]) {
        const auto callbacks = object(), mouse = object(), result = object();
        for (uint32_t index = 0; index < routeCount; ++index) {
            const auto& route = routes[index];
            auto& binding = bindings[route.touch];
            Value previous;
            if (!own(binding.callbacks.toObject()->_getJSObject(), key(route.callback), previous) || !previous->IsFunction()) return false;
            const auto function = v8::Function::New(context, producer, v8::Integer::NewFromUnsigned(isolate, index), route.touch ? 2 : 1, v8::ConstructorBehavior::kThrow).ToLocalChecked();
            const auto name = previous.As<v8::Function>()->GetName();
            if (name->IsString()) function->SetName(name.As<v8::String>());
            if (!put(callbacks, route.callback, function) || (!route.touch && !put(mouse, handles[index], function))) return false;
        }
        uint32_t index = 0;
        for (const auto* name : {"dispatchMouseDownEvent", "dispatchMouseMoveEvent", "dispatchMouseUpEvent", "dispatchScrollEvent"}) {
            const auto function = v8::Function::New(context, producer, v8::Integer::NewFromUnsigned(isolate, routeCount + index++), 1, v8::ConstructorBehavior::kThrow).ToLocalChecked();
            function->SetName(key(name));
            if (!put(mouse, name, function)) return false;
        }
        for (auto& binding : bindings) {
            se::Value value;
            se::internal::jsToSeValue(isolate, callbacks, &value);
            binding.callbacks.setObject(value.toObject(), true);
        }
        if (!put(result, "callbacks", callbacks) || !put(result, "mouse", mouse)) return false;
        se::internal::jsToSeValue(isolate, result, &state.rval());
    }
    return true;
}
SE_BIND_FUNC(install)
} // namespace
bool configure_native_pointer_caches(const se::ValueArray& models, se::Value& result) {
    se::State state(nullptr, models);
    if (!install(state)) return false;
    result = state.rval();
    return true;
}
PointerCacheMode native_pointer_cache_mode(se::Object* cache, bool touch, double& count) {
    auto& binding = bindings[touch];
    if (!binding.owner.isObject() || !cache->strictEquals(binding.owner.toObject())) return PointerCacheMode::NONE;
    if (!bound(binding, 0) || !bound(binding, 1) || binding.opaqueLength) return PointerCacheMode::SCRIPT;
    if (binding.exposed) {
        Value view;
        if (!get(binding.data.toObject()->_getJSObject(), "events", view) || !view->IsArray() || view->IsProxy()) return PointerCacheMode::SCRIPT;
    }
    count = static_cast<double>(length(touch));
    return PointerCacheMode::NATIVE;
}
bool native_pointer_cache_has_view(bool touch) { return bindings[touch].exposed || !bound(bindings[touch], 0); }
bool set_native_pointer_raw_field(se::Object* owner, const char* field, const se::Value& value) {
    const auto object = owner->_getJSObject();
    const auto name = key(field);
    if (!writable(object, name)) return false;
    const auto context = v8::Isolate::GetCurrent()->GetCurrentContext();
    Value descriptor, enumerable, configurable;
    if (!object->GetOwnPropertyDescriptor(context, name).ToLocal(&descriptor)) return false;
    if (descriptor->IsObject()) {
        if (!get(descriptor.As<v8::Object>(), "enumerable", enumerable) || !get(descriptor.As<v8::Object>(), "configurable", configurable)) return false;
        return owner->defineOwnProperty(field, value, true, enumerable->IsTrue(), configurable->IsTrue());
    }
    return owner->defineOwnProperty(field, value);
}
bool enqueue_native_pointer_callback(se::Object* jsb, const char* callback, const se::ValueArray& arguments, bool& handled) {
    handled = false;
    for (const auto& route : routes) {
        if (std::strcmp(callback, route.callback) != 0) continue;
        auto& binding = bindings[route.touch];
        Value expected, actual, cache, push;
        if (!binding.owner.isObject() || !binding.callbacks.isObject() || !own(binding.callbacks.toObject()->_getJSObject(), key(callback), expected) || !expected->IsFunction() || !own(jsb->_getJSObject(), key(callback), actual) || !actual->StrictEquals(expected) || !own(binding.source.toObject()->_getJSObject(), key("_ccprivate$_cache"), cache) || !cache->StrictEquals(binding.owner.toObject()->_getJSObject()) || !own(cache.As<v8::Object>(), key("push"), push) || !push->StrictEquals(binding.nativePush.toObject()->_getJSObject())) return true;
        se::ValueArray values{se::Value(route.type), arguments.empty() ? se::Value() : arguments[0]};
        if (route.touch) values.emplace_back(arguments.size() > 1 ? arguments[1] : se::Value());
        Value raw[3];
        for (size_t i = 0; i < values.size(); ++i) se::internal::seToJsValue(v8::Isolate::GetCurrent(), values[i], &raw[i]);
        handled = true;
        if (pushNative(route.touch, raw, static_cast<int>(values.size()))) {
            // The removed top-level V8 call was also an automatic microtask
            // boundary. A producer reentered from JS must defer that boundary.
            auto* isolate = v8::Isolate::GetCurrent();
            if (v8::StackTrace::CurrentStackTrace(isolate, 1)->GetFrameCount() == 0) isolate->PerformMicrotaskCheckpoint();
            return true;
        }
        // A live view or user payload must select the real native push, which
        // preserves its existing adapter/error boundary without the PAL closure.
        return binding.nativePush.toObject()->call(values, binding.owner.toObject());
    }
    return true;
}
bool native_pointer_cache_entry(se::Object* cache, bool touch, size_t index, se::Value& result) {
    auto& binding = bindings[touch];
    if (!binding.owner.isObject() || !cache->strictEquals(binding.owner.toObject())) return false;
    Value rows, value;
    if (bound(binding, 0)) {
        if (!project(touch, rows)) return false;
    } else if (!get(cache->_getJSObject(), "_ccprivate$_events", rows))
        return false;
    v8::Local<v8::Object> object;
    if (!rows->ToObject(v8::Isolate::GetCurrent()->GetCurrentContext()).ToLocal(&object) || !object->Get(v8::Isolate::GetCurrent()->GetCurrentContext(), static_cast<uint32_t>(index)).ToLocal(&value)) return false;
    se::internal::jsToSeValue(v8::Isolate::GetCurrent(), value, &result);
    return true;
}
bool native_pointer_cache_clear(se::Object* cache, bool touch, bool& handled) {
    handled = false;
    auto& binding = bindings[touch];
    if (!binding.owner.isObject() || !cache->strictEquals(binding.owner.toObject()) || !bound(binding, 1)) return true;
    setLength(touch, 0);
    binding.opaqueLength = false;
    handled = true;
    return put(binding.data.toObject()->_getJSObject(), "length", v8::Undefined(v8::Isolate::GetCurrent()));
}
bool register_native_pointer_cache(se::Object* directorClass) {
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        reflectSet.setUndefined();
        for (auto& binding : bindings) binding = Binding{};
    });
    return directorClass->defineFunction("_installPointerCaches", _SE(install));
}
#else
bool configure_native_pointer_caches(const se::ValueArray&, se::Value&) { return false; }
bool register_native_pointer_cache(se::Object*) { return true; }
PointerCacheMode native_pointer_cache_mode(se::Object*, bool, double&) { return PointerCacheMode::NONE; }
bool native_pointer_cache_entry(se::Object*, bool, size_t, se::Value&) { return false; }
bool native_pointer_cache_clear(se::Object*, bool, bool& handled) {
    handled = false;
    return true;
}
bool native_pointer_cache_has_view(bool) { return false; }
bool enqueue_native_pointer_callback(se::Object*, const char*, const se::ValueArray&, bool& handled) {
    handled = false;
    return true;
}
bool set_native_pointer_raw_field(se::Object*, const char*, const se::Value&) { return false; }
#endif
