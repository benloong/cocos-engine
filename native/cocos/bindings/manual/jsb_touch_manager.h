/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include "core/input/PointerInput.h"
namespace se {
class Object;
}
bool register_native_touch_manager(se::Object* directorClass);
// Native producers must synchronize exposed compatibility views before using
// the table. False selects the explicit script-storage/method adapter.
bool prepare_native_touch_manager(cc::input::PointerInput::Environment* environment = nullptr);
