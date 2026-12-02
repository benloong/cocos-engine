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

#include <cstdint>
#include <typeindex>
#include <unordered_map>
#include "base/RefCounted.h"
//#include "3d/skeletal-animation/DataPoolManager.h"
#include "bindings/event/EventDispatcher.h"
#include "core/RootObjectPool.h"
#include "core/event/Event.h"
#include "core/memop/Pool.h"
#include "renderer/pipeline/DebugView.h"
#include "renderer/pipeline/RenderPipeline.h"
#include "scene/DrawBatch2D.h"
#include "scene/Light.h"
#include "scene/Model.h"
#include "scene/PointLight.h"
#include "scene/RangedDirectionalLight.h"
#include "scene/RenderScene.h"
#include "scene/RenderWindow.h"
#include "scene/SphereLight.h"

namespace cc {
class IXRInterface;
namespace scene {
class Camera;
class DrawBatch2D;
} // namespace scene
namespace gfx {
class SwapChain;
class Device;
} // namespace gfx
namespace render {
class NativePipeline;
class PipelineRuntime;
class Pipeline;
} // namespace render
class Batcher2d;

struct ISystemWindowInfo;
class ISystemWindow;

class Root final : public RefCounted {
    IMPL_EVENT_TARGET(Root)
    DECLARE_TARGET_EVENT_BEGIN(Root)
    TARGET_EVENT_ARG0(BeforeCommit)
    TARGET_EVENT_ARG0(BeforeRender)
    TARGET_EVENT_ARG0(AfterRender)
    TARGET_EVENT_ARG0(AfterPresent)
    TARGET_EVENT_ARG0(PipelineChanged)
    DECLARE_TARGET_EVENT_END()
public:
    static Root *getInstance(); // cjh todo: put Root Managerment to Director class.
    explicit Root(gfx::Device *device);
    ~Root() override;

    // @minggo IRootInfo seems is not use, and how to return Promise?
    void initialize(gfx::Swapchain *swapchain);
    void destroy();

    /**
     * @zh
     * 重置大小
     * @param width 窗口宽度
     * @param height 窗口高度
     * @param windowId 窗口 ID
     */
    void resize(uint32_t width, uint32_t height, uint32_t windowId);

    bool setRenderPipeline(pipeline::RenderPipeline *rppl = nullptr);
    void onGlobalPipelineStateChanged();

    /**
     * @zh
     * 激活指定窗口为当前窗口
     * @param window GFX 窗口
     */
    void activeWindow(scene::RenderWindow *);

    /**
     * @zh
     * 重置累计时间
     */
    void resetCumulativeTime();

    /**
     * @zh
     * 每帧执行函数
     * @param deltaTime 间隔时间
     */
    bool frameMove(float deltaTime, int32_t totalFrames); // NOTE: c++ doesn't have a Director, so totalFrames need to be set from JS

    /**
     * @zh
     * 创建窗口
     * @param info GFX 窗口描述信息
     */
    scene::RenderWindow *createWindow(scene::IRenderWindowInfo &);

    /**
     * @zh
     * 销毁指定的窗口
     * @param window GFX 窗口
     */
    void destroyWindow(scene::RenderWindow *);

    /**
     * @zh
     * 销毁全部窗口
     */
    void destroyWindows();

    /**
     * @zh
     * 创建一个系统窗口
     * @param info 系统窗口描述信息
     * @return 新创建的系统窗口 ID
     */
    static uint32_t createSystemWindow(const cc::ISystemWindowInfo &info);

    /**
     * @zh
     * 创建渲染场景
     * @param info 渲染场景描述信息
     */
    scene::RenderScene *createScene(const scene::IRenderSceneInfo &);

    /**
     * @zh
     * 销毁指定的渲染场景
     * @param scene 渲染场景
     */
    void destroyScene(scene::RenderScene *);

    /**
     * @zh
     * 销毁全部场景
     */
    void destroyScenes();

#ifndef SWIGCOCOS
    template <typename T, typename = std::enable_if_t<std::is_base_of<scene::Model, T>::value>>
    T *createModel(bool initialize = true) {
        return createPooledObject<T>(_modelPools, initialize, [this] {
            return ccnew RootObjectPool<scene::Model>([] { return ccnew T(); }, [](scene::Model *model) { model->destroy(); }, 10,
                                                      [this](scene::Model *model) { if (_poolViews.model) _poolViews.model(this, model); },
                                                      [this](scene::Model *model) { if (_poolViews.shrinkModel) return _poolViews.shrinkModel(model); model->destroy(); return true; });
        });
    }
#endif

