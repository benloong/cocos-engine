// Measurement bindings compiled only into the Windows benchmark application.
#pragma once
#include "2d/framework/UITransform.h"
#include "2d/renderer/Batcher2d.h"
#include "2d/renderer/RenderEntity.h"
#include "application/ApplicationManager.h"
#include "bindings/auto/jsb_assets_auto.h"
#include "bindings/auto/jsb_scene_auto.h"
#include "bindings/event/EventDispatcher.h"
#include "bindings/jswrapper/MappingUtils.h"
#include "bindings/jswrapper/SeApi.h"
#include "bindings/manual/NativeCallbackStorage.h"
#include "bindings/manual/NativeFrameTasks.h"
#include "bindings/manual/NativePrefabPlan.h"
#include "bindings/manual/jsb_conversions.h"
#include "bindings/manual/jsb_frame_maintenance.h"
#include "bindings/manual/jsb_input_dispatch.h"
#include "bindings/manual/jsb_input_frame.h"
#include "bindings/manual/jsb_node_events.h"
#include "bindings/manual/jsb_node_shell.h"
#include "bindings/manual/jsb_pointer_cache.h"
#include "bindings/manual/jsb_touch.h"
#include "bindings/manual/jsb_touch_manager.h"
#include "core/Director.h"
#include "core/Root.h"
#include "core/Scheduler.h"
#include "core/assets/ImageAsset.h"
#include "core/assets/Prefab.h"
#include "core/assets/Texture2D.h"
#include "core/assets/TextureCube.h"
#include "core/data/JSBNativeDataHolder.h"
#include "core/component/NodeActivator.h"
#include "core/input/NodePointerProcessor.h"
#include "core/input/TouchClaims.h"
#include "core/scene-graph/Node.h"
#include "core/scene-graph/NodeCloneContext.h"
#include "core/scene-graph/NodeEventProcessor.h"
#include "platform/BasePlatform.h"
#include "platform/interfaces/modules/Device.h"
#include "platform/interfaces/modules/ISystemWindow.h"
#include "platform/interfaces/modules/ISystemWindowManager.h"
#include "scene/Camera.h"
#include "scene/Model.h"
#include "v8.h"
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    #include "bindings/jswrapper/v8/FrameTrace.h"
#endif
#include <windows.h>

// psapi.h depends on Windows declarations; preserve this include block.
#include <psapi.h>
#include <cstdint>
#include <string>

namespace cc {
struct TextureDescriptorCacheProbe {
    static bool run(TextureBase &texture, se::Object *destroy, se::Value &result) {
        auto *root = Root::getInstance();
        auto *batcher = root ? root->getBatcher2D() : nullptr;
        auto *gpuTexture = texture.getGFXTexture();
        if (!batcher || !gpuTexture) return false;
        const auto key = Batcher2d::descriptorSetCacheKey(gpuTexture, texture.getGFXSampler());
        // Seed the real cache key without allocating a descriptor set for a dummy draw.
        const bool inserted = batcher->_descriptorSetCache.emplace(key, nullptr).second;
        uint32_t cleanupCount = 0;
        bool stillCached = true;
        bool gpuCleared = true;
        bool reentryRejected = true;
        auto listener = texture.on<TextureBase::RenderDataChanged>([&](TextureBase *) {
            ++cleanupCount;
            stillCached &= batcher->_descriptorSetCache.count(key) == 1;
            gpuCleared &= texture.getGFXTexture() == nullptr;
            if (cleanupCount == 1) reentryRejected = !texture.destroy();
        });
        se::Value requested;
        const bool called = destroy->call({}, nullptr, &requested);
        texture.off(listener);
        const bool evicted = batcher->_descriptorSetCache.count(key) == 0;
        if (inserted && !evicted) batcher->_descriptorSetCache.erase(key);
        se::HandleObject observations(se::Object::createArrayObject(6));
        if (!called || !requested.isBoolean() || !observations ||
            !observations->setArrayElement(0, requested) ||
            !observations->setArrayElement(1, se::Value(cleanupCount)) ||
            !observations->setArrayElement(2, se::Value(stillCached)) ||
            !observations->setArrayElement(3, se::Value(gpuCleared)) ||
            !observations->setArrayElement(4, se::Value(reentryRejected)) ||
            !observations->setArrayElement(5, se::Value(evicted))) return false;
        result.setObject(observations);
        return true;
    }
};
} // namespace cc

