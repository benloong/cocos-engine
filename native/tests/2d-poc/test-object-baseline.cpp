/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include <cstdio>
#include "base/Ptr.h"
#include "core/data/DeferredDestroy.h"
#include "core/data/Object.h"

int cocos_main(int, const char **) { return 0; }

namespace {
class Probe final : public cc::CCObject {
public:
    explicit Probe(bool *released = nullptr) : CCObject("retained-name"), _released(released) {}
    ~Probe() override {
        if (_released) *_released = true;
    }
    void destruct() override {
        ++destructCalls;
        CCObject::destruct();
    }
    bool preResult{true};
    unsigned preCalls{0};
    unsigned destructCalls{0};

protected:
    bool onPreDestroy() override {
        ++preCalls;
        return preResult;
    }

private:
    bool *_released;
};
const char *json(bool value) { return value ? "true" : "false"; }
} // namespace

int main() {
    // Link the current real engine, without initializing a script engine.
    cc::deferred::install(nullptr);
    cc::deferred::flush();
    bool released = false;
    cc::IntrusivePtr<Probe> object(new Probe(&released));
    const bool first = object->destroy();
    const bool repeated = object->destroy();
    const bool pendingValid = object->isValid();
    const bool pendingStrict = cc::isObjectValid(object.get(), true);
    cc::deferred::flush();
    const bool after = object->destroy();
    const bool requestPassed = first && !repeated && pendingValid && !pendingStrict && !after &&
                               !object->isValid() && object->preCalls == 1 && object->destructCalls == 1 &&
                               object->_name.empty() && !released;
    std::printf("R1_CORE_LIFECYCLE {\"case\":\"core-request\",\"first\":%s,\"repeat\":%s,\"pendingValid\":%s,\"pendingStrictValid\":%s,\"after\":%s,\"valid\":%s,\"preCalls\":%u,\"destructCalls\":%u,\"nameCleared\":%s,\"physicallyReleased\":%s}\n",
                json(first), json(repeated), json(pendingValid), json(pendingStrict), json(after), json(object->isValid()),
                object->preCalls, object->destructCalls, json(object->_name.empty()), json(released));
    object.reset();
    std::printf("R1_CORE_LIFECYCLE {\"case\":\"core-external-reference\",\"releasedAfterLastReference\":%s}\n", json(released));

    cc::IntrusivePtr<Probe> failed(new Probe());
    failed->preResult = false;
    failed->destroyImmediate();
    const bool failurePassed = failed->isValid() && failed->preCalls == 1 && failed->destructCalls == 0 &&
                               failed->_name == "retained-name";
    std::printf("R1_CORE_LIFECYCLE {\"case\":\"core-pre-false\",\"valid\":%s,\"preCalls\":%u,\"destructCalls\":%u}\n",
                json(failed->isValid()), failed->preCalls, failed->destructCalls);

    cc::IntrusivePtr<Probe> queued(new Probe());
    queued->destroy();
    queued->destroyImmediate();
    cc::deferred::flush();
    std::printf("R1_CORE_LIFECYCLE {\"case\":\"core-immediate-queued\",\"valid\":%s,\"preCalls\":%u}\n",
                json(queued->isValid()), queued->preCalls);
    cc::IntrusivePtr<Probe> scriptOwned(new Probe());
    scriptOwned->_objFlags |= cc::CCObject::Flags::TO_DESTROY;
    const bool legacyPassed = scriptOwned->destroy() && cc::deferred::flush() && scriptOwned->isValid() &&
                              scriptOwned->getRefCount() == 1 && scriptOwned->destroyImmediate() &&
                              !scriptOwned->destroy() && scriptOwned->destructCalls == 1;
    return requestPassed && released && failurePassed && !queued->isValid() && queued->preCalls == 1 &&
                   queued->destructCalls == 1 && legacyPassed
               ? 0
               : 1;
}
