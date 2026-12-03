/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once

#include "bindings/jswrapper/SeApi.h"

namespace cc::bindings {
bool registerSpriteConstructor(se::Object *global);
bool configureSpriteBackendFacade(const se::Value &calls, const se::Value &backend);
bool installSpriteCenterMethods(const se::Value &prototype, const se::Value &descriptors);
bool installSpriteAtlasMethod(const se::Value &prototype, const se::Value &descriptors, const se::Value &metadata,
                              bool (*raiseTypeError)(const char *), bool (*warnMissingAtlas)(unsigned));
bool installSpriteMaterialSync(const se::Value &prototype, const se::Value &descriptors, bool (*raiseTypeError)(const char *));
bool installSpriteMaterialRefresh(const se::Value &prototype, const se::Value &descriptors, bool (*raiseTypeError)(const char *));
bool syncRendererMaterialViews(const se::Value &ownerSlot, bool (*raiseTypeError)(const char *));
bool syncRendererColorView(const se::Value &bindingSlot, bool (*raiseTypeError)(const char *));
bool publishRendererColorView(const se::Value &bindingSlot, bool (*raiseTypeError)(const char *));
bool createRendererColorCallbacks(const se::Value &bindings, se::Value &write, se::Value &detach, bool (*raiseTypeError)(const char *));
bool installSpriteFieldAccessors(const se::Value &prototype, const se::Value &descriptors, const se::Value &metadata,
                                 const char *name, const char *field, const char *backend, bool (*raiseTypeError)(const char *),
                                 bool (*missingMath)());
bool createSpriteAtlasDescriptor(se::Value &descriptor);
bool createSpriteFrameDescriptor(se::Value &descriptor);

struct SpriteShellOperations {
    const se::Value &valueType;
    const se::Value &objectPrototype;
    const se::Value &getPrototype;
    const se::Value &construct;
    const se::Value &color;
    bool (*installColor)(const se::Value &receiverSlot);
    bool (*installState)(const se::Value &receiverSlot);
    bool (*raiseTypeError)(const char *message);
};

bool installSpriteShellConstructor(const se::Value &prototype, const se::Value &descriptors, const se::Value &metadata,
                                   const SpriteShellOperations &adapters);
} // namespace cc::bindings
