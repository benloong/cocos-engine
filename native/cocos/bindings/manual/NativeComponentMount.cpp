/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeComponentMount.h"

#if defined(CC_NATIVE_DIRECTOR)
    #include <algorithm>
    #include <cmath>
    #include <string>
    #include <string_view>
    #include <utility>
    #include "bindings/manual/NativeComponentQuery.h"
    #include "bindings/manual/ScriptValueSlots.h"
    #include "bindings/manual/jsb_scene_manual.h"
    #include "core/component/Component.h"
    #include "core/scene-graph/Node.h"
    #include "core/scene-graph/NodeCloneTopology.h"

namespace cc::bindings {
namespace {
using se::Value;
constexpr const char *DIRECT_COMPONENT_TYPES[]{
    "Sprite", "UITransform", "UIOpacity", "Label", "Graphics", "Mask", "RichText", "RenderRoot2D",
    "Camera", "Canvas", "UIRenderer", "Widget", "Button", "Toggle", "ToggleContainer",
};
Value generatedMount;
Value generatedUnmount;
Value generatedRead;
Value generatedAddition;
Value generatedActiveSetter;
Value nativeShellState;
Value nativeSetActive;
Value box;
Value isUndefined;
Value guardedIteratorVisit;
Value iteratorVisitStep;
Value captureReplacementStep;
Value throwRestoreSlot;
Value throwRestoreTypeError;
Value throwReferenceError;
Value legacyRestoreInstanceOf;
Value legacyClassMatchers;

struct IteratorVisit {
    void *data;
    bool (*visit)(void *);
    bool (*close)(void *);
};
thread_local const IteratorVisit *activeIteratorVisit{nullptr};

struct RestoreIteratorVisit {
    const IteratorVisit *previous;
    ~RestoreIteratorVisit() { activeIteratorVisit = previous; }
};

bool runIteratorVisitStep(se::State &state) {
    const auto &args = state.args();
    if (!activeIteratorVisit || args.size() != 1 || !args[0].isBoolean()) return false;
    const auto &current = *activeIteratorVisit;
    state.rval().setBoolean(args[0].toBoolean() ? current.close && current.close(current.data) : current.visit(current.data));
    return true;
}
SE_BIND_FUNC(runIteratorVisitStep)

bool initializeComponentRestoreGuards(se::ScriptEngine *engine) {
    // Let the script stack preserve arbitrary thrown values across IteratorClose.
    // The native callback still owns each visit and the close operation.
    static constexpr char SOURCE[] = R"js(([
        function (step) {
            try {
                return step(false);
            } catch (error) {
                try { step(true); } catch (_) {}
                throw error;
            }
        },
        function (step) {
            try { return [step(false)]; } catch (error) { return [false, error]; }
        },
        function (slot, index) { throw slot[index]; },
        function (slot, type) { return slot[0] instanceof type; },
        (function (ErrorType) {
            return function (message) { throw new ErrorType(message); };
        })(TypeError),
        (function (apply, ordinary, marker, ErrorType) {
            return {
                ordinary: ordinary,
                matcherArgs: { 1: marker, length: 2 },
                otherMatcher: function (method, rhs, lhs) {
                    if (method[0] == null && typeof rhs === 'function') return apply(ordinary, rhs, lhs);
                    return lhs[0] instanceof { [marker]: method[0] };
                },
                invalidOperand: function () { throw new ErrorType('Right-hand side of instanceof is not an object'); },
                reject: function (suffix, ctor) { throw new TypeError(ctor ? ctor.name + suffix : suffix); }
            };
        })(Reflect.apply, Function.prototype[Symbol.hasInstance], Symbol.hasInstance, TypeError),
        (function (ErrorType) {
            return function (message) { throw new ErrorType(message); };
        })(ReferenceError)
    ]))js";
    se::HandleObject callbacks(se::Object::createPlainObject());
    Value guards, iterator, capture, rethrow, instanceOf, step, typeError, matchers, referenceError;
    if (!callbacks || !callbacks->defineFunction("step", _SE(runIteratorVisitStep)) ||
        !callbacks->getProperty("step", &step) || !step.isObject() ||
        !engine->evalString(SOURCE, sizeof(SOURCE) - 1, &guards, "native:component-restore-guards") || !guards.isObject() ||
        !guards.toObject()->getArrayElement(0, &iterator) || !iterator.isObject() ||
        !guards.toObject()->getArrayElement(1, &capture) || !capture.isObject() ||
        !guards.toObject()->getArrayElement(2, &rethrow) || !rethrow.isObject() ||
        !guards.toObject()->getArrayElement(3, &instanceOf) || !instanceOf.isObject() ||
        !guards.toObject()->getArrayElement(4, &typeError) || !typeError.isObject() ||
        !guards.toObject()->getArrayElement(5, &matchers) || !matchers.isObject() ||
        !guards.toObject()->getArrayElement(6, &referenceError) || !referenceError.isObject()) {
        return false;
    }
    guardedIteratorVisit.setObject(iterator.toObject(), true);
    iteratorVisitStep.setObject(step.toObject(), true);
    captureReplacementStep.setObject(capture.toObject(), true);
    throwRestoreSlot.setObject(rethrow.toObject(), true);
    throwRestoreTypeError.setObject(typeError.toObject(), true);
    legacyRestoreInstanceOf.setObject(instanceOf.toObject(), true);
    legacyClassMatchers.setObject(matchers.toObject(), true);
    throwReferenceError.setObject(referenceError.toObject(), true);
    return true;
}

bool captureRestoreFailure(void *data, bool (*execute)(void *), Value &failure) {
    const IteratorVisit current{data, execute, nullptr};
    const RestoreIteratorVisit restore{std::exchange(activeIteratorVisit, &current)};
    Value packet, result;
    uint32_t size = 0;
    if (!captureReplacementStep.toObject()->call({iteratorVisitStep}, nullptr, &packet) || !packet.isObject() ||
        !packet.toObject()->getArrayLength(&size) || !packet.toObject()->getArrayElement(0, &result) ||
        !result.isBoolean()) {
        return false;
    }
    if (size == 2) failure.setObject(packet.toObject(), true);
    return result.toBoolean();
}

bool raiseRestoreSlot(const Value &slot, uint32_t index) {
    throwRestoreSlot.toObject()->call({slot, Value(index)}, nullptr);
    return false;
}

struct AdditionIntrinsics {
    Value create;
    Value describe;
    Value define;
    Value proxy;
    Value unaryTarget;
    Value get;
    Value apply;
    Value boolean;
    Value getPrototype;
    Value bind;
    Value hasOwn;
    Value sameValue;
    Value concat;
    Value regexp;
    Value int32ArrayOf;
    Value resultProjection;
    Value object;
    Value construct;
    Value set;
    Value iteratorKey;
    Value toPrimitiveKey;
    Value number;
    Value undefinedArgument;
    Value emptyArguments;
    Value stagedState;
    Value cachedState;
    Value restoreOperations;
};

AdditionIntrinsics addition;

const Value &restoreOperations(const Value &operations) {
    return operations.isObject() ? operations : addition.restoreOperations;
}
struct FrameGetter {
    const char *property;
    const char *method;
    uint8_t hook;
    Value installed;
};
FrameGetter frameGetters[]{
    {"internalStart", "start", Component::START, {}},
    {"internalUpdate", "update", Component::UPDATE, {}},
    {"internalLateUpdate", "lateUpdate", Component::LATE_UPDATE, {}},
};
const NodeAdditionAdapters *additionAdapters = nullptr;
const WritableComponentAdapters *writableAdapters = nullptr;
const ComponentSnapshotAdapters *restoreSnapshotAdapters = nullptr;
const ComponentReplacementAdapters *restoreReplacementAdapters = nullptr;
RunComponentRestoreScope restoreScopeEntry = nullptr;
bool (*snapshotTypeError)(const char *) = nullptr;
bool (*nodeActiveTypeError)(const char *) = nullptr;

bool initializeLegacyRestoreOperations(const Value &arrayPrototype, const Value &bind) {
    se::HandleObject seed(se::Object::createPlainObject());
    se::HandleObject operations(se::Object::createPlainObject());
    Value map, some, capture, truth;
    if (!seed || !operations || !seed->defineOwnProperty("0", Value::Undefined) ||
        !seed->defineOwnProperty("length", Value(1)) ||
        !arrayPrototype.toObject()->getProperty("map", &map) || !map.isObject() ||
        !arrayPrototype.toObject()->getProperty("some", &some) || !some.isObject() ||
        !bind.toObject()->call({Value(seed)}, map.toObject(), &capture) ||
        !bind.toObject()->call({Value(seed)}, some.toObject(), &truth) ||
        !operations->defineOwnProperty("get", addition.get) ||
        !operations->defineOwnProperty("create", addition.create) ||
        !operations->defineOwnProperty("apply", addition.apply) ||
        !operations->defineOwnProperty("bind", bind) ||
        !operations->defineOwnProperty("boolean", addition.boolean) ||
        !operations->defineOwnProperty("capture", capture) ||
        !operations->defineOwnProperty("truth", truth)) return false;
    for (const char *name : {"ordinary", "matcherArgs", "otherMatcher", "invalidOperand", "reject"}) {
        Value value;
        if (!legacyClassMatchers.toObject()->getProperty(name, &value) ||
            !operations->defineOwnProperty(name, value)) return false;
    }
    addition.restoreOperations.setObject(operations, true);
    return true;
}

bool initializeAdditionIntrinsics(se::Object *global, const Value &object, const Value &prototype, const Value &bind, const Value &same) {
    Value reflect, unary, string, stringPrototype, int32Array, arrayOf, array, arrayPrototype, reduce, call;
    se::HandleObject empty(se::Object::createArrayObject(0));
    se::HandleObject missing(se::Object::createArrayObject(1));
    se::HandleObject staged(se::Object::createArrayObject(1));
    se::HandleObject cached(se::Object::createArrayObject(1));
    se::HandleObject iteratorKey(se::Object::createArrayObject(1));
    se::HandleObject toPrimitiveKey(se::Object::createArrayObject(1));
    if (!empty || !missing || !missing->defineOwnProperty("0", Value::Undefined) ||
        !staged || !staged->defineOwnProperty("0", Value(0)) || !cached || !cached->defineOwnProperty("0", Value(1)) ||
        !global->getProperty("Reflect", &reflect) || !reflect.isObject() ||
        !reflect.toObject()->getProperty("get", &addition.get) || !reflect.toObject()->getProperty("apply", &addition.apply) ||
        !global->getProperty("Boolean", &addition.boolean) ||
        !reflect.toObject()->getProperty("getPrototypeOf", &addition.getPrototype) ||
        !reflect.toObject()->getProperty("construct", &addition.construct) ||
        !reflect.toObject()->getProperty("set", &addition.set) ||
        !reflect.toObject()->getProperty("defineProperty", &addition.define) ||
        !global->getProperty("Proxy", &addition.proxy) || !object.toObject()->getProperty("create", &addition.create) ||
        !global->getProperty("String", &string) || !string.isObject() ||
        !string.toObject()->getProperty("prototype", &stringPrototype) || !stringPrototype.isObject() ||
        !stringPrototype.toObject()->getProperty("concat", &addition.concat) || !addition.concat.isObject() ||
        !global->getProperty("RegExp", &addition.regexp) || !addition.regexp.isObject() ||
        !global->getProperty("Int32Array", &int32Array) || !int32Array.isObject() ||
        !int32Array.toObject()->getProperty("of", &arrayOf) || !arrayOf.isObject() ||
        !bind.toObject()->call({int32Array}, arrayOf.toObject(), &addition.int32ArrayOf) || !addition.int32ArrayOf.isObject() ||
        !object.toObject()->getProperty("getOwnPropertyDescriptor", &addition.describe) ||
        !prototype.toObject()->getProperty("hasOwnProperty", &addition.hasOwn) ||
        !prototype.toObject()->getProperty("isPrototypeOf", &unary) ||
        !global->getProperty("Array", &array) || !array.isObject() ||
        !array.toObject()->getProperty("prototype", &arrayPrototype) || !arrayPrototype.isObject() ||
        !arrayPrototype.toObject()->getProperty("reduce", &reduce) || !bind.toObject()->getProperty("call", &call) ||
        !createCallProjection(bind, addition.apply, addition.get, call, addition.create, addition.proxy, reduce, addition.resultProjection)) return false;
    Value symbol, iteratorDescriptor, primitiveDescriptor, defined;
    if (!iteratorKey || !toPrimitiveKey || !global->getProperty("Number", &addition.number) || !addition.number.isObject() ||
        !global->getProperty("Symbol", &symbol) || !symbol.isObject() ||
        !addition.describe.toObject()->call({symbol, Value("iterator")}, nullptr, &iteratorDescriptor) ||
        !addition.describe.toObject()->call({symbol, Value("toPrimitive")}, nullptr, &primitiveDescriptor) ||
        !addition.define.toObject()->call({Value(iteratorKey), Value("0"), iteratorDescriptor}, nullptr, &defined) || !defined.toBoolean() ||
        !addition.define.toObject()->call({Value(toPrimitiveKey), Value("0"), primitiveDescriptor}, nullptr, &defined) || !defined.toBoolean()) return false;
    addition.bind = bind;
    addition.sameValue = same;
    addition.object = object;
    addition.unaryTarget = unary;
    addition.emptyArguments.setObject(empty, true);
    addition.undefinedArgument.setObject(missing, true);
    addition.stagedState.setObject(staged, true);
    addition.cachedState.setObject(cached, true);
    addition.iteratorKey.setObject(iteratorKey, true);
    addition.toPrimitiveKey.setObject(toPrimitiveKey, true);
    return initializeLegacyRestoreOperations(arrayPrototype, bind);
}

bool copyAdditionValue(const Value &source, const char *from, const Value &target, const char *to) {
    Value descriptor, written;
    return addition.describe.toObject()->call({source, Value(from)}, nullptr, &descriptor) && descriptor.isObject() &&
           addition.define.toObject()->call({target, Value(to), descriptor}, nullptr, &written) && written.toBoolean();
}

bool copyFirstArgument(const Value &arguments, Value &slot) {
    uint32_t count = 0;
    if (!arguments.toObject()->getArrayLength(&count)) return false;
    if (count == 0) {
        slot = addition.undefinedArgument;
        return true;
    }
    if (count == 1) {
        slot = arguments;
        return true;
    }
    se::HandleObject first(se::Object::createArrayObject(1));
    if (!first || !copyAdditionValue(arguments, "0", Value(first), "0")) return false;
    slot.setObject(first, true);
    return true;
}

bool readMethod(const ScriptValueSlots &ops, const Value &owner, const char *name, Value &method) {
    if (!ops.get.toObject()->call({owner, Value(name)}, nullptr, &method)) return false;
    if (method.isObject() && method.toObject()->isFunction()) return true;
    ops.call("reject", {Value("Node runtime method is not callable")});
    return false;
}

bool slotValueTruthy(const Value &value, const Value &slot, const Value &apply, const Value &boolean, bool &present) {
    if (value.isObject() || value.isNull()) {
        present = value.isObject();
        return true;
    }
    if (value.isBoolean()) {
        present = value.toBoolean();
        return true;
    }
    if (value.isNumber()) {
        const double number = value.toDouble();
        present = number != 0 && !std::isnan(number);
        return true;
    }
    Value truth;
    if (!apply.toObject()->call({boolean, Value::Undefined, slot}, nullptr, &truth) || !truth.isBoolean()) return false;
    present = truth.toBoolean();
    return true;
}

struct ClassLookup : ScriptValueSlots {
    using ScriptValueSlots::ScriptValueSlots;

    bool setup() {
        return initialize() && function("boolean", boolean);
    }

    bool unpack(const Value &slot, Value &value, bool &present) const {
        if (!slot.toObject()->getArrayElement(0, &value)) return false;
        return valueTruthy(value, slot, present);
    }

    bool valueTruthy(const Value &value, const Value &slot, bool &present) const {
        return slotValueTruthy(value, slot, apply, boolean, present);
    }

    bool member(const Value &owner, const Value &ownerSlot, const char *name, Value &result) const {
        if (owner.isObject()) return readSlot(owner, Value(name), owner, result);
        // A user-defined prototype or constructor getter may return a
        // primitive. Box the property target but retain the original receiver.
        Value boxed, read;
        return apply.toObject()->call({box, Value::Undefined, ownerSlot}, nullptr, &boxed) &&
               bind.toObject()->call({Value::Undefined, boxed, Value(name)}, get.toObject(), &read) &&
               evaluate(apply, {Value::Undefined, read, Value::Undefined, ownerSlot}, "capture", result);
    }

    bool parent(const Value &prototypeSlot, Value &result) {
        Value global(se::ScriptEngine::getInstance()->getGlobalObject());
        Value ownerSlot, owner, methodSlot, method;
        if (!readSlot(global, Value("Object"), global, ownerSlot) || !ownerSlot.toObject()->getArrayElement(0, &owner)) return false;
        if (owner.isObject()) {
            if (!get.toObject()->call({owner, Value("getPrototypeOf")}, nullptr, &method)) return false;
        } else if (!member(owner, ownerSlot, "getPrototypeOf", methodSlot) || !methodSlot.toObject()->getArrayElement(0, &method)) {
            return false;
        }
        if (!method.isObject() || !method.toObject()->isFunction()) {
            failure = ComponentClassMatch::NOT_CALLABLE;
            return false;
        }
        if (owner.isObject()) return evaluate(apply, {Value::Undefined, method, owner, prototypeSlot}, "capture", result);
        Value bound;
        return apply.toObject()->call({bind, method, ownerSlot}, nullptr, &bound) &&
               evaluate(apply, {Value::Undefined, bound, Value::Undefined, prototypeSlot}, "capture", result);
    }

