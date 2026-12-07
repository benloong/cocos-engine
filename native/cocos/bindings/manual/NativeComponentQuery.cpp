/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeComponentQuery.h"
#include "bindings/manual/ScriptValueSlots.h"
#include "core/data/Object.h"

#include <string_view>

#if defined(CC_NATIVE_COMPONENT_API)
    #include "2d/components/Sprite.h"
    #include "bindings/auto/jsb_scene_auto.h"
#endif

namespace cc {
namespace bindings {
namespace {

se::Value queryProperties;

// The packet is private to the bound Node method. No function or script
// object is cached across VM lifetimes.
struct Query : ScriptValueSlots {
    using ScriptValueSlots::ScriptValueSlots;

    bool prepareMatcher(const se::Value &type) {
        se::Value prototype;
        return function("ordinary", ordinary) && packet->getProperty("matcherArgs", &prototype) &&
               call("create", {prototype}, &matcherArgs) && matcherArgs.isObject() &&
               matcherArgs.toObject()->defineOwnProperty("0", type);
    }

    bool hasIndex(const se::Value &view, double index, bool &inside) const {
        if (view.isObject() && !view.toObject()->isProxy() && view.toObject()->isArray()) {
            uint32_t length = 0;
            if (!view.toObject()->getArrayLength(&length)) return false;
            inside = index < length;
            return true;
        }
        se::Value value;
        if (!call("inside", {view, se::Value(index)}, &value) || !value.isBoolean()) return false;
        inside = value.toBoolean();
        return true;
    }

    bool match(const se::Value &slot, const se::Value &type, bool exact, bool &matches) const {
        se::Value value;
        if (exact) {
            if (!slot.toObject()->getArrayElement(0, &value)) return false;
            if (value.isObject()) {
                se::Value constructor;
                if (!call("get", {value, se::Value("constructor")}, &constructor)) return false;
                matches = type.isObject() && constructor.isObject() && constructor.toObject()->strictEquals(type.toObject());
                return true;
            }
            if (!call("exactPrimitive", {slot, type}, &value)) return false;
        } else {
            se::Value methods;
            if (!evaluate(apply, {se::Value::Undefined, get, se::Value::Undefined, matcherArgs}, "capture", methods) || !methods.isObject() ||
                !methods.toObject()->getArrayElement(0, &value)) return false;
            if (value.isObject() && value.toObject()->isFunction()) {
                const se::ValueArray args{value, type, slot};
                if (value.toObject()->strictEquals(ordinary.toObject())) {
                    if (!apply.toObject()->call(args, nullptr, &value)) return false;
                } else if (!evaluate(apply, {se::Value::Undefined, args[0], type, slot}, "truth", value)) {
                    return false;
                }
            } else if (!call("otherMatcher", {methods, type, slot}, &value)) {
                return false;
            }
        }
        if (!value.isBoolean()) return false;
        matches = value.toBoolean();
        return true;
    }

