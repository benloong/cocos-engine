/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once
#include "bindings/manual/NativeLegacyBinding.h"

namespace se {
class Object;
class State;
}
bool register_director_systems(se::Object *directorClass);

namespace cc::bindings {
bool registerDirectorSystems(se::State &s);
bool addDirectorSystem(se::State &s);
bool removeDirectorSystem(se::State &s);
bool readDirectorSystems(se::State &s);
}

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <functional>

namespace cc::bindings::systems_compat {
using Value = LegacyBindingValue;
using Object = v8::Local<v8::Object>;
using Arguments = LegacyBindingArguments;

enum Method : int32_t {
    NO_SETTER = 0,
    SYSTEM_GET = 0x50000,
    SYSTEM_SET,
    SYSTEM_SORT,
    SYSTEM_EMPTY,
    DIRECTOR_REGISTER,
    DIRECTOR_UNREGISTER,
    DIRECTOR_SYSTEM_FIND,
    DIRECTOR_SYSTEM_MATCH,
    DIRECTOR_SYSTEMS_VIEW,
};

struct Services {
    bool (*read)(Value, Value, Value &);
    bool (*write)(Value, Value, Value);
    bool (*invoke)(Value, Value, const Arguments &, Value &);
    bool (*make)(Method, const char *, int, Arguments, Value &);
    bool (*install)(Object, Object, const char *, Method, int, bool, Method, Arguments, bool);
    bool (*directorScope)(const std::function<bool()> &);
};

// Private adapters for the existing Node shell installation protocol.
const Services &services();
bool usesDirectRegistration();
bool installSystem(Value system);
bool installDirectorRegistration(Object owner, Object descriptors, Object prototype, Object prototypeDescriptors,
                                 Value director, Value runtime);
bool installDirectorList(Object owner, Object descriptors, Value director);
bool dispatch(Method kind, Object data, Value receiver, const Arguments &arguments, Value &result);
} // namespace cc::bindings::systems_compat
#endif
