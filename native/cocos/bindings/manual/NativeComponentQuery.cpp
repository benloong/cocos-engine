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

se::Value legacyQueryOperations;
se::Value legacyQueryCallback;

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

bool initializeLegacyComponentQueries(se::Object *nodeClass) {
    // Keep the host-language coercions in the VM. Arguments and elements
    // remain in script arrays so Symbol and BigInt keep their exact values.
    static constexpr char SOURCE[] = R"js((() => {
        const apply = Reflect.apply;
        const get = Reflect.get;
        const define = Reflect.defineProperty;
        const describe = Object.getOwnPropertyDescriptor;
        const box = Object;
        const global = globalThis;
        const BuiltinProxy = Proxy;
        const BuiltinTypeError = TypeError;
        const numeric = (list, index) => index < +list[0].length;
        const relational = (list, index) => index < list[0].length;
        const exact = (slot, args) => slot[0].constructor === args[1];
        const instance = (slot, args) => slot[0] instanceof args[1];
        const invoke = (method, owner, input, args, many) => {
            if (typeof method !== 'function') throw new BuiltinTypeError('Node runtime method is not callable');
            return [apply(method, owner, many ? [input, args[1], args[2]] : [input, args[1]])];
        };
        return {
            list: args => [args[0]._components], sealed: args => !!args[1]._sealed,
            element: (list, index) => [list[0][index]], push: args => args[2].push,
            append: (method, args, slot) => { apply(method, args[2], slot); },
            numeric, relational, exact, instance, flags: slot => slot[0]._objFlags | 0,
            children: slot => [slot[0].children], hasChildren: slot => slot[0].length > 0,
            invoke: (owner, name, slot, args, many) => invoke(owner[name], owner, slot[0], args, many),
            resolveType: (args, registry, output) => [args[0], typeof args[1] === 'string' && args[1] ? registry[args[1]] : args[1], output],
            hasType: args => !!args[1],
            invokePublic: (owner, name, args, many, descendants) => invoke(owner[name], owner,
                descendants ? args[0][many ? 'children' : '_children'] : args[0], args, many),
            truth: slot => !!slot[0],
            describe, define, get, apply,
            forward: (method, receiver, args, publicQuery) => publicQuery
                ? apply(method, receiver, [args[0]]) : apply(method, receiver, [args[0], args[1]]),
            makePublicArguments: (receiver, args) => [receiver, args[0]],
            wrap: (callback, config, length, constructible) => {
                const call = (receiver, args) => {
                    const slot = callback(config, [receiver == null ? global : box(receiver), args]);
                    return slot[0];
                };
                const target = constructible ? function (...args) { return call(this, args); } : () => {};
                define(target, 'name', { value: '' });
                define(target, 'length', { value: length });
                const proxy = new BuiltinProxy(target, { apply: (_target, receiver, args) => call(receiver, args) });
                if (constructible) define(target.prototype, 'constructor', { value: proxy });
                return proxy;
            },
            typeObject: args => { const type = args[1]; return typeof type === 'function' || (typeof type === 'object' && type !== null); },
            invalidType: numeric => { throw new BuiltinTypeError(numeric ? 'Component constructor must be callable' : 'Invalid component constructor'); },
            invalidPush: () => { throw new BuiltinTypeError('Component output push must be callable'); },
        };
    })())js";
    if (legacyQueryOperations.isObject()) return true;
    auto *engine = se::ScriptEngine::getInstance();
    se::Value operations;
    if (!engine->evalString(SOURCE, 0, &operations, "jsb/legacy-component-query.js") || !operations.isObject()) return false;
    legacyQueryOperations.setObject(operations.toObject(), true);
    engine->addBeforeCleanupHook([] {
        legacyQueryCallback.setUndefined();
        legacyQueryOperations.setUndefined();
    });
    se::Value callback;
    if (!nodeClass->getProperty("_dispatchLegacyComponentQuery", &callback) ||
        !callback.isObject() || !callback.toObject()->isFunction()) return false;
    legacyQueryCallback.setObject(callback.toObject(), true);
    return nodeClass->deleteProperty("_dispatchLegacyComponentQuery");
}

