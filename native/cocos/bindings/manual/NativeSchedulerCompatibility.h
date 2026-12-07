/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include "bindings/manual/NativeLegacyBinding.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
namespace cc::bindings::scheduler_compat {
using Value = LegacyBindingValue;
using Object = v8::Local<v8::Object>;
using Arguments = LegacyBindingArguments;

// Tags for the shared legacy dispatcher, private to the bindings.
enum Method : int32_t {
    NO_SETTER = 0,
    SCHEDULER_ENSURE = 0x40000,
    SCHEDULER_PUBLIC,
    SCHEDULER_TRACK,
    SCHEDULER_ENABLE_TARGET,
    SCHEDULER_NEXT_ID,
    SCHEDULER_ASSERT,
    SCHEDULER_CONSTRUCT,
    SCHEDULER_CONSTRUCTOR_CALL,
    SCHEDULER_MAP,
    SCHEDULER_UNSCHEDULE_ALL,
    SCHEDULER_UNSCHEDULE_PRIORITY,
    DIRECTOR_SCHEDULER_GET,
    DIRECTOR_SCHEDULER_SET,
    DIRECTOR_SCHEDULER_VIEW,
    DIRECTOR_SET_SCHEDULER,
};

struct Services {
    void (*initialize)();
    bool (*read)(Value, Value, Value &);
    bool (*write)(Value, Value, Value);
    bool (*invoke)(Value, Value, const Arguments &, Value &);
    bool (*readGlobal)(const char *, Value &);
    bool (*booleanValue)(Value, Value &);
    bool (*indexBefore)(double, Value, bool &);
    bool (*objectMethod)(const char *, Value &, Value &);
    bool (*deleteProperty)(Value, Value);
    bool (*readParent)(Value, Value &);
    bool (*allocate)(Value, Value &);
    bool (*construct)(Value, const Arguments &, Value, Value &);
    bool (*make)(Method, const char *, int, Arguments, Value &);
    bool (*tag)(Value, Method, Arguments);
    bool (*install)(Object, Object, const char *, Method, int, bool, Method, Arguments, bool);
    bool (*configureSystem)(Value);
};

const Services &services();
bool configure(Object metadata, Value &response);
bool installDirectorView(Value setup, Value &owner, Value &prototype, Value &descriptors);
bool installDirectorSetScheduler(Object prototype, Object descriptors, Value type);
bool hasRuntime();
bool hasDirector();
Value boundDirector();
bool tagAssert(Value method);
bool dispatch(Method kind, Object data, Value receiver, const Arguments &arguments, Value &result);
void reset();
} // namespace cc::bindings::scheduler_compat
#endif