    Value boolean;
    ComponentClassMatch failure{ComponentClassMatch::SCRIPT_ERROR};
};
} // namespace

bool raiseComponentTypeError(const char *message) {
    if (throwRestoreTypeError.isObject()) {
        throwRestoreTypeError.toObject()->call({Value(message)}, nullptr);
    }
    return false;
}

bool raiseComponentScriptValue(const Value &slot) {
    return raiseRestoreSlot(slot, 0);
}

bool raiseComponentReferenceError(const char *message) {
    if (throwReferenceError.isObject()) {
        throwReferenceError.toObject()->call({Value(message)}, nullptr);
    }
    return false;
}

bool reportComponentWarning(const Value &diagnostics, const Value &urlSlot, unsigned id) {
    if (!diagnostics.isObject() || !urlSlot.isObject()) return raiseComponentTypeError("Native warning metadata is unavailable");
    const auto number = std::to_string(id);
    const Value prefix("Warning " + number + ", please go to ");
    const Value suffix("#" + number + " to see details.");
    se::HandleObject arguments(se::Object::createArrayObject(2));
    Value method, text;
    if (!arguments || !copyAdditionValue(urlSlot, "0", Value(arguments), "0") ||
        !arguments->defineOwnProperty("1", suffix) ||
        !addition.apply.toObject()->call({addition.concat, prefix, Value(arguments)}, nullptr, &text) ||
        !addition.get.toObject()->call({diagnostics, Value("ccWarn")}, nullptr, &method)) return false;
    if (!method.isObject() || !method.toObject()->isFunction()) return raiseComponentTypeError("Node runtime method is not callable");
    return method.toObject()->call({text}, nullptr);
}

bool runComponentCleanup(const std::function<bool()> &body, const std::function<bool()> &cleanup) {
    auto invokeBody = [&body] { return body(); };
    Value failure;
    const bool completed = captureRestoreFailure(&invokeBody, [](void *data) {
        return (*static_cast<decltype(invokeBody) *>(data))();
    }, failure);
    if (!cleanup()) return false;
    return failure.isObject() ? raiseRestoreSlot(failure, 1) : completed;
}

bool initializeComponentMount(se::Object *prototype, se::Object *nodeClass) {
    auto *engine = se::ScriptEngine::getInstance();
    engine->addBeforeCleanupHook([] {
        generatedMount.setUndefined();
        generatedUnmount.setUndefined();
        generatedRead.setUndefined();
        generatedAddition.setUndefined();
        generatedActiveSetter.setUndefined();
        nativeShellState.setUndefined();
        nativeSetActive.setUndefined();
        box.setUndefined();
        isUndefined.setUndefined();
        guardedIteratorVisit.setUndefined();
        iteratorVisitStep.setUndefined();
        captureReplacementStep.setUndefined();
        throwRestoreSlot.setUndefined();
        throwRestoreTypeError.setUndefined();
        throwReferenceError.setUndefined();
        legacyRestoreInstanceOf.setUndefined();
        legacyClassMatchers.setUndefined();
        addition = {};
        resetComponentFrameGetters();
        additionAdapters = nullptr;
        writableAdapters = nullptr;
        restoreSnapshotAdapters = nullptr;
        restoreReplacementAdapters = nullptr;
        restoreScopeEntry = nullptr;
        snapshotTypeError = nullptr;
        nodeActiveTypeError = nullptr;
    });
    // Keep the generated apply callbacks private to the Native binding.
    const auto takeCallback = [nodeClass](const char *name, Value &callback) {
        return nodeClass->getProperty(name, &callback) && callback.isObject() &&
               callback.toObject()->isFunction() && nodeClass->deleteProperty(name);
    };
    if (!initializeComponentRestoreGuards(engine) ||
        !takeCallback("_dispatchComponentAddition", generatedAddition) ||
        !takeCallback("_dispatchActiveSetter", generatedActiveSetter)) return false;
    // Object.prototype.valueOf applies ToObject, including the error for
    // nullish receivers. Bind Function.prototype.call before loading the SDK.
    Value object, objectPrototype, valueOf, call, bind, is;
    return engine->getGlobalObject()->getProperty("Object", &object) && object.isObject() &&
           object.toObject()->getProperty("prototype", &objectPrototype) && objectPrototype.isObject() &&
           objectPrototype.toObject()->getProperty("valueOf", &valueOf) && valueOf.isObject() &&
           valueOf.toObject()->getProperty("call", &call) && call.isObject() && call.toObject()->getProperty("bind", &bind) &&
           bind.isObject() && bind.toObject()->isFunction() && bind.toObject()->call({valueOf}, call.toObject(), &box) && box.isObject() &&
           object.toObject()->getProperty("is", &is) && is.isObject() &&
           bind.toObject()->call({Value::Undefined, Value::Undefined}, is.toObject(), &isUndefined) && isUndefined.isObject() &&
           initializeAdditionIntrinsics(engine->getGlobalObject(), object, objectPrototype, bind, is) &&
           prototype->getProperty("_mountComponent", &generatedMount) && generatedMount.isObject() && generatedMount.toObject()->isFunction() &&
           prototype->getProperty("_unmountComponent", &generatedUnmount) && generatedUnmount.isObject() && generatedUnmount.toObject()->isFunction() &&
           prototype->getProperty("_readComponents", &generatedRead) && generatedRead.isObject() && generatedRead.toObject()->isFunction();
}

bool visitComponentIteratorValue(void *data, bool (*visit)(void *), bool (*close)(void *)) {
    const IteratorVisit current{data, visit, close};
    const RestoreIteratorVisit restore{std::exchange(activeIteratorVisit, &current)};
    Value result;
    return guardedIteratorVisit.toObject()->call({iteratorVisitStep}, nullptr, &result) &&
           result.isBoolean() && result.toBoolean();
}

bool rememberComponentShellState(se::Object *prototype) {
    return prototype->getProperty("_shellState", &nativeShellState) && nativeShellState.isObject() && nativeShellState.toObject()->isFunction();
}

bool rememberNodeSetActive(se::Object *prototype) {
    return prototype->getProperty("setActive", &nativeSetActive) && nativeSetActive.isObject() && nativeSetActive.toObject()->isFunction();
}

void rememberComponentFrameGetter(const char *name, const Value &getter) {
    for (auto &entry : frameGetters) {
        if (entry.property == std::string_view(name)) {
            entry.installed = getter;
            return;
        }
    }
}

void resetComponentFrameGetters() {
    for (auto &entry : frameGetters) entry.installed.setUndefined();
}

namespace {
// Only inspect descriptors on ordinary objects. A fallback must still see
// the original receiver without any user getter or Proxy trap having run.
bool findFrameProperty(Value owner, const char *name, Value &descriptor) {
    while (owner.isObject()) {
        if (owner.toObject()->isProxy() || !addition.describe.toObject()->call({owner, Value(name)}, nullptr, &descriptor)) return false;
        if (descriptor.isObject()) return true;
        Value prototype;
        if (!addition.getPrototype.toObject()->call({owner}, nullptr, &prototype)) return false;
        owner = std::move(prototype);
    }
    descriptor.setUndefined();
    return true;
}

bool readFrameProperty(const Value &descriptor, const char *name, Value &value, bool &present) {
    Value own;
    if (!addition.hasOwn.toObject()->call({Value(name)}, descriptor.toObject(), &own)) return false;
    present = own.toBoolean();
    return !present || descriptor.toObject()->getProperty(name, &value);
}

bool readFrameHook(const Value &receiver, const FrameGetter &entry, bool &callable) {
    Value descriptor, method, getter;
    bool data = false;
    if (!findFrameProperty(receiver, entry.property, descriptor)) return false;
    if (descriptor.isObject()) {
        if (!readFrameProperty(descriptor, "value", method, data)) return false;
        if (!data) {
            bool hasGetter = false;
            if (!readFrameProperty(descriptor, "get", getter, hasGetter) || !hasGetter || !getter.isObject() ||
                !getter.toObject()->strictEquals(entry.installed.toObject()) ||
                !findFrameProperty(receiver, entry.method, descriptor) ||
                (descriptor.isObject() && (!readFrameProperty(descriptor, "value", method, data) || !data))) return false;
        }
    }
    callable = method.isObject() && method.toObject()->isFunction();
    return true;
}
} // namespace

bool readComponentFrameHooks(const Value &receiver, uint8_t &hooks) {
    uint8_t found = 0;
    for (const auto &entry : frameGetters) {
        bool callable = false;
        if (!entry.installed.isObject() || !readFrameHook(receiver, entry, callable)) return false;
        if (callable) found |= entry.hook;
    }
    hooks = found;
    return true;
}

bool readLiveComponentFrameHooks(const Value &receiver, uint8_t &hooks) {
    uint8_t found = 0;
    for (const auto &entry : frameGetters) {
        Value method;
        if (!addition.get.toObject()->call({receiver, Value(entry.property)}, nullptr, &method)) return false;
        if (method.isObject() && method.toObject()->isFunction()) found |= entry.hook;
    }
    hooks = found;
    return true;
}

bool resolveNamedComponent(const Value &operations, const Value &registry, const Value &nameSlot, Value &constructor, bool &found) {
    ClassLookup lookup(operations.toObject());
    Value read, result;
    return lookup.setup() && lookup.bind.toObject()->call({Value::Undefined, registry}, lookup.get.toObject(), &read) &&
           lookup.evaluate(lookup.apply, {Value::Undefined, read, Value::Undefined, nameSlot}, "capture", result) &&
           lookup.unpack(result, constructor, found);
}

bool resolveDirectComponent(const Value &operations, const Value &classes, const Value &type, const char *&name) {
    name = nullptr;
    ClassLookup lookup(operations.toObject());
    Value binding, bindingSlot, node, nodeSlot, factory, factorySlot;
    bool available = false;
    if (!lookup.setup() || !lookup.member(classes, Value::Undefined, "binding", bindingSlot) ||
        !bindingSlot.toObject()->getArrayElement(0, &binding) || !lookup.member(binding, bindingSlot, "Node", nodeSlot) ||
        !nodeSlot.toObject()->getArrayElement(0, &node) || !lookup.member(node, nodeSlot, "_createUIComponent", factorySlot) ||
        !lookup.unpack(factorySlot, factory, available)) return false;
    if (!available) return true;

    // The SDK packet owns the namespace reference. Resolve its constructors
    // live, so replacing n2d's members is still observable in lookup order.
    Value nativeNamespace;
    Value namespaceSlot;
    const auto match = [&](const char *key, bool &same) {
        const bool camera = std::string_view(key) == "Camera";
        if (!camera && !namespaceSlot.isObject() &&
            (!lookup.member(classes, Value::Undefined, "namespace", namespaceSlot) ||
             !namespaceSlot.toObject()->getArrayElement(0, &nativeNamespace))) return false;
        const auto &owner = camera ? binding : nativeNamespace;
        const auto &slot = camera ? bindingSlot : namespaceSlot;
        const char *property = camera ? "CameraComponent" : key;
        Value candidate;
        if (owner.isObject()) {
            if (!lookup.get.toObject()->call({owner, Value(property)}, nullptr, &candidate)) return false;
        } else {
            Value candidateSlot;
            if (!lookup.member(owner, slot, property, candidateSlot) || !candidateSlot.toObject()->getArrayElement(0, &candidate)) return false;
        }
        same = candidate.isObject() && type.isObject() && type.toObject()->strictEquals(candidate.toObject());
        return true;
    };
    const auto supports = [&](const char *key, bool &supported) {
        Value director, slot, capability;
        if (!lookup.member(binding, bindingSlot, "Director", slot) || !slot.toObject()->getArrayElement(0, &director)) return false;
        supported = false;
        if (director.isNull()) return true;
        if (director.isUndefined()) {
            // The slot can also hold a Symbol, which se reads as undefined.
            Value absent;
            if (!lookup.apply.toObject()->call({isUndefined, Value::Undefined, slot}, nullptr, &absent)) return false;
            if (absent.isBoolean() && absent.toBoolean()) return true;
        }
        Value capabilitySlot;
        if (!lookup.member(director, slot, key, capabilitySlot) || !capabilitySlot.toObject()->getArrayElement(0, &capability)) return false;
        supported = capability.isObject() && capability.toObject()->isFunction();
        return true;
    };

    bool same = false;
    for (const char *key : {"Camera", "Canvas", "RenderRoot2D", "UITransform"}) {
        if (!match(key, same)) return false;
        if (same) {
            name = key;
            return true;
        }
    }
    for (const auto &entry : {std::pair{"UIRenderer", "_installNativeUIQueue"}, std::pair{"Widget", "_installNativeWidgets"}}) {
        if (!match(entry.first, same)) return false;
        if (!same) continue;
        if (!supports(entry.second, available)) return false;
        if (available) {
            name = entry.first;
            return true;
        }
    }
    if (!supports("_installNativeWidgets", available)) return false;
    if (available) {
        for (const char *key : {"Button", "Toggle", "ToggleContainer"}) {
            if (!match(key, same)) return false;
            if (same) {
                name = key;
                return true;
            }
        }
    }
    for (const char *key : {"Label", "Mask", "RichText", "Graphics", "UIOpacity"}) {
        if (!match(key, same)) return false;
        if (same) {
            name = key;
            return true;
        }
    }
    return true;
}

ComponentClassMatch matchScriptComponentClass(const Value &operations, const Value &type, const Value &base) {
    using Match = ComponentClassMatch;
    ClassLookup lookup(operations.toObject());
    if (!lookup.setup()) return Match::SCRIPT_ERROR;
    Value current = type;
    Value currentSlot;
    for (;;) {
        if (current.isObject() && base.isObject() && current.toObject()->strictEquals(base.toObject())) {
            return Match::MATCH;
        }
        Value prototypeSlot, prototype, parentSlot, parent;
        bool present = false;
        if (!lookup.member(current, currentSlot, "prototype", prototypeSlot) || !lookup.unpack(prototypeSlot, prototype, present)) return Match::SCRIPT_ERROR;
        if (!present) return Match::NO_MATCH;
        if (!lookup.parent(prototypeSlot, parentSlot) || !lookup.unpack(parentSlot, parent, present)) return lookup.failure;
        if (!present) return Match::NO_MATCH;
        if (!lookup.member(parent, parentSlot, "constructor", currentSlot) || !lookup.unpack(currentSlot, current, present)) return Match::SCRIPT_ERROR;
        if (!present) return Match::NO_MATCH;
    }
}

namespace {
constexpr struct {
    const char *name;
    Component::Hook hook;
} componentMountHooks[] = {
    {"__preload", Component::PRELOAD},
    {"onLoad", Component::LOAD},
    {"onEnable", Component::ENABLE},
    {"start", Component::START},
    {"update", Component::UPDATE},
    {"lateUpdate", Component::LATE_UPDATE},
    {"onDisable", Component::DISABLE},
    {"onDestroy", Component::DESTROY},
};
} // namespace

bool readComponentMountHooks(const Value &get, const Value &component, uint8_t &hooks) {
    uint8_t found = 0;
    for (const auto &entry : componentMountHooks) {
        Value method;
        if (!get.toObject()->call({component, Value(entry.name)}, nullptr, &method)) return false;
        if (method.isObject() && method.toObject()->isFunction()) found |= entry.hook;
    }
    hooks = found;
    return true;
}

bool invokeComponentMount(const Value &operations, const Value &node, const Value &component, uint8_t hooks, bool &attached) {
    ScriptValueSlots ops(operations.toObject());
    Value method, result;
    if (!ops.function("get", ops.get) || !readMethod(ops, node, "_mountComponent", method)) return false;
    if (method.toObject()->strictEquals(generatedMount.toObject())) {
        IntrusivePtr<Node> owner(boundNode(node));
        attached = false;
        return !owner || mountComponent(owner.get(), component, hooks, attached);
    }
    // An override can return any script value. Apply ToBoolean inside the
    // VM, before crossing se's value representation.
    se::HandleObject args(se::Object::createArrayObject(2));
    if (!args || !ops.function("bind", ops.bind) || !ops.function("apply", ops.apply) ||
        !args->defineOwnProperty("0", component) || !args->defineOwnProperty("1", Value(hooks)) ||
        !ops.evaluate(ops.apply, {Value::Undefined, method, node, Value(args)}, "truth", result) || !result.isBoolean()) return false;
    attached = result.toBoolean();
    return true;
}

bool clearRestoredComponentNode(const Value &operations, const Value &state, const Value &component) {
    ScriptValueSlots ops(operations.toObject());
    Value owners, remove;
    return ops.function("get", ops.get) && state.toObject()->getProperty("restoredNodes", &owners) &&
           readMethod(ops, owners, "delete", remove) && remove.toObject()->call({component}, owners.toObject());
}

namespace {
struct ComponentCalls : ClassLookup {
    ComponentCalls(const Value &operations, bool (*raise)(const char *))
    : ClassLookup(operations.toObject()), raise(raise) {}

    bool read(const Value &owner, const char *name, Value &result) const {
        if (owner.isObject()) return get.toObject()->call({owner, Value(name)}, nullptr, &result);
        Value target;
        return box.toObject()->call({owner}, nullptr, &target) &&
               get.toObject()->call({target, Value(name), owner}, nullptr, &result);
    }

