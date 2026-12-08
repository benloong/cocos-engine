/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once
#include "bindings/jswrapper/SeApi.h"
namespace cc {
class Director;
}

namespace cc::core {
class Scheduler;
}
bool register_native_scheduler(se::Object *jsb);
cc::core::Scheduler *get_native_scheduler(se::Object *object);

namespace cc::bindings {
bool setDirectorScheduler(Director &director, const se::Value &value);
bool scheduleScriptTimer(se::State &s);
bool scheduleScriptUpdate(se::State &s);
bool pauseScriptTargets(se::State &s);
}
