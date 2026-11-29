/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include "bindings/jswrapper/config.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
namespace cc {
class Component;
}
namespace se {
class Value;
}
// Private callback/argument adaptation. This is not a script API.
void install_native_richtext_input(bool (*receiver)(cc::Component *, se::Value &, bool));
#endif
