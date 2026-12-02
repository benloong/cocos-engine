/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "base/Config.h"
#include "bindings/manual/NativeFrameTasks.h"
#include "bindings/jswrapper/config.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
#include <chrono>
#include <map>
#include <vector>
#include "base/RefCounted.h"
#include "bindings/jswrapper/SeApi.h"
#include "bindings/jswrapper/v8/Utils.h"
#include "core/Director.h"

namespace cc::frameTasks {
namespace {
struct Task final : RefCounted {
    se::Value callback;
    se::ValueArray arguments;
    double start{0};
    double delay{0};
    bool repeat{false};
    bool nativeFrame{false};
};
std::map<uint64_t, Task *> timers;
std::map<uint64_t, Task *> animationFrames;
uint64_t timerHandle{0};
uint64_t frameHandle{0};
bool installed{false};

double now() {
    return static_cast<double>(std::chrono::duration_cast<std::chrono::microseconds>(
        std::chrono::steady_clock::now() - se::ScriptEngine::getInstance()->getStartTime()).count()) * 0.001;
}

se::Value retain(v8::Local<v8::Value> value) {
    se::Value converted;
    se::internal::jsToSeValue(v8::Isolate::GetCurrent(), value, &converted);
    if (!converted.isObject()) return converted;
    se::Value rooted;
    rooted.setObject(converted.toObject(), true);
    return rooted;
}

void cancel(std::map<uint64_t, Task *> &queue, uint64_t handle) {
    auto found = queue.find(handle);
    if (found == queue.end()) return;
    auto *task = found->second;
    queue.erase(found);
    task->release();
}

void requestTimer(const v8::FunctionCallbackInfo<v8::Value> &args, bool repeat) {
    JsbInvokeScope("nativeSetTimer");
    auto *isolate = args.GetIsolate();
    if (args.Length() == 0 || !args[0]->BooleanValue(isolate)) {
        args.GetReturnValue().Set(0);
        return;
    }
    double delay = 0;
    if (args.Length() > 1) {
        auto value = args[1]->NumberValue(isolate->GetCurrentContext());
        if (value.IsNothing()) return;
        delay = value.FromJust();
    }
    auto *task = new Task();
    task->addRef();
    task->callback = retain(args[0]);
    task->start = now();
    task->delay = delay;
    task->repeat = repeat;
    for (int i = 2; i < args.Length(); ++i) task->arguments.push_back(retain(args[i]));
    timers.emplace(++timerHandle, task);
    args.GetReturnValue().Set(static_cast<double>(timerHandle));
}
void setTimeout(const v8::FunctionCallbackInfo<v8::Value> &args) { requestTimer(args, false); }
void setInterval(const v8::FunctionCallbackInfo<v8::Value> &args) { requestTimer(args, true); }
void clearTimer(const v8::FunctionCallbackInfo<v8::Value> &args) {
    JsbInvokeScope("nativeClearTimer");
    if (args.Length() == 0) return;
    auto value = args[0]->IntegerValue(args.GetIsolate()->GetCurrentContext());
    if (value.IsJust() && value.FromJust() > 0) cancel(timers, static_cast<uint64_t>(value.FromJust()));
}
void requestFrame(const v8::FunctionCallbackInfo<v8::Value> &args) {
    JsbInvokeScope("nativeRequestAnimationFrame");
    auto *task = new Task();
    task->addRef();
    if (args.Length()) task->callback = retain(args[0]);
    animationFrames.emplace(++frameHandle, task);
    args.GetReturnValue().Set(static_cast<double>(frameHandle));
}
void cancelFrame(const v8::FunctionCallbackInfo<v8::Value> &args) {
    JsbInvokeScope("nativeCancelAnimationFrame");
    if (args.Length() == 0) return;
    auto value = args[0]->IntegerValue(args.GetIsolate()->GetCurrentContext());
    if (value.IsJust() && value.FromJust() > 0) cancel(animationFrames, static_cast<uint64_t>(value.FromJust()));
}

bool invoke(Task *task, bool frame, double timestamp) {
    if (task->nativeFrame) {
        Director::getInstance()->tickFromEngine(now());
        return true;
    }
    if (frame) {
        if (!task->callback.isObject() || !task->callback.toObject()->isFunction()) return true;
        const se::Value value(timestamp);
        return task->callback.toObject()->call(&value, 1, nullptr);
    }
    if (task->callback.isString()) {
        se::Value constructor;
        se::Value function;
        auto *global = se::ScriptEngine::getInstance()->getGlobalObject();
        if (!global->getProperty("Function", &constructor) || !constructor.isObject() ||
            !constructor.toObject()->call({task->callback}, nullptr, &function) || !function.isObject()) return false;
        return function.toObject()->call(se::EmptyValueArray, nullptr);
    }
    if (!task->callback.isObject() || !task->callback.toObject()->isFunction()) return true;
    return task->callback.toObject()->call(task->arguments, nullptr);
}

bool drain(std::map<uint64_t, Task *> &queue, bool frame, double timestamp) {
    std::vector<uint64_t> pending;
    pending.reserve(queue.size());
    for (const auto &entry : queue) pending.push_back(entry.first);
    for (const auto handle : pending) {
        auto found = queue.find(handle);
        if (found == queue.end()) continue;
        auto *task = found->second;
        if (!frame && !(timestamp - task->start >= task->delay)) continue;
        task->addRef(); // Callbacks may cancel themselves and modify both queues.
        if (!frame && task->repeat) task->start = timestamp;
        else cancel(queue, handle);
        const bool ok = invoke(task, frame, timestamp);
        task->release();
        if (!ok) return false;
    }
    return true;
}
} // namespace

bool install() {
    if (installed) return true;
    se::AutoHandleScope scope;
    auto *global = se::ScriptEngine::getInstance()->getGlobalObject();
    se::Value jsb;
    se::Value window;
    if (!global->getProperty("jsb", &jsb) || !jsb.isObject() ||
        !jsb.toObject()->getProperty("window", &window) || !window.isObject()) return false;
    for (auto *target : {global, window.toObject()}) {
        if (!target->defineFunction("setTimeout", setTimeout) ||
            !target->defineFunction("setInterval", setInterval) ||
            !target->defineFunction("clearTimeout", clearTimer) ||
            !target->defineFunction("clearInterval", clearTimer) ||
            !target->defineFunction("requestAnimationFrame", requestFrame) ||
            !target->defineFunction("cancelAnimationFrame", cancelFrame)) return false;
    }
    installed = true;
    Director::getInstance()->setFrameDriver({requestNativeFrame, cancelAnimationFrame, adoptAnimationFrame});
    se::ScriptEngine::getInstance()->addBeforeCleanupHook(shutdown);
    return true;
}
bool isInstalled() { return installed; }
bool pump(double timestamp) {
    return drain(timers, false, timestamp) && drain(animationFrames, true, timestamp);
}
bool adoptAnimationFrame(uint64_t handle) {
    auto found = animationFrames.find(handle);
    if (found == animationFrames.end()) return false;
    found->second->nativeFrame = true;
    found->second->callback.setUndefined();
    return true;
}
uint64_t requestNativeFrame() {
    auto *task = new Task();
    task->addRef();
    task->nativeFrame = true;
    animationFrames.emplace(++frameHandle, task);
    return frameHandle;
}
void cancelAnimationFrame(uint64_t handle) { cancel(animationFrames, handle); }
void shutdown() {
    Director::getInstance()->setFrameDriver({});
    for (auto *queue : {&timers, &animationFrames}) {
        for (const auto &entry : *queue) entry.second->release();
        queue->clear();
    }
    installed = false;
    timerHandle = frameHandle = 0;
}
} // namespace cc::frameTasks
#else
namespace cc::frameTasks {
bool install() { return false; }
bool isInstalled() { return false; }
bool pump(double) { return false; }
bool adoptAnimationFrame(uint64_t) { return false; }
uint64_t requestNativeFrame() { return 0; }
void cancelAnimationFrame(uint64_t) {}
void shutdown() {}
}
#endif