    bool propertyTruthy(const Value &owner, const char *name, bool &truthy) const {
        if (owner.isObject()) {
            Value result;
            if (!evaluate(get, {Value::Undefined, owner, Value(name), owner}, "truth", result)) return false;
            truthy = result.toBoolean();
            return true;
        }
        Value slot, value;
        return member(owner, Value::Undefined, name, slot) && unpack(slot, value, truthy);
    }

    bool invoke(const Value &owner, const Value &method, const se::ValueArray &args) const {
        if (!method.isObject() || !method.toObject()->isFunction()) return raise("Node runtime method is not callable");
        if (owner.isObject()) return method.toObject()->call(args, owner.toObject());
        se::HandleObject values(se::Object::createArrayObject(args.size()));
        if (!values) return false;
        for (uint32_t i = 0; i < args.size(); ++i) {
            if (!values->setArrayElement(i, args[i])) return false;
        }
        return apply.toObject()->call({method, owner, Value(values)}, nullptr);
    }

    bool invokeNamed(const Value &owner, const char *name, const se::ValueArray &args = {}) const {
        Value method;
        return read(owner, name, method) && invoke(owner, method, args);
    }

    bool invokeWithSlots(const Value &method, const Value &receiver, const Value &receiverSlot,
                         const Value &arguments, const char *projection, Value &result) const {
        if (!method.isObject() || !method.toObject()->isFunction()) return raise("Node runtime method is not callable");
        if (receiver.isObject()) {
            if (projection) return evaluate(apply, {Value::Undefined, method, receiver, arguments}, projection, result);
            return apply.toObject()->call({method, receiver, arguments}, nullptr);
        }
        se::HandleObject callArgs(se::Object::createArrayObject(3));
        if (!callArgs || !callArgs->defineOwnProperty("0", method) || !copyAdditionValue(receiverSlot, "0", Value(callArgs), "1") ||
            !callArgs->defineOwnProperty("2", arguments)) return false;
        if (projection) return evaluate(apply, {Value::Undefined, apply, Value::Undefined, Value(callArgs)}, projection, result);
        return apply.toObject()->call({apply, Value::Undefined, Value(callArgs)}, nullptr);
    }

    bool (*raise)(const char *);
};

bool sameComponentMethod(const Value &method, const Value &original) {
    return method.isObject() && original.isObject() && method.toObject()->strictEquals(original.toObject());
}

bool readComponentMethod(const ComponentCalls &ops, const Value &owner, const Value &ownerSlot, const char *name, Value &method) {
    if (owner.isObject()) return ops.read(owner, name, method);
    Value methodSlot;
    return ops.member(owner, ownerSlot, name, methodSlot) && methodSlot.toObject()->getArrayElement(0, &method);
}

bool readComponentState(const ComponentCalls &ops, const Value &node, int index, ComponentListResult &result,
                        const Value &nodeSlot = Value::Undefined) {
    Value method;
    if (!readComponentMethod(ops, node, nodeSlot, "_shellState", method)) return false;
    // The registered native method already converts its result through se.
    // Keep script overrides in a slot so their raw values survive.
    if (node.isObject() && sameComponentMethod(method, nativeShellState)) return method.toObject()->call({Value(index)}, node.toObject(), &result.value);
    const Value &arguments = index == 0 ? addition.stagedState : addition.cachedState;
    return ops.invokeWithSlots(method, node, nodeSlot, arguments, "capture", result.slot) &&
           result.slot.toObject()->getArrayElement(0, &result.value);
}

bool ensureComponentSlot(ComponentListResult &result) {
    if (result.slot.isObject()) return true;
    se::HandleObject slot(se::Object::createArrayObject(1));
    if (!slot || !slot->defineOwnProperty("0", result.value)) return false;
    result.slot.setObject(slot, true);
    return true;
}

bool componentStateTruthy(const ComponentCalls &ops, ComponentListResult &result, bool &truthy) {
    if (!result.slot.isObject()) {
        if (result.value.isUndefined()) {
            truthy = false;
            return true;
        }
        if ((result.value.isString() || result.value.isBigInt()) && !ensureComponentSlot(result)) return false;
    }
    return ops.valueTruthy(result.value, result.slot, truthy);
}

struct ComponentAddition : ComponentCalls {
    ComponentAddition(const NodeAdditionAdapters &adapters, const Value &node, const Value &nodeSlot)
    : ComponentCalls(restoreOperations(adapters.operations), adapters.raiseTypeError),
      adapters(adapters), node(node), nodeSlot(nodeSlot) {}

    bool readNode(const char *name, Value &slot) const {
        return member(node, nodeSlot, name, slot);
    }

    bool invokeNode(const char *name, const Value &arguments, const char *projection, Value &result) const {
        Value slot, method;
        return readNode(name, slot) && slot.toObject()->getArrayElement(0, &method) &&
               invokeWithSlots(method, node, nodeSlot, arguments, projection, result);
    }

    const NodeAdditionAdapters &adapters;
    const Value &node;
    const Value &nodeSlot;
};

bool sameComponentDeclaration(const ScriptValueSlots &ops, const Value &a, const Value &aSlot,
                              const Value &b, const Value &bSlot, bool &same);

bool makeArgumentArray(const se::ValueArray &values, Value &result) {
    se::HandleObject array(se::Object::createArrayObject(values.size()));
    if (!array) return false;
    for (size_t i = 0; i < values.size(); ++i) {
        if (!array->defineOwnProperty(std::to_string(i).c_str(), values[i])) return false;
    }
    result.setObject(array, true);
    return true;
}

bool callSlotMember(const ComponentCalls &ops, const Value &receiverSlot, const char *name,
                          const Value &arguments, const char *projection, Value &result) {
    Value receiver, methodSlot, method;
    return receiverSlot.toObject()->getArrayElement(0, &receiver) &&
           ops.member(receiver, receiverSlot, name, methodSlot) && methodSlot.toObject()->getArrayElement(0, &method) &&
           ops.invokeWithSlots(method, receiver, receiverSlot, arguments, projection, result);
}

bool isNullishSlot(const ComponentCalls &ops, const Value &value, const Value &slot, bool &nullish);
bool getComponentPrimitive(const ComponentCalls &ops, const Value &value, const Value &slot, const char *hintName, Value &primitive);

bool readSymbolMember(const ComponentCalls &ops, const Value &target, const Value &key, Value &result) {
    Value arguments;
    return makeArgumentArray({target, Value::Undefined}, arguments) && copyAdditionValue(key, "0", arguments, "1") &&
           ops.evaluate(ops.apply, {Value::Undefined, ops.get, Value::Undefined, arguments}, "capture", result);
}

bool openRestoreIterator(const ComponentCalls &ops, const Value &sourceSlot, Value &iterator) {
    Value source, target, methodSlot, method, iteratorSlot;
    if (!sourceSlot.toObject()->getArrayElement(0, &source)) return false;
    // The iterator getter observes the boxed target. The method receives the original value.
    target = source;
    if (!source.isObject() && !ops.apply.toObject()->call({box, Value::Undefined, sourceSlot}, nullptr, &target)) return false;
    if (!readSymbolMember(ops, target, addition.iteratorKey, methodSlot) ||
        !methodSlot.toObject()->getArrayElement(0, &method) ||
        !ops.invokeWithSlots(method, source, sourceSlot, addition.emptyArguments, "capture", iteratorSlot) ||
        !iteratorSlot.toObject()->getArrayElement(0, &iterator)) return false;
    return iterator.isObject() || ops.raise("Invalid Node runtime iterator");
}

bool closeRestoreIterator(const ComponentCalls &ops, const Value &iterator, bool checkResult) {
    Value methodSlot, method, returnedSlot, returned;
    bool absent = false;
    if (!ops.readSlot(iterator, Value("return"), iterator, methodSlot) || !methodSlot.toObject()->getArrayElement(0, &method) ||
        !isNullishSlot(ops, method, methodSlot, absent)) return false;
    if (absent) return true;
    if (!ops.invokeWithSlots(method, iterator, Value::Undefined, addition.emptyArguments, checkResult ? "capture" : nullptr, returnedSlot)) return false;
    if (!checkResult) return true;
    return returnedSlot.toObject()->getArrayElement(0, &returned) &&
           (returned.isObject() || ops.raise("Invalid Node runtime iterator return"));
}

bool iterateRestoredValues(const ComponentCalls &ops, const Value &source, VisitScriptIteratorValue guard,
                           void *data, bool (*visit)(void *, const Value &), uint32_t limit = 0) {
    Value iterator, next;
    if (!openRestoreIterator(ops, source, iterator) || !ops.read(iterator, "next", next)) return false;
    if (!next.isObject() || !next.toObject()->isFunction()) return ops.raise("Node runtime method is not callable");
    for (uint32_t index = 0;; ++index) {
        Value step, item;
        bool done = false;
        if (!next.toObject()->call({}, iterator.toObject(), &step)) return false;
        if (!step.isObject()) return ops.raise("Invalid Node runtime iterator result");
        if (!ops.propertyTruthy(step, "done", done)) return false;
        if (done) return true;
        if (!ops.readSlot(step, Value("value"), step, item)) return false;
        struct Visit {
            const ComponentCalls &ops;
            const Value &iterator;
            const Value &item;
            void *data;
            bool (*visit)(void *, const Value &);
        } current{ops, iterator, item, data, visit};
        if (!guard(&current, [](void *opaque) {
                auto &value = *static_cast<Visit *>(opaque);
                return value.visit(value.data, value.item);
            }, [](void *opaque) {
                auto &value = *static_cast<Visit *>(opaque);
                return closeRestoreIterator(value.ops, value.iterator, false);
            })) return false;
        if (limit != 0 && index + 1 == limit) return closeRestoreIterator(ops, iterator, true);
    }
}

bool reportUnknownComponent(const ComponentAddition &ops, const Value &setup, const Value &name) {
    Value frame, active;
    if (!ops.readSlot(ops.adapters.legacy, Value("_RF"), ops.adapters.legacy, frame) ||
        !callSlotMember(ops, frame, "peek", addition.emptyArguments, "truth", active)) return false;
    if (!active.toBoolean()) return true;
    Value report, arguments, ignored;
    return ops.read(setup, "errorID", report) && makeArgumentArray({Value(3808), Value::Undefined}, arguments) &&
           copyAdditionValue(name, "0", arguments, "1") &&
           ops.invokeWithSlots(report, Value::Undefined, addition.undefinedArgument, arguments, nullptr, ignored);
}

bool formatDebugDiagnostic(const ComponentAddition &ops, const Value &setup, const Value &name, Value &message) {
    Value helpers, helpersSlot, formatter, formatterSlot, original, originalSlot, arguments;
    bool useOriginal = false;
    if (!ops.readSlot(ops.adapters.legacy, Value("js"), ops.adapters.legacy, helpersSlot) ||
        !helpersSlot.toObject()->getArrayElement(0, &helpers) || !ops.member(helpers, helpersSlot, "formatStr", formatterSlot) ||
        !formatterSlot.toObject()->getArrayElement(0, &formatter) || !ops.readSlot(setup, Value("format"), setup, originalSlot) ||
        !originalSlot.toObject()->getArrayElement(0, &original) ||
        !sameComponentDeclaration(ops, formatter, formatterSlot, original, originalSlot, useOriginal)) return false;
    if (!useOriginal) {
        Value applyArguments;
        return makeArgumentArray({Value::Undefined, Value::Undefined}, arguments) &&
               copyAdditionValue(message, "0", arguments, "0") && copyAdditionValue(name, "0", arguments, "1") &&
               makeArgumentArray({Value::Null, arguments}, applyArguments) &&
               callSlotMember(ops, formatterSlot, "apply", applyArguments, "capture", message);
    }

    se::HandleObject pattern(se::Object::createObjectWithConstructor(addition.regexp.toObject(), {Value("%s")}));
    Value patternSlot, matches;
    if (!pattern || !makeArgumentArray({Value(pattern)}, patternSlot) ||
        !callSlotMember(ops, patternSlot, "test", message, "truth", matches)) return false;
    if (matches.toBoolean()) {
        return makeArgumentArray({Value(pattern), Value::Undefined}, arguments) &&
               copyAdditionValue(name, "0", arguments, "1") &&
               callSlotMember(ops, message, "replace", arguments, "capture", message);
    }
    const Value empty("");
    Value text, primitive, receiver;
    // Addition uses the default hint before the literal space makes the result a string.
    return message.toObject()->getArrayElement(0, &text) && getComponentPrimitive(ops, text, message, "default", primitive) &&
           makeArgumentArray({empty}, receiver) && makeArgumentArray({Value::Undefined, Value(" "), Value::Undefined}, arguments) &&
           copyAdditionValue(primitive, "0", arguments, "0") && copyAdditionValue(name, "0", arguments, "2") &&
           ops.invokeWithSlots(addition.concat, empty, receiver, arguments, "capture", message);
}

bool buildDebugDiagnostic(const ComponentAddition &ops, const Value &setup, int code, const Value *name, Value &message) {
    Value map, mapSlot, truthy;
    if (!ops.readSlot(setup, Value("debugInfos"), setup, mapSlot) || !mapSlot.toObject()->getArrayElement(0, &map) ||
        !ops.member(map, mapSlot, std::to_string(code).c_str(), message) ||
        !ops.apply.toObject()->call({ops.boolean, Value::Undefined, message}, nullptr, &truthy)) return false;
    if (!truthy.toBoolean() && !makeArgumentArray({Value("unknown id")}, message)) return false;
    return !name || formatDebugDiagnostic(ops, setup, *name, message);
}

bool buildReleaseDiagnostic(const ComponentAddition &ops, const Value &setup, int code, const Value *name, Value &message) {
    const auto id = std::to_string(code);
    const auto prefix = "Error " + id + ", please go to https://github.com/cocos/cocos-engine/blob/";
    const auto suffix = "/EngineErrorMap.md#" + id + " to see details.";
    Value beginning, version, terms;
    if (!makeArgumentArray({Value(prefix)}, beginning) || !ops.readSlot(setup, Value("version"), setup, version) ||
        !makeArgumentArray({Value::Undefined, Value(suffix)}, terms) || !copyAdditionValue(version, "0", terms, "0") ||
        !ops.invokeWithSlots(addition.concat, Value(prefix), beginning, terms, "capture", message)) return false;
    if (!name) return true;

    Value argumentList, joinReceiver, separator, rendered, base;
    return makeArgumentArray({Value::Undefined}, argumentList) && copyAdditionValue(*name, "0", argumentList, "0") &&
           makeArgumentArray({argumentList}, joinReceiver) && makeArgumentArray({Value(", ")}, separator) &&
           callSlotMember(ops, joinReceiver, "join", separator, "capture", rendered) &&
           makeArgumentArray({Value(" Arguments: "), Value::Undefined}, terms) && copyAdditionValue(rendered, "0", terms, "1") &&
           message.toObject()->getArrayElement(0, &base) &&
           ops.invokeWithSlots(addition.concat, base, message, terms, "capture", message);
}

bool throwAdditionException(const ComponentAddition &ops, const char *name, const Value &message) {
    Value factory, exception;
    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    if (!ops.read(global, name, factory) ||
        !ops.invokeWithSlots(factory, Value::Undefined, addition.undefinedArgument, message, "capture", exception)) return false;
    return ops.adapters.throwDiagnostic(exception);
}

bool constructDiagnostic(const ComponentCalls &ops, const char *name, const Value &message, Value &exception) {
    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    Value constructor, arguments;
    return ops.member(global, Value::Undefined, name, constructor) &&
           makeArgumentArray({Value::Undefined, message, Value::Undefined}, arguments) &&
           copyAdditionValue(constructor, "0", arguments, "0") && copyAdditionValue(constructor, "0", arguments, "2") &&
           ops.evaluate(ops.apply, {Value::Undefined, addition.construct, Value::Undefined, arguments}, "capture", exception);
}

bool nodeAdditionError(const ComponentAddition &ops, const Value &setup, int code, const Value *name = nullptr) {
    bool debug = false;
    Value message;
    return (!name || reportUnknownComponent(ops, setup, *name)) && ops.propertyTruthy(setup, "debug", debug) &&
           (debug ? buildDebugDiagnostic(ops, setup, code, name, message) : buildReleaseDiagnostic(ops, setup, code, name, message)) &&
           throwAdditionException(ops, "TypeError", message);
}

bool checkEditorNodeState(const ComponentAddition &ops) {
    Value arguments, converted, flags;
    if (!ops.readNode("_objFlags", arguments) ||
        !ops.apply.toObject()->call({addition.int32ArrayOf, Value::Undefined, arguments}, nullptr, &converted) ||
        !ops.read(converted, "0", flags) || !flags.isNumber()) return false;
    if ((flags.toInt32() & static_cast<int32_t>(CCObject::Flags::DESTROYING)) == 0) return true;
    return makeArgumentArray({Value("isDestroying")}, arguments) && throwAdditionException(ops, "Error", arguments);
}

bool checkEditorComponentType(const ComponentAddition &ops, const Value &type) {
    bool restricted = false;
    if (!ops.propertyTruthy(type, "_disallowMultiple", restricted)) return false;
    if (!restricted) return true;
    Value arguments, ignored;
    return makeArgumentArray({type}, arguments) && ops.invokeNode("_checkMultipleComp", arguments, nullptr, ignored);
}

bool addRequiredComponent(const ComponentAddition &ops, const Value &type) {
    Value found, ignored;
    return ops.invokeNode("getComponent", type, "truth", found) &&
           (found.toBoolean() || ops.invokeNode("addComponent", type, nullptr, ignored));
}

bool addRequiredComponentCallback(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 4 || !args[0].isObject() || !args[3].isObject() || !additionAdapters) return false;
    Value arguments, node, type;
    if (!args[0].toObject()->getArrayElement(0, &node)) return false;
    ComponentAddition ops(*additionAdapters, node, args[0]);
    return ops.setup() && args[3].toObject()->getArrayElement(2, &arguments) && arguments.isObject() &&
           copyFirstArgument(arguments, type) && addRequiredComponent(ops, type);
}
SE_BIND_FUNC(addRequiredComponentCallback)

