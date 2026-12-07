/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once

#include <map>
#include <string>
#include <vector>
#include "core/System.h"

namespace se {
class Object;
}

namespace cc::core {

// Script-facing scheduler semantics differ from base/Scheduler's float timers:
// elapsed double dt is delivered once per tick, without catch-up iteration.
class Scheduler final : public System {
public:
    struct Target : RefCounted {
        explicit Target(std::string key) : key(std::move(key)) {}
        std::string key;
    };
    struct Callback : RefCounted {
        uint64_t identity{0};
        virtual bool invoke(double elapsed) = 0;
    };
    struct ScheduleResult { bool updated{false}; double previous{0}; bool pauseMismatch{false}; };
    ~Scheduler() override { clear(); }
    ScheduleResult schedule(Target *target, Callback *callback, double interval, double repeat, double delay, bool paused);
    bool scheduleUpdate(Target *target, Callback *callback, double priority, bool paused);
    void unschedule(const std::string &key, uint64_t callback);
    void unscheduleUpdate(const std::string &key);
    void unscheduleAllForTarget(std::string key);
    void unscheduleAllWithMinPriority(double priority);
    std::vector<Target *> pauseAllTargetsWithMinPriority(double priority);
    void setPaused(const std::string &key, bool paused);
    bool isTargetPaused(const std::string &key) const;
    bool isScheduled(const std::string &key, uint64_t callback) const;
    void setTimeScale(double value) { _timeScale = value; }
    double getTimeScale() const { return _timeScale; }
    bool tick(double dt);
    void update(float dt) override { tick(dt); }
    using ScriptOverride = bool (*)(Scheduler *, Phase, double, bool &handled);
    void setScriptOverride(ScriptOverride callback) { _scriptOverride = callback; }
    bool invoke(Phase phase, double dt) override {
        bool handled = false;
        if (_scriptOverride) {
            const bool ok = _scriptOverride(this, phase, dt, handled);
            if (!ok || handled) return ok;
        }
        return phase != Phase::UPDATE || tick(dt);
    }
    void clear();
    // The generated binding releases script targets even if Director is still
    // holding the native scheduler when its script wrapper is collected.
    void setScriptObject(se::Object *object) {
        if (!object) clear();
    }

private:
    struct Timer : RefCounted {
        explicit Timer(Callback *callback) : callback(callback) { callback->addRef(); }
        ~Timer() override { callback->release(); }
        Callback *callback;
        double elapsed{-1}, interval{0}, delay{0}, repeat{0}, executed{0};
        bool forever{false}, useDelay{false};
    };
    struct TimerGroup : RefCounted {
        explicit TimerGroup(Target *target) : target(target) { target->addRef(); }
        ~TimerGroup() override;
        void current(Timer *value);
        Target *target;
        std::vector<Timer *> timers;
        Timer *currentTimer{nullptr};
        int timerIndex{0};
        bool paused{false};
    };
    struct Update : RefCounted {
        Update(Target *target, Callback *callback) : target(target), callback(callback) { target->addRef(); callback->addRef(); }
        ~Update() override { target->release(); callback->release(); }
        Target *target;
        Callback *callback;
        double priority{0};
        bool paused{false}, removed{false};
    };
    std::vector<Update *> &list(double priority);
    void removeUpdate(Update *entry);
    void removeGroup(TimerGroup *group);
    void removeTimer(TimerGroup *group, Timer *timer);
    bool tickTimer(TimerGroup *group, Timer *timer, double dt);
    double _timeScale{1};
    ScriptOverride _scriptOverride{nullptr};
    std::map<std::string, Update *> _updates;
    std::vector<Update *> _negative, _zero, _positive;
    std::map<std::string, TimerGroup *> _timers;
    std::vector<TimerGroup *> _groups;
    TimerGroup *_currentTarget{nullptr};
    bool _updateLocked{false}, _currentTargetSalvaged{false};
};

} // namespace cc::core
