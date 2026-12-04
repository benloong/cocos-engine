/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeCallbackStorage.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <algorithm>
    #include <array>
    #include <string>
    #include <unordered_set>
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/manual/NativePointerMethods.h"
namespace {
using Value = v8::Local<v8::Value>;
using Object = v8::Local<v8::Object>;
using Kind = NativeCallbackStorageKind;
auto* isolate() { return v8::Isolate::GetCurrent(); }
auto context() { return isolate()->GetCurrentContext(); }
auto key(const char* name) { return v8::String::NewFromUtf8(isolate(), name).ToLocalChecked(); }
Value undefined() { return v8::Undefined(isolate()); }
v8::Global<v8::Private> nodeKey, rootsKey, ownerKey, namesKey;
v8::Global<v8::Value> arrayPush;
struct Reference {
    v8::Global<v8::Value> value;
    bool boxedSymbol{false};
    Reference() = default;
    Reference(Reference&&) = default;
    Reference& operator=(Reference&&) = default;
    void set(Value next) {
        boxedSymbol = false;
        value.Reset(isolate(), next);
        if (next->IsObject()) value.SetWeak();
    }
    bool setRooted(Value next, Object holder, v8::Local<v8::Name> property) {
        Value retained = next;
        if (next->IsSymbol()) {
            // A C++ strong Symbol handle can root an owner through a WeakMap
            // ephemeron. Keep the Symbol in a VM box and only weakly hold it.
            const auto box = v8::Object::New(isolate());
            if (!box->CreateDataProperty(context(), key("value"), next).FromMaybe(false)) return false;
            retained = box;
        }
        if (holder->IsMap()) {
            if (holder.As<v8::Map>()->Set(context(), property, retained).IsEmpty()) return false;
        } else if (!holder->CreateDataProperty(context(), property, retained).FromMaybe(false))
            return false;
        set(retained);
        boxedSymbol = next->IsSymbol();
        return true;
    }
    Value get() const {
        if (value.IsEmpty()) return undefined();
        const auto retained = value.Get(isolate());
        if (!boxedSymbol) return retained;
        Value symbol;
        return retained.As<v8::Object>()->Get(context(), key("value")).ToLocal(&symbol) ? symbol : undefined();
    }
};
struct Slot {
    Reference name, value;
    uint32_t symbolId{UINT32_MAX};
    Slot() = default;
    Slot(Slot&&) = default;
    Slot& operator=(Slot&&) = default;
};
struct Node {
    Kind kind;
    bool projected{false};
    v8::Global<v8::Object> object;
    std::vector<Slot> slots;
    std::vector<Reference> elements;
    Reference getter, setter, originalOwner;
    uint32_t nextSymbolId{0};
};
std::unordered_set<Node*> nodes;
Node* watchedOwner{nullptr};
Node* watchedTable{nullptr};
struct WatchedSlot {
    std::string name;
    Node* list{nullptr};
    Node* array{nullptr};
};
std::array<WatchedSlot, 2> watchedSlots;
bool watchedSlotsEmpty{false};
void updateWatchedCallbackSlots(Node* changed);
Node* find(Value object) {
    if (nodeKey.IsEmpty() || !object->IsObject() || object->IsProxy()) return nullptr;
    Value pointer;
    if (!object.As<v8::Object>()->GetPrivate(context(), nodeKey.Get(isolate())).ToLocal(&pointer) || !pointer->IsExternal()) return nullptr;
    return static_cast<Node*>(pointer.As<v8::External>()->Value());
}
bool roots(Node* node, Object& result) {
    Value value;
    if (!node->object.Get(isolate())->GetPrivate(context(), rootsKey.Get(isolate())).ToLocal(&value) || !value->IsObject()) return false;
    result = value.As<v8::Object>();
    return true;
}
void disposeCollected(const v8::WeakCallbackInfo<Node>& info) {
    auto* node = info.GetParameter();
    if (node == watchedOwner) {
        watchedOwner = nullptr;
        watchedTable = nullptr;
        watchedSlotsEmpty = false;
    } else if (node == watchedTable) {
        watchedTable = nullptr;
        watchedSlotsEmpty = false;
    }
    for (auto& watched : watchedSlots) {
        if (node == watched.list || node == watched.array) {
            watched.list = nullptr;
            watched.array = nullptr;
            watchedSlotsEmpty = false;
        }
    }
    nodes.erase(node);
    delete node;
}
void collected(const v8::WeakCallbackInfo<Node>& info) {
    info.GetParameter()->object.Reset();
    info.SetSecondPassCallback(disposeCollected);
}
bool setup() {
    if (!nodeKey.IsEmpty()) return true;
    nodeKey.Reset(isolate(), v8::Private::New(isolate(), key("cc.callback.node")));
    rootsKey.Reset(isolate(), v8::Private::New(isolate(), key("cc.callback.roots")));
    ownerKey.Reset(isolate(), v8::Private::New(isolate(), key("cc.callback.owner")));
    namesKey.Reset(isolate(), v8::Private::New(isolate(), key("cc.callback.names")));
    Value array, prototype, push;
    if (!context()->Global()->Get(context(), key("Array")).ToLocal(&array) || !array->IsObject() || !array.As<v8::Object>()->Get(context(), key("prototype")).ToLocal(&prototype) || !prototype->IsObject() || !prototype.As<v8::Object>()->Get(context(), key("push")).ToLocal(&push)) return false;
    // A host may replace push before engine import. Only the unbound native
    // builtin can be emulated; a user replacement must receive the real view.
    if (push->IsFunction() && !push->IsProxy()) {
        const auto method = push.As<v8::Function>();
        if (method->ScriptId() == v8::UnboundScript::kNoScriptId && method->GetBoundFunction()->IsUndefined() && method->GetName()->StrictEquals(key("push"))) arrayPush.Reset(isolate(), push);
    }
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        for (auto* node : nodes) {
            node->object.Reset();
            delete node;
        }
        nodes.clear();
        watchedOwner = nullptr;
        watchedTable = nullptr;
        watchedSlots = {};
        watchedSlotsEmpty = false;
        arrayPush.Reset();
        nodeKey.Reset();
        rootsKey.Reset();
        ownerKey.Reset();
        namesKey.Reset();
    });
    return true;
}
bool name(Value raw, v8::Local<v8::Name>& result) { return native_pointer_property_key(raw, result); }
Slot* slot(Node* node, v8::Local<v8::Name> name) {
    for (auto& entry : node->slots)
        if (entry.name.get()->StrictEquals(name)) return &entry;
    return nullptr;
}
bool store(Node* node, v8::Local<v8::Name> name, Value value) {
    Object holder;
    if (!roots(node, holder)) return false;
    if (auto* entry = slot(node, name)) return entry->value.setRooted(value, holder, name);
    Slot entry;
    if (name->IsSymbol()) {
        Value names;
        const auto object = node->object.Get(isolate());
        if (!object->GetPrivate(context(), namesKey.Get(isolate())).ToLocal(&names)) return false;
        if (!names->IsObject()) {
            names = v8::Object::New(isolate());
            if (!object->SetPrivate(context(), namesKey.Get(isolate()), names).FromMaybe(false)) return false;
        }
        entry.symbolId = node->nextSymbolId++;
        if (!entry.name.setRooted(name, names.As<v8::Object>(), key(std::to_string(entry.symbolId).c_str()))) return false;
    } else
        entry.name.set(name);
    if (!entry.value.setRooted(value, holder, name)) return false;
    node->slots.emplace_back(std::move(entry));
    return true;
}
bool index(v8::Local<v8::Name> name, uint32_t& result) {
    if (!name->IsString()) return false;
    const v8::String::Utf8Value text(isolate(), name);
    if (!text.length() || (text.length() > 1 && (*text)[0] == '0')) return false;
    uint64_t value = 0;
    for (int i = 0; i < text.length(); ++i) {
        if ((*text)[i] < '0' || (*text)[i] > '9') return false;
        value = value * 10 + (*text)[i] - '0';
        if (value >= UINT32_MAX) return false;
    }
    result = static_cast<uint32_t>(value);
    return true;
}
bool storeElement(Node* node, uint32_t index, Value value) {
    Object holder;
    if (!roots(node, holder)) return false;
    if (node->elements.size() <= index) node->elements.resize(static_cast<size_t>(index) + 1);
    if (!node->elements[index].setRooted(value, holder, key(std::to_string(index).c_str()))) return false;
    updateWatchedCallbackSlots(node);
    return true;
}
Node* ownerCell(Object owner, bool requireBound) {
    if (ownerKey.IsEmpty() || owner->IsProxy()) return nullptr;
    Value cell;
    if (!owner->GetPrivate(context(), ownerKey.Get(isolate())).ToLocal(&cell)) return nullptr;
    auto* node = find(cell);
    if (!node) {
        // A descriptor may be temporarily replaced and then restored. Keep
        // only a weak association while its getter is owned elsewhere.
        for (auto* candidate : nodes)
            if (candidate->kind == Kind::OWNER && candidate->originalOwner.get()->StrictEquals(owner)) {
                node = candidate;
                break;
            }
    }
    if (!node || node->kind != Kind::OWNER || node->object.IsEmpty()) return nullptr;
    // A replaced descriptor may leave only weak registry references to this
    // cell. Keep it alive across descriptor allocation and a possible GC.
    const auto retainedCell = node->object.Get(isolate());
    if (requireBound) {
        Value descriptor, getter, setter;
        if (!owner->GetOwnPropertyDescriptor(context(), key("_callbackTable")).ToLocal(&descriptor) || !descriptor->IsObject() || !descriptor.As<v8::Object>()->Get(context(), key("get")).ToLocal(&getter) || !getter->StrictEquals(node->getter.get()) || !descriptor.As<v8::Object>()->Get(context(), key("set")).ToLocal(&setter) || !setter->StrictEquals(node->setter.get())) {
            owner->DeletePrivate(context(), ownerKey.Get(isolate())).FromMaybe(false);
            return nullptr;
        }
        if (!owner->SetPrivate(context(), ownerKey.Get(isolate()), retainedCell).FromMaybe(false)) return nullptr;
    }
    return node;
}
Value table(Node* cell) {
    auto* value = slot(cell, key("table"));
    return value ? value->value.get() : undefined();
}
void updateWatchedCallbackSlots(Node* changed) {
    if (!changed || (changed != watchedOwner && changed != watchedTable &&
        std::none_of(watchedSlots.begin(), watchedSlots.end(), [changed](const WatchedSlot& watched) {
            return changed == watched.list || changed == watched.array;
        }))) return;
    watchedTable = watchedOwner ? find(table(watchedOwner)) : nullptr;
    watchedSlotsEmpty = watchedTable && watchedTable->kind == Kind::TABLE && !watchedTable->projected;
    for (auto& watched : watchedSlots) {
        watched.list = nullptr;
        watched.array = nullptr;
        if (!watchedTable || watchedTable->projected) continue;
        const auto* entry = slot(watchedTable, key(watched.name.c_str()));
        if (!entry || entry->value.get()->IsNullOrUndefined()) continue;
        watched.list = find(entry->value.get());
        if (watched.list && watched.list->kind == Kind::LIST && !watched.list->projected) {
            const auto* infos = slot(watched.list, key("callbackInfos"));
            if (infos) watched.array = find(infos->value.get());
        }
        // Once and off can leave a slot with an empty or canceled list.
        if (!watched.array || watched.array->kind != Kind::ARRAY || watched.array->projected ||
            std::any_of(watched.array->elements.begin(), watched.array->elements.end(), [](const Reference& info) {
                return !info.get()->IsNullOrUndefined();
            })) {
            watchedSlotsEmpty = false;
        }
    }
}
void tableGet(const v8::FunctionCallbackInfo<v8::Value>& args) {
    auto* cell = find(args.Data());
    if (!cell) return;
    const auto value = table(cell);
    if (project_native_callback_storage(value)) args.GetReturnValue().Set(value);
}
void tableSet(const v8::FunctionCallbackInfo<v8::Value>& args) {
    auto* cell = find(args.Data());
    if (cell && store(cell, key("table"), args.Length() ? args[0] : undefined())) updateWatchedCallbackSlots(cell);
}
} // namespace
void watch_native_callback_slots(se::Object* owner, const char* first, const char* second) {
    watchedOwner = owner ? ownerCell(owner->_getJSObject(), true) : nullptr;
    watchedTable = nullptr;
    watchedSlotsEmpty = false;
    watchedSlots = {};
    if (!watchedOwner) return;
    watchedSlots[0].name = first;
    watchedSlots[1].name = second;
    updateWatchedCallbackSlots(watchedOwner);
}

