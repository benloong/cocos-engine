/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once
#include "bindings/jswrapper/SeApi.h"
namespace cc::core {
class Scheduler;
}
bool register_native_scheduler(se::Object *jsb);
cc::core::Scheduler *get_native_scheduler(se::Object *object);
bool is_native_scheduler_update(se::Object *method);
// Binding-private callback selection; no additional script entry point.
void configure_native_scheduler_callbacks(se::Object *update);

namespace cc::bindings {
bool registerDirectorScheduler(se::State &s);
bool bindDirectorScheduler(se::State &s);
bool usesGeneratedDirectorScheduler();
bool scheduleScriptTimer(se::State &s);
bool scheduleScriptUpdate(se::State &s);
bool pauseScriptTargets(se::State &s);
bool dispatchLegacyScheduler(se::State &s);
}
