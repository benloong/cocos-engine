/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
namespace se { class Object; class Value; }
namespace cc { struct PointerEvent; }
bool register_input_dispatch(se::Object* directorClass);
bool configure_input_pointer_route(const se::Value& source, const se::Value& dispatch, const se::Value& onThrow);
bool is_default_input_emit(const se::Value& method);
bool dispatch_script_input_event(const se::Value& event, bool fromScript = false);
bool dispatch_native_input_event(cc::PointerEvent& event, bool fromScript = false);
