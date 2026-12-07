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

#include "cocos/bindings/auto/jsb_gfx_auto.h"
#include "cocos/bindings/auto/jsb_pipeline_auto.h"
#include "cocos/bindings/jswrapper/SeApi.h"
#include "cocos/bindings/manual/jsb_conversions.h"
#include "cocos/bindings/manual/jsb_global.h"
#include "gfx-base/GFXPipelineState.h"
#include "renderer/pipeline/Define.h"
#include "renderer/pipeline/PipelineStateManager.h"
#include "renderer/pipeline/RenderPipeline.h"
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include "bindings/manual/NativeCallbackStorage.h"
    #include "bindings/manual/NativeCallbackTarget.h"
    #include "bindings/manual/jsb_scene_manual.h"
    #include "core/Director.h"
    #include "core/Root.h"
    #include "renderer/pipeline/custom/NativePipelineFrame.h"
#endif

static bool JSB_getOrCreatePipelineState(se::State &s) { // NOLINT(readability-identifier-naming)
    const auto &args = s.args();
    size_t argc = args.size();
    if (argc == 4) {
        auto *pass = static_cast<cc::scene::Pass *>(args[0].toObject()->getPrivateData());
        auto *shader = static_cast<cc::gfx::Shader *>(args[1].toObject()->getPrivateData());
        auto *renderPass = static_cast<cc::gfx::RenderPass *>(args[2].toObject()->getPrivateData());
        auto *inputAssembler = static_cast<cc::gfx::InputAssembler *>(args[3].toObject()->getPrivateData());
        auto *pipelineState = cc::pipeline::PipelineStateManager::getOrCreatePipelineState(pass, shader, inputAssembler, renderPass);
        native_ptr_to_seval<cc::gfx::PipelineState>(pipelineState, &s.rval());
        return true;
    }
    SE_REPORT_ERROR("wrong number of arguments: %d, was expecting %d", (int)argc, 4);
    return false;
}
SE_BIND_FUNC(JSB_getOrCreatePipelineState);

bool register_all_pipeline_manual(se::Object *obj) { // NOLINT(readability-identifier-naming)
    // Get the ns
    se::Value nrVal;
    if (!obj->getProperty("nr", &nrVal)) {
        se::HandleObject jsobj(se::Object::createPlainObject());
        nrVal.setObject(jsobj);
        obj->setProperty("nr", nrVal);
    }
    se::Object *nr = nrVal.toObject();

    se::Value psmVal;
    se::HandleObject jsobj(se::Object::createPlainObject());
    psmVal.setObject(jsobj);
    nr->setProperty("PipelineStateManager", psmVal);
    psmVal.toObject()->defineFunction("getOrCreatePipelineState", _SE(JSB_getOrCreatePipelineState));

    return true;
}

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
namespace {
bool useBuiltinPipelineFrame(const ccstd::vector<cc::scene::Camera *> &cameras) {
    if (!watched_native_callback_slots_empty()) return false;
    const auto *root = cc::Director::getInstance()->getRoot();
    return root && &root->getCameraList() == &cameras &&
           std::none_of(cameras.begin(), cameras.end(), [](cc::scene::Camera *camera) {
               return cc::bindings::scriptCameraHasPipelineSettings(*camera);
           });
}

bool registerBuiltinPipelineBuilder(se::State &state) {
    const auto &args = state.args();
    if (args.size() == 1 && args[0].isObject()) {
        cc::render::markBuiltin2DBuilderReady(args[0]);
        return true;
    }
    if (args.size() != 4 || !args[0].isObject() || !args[1].isObject() ||
        !args[2].isString() || !args[3].isString()) return false;
    if (!cc::render::rememberBuiltin2DBuilder(args[0])) return true;
    auto *events = args[1].toObject();
    se::Value emit;
    if (events->getProperty("emit", &emit) && emit.isObject() && is_native_callback_emit_method(emit.toObject())) {
        watch_native_callback_slots(events, args[2].toString().c_str(), args[3].toString().c_str());
    } else {
        watch_native_callback_slots(nullptr, "", "");
    }
    return true;
}
SE_BIND_FUNC(registerBuiltinPipelineBuilder)
} // namespace

bool register_builtin_pipeline_frame(se::Object *global) {
    se::Value jsb;
    if (!global->getProperty("jsb", &jsb) || !jsb.isObject() ||
        !jsb.toObject()->defineFunction("_registerBuiltin2D", _SE(registerBuiltinPipelineBuilder))) return false;
    cc::render::setBuiltinFrameEligibility(useBuiltinPipelineFrame);
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        watch_native_callback_slots(nullptr, "", "");
        cc::render::setBuiltinFrameSelected(false);
        cc::render::setBuiltinFrameEligibility(nullptr);
    });
    return true;
}
#endif
