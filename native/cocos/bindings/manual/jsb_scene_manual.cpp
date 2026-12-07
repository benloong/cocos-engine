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

#include "jsb_scene_manual.h"

#include <algorithm>
#include "2d/components/RichText.h"
#include "application/ApplicationManager.h"
#include "bindings/auto/jsb_gfx_auto.h"
#include "bindings/auto/jsb_scene_auto.h"
#include "bindings/manual/NativeComponentQuery.h"
#include "bindings/manual/NativeComponentCleanup.h"
#include "bindings/manual/NativeNodeRuntime.h"
#include "bindings/manual/NativeEventScope.h"
#include "bindings/manual/NativeSceneAssetCompatibility.h"
#include "bindings/manual/NativeRichTextInput.h"
#include "jsb_frame_maintenance.h"
#include "jsb_input_frame.h"
#include "jsb_node_events.h"
#include "jsb_pointer_dispatcher.h"
#include "jsb_scheduler.h"
#include "jsb_systems.h"
#if defined(CC_NATIVE_COMPONENT_API)
    #include "2d/components/Label.h"
    #include "2d/components/Mask.h"
    #include "2d/components/Sprite.h"
    #include "bindings/auto/jsb_2d_auto.h"
#endif
#if defined(CC_NATIVE_COMPONENT_API) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include "2d/components/Graphics.h"
    #include "2d/framework/UIOpacity.h"
    #include "core/component/ComponentScheduler.h"
    #include "core/component/NodeActivator.h"
    #include "core/data/DeferredDestroy.h"
#endif
#include "core/Director.h"
#include "core/Root.h"
#include "core/scene-graph/Node.h"
#include "core/scene-graph/Scene.h"
#if defined(CC_NATIVE_DIRECTOR)
    #include "2d/framework/Button.h"
    #include "2d/framework/Toggle.h"
    #include "2d/framework/ToggleContainer.h"
    #include "2d/framework/UIRenderer.h"
    #include "2d/framework/UIRendererManager.h"
    #include "2d/framework/Widget.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativeComponentFlags.h"
    #include "bindings/manual/NativeComponentMount.h"
    #include "core/scene-graph/NodeEventProcessor.h"
    #include "core/scene-graph/NodeScriptTransformState.h"
    #include "renderer/pipeline/custom/NativePipelineFrame.h"
    #include "scene/Camera.h"
#endif
#include "scene/Model.h"
#include "scene/DirectionalLight.h"
#include "scene/PointLight.h"
#include "scene/RangedDirectionalLight.h"
#include "scene/SphereLight.h"
#include "scene/SpotLight.h"
#if defined(CC_NATIVE_DIRECTOR) && defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    #include "bindings/jswrapper/v8/FrameTrace.h"
#endif

#if defined(CC_NATIVE_DIRECTOR)
namespace cc::bindings {
namespace {
se::Value cameraPipelineSettings;
se::Value getCameraPipelineSettings;
se::Value setCameraPipelineSettings;
se::Value cameraSettingsBoolean;
se::Value directorRenderGraph;
se::Value directorRenderRoot;

void retainDirectorRenderRoot(Root *root) {
    se::Value wrapper;
    if (root && nativevalue_to_se(root, wrapper) && wrapper.isObject()) {
        wrapper.setObject(wrapper.toObject(), true);
    }
    directorRenderRoot = std::move(wrapper);
}

void buildDirectorRenderGraph() {
    directorRenderGraph.toObject()->call({}, nullptr);
}

bool initializeCameraPipelineSettings() {
    if (cameraPipelineSettings.isObject()) return true;
    auto *engine = se::ScriptEngine::getInstance();
    auto *global = engine->getGlobalObject();
    se::Value type, prototype, get, set, boolean;
    if (!global->getProperty("WeakMap", &type) || !type.isObject() ||
        !type.toObject()->getProperty("prototype", &prototype) || !prototype.isObject() ||
        !prototype.toObject()->getProperty("get", &get) || !get.isObject() ||
        !prototype.toObject()->getProperty("set", &set) || !set.isObject() ||
        !global->getProperty("Boolean", &boolean) || !boolean.isObject()) {
        return false;
    }
    se::HandleObject settings(se::Object::createObjectWithConstructor(type.toObject()));
    if (!settings) return false;
    cameraPipelineSettings.setObject(settings, true);
    getCameraPipelineSettings = get;
    setCameraPipelineSettings = set;
    cameraSettingsBoolean = boolean;
    engine->addBeforeCleanupHook([]() {
        cameraPipelineSettings.setUndefined();
        getCameraPipelineSettings.setUndefined();
        setCameraPipelineSettings.setUndefined();
        cameraSettingsBoolean.setUndefined();
    });
    return true;
}
} // namespace

bool registerDirectorRenderPipeline(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 1 || !args[0].isObject() || !args[0].toObject()->isFunction()) {
        return false;
    }
    if (!directorRenderGraph.isObject()) {
        auto *director = Director::getInstance();
        director->setRootOwnership(retainDirectorRenderRoot);
        retainDirectorRenderRoot(director->getRoot());
        se::ScriptEngine::getInstance()->addBeforeCleanupHook([]() {
            Director::getInstance()->setRootOwnership(nullptr);
            directorRenderRoot.setUndefined();
            render::setDirectorRenderGraphBuilder(nullptr);
            render::setBuiltinFrameSelected(false);
            directorRenderGraph.setUndefined();
        });
    }
    directorRenderGraph.setObject(args[0].toObject(), true);
    render::setDirectorRenderGraphBuilder(buildDirectorRenderGraph);
    return true;
}

bool usesGeneratedDirectorRenderPipeline() {
    return directorRenderGraph.isObject();
}

bool getDirectorRenderRoot(se::State &state) {
    if (directorRenderRoot.isObject()) {
        state.rval() = directorRenderRoot;
    } else {
        state.rval().setNull();
    }
    return true;
}

bool setDirectorRenderRoot(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 1) {
        return false;
    }
    const auto &value = args[0];
    auto *wrapper = value.isObject() ? value.toObject() : nullptr;
    auto *root = wrapper && wrapper->_getClass() == __jsb_cc_Root_class
                     ? wrapper->getTypedPrivateData<Root>()
                     : nullptr;
    const bool accepted = root || value.isNull();
    if (accepted) {
        Director::getInstance()->setRoot(root);
    }
    state.rval().setBoolean(accepted);
    return true;
}

bool enableNativeUIQueue(se::State &) {
    Director::getInstance()->enableNativeUIQueue();
    return true;
}

namespace {
bool updateNativeUIRenderer(se::State &state, const se::Value &value,
                            void (UIRendererManager::*update)(UIRenderer *)) {
    auto *renderer = Component::cast<UIRenderer>(boundComponent(value));
    state.rval().setBoolean(renderer != nullptr);
    if (renderer) (UIRendererManager::getInstance().*update)(renderer);
    return true;
}
} // namespace

bool addNativeUIRenderer(se::State &state) {
    return state.args().size() == 1 &&
           updateNativeUIRenderer(state, state.args()[0], &UIRendererManager::addRenderer);
}

bool removeNativeUIRenderer(se::State &state) {
    return state.args().size() == 1 &&
           updateNativeUIRenderer(state, state.args()[0], &UIRendererManager::removeRenderer);
}

bool markNativeUIRendererDirty(se::State &state) {
    return state.args().size() == 1 &&
           updateNativeUIRenderer(state, state.args()[0], &UIRendererManager::markDirtyRenderer);
}

bool flushNativeUIRenderers(se::State &) {
    UIRendererManager::getInstance().updateAllDirtyRenderers();
    return true;
}

bool dispatchLegacyUIRendererQueue(se::State &state) {
    const auto &args = state.args();
    if (args.empty() || !args[0].isNumber()) return false;
    const auto operation = args[0].toInt32();
    if (operation == 3 && args.size() == 1) return flushNativeUIRenderers(state);
    if (args.size() != 2) return false;
    switch (operation) {
        case 0: return updateNativeUIRenderer(state, args[1], &UIRendererManager::addRenderer);
        case 1: return updateNativeUIRenderer(state, args[1], &UIRendererManager::removeRenderer);
        case 2: return updateNativeUIRenderer(state, args[1], &UIRendererManager::markDirtyRenderer);
        default: {
            const bool valid = Component::cast<UIRenderer>(boundComponent(args[1])) != nullptr;
            state.rval().setBoolean(valid);
            return !valid;
        }
    }
}

bool scriptCameraPipelineSettings(se::State &state) {
    auto *owner = state.thisObject();
    if (!owner || owner->_getClass() != __jsb_cc_scene_Camera_class || !owner->getPrivateData() ||
        !initializeCameraPipelineSettings()) {
        return false;
    }
    const se::Value receiver(owner);
    if (state.args().empty()) {
        return getCameraPipelineSettings.toObject()->call({receiver}, cameraPipelineSettings.toObject(), &state.rval());
    }
    auto *camera = owner->getTypedPrivateData<scene::Camera>();
    const auto &settings = state.args()[0];
    se::Value enabled;
    if (!cameraSettingsBoolean.toObject()->call({settings}, nullptr, &enabled) || !enabled.isBoolean() ||
        !setCameraPipelineSettings.toObject()->call({receiver, settings}, cameraPipelineSettings.toObject())) {
        return false;
    }
    camera->setHasScriptPipelineSettings(enabled.toBoolean());
    return true;
}

bool scriptCameraHasPipelineSettings(scene::Camera &camera) {
    if (!camera.hasScriptPipelineSettings()) return false;
    auto *wrapper = se::NativePtrToObjectMap::findFirst(&camera);
    if (wrapper && cameraPipelineSettings.isObject()) {
        se::Value settings;
        if (!getCameraPipelineSettings.toObject()->call({se::Value(wrapper)}, cameraPipelineSettings.toObject(), &settings) ||
            !settings.isUndefined()) return true;
    }
    // The old wrapper and its settings can collect while Native owns the Camera.
    camera.setHasScriptPipelineSettings(false);
    return false;
}
} // namespace cc::bindings
#endif

#ifndef JSB_ALLOC
    #define JSB_ALLOC(kls, ...) ccnew kls(__VA_ARGS__)
#endif

#ifndef JSB_FREE
    #define JSB_FREE(ptr) delete ptr
#endif

#define DEFINE_JS_OBJECT_IN_EVENT_CALLBACK(emitter) \
    auto *jsObject = findLiveNodeWrapper(emitter);  \
    if (!jsObject) return;

namespace {

se::Object *findLiveNodeWrapper(cc::Node *node) {
    auto *engine = se::ScriptEngine::getInstance();
    if (!se::NativePtrToObjectMap::isValid() || engine->isInCleanup() || engine->isGarbageCollecting()) return nullptr;
    // A detached native node can survive finalization of its previous wrapper.
    return se::NativePtrToObjectMap::findFirst(node);
}

enum NodeScriptListener : uint8_t {
    BASE_LISTENERS = 1 << 0,
    TRANSFORM_CHANGED = 1 << 1,
    PARENT_CHANGED = 1 << 2,
    MOBILITY_CHANGED = 1 << 3,
    LAYER_CHANGED = 1 << 4,
    SIBLING_ORDER_CHANGED = 1 << 5,
    LIGHT_PROBE_BAKING_CHANGED = 1 << 6,
};

class TempFloatArray final {
public:
    TempFloatArray() = default;
    ~TempFloatArray() = default;

    inline void setData(float *data) { _data = data; }

    inline void writeVec3(const cc::Vec3 &p) {
        _data[0] = p.x;
        _data[1] = p.y;
        _data[2] = p.z;
    }

    inline cc::Vec3 readVec3() const {
        return cc::Vec3{_data[0], _data[1], _data[2]};
    }

    inline void writeQuaternion(const cc::Quaternion &p) {
        _data[0] = p.x;
        _data[1] = p.y;
        _data[2] = p.z;
        _data[3] = p.w;
    }

    inline cc::Quaternion readQuaternion() const {
        return cc::Quaternion{_data[0], _data[1], _data[2], _data[3]};
    }

    inline void writeMat4(const cc::Mat4 &m) {
        memcpy(_data, m.m, sizeof(float) * 16);
    }

    inline cc::Mat4 readMat4() const {
        cc::Mat4 ret;
        memcpy(ret.m, _data, sizeof(float) * 16);
        return ret;
    }

    inline void writeRay(const cc::geometry::Ray &ray) {
        _data[0] = ray.o.x;
        _data[1] = ray.o.y;
        _data[2] = ray.o.z;
        _data[3] = ray.d.x;
        _data[4] = ray.d.y;
        _data[5] = ray.d.z;
    }

    inline cc::geometry::Ray readRay() const {
        return cc::geometry::Ray{_data[0], _data[1], _data[2], _data[3], _data[4], _data[5]};
    }

    inline const float &operator[](size_t index) const { return _data[index]; }
    inline float &operator[](size_t index) { return _data[index]; }

private:
    float *_data{nullptr};

    CC_DISALLOW_ASSIGN(TempFloatArray)
};

TempFloatArray tempFloatArray;

} // namespace

