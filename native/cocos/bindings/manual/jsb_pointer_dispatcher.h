/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
namespace se { class Object; }
namespace cc { class Node; }
namespace cc { struct PointerEvent; }
bool initialize_pointer_touch_view(cc::PointerEvent& event, se::Object* object);
bool register_pointer_dispatcher(se::Object* directorClass);
bool clean_native_pointer_processor(cc::Node* node, se::Object* processor);
