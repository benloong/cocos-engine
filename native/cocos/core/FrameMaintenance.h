/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once

namespace cc {
// Main-thread maintenance clock. The adapter supplies storage-specific shrink
// operations; the frame never needs a script update just to advance this clock.
class FrameMaintenance final {
public:
    using Callback = bool (*)();
    void initialize(double elapsed, double interval, Callback shrink) {
        _elapsed = elapsed;
        _interval = interval;
        _shrink = shrink;
    }
    bool update(double dt) {
        _elapsed += dt;
        if (_elapsed > _interval) {
            if (_shrink && !_shrink()) return false;
            // The callback may change the interval or reenter update. Preserve
            // the original post-callback subtraction and one pass per update.
            _elapsed -= _interval;
        }
        return true;
    }
    double getElapsed() const { return _elapsed; }
    void setElapsed(double value) { _elapsed = value; }
    double getInterval() const { return _interval; }
    void setInterval(double value) { _interval = value; }
    void reset() { initialize(0, 5, nullptr); }
private:
    double _elapsed{0};
    double _interval{5};
    Callback _shrink{nullptr};
};
} // namespace cc