bool findLegacyComponents(const se::Value &arguments, bool many, bool filterDestroyed,
                          bool numericLength, se::Value &result) {
    ScriptValueSlots query(legacyQueryOperations.toObject());
    se::Value viewSlot, sealed, comparison;
    if (!query.call("list", {arguments}, &viewSlot) || !viewSlot.isObject() ||
        !query.call("sealed", {arguments}, &sealed) ||
        !query.function(numericLength ? "numeric" : "relational", comparison)) return false;
    const bool exact = sealed.toBoolean();
    if (!many) result.setNull();
    for (double index = 0;; ++index) {
        se::Value inside;
        if (!comparison.toObject()->call({viewSlot, se::Value(index)}, nullptr, &inside)) return false;
        if (!inside.toBoolean()) return true;
        se::Value slot, matched, typeObject;
        if (!query.call("element", {viewSlot, se::Value(index)}, &slot)) return false;
        if (index == 0 && (!exact || !numericLength) &&
            (!query.call("typeObject", {arguments}, &typeObject) ||
             (!typeObject.toBoolean() && !query.call("invalidType", {se::Value(numericLength)})))) return false;
        if (!query.call(exact ? "exact" : "instance", {slot, arguments}, &matched)) return false;
        if (!matched.toBoolean()) continue;
        if (filterDestroyed) {
            se::Value flags;
            if (!query.call("flags", {slot}, &flags)) return false;
            if (flags.toInt32() & static_cast<int32_t>(CCObject::Flags::DESTROYED)) continue;
        }
        if (!many) {
            result = slot;
            return true;
        }
        se::Value push;
        if (!query.call("push", {arguments}, &push)) return false;
        if (numericLength && (!push.isObject() || !push.toObject()->isFunction())) return query.call("invalidPush", {});
        if (!query.call("append", {push, arguments, slot})) return false;
    }
}

bool findLegacyChildComponents(const se::Value &owner, const se::Value &arguments,
                               bool many, se::Value &result) {
    ScriptValueSlots query(legacyQueryOperations.toObject());
    const se::Value find(many ? "_findComponents" : "_findComponent");
    const se::Value findChildren(many ? "_findChildComponents" : "_findChildComponent");
    const se::Value multiple(many);
    const auto visit = [&](const se::Value &name, const se::Value &slot, bool &found) {
        se::Value returned, truth;
        if (!query.call("invoke", {owner, name, slot, arguments, multiple}, &returned)) return false;
        if (many) return true;
        if (!query.call("truth", {returned}, &truth)) return false;
        found = truth.toBoolean();
        if (found) result = returned;
        return true;
    };
    if (!many) result.setNull();
    for (double index = 0;; ++index) {
        const se::Value key(index);
        se::Value inside, child, children, nonempty;
        if (!query.call("relational", {arguments, key}, &inside)) return false;
        if (!inside.toBoolean()) return true;
        bool found = false;
        if (!query.call("element", {arguments, key}, &child) || !visit(find, child, found)) return false;
        if (found) return true;
        if (!query.call("children", {child}, &children) || !query.call("hasChildren", {children}, &nonempty)) return false;
        if (!nonempty.toBoolean()) continue;
        if (!visit(findChildren, children, found)) return false;
        if (found) return true;
    }
}

bool queryLegacyNodeComponents(const se::Value &owner, const se::Value &registry,
                               const se::Value &arguments, bool many, bool descendants, se::Value &result) {
    ScriptValueSlots query(legacyQueryOperations.toObject());
    if (many) {
        se::HandleObject output(se::Object::createArrayObject(0));
        if (!output) return false;
        result.setObject(output, true);
    } else {
        result.setNull();
    }
    se::Value parameters, present;
    if (!query.call("resolveType", {arguments, registry, result}, &parameters) ||
        !query.call("hasType", {parameters}, &present)) return false;
    if (!present.toBoolean()) return true;

    se::Value returned;
    const se::Value multiple(many);
    if ((!descendants || many) &&
        !query.call("invokePublic", {owner, se::Value(many ? "_findComponents" : "_findComponent"), parameters, multiple, se::Value(false)}, &returned)) return false;
    if (descendants &&
        !query.call("invokePublic", {owner, se::Value(many ? "_findChildComponents" : "_findChildComponent"), parameters, multiple, se::Value(true)}, &returned)) return false;
    if (!many) result = returned;
    return true;
}

bool dispatchLegacyComponentQuery(const se::Value &config, const se::Value &invocation, se::Value &result) {
    if (!config.isObject() || !invocation.isObject()) return false;
    ScriptValueSlots query(legacyQueryOperations.toObject());
    auto *setup = config.toObject();
    se::Value owner, registry, many, descendants, publicQuery, forward, nativeAPI, rollback, receiver, arguments, value;
    if (!setup->getProperty("owner", &owner) || !setup->getProperty("registry", &registry) ||
        !setup->getProperty("many", &many) || !setup->getProperty("descendants", &descendants) ||
        !setup->getProperty("publicQuery", &publicQuery) || !setup->getProperty("forward", &forward) ||
        !setup->getProperty("nativeAPI", &nativeAPI) || !setup->getProperty("rollback", &rollback) ||
        !invocation.toObject()->getArrayElement(0, &receiver) || !invocation.toObject()->getArrayElement(1, &arguments)) return false;

    if (forward.isObject() && forward.toObject()->isFunction()) {
        if (!query.call("forward", {forward, rollback.toBoolean() ? se::Value::Undefined : receiver, arguments, publicQuery}, &value)) return false;
    } else if (publicQuery.toBoolean()) {
        se::Value args;
        if (!query.call("makePublicArguments", {receiver, arguments}, &args) ||
            !queryLegacyNodeComponents(owner, registry, args, many.toBoolean(), descendants.toBoolean(), value)) return false;
    } else if (descendants.toBoolean()) {
        if (!findLegacyChildComponents(owner, arguments, many.toBoolean(), value)) return false;
    } else if (!findLegacyComponents(arguments, many.toBoolean(), rollback.toBoolean() && !nativeAPI.toBoolean(), rollback.toBoolean(), value)) {
        return false;
    }

    const bool first = !many.toBoolean();
    if (first && value.isObject()) {
        result = value;
        return true;
    }
    se::HandleObject slot(se::Object::createArrayObject(1));
    if (!slot || !slot->defineOwnProperty("0", value)) return false;
    result.setObject(slot, true);
    return true;
}

