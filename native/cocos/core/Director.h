/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once

#include <cstdint>
#include <set>
#include <string>
#include <vector>
#include "2d/framework/WidgetManager.h"
#include "core/SystemScheduler.h"
#include "core/event/RuntimeEventTarget.h"
#include "core/input/PointerEventDispatcher.h"
#include "core/input/PointerInput.h"
#include "engine/EngineEvents.h"

namespace cc {
namespace core {
class Scheduler;
}
class ComponentScheduler;
class Canvas;
class Root;
class Scene;
class Node;
class MouseEvent;
class TouchEvent;
enum class ViewScaleMode;
struct ViewResize;

class Director final {
public:
    enum class Stage : uint8_t {
        BEGIN_FRAME,
        INPUT,
        BEFORE_UPDATE,
        SYSTEMS_UPDATE,
        AFTER_UPDATE,
        SYSTEMS_POST_UPDATE,
        BEFORE_DRAW,
        PREPARE_RENDER,
        AFTER_DRAW,
        FRAME_CLEANUP,
        END_FRAME
    };
    using StageCallback = bool (*)(Stage, double);
    using PurgeCallback = bool (*)(bool releaseAssets);
    struct SceneCallbacks {
        // Loading/asset metadata belongs to JSB. Native owns the transition order.
        virtual ~SceneCallbacks() = default;
        virtual bool persistentSceneChanged(Node *node, Scene *scene) = 0;
        virtual bool releaseAssets(Scene *previous, Scene *next) = 0;
        virtual bool beforeLoad() = 0;
        virtual bool launched(Scene *scene) = 0;
    };
    struct SceneOwnership {
        void (*current)(Scene *);
        void (*persistent)(Node *, bool);
    };

    static Director *getInstance();
    Director(const Director &) = delete;
    Director &operator=(const Director &) = delete;
    Scene *getScene() const { return _scene; }
    void setScene(Scene *scene);
    Root *getRoot() const { return _root; }
    void setViewResizePolicy(ViewScaleMode mode, double width, double height);
    bool resizeWindow(uint32_t width, uint32_t height, uint32_t windowId, double ratio, ViewResize &layout);
    void setRoot(Root *root);
    void setRootOwnership(void (*ownership)(Root *)) { _rootOwnership = ownership; }
    void setSceneOwnership(SceneOwnership ownership) { _sceneOwnership = ownership; }
    bool commitScene(Scene *scene, SceneCallbacks &callbacks);
    int addPersistRootNode(Node *node);
    bool removePersistRootNode(Node *node);
    std::vector<Node *> getPersistRootNodes() const;
    const std::string &getOriginalSceneId(Node *node) const;
    uint64_t getTotalFrames() const { return _totalFrames; }
    void setTotalFrames(uint64_t frames) { _totalFrames = frames; }
    bool isPaused() const { return _paused; }
    void pause() { _paused = true; }
    void resume() { _paused = false; }
    bool isStopped() const { return _stopped; }
    void startAnimation() { _stopped = false; }
    void stopAnimation() { _stopped = true; }
    void setPurgeCallback(PurgeCallback callback) { _purgeCallback = callback; }
    bool purgeDirector();
    bool reset();
    void end();
    bool tick(double dt);
    RuntimeEventTarget &getEvents() { return _events; }
    RuntimeEventTarget &getInputEvents() { return _inputEvents; }
    SystemScheduler &getSystems() { return _systems; }
    WidgetManager &getWidgets() { return _widgets; }
    PointerEventDispatcher &getPointerEvents() { return _pointerEvents; }
    input::PointerInput &getPointerInput() { return _pointerInput; }
    bool enqueuePlatformMouse(const MouseEvent &event);
    bool enqueuePlatformTouch(const TouchEvent &event);
    bool enqueuePlatformWindowPointer(bool entered);
    void enqueuePlatformKeyboard(const KeyboardEvent &event);
    core::Scheduler *getScheduler() const { return _scheduler; }
    void setScheduler(core::Scheduler *scheduler);
    void enableNativeSystems() { _nativeSystems = true; }
    void enableNativeUIQueue() { _nativeUIQueue = true; }
    void setFrameMaintenance(bool (*callback)(double)) { _frameMaintenance = callback; }
    bool isEngineDriven() const { return _engineDriven; }
    void setEngineDriven(bool driven);
    bool adoptFrameDriver(uint64_t handle);
    bool tickFromEngine(double now);
    double getFrameStartTime() const { return _frameStartTime; }
    void setFrameStartTime(double time) { _frameStartTime = time; }
    double getDeltaTime() const { return _deltaTime; }
    void setDeltaTime(double dt) { _deltaTime = dt; }
    double getFrameInterval() const { return _frameInterval; }
    void setFrameInterval(double dt) { _frameInterval = dt; }
    double getDeltaThreshold() const { return _deltaThreshold; }
    void setDeltaThreshold(double threshold) { _deltaThreshold = threshold; }
    bool isFixedDeltaTime() const { return _fixedDeltaTime; }
    void setFixedDeltaTime(bool fixed) { _fixedDeltaTime = fixed; }

    // Borrow the runtime scheduler. The binding releases its callbacks before VM cleanup.
    void initialize(ComponentScheduler *components, StageCallback callback);
    void shutdown();

private:
    friend class Canvas;
    friend class Input;
    Director() = default;
    ~Director();
    bool stage(Stage event, double dt);
    bool pumpPlatformKeyboard();
    ViewResize getWindowLayout(double width, double height, double ratio) const;
    void applyViewLayout(const ViewResize &layout);
    void applyCanvasView(Canvas &canvas) const;
    Scene *_scene{nullptr};
    Root *_root{nullptr};
    void (*_rootOwnership)(Root *){nullptr};
    // Keep the public scene identifier lossless across the script boundary.
    RuntimeEventTarget _events;
    RuntimeEventTarget _inputEvents;
    SystemScheduler _systems;
    WidgetManager _widgets;
    double _designWidth{0};
    double _designHeight{0};
    ViewScaleMode _viewScaleMode{};
    float _canvasScreenHeight{0.F};
    float _canvasVisibleHeight{0.F};
    PointerEventDispatcher _pointerEvents;
    input::PointerInput _pointerInput;
    input::PointerInput _platformPointerInput;
    input::PointerInput::MousePacket _platformMousePacket;
    std::vector<KeyboardEvent> _platformKeyboard;
    std::set<int> _pressedPlatformKeys;
    core::Scheduler *_scheduler{nullptr};
    bool _nativeSystems{false};
    bool _nativeUIQueue{false};
    SceneOwnership _sceneOwnership{};
    struct PersistentNode {
        Node *node;
        std::string originalScene;
    };
    std::vector<PersistentNode> _persistent;
    ComponentScheduler *_components{nullptr};
    StageCallback _stageCallback{nullptr};
    bool (*_frameMaintenance)(double){nullptr};
    PurgeCallback _purgeCallback{nullptr};
    uint64_t _totalFrames{0};
    bool _paused{false};
    bool _stopped{false};
    bool _engineDriven{false};
    uint64_t _frameTask{0};
    bool _fixedDeltaTime{false};
    double _frameStartTime{0};
    double _deltaTime{0};
    double _frameInterval{1.0 / 60.0};
    double _deltaThreshold{1};
};
} // namespace cc