bool makeComponentTrap(const Value &callback, const Value &captures, bool project, Value &trap) {
    Value reader, bound;
    const se::ValueArray bindArgs{Value::Undefined, captures};
    if (!addition.create.toObject()->call({Value::Null}, nullptr, &reader) ||
        !addition.bind.toObject()->call(bindArgs, callback.toObject(), &bound) ||
        !reader.toObject()->defineOwnProperty("apply", bound)) return false;
    // The inner trap keeps the outer receiver and argument array in the VM.
    se::HandleObject invoke(se::Object::createObjectWithConstructor(addition.proxy.toObject(), {addition.unaryTarget, reader}));
    if (!invoke) return false;
    trap.setObject(invoke, true);
    if (project) {
        se::HandleObject projection(se::Object::createObjectWithConstructor(addition.proxy.toObject(), {trap, addition.resultProjection}));
        if (!projection) return false;
        trap.setObject(projection, true);
    }
    return true;
}

bool bindComponentCallback(const Value &callback, const Value &captures, const Value &target, Value &result, bool project) {
    Value handler, trap;
    if (!addition.create.toObject()->call({Value::Null}, nullptr, &handler) || !makeComponentTrap(callback, captures, project, trap) ||
        !handler.toObject()->defineOwnProperty("apply", trap)) return false;
    se::HandleObject proxy(se::Object::createObjectWithConstructor(addition.proxy.toObject(), {target, handler}));
    if (!proxy) return false;
    result.setObject(proxy, true);
    return true;
}

bool createComponentCallback(const Value &callback, const Value &captures, const char *name, Value &result, uint32_t length = 1, bool project = false) {
    Value target;
    return addition.bind.toObject()->call({Value::Undefined}, addition.unaryTarget.toObject(), &target) &&
           target.toObject()->defineOwnProperty("name", Value(name), false, false, true) &&
           (length == 1 || target.toObject()->defineOwnProperty("length", Value(length), false, false, true)) &&
           bindComponentCallback(callback, captures, target, result, project);
}

bool addRequiredComponents(const ComponentAddition &ops, const Value &type) {
    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    Value required, value, array, method, isArray;
    bool present = false;
    if (!ops.member(type, Value::Undefined, "_requireComponent", required) || !ops.unpack(required, value, present)) return false;
    if (!present) return true;
    Value arraySlot, methodSlot;
    if (!ops.member(global, Value::Undefined, "Array", arraySlot) || !arraySlot.toObject()->getArrayElement(0, &array) ||
        !ops.member(array, arraySlot, "isArray", methodSlot) || !methodSlot.toObject()->getArrayElement(0, &method) ||
        !ops.invokeWithSlots(method, array, arraySlot, required, "truth", isArray)) return false;
    if (!isArray.toBoolean()) return addRequiredComponent(ops, required);
    se::HandleObject functions(se::Object::createPlainObject());
    se::HandleObject arguments(se::Object::createArrayObject(1));
    Value callback, wrapped, ignored;
    return functions && arguments && functions->defineFunction("required", _SE(addRequiredComponentCallback)) &&
           functions->getProperty("required", &callback) && createComponentCallback(callback, ops.nodeSlot, "", wrapped) &&
           arguments->defineOwnProperty("0", wrapped) && ops.member(value, required, "forEach", methodSlot) &&
           methodSlot.toObject()->getArrayElement(0, &method) &&
           ops.invokeWithSlots(method, value, required, Value(arguments), nullptr, ignored);
}

bool registerEditorComponent(const ComponentAddition &ops, const Value &setup, const Value &component,
                             const Value &componentSlot) {
    Value apiSlot, api, nodeTypeSlot, componentTypeSlot, ignored;
    bool available = false;
    if (!ops.readSlot(setup, Value("editorAPI"), setup, apiSlot) || !apiSlot.toObject()->getArrayElement(0, &api) ||
        !ops.member(api, apiSlot, "Node", nodeTypeSlot) || !ops.unpack(nodeTypeSlot, ignored, available)) return false;
    if (!available) return true;
    if (!ops.member(api, apiSlot, "Component", componentTypeSlot) || !ops.unpack(componentTypeSlot, ignored, available)) return false;
    if (!available) return true;

    Value id, registered, arguments;
    if (!ops.readNode("_id", id) || !callSlotMember(ops, nodeTypeSlot, "getNode", id, "truth", registered)) return false;
    return !registered.toBoolean() || (ops.member(component, componentSlot, "_id", id) &&
           makeArgumentArray({Value::Undefined, Value::Undefined}, arguments) &&
           copyAdditionValue(componentSlot, "0", arguments, "1") && copyAdditionValue(id, "0", arguments, "0") &&
           callSlotMember(ops, componentTypeSlot, "add", arguments, nullptr, ignored));
}

bool notifyAddedComponent(const ComponentAddition &ops, const Value &setup, const Value &component,
                          const Value &componentSlot, const char *direct, bool editor) {
    if (direct && std::string_view(direct) == "Canvas") {
        Value native, ignored;
        if (!ops.member(component, componentSlot, "_native", native) ||
            !callSlotMember(ops, native, "ensureRenderRoot", addition.emptyArguments, nullptr, ignored)) return false;
    }
    if (editor && !registerEditorComponent(ops, setup, component, componentSlot)) return false;
    if (ops.node.isObject() && component.isObject()) {
        if (!ops.invokeNamed(ops.node, "emit", {Value("component-added"), component})) return false;
    } else {
        Value arguments, ignored;
        if (!makeArgumentArray({Value("component-added"), Value::Undefined}, arguments) ||
            !copyAdditionValue(componentSlot, "0", arguments, "1") ||
            !ops.invokeNode("emit", arguments, nullptr, ignored)) return false;
    }
    Value activeSlot, activeValue;
    bool active = false, reset = false;
    if (!ops.readNode("_activeInHierarchy", activeSlot) || !ops.unpack(activeSlot, activeValue, active)) return false;
    if (active) {
        Value director, activator, method, ignored;
        if (!ops.read(ops.adapters.legacy, "director", director) || !ops.read(director, "_nodeActivator", activator) ||
            !ops.read(activator, "activateComp", method) ||
            !ops.invokeWithSlots(method, activator, Value::Undefined, componentSlot, nullptr, ignored)) return false;
    }
    if (!ops.propertyTruthy(setup, "editorNotInPreview", reset)) return false;
    if (!reset) return true;
    Value method, slot, absent;
    if (!ops.member(component, componentSlot, "resetInEditor", slot) || !slot.toObject()->getArrayElement(0, &method)) return false;
    if (method.isNull()) return true;
    if (method.isUndefined()) {
        if (!ops.apply.toObject()->call({isUndefined, Value::Undefined, slot}, nullptr, &absent)) return false;
        if (absent.toBoolean()) return true;
    }
    return ops.invokeWithSlots(method, component, componentSlot, addition.emptyArguments, nullptr, absent);
}

bool addNodeComponent(const ComponentAddition &ops, const Value &setup,
                      const Value &slot, bool editor, Value &result) {
    const auto &operations = restoreOperations(ops.adapters.operations);
    Value type;
    bool present = false;
    if ((editor && !checkEditorNodeState(ops)) || !ops.unpack(slot, type, present)) return false;
    if (type.isString()) {
        if (!resolveNamedComponent(operations, ops.adapters.registry, slot, type, present)) return false;
        if (!present) return nodeAdditionError(ops, setup, 3807, &slot);
    } else if (!present) {
        return nodeAdditionError(ops, setup, 3804);
    }
    if (!type.isObject() || !type.toObject()->isFunction()) return nodeAdditionError(ops, setup, 3809);
    if (!validateScriptComponentBase(ops.adapters.classes, operations, type,
                                     DIRECT_COMPONENT_TYPES, std::size(DIRECT_COMPONENT_TYPES))) return false;
    Value base;
    if (!ops.read(setup, "component", base)) return false;
    using Match = ComponentClassMatch;
    switch (matchScriptComponentClass(operations, type, base)) {
        case Match::NO_MATCH: return nodeAdditionError(ops, setup, 3810);
        case Match::NOT_CALLABLE: return ops.adapters.raiseTypeError("Node runtime method is not callable");
        case Match::SCRIPT_ERROR: return false;
        case Match::MATCH: break;
    }
    const char *direct = nullptr;
    if (!resolveDirectComponent(operations, ops.adapters.classes, type, direct)) return false;
    if (!direct) {
        Value namespaceObject, sprite;
        if (!ops.read(ops.adapters.classes, "namespace", namespaceObject) ||
            !ops.read(namespaceObject, "Sprite", sprite)) return false;
        if (!sprite.isObject() || !type.toObject()->strictEquals(sprite.toObject())) {
            return ops.adapters.raiseTypeError("User-defined or unsupported components cannot be attached on this native runtime");
        }
    }
    if ((editor && !checkEditorComponentType(ops, type)) || !addRequiredComponents(ops, type)) return false;
    Value instanceSlot, instance, intrinsics;
    if (direct) {
        const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
        Value binding, bindingSlot, owner, ownerSlot, method, methodSlot;
        se::HandleObject args(se::Object::createArrayObject(1));
        if (!args || !args->defineOwnProperty("0", Value(direct)) ||
            !ops.member(global, Value::Undefined, "jsb", bindingSlot) || !bindingSlot.toObject()->getArrayElement(0, &binding) ||
            !ops.member(binding, bindingSlot, "Node", ownerSlot) || !ownerSlot.toObject()->getArrayElement(0, &owner) ||
            !ops.member(owner, ownerSlot, "_createUIComponent", methodSlot) || !methodSlot.toObject()->getArrayElement(0, &method) ||
            !ops.invokeWithSlots(method, owner, ownerSlot, Value(args), "capture", instanceSlot) ||
            !instanceSlot.toObject()->getArrayElement(0, &instance)) return false;
    } else {
        // Sprite uses the generated constructor and its existing wrapper
        // initialization rather than the general UI factory.
        se::HandleObject created(se::Object::createObjectWithConstructor(type.toObject()));
        if (!created) return false;
        instance.setObject(created, true);
    }
    if (!ops.read(setup, "queryIntrinsics", intrinsics) ||
        (!instanceSlot.isObject() && !makeArgumentArray({instance}, instanceSlot))) return false;
    bool matches = false;
    if (intrinsics.isObject() && instance.isObject()) {
        if (!matchesComponentInstance(intrinsics, instanceSlot, type, matches)) return false;
    } else {
        Value legacyMatch;
        if (!legacyRestoreInstanceOf.toObject()->call({instanceSlot, type}, nullptr, &legacyMatch)) return false;
        matches = legacyMatch.toBoolean();
    }
    if (!matches) {
        Value message, exception;
        return makeArgumentArray({Value("Component constructor returned a different type")}, message) &&
               constructDiagnostic(ops, "TypeError", message, exception) && ops.adapters.throwDiagnostic(exception);
    }
    if (!ops.adapters.commitMount(ops.node, ops.nodeSlot, instanceSlot) ||
        !notifyAddedComponent(ops, setup, instance, instanceSlot, direct, editor)) return false;
    result = instance;
    return true;
}

} // namespace

bool dispatchNodeActiveSetter(const Value &operations, const Value &invocation) {
    if (!operations.isObject() || !invocation.isObject()) return false;
    ComponentCalls ops(operations, nodeActiveTypeError);
    Value receiver, receiverSlot, method, arguments, input, value, ignored;
    if (!invocation.toObject()->getArrayElement(1, &receiver)) return false;
    if (receiver.isObject()) {
        if (!addition.get.toObject()->call({receiver, Value("setActive")}, nullptr, &method)) return false;
    } else {
        Value methodSlot;
        bool nullish = false;
        if (!ops.setup() || !makeArgumentArray({Value::Undefined}, receiverSlot) || !copyAdditionValue(invocation, "1", receiverSlot, "0") ||
            !isNullishSlot(ops, receiver, receiverSlot, nullish)) return false;
        if (nullish) {
            return ops.raise(receiver.isNull() ? "Cannot read properties of null (reading 'setActive')"
                                               : "Cannot read properties of undefined (reading 'setActive')");
        }
        if (!ops.member(receiver, receiverSlot, "setActive", methodSlot) || !methodSlot.toObject()->getArrayElement(0, &method)) return false;
    }
    if (!method.isObject() || !method.toObject()->isFunction()) return ops.raise("this.setActive is not a function");
    bool enabled = false;
    if (!invocation.toObject()->getArrayElement(2, &arguments) || !arguments.isObject() || !copyFirstArgument(arguments, input) ||
        !input.toObject()->getArrayElement(0, &value) || !slotValueTruthy(value, input, addition.apply, addition.boolean, enabled)) return false;
    if (receiver.isObject()) {
        auto *node = sameComponentMethod(method, nativeSetActive) ? boundNode(receiver) : nullptr;
        if (node) {
            node->setActive(enabled);
            return true;
        }
        return method.toObject()->call({Value(enabled)}, receiver.toObject());
    }
    return makeArgumentArray({Value(enabled)}, arguments) && ops.invokeWithSlots(method, receiver, receiverSlot, arguments, nullptr, ignored);
}

namespace {

bool readAdditionDescriptor(const Value &descriptor, Value &method) {
    if (!descriptor.isObject()) return true;
    Value own;
    return addition.hasOwn.toObject()->call({Value("value")}, descriptor.toObject(), &own) &&
           (!own.toBoolean() || descriptor.toObject()->getProperty("value", &method));
}

bool readReplaceableNodeMethod(const Value &prototype, const Value &descriptors, const Value &name, Value &actual, bool &replaceable) {
    Value expected, previous, current, configurable;
    if (!addition.get.toObject()->call({descriptors, name}, nullptr, &expected)) return false;
    if (!expected.isObject()) return true;
    if (!addition.describe.toObject()->call({prototype, name}, nullptr, &actual) ||
        !readAdditionDescriptor(expected, previous) || !readAdditionDescriptor(actual, current)) return false;
    if (!sameComponentMethod(previous, current)) return true;
    if (!actual.toObject()->getProperty("configurable", &configurable)) return false;
    replaceable = configurable.toBoolean();
    return true;
}
} // namespace

bool dispatchNodeComponentAddition(const Value &setup, const Value &invocation, Value &result) {
    if (!invocation.isObject() || !additionAdapters) return false;
    Value node;
    if (!invocation.toObject()->getArrayElement(1, &node)) return false;
    const auto &adapters = *additionAdapters;
    Value nodeSlot;
    if (node.isObject()) {
        if (!makeArgumentArray({node}, nodeSlot)) return false;
    } else if (!makeArgumentArray({Value::Undefined}, nodeSlot) || !copyAdditionValue(invocation, "1", nodeSlot, "0")) return false;
    ComponentAddition ops(adapters, node, nodeSlot);
    bool editor = false;
    if (!ops.setup() || !ops.propertyTruthy(setup, "editor", editor)) return false;
    Value arguments, slot;
    return invocation.toObject()->getArrayElement(2, &arguments) && arguments.isObject() && copyFirstArgument(arguments, slot) &&
           addNodeComponent(ops, setup, slot, editor, result);
}

bool installNodeActiveSetter(const Value &prototype, const Value &descriptors, const Value &operations,
                             bool (*raiseTypeError)(const char *)) {
    const Value name("active");
    Value expected, actual, original, current, configurable;
    if (!addition.get.toObject()->call({descriptors, name}, nullptr, &expected) ||
        !addition.describe.toObject()->call({prototype, name}, nullptr, &actual)) return false;
    if (!expected.isObject() || !actual.isObject()) return true;
    if (!expected.toObject()->getProperty("set", &original) || !actual.toObject()->getProperty("set", &current) ||
        !actual.toObject()->getProperty("configurable", &configurable)) return false;
    if (!sameComponentMethod(original, current) || !configurable.toBoolean()) return true;
    Value replacement, installed;
    nodeActiveTypeError = raiseTypeError;
    return createComponentCallback(generatedActiveSetter, operations, "set", replacement) &&
           actual.toObject()->defineOwnProperty("set", replacement) &&
           addition.define.toObject()->call({prototype, name, actual}, nullptr, &installed) && installed.toBoolean();
}

bool installNodeComponentAddition(const Value &prototype, const Value &descriptors, const Value &setup,
                                  const NodeAdditionAdapters &adapters) {
    const Value name("addComponent");
    Value actual;
    bool replaceable = false;
    if (!readReplaceableNodeMethod(prototype, descriptors, name, actual, replaceable)) return false;
    if (!replaceable) return true;
    Value replacement, installed;
    if (!createComponentCallback(generatedAddition, setup, "addComponent", replacement) ||
        !actual.toObject()->defineOwnProperty("value", replacement)) return false;
    additionAdapters = &adapters;
    return addition.define.toObject()->call({prototype, name, actual}, nullptr, &installed) && installed.toBoolean();
}

