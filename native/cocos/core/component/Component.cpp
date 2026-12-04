/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.

 http://www.cocos.com

 Permission is hereby granted, free of charge, to any person obtaining a copy
 of this software and associated documentation files (the "Software"), to deal
 in the Software without restriction, including without limitation the rights
 to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 copies of the Software, and to permit persons to whom the Software is
 furnished to do so, subject to the following conditions:

 The above copyright notice and this permission notice shall be included in
 all copies or substantial portions of the Software.

 THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
 THE SOFTWARE.
****************************************************************************/

#include "core/component/Component.h"

#include <cstdlib>
#include "base/RefCountedObserver.h"
#include "core/Director.h"
#include "core/Scheduler.h"
#include "core/component/ComponentScheduler.h"
#include "core/component/NodeActivator.h"
#include "core/component/ScriptComponent.h"
#include "core/data/DeferredDestroy.h"
#include "core/scene-graph/Node.h"
#include "core/scene-graph/NodeCloneContext.h"
#include "core/utils/IDGenerator.h"

namespace cc {

CC_DEFINE_OBJECT_CLASS(Component, CCObject);
CC_DEFINE_COMPONENT_CLASS(ScriptComponent, Component);

Component *Component::createCloneInstance() const {
    return _exactClass == &CLASS ? Component::create<Component>() : nullptr;
}

uint32_t Component::getClonePatch() const {
    return (!getName().empty() ? NodeCloneContext::NAME : 0U) |
           (_objFlags != Flags::ZERO ? NodeCloneContext::FLAGS : 0U) |
           (!_enabled ? NodeCloneContext::ENABLED : 0U);
}

bool Component::copyCloneState(Component &target, NodeCloneContext &context) const {
    const auto mask = context.getCopyPatch(this);
    if (mask & NodeCloneContext::NAME) target.setName(getName());
    if (mask & NodeCloneContext::FLAGS) target._objFlags = _objFlags & Flags::PERSISTENT_MASK;
    if (mask & NodeCloneContext::ENABLED) target._enabled = _enabled;
    return true;
}

Component::Component() : Component(Kind::Native) {}

Component::Component(Kind kind)
: ExactObjectClass(CLASS), _kind(kind)
#if defined(CC_NATIVE_COMPONENT_API)
  ,
  _componentId(nextComponentId())
#endif
{
}

ccstd::string Component::nextComponentId() {
    static IDGenerator ids("Comp");
    return ids.getNewId();
}

Component::~Component() {
    delete _timerTargetKey;
#if !defined(CC_NATIVE_COMPONENT_API)
    if (_node != nullptr) {
        _node->removeUIComponent(this);
    }
#endif
}

void Component::markScriptTimerTarget(const ccstd::string &key) {
    _scriptTimerTarget = true;
    if (key.empty()) return;
    if (key == _componentId) {
        delete _timerTargetKey;
        _timerTargetKey = nullptr;
    } else if (_timerTargetKey)
        *_timerTargetKey = key;
    else
        _timerTargetKey = new ccstd::string(key);
}

bool Component::invokeActivation(Hook hook, bool /*batch*/) {
#if defined(RECORD_JSB_INVOKING)
    if (getNode() && std::getenv("CC_NATIVE_FRAME_BASELINE")) {
        CC_LOG_INFO("COMPONENT_NATIVE %s %u %u %d %d type=%u", getNode()->getName().c_str(),
                    static_cast<unsigned>(hook), static_cast<unsigned>(_objFlags),
                    isEnabled(), isEnabledInHierarchy(), getTypeId());
    }
#endif
    switch (hook) {
        case Hook::PRELOAD: invokePreload(); break;
        case Hook::LOAD: invokeOnLoad(); break;
        case Hook::ENABLE: invokeOnEnable(); break;
        case Hook::DISABLE: invokeOnDisable(); break;
        case Hook::DESTROY: invokeOnDestroy(); break;
        default: return false;
    }
    return true;
}

bool Component::invokeFrame(Hook hook, double dt) {
    switch (hook) {
        case START: invokeStart(); break;
        case UPDATE: invokeUpdate(static_cast<float>(dt)); break;
        case LATE_UPDATE: invokeLateUpdate(static_cast<float>(dt)); break;
        default: break;
    }
    return true;
}

void Component::setNode(Node *node) {
#if defined(CC_NATIVE_COMPONENT_API)
    // Kept for the legacy binding ABI. Node's component array is the only
    // mounting authority in this build, including non-factory construction.
    static_cast<void>(node);
#else
    if (_node == node || isManagedComponent()) {
        return;
    }

    Node *oldNode = _node;
    if (oldNode != nullptr) {
        oldNode->removeUIComponent(this);
        onDetach(); // Rendering hooks release resources belonging to the old host.
    }
    _node = node;
    if (_node != nullptr) {
        _node->addUIComponent(this);
    }

    if (_node != nullptr) {
        onAttach();
        if (_enabled) {
            onEnable();
        }
    }
#endif
}

bool Component::isEnabledInHierarchy() const {
    return _enabled && _node && _node->isActiveInHierarchy();
}

bool Component::destroy() {
#if !defined(CC_NATIVE_COMPONENT_API)
    if (!isManagedComponent()) return false;
#endif
    if (!isObjectValid(this, true) || deferred::isCommitting(this) || !CCObject::destroy()) return false;
#if defined(CC_NATIVE_DIRECTOR)
    if (const auto *runtime = deferred::runtime(); !_node && _enabled && _kind == Kind::Script && runtime && runtime->component &&
        !runtime->component(this, deferred::Cleanup::CHECK_OWNER_ON_REQUEST, nullptr)) return false;
#endif
    if (auto *activator = NodeActivator::getRuntime()) {
        if (auto *scheduler = activator->getFrameScheduler()) {
            if (!scheduler->interruptScriptRun()) return false;
        }
        if (deferred::runtime() && _node && _node->isActiveInHierarchy() && _enabled && !activator->setEffectiveEnabled(this, false)) return false;
    }
    return true;
}

bool Component::destroyImmediate() {
#if !defined(CC_NATIVE_COMPONENT_API)
    if (!isManagedComponent()) return true;
#endif
    if (deferred::isCommitting(this) || !!(_objFlags & Flags::DESTROYED)) return true;
    // onPreDestroy may drop the last Node reference. Keep this alive until
    // CCObject has finished committing its DESTROYED flag.
    IntrusivePtr<Component> lifetime(this);
    deferred::CommitScope committing(this);
    if (!deferred::runtime()) _objFlags |= Flags::DESTROYING;
    return CCObject::destroyImmediate();
}

void Component::cancelTimers() {
    if (auto *timers = Director::getInstance()->getScheduler()) {
        // A native callback's destructor may replace the Director scheduler.
        timers->addRef();
        timers->unscheduleAllForTarget(getTimerTargetKey());
        timers->release();
    }
}

bool Component::onPreDestroy() {
    const auto *runtime = deferred::runtime();
    if (_kind == Kind::Script && runtime && runtime->component && runtime->scriptPreDestroy) {
        bool handled = false;
        if (!runtime->scriptPreDestroy(this, handled)) return false;
        if (handled) {
            // An override can omit super. The Node still owns its array slot,
            // while the default field destructor can clear the script's node.
            auto *owner = _node;
            _node = nullptr;
#if defined(CC_NATIVE_DIRECTOR)
            detail::notifyRefCountObserver(this);
#endif
            return runtime->component(this, deferred::Cleanup::DESTRUCT, owner);
        }
    }
    return cleanComponent(true);
}

bool Component::preDestroyBase() {
    // Built-in wrapper hooks extend resource cleanup already in progress.
    if (_kind == Kind::Native && deferred::isCommitting(this)) return true;
    IntrusivePtr<Component> lifetime(getRefCount() ? this : nullptr);
    return cleanComponent(false);
}

bool Component::cleanComponent(bool legacyHook) {
    cancelTimers();
    const auto *runtime = deferred::runtime();
    if (runtime && runtime->component && !runtime->component(this, deferred::Cleanup::TIMERS, _node)) return false;
    if (auto *activator = NodeActivator::getRuntime()) {
        if (!activator->setEffectiveEnabled(this, false)) return false;
    }
    bool queryDestroyHook = !!(_objFlags & Flags::IS_ON_LOAD_CALLED) && (getLifecycleHooks() & DESTROY);
#if defined(CC_NATIVE_DIRECTOR)
    // A script getter is observable even if the component has not loaded.
    queryDestroyHook = queryDestroyHook || _kind == Kind::Script;
#endif
    if (queryDestroyHook) {
        if (!invokeActivation(DESTROY, false)) return false;
    }
    releaseResources();
    if (legacyHook && runtime && runtime->component && !runtime->component(this, deferred::Cleanup::PRE_DESTROY, _node)) return false;
    auto *owner = _node;
    if (owner && !owner->removeComponent(this)) return false;
#if defined(CC_NATIVE_DIRECTOR)
    if (!owner && _kind == Kind::Script && runtime && runtime->component &&
        !runtime->component(this, deferred::Cleanup::REMOVE_WITHOUT_OWNER, nullptr)) return false;
#endif
    if (runtime && runtime->component && (legacyHook || owner)) {
        return runtime->component(this, legacyHook ? deferred::Cleanup::RELEASE : deferred::Cleanup::REMOVED, owner);
    }
    return true;
}

void Component::setEnabled(bool enabled) {
    setEnabledInternal(enabled);
}

bool Component::setEnabledInternal(bool enabled) {
    if (_enabled == enabled) return true;
    _enabled = enabled;
    if (_node == nullptr) return true;
#if !defined(CC_NATIVE_COMPONENT_API)
    if (!isManagedComponent()) {
        if (enabled) {
            onEnable();
        } else {
            onDisable();
        }
        return true;
    }
#endif
    auto *runtime = NodeActivator::getRuntime();
    return !runtime || !_node->isActiveInHierarchy() || runtime->setEffectiveEnabled(this, enabled);
}

void Component::setObjectFlags(uint32_t value) {
    auto owned = Flags::IS_PRELOAD_STARTED | Flags::IS_ON_LOAD_STARTED | Flags::IS_ON_LOAD_CALLED | Flags::IS_ON_ENABLE_CALLED;
    const auto *activator = NodeActivator::getRuntime();
    if (activator && activator->getFrameScheduler()) owned |= Flags::IS_START_CALLED;
    if (deferred::runtime()) owned |= Flags::DESTROYED | Flags::TO_DESTROY | Flags::DESTROYING;
    _objFlags = (_objFlags & owned) | (static_cast<Flags>(value) & ~owned);
}

void Component::onNodeDestroyed() {
#if !defined(CC_NATIVE_COMPONENT_API)
    if (isManagedComponent()) {
        return;
    }
    _node = nullptr;
    onDetach();
#endif
}

} // namespace cc
