/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once

namespace se {
class Object;
class State;
}
bool register_director_systems(se::Object *directorClass);

namespace cc {
class Director;
}

namespace cc::bindings {
bool registerDirectorSystem(Director &director, se::State &s);
bool unregisterDirectorSystem(Director &director, se::State &s);
}
