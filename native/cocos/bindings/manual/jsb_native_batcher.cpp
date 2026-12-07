/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "bindings/manual/jsb_native_batcher.h"
#include "bindings/jswrapper/config.h"

#if defined(CC_NATIVE_DIRECTOR)
#include "2d/renderer/Batcher2d.h"
#include "bindings/auto/jsb_2d_auto.h"
#include "bindings/auto/jsb_gfx_auto.h"
#include "bindings/auto/jsb_scene_auto.h"
#include "bindings/manual/jsb_conversions.h"
#include "core/Root.h"

namespace {
void invalidateBorrowedBatcher(cc::Batcher2d* value) {
    auto* engine = se::ScriptEngine::getInstance();
    if (!se::NativePtrToObjectMap::isValid() || engine->isInCleanup() || engine->isGarbageCollecting()) return;
    se::AutoHandleScope scope;
    // Only Root-owned objects returned by the borrowed getter install this hook;
    // these private objects borrow storage and never delete it during GC.
    while (auto* wrapper = se::NativePtrToObjectMap::findFirst(value)) wrapper->clearPrivateData();
}
} // namespace

bool cc::bindings::borrowRootBatcher(se::State &state) {
    auto *wrapper = state.thisObject();
    if (!state.args().empty()) return false;
    auto *root = wrapper && wrapper->_getClass() == __jsb_cc_Root_class
        ? static_cast<Root *>(state.nativeThisObject()) : nullptr;
    auto *batcher = root ? root->getBatcher2D() : nullptr;
    if (!batcher) {
        state.rval().setNull();
        return true;
    }
    if (!nativevalue_to_se(batcher, state.rval(), wrapper)) return false;
    batcher->setDestroyedCallback(invalidateBorrowedBatcher);
    return true;
}

bool cc::bindings::borrowLegacyRootBatcher(se::State &state) {
    if (!borrowRootBatcher(state)) return false;
#if SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    if (state.rval().isObject()) {
        // Old SDKs expect the borrowed wrapper to keep its owning Root alive.
        auto *isolate = v8::Isolate::GetCurrent();
        const auto key = v8::Private::ForApi(isolate, v8::String::NewFromUtf8Literal(isolate, "cc.native-batcher-owner"));
        return state.rval().toObject()->_getJSObject()->SetPrivate(isolate->GetCurrentContext(), key,
                                                                  state.thisObject()->_getJSObject()).FromMaybe(false);
    }
#endif
    return true;
}
#endif

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
namespace {
cc::Batcher2d* batcher(se::State& s) {
    return s.thisObject() && s.thisObject()->_getClass() == __jsb_cc_Batcher2d_class
        ? static_cast<cc::Batcher2d*>(s.nativeThisObject()) : nullptr;
}
bool getNativeObject(se::State& s) {
    if (batcher(s)) s.rval().setObject(s.thisObject());
    else s.rval().setNull();
    return true;
}
SE_BIND_PROP_GET(getNativeObject)
bool getDevice(se::State& s) {
    auto* value = batcher(s);
    return nativevalue_to_se(value ? value->getDevice() : nullptr, s.rval(), s.thisObject());
}
SE_BIND_PROP_GET(getDevice)
bool sortScreens(se::State& s) {
    if (!s.args().empty()) return false;
    if (auto* value = batcher(s)) value->sortRootNodes();
    return true;
}
SE_BIND_FUNC(sortScreens)
bool getFirstCamera(se::State& s) {
    if (s.args().size() != 1) return false;
    cc::Node* node = nullptr;
    if (!sevalue_to_native(s.args()[0], &node, s.thisObject())) return false;
    auto* value = batcher(s);
    return nativevalue_to_se(value ? value->getFirstRenderCamera(node) : nullptr, s.rval(), s.thisObject());
}
SE_BIND_FUNC(getFirstCamera)
bool releaseDescriptors(se::State& s) {
    if (s.args().empty() || s.args().size() > 2) return false;
    cc::gfx::Texture* texture = nullptr;
    cc::gfx::Sampler* sampler = nullptr;
    if (!sevalue_to_native(s.args()[0], &texture, s.thisObject())) return false;
    if (s.args().size() == 2 && !sevalue_to_native(s.args()[1], &sampler, s.thisObject())) return false;
    if (auto* value = batcher(s)) value->releaseDescriptorSetCache(texture, sampler);
    return true;
}
SE_BIND_FUNC(releaseDescriptors)
} // namespace
bool register_native_batcher() {
    return __jsb_cc_Batcher2d_proto->defineProperty("nativeObj", _SE(getNativeObject), nullptr)
        && __jsb_cc_Batcher2d_proto->defineProperty("_nativeObj", _SE(getNativeObject), nullptr)
        && __jsb_cc_Batcher2d_proto->defineProperty("device", _SE(getDevice), nullptr)
        && __jsb_cc_Batcher2d_proto->defineFunction("sortScreens", _SE(sortScreens))
        && __jsb_cc_Batcher2d_proto->defineFunction("getFirstRenderCamera", _SE(getFirstCamera))
        && __jsb_cc_Batcher2d_proto->defineFunction("_releaseDescriptorSetCache", _SE(releaseDescriptors));
}
#else
bool register_native_batcher() { return true; }
#endif
