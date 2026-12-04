/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include "bindings/jswrapper/SeApi.h"
#include "bindings/manual/ScriptValueSlots.h"
#include <cstddef>
#include <functional>

namespace cc::bindings {

bool readComponentMountHooks(const se::Value &get, const se::Value &component, uint8_t &hooks);
bool initializeComponentMount(se::Object *prototype, se::Object *nodeClass);
bool rememberComponentShellState(se::Object *prototype);
bool rememberNodeSetActive(se::Object *prototype);
void rememberComponentFrameGetter(const char *name, const se::Value &getter);
void resetComponentFrameGetters();
bool readComponentFrameHooks(const se::Value &receiver, uint8_t &hooks);
bool readLiveComponentFrameHooks(const se::Value &receiver, uint8_t &hooks);
bool resolveNamedComponent(const se::Value &operations, const se::Value &registry, const se::Value &nameSlot,
                           se::Value &constructor, bool &found);
bool resolveDirectComponent(const se::Value &operations, const se::Value &classes,
                            const se::Value &type, const char *&name);
enum class ComponentClassMatch { MATCH,
                                 NO_MATCH,
                                 NOT_CALLABLE,
                                 SCRIPT_ERROR };
ComponentClassMatch matchScriptComponentClass(const se::Value &operations, const se::Value &type, const se::Value &base);
bool invokeComponentMount(const se::Value &operations, const se::Value &node, const se::Value &component, uint8_t hooks, bool &attached);
bool clearRestoredComponentNode(const se::Value &operations, const se::Value &state, const se::Value &component);

struct NodeAdditionAdapters {
    const se::Value &classes;
    const se::Value &operations;
    const se::Value &registry;
    const se::Value &legacy;
    const char *const *nativeTypes;
    size_t nativeTypeCount;
    bool (*legacyAdd)(const se::Value &setup, const se::Value &invocation, se::Value &result);
    bool (*throwDiagnostic)(const se::Value &exception);
    bool (*commitMount)(const se::Value &node, const se::Value &componentSlot);
    bool (*finishLegacy)(const se::Value &setup, const se::Value &node, const se::Value &type, const char *direct, bool editor,
                         const se::Value &intrinsics, const se::Value &instance, se::Value &result);
    bool (*raiseTypeError)(const char *message);
};

bool installNodeComponentAddition(const se::Value &prototype, const se::Value &descriptors, const se::Value &setup,
                                  const NodeAdditionAdapters &adapters);
bool dispatchNodeComponentAddition(const se::Value &setup, const se::Value &invocation, se::Value &result);
bool dispatchNodeActiveSetter(const se::Value &operations, const se::Value &invocation);
bool installNodeActiveSetter(const se::Value &prototype, const se::Value &descriptors, const se::Value &operations,
                             bool (*raiseTypeError)(const char *));

struct ComponentRestoreAdapters {
    const se::Value &operations;
    const se::Value &classes;
    const se::Value &restore;
    const se::Value &getHook;
    const se::Value &call;
    const se::Value &state;
    bool (*raiseTypeError)(const char *message);
};

bool mountRestoredComponent(const se::Value &node, const se::Value &componentSlot, const ComponentRestoreAdapters &adapters,
                            const se::Value &nodeSlot = se::Value::Undefined);

struct ComponentReplacementAdapters {
    const ComponentRestoreAdapters &mount;
    const se::Value &construct;
    VisitScriptIteratorValue visit;
};

bool replaceRestoredComponents(const se::Value &node, const ComponentReplacementAdapters &adapters,
                               const se::Value *stagedSlot = nullptr, const se::Value &nodeSlot = se::Value::Undefined);
bool visitComponentIteratorValue(void *data, bool (*visit)(void *), bool (*close)(void *));

struct ComponentRestoreScopeAdapters {
    const se::Value &operations;
    const se::Value &construct;
    const se::Value &legacy;
    se::Value &scope;
    VisitScriptIteratorValue visit;
    bool (*commit)(const se::Value &nodeSlot);
    bool (*raiseTypeError)(const char *message);
};

bool runComponentRestoreScope(const se::Value &restore, const ComponentRestoreScopeAdapters &adapters, se::Value &resultSlot);
using RunComponentRestoreScope = bool (*)(const se::Value &restore, se::Value &resultSlot);
bool installComponentRestoreScope(const se::Value &owner, const se::Value &descriptors, RunComponentRestoreScope restore);

struct ComponentSnapshotAdapters {
    const se::Value &operations;
    const se::Value &scope;
    const se::Value &legacy;
    const se::Value &serialization;
    const se::Value &restore;
    bool (*commit)(const se::Value &node, const se::Value &stagedSlot, const se::Value &nodeSlot);
    bool (*raiseTypeError)(const char *message);
};

bool registerRestoredComponentList(const se::Value &node, const se::Value &listSlot, const ComponentSnapshotAdapters &adapters,
                                   const se::Value &nodeSlot = se::Value::Undefined);
struct ComponentListResult {
    se::Value value;
    se::Value slot;
};

bool readRestoredComponentList(const se::Value &node, const ComponentSnapshotAdapters &adapters, ComponentListResult &result,
                               const se::Value &nodeSlot = se::Value::Undefined);
bool snapshotRestoredComponentList(const se::Value &node, const ComponentSnapshotAdapters &adapters, ComponentListResult &result,
                                   const se::Value &nodeSlot = se::Value::Undefined);
bool snapshotLegacyComponentList(const se::Value &node, const se::Value &original,
                                 const ComponentSnapshotAdapters &adapters, ComponentListResult &result, const se::Value &nodeSlot);
bool installRestoredComponentMethods(const se::Value &restore, const ComponentSnapshotAdapters &snapshot,
                                     const ComponentReplacementAdapters &replacement, se::Value &methods);
bool installComponentSnapshotView(const se::Value &prototype, const se::Value &descriptors,
                                  const ComponentSnapshotAdapters &adapters, bool writable);
bool raiseComponentTypeError(const char *message);
bool raiseComponentScriptValue(const se::Value &slot);
bool runComponentCleanup(const std::function<bool()> &body, const std::function<bool()> &cleanup);

struct WritableComponentAdapters {
    const se::Value &operations;
    const se::Value &functionCall;
    bool (*commit)(const se::Value &nodeSlot);
    VisitScriptIteratorValue visit;
    bool (*raiseTypeError)(const char *message);
};

bool installWritableComponentList(const se::Value &prototype, const se::Value &descriptors,
                                  const WritableComponentAdapters &adapters);

} // namespace cc::bindings