namespace {
bool sameComponentDeclaration(const ScriptValueSlots &ops, const Value &a, const Value &aSlot,
                              const Value &b, const Value &bSlot, bool &same) {
    if (a.isObject() || b.isObject()) {
        same = a.isObject() && b.isObject() && a.toObject()->strictEquals(b.toObject());
        return true;
    }
    if (a.isNumber() && b.isNumber()) {
        same = a.toDouble() == b.toDouble();
        return true;
    }
    Value value;
    se::HandleObject both(se::Object::createArrayObject(2));
    if (!both || !copyAdditionValue(aSlot, "0", Value(both), "0") || !copyAdditionValue(bSlot, "0", Value(both), "1") ||
        !ops.apply.toObject()->call({addition.sameValue, Value::Undefined, Value(both)}, nullptr, &value)) return false;
    same = value.toBoolean();
    return true;
}

bool runComponentRestore(const ComponentCalls &ops, const ComponentRestoreAdapters &adapters, const Value &component, const Value &componentSlot,
                         const Value &type, const Value &typeSlot) {
    Value prototype, prototypeSlot, method, methodSlot, invoker, invokerSlot;
    if (!ops.member(type, typeSlot, "prototype", prototypeSlot) || !prototypeSlot.toObject()->getArrayElement(0, &prototype) ||
        !ops.member(prototype, prototypeSlot, "_restoreNativeProperties", methodSlot) || !methodSlot.toObject()->getArrayElement(0, &method) ||
        !ops.member(method, methodSlot, "call", invokerSlot) || !invokerSlot.toObject()->getArrayElement(0, &invoker)) return false;
    Value ignored;
    if (sameComponentMethod(invoker, adapters.call)) return ops.invokeWithSlots(method, component, componentSlot, addition.emptyArguments, nullptr, ignored);
    return ops.invokeWithSlots(invoker, method, methodSlot, componentSlot, nullptr, ignored);
}

bool useComponentRestore(const ComponentCalls &ops, const ComponentRestoreAdapters &adapters,
                         const Value &type, const Value &typeSlot, bool &restore) {
    const Value &classes = adapters.classes.isObject() ? adapters.classes : adapters.restore;
    for (const char *name : {"Sprite", "Label", "Graphics", "RichText", "Camera", "UIRenderer"}) {
        const std::string_view kind(name);
        const bool camera = kind == "Camera";
        Value owner, ownerSlot, candidate, candidateSlot;
        bool same = false;
        const char *property = camera ? "CameraComponent" : name;
        if (!ops.member(classes, Value::Undefined, camera ? "binding" : "namespace", ownerSlot) ||
            !ownerSlot.toObject()->getArrayElement(0, &owner)) return false;
        // Primitive candidates cannot compare equal to an object declaration.
        if (type.isObject() && owner.isObject()) {
            if (!ops.read(owner, property, candidate)) return false;
        } else if (!ops.member(owner, ownerSlot, property, candidateSlot) || !candidateSlot.toObject()->getArrayElement(0, &candidate)) {
            return false;
        }
        if (!sameComponentDeclaration(ops, type, typeSlot, candidate, candidateSlot, same)) return false;
        if (!same) continue;
        if (kind != "UIRenderer") {
            restore = true;
            return true;
        }
        Value method, direct;
        if (!ops.read(adapters.restore, "direct", method) ||
            !ops.invokeWithSlots(method, Value::Undefined, addition.undefinedArgument, typeSlot, "truth", direct)) return false;
        restore = direct.toBoolean();
        return true;
    }
    return true;
}

bool rejectRestoredComponent(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 4 || !args[0].isObject() || !args[3].isObject()) return false;
    auto *captures = args[0].toObject();
    Value node, nodeSlot, operations, restore, arguments;
    if (!captures->getArrayElement(0, &node) || !captures->getArrayElement(1, &operations) || !operations.isObject() ||
        !captures->getArrayElement(2, &restore) || !captures->getArrayElement(3, &nodeSlot) ||
        !args[3].toObject()->getArrayElement(2, &arguments) || !arguments.isObject()) return false;
    ClassLookup ops(operations.toObject());
    Value constructor, componentSlot;
    if (!ops.setup() || !ops.get.toObject()->call({restore, Value("component")}, nullptr, &constructor)) return false;
    if (!constructor.isObject()) return true;
    bool matches = false;
    if (!copyFirstArgument(arguments, componentSlot)) return false;
    if (operations.toObject()->strictEquals(addition.restoreOperations.toObject())) {
        Value matched;
        if (!legacyRestoreInstanceOf.toObject()->call({componentSlot, constructor}, nullptr, &matched) || !matched.isBoolean()) return false;
        matches = matched.toBoolean();
    } else if (!matchesComponentInstance(operations, componentSlot, constructor, matches)) {
        return false;
    }
    if (!matches) {
        state.rval().setBoolean(true);
        return true;
    }

    Value component, ownerSlot, owner;
    bool attached = false;
    if (!componentSlot.toObject()->getArrayElement(0, &component) || !ops.member(component, componentSlot, "node", ownerSlot) ||
        !ops.unpack(ownerSlot, owner, attached)) return false;
    if (attached && (!ops.member(component, componentSlot, "node", ownerSlot) || !ownerSlot.toObject()->getArrayElement(0, &owner))) return false;
    bool same = false;
    if (attached && !sameComponentDeclaration(ops, owner, ownerSlot, node, nodeSlot, same)) return false;
    state.rval().setBoolean(attached && !same);
    return true;
}
SE_BIND_FUNC(rejectRestoredComponent)

bool createRestoredComponentValidator(const Value &node, const Value &nodeSlot, const ComponentReplacementAdapters &adapters, Value &validator) {
    se::HandleObject functions(se::Object::createPlainObject());
    se::HandleObject captures(se::Object::createArrayObject(4));
    Value callback;
    return functions && captures && captures->defineOwnProperty("0", node) &&
           captures->defineOwnProperty("1", restoreOperations(adapters.mount.operations)) && captures->defineOwnProperty("2", adapters.mount.restore) &&
           captures->defineOwnProperty("3", nodeSlot) &&
           functions->defineFunction("reject", _SE(rejectRestoredComponent)) && functions->getProperty("reject", &callback) &&
           createComponentCallback(callback, Value(captures), "", validator);
}

bool raiseRestoreDiagnostic(const ComponentCalls &ops, const Value &node, const char *prefix, const Value &nodeSlot = Value::Undefined) {
    const Value beginning(prefix);
    Value nameSlot, name, primitive, receiver, message, exception;
    return ops.member(node, nodeSlot, "name", nameSlot) && nameSlot.toObject()->getArrayElement(0, &name) &&
           getComponentPrimitive(ops, name, nameSlot, "default", primitive) && makeArgumentArray({beginning}, receiver) &&
           ops.invokeWithSlots(addition.concat, beginning, receiver, primitive, "capture", message) &&
           constructDiagnostic(ops, "Error", message, exception) &&
           raiseRestoreSlot(exception, 0);
}

bool readRestoredComponentHooks(const ComponentCalls &ops, const ComponentRestoreAdapters &adapters, const Value &component,
                                const Value &componentSlot, uint8_t &hooks) {
    if (component.isObject()) return readComponentMountHooks(adapters.getHook, component, hooks);
    for (const auto &entry : componentMountHooks) {
        Value slot, method;
        if (!ops.member(component, componentSlot, entry.name, slot) || !slot.toObject()->getArrayElement(0, &method)) return false;
        if (method.isObject() && method.toObject()->isFunction()) hooks |= entry.hook;
    }
    return true;
}

bool mountRestoredComponentValue(const ComponentCalls &ops, const Value &node, const Value &nodeSlot,
                                 const Value &component, const Value &componentSlot, uint8_t hooks, bool &attached) {
    if (node.isObject() && component.isObject()) return invokeComponentMount(Value(ops.packet), node, component, hooks, attached);

    Value arguments, methodSlot, method, truth;
    if (!makeArgumentArray({Value::Undefined, Value(hooks)}, arguments) || !copyAdditionValue(componentSlot, "0", arguments, "0") ||
        !ops.member(node, nodeSlot, "_mountComponent", methodSlot) || !methodSlot.toObject()->getArrayElement(0, &method) ||
        !ops.invokeWithSlots(method, node, nodeSlot, arguments, "truth", truth)) return false;
    attached = truth.toBoolean();
    return true;
}
} // namespace

bool mountRestoredComponent(const Value &node, const Value &componentSlot, const ComponentRestoreAdapters &adapters, const Value &nodeSlot) {
    ComponentCalls ops(restoreOperations(adapters.operations), adapters.raiseTypeError);
    Value component, typeSlot, type, method, ignored;
    if (!ops.setup() || !componentSlot.toObject()->getArrayElement(0, &component) || !ops.member(component, componentSlot, "constructor", typeSlot) ||
        !ops.read(adapters.restore, "assert", method) ||
        !ops.invokeWithSlots(method, Value::Undefined, addition.undefinedArgument, typeSlot, nullptr, ignored) ||
        !ops.member(component, componentSlot, "constructor", typeSlot) || !typeSlot.toObject()->getArrayElement(0, &type)) return false;
    bool restore = false;
    if (!useComponentRestore(ops, adapters, type, typeSlot, restore)) return false;
    uint8_t hooks = 0;
    if (restore) {
        if (!runComponentRestore(ops, adapters, component, componentSlot, type, typeSlot)) return false;
    } else {
        Value direct;
        if (!ops.member(component, componentSlot, "constructor", typeSlot) ||
            !ops.read(adapters.restore, "direct", method) ||
            !ops.invokeWithSlots(method, Value::Undefined, addition.undefinedArgument, typeSlot, "truth", direct) ||
            (!direct.toBoolean() && !readRestoredComponentHooks(ops, adapters, component, componentSlot, hooks))) return false;
    }
    bool attached = false;
    if (!mountRestoredComponentValue(ops, node, nodeSlot, component, componentSlot, hooks, attached)) return false;
    if (!attached) return raiseRestoreDiagnostic(ops, node, "Cannot mount component on ", nodeSlot);

    Value owners;
    return ops.member(adapters.state, Value::Undefined, "restoredNodes", owners) &&
           callSlotMember(ops, owners, "delete", componentSlot, nullptr, ignored);
}

namespace {
bool clearStagedComponentState(const ComponentCalls &ops, const Value &node, const Value &nodeSlot) {
    if (node.isObject()) return ops.invokeNamed(node, "_shellState", {Value(0), Value::Undefined});
    Value method, arguments, ignored;
    return readComponentMethod(ops, node, nodeSlot, "_shellState", method) &&
           makeArgumentArray({Value(0), Value::Undefined}, arguments) &&
           ops.invokeWithSlots(method, node, nodeSlot, arguments, nullptr, ignored);
}

bool prepareComponentReplacement(const ComponentCalls &ops, const Value &node, const Value &nodeSlot, const ComponentReplacementAdapters &adapters,
                                 const Value *preparedSlot, Value &stagedSlot, Value &previousSlot, bool &pending, bool &valid) {
    Value method, staged;
    if (preparedSlot) {
        stagedSlot = *preparedSlot;
        if (!stagedSlot.toObject()->getArrayElement(0, &staged)) return false;
        pending = true;
    } else {
        ComponentListResult state;
        if (!readComponentState(ops, node, 0, state, nodeSlot) || !componentStateTruthy(ops, state, pending)) return false;
        if (!pending) return true;
        if (!ensureComponentSlot(state)) return false;
        stagedSlot = state.slot;
        staged = state.value;
    }

    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    Value constructor, unique, size, sizeSlot, length, lengthSlot;
    se::HandleObject constructArguments(se::Object::createArrayObject(3));
    if (!constructArguments || !readComponentMethod(ops, node, nodeSlot, "_readComponents", method) ||
        !ops.invokeWithSlots(method, node, nodeSlot, addition.emptyArguments, "capture", previousSlot) ||
        !ops.member(global, Value::Undefined, "Set", constructor) ||
        !constructArguments->defineOwnProperty("1", stagedSlot) ||
        !copyAdditionValue(constructor, "0", Value(constructArguments), "0") ||
        !copyAdditionValue(constructor, "0", Value(constructArguments), "2") ||
        !ops.apply.toObject()->call({adapters.construct, Value::Undefined, Value(constructArguments)}, nullptr, &unique) ||
        !ops.member(unique, Value::Undefined, "size", sizeSlot) || !sizeSlot.toObject()->getArrayElement(0, &size) ||
        !ops.member(staged, stagedSlot, "length", lengthSlot) || !lengthSlot.toObject()->getArrayElement(0, &length) ||
        !sameComponentDeclaration(ops, size, sizeSlot, length, lengthSlot, valid)) return false;
    if (!valid) return true;

    Value validator, methodSlot, invalid;
    se::HandleObject someArguments(se::Object::createArrayObject(1));
    if (!someArguments || !createRestoredComponentValidator(node, nodeSlot, adapters, validator) || !someArguments->defineOwnProperty("0", validator) ||
        !ops.member(staged, stagedSlot, "some", methodSlot) || !methodSlot.toObject()->getArrayElement(0, &method) ||
        !ops.invokeWithSlots(method, staged, stagedSlot, Value(someArguments), "truth", invalid)) return false;
    valid = !invalid.toBoolean();
    return !valid || clearStagedComponentState(ops, node, nodeSlot);
}

struct ReplacementList {
    Value slot;
    Value value;
};

bool getComponentPrimitive(const ComponentCalls &ops, const Value &value, const Value &slot, const char *hintName, Value &primitive) {
    if (!value.isObject()) {
        primitive = slot;
        return true;
    }
    Value methodSlot, method, result;
    bool absent = false;
    if (!readSymbolMember(ops, value, addition.toPrimitiveKey, methodSlot) || !methodSlot.toObject()->getArrayElement(0, &method) ||
        !isNullishSlot(ops, method, methodSlot, absent)) return false;
    if (!absent) {
        if (!method.isObject() || !method.toObject()->isFunction()) return ops.raise("Pointer method is not callable");
        Value hint;
        return makeArgumentArray({Value(hintName)}, hint) &&
               ops.invokeWithSlots(method, value, slot, hint, "capture", primitive) &&
               primitive.toObject()->getArrayElement(0, &result) &&
               (!result.isObject() || ops.raise("Cannot convert object to primitive value"));
    }
    for (const char *name : {"valueOf", "toString"}) {
        if (!ops.read(value, name, method)) return false;
        if (!method.isObject() || !method.toObject()->isFunction()) continue;
        if (!ops.invokeWithSlots(method, value, slot, addition.emptyArguments, "capture", primitive) ||
            !primitive.toObject()->getArrayElement(0, &result)) return false;
        if (!result.isObject()) return true;
    }
    return ops.raise("Cannot convert object to primitive value");
}

bool updateRestoredNode(const ComponentCalls &ops, const Value &node, const Value &nodeSlot, const Value &componentSlot, bool restore) {
    Value method, ignored;
    if (!readComponentMethod(ops, node, nodeSlot, restore ? "_mountComponent" : "_unmountComponent", method)) return false;
    if (!restore) {
        if (node.isObject() && sameComponentMethod(method, generatedUnmount)) {
            Value receiver;
            if (!componentSlot.toObject()->getArrayElement(0, &receiver)) return false;
            IntrusivePtr<Node> owner(boundNode(node));
            auto *component = boundComponent(receiver);
            if (owner && component && component->getKind() == Component::Kind::Native) {
                // The generated entry returns false for an absent component.
                // After a live membership check, false is a cleanup failure.
                const auto &components = owner->getComponents();
                return std::find(components.begin(), components.end(), component) == components.end() ||
                       owner->removeComponent(component);
            }
        }
        return ops.invokeWithSlots(method, node, nodeSlot, componentSlot, nullptr, ignored);
    }
    se::HandleObject arguments(se::Object::createArrayObject(2));
    return arguments && copyAdditionValue(componentSlot, "0", Value(arguments), "0") && arguments->defineOwnProperty("1", Value(-1)) &&
           ops.invokeWithSlots(method, node, nodeSlot, Value(arguments), nullptr, ignored);
}

bool updateRestoredList(const ComponentCalls &ops, const Value &node, const Value &nodeSlot, const Value &listSlot, bool restore, VisitScriptIteratorValue guard) {
    struct Update {
        const ComponentCalls &ops;
        const Value &node;
        const Value &nodeSlot;
        bool restore;
    } state{ops, node, nodeSlot, restore};
    return iterateRestoredValues(ops, listSlot, guard, &state, [](void *data, const Value &componentSlot) {
        const auto &update = *static_cast<Update *>(data);
        return updateRestoredNode(update.ops, update.node, update.nodeSlot, componentSlot, update.restore);
    });
}

struct ComponentReplacement {
    const Value &node;
    const Value &nodeSlot;
    const ComponentReplacementAdapters &adapters;
    const ComponentCalls &ops;
    const Value *preparedSlot;
    ReplacementList staged;
    ReplacementList previous;
    Value failure;

    bool begin(bool &pending) {
        bool valid = false;
        if (!prepareComponentReplacement(ops, node, nodeSlot, adapters, preparedSlot, staged.slot, previous.slot, pending, valid)) return false;
        if (!pending) return true;
        if (!valid) {
            return clearStagedComponentState(ops, node, nodeSlot) &&
                   raiseRestoreDiagnostic(ops, node, "Invalid restored components on ", nodeSlot);
        }
        return staged.slot.toObject()->getArrayElement(0, &staged.value) && previous.slot.toObject()->getArrayElement(0, &previous.value);
    }

