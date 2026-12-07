/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once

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
