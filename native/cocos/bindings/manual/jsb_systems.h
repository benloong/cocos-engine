/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once
namespace se {
class Object;
}
bool register_director_systems(se::Object *directorClass);
// Binding-private callback selection, with no additional script entry point.
void configure_native_system_callbacks();
