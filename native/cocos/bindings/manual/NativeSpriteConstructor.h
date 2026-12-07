/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include "bindings/jswrapper/SeApi.h"
#include "bindings/manual/ScriptValueSlots.h"

#include <functional>

namespace cc {
class Sprite;
}

namespace cc::bindings {
bool registerSpriteConstructor(se::Object *global);
bool dispatchSpriteConstruction(const se::Value &handler, const se::Value &target, const se::Value &arguments,
                                const se::Value &newTarget, se::Value &result);
bool synchronizeClonedSprite(const Sprite &sprite, se::Object *source, se::Object *wrapper);
bool syncRendererMaterialViews(const se::Value &ownerSlot, bool (*raiseTypeError)(const char *));
bool bindRendererMaterialViews(const se::Value &ownerSlot, bool (*raiseTypeError)(const char *));
bool releaseRendererMaterialViews(const se::Value &ownerSlot, bool (*raiseTypeError)(const char *));
} // namespace cc::bindings
