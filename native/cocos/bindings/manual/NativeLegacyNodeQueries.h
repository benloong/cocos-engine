/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
namespace se {
class Object;
}
// Reuses the private shell metadata endpoint in profiles without Native Director.
// No query implementation type is exported to scripts.
bool register_legacy_node_queries(se::Object* nodeClass);