namespace component_perf {
static int64_t reclaimedBytes;
static size_t beforeGC;
static unsigned gcDepth, gcCount, entries;
static bool countEntries;

static size_t usedHeap(v8::Isolate* isolate) {
    v8::HeapStatistics stats;
    isolate->GetHeapStatistics(&stats);
    return stats.used_heap_size();
}
static void onBeforeGC(v8::Isolate* isolate, v8::GCType, v8::GCCallbackFlags, void*) {
    if (gcDepth++ == 0) beforeGC = usedHeap(isolate);
}
static void onAfterGC(v8::Isolate* isolate, v8::GCType, v8::GCCallbackFlags, void*) {
    if (--gcDepth == 0) {
        ++gcCount;
        reclaimedBytes += static_cast<int64_t>(beforeGC) - static_cast<int64_t>(usedHeap(isolate));
    }
}
static void onEnter(v8::Isolate*) { ++entries; }
static uint64_t ticks(FILETIME time) {
    return (static_cast<uint64_t>(time.dwHighDateTime) << 32U) | time.dwLowDateTime;
}
// Return cumulative process CPU in 100 ns ticks, private committed bytes and V8 heap counters.
static bool sample(se::State& s, v8::Isolate* isolate) {
    PROCESS_MEMORY_COUNTERS_EX memory{};
    FILETIME created, exited, kernel, user;
    ULONG64 threadCycles;
    if (!GetProcessTimes(GetCurrentProcess(), &created, &exited, &kernel, &user) ||
        !QueryThreadCycleTime(GetCurrentThread(), &threadCycles) ||
        !GetProcessMemoryInfo(GetCurrentProcess(), reinterpret_cast<PROCESS_MEMORY_COUNTERS*>(&memory), sizeof(memory))) return false;
    s.rval().setString(std::to_string(ticks(kernel) + ticks(user)) + "," + std::to_string(memory.PrivateUsage) +
                       "," + std::to_string(usedHeap(isolate)) + "," + std::to_string(reclaimedBytes) + "," +
                       std::to_string(gcCount) + "," + std::to_string(entries) + "," + std::to_string(threadCycles));
    return true;
}
static bool beginWindow(se::State& s) {
    auto* isolate = v8::Isolate::GetCurrent();
    reclaimedBytes = 0;
    gcDepth = gcCount = entries = 0;
    countEntries = s.args()[0].toBoolean();
    isolate->AddGCPrologueCallback(onBeforeGC);
    isolate->AddGCEpilogueCallback(onAfterGC);
    if (countEntries) isolate->AddBeforeCallEnteredCallback(onEnter);
    return sample(s, isolate);
}
SE_BIND_FUNC(beginWindow)
static bool endWindow(se::State& s) {
    auto* isolate = v8::Isolate::GetCurrent();
    isolate->RemoveGCPrologueCallback(onBeforeGC);
    isolate->RemoveGCEpilogueCallback(onAfterGC);
    if (countEntries) isolate->RemoveBeforeCallEnteredCallback(onEnter);
    return sample(s, isolate);
}
SE_BIND_FUNC(endWindow)
// Exercise a genuinely native event origin without adding a product binding.
static bool dispatchNativeNodeEvent(se::State& s) {
    cc::Node* node = nullptr;
    if (s.args().size() != 3 || !sevalue_to_native(s.args()[0], &node, nullptr) || !node || !s.args()[1].isString()) return false;
    cc::NodeEvent event;
    event.type = s.args()[1].toString();
    event.bubbles = s.args()[2].toBoolean();
    s.rval().setBoolean(node->getRuntimeEventProcessor()->dispatch(event));
    return true;
}
SE_BIND_FUNC(dispatchNativeNodeEvent)
static bool mutateNativeNodeTransform(se::State& s) {
    cc::Node* node = nullptr;
    if (s.args().size() != 1 || !sevalue_to_native(s.args()[0], &node, nullptr) || !node) return false;
    node->setPosition(2.F, 3.F, 4.F);
    node->setRotationFromEuler(0.F, 0.F, 90.F);
    node->setScale(2.F, 3.F, 4.F);
    cc::Quaternion rotation(0.F, 0.F, 0.F, 1.F);
    cc::Vec3 position(7.F, 8.F, 9.F);
    cc::Vec3 scale(4.F, 5.F, 6.F);
    node->setRTS(&rotation, &position, &scale);
    return true;
}
SE_BIND_FUNC(mutateNativeNodeTransform)
static bool dispatchNativeNodeSignals(se::State& s) {
    cc::Node* node = nullptr;
    cc::Node* oldParent = nullptr;
    if (s.args().size() != 2 || !sevalue_to_native(s.args()[0], &node, nullptr) || !node || !sevalue_to_native(s.args()[1], &oldParent, nullptr) || !oldParent) return false;
    node->emit<cc::Node::ParentChanged>(oldParent);
    node->emit<cc::Node::ParentChanged>(nullptr);
    node->setMobility(node->getMobility() == cc::MobilityMode::Static ? cc::MobilityMode::Movable : cc::MobilityMode::Static);
    node->updateSiblingIndex();
    node->emit<cc::Node::LightProbeBakingChanged>();
    return true;
}
SE_BIND_FUNC(dispatchNativeNodeSignals)
static bool runNativeSystems(se::State& s) {
    if (s.args().size() != 2 || !s.args()[0].isBoolean() || !s.args()[1].isNumber()) return false;
    const auto phase = s.args()[0].toBoolean() ? cc::core::System::Phase::POST_UPDATE : cc::core::System::Phase::UPDATE;
    s.rval().setBoolean(cc::Director::getInstance()->getSystems().run(phase, s.args()[1].toDouble()));
    return true;
}
SE_BIND_FUNC(runNativeSystems)
static bool isNativeSchedulerSystem(se::State& s) {
    bool found = false;
    for (auto* system : cc::Director::getInstance()->getSystems().getSystems()) {
        if (dynamic_cast<cc::core::Scheduler*>(system)) found = true;
    }
    s.rval().setBoolean(found);
    return true;
}
SE_BIND_FUNC(isNativeSchedulerSystem)
// Deliberately use a raw V8 property read: API-entry callbacks miss getter/trap
// execution here. Precise coverage must still observe their function bodies.
static unsigned propertyEntries;
static void onPropertyEnter(v8::Isolate*) { ++propertyEntries; }
static bool probeNativeProperty(se::State& s) {
    if (s.args().size() != 1 || !s.args()[0].isObject()) return false;
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    propertyEntries = 0;
    isolate->AddBeforeCallEnteredCallback(onPropertyEnter);
    v8::Local<v8::Value> value;
    const bool found = s.args()[0].toObject()->_getJSObject()->Get(context,
                                                                   v8::String::NewFromUtf8Literal(isolate, "probe"))
                           .ToLocal(&value);
    isolate->RemoveBeforeCallEnteredCallback(onPropertyEnter);
    s.rval().setUint32(propertyEntries);
    return found;
}
SE_BIND_FUNC(probeNativeProperty)
static bool probeNativeObjectOps(se::State& state) {
    if (state.args().size() != 2 || !state.args()[0].isObject() || !state.args()[1].isString()) return false;
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    const auto object = state.args()[0].toObject()->_getJSObject();
    const auto name = v8::String::NewFromUtf8(isolate, state.args()[1].toString().c_str()).ToLocalChecked();
    std::string counts;
    for (unsigned operation = 0; operation < 6; ++operation) {
        propertyEntries = 0;
        isolate->AddBeforeCallEnteredCallback(onPropertyEnter);
        v8::Local<v8::Value> value;
        v8::Local<v8::Array> names;
        switch (operation) {
            case 0: object->GetOwnPropertyNames(context).ToLocal(&names); break;
            case 1: object->GetOwnPropertyDescriptor(context, name).ToLocal(&value); break;
            case 2: object->Get(context, name).ToLocal(&value); break;
            case 3: object->Set(context, name, v8::Null(isolate)).FromMaybe(false); break;
            case 4: object->DefineOwnProperty(context, name, v8::Null(isolate)).FromMaybe(false); break;
            case 5: object->CreateDataProperty(context, name, v8::Null(isolate)).FromMaybe(false); break;
        }
        isolate->RemoveBeforeCallEnteredCallback(onPropertyEnter);
        if (operation) counts += ',';
        counts += std::to_string(propertyEntries);
    }
    state.rval().setString(counts);
    return true;
}
SE_BIND_FUNC(probeNativeObjectOps)
static bool readNativeChildOrder(se::State& s) {
    cc::Node* parent = nullptr;
    if (s.args().size() != 1 || !sevalue_to_native(s.args()[0], &parent, nullptr) || !parent) return false;
    std::string order;
    for (const auto& child : parent->getChildren()) {
        if (!order.empty()) order += ',';
        order += child->getName() + "#" + std::to_string(child->getSiblingIndex());
    }
    s.rval().setString(order);
    return true;
}
SE_BIND_FUNC(readNativeChildOrder)
static bool setNativeUIOrder(se::State& s) {
    cc::Node* node = nullptr;
    if (s.args().size() != 2 || !sevalue_to_native(s.args()[0], &node, nullptr) || !node || !s.args()[1].isNumber()) return false;
    auto* transform = static_cast<cc::UITransform*>(node->getUIComponent(cc::UITransform::TYPE_ID));
    if (!transform) return false;
    transform->setPriority(s.args()[1].toInt32());
    return true;
}
SE_BIND_FUNC(setNativeUIOrder)
static bool readNativeRenderState(se::State& s) {
    cc::Node* node = nullptr;
    if (s.args().size() != 1 || !sevalue_to_native(s.args()[0], &node, nullptr) || !node) return false;
    auto* entity = dynamic_cast<cc::RenderEntity*>(node->getUserData());
    s.rval().setString(std::to_string(node->_getFinalOpacity()) + ":" + (entity ? std::to_string(entity->getColorAlpha()) + ":" + std::to_string(entity->getOpacity()) + ":" + std::to_string(entity->isEnabled()) : "none"));
    return true;
}
SE_BIND_FUNC(readNativeRenderState)
static bool mutateNativeUILayout(se::State& s) {
    cc::Node* node = nullptr;
    if (s.args().size() != 2 || !sevalue_to_native(s.args()[0], &node, nullptr) || !node || !s.args()[1].isNumber()) return false;
    auto* layout = static_cast<cc::UITransform*>(node->getUIComponent(cc::UITransform::TYPE_ID));
    if (!layout) return false;
    const auto step = s.args()[1].toInt32();
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    se::frameTrace::executionCheckpoint("layout-before");
#endif
    layout->setContentSize(30.F + step, 40.F + step);
    layout->setAnchorPoint((step % 5 + 1) / 10.F, (step % 3 + 1) / 10.F);
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    se::frameTrace::executionCheckpoint("layout-after");
#endif
    return true;
}
SE_BIND_FUNC(mutateNativeUILayout)
static bool runNativeFrameMaintenance(se::State& s) {
    if (s.args().size() != 1 || !s.args()[0].isNumber()) return false;
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    se::frameTrace::executionCheckpoint("maintenance-before");
#endif
    const bool ok = update_frame_maintenance(s.args()[0].toDouble());
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    se::frameTrace::executionCheckpoint("maintenance-after");
#endif
    s.rval().setBoolean(ok);
    return true;
}
SE_BIND_FUNC(runNativeFrameMaintenance)

static bool countNativePooledModels(se::State &s) {
    const auto &args = s.args();
    auto *root = cc::Director::getInstance()->getRoot();
    if (!root || args.size() != 1 || !args[0].isObject() || !args[0].toObject()->isArray()) return false;
    auto *models = args[0].toObject();
    uint32_t length = 0;
    if (!models->getArrayLength(&length)) return false;
    uint32_t count = 0;
    for (uint32_t index = 0; index < length; ++index) {
        se::Value view;
        cc::scene::Model *model = nullptr;
        if (!models->getArrayElement(index, &view) || !sevalue_to_native(view, &model, nullptr) || !model) return false;
        if (root->hasPooledModel(model)) ++count;
    }
    s.rval().setUint32(count);
    return true;
}
SE_BIND_FUNC(countNativePooledModels)
// Diagnostic application only: drive the real host queue inside a JS caller
// so the test can verify the original exception and the following RAF task.
static bool pumpNativeFrameTasks(se::State& s) {
    if (s.args().size() != 1 || !s.args()[0].isNumber()) return false;
    if (!cc::frameTasks::isInstalled() && !cc::frameTasks::install()) return false;
    return cc::frameTasks::pump(s.args()[0].toDouble());
}
SE_BIND_FUNC(pumpNativeFrameTasks)
static bool runNativeInputFrame(se::State& s) {
    const bool observed = s.args().empty() || s.args()[0].toBoolean();
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    if (observed) se::frameTrace::executionCheckpoint("input-before");
#endif
    const bool ok = dispatch_input_frame();
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    if (observed) se::frameTrace::executionCheckpoint("input-after");
#endif
    s.rval().setBoolean(ok);
    return true;
}
SE_BIND_FUNC(runNativeInputFrame)
// Test host only: separate native value production from calling cache.push.
// These are not platform messages and must not sign off the OS ingress gate.
static bool runNativePointerCache(se::State& s) {
    if (s.args().size() != 3 || !s.args()[0].isObject()) return false;
    const bool touch = s.args()[1].toBoolean(), direct = s.args()[2].toBoolean();
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    se::frameTrace::executionCheckpoint("cache-before");
#endif
    bool ok = false;
    if (direct) {
        auto& input = cc::Director::getInstance()->getPointerInput();
        if (!native_pointer_cache_has_view(touch)) {
            if (touch)
                ok = input.enqueueTouch({cc::input::PointerInput::TouchType::START, {{81, 11, 13, 17, 19, true, true}}, 1});
            else {
                cc::input::PointerInput::MousePacket packet;
                packet.type = cc::input::PointerInput::MouseType::DOWN;
                packet.x = 11;
                packet.y = 13;
                packet.windowId = 1;
                ok = input.enqueueMouse(packet);
            }
        }
    } else {
        const auto string = [isolate](const char* text) { return v8::String::NewFromUtf8(isolate, text).ToLocalChecked(); };
        const auto raw = v8::Object::New(isolate);
        const auto set = [&](const char* name, double value) { return raw->CreateDataProperty(context, string(name), v8::Number::New(isolate, value)).FromMaybe(false); };
        set(touch ? "identifier" : "x", touch ? 81 : 11);
        set(touch ? "clientX" : "y", touch ? 11 : 13);
        if (touch) {
            set("clientY", 13);
            set("pageX", 17);
            set("pageY", 19);
        } else
            set("windowId", 1);
        const auto rows = v8::Array::New(isolate, 1);
        rows->CreateDataProperty(context, 0, raw).Check();
        v8::Local<v8::Value> args[]{string(touch ? "touch-start" : "mouse-down"), touch ? v8::Local<v8::Value>(rows) : v8::Local<v8::Value>(raw), v8::Integer::New(isolate, 1)};
        const auto owner = s.args()[0].toObject()->_getJSObject();
        v8::Local<v8::Value> push, result;
        ok = owner->Get(context, string("push")).ToLocal(&push) && push->IsFunction() && push.As<v8::Function>()->Call(context, owner, touch ? 3 : 2, args).ToLocal(&result);
    }
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    se::frameTrace::executionCheckpoint("cache-after");
#endif
    s.rval().setBoolean(ok);
    return true;
}
SE_BIND_FUNC(runNativePointerCache)
static bool runNativePointerIngress(se::State& s) {
    if (s.args().size() != 5) return false;
    const bool touch = s.args()[0].toBoolean();
    const auto type = s.args()[1].toUint32();
    const float x = s.args()[2].toFloat(), y = s.args()[3].toFloat();
    const auto window = s.args()[4].toUint32();
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    se::frameTrace::executionCheckpoint("ingress-before");
#endif
    if (touch) {
        cc::TouchEvent event;
        event.type = static_cast<cc::TouchEvent::Type>(type);
        event.windowId = window;
        event.touches.emplace_back(x, y, 81);
        cc::events::Touch::broadcast(event);
    } else if (type == 4)
        cc::events::WindowEnter::broadcast();
    else if (type == 5)
        cc::events::WindowLeave::broadcast();
    else {
        cc::MouseEvent event;
        event.type = static_cast<cc::MouseEvent::Type>(type);
        event.x = x;
        event.y = y;
        event.xDelta = 2;
        event.yDelta = 3;
        event.button = 2;
        event.windowId = window;
        cc::events::Mouse::broadcast(event);
    }
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    se::frameTrace::executionCheckpoint("ingress-after");
#endif
    s.rval().setBoolean(true);
    return true;
}
SE_BIND_FUNC(runNativePointerIngress)
static bool inspectNativeCallbacks(se::State& s) {
    if (s.args().size() != 1 || !s.args()[0].isObject()) return false;
    size_t slots = 0, nodes = 0;
    bool privateTable = false;
    const bool owned = inspect_native_callback_storage(s.args()[0].toObject(), slots, nodes, privateTable);
    se::HandleObject result(se::Object::createPlainObject());
    result->setProperty("owned", se::Value(owned));
    result->setProperty("privateTable", se::Value(privateTable));
    result->setProperty("slots", se::Value(static_cast<double>(slots)));
    result->setProperty("nodes", se::Value(static_cast<double>(nodes)));
    result->setProperty("privateArrays", se::Value(static_cast<double>(inspect_private_native_callback_arrays(s.args()[0].toObject()))));
    s.rval().setObject(result.get());
    return true;
}
SE_BIND_FUNC(inspectNativeCallbacks)
static bool runNativePointerCallback(se::State& s) {
    if (s.args().size() != 4 || !s.args()[0].isObject() || !s.args()[1].isString() || !s.args()[2].isObject() || !s.args()[2].toObject()->isArray()) return false;
    auto* isolate = v8::Isolate::GetCurrent();
    const auto context = isolate->GetCurrentContext();
    const auto owner = s.args()[0].toObject()->_getJSObject();
    const auto name = s.args()[1].toString();
    const auto key = v8::String::NewFromUtf8(isolate, name.c_str()).ToLocalChecked();
    const auto rows = s.args()[2].toObject()->_getJSObject().As<v8::Array>();
    std::vector<v8::Local<v8::Value>> arguments;
    for (uint32_t index = 0; index < rows->Length(); ++index) {
        v8::Local<v8::Value> value;
        if (!rows->Get(context, index).ToLocal(&value)) return false;
        arguments.push_back(value);
    }
    v8::Local<v8::Value> receiver;
    se::internal::seToJsValue(isolate, s.args()[3], &receiver);
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    se::frameTrace::executionCheckpoint("callback-before");
#endif
    v8::Local<v8::Value> method, result;
    const bool ok = owner->Get(context, key).ToLocal(&method) && method->IsFunction() && method.As<v8::Function>()->Call(context, receiver, static_cast<int>(arguments.size()), arguments.data()).ToLocal(&result);
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    se::frameTrace::executionCheckpoint("callback-after");
#endif
    s.rval().setBoolean(ok);
    return true;
}
SE_BIND_FUNC(runNativePointerCallback)
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
static unsigned osPointerEntries, osPointerObserved;
static void countOSPointerEntry(v8::Isolate*) { ++osPointerEntries; }
static void observeOSPointer(const cc::MouseEvent& event, bool before) {
    if (event.type != cc::MouseEvent::Type::MOVE || event.x != 217 || event.y != 223 || event.windowId != 1) return;
    auto* isolate = v8::Isolate::GetCurrent();
    if (before) {
        se::frameTrace::executionCheckpoint("os-pointer-before");
        osPointerEntries = 0;
        isolate->AddBeforeCallEnteredCallback(countOSPointerEntry);
    } else {
        isolate->RemoveBeforeCallEnteredCallback(countOSPointerEntry);
        ++osPointerObserved;
        se::frameTrace::executionCheckpoint("os-pointer-after");
        std::printf("NATIVE_OS_POINTER entries=%u observed=%u\n", osPointerEntries, osPointerObserved);
        cc::EventDispatcher::setMouseIngressProbe(nullptr);
    }
}
static bool runNativePointerOS(se::State& s) {
    if (s.args().size() != 1) return false;
    if (s.args()[0].toBoolean()) {
        auto* manager = cc::BasePlatform::getPlatform()->getInterface<cc::ISystemWindowManager>();
        auto* window = manager ? manager->getWindow(1) : nullptr;
        if (!window) return false;
        osPointerObserved = 0;
        cc::EventDispatcher::setMouseIngressProbe(observeOSPointer);
        s.rval().setBoolean(PostMessageW(reinterpret_cast<HWND>(window->getWindowHandle()), WM_MOUSEMOVE, 0, MAKELPARAM(217, 223)) != FALSE);
    } else
        s.rval().setUint32(osPointerObserved);
    return true;
}
SE_BIND_FUNC(runNativePointerOS)

enum class DesktopAction { PRESS, RELEASE, RESIZE, TOUCH_START, TOUCH_MOVE, TOUCH_END, TOUCH_RESTART, TOUCH_CANCEL };
static DesktopAction desktopAction;
static constexpr const char *desktopActions[]{"press", "release", "resize", "touch-start", "touch-move", "touch-end", "touch-restart", "touch-cancel"};

static void CALLBACK deliverDesktopAction(HWND hwnd, UINT, UINT_PTR timer, DWORD) {
    KillTimer(hwnd, timer);
    RECT client{};
    if (!GetClientRect(hwnd, &client)) return;
    const auto point = MAKELPARAM(client.right / 2, client.bottom / 2);
    const auto index = static_cast<unsigned>(desktopAction);
    const char *name = desktopActions[index];
    std::printf("R6_DESKTOP_BEGIN %s\n", name);
    BOOL delivered = FALSE;
    switch (desktopAction) {
        case DesktopAction::PRESS:
            delivered = PostMessageW(hwnd, WM_MOUSEMOVE, 0, point)
                        && PostMessageW(hwnd, WM_LBUTTONDOWN, MK_LBUTTON, point);
            break;
        case DesktopAction::RELEASE:
            delivered = PostMessageW(hwnd, WM_LBUTTONUP, 0, point);
            break;
        case DesktopAction::RESIZE: {
            RECT outer{};
            delivered = GetWindowRect(hwnd, &outer)
                        && SetWindowPos(hwnd, nullptr, 0, 0, outer.right - outer.left + 160,
                                        outer.bottom - outer.top + 80, SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE);
            break;
        }
        default: {
            constexpr cc::TouchEvent::Type types[]{cc::TouchEvent::Type::BEGAN, cc::TouchEvent::Type::MOVED,
                                                   cc::TouchEvent::Type::ENDED, cc::TouchEvent::Type::BEGAN,
                                                   cc::TouchEvent::Type::CANCELLED};
            cc::TouchEvent touch;
            touch.windowId = cc::ISystemWindow::mainWindowId;
            touch.type = types[index - static_cast<unsigned>(DesktopAction::TOUCH_START)];
            touch.touches.emplace_back(client.right * 0.5F + (desktopAction == DesktopAction::TOUCH_MOVE ? 2.F : 0.F),
                                       client.bottom * 0.5F, 19);
            cc::events::Touch::broadcast(touch);
            delivered = TRUE;
            break;
        }
    }
    GetClientRect(hwnd, &client);
    std::printf("R6_DESKTOP_SENT %s %d %ld %ld\n", name, static_cast<int>(delivered), client.right, client.bottom);
}

static bool scheduleDesktopAction(se::State &s) {
    if (s.args().size() != 1 || !s.args()[0].isString()) return false;
    const auto action = s.args()[0].toString();
    const auto selected = std::find(std::begin(desktopActions), std::end(desktopActions), action);
    if (selected == std::end(desktopActions)) return false;
    desktopAction = static_cast<DesktopAction>(selected - std::begin(desktopActions));
    auto *manager = cc::BasePlatform::getPlatform()->getInterface<cc::ISystemWindowManager>();
    auto *window = manager ? manager->getWindow(1) : nullptr;
    if (!window) return false;
    auto hwnd = reinterpret_cast<HWND>(window->getWindowHandle());
    constexpr UINT_PTR TIMER_ID = 0x5236;
    s.rval().setBoolean(SetTimer(hwnd, TIMER_ID, 180, deliverDesktopAction) != 0);
    return true;
}
SE_BIND_FUNC(scheduleDesktopAction)
#endif
static unsigned mouseProbeEntries;
static void countMouseProbe(v8::Isolate*) { ++mouseProbeEntries; }
static bool runNativeNodeMouse(se::State& s) {
    cc::Node* node = nullptr;
    if (s.args().size() != 4 || !sevalue_to_native(s.args()[0], &node, nullptr) || !node || !s.args()[1].isString() || !s.args()[2].isNumber() || !s.args()[3].isNumber()) return false;
    const auto type = s.args()[1].toString();
    auto& input = cc::Director::getInstance()->getPointerEvents();
    auto* root = cc::Root::getInstance();
    auto* batcher = root ? root->getBatcher2D() : nullptr;
    auto* camera = batcher ? batcher->getFirstRenderCamera(node) : nullptr;
    if (!camera) return false;
    cc::PointerEvent event;
    event.type = type;
    event.button = 0;
    const auto point = camera->worldToScreen(cc::Vec3(s.args()[2].toFloat(), s.args()[3].toFloat(), 0));
    event.x = point.x;
    event.y = point.y;
    event.windowId = camera->getSystemWindowId();
    event.previousX = event.x - 2;
    event.previousY = event.y - 3;
    event.movementX = 2;
    event.movementY = 3;
    event.scrollX = 120;
    event.scrollY = -240;
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    se::frameTrace::executionCheckpoint("node-mouse-before");
#endif
    auto* isolate = v8::Isolate::GetCurrent();
    mouseProbeEntries = 0;
    isolate->AddBeforeCallEnteredCallback(countMouseProbe);
    bool next = true, ok = true;
    if (type == "cleanup")
        cc::bindings::destroyNativeNodeInput(node);
    else
        ok = input.dispatch(event, next);
    // Flush the event-scoped script facade within the measured interval.
    if (event.releaseScriptCache) {
        event.releaseScriptCache(event);
        event.releaseScriptCache = nullptr;
    }
    isolate->RemoveBeforeCallEnteredCallback(countMouseProbe);
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    se::frameTrace::executionCheckpoint("node-mouse-after");
#endif
    if (!ok) input.onThrowException();
    s.rval().setString(std::to_string(ok) + "," + std::to_string(next) + "," + std::to_string(mouseProbeEntries));
    return true;
}
SE_BIND_FUNC(runNativeNodeMouse)
static bool runNativeInputDispatch(se::State& s) {
    cc::Node* node = nullptr;
    if (s.args().size() != 4 || !sevalue_to_native(s.args()[0], &node, nullptr) || !node) return false;
    auto* root = cc::Root::getInstance();
    auto* batcher = root ? root->getBatcher2D() : nullptr;
    auto* camera = batcher ? batcher->getFirstRenderCamera(node) : nullptr;
    if (!camera) return false;
    cc::PointerEvent event;
    event.type = s.args()[1].toString();
    event.button = 0;
    const auto point = camera->worldToScreen(cc::Vec3(s.args()[2].toFloat(), s.args()[3].toFloat(), 0));
    event.x = point.x;
    event.y = point.y;
    event.windowId = camera->getSystemWindowId();
    if (event.type.compare(0, 6, "touch-") == 0) {
        event.device = cc::PointerEvent::Device::TOUCH;
        auto* touch = new cc::input::Touch(point.x, point.y, 71);
        touch->addRef();
        event.setTouch(touch);
        event.setTouchLists({touch}, {touch});
        touch->release();
    }
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    se::frameTrace::executionCheckpoint("input-dispatch-before");
#endif
    auto* isolate = v8::Isolate::GetCurrent();
    mouseProbeEntries = 0;
    isolate->AddBeforeCallEnteredCallback(countMouseProbe);
    const bool ok = dispatch_native_input_event(event, true);
    if (event.releaseScriptCache) {
        event.releaseScriptCache(event);
        event.releaseScriptCache = nullptr;
    }
    isolate->RemoveBeforeCallEnteredCallback(countMouseProbe);
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    se::frameTrace::executionCheckpoint("input-dispatch-after");
#endif
    s.rval().setString(std::to_string(ok) + "," + std::to_string(mouseProbeEntries));
    return true;
}
SE_BIND_FUNC(runNativeInputDispatch)
static bool runNativeNodeTouch(se::State& s) {
    cc::Node* node = nullptr;
    if (s.args().size() != 5 || !sevalue_to_native(s.args()[0], &node, nullptr) || !node || !s.args()[1].isString() || !s.args()[2].isNumber() || !s.args()[3].isNumber() || !s.args()[4].isNumber()) return false;
    auto& input = cc::Director::getInstance()->getPointerEvents();
    auto* root = cc::Root::getInstance();
    auto* batcher = root ? root->getBatcher2D() : nullptr;
    auto* camera = batcher ? batcher->getFirstRenderCamera(node) : nullptr;
    if (!camera) return false;
    const auto type = s.args()[1].toString();
    const auto point = camera->worldToScreen(cc::Vec3(s.args()[2].toFloat(), s.args()[3].toFloat(), 0));
    cc::PointerEvent event;
    event.type = type;
    event.device = cc::PointerEvent::Device::TOUCH;
    auto* touch = new cc::input::Touch(point.x, point.y, s.args()[4].toDouble());
    touch->addRef();
    event.setTouch(touch);
    touch->release();
    event.windowId = camera->getSystemWindowId();
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    se::frameTrace::executionCheckpoint("node-touch-before");
#endif
    auto* isolate = v8::Isolate::GetCurrent();
    mouseProbeEntries = 0;
    isolate->AddBeforeCallEnteredCallback(countMouseProbe);
    bool next = true, ok = true;
    if (type == "cleanup")
        cc::bindings::destroyNativeNodeInput(node);
    else if (type == "native-cancel") {
        node->getRuntimeEventProcessor()->setDispatchingTouch(event.getTouch());
        cc::bindings::destroyNativeNodeInput(node);
        ok = !node->getRuntimeEventProcessor()->getDispatchingTouch();
    } else if (type == "native-only") {
        // A fully native processor/listener table. No JS facade or touch peer.
        cc::NodePointerProcessor processor(node, input);
        bool handled = false;
        event.type = "touch-start";
        ok = processor.handle(event, true, handled) && handled;
        event.type = "touch-move";
        ok = ok && processor.handle(event, true, handled) && handled;
        event.type = "touch-end";
        ok = ok && processor.handle(event, true, handled) && !node->getRuntimeEventProcessor()->getDispatchingTouch();
    } else
        ok = input.dispatch(event, next);
    if (event.releaseScriptCache) {
        event.releaseScriptCache(event);
        event.releaseScriptCache = nullptr;
    }
    isolate->RemoveBeforeCallEnteredCallback(countMouseProbe);
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    se::frameTrace::executionCheckpoint("node-touch-after");
#endif
    if (!ok) input.onThrowException();
    s.rval().setString(std::to_string(ok) + "," + std::to_string(next) + "," + std::to_string(mouseProbeEntries));
    return true;
}
SE_BIND_FUNC(runNativeNodeTouch)
static bool pointerEnvironment(uint32_t windowId, cc::input::PointerInput::Environment& result) {
    if (!prepare_native_touch_manager(&result)) return false;
    auto* window = CC_GET_PLATFORM_INTERFACE(cc::ISystemWindowManager)->getWindow(windowId);
    if (!window) return false;
    result.height = window->getViewSize().height;
    result.pixelRatio = cc::Device::getDevicePixelRatio();
    if (!result.pixelRatio) result.pixelRatio = 1;
    result.frameTime = cc::Director::getInstance()->getFrameStartTime();
    return true;
}
static bool pointerDeliver(cc::PointerEvent& event) {
    bool next = true;
    return cc::Director::getInstance()->getPointerEvents().dispatch(event, next);
}
static bool runNativePointerInput(se::State& s) {
    cc::Node* node = nullptr;
    if (s.args().size() != 3 || !sevalue_to_native(s.args()[0], &node, nullptr) || !node || !s.args()[1].isString() || !s.args()[2].isObject() || !s.args()[2].toObject()->isArray()) return false;
    const auto type = s.args()[1].toString();
    auto& source = cc::Director::getInstance()->getPointerInput();
    auto* root = cc::Root::getInstance();
    auto* batcher = root ? root->getBatcher2D() : nullptr;
    auto* camera = batcher ? batcher->getFirstRenderCamera(node) : nullptr;
    if (!camera) return false;
    cc::input::PointerInput::Environment environment;
    if (!pointerEnvironment(camera->getSystemWindowId(), environment)) return false;
    source.configure(pointerEnvironment, pointerDeliver, select_pointer_input_touch);
    cc::input::PointerInput::TouchPacket packet{cc::input::PointerInput::TouchType::START, {}, camera->getSystemWindowId()};
    if (type == "touch-move")
        packet.type = cc::input::PointerInput::TouchType::MOVE;
    else if (type == "touch-end")
        packet.type = cc::input::PointerInput::TouchType::END;
    else if (type == "touch-cancel")
        packet.type = cc::input::PointerInput::TouchType::CANCEL;
    uint32_t count = 0;
    if (!s.args()[2].toObject()->getArrayLength(&count)) return false;
    for (uint32_t i = 0; i < count; ++i) {
        se::Value value, id, x, y;
        if (!s.args()[2].toObject()->getArrayElement(i, &value) || !value.isObject() || !value.toObject()->getArrayElement(0, &id) || !id.isNumber() || !value.toObject()->getArrayElement(1, &x) || !x.isNumber() || !value.toObject()->getArrayElement(2, &y) || !y.isNumber()) return false;
        const auto point = camera->worldToScreen(cc::Vec3(x.toFloat(), y.toFloat(), 0));
        packet.contacts.push_back({id.toDouble(), point.x / environment.pixelRatio, (environment.height - point.y) / environment.pixelRatio});
    }
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    se::frameTrace::executionCheckpoint("pointer-input-before");
#endif
    auto* isolate = v8::Isolate::GetCurrent();
    mouseProbeEntries = 0;
    isolate->AddBeforeCallEnteredCallback(countMouseProbe);
    bool ok = true;
    if (type == "reset")
        source.reset();
    else {
        source.enqueueTouch(packet);
        ok = source.pumpTouch();
    }
    isolate->RemoveBeforeCallEnteredCallback(countMouseProbe);
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    se::frameTrace::executionCheckpoint("pointer-input-after");
#endif
    if (!ok) {
        source.reset();
        cc::Director::getInstance()->getPointerEvents().onThrowException();
    }
    s.rval().setString(std::to_string(ok) + "," + std::to_string(mouseProbeEntries) + "," + std::to_string(source.touchCount()));
    return true;
}
SE_BIND_FUNC(runNativePointerInput)
static bool makeNativeTouch(se::State& s) {
    auto* touch = new cc::input::Touch(43.25, -44.5, 53);
    touch->addRef();
    const bool ok = native_touch_to_se(touch, s.rval());
    touch->release();
    return ok;
}
SE_BIND_FUNC(makeNativeTouch)
static bool runNativeTouchCore(se::State& s) {
    if (s.args().size() != 1 || !s.args()[0].isObject()) return false;
    auto* touch = get_native_touch(s.args()[0].toObject());
    if (!touch) return false;
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    se::frameTrace::executionCheckpoint("touch-core-before");
#endif
    auto* isolate = v8::Isolate::GetCurrent();
    mouseProbeEntries = 0;
    isolate->AddBeforeCallEnteredCallback(countMouseProbe);
    bool valid = false;
    {
        cc::PointerEvent event;
        event.setOriginalTouch(touch);
        touch->setTouchInfo(97.5, 25.25, -26.5);
        touch->setPoint(31.125, -32.25, cc::Director::getInstance()->getFrameStartTime());
        touch->setPreviousPoint(21.25, -22.75, cc::Director::getInstance()->getFrameStartTime());
        auto* clone = touch->clone(cc::Director::getInstance()->getFrameStartTime());
        clone->addRef();
        valid = event.getOriginalTouch()->getID() == 97.5 && clone->getID() == 97.5 && clone->point()->x == 31.125;
        clone->release();
    }
    isolate->RemoveBeforeCallEnteredCallback(countMouseProbe);
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    se::frameTrace::executionCheckpoint("touch-core-after");
#endif
    s.rval().setString(std::to_string(valid) + "," + std::to_string(mouseProbeEntries));
    return true;
}
SE_BIND_FUNC(runNativeTouchCore)
static bool runNativeNodeTouchState(se::State& s) {
    cc::Node* node = nullptr;
    if (s.args().size() != 2 || !sevalue_to_native(s.args()[0], &node, nullptr) || !node || !s.args()[1].isNumber()) return false;
    const auto action = s.args()[1].toUint32();
    if (action > 3) return false;
    auto* input = node->getRuntimeEventProcessor();
    auto* claims = input->getTouchClaims();
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    se::frameTrace::executionCheckpoint("node-touch-state-before");
#endif
    auto* isolate = v8::Isolate::GetCurrent();
    mouseProbeEntries = 0;
    isolate->AddBeforeCallEnteredCallback(countMouseProbe);
    bool ok = true;
    if (action == 0)
        ok = claims->resize(0) && claims->add(61) && claims->add(62) && claims->remove(0) && claims->add(63);
    else if (action == 1) {
        auto* touch = new cc::input::Touch(4, 5, 83);
        touch->addRef();
        input->setDispatchingTouch(touch);
        touch->release();
    } else if (action == 2) {
        input->setDispatchingTouch(nullptr);
        input->setShouldHandleTouch(false);
    }
    isolate->RemoveBeforeCallEnteredCallback(countMouseProbe);
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    se::frameTrace::executionCheckpoint("node-touch-state-after");
#endif
    std::string result = std::to_string(ok) + "," + std::to_string(mouseProbeEntries) + "," + std::to_string(claims->size()) + "," + std::to_string(input->shouldHandleTouch()) + "," + std::to_string(input->getDispatchingTouch() ? input->getDispatchingTouch()->getID() : -1) + ";";
    for (const auto& entry : claims->numbers()) result += std::to_string(entry.first) + ":" + std::to_string(entry.second) + "|";
    s.rval().setString(result);
    return true;
}
SE_BIND_FUNC(runNativeNodeTouchState)
static cc::Node* retainedTouchStateNode{nullptr};
static bool retainNativeNodeTouchState(se::State& s) {
    if (s.args().empty()) {
        if (!retainedTouchStateNode) return false;
        auto* input = retainedTouchStateNode->getRuntimeEventProcessor();
        const bool clean = !input->getDispatchingTouch() && !input->shouldHandleTouch() && input->getTouchClaims()->size() == 0;
        auto* buffer = retainedTouchStateNode->_getSharedArrayBufferObject();
        s.rval().setBoolean(clean && buffer && buffer->isArrayBuffer());
        retainedTouchStateNode->release();
        retainedTouchStateNode = nullptr;
        return true;
    }
    cc::Node* node = nullptr;
    if (s.args().size() != 1 || !sevalue_to_native(s.args()[0], &node, nullptr) || !node || retainedTouchStateNode) return false;
    retainedTouchStateNode = node;
    node->addRef();
    auto* input = node->getRuntimeEventProcessor();
    if (!input->getTouchClaims()->set(0, 101)) return false;
    input->setShouldHandleTouch(true);
    auto* touch = new cc::input::Touch(4, 5, 104);
    touch->addRef();
    input->setDispatchingTouch(touch);
    touch->release();
    s.rval().setBoolean(true);
    return true;
}
SE_BIND_FUNC(retainNativeNodeTouchState)
#if defined(CC_NATIVE_WIDGET_PROBE)
struct CacheClaim {
    cc::Prefab::Cache* cache;
    bool survivesVM;
};
static std::vector<CacheClaim> cacheClaims;
struct CppPrefabClaim {
    cc::Prefab* prefab;
    bool survivesVM;
};
static std::vector<CppPrefabClaim> cppPrefabClaims;
static void releaseCppPrefabClaims() {
    for (auto& claim : cppPrefabClaims) {
        if (claim.prefab && !claim.survivesVM) {
            claim.prefab->release();
            claim.prefab = nullptr;
        }
    }
}
static bool instantiateNativePrefab(cc::Prefab* prefab, se::Value& result) {
    auto* isolate = v8::Isolate::GetCurrent();
    v8::TryCatch catcher(isolate);
    cc::NodeCloneContext graph;
    auto* node = prefab->instantiate(graph);
    if (catcher.HasCaught()) {
        if (node) node->release();
        catcher.ReThrow();
        return false;
    }
    const bool ok = !node || (graph.containsInstance(node) && nativevalue_to_se(node, result));
    if (!node)
        result.setNull();
    else
        node->release();
    return ok;
}
static void releaseCacheClaims() {
    for (auto& claim : cacheClaims) {
        if (claim.cache && !claim.survivesVM) {
            cc::Prefab::releaseCache(claim.cache);
            claim.cache = nullptr;
        }
    }
}
static bool nativePrefabPlanClaim(se::State& s) {
    if (s.args().size() != 2 || !s.args()[0].isString()) return false;
    const auto action = s.args()[0].toString();
    if (action == "nodePosition") {
        if (!s.args()[1].isObject()) return false;
        auto* wrapper = s.args()[1].toObject();
        if (wrapper->_getClass() != __jsb_cc_Node_class && wrapper->_getClass() != __jsb_cc_Scene_class) return false;
        auto* node = static_cast<cc::Node*>(wrapper->getPrivateData());
        if (!node) return false;
        s.rval().setNumber(node->getPosition().x);
        return true;
    }
    if (action == "retainCpp" || action == "retainCppAcrossVM" || action == "instantiateCppStack") {
        if (!s.args()[1].isObject() || s.args()[1].toObject()->_getClass() != __jsb_cc_Prefab_class) return false;
        auto* source = static_cast<cc::Prefab*>(s.args()[1].toObject()->getPrivateData());
        if (!source) return false;
        if (action == "instantiateCppStack") {
            cc::Prefab stack;
            stack.setData(source->getData());
            stack.setOptimizationPolicy(source->getOptimizationPolicy());
            return instantiateNativePrefab(&stack, s.rval());
        }
        auto* prefab = new cc::Prefab();
        prefab->addRef();
        prefab->setData(source->getData());
        prefab->setOptimizationPolicy(source->getOptimizationPolicy());
        s.rval().setUint32(static_cast<uint32_t>(cppPrefabClaims.size()));
        try {
            cppPrefabClaims.push_back({prefab, action == "retainCppAcrossVM"});
        } catch (...) {
            prefab->release();
            throw;
        }
        return true;
    }
    if (action == "instantiateCpp" || action == "compileCpp" || action == "cppCount" || action == "cppCache" || action == "cppNoWrapper" || action == "releaseCpp") {
        if (!s.args()[1].isNumber()) return false;
        const auto index = s.args()[1].toUint32();
        if (index >= cppPrefabClaims.size() || !cppPrefabClaims[index].prefab) return false;
        auto* prefab = cppPrefabClaims[index].prefab;
        if (action == "instantiateCpp") return instantiateNativePrefab(prefab, s.rval());
        if (action == "compileCpp") {
            v8::TryCatch catcher(v8::Isolate::GetCurrent());
            s.rval().setBoolean(prefab->compileCreateFunction());
            if (catcher.HasCaught()) {
                catcher.ReThrow();
                return false;
            }
        } else if (action == "cppCount")
            s.rval().setNumber(prefab->getInstantiationCount());
        else if (action == "cppCache")
            s.rval().setBoolean(prefab->getCache() != nullptr);
        else if (action == "cppNoWrapper")
            s.rval().setBoolean(se::NativePtrToObjectMap::findFirst(prefab) == nullptr);
        else {
            cppPrefabClaims[index].prefab = nullptr;
            prefab->release();
        }
        return true;
    }
    if (action == "prefabCache" || action == "instantiatePrefab") {
        if (!s.args()[1].isObject() || s.args()[1].toObject()->_getClass() != __jsb_cc_Prefab_class) return false;
        auto* prefab = static_cast<cc::Prefab*>(s.args()[1].toObject()->getPrivateData());
        if (!prefab) return false;
        if (action == "prefabCache") {
            auto* cache = prefab->retainCache();
            se::Value function;
            if (!s.args()[1].toObject()->getProperty("_createFunction", &function) || !function.isObject()) {
                cc::Prefab::releaseCache(cache);
                return false;
            }
            auto* expected = cc::bindings::retainNativePrefabPlan(function.toObject()->_getJSObject());
            s.rval().setBoolean(cache && cache == expected);
            cc::Prefab::releaseCache(cache);
            cc::Prefab::releaseCache(expected);
            return true;
        }
        return instantiateNativePrefab(prefab, s.rval());
    }
    if (action == "retain" || action == "retainAcrossVM") {
        if (!s.args()[1].isObject()) return false;
        auto* cache = cc::bindings::retainNativePrefabPlan(s.args()[1].toObject()->_getJSObject());
        if (!cache) return false;
        s.rval().setUint32(static_cast<uint32_t>(cacheClaims.size()));
        cacheClaims.push_back({cache, action == "retainAcrossVM"});
        return true;
    }
    if (!s.args()[1].isNumber()) return false;
    const auto index = s.args()[1].toUint32();
    if (index >= cacheClaims.size() || !cacheClaims[index].cache) return false;
    auto* cache = cacheClaims[index].cache;
    if (action == "count") {
        // Probe claims plus the creating function; Prefab graph owners are
        // counted separately so they cannot masquerade as external roots.
        s.rval().setUint32(static_cast<uint32_t>(cc::Prefab::getCacheExternalReferenceCount(cache)));
        return true;
    }
    if (action == "owners") {
        s.rval().setUint32(static_cast<uint32_t>(cc::Prefab::getCacheOwnerCount(cache)));
        return true;
    }
    if (action == "release") {
        cacheClaims[index].cache = nullptr;
        cc::Prefab::releaseCache(cache);
        return true;
    }
    if (action != "invoke") return false;
    auto* isolate = v8::Isolate::GetCurrent();
    v8::TryCatch catcher(isolate);
    v8::Local<v8::Value> result;
    if (!cc::bindings::invokeNativePrefabPlan(cache, v8::Undefined(isolate), result)) {
        if (catcher.HasCaught()) {
            catcher.ReThrow();
            return false;
        }
        s.rval().setBoolean(false);
        return true;
    }
    se::internal::jsToSeValue(isolate, result, &s.rval());
    return true;
}
SE_BIND_FUNC(nativePrefabPlanClaim)
// Raw native claims only: this probe must never hold a se::Value or JS root.
static std::vector<cc::CCObject*> ownershipClaims;
static void releaseOwnershipClaims() {
    for (auto* claim : ownershipClaims) {
        if (claim) claim->release();
    }
    ownershipClaims.clear();
}
static bool nativeOwnershipClaim(se::State& s) {
    const auto& args = s.args();
    if (args.size() != 2 || !args[0].isString()) return false;
    const auto action = args[0].toString();
    if (action == "retain") {
        if (!args[1].isObject()) return false;
        auto* wrapper = args[1].toObject();
        auto* object = static_cast<cc::CCObject*>(wrapper->getPrivateData());
        if (!object) return false;
        object->addRef();
        s.rval().setUint32(static_cast<uint32_t>(ownershipClaims.size()));
        ownershipClaims.push_back(object);
        return true;
    }
    if (!args[1].isNumber()) return false;
    const auto index = args[1].toUint32();
    if (index >= ownershipClaims.size() || !ownershipClaims[index]) return false;
    if (action == "observeRoot") {
        auto* object = ownershipClaims[index];
        auto* wrapper = se::NativePtrToObjectMap::findFirst(object);
        if (!wrapper || object->getRefCount() < 2) return false;
        const auto initial = wrapper->isRooted();
        object->release();
        const auto released = wrapper->isRooted();
        object->addRef();
        const auto retained = wrapper->isRooted();
        s.rval().setUint32((initial ? 1U : 0U) | (released ? 2U : 0U) | (retained ? 4U : 0U));
        return true;
    }
    if (action == "clearData") {
        auto* prefab = dynamic_cast<cc::Prefab*>(ownershipClaims[index]);
        if (!prefab) return false;
        prefab->setData(nullptr);
        return true;
    }
    if (action != "release") return false;
    auto* object = ownershipClaims[index];
    ownershipClaims[index] = nullptr;
    object->release();
    return true;
}
SE_BIND_FUNC(nativeOwnershipClaim)
#endif
static bool runNativeBatcher(se::State& s) {
    if (s.args().empty() || !s.args()[0].isNumber()) return false;
    auto* root = cc::Root::getInstance();
    auto* batcher = root ? root->getBatcher2D() : nullptr;
    const auto action = s.args()[0].toInt32();
    cc::Node* node = nullptr;
    if (!batcher || action < 0 || action > 2 || (action == 0 && (s.args().size() != 2 || !sevalue_to_native(s.args()[1], &node, nullptr)))) return false;
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    const char* before[]{"batcher-query-before", "batcher-sort-before", "batcher-destroy-before"};
    const char* after[]{"batcher-query-after", "batcher-sort-after", "batcher-destroy-after"};
    se::frameTrace::executionCheckpoint(before[action]);
#endif
    bool found = false;
    if (action == 0)
        found = batcher->getFirstRenderCamera(node) != nullptr;
    else if (action == 1)
        batcher->sortRootNodes();
    else
        root->destroy();
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
    se::frameTrace::executionCheckpoint(after[action]);
#endif
    s.rval().setBoolean(action != 0 || found);
    return true;
}
SE_BIND_FUNC(runNativeBatcher)
} // namespace component_perf
#include "heap-snapshot-probe.h"
#include "widget-native-probe.h"
#include "windows-fault-capture.h"
namespace component_perf {
static bool readNativeActivationDepth(se::State& s) {
    const auto* activator = cc::NodeActivator::getRuntime();
    if (!activator || !s.args().empty()) {
        return false;
    }
    s.rval().setNumber(static_cast<double>(activator->getActivationDepth()));
    return true;
}
SE_BIND_FUNC(readNativeActivationDepth)

static bool addNativeUITransform(se::State& s) {
    cc::Node* node = nullptr;
    if (s.args().size() != 1 || !sevalue_to_native(s.args()[0], &node, nullptr) || !node) return false;
    s.rval().setBoolean(node->addComponent<cc::UITransform>() != nullptr);
    return true;
}
SE_BIND_FUNC(addNativeUITransform)

static bool probeTextureDescriptorCache(se::State &s) {
    const auto &args = s.args();
    cc::TextureBase *texture = nullptr;
    return args.size() == 2 && sevalue_to_native(args[0], &texture, nullptr) && texture &&
           args[1].isObject() && args[1].toObject()->isFunction() &&
           cc::TextureDescriptorCacheProbe::run(*texture, args[1].toObject(), s.rval());
}
SE_BIND_FUNC(probeTextureDescriptorCache)

static bool probeOwnedImageMipmaps(se::State &s) {
    const uint8_t bytes[]{11, 22, 33, 44, 55, 66, 77, 88};
    auto *data = static_cast<uint8_t *>(std::malloc(sizeof(bytes)));
    if (!data) return false;
    std::memcpy(data, bytes, sizeof(bytes));
    cc::JSBNativeDataHolder holder(data, sizeof(bytes));
    cc::IntrusivePtr<cc::ImageAsset> image(ccnew cc::ImageAsset());
    image->setWidth(4);
    image->setHeight(2);
    image->setPixels(holder.getPixels());
    image->setMipmapLevelDataSize({4, 2, 2});
    const auto top = image->extractMipmap0();
    const auto levels = image->extractMipmaps();
    if (!top || levels.size() != 3 || top->getData() != data || levels[2]->getData() != data + 6) return false;
    holder.destroy();
    if (holder.getPixels() || image->getData() != data || !image->destroyImmediate() || image->getData()) return false;
    image = nullptr;
    if (std::memcmp(top->getData(), bytes, 4) || std::memcmp(levels[1]->getData(), bytes + 4, 2) ||
        std::memcmp(levels[2]->getData(), bytes + 6, 2)) return false;
    if (!top->destroyImmediate() || top->getData() || std::memcmp(levels[0]->getData(), bytes, 4)) return false;
    levels[0]->setMipmapLevelDataSize({9});
    if (!levels[0]->extractMipmaps().empty() || levels[0]->extractMipmap0()) return false;

    cc::IntrusivePtr<cc::Texture2D> texture(ccnew cc::Texture2D());
    cc::IntrusivePtr<cc::TextureCube> cube(ccnew cc::TextureCube());
    const auto &level = levels[1];
    texture->syncMipmapsForJS({level});
    const cc::ITextureCubeMipmap faces{level, level, level, level, level, level};
    cube->setMipmapsForJS({faces});
    if (!texture->destroyImmediate() || !cube->destroyImmediate() ||
        !texture->getMipmaps().empty() || !cube->getMipmaps().empty() || !level->isValid()) return false;
    s.rval().setBoolean(true);
    return true;
}
SE_BIND_FUNC(probeOwnedImageMipmaps)

static bool registerProbe(se::Object* global) {
    if (!global->defineFunction("probeOwnedImageMipmaps", _SE(probeOwnedImageMipmaps))) return false;
    if (!global->defineFunction("probeTextureDescriptorCache", _SE(probeTextureDescriptorCache))) return false;
    if (!global->defineFunction("addNativeUITransform", _SE(addNativeUITransform))) return false;
    if (!global->defineFunction("readNativeActivationDepth", _SE(readNativeActivationDepth))) return false;
    if (!global->defineFunction("saveNativeHeapSnapshot", _SE(saveNativeHeapSnapshot))) return false;
    if (!global->defineFunction("pumpNativeFrameTasks", _SE(pumpNativeFrameTasks))) return false;
    if (!global->defineFunction("countNativePooledModels", _SE(countNativePooledModels))) return false;
#if defined(CC_NATIVE_WIDGET_PROBE)
    se::ScriptEngine::getInstance()->addBeforeCleanupHook(releaseWidgetNativeProbe);
    se::ScriptEngine::getInstance()->addBeforeCleanupHook(releaseOwnershipClaims);
    se::ScriptEngine::getInstance()->addBeforeCleanupHook(releaseCacheClaims);
    se::ScriptEngine::getInstance()->addBeforeCleanupHook(releaseCppPrefabClaims);
#endif
    return global->defineFunction("beginComponentPerf", _SE(beginWindow)) && global->defineFunction("endComponentPerf", _SE(endWindow)) && global->defineFunction("dispatchNativeNodeEvent", _SE(dispatchNativeNodeEvent)) && global->defineFunction("mutateNativeNodeTransform", _SE(mutateNativeNodeTransform)) && global->defineFunction("dispatchNativeNodeSignals", _SE(dispatchNativeNodeSignals)) && global->defineFunction("runNativeSystems", _SE(runNativeSystems)) && global->defineFunction("isNativeSchedulerSystem", _SE(isNativeSchedulerSystem)) && global->defineFunction("probeNativeProperty", _SE(probeNativeProperty)) && global->defineFunction("probeNativeObjectOps", _SE(probeNativeObjectOps)) && global->defineFunction("readNativeChildOrder", _SE(readNativeChildOrder)) && global->defineFunction("setNativeUIOrder", _SE(setNativeUIOrder)) && global->defineFunction("readNativeRenderState", _SE(readNativeRenderState)) && global->defineFunction("mutateNativeUILayout", _SE(mutateNativeUILayout)) && global->defineFunction("runNativeFrameMaintenance", _SE(runNativeFrameMaintenance)) && global->defineFunction("runNativeInputFrame", _SE(runNativeInputFrame)) && global->defineFunction("runNativePointerCache", _SE(runNativePointerCache)) && global->defineFunction("runNativePointerIngress", _SE(runNativePointerIngress)) && global->defineFunction("runNativePointerCallback", _SE(runNativePointerCallback)) && global->defineFunction("inspectNativeCallbacks", _SE(inspectNativeCallbacks))
#if defined(RECORD_JSB_INVOKING) && defined(_WIN32)
           && global->defineFunction("runNativePointerOS", _SE(runNativePointerOS))
           && global->defineFunction("scheduleDesktopAction", _SE(scheduleDesktopAction))
#endif
           && global->defineFunction("runNativeNodeMouse", _SE(runNativeNodeMouse)) && global->defineFunction("runNativeInputDispatch", _SE(runNativeInputDispatch)) && global->defineFunction("runNativeNodeTouch", _SE(runNativeNodeTouch)) && global->defineFunction("runNativePointerInput", _SE(runNativePointerInput)) && global->defineFunction("makeNativeTouch", _SE(makeNativeTouch)) && global->defineFunction("runNativeTouchCore", _SE(runNativeTouchCore)) && global->defineFunction("runNativeNodeTouchState", _SE(runNativeNodeTouchState)) && global->defineFunction("retainNativeNodeTouchState", _SE(retainNativeNodeTouchState)) && global->defineFunction("runNativeBatcher", _SE(runNativeBatcher))
#if defined(CC_NATIVE_WIDGET_PROBE)
           && global->defineFunction("runNativeWidgetOperations", _SE(runNativeWidgetOperations)) && global->defineFunction("nativeNodeShellProbe", _SE(nativeNodeShellProbe)) && global->defineFunction("nativeOwnershipClaim", _SE(nativeOwnershipClaim)) && global->defineFunction("nativePrefabPlanClaim", _SE(nativePrefabPlanClaim))
#endif
        ;
}
} // namespace component_perf
static void installComponentPerfProbe() {
    poc_fault::install();
    se::ScriptEngine::getInstance()->addPermanentRegisterCallback(component_perf::registerProbe);
}
