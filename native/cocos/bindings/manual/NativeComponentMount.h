/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include "bindings/jswrapper/SeApi.h"
#include <cstddef>

namespace cc::bindings {

bool readComponentMountHooks(const se::Value &get, const se::Value &component, uint8_t &hooks);
bool initializeComponentMount(se::Object *prototype);
bool rememberComponentShellState(se::Object *prototype);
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
    bool (*legacyAdd)(const se::Value &setup, const se::Value &invocation, bool editorRead, se::Value &result);
    bool (*addDiagnosticValues)(const se::Value &left, const se::Value &right, se::Value &result);
    bool (*throwDiagnostic)(const se::Value &exception);
    bool (*commitMount)(const se::Value &node, const se::Value &component);
    bool (*finishLegacy)(const se::Value &setup, const se::Value &node, const se::Value &type, const char *direct,
                         const se::Value &intrinsics, const se::Value &instance, se::Value &result);
    bool (*raiseTypeError)(const char *message);
};

bool installNodeComponentAddition(const se::Value &prototype, const se::Value &descriptors, const se::Value &setup,
                                  const NodeAdditionAdapters &adapters);

struct ComponentRestoreAdapters {
    const se::Value &operations;
    const se::Value &classes;
    const se::Value &restore;
    const se::Value &getHook;
    const se::Value &call;
    bool (*rejectedMount)(const se::Value &node);
    bool (*clearOwner)(const se::Value &component);
    bool (*raiseTypeError)(const char *message);
};

bool mountRestoredComponent(const se::Value &node, const se::Value &component, const ComponentRestoreAdapters &adapters);

using IterateRestoredValues = bool (*)(const se::Value &listSlot, void *data, bool (*visit)(void *, const se::Value &));

struct ComponentReplacementAdapters {
    const ComponentRestoreAdapters &mount;
    const se::Value &construct;
    bool (*invalid)(const se::Value &node);
    bool (*legacyMount)(const se::Value &node, const se::Value &componentSlot);
    bool (*inside)(const se::Value &lengthSlot, uint32_t index, bool &result);
    IterateRestoredValues iterate;
    void *exception;
    void (*saveException)(void *exception);
    void (*restoreException)(void *exception, bool restored);
};

bool replaceRestoredComponents(const se::Value &node, const ComponentReplacementAdapters &adapters, const se::Value *stagedSlot = nullptr);

struct ComponentRestoreScopeAdapters {
    const se::Value &operations;
    const se::Value &construct;
    const se::Value &legacy;
    se::Value &scope;
    IterateRestoredValues iterate;
    bool (*commit)(const se::Value &nodeSlot);
    bool (*destructure)(const se::Value &entrySlot, se::Value &nodeSlot, se::Value &previousSlot);
    bool (*legacyRollback)(const se::Value &nodeSlot, const se::Value &previousSlot);
    bool (*restoreCloning)(const se::Value &gameSlot, const se::Value &valueSlot);
    bool (*raiseTypeError)(const char *message);
    void *exception;
    void (*saveException)(void *exception);
    void (*restoreException)(void *exception, bool restored);
};

bool runComponentRestoreScope(const se::Value &restore, const ComponentRestoreScopeAdapters &adapters, se::Value &resultSlot);

struct ComponentSnapshotAdapters {
    const se::Value &operations;
    const se::Value &scope;
    const se::Value &legacy;
    const se::Value &serialization;
    const se::Value &restore;
    bool (*commit)(const se::Value &node, const se::Value &stagedSlot);
    bool (*raiseTypeError)(const char *message);
};

bool registerRestoredComponentList(const se::Value &node, const se::Value &listSlot, const ComponentSnapshotAdapters &adapters);
struct ComponentListResult {
    se::Value value;
    se::Value slot;
};

bool readRestoredComponentList(const se::Value &node, const ComponentSnapshotAdapters &adapters, ComponentListResult &result);
bool snapshotRestoredComponentList(const se::Value &node, const ComponentSnapshotAdapters &adapters, ComponentListResult &result);

struct WritableComponentAdapters {
    const se::Value &operations;
    const se::Value &functionCall;
    bool (*createEdit)(const se::Value &node, const se::Value &viewSlot, const char *edit, se::Value &method);
    bool (*commit)(const se::Value &node);
    IterateRestoredValues iterate;
    bool (*raiseTypeError)(const char *message);
};

bool getWritableComponentList(const se::Value &node, const WritableComponentAdapters &adapters, ComponentListResult &result);
bool editWritableComponentList(const se::Value &node, const se::Value &viewSlot, const char *edit, const se::Value &arguments,
                               const WritableComponentAdapters &adapters, se::Value &resultSlot);

} // namespace cc::bindings
