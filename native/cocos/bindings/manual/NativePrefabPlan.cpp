/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativePrefabPlan.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <string>
    #include <unordered_map>
    #include "bindings/jswrapper/MappingUtils.h"
    #include "bindings/jswrapper/SeApi.h"
    #include "core/data/Object.h"
namespace cc::bindings {
namespace {
using Value = v8::Local<v8::Value>;
using Array = v8::Local<v8::Array>;
using Object = v8::Local<v8::Object>;
using Arguments = std::vector<Value>;
enum Kind { CONSTRUCTOR,
            PLAIN,
            NULL_PROTOTYPE,
            ARRAY,
            TYPED_ARRAY,
            VALUE_TYPE };
enum Expression { CONSTANT,
                  REFERENCE,
                  MODULE };
NativePrefabPlanServices operations{};
struct PlanOwner {
    Prefab::Cache *cache{nullptr};
    v8::Global<v8::Function> function;
    bool rooted{false};
    bool functionClaim{true};
};
std::unordered_map<Prefab::Cache *, PlanOwner *> plans;
v8::Isolate *installed{nullptr};
v8::Isolate *isolate() { return v8::Isolate::GetCurrent(); }
v8::Local<v8::Context> context() { return isolate()->GetCurrentContext(); }
Value undefined() { return v8::Undefined(isolate()); }
v8::Local<v8::String> key(const char *text) { return v8::String::NewFromUtf8(isolate(), text).ToLocalChecked(); }
v8::Local<v8::Private> cacheKey() { return v8::Private::ForApi(isolate(), key("cc.prefab.plan.cache")); }
v8::Local<v8::Private> programKey() { return v8::Private::ForApi(isolate(), key("cc.prefab.plan.program")); }
void destroyPlan(void *data) noexcept {
    auto *owner = static_cast<PlanOwner *>(data);
    plans.erase(owner->cache);
    owner->function.Reset();
    delete owner;
}
void collected(const v8::WeakCallbackInfo<PlanOwner> &info) {
    auto *owner = info.GetParameter();
    owner->function.Reset();
    Prefab::clearCacheOwners(owner->cache);
    owner->functionClaim = false;
    Prefab::releaseCache(owner->cache);
}
void collectRoots(v8::Isolate *runtime, v8::GCType, v8::GCCallbackFlags) {
    v8::HandleScope scope(runtime);
    for (const auto &entry : plans) {
        auto &owner = *entry.second;
        if (!owner.functionClaim || owner.function.IsEmpty()) continue;
        bool nativeOwner = false;
        for (size_t index = 0; index < Prefab::getCacheOwnerCount(owner.cache);) {
            auto *prefab = Prefab::getCacheOwner(owner.cache, index);
            nativeOwner = nativeOwner || !prefab->isCacheScriptOwned();
            synchronizeNativePrefabCache(prefab);
            if (Prefab::getCacheOwner(owner.cache, index) == prefab) ++index;
        }
        const bool rooted = nativeOwner || Prefab::getCacheExternalReferenceCount(owner.cache) > 1;
        if (rooted == owner.rooted) continue;
        if (rooted)
            owner.function.ClearWeak();
        else
            owner.function.SetWeak(&owner, collected, v8::WeakCallbackType::kParameter);
        owner.rooted = rooted;
    }
}
void initialize() {
    if (installed) return;
    installed = isolate();
    Prefab::setCacheAccessCallback(synchronizeNativePrefabCache);
    installed->AddGCPrologueCallback(collectRoots);
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        installed->RemoveGCPrologueCallback(collectRoots);
        Prefab::setCacheAccessCallback(nullptr);
        const auto previous = plans;
        plans.clear();
        for (const auto &entry : previous) {
            auto *owner = entry.second;
            owner->function.Reset();
            owner->rooted = false;
            Prefab::clearCacheOwners(owner->cache);
            if (owner->functionClaim) {
                owner->functionClaim = false;
                Prefab::releaseCache(owner->cache);
            }
        }
        installed = nullptr;
        operations = {};
    });
}
Value number(uint32_t value) { return v8::Integer::NewFromUnsigned(isolate(), value); }
bool truth(Value value) { return value->BooleanValue(isolate()); }
bool get(Value owner, Value name, Value &result) {
    v8::TryCatch catcher(isolate());
    const bool read = [&] {
        Object object;
        v8::Local<v8::Name> property;
        if (!owner->ToObject(context()).ToLocal(&object)) return false;
        if (name->IsName())
            property = name.As<v8::Name>();
        else {
            v8::Local<v8::String> text;
            if (!name->ToString(context()).ToLocal(&text)) return false;
            property = text;
        }
        return object->Get(context(), property).ToLocal(&result);
    }();
    if (catcher.HasCaught()) {
        catcher.ReThrow();
        return false;
    }
    return read;
}
bool get(Value owner, const char *name, Value &result) { return get(owner, key(name), result); }
bool set(Value owner, Value name, Value value) {
    // A native accessor may return normally after one of its nested V8
    // property calls throws. Stop here even if Set returns a populated Maybe.
    v8::TryCatch catcher(isolate());
    Object object;
    const bool written = owner->ToObject(context()).ToLocal(&object) && object->Set(context(), name, value).IsJust();
    if (catcher.HasCaught()) {
        catcher.ReThrow();
        return false;
    }
    return written;
}
bool put(Array array, Value value) { return array->CreateDataProperty(context(), array->Length(), value).FromMaybe(false); }
Array list(std::initializer_list<Value> values) {
    auto result = v8::Array::New(isolate());
    for (auto value : values)
        if (!put(result, value)) return Array();
    return result;
}
bool call(Value method, Value receiver, Arguments arguments, Value &result) {
    if (!method->IsFunction()) {
        isolate()->ThrowException(v8::Exception::TypeError(key("Prefab plan value is not callable")));
        return false;
    }
    return method.As<v8::Function>()->Call(context(), receiver, static_cast<int>(arguments.size()), arguments.data()).ToLocal(&result);
}
bool module(Value path, Value &result) {
    v8::String::Utf8Value text(isolate(), path);
    if (!*text) return false;
    std::string name(*text, text.length());
    result = context()->Global();
    size_t offset = 0;
    while (offset <= name.size()) {
        const auto end = name.find('.', offset);
        if (!get(result, name.substr(offset, end - offset).c_str(), result)) return false;
        if (end == std::string::npos) break;
        offset = end + 1;
    }
    return true;
}
struct Capture {
    Array nodes{v8::Array::New(isolate())};
    v8::Local<v8::Map> sources{v8::Map::New(isolate())};
    Array functionValues{v8::Array::New(isolate())};
    Value parent;
    v8::Local<v8::Function> recurse;
    std::unordered_map<std::string, uint32_t> functions;
    bool function(Value constructor, Value &result) {
        Value name;
        if (!operations.className(constructor, name)) return false;
        v8::String::Utf8Value text(isolate(), name);
        const std::string label(*text ? *text : "", text.length());
        const auto found = functions.find(label);
        if (found != functions.end()) {
            return functionValues->Get(context(), found->second).ToLocal(&result);
        }
        bool dynamic = false;
        if (label.find('.') != std::string::npos && label != "cc.ClickEvent" && label != "cc.PrefabInfo") {
            v8::TryCatch catcher(isolate());
            Value candidate;
            dynamic = module(name, candidate) && candidate->StrictEquals(constructor);
            catcher.Reset();
        }
        auto expression = list({number(dynamic ? MODULE : CONSTANT), dynamic ? name : constructor});
        if (expression.IsEmpty()) return false;
        functions.emplace(label, functionValues->Length());
        if (!put(functionValues, expression)) return false;
        result = expression;
        return true;
    }
    bool equal(Value definition, Value value, bool &same) {
        Value resolved = definition;
        if (definition->IsFunction()) {
            v8::TryCatch catcher(isolate());
            if (!operations.defaultValue(definition, resolved)) {
                catcher.Reset();
                same = false;
                return true;
            }
        }
        same = resolved->StrictEquals(value);
        if (same || !truth(resolved) || !truth(value) || !resolved->IsObject() || !value->IsObject()) return true;
        Value first, second;
        if (!get(resolved, "constructor", first) || !get(value, "constructor", second)) return false;
        if (!first->StrictEquals(second)) return true;
        bool instance;
        if (!operations.instance(resolved, "valueType", instance)) return false;
        if (instance) {
            Value method, result;
            if (!get(resolved, "equals", method) || !operations.equals(method, resolved, value, result)) return false;
            same = truth(result);
            return true;
        }
        if (!operations.array(resolved, false, instance)) return false;
        if (instance) {
            if (!get(resolved, "length", first) || !get(value, "length", second)) return false;
            same = first->StrictEquals(number(0)) && second->StrictEquals(number(0));
            return true;
        }
        if (!get(context()->Global(), "Object", second)) return false;
        if (!first->StrictEquals(second)) return true;
        bool firstEmpty = true, secondEmpty = true;
        if (!operations.forIn(resolved, [&](Value) { firstEmpty = false; return true; }) || !operations.forIn(value, [&](Value) { secondEmpty = false; return true; })) return false;
        same = firstEmpty && secondEmpty;
        return true;
    }
    bool expression(Value value, Value &result) {
        if (!value->IsObject()) {
            if (value->IsSymbol()) {
                isolate()->ThrowException(v8::Exception::TypeError(key("Cannot convert a Symbol value to a string")));
                return false;
            }
            if (value->IsBigInt()) {
                v8::Local<v8::String> text;
                double numeric;
                if (!value->ToString(context()).ToLocal(&text) || !text->NumberValue(context()).To(&numeric)) return false;
                value = v8::Number::New(isolate(), numeric);
            }
            if (value->IsNumber() && value.As<v8::Number>()->Value() == 0) value = number(0);
            result = list({number(CONSTANT), value});
            return !result.IsEmpty();
        }
        if (value->IsFunction()) return function(value, result);
        Value index;
        if (!sources->Get(context(), value).ToLocal(&index)) return false;
        if (!index->IsUndefined()) {
            result = list({number(REFERENCE), index});
            return !result.IsEmpty();
        }
        bool typed, array;
        if (!operations.array(value, true, typed)) return false;
        array = false;
        if (!typed && !operations.array(value, false, array)) return false;
        const auto kind = array ? ARRAY : typed ? TYPED_ARRAY
                                                : CONSTRUCTOR;
        Value arguments[]{value, number(kind)};
        return recurse->Call(context(), undefined(), 2, arguments).ToLocal(&result);
    }
    bool object(Value source, Kind kind, bool root, Value &result) {
        Value constructor, constructorExpression = undefined(), arguments = v8::Array::New(isolate());
        if (kind == CONSTRUCTOR && !root) {
            bool instance;
            if (!operations.instance(source, "valueType", instance)) return false;
            if (instance)
                kind = VALUE_TYPE;
            else {
                if (!operations.instance(source, "asset", instance)) return false;
                if (instance) {
                    result = list({number(CONSTANT), source});
                    return !result.IsEmpty();
                }
                Value flags;
                int32_t mask;
                if (!get(source, "_objFlags", flags) || !flags->Int32Value(context()).To(&mask)) return false;
                if (mask & static_cast<int32_t>(CCObject::Flags::DESTROYED)) {
                    result = list({number(CONSTANT), v8::Null(isolate())});
                    return !result.IsEmpty();
                }
            }
        }
        if (kind != ARRAY && !get(source, "constructor", constructor)) return false;
        bool emptyArray = false;
        bool supported = false;
        if (kind == CONSTRUCTOR && !root) {
            if (!operations.classType(constructor, supported)) return false;
            if (supported) {
                bool node, component;
                if (!operations.instance(source, "node", node) || !operations.instance(source, "component", component)) return false;
                if ((node || component) && truth(parent)) {
                    Value owner = source, method, inside;
                    if (component && !get(source, "node", owner)) return false;
                    if (component && !truth(owner)) {
                        result = list({number(CONSTANT), source});
                        return !result.IsEmpty();
                    }
                    if (truth(owner)) {
                        if (!get(owner, "isChildOf", method) || !call(method, owner, {parent}, inside)) return false;
                        if (!truth(inside)) {
                            result = list({number(CONSTANT), source});
                            return !result.IsEmpty();
                        }
                    }
                }
            } else {
                Value objectType;
                if (!get(context()->Global(), "Object", objectType)) return false;
                if (constructor->StrictEquals(objectType))
                    kind = PLAIN;
                else if (!truth(constructor))
                    kind = NULL_PROTOTYPE;
                else {
                    result = list({number(CONSTANT), source});
                    return !result.IsEmpty();
                }
            }
        }
        if (kind == ARRAY || kind == TYPED_ARRAY) {
            Value length, name;
            if (kind == ARRAY)
                name = key("Array");
            else if (!get(constructor, "name", name))
                return false;
            if (!get(source, "length", length)) return false;
            emptyArray = length->StrictEquals(number(0));
            constructorExpression = list({number(MODULE), name});
            if (!length->StrictEquals(number(0))) {
                if (!get(source, "length", length) || !put(arguments.As<v8::Array>(), length)) return false;
            }
        } else if (kind == VALUE_TYPE) {
            Value name, props;
            if (!operations.className(source, name) || !get(constructor, "__props__", props)) return false;
            constructorExpression = list({number(MODULE), name});
            for (uint32_t i = 0;; ++i) {
                Value length, property, value;
                double count;
                if (!get(props, "length", length) || !length->NumberValue(context()).To(&count)) return false;
                if (i >= count) break;
                if (!get(props, number(i), property) || !get(source, property, value) || !put(arguments.As<v8::Array>(), value)) return false;
            }
        } else if (kind == CONSTRUCTOR && !function(constructor, constructorExpression))
            return false;
        const auto index = nodes->Length();
        auto fields = v8::Array::New(isolate());
        auto row = list({number(kind), constructorExpression, arguments, fields});
        if (row.IsEmpty() || !put(nodes, row)) return false;
        const bool remember = kind != VALUE_TYPE && !emptyArray;
        if (remember && sources->Set(context(), source, number(index)).IsEmpty()) return false;
        result = list({number(REFERENCE), number(index)});
        const auto field = [&](Value name, Value value) {
            Value captured;
            if (name->StrictEquals(key("_objFlags"))) {
                bool native;
                if (!operations.instance(source, "object", native)) return false;
                if (native) {
                    int32_t flags;
                    if (!value->Int32Value(context()).To(&flags)) return false;
                    value = v8::Integer::New(isolate(), flags & static_cast<int32_t>(CCObject::Flags::PERSISTENT_MASK));
                }
            }
            return expression(value, captured) && put(fields, list({number(0), name, captured}));
        };
        if (kind == VALUE_TYPE || emptyArray) return true;
        if (kind == ARRAY || kind == TYPED_ARRAY) {
            for (uint32_t i = 0;; ++i) {
                Value length, value;
                double count;
                if (!get(source, "length", length) || !length->NumberValue(context()).To(&count)) return false;
                if (i >= count) break;
                if (!get(source, number(i), value)) return false;
                if (kind == TYPED_ARRAY && value->StrictEquals(number(0))) continue;
                if (!field(number(i), value)) return false;
            }
            return true;
        }
        if (!get(source, "constructor", constructor) || !operations.classType(constructor, supported)) return false;
        if (supported) {
            Value props, attrs;
            if (!get(constructor, "__values__", props) || !operations.attributes(constructor, attrs)) return false;
            for (uint32_t i = 0;; ++i) {
                Value length, name, value, definition;
                double count;
                if (!get(props, "length", length) || !length->NumberValue(context()).To(&count)) return false;
                if (i >= count) break;
                if (!get(props, number(i), name) || !get(source, name, value)) return false;
                v8::String::Utf8Value text(isolate(), name);
                if (!get(attrs, (std::string(*text, text.length()) + "$_$default").c_str(), definition)) return false;
                bool same, valueType = false;
                if (!equal(definition, value, same)) return false;
                if (same) continue;
                if (value->IsObject() && !operations.instance(value, "valueType", valueType)) return false;
                if (valueType) {
                    Value resolved = definition, first, second;
                    if (definition->IsFunction() && !operations.defaultValue(definition, resolved)) return false;
                    if (truth(resolved)) {
                        if (!get(resolved, "constructor", first) || !get(value, "constructor", second)) return false;
                        if (first->StrictEquals(second)) {
                            Value properties;
                            if (!get(first, "__props__", properties)) return false;
                            if (!truth(properties)) {
                                Object object;
                                if (!resolved->ToObject(context()).ToLocal(&object)) return false;
                                v8::Local<v8::Array> keys;
                                if (!object->GetOwnPropertyNames(context(), v8::ONLY_ENUMERABLE, v8::KeyConversionMode::kConvertToString).ToLocal(&keys)) return false;
                                properties = keys;
                            }
                            auto patch = v8::Array::New(isolate());
                            for (uint32_t j = 0;; ++j) {
                                Value size, member, current, original, captured;
                                double count;
                                if (!get(properties, "length", size) || !size->NumberValue(context()).To(&count)) return false;
                                if (j >= count) break;
                                if (!get(properties, number(j), member) || !get(value, member, current) || !get(resolved, member, original)) return false;
                                if (original->StrictEquals(current)) continue;
                                if (!expression(current, captured) || !put(patch, list({member, captured}))) return false;
                            }
                            if (patch->Length() && !put(fields, list({number(1), name, patch}))) return false;
                            continue;
                        }
                    }
                }
                if (!field(name, value)) return false;
            }
            return true;
        }
        return operations.forIn(source, [&](Value name) {
            Value own, method, value;
            if (!get(context()->Global(), "Object", own) || !get(own, "prototype", own) || !get(own, "hasOwnProperty", method) || !call(method, source, {name}, own)) return false;
            if (!truth(own)) return true;
            v8::String::Utf8Value text(isolate(), name);
            const std::string label(*text, text.length());
            if (label.rfind("__", 0) == 0 && label != "__type__") return true;
            return get(source, name, value) && field(name, value);
        });
    }
};
bool resolve(Value expression, Array values, Value &result, uint32_t &pending) {
    Value kind, operand;
    if (!get(expression, number(0), kind) || !get(expression, number(1), operand)) return false;
    if (kind.As<v8::Uint32>()->Value() == CONSTANT) {
        result = operand;
        return true;
    }
    if (kind.As<v8::Uint32>()->Value() == MODULE) return module(operand, result);
    pending = operand.As<v8::Uint32>()->Value();
    if (!values->Get(context(), pending).ToLocal(&result)) return false;
    return true;
}
bool captureProgram(Array plan, Prefab::CacheProgram &program) {
    program.resize(plan->Length());
    for (uint32_t index = 0; index < plan->Length(); ++index) {
        Value row, fields;
        if (!plan->Get(context(), index).ToLocal(&row) || !get(row, number(3), fields)) return false;
        auto &target = program[index].fields;
        for (uint32_t field = 0; field < fields.As<v8::Array>()->Length(); ++field) {
            Value instruction, kind, expression;
            if (!get(fields, number(field), instruction) || !get(instruction, number(0), kind) || !get(instruction, number(2), expression)) return false;
            const bool patched = kind.As<v8::Uint32>()->Value() == 1;
            Prefab::CacheField captured;
            const auto count = patched ? expression.As<v8::Array>()->Length() : 1;
            for (uint32_t member = 0; member < count; ++member) {
                Value current = expression, type, operand;
                if (patched && (!get(expression, number(member), current) || !get(current, number(1), current))) return false;
                if (!get(current, number(0), type) || !get(current, number(1), operand)) return false;
                captured.references.push_back(type.As<v8::Uint32>()->Value() == REFERENCE ? operand.As<v8::Uint32>()->Value() : Prefab::NO_CACHE_REFERENCE);
            }
            if (patched) {
                Value name;
                if (!get(instruction, number(1), name)) return false;
                using Native = Prefab::CacheNativeField;
                uint32_t base = 0, width = 0;
                if (name->StrictEquals(key("_lpos"))) {
                    base = static_cast<uint32_t>(Native::NODE_POSITION_X);
                    width = 3;
                } else if (name->StrictEquals(key("_lrot"))) {
                    base = static_cast<uint32_t>(Native::NODE_ROTATION_X);
                    width = 4;
                } else if (name->StrictEquals(key("_lscale"))) {
                    base = static_cast<uint32_t>(Native::NODE_SCALE_X);
                    width = 3;
                }
                if (width) {
                    captured.members.resize(count);
                    for (uint32_t member = 0; member < count; ++member) {
                        Value patch, coordinate, value, type, operand;
                        if (!get(expression, number(member), patch) || !get(patch, number(0), coordinate) || !get(patch, number(1), value) || !get(value, number(0), type) || !get(value, number(1), operand)) return false;
                        if (type.As<v8::Uint32>()->Value() != CONSTANT || !operand->IsNumber()) continue;
                        const char *axes[]{"x", "y", "z", "w"};
                        for (uint32_t axis = 0; axis < width; ++axis) {
                            if (!coordinate->StrictEquals(key(axes[axis]))) continue;
                            captured.members[member] = {static_cast<Native>(base + axis), operand.As<v8::Number>()->Value()};
                            break;
                        }
                    }
                }
            }
            if (!patched) {
                Value name, type, operand;
                if (!get(instruction, number(1), name) || !get(expression, number(0), type) || !get(expression, number(1), operand)) return false;
                if (name->IsString() && type.As<v8::Uint32>()->Value() == CONSTANT) {
                    using Native = Prefab::CacheNativeField;
                    v8::String::Utf8Value text(isolate(), name);
                    const std::string field(*text, text.length());
                    if (operand->IsBoolean() && (field == "_active" || field == "_static" || field == "_enabled")) {
                        captured.native = field == "_enabled" ? Native::COMPONENT_ENABLED : field == "_active" ? Native::NODE_ACTIVE
                                                                                                               : Native::NODE_STATIC;
                        captured.scalar = truth(operand) ? 1 : 0;
                    } else if (operand->IsNumber()) {
                        if (field == "_layer" || field == "_skewType" || field == "_objFlags") {
                            uint32_t scalar;
                            if (!operand->Uint32Value(context()).To(&scalar)) return false;
                            captured.native = field == "_objFlags" ? Native::COMPONENT_FLAGS : field == "_layer" ? Native::NODE_LAYER
                                                                                                                 : Native::NODE_SKEW_TYPE;
                            captured.scalar = scalar;
                        } else if (field == "_skewX" || field == "_skewY") {
                            captured.native = field == "_skewX" ? Native::NODE_SKEW_X : Native::NODE_SKEW_Y;
                            captured.scalar = operand.As<v8::Number>()->Value();
                        }
                    }
                }
            }
            target.push_back(std::move(captured));
        }
    }
    return true;
}
bool executeBody(Array data, Value redirect, Prefab::Cache *cache, Value &result, NodeCloneContext *graph) {
    Value stored;
    if (!data->Get(context(), 0).ToLocal(&stored)) return false;
    const auto plan = stored.As<v8::Array>();
    auto values = v8::Array::New(isolate(), static_cast<int>(plan->Length()));
    struct Field {
        Value owner;
        Value name;
        Value expression;
        Array patch;
    };
    struct Binding {
        Array plan;
        Array values;
        Value redirect;
        std::vector<Field> fields;
        v8::TryCatch *catcher;
    };
    v8::TryCatch catcher(isolate());
    Binding binding{plan, values, redirect, std::vector<Field>(plan->Length()), &catcher};
    const Prefab::CacheAdapter adapter{
        &binding,
        [](void *data, uint32_t index, Prefab::CacheContext &instances) {
            auto &binding = *static_cast<Binding *>(data);
            const auto plan = binding.plan;
            const auto values = binding.values;
            const auto redirected = index == 0 ? binding.redirect : undefined();
            Value row, kind, constructor, args, result;
            if (!plan->Get(context(), index).ToLocal(&row) || !get(row, number(0), kind)) return false;
            const auto type = kind.As<v8::Uint32>()->Value();
            if (truth(redirected))
                result = redirected;
            else if (type == PLAIN || type == NULL_PROTOTYPE) {
                auto object = v8::Object::New(isolate());
                if (type == NULL_PROTOTYPE && !object->SetPrototype(context(), v8::Null(isolate())).FromMaybe(false)) return false;
                result = object;
            } else {
                uint32_t pending = 0;
                if (!get(row, number(1), constructor) || !resolve(constructor, values, constructor, pending) || !get(row, number(2), args)) return false;
                Arguments supplied;
                for (uint32_t i = 0; i < args.As<v8::Array>()->Length(); ++i) {
                    Value value;
                    if (!get(args, number(i), value)) return false;
                    supplied.push_back(value);
                }
                if (type == ARRAY && supplied.empty())
                    result = v8::Array::New(isolate());
                else if (!operations.construct(constructor, supplied, result))
                    return false;
            }
            if (!instances.bind(index, operations.nativeObject(result)) || !values->CreateDataProperty(context(), index, result).FromMaybe(false)) return false;
            return true;
        },
        [](void *data, uint32_t index, uint32_t field) {
            auto &binding = *static_cast<Binding *>(data);
            auto &frame = binding.fields[index];
            Value row, fields;
            if (!binding.plan->Get(context(), index).ToLocal(&row) || !get(row, number(3), fields)) return false;
            frame.patch.Clear();
            Value instruction, kind;
            if (!get(fields, number(field), instruction) || !get(instruction, number(0), kind) || !get(instruction, number(1), frame.name) || !get(instruction, number(2), frame.expression) || !binding.values->Get(context(), index).ToLocal(&frame.owner)) return false;
            if (kind.As<v8::Uint32>()->Value() == 1) {
                frame.patch = frame.expression.As<v8::Array>();
                if (!get(frame.owner, frame.name, frame.owner)) return false;
            }
            return true;
        },
        [](void *data, uint32_t index, uint32_t, uint32_t member) {
            auto &binding = *static_cast<Binding *>(data);
            auto &frame = binding.fields[index];
            Value expression = frame.expression, name = frame.name;
            if (!frame.patch.IsEmpty()) {
                Value assignment;
                if (!get(frame.patch, number(member), assignment) || !get(assignment, number(0), name) || !get(assignment, number(1), expression)) return false;
            }
            Value value;
            uint32_t pending = 0;
            return resolve(expression, binding.values, value, pending) && set(frame.owner, name, value);
        },
        [](void *data, uint32_t index, uint32_t, Prefab::CacheNativeField field, const Prefab::CacheContext &instances) {
            const auto &frame = static_cast<Binding *>(data)->fields[index];
            return operations.nativeField(frame.owner, frame.name, field, instances.resolve(index));
        },
        [](void *data) { return !static_cast<Binding *>(data)->catcher->HasCaught(); }};
    const bool complete = Prefab::executeCache(cache, adapter, graph);
    if (catcher.HasCaught()) {
        catcher.ReThrow();
        return false;
    }
    return complete && values->Get(context(), 0).ToLocal(&result);
}
bool executeProgram(Array data, Value redirect, Prefab::Cache *cache, Value &result, NodeCloneContext *graph) {
    Prefab::retainCache(cache);
    v8::TryCatch catcher(isolate());
    bool complete;
    try {
        complete = executeBody(data, redirect, cache, result, graph);
    } catch (...) {
        Prefab::releaseCache(cache);
        throw;
    }
    Prefab::releaseCache(cache);
    if (catcher.HasCaught()) {
        catcher.ReThrow();
        return false;
    }
    return complete;
}
void execute(const v8::FunctionCallbackInfo<v8::Value> &arguments) {
    const auto data = arguments.Data().As<v8::Array>();
    Value stored, result;
    if (!data->Get(context(), 1).ToLocal(&stored)) return;
    auto *cache = static_cast<Prefab::Cache *>(stored.As<v8::External>()->Value());
    if (executeProgram(data, arguments.Length() ? arguments[0] : undefined(), cache, result, nullptr)) arguments.GetReturnValue().Set(result);
}
} // namespace
bool markNativePrefabSetter(Value method, Prefab::CacheNativeField field) {
    return method->IsFunction() && !method->IsProxy() && method.As<v8::Object>()->SetPrivate(context(), v8::Private::ForApi(isolate(), key("cc.prefab.native.setter")), number(static_cast<uint32_t>(field))).FromMaybe(false);
}
bool isNativePrefabSetter(Value method, Prefab::CacheNativeField field) {
    Value stored;
    return method->IsFunction() && !method->IsProxy() && method.As<v8::Object>()->GetPrivate(context(), v8::Private::ForApi(isolate(), key("cc.prefab.native.setter"))).ToLocal(&stored) && stored->StrictEquals(number(static_cast<uint32_t>(field)));
}
bool bindNativePrefabCache(Prefab *prefab, Value function) {
    if (!prefab) return true;
    auto *cache = retainNativePrefabPlan(function);
    try {
        prefab->setCache(cache, true);
    } catch (...) {
        Prefab::releaseCache(cache);
        throw;
    }
    Prefab::releaseCache(cache);
    return true;
}
void synchronizeNativePrefabCache(Prefab *prefab) {
    if (!prefab || !installed || isolate() != installed || !se::NativePtrToObjectMap::isValid()) return;
    v8::HandleScope scope(installed);
    // V8 may collect while its execution context is temporarily cleared.
    // Descriptor queries require that context; owner/function weak claims
    // can still be processed by collectRoots and collected without querying.
    const auto active = context();
    if (active.IsEmpty()) return;
    v8::Context::Scope entered(active);
    auto *current = prefab->getCache();
    if (current && !prefab->isCacheScriptOwned()) return;
    // Explicit native graph captures keep their existing C++ projection.
    if (current && plans.find(current) == plans.end()) return;
    auto *wrapper = se::NativePtrToObjectMap::findFirst(prefab);
    Value value = undefined();
    if (wrapper) {
        for (Value object = wrapper->_getJSObject(); object->IsObject() && !object->IsProxy(); object = object.As<v8::Object>()->GetPrototype()) {
            Value descriptor;
            if (!object.As<v8::Object>()->GetOwnPropertyDescriptor(context(), key("_createFunction")).ToLocal(&descriptor)) return;
            if (!descriptor->IsObject()) continue;
            if (!descriptor.As<v8::Object>()->Get(context(), key("value")).ToLocal(&value)) return;
            break;
        }
    }
    bindNativePrefabCache(prefab, value);
}
Node *instantiatePlan(Prefab::Cache *cache, NodeCloneContext &graph) {
    if (!installed || isolate() != installed || !se::ScriptEngine::getInstance()->isValid() || se::ScriptEngine::getInstance()->isInCleanup()) return nullptr;
    v8::HandleScope handles(installed);
    v8::Context::Scope entered(se::ScriptEngine::getInstance()->_getContext());
    Value result;
    if (!invokeNativePrefabPlan(cache, undefined(), result, &graph)) return nullptr;
    return operations.prepareNode(result);
}
Prefab::Cache *retainNativePrefabPlan(Value function) {
    if (!function->IsFunction() || function->IsProxy()) return nullptr;
    Value stored;
    if (!function.As<v8::Object>()->GetPrivate(context(), cacheKey()).ToLocal(&stored) || !stored->IsExternal()) return nullptr;
    auto *cache = static_cast<Prefab::Cache *>(stored.As<v8::External>()->Value());
    if (plans.find(cache) == plans.end()) return nullptr;
    Prefab::retainCache(cache);
    return cache;
}
bool invokeNativePrefabPlan(Prefab::Cache *cache, Value redirect, Value &result, NodeCloneContext *graph) {
    const auto found = plans.find(cache);
    if (found == plans.end() || found->second->function.IsEmpty()) return false;
    Value data;
    const auto function = found->second->function.Get(isolate());
    return function->GetPrivate(context(), programKey()).ToLocal(&data) && data->IsArray() &&
           executeProgram(data.As<v8::Array>(), redirect, cache, result, graph);
}
bool compileNativePrefabPlan(Value source, NativePrefabPlanServices services, Value &result) {
    operations = services;
    bool node;
    if (!operations.instance(source, "node", node)) return false;
    if (!source->IsObject()) {
        isolate()->ThrowException(v8::Exception::TypeError(key("Cannot compile non-object Prefab data")));
        return false;
    }
    Capture capture;
    // V8 reports recursive capture exhaustion as RangeError before the native
    // stack overflows. The callback never escapes this capture operation.
    if (!v8::Function::New(
             context(), [](const v8::FunctionCallbackInfo<v8::Value> &arguments) {
                 auto *capture = static_cast<Capture *>(arguments.Data().As<v8::External>()->Value());
                 v8::TryCatch catcher(isolate());
                 Value result;
                 if (capture->object(arguments[0], static_cast<Kind>(arguments[1].As<v8::Uint32>()->Value()), false, result)) arguments.GetReturnValue().Set(result);
                 if (catcher.HasCaught()) catcher.ReThrow();
             },
             v8::External::New(isolate(), &capture), 2, v8::ConstructorBehavior::kThrow)
             .ToLocal(&capture.recurse)) return false;
    capture.parent = node ? source : v8::False(isolate()).As<v8::Value>();
    Value root;
    if (!capture.object(source, CONSTRUCTOR, true, root)) return false;
    Prefab::CacheProgram program;
    if (!captureProgram(capture.nodes, program)) return false;
    v8::Local<v8::Function> function;
    initialize();
    auto *owner = new PlanOwner;
    owner->cache = Prefab::createCache(owner, destroyPlan, std::move(program), instantiatePlan);
    const auto data = list({capture.nodes, v8::External::New(isolate(), owner->cache)});
    if (data.IsEmpty() || !v8::Function::New(context(), execute, data, 1, v8::ConstructorBehavior::kAllow).ToLocal(&function) ||
        !function->SetPrivate(context(), cacheKey(), v8::External::New(isolate(), owner->cache)).FromMaybe(false) ||
        !function->SetPrivate(context(), programKey(), data).FromMaybe(false)) {
        Prefab::releaseCache(owner->cache);
        return false;
    }
    owner->function.Reset(isolate(), function);
    owner->function.SetWeak(owner, collected, v8::WeakCallbackType::kParameter);
    plans.emplace(owner->cache, owner);
    result = function;
    return true;
}
} // namespace cc::bindings
#endif
