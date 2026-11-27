/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include "bindings/jswrapper/config.h"
bool register_native_pointer_source_methods();
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include <v8.h>
// PAL import-time prototype metadata. No source type or factory is exported.
bool install_native_pointer_source_methods(v8::Local<v8::Object> metadata, bool touch);
#endif
