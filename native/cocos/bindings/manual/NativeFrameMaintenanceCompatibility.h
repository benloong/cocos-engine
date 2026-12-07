/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include "bindings/manual/NativeLegacyBinding.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <functional>

namespace se {
class Value;
}

namespace cc::bindings::frame_maintenance_compat {
using Value = LegacyBindingValue;
using Object = v8::Local<v8::Object>;
using Arguments = LegacyBindingArguments;

// Tags in the shared legacy binding dispatcher. None are script exports.
enum Method : int32_t {
    CONTAINER_ADD = 0x30000,
    CONTAINER_REMOVE,
    SCALABLE_DESTROY,
    POOL_DESTROY,
    POOL_ALLOC,
    POOL_FREE,
    POOL_FREE_ARRAY,
    POOL_SHRINK,
    POOL_CONSTRUCT,
    FRAME_MAINTENANCE_UPDATE,
    FRAME_MAINTENANCE_SHRINK,
};

struct Services {
    void (*initialize)();
    bool (*read)(Value, Value, Value &);
    bool (*write)(Value, Value, Value);
    bool (*invoke)(Value, Value, const Arguments &, Value &);
    bool (*readGlobal)(const char *, Value &);
    bool (*passiveProperty)(Value, Value, const char *, Value &);
    bool (*sourceMatches)(Value, const char *);
    bool (*install)(Object, Object, const char *, Method, int, Arguments, bool);
    bool (*makePoolConstructor)(Value, bool, Value &, Value &);
    bool (*construct)(Value, const Arguments &, Value, Value &);
    bool (*allocate)(Value, Value &);
    bool (*readParentDestroy)(Value, Value, Value &);
    bool (*warn)(unsigned, const Arguments &);
    bool (*removeElement)(Value, Value);
    bool (*directorScope)(const std::function<bool()> &);
};

const Services &services();
bool usesLegacyCallbackBridge(se::Object *callback);
bool installPoolLifecycle(se::Object *manager, se::Object *shrink, se::Value *update, se::Value *shrinkManager, bool registered);
bool configurePool(Value setup, Value &response);
bool dispatch(Method kind, Object data, Value receiver, const Arguments &arguments, Value &result);
} // namespace cc::bindings::frame_maintenance_compat
#endif
