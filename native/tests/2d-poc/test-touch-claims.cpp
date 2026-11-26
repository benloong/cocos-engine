/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "core/input/TouchClaims.h"
#include "core/input/Touch.h"
#include "core/scene-graph/Node.h"
#include "core/scene-graph/NodeEventProcessor.h"
#include <cstdio>
#include <cstdlib>
#include <limits>
int cocos_main(int, const char**) { return 0; }
namespace { void check(bool value, const char* message) { if (!value) { std::fprintf(stderr, "%s\n", message); std::abort(); } } }
int main() {
    cc::input::TouchClaims* retained = nullptr;
    cc::input::TouchPoint* retainedPoint = nullptr;
    {
        cc::Node node("native touch state"); auto* state = node.getRuntimeEventProcessor();
        retained = state->getTouchClaims(); retained->addRef();
        check(retained == state->getTouchClaims() && retained->size() == 0, "node must own one claims object");
        check(retained->add(41) && retained->add(41) && retained->add(-0.0), "duplicates and signed zero");
        uint32_t index = 99; check(retained->find(41, index) && index == 0, "first strict numeric match");
        check(retained->remove(index) && retained->find(41, index) && index == 0 && retained->size() == 2, "stable removal");
        check(retained->resize(1000000000) && retained->set(999999999, 73) && retained->find(73, index) && index == 999999999, "sparse lengths must not allocate dense storage");
        check(retained->erase(0) && !retained->find(41, index) && retained->size() == 1000000000, "hole preserves length");
        check(retained->remove(7) && retained->find(73, index) && index == 999999998, "sparse stable shift");
        check(retained->resize(2) && !retained->find(73, index) && retained->find(0, index), "truncate and signed-zero identity");
        retained->publish = [](auto&, const auto&) { return false; };
        check(!retained->resize(0) && retained->size() == 2 && !retained->set(8, 81) && !retained->find(81, index), "failed view publication must not commit data");
        retained->publish = nullptr;
        check(retained->resize(0) && retained->add(std::numeric_limits<double>::quiet_NaN()) && !retained->find(std::numeric_limits<double>::quiet_NaN(), index), "NaN does not strictly match itself");
        auto* touch = new cc::input::Touch(1, 2, 53); touch->addRef();
        state->setDispatchingTouch(touch); state->setDispatchingTouch(touch);
        check(touch->getRefCount() == 2 && state->getDispatchingTouch() == touch, "active touch owns exactly one reference");
        retainedPoint = touch->point(); retainedPoint->addRef(); touch->release();
        state->setShouldHandleTouch(true); check(state->shouldHandleTouch(), "native touch eligibility");
    }
    check(retained->getRefCount() == 1 && retained->size() == 1, "claim view can outlive its node"); retained->release();
    check(retainedPoint->getRefCount() == 1 && retainedPoint->x == 1, "node destruction releases active touch"); retainedPoint->release();
    std::puts("NATIVE_TOUCH_CLAIMS_OK noVM=true");
}
