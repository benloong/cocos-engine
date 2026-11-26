/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "core/input/Touch.h"
#include <cmath>
namespace cc::input {
namespace {
TouchPoint* makePoint(double x = 0, double y = 0) { auto* value = new TouchPoint(x, y); value->addRef(); return value; }
double coordinate(double value) { return value == 0 || std::isnan(value) ? 0 : value; }
}
Touch::Touch() : _point(makePoint()), _previous(makePoint()), _start(makePoint()) {}
Touch::Touch(double x, double y, double id) : Touch() { setTouchInfo(id, x, y); }
Touch::~Touch() { _point->release(); _previous->release(); _start->release(); }
void Touch::setTouchInfo(double id, double x, double y) {
    auto* previous = _point; previous->addRef(); _previous->release(); _previous = previous;
    _point = makePoint(coordinate(x), coordinate(y)); previous->release();
    _id = id;
    if (!_startCaptured) { _start->release(); _start = makePoint(_point->x, _point->y); _startCaptured = true; }
}
void Touch::setPoint(double x, double y, double frameStartTime) {
    _point->x = x; _point->y = y; _lastModified = frameStartTime;
}
void Touch::setPreviousPoint(double x, double y, double frameStartTime) {
    _previous->release(); _previous = makePoint(coordinate(x), coordinate(y)); _lastModified = frameStartTime;
}
Touch* Touch::clone(double frameStartTime) const {
    auto* value = new Touch(_start->x, _start->y, _id);
    value->setPoint(coordinate(_point->x), coordinate(_point->y), frameStartTime);
    value->setPreviousPoint(_previous->x, _previous->y, frameStartTime);
    return value;
}
} // namespace cc::input
