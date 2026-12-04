/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include "bindings/jswrapper/SeApi.h"

namespace cc {
namespace bindings {

#if defined(CC_NATIVE_COMPONENT_API)
bool initializeComponentViews();
bool rememberComponentView(const se::Value &view);
bool installGeneratedChildQueries(se::Object *nodeClass);
bool dispatchGeneratedChildQuery(const se::Value &first, const se::Value &target,
                                 const se::Value &receiver, const se::Value &arguments, se::Value &result);
#endif
bool installFirstComponentQueries(se::Object *metadata, const char *section, bool &installed);
bool initializeLegacyComponentQueries(se::Object *nodeClass);
bool installLegacyDirectorQueries(const se::Value &setup, bool generatedFirst);
bool installLegacyRollbackQueries(se::State &state);
bool dispatchLegacyComponentQuery(const se::Value &config, const se::Value &invocation, se::Value &result);
bool findLegacyComponents(const se::Value &arguments, bool many, bool filterDestroyed,
                          bool numericLength, se::Value &result);
bool findLegacyChildComponents(const se::Value &owner, const se::Value &arguments,
                               bool many, se::Value &result);
bool queryLegacyNodeComponents(const se::Value &owner, const se::Value &registry,
                               const se::Value &arguments, bool many, bool descendants, se::Value &result);
bool validateScriptComponentBase(const se::Value &classes, const se::Value &operations, const se::Value &type,
                                 const char *const *names, size_t count);

bool validateConstructedComponent(const se::Value &intrinsics, const se::Value &instance,
                                  const se::Value &constructor);
bool matchesComponentInstance(const se::Value &intrinsics, const se::Value &instanceSlot,
                              const se::Value &constructor, bool &matches);

bool findComponentsInView(const se::Value &intrinsics, const se::Value &node,
                          const se::Value &type, const se::Value *output, se::Value &result);
bool findComponentsInChildren(const se::Value &intrinsics, const se::Value &children,
                              const se::Value &type, const se::Value *output, se::Value &result);
bool queryNodeComponents(const se::Value &intrinsics, bool first, bool descendants, const se::Value &receiver,
                         const se::Value &arguments, se::Value &result);
bool prepareFirstComponentResult(const se::Value &setup, const se::Value &receiver,
                                 const se::Value &arguments, se::Value &result);

} // namespace bindings
} // namespace cc