static bool js_root_registerListeners(se::State &s) // NOLINT(readability-identifier-naming)
{
    auto *cobj = SE_THIS_OBJECT<cc::Root>(s);
    SE_PRECONDITION2(cobj, false, "Invalid Native Object");

#define DISPATCH_EVENT_TO_JS_ARGS_0(eventType, jsFuncName, postCode)                                               \
    cobj->on<eventType>([](cc::Root *rootObj) {                                                                    \
        se::AutoHandleScope hs;                                                                                    \
        se::Value rootVal;                                                                                         \
        bool ok = nativevalue_to_se(rootObj, rootVal);                                                             \
        SE_PRECONDITION2_FUNCNAME_VOID(ok, #jsFuncName, "js_root_registerListeners : Error processing arguments"); \
        if (rootVal.isObject()) {                                                                                  \
            se::ScriptEngine::getInstance()->callFunction(rootVal.toObject(), #jsFuncName, 0, nullptr);            \
        }                                                                                                          \
        postCode                                                                                                   \
    });

#if defined(CC_NATIVE_DIRECTOR)
    cobj->on<cc::Root::BeforeCommit>([](cc::Root *) { cc::Director::getInstance()->getEvents().emit("director_before_commit"); });
    cobj->on<cc::Root::BeforeRender>([](cc::Root *) { cc::Director::getInstance()->getEvents().emit("director_before_render"); });
    cobj->on<cc::Root::AfterRender>([](cc::Root *) { cc::Director::getInstance()->getEvents().emit("director_after_render"); });
#else
    DISPATCH_EVENT_TO_JS_ARGS_0(cc::Root::BeforeCommit, _onDirectorBeforeCommit, {});
    DISPATCH_EVENT_TO_JS_ARGS_0(cc::Root::BeforeRender, _onDirectorBeforeRender, {});
    DISPATCH_EVENT_TO_JS_ARGS_0(cc::Root::AfterRender, _onDirectorAfterRender, {});
#endif
    DISPATCH_EVENT_TO_JS_ARGS_0(cc::Root::PipelineChanged, _onDirectorPipelineChanged, {});

    return true;
}
SE_BIND_FUNC(js_root_registerListeners) // NOLINT(readability-identifier-naming)

#if defined(CC_NATIVE_DIRECTOR)
namespace cc::bindings {
namespace {
se::Value constructRootPoolObject;
se::Value shrinkRootPoolObject;
se::Value defaultModelCtor;
std::array<se::Value, 6> rootPoolTypes;
std::array<se::Value, 6> rootPoolDestroyMethods;

std::array<se::Class *, 6> rootPoolClasses() {
    return {__jsb_cc_scene_Model_class, __jsb_cc_scene_DirectionalLight_class,
            __jsb_cc_scene_SphereLight_class, __jsb_cc_scene_SpotLight_class,
            __jsb_cc_scene_PointLight_class, __jsb_cc_scene_RangedDirectionalLight_class};
}

bool sameObject(const se::Value &left, const se::Value &right) {
    return left.isObject() && right.isObject() && left.toObject()->strictEquals(right.toObject());
}

template <class T>
T *boundRootPoolObject(const se::Value &value) {
    auto *view = value.isObject() ? value.toObject() : nullptr;
    if (!view || !view->getPrivateData()) return nullptr;
    auto *type = view->_getClass();
    if constexpr (std::is_same_v<T, scene::Model>) {
        if (type != __jsb_cc_scene_Model_class && type != __jsb_cc_MorphModel_class &&
            type != __jsb_cc_SkinningModel_class && type != __jsb_cc_BakedSkinningModel_class) return nullptr;
    } else {
        const auto types = rootPoolClasses();
        if (type != __jsb_cc_scene_Light_class && std::find(types.begin() + 1, types.end(), type) == types.end()) return nullptr;
    }
    return view->getTypedPrivateData<T>();
}

template <class T>
se::Object *livePoolView(T *object) {
    auto *engine = se::ScriptEngine::getInstance();
    if (!engine->isValid() || engine->isInCleanup() || engine->isGarbageCollecting() ||
        !se::NativePtrToObjectMap::isValid() || !object) return nullptr;
    return se::NativePtrToObjectMap::findFirst(object);
}

template <class T>
void updateRootPoolView(Root *root, T *object) {
    auto *view = livePoolView(object);
    auto *owner = view ? livePoolView(root) : nullptr;
    if (!owner) return;
    se::AutoHandleScope scope;
    se::Value storage;
    if (!owner->getProperty("_ccprivate$_poolWrappers", &storage) || !storage.isObject()) return;
    const bool retained = [&] {
        if constexpr (std::is_same_v<T, scene::Model>) return root->hasPooledModel(object);
        else return root->hasPooledLight(object);
    }();
    const auto key = std::to_string(reinterpret_cast<uintptr_t>(object));
    if (retained) storage.toObject()->setProperty(key.c_str(), se::Value(view));
    else storage.toObject()->deleteProperty(key.c_str());
}

bool unpackPoolCallback(const se::Value &envelope, se::Value &result) {
    if (!envelope.isObject()) return false;
    se::Value ok;
    if (!envelope.toObject()->getProperty("ok", &ok) || !ok.isBoolean()) return false;
    if (ok.toBoolean()) return envelope.toObject()->getProperty("value", &result);
    capture_native_event_error(envelope.toObject());
    return false;
}

template <class T>
bool shrinkRootPoolView(T *object) {
    auto *view = livePoolView(object);
    if (!view || !shrinkRootPoolObject.isObject()) {
        object->destroy();
        return true;
    }
    se::AutoHandleScope scope;
    se::Value destroy;
    if (!view->getProperty("destroy", &destroy)) return false;
    const auto first = std::is_same_v<T, scene::Model> ? 0U : 1U;
    const auto end = first == 0 ? 1U : rootPoolDestroyMethods.size();
    for (size_t i = first; i < end; ++i) {
        if (sameObject(destroy, rootPoolDestroyMethods[i])) {
            object->destroy();
            return true;
        }
    }
    // The maintenance boundary already owns exception reporting and retries.
    return shrinkRootPoolObject.toObject()->call({se::Value(view), destroy}, nullptr);
}

template <class T>
T *constructPoolObject(Root *root, uint64_t key) {
    auto *owner = livePoolView(root);
    if (!owner || !root->arePoolViewsReady()) return nullptr;
    se::AutoHandleScope scope;
    se::Value envelope, result;
    if (!constructRootPoolObject.toObject()->call({se::Value(owner), se::Value(static_cast<double>(key))}, nullptr, &envelope) ||
        !unpackPoolCallback(envelope, result)) return nullptr;
    return boundRootPoolObject<T>(result);
}

template <class T>
bool publishPoolObject(se::State &state, Root *root, T *object, se::Class *type, const se::Value *device = nullptr) {
    if (!object || !root->arePoolViewsReady()) return true;
    auto *view = livePoolView(object);
    if (!view) {
        if (!type) return false;
        view = se::Object::createObjectWithClass(type);
        if (!view) return false;
        state.rval().setObject(view, true);
        cc_tmp_set_private_data(view, object);
        if (device) {
            se::Value fallback;
            if (!device->isObject() && !nativevalue_to_se(root->getDevice(), fallback)) return false;
            if (!view->setProperty("_device", device->isObject() ? *device : fallback)) return false;
        }
    } else {
        state.rval().setObject(view);
    }
#if SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    retain_native_root_pool_view(root, object);
#else
    updateRootPoolView(root, object);
#endif
    return true;
}

bool configurePoolViews(Root *root, se::Object *wrapper) {
#if SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    // Preserve the passive wrapper-table and destroy lookup used by frame maintenance.
    return configure_native_root_pool_views(root, wrapper);
#else
    return root->setPoolViews(updateRootPoolView<scene::Model>, updateRootPoolView<scene::Light>,
                              shrinkRootPoolView<scene::Model>, shrinkRootPoolView<scene::Light>,
                              register_root_pool_maintenance, unregister_root_pool_maintenance);
#endif
}

size_t rootPoolType(const se::Value &constructor) {
    const auto found = std::find_if(rootPoolTypes.begin(), rootPoolTypes.end(),
                                    [&](const se::Value &type) { return sameObject(type, constructor); });
    return static_cast<size_t>(found - rootPoolTypes.begin());
}

bool stockPoolPrototype(const se::Value &constructor, se::Class *type) {
    se::Value prototype;
    return constructor.toObject()->getProperty("prototype", &prototype) && prototype.isObject() &&
           prototype.toObject()->strictEquals(type->getProto());
}
} // namespace

bool registerRootListeners(se::State &state) {
    return js_root_registerListeners(state);
}

bool registerRootPoolBridge(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 2 || std::any_of(args.begin(), args.end(), [](const se::Value &value) {
            return !value.isObject() || !value.toObject()->isFunction();
        })) return false;
    const auto types = rootPoolClasses();
    for (size_t i = 0; i < types.size(); ++i) {
        if (!types[i]->getProto()->getProperty("constructor", &rootPoolTypes[i]) ||
            !types[i]->getProto()->getProperty("destroy", &rootPoolDestroyMethods[i])) return false;
    }
    constructRootPoolObject.setObject(args[0].toObject(), true);
    shrinkRootPoolObject.setObject(args[1].toObject(), true);
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        constructRootPoolObject.setUndefined();
        shrinkRootPoolObject.setUndefined();
        defaultModelCtor.setUndefined();
        rootPoolTypes = {};
        rootPoolDestroyMethods = {};
    });
    return true;
}

bool usesGeneratedRootPools() {
    return constructRootPoolObject.isObject();
}

bool registerRootDefaultModel(se::State &state) {
    const auto &args = state.args();
    if (args.size() != 1 || !args[0].isObject() || !args[0].toObject()->isFunction()) return false;
    defaultModelCtor.setObject(args[0].toObject(), true);
    return true;
}

bool configureRootPools(se::State &state) {
    auto *root = SE_THIS_OBJECT<Root>(state);
    return root && configurePoolViews(root, state.thisObject());
}

bool checkoutRootModel(se::State &state) {
    const auto &args = state.args();
    auto *root = SE_THIS_OBJECT<Root>(state);
    if (!root || args.size() != 4 || !args[1].isNumber()) return false;
    if (!configurePoolViews(root, state.thisObject())) return true;
    const auto key = static_cast<uint64_t>(args[1].toDouble());
    const bool builtin = rootPoolType(args[0]) == 0;
    auto *type = __jsb_cc_scene_Model_class;
    if (builtin && args[2].isObject() && !root->hasScriptModelPool(key) && stockPoolPrototype(args[0], type)) {
        se::Value ctor;
        const auto &cached = type->_getCtor();
        if (cached.has_value()) {
            if (cached.value()) ctor.setObject(cached.value());
        } else {
            ctor = args[3];
        }
        if (sameObject(ctor, defaultModelCtor)) {
            if (!cached.has_value()) type->_setCtor(ctor.toObject());
            return publishPoolObject(state, root, root->createModel<scene::Model>(false), type, &args[2]);
        }
    }
    const auto factory = [root, key] { return constructPoolObject<scene::Model>(root, key); };
    if (builtin) root->aliasScriptModelPool(key, factory);
    return publishPoolObject(state, root, root->createScriptModel(key, factory), builtin ? type : nullptr, &args[2]);
}

bool checkoutRootLight(se::State &state) {
    const auto &args = state.args();
    auto *root = SE_THIS_OBJECT<Root>(state);
    if (!root || args.size() != 3 || !args[1].isNumber() || !args[2].isBoolean()) return false;
    if (!configurePoolViews(root, state.thisObject())) return true;
    const auto key = static_cast<uint64_t>(args[1].toDouble());
    const auto index = rootPoolType(args[0]);
    const auto types = rootPoolClasses();
    if (index > 0 && index < types.size() && !root->hasScriptLightPool(key)) {
        auto *type = types[index];
        const auto &cached = type->_getCtor();
        if (stockPoolPrototype(args[0], type) && (cached.has_value() ? !cached.value() : args[2].toBoolean())) {
            if (!cached.has_value()) type->_setCtor(nullptr);
            scene::Light *light = nullptr;
            switch (index) {
                case 1: light = root->createLight<scene::DirectionalLight>(false); break;
                case 2: light = root->createLight<scene::SphereLight>(false); break;
                case 3: light = root->createLight<scene::SpotLight>(false); break;
                case 4: light = root->createLight<scene::PointLight>(false); break;
                case 5: light = root->createLight<scene::RangedDirectionalLight>(false); break;
                default: break;
            }
            return publishPoolObject(state, root, light, type);
        }
    }
    const auto factory = [root, key] { return constructPoolObject<scene::Light>(root, key); };
    return publishPoolObject(state, root, root->createScriptLight(key, factory), nullptr);
}

template <class T>
bool returnRootPoolObject(se::State &state) {
    const auto &args = state.args();
    auto *root = SE_THIS_OBJECT<Root>(state);
    if (!root || args.size() != 3 || !args[2].isNumber()) return false;
    auto *object = boundRootPoolObject<T>(args[0]);
    if (!object) return true;
    const auto key = static_cast<uint64_t>(args[2].toDouble());
    const auto index = rootPoolType(args[1]);
    if constexpr (std::is_same_v<T, scene::Model>) {
        state.rval().setBoolean(root->hasScriptModelPool(key) ? root->returnScriptModel(key, object) :
                               index == 0 && root->returnModelToPool(object));
    } else {
        state.rval().setBoolean(root->hasScriptLightPool(key) ? root->returnScriptLight(key, object) :
                               index > 0 && index < rootPoolTypes.size() && root->returnLightToPool(object));
    }
    return true;
}

bool returnRootModel(se::State &state) {
    return returnRootPoolObject<scene::Model>(state);
}

bool returnRootLight(se::State &state) {
    return returnRootPoolObject<scene::Light>(state);
}
} // namespace cc::bindings
#endif

static void registerOnTransformChanged(cc::Node *node) {
#if defined(CC_NATIVE_DIRECTOR)
    node->ensureRuntimeTransformSignals();
#else
    if (!node->registerScriptListener(TRANSFORM_CHANGED)) return;
    node->on<cc::Node::TransformChanged>(+[](cc::Node *emitter, cc::TransformBit bits) {
        DEFINE_JS_OBJECT_IN_EVENT_CALLBACK(emitter)
        se::AutoHandleScope scope;
        se::Value argument;
        nativevalue_to_se(bits, argument);
        se::ScriptEngine::getInstance()->callFunction(jsObject, "_onTransformChanged", 1, &argument);
    });
#endif
}

static void registerOnParentChanged(cc::Node *node) {
#if defined(CC_NATIVE_DIRECTOR)
    node->ensureRuntimeParentSignals();
#else
    if (!node->registerScriptListener(PARENT_CHANGED)) return;
    node->on<cc::Node::ParentChanged>(+[](cc::Node *emitter, cc::Node *oldParent) {
        DEFINE_JS_OBJECT_IN_EVENT_CALLBACK(emitter)
        se::AutoHandleScope scope;
        se::Value argument;
        nativevalue_to_se(oldParent, argument);
        se::ScriptEngine::getInstance()->callFunction(jsObject, "_onParentChanged", 1, &argument);
    });
#endif
}
static void registerOnMobilityChanged(cc::Node *node) {
    if (!node->registerScriptListener(MOBILITY_CHANGED)) return;
    node->on<cc::Node::MobilityChanged>(
        +[](cc::Node *emitter) {
#if defined(CC_NATIVE_DIRECTOR)
            if (auto *processor = emitter->getRuntimeEventProcessor(false)) {
                processor->emit("mobility-changed");
            }
#else
            DEFINE_JS_OBJECT_IN_EVENT_CALLBACK(emitter)

            se::AutoHandleScope hs;
            se::ScriptEngine::getInstance()->callFunction(jsObject, "_onMobilityChanged", 0, nullptr);
#endif
        });
}

static void registerOnLayerChanged(cc::Node *node) {
    if (!node->registerScriptListener(LAYER_CHANGED)) return;
    node->on<cc::Node::LayerChanged>(
        +[](cc::Node *emitter, uint32_t layer) {
            DEFINE_JS_OBJECT_IN_EVENT_CALLBACK(emitter)

            se::AutoHandleScope hs;
            se::Value arg0;
            nativevalue_to_se(layer, arg0);
            se::ScriptEngine::getInstance()->callFunction(jsObject, "_onLayerChanged", 1, &arg0);
        });
}

