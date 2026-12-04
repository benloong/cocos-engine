/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
 http://www.cocos.com
****************************************************************************/

#pragma once

#include "core/component/Component.h"

namespace cc {

/** Native identity of one user component. */
class ScriptComponent final : public Component {
#ifndef SWIG
protected:
    CC_DECLARE_COMPONENT_CLASS(ScriptComponent)
#endif

public:
    // The adapter catches/reports only at the same boundary as Web. A false
    // result propagates immediately; the core neither inspects nor clears it.
    using ActivationCallback = bool (*)(ScriptComponent *, Hook, bool batch);
    struct FrameCallbacks {
        bool (*hooks)(const ScriptComponent *, uint8_t &);
        bool (*invoke)(ScriptComponent *, Hook, double);
    };
    static void setFrameCallbacks(FrameCallbacks callbacks) { _frame = callbacks; }
    static void setActivationCallback(ActivationCallback callback) { _activationCallback = callback; }
#ifndef SWIG
    bool setEnabledAndNotify(bool enabled) { return setEnabledInternal(enabled); }
#endif
    const ccstd::string &getScriptClassId() const { return _scriptClassId; }
    uint8_t getLifecycleHooks() const override { return _hooks; }
    // Instance fields can install hooks after the base constructor runs.
    void setLifecycleHooks(uint8_t hooks) { _hooks = hooks; }
    int32_t getExecutionOrder() const override { return _order; }

private:
    Component *createCloneInstance() const override {
        return Component::create<ScriptComponent>(_scriptClassId, _hooks, _order);
    }
    bool getFrameHooks(uint8_t &hooks) const override {
        if (_frame.hooks) return _frame.hooks(this, hooks);
        hooks = _hooks;
        return true;
    }
    bool invokeFrame(Hook hook, double dt) override {
        return !_frame.invoke || _frame.invoke(this, hook, dt);
    }
    inline static FrameCallbacks _frame{};
    bool invokeActivation(Hook hook, bool batch) override {
        // No adapter remains after VM teardown. Like frame dispatch, this is
        // an unentered no-op, allowing native ownership to finish releasing.
        return !_activationCallback || _activationCallback(this, hook, batch);
    }
    inline static ActivationCallback _activationCallback{nullptr};
    friend class Component;
    ScriptComponent(const ccstd::string &scriptClassId, uint8_t hooks, int32_t order)
    : Component(Kind::Script), _scriptClassId(scriptClassId), _hooks(hooks), _order(order) {}
    const ccstd::string _scriptClassId;
    uint8_t _hooks;
    const int32_t _order;
};

} // namespace cc