    void destroyModel(scene::Model *model);

#ifndef SWIGCOCOS
    template <typename T, typename = std::enable_if_t<std::is_base_of<scene::Light, T>::value>>
    T *createLight(bool initialize = true) {
        return createPooledObject<T>(_lightPools, initialize, [this] {
            return ccnew RootObjectPool<scene::Light>([] { return ccnew T(); }, [](scene::Light *light) { light->destroy(); }, 4,
                                                      [this](scene::Light *light) { if (_poolViews.light) _poolViews.light(this, light); },
                                                      [this](scene::Light *light) { if (_poolViews.shrinkLight) return _poolViews.shrinkLight(light); light->destroy(); return true; });
        });
    }
#endif

    void destroyLight(scene::Light *light);

#ifndef SWIGCOCOS
    void recycleLight(scene::Light *light);
    void tryShrinkPools();
    bool setPoolViews(void (*model)(Root *, scene::Model *), void (*light)(Root *, scene::Light *), bool (*shrinkModel)(scene::Model *), bool (*shrinkLight)(scene::Light *), bool (*added)(RootObjectPoolBase *), void (*removed)(RootObjectPoolBase *));
    bool hasPooledModel(const scene::Model *model) const;
    bool hasPooledLight(const scene::Light *light) const;
    bool hasModelPool(const scene::Model *model) const;
    bool hasLightPool(const scene::Light *light) const;
    bool arePoolViewsReady() const { return !_poolViewsPending; }
    bool returnModelToPool(scene::Model *model);
    bool returnLightToPool(scene::Light *light);
    scene::Model *createScriptModel(uint64_t key, std::function<scene::Model *()> factory);
    scene::Light *createScriptLight(uint64_t key, std::function<scene::Light *()> factory);
    bool returnScriptModel(uint64_t key, scene::Model *model);
    bool returnScriptLight(uint64_t key, scene::Light *light);
    bool hasScriptModelPool(uint64_t key) const;
    bool hasScriptLightPool(uint64_t key) const;
    bool aliasScriptModelPool(uint64_t key, std::function<scene::Model *()> factory);
    bool aliasScriptLightPool(uint64_t key, const std::type_index &type, std::function<scene::Light *()> factory);
#endif

    scene::Camera *createCamera() const;
    /**
     * @zh
     * GFX 设备
     */
    inline gfx::Device *getDevice() const { return _device; }
    inline void setDevice(gfx::Device *device) { _device = device; }

    /**
     * @zh
     * 主窗口
     */
    inline scene::RenderWindow *getMainWindow() const { return _mainRenderWindow.get(); }

    /**
     * @zh
     * 当前窗口
     */
    inline void setCurWindow(scene::RenderWindow *window) { _curRenderWindow = window; }

    inline scene::RenderWindow *getCurWindow() const { return _curRenderWindow.get(); }

    /**
     * @zh
     * 临时窗口（用于数据传输）
     */
    void setTempWindow(scene::RenderWindow *window) { _tempWindow = window; }

    inline scene::RenderWindow *getTempWindow() const { return _tempWindow.get(); }

    /**
     * @zh
     * 窗口列表
     */
    inline const ccstd::vector<IntrusivePtr<scene::RenderWindow>> &getWindows() const { return _renderWindows; }

    /**
     * @zh
     * 是否启用自定义渲染管线
     */
    inline bool usesCustomPipeline() const { return _usesCustomPipeline; }

    /**
     * @zh
     * 渲染管线
     */
    inline render::PipelineRuntime *getPipeline() const { return _pipelineRuntime.get(); }

    /**
     * @zh
     * 自定义渲染管线
     */
    render::Pipeline *getCustomPipeline() const;
#ifndef SWIGCOCOS
    render::NativePipeline *getNativePipeline() const { return _nativePipeline; }
#endif

    /**
     * @zh
     * UI实例
     * 引擎内部使用，用户无需调用此接口
     */
    inline Batcher2d *getBatcher2D() const { return _batcher; }

    /**
     * @zh
     * 场景列表
     */
    inline const ccstd::vector<IntrusivePtr<scene::RenderScene>> &getScenes() const { return _scenes; }

    /**
     * @zh
     * 渲染调试数据
     */
    inline pipeline::DebugView *getDebugView() const { return _debugView.get(); }

    /**
     * @zh
     * 累计时间（秒）
     */
    inline float getCumulativeTime() const { return _cumulativeTime; }

    /**
     * @zh
     * 帧时间（秒）
     */
    inline float getFrameTime() const { return _frameTime; }

    /**
     * @zh
     * 一秒内的累计帧数
     */
    inline uint32_t getFrameCount() const { return _frameCount; }

    /**
     * @zh
     * 每秒帧率
     */
    inline uint32_t getFps() const { return _fps; }

    /**
     * @zh
     * 每秒固定帧率
     */
    void setFixedFPS(uint32_t fps) { _fixedFPS = fps; }

