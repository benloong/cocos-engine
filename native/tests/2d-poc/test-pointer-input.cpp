/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "core/input/PointerInput.h"
#include <cstdio>
#include <cstdlib>
#include <functional>
#include <cmath>
#include <limits>
#include <string>

int cocos_main(int, const char**) { return 0; }
namespace {
using Input = cc::input::PointerInput;
Input::Environment settings;
std::function<bool(cc::PointerEvent&)> received;
std::function<bool(cc::PointerEvent&)> sourceReceived, simulatedBatch;
std::vector<std::pair<size_t, bool>> observed;
void tableChanged(Input& source) { observed.emplace_back(source.touchCount(), source.inTouchBatch()); }
bool environment(uint32_t id, Input::Environment& result) { result = settings; return id == 1 || id == 2; }
bool deliver(cc::PointerEvent& event) { return received(event); }
bool sourceDeliver(cc::PointerEvent& event) { return sourceReceived(event); }
bool batchDeliver(cc::PointerEvent& event) { return simulatedBatch(event); }
void check(bool result, const char* message) { if (!result) { std::fprintf(stderr, "%s\n", message); std::abort(); } }
Input::MousePacket mouse(Input::MouseType type) {
    Input::MousePacket result; result.type = type; result.windowId = 1; result.x = 12.5; result.y = 8.25;
    result.deltaX = 2.5; result.deltaY = -3.5; result.button = 2; result.wheelX = 1; result.wheelY = -2; return result;
}
}
int main() {
    {
        cc::PointerEvent lists; auto* a = new cc::input::Touch(1, 2, 1); auto* b = new cc::input::Touch(3, 4, 2);
        lists.setTouchLists({a}, {b}); lists.setTouchLists(lists.allTouches(), lists.changedTouches());
        check(lists.changedTouches()[0] == b && lists.allTouches()[0] == a && a->getRefCount() == 1 && b->getRefCount() == 1, "list replacement aliases and ownership");
    }
    Input input; input.configure(environment, deliver);
    input.setTouchTableObserver(tableChanged);
    settings.height = 120; settings.pixelRatio = 2; settings.frameTime = 41; settings.now = 41;
    std::string trace;
    received = [&](auto& event) {
        trace += event.type + ";";
        if (event.type == "mouse-leave-window" || event.type == "mouse-enter-window") {
            check(event.windowId == 0 && event.button == -1 && event.x == 0, "window transition defaults"); return true;
        }
        check(event.x == 25 && event.y == 103.5 && event.windowId == 1, "native DPR/window conversion");
        if (event.type == "mouse-down") check(event.previousX == 0 && event.previousY == 0 && event.button == 2, "mouse down initial state");
        else check(event.previousX == 25 && event.previousY == 103.5, "previous mouse position");
        if (event.type == "mouse-wheel") check(event.scrollX == 120 && event.scrollY == -240 && event.movementX == 0 && event.movementY == 0, "wheel factors/delta");
        else check(event.movementX == 5 && event.movementY == -7, "mouse movement ratio");
        return true;
    };
    for (auto type : {Input::MouseType::DOWN, Input::MouseType::MOVE, Input::MouseType::UP, Input::MouseType::WHEEL, Input::MouseType::LEAVE, Input::MouseType::ENTER}) input.enqueueMouse(mouse(type));
    check(input.pumpMouse() && input.mouseQueueSize() == 0 && trace == "mouse-down;mouse-move;mouse-up;mouse-wheel;mouse-leave-window;mouse-enter-window;", "native mouse batch order");
    received = [&](auto& event) { check(event.button == -1, "unpressed move missing button"); return true; };
    input.enqueueMouse(mouse(Input::MouseType::MOVE)); check(input.pumpMouse(), "unpressed move");
    {
        // The cache consumer dispatches an already copied packet directly;
        // platform queue ownership and the shared mouse state stay intact.
        size_t directCalls = 0;
        received = [&](auto& event) { ++directCalls; check(event.button == (event.type == "mouse-up" ? 2 : -1), "direct and queued mouse state"); return true; };
        input.enqueueMouse(mouse(Input::MouseType::MOVE));
        check(input.dispatchMouse(mouse(Input::MouseType::UP)) && directCalls == 1 && input.mouseQueueSize() == 1, "direct mouse drained platform queue");
        check(input.pumpMouse() && directCalls == 2 && input.mouseQueueSize() == 0, "queued mouse after direct packet");
    }
    settings.simulateMouseTouch = true; trace.clear(); input.reset();
    received = [&](auto& event) {
        trace += event.type + ";";
        if (event.device == cc::PointerEvent::Device::TOUCH) {
            check(event.hasTouchLists() && event.changedTouches().size() == 1 && event.getTouch() == event.changedTouches()[0]
                && event.getTouch()->getID() == 0 && !event.simulate && !event.bubbles, "mouse synthetic touch payload");
            check(event.allTouches().size() == (event.type == "touch-end" ? 0 : 1), "simulation allTouches");
        }
        return true;
    };
    for (auto type : {Input::MouseType::DOWN, Input::MouseType::MOVE, Input::MouseType::UP}) input.enqueueMouse(mouse(type));
    check(input.pumpMouse() && trace == "touch-start;mouse-down;touch-move;mouse-move;touch-end;mouse-up;" && input.touchCount() == 0, "mouse simulation order and release");
    settings.simulateMouseTouch = false; input.reset();
    cc::input::Touch* first = nullptr; size_t callbacks = 0;
    received = [&](auto& event) {
        check(event.changedTouches().size() == 2 && event.allTouches().size() == 2, "multi touch arrays");
        check(event.changedTouches()[0]->point()->x == 20 && event.changedTouches()[1]->point()->y == 40, "all contacts updated before delivery");
        check(!event.propagationStopped && !event.propagationImmediateStopped, "propagation reset between changed touches");
        if (!callbacks++) { first = event.getTouch(); first->addRef(); event.propagationStopped = event.propagationImmediateStopped = true; event.type = "custom-type"; }
        else check(event.type == "custom-type", "type mutations survive later changed-touch iteration");
        return true;
    };
    Input::TouchPacket begin{Input::TouchType::START, {{1, 10, 20}, {2, 30, 40}}, 1}; input.enqueueTouch(begin);
    begin.contacts[0].x = 100; check(input.pumpTouch() && callbacks == 2 && input.getTouch(1) == first && input.touchCount() == 2, "platform packet copy and touch ownership");
    received = [&](auto& event) {
        check(event.getTouch() == first && first->previousPoint()->x == 20 && first->point()->x == 30
            && first->startPoint()->x == 20 && first->getLastModified() == 52, "touch history/identity/frame time"); return true;
    };
    settings.frameTime = 52; input.enqueueTouch({Input::TouchType::MOVE, {{1, 15, 25}}, 1}); check(input.pumpTouch(), "touch update");
    received = [&](auto& event) { check(event.allTouches().empty() && input.touchCount() == 0, "end releases map before callbacks"); return true; };
    input.enqueueTouch({Input::TouchType::END, {{1, 15, 25}, {2, 30, 40}}, 1}); check(input.pumpTouch() && first->getRefCount() == 1, "event list release"); first->release();
    check(observed.size() >= 3 && observed[observed.size() - 2] == std::make_pair(size_t(0), true)
        && observed.back() == std::make_pair(size_t(0), false), "released peers must remain within the active batch until its final boundary");
    input.reset(); callbacks = 0;
    received = [&](auto& event) {
        ++callbacks; check(event.changedTouches().size() == 2 && event.changedTouches()[0] == event.changedTouches()[1]
            && event.getTouch()->point()->x == 6 && event.getTouch()->previousPoint()->x == 2, "duplicate ID aliases and final coordinates"); return true;
    };
    input.enqueueTouch({Input::TouchType::START, {{3, 1, 2}, {3, 3, 4}}, 1}); check(input.pumpTouch() && callbacks == 2 && input.touchCount() == 1, "duplicate native touch batch");
    input.reset(); received = [](auto&) { return true; };
    for (int i = 0; i < 8; ++i) check(input.getOrCreateTouch(i, i, i, settings), "initial touch capacity");
    check(!input.getOrCreateTouch(9, 0, 0, settings), "max touch admission");
    settings.now = 10000; check(!input.getOrCreateTouch(9, 0, 0, settings) && input.touchCount() == 0, "legacy timeout rejection after pruning");
    check(input.getOrCreateTouch(9, 0, 0, settings), "retry after timeout pruning");
    input.reset(); settings.now = 41;
    for (int i = 0; i < 8; ++i) input.getOrCreateTouch(i, 0, 0, settings);
    input.getTouch(0)->setTouchInfo(99, 0, 0); settings.now = 10000;
    check(!input.getOrCreateTouch(9, 0, 0, settings) && input.touchCount() == 1 && input.getTouch(0), "expiry uses the touch live ID rather than its map key");
    input.reset(); const auto nan = std::numeric_limits<double>::quiet_NaN();
    auto* nanTouch = input.getOrCreateTouch(nan, 0, 0, settings);
    check(nanTouch && input.getOrCreateTouch(nan, 1, 2, settings) == nanTouch && input.touchCount() == 1, "Map SameValueZero NaN keys");
    input.releaseTouch(nan); check(input.touchCount() == 0, "NaN release key");
    auto* numeric = input.getOrCreateTouch(11, nan, -0.0, settings);
    check(numeric->point()->x == 0 && !std::signbit(numeric->point()->y), "numeric touch update normalizes NaN and signed zero");
    input.reset();
    // Failed conversion/delivery keeps the original cache; successful cache
    // clear drops appended entries after the captured count, as PAL did.
    settings.now = 41; received = [](auto&) { return false; };
    input.enqueueMouse(mouse(Input::MouseType::DOWN)); check(!input.pumpMouse() && input.mouseQueueSize() == 1, "failure must preserve cache");
    received = [&](auto&) { input.enqueueMouse(mouse(Input::MouseType::UP)); return true; };
    check(input.pumpMouse() && input.mouseQueueSize() == 0, "new events after snapshot are cleared with successful batch");
    received = [&](auto&) { input.reset(); return true; };
    input.enqueueMouse(mouse(Input::MouseType::MOVE)); input.enqueueMouse(mouse(Input::MouseType::MOVE));
    check(!input.pumpMouse() && !input.mouseQueueSize(), "reentrant reset must not index cleared storage");
    // PAL forEach captures the active count but reads retained slots live.
    // An inner successful drain clears length without destroying the pool.
    input.reset(); settings.simulateMouseTouch = false; size_t depth = 0; callbacks = 0;
    received = [&](auto&) {
        ++callbacks;
        if (depth == 0) { ++depth; check(input.pumpMouse(), "nested pool drain"); --depth; depth = 2; }
        return true;
    };
    input.enqueueMouse(mouse(Input::MouseType::DOWN)); input.enqueueMouse(mouse(Input::MouseType::UP));
    check(input.pumpMouse() && callbacks == 4 && input.mouseQueueSize() == 0 && input.mouseCache().capacity() == 2,
          "outer snapshot must survive successful nested cache clear");
    auto replacement = mouse(Input::MouseType::MOVE); replacement.x = 71;
    check(input.enqueueMouse(replacement) && input.mouseCache().at(0)->x == 71 && input.mouseCache().capacity() == 2,
          "next producer must reuse the first retained slot");
    input.reset(); Input::TouchPacket contact{Input::TouchType::START, {{81, 11, 13, 17, 19, true, true}}, 1};
    check(input.enqueueTouch(contact), "native touch producer"); contact.contacts[0].x = 99;
    check(input.touchCache().at(0)->contacts[0].x == 11 && input.touchCache().at(0)->contacts[0].pageY == 19,
          "producer pool must own contact values independently of caller storage");
    input.touchCache().clear(); input.touchCache().setLength(2);
    check(!input.enqueueTouch(contact) && input.touchQueueSize() == 2 && input.touchCache().capacity() == 1,
          "an opaque length gap must be rejected without filling a missing slot");
    input.reset(); check(!input.touchCache().capacity() && !input.mouseCache().capacity(), "VM reset releases retained pools");
    {
        Input source; source.configure(environment, deliver, nullptr, sourceDeliver);
        settings.simulateMouseTouch = true; size_t sourceCalls = 0, batches = 0;
        received = [](auto&) { check(false, "source hook must select input delivery explicitly"); return false; };
        simulatedBatch = [&](auto& event) {
            ++batches; check(event.type == "touch-start" && event.changedTouches().size() == 1 && !event.getTouch()
                && source.touchCount() == 1 && source.inTouchBatch(), "simulation arrives as one owned batch before per-touch selection"); return true;
        };
        sourceReceived = [&](auto& event) {
            ++sourceCalls;
            check(event.type == "mouse-down" && event.x == 25 && event.y == 103.5 && source.mouseState().pressed
                && !source.mouseState().simulateMove, "source conversion precedes default mouse callback state");
            return source.simulateTouch(event, settings, batchDeliver);
        };
        source.enqueueMouse(mouse(Input::MouseType::DOWN));
        check(source.pumpMouse() && sourceCalls == 1 && batches == 1 && !source.mouseState().simulateMove, "source must not trigger duplicate automatic simulation");
        source.reset(); settings.simulateMouseTouch = false;
        sourceReceived = [&](auto& event) {
            ++sourceCalls;
            check(event.changedTouches().size() == 2 && !event.getTouch() && source.inTouchBatch(), "one source callback owns the complete touch batch");
            check(source.touchCount() == (event.type == "touch-start" ? 2 : 0), "touch source sees admission/release before callbacks"); return true;
        };
        source.enqueueTouch({Input::TouchType::START, {{1, 1, 2}, {2, 3, 4}}, 1});
        source.enqueueTouch({Input::TouchType::END, {{1, 5, 6}, {2, 7, 8}}, 1});
        check(source.pumpTouch() && sourceCalls == 3 && !source.touchCount(), "source batching and release boundary");
        source.enqueueTouch({Input::TouchType::START, {}, 1});
        check(source.pumpTouch() && sourceCalls == 3, "empty touch packets do not emit a source event");
        sourceReceived = [](auto&) { return false; };
        source.enqueueMouse(mouse(Input::MouseType::MOVE));
        check(!source.pumpMouse() && source.mouseQueueSize() == 1, "source failure keeps the producer queue");
    }
    std::puts("NATIVE_POINTER_INPUT_OK noVM=true");
}