namespace {
bool installLegacyQuery(const ScriptValueSlots &query, const se::Value &target, const se::Value &descriptors,
                        const se::Value &name, const se::Value &config, int length, bool rollback) {
    se::Value expected, actual, previous, selected, configurable;
    if (!query.call("get", {descriptors, name}, &expected)) return false;
    if (!expected.isObject()) return !rollback;
    if (!query.call("describe", {target, name}, &actual)) return false;
    if (!actual.isObject()) return !rollback;
    if (!rollback && (!actual.toObject()->getProperty("configurable", &configurable) || !configurable.toBoolean())) return true;
    if (!actual.toObject()->getProperty("value", &selected) || !expected.toObject()->getProperty("value", &previous) ||
        !selected.isObject() || !previous.isObject() || !selected.toObject()->strictEquals(previous.toObject())) return true;

    se::Value replacement, defined;
    return query.call("wrap", {legacyQueryCallback, config, se::Value(length), se::Value(!rollback)}, &replacement) &&
           actual.toObject()->defineOwnProperty("value", replacement) &&
           (!rollback || actual.toObject()->defineOwnProperty("writable", se::Value(true))) &&
           query.call("define", {target, name, actual}, &defined) && defined.toBoolean();
}
} // namespace

bool installLegacyDirectorQueries(const se::Value &setup, bool generatedFirst) {
    ScriptValueSlots query(legacyQueryOperations.toObject());
    se::Value owner, prototype, instanceDescriptors, staticDescriptors, registry, lists, componentLists;
    se::Value publicComponent, publicChild, findComponent, findChild;
    const auto read = [&](const char *name, se::Value &value) { return query.call("get", {setup, se::Value(name)}, &value); };
    if (!read("type", owner) || !query.call("get", {owner, se::Value("prototype")}, &prototype) ||
        !read("descriptors", instanceDescriptors) || !read("staticDescriptors", staticDescriptors) || !read("classRegistry", registry) ||
        !read("generatedListAPI", lists) || !read("hasGeneratedFindComponents", componentLists) ||
        !read("publicComponentSlot", publicComponent) || !read("publicChildSlot", publicChild) ||
        !read("findComponentSlot", findComponent) || !read("findChildSlot", findChild)) return false;

    const auto isFunction = [](const se::Value &value) { return value.isObject() && value.toObject()->isFunction(); };
    const bool generatedListAPI = lists.isBoolean() && lists.toBoolean();
    // Older and partial installation packets may omit the list capability.
    const bool generatedFindComponents = componentLists.isBoolean() && componentLists.toBoolean();
    const struct {
        const char *name;
        bool publicQuery;
        bool many;
        bool descendants;
        bool generated;
        se::Value forward;
    } methods[]{
        {"getComponent", true, false, false, generatedFirst, publicComponent},
        {"getComponentInChildren", true, false, true, generatedFirst, publicChild},
        {"getComponents", true, true, false, generatedListAPI, {}},
        {"getComponentsInChildren", true, true, true, generatedListAPI, {}},
        {"_findComponent", false, false, false, generatedFirst, findComponent},
        {"_findChildComponent", false, false, true, generatedFirst, findChild},
        {"_findComponents", false, true, false, generatedFindComponents || isFunction(findComponent), {}},
        {"_findChildComponents", false, true, true, isFunction(findChild), {}},
    };
    for (const auto &method : methods) {
        if (method.generated) continue;
        const se::Value name(method.name);
        const auto &target = method.publicQuery ? prototype : owner;
        const auto &descriptors = method.publicQuery ? instanceDescriptors : staticDescriptors;
        se::HandleObject config(se::Object::createPlainObject());
        const int length = method.publicQuery ? 1 : method.many ? 3 : 2;
        if (!config || !config->defineOwnProperty("owner", owner) || !config->defineOwnProperty("registry", registry) ||
            !config->defineOwnProperty("many", se::Value(method.many)) || !config->defineOwnProperty("descendants", se::Value(method.descendants)) ||
            !config->defineOwnProperty("publicQuery", se::Value(method.publicQuery)) || !config->defineOwnProperty("forward", method.forward) ||
            !config->defineOwnProperty("nativeAPI", se::Value(true)) || !config->defineOwnProperty("rollback", se::Value(false)) ||
            !installLegacyQuery(query, target, descriptors, name, se::Value(config), length, false)) return false;
    }
    return true;
}

