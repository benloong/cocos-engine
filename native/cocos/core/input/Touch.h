/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#pragma once
#include "base/RefCounted.h"

namespace cc::input {
// Double precision matches script coordinates and IDs. Points have separate
// identity: setTouchInfo aliases the old current point as the previous point.
class TouchPoint final : public RefCounted {
public:
    TouchPoint(double px = 0, double py = 0) : x(px), y(py) {}
    double x, y;
};
class Touch final : public RefCounted {
public:
    Touch();
    Touch(double x, double y, double id = 0);
    ~Touch() override;
    Touch(const Touch&) = delete;
    Touch& operator=(const Touch&) = delete;
    double getID() const { return _id; }
    double getLastModified() const { return _lastModified; }
    TouchPoint* point() const { return _point; }
    TouchPoint* previousPoint() const { return _previous; }
    TouchPoint* startPoint() const { return _start; }
    void setTouchInfo(double id = 0, double x = 0, double y = 0);
    void setPoint(double x, double y, double frameStartTime);
    void setPreviousPoint(double x, double y, double frameStartTime);
    void markModified(double frameStartTime) { _lastModified = frameStartTime; }
    // New object has no owning reference; the caller must retain/release it.
    Touch* clone(double frameStartTime) const;
private:
    double _id{0}, _lastModified{0};
    bool _startCaptured{false};
    TouchPoint* _point;
    TouchPoint* _previous;
    TouchPoint* _start;
};
} // namespace cc::input
