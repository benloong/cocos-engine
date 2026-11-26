/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
namespace se { class Object; }
namespace cc { class Node; }
bool register_pointer_dispatcher(se::Object* directorClass);
bool clean_native_mouse_processor(cc::Node* node, se::Object* processor);
