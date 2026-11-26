/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once

#include <algorithm>
#include <vector>
#include "core/System.h"

namespace cc {

class SystemScheduler final {
public:
    SystemScheduler() = default;
    SystemScheduler(const SystemScheduler &) = delete;
    SystemScheduler &operator=(const SystemScheduler &) = delete;
    ~SystemScheduler() { clear(); }

    void add(core::System *system) {
        system->addRef();
        _systems.push_back(system);
        sort();
    }
    void remove(core::System *system) {
        const auto it = std::find(_systems.begin(), _systems.end(), system);
        if (it == _systems.end()) return;
        *it = _systems.back();
        _systems.pop_back();
        sort();
        system->release();
    }
    void sort() {
        std::stable_sort(_systems.begin(), _systems.end(), [](const auto *a, const auto *b) {
            return a->getPriority() > b->getPriority();
        });
    }
    const std::vector<core::System *> &getSystems() const { return _systems; }
    bool contains(core::System *system) const {
        return std::find(_systems.begin(), _systems.end(), system) != _systems.end();
    }
    bool run(core::System::Phase phase, double dt) {
        // Keep the existing live-list semantics: additions can run this phase;
        // removing/reordering entries affects the next numeric index. Retain
        // only the current receiver across unregister, clear and nested ticks.
        for (size_t i = 0; i < _systems.size(); ++i) {
            auto *system = _systems[i];
            system->addRef();
            const bool ok = system->invoke(phase, dt);
            system->release();
            if (!ok) return false;
        }
        return true;
    }
    void clear() {
        const auto systems = std::move(_systems);
        _systems.clear();
        for (auto *system : systems) system->release();
    }

private:
    std::vector<core::System *> _systems;
};

} // namespace cc
