/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include "bindings/jswrapper/SeApi.h"

namespace cc::bindings {

bool componentFlags(se::State &s);

} // namespace cc::bindings

#if defined(CC_NATIVE_DIRECTOR)
    #include <functional>
    #include "core/assets/Prefab.h"

namespace cc::bindings {

bool initializeComponentFlagAccessors(se::Object *node);
bool rememberComponentGetters(se::Object *prototype);
bool installComponentHierarchyGetter(const se::Value &prototype, const se::Value &descriptors);
bool installComponentUuidGetter(const se::Value &prototype, const se::Value &descriptors);
bool getComponentClassName(const se::Value &input, se::Value &result, bool (*raiseTypeError)(const char *));
bool createComponentCleanupIntrinsics(se::Value &result);
bool accessScriptComponentOwner(const se::Value &receiver, bool remove);
bool createLegacyScriptConstructorIntrinsics(se::Value &result, bool (*throwScriptValue)(const se::Value &));
bool storeRestoredComponentNode(const se::Value &state, const se::Value &component, const se::Value &owner,
                                bool (*raiseTypeError)(const char *));
bool installComponentLifecycleGetter(const se::Value &prototype, const se::Value &descriptors,
                                    const char *name, const char *field, se::Value &installed);
bool isComponentHierarchyGetter(const se::Value &getter);
bool rememberComponentActivation(se::Object *node, bool (*callback)(se::State &));
enum class ComponentActivationHookMode { REQUIRED,
                                         REPORT_FAILURE,
                                         DESTROY };
using ComponentActivationHook = bool (*)(const se::Value &, const char *, ComponentActivationHookMode);
void configureComponentActivationHooks(const se::Value &dispatcher, const se::Value &callerState,
                                       ComponentActivationHook invokeWithCompatibility);
bool dispatchComponentActivationHook(const se::Value &dispatcher, const se::Value &receiver, const char *name,
                                     ComponentActivationHookMode mode, bool &handled);
bool invokeComponentActivationHook(const se::Value &receiver, const char *name, ComponentActivationHookMode mode,
                                   bool (*raiseTypeError)(const char *));
bool invokeComponentHook(const se::Value &receiver, const char *name, const se::ValueArray &arguments,
                         bool (*raiseTypeError)(const char *), const se::Value *reader = nullptr);
bool bindComponentHookReader(const se::Value &receiver, const se::Value &name, se::Value &reader);
bool reportComponentActivationFailure(const se::Value &state, const se::Value &arguments,
                                      bool (*raiseTypeError)(const char *));
bool deliverComponentActivationError(const se::Value &state, const se::Value &thrown,
                                     bool &rethrowOriginal, bool (*raiseTypeError)(const char *));
enum class ComponentFlagInstallResult { INSTALLED,
                                        NOT_CALLABLE,
                                        SCRIPT_ERROR };
ComponentFlagInstallResult installComponentFlagProperty(const se::Value &receiver);
struct ComponentStateOperations {
    bool (*raiseTypeError)(const char *message);
    bool (*raiseError)(const char *message);
    bool (*activate)(const se::Value &arguments);
};
bool installComponentPublicAdapters(const se::Value &prototype, const se::Value &descriptors, const se::Value &state,
                                    const ComponentStateOperations &operations);
bool installComponentDestructionShell(const se::Value &prototype, const se::Value &descriptors, const se::Value &setup,
                                      const ComponentStateOperations &operations);
bool installNodeDestructionShell(const se::Value &prototype, const se::Value &descriptors,
                                 const ComponentStateOperations &operations);
bool configureFieldCleanup(const se::Value &setup, const se::Value &legacy, bool (*raiseTypeError)(const char *));
bool getFieldClassAttrs(const se::Value &ctor, se::Value &result);
bool createFieldDestructor(bool strictReceiver, bool (*raiseTypeError)(const char *), se::Value &result);
bool installObjectFieldDestructor(const se::Value &prototype, const se::Value &descriptors, bool (*raiseTypeError)(const char *));
bool resetNodeShellFields(const se::Value &owner, const se::Value &runtimeViews, const char *const *runtimeNames,
                          const std::vector<se::Value> &runtimeGetters, const se::Value &hook, bool &invokedCustom);
bool readOptionalNodeDestruct(const se::Value &owner, se::Value &method, bool &missing);
bool readNodeProcessorCleanupFlags(const se::Value &processor, bool &hasState);
bool allocateNodeView(const se::Value &constructor, se::Value &result);
bool createNodeMathView(const se::Value &constructor, const se::Value &base, bool rotation, bool scale,
                        se::Value &result, bool (*raiseTypeError)(const char *));
bool initializeNodeTransformViews(const se::Value &owner, const se::Value &vec3, const se::Value &quat,
                                  const se::Value &base, bool includeEuler,
                                  bool (*installCoordinates)(const se::Value &, const se::Value &),
                                  bool (*raiseTypeError)(const char *));
bool createNodeCoordinateAccessors(const se::Value &values, uint32_t offset, uint32_t index,
                                    se::Value &getter, se::Value &setter, bool (*raiseTypeError)(const char *));
bool isNodePrefabCoordinateSetter(const se::Value &setter, uint32_t offset, uint32_t index,
                                  const double *storage);
bool createNodeVectorAccessors(const se::Value &view, const se::Value &keys, se::Value &getter, se::Value &setter,
                                bool (*visitCoordinates)(const se::Value &, const se::Value &),
                                bool (*raiseTypeError)(const char *));
bool publishNodeTransformAccessor(const se::Value &arguments, const se::Value &getter, const se::Value &setter,
                                   bool (*raiseTypeError)(const char *));
bool createNodeProcessorView(const se::Value &target, const se::Value &newTarget, const se::Value &nodeSlot,
                             const se::Value &base, se::Value &result, bool (*raiseTypeError)(const char *));
bool createNodeProcessorConstructor(const se::Value &base, se::Value &target, se::Value &prototype, se::Value &constructor,
                                    bool (*raiseTypeError)(const char *));
struct ScriptNodeViewOperations {
    bool (*createProcessor)(se::Object *, se::Value &);
    bool (*createUIProps)(se::Value &);
    bool (*installUIAccessor)(se::Object *);
    bool (*installTransforms)(se::Object *);
};
bool initializeScriptNodeRuntimeViews(se::Object *owner, const ScriptNodeViewOperations &operations,
                                      bool (*raiseTypeError)(const char *));
struct ScriptNodeShellOperations {
    void (*prepareOwner)(se::Object *);
    bool (*initializeViews)(se::Object *);
    bool (*resolveScene)(se::Object *, const se::Value &, se::Value &, bool &);
    bool (*raiseTypeError)(const char *);
};
bool createScriptNodeShellConstructor(const se::Value &legacy, const ScriptNodeShellOperations &operations,
                                      se::Value &result);
bool installScriptSceneShellConstructor(const se::Value &prototype, const se::Value &descriptors,
                                        const se::Value &nodeClass, bool (*raiseTypeError)(const char *));
bool installScriptSceneViewAccessors(const se::Value &prototype, const se::Value &descriptors,
                                     bool (*raiseTypeError)(const char *));
bool visitFieldKeys(const se::Value &receiver, const std::function<bool(const se::Value &)> &visit);
bool createFieldCleanupExecutor(const se::Value &plan, bool enumerate, se::Value &result);
bool installComponentStateProperties(const se::Value &state, const se::Value &receiver,
                                     const ComponentStateOperations &operations);
bool installBorrowedComponentStateProperties(const se::Value &state, const se::Value &receiverSlot,
                                             const ComponentStateOperations &operations);
bool installComponentStateHelpers(const se::Value &packet, const se::Value &state,
                                  const se::Value &classOperations, const ComponentStateOperations &operations);
bool clearComponentStateSlot(const se::Value &state, const se::Value &classOperations,
                             const se::Value &slot, bool (*raiseTypeError)(const char *));
bool getLocalEnabledSetterPrototype(const se::Value &setter, se::Value &prototype);
bool setLocalComponentEnabled(const se::Value &native, const se::Value &receiver, const se::Value &arguments,
                              bool (*raiseTypeError)(const char *message), const se::Value *nativeSlot = nullptr);
struct ComponentAccessorValue {
    se::Value value;
    bool captured{false};
};
bool getComponentNode(const se::Value &state, const se::Value &native, const se::Value &receiver,
                      ComponentAccessorValue &result, bool (*raiseTypeError)(const char *message),
                      const se::Value *nativeSlot = nullptr);
bool getLocalComponentEnabled(const se::Value &native, const se::Value &receiver,
                              ComponentAccessorValue &result, bool (*raiseTypeError)(const char *message),
                              const se::Value *nativeSlot = nullptr);
bool getComponentEnabled(const se::Value &receiver, bool inHierarchy, ComponentAccessorValue &result,
                         bool (*raiseTypeError)(const char *message));
bool prepareComponentEnabledWrite(const se::Value &receiver, const se::Value &arguments,
                                  se::Value &activationArguments, bool (*raiseTypeError)(const char *message));
struct ComponentActivationScope {
    se::Value callerWriter;
    se::Value previous;
    se::Value envelope;
};
bool beginComponentActivation(const se::Value &componentState, ComponentActivationScope &scope,
                              bool (*raiseTypeError)(const char *message));
bool dispatchComponentActivation(const se::Value &arguments, ComponentAccessorValue &returned,
                                 bool (*raiseTypeError)(const char *message));
bool readComponentActivationResult(const ComponentActivationScope &scope, const ComponentAccessorValue &returned,
                                   se::Value &thrown, bool &success);
bool restoreComponentActivation(const ComponentActivationScope &scope, bool (*raiseTypeError)(const char *message));
bool setComponentNode(const se::Value &state, const se::Value &native, const se::Value &receiver,
                      const se::Value &arguments, bool (*raiseTypeError)(const char *message),
                      bool (*raiseError)(const char *message), const se::Value *nativeSlot = nullptr);
bool markComponentPrefabSetter(const se::Value &setter, Prefab::CacheNativeField field);
bool isComponentPrefabSetter(const se::Value &setter, Prefab::CacheNativeField field);

} // namespace cc::bindings
#endif