    se::Value ordinary;
    se::Value matcherArgs;
};

#if defined(CC_NATIVE_COMPONENT_API)
struct ComponentViews {
    se::Value snapshots;
    se::Value add;
    se::Value has;
};
ComponentViews componentViews;

// A script can edit the visible snapshot without changing Node ownership.
// Validate its data slots up to the native match. Accessors and holes resume
// the ordinary lookup at their own index, retaining all earlier observations.
bool findOwnedSprite(const Query &query, const se::Value &receiver, const se::Value &view,
                     const se::Value &type, double &index, se::Value &result, bool &handled) {
    handled = false;
    if (!componentViews.snapshots.isObject() || !receiver.isObject() || !type.isObject() || !view.isObject()) return true;
    auto *cls = receiver.toObject()->_getClass();
    if (!cls || (cls != __jsb_cc_Node_class && cls != __jsb_cc_Scene_class)) return true;
    se::Value sprite;
    if (!query.packet->getProperty("sprite", &sprite) || !sprite.isObject() || !type.toObject()->strictEquals(sprite.toObject())) return true;
    se::Value known;
    if (!componentViews.has.toObject()->call({view}, componentViews.snapshots.toObject(), &known)) return false;
    if (!known.toBoolean()) return true;
    IntrusivePtr<Node> node(static_cast<Node *>(receiver.toObject()->getPrivateData()));
    if (!node) return true;
    se::Value describe, hasOwn;
    if (!query.function("describe", describe) || !query.function("hasOwn", hasOwn)) return false;
    const auto version = node->getComponentVersion();
    IntrusivePtr<Sprite> match(node->getComponent<Sprite>());
    while (node->getComponentVersion() == version) {
        uint32_t length = 0;
        if (!view.toObject()->getArrayLength(&length)) return false;
        if (length != node->getComponents().size()) return true;
        if (index >= length) {
            handled = true;
            return true;
        }
        se::Value descriptor, data, item;
        if (!describe.toObject()->call({view, se::Value(index)}, nullptr, &descriptor)) return false;
        if (!descriptor.isObject()) return true;
        if (!hasOwn.toObject()->call({descriptor, se::Value("value")}, nullptr, &data)) return false;
        if (!data.toBoolean()) return true;
        if (!descriptor.toObject()->getProperty("value", &item)) return false;
        if (node->getComponentVersion() != version || !item.isObject()) return true;
        auto *member = node->getComponents()[static_cast<uint32_t>(index)].get();
        auto *wrapper = se::NativePtrToObjectMap::findFirst(member);
        if (!wrapper || !wrapper->strictEquals(item.toObject())) return true;
        const se::Value component(wrapper);

        // Constructor overrides are observable, including on script components
        // before the Sprite. Read once and continue from the following index.
        const bool selected = member == match.get();
        se::Value constructor;
        if (!query.get.toObject()->call({component, se::Value("constructor")}, nullptr, &constructor)) return false;
        ++index;
        const bool visibleMatch = constructor.isObject() && constructor.toObject()->strictEquals(type.toObject());
        if (selected && !visibleMatch) return true;
        if (selected || visibleMatch) {
            se::HandleObject slot(se::Object::createArrayObject(1));
            if (!slot || !slot->defineOwnProperty("0", component)) return false;
            result.setObject(slot, true);
            handled = true;
            return true;
        }
    }
    return true;
}
#endif

} // namespace

bool initializeComponentQueryProperties() {
    auto *engine = se::ScriptEngine::getInstance();
    auto *global = engine->getGlobalObject();
    se::Value reflect, object, apply, define, describe;
    se::HandleObject properties(se::Object::createPlainObject());
    if (!properties || !global->getProperty("Reflect", &reflect) || !reflect.isObject() ||
        !global->getProperty("Object", &object) || !object.isObject() ||
        !reflect.toObject()->getProperty("apply", &apply) || !apply.isObject() ||
        !reflect.toObject()->getProperty("defineProperty", &define) || !define.isObject() ||
        !object.toObject()->getProperty("getOwnPropertyDescriptor", &describe) || !describe.isObject() ||
        !properties->defineOwnProperty("apply", apply) || !properties->defineOwnProperty("define", define) ||
        !properties->defineOwnProperty("describe", describe)) return false;
    queryProperties.setObject(properties, true);
    engine->addBeforeCleanupHook([] { queryProperties.setUndefined(); });
    return true;
}

#if defined(CC_NATIVE_COMPONENT_API)
bool installGeneratedChildQueries(se::Object *nodeClass) {
    using se::Value;
    auto *global = se::ScriptEngine::getInstance()->getGlobalObject();
    Value callback, bind, proxy;
    if (!nodeClass->getProperty("_dispatchGeneratedChildQuery", &callback) || !callback.isObject() ||
        !callback.toObject()->getProperty("bind", &bind) || !bind.isObject() ||
        !global->getProperty("Proxy", &proxy) || !proxy.isObject()) return false;
    const Value rootedCallback(callback.toObject(), true);
    if (!nodeClass->deleteProperty("_dispatchGeneratedChildQuery")) return false;
    for (const bool first : {true, false}) {
        const char *name = first ? "_findChildComponent" : "_findChildComponents";
        Value target, trap;
        se::HandleObject handler(se::Object::createPlainObject());
        if (!handler || !nodeClass->getProperty(name, &target) || !target.isObject() ||
            !bind.toObject()->call({Value::Undefined, Value(first)}, rootedCallback.toObject(), &trap) ||
            !handler->defineOwnProperty("apply", trap)) return false;
        se::HandleObject wrapped(se::Object::createObjectWithConstructor(proxy.toObject(), {target, Value(handler)}));
        if (!wrapped || !nodeClass->setProperty(name, Value(wrapped))) return false;
    }
    return true;
}

bool initializeComponentViews() {
    if (componentViews.snapshots.isObject()) return true;
    auto *engine = se::ScriptEngine::getInstance();
    se::Value weakSet;
    if (!engine->getGlobalObject()->getProperty("WeakSet", &weakSet) || !weakSet.isObject()) return false;
    se::HandleObject set(se::Object::createObjectWithConstructor(weakSet.toObject()));
    se::Value add, has;
    if (!set || !set->getProperty("add", &add) || !set->getProperty("has", &has)) return false;
    componentViews.add = add;
    componentViews.has = has;
    componentViews.snapshots.setObject(set, true);
    engine->addBeforeCleanupHook([] { componentViews = {}; });
    return true;
}

bool rememberComponentView(const se::Value &view) {
    return !componentViews.snapshots.isObject() || componentViews.add.toObject()->call({view}, componentViews.snapshots.toObject());
}
#endif

bool validateScriptComponentBase(const se::Value &classes, const se::Value &operations, const se::Value &type,
                                 const char *const *names, size_t count) {
    Query ops(operations.toObject());
    se::Value binding, node, enabled, boolean;
    const auto read = [&](const se::Value &owner, const char *key, se::Value &result) {
        return ops.get.toObject()->call({owner, se::Value(key)}, nullptr, &result);
    };
    const auto capability = [&](const char *key) {
        return ops.evaluate(ops.get, {se::Value::Undefined, node, se::Value(key), node}, "truth", enabled);
    };
    if (!ops.initialize() || !read(classes, "binding", binding) || !read(binding, "Node", node) ||
        !capability("_createScriptComponent")) return false;
    if (!enabled.toBoolean() || !type.isObject() || !type.toObject()->isFunction()) return true;
    const auto resolve = [&](const char *name, se::Value &owner, const char *&key) {
        const bool camera = std::string_view(name) == "Camera";
        key = camera ? "CameraComponent" : name;
        return read(classes, camera ? "binding" : "namespace", owner);
    };
    // Exact native constructors may publish their declared native parent.
    for (size_t i = 0; i < count; ++i) {
        const char *key = nullptr;
        se::Value owner, candidate;
        if (!resolve(names[i], owner, key) || !read(owner, key, candidate)) return false;
        if (candidate.isObject() && type.toObject()->strictEquals(candidate.toObject())) return true;
    }
    if (!ops.function("boolean", boolean)) return false;
    for (size_t i = 0; i < count; ++i) {
        const char *name = names[i];
        if (std::string_view(name) != "Sprite") {
            if (!capability("_createUIComponent")) return false;
            if (!enabled.toBoolean()) continue;
        }
        const char *key = nullptr;
        se::Value owner, slot, present;
        if (!resolve(name, owner, key) || !ops.readSlot(owner, se::Value(key), owner, slot) ||
            !ops.apply.toObject()->call({boolean, se::Value::Undefined, slot}, nullptr, &present)) return false;
        if (!present.toBoolean()) continue;
        se::Value prototype, candidate;
        if (!ops.readSlot(type, se::Value("prototype"), type, prototype) || !slot.toObject()->getArrayElement(0, &candidate)) return false;
        if (!candidate.isObject()) {
            ops.call("invalidOperand", {});
            return false;
        }
        bool matches = false;
        if (!ops.prepareMatcher(candidate) || !ops.match(prototype, candidate, false, matches)) return false;
        if (matches) {
            const std::string suffix = std::string(" cannot extend native cc.") + name + ". Use composition with node.getComponent(" + name + ").";
            ops.call("reject", {se::Value(suffix), type});
            return false;
        }
    }
    return true;
}

bool matchesComponentInstance(const se::Value &intrinsics, const se::Value &instanceSlot,
                              const se::Value &constructor, bool &matches) {
    if (!intrinsics.isObject()) return false;
    Query query(intrinsics.toObject());
    return query.initialize() && query.prepareMatcher(constructor) && query.match(instanceSlot, constructor, false, matches);
}

bool validateConstructedComponent(const se::Value &intrinsics, const se::Value &instance,
                                  const se::Value &constructor) {
    se::HandleObject slot(se::Object::createArrayObject(1));
    bool matches = false;
    if (!slot || !slot->defineOwnProperty("0", instance) || !matchesComponentInstance(intrinsics, se::Value(slot), constructor, matches)) return false;
    if (matches) return true;
    Query(intrinsics.toObject()).call("rejectComponentInstance", {});
    return false;
}

bool queryNodeComponents(const se::Value &intrinsics, bool first, bool descendants, const se::Value &receiver,
                         const se::Value &arguments, se::Value &result) {
    if (!intrinsics.isObject() || !arguments.isObject() || !arguments.toObject()->isArray()) return false;
    if (first) {
        result.setNull();
    } else {
        se::HandleObject output(se::Object::createArrayObject(0));
        if (!output) return false;
        result.setObject(output, true);
    }
    Query query(intrinsics.toObject());
    se::Value owner;
    se::Value boolean;
    if (!query.packet->getProperty("owner", &owner) || !owner.isObject() || !query.initialize() || !query.function("boolean", boolean)) return false;
    uint32_t argc = 0;
    if (!arguments.toObject()->getArrayLength(&argc)) return false;
    if (argc == 0) return true;
    se::Value type;
    se::Value slot = arguments;
    if (!arguments.toObject()->getArrayElement(0, &type)) return false;
    se::Value truth;
    if (!type.isObject()) {
        if (!query.readSlot(arguments, se::Value("0"), arguments, slot) ||
            !query.apply.toObject()->call({boolean, se::Value::Undefined, slot}, nullptr, &truth) || !truth.isBoolean()) return false;
        if (!truth.toBoolean()) return true;
    }
    se::HandleObject callArgs(se::Object::createArrayObject(first ? 2 : 3));
    if (!callArgs) return false;
    const se::Value args(callArgs);
    if (type.isString()) {
        se::HandleObject lookup(se::Object::createArrayObject(2));
        se::Value registry;
        if (!lookup || !query.packet->getProperty("registry", &registry) ||
            !lookup->defineOwnProperty("0", registry) || !query.copyArgument(arguments, se::Value(lookup), "1") ||
            !query.evaluate(query.apply, {se::Value::Undefined, query.get, se::Value::Undefined, se::Value(lookup)}, "capture", slot) || !slot.isObject() ||
            !query.apply.toObject()->call({boolean, se::Value::Undefined, slot}, nullptr, &truth) || !truth.isBoolean()) return false;
        if (!truth.toBoolean()) return true;
    }
    if (!query.copyArgument(slot, args, "1") || (!first && !callArgs->defineOwnProperty("2", result))) return false;
    const auto invoke = [&](const se::Value &method) {
        if (!first) return query.apply.toObject()->call({method, owner, args}, nullptr);
        return query.evaluate(query.apply, {se::Value::Undefined, method, owner, args}, "capture", result) && result.isObject();
    };
    se::Value method;
    if (!descendants || !first) {
        if (!callArgs->defineOwnProperty("0", receiver) ||
            !query.call("get", {owner, se::Value(first ? "_findComponent" : "_findComponents")}, &method) || !invoke(method)) return false;
    }
    if (!descendants) return true;
    se::Value target;
    se::Value children;
    return query.call("get", {owner, se::Value(first ? "_findChildComponent" : "_findChildComponents")}, &method) &&
           query.propertyTarget(receiver, target) && query.readSlot(target, se::Value("_children"), receiver, children) &&
           query.copyArgument(children, args, "0") && invoke(method);
}

// The VM applies the returned [function, receiver, arguments] record. Keep
// the selected value in its script array until Reflect.get returns it.
bool prepareFirstComponentResult(const se::Value &setup, const se::Value &receiver,
                                 const se::Value &arguments, se::Value &result) {
    if (!setup.isObject() || !arguments.isObject() || !arguments.toObject()->isArray()) return false;
    ScriptValueSlots operations(setup.toObject());
    se::Value arity;
    se::Value query;
    uint32_t length = 0;
    if (!operations.function("query", query) || !operations.packet->getProperty("arity", &arity) ||
        !arity.isNumber() || !arguments.toObject()->getArrayLength(&length)) return false;
    const auto count = arity.toUint32();
    if (count != 1 && count != 2) return false;
    se::Value args = arguments;
    if (length != count) {
        se::HandleObject normalized(se::Object::createArrayObject(count));
        if (!normalized) return false;
        args.setObject(normalized, true);
        for (uint32_t i = 0; i < count; ++i) {
            const char *key = i == 0 ? "0" : "1";
            if (i < length) {
                se::Value descriptor;
                if (!operations.call("descriptor", {arguments, se::Value(key)}, &descriptor) ||
                    !operations.call("define", {args, se::Value(key), descriptor})) return false;
            } else if (!normalized->defineOwnProperty(key, se::Value::Undefined)) {
                return false;
            }
        }
    }
    se::Value slot;
    if (!operations.call("apply", {query, receiver, args}, &slot)) return false;
    if (slot.isNull()) return operations.packet->getProperty("miss", &result);
    se::Value target;
    se::Value get;
    se::HandleObject readArgs(se::Object::createArrayObject(3));
    se::HandleObject record(se::Object::createArrayObject(3));
    if (!readArgs || !record || !operations.propertyTarget(slot, target) || !operations.function("get", get) ||
        !readArgs->defineOwnProperty("0", target) || !readArgs->defineOwnProperty("1", se::Value("0")) ||
        !readArgs->defineOwnProperty("2", slot) || !record->defineOwnProperty("0", get) ||
        !record->defineOwnProperty("1", se::Value::Undefined) || !record->defineOwnProperty("2", se::Value(readArgs))) return false;
    result.setObject(record, true);
    return true;
}

bool findComponentsInView(const se::Value &intrinsics, const se::Value &node,
                          const se::Value &type, const se::Value *output, se::Value &result) {
    if (!intrinsics.isObject()) return false;
    if (output == nullptr) result.setNull();
    Query query(intrinsics.toObject());
    se::Value target;
    se::Value view;
    if (!query.propertyTarget(node, target) || !query.call("get", {target, se::Value("_components"), node}, &view)) return false;
    if (!query.initialize()) return false;
    se::Value exact;
    if (!query.propertyTarget(type, target) ||
        !query.evaluate(query.get, {se::Value::Undefined, target, se::Value("_sealed"), type}, "truth", exact) || !exact.isBoolean()) return false;
    double index = 0;
#if defined(CC_NATIVE_COMPONENT_API)
    if (output == nullptr && exact.toBoolean()) {
        bool handled = false;
        if (!findOwnedSprite(query, node, view, type, index, result, handled)) return false;
        if (handled) return true;
    }
#endif
    if (!exact.toBoolean() && !query.prepareMatcher(type)) return false;
    if (!query.propertyTarget(view, target)) return false;
    for (;; ++index) {
        bool inside = false;
        if (!query.hasIndex(view, index, inside)) return false;
        if (!inside) return true;
        se::Value slot;
        if (!query.readSlot(target, se::Value(index), view, slot)) return false;
        bool matches = false;
        if (!query.match(slot, type, exact.toBoolean(), matches)) return false;
        if (matches) {
            if (output == nullptr) {
                result = slot;
                return true;
            }
            se::Value push;
            if (!query.call("get", {*output, se::Value("push")}, &push) ||
                !query.apply.toObject()->call({push, *output, slot}, nullptr)) return false;
        }
    }
}

namespace {
bool searchGeneratedChildren(const se::Value &intrinsics, const se::Value &children, const se::Value &type,
                             const se::Value &typeDescriptor, const se::Value *output, se::Value &result) {
    if (!intrinsics.isObject()) return false;
    Query query(intrinsics.toObject());
    se::Value owner;
    se::Value boolean;
    se::Value target;
    if (!query.packet->getProperty("owner", &owner) || !owner.isObject() ||
        !query.initialize() || !query.function("boolean", boolean) ||
        !query.propertyTarget(children, target)) return false;
    const bool first = output == nullptr;
    if (first) result.setNull();

    // A user override can return any ECMAScript value. Preserve it in a slot
    // until the caller extracts the first truthy result.
    const auto visit = [&](const se::Value &method, const se::Value &args, bool &found) {
        if (!args.isObject()) return false;
        if (typeDescriptor.isObject()) {
            se::Value defined;
            if (!ScriptValueSlots(queryProperties.toObject()).call("define", {args, se::Value("1"), typeDescriptor}, &defined) ||
                !defined.isBoolean() || !defined.toBoolean()) return false;
        } else if (!args.toObject()->defineOwnProperty("1", type)) return false;
        if (!first) {
            return args.toObject()->defineOwnProperty("2", *output) &&
                   query.apply.toObject()->call({method, owner, args}, nullptr);
        }
        se::Value slot;
        se::Value truth;
        if (!query.evaluate(query.apply, {se::Value::Undefined, method, owner, args}, "capture", slot) || !slot.isObject() ||
            !query.apply.toObject()->call({boolean, se::Value::Undefined, slot}, nullptr, &truth) || !truth.isBoolean()) return false;
        found = truth.toBoolean();
        if (found) result = slot;
        return true;
    };
    for (double index = 0;; ++index) {
        bool inside = false;
        if (!query.hasIndex(children, index, inside)) return false;
        if (!inside) return true;
        se::Value args;
        se::Value node;
        se::Value method;
        bool found = false;
        if (!query.readSlot(target, se::Value(index), children, args) || !args.toObject()->getArrayElement(0, &node) ||
            !query.call("get", {owner, se::Value(first ? "_findComponent" : "_findComponents")}, &method) ||
            !visit(method, args, found)) return false;
        if (found) return true;

        const auto readChildren = [&](se::Value &slot) {
            if (node.isObject()) return query.readSlot(node, se::Value("_children"), node, slot);
            return query.call("childSlot", {args}, &slot) && slot.isObject();
        };
        se::Value childSlot;
        se::Value childView;
        if (!readChildren(childSlot) || !childSlot.toObject()->getArrayElement(0, &childView)) return false;
        if (childView.isObject()) {
            if (!query.hasIndex(childView, 0, inside)) return false;
        } else {
            se::Value nonempty;
            if (!query.call("hasChildren", {childSlot}, &nonempty) || !nonempty.isBoolean()) return false;
            inside = nonempty.toBoolean();
        }
        if (!inside) continue;
        // Web looks up the recursive helper before reading _children again.
        if (!query.call("get", {owner, se::Value(first ? "_findChildComponent" : "_findChildComponents")}, &method) ||
            !readChildren(childSlot) || !visit(method, childSlot, found)) return false;
        if (found) return true;
    }
}
} // namespace

bool findComponentsInChildren(const se::Value &intrinsics, const se::Value &children,
                              const se::Value &type, const se::Value *output, se::Value &result) {
    return searchGeneratedChildren(intrinsics, children, type, se::Value::Undefined, output, result);
}

#if defined(CC_NATIVE_COMPONENT_API)
bool dispatchGeneratedChildQuery(const se::Value &first, const se::Value &target,
                                 const se::Value &receiver, const se::Value &arguments, se::Value &result) {
    if (!arguments.isObject() || !arguments.toObject()->isArray()) return false;
    uint32_t count = 0;
    if (!arguments.toObject()->getArrayLength(&count)) return false;
    using se::Value;
    ScriptValueSlots properties(queryProperties.toObject());
    const bool single = first.toBoolean();
    if (count != 3 && (single || count != 4)) return properties.call("apply", {target, receiver, arguments}, &result);
    Value packet, children, type, output, mode, typeDescriptor;
    auto *args = arguments.toObject();
    if (!args->getArrayElement(0, &packet) || !args->getArrayElement(1, &children) || !args->getArrayElement(2, &type)) return false;
    if (count == 4 && !args->getArrayElement(3, &output)) return false;
    if (!single && count == 3 && packet.isObject()) packet.toObject()->getProperty("first", &mode);
    if ((type.isUndefined() || type.isBigInt()) && !properties.call("describe", {arguments, Value("2")}, &typeDescriptor)) return false;
    const bool firstMatch = single || (mode.isBoolean() && mode.toBoolean());
    return searchGeneratedChildren(packet, children, type, typeDescriptor, firstMatch ? nullptr : &output, result);
}
#endif

} // namespace bindings
} // namespace cc
