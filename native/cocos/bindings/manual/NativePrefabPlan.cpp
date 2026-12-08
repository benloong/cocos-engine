/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativePrefabPlan.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <string>
    #include <unordered_map>
    #include "bindings/jswrapper/MappingUtils.h"
    #include "bindings/jswrapper/SeApi.h"
    #include "core/assets/PrefabCacheClaim.h"
    #include "core/data/Object.h"
    #include <array>
    #include <functional>
    #include "2d/components/Graphics.h"
    #include "2d/components/Label.h"
    #include "2d/components/RichText.h"
    #include "2d/components/Sprite.h"
    #include "2d/framework/Button.h"
    #include "2d/framework/Canvas.h"
    #include "2d/framework/Toggle.h"
    #include "2d/framework/ToggleContainer.h"
    #include "bindings/auto/jsb_2d_auto.h"
    #include "bindings/auto/jsb_assets_auto.h"
    #include "bindings/auto/jsb_render_auto.h"
    #include "bindings/auto/jsb_scene_auto.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativeComponentFlags.h"
    #include "bindings/manual/NativeComponentMount.h"
    #include "bindings/manual/NativeComponentQuery.h"
    #include "bindings/manual/NativeSpriteConstructor.h"
    #include "bindings/manual/NativePointerMethods.h"
    #include "bindings/manual/jsb_node_views.h"
    #include "bindings/manual/jsb_conversions.h"
    #include "bindings/manual/jsb_scene_manual.h"
    #include "core/assets/Material.h"
    #include "core/scene-graph/Node.h"
    #include "core/scene-graph/NodeCloneContext.h"
    #include "core/scene-graph/NodeScriptTransformState.h"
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
        if (!operations.instance(resolved, "ValueType", instance)) return false;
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
            if (!operations.instance(source, "ValueType", instance)) return false;
            if (instance)
                kind = VALUE_TYPE;
            else {
                if (!operations.instance(source, "Asset", instance)) return false;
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
                if (!operations.instance(source, "Node", node) || !operations.instance(source, "Component", component)) return false;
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
                if (!operations.instance(source, "Object", native)) return false;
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
                if (value->IsObject() && !operations.instance(value, "ValueType", valueType)) return false;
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
    v8::TryCatch catcher(isolate());
    bool complete;
    {
        Prefab::retainCache(cache);
        PrefabCacheClaim claim{cache};
        complete = executeBody(data, redirect, cache, result, graph);
    }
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
bool bindNativePrefabCache(Prefab *prefab, Value function) {
    if (!prefab) return true;
    PrefabCacheClaim claim{retainNativePrefabPlan(function)};
    prefab->setCache(claim.cache, true);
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
    return operations.retainNode(result);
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
    if (!operations.instance(source, "Node", node)) return false;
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

namespace cc::bindings::prefab_runtime {
using Value = v8::Local<v8::Value>;
using Object = v8::Local<v8::Object>;
using Arguments = std::vector<Value>;
se::Value valueType;
se::Value reflectGet, reflectSet, reflectConstruct, objectPrototype;
se::Value legacy;
se::Value uiVec2, callBuiltin, booleanBuiltin;
se::Value reflectPrototype;
se::Value ownDescriptor, descriptorPrototype;
se::Value typedArrayBuffer, typedArrayByteOffset, typedArrayByteLength;
bool cloneIntrinsicsInitialized{false};

auto* isolate() { return v8::Isolate::GetCurrent(); }
auto context() { return isolate()->GetCurrentContext(); }
auto key(const char* name) { return v8::String::NewFromUtf8(isolate(), name).ToLocalChecked(); }
Value undefined() { return v8::Undefined(isolate()); }
Value js(const se::Value& value) { return value.toObject()->_getJSObject(); }
void root(Value value, se::Value& stored) {
    // jsToSeValue already roots an object. Release the previous root first:
    // se::Value::setObject on the same wrapper would otherwise root it twice.
    stored.setUndefined();
    se::internal::jsToSeValue(isolate(), value, &stored);
}
bool fail(const char* message) {
    isolate()->ThrowException(v8::Exception::TypeError(key(message)));
    return false;
}
bool truth(Value value) { return value->BooleanValue(isolate()); }
bool own(Object object, const char* name, Value& result) {
    Value descriptor;
    return object->GetOwnPropertyDescriptor(context(), key(name)).ToLocal(&descriptor) && descriptor->IsObject() && descriptor.As<v8::Object>()->Get(context(), key("value")).ToLocal(&result);
}
bool get(Value receiver, Value name, Value& result) {
    Object object;
    if (!receiver->ToObject(context()).ToLocal(&object)) return false;
    v8::Local<v8::Name> property;
    if (!native_pointer_property_key(name, property)) return false;
    if (receiver->IsObject()) return object->Get(context(), property).ToLocal(&result);
    Value args[]{object, property, receiver};
    return js(reflectGet).As<v8::Function>()->Call(context(), undefined(), 3, args).ToLocal(&result);
}
bool get(Value receiver, const char* name, Value& result) { return get(receiver, key(name), result); }
bool set(Value receiver, Value name, Value value) {
    if (receiver->IsObject() && !receiver->IsProxy()) {
        v8::Local<v8::Name> property;
        if (!native_pointer_property_key(name, property)) return false;
        Value descriptor, writable;
        if (!receiver.As<v8::Object>()->GetOwnPropertyDescriptor(context(), property).ToLocal(&descriptor)) return false;
        if (descriptor->IsObject()) {
            if (own(descriptor.As<v8::Object>(), "writable", writable) && writable->IsTrue()) {
                const auto written = receiver.As<v8::Object>()->Set(context(), property, value);
                return written.IsJust() && (written.FromJust() || fail("Readonly Node runtime field"));
            }
        }
        if (receiver->IsTypedArray()) {
            const auto written = receiver.As<v8::Object>()->Set(context(), property, value);
            return written.IsJust() && (written.FromJust() || fail("Readonly Node runtime coordinate"));
        }
    }
    Object object;
    if (!receiver->ToObject(context()).ToLocal(&object)) return false;
    Value args[]{object, name, value, receiver}, written;
    return js(reflectSet).As<v8::Function>()->Call(context(), undefined(), 4, args).ToLocal(&written) && (written->IsTrue() || fail("Readonly Node runtime field"));
}
bool set(Value receiver, const char* name, Value value) { return set(receiver, key(name), value); }
bool call(Value method, Value receiver, const Arguments& arguments, Value& result) {
    if (!method->IsFunction()) return fail("Node runtime method is not callable");
    return method.As<v8::Function>()->Call(context(), receiver, static_cast<int>(arguments.size()), const_cast<Value*>(arguments.data())).ToLocal(&result);
}
bool dynamic(Value receiver, const char* name, Arguments arguments, Value& result) {
    Value method;
    return get(receiver, name, method) && call(method, receiver, arguments, result);
}
bool construct(Value constructor, Arguments arguments, Value newTarget, Value& result) {
    const auto values = v8::Array::New(isolate(), static_cast<int>(arguments.size()));
    for (uint32_t i = 0; i < arguments.size(); ++i) values->CreateDataProperty(context(), i, arguments[i]).Check();
    Value args[]{constructor, values, newTarget};
    return js(reflectConstruct).As<v8::Function>()->Call(context(), undefined(), 3, args).ToLocal(&result);
}
// Descriptors are produced by the captured intrinsic. Check for an own slot
// before reading it, since Object.prototype can supply a getter for a missing slot.
bool readDescriptorSlot(const se::Value &descriptor, const char *field, se::Value &result) {
    se::Value slot;
    return ownDescriptor.isObject() &&
           ownDescriptor.toObject()->call({descriptor, se::Value(field)}, nullptr, &slot) &&
           slot.isObject() && slot.toObject()->getProperty("value", &result);
}

bool passiveProperty(se::Value object, const se::Value &name, const char *field, se::Value &result) {
    if (!ownDescriptor.isObject() || !descriptorPrototype.isObject()) return false;
    while (object.isObject()) {
        if (object.toObject()->isProxy()) return false;
        se::Value descriptor;
        if (!ownDescriptor.toObject()->call({object, name}, nullptr, &descriptor)) return false;
        if (descriptor.isObject()) return readDescriptorSlot(descriptor, field, result);
        se::Value prototype;
        if (!descriptorPrototype.toObject()->call({object}, nullptr, &prototype)) return false;
        object = std::move(prototype);
    }
    return false;
}

bool matchesNodeScalarView(se::Object *view, se::Object *shared, se::Object::TypedArrayType type,
                           uint32_t offset, uint32_t minimumBytes) {
    if (!shared || !view->isTypedArray() || view->getTypedArrayType() != type ||
        !typedArrayBuffer.isObject() || !typedArrayByteOffset.isObject() || !typedArrayByteLength.isObject()) return false;
    se::Value buffer, byteOffset, byteLength;
    return typedArrayBuffer.toObject()->call({}, view, &buffer) &&
           buffer.isObject() && buffer.toObject()->strictEquals(shared) &&
           typedArrayByteOffset.toObject()->call({}, view, &byteOffset) &&
           byteOffset.isNumber() && byteOffset.toNumber() == offset &&
           typedArrayByteLength.toObject()->call({}, view, &byteLength) &&
           byteLength.isNumber() && byteLength.toNumber() >= minimumBytes;
}
bool allocate(Value constructor, Value& result) {
    Value prototype;
    if (!get(constructor, "prototype", prototype)) return false;
    const auto object = v8::Object::New(isolate());
    if (!object->SetPrototype(context(), prototype->IsObject() ? prototype : js(objectPrototype)).FromMaybe(false)) return false;
    result = object;
    return true;
}
bool captureComponentScriptValue(Value thrown, se::Value& supplied) {
    const auto args = v8::Array::New(isolate(), 1);
    if (!args->CreateDataProperty(context(), 0, thrown).FromMaybe(false)) return false;
    root(args, supplied);
    return true;
}
bool readUIVectorType() {
    if (uiVec2.isObject()) return true;
    if (!legacy.isObject()) return false;
    auto *runtime = legacy.toObject();
    se::Value vector;
    if (!runtime->getProperty("Vec2", &vector) || !vector.isObject() || !vector.toObject()->isFunction()) return false;
    uiVec2.setObject(vector.toObject(), true);
    return true;
}
bool componentValue(Value constructor, Value& result) {
    Value parent;
    if (constructor->IsProxy()) {
        if (!call(js(reflectPrototype), undefined(), {constructor}, parent)) return false;
    } else
        parent = constructor.As<v8::Object>()->GetPrototype();
    return parent->StrictEquals(js(valueType)) ? allocate(constructor, result) : construct(parent, {}, constructor, result);
}
bool colorValue(const Arguments &arguments, Value &result) {
    Value type;
    return legacy.isObject() && get(js(legacy), "Color", type) && construct(type, arguments, type, result);
}
bool commitPrefabAssembly(Value node) {
    Value internal, commit, ignored;
    return legacy.isObject() && get(js(legacy), "internal", internal) &&
           get(internal, "commitNativePrefabAssembly", commit) && call(commit, undefined(), {node}, ignored);
}
bool classOwn(Value ctor, const char* name, Value& result, bool optionalCall = false) {
    result = undefined();
    if (optionalCall && ctor->IsNullOrUndefined()) return true;
    Value method;
    if (!get(ctor, "hasOwnProperty", method)) return false;
    return optionalCall && method->IsNullOrUndefined() ? true : call(method, ctor, {key(name)}, result);
}
bool classAttrs(Value ctor, Value& result) {
    Value classes, attributes, getAttributes;
    return legacy.isObject() && get(js(legacy), "Class", classes) && get(classes, "Attr", attributes) &&
           get(attributes, "getClassAttrs", getAttributes) && call(getAttributes, attributes, {ctor}, result);
}

bool controlClassName(Value value, Value& result) {
    se::Value input, name;
    return captureComponentScriptValue(value, input) && cc::bindings::getComponentClassName(input, name, fail) &&
           js(name).As<v8::Array>()->Get(context(), 0).ToLocal(&result);
}
bool cloneConstruct(Value constructor, const Arguments& arguments, Value& result) {
    return construct(constructor, arguments, constructor, result);
}
bool cloneDefaultValue(Value definition, Value &result) {
    return call(definition, undefined(), {}, result);
}
bool cloneMathEquals(Value method, Value receiver, Value other, Value& result) {
    return call(method, receiver, {other}, result);
}
bool cloneInstance(Value value, const char *name, bool &instance) {
    Value type;
    if (!legacy.isObject() || !get(js(legacy), name, type)) return false;
    if (!type->IsObject()) return fail("Invalid clone instance type");
    return value->InstanceOf(context(), type.As<v8::Object>()).To(&instance);
}
bool cloneClass(Value constructor, bool& supported) {
    Value value;
    if (!classOwn(constructor, "__values__", value, true)) return false;
    supported = truth(value);
    return true;
}
bool cloneArrayTest(Value value, bool view, bool& matches) {
    Value type, result;
    if (!get(context()->Global(), view ? "ArrayBuffer" : "Array", type) || !dynamic(type, view ? "isView" : "isArray", {value}, result)) return false;
    matches = truth(result);
    return true;
}
struct NativeCloneBinding {
    Value source;
    Value session;
};
bool cloneForIn(Value source, const std::function<bool(Value)>& body) {
    Object object;
    if (!source->ToObject(context()).ToLocal(&object)) return false;
    Arguments keys, visited;
    auto current = object;
    while (!current.IsEmpty()) {
        v8::Local<v8::Array> names;
        if (!current->GetOwnPropertyNames(context(), static_cast<v8::PropertyFilter>(v8::ALL_PROPERTIES | v8::SKIP_SYMBOLS), v8::KeyConversionMode::kConvertToString).ToLocal(&names)) return false;
        for (uint32_t i = 0; i < names->Length(); ++i) {
            Value name, property, enumerable;
            if (!names->Get(context(), i).ToLocal(&name)) return false;
            bool duplicate = false;
            for (auto previous : visited)
                if (previous->StrictEquals(name)) duplicate = true;
            if (duplicate) continue;
            visited.push_back(name);
            if (current->IsProxy())
                keys.push_back(name);
            else {
                if (!current->GetOwnPropertyDescriptor(context(), name.As<v8::Name>()).ToLocal(&property)) return false;
                if (property->IsObject()) {
                    if (!get(property, "enumerable", enumerable)) return false;
                    if (truth(enumerable)) keys.push_back(name);
                }
            }
        }
        Value parent;
        if (!call(js(reflectPrototype), undefined(), {current}, parent)) return false;
        current = parent->IsObject() ? parent.As<v8::Object>() : Object();
    }
    for (auto name : keys) {
        current = object;
        while (!current.IsEmpty()) {
            Value property, enumerable, parent;
            if (!current->GetOwnPropertyDescriptor(context(), name.As<v8::Name>()).ToLocal(&property)) return false;
            if (property->IsObject()) {
                if (!get(property, "enumerable", enumerable)) return false;
                if ((!object->IsProxy() || truth(enumerable)) && !body(name)) return false;
                break;
            }
            if (!call(js(reflectPrototype), undefined(), {current}, parent)) return false;
            current = parent->IsObject() ? parent.As<v8::Object>() : Object();
        }
    }
    return true;
}
bool nativeCloneValue(cc::CCObject* object, Value& result) {
    if (auto* wrapper = se::NativePtrToObjectMap::findFirst(object)) {
        result = wrapper->_getJSObject();
        return true;
    }
    se::Value value;
    // Unexported C++ Node subclasses keep their native type and share the
    // public Node projection, just like other native-created Node wrappers.
    auto* node = cc::CCObject::cast<cc::Node>(object);
    const bool ok = node ? native_ptr_to_seval(node, &value) : native_ptr_to_seval(object, &value);
    if (!ok || !value.isObject()) return false;
    result = js(value);
    return true;
}
Value nativeCloneSource(const cc::CCObject* object) {
    auto* wrapper = se::NativePtrToObjectMap::findFirst(const_cast<cc::CCObject*>(object));
    return wrapper ? Value(wrapper->_getJSObject()) : undefined();
}
bool prepareNativeClone(void *data, cc::NodeCloneContext &cloneContext) {
    auto &binding = *static_cast<NativeCloneBinding *>(data);
    auto pairs = v8::Array::New(isolate());
    const bool prepared = cloneContext.visitObjects(&pairs, [](void *state, const cc::CCObject *source, cc::CCObject *target) {
        Value wrapper;
        if (!nativeCloneValue(target, wrapper)) return false;
        if (cc::CCObject::cast<const cc::Node>(source)) {
            Value ignored;
            if (!dynamic(wrapper, "_shellState", {v8::Integer::New(isolate(), 0), undefined()}, ignored) ||
                !dynamic(wrapper, "_shellState", {v8::Integer::New(isolate(), 1), undefined()}, ignored)) return false;
        }
        const auto original = nativeCloneSource(source);
        if (!original->IsObject()) return true;
        const auto entry = v8::Array::New(isolate(), 2);
        if (!entry->CreateDataProperty(context(), 0, original).FromMaybe(false) ||
            !entry->CreateDataProperty(context(), 1, wrapper).FromMaybe(false)) return false;
        const auto objects = *static_cast<const v8::Local<v8::Array> *>(state);
        return objects->CreateDataProperty(context(), objects->Length(), entry).FromMaybe(false);
    });
    if (!prepared) return false;
    const auto fields = v8::Array::New(isolate());
    const auto append = [&](const char *name) {
        return fields->CreateDataProperty(context(), fields->Length(), key(name)).FromMaybe(false);
    };
    for (const auto *name : cc::bindings::NODE_RUNTIME_FIELDS)
        if (!append(name)) return false;
    for (const auto *name : {"_id", "_scene", "_parentRef", "_originalSceneId", "_registeredNodeEventTypeMask"})
        if (!append(name)) return false;
    Value internal;
    return get(js(legacy), "internal", internal) &&
           dynamic(internal, "createNativeNodeClone", {binding.source, pairs, fields}, binding.session);
}
cc::Node* createNativeCloneNode(void*, const cc::Node* source, cc::NodeCloneContext&, bool& handled) {
    handled = false;
    const auto from = nativeCloneSource(source);
    if (!from->IsObject()) return nullptr;
    Value constructor, base, value;
    if (!get(from, "constructor", constructor) || !get(js(legacy), "Node", base)) {
        handled = true;
        return nullptr;
    }
    if (constructor->StrictEquals(base)) return nullptr;
    handled = true;
    if (!construct(constructor, {}, constructor, value)) return nullptr;
    auto* wrapper = se::internal::getPrivate(isolate(), value);
    if (!wrapper || wrapper->_getClass() != __jsb_cc_Node_class || !wrapper->getPrivateData()) {
        fail("User Node constructor did not return a native Node");
        return nullptr;
    }
    auto* target = static_cast<cc::Node*>(wrapper->getPrivateData());
    if (target == source || !cc::isObjectValid(target, true)) {
        fail("User Node constructor returned an invalid clone identity");
        return nullptr;
    }
    target->addRef();
    return target;
}
bool nativeCloneMetadata(Value source, Value target, const char *name, NativeCloneBinding &binding) {
    Value ignored;
    return dynamic(binding.session, "copyField", {source, target, key(name)}, ignored);
}
bool nativeCloneAsset(cc::CCObject* asset, Value& result) {
    if (!asset) {
        result = v8::Null(isolate());
        return true;
    }
    return nativeCloneValue(asset, result);
}
bool nativeCloneColor(const cc::Color& color, Value& result) {
    return colorValue({v8::Integer::New(isolate(), color.r), v8::Integer::New(isolate(), color.g), v8::Integer::New(isolate(), color.b), v8::Integer::New(isolate(), color.a)}, result);
}
bool nativeCloneColor(const std::array<float, 4>& color, Value& result) {
    Arguments channels;
    for (const auto channel : color) channels.push_back(v8::Number::New(isolate(), channel * 255.0));
    return colorValue(std::move(channels), result);
}
bool copyNativeCloneViews(cc::Component* target, Value receiver) {
    Value value;
    if (auto* renderer = cc::Component::cast<cc::UIRenderer>(target)) {
        if (!nativeCloneAsset(renderer->getMaterial(), value) || !set(receiver, "_customMaterial", value)) return false;
    }
    if (auto* label = cc::Component::cast<cc::Label>(target)) {
        if (!nativeCloneAsset(label->getFontAsset(), value) || !set(receiver, "_font", value) || !set(receiver, "_isSystemFontUsed", v8::Boolean::New(isolate(), !label->getFontAsset()))) return false;
        if (!nativeCloneColor(label->getOutlineColor(), value) || !set(receiver, "_outlineColor", value) || !nativeCloneColor(label->getShadowColor(), value) || !set(receiver, "_shadowColor", value)) return false;
        if (!readUIVectorType() || !componentValue(js(uiVec2), value) || !set(value, "x", v8::Number::New(isolate(), label->getShadowOffsetX())) || !set(value, "y", v8::Number::New(isolate(), label->getShadowOffsetY())) || !set(receiver, "_shadowOffset", value)) return false;
    } else if (auto* graphics = cc::Component::cast<cc::Graphics>(target)) {
        const auto& geometry = graphics->getGeometry();
        if (!nativeCloneColor(geometry.strokeColor, value) || !set(receiver, "_strokeColor", value) || !nativeCloneColor(geometry.fillColor, value) || !set(receiver, "_fillColor", value)) return false;
    } else if (auto* rich = cc::Component::cast<cc::RichText>(target)) {
        if (!nativeCloneAsset(rich->getFontAsset(), value) || !set(receiver, "_font", value) || !set(receiver, "_isSystemFontUsed", v8::Boolean::New(isolate(), !rich->getFontAsset())) || !nativeCloneAsset(rich->getImageAtlas(), value) || !set(receiver, "_imageAtlas", value) || !nativeCloneColor(rich->getFontColor(), value) || !set(receiver, "_fontColor", value)) return false;
    }
    return true;
}
bool copyNativeCloneNode(void* data, const cc::Node* source, cc::Node* target, cc::NodeCloneContext&) {
    auto& binding = *static_cast<NativeCloneBinding*>(data);
    Value from, to;
    if (!nativeCloneValue(const_cast<cc::Node*>(source), from) || !nativeCloneValue(target, to)) return false;
    if (!nativeCloneMetadata(from, to, "_prefab", binding)) return false;
    Value ignored;
    return dynamic(binding.session, "copyNode", {from, to}, ignored);
}
bool copyNativeCloneComponent(void* data, const cc::Component* source, cc::Component* target, cc::NodeCloneContext&) {
    auto& binding = *static_cast<NativeCloneBinding*>(data);
    Value to;
    if (!nativeCloneValue(target, to)) return false;
    auto* wrapper = se::internal::getPrivate(isolate(), to);
    if (auto* sprite = cc::Component::cast<cc::Sprite>(target)) {
        auto* original = se::NativePtrToObjectMap::findFirst(const_cast<cc::Component*>(source));
        if (!cc::bindings::synchronizeClonedSprite(*sprite, original, wrapper)) return false;
    }
    if (!copyNativeCloneViews(target, to)) return false;
    const auto from = nativeCloneSource(source);
    if (!from->IsObject()) return true;
    if (!nativeCloneMetadata(from, to, "__prefab", binding)) return false;
    if (cc::Component::cast<cc::Button>(target) && !nativeCloneMetadata(from, to, "clickEvents", binding)) return false;
    if ((cc::Component::cast<cc::Toggle>(target) || cc::Component::cast<cc::ToggleContainer>(target)) && !nativeCloneMetadata(from, to, "checkEvents", binding)) return false;
    return true;
}
bool cloneNativeNode(const se::Value &source, cc::Node *node, bool isSynced, Value &result) {
    if (source.toObject()->_getClass() != __jsb_cc_Node_class) return fail("Invalid native Node clone source");
    NativeCloneBinding binding{js(source), {}};
    v8::TryCatch catcher(isolate());
    Value thrown;
    bool ok = false;
    {
        cc::NodeCloneContext graph({&binding, nullptr, nullptr, prepareNativeClone, copyNativeCloneNode, copyNativeCloneComponent, createNativeCloneNode});
        if (auto *target = graph.clone(node, isSynced)) {
            ok = nativeCloneValue(target, result);
            target->release();
        }
        // Keep the original user exception across retirement of a partial graph.
        if (catcher.HasCaught()) {
            thrown = catcher.Exception();
            catcher.Reset();
        }
    }
    if (!thrown.IsEmpty()) {
        catcher.Reset();
        isolate()->ThrowException(thrown);
        catcher.ReThrow();
        return false;
    }
    if (catcher.HasCaught()) {
        catcher.ReThrow();
        return false;
    }
    if (!ok) {
        fail("Native Node clone failed: unsupported type or invalid graph");
        if (catcher.HasCaught()) catcher.ReThrow();
    }
    return ok;
}
bool syncNativeNodeValues(Value receiver) {
    Value method, ignored;
    Value vector;
    for (const auto& entry : {std::pair<const char*, const char*>{"_lpos", "setPositionForJS"}, {"_lscale", "setScaleForJS"}, {"_lrot", "setRotationForJS"}, {"_euler", "setRotationFromEulerForJS"}}) {
        if (!get(receiver, entry.first, vector) || !get(receiver, entry.second, method)) return false;
        Arguments values;
        for (const auto* field : {"x", "y", "z"}) {
            Value coordinate;
            if (!get(vector, field, coordinate)) return false;
            values.push_back(coordinate);
        }
        if (std::string(entry.first) == "_lrot") {
            Value coordinate;
            if (!get(vector, "w", coordinate)) return false;
            values.push_back(coordinate);
        }
        if (!call(method, receiver, values, ignored)) return false;
    }
    return true;
}
bool withNativeCloneState(Value runtime, const std::function<bool()>& body) {
    Value game, previous, thrown;
    if (!get(runtime, "game", game) || !get(game, "_isCloning", previous) || !set(game, "_isCloning", v8::True(isolate()))) return false;
    v8::TryCatch catcher(isolate());
    bool ok;
    bool restored;
    {
        struct RestoreCloning {
            Value game;
            Value previous;
            bool& restored;
            ~RestoreCloning() { restored = set(game, "_isCloning", previous); }
        } restore{game, previous, restored};
        ok = body();
        if (catcher.HasCaught()) {
            thrown = catcher.Exception();
            catcher.Reset();
        }
    }
    if (!thrown.IsEmpty()) {
        catcher.Reset();
        isolate()->ThrowException(thrown);
        catcher.ReThrow();
        return false;
    }
    if (catcher.HasCaught()) {
        catcher.ReThrow();
        return false;
    }
    return ok && restored;
}
cc::Node* prefabNode(Value value) {
    auto* wrapper = value->IsObject() && !value->IsProxy() ? se::internal::getPrivate(isolate(), value) : nullptr;
    return wrapper && (wrapper->_getClass() == __jsb_cc_Node_class || wrapper->_getClass() == __jsb_cc_Scene_class) ? static_cast<cc::Node*>(wrapper->getPrivateData()) : nullptr;
}
cc::CCObject* prefabNativeObject(Value value) {
    if (!value->IsObject() || value->IsProxy()) return nullptr;
    auto* wrapper = se::internal::getPrivate(isolate(), value);
    if (!wrapper) return nullptr;
    if (wrapper->_getClass() == __jsb_cc_Node_class || wrapper->_getClass() == __jsb_cc_Scene_class) return static_cast<cc::Node*>(wrapper->getPrivateData());
    return cc::bindings::boundComponent(se::Value(wrapper));
}
cc::Node* retainNativePrefabNode(Value value) {
    auto* node = prefabNode(value);
    if (!node) return nullptr;
    node->addRef();
    return node;
}
bool prefabNativeField(Value receiver, Value name, cc::Prefab::CacheNativeField field, cc::CCObject* instance) {
    using Native = cc::Prefab::CacheNativeField;
    if (!name->IsString()) return false;
    se::Value owner, property;
    root(receiver, owner);
    root(name, property);
    if (field >= Native::NODE_POSITION_X && field <= Native::NODE_SCALE_Z) {
        auto* node = cc::CCObject::cast<cc::Node>(instance);
        if (!node || !node->peekScriptTransformState()) return false;
        const auto coordinate = static_cast<uint32_t>(field) - static_cast<uint32_t>(Native::NODE_POSITION_X);
        const uint32_t offset = coordinate < 3 ? 0 : coordinate < 7 ? 3
                                                                    : 7;
        const char* axes[]{"x", "y", "z", "w"};
        se::Value setter;
        if (!passiveProperty(owner, se::Value(axes[coordinate - offset]), "set", setter)) return false;
        return cc::bindings::isNodePrefabCoordinateSetter(setter, offset, coordinate - offset,
                                                        node->peekScriptTransformState()->values);
    }
    if (field == Native::COMPONENT_ENABLED || field == Native::COMPONENT_FLAGS) {
        auto* component = cc::CCObject::cast<cc::Component>(instance);
        if (!component || prefabNativeObject(receiver) != component) return false;
        se::Value setter;
        if (!passiveProperty(owner, property, "set", setter) || !setter.isObject() || !setter.toObject()->isFunction()) return false;
        if (field == Native::COMPONENT_FLAGS) return cc::bindings::isComponentPrefabSetter(setter, field);
        se::Value prototype;
        if (!cc::bindings::getLocalEnabledSetterPrototype(setter, prototype) || !prototype.isObject()) return false;
        se::Value method, invoker, boolean;
        return passiveProperty(prototype, se::Value("setEnabled"), "value", method) &&
               method.isObject() && method.toObject()->isFunction() && cc::bindings::isComponentPrefabSetter(method, field) &&
               passiveProperty(method, se::Value("call"), "value", invoker) &&
               invoker.isObject() && invoker.toObject()->strictEquals(callBuiltin.toObject()) &&
               passiveProperty(se::Value(se::ScriptEngine::getInstance()->getGlobalObject()), se::Value("Boolean"), "value", boolean) &&
               boolean.isObject() && boolean.toObject()->strictEquals(booleanBuiltin.toObject());
    }
    auto* node = cc::CCObject::cast<cc::Node>(instance);
    if (!node || prefabNativeObject(receiver) != node) return false;
    const char* bufferName = nullptr;
    const char* fieldName = nullptr;
    int offset = 0, index = 0;
    switch (field) {
        case Native::NODE_ACTIVE:
            fieldName = "_active";
            bufferName = "_sharedUint8Arr";
            offset = 16;
            break;
        case Native::NODE_STATIC:
            fieldName = "_static";
            bufferName = "_sharedUint8Arr";
            offset = 16;
            break;
        case Native::NODE_LAYER:
            fieldName = "_layer";
            bufferName = "_sharedUint32Arr";
            index = 1;
            break;
        case Native::NODE_SKEW_TYPE:
            fieldName = "_skewType";
            bufferName = "_sharedUint8Arr";
            offset = 16;
            index = 1;
            break;
        case Native::NODE_SKEW_X:
            fieldName = "_skewX";
            bufferName = "_sharedFloat32Arr";
            offset = 20;
            break;
        case Native::NODE_SKEW_Y:
            fieldName = "_skewY";
            bufferName = "_sharedFloat32Arr";
            offset = 20;
            index = 1;
            break;
        default: return false;
    }
    se::Value binding, internal, matches, result, selected;
    if (!passiveProperty(owner, property, "set", binding) || !legacy.isObject() ||
        !binding.isObject() || !binding.toObject()->isFunction() ||
        !legacy.toObject()->getProperty("internal", &internal) || !internal.isObject() ||
        !internal.toObject()->getProperty("matchesPrefabNodeScalarSetter", &matches) || !matches.isObject() ||
        !matches.toObject()->call({se::Value(fieldName), binding}, internal.toObject(), &result) ||
        !result.isBoolean() || !result.toBoolean()) return false;
    // Only bypass the registered accessor when its view still covers this node's storage.
    if (!passiveProperty(owner, se::Value(bufferName), "value", selected) || !selected.isObject()) return false;
    using ArrayType = se::Object::TypedArrayType;
    const auto type = field == Native::NODE_LAYER ? ArrayType::UINT32
                     : field == Native::NODE_SKEW_X || field == Native::NODE_SKEW_Y ? ArrayType::FLOAT32
                                                                                 : ArrayType::UINT8;
    const auto width = type == ArrayType::UINT8 ? 1U : 4U;
    return matchesNodeScalarView(selected.toObject(), node->_getSharedArrayBufferObject(), type, offset, (index + 1) * width);
}
cc::Node* runScopedCloneOperation(cc::Prefab* prefab, cc::NodeCloneContext& graph, cc::Prefab::InstantiateOperation operation) {
    v8::HandleScope handles(isolate());
    v8::Context::Scope entered(se::ScriptEngine::getInstance()->_getContext());
    if (!legacy.isObject()) return nullptr;
    const auto runtime = js(legacy);
    cc::Node* result = nullptr;
    v8::TryCatch catcher(isolate());
    const bool ok = withNativeCloneState(runtime, [&] { result = operation(prefab, graph); return result != nullptr; });
    if (catcher.HasCaught()) {
        const auto thrown = catcher.Exception();
        catcher.Reset();
        graph.rollback();
        catcher.Reset();
        if (result) result->release();
        isolate()->ThrowException(thrown);
        catcher.ReThrow();
        return nullptr;
    }
    if (!ok) {
        graph.rollback();
        if (result) result->release();
        return nullptr;
    }
    return result;
}
cc::Node* cloneNativeGraph(cc::Node* source, cc::NodeCloneContext& graph) {
    const auto wrapper = nativeCloneSource(source);
    if (!commitPrefabAssembly(wrapper)) return nullptr;
    NativeCloneBinding binding{wrapper, {}};
    v8::TryCatch catcher(isolate());
    auto* result = graph.cloneWithAdapter(source, {&binding, nullptr, nullptr, prepareNativeClone, copyNativeCloneNode, copyNativeCloneComponent, createNativeCloneNode});
    if (catcher.HasCaught()) {
        const auto thrown = catcher.Exception();
        catcher.Reset();
        graph.rollback();
        catcher.Reset();
        if (result) result->release();
        isolate()->ThrowException(thrown);
        catcher.ReThrow();
        return nullptr;
    }
    if (!result) graph.rollback();
    return result;
}
bool synchronizeCloneFields(cc::Node* node) {
    v8::HandleScope handles(isolate());
    v8::Context::Scope entered(se::ScriptEngine::getInstance()->_getContext());
    return syncNativeNodeValues(nativeCloneSource(node));
}
// These are used only to decide if the C++ cache can bypass a script setter.
// Capture them before any package code can replace global helpers.
void capturePrefabProjectionIntrinsics(se::Object *global) {
    se::Value object, byteArray, prototypeValue, typedPrototype;
    if (!global->getProperty("Object", &object) || !object.isObject() ||
        !object.toObject()->getProperty("getOwnPropertyDescriptor", &ownDescriptor) || !ownDescriptor.isObject() ||
        !object.toObject()->getProperty("getPrototypeOf", &descriptorPrototype) || !descriptorPrototype.isObject() ||
        !global->getProperty("Uint8Array", &byteArray) || !byteArray.isObject() ||
        !byteArray.toObject()->getProperty("prototype", &prototypeValue) ||
        !descriptorPrototype.toObject()->call({prototypeValue}, nullptr, &typedPrototype) || !typedPrototype.isObject()) return;

    for (const auto &[name, getter] : {std::pair<const char *, se::Value *>{"buffer", &typedArrayBuffer},
                                      {"byteOffset", &typedArrayByteOffset}, {"byteLength", &typedArrayByteLength}}) {
        se::Value descriptor;
        if (ownDescriptor.toObject()->call({typedPrototype, se::Value(name)}, nullptr, &descriptor) && descriptor.isObject()) {
            readDescriptorSlot(descriptor, "get", *getter);
        }
    }
}

void initializePrefabIntrinsics() {
    if (cloneIntrinsicsInitialized) return;
    cloneIntrinsicsInitialized = true;
    Value object, method, prototype;
    context()->Global()->Get(context(), key("Reflect")).ToLocal(&object);
    for (const auto& entry : {std::pair<const char*, se::Value*>{"get", &reflectGet}, {"set", &reflectSet}, {"construct", &reflectConstruct}}) {
        get(object, entry.first, method);
        root(method, *entry.second);
    }
    get(object, "getPrototypeOf", method);
    root(method, reflectPrototype);
    get(context()->Global(), "Function", object);
    get(object, "prototype", prototype);
    get(prototype, "call", method);
    root(method, callBuiltin);
    get(context()->Global(), "Boolean", method);
    root(method, booleanBuiltin);
    get(context()->Global(), "Object", object);
    get(object, "prototype", prototype);
    root(prototype, objectPrototype);
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        for (auto* value : {&valueType, &reflectGet, &reflectSet, &reflectConstruct, &objectPrototype, &legacy, &uiVec2, &callBuiltin, &booleanBuiltin, &reflectPrototype}) value->setUndefined();
        cloneIntrinsicsInitialized = false;
    });
}
bool initializePrefabTypes() {
    if (legacy.isObject()) return true;
    initializePrefabIntrinsics();
    auto *global = se::ScriptEngine::getInstance()->getGlobalObject();
    se::Value object;
    if (!global->getProperty("cc", &object) || !object.isObject()) return false;
    auto *scope = object.toObject();
    if (!scope->getProperty("ValueType", &valueType) || !valueType.isObject()) return false;
    legacy = object;
    return true;
}

} // namespace

