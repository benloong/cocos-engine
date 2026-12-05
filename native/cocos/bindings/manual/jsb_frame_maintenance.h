/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once
namespace se {
class Object;
}
namespace cc {
class RootObjectPoolBase;
}
bool register_root_pool_maintenance(cc::RootObjectPoolBase *pool);
void unregister_root_pool_maintenance(cc::RootObjectPoolBase *pool);
void flush_retired_root_pool_views();
bool register_frame_maintenance(se::Object *directorClass);
bool update_frame_maintenance(double dt);