bool installLegacyRollbackQueries(se::State &state) {
    const auto &args = state.args();
    if (args.size() < 2 || !args[1].isObject()) return true;
    bool installed = false;
    if (!installFirstComponentQueries(args[1].toObject(), "legacyNodeQueries", installed)) return false;
    if (!installed) {
        ScriptValueSlots query(legacyQueryOperations.toObject());
        se::Value setup, owner, descriptors, nativeAPI, generated, forward;
        if (!query.call("get", {args[1], se::Value("legacyNodeQueries")}, &setup)) return false;
        if (!setup.isObject()) return true;
        const auto read = [&](const char *name, se::Value &value) { return query.call("get", {setup, se::Value(name)}, &value); };
        if (!read("type", owner) || !owner.isObject() || !read("descriptors", descriptors) || !descriptors.isObject() ||
            !read("nativeComponentAPI", nativeAPI) || !read("hasGeneratedFindComponents", generated) ||
            !read("findComponentSlot", forward)) return false;
        const se::Value useNativeAPI(nativeAPI.isBoolean() && nativeAPI.toBoolean());
        const bool generatedLists = (generated.isBoolean() && generated.toBoolean()) || (forward.isObject() && forward.toObject()->isFunction());
        for (const bool many : {false, true}) {
            if (many && generatedLists) continue;
            const se::Value name(many ? "_findComponents" : "_findComponent");
            se::HandleObject config(se::Object::createPlainObject());
            if (!config || !config->defineOwnProperty("owner", owner) || !config->defineOwnProperty("registry", se::Value::Undefined) ||
                !config->defineOwnProperty("many", se::Value(many)) || !config->defineOwnProperty("descendants", se::Value(false)) ||
                !config->defineOwnProperty("publicQuery", se::Value(false)) || !config->defineOwnProperty("forward", forward) ||
                !config->defineOwnProperty("nativeAPI", useNativeAPI) || !config->defineOwnProperty("rollback", se::Value(true)) ||
                !installLegacyQuery(query, owner, descriptors, name, se::Value(config), many ? 3 : 2, true)) return false;
        }
    }
    state.rval().setBoolean(true);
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
    se::Value binding, node, enabled, excluded, has, found, boolean;
    const auto read = [&](const se::Value &owner, const char *key, se::Value &result) {
        return ops.get.toObject()->call({owner, se::Value(key)}, nullptr, &result);
    };
    const auto capability = [&](const char *key) {
        return ops.evaluate(ops.get, {se::Value::Undefined, node, se::Value(key), node}, "truth", enabled);
    };
    if (!ops.initialize() || !read(classes, "binding", binding) || !read(binding, "Node", node) ||
        !capability("_createScriptComponent")) return false;
    if (!enabled.toBoolean() || !type.isObject() || !type.toObject()->isFunction()) return true;
    if (!read(classes, "excluded", excluded) || !read(excluded, "has", has)) return false;
    if (!has.isObject() || !has.toObject()->isFunction()) {
        ops.call("reject", {se::Value("Node runtime method is not callable")});
        return false;
    }
    se::HandleObject arguments(se::Object::createArrayObject(1));
    if (!arguments || !arguments->defineOwnProperty("0", type) ||
        !ops.evaluate(ops.apply, {se::Value::Undefined, has, excluded, se::Value(arguments)}, "truth", found)) return false;
    if (found.toBoolean()) return true;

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

bool installFirstComponentQueries(se::Object *metadata, const char *section, bool &installed) {
    installed = false;
    se::Value setup;
    se::Value install;
    // Both fields are optional on the plain SDK bootstrap metadata object.
    if (!metadata->getProperty(section, &setup) || !setup.isObject() ||
        !setup.toObject()->getProperty("installFirstQueries", &install) || !install.isObject()) return true;
    se::Value result;
    if (!install.toObject()->isFunction() || !install.toObject()->call({}, nullptr, &result)) return false;
    installed = result.isBoolean() && result.toBoolean();
    return true;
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
            if (!ScriptValueSlots(legacyQueryOperations.toObject()).call("define", {args, se::Value("1"), typeDescriptor}, &defined) ||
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
    ScriptValueSlots properties(legacyQueryOperations.toObject());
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
