/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
 http://www.cocos.com
****************************************************************************/

#pragma once

#include "core/component/Component.h"

namespace cc {

/** Native identity of one user component. JS instance binding follows in P2. */
class ScriptComponent final : public Component {
public:
    Kind getKind() const override { return Kind::Script; }
    const ccstd::string &getScriptClassId() const { return _scriptClassId; }
    uint8_t getLifecycleHooks() const override { return _hooks; }
    int32_t getExecutionOrder() const override { return _order; }

private:
    friend class Component;
    ScriptComponent(const ccstd::string &scriptClassId, uint8_t hooks, int32_t order)
    : _scriptClassId(scriptClassId), _hooks(hooks), _order(order) {}
    const ccstd::string _scriptClassId;
    const uint8_t _hooks;
    const int32_t _order;
};

} // namespace cc
