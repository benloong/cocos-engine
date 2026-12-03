/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include "bindings/jswrapper/SeApi.h"

namespace cc::bindings {

bool readComponentMountHooks(const se::Value &get, const se::Value &component, uint8_t &hooks);
bool initializeComponentMount(se::Object *prototype);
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

} // namespace cc::bindings