static void registerOnChildRemoved(cc::Node *node) {
    node->on<cc::Node::ChildRemoved>(
        +[](cc::Node *emitter, cc::Node *child) {
#if defined(CC_NATIVE_DIRECTOR)
            if (cc::bindings::hasNativeNodeShell()) {
                return;
            }
#endif
            DEFINE_JS_OBJECT_IN_EVENT_CALLBACK(emitter)

            se::AutoHandleScope hs;
            se::Value arg0;
            nativevalue_to_se(child, arg0);
            se::ScriptEngine::getInstance()->callFunction(jsObject, "_onChildRemoved", 1, &arg0);
        });
}

static void registerOnChildAdded(cc::Node *node) {
    node->on<cc::Node::ChildAdded>(
        +[](cc::Node *emitter, cc::Node *child) {
#if defined(CC_NATIVE_DIRECTOR)
            if (cc::bindings::hasNativeNodeShell()) {
                return;
            }
#endif
            DEFINE_JS_OBJECT_IN_EVENT_CALLBACK(emitter)

            se::AutoHandleScope hs;
            se::Value arg0;
            nativevalue_to_se(child, arg0);
            se::ScriptEngine::getInstance()->callFunction(jsObject, "_onChildAdded", 1, &arg0);
        });
}

static void registerOnSiblingOrderChanged(cc::Node *node) {
    if (!node->registerScriptListener(SIBLING_ORDER_CHANGED)) return;
    node->on<cc::Node::SiblingOrderChanged>(
        +[](cc::Node *emitter) {
#if defined(CC_NATIVE_DIRECTOR)
            if (auto *processor = emitter->getRuntimeEventProcessor(false)) {
                processor->emit("sibling-order-changed");
            }
#else
            DEFINE_JS_OBJECT_IN_EVENT_CALLBACK(emitter)

            se::AutoHandleScope scope;
            se::ScriptEngine::getInstance()->callFunction(jsObject, "_onSiblingOrderChanged", 0, nullptr);
#endif
        });
}

static void registerOnActiveNode(cc::Node *node) {
#if !defined(CC_NATIVE_DIRECTOR)
    node->on<cc::Node::ActiveNode>(
        +[](cc::Node *emitter, bool shouldActiveNow) {
            DEFINE_JS_OBJECT_IN_EVENT_CALLBACK(emitter)

            se::AutoHandleScope hs;
            se::Value arg0;
            nativevalue_to_se(shouldActiveNow, arg0);
            se::ScriptEngine::getInstance()->callFunction(jsObject, "_onActiveNode", 1, &arg0);
        });
#endif
}

static void registerOnBatchCreated(cc::Node *node) {
    node->on<cc::Node::BatchCreated>(
        +[](cc::Node *emitter, bool dontChildPrefab) {
            DEFINE_JS_OBJECT_IN_EVENT_CALLBACK(emitter)

            se::AutoHandleScope hs;
            se::Value arg0;
            nativevalue_to_se(dontChildPrefab, arg0);
            se::ScriptEngine::getInstance()->callFunction(jsObject, "_onBatchCreated", 1, &arg0);
        });
}

#if !defined(CC_NATIVE_DIRECTOR)
static void notifyScriptLocalRTS(se::Object *wrapper, const cc::Vec3 &position, const cc::Quaternion &rotation, const cc::Vec3 &scale) {
    se::AutoHandleScope scope;
    ccstd::array<se::Value, 10> args{
        se::Value(position.x),
        se::Value(position.y),
        se::Value(position.z),
        se::Value(rotation.x),
        se::Value(rotation.y),
        se::Value(rotation.z),
        se::Value(rotation.w),
        se::Value(scale.x),
        se::Value(scale.y),
        se::Value(scale.z),
    };
    se::ScriptEngine::getInstance()->callFunction(wrapper, "_onLocalPositionRotationScaleUpdated", static_cast<uint32_t>(args.size()), args.data());
}

static void registerLocalPositionRotationScaleUpdated(cc::Node *node) {
    node->on<cc::Node::LocalPositionUpdated>(
        +[](cc::Node *emitter, float x, float y, float z) {
            DEFINE_JS_OBJECT_IN_EVENT_CALLBACK(emitter)

            se::AutoHandleScope hs;
            ccstd::array<se::Value, 3> args;
            nativevalue_to_se(x, args[0]);
            nativevalue_to_se(y, args[1]);
            nativevalue_to_se(z, args[2]);
            se::ScriptEngine::getInstance()->callFunction(jsObject, "_onLocalPositionUpdated", static_cast<uint32_t>(args.size()), args.data());
        });

    node->on<cc::Node::LocalRotationUpdated>(
        +[](cc::Node *emitter, float x, float y, float z, float w) {
            DEFINE_JS_OBJECT_IN_EVENT_CALLBACK(emitter)

            se::AutoHandleScope hs;
            ccstd::array<se::Value, 4> args;
            nativevalue_to_se(x, args[0]);
            nativevalue_to_se(y, args[1]);
            nativevalue_to_se(z, args[2]);
            nativevalue_to_se(w, args[3]);
            se::ScriptEngine::getInstance()->callFunction(jsObject, "_onLocalRotationUpdated", static_cast<uint32_t>(args.size()), args.data());
        });

    node->on<cc::Node::LocalScaleUpdated>(
        +[](cc::Node *emitter, float x, float y, float z) {
            DEFINE_JS_OBJECT_IN_EVENT_CALLBACK(emitter)

            se::AutoHandleScope hs;
            ccstd::array<se::Value, 3> args;
            nativevalue_to_se(x, args[0]);
            nativevalue_to_se(y, args[1]);
            nativevalue_to_se(z, args[2]);
            se::ScriptEngine::getInstance()->callFunction(jsObject, "_onLocalScaleUpdated", static_cast<uint32_t>(args.size()), args.data());
        });

    node->on<cc::Node::LocalRTSUpdated>(
        +[](cc::Node *emitter, float px, float py, float pz, float rx, float ry, float rz, float rw, float sx, float sy, float sz) {
            DEFINE_JS_OBJECT_IN_EVENT_CALLBACK(emitter)
            notifyScriptLocalRTS(jsObject, {px, py, pz}, {rx, ry, rz, rw}, {sx, sy, sz});
        });
}

#endif

static void registerOnLightProbeBakingChanged(cc::Node *node) {
    if (!node->registerScriptListener(LIGHT_PROBE_BAKING_CHANGED)) return;
    node->on<cc::Node::LightProbeBakingChanged>(
        +[](cc::Node *emitter) {
#if defined(CC_NATIVE_DIRECTOR)
            if (auto *processor = emitter->getRuntimeEventProcessor(false)) {
                processor->emit("light-probe-baking-changed");
            }
#else
            DEFINE_JS_OBJECT_IN_EVENT_CALLBACK(emitter)
            se::AutoHandleScope hs;
            se::ScriptEngine::getInstance()->callFunction(jsObject, "_onLightProbeBakingChanged", 0, nullptr);
#endif
        });
}

