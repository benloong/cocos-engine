/****************************************************************************
 Copyright (c) 2021-2023 Xiamen Yaji Software Co., Ltd.

 http://www.cocos.com

 Permission is hereby granted, free of charge, to any person obtaining a copy
 of this software and associated documentation files (the "Software"), to deal
 in the Software without restriction, including without limitation the rights to
 use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies
 of the Software, and to permit persons to whom the Software is furnished to do so,
 subject to the following conditions:

 The above copyright notice and this permission notice shall be included in
 all copies or substantial portions of the Software.

 THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
 THE SOFTWARE.
****************************************************************************/

#pragma once

#include "cocos/bindings/jswrapper/SeApi.h"

namespace se {
class Object;
}

bool register_all_scene_manual(se::Object *obj);

namespace cc::scene {
class Camera;
}
namespace cc::bindings {
bool scriptCameraPipelineSettings(se::State &state);
bool scriptCameraHasPipelineSettings(scene::Camera &camera);
bool commitPreparedDirectorScene(se::State &state);
bool registerDirectorRenderPipeline(se::State &state);
bool usesGeneratedDirectorRenderPipeline();
bool getDirectorRenderRoot(se::State &state);
bool setDirectorRenderRoot(se::State &state);
bool enableNativeUIQueue(se::State &state);
bool addNativeUIRenderer(se::State &state);
bool removeNativeUIRenderer(se::State &state);
bool markNativeUIRendererDirty(se::State &state);
bool flushNativeUIRenderers(se::State &state);
bool dispatchLegacyUIRendererQueue(se::State &state);
bool registerRootListeners(se::State &state);
bool registerRootPoolBridge(se::State &state);
bool registerRootDefaultModel(se::State &state);
bool configureRootPools(se::State &state);
bool checkoutRootModel(se::State &state);
bool checkoutRootLight(se::State &state);
bool returnRootModel(se::State &state);
bool returnRootLight(se::State &state);
bool usesGeneratedRootPools();
} // namespace cc::bindings

#if defined(CC_NATIVE_DIRECTOR)
bool register_native_component_state_methods();
namespace cc::bindings {
bool installNativeSceneShell(const se::Value &metadata, const se::Value &reflectGet);
} // namespace cc::bindings
#endif

#if defined(CC_NATIVE_COMPONENT_API)
namespace cc {
class Component;
class Node;
namespace bindings {
Node *boundNode(const se::Value &value);
Component *boundComponent(const se::Value &value);
bool getComponentBindingInfo(const se::Value &receiver, se::Value &result);
bool mountComponent(Node *node, const se::Value &receiver, int32_t hooks, bool &attached);
    #if SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
bool requestNodeDestruction(se::State &state);
bool destroyNode(se::State &state);
bool dispatchComponentActivationInstall(se::State &state);
bool componentActivation(se::State &state);
bool dispatchComponentFrameInstall(se::State &state);
bool dispatchComponentFramePhase(se::State &state);
bool trackComponentTimers(se::State &state);
bool installDestruction(se::State &state);
bool createUIComponent(se::State &state);
bool dispatchSpriteFactory(se::State &state);
    #endif
} // namespace bindings
} // namespace cc
#endif
