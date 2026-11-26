/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
namespace se { class Object; }
namespace cc { class Node; }
bool register_pointer_touch_state(se::Object* directorClass);
bool has_native_pointer_touch_fields(se::Object* processor);
bool uses_native_touch_claims(se::Object* processor);
bool has_legacy_dispatching_touch(cc::Node* node);
void retain_pointer_touch_peer(cc::Node* node);