static bool js_scene_Node_registerListeners(cc::Node *cobj) // NOLINT(readability-identifier-naming)
{
    if (!cobj->registerScriptListener(BASE_LISTENERS)) return true;
#define NODE_DISPATCH_EVENT_TO_JS(eventType, jsFuncName)                                      \
    cobj->on<eventType>(                                                                      \
        +[](cc::Node *emitter) {                                                              \
            DEFINE_JS_OBJECT_IN_EVENT_CALLBACK(emitter)                                       \
            se::AutoHandleScope scope;                                                        \
            se::ScriptEngine::getInstance()->callFunction(jsObject, #jsFuncName, 0, nullptr); \
        });

    registerOnActiveNode(cobj);
    // NOTE: Node.prototype._onBatchCreated was implemented in TS and invoked in scene.jsb.ts (Scene.prototype._load),
    // so don't need to register the listener here.
    // registerOnBatchCreated(cobj);
    registerOnChildAdded(cobj);
    registerOnChildRemoved(cobj);

#if defined(CC_NATIVE_DIRECTOR)
    cobj->on<cc::Node::Reattach>(+[](cc::Node *node) {
        if (cc::bindings::hasNativeNodeShell())
            cc::bindings::synchronizeNativeParent(node);
        else {
            DEFINE_JS_OBJECT_IN_EVENT_CALLBACK(node)
            se::ScriptEngine::getInstance()->callFunction(jsObject, "_onReAttach", 0, nullptr);
        }
    });
#else
    NODE_DISPATCH_EVENT_TO_JS(cc::Node::Reattach, _onReAttach);
#endif
    NODE_DISPATCH_EVENT_TO_JS(cc::Node::RemovePersistRootNode, _onRemovePersistRootNode);

    cobj->on<cc::Node::SiblingIndexChanged>(+[](cc::Node *emitter, index_t newIndex) {
#if defined(CC_NATIVE_DIRECTOR)
        if (cc::bindings::hasNativeNodeShell()) {
            cc::bindings::synchronizeNativeChildren(emitter->getParent());
            cc::bindings::notifyNativeInputOrder(emitter);
            return;
        }
#endif
        DEFINE_JS_OBJECT_IN_EVENT_CALLBACK(emitter)

        se::AutoHandleScope hs;
        se::Value arg0;
        nativevalue_to_se(newIndex, arg0);
        se::ScriptEngine::getInstance()->callFunction(jsObject, "_onSiblingIndexChanged", 1, &arg0);
    });

    cobj->on<cc::Node::SceneUpdated>(
        +[](cc::Node *emitter, cc::Scene *scene) {
#if defined(CC_NATIVE_DIRECTOR)
            if (cc::bindings::hasNativeNodeShell()) {
                cc::bindings::synchronizeNativeScene(emitter);
                return;
            }
#endif
            DEFINE_JS_OBJECT_IN_EVENT_CALLBACK(emitter)

            se::AutoHandleScope hs;
            se::Value arg0;
            nativevalue_to_se(scene, arg0);
            se::ScriptEngine::getInstance()->callFunction(jsObject, "_onSceneUpdated", 1, &arg0);
        });

#if CC_EDITOR
    cobj->on<cc::Node::EditorAttached>(
        +[](cc::Node *emitter, bool attached) {
            DEFINE_JS_OBJECT_IN_EVENT_CALLBACK(emitter)

            se::AutoHandleScope hs;
            se::Value arg0;
            nativevalue_to_se(attached, arg0);
            se::ScriptEngine::getInstance()->callFunction(jsObject, "_onEditorAttached", 1, &arg0);
        });
#endif

#if !defined(CC_NATIVE_DIRECTOR)
    registerLocalPositionRotationScaleUpdated(cobj);
#endif

    return true;
}

static bool js_cc_Node_initAndReturnSharedBuffer(se::State &s) // NOLINT(readability-identifier-naming)
{
    auto *cobj = SE_THIS_OBJECT<cc::Node>(s);
    SE_PRECONDITION2(cobj, false, "Invalid Native Object");

    auto *result = cobj->_getSharedArrayBufferObject();
    js_scene_Node_registerListeners(cobj);
#if !defined(CC_NATIVE_DIRECTOR)
    notifyScriptLocalRTS(s.thisObject(), cobj->getPosition(), cobj->getRotation(), cobj->getScale());
#endif
    s.rval().setObject(result);
    return true;
}
SE_BIND_FUNC(js_cc_Node_initAndReturnSharedBuffer) // NOLINT(readability-identifier-naming)

#if defined(CC_NATIVE_DIRECTOR)
static bool getNodeLocalTransformBuffer(se::State &s) {
    auto *node = SE_THIS_OBJECT<cc::Node>(s);
    SE_PRECONDITION2(node, false, "Invalid Native Object");
    auto *state = node->getScriptTransformState();
    state->addRef();
    auto *buffer = se::Object::createExternalArrayBufferObject(
        state->values, sizeof(state->values),
        [](void *, size_t, void *data) { static_cast<cc::NodeScriptTransformState *>(data)->release(); }, state);
    SE_PRECONDITION2(buffer, false, "Cannot create transform buffer");
    s.rval().setObject(buffer);
    buffer->decRef();
    return true;
}
SE_BIND_FUNC(getNodeLocalTransformBuffer)
#endif

static bool js_scene_Node_registerOnTransformChanged(se::State &s) // NOLINT(readability-identifier-naming)
{
    auto *cobj = SE_THIS_OBJECT<cc::Node>(s);
    SE_PRECONDITION2(cobj, false, "Invalid Native Object");
    registerOnTransformChanged(cobj);
    return true;
}
SE_BIND_FUNC(js_scene_Node_registerOnTransformChanged) // NOLINT(readability-identifier-naming)

static bool js_scene_Node_registerOnParentChanged(se::State &s) // NOLINT(readability-identifier-naming)
{
    auto *cobj = SE_THIS_OBJECT<cc::Node>(s);
    SE_PRECONDITION2(cobj, false, "Invalid Native Object");

    registerOnParentChanged(cobj);
    return true;
}
SE_BIND_FUNC(js_scene_Node_registerOnParentChanged) // NOLINT(readability-identifier-naming)

static bool js_scene_Node_registerOnMobilityChanged(se::State &s) // NOLINT(readability-identifier-naming)
{
    auto *cobj = SE_THIS_OBJECT<cc::Node>(s);
    SE_PRECONDITION2(cobj, false, "Invalid Native Object");

    registerOnMobilityChanged(cobj);
    return true;
}
SE_BIND_FUNC(js_scene_Node_registerOnMobilityChanged) // NOLINT(readability-identifier-naming)

static bool js_scene_Node_registerOnLayerChanged(se::State &s) // NOLINT(readability-identifier-naming)
{
    auto *cobj = SE_THIS_OBJECT<cc::Node>(s);
    SE_PRECONDITION2(cobj, false, "Invalid Native Object");

    registerOnLayerChanged(cobj);
    return true;
}
SE_BIND_FUNC(js_scene_Node_registerOnLayerChanged) // NOLINT(readability-identifier-naming)

static bool js_scene_Node_registerOnSiblingOrderChanged(se::State &s) // NOLINT(readability-identifier-naming)
{
    auto *cobj = SE_THIS_OBJECT<cc::Node>(s);
    SE_PRECONDITION2(cobj, false, "Invalid Native Object");

    registerOnSiblingOrderChanged(cobj);
    return true;
}
SE_BIND_FUNC(js_scene_Node_registerOnSiblingOrderChanged) // NOLINT(readability-identifier-naming)

static bool js_scene_Node_registerOnLightProbeBakingChanged(se::State &s) // NOLINT(readability-identifier-naming)
{
    auto *cobj = SE_THIS_OBJECT<cc::Node>(s);
    SE_PRECONDITION2(cobj, false, "Invalid Native Object");

    registerOnLightProbeBakingChanged(cobj);
    return true;
}
SE_BIND_FUNC(js_scene_Node_registerOnLightProbeBakingChanged) // NOLINT(readability-identifier-naming)

static bool js_scene_Camera_screenPointToRay(void *nativeObject) // NOLINT(readability-identifier-naming)
{
    auto *cobj = reinterpret_cast<cc::scene::Camera *>(nativeObject);
    cc::geometry::Ray ray = cobj->screenPointToRay(tempFloatArray[0], tempFloatArray[1]);
    tempFloatArray.writeRay(ray);
    return true;
}
SE_BIND_FUNC_FAST(js_scene_Camera_screenPointToRay)

static bool js_scene_Camera_screenToWorld(void *nativeObject) // NOLINT(readability-identifier-naming)
{
    auto *cobj = reinterpret_cast<cc::scene::Camera *>(nativeObject);
    cc::Vec3 ret = cobj->screenToWorld(tempFloatArray.readVec3());
    tempFloatArray.writeVec3(ret);
    return true;
}
SE_BIND_FUNC_FAST(js_scene_Camera_screenToWorld)

static bool js_scene_Camera_worldToScreen(void *nativeObject) // NOLINT(readability-identifier-naming)
{
    auto *cobj = reinterpret_cast<cc::scene::Camera *>(nativeObject);
    cc::Vec3 ret = cobj->worldToScreen(tempFloatArray.readVec3());
    tempFloatArray.writeVec3(ret);
    return true;
}
SE_BIND_FUNC_FAST(js_scene_Camera_worldToScreen)

static bool js_scene_Camera_worldMatrixToScreen(void *nativeObject) // NOLINT(readability-identifier-naming)
{
    auto *cobj = reinterpret_cast<cc::scene::Camera *>(nativeObject);
    cc::Mat4 worldMatrix = tempFloatArray.readMat4();
    cc::Mat4 ret = cobj->worldMatrixToScreen(worldMatrix, static_cast<uint32_t>(tempFloatArray[16]), static_cast<uint32_t>(tempFloatArray[17]));
    tempFloatArray.writeMat4(ret);
    return true;
}
SE_BIND_FUNC_FAST(js_scene_Camera_worldMatrixToScreen)

static bool js_scene_Node_setTempFloatArray(se::State &s) // NOLINT(readability-identifier-naming)
{
    const auto &args = s.args();
    size_t argc = args.size();
    CC_UNUSED bool ok = true;
    if (argc == 1) {
        uint8_t *buffer = nullptr;
        args[0].toObject()->getArrayBufferData(&buffer, nullptr);
        tempFloatArray.setData(reinterpret_cast<float *>(buffer));
        return true;
    }
    SE_REPORT_ERROR("wrong number of arguments: %d, was expecting %d", (int)argc, 1);
    return false;
}
SE_BIND_FUNC(js_scene_Node_setTempFloatArray)

#define FAST_GET_VALUE(ns, className, method, type)                   \
    static bool js_scene_##className##_##method(void *nativeObject) { \
        auto *cobj = reinterpret_cast<ns::className *>(nativeObject); \
        auto result = cobj->method();                                 \
        tempFloatArray.write##type(result);                           \
        return true;                                                  \
    }                                                                 \
    SE_BIND_FUNC_FAST(js_scene_##className##_##method)

#define FAST_GET_CONST_REF(ns, className, method, type)               \
    static bool js_scene_##className##_##method(void *nativeObject) { \
        auto *cobj = reinterpret_cast<ns::className *>(nativeObject); \
        const auto &result = cobj->method();                          \
        tempFloatArray.write##type(result);                           \
        return true;                                                  \
    }                                                                 \
    SE_BIND_FUNC_FAST(js_scene_##className##_##method)

FAST_GET_VALUE(cc, Node, getRight, Vec3)
FAST_GET_VALUE(cc, Node, getForward, Vec3)
FAST_GET_VALUE(cc, Node, getUp, Vec3)
FAST_GET_VALUE(cc, Node, getWorldRS, Mat4)
FAST_GET_VALUE(cc, Node, getWorldRT, Mat4)

FAST_GET_CONST_REF(cc, Node, getWorldPosition, Vec3)
FAST_GET_CONST_REF(cc, Node, getWorldRotation, Quaternion)
FAST_GET_CONST_REF(cc, Node, getWorldScale, Vec3)
FAST_GET_CONST_REF(cc, Node, getWorldMatrix, Mat4)
FAST_GET_CONST_REF(cc, Node, getEulerAngles, Vec3)

FAST_GET_CONST_REF(cc::scene, Camera, getMatView, Mat4)
FAST_GET_CONST_REF(cc::scene, Camera, getMatProj, Mat4)
FAST_GET_CONST_REF(cc::scene, Camera, getMatProjInv, Mat4)
FAST_GET_CONST_REF(cc::scene, Camera, getMatViewProj, Mat4)
FAST_GET_CONST_REF(cc::scene, Camera, getMatViewProjInv, Mat4)

static bool js_scene_Node_setPosition(void *s) // NOLINT(readability-identifier-naming)
{
    auto *cobj = reinterpret_cast<cc::Node *>(s);
    auto argc = static_cast<size_t>(tempFloatArray[0]);
    if (argc == 2) {
        cobj->setPositionInternal(tempFloatArray[1], tempFloatArray[2], true);
    } else {
        cobj->setPositionInternal(tempFloatArray[1], tempFloatArray[2], tempFloatArray[3], true);
    }
    return true;
}
SE_BIND_FUNC_FAST(js_scene_Node_setPosition)

static bool js_scene_Node_setRotation(void *s) // NOLINT(readability-identifier-naming)
{
    auto *cobj = reinterpret_cast<cc::Node *>(s);
    cobj->setRotationInternal(tempFloatArray[0], tempFloatArray[1], tempFloatArray[2], tempFloatArray[3], true);
    return true;
}
SE_BIND_FUNC_FAST(js_scene_Node_setRotation)

static bool js_scene_Node_setRotationFromEuler(void *s) // NOLINT(readability-identifier-naming)
{
    auto *cobj = reinterpret_cast<cc::Node *>(s);
    cobj->setRotationFromEuler(tempFloatArray[0], tempFloatArray[1], tempFloatArray[2]);
    return true;
}
SE_BIND_FUNC_FAST(js_scene_Node_setRotationFromEuler)

static bool js_scene_Node_setScale(void *s) // NOLINT(readability-identifier-naming)
{
    auto *cobj = reinterpret_cast<cc::Node *>(s);
    auto argc = static_cast<size_t>(tempFloatArray[0]);
    if (argc == 2) {
        cobj->setScaleInternal(tempFloatArray[1], tempFloatArray[2], true);

    } else {
        cobj->setScaleInternal(tempFloatArray[1], tempFloatArray[2], tempFloatArray[3], true);
    }
    return true;
}
SE_BIND_FUNC_FAST(js_scene_Node_setScale)

static bool js_scene_Node_setRTS(void *s) // NOLINT(readability-identifier-naming)
{
    auto *cobj = reinterpret_cast<cc::Node *>(s);
    cc::Quaternion qt;
    auto rotSize = static_cast<int32_t>(tempFloatArray[0]);
    if (rotSize > 0) {
        qt.set(tempFloatArray[1], tempFloatArray[2], tempFloatArray[3], tempFloatArray[4]);
    }

    auto posSize = static_cast<int32_t>(tempFloatArray[5]);
    cc::Vec3 pos;
    if (posSize > 0) {
        pos.set(tempFloatArray[6], tempFloatArray[7], tempFloatArray[8]);
    }

    auto scaleSize = static_cast<int32_t>(tempFloatArray[9]);
    cc::Vec3 scale;
    if (scaleSize > 0) {
        scale.set(tempFloatArray[10], tempFloatArray[11], tempFloatArray[12]);
    }
    cobj->setRTSInternal(rotSize > 0 ? &qt : nullptr, posSize > 0 ? &pos : nullptr, scaleSize > 0 ? &scale : nullptr, true);
    return true;
}
SE_BIND_FUNC_FAST(js_scene_Node_setRTS)

static bool js_scene_Node_rotateForJS(void *s) // NOLINT(readability-identifier-naming)
{
    auto *cobj = reinterpret_cast<cc::Node *>(s);
    auto argc = static_cast<size_t>(tempFloatArray[0]);
    if (argc == 4) {
        cobj->rotateForJS(tempFloatArray[1], tempFloatArray[2], tempFloatArray[3], tempFloatArray[4]);
    } else {
        auto size = static_cast<int32_t>(tempFloatArray[5]);
        cobj->rotateForJS(tempFloatArray[1], tempFloatArray[2], tempFloatArray[3], tempFloatArray[4], size == 0 ? cc::NodeSpace::LOCAL : static_cast<cc::NodeSpace>(static_cast<int>(std::roundf(tempFloatArray[5]))));
    }

    const auto &lrot = cobj->getRotation();
    tempFloatArray.writeQuaternion(lrot);
    return true;
}
SE_BIND_FUNC_FAST(js_scene_Node_rotateForJS)

static bool js_scene_Node_inverseTransformPoint(void *nativeObject) // NOLINT(readability-identifier-naming)
{
    auto *cobj = reinterpret_cast<cc::Node *>(nativeObject);
    auto p = cobj->inverseTransformPoint(tempFloatArray.readVec3());
    tempFloatArray.writeVec3(p);
    return true;
}
SE_BIND_FUNC_FAST(js_scene_Node_inverseTransformPoint)

static bool js_scene_Node_set2DTransform(void *nativeObject) // NOLINT(readability-identifier-naming)
{
    auto *cobj = reinterpret_cast<cc::Node *>(nativeObject);
    float x = tempFloatArray[0];
    float y = tempFloatArray[1];
    float angle = tempFloatArray[2];
    cobj->setWorldPosition(x, y, 0);
    cobj->setWorldRotationFromEuler(0, 0, angle);
    return true;
}
SE_BIND_FUNC_FAST(js_scene_Node_set2DTransform)

static bool js_scene_Pass_blocks_getter(se::State &s) { // NOLINT(readability-identifier-naming)
    auto *cobj = SE_THIS_OBJECT<cc::scene::Pass>(s);
    SE_PRECONDITION2(cobj, false, "Invalid Native Object");
    auto *thiz = s.thisObject();

    se::Value blocksVal;
    if (thiz->getProperty("_blocks", &blocksVal, true) && blocksVal.isObject() && blocksVal.toObject()->isArray()) {
        s.rval() = blocksVal;
        return true;
    }

    const auto &blocks = cobj->getBlocks();
    const uint8_t *blockDataBase = cobj->getRootBlock()->getData();

    se::HandleObject jsBlocks{se::Object::createArrayObject(blocks.size())};
    int32_t i = 0;
    for (const auto &block : blocks) {
        se::HandleObject jsBlock{
            se::Object::createTypedArrayWithBuffer(
                se::Object::TypedArrayType::FLOAT32,
                cobj->getRootBlock()->getJSArrayBuffer(),
                reinterpret_cast<const uint8_t *>(block.data) - blockDataBase,
                block.count * 4)};
        jsBlocks->setArrayElement(i, se::Value(jsBlock));
        ++i;
    }
    thiz->setProperty("_blocks", se::Value(jsBlocks));
    s.rval().setObject(jsBlocks);
    return true;
}
SE_BIND_PROP_GET(js_scene_Pass_blocks_getter)

static bool js_scene_RenderScene_root_getter(se::State &s) { // NOLINT(readability-identifier-naming)
    nativevalue_to_se(cc::Root::getInstance(), s.rval());
    return true;
}
SE_BIND_PROP_GET(js_scene_RenderScene_root_getter)

static bool js_Model_setInstancedAttribute(se::State &s) // NOLINT(readability-identifier-naming)
{
    auto *cobj = SE_THIS_OBJECT<cc::scene::Model>(s);
    SE_PRECONDITION2(cobj, false, "Invalid Native Object");
    const auto &args = s.args();
    size_t argc = args.size();
    CC_UNUSED bool ok = true;
    if (argc == 2) {
        ccstd::string name;
        ok &= sevalue_to_native(args[0], &name, s.thisObject());
        SE_PRECONDITION2(ok, false, "Error processing arguments");

        const auto &val = args[1];
        if (val.isObject()) {
            if (val.toObject()->isArray()) {
                uint32_t len = 0;
                val.toObject()->getArrayLength(&len);

                cc::Float32Array value(len);

                se::Value dataVal;
                for (uint32_t i = 0; i < len; ++i) {
                    ok = val.toObject()->getArrayElement(i, &dataVal);
                    CC_ASSERT(ok && dataVal.isNumber());
                    value[i] = dataVal.toFloat();
                }

                cobj->setInstancedAttribute(name, std::move(value));
                return true;
            }

            if (val.toObject()->isTypedArray()) {
                cc::TypedArray arr;
                ok = sevalue_to_native(val, &arr);
                SE_PRECONDITION2(ok, false, "Error processing arguments");
                if (ok) {
                    cobj->setInstancedAttribute(name, arr);
                }
                return true;
            }
        }

        SE_REPORT_ERROR("js_Model_setInstancedAttribute : Error processing arguments");
        return false;
    }
    SE_REPORT_ERROR("wrong number of arguments: %d, was expecting %d", (int)argc, 0);
    return false;
}
SE_BIND_FUNC(js_Model_setInstancedAttribute)

static bool js_Model_registerListeners(se::State &s) // NOLINT(readability-identifier-naming)
{
    auto *cobj = SE_THIS_OBJECT<cc::scene::Model>(s);
    SE_PRECONDITION2(cobj, false, "Invalid Native Object");
    auto *thiz = s.thisObject();

#define MODEL_DISPATCH_EVENT_TO_JS(eventType, jsFuncName)                               \
    cobj->on<eventType>([=](cc::scene::Model * /*emitter*/, uint32_t stamp) {           \
        cobj->setCalledFromJS(true);                                                    \
        se::AutoHandleScope hs;                                                         \
        se::Value stampVal{stamp};                                                      \
        se::ScriptEngine::getInstance()->callFunction(thiz, #jsFuncName, 1, &stampVal); \
    })

    MODEL_DISPATCH_EVENT_TO_JS(cc::scene::Model::UpdateTransform, updateTransform);
    MODEL_DISPATCH_EVENT_TO_JS(cc::scene::Model::UpdateUBO, updateUBOs);

#undef MODEL_DISPATCH_EVENT_TO_JS

    cobj->on<cc::scene::Model::UpdateLocalDescriptors>(
        [=](cc::scene::Model * /*emitter*/, index_t subModelIndex, cc::gfx::DescriptorSet *descriptorSet) {
            cobj->setCalledFromJS(true);
            se::AutoHandleScope hs;

            ccstd::array<se::Value, 2> args;
            nativevalue_to_se(subModelIndex, args[0]);
            nativevalue_to_se(descriptorSet, args[1]);
            se::ScriptEngine::getInstance()->callFunction(thiz, "_updateLocalDescriptors", static_cast<uint32_t>(args.size()), args.data());
        });

    cobj->on<cc::scene::Model::UpdateLocalSHDescriptor>([=](cc::scene::Model * /*emitter*/, index_t subModelIndex, cc::gfx::DescriptorSet *descriptorSet) {
        cobj->setCalledFromJS(true);
        se::AutoHandleScope hs;

        ccstd::array<se::Value, 2> args;
        nativevalue_to_se(subModelIndex, args[0]);
        nativevalue_to_se(descriptorSet, args[1]);
        se::ScriptEngine::getInstance()->callFunction(thiz, "_updateLocalSHDescriptors", static_cast<uint32_t>(args.size()), args.data());
    });

    cobj->on<cc::scene::Model::UpdateWorldBound>([=](cc::scene::Model * /*emitter*/, index_t subModelIndex, cc::gfx::DescriptorSet *descriptorSet) {
        cobj->setCalledFromJS(true);
        se::AutoHandleScope hs;

        ccstd::array<se::Value, 2> args;
        nativevalue_to_se(subModelIndex, args[0]);
        nativevalue_to_se(descriptorSet, args[1]);
        se::ScriptEngine::getInstance()->callFunction(thiz, "_updateWorldBoundDescriptors", static_cast<uint32_t>(args.size()), args.data());
    });

    cobj->on<cc::scene::Model::UpdateInstancedAttributes>([=](cc::scene::Model * /*emitter*/, const ccstd::vector<cc::gfx::Attribute> &attributes, cc::scene::SubModel *subModel) {
        cobj->setCalledFromJS(true);
        se::AutoHandleScope hs;

        ccstd::array<se::Value, 2> args;
        nativevalue_to_se(attributes, args[0]);
        nativevalue_to_se(subModel, args[1]);
        se::ScriptEngine::getInstance()->callFunction(thiz, "_updateInstancedAttributes", static_cast<uint32_t>(args.size()), args.data());
    });

    cobj->on<cc::scene::Model::GetMacroPatches>(
        [=](cc::scene::Model * /*emitter*/, index_t subModelIndex, ccstd::vector<cc::scene::IMacroPatch> *pPatches) {
            cobj->setCalledFromJS(true);
            se::AutoHandleScope hs;

            se::Value rval;
            ccstd::array<se::Value, 1> args;
            nativevalue_to_se(subModelIndex, args[0]);
            bool ok = se::ScriptEngine::getInstance()->callFunction(thiz, "getMacroPatches", static_cast<uint32_t>(args.size()), args.data(), &rval);

            if (ok) {
                sevalue_to_native(rval, pPatches);
            }
        });

    return true;
}
SE_BIND_FUNC(js_Model_registerListeners) // NOLINT(readability-identifier-naming)

static bool js_assets_MaterialInstance_registerListeners(se::State &s) // NOLINT(readability-identifier-naming)
{
    auto *cobj = SE_THIS_OBJECT<cc::MaterialInstance>(s);
    SE_PRECONDITION2(cobj, false, "Invalid Native Object");
    cobj->setRebuildPSOCallback([](index_t /*index*/, cc::Material *material) {
        se::AutoHandleScope hs;
        se::Value matVal;
        bool ok = nativevalue_to_se(material, matVal);
        if (!ok) {
            return;
        }
        se::ScriptEngine::getInstance()->callFunction(matVal.toObject(), "_onRebuildPSO", 0, nullptr);
    });

    return true;
}
SE_BIND_FUNC(js_assets_MaterialInstance_registerListeners) // NOLINT(readability-identifier-naming)

#if defined(CC_NATIVE_COMPONENT_API)
cc::Node *cc::bindings::boundNode(const se::Value &value) {
    if (!value.isObject()) return nullptr;
    auto *object = value.toObject();
    const auto *type = object->_getClass();
    if (!type || (type != __jsb_cc_Node_class && type != __jsb_cc_Scene_class)) return nullptr;
    return static_cast<Node *>(object->getPrivateData());
}

cc::Component *cc::bindings::boundComponent(const se::Value &value) {
    if (!value.isObject()) return nullptr;
    auto *obj = value.toObject();
    const auto *cls = obj->_getClass();
    if (!cls) return nullptr;
    if (cls != __jsb_cc_Component_class && cls != __jsb_cc_Sprite_class && cls != __jsb_cc_UITransform_class &&
        cls != __jsb_cc_UIOpacity_class && cls != __jsb_cc_Graphics_class && cls != __jsb_cc_Label_class &&
        cls != __jsb_cc_Mask_class && cls != __jsb_cc_RichText_class && cls != __jsb_cc_RenderRoot2D_class &&
        cls != __jsb_cc_CameraComponent_class && cls != __jsb_cc_Canvas_class && cls != __jsb_cc_UIRenderer_class &&
        cls != __jsb_cc_Widget_class && cls != __jsb_cc_Button_class && cls != __jsb_cc_Toggle_class &&
        cls != __jsb_cc_ToggleContainer_class) return nullptr;
    return static_cast<cc::Component *>(obj->getPrivateData());
}

bool cc::bindings::getComponentBindingInfo(const se::Value &receiver, se::Value &result) {
    auto *component = boundComponent(receiver);
    if (!component) {
        result.setUndefined();
        return true;
    }
    se::HandleObject info(se::Object::createPlainObject());
    info->setProperty("id", se::Value(component->getComponentId()));
#if defined(CC_NATIVE_DIRECTOR)
    if (auto *button = cc::Component::cast<cc::Button>(component)) {
        static_assert(sizeof(cc::Color) == 4);
        auto *state = button->getColorState();
        state->addRef();
        auto *buffer = se::Object::createExternalArrayBufferObject(
            state->values.data(), sizeof(state->values),
            [](void *, size_t, void *data) { static_cast<cc::Button::ColorState *>(data)->release(); }, state);
        if (!buffer) {
            state->release();
            return false;
        }
        info->setProperty("colors", se::Value(buffer));
        buffer->decRef();
    }
    if (auto *widget = cc::Component::cast<cc::Widget>(component)) {
        auto *state = widget->getAlignmentState();
        state->addRef();
        auto *buffer = se::Object::createExternalArrayBufferObject(
            state->values, sizeof(state->values),
            [](void *, size_t, void *data) { static_cast<cc::Widget::AlignmentState *>(data)->release(); }, state);
        if (!buffer) {
            state->release();
            return false;
        }
        info->setProperty("alignment", se::Value(buffer));
        buffer->decRef();
    }
#endif
    if (auto *renderer = cc::Component::cast<cc::UIRenderer>(component)) {
        auto *mask = cc::Component::cast<cc::Mask>(renderer);
        if (auto *view = mask ? mask->getGraphicsEntity() : renderer->getRenderEntity()) {
            se::Value entity;
            native_ptr_to_seval(view, &entity);
            info->setProperty("entity", entity);
        }
        if (auto *sprite = cc::Component::cast<cc::Sprite>(renderer)) {
            info->setProperty("sizeMode", se::Value(sprite->getSizeMode()));
            info->setProperty("type", se::Value(sprite->getType()));
            info->setProperty("fillType", se::Value(sprite->getFillType()));
            info->setProperty("fillStart", se::Value(sprite->getFillStart()));
            info->setProperty("fillRange", se::Value(sprite->getFillRange()));
            info->setProperty("priority", se::Value(sprite->getPriority()));
        }
        if (auto *label = cc::Component::cast<cc::Label>(renderer)) info->setProperty("cacheMode", se::Value(label->getCacheMode()));
    }
    result.setObject(info);
    return true;
}
#endif

#if defined(CC_NATIVE_COMPONENT_API) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #if defined(CC_NATIVE_DIRECTOR)
bool cc::bindings::installNativeSceneShell(const se::Value &metadata, const se::Value &reflectGet) {
    const auto read = [&reflectGet](const se::Value &owner, const char *name, se::Value &result) {
        return reflectGet.toObject()->call({owner, se::Value(name)}, nullptr, &result);
    };
    se::Value setup;
    if (!read(metadata, "scene", setup)) return false;
    if (!setup.isObject()) return true;

    se::Value prototype, descriptors, nodeClass;
    if (!read(setup, "prototype", prototype) || !prototype.isObject() ||
        !read(setup, "descriptors", descriptors) || !descriptors.isObject() ||
        !read(setup, "node", nodeClass) || !nodeClass.isObject() ||
        !installScriptSceneShellConstructor(prototype, descriptors, nodeClass, raiseComponentTypeError) ||
        !installScriptSceneViewAccessors(prototype, descriptors, raiseComponentTypeError)) return false;

    // Current SDKs assemble before the generated _commitPreparedScene call.
    se::Value loading;
    return read(setup, "loading", loading) &&
           (!loading.isObject() || installLegacySceneLoading(prototype, descriptors, loading));
}
    #endif

namespace {
using cc::bindings::boundComponent;

se::Object *findComponentReceiver(const cc::Component *component) {
    return se::NativePtrToObjectMap::isValid() ? se::NativePtrToObjectMap::findFirst(const_cast<cc::Component *>(component)) : nullptr;
}

// Installed once per VM and released before the script engine shuts down.
se::Value activationCallback;
se::Value activationInstaller;
se::Value frameInstaller;
se::Value framePhaseEntry;
se::Value spriteFactoryEntry;
// Enabled only by an explicit version on the installed callback; old thin
// shells keep receiving strings. Codes match ActivationEvent in component.jsb.ts.
bool activationEventCodes{false};
bool tracksComponentTimers{false};
enum class ActivationEvent : uint32_t {
    SCHEDULE = 5,
    POST_ACTIVATE = 6,
};

const char *activationEventName(ActivationEvent event) {
    switch (event) {
        case ActivationEvent::SCHEDULE: return "schedule";
        case ActivationEvent::POST_ACTIVATE: return "postActivate";
    }
    return "";
}

cc::ComponentScheduler frameScheduler;

    #if defined(CC_NATIVE_DIRECTOR)
se::Value directorStageCallback;
se::Value uiSiblingOrderCallback;
bool installNativeWidgets(se::State &) {
    cc::Director::getInstance()->getWidgets().install(cc::Director::getInstance()->getEvents());
    return true;
}
SE_BIND_FUNC(installNativeWidgets)

bool nativeWidgetManager(se::State &s) {
    const auto &args = s.args();
    if (args.empty() || !args[0].isString()) return false;
    const auto operation = args[0].toString();
    auto *director = cc::Director::getInstance();
    auto &manager = director->getWidgets();
    if (operation == "metrics" && args.size() == 5) {
        for (unsigned i = 1; i < 5; ++i)
            if (!args[i].isNumber()) return false;
        manager.setVisibleRect(args[1].toDouble(), args[2].toDouble(), args[3].toDouble(), args[4].toDouble());
    } else if ((operation == "align" || operation == "resize") && args.size() == 2) {
        cc::Node *node = nullptr;
        if (!sevalue_to_native(args[1], &node, s.thisObject())) return false;
        if (operation == "align")
            manager.updateAlignment(node);
        else
            manager.onResized(node);
    } else if ((operation == "add" || operation == "remove" || operation == "offsets") && args.size() >= 2) {
        auto *widget = cc::Component::cast<cc::Widget>(boundComponent(args[1]));
        if (!widget) return false;
        if (operation == "add")
            manager.add(widget);
        else if (operation == "remove")
            manager.remove(widget);
        else {
            if (args.size() != 3 || !args[2].isNumber()) return false;
            widget->updateOffsetsToStayPut(args[2].toUint32());
        }
    } else if (operation == "resize" && args.size() == 1)
        manager.onResized(director->getScene());
    else if (operation == "refresh" && args.size() == 1)
        manager.refresh(director->getScene());
    else if (operation == "aligning") {
        if (args.size() == 2 && args[1].isBoolean()) manager.setAligning(args[1].toBoolean());
        s.rval().setBoolean(manager.isAligning());
    } else if (operation == "orderDirty") {
        if (args.size() == 2 && args[1].isBoolean()) manager.setOrderDirty(args[1].toBoolean());
        s.rval().setBoolean(manager.isOrderDirty());
    } else
        return false;
    return true;
}
SE_BIND_FUNC(nativeWidgetManager)
struct QueuedParentReceiver {
    se::Value receiver;
    unsigned references{0};
};
std::unordered_map<cc::Node *, QueuedParentReceiver> uiQueuedParents;

bool installUISiblingOrder(se::State &s) {
    if (s.args().size() != 1 || !s.args()[0].isObject() || !s.args()[0].toObject()->isFunction()) return false;
    uiSiblingOrderCallback.setObject(s.args()[0].toObject(), true);
    cc::UITransform::installSiblingOrder(
        cc::Director::getInstance()->getEvents(), [](cc::Node *parent) {
        if (cc::bindings::hasNativeNodeShell()) {
            if (!cc::bindings::synchronizeNativeChildren(parent)) return false;
            if (!cc::bindings::notifyNativeInputOrder(parent)) return false;
            cc::NodeEventProcessor::markInputOrderDirty();
            return true;
        }
        auto *wrapper = findLiveNodeWrapper(parent);
        if (!wrapper) return true;
        se::AutoHandleScope scope;
        struct Permutation {
            std::vector<cc::Node *> nodes;
            ~Permutation() { for (auto *node : nodes) node->release(); }
        } permutation;
        for (const auto &child : parent->getChildren()) {
            child->addRef();
            permutation.nodes.push_back(child.get());
        }
        se::ValueArray args{se::Value(wrapper), se::Value()};
        if (!std_vector_to_seval(permutation.nodes, &args[1])) return false;
        se::Value result;
        return uiSiblingOrderCallback.toObject()->call(args, nullptr, &result) && result.isBoolean() && result.toBoolean(); }, [](cc::Node *parent, bool retain) {
        if (retain) {
            auto &entry = uiQueuedParents[parent];
            ++entry.references;
            auto *wrapper = findLiveNodeWrapper(parent);
            if (!wrapper) return;
            if (entry.receiver.isUndefined()) entry.receiver.setObject(wrapper, true);
        } else {
            const auto found = uiQueuedParents.find(parent);
            if (found != uiQueuedParents.end() && --found->second.references == 0) uiQueuedParents.erase(found);
        } });
    return true;
}
SE_BIND_FUNC(installUISiblingOrder)

bool queueUISiblingOrder(se::State &s) {
    if (s.args().size() != 1) return false;
    cc::Node *parent = nullptr;
    if (!sevalue_to_native(s.args()[0], &parent, nullptr)) return false;
    cc::UITransform::queueSiblingOrder(parent);
    return true;
}
SE_BIND_FUNC(queueUISiblingOrder)
bool clearUISiblingOrder(se::State &) {
    cc::UITransform::clearSiblingOrder();
    return true;
}
SE_BIND_FUNC(clearUISiblingOrder)
bool applyUISiblingOrder(se::State &) { return cc::UITransform::applySiblingOrder(); }
SE_BIND_FUNC(applyUISiblingOrder)
se::Value directorSceneReceiver;
se::Value directorSceneAdapter;
se::Value directorRawEmit;
ccstd::unordered_map<cc::Node *, se::Value> persistentSceneReceivers;
bool invokeDirectorSceneAdapter(uint32_t operation, const se::Value &first, const se::Value &second) {
    const se::ValueArray args{se::Value(operation), first, second};
    se::Value result;
    return directorSceneAdapter.isObject() && directorSceneAdapter.toObject()->call(args, nullptr, &result) && result.isBoolean() && result.toBoolean();
}
bool adaptDirectorScene(uint32_t operation, const se::Value &first, const se::Value &second = se::Value()) {
    se::AutoHandleScope scope;
        #if SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    bool handled;
    const bool ok = operation == 0 ? cc::bindings::adaptLegacySceneLoading(first, handled)
                                   : adapt_native_director_assets(operation, first, second, handled);
    if (handled || !ok) return ok;
        #endif
    return invokeDirectorSceneAdapter(operation, first, second);
}
void retainDirectorScene(cc::Scene *scene) {
    se::AutoHandleScope scope;
    se::Value receiver;
    if (scene) {
        se::Value value;
        if (nativevalue_to_se(scene, value)) receiver.setObject(value.toObject(), true);
    }
    directorSceneReceiver = std::move(receiver);
}
bool installDirectorSceneAdapter(se::State &s) {
    if (s.args().size() != 1 || !s.args()[0].isObject() || !s.args()[0].toObject()->isFunction()) return false;
    directorSceneAdapter.setObject(s.args()[0].toObject(), true);
    cc::Director::getInstance()->setSceneOwnership({retainDirectorScene, [](cc::Node *node, bool added) {
                                                        se::AutoHandleScope scope;
                                                        se::Value value;
                                                        if (!nativevalue_to_se(node, value)) return;
                                                        if (added) persistentSceneReceivers[node].setObject(value.toObject(), true);
                                                        adaptDirectorScene(3, value, se::Value(added));
                                                        if (!added) persistentSceneReceivers.erase(node);
                                                    }});
    cc::Director::getInstance()->setPurgeCallback([](bool releaseAssets) { return adaptDirectorScene(4, se::Value(releaseAssets)); });
    return true;
}
SE_BIND_FUNC(installDirectorSceneAdapter)
bool commitDirectorScene(se::State &s, bool prepared) {
    if (s.args().size() != 3) return false;
    cc::Scene *scene = nullptr;
    if (!sevalue_to_native(s.args()[0], &scene, s.thisObject()) || !scene) return false;
    const cc::IntrusivePtr<cc::Scene> next(scene);
    if (!prepared && !adaptDirectorScene(0, s.args()[0])) {
        s.rval().setBoolean(false);
        return true;
    }
    struct Transition final : cc::Director::SceneCallbacks {
        const se::Value &before;
        const se::Value &after;
        const bool prepared;
        Transition(const se::Value &before, const se::Value &after, bool prepared)
        : before(before), after(after), prepared(prepared) {}
        bool adapt(uint32_t operation, const se::Value &first, const se::Value &second) const {
            if (!prepared) return adaptDirectorScene(operation, first, second);
            se::AutoHandleScope scope;
            return invokeDirectorSceneAdapter(operation, first, second);
        }
        bool persistentSceneChanged(cc::Node *node, cc::Scene *scene) override {
            se::Value nodeValue;
            se::Value sceneValue;
            return nativevalue_to_se(node, nodeValue) && nativevalue_to_se(scene, sceneValue) && adapt(1, nodeValue, sceneValue);
        }
        bool releaseAssets(cc::Scene *previous, cc::Scene *next) override {
            se::Value oldValue;
            se::Value nextValue;
            return nativevalue_to_se(previous, oldValue) && nativevalue_to_se(next, nextValue) && adapt(2, oldValue, nextValue);
        }
        bool beforeLoad() override {
            if (before.isNullOrUndefined()) return true;
            se::Value result;
            return before.isObject() && before.toObject()->call(se::EmptyValueArray, nullptr, &result) && result.isBoolean() && result.toBoolean();
        }
        bool launched(cc::Scene *scene) override {
            if (after.isNullOrUndefined()) return true;
            se::Value value;
            se::Value result;
            return nativevalue_to_se(scene, value) && after.isObject() && after.toObject()->call({value}, nullptr, &result) && result.isBoolean() && result.toBoolean();
        }
    } transition{s.args()[1], s.args()[2], prepared};
    s.rval().setBoolean(cc::Director::getInstance()->commitScene(scene, transition));
    return true;
}
bool runDirectorSceneImmediate(se::State &s) { return commitDirectorScene(s, false); }
SE_BIND_FUNC(runDirectorSceneImmediate)
class DirectorScriptListener final : public cc::RuntimeEventTarget::Listener {
public:
    bool isScriptListener() const override { return true; }
    se::Value function;
    bool invoke(const cc::RuntimeEventTarget::Event &payload) override {
        se::AutoHandleScope scope;
        #if SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
        if (payload.rawScriptArguments) {
            const auto args = *static_cast<const v8::Local<v8::Array> *>(payload.rawScriptArguments);
            auto *isolate = v8::Isolate::GetCurrent();
            const auto context = isolate->GetCurrentContext();
            std::array<v8::Local<v8::Value>, 5> values;
            for (uint32_t i = 0; i < values.size(); ++i)
                if (!args->Get(context, i).ToLocal(&values[i])) return false;
            v8::Local<v8::Value> result;
            return function.toObject()->_getJSObject().As<v8::Function>()->Call(context, v8::Undefined(isolate), static_cast<int>(values.size()), values.data()).ToLocal(&result) && result->IsTrue();
        }
        #endif
        const auto *args = static_cast<const se::ValueArray *>(payload.scriptArguments);
        // EventTarget.emit has five optional arguments, including undefined values.
        se::ValueArray empty(5);
        if (payload.object && !nativevalue_to_se(payload.object, empty[0])) return false;
        se::Value result;
        return function.toObject()->call(args ? *args : empty, nullptr, &result) && result.isBoolean() && result.toBoolean();
    }
};
bool onDirectorEvent(se::State &s) {
    const auto &args = s.args();
    if (args.size() != 5 || !args[0].isString() || !args[1].isNumber() || !args[2].isNumber() || !args[3].isObject() || !args[3].toObject()->isFunction()) return false;
    auto *listener = new DirectorScriptListener();
    listener->addRef();
    listener->function.setObject(args[3].toObject(), true);
    listener->callback = args[1].toUint64();
    listener->target = args[2].toUint64();
    listener->once = args[4].toBoolean();
    cc::Director::getInstance()->getEvents().on(args[0].toString(), listener);
    listener->release();
    return true;
}
SE_BIND_FUNC(onDirectorEvent)
bool offDirectorEvent(se::State &s) {
    const auto &args = s.args();
    if (args.size() != 3 || !args[0].isString() || !args[1].isNumber() || !args[2].isNumber()) return false;
    cc::Director::getInstance()->getEvents().off(args[0].toString(), args[1].toUint64(), args[2].toUint64());
    return true;
}
SE_BIND_FUNC(offDirectorEvent)
bool hasDirectorEvent(se::State &s) {
    const auto &args = s.args();
    if (args.size() != 3 || !args[0].isString() || !args[1].isNumber() || !args[2].isNumber()) return false;
    s.rval().setBoolean(cc::Director::getInstance()->getEvents().has(args[0].toString(), args[1].toUint64(), args[2].toUint64()));
    return true;
}
SE_BIND_FUNC(hasDirectorEvent)
bool removeDirectorTarget(se::State &s) {
    if (s.args().size() != 1 || !s.args()[0].isNumber()) return false;
    cc::Director::getInstance()->getEvents().removeTarget(s.args()[0].toUint64());
    return true;
}
SE_BIND_FUNC(removeDirectorTarget)
bool clearDirectorEvents(se::State &s) {
    cc::Director::getInstance()->getEvents().clear();
    return true;
}
SE_BIND_FUNC(clearDirectorEvents)
bool emitDirectorEvent(se::State &s) {
    if (s.args().empty() || !s.args()[0].isString()) return false;
    se::ValueArray args(5);
    for (size_t i = 1; i < s.args().size() && i <= args.size(); ++i) args[i - 1] = s.args()[i];
    cc::Director::getInstance()->getEvents().emit(s.args()[0].toString(), {nullptr, &args});
    return true;
}
SE_BIND_FUNC(emitDirectorEvent)
bool setDirectorScene(se::State &s) {
    if (s.args().size() != 1) return false;
    cc::Scene *scene = nullptr;
    if (!sevalue_to_native(s.args()[0], &scene, s.thisObject())) return false;
    cc::Director::getInstance()->setScene(scene);
    return true;
}
SE_BIND_FUNC(setDirectorScene)
bool installDirectorStages(se::State &s) {
    if (s.args().size() != 1 || !s.args()[0].isObject() || !s.args()[0].toObject()->isFunction()) return false;
    directorStageCallback.setObject(s.args()[0].toObject(), true);
    cc::Director::getInstance()->initialize(&frameScheduler, [](cc::Director::Stage stage, double dt) {
        se::AutoHandleScope scope;
        #if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
        static constexpr const char *STAGES[]{"beginFrame", "input", "beforeUpdate", "systemsUpdate", "afterUpdate",
                                              "systemsPostUpdate", "beforeDraw", "prepareRender", "afterDraw", "frameCleanup", "endFrame"};
        se::frameTrace::recordDispatch(STAGES[static_cast<unsigned>(stage)]);
        #endif
        const se::ValueArray args{se::Value(static_cast<uint32_t>(stage)), se::Value(dt)};
        se::Value result;
        return directorStageCallback.toObject()->call(args, nullptr, &result) && result.isBoolean() && result.toBoolean();
    });
    return true;
}
SE_BIND_FUNC(installDirectorStages)
    #endif

bool notifyActivation(const se::Value &target, ActivationEvent event, bool value) {
    se::Value result;
    se::AutoHandleScope scope;
    const se::ValueArray args{target,
                              activationEventCodes ? se::Value(static_cast<uint32_t>(event)) : se::Value(activationEventName(event)),
                              se::Value(value)};
    return activationCallback.toObject()->call(args, nullptr, &result) && result.isBoolean() && result.toBoolean();
}

bool notifyComponent(cc::Component *component, ActivationEvent event, bool value) {
    auto *wrapper = findComponentReceiver(component);
    if (!wrapper) return true;
    se::AutoHandleScope scope;
    se::Value receiver(wrapper, true);
    return notifyActivation(receiver, event, value);
}

cc::NodeActivator activator({
    [](cc::Component *component, bool enabled) {
        if (tracksComponentTimers && !component->isScriptTimerTarget()) return true;
        return notifyComponent(component, ActivationEvent::SCHEDULE, enabled);
    },
    [](cc::Node *node, bool active) {
    #if CC_NATIVE_DIRECTOR
        return true;
    #else
        auto *wrapper = findLiveNodeWrapper(node);
        return !wrapper || notifyActivation(se::Value(wrapper), ActivationEvent::POST_ACTIVATE, active);
    #endif
    },
});

void notifyTransform(cc::UITransform *transform, cc::UITransform::Change change) {
    auto *owner = transform->getNode();
    if (!owner || !findLiveNodeWrapper(owner)) return;
    se::AutoHandleScope scope;
    se::Value receiver;
    if (!native_ptr_to_seval(transform, &receiver)) return;
    se::Value event(static_cast<uint32_t>(change));
    se::ScriptEngine::getInstance()->callFunction(receiver.toObject(), "_onNativeTransformChange", 1, &event);
}

bool installComponentActivation(se::State &s) {
    const auto &args = s.args();
    s.rval().setBoolean(false);
    if ((args.size() != 1 && args.size() != 3) || !args[0].isObject() || !args[0].toObject()->isFunction()) return true;
    if (args.size() == 3 && (!args[1].isNumber() || (args[1].toDouble() != 0 && args[1].toDouble() != 1) || !args[2].isBoolean())) return true;
    // One argument is the legacy string-event contract. Never inspect callback
    // properties: original se cannot distinguish missing from failed lookup.
    activationEventCodes = args.size() == 3 && args[1].toDouble() == 1;
    tracksComponentTimers = args.size() == 3 && args[2].toBoolean();
    activationCallback.setObject(args[0].toObject(), true);
    cc::NodeActivator::setRuntime(&activator);
    cc::UITransform::setChangeListener(notifyTransform);
    cc::Canvas::setViewBridge([](cc::Canvas *canvas, cc::Component::Hook hook) {
        se::AutoHandleScope scope;
        se::Value receiver;
        if (!native_ptr_to_seval(canvas, &receiver)) return;
    #if defined(CC_NATIVE_DIRECTOR)
        bool handled;
        if (!invoke_native_canvas_view(receiver.toObject(), static_cast<unsigned>(hook), handled) || handled) return;
    #endif
        se::Value phase(static_cast<uint32_t>(hook));
        se::ScriptEngine::getInstance()->callFunction(receiver.toObject(), "_syncCanvasView", 1, &phase);
    });
    cc::CameraComponent::setEventListener([](cc::CameraComponent *camera, cc::CameraComponent::Event event) {
        if (!camera->getNode() || !findLiveNodeWrapper(camera->getNode())) return;
        se::AutoHandleScope scope;
        se::Value receiver;
        if (!native_ptr_to_seval(camera, &receiver)) return;
        const char *method = event == cc::CameraComponent::Event::CREATED ? "_onCameraCreated" : "_onTargetTextureChanged";
        se::ScriptEngine::getInstance()->callFunction(receiver.toObject(), method, 0, nullptr);
    });
    #if defined(CC_NATIVE_DIRECTOR)
    install_native_richtext_input([](cc::Component *component, se::Value &value, bool create) {
        if (auto *wrapper = findComponentReceiver(component))
            value.setObject(wrapper);
        else if (create)
            return native_ptr_to_seval(component, &value);
        return true;
    });
    #else
    cc::RichText::setTouchListenerChange([](cc::RichText *rich, bool listen) {
        if (!rich->getNode() || !se::NativePtrToObjectMap::isValid()) return;
        se::AutoHandleScope scope;
        se::Value receiver;
        if (!native_ptr_to_seval(rich, &receiver)) return;
        se::Value enabled(listen);
        se::ScriptEngine::getInstance()->callFunction(receiver.toObject(), "_onNativeTouchListening", 1, &enabled);
    });
    #endif
    if (args.size() == 3) s.rval().setBoolean(true);
    #if defined(CC_NATIVE_DIRECTOR)
    else
        s.rval().setBoolean(true);
    #else
    else
        s.rval().setUndefined(); // Legacy result was the flag-accessor capability.
    #endif
    return true;
}

bool wrapComponentLifecycleEntry(se::Object *nodeClass, const char *name, se::Value &entry) {
    se::Value original, proxy;
    auto *global = se::ScriptEngine::getInstance()->getGlobalObject();
    se::HandleObject handler(se::Object::createPlainObject());
    if (!handler || !nodeClass->getProperty(name, &original) || !original.isObject() ||
        !global->getProperty("Proxy", &proxy) || !proxy.isObject() || !handler->defineOwnProperty("apply", original)) return false;
    se::HandleObject wrapped(se::Object::createObjectWithConstructor(proxy.toObject(), {original, se::Value(handler)}));
    se::Value prototype;
    if (!wrapped || !original.toObject()->getProperty("prototype", &prototype) || !prototype.isObject() ||
        !prototype.toObject()->defineOwnProperty("constructor", se::Value(wrapped), true, false, true) ||
        !nodeClass->setProperty(name, se::Value(wrapped))) return false;
    // The proxy apply trap receives the complete argument list in the VM.
    entry.setObject(original.toObject(), true);
    return true;
}

bool invokeComponentLifecycleEntry(se::State &state, const se::Value &entry, uint32_t maxArguments, bool (*invoke)(se::State &)) {
    const auto &args = state.args();
    if (args.size() != 3 || !args[0].isObject() || !entry.isObject() ||
        !args[0].toObject()->strictEquals(entry.toObject())) return invoke(state);
    uint32_t count = 0;
    if (!args[2].isObject() || !args[2].toObject()->getArrayLength(&count)) return false;
    // One extra argument preserves invalid-arity detection without copying
    // arbitrary trailing arguments into native storage.
    count = std::min(count, maxArguments + 1);
    se::ValueArray metadata(count);
    for (uint32_t i = 0; i < count; ++i) {
        if (!args[2].toObject()->getArrayElement(i, &metadata[i])) return false;
    }
    se::State call(nullptr, metadata);
    if (!invoke(call)) return false;
    state.rval() = call.rval();
    return true;
}

} // namespace

#if defined(CC_NATIVE_DIRECTOR)
bool cc::bindings::commitPreparedDirectorScene(se::State &state) {
    return commitDirectorScene(state, true);
}
#endif

bool cc::bindings::dispatchComponentActivationInstall(se::State &state) {
    return invokeComponentLifecycleEntry(state, activationInstaller, 3, installComponentActivation);
}

bool cc::bindings::trackComponentTimers(se::State &s) {
    if (s.args().empty() || s.args().size() > 2) return false;
    if (auto *component = boundComponent(s.args()[0])) {
        component->markScriptTimerTarget(s.args().size() == 2 && s.args()[1].isString() ? s.args()[1].toString() : ccstd::string{});
    }
    return true;
}

namespace {

bool installComponentFrames(se::State &s) {
    // Older SDKs still provide one or two dispatchers. Frame hooks are native.
    if (s.args().size() > 2) return false;
    activator.setFrameScheduler(&frameScheduler);
    s.rval().setBoolean(true);
    return true;
}

bool componentFramePhase(se::State &s) {
    const auto &args = s.args();
    if (args.empty() || !args[0].isNumber() || !activator.getFrameScheduler()) return false;
    switch (args[0].toUint32()) {
        case 0: return frameScheduler.reset();
        case cc::Component::START: return frameScheduler.startPhase();
        case cc::Component::UPDATE:
        case cc::Component::LATE_UPDATE:
            if (args.size() != 2 || !args[1].isNumber()) return false;
            if (args[0].toUint32() == cc::Component::UPDATE)
                return frameScheduler.updatePhase(args[1].toDouble());
            else
                return frameScheduler.lateUpdatePhase(args[1].toDouble());
            break;
        default: return false;
    }
    return true;
}

} // namespace

bool cc::bindings::dispatchComponentFrameInstall(se::State &state) {
    return invokeComponentLifecycleEntry(state, frameInstaller, 2, installComponentFrames);
}

bool cc::bindings::dispatchComponentFramePhase(se::State &state) {
    return invokeComponentLifecycleEntry(state, framePhaseEntry, 2, componentFramePhase);
}

bool cc::bindings::componentActivation(se::State &s) {
    const auto &args = s.args();
    if (args.empty()) {
        activator.reset();
        return true;
    }
    if (args.size() != 3 || !args[2].isBoolean()) return false;
    auto *component = boundComponent(args[0]);
    if (args[2].toBoolean() && (!component || !args[1].isBoolean())) return false;
    cc::Node *node = nullptr;
    if (!component) {
        if (!args[0].isObject() || !args[1].isBoolean()) return false;
        auto *type = args[0].toObject()->_getClass();
        if (type != __jsb_cc_Node_class && type != __jsb_cc_Scene_class) return false;
        if (!sevalue_to_native(args[0], &node, s.thisObject()) || !node) return false;
    }
    bool ok = true;
    if (node) {
        ok = activator.activateNode(node, args[1].toBoolean());
    } else if (args[2].toBoolean()) {
        component->setEnabled(args[1].toBoolean());
    } else if (args[1].isBoolean()) {
        ok = activator.setEffectiveEnabled(component, args[1].toBoolean());
    } else {
        ok = activator.activateComponent(component);
    }
    s.rval().setBoolean(ok);
    return true;
}

namespace {

se::Value destructionCallback;
ccstd::unordered_map<cc::Node *, se::Value> pendingNodes;

bool notifyDestruction(const se::Value &receiver, const char *event, se::Object *owner = nullptr) {
    se::AutoHandleScope scope;
    #if defined(CC_NATIVE_DIRECTOR)
    bool handled;
    bool completed = cc::bindings::dispatchComponentCleanup(receiver.toObject(), event, owner, handled);
    if (handled) return completed;
    completed = finish_native_component_wrapper(receiver.toObject(), event, owner, handled);
    if (handled) return completed;
    #endif
    return destructionCallback.isObject() && destructionCallback.toObject()->call({receiver, se::Value(event), owner ? se::Value(owner) : se::Value::Null}, nullptr);
}

bool finishComponent(cc::Component *component, cc::deferred::Cleanup stage, cc::Node *owner) {
    #if defined(CC_NATIVE_DIRECTOR)
    // Physical Node destruction can release a whole unreachable graph during
    // V8 finalization. Its wrappers can no longer be rooted or called here.
    auto *engine = se::ScriptEngine::getInstance();
    if (engine->isInCleanup() || engine->isGarbageCollecting()) return true;
    #endif
    // Native Component already cancelled this target before lifecycle teardown.
    if (stage == cc::deferred::Cleanup::TIMERS && cc::Director::getInstance()->getScheduler()) return true;
    auto *wrapper = findComponentReceiver(component);
    if (!wrapper) return true;
    se::Value receiver(wrapper, true);
    switch (stage) {
        case cc::deferred::Cleanup::TIMERS: return notifyDestruction(receiver, "timers");
        case cc::deferred::Cleanup::PRE_DESTROY: return notifyDestruction(receiver, "preDestroy");
        case cc::deferred::Cleanup::REMOVED: return notifyDestruction(receiver, "removed", owner ? findLiveNodeWrapper(owner) : nullptr);
        case cc::deferred::Cleanup::RELEASE:
            if (!notifyDestruction(receiver, "release", owner ? findLiveNodeWrapper(owner) : nullptr)) return false;
            break;
    }
    return true;
}

cc::deferred::Callbacks destruction{
    finishComponent,
    [](cc::Node *node) {
        if (cc::bindings::hasNativeNodeCleanup())
            return cc::bindings::destroyNativeNodeInput(node);
        else if (auto *wrapper = findLiveNodeWrapper(node))
            return notifyDestruction(se::Value(wrapper), "node");
        return true;
    },
    [](cc::Node *node) {
        if (cc::bindings::hasNativeNodeCleanup()) {
            if (!cc::bindings::destructNativeNodeShell(node)) return false;
        } else {
            if (auto *wrapper = findLiveNodeWrapper(node)) {
                if (!notifyDestruction(se::Value(wrapper), "releaseNode")) return false;
            }
            cc::bindings::releaseNativeNodeShell(node);
        }
        pendingNodes.erase(node);
        return true;
    },
    [] { return cc::bindings::hasNativeNodeCleanup(); },
    [] {
        se::AutoHandleScope scope;
        // The Web loop reads _objFlags on the missing slot. The script-side
        // immediate handler performs that same read with the VM's undefined.
        destructionCallback.toObject()->call({se::Value::Undefined, se::Value("immediate")}, nullptr);
    },
};

} // namespace

bool cc::bindings::installDestruction(se::State &s) {
    const auto &args = s.args();
    if (args.empty() || args.size() > 2 || !args[0].isObject() || !args[0].toObject()->isFunction()) return false;
    if (args.size() == 2 && !args[1].isBoolean()) return false;
    destructionCallback.setObject(args[0].toObject(), true);
    cc::deferred::install(&destruction);
    return true;
}

namespace {

template <class T>
bool createBoundComponent(se::State &s) {
    auto *component = cc::Component::create<T>();
    const bool ok = native_ptr_to_seval(component, &s.rval());
    component->release();
    return ok;
}

bool createSpriteComponent(se::State &s) {
    return createBoundComponent<cc::Sprite>(s);
}

} // namespace

bool cc::bindings::createUIComponent(se::State &s) {
    if (s.args().size() != 1 || !s.args()[0].isString()) return false;
    const auto &name = s.args()[0].toString();
    if (name == "UITransform") return createBoundComponent<cc::UITransform>(s);
    #if defined(CC_NATIVE_DIRECTOR)
    if (name == "Widget") return createBoundComponent<cc::Widget>(s);
    if (name == "Button") return createBoundComponent<cc::Button>(s);
    if (name == "Toggle") return createBoundComponent<cc::Toggle>(s);
    if (name == "ToggleContainer") return createBoundComponent<cc::ToggleContainer>(s);
    #endif
    if (name == "UIRenderer") return createBoundComponent<cc::UIRenderer>(s);
    if (name == "Label") return createBoundComponent<cc::Label>(s);
    if (name == "Mask") return createBoundComponent<cc::Mask>(s);
    if (name == "RichText") return createBoundComponent<cc::RichText>(s);
    if (name == "Camera") return createBoundComponent<cc::CameraComponent>(s);
    if (name == "Canvas") return createBoundComponent<cc::Canvas>(s);
    if (name == "RenderRoot2D") return createBoundComponent<cc::RenderRoot2D>(s);
    if (name == "Graphics") return createBoundComponent<cc::Graphics>(s);
    if (name == "UIOpacity") return createBoundComponent<cc::UIOpacity>(s);
    return false;
}

bool cc::bindings::dispatchSpriteFactory(se::State &s) {
    return invokeComponentLifecycleEntry(s, spriteFactoryEntry, 0, createSpriteComponent);
}

bool cc::bindings::destroyNode(se::State &s) {
    auto *node = SE_THIS_OBJECT<cc::Node>(s);
    if (!node || !cc::deferred::runtime() || s.args().size() != 1 || !s.args()[0].isBoolean()) return false;
    const bool immediate = s.args()[0].toBoolean();
    if (!node->isValid() || cc::deferred::isCommitting(node) || (!immediate && !cc::isObjectValid(node, true))) {
        s.rval().setBoolean(false);
        return true;
    }
    if (pendingNodes.find(node) == pendingNodes.end()) pendingNodes.emplace(node, se::Value(s.thisObject(), true));
    if (immediate)
        return node->destroyImmediate();
    else
        s.rval().setBoolean(node->destroy());
    return true;
}

bool cc::bindings::requestNodeDestruction(se::State &s) {
    if (!cc::deferred::runtime()) return false;
    const auto &args = s.args();
    if (args.empty()) {
        return cc::deferred::flush();
    }
    if (args.size() != 2 || !args[0].isObject() || !args[1].isBoolean()) return false;
    if (auto *component = boundComponent(args[0])) {
        if (args[1].toBoolean())
            return component->destroyImmediate();
        else
            s.rval().setBoolean(component->destroy());
    } else {
        if (args[1].toBoolean()) return false;
        se::Value receiver(args[0].toObject(), true);
        cc::deferred::enqueueScript([receiver]() { return notifyDestruction(receiver, "immediate"); });
    }
    return true;
}

bool cc::bindings::mountComponent(Node *node, const se::Value &receiver, int32_t /*hooks*/, bool &attached) {
    auto *component = boundComponent(receiver);
    attached = node->attachComponent(component);
    return true;
}

    #if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
cc::Component *get_native_bound_component(se::Object *receiver) {
    return receiver ? boundComponent(se::Value(receiver)) : nullptr;
}

bool emit_native_director_event(v8::Local<v8::Value> method, v8::Local<v8::Value> type,
                                v8::Local<v8::Array> arguments, bool &handled) {
    handled = directorRawEmit.isObject() && method->StrictEquals(directorRawEmit.toObject()->_getJSObject()) && type->IsString();
    if (!handled) return true;
    se::Value event;
    se::internal::jsToSeValue(v8::Isolate::GetCurrent(), type, &event);
    cc::RuntimeEventTarget::Event payload;
    payload.rawScriptArguments = &arguments;
    v8::TryCatch catcher(v8::Isolate::GetCurrent());
    cc::Director::getInstance()->getEvents().emit(event.toString(), payload);
    if (catcher.HasCaught()) {
        catcher.ReThrow();
        return false;
    }
    return true;
}
    #endif
#endif

#if defined(CC_NATIVE_DIRECTOR)
bool register_native_component_state_methods() {
    if (!cc::bindings::rememberComponentPreDestroy(__jsb_cc_Component_proto) ||
        !cc::bindings::rememberComponentGetters(__jsb_cc_Component_proto)) return false;
    se::Value method;
    return __jsb_cc_Component_proto->getProperty("setEnabled", &method) && method.isObject() &&
           cc::bindings::markComponentPrefabSetter(method, cc::Prefab::CacheNativeField::COMPONENT_ENABLED);
}
#endif
bool register_all_scene_manual(se::Object *obj) // NOLINT(readability-identifier-naming)
{
#if !defined(CC_NATIVE_DIRECTOR)
    // This build retains the script input service. Standalone C++ hosts use
    // native RichText input by default, without a VM or this legacy adapter.
    cc::RichText::setTouchListenerChange([](cc::RichText *, bool) {});
#endif
    cc::RichText::setSegmentDisposeCallback([](cc::Node *node) {
        if (!se::NativePtrToObjectMap::isValid()) return;
#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
        if (cc::deferred::runtime()) return;
#endif
        if (auto *wrapper = findLiveNodeWrapper(node); wrapper && cc::isObjectValid(node, true)) {
            se::AutoHandleScope scope;
            // A destroy accessor can run script while the weak Node wrapper is being looked up.
            se::Value receiver(wrapper);
            se::Value destroy;
            if (receiver.toObject()->getProperty("destroy", &destroy) && destroy.isObject() && destroy.toObject()->isFunction()) {
                // Let the script queue run Node's event and component cleanup after this segment is released.
                destroy.toObject()->call(se::EmptyValueArray, receiver.toObject());
            }
        }
    });
    // Get the ns
    se::Value nsVal;
    if (!obj->getProperty("ns", &nsVal)) {
        se::HandleObject jsobj(se::Object::createPlainObject());
        nsVal.setObject(jsobj);
        obj->setProperty("ns", nsVal);
    }

#if !defined(CC_NATIVE_DIRECTOR)
    __jsb_cc_Root_proto->defineFunction("_registerListeners", _SE(js_root_registerListeners));
#endif

    __jsb_cc_scene_Camera_proto->defineFunction("screenPointToRay", _SE(js_scene_Camera_screenPointToRay));
    __jsb_cc_scene_Camera_proto->defineFunction("screenToWorld", _SE(js_scene_Camera_screenToWorld));
    __jsb_cc_scene_Camera_proto->defineFunction("worldToScreen", _SE(js_scene_Camera_worldToScreen));
    __jsb_cc_scene_Camera_proto->defineFunction("worldMatrixToScreen", _SE(js_scene_Camera_worldMatrixToScreen));

    __jsb_cc_scene_Camera_proto->defineFunction("getMatView", _SE(js_scene_Camera_getMatView));
    __jsb_cc_scene_Camera_proto->defineFunction("getMatProj", _SE(js_scene_Camera_getMatProj));
    __jsb_cc_scene_Camera_proto->defineFunction("getMatProjInv", _SE(js_scene_Camera_getMatProjInv));
    __jsb_cc_scene_Camera_proto->defineFunction("getMatViewProj", _SE(js_scene_Camera_getMatViewProj));
    __jsb_cc_scene_Camera_proto->defineFunction("getMatViewProjInv", _SE(js_scene_Camera_getMatViewProjInv));

    // Node TS wrapper will invoke this function to let native object listen some events.
    __jsb_cc_Node_proto->defineFunction("_initAndReturnSharedBuffer", _SE(js_cc_Node_initAndReturnSharedBuffer));
#if defined(CC_NATIVE_DIRECTOR)
    __jsb_cc_Node_proto->defineFunction("_getLocalTransformBuffer", _SE(getNodeLocalTransformBuffer));
#endif

    __jsb_cc_Node_proto->defineFunction("_registerOnTransformChanged", _SE(js_scene_Node_registerOnTransformChanged));
    __jsb_cc_Node_proto->defineFunction("_registerOnParentChanged", _SE(js_scene_Node_registerOnParentChanged));
    __jsb_cc_Node_proto->defineFunction("_registerOnMobilityChanged", _SE(js_scene_Node_registerOnMobilityChanged));
    __jsb_cc_Node_proto->defineFunction("_registerOnLayerChanged", _SE(js_scene_Node_registerOnLayerChanged));
    __jsb_cc_Node_proto->defineFunction("_registerOnSiblingOrderChanged", _SE(js_scene_Node_registerOnSiblingOrderChanged));
    __jsb_cc_Node_proto->defineFunction("_registerOnLightProbeBakingChanged", _SE(js_scene_Node_registerOnLightProbeBakingChanged));

    se::Value jsbVal;
    obj->getProperty("jsb", &jsbVal);
    se::Value nodeVal;
    jsbVal.toObject()->getProperty("Node", &nodeVal);
#if defined(CC_NATIVE_COMPONENT_API)
    if (!cc::bindings::initializeComponentViews()) return false;
    se::Value nodeDestruction;
    if (!__jsb_cc_Node_proto->getProperty("_destroyNode", &nodeDestruction) || !nodeDestruction.isObject() ||
        !nodeDestruction.toObject()->defineOwnProperty("name", se::Value(""), false, false, true)) return false;
    // Static functions generated on the class template acquire the property name.
    // Keep the descriptor of the existing anonymous function used by older SDKs.
    for (const char *name : {"_componentBindingInfo", "_componentFlags", "_requestDestruction",
                             "_installComponentActivation", "_componentActivation", "_installComponentFrames",
                             "_componentFramePhase", "_trackComponentTimers", "_installDestruction",
                             "_createUIComponent", "_createSpriteComponent"}) {
        se::Value method;
        if (!nodeVal.toObject()->getProperty(name, &method) || !method.isObject() ||
            !method.toObject()->defineOwnProperty("name", se::Value(""), false, false, true)) return false;
    }
    if (!wrapComponentLifecycleEntry(nodeVal.toObject(), "_installComponentActivation", activationInstaller) ||
        !wrapComponentLifecycleEntry(nodeVal.toObject(), "_installComponentFrames", frameInstaller) ||
        !wrapComponentLifecycleEntry(nodeVal.toObject(), "_componentFramePhase", framePhaseEntry) ||
        !wrapComponentLifecycleEntry(nodeVal.toObject(), "_createSpriteComponent", spriteFactoryEntry)) return false;
    #if defined(CC_NATIVE_DIRECTOR)
    if (!cc::bindings::initializeComponentFlagAccessors(nodeVal.toObject()) ||
        !cc::bindings::initializeComponentMount(__jsb_cc_Node_proto, nodeVal.toObject())) return false;
    #endif
#endif
#if SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8 && !defined(CC_NATIVE_DIRECTOR)
    if (!cc::bindings::initializeLegacyComponentQueries(nodeVal.toObject())) return false;
    #if defined(CC_NATIVE_COMPONENT_API)
    if (!cc::bindings::installGeneratedChildQueries(nodeVal.toObject())) return false;
    #endif
    se::Value queryInstaller;
    if (!nodeVal.toObject()->getProperty("_installNativeShell", &queryInstaller) || !queryInstaller.isObject() ||
        !queryInstaller.toObject()->defineOwnProperty("name", se::Value(""), false, false, true)) return false;
#endif

#if defined(CC_NATIVE_COMPONENT_API) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #if defined(CC_NATIVE_DIRECTOR)
    if (!cc::bindings::initializeLegacyComponentQueries(nodeVal.toObject()) ||
        !cc::bindings::installGeneratedChildQueries(nodeVal.toObject())) return false;
    const NativeNodeEventListener nodeListeners[]{registerOnTransformChanged, registerOnParentChanged, registerOnMobilityChanged,
                                                  registerOnLayerChanged, registerOnSiblingOrderChanged, registerOnLightProbeBakingChanged};
    if (!register_node_events(nodeVal.toObject(), nodeListeners)) return false;
    if (!register_native_node_runtime_method(__jsb_cc_Node_proto, "_initAndReturnSharedBuffer", js_cc_Node_initAndReturnSharedBuffer, true) || !register_native_node_runtime_method(__jsb_cc_Node_proto, "_getLocalTransformBuffer", getNodeLocalTransformBuffer, true)) return false;
    if (!cc::bindings::rememberNodeSetActive(__jsb_cc_Node_proto)) return false;
    if (!cc::bindings::registerNativeNodeShell(nodeVal.toObject(), [](cc::Node *node) { js_scene_Node_registerListeners(node); })) return false;
    se::Value directorVal;
    jsbVal.toObject()->getProperty("Director", &directorVal);
    directorVal.toObject()->defineFunction("_installFrameStages", _SE(installDirectorStages));
    directorVal.toObject()->defineFunction("_installNativeWidgets", _SE(installNativeWidgets));
    nodeVal.toObject()->setProperty("_nativeActivationSignals", se::Value(true));
    directorVal.toObject()->defineFunction("_widgetManager", _SE(nativeWidgetManager));
    directorVal.toObject()->defineFunction("_installUISiblingOrder", _SE(installUISiblingOrder));
    directorVal.toObject()->defineFunction("_queueUISiblingOrder", _SE(queueUISiblingOrder));
    directorVal.toObject()->defineFunction("_clearUISiblingOrder", _SE(clearUISiblingOrder));
    directorVal.toObject()->defineFunction("_applyUISiblingOrder", _SE(applyUISiblingOrder));
    directorVal.toObject()->defineFunction("_installSceneAdapter", _SE(installDirectorSceneAdapter));
    if (!register_director_systems(directorVal.toObject())) return false;
    if (!register_frame_maintenance(directorVal.toObject())) return false;
    if (!register_input_frame(directorVal.toObject())) return false;
    if (!register_pointer_dispatcher(directorVal.toObject())) return false;
    if (!register_native_builtin_2d_binding(jsbVal.toObject())) return false;
    if (!register_native_geometry_binding(jsbVal.toObject())) return false;
    if (!register_native_canvas_dimensions_binding(jsbVal.toObject())) return false;
    if (!register_native_model_constructor_binding(jsbVal.toObject())) return false;
    if (!register_native_scheduler(jsbVal.toObject())) return false;
    __jsb_cc_Director_proto->defineFunction("_runSceneImmediate", _SE(runDirectorSceneImmediate));
    __jsb_cc_Director_proto->defineFunction("setScene", _SE(setDirectorScene));
    __jsb_cc_Director_proto->defineFunction("_on", _SE(onDirectorEvent));
    __jsb_cc_Director_proto->defineFunction("_off", _SE(offDirectorEvent));
    __jsb_cc_Director_proto->defineFunction("_has", _SE(hasDirectorEvent));
    __jsb_cc_Director_proto->defineFunction("_removeTarget", _SE(removeDirectorTarget));
    __jsb_cc_Director_proto->defineFunction("_clear", _SE(clearDirectorEvents));
    __jsb_cc_Director_proto->defineFunction("_emit", _SE(emitDirectorEvent));
        #if SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    __jsb_cc_Director_proto->getProperty("_emit", &directorRawEmit);
        #endif
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
        cc::Director::getInstance()->shutdown();
        uiSiblingOrderCallback.setUndefined();
        uiQueuedParents.clear();
        directorSceneReceiver.setUndefined();
        directorSceneAdapter.setUndefined();
        directorRawEmit.setUndefined();
        persistentSceneReceivers.clear();
        directorStageCallback.setUndefined();
    });
    #endif
    #if !defined(CC_NATIVE_DIRECTOR)
    // The components-only player keeps Node's public event listeners on its
    // wrapper. Native-origin additions still publish before activation.
    cc::Node::setComponentAddedCallback([](cc::Node *node, cc::Component *component) {
        auto *wrapper = findLiveNodeWrapper(node);
        if (!wrapper) return true;
        se::AutoHandleScope scope;
        const se::Value owner(wrapper, true);
        se::Value emit;
        se::Value receiver;
        return wrapper->getProperty("emit", &emit) && emit.isObject() && emit.toObject()->isFunction() &&
               native_ptr_to_seval(component, &receiver) &&
               emit.toObject()->call({se::Value("component-added"), receiver}, owner.toObject());
    });
    #endif
    se::ScriptEngine::getInstance()->addBeforeCleanupHook([]() {
        cc::deferred::install(nullptr);
        destructionCallback.setUndefined();
        pendingNodes.clear();
        cc::Node::setComponentAddedCallback(nullptr);
        cc::UITransform::setChangeListener(nullptr);
        cc::Canvas::setViewBridge(nullptr);
        cc::CameraComponent::setEventListener(nullptr);
        cc::RichText::setTouchListenerChange(nullptr);
        cc::RichText::setTouchCallbacks({});
        cc::NodeActivator::setRuntime(nullptr);
        activator.reset();
        activator.setFrameScheduler(nullptr);
        frameScheduler.reset();
        activationCallback.setUndefined();
        activationInstaller.setUndefined();
        frameInstaller.setUndefined();
        framePhaseEntry.setUndefined();
        spriteFactoryEntry.setUndefined();
        activationEventCodes = false;
        tracksComponentTimers = false;
    });
    #if defined(CC_NATIVE_DIRECTOR)
    if (!cc::bindings::rememberComponentActivation(nodeVal.toObject(), cc::bindings::componentActivation)) return false;
    #endif
#endif
    nodeVal.toObject()->defineFunction("_setTempFloatArray", _SE(js_scene_Node_setTempFloatArray));

    __jsb_cc_Node_proto->defineFunction("_setPosition", _SE(js_scene_Node_setPosition));
    __jsb_cc_Node_proto->defineFunction("_setScale", _SE(js_scene_Node_setScale));
    __jsb_cc_Node_proto->defineFunction("_setRotation", _SE(js_scene_Node_setRotation));
    __jsb_cc_Node_proto->defineFunction("_setRotationFromEuler", _SE(js_scene_Node_setRotationFromEuler));
    __jsb_cc_Node_proto->defineFunction("_rotateForJS", _SE(js_scene_Node_rotateForJS));

    __jsb_cc_Node_proto->defineFunction("_getEulerAngles", _SE(js_scene_Node_getEulerAngles));
    __jsb_cc_Node_proto->defineFunction("_getForward", _SE(js_scene_Node_getForward));
    __jsb_cc_Node_proto->defineFunction("_getUp", _SE(js_scene_Node_getUp));
    __jsb_cc_Node_proto->defineFunction("_getRight", _SE(js_scene_Node_getRight));

    __jsb_cc_Node_proto->defineFunction("_getWorldPosition", _SE(js_scene_Node_getWorldPosition));
    __jsb_cc_Node_proto->defineFunction("_getWorldRotation", _SE(js_scene_Node_getWorldRotation));
    __jsb_cc_Node_proto->defineFunction("_getWorldScale", _SE(js_scene_Node_getWorldScale));

    __jsb_cc_Node_proto->defineFunction("_getWorldMatrix", _SE(js_scene_Node_getWorldMatrix));
    __jsb_cc_Node_proto->defineFunction("_getWorldRS", _SE(js_scene_Node_getWorldRS));
    __jsb_cc_Node_proto->defineFunction("_getWorldRT", _SE(js_scene_Node_getWorldRT));

    __jsb_cc_Node_proto->defineFunction("_setRTS", _SE(js_scene_Node_setRTS));
    __jsb_cc_Node_proto->defineFunction("_inverseTransformPoint", _SE(js_scene_Node_inverseTransformPoint));
    __jsb_cc_Node_proto->defineFunction("_set2DTransform", _SE(js_scene_Node_set2DTransform));

    __jsb_cc_scene_Pass_proto->defineProperty("blocks", _SE(js_scene_Pass_blocks_getter), nullptr);

    __jsb_cc_scene_RenderScene_proto->defineProperty("root", _SE(js_scene_RenderScene_root_getter), nullptr);

    __jsb_cc_scene_Model_proto->defineFunction("_setInstancedAttribute", _SE(js_Model_setInstancedAttribute));

    __jsb_cc_scene_Model_proto->defineFunction("_registerListeners", _SE(js_Model_registerListeners));
    __jsb_cc_MaterialInstance_proto->defineFunction("_registerListeners", _SE(js_assets_MaterialInstance_registerListeners));

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    if (!remember_native_root_factories() ||
        !remember_native_pipeline_math(obj)) return false;
#endif

    return true;
}
