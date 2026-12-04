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
bool dispatchSpriteShell(const se::Value &metadata, const se::Value &invocation);
bool synchronizeClonedSprite(const Sprite &sprite, se::Object *source, se::Object *wrapper);
bool configureSpriteBackendFacade(const se::Value &calls, const se::Value &backend);
bool installSpriteCenterMethods(const se::Value &prototype, const se::Value &descriptors);
bool installSpriteAtlasMethod(const se::Value &prototype, const se::Value &descriptors, const se::Value &metadata,
                              bool (*raiseTypeError)(const char *), bool (*warnMissingAtlas)(unsigned));
bool installSpriteMaterialSync(const se::Value &prototype, const se::Value &descriptors, bool (*raiseTypeError)(const char *));
bool installSpriteMaterialRefresh(const se::Value &prototype, const se::Value &descriptors, bool (*raiseTypeError)(const char *));
bool installSpriteRestoration(const se::Value &prototype, const se::Value &descriptors, const se::Value &home,
                              const se::Value &getPrototype, bool (*raiseTypeError)(const char *));
bool syncRendererMaterialViews(const se::Value &ownerSlot, bool (*raiseTypeError)(const char *));
bool bindRendererMaterialViews(const se::Value &ownerSlot, bool (*raiseTypeError)(const char *));
using RendererCleanupBoundary = bool (*)(const std::function<bool()> &body, const std::function<bool()> &cleanup);
bool configureRendererMaterialCallbacks(const se::Value &views, decltype(&visitScriptIterable) iterate, VisitScriptIteratorValue guard,
                                       se::Value &bind, se::Value &sync, se::Value &release, bool (*raiseTypeError)(const char *));
bool releaseRendererMaterialViews(const se::Value &ownerSlot, bool (*raiseTypeError)(const char *));
bool installRendererCleanup(const se::Value &prototype, const se::Value &descriptors, const se::Value &setup,
                            bool (*raiseTypeError)(const char *));
bool installSpriteCleanup(const se::Value &prototype, const se::Value &descriptors, const se::Value &setup, const se::Value &getPrototype,
                          RendererCleanupBoundary runCleanup, bool (*raiseTypeError)(const char *));
struct RendererColorViewTypes {
    se::Value color;
    se::Value base;
    se::Value objectPrototype;
    se::Value getPrototype;
};
bool configureRendererColorViews(const RendererColorViewTypes &types, const se::Value &bindings, const se::Value &writes,
                                 se::Value &create, se::Value &write, se::Value &detach, bool (*raiseTypeError)(const char *));
bool installRendererColorView(const se::Value &ownerSlot);
bool installRendererColorAccessors(const se::Value &prototype, const se::Value &descriptors, const se::Value &create,
                                   const se::Value &write, bool (*raiseTypeError)(const char *));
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
    bool (*installState)(const se::Value &receiverSlot);
    bool (*raiseTypeError)(const char *message);
};

bool installSpriteShellConstructor(const se::Value &prototype, const se::Value &descriptors, const se::Value &metadata,
                                   const SpriteShellOperations &adapters);
} // namespace cc::bindings