    bool inside(const ReplacementList &list, uint32_t index, bool &result) const {
        Value lengthSlot, length;
        if (list.value.isObject() && list.value.toObject()->isArray() && !list.value.toObject()->isProxy()) {
            uint32_t count = 0;
            if (!list.value.toObject()->getArrayLength(&count)) return false;
            result = index < count;
            return true;
        }
        if (!ops.member(list.value, list.slot, "length", lengthSlot) || !lengthSlot.toObject()->getArrayElement(0, &length)) return false;
        if (!length.isNumber()) {
            // Every uint32_t is exactly representable. BigInt conversion can only
            // round integers outside the range that can change this comparison.
            Value primitive;
            if (!getComponentPrimitive(ops, length, lengthSlot, "number", primitive) ||
                !ops.apply.toObject()->call({addition.number, Value::Undefined, primitive}, nullptr, &length) || !length.isNumber()) return false;
        }
        result = index < length.toDouble();
        return true;
    }

    bool item(const ReplacementList &list, uint32_t index, Value &slot) const {
        if (list.value.isObject()) return ops.readSlot(list.value, Value(index), list.value, slot);
        const auto key = std::to_string(index);
        return ops.member(list.value, list.slot, key.c_str(), slot);
    }

    bool samePrefix(uint32_t index, bool &present, bool &equal) const {
        if (!inside(previous, index, present)) return false;
        if (!present) return true;
        Value oldSlot, old, nextSlot, next;
        return item(previous, index, oldSlot) && oldSlot.toObject()->getArrayElement(0, &old) &&
               item(staged, index, nextSlot) && nextSlot.toObject()->getArrayElement(0, &next) &&
               sameComponentDeclaration(ops, old, oldSlot, next, nextSlot, equal);
    }

    bool updateSuffix(uint32_t prefix, bool restore) {
        se::HandleObject arguments(se::Object::createArrayObject(1));
        Value methodSlot, method, suffix;
        if (!arguments || !arguments->defineOwnProperty("0", Value(prefix)) ||
            !ops.member(previous.value, previous.slot, "slice", methodSlot) || !methodSlot.toObject()->getArrayElement(0, &method) ||
            !ops.invokeWithSlots(method, previous.value, previous.slot, Value(arguments), "capture", suffix)) return false;
        return updateRestoredList(ops, node, nodeSlot, suffix, restore, adapters.visit);
    }

    bool mount(uint32_t index, bool &present) const {
        if (!inside(staged, index, present)) return false;
        if (!present) return true;
        Value slot;
        return item(staged, index, slot) && mountRestoredComponent(node, slot, adapters.mount, nodeSlot);
    }

    bool complete(const Value &componentSlot) const {
        Value component, typeSlot, type, namespaceSlot, classes, canvasSlot, canvas;
        bool isCanvas = false;
        if (!componentSlot.toObject()->getArrayElement(0, &component) || !ops.member(component, componentSlot, "constructor", typeSlot) ||
            !typeSlot.toObject()->getArrayElement(0, &type) || !ops.member(adapters.mount.restore, Value::Undefined, "namespace", namespaceSlot) ||
            !namespaceSlot.toObject()->getArrayElement(0, &classes) || !ops.member(classes, namespaceSlot, "Canvas", canvasSlot) ||
            !canvasSlot.toObject()->getArrayElement(0, &canvas) || !sameComponentDeclaration(ops, type, typeSlot, canvas, canvasSlot, isCanvas)) return false;
        if (!isCanvas) return true;
        Value nativeSlot, native, methodSlot, method, ignored;
        return ops.member(component, componentSlot, "_native", nativeSlot) && nativeSlot.toObject()->getArrayElement(0, &native) &&
               ops.member(native, nativeSlot, "ensureRenderRoot", methodSlot) && methodSlot.toObject()->getArrayElement(0, &method) &&
               ops.invokeWithSlots(method, native, nativeSlot, addition.emptyArguments, nullptr, ignored);
    }
};
} // namespace

bool replaceRestoredComponents(const Value &node, const ComponentReplacementAdapters &adapters, const Value *stagedSlot, const Value &nodeSlot) {
    ComponentCalls ops(restoreOperations(adapters.mount.operations), adapters.mount.raiseTypeError);
    if (!ops.setup()) return false;
    ComponentReplacement state{node, nodeSlot, adapters, ops, stagedSlot, {}, {}, {}};
    const NodeCloneTopology::Components projection{
        &state,
        [](void *data, bool &pending) { return static_cast<ComponentReplacement *>(data)->begin(pending); },
        [](void *data, uint32_t index, bool &inside, bool &equal) { return static_cast<const ComponentReplacement *>(data)->samePrefix(index, inside, equal); },
        [](void *data, uint32_t prefix) { return static_cast<ComponentReplacement *>(data)->updateSuffix(prefix, false); },
        [](void *data, uint32_t index, bool &inside) {
            auto &state = *static_cast<ComponentReplacement *>(data);
            struct MountStep {
                const ComponentReplacement &state;
                uint32_t index;
                bool &inside;
            } step{state, index, inside};
            return captureRestoreFailure(&step, [](void *payload) {
                const auto &current = *static_cast<const MountStep *>(payload);
                return current.state.mount(current.index, current.inside);
            }, state.failure);
        },
        [](void *data) {
            auto &state = *static_cast<ComponentReplacement *>(data);
            return captureRestoreFailure(data, [](void *payload) {
                const auto &replacement = *static_cast<const ComponentReplacement *>(payload);
                return iterateRestoredValues(replacement.ops, replacement.staged.slot, replacement.adapters.visit,
                                             payload, [](void *state, const Value &componentSlot) {
                    return static_cast<const ComponentReplacement *>(state)->complete(componentSlot);
                });
            }, state.failure);
        },
        [](void *) {},
        [](void *data, uint32_t index) {
            const auto &state = *static_cast<const ComponentReplacement *>(data);
            Value componentSlot;
            return state.item(state.staged, index, componentSlot) && updateRestoredNode(state.ops, state.node, state.nodeSlot, componentSlot, false);
        },
        [](void *data, uint32_t prefix) { return static_cast<ComponentReplacement *>(data)->updateSuffix(prefix, true); },
        [](void *data, bool restored) {
            const auto &state = *static_cast<const ComponentReplacement *>(data);
            if (restored && state.failure.isObject()) {
                raiseRestoreSlot(state.failure, 1);
            }
        }};
    return NodeCloneTopology::replaceComponents(projection);
}

namespace {
bool compareRestoreScopeItem(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 4 || !args[0].isObject() || !args[3].isObject()) return false;
    auto *captures = args[0].toObject();
    Value operations, previousSlot, previous, arguments, candidateSlot, candidate;
    if (!captures->getArrayElement(0, &operations) || !operations.isObject() || !captures->getArrayElement(1, &previousSlot) ||
        !previousSlot.toObject()->getArrayElement(0, &previous) || !args[3].toObject()->getArrayElement(2, &arguments) || !arguments.isObject() ||
        !copyFirstArgument(arguments, candidateSlot) || !candidateSlot.toObject()->getArrayElement(0, &candidate)) return false;

    ScriptValueSlots ops(operations.toObject());
    if (!ops.initialize()) return false;
    Value receiver = previous;
    if (!receiver.isObject() && !ops.apply.toObject()->call({box, Value::Undefined, previousSlot}, nullptr, &receiver)) return false;
    // The replacement comparator can be borrowed with a Symbol index, or an
    // object whose conversion produces one. Read the slot before converting.
    uint32_t length = 0;
    Value itemSlot, item;
    bool equal = false;
    se::HandleObject readArgs(se::Object::createArrayObject(3));
    if (!readArgs || !arguments.toObject()->getArrayLength(&length) || !readArgs->defineOwnProperty("0", receiver) ||
        !(length > 1 ? copyAdditionValue(arguments, "1", Value(readArgs), "1") : readArgs->defineOwnProperty("1", Value::Undefined)) ||
        !copyAdditionValue(previousSlot, "0", Value(readArgs), "2") ||
        !ops.evaluate(ops.apply, {Value::Undefined, ops.get, Value::Undefined, Value(readArgs)}, "capture", itemSlot) ||
        !itemSlot.toObject()->getArrayElement(0, &item) || !sameComponentDeclaration(ops, candidate, candidateSlot, item, itemSlot, equal)) return false;
    state.rval().setBoolean(equal);
    return true;
}
SE_BIND_FUNC(compareRestoreScopeItem)

bool compareRestoreScopeLists(const ComponentCalls &ops, const Value &operations, const Value &current, const Value &currentSlot,
                              const Value &previousSlot, bool &same) {
    Value compare, callback, methodSlot, method, equal;
    se::HandleObject functions(se::Object::createPlainObject());
    se::HandleObject captures(se::Object::createArrayObject(2));
    se::HandleObject arguments(se::Object::createArrayObject(1));
    if (!functions || !captures || !arguments || !captures->defineOwnProperty("0", operations) || !captures->defineOwnProperty("1", previousSlot) ||
        !functions->defineFunction("compare", _SE(compareRestoreScopeItem)) || !functions->getProperty("compare", &compare) ||
        !createComponentCallback(compare, Value(captures), "", callback, 2) || !arguments->defineOwnProperty("0", callback) ||
        !ops.member(current, currentSlot, "every", methodSlot) || !methodSlot.toObject()->getArrayElement(0, &method) ||
        !ops.invokeWithSlots(method, current, currentSlot, Value(arguments), "truth", equal)) return false;
    same = equal.toBoolean();
    return true;
}

struct RestoreScope {
    const ComponentRestoreScopeAdapters &adapters;
    const ComponentCalls &ops;

    bool rollback(const Value &entrySlot) const {
        struct Entry {
            Value node;
            Value previous;
            bool first = true;
        } entry{addition.undefinedArgument, addition.undefinedArgument};
        Value node, previous;
        if (!iterateRestoredValues(ops, entrySlot, adapters.visit, &entry, [](void *data, const Value &item) {
                auto &values = *static_cast<Entry *>(data);
                (values.first ? values.node : values.previous) = item;
                values.first = false;
                return true;
            }, 2) || !entry.node.toObject()->getArrayElement(0, &node)) return false;
        Value method, currentSlot, current, lengthSlot, length, countSlot, count;
        bool same = false;
        if (!entry.previous.toObject()->getArrayElement(0, &previous) || !clearStagedComponentState(ops, node, entry.node) ||
            !readComponentMethod(ops, node, entry.node, "_readComponents", method) ||
            !ops.invokeWithSlots(method, node, entry.node, addition.emptyArguments, "capture", currentSlot) ||
            !currentSlot.toObject()->getArrayElement(0, &current) || !ops.member(current, currentSlot, "length", lengthSlot) ||
            !lengthSlot.toObject()->getArrayElement(0, &length) || !ops.member(previous, entry.previous, "length", countSlot) ||
            !countSlot.toObject()->getArrayElement(0, &count) || !sameComponentDeclaration(ops, length, lengthSlot, count, countSlot, same) ||
            (same && !compareRestoreScopeLists(ops, Value(ops.packet), current, currentSlot, entry.previous, same))) return false;
        return same || (updateRestoredList(ops, node, entry.node, currentSlot, false, adapters.visit) &&
                        updateRestoredList(ops, node, entry.node, entry.previous, true, adapters.visit));
    }
};

bool restoreCloning(const ComponentCalls &ops, const Value &gameSlot, const Value &previous) {
    Value game, target, arguments, written;
    if (!gameSlot.toObject()->getArrayElement(0, &game)) return false;
    target = game;
    if (!game.isObject() && !ops.apply.toObject()->call({box, Value::Undefined, gameSlot}, nullptr, &target)) return false;
    return makeArgumentArray({target, Value("_isCloning"), Value::Undefined, game}, arguments) &&
           copyAdditionValue(previous, "0", arguments, "2") &&
           (game.isObject() || copyAdditionValue(gameSlot, "0", arguments, "3")) &&
           ops.apply.toObject()->call({addition.set, Value::Undefined, arguments}, nullptr, &written) &&
           (written.toBoolean() || ops.raise("Readonly Node runtime field"));
}
} // namespace

bool runComponentRestoreScope(const Value &restore, const ComponentRestoreScopeAdapters &adapters, Value &resultSlot) {
    const Value outer = adapters.scope;
    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    ComponentCalls ops(restoreOperations(adapters.operations), adapters.raiseTypeError);
    Value constructorSlot, scope, scopeSlot, gameSlot, game, wasCloning;
    se::HandleObject constructArgs(se::Object::createArrayObject(3));
    se::HandleObject scopeArray(se::Object::createArrayObject(1));
    if (!constructArgs || !scopeArray || !ops.initialize() || !ops.member(global, Value::Undefined, "Map", constructorSlot) ||
        !constructArgs->defineOwnProperty("1", addition.emptyArguments) ||
        !copyAdditionValue(constructorSlot, "0", Value(constructArgs), "0") || !copyAdditionValue(constructorSlot, "0", Value(constructArgs), "2") ||
        !ops.apply.toObject()->call({adapters.construct, Value::Undefined, Value(constructArgs)}, nullptr, &scope) ||
        !scopeArray->defineOwnProperty("0", scope) || !ops.member(adapters.legacy, Value::Undefined, "game", gameSlot) ||
        !gameSlot.toObject()->getArrayElement(0, &game) || !ops.member(game, gameSlot, "_isCloning", wasCloning)) return false;
    scopeSlot.setObject(scopeArray, true);
    adapters.scope = scope;

    struct ScopeExecution {
        const RestoreScope state;
        const Value &scope;
        const Value &scopeSlot;
        const Value &restore;
        Value &resultSlot;
    } execution{{adapters, ops}, scope, scopeSlot, restore, resultSlot};
    Value failure;
    const bool ok = captureRestoreFailure(&execution, [](void *data) {
        auto &current = *static_cast<ScopeExecution *>(data);
        const auto &ops = current.state.ops;
        Value method, keys;
        return ops.invokeWithSlots(current.restore, Value::Undefined, addition.undefinedArgument, addition.emptyArguments, "capture", current.resultSlot) &&
               ops.read(current.scope, "keys", method) &&
               ops.invokeWithSlots(method, current.scope, Value::Undefined, addition.emptyArguments, "capture", keys) &&
               iterateRestoredValues(ops, keys, current.state.adapters.visit, data, [](void *data, const Value &nodeSlot) {
                   return static_cast<const ScopeExecution *>(data)->state.adapters.commit(nodeSlot);
               });
    }, failure);
    if (!ok) {
        captureRestoreFailure(&execution, [](void *data) {
            const auto &current = *static_cast<const ScopeExecution *>(data);
            return iterateRestoredValues(current.state.ops, current.scopeSlot, current.state.adapters.visit,
                                         data, [](void *data, const Value &entrySlot) {
                return static_cast<const ScopeExecution *>(data)->state.rollback(entrySlot);
            });
        }, failure);
    }
    adapters.scope = outer;
    if (!ops.member(adapters.legacy, Value::Undefined, "game", gameSlot) || !restoreCloning(ops, gameSlot, wasCloning)) return false;
    if (failure.isObject()) return raiseRestoreSlot(failure, 1);
    return ok;
}

bool visitScriptIterable(const Value &operations, const Value &iterableSlot, VisitScriptIteratorValue guard,
                         bool (*raiseTypeError)(const char *), void *data, bool (*visit)(void *, const Value &)) {
    ComponentCalls ops(operations, raiseTypeError);
    return ops.initialize() && iterateRestoredValues(ops, iterableSlot, guard, data, visit);
}

