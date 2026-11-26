/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "core/Scheduler.h"
#include <algorithm>
#include <limits>

namespace cc::core {

Scheduler::TimerGroup::~TimerGroup() {
    current(nullptr);
    for (auto *timer : timers) timer->release();
    target->release();
}
void Scheduler::TimerGroup::current(Timer *value) {
    if (value) value->addRef();
    if (currentTimer) currentTimer->release();
    currentTimer = value;
}

Scheduler::ScheduleResult Scheduler::schedule(Target *target, Callback *callback, double interval, double repeat, double delay, bool paused) {
    ScheduleResult result;
    auto found = _timers.find(target->key);
    TimerGroup *group;
    if (found == _timers.end()) {
        group = new TimerGroup(target); group->addRef();
        group->paused = paused;
        _groups.push_back(group); _timers[target->key] = group;
    } else {
        group = found->second;
        result.pauseMismatch = group->paused != paused;
        for (auto *timer : group->timers) {
            if (timer->callback->identity == callback->identity) {
                result.updated = true; result.previous = timer->interval;
                timer->interval = interval;
                return result;
            }
        }
    }
    auto *timer = new Timer(callback); timer->addRef();
    timer->interval = interval; timer->repeat = repeat; timer->delay = delay;
    timer->forever = repeat == std::numeric_limits<double>::max(); timer->useDelay = delay > 0;
    group->timers.push_back(timer);
    if (_currentTarget == group) _currentTargetSalvaged = false;
    return result;
}

std::vector<Scheduler::Update *> &Scheduler::list(double priority) {
    return priority == 0 ? _zero : priority < 0 ? _negative : _positive;
}
bool Scheduler::scheduleUpdate(Target *target, Callback *callback, double priority, bool paused) {
    auto found = _updates.find(target->key);
    if (found != _updates.end()) {
        auto *entry = found->second;
        if (entry->priority == priority || _updateLocked) {
            entry->removed = false; entry->paused = paused;
            return entry->priority != priority;
        }
        removeUpdate(entry);
    }
    auto *entry = new Update(target, callback); entry->addRef();
    entry->priority = priority; entry->paused = paused;
    auto &entries = list(priority);
    const auto position = std::find_if(entries.begin(), entries.end(), [priority](const auto *value) { return priority < value->priority; });
    entries.insert(position, entry); _updates[target->key] = entry;
    return false;
}
void Scheduler::removeUpdate(Update *entry) {
    auto &entries = list(entry->priority);
    entries.erase(std::find(entries.begin(), entries.end(), entry));
    _updates.erase(entry->target->key);
    entry->release();
}
void Scheduler::unscheduleUpdate(const std::string &key) {
    const auto found = _updates.find(key);
    if (found == _updates.end()) return;
    if (_updateLocked) found->second->removed = true;
    else removeUpdate(found->second);
}
void Scheduler::removeGroup(TimerGroup *group) {
    const auto position = std::find(_groups.begin(), _groups.end(), group);
    if (position == _groups.end()) return;
    _timers.erase(group->target->key);
    _groups.erase(position);
    group->release();
}
void Scheduler::removeTimer(TimerGroup *group, Timer *timer) {
    const auto found = std::find(group->timers.begin(), group->timers.end(), timer);
    if (found == group->timers.end()) return;
    const auto index = found - group->timers.begin();
    group->timers.erase(found);
    if (group->timerIndex >= index) --group->timerIndex;
    timer->release();
    if (group->timers.empty()) {
        if (_currentTarget == group) _currentTargetSalvaged = true;
        else removeGroup(group);
    }
}
void Scheduler::unschedule(const std::string &key, uint64_t callback) {
    const auto found = _timers.find(key);
    if (found == _timers.end()) return;
    for (auto *timer : found->second->timers) {
        if (timer->callback->identity == callback) { removeTimer(found->second, timer); return; }
    }
}
void Scheduler::unscheduleAllForTarget(std::string key) {
    const auto found = _timers.find(key);
    if (found != _timers.end()) {
        auto *group = found->second;
        const auto timers = std::move(group->timers); group->timers.clear();
        for (auto *timer : timers) timer->release();
        if (_currentTarget == group) _currentTargetSalvaged = true;
        else removeGroup(group);
    }
    unscheduleUpdate(key);
}
void Scheduler::unscheduleAllWithMinPriority(double priority) {
    for (int i = static_cast<int>(_groups.size()) - 1; i >= 0; --i) unscheduleAllForTarget(_groups[i]->target->key);
    std::vector<std::string> keys;
    for (const auto *entries : {&_negative, &_zero, &_positive}) {
        for (auto *entry : *entries) if (entry->priority >= priority) keys.push_back(entry->target->key);
    }
    for (const auto &key : keys) unscheduleUpdate(key);
}
std::vector<Scheduler::Target *> Scheduler::pauseAllTargetsWithMinPriority(double priority) {
    std::vector<Target *> result;
    for (auto *group : _groups) { group->paused = true; result.push_back(group->target); }
    for (auto *entries : {&_negative, &_zero, &_positive}) {
        for (auto *entry : *entries) if (entry->priority >= priority) { entry->paused = true; result.push_back(entry->target); }
    }
    return result;
}
void Scheduler::setPaused(const std::string &key, bool paused) {
    auto timer = _timers.find(key);
    if (timer != _timers.end()) timer->second->paused = paused;
    auto update = _updates.find(key);
    if (update != _updates.end()) update->second->paused = paused;
}
bool Scheduler::isTargetPaused(const std::string &key) const {
    const auto timer = _timers.find(key);
    if (timer != _timers.end()) return timer->second->paused;
    const auto update = _updates.find(key);
    return update != _updates.end() && update->second->paused;
}
bool Scheduler::isScheduled(const std::string &key, uint64_t callback) const {
    const auto group = _timers.find(key);
    if (group == _timers.end()) return false;
    return std::any_of(group->second->timers.begin(), group->second->timers.end(), [callback](auto *timer) { return timer->callback->identity == callback; });
}

bool Scheduler::tickTimer(TimerGroup *group, Timer *timer, double dt) {
    if (timer->elapsed == -1) { timer->elapsed = 0; timer->executed = 0; return true; }
    timer->elapsed += dt;
    if (timer->forever && !timer->useDelay) {
        if (timer->elapsed >= timer->interval) {
            if (!timer->callback->invoke(timer->elapsed)) return false;
            timer->elapsed = 0;
        }
    } else {
        if (timer->useDelay) {
            if (timer->elapsed >= timer->delay) {
                if (!timer->callback->invoke(timer->elapsed)) return false;
                timer->elapsed -= timer->delay; ++timer->executed; timer->useDelay = false;
            }
        } else if (timer->elapsed >= timer->interval) {
            if (!timer->callback->invoke(timer->elapsed)) return false;
            timer->elapsed = 0; ++timer->executed;
        }
        if (!timer->forever && timer->executed > timer->repeat) removeTimer(group, timer);
    }
    return true;
}
bool Scheduler::tick(double dt) {
    _updateLocked = true;
    dt *= _timeScale;
    for (auto *entries : {&_negative, &_zero, &_positive}) {
        const auto count = entries->size();
        for (size_t i = 0; i < count && i < entries->size(); ++i) {
            auto *entry = (*entries)[i];
            if (entry->paused || entry->removed) continue;
            entry->addRef();
            const bool ok = entry->callback->invoke(dt);
            entry->release();
            if (!ok) return false;
        }
    }
    for (size_t i = 0; i < _groups.size(); ++i) {
        auto *group = _groups[i]; group->addRef();
        _currentTarget = group; _currentTargetSalvaged = false;
        if (!group->paused) {
            for (group->timerIndex = 0; group->timerIndex < static_cast<int>(group->timers.size()); ++group->timerIndex) {
                auto *timer = group->timers[group->timerIndex]; timer->addRef();
                group->current(timer);
                const bool ok = tickTimer(group, timer, dt);
                timer->release();
                if (!ok) { group->release(); return false; }
                group->current(nullptr);
            }
        }
        if (_currentTargetSalvaged && group->timers.empty()) { removeGroup(group); --i; }
        group->release();
    }
    for (auto *entries : {&_negative, &_zero, &_positive}) {
        for (size_t i = 0; i < entries->size();) {
            auto *entry = (*entries)[i];
            if (entry->removed) removeUpdate(entry);
            else ++i;
        }
    }
    _updateLocked = false; _currentTarget = nullptr;
    return true;
}
void Scheduler::clear() {
    _currentTarget = nullptr; _updateLocked = false; _currentTargetSalvaged = false;
    const auto groups = std::move(_groups); _groups.clear(); _timers.clear();
    for (auto *group : groups) {
        const auto timers = std::move(group->timers); group->timers.clear();
        group->current(nullptr);
        for (auto *timer : timers) timer->release();
        group->release();
    }
    _updates.clear();
    for (auto *entries : {&_negative, &_zero, &_positive}) {
        const auto values = std::move(*entries); entries->clear();
        for (auto *entry : values) entry->release();
    }
}

} // namespace cc::core
