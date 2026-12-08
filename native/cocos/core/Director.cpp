/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "core/Director.h"
#include <cmath>
#include "2d/framework/Canvas.h"
#include "2d/framework/UIRendererManager.h"
#include "2d/framework/UITransform.h"
#include "bindings/manual/NativeFrameTasks.h"
#include "core/Root.h"
#include "core/Scheduler.h"
#include "core/ViewLayout.h"
#include "core/component/ComponentScheduler.h"
#include "core/component/NodeActivator.h"
#include "core/data/DeferredDestroy.h"
#include "core/scene-graph/Scene.h"
#include "engine/EngineEvents.h"
#include "platform/BasePlatform.h"
#include "platform/interfaces/modules/Device.h"
#include "platform/interfaces/modules/ISystemWindow.h"
#include "platform/interfaces/modules/ISystemWindowManager.h"

#if defined(RECORD_JSB_INVOKING)
    #include <cstdlib>
    #include "base/Log.h"
#endif

namespace cc {
namespace {
using PointerInput = input::PointerInput;

ISystemWindow *getPlatformWindow(uint32_t windowId) {
    auto *manager = BasePlatform::getPlatform()->getInterface<ISystemWindowManager>();
    return manager ? manager->getWindow(windowId == 0 ? ISystemWindow::mainWindowId : windowId) : nullptr;
}

bool readPlatformPointerEnvironment(uint32_t windowId, PointerInput::Environment &environment) {
    auto *window = getPlatformWindow(windowId);
    if (!window) return false;
    environment.height = window->getViewSize().height;
    const auto ratio = Device::getDevicePixelRatio();
    environment.pixelRatio = ratio > 0 ? ratio : 1;
    environment.now = environment.frameTime = Director::getInstance()->getFrameStartTime();
#if CC_PLATFORM == CC_PLATFORM_WINDOWS || CC_PLATFORM == CC_PLATFORM_MACOS || CC_PLATFORM == CC_PLATFORM_LINUX
    environment.simulateMouseTouch = true;
#elif CC_PLATFORM == CC_PLATFORM_OPENHARMONY
    environment.wheelFactorX = 1;
    environment.wheelFactorY = 5;
#endif
    return true;
}

bool dispatchPlatformPointer(PointerEvent &event) {
    auto *director = Director::getInstance();
    bool next = true;
    if (!director->getPointerEvents().dispatch(event, next)) return false;
    if (!next) return true;
    RuntimeEventTarget::Event payload;
    payload.nodeEvent = &event;
    return director->getInputEvents().emit(event.sourceType, payload);
}

void resizeCanvases(Node *node, const ViewResize &layout) {
    if (!node->isActiveInHierarchy()) return;
    for (const auto &component : node->getComponents()) {
        if (auto *canvas = Component::cast<Canvas>(component.get()); canvas && canvas->isEnabledInHierarchy()) {
            canvas->setViewMetrics(static_cast<float>(layout.screenHeight), static_cast<float>(layout.visibleHeight));
        }
    }
    for (const auto &child : node->getChildren()) {
        resizeCanvases(child, layout);
    }
}
} // namespace

Director *Director::getInstance() {
    static Director instance;
    return &instance;
}

bool Director::enqueuePlatformMouse(const MouseEvent &event) {
    auto &packet = _platformMousePacket;
    switch (event.type) {
        case MouseEvent::Type::DOWN:
        case MouseEvent::Type::UP:
            packet.type = event.type == MouseEvent::Type::DOWN ? PointerInput::MouseType::DOWN : PointerInput::MouseType::UP;
            packet.button = event.button;
            break;
        case MouseEvent::Type::MOVE:
            packet.type = PointerInput::MouseType::MOVE;
            packet.deltaX = event.xDelta;
            packet.deltaY = event.yDelta;
            break;
        case MouseEvent::Type::WHEEL:
            packet.type = PointerInput::MouseType::WHEEL;
            packet.wheelX = event.x;
            packet.wheelY = event.y;
            break;
        default:
            return false;
    }
    if (event.type != MouseEvent::Type::WHEEL) {
        packet.x = event.x;
        packet.y = event.y;
    }
    packet.windowId = event.windowId;
    return _platformPointerInput.enqueueMouse(packet);
}

bool Director::enqueuePlatformTouch(const TouchEvent &event) {
    PointerInput::TouchPacket packet;
    switch (event.type) {
        case TouchEvent::Type::BEGAN: packet.type = PointerInput::TouchType::START; break;
        case TouchEvent::Type::MOVED: packet.type = PointerInput::TouchType::MOVE; break;
        case TouchEvent::Type::ENDED: packet.type = PointerInput::TouchType::END; break;
        case TouchEvent::Type::CANCELLED: packet.type = PointerInput::TouchType::CANCEL; break;
        default: return false;
    }
    packet.windowId = event.windowId;
    packet.contacts.reserve(event.touches.size());
    for (const auto &touch : event.touches) {
        packet.contacts.push_back({static_cast<double>(touch.index), touch.x, touch.y, touch.x, touch.y, true, true});
    }
    return _platformPointerInput.enqueueTouch(packet);
}

bool Director::enqueuePlatformWindowPointer(bool entered) {
    PointerInput::MousePacket packet;
    packet.type = entered ? PointerInput::MouseType::ENTER : PointerInput::MouseType::LEAVE;
    return _platformPointerInput.enqueueMouse(packet);
}

void Director::enqueuePlatformKeyboard(const KeyboardEvent &event) {
    if (event.action == KeyboardEvent::Action::UNKNOWN) return;
    auto &packet = _platformKeyboard.emplace_back(event);
    if (event.action == KeyboardEvent::Action::RELEASE) {
        _pressedPlatformKeys.erase(event.key);
    } else {
        packet.action = _pressedPlatformKeys.insert(event.key).second
            ? KeyboardEvent::Action::PRESS
            : KeyboardEvent::Action::REPEAT;
    }
}

bool Director::pumpPlatformKeyboard() {
    if (_platformKeyboard.empty()) return true;

    // Callbacks may enqueue keyboard events. They are processed in the next
    // input slot, and cannot invalidate a payload already being dispatched.
    std::vector<KeyboardEvent> pending;
    pending.swap(_platformKeyboard);
    RuntimeEventTarget::NativeDispatchScope nativeDispatch;
    for (const auto &event : pending) {
        const char *type = event.action == KeyboardEvent::Action::RELEASE ? "keyup"
                           : event.action == KeyboardEvent::Action::REPEAT ? "key-pressing"
                                                                          : "keydown";
        RuntimeEventTarget::Event payload;
        payload.keyboardEvent = &event;
        if (!_inputEvents.emit(type, payload)) return false;
    }
    return true;
}

void Director::setViewResizePolicy(ViewScaleMode mode, double width, double height) {
    _designWidth = width;
    _designHeight = height;
    _viewScaleMode = mode;
    if (!(width > 0 && height > 0)) return;

    auto *window = getPlatformWindow(ISystemWindow::mainWindowId);
    if (!window) return;
    const auto size = window->getViewSize();
    const double pixelRatio = Device::getDevicePixelRatio();
    const double ratio = pixelRatio > 0 ? pixelRatio : 1;
    applyViewLayout(getWindowLayout(size.width, size.height, ratio));
}

ViewResize Director::getWindowLayout(double width, double height, double ratio) const {
    // The public Native screen reports rounded CSS pixels scaled by DPR.
    const double frameWidth = std::floor(width / ratio + 0.5) * ratio;
    const double frameHeight = std::floor(height / ratio + 0.5) * ratio;
    return calculateViewResize(_viewScaleMode, frameWidth, frameHeight, _designWidth, _designHeight);
}

bool Director::resizeWindow(uint32_t width, uint32_t height, uint32_t windowId, double ratio, ViewResize &layout) {
    if (_root) _root->resize(width, height, windowId == 0 ? 1 : windowId);
    if (windowId > 1 || !(_designWidth > 0 && _designHeight > 0)) return false;

    layout = getWindowLayout(width, height, ratio);
    applyViewLayout(layout);
    return true;
}

void Director::applyViewLayout(const ViewResize &layout) {
    _canvasScreenHeight = static_cast<float>(layout.screenHeight);
    _canvasVisibleHeight = static_cast<float>(layout.visibleHeight);
    _widgets.setVisibleRect(0, 0, layout.visibleWidth, layout.visibleHeight);
    _widgets.onResized(_scene);
    if (_scene) resizeCanvases(_scene, layout);
}

void Director::applyCanvasView(Canvas &canvas) const {
    canvas.setViewMetrics(_canvasScreenHeight, _canvasVisibleHeight);
}

Director::~Director() {
    setScheduler(nullptr);
    setRoot(nullptr);
}

void Director::setRoot(Root *root) {
    if (_root == root) return;
    if (root) root->addRef();
    auto *previous = _root;
    _root = root;
    if (_rootOwnership) _rootOwnership(root);
    if (previous) previous->release();
}

void Director::setScheduler(core::Scheduler *scheduler) {
    if (_scheduler == scheduler) return;
    if (scheduler) scheduler->addRef();
    auto *previous = _scheduler;
    _scheduler = scheduler;
    if (previous) previous->release();
}

void Director::setScene(Scene *scene) {
    if (scene == _scene) return;
    if (scene) scene->addRef();
    auto *previous = _scene;
    _scene = scene;
    if (_sceneOwnership.current) _sceneOwnership.current(scene);
    if (previous) previous->release();
}

int Director::addPersistRootNode(Node *node) {
    if (!node || node->getUuid().empty()) return 3800;
    for (const auto &entry : _persistent)
        if (entry.node->getUuid() == node->getUuid()) return 0;
    std::string original;
    if (isObjectValid(_scene)) {
        auto *parent = node->getParent();
        if (!parent)
            node->setParent(_scene);
        else if (!parent->isSceneRoot())
            return 3801;
        else if (parent != _scene)
            return 3802;
        original = _scene->getUuid();
    }
    node->addRef();
    _persistent.push_back({node, std::move(original)});
    node->setPersistNode(true);
    if (_sceneOwnership.persistent) _sceneOwnership.persistent(node, true);
    return 0;
}

bool Director::removePersistRootNode(Node *node) {
    for (auto iter = _persistent.begin(); iter != _persistent.end(); ++iter) {
        if (iter->node != node) continue;
        _persistent.erase(iter);
        node->setPersistNode(false);
        if (_sceneOwnership.persistent) _sceneOwnership.persistent(node, false);
        node->release();
        return true;
    }
    return false;
}

std::vector<Node *> Director::getPersistRootNodes() const {
    std::vector<Node *> nodes;
    nodes.reserve(_persistent.size());
    for (const auto &entry : _persistent) nodes.push_back(entry.node);
    return nodes;
}

const std::string &Director::getOriginalSceneId(Node *node) const {
    for (const auto &entry : _persistent)
        if (entry.node == node) return entry.originalScene;
    static const std::string empty;
    return empty;
}

bool Director::commitScene(Scene *scene, SceneCallbacks &callbacks) {
    if (!scene) return false;
    const IntrusivePtr<Scene> next(scene);
    events::SceneLoad::broadcast();
    // The list is a snapshot. A notification can still change how an entry
    // matches the destination scene by removing or registering that node.
    std::vector<IntrusivePtr<Node>> persistent;
    persistent.reserve(_persistent.size());
    for (const auto &entry : _persistent) {
        persistent.emplace_back(entry.node);
    }
    for (const auto &entry : persistent) {
        auto *node = entry.get();
        if (!callbacks.persistentSceneChanged(node, scene)) return false;
        auto *existing = scene->getUuid() == getOriginalSceneId(node) ? scene->getChildByUuid(node->getUuid()) : nullptr;
        if (existing) {
            const auto index = existing->getSiblingIndex();
            node->setHideFlags((node->getHideFlags() & ~CCObject::Flags::DONT_SAVE) | (existing->getHideFlags() & CCObject::Flags::DONT_SAVE));
            if (!existing->destroyImmediate()) return false;
            if (!node->trySetParent(scene)) return false;
            node->setSiblingIndex(index);
        } else {
            node->setHideFlags(node->getHideFlags() | CCObject::Flags::DONT_SAVE);
            if (!node->trySetParent(scene)) return false;
        }
    }
    const IntrusivePtr<Scene> previous(_scene);
    if (isObjectValid(previous)) {
        // A previous attempt may already have queued destruction. Only a new
        // callback failure interrupts this commit.
        bool requested = false;
        if (!previous->tryDestroy(requested)) {
            return false;
        }
    }
    if (!callbacks.releaseAssets(previous.get(), scene)) return false;
    setScene(nullptr);
    if (!deferred::flush()) return false;
    if (!callbacks.beforeLoad() || !_events.emit("director_before_scene_launch", {scene, nullptr})) return false;
    setScene(scene);
    if (auto *activator = NodeActivator::getRuntime()) {
        if (!activator->activateNode(scene, true)) return false;
    }
    scene->activate();
    if (auto *root = _root ? _root : Root::getInstance()) root->resetCumulativeTime();
    startAnimation();
    return callbacks.launched(scene) && _events.emit("director_after_scene_launch", {scene, nullptr});
}

bool Director::purgeDirector() {
    if (_purgeCallback && !_purgeCallback(false)) return false;
    if (_components) _components->reset();
    if (auto *activator = NodeActivator::getRuntime()) activator->reset();
    if (isObjectValid(_scene)) _scene->destroy();
    setScene(nullptr);
    stopAnimation();
    return !_purgeCallback || _purgeCallback(true);
}

bool Director::reset() {
    if (!purgeDirector()) return false;
    const auto persistent = getPersistRootNodes();
    for (auto *node : persistent) node->addRef();
    for (auto *node : persistent) {
        removePersistRootNode(node);
        node->release();
    }
    if (_scene) _scene->destroy();
    if (!_events.emit("director_reset")) return false;
    startAnimation();
    return true;
}

void Director::end() {
    class EndListener final : public RuntimeEventTarget::Listener {
    public:
        bool invoke(const RuntimeEventTarget::Event &) override { return Director::getInstance()->purgeDirector(); }
    };
    auto *listener = new EndListener();
    listener->addRef();
    listener->callback = reinterpret_cast<uintptr_t>(listener);
    listener->once = true;
    _events.on("director_end_frame", listener);
    listener->release();
}

void Director::initialize(ComponentScheduler *components, StageCallback callback) {
    _components = components;
    _stageCallback = callback;
    _widgets.install(_events);
    _platformPointerInput.configure(readPlatformPointerEnvironment, dispatchPlatformPointer);
}

void Director::shutdown() {
    _platformPointerInput.reset();
    _platformMousePacket = {};
    _platformKeyboard.clear();
    _pressedPlatformKeys.clear();
    _canvasScreenHeight = 0.F;
    _canvasVisibleHeight = 0.F;
    _pointerInput.reset();
    _pointerInput.configure(nullptr, nullptr);
    setEngineDriven(false);
    UITransform::shutdownSiblingOrder();
    UITransform::setNativeLayoutSignals(false);
    _widgets.shutdown();
    _pointerEvents.clear();
    _events.clear();
    _inputEvents.clear();
    _systems.clear();
    setScheduler(nullptr);
    _nativeSystems = false;
    _nativeUIQueue = false;
    _stageCallback = nullptr;
    _frameMaintenance = nullptr;
    _purgeCallback = nullptr;
    _components = nullptr;
    setScene(nullptr);
    // VM teardown releases registrations without calling asset adapters in a dying VM.
    for (const auto &entry : _persistent) {
        entry.node->setPersistNode(false);
        entry.node->release();
    }
    _persistent.clear();
    setRoot(nullptr);
    _rootOwnership = nullptr;
    _sceneOwnership = {};
    _totalFrames = 0;
    _paused = false;
    _stopped = false;
    _engineDriven = false;
    _fixedDeltaTime = false;
    _frameStartTime = _deltaTime = 0;
}

bool Director::stage(Stage event, double dt) {
    if (event == Stage::INPUT) {
        if (_platformPointerInput.mouseQueueSize() || _platformPointerInput.touchQueueSize()) {
            RuntimeEventTarget::NativeDispatchScope nativeDispatch;
            if (!_platformPointerInput.pumpMouse() || !_platformPointerInput.pumpTouch()) {
                _pointerEvents.onThrowException();
                _platformPointerInput.mouseCache().clear();
                _platformPointerInput.touchCache().clear();
                return false;
            }
        }
        if (!pumpPlatformKeyboard()) return false;
    }
    if (_frameMaintenance && event == Stage::FRAME_CLEANUP) return _frameMaintenance(dt);
    if (_nativeUIQueue && event == Stage::PREPARE_RENDER) return true;
    if (_nativeSystems) {
        if (event == Stage::SYSTEMS_UPDATE) return _systems.run(core::System::Phase::UPDATE, dt);
        if (event == Stage::SYSTEMS_POST_UPDATE) return _systems.run(core::System::Phase::POST_UPDATE, dt);
    }
    static constexpr const char *EVENTS[]{
        "director_begin_frame", nullptr, "director_before_update", nullptr, "director_after_update",
        nullptr, "director_before_draw", nullptr, "director_after_draw", nullptr, "director_end_frame"};
    const auto *name = EVENTS[static_cast<unsigned>(event)];
    if (name) return _events.emit(name);
    return !_stageCallback || _stageCallback(event, dt);
}

bool Director::tickFromEngine(double now) {
    if (!_engineDriven) return true;
    _frameTask = frameTasks::requestNativeFrame();
    _fixedDeltaTime = false;
    _deltaTime = now > _frameStartTime ? (now - _frameStartTime) / 1000.0 : 0;
    if (_deltaTime > _deltaThreshold) _deltaTime = _frameInterval;
    _frameStartTime = now;
    return tick(_deltaTime);
}

void Director::setEngineDriven(bool driven) {
    if (_engineDriven == driven) return;
    _engineDriven = driven;
    if (driven)
        _frameTask = frameTasks::requestNativeFrame();
    else {
        frameTasks::cancelAnimationFrame(_frameTask);
        _frameTask = 0;
    }
}

bool Director::adoptFrameDriver(uint64_t handle) {
    if (!frameTasks::adoptAnimationFrame(handle)) return false;
    _frameTask = handle;
    _engineDriven = true;
    return true;
}

bool Director::tick(double dt) {
    if (_stopped || !_components) return true;
    if (!stage(Stage::BEGIN_FRAME, dt) || !stage(Stage::INPUT, dt)) return false;
    if (!_paused) {
        if (!stage(Stage::BEFORE_UPDATE, dt)) return false;
#if defined(RECORD_JSB_INVOKING)
        const bool traceComponents = std::getenv("CC_NATIVE_FRAME_BASELINE") != nullptr;
        if (traceComponents) CC_LOG_INFO("COMPONENT_NATIVE_PHASE startPhase");
#endif
        if (!_components->startPhase()) return false;
#if defined(RECORD_JSB_INVOKING)
        if (traceComponents) CC_LOG_INFO("COMPONENT_NATIVE_PHASE updatePhase");
#endif
        if (!_components->updatePhase(dt)) return false;
#if defined(RECORD_JSB_INVOKING)
        if (traceComponents) CC_LOG_INFO("COMPONENT_NATIVE_PHASE systems-update");
#endif
        if (!stage(Stage::SYSTEMS_UPDATE, dt)) return false;
#if defined(RECORD_JSB_INVOKING)
        if (traceComponents) CC_LOG_INFO("COMPONENT_NATIVE_PHASE lateUpdatePhase");
#endif
        if (!_components->lateUpdatePhase(dt)) return false;
#if defined(RECORD_JSB_INVOKING)
        if (traceComponents) CC_LOG_INFO("COMPONENT_NATIVE_PHASE after-update");
#endif
        if (!stage(Stage::AFTER_UPDATE, dt)) return false;
        if (!deferred::flush()) return false;
        if (!stage(Stage::SYSTEMS_POST_UPDATE, dt)) return false;
    }
    if (!stage(Stage::BEFORE_DRAW, dt) || !stage(Stage::PREPARE_RENDER, dt)) return false;
    UIRendererManager::getInstance().updateAllDirtyRenderers();
    if (auto *root = _root ? _root : Root::getInstance()) {
        if (!root->frameMove(static_cast<float>(dt), static_cast<int32_t>(_totalFrames))) return false;
    }
    if (!stage(Stage::AFTER_DRAW, dt)) return false;
    Node::resetChangedFlags();
    Node::clearNodeArray();
    if (!stage(Stage::FRAME_CLEANUP, dt) || !stage(Stage::END_FRAME, dt)) return false;
    ++_totalFrames;
    return true;
}
} // namespace cc