bool cc::bindings::instantiateNode(Node *node, const se::Value &source, bool isSynced, se::Value &result) {
    if (!node || !source.isObject() || !prefab_runtime::initializePrefabTypes()) return false;
    prefab_runtime::Value clone;
    if (!prefab_runtime::cloneNativeNode(source, node, isSynced, clone)) return false;
    prefab_runtime::root(clone, result);
    return true;
}

namespace cc::bindings::prefab_runtime {
bool captureNativePrefab(Value source, Value &function) {
    const cc::bindings::NativePrefabPlanServices services{
        cloneClass, classAttrs, cloneInstance, cloneArrayTest, controlClassName,
        cloneConstruct, cloneForIn, cloneDefaultValue, cloneMathEquals,
        prefabNativeObject, prefabNativeField, retainNativePrefabNode,
    };
    return cc::bindings::compileNativePrefabPlan(source, services, function);
}
bool prefabRuntimeAvailable() {
    auto *engine = se::ScriptEngine::getInstance();
    return engine->isValid() && !engine->isInCleanup() && !engine->isGarbageCollecting() && isolate() &&
           se::NativePtrToObjectMap::isValid() && initializePrefabTypes();
}
bool prefabRuntimeReady(cc::Node *node) {
    return node && prefabRuntimeAvailable() && se::NativePtrToObjectMap::findFirst(node);
}

void refreshPrefabTemplate(cc::Prefab *prefab) {
    auto *engine = se::ScriptEngine::getInstance();
    if (!engine->isValid() || engine->isInCleanup() || engine->isGarbageCollecting() ||
        !se::NativePtrToObjectMap::isValid()) return;
    se::AutoHandleScope scope;
    if (auto *wrapper = se::NativePtrToObjectMap::findFirst(prefab)) {
        wrapper->deleteProperty("_templateData");
        if (auto *node = prefab->getData()) {
            if (auto *data = se::NativePtrToObjectMap::findFirst(node)) {
                wrapper->defineOwnProperty("_templateData", se::Value(data), true, false, true);
            }
        }
    }
}

bool compileNativePrefab(cc::Prefab *prefab, bool &handled) {
    handled = false;
    if (!prefabRuntimeAvailable()) return false;
    auto *wrapper = se::NativePtrToObjectMap::findFirst(prefab);
    handled = wrapper || (prefab->getData() && se::NativePtrToObjectMap::findFirst(prefab->getData()));
    if (!handled) return false;
    v8::HandleScope handles(isolate());
    v8::Context::Scope entered(se::ScriptEngine::getInstance()->_getContext());
    Value function;
    if (wrapper) {
        se::Value source;
        if (!wrapper->getProperty("data", &source) || !source.isObject() ||
            !commitPrefabAssembly(js(source)) || !captureNativePrefab(js(source), function)) return false;
        se::Value creation;
        root(function, creation);
        if (!wrapper->setProperty("_createFunction", creation)) return false;
        // This compilation replaces an explicit native projection too.
        if (!cc::bindings::bindNativePrefabCache(prefab, function)) return false;
        cc::bindings::synchronizeNativePrefabCache(prefab);
        return prefab->getCache() != nullptr;
    }
    const auto source = nativeCloneSource(prefab->getData());
    if (!commitPrefabAssembly(source) || !captureNativePrefab(source, function)) return false;
    // A C++-only Asset has no script property retaining its function. Its
    // cache claim is an external native root until the Asset retires it.
    {
        cc::PrefabCacheClaim claim{cc::bindings::retainNativePrefabPlan(function)};
        prefab->setCache(claim.cache);
    }
    return prefab->getCache() != nullptr;
}
const cc::Prefab::ScriptRuntime nativePrefabRuntime{
    [](cc::Prefab *prefab, cc::NodeCloneContext &graph, cc::Prefab::InstantiateOperation operation) {
        if (!prefabRuntimeReady(prefab->getData())) {
            return operation(prefab, graph);
        }
        se::AutoHandleScope scope;
        se::Value count;
        if (auto *wrapper = se::NativePtrToObjectMap::findFirst(prefab);
            wrapper && wrapper->getProperty("_instantiatedTimes", &count) && count.isNumber()) {
            prefab->setInstantiationCount(count.toNumber());
        }
        auto *result = runScopedCloneOperation(prefab, graph, operation);
        if (result && se::NativePtrToObjectMap::isValid()) {
            if (auto *wrapper = se::NativePtrToObjectMap::findFirst(prefab)) {
                wrapper->setProperty("_instantiatedTimes", se::Value(prefab->getInstantiationCount() + 1));
            }
        }
        return result;
    },
    compileNativePrefab,
    [](cc::Node *source, cc::NodeCloneContext &graph, bool &handled) {
        handled = prefabRuntimeReady(source);
        return handled ? cloneNativeGraph(source, graph) : nullptr;
    },
    [](cc::Node *node) { return !prefabRuntimeReady(node) || synchronizeCloneFields(node); },
    [](cc::Node *node) {
        if (!prefabRuntimeReady(node)) return true;
        v8::HandleScope handles(isolate());
        v8::Context::Scope entered(se::ScriptEngine::getInstance()->_getContext());
        return commitPrefabAssembly(nativeCloneSource(node));
    },
};
} // namespace

void cc::bindings::registerNativePrefabRuntime() {
    using namespace prefab_runtime;
    auto *engine = se::ScriptEngine::getInstance();
    capturePrefabProjectionIntrinsics(engine->getGlobalObject());
    cc::Prefab::setDataChangedCallback(refreshPrefabTemplate);
    cc::Prefab::setScriptRuntime(&nativePrefabRuntime);
    engine->addBeforeCleanupHook([] {
        for (auto *value : {&ownDescriptor, &descriptorPrototype, &typedArrayBuffer, &typedArrayByteOffset, &typedArrayByteLength}) {
            value->setUndefined();
        }
        cc::Prefab::setDataChangedCallback(nullptr);
        cc::Prefab::setScriptRuntime(nullptr);
    });
}
#endif
