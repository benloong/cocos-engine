/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "core/input/Touch.h"
#include "core/input/PointerEvent.h"
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <limits>
int cocos_main(int, const char**) { return 0; }
namespace { void check(bool value, const char* message) { if (!value) { std::fprintf(stderr, "%s\n", message); std::abort(); } } }
int main() {
    auto* touch = new cc::input::Touch(16777217.25, -3.5, 9007199254740991.0); touch->addRef();
    check(touch->point()->x == 16777217.25 && touch->getID() == 9007199254740991.0, "touch precision");
    check(touch->previousPoint()->x == 0 && touch->startPoint()->x == 16777217.25 && touch->getLastModified() == 0, "initial touch history");
    auto* first = touch->point(); first->addRef();
    touch->setTouchInfo(42, 8.25, 9.75);
    check(touch->previousPoint() == first && touch->startPoint() != first && touch->startPoint()->x == 16777217.25, "point alias/history identity");
    first->x = 17; check(touch->previousPoint()->x == 17 && touch->point()->x == 8.25, "retained historical point mutation");
    touch->setPoint(21, 22, 123.5); touch->setPreviousPoint(19, 20, 124.5);
    check(first->getRefCount() == 1 && first->x == 17 && touch->getLastModified() == 124.5, "detached point lifetime");
    first->release();
    auto* cloned = touch->clone(200); cloned->addRef();
    check(cloned->getID() == 42 && cloned->point()->x == 21 && cloned->previousPoint()->y == 20
        && cloned->startPoint()->x == 16777217.25 && cloned->getLastModified() == 200, "native clone");
    cloned->setPoint(7, 8, 201); check(touch->point()->x == 21, "clone must own independent points"); cloned->release();
    const auto nan = std::numeric_limits<double>::quiet_NaN();
    touch->setTouchInfo(43, nan, -0.0); check(touch->point()->x == 0 && !std::signbit(touch->point()->y), "setTouchInfo normalization");
    touch->setPoint(nan, 3, 210); touch->setPreviousPoint(nan, 2, 211);
    cloned = touch->clone(212); cloned->addRef();
    check(cloned->point()->x == 0 && cloned->previousPoint()->x == 0, "clone point normalization"); cloned->release();
    {
        cc::PointerEvent event; event.setOriginalTouch(touch);
        check(touch->getRefCount() == 2, "event must own original touch");
        touch->release();
        event.getOriginalTouch()->setTouchInfo(99, 1, 2);
        check(event.getOriginalTouch()->getID() == 99, "captured original touch ID remains live");
        event.setOriginalTouch(event.getOriginalTouch()); check(event.getOriginalTouch()->getRefCount() == 1, "self assignment");
    }
    std::puts("NATIVE_TOUCH_STATE_OK noVM=true");
}