bool watched_native_callback_slots_empty() {
    return watchedSlotsEmpty;
}

bool create_private_native_callback_storage(Object object, Kind kind) {
    if (!setup()) return false;
    auto* node = new Node();
    node->kind = kind;
    node->object.Reset(isolate(), object);
    // A private Map avoids fast-property transitions retaining Symbol keys
    // through maps shared with globally rooted free pool objects.
    const auto holder = v8::Map::New(isolate());
    if (!object->SetPrivate(context(), rootsKey.Get(isolate()), holder).FromMaybe(false) || !object->SetPrivate(context(), nodeKey.Get(isolate()), v8::External::New(isolate(), node)).FromMaybe(false)) {
        delete node;
        return false;
    }
    nodes.insert(node);
    node->object.SetWeak(node, collected, v8::WeakCallbackType::kParameter);
    return true;
}
bool install_private_native_callback_storage(Object owner) {
    // A super constructor may return an observable Proxy. Its field was
    // already defined by the caller; preserve that single definition trap.
    if (owner->IsProxy()) return true;
    if (!setup()) return false;
    if (ownerCell(owner, false)) return true;
    Value descriptor, previous;
    if (!owner->GetOwnPropertyDescriptor(context(), key("_callbackTable")).ToLocal(&descriptor) || !descriptor->IsObject() || !descriptor.As<v8::Object>()->Get(context(), key("value")).ToLocal(&previous) || !previous->IsObject() || previous->IsProxy()) return true;
    v8::Local<v8::Array> keys;
    if (!previous.As<v8::Object>()->GetOwnPropertyNames(context(), v8::ALL_PROPERTIES).ToLocal(&keys)) return false;
    if (keys->Length()) return true; // Existing externally supplied storage keeps its exact identity.
    const bool reused = has_private_native_callback_storage(previous);
    const auto object = reused ? previous.As<v8::Object>() : v8::Object::New(isolate()), cell = v8::Object::New(isolate());
    if ((!reused && (!object->SetPrototype(context(), v8::Null(isolate())).FromMaybe(false) || !create_private_native_callback_storage(object, Kind::TABLE))) || !create_private_native_callback_storage(cell, Kind::OWNER) || !store(find(cell), key("table"), object)) return false;
    v8::Local<v8::Function> getter, setter;
    if (!v8::Function::New(context(), tableGet, cell, 0, v8::ConstructorBehavior::kThrow).ToLocal(&getter) || !v8::Function::New(context(), tableSet, cell, 1, v8::ConstructorBehavior::kThrow).ToLocal(&setter)) return false;
    auto* node = find(cell);
    node->originalOwner.set(owner);
    node->getter.set(getter);
    node->setter.set(setter);
    v8::PropertyDescriptor property(getter, setter);
    property.set_enumerable(true);
    property.set_configurable(true);
    return owner->SetPrivate(context(), ownerKey.Get(isolate()), cell).FromMaybe(false) && owner->DefineProperty(context(), key("_callbackTable"), property).FromMaybe(false);
}
bool native_callback_table_assignment_is_passive(Object owner, bool& passive) {
    passive = false;
    for (Value current = owner; current->IsObject(); current = current.As<v8::Object>()->GetPrototype()) {
        if (current->IsProxy()) return true;
        Value descriptor, data, writable, configurable, enumerable;
        if (!current.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("_callbackTable")).ToLocal(&descriptor)) return false;
        if (!descriptor->IsObject()) continue;
        if (!descriptor.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("value")).ToLocal(&data)) return false;
        if (data->IsObject()) {
            if (!descriptor.As<v8::Object>()->Get(context(), key("writable")).ToLocal(&writable)) return false;
            passive = writable->IsTrue();
            if (current->StrictEquals(owner)) {
                if (!descriptor.As<v8::Object>()->Get(context(), key("configurable")).ToLocal(&configurable) || !descriptor.As<v8::Object>()->Get(context(), key("enumerable")).ToLocal(&enumerable)) return false;
                // Derived field assignment must retain a base constructor's
                // explicit descriptor rather than replace it with our view.
                passive = passive && configurable->IsTrue() && enumerable->IsTrue();
            }
        } else
            passive = current->StrictEquals(owner) && ownerCell(owner, true);
        return true;
    }
    passive = true;
    return true;
}
bool native_callback_storage_get(Value owner, Value rawName, Value& result, bool& handled) {
    handled = false;
    if (owner->IsObject() && !owner->IsProxy() && rawName->StrictEquals(key("_callbackTable"))) {
        if (auto* cell = ownerCell(owner.As<v8::Object>(), true)) {
            handled = true;
            result = table(cell);
            return true;
        }
    }
    auto* node = find(owner);
    if (!node || node->projected || node->kind == Kind::OWNER) return true;
    v8::Local<v8::Name> property;
    if (!name(rawName, property)) return false;
    if (node->projected) {
        handled = true;
        return owner.As<v8::Object>()->Get(context(), property).ToLocal(&result);
    }
    if (node->kind == Kind::ARRAY) {
        if (property->StrictEquals(key("length"))) {
            result = v8::Number::New(isolate(), static_cast<double>(node->elements.size()));
            handled = true;
        }
        uint32_t position;
        if (index(property, position)) {
            handled = true;
            if (position < node->elements.size())
                result = node->elements[position].get();
            else {
                // An outer emission can outlive clear/list reuse. Preserve
                // inherited indexed accessors at the captured array position.
                for (Value current = owner.As<v8::Object>()->GetPrototype(); current->IsObject(); current = current.As<v8::Object>()->GetPrototype()) {
                    Value descriptor;
                    if (current->IsProxy()) {
                        if (!project_native_callback_storage(owner)) return false;
                        return owner.As<v8::Object>()->Get(context(), property).ToLocal(&result);
                    }
                    if (!current.As<v8::Object>()->GetOwnPropertyDescriptor(context(), property).ToLocal(&descriptor)) return false;
                    if (!descriptor->IsUndefined()) {
                        if (!project_native_callback_storage(owner)) return false;
                        return owner.As<v8::Object>()->Get(context(), property).ToLocal(&result);
                    }
                }
                result = undefined();
            }
        }
    } else if (auto* entry = slot(node, property)) {
        handled = true;
        result = entry->value.get();
    } else if (node->kind == Kind::TABLE) {
        handled = true;
        result = undefined();
    }
    return true;
}
bool native_callback_storage_set(Value owner, Value rawName, Value value, bool& handled) {
    handled = false;
    auto* node = find(owner);
    if (!node || node->projected || node->kind == Kind::OWNER) return true;
    v8::Local<v8::Name> property;
    if (!name(rawName, property)) return false;
    if (node->projected) {
        handled = true;
        const auto written = owner.As<v8::Object>()->Set(context(), property, value);
        if (written.IsJust() && written.FromJust()) return true;
        if (written.IsJust()) isolate()->ThrowException(v8::Exception::TypeError(key("Cannot assign callback storage")));
        return false;
    }
    if (node->kind == Kind::ARRAY) {
        uint32_t position;
        if (index(property, position)) {
            handled = true;
            return storeElement(node, position, value);
        }
        if (property->StrictEquals(key("length")) && value->IsUint32()) {
            handled = true;
            const auto size = value.As<v8::Uint32>()->Value();
            Object holder;
            if (!roots(node, holder)) return false;
            for (size_t i = size; i < node->elements.size(); ++i)
                if (holder.As<v8::Map>()->Delete(context(), key(std::to_string(i).c_str())).IsNothing()) return false;
            node->elements.resize(size);
            updateWatchedCallbackSlots(node);
            return true;
        }
        return project_native_callback_storage(owner);
    }
    handled = true;
    if (!store(node, property, value)) return false;
    updateWatchedCallbackSlots(node);
    return true;
}
bool native_callback_storage_erase(Value owner, Value rawName, bool& handled) {
    handled = false;
    auto* node = find(owner);
    if (!node || node->projected || node->kind != Kind::TABLE) return true;
    v8::Local<v8::Name> property;
    if (!name(rawName, property)) return false;
    if (node->projected) {
        handled = true;
        const auto removed = owner.As<v8::Object>()->Delete(context(), property);
        if (removed.IsJust() && removed.FromJust()) return true;
        if (removed.IsJust()) isolate()->ThrowException(v8::Exception::TypeError(key("Cannot delete callback storage")));
        return false;
    }
    handled = true;
    Object holder;
    if (!roots(node, holder) || holder.As<v8::Map>()->Delete(context(), property).IsNothing()) return false;
    const auto found = std::find_if(node->slots.begin(), node->slots.end(), [&](const Slot& entry) { return entry.name.get()->StrictEquals(property); });
    if (found != node->slots.end()) {
        if (found->symbolId != UINT32_MAX) {
            Value names;
            if (!node->object.Get(isolate())->GetPrivate(context(), namesKey.Get(isolate())).ToLocal(&names) || !names->IsObject() || !names.As<v8::Object>()->Delete(context(), key(std::to_string(found->symbolId).c_str())).FromMaybe(false)) return false;
        }
        node->slots.erase(found);
    }
    updateWatchedCallbackSlots(node);
    return true;
}
bool native_callback_storage_keys(Value owner, v8::Local<v8::Array>& result, bool& handled) {
    handled = false;
    auto* node = find(owner);
    if (!node || node->projected || node->kind != Kind::TABLE) return true;
    std::vector<std::pair<uint32_t, v8::Local<v8::Name>>> indices;
    std::vector<v8::Local<v8::Name>> strings;
    for (auto& entry : node->slots) {
        const auto property = entry.name.get().As<v8::Name>();
        uint32_t value;
        if (index(property, value))
            indices.emplace_back(value, property);
        else if (property->IsString())
            strings.push_back(property);
    }
    std::sort(indices.begin(), indices.end(), [](const auto& a, const auto& b) { return a.first < b.first; });
    result = v8::Array::New(isolate());
    uint32_t position = 0;
    for (const auto& entry : indices)
        if (!result->CreateDataProperty(context(), position++, entry.second).FromMaybe(false)) return false;
    for (const auto& entry : strings)
        if (!result->CreateDataProperty(context(), position++, entry).FromMaybe(false)) return false;
    handled = true;
    return true;
}
bool native_callback_storage_push(Value method, Value receiver, const std::vector<Value>& arguments, Value& result, bool& handled) {
    handled = false;
    auto* node = find(receiver);
    if (!node || node->projected || node->kind != Kind::ARRAY || arrayPush.IsEmpty() || !method->StrictEquals(arrayPush.Get(isolate()))) return true;
    // push uses Set, so inherited setters and non-writable indices must see
    // the actual array and arguments rather than a private slot insertion.
    for (size_t i = 0; i < arguments.size(); ++i) {
        const auto property = key(std::to_string(node->elements.size() + i).c_str());
        for (Value current = receiver.As<v8::Object>()->GetPrototype(); current->IsObject(); current = current.As<v8::Object>()->GetPrototype()) {
            if (current->IsProxy()) return project_native_callback_storage(receiver);
            Value descriptor;
            if (!current.As<v8::Object>()->GetOwnPropertyDescriptor(context(), property).ToLocal(&descriptor)) return false;
            if (!descriptor->IsUndefined()) return project_native_callback_storage(receiver);
        }
    }
    handled = true;
    for (const auto value : arguments)
        if (!storeElement(node, static_cast<uint32_t>(node->elements.size()), value)) return false;
    result = v8::Number::New(isolate(), static_cast<double>(node->elements.size()));
    return true;
}
bool project_native_callback_storage(Value object) {
    auto* node = find(object);
    if (!node || node->projected || node->kind == Kind::OWNER) return true;
    node->projected = true;
    updateWatchedCallbackSlots(node);
    const auto target = object.As<v8::Object>();
    for (auto& entry : node->slots) {
        const auto value = entry.value.get();
        if (!project_native_callback_storage(value) || !target->CreateDataProperty(context(), entry.name.get().As<v8::Name>(), value).FromMaybe(false)) return false;
    }
    for (uint32_t i = 0; i < node->elements.size(); ++i) {
        const auto value = node->elements[i].get();
        if (!project_native_callback_storage(value) || !target->CreateDataProperty(context(), i, value).FromMaybe(false)) return false;
    }
    node->slots.clear();
    node->elements.clear();
    return target->DeletePrivate(context(), rootsKey.Get(isolate())).FromMaybe(false) && target->DeletePrivate(context(), namesKey.Get(isolate())).FromMaybe(false);
}
bool has_private_native_callback_storage(Value object) {
    auto* node = find(object);
    return node && !node->projected && node->kind != Kind::OWNER;
}
bool is_native_callback_storage_push(Value method) { return !arrayPush.IsEmpty() && method->StrictEquals(arrayPush.Get(isolate())); }
bool uses_private_native_callback_storage(Value owner) {
    if (!owner->IsObject() || owner->IsProxy()) return false;
    auto* cell = ownerCell(owner.As<v8::Object>(), true);
    return cell && has_private_native_callback_storage(table(cell));
}
bool inspect_native_callback_storage(Object owner, size_t& slots, size_t& liveNodes, bool& privateTable) {
    liveNodes = nodes.size();
    slots = 0;
    privateTable = false;
    auto* cell = ownerCell(owner, true);
    if (!cell) return false;
    auto* node = find(table(cell));
    if (!node) return false;
    privateTable = !node->projected;
    slots = node->slots.size();
    return true;
}
bool inspect_native_callback_storage(se::Object* owner, size_t& slots, size_t& liveNodes, bool& privateTable) {
    return inspect_native_callback_storage(owner->_getJSObject(), slots, liveNodes, privateTable);
}
size_t inspect_private_native_callback_arrays(se::Object* owner) {
    auto* cell = ownerCell(owner->_getJSObject(), true);
    auto* node = cell ? find(table(cell)) : nullptr;
    if (!node || node->projected) return 0;
    size_t arrays = 0;
    for (auto& entry : node->slots) {
        auto* list = find(entry.value.get());
        if (!list || list->projected || list->kind != Kind::LIST) continue;
        auto* infos = slot(list, key("callbackInfos"));
        if (infos && has_private_native_callback_storage(infos->value.get())) ++arrays;
    }
    return arrays;
}
#else
size_t inspect_private_native_callback_arrays(se::Object*) { return 0; }
bool inspect_native_callback_storage(se::Object*, size_t& slots, size_t& liveNodes, bool& privateTable) {
    slots = liveNodes = 0;
    privateTable = false;
    return false;
}
#endif