namespace {
bool captureComponentCall(const ComponentCalls &ops, const Value &owner, const char *name, const Value &arguments, Value &resultSlot,
                          const Value &ownerSlot = Value::Undefined) {
    Value method;
    return readComponentMethod(ops, owner, ownerSlot, name, method) &&
           ops.invokeWithSlots(method, owner, ownerSlot, arguments, "capture", resultSlot);
}

bool storeComponentState(const ComponentCalls &ops, const Value &node, int key, const Value &slot,
                         const Value &nodeSlot = Value::Undefined) {
    Value method, ignored;
    se::HandleObject arguments(se::Object::createArrayObject(2));
    return arguments && arguments->defineOwnProperty("0", Value(key)) && copyAdditionValue(slot, "0", Value(arguments), "1") &&
           readComponentMethod(ops, node, nodeSlot, "_shellState", method) &&
           ops.invokeWithSlots(method, node, nodeSlot, Value(arguments), nullptr, ignored);
}

bool scopeContainsNode(const ComponentCalls &ops, const Value &scope, const Value &node, bool &contains,
                       const Value &nodeSlot = Value::Undefined) {
    contains = false;
    if (!scope.isObject()) return true;
    Value method, result;
    Value arguments = nodeSlot;
    if (!arguments.isObject() && !makeArgumentArray({node}, arguments)) return false;
    if (!ops.read(scope, "has", method) ||
        !ops.invokeWithSlots(method, scope, Value::Undefined, arguments, "truth", result)) return false;
    contains = result.toBoolean();
    return true;
}

bool isNullishSlot(const ComponentCalls &ops, const Value &value, const Value &slot, bool &nullish) {
    if (!value.isUndefined()) {
        nullish = value.isNull();
        return true;
    }
    // se can also represent an unsupported primitive as undefined.
    Value result;
    if (!ops.apply.toObject()->call({isUndefined, Value::Undefined, slot}, nullptr, &result)) return false;
    nullish = result.toBoolean();
    return true;
}

bool readRestoredList(const ComponentCalls &ops, const Value &node, ComponentListResult &result,
                      const Value &nodeSlot = Value::Undefined) {
    ComponentListResult cached;
    Value version = addition.undefinedArgument, method;
    bool nullish = false, present = false;
    if (!readComponentState(ops, node, 1, cached, nodeSlot)) return false;
    if (!cached.slot.isObject()) nullish = cached.value.isNullOrUndefined();
    else if (!isNullishSlot(ops, cached.value, cached.slot, nullish)) return false;
    if (!nullish && ((!cached.value.isObject() && !ensureComponentSlot(cached)) || !ops.member(cached.value, cached.slot, "version", version))) return false;
    if (!readComponentMethod(ops, node, nodeSlot, "_readComponents", method)) return false;

    if (node.isObject() && sameComponentMethod(method, generatedRead)) {
        Value versionValue, fresh;
        if (!version.toObject()->getArrayElement(0, &versionValue) || !method.toObject()->call({versionValue}, node.toObject(), &fresh)) return false;
        if (fresh.isUndefined()) {
            result = cached;
            return true;
        }
        result = {fresh, Value::Undefined};
        return ops.invokeNamed(node, "_shellState", {Value(1), fresh});
    }

    ComponentListResult fresh;
    if (!ops.invokeWithSlots(method, node, nodeSlot, version, "capture", fresh.slot) || !ops.unpack(fresh.slot, fresh.value, present)) return false;
    result = present ? fresh : cached;
    return !present || storeComponentState(ops, node, 1, fresh.slot, nodeSlot);
}

bool isCloningComponents(const ComponentCalls &ops, const Value &legacy, bool &cloning) {
    Value gameSlot, game, flagSlot, flag;
    bool nullish = false;
    cloning = false;
    if (!ops.member(legacy, Value::Undefined, "game", gameSlot) || !gameSlot.toObject()->getArrayElement(0, &game)) return false;
    if (game.isObject()) return ops.propertyTruthy(game, "_isCloning", cloning);
    return isNullishSlot(ops, game, gameSlot, nullish) && (nullish || (ops.member(game, gameSlot, "_isCloning", flagSlot) && ops.unpack(flagSlot, flag, cloning)));
}

bool filterRestoredComponent(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 4 || !args[0].isObject() || !args[3].isObject() || !snapshotTypeError) return false;
    auto *captures = args[0].toObject();
    Value operations, restore, arguments;
    if (!captures->getArrayElement(0, &operations) || !operations.isObject() || !captures->getArrayElement(1, &restore) ||
        !args[3].toObject()->getArrayElement(2, &arguments) || !arguments.isObject()) return false;
    ComponentCalls ops(operations, snapshotTypeError);
    Value componentSlot, component, typeSlot, type, classesSlot, classes, rootSlot, root;
    bool renderRoot = false;
    if (!ops.initialize() || !copyFirstArgument(arguments, componentSlot) || !componentSlot.toObject()->getArrayElement(0, &component) ||
        !ops.member(component, componentSlot, "constructor", typeSlot) || !typeSlot.toObject()->getArrayElement(0, &type) ||
        !ops.member(restore, Value::Undefined, "namespace", classesSlot) || !classesSlot.toObject()->getArrayElement(0, &classes) ||
        !ops.member(classes, classesSlot, "RenderRoot2D", rootSlot) || !rootSlot.toObject()->getArrayElement(0, &root) ||
        !sameComponentDeclaration(ops, type, typeSlot, root, rootSlot, renderRoot)) return false;
    bool dependency = false;
    if (renderRoot) {
        Value nativeSlot, native, methodSlot, method, result;
        if (!ops.member(component, componentSlot, "_native", nativeSlot) || !nativeSlot.toObject()->getArrayElement(0, &native) ||
            !ops.member(native, nativeSlot, "isCanvasDependency", methodSlot) || !methodSlot.toObject()->getArrayElement(0, &method) ||
            !ops.invokeWithSlots(method, native, nativeSlot, addition.emptyArguments, "truth", result)) return false;
        dependency = result.toBoolean();
    }
    state.rval().setBoolean(!dependency);
    return true;
}
SE_BIND_FUNC(filterRestoredComponent)

bool filterRestoredList(const ComponentCalls &ops, const ComponentSnapshotAdapters &adapters, Value &resultSlot) {
    snapshotTypeError = adapters.raiseTypeError;
    Value list, methodSlot, method, native, callback;
    se::HandleObject functions(se::Object::createPlainObject());
    se::HandleObject captures(se::Object::createArrayObject(2));
    se::HandleObject arguments(se::Object::createArrayObject(1));
    return functions && captures && arguments && captures->defineOwnProperty("0", Value(ops.packet)) &&
           captures->defineOwnProperty("1", adapters.restore) && functions->defineFunction("filter", _SE(filterRestoredComponent)) &&
           functions->getProperty("filter", &native) && createComponentCallback(native, Value(captures), "", callback) &&
           arguments->defineOwnProperty("0", callback) && resultSlot.toObject()->getArrayElement(0, &list) &&
           ops.member(list, resultSlot, "filter", methodSlot) && methodSlot.toObject()->getArrayElement(0, &method) &&
           ops.invokeWithSlots(method, list, resultSlot, Value(arguments), "capture", resultSlot);
}
} // namespace

bool registerRestoredComponentList(const Value &node, const Value &listSlot, const ComponentSnapshotAdapters &adapters,
                                   const Value &nodeSlot) {
    ComponentCalls ops(restoreOperations(adapters.operations), adapters.raiseTypeError);
    if (!ops.initialize() || !storeComponentState(ops, node, 0, listSlot, nodeSlot)) return false;
    const Value scope = adapters.scope;
    if (!scope.isObject()) return true;

    bool registered = false;
    if (!scopeContainsNode(ops, scope, node, registered, nodeSlot)) return false;
    if (registered) return true;
    Value previous, method, ignored;
    se::HandleObject arguments(se::Object::createArrayObject(2));
    return arguments && captureComponentCall(ops, node, "_readComponents", addition.emptyArguments, previous, nodeSlot) &&
           (nodeSlot.isObject() ? copyAdditionValue(nodeSlot, "0", Value(arguments), "0") : arguments->defineOwnProperty("0", node)) &&
           copyAdditionValue(previous, "0", Value(arguments), "1") &&
           ops.read(scope, "set", method) && ops.invokeWithSlots(method, scope, Value::Undefined, Value(arguments), nullptr, ignored);
}

bool readRestoredComponentList(const Value &node, const ComponentSnapshotAdapters &adapters, ComponentListResult &result,
                               const Value &nodeSlot) {
    ComponentCalls ops(restoreOperations(adapters.operations), adapters.raiseTypeError);
    return ops.setup() && readRestoredList(ops, node, result, nodeSlot);
}

namespace {
bool isActiveComponentSnapshot(const ComponentCalls &ops, const Value &serialization, const Value &node,
                               const Value &nodeSlot, bool &matches) {
    Value active;
    if (node.isObject()) {
        if (!ops.read(serialization, "node", active)) return false;
        matches = active.isObject() && active.toObject()->strictEquals(node.toObject());
        return true;
    }
    Value activeSlot;
    return ops.member(serialization, Value::Undefined, "node", activeSlot) &&
           activeSlot.toObject()->getArrayElement(0, &active) &&
           sameComponentDeclaration(ops, active, activeSlot, node, nodeSlot, matches);
}
} // namespace

bool snapshotLegacyComponentList(const Value &node, const Value &original,
                                 const ComponentSnapshotAdapters &adapters, ComponentListResult &result, const Value &nodeSlot) {
    ComponentCalls ops(restoreOperations(adapters.operations), adapters.raiseTypeError);
    ComponentListResult staged;
    bool pending = false, cloning = false, active = false;
    if (!ops.setup() || !readComponentState(ops, node, 0, staged, nodeSlot) ||
        !isActiveComponentSnapshot(ops, adapters.serialization, node, nodeSlot, active) ||
        !isCloningComponents(ops, adapters.legacy, cloning) ||
        !componentStateTruthy(ops, staged, pending)) {
        return false;
    }
    if (pending || active || cloning) {
        return ops.invokeWithSlots(original, node, nodeSlot, addition.emptyArguments, "capture", result.slot);
    }
    return readRestoredList(ops, node, result, nodeSlot);
}

bool snapshotRestoredComponentList(const Value &node, const ComponentSnapshotAdapters &adapters, ComponentListResult &result,
                                   const Value &nodeSlot) {
    ComponentCalls ops(restoreOperations(adapters.operations), adapters.raiseTypeError);
    ComponentListResult staged;
    bool pending = false, visible = false;
    if (!ops.setup() || !readComponentState(ops, node, 0, staged, nodeSlot) || !componentStateTruthy(ops, staged, pending)) return false;
    if (pending) {
        const Value scope = adapters.scope;
        if (!scopeContainsNode(ops, scope, node, visible, nodeSlot) || (!visible && !isCloningComponents(ops, adapters.legacy, visible))) return false;
        if (visible) {
            result = staged;
            return true;
        }
    }
    // The visibility probe can invoke a getter. Keep the independent commit
    // probe, and carry its exact value into the replacement transaction.
    ComponentListResult committing;
    bool filtering = false;
    if (!readComponentState(ops, node, 0, committing, nodeSlot) || !componentStateTruthy(ops, committing, pending) ||
        (pending && (!ensureComponentSlot(committing) || !adapters.commit(node, committing.slot, nodeSlot))) ||
        !readRestoredList(ops, node, result, nodeSlot) ||
        !isActiveComponentSnapshot(ops, adapters.serialization, node, nodeSlot, filtering)) return false;
    if (!filtering && !isCloningComponents(ops, adapters.legacy, filtering)) return false;
    return !filtering || (ensureComponentSlot(result) && filterRestoredList(ops, adapters, result.slot));
}

namespace {
bool getWritableComponentList(const Value &nodeSlot, const WritableComponentAdapters &adapters, ComponentListResult &result);
bool editWritableComponentList(const Value &nodeSlot, const Value &viewSlot, const char *edit, const Value &arguments,
                               const WritableComponentAdapters &adapters, Value &resultSlot);

bool dispatchWritableComponentEdit(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 4 || !args[0].isObject() || !args[3].isObject() || !writableAdapters) return false;
    Value nodeSlot, view, edit, arguments, result;
    return args[0].toObject()->getArrayElement(0, &nodeSlot) && args[0].toObject()->getArrayElement(1, &view) &&
           args[0].toObject()->getArrayElement(2, &edit) && args[3].toObject()->getArrayElement(2, &arguments) &&
           editWritableComponentList(nodeSlot, view, edit.toString().c_str(), arguments, *writableAdapters, result) &&
           projectSlotValue(addition.get, result, state.rval());
}
SE_BIND_FUNC(dispatchWritableComponentEdit)

bool dispatchWritableComponentView(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 4 || !args[3].isObject() || !writableAdapters) return false;
    Value nodeSlot;
    ComponentListResult result;
    return makeArgumentArray({Value::Undefined}, nodeSlot) && copyAdditionValue(args[3], "1", nodeSlot, "0") &&
           getWritableComponentList(nodeSlot, *writableAdapters, result) && ensureComponentSlot(result) &&
           projectSlotValue(addition.get, result.slot, state.rval());
}
SE_BIND_FUNC(dispatchWritableComponentView)

bool constructComponentMethodReceiver(const Value &invocation, Value &receiverSlot) {
    Value newTarget, receiver;
    return invocation.toObject()->getArrayElement(2, &newTarget) &&
           addition.construct.toObject()->call({addition.object, addition.emptyArguments, newTarget}, nullptr, &receiver) &&
           makeArgumentArray({receiver}, receiverSlot);
}

bool projectComponentConstructor(const Value &result, const Value &receiver, Value &projection) {
    Value returned;
    return result.toObject()->getArrayElement(0, &returned) &&
           projectSlotValue(addition.get, returned.isObject() ? result : receiver, projection);
}

bool callComponentClassMethod(const Value &captures, const Value &invocation, uint32_t argumentIndex, Value &result) {
    Value classes, operations, assertion, arguments, type;
    uint32_t count = 0;
    if (!captures.toObject()->getArrayElement(0, &classes) || !captures.toObject()->getArrayElement(1, &operations) ||
        !captures.toObject()->getArrayElement(2, &assertion) || !invocation.toObject()->getArrayElement(argumentIndex, &arguments) ||
        !arguments.isObject() || !arguments.toObject()->getArrayLength(&count) ||
        (count > 0 && !arguments.toObject()->getArrayElement(0, &type))) return false;
    if (assertion.toBoolean()) {
        return validateScriptComponentBase(classes, operations, type, DIRECT_COMPONENT_TYPES, std::size(DIRECT_COMPONENT_TYPES));
    }
    const char *name = nullptr;
    if (!resolveDirectComponent(operations, classes, type, name)) return false;
    if (name) result.setString(name);
    return true;
}

bool dispatchComponentClassMethod(se::State &state) {
    const auto &args = state.args();
    return args.size() == 4 && args[0].isObject() && args[3].isObject() &&
           callComponentClassMethod(args[0], args[3], 2, state.rval());
}
SE_BIND_FUNC(dispatchComponentClassMethod)

bool constructComponentClassMethod(se::State &state) {
    const auto &args = state.args();
    Value receiver, result;
    return args.size() == 4 && args[0].isObject() && args[3].isObject() &&
           constructComponentMethodReceiver(args[3], receiver) &&
           callComponentClassMethod(args[0], args[3], 1, result) &&
           receiver.toObject()->getArrayElement(0, &state.rval());
}
SE_BIND_FUNC(constructComponentClassMethod)

bool constructWritableComponentView(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 4 || !args[3].isObject() || !writableAdapters) return false;
    Value receiverSlot;
    ComponentListResult result;
    return constructComponentMethodReceiver(args[3], receiverSlot) &&
           getWritableComponentList(receiverSlot, *writableAdapters, result) && ensureComponentSlot(result) &&
           projectComponentConstructor(result.slot, receiverSlot, state.rval());
}
SE_BIND_FUNC(constructWritableComponentView)

bool callComponentRestoreScope(const Value &invocation, uint32_t argumentIndex, Value &result) {
    Value arguments, restore;
    uint32_t count = 0;
    return restoreScopeEntry && invocation.toObject()->getArrayElement(argumentIndex, &arguments) && arguments.isObject() &&
           arguments.toObject()->getArrayLength(&count) && (count == 0 || arguments.toObject()->getArrayElement(0, &restore)) &&
           restoreScopeEntry(restore, result);
}

bool dispatchComponentRestoreScope(se::State &state) {
    const auto &args = state.args();
    Value result;
    return args.size() == 4 && args[3].isObject() && callComponentRestoreScope(args[3], 2, result) &&
           projectSlotValue(addition.get, result, state.rval());
}
SE_BIND_FUNC(dispatchComponentRestoreScope)

bool constructComponentRestoreScope(se::State &state) {
    const auto &args = state.args();
    Value receiver, result;
    return args.size() == 4 && args[3].isObject() && constructComponentMethodReceiver(args[3], receiver) &&
           callComponentRestoreScope(args[3], 1, result) && projectComponentConstructor(result, receiver, state.rval());
}
SE_BIND_FUNC(constructComponentRestoreScope)

bool constructibleComponentMethodTarget(se::State &) {
    return false; // Both call and construction are handled by the traps.
}
SE_BIND_FUNC(constructibleComponentMethodTarget)

bool installConstructibleComponentMethod(const Value &owner, const Value &descriptors, const char *method, uint32_t length,
                                         decltype(_SE(dispatchWritableComponentView)) invoke,
                                         decltype(_SE(constructWritableComponentView)) create) {
    const Value name(method);
    Value actual;
    bool replaceable = false;
    if (!readReplaceableNodeMethod(owner, descriptors, name, actual, replaceable)) return false;
    if (!replaceable) return true;

    se::HandleObject functions(se::Object::createPlainObject());
    Value callback, constructor, target, handler, apply, construct, instancePrototype, installed;
    if (!functions || !functions->defineFunction("apply", invoke) || !functions->defineFunction("construct", create) ||
        !functions->defineFunction("target", _SE(constructibleComponentMethodTarget)) || !functions->getProperty("target", &target) ||
        !functions->getProperty("apply", &callback) || !functions->getProperty("construct", &constructor) ||
        !target.toObject()->defineOwnProperty("name", Value(""), false, false, true) ||
        !target.toObject()->defineOwnProperty("length", Value(length), false, false, true) ||
        !target.toObject()->getProperty("prototype", &instancePrototype) || !instancePrototype.isObject() ||
        !makeComponentTrap(callback, Value::Undefined, true, apply) || !makeComponentTrap(constructor, Value::Undefined, true, construct) ||
        !addition.create.toObject()->call({Value::Null}, nullptr, &handler) ||
        !handler.toObject()->defineOwnProperty("apply", apply) || !handler.toObject()->defineOwnProperty("construct", construct)) return false;

    se::HandleObject proxy(se::Object::createObjectWithConstructor(addition.proxy.toObject(), {target, handler}));
    se::HandleObject prototypeConstructor(se::Object::createObjectWithConstructor(addition.proxy.toObject(), {target, handler}));
    if (!proxy || !prototypeConstructor || !instancePrototype.toObject()->defineOwnProperty("constructor", Value(prototypeConstructor), true, false, true) ||
        !actual.toObject()->defineOwnProperty("value", Value(proxy))) return false;
    return addition.define.toObject()->call({owner, name, actual}, nullptr, &installed) && installed.toBoolean();
}
} // namespace

