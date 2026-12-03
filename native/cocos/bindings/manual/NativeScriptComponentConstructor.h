/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include <string>

#include "bindings/jswrapper/SeApi.h"

namespace cc::bindings {

std::string nextScriptComponentClassId();
void resetScriptComponentClassIds();

bool installScriptComponentConstructor(const se::Value &setup, const se::Value &operations, const se::Value &classes,
                                       const se::Value &state, const se::Value &packet);

bool constructScriptComponent(const se::Value &setup, const se::Value &classes, const se::Value &install,
                              const se::Value &target, const se::Value &arguments, const se::Value &newTarget,
                              se::Value &result);

} // namespace cc::bindings