    inline uint32_t getFixedFPS() const { return _fixedFPS; }

    //    inline DataPoolManager *getDataPoolManager() { return _dataPoolMgr.get(); }

    inline bool isUsingDeferredPipeline() const { return _useDeferredPipeline; }

    scene::RenderWindow *createRenderWindowFromSystemWindow(uint32_t windowId);
    scene::RenderWindow *createRenderWindowFromSystemWindow(cc::ISystemWindow *window);

    const ccstd::vector<scene::Camera *> &getCameraList() const {
        return _cameraList;
    }

    void frameSync();

private:
    void frameMoveBegin();
    void frameMoveProcess(bool isNeedUpdateScene, int32_t totalFrames);
    void frameMoveEnd();
    void doXRFrameMove(int32_t totalFrames);
    void addWindowEventListener();
    void removeWindowEventListener();
    void destroyPools();
    bool registerPool(RootObjectPoolBase *pool);
    bool containsPool(const RootObjectPoolBase *pool) const;
    void forgetPool(RootObjectPoolBase *pool);

#ifndef SWIGCOCOS
    template <typename T, typename Map, typename Factory>
    T *createPooledObject(Map &index, bool initialize, Factory makePool) {
        using Pool = std::remove_pointer_t<typename Map::mapped_type>;
        const std::type_index key(typeid(T));
        IntrusivePtr<Pool> pool;
        const auto found = index.find(key);
        if (found == index.end()) {
            IntrusivePtr<Pool> created(makePool());
            const auto inserted = index.emplace(key, created.get());
            pool = inserted.first->second;
            if (inserted.second && !registerPool(pool)) return nullptr;
        } else {
            pool = found->second;
        }
        const auto stillRegistered = [&] {
            const auto current = index.find(key);
            return current != index.end() && current->second == pool.get();
        };
        auto *object = static_cast<T *>(pool->alloc());
        if (!object || !stillRegistered()) return nullptr;
        if (initialize) {
            IntrusivePtr<T> owner(object);
            object->initialize();
            if (object->getRefCount() == 1 || !stillRegistered()) return nullptr;
        }
        return object;
    }
#endif

    struct PoolViews {
        void (*model)(Root *, scene::Model *);
        void (*light)(Root *, scene::Light *);
        bool (*shrinkModel)(scene::Model *);
        bool (*shrinkLight)(scene::Light *);
        bool (*added)(RootObjectPoolBase *);
        void (*removed)(RootObjectPoolBase *);
    };

    std::unordered_map<std::type_index, RootObjectPool<scene::Model> *> _modelPools;
    std::unordered_map<std::type_index, RootObjectPool<scene::Light> *> _lightPools;
    std::unordered_map<uint64_t, RootObjectPool<scene::Model> *> _scriptModelPools;
    std::unordered_map<uint64_t, RootObjectPool<scene::Light> *> _scriptLightPools;
    PoolViews _poolViews{};
    std::vector<IntrusivePtr<RootObjectPoolBase>> _pools;
    bool _poolViewsPending{false};

    gfx::Device *_device{nullptr};
    gfx::Swapchain *_swapchain{nullptr};
    Batcher2d *_batcher{nullptr};
    IntrusivePtr<scene::RenderWindow> _mainRenderWindow;
    IntrusivePtr<scene::RenderWindow> _curRenderWindow;
    IntrusivePtr<scene::RenderWindow> _tempWindow;
    ccstd::vector<IntrusivePtr<scene::RenderWindow>> _renderWindows;
    pipeline::RenderPipeline *_pipeline{nullptr}; // Active legacy pipeline, owned by the runtime bridge.
    std::unique_ptr<render::PipelineRuntime> _pipelineRuntime;
    render::NativePipeline *_nativePipeline{nullptr}; // Borrowed from _pipelineRuntime for a custom pipeline.
    //    IntrusivePtr<DataPoolManager>                  _dataPoolMgr;
    ccstd::vector<IntrusivePtr<scene::RenderScene>> _scenes;
    std::unique_ptr<pipeline::DebugView> _debugView;
    float _cumulativeTime{0.F};
    float _frameTime{0.F};
    float _fpsTime{0.F};
    uint32_t _frameCount{0};
    uint32_t _fps{0};
    uint32_t _fixedFPS{0};
    bool _useDeferredPipeline{false};
    bool _usesCustomPipeline{true};
    IXRInterface *_xr{nullptr};
    events::WindowDestroy::Listener _windowDestroyListener;
    events::WindowRecreated::Listener _windowRecreatedListener;

    // Cache ccstd::vector to avoid allocate every frame in frameMove
    ccstd::vector<scene::Camera *> _cameraList;
    ccstd::vector<gfx::Swapchain *> _swapchains;
    //
};
} // namespace cc
