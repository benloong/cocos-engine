/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include "bindings/jswrapper/SeApi.h"

namespace cc::bindings {
bool registerSpriteConstructor(se::Object *global);
bool createSpriteAtlasDescriptor(se::Value &descriptor);

struct SpriteShellOperations {
    const se::Value &valueType;
    const se::Value &objectPrototype;
    const se::Value &getPrototype;
    const se::Value &construct;
    bool (*installColor)(const se::Value &receiver);
    bool (*createRenderEntity)(const se::Value &info, const se::Value &metadata, se::Value &result);
    bool (*installState)(const se::Value &receiver);
    bool (*raiseTypeError)(const char *message);
};

bool initializeSpriteShell(const se::Value &operations, const se::Value &receiver, const se::Value &metadata,
                           const se::Value &frameGetter, const se::Value &frameSetter, const SpriteShellOperations &adapters);
} // namespace cc::bindings