bool installComponentClassDispatch(const Value &classes, const Value &operations, Value &result) {
    se::HandleObject functions(se::Object::createPlainObject());
    se::HandleObject packet(se::Object::createPlainObject());
    Value callback, constructor;
    if (!functions || !packet || !functions->defineFunction("apply", _SE(dispatchComponentClassMethod)) ||
        !functions->defineFunction("construct", _SE(constructComponentClassMethod)) ||
        !functions->getProperty("apply", &callback) || !functions->getProperty("construct", &constructor)) return false;
    for (const char *name : {"direct", "assert"}) {
        Value target, captures, handler, apply, construct;
        if (!classes.toObject()->getProperty(name, &target) || !target.isObject() || !target.toObject()->isFunction() ||
            !makeArgumentArray({classes, restoreOperations(operations), Value(std::string_view(name) == "assert")}, captures) ||
            !makeComponentTrap(callback, captures, false, apply) || !makeComponentTrap(constructor, captures, false, construct) ||
            !addition.create.toObject()->call({Value::Null}, nullptr, &handler) ||
            !handler.toObject()->defineOwnProperty("apply", apply) || !handler.toObject()->defineOwnProperty("construct", construct)) return false;
        se::HandleObject proxy(se::Object::createObjectWithConstructor(addition.proxy.toObject(), {target, handler}));
        if (!proxy || !packet->defineOwnProperty(name, Value(proxy))) return false;
    }
    result.setObject(packet, true);
    return true;
}

bool installWritableComponentList(const Value &prototype, const Value &descriptors,
                                  const WritableComponentAdapters &adapters) {
    writableAdapters = &adapters;
    return installConstructibleComponentMethod(prototype, descriptors, "getWritableComponents", 0,
                                               _SE(dispatchWritableComponentView), _SE(constructWritableComponentView));
}

bool installComponentRestoreScope(const Value &owner, const Value &descriptors, RunComponentRestoreScope restore) {
    restoreScopeEntry = restore;
    return installConstructibleComponentMethod(owner, descriptors, "_withComponentRestore", 1,
                                               _SE(dispatchComponentRestoreScope), _SE(constructComponentRestoreScope));
}

namespace {
enum class RestoreMethod : uint32_t { READ, MOUNT, COMMIT };

bool callRestoredComponentMethod(const Value &invocation, uint32_t argumentIndex, RestoreMethod method, Value &result) {
    if (!restoreSnapshotAdapters || !restoreReplacementAdapters) return false;
    Value arguments, node, nodeSlot;
    uint32_t count = 0;
    if (!invocation.toObject()->getArrayElement(argumentIndex, &arguments) || !arguments.isObject() ||
        !arguments.toObject()->getArrayLength(&count) ||
        (count > 0 && (!copyFirstArgument(arguments, nodeSlot) || !nodeSlot.toObject()->getArrayElement(0, &node)))) return false;
    if (!nodeSlot.isObject()) nodeSlot = addition.undefinedArgument;
    if (method == RestoreMethod::READ) {
        ComponentListResult read;
        if (!readRestoredComponentList(node, *restoreSnapshotAdapters, read, nodeSlot) ||
            !ensureComponentSlot(read)) return false;
        result = read.slot;
        return true;
    }
    result = addition.undefinedArgument;
    if (method == RestoreMethod::COMMIT) return replaceRestoredComponents(node, *restoreReplacementAdapters, nullptr, nodeSlot);
    Value component = addition.undefinedArgument;
    if (count > 1 && (!makeArgumentArray({Value::Undefined}, component) ||
                      !copyAdditionValue(arguments, "1", component, "0"))) return false;
    return mountRestoredComponent(node, component, restoreReplacementAdapters->mount, nodeSlot);
}

bool dispatchRestoredComponentMethod(se::State &state) {
    const auto &args = state.args();
    Value result;
    return args.size() == 4 && args[0].isNumber() && args[3].isObject() &&
           callRestoredComponentMethod(args[3], 2, static_cast<RestoreMethod>(args[0].toUint32()), result) &&
           projectSlotValue(addition.get, result, state.rval());
}
SE_BIND_FUNC(dispatchRestoredComponentMethod)

bool constructRestoredComponentMethod(se::State &state) {
    const auto &args = state.args();
    Value receiver, result;
    return args.size() == 4 && args[0].isNumber() && args[3].isObject() &&
           constructComponentMethodReceiver(args[3], receiver) &&
           callRestoredComponentMethod(args[3], 1, static_cast<RestoreMethod>(args[0].toUint32()), result) &&
           projectComponentConstructor(result, receiver, state.rval());
}
SE_BIND_FUNC(constructRestoredComponentMethod)

bool rememberRestorePrototypeConstructor(const Value &target, const Value &replacement) {
    Value prototype, descriptor, constructor, installed;
    bool present = false;
    const Value name("constructor");
    if (!addition.get.toObject()->call({target, Value("prototype")}, nullptr, &prototype)) return false;
    if (!prototype.isObject()) return true;
    if (!addition.describe.toObject()->call({prototype, name}, nullptr, &descriptor)) return false;
    if (!descriptor.isObject()) return true;
    if (!readFrameProperty(descriptor, "value", constructor, present)) return false;
    if (!present || !sameComponentMethod(constructor, target)) return true;
    return descriptor.toObject()->defineOwnProperty("value", replacement) &&
           addition.define.toObject()->call({prototype, name, descriptor}, nullptr, &installed) && installed.toBoolean();
}
} // namespace

bool installRestoredComponentMethods(const Value &restore, const ComponentSnapshotAdapters &snapshot,
                                     const ComponentReplacementAdapters &replacement, Value &methods) {
    restoreSnapshotAdapters = &snapshot;
    restoreReplacementAdapters = &replacement;
    se::HandleObject functions(se::Object::createPlainObject());
    se::HandleObject packet(se::Object::createPlainObject());
    Value invoke, create;
    if (!functions || !packet || !functions->defineFunction("apply", _SE(dispatchRestoredComponentMethod)) ||
        !functions->getProperty("apply", &invoke) || !functions->defineFunction("construct", _SE(constructRestoredComponentMethod)) ||
        !functions->getProperty("construct", &create)) return false;
    const struct {
        const char *name;
        RestoreMethod method;
    } entries[]{{"read", RestoreMethod::READ}, {"mount", RestoreMethod::MOUNT}, {"commit", RestoreMethod::COMMIT}};
    for (const auto &entry : entries) {
        const Value capture(static_cast<uint32_t>(entry.method));
        Value target, handler, apply, construct;
        if (!addition.get.toObject()->call({restore, Value(entry.name)}, nullptr, &target)) return false;
        if (!target.isObject() || !target.toObject()->isFunction()) return snapshot.raiseTypeError("Invalid public utility declaration");
        if (!addition.create.toObject()->call({Value::Null}, nullptr, &handler) ||
            !makeComponentTrap(invoke, capture, true, apply) || !makeComponentTrap(create, capture, true, construct) ||
            !handler.toObject()->defineOwnProperty("apply", apply) ||
            !handler.toObject()->defineOwnProperty("construct", construct)) return false;
        se::HandleObject proxy(se::Object::createObjectWithConstructor(addition.proxy.toObject(), {target, handler}));
        if (!proxy || !rememberRestorePrototypeConstructor(target, Value(proxy)) ||
            !packet->defineOwnProperty(entry.name, Value(proxy))) return false;
    }
    methods.setObject(packet, true);
    return true;
}

namespace {
bool readComponentSnapshotReceiver(const Value &invocation, Value &node, Value &nodeSlot) {
    return makeArgumentArray({Value::Undefined}, nodeSlot) &&
           copyAdditionValue(invocation, "1", nodeSlot, "0") &&
           nodeSlot.toObject()->getArrayElement(0, &node);
}

bool getComponentSnapshotView(se::State &state) {
    const auto &args = state.args();
    Value node, nodeSlot, original, writable;
    ComponentListResult result;
    if (!restoreSnapshotAdapters || args.size() != 4 || !args[0].isObject() || !args[3].isObject() ||
        !readComponentSnapshotReceiver(args[3], node, nodeSlot) ||
        !args[0].toObject()->getArrayElement(0, &original) ||
        !args[0].toObject()->getArrayElement(1, &writable)) return false;
    const auto &adapters = *restoreSnapshotAdapters;
    const bool ok = writable.toBoolean()
                        ? snapshotRestoredComponentList(node, adapters, result, nodeSlot)
                        : snapshotLegacyComponentList(node, original, adapters, result, nodeSlot);
    return ok && ensureComponentSlot(result) && projectSlotValue(addition.get, result.slot, state.rval());
}
SE_BIND_FUNC(getComponentSnapshotView)

bool setComponentSnapshotView(se::State &state) {
    const auto &args = state.args();
    Value node, nodeSlot, arguments, components;
    return restoreSnapshotAdapters && args.size() == 4 && args[3].isObject() &&
           readComponentSnapshotReceiver(args[3], node, nodeSlot) &&
           args[3].toObject()->getArrayElement(2, &arguments) && arguments.isObject() &&
           copyFirstArgument(arguments, components) &&
           registerRestoredComponentList(node, components, *restoreSnapshotAdapters, nodeSlot);
}
SE_BIND_FUNC(setComponentSnapshotView)
} // namespace

bool installComponentSnapshotView(const Value &prototype, const Value &descriptors,
                                  const ComponentSnapshotAdapters &adapters, bool writable) {
    const Value name("_components");
    Value expected, actual, oldGet, current, configurable, getter, captured;
    if (!descriptors.toObject()->getProperty("_components", &expected) || !expected.isObject() ||
        !addition.describe.toObject()->call({prototype, name}, nullptr, &actual)) return false;
    if (!actual.isObject()) return true;
    if (!expected.toObject()->getProperty("get", &oldGet) || !actual.toObject()->getProperty("get", &current) ||
        !actual.toObject()->getProperty("configurable", &configurable)) return false;
    if (!sameComponentMethod(oldGet, current) || !configurable.toBoolean()) return true;

    restoreSnapshotAdapters = &adapters;
    se::HandleObject callbacks(se::Object::createPlainObject());
    Value nativeGetter, installed;
    if (!callbacks || !callbacks->defineFunction("get", _SE(getComponentSnapshotView)) ||
        !callbacks->getProperty("get", &nativeGetter) || !makeArgumentArray({oldGet, Value(writable)}, captured) ||
        !createComponentCallback(nativeGetter, captured, "get", getter, 0, true) ||
        !actual.toObject()->defineOwnProperty("get", getter)) return false;
    if (writable) {
        Value oldSet, currentSet, nativeSetter, setter;
        if (!expected.toObject()->getProperty("set", &oldSet) || !actual.toObject()->getProperty("set", &currentSet)) return false;
        if (sameComponentMethod(oldSet, currentSet) || (oldSet.isUndefined() && currentSet.isUndefined())) {
            if (!callbacks->defineFunction("set", _SE(setComponentSnapshotView)) ||
                !callbacks->getProperty("set", &nativeSetter) ||
                !createComponentCallback(nativeSetter, Value::Undefined, "set", setter) ||
                !actual.toObject()->defineOwnProperty("set", setter)) return false;
        }
    }
    return addition.define.toObject()->call({prototype, name, actual}, nullptr, &installed) && installed.toBoolean();
}

namespace {
bool getWritableComponentList(const Value &nodeSlot, const WritableComponentAdapters &adapters, ComponentListResult &result) {
    ComponentCalls ops(restoreOperations(adapters.operations), adapters.raiseTypeError);
    Value node;
    bool staged = false;
    if (!ops.setup() || !nodeSlot.toObject()->getArrayElement(0, &node)) return false;
    if (node.isObject()) {
        if (!readComponentState(ops, node, 0, result) || !componentStateTruthy(ops, result, staged)) return false;
    } else if (!callSlotMember(ops, nodeSlot, "_shellState", addition.stagedState, "capture", result.slot) ||
               !ops.unpack(result.slot, result.value, staged)) return false;
    if (staged) return true;
    result = {};
    if (!callSlotMember(ops, nodeSlot, "_readComponents", addition.emptyArguments, "capture", result.slot)) return false;
    se::HandleObject functions(se::Object::createPlainObject());
    Value callback;
    if (!functions || !functions->defineFunction("edit", _SE(dispatchWritableComponentEdit)) || !functions->getProperty("edit", &callback)) return false;

    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    for (const char *edit : {"push", "splice"}) {
        Value object, define, method, captures, ignored;
        se::HandleObject descriptor(se::Object::createPlainObject());
        se::HandleObject arguments(se::Object::createArrayObject(3));
        if (!descriptor || !arguments || !makeArgumentArray({nodeSlot, result.slot, Value(edit)}, captures) ||
            !createComponentCallback(callback, captures, "value", method, 0, true) ||
            !descriptor->defineOwnProperty("value", method) || !ops.read(global, "Object", object) ||
            !ops.read(object, "defineProperty", define) || !copyAdditionValue(result.slot, "0", Value(arguments), "0") ||
            !arguments->defineOwnProperty("1", Value(edit)) || !arguments->defineOwnProperty("2", Value(descriptor)) ||
            !ops.invokeWithSlots(define, object, Value::Undefined, Value(arguments), nullptr, ignored)) return false;
    }
    return true;
}

bool readWritableMember(const ComponentCalls &ops, const Value &ownerSlot, const char *name, Value &slot) {
    Value owner;
    if (!ownerSlot.toObject()->getArrayElement(0, &owner)) return false;
    if (owner.isObject()) return ops.readSlot(owner, Value(name), owner, slot);
    bool nullish = false;
    if (!isNullishSlot(ops, owner, ownerSlot, nullish)) return false;
    if (nullish) return ops.raise("Cannot convert undefined or null to object");
    return ops.member(owner, ownerSlot, name, slot);
}

bool readArrayMethod(const ComponentCalls &ops, const Value &global, const char *name, Value &slot) {
    Value array, prototype;
    return ops.readSlot(global, Value("Array"), global, array) &&
           readWritableMember(ops, array, "prototype", prototype) && readWritableMember(ops, prototype, name, slot);
}

bool refreshWritableComponentList(const ComponentCalls &ops, const Value &global, const Value &viewSlot,
                                  const Value &nextSlot, const WritableComponentAdapters &adapters) {
    Value spliceSlot, splice, invokerSlot, invoker, view, length, ignored;
    if (!readArrayMethod(ops, global, "splice", spliceSlot) || !spliceSlot.toObject()->getArrayElement(0, &splice) ||
        !readWritableMember(ops, spliceSlot, "call", invokerSlot) || !invokerSlot.toObject()->getArrayElement(0, &invoker) ||
        !viewSlot.toObject()->getArrayElement(0, &view) || !readWritableMember(ops, viewSlot, "length", length)) return false;

    const bool direct = sameComponentMethod(invoker, adapters.functionCall);
    se::HandleObject arguments(se::Object::createArrayObject(direct ? 2 : 3));
    if (!arguments || (!direct && !copyAdditionValue(viewSlot, "0", Value(arguments), "0")) ||
        !arguments->defineOwnProperty(direct ? "0" : "1", Value(0)) ||
        !copyAdditionValue(length, "0", Value(arguments), direct ? "1" : "2")) return false;
    struct Append {
        Value arguments;
        uint32_t index;
    } append{Value(arguments), direct ? 2U : 3U};
    if (!iterateRestoredValues(ops, nextSlot, adapters.visit, &append, [](void *data, const Value &item) {
            auto &state = *static_cast<Append *>(data);
            return copyAdditionValue(item, "0", state.arguments, std::to_string(state.index++).c_str());
        })) return false;
    return direct ? ops.invokeWithSlots(splice, view, viewSlot, append.arguments, nullptr, ignored)
                  : ops.invokeWithSlots(invoker, splice, spliceSlot, append.arguments, nullptr, ignored);
}
bool editWritableComponentList(const Value &nodeSlot, const Value &viewSlot, const char *edit, const Value &arguments,
                               const WritableComponentAdapters &adapters, Value &resultSlot) {
    ComponentCalls ops(restoreOperations(adapters.operations), adapters.raiseTypeError);
    const Value global(se::ScriptEngine::getInstance()->getGlobalObject());
    se::HandleObject invocation(se::Object::createArrayObject(3));
    Value next, reflect, apply, method, staged, ignored;
    return invocation && ops.initialize() && callSlotMember(ops, nodeSlot, "_readComponents", addition.emptyArguments, "capture", next) &&
           ops.read(global, "Reflect", reflect) && ops.read(reflect, "apply", apply) && readArrayMethod(ops, global, edit, method) &&
           copyAdditionValue(method, "0", Value(invocation), "0") && copyAdditionValue(next, "0", Value(invocation), "1") &&
           invocation->defineOwnProperty("2", arguments) &&
           ops.invokeWithSlots(apply, reflect, Value::Undefined, Value(invocation), "capture", resultSlot) &&
           makeArgumentArray({Value(0), Value::Undefined}, staged) && copyAdditionValue(next, "0", staged, "1") &&
           callSlotMember(ops, nodeSlot, "_shellState", staged, nullptr, ignored) && adapters.commit(nodeSlot) &&
           refreshWritableComponentList(ops, global, viewSlot, next, adapters);
}
} // namespace

} // namespace cc::bindings
#endif
