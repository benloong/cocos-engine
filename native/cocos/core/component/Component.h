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

#pragma once

#include <cstdint>
#include <type_traits>
#include <utility>
#include <vector>
#include "core/data/Object.h"
#include "core/data/ObjectClass.h"

namespace cc {

class Node;
class NodeCloneContext;

/**
 * Native component base. Every component has an identity and a Node owns
 * its mounted instances. The disabled API retains the legacy backend ABI.
 */
class Component : public CCObject
#ifndef SWIG
,
                  protected virtual detail::ExactObjectClass
#endif
{
public:
    enum class Kind { Native,
                      Script };
    enum Hook : uint8_t {
        PRELOAD = 1U << 0,
        LOAD = 1U << 1,
        ENABLE = 1U << 2,
        START = 1U << 3,
        UPDATE = 1U << 4,
        LATE_UPDATE = 1U << 5,
        DISABLE = 1U << 6,
        DESTROY = 1U << 7
    };
    Component();
    ~Component() override;

    // Returns one caller-owned reference. Construction is complete before
    // the object can be admitted to a Node's component list.
    template <class T, class... Args>
    static T *create(Args &&...args) {
#if !defined(CC_NATIVE_COMPONENT_API)
        auto id = nextComponentId();
#endif
        auto *component = new T(std::forward<Args>(args)...);
        component->addRef();
        if (component->getNode() != nullptr) {
            component->release();
            return nullptr;
        }
#if !defined(CC_NATIVE_COMPONENT_API)
        component->_componentId = std::move(id);
#endif
        return component;
    }

    Component(const Component &) = delete;
    Component &operator=(const Component &) = delete;

    Node *getNode() const { return _node; }
    virtual void setNode(Node *node);
    const ccstd::string &getComponentId() const { return _componentId; }
#if !defined(CC_NATIVE_COMPONENT_API)
    // Only the OFF rollback build supports legacy borrowed backends.
    bool isManagedComponent() const { return !_componentId.empty(); }
#endif

    bool isEnabled() const { return _enabled; }
    virtual void setEnabled(bool enabled);
#ifndef SWIG
    // Lifecycle and destruction bits remain owned by the installed runtime.
    void setObjectFlags(uint32_t value);
#endif
    bool isEnabledInHierarchy() const;
    // Older runtimes use the marker for selected script notifications. Native
    // scheduling also records a restored script uuid when it differs from the
    // runtime component identity; native components use their own identity.
    void markScriptTimerTarget(const ccstd::string &key = {});
    bool isScriptTimerTarget() const { return _scriptTimerTarget; }
    const ccstd::string &getTimerTargetKey() const { return _timerTargetKey ? *_timerTargetKey : _componentId; }
#ifndef SWIG
    template <class T>
    static T *cast(Component *component) {
        using Type = std::remove_cv_t<T>;
        if constexpr (std::is_base_of_v<Type, Component>) {
            return component;
        } else {
            static_assert(std::is_same_v<Type, typename Type::RegisteredComponent>,
                          "Declare the queried native component class with CC_DECLARE_COMPONENT_CLASS");
            if (!component) return nullptr;
            for (auto *type = &component->getComponentClass(); type; type = type->parent) {
                if (type == &Type::CLASS) return static_cast<T *>(component);
            }
            return nullptr;
        }
    }
#endif
    Kind getKind() const { return _kind; }
    virtual uint8_t getLifecycleHooks() const { return 0; }
    virtual int32_t getExecutionOrder() const { return 0; }
    bool destroy() override;
    bool destroyImmediate() final;
    bool preDestroyBase();

    virtual uint32_t getTypeId() const { return 0; }

    virtual void onUITransformChanged() {}
    virtual void onWorldTransformDirty() {}
    virtual void onAttach() {}
    virtual void onDetach() {}
    virtual void onEnable() {}
    virtual void onDisable() {}

    /**
     * Called by Node before the Node is destroyed. The component must not
     * touch the Node afterwards.
     */
    void onNodeDestroyed();

protected:
#ifndef SWIG
    using ComponentClass = detail::ObjectClass;
    using RegisteredComponent = Component;
    static ComponentClass CLASS;
    virtual const ComponentClass &getComponentClass() const { return CLASS; }
#endif
    virtual Component *createCloneInstance() const;
    uint32_t getClonePatch() const;
    virtual bool copyCloneState(Component &target, NodeCloneContext &context) const;
    virtual bool collectCloneDependencies(std::vector<const Node *> &) const { return true; }
    virtual bool ownsCloneRuntimeChild(const Node *) const { return false; }
    // The activator and scheduler will call these at their respective
    // stages. Merely mounting a component never invokes a lifecycle hook.
    // true means this boundary completed (including a Web-style reported
    // batch error). false stops the caller; it must not call script again.
    // The adapter owns any pending script exception, never the core.
    virtual bool invokeActivation(Hook hook, bool batch);
    // A successful query may return no hooks. On false, the output is not
    // usable and the caller must stop without another script call.
    virtual bool getFrameHooks(uint8_t &hooks) const {
        hooks = getLifecycleHooks();
        return true;
    }
    virtual bool invokeFrame(Hook hook, double dt);
    virtual void invokePreload() {}
    virtual void invokeOnLoad() {}
    virtual void invokeOnEnable() { onEnable(); }
    virtual void invokeStart() {}
    virtual void invokeUpdate(float /*dt*/) {}
    virtual void invokeLateUpdate(float /*dt*/) {}
    virtual void invokeOnDisable() { onDisable(); }
    virtual void invokeOnDestroy() {}
    virtual void releaseResources() {}
    void cancelTimers();
    bool onPreDestroy() final;
    Node *_node{nullptr};
    bool _enabled{true};

private:
#ifndef SWIG
    const ComponentClass *getExactCloneClass() const {
        const auto &declared = getComponentClass();
        return declared.isFinal || &declared == _exactClass ? &declared : nullptr;
    }
#endif
    friend class ScriptComponent;
    explicit Component(Kind kind);
    friend class NodeCloneContext;
    friend class ComponentScheduler;
    uint64_t _frameRegistration{0}; // Invalidates queued registration across disable/re-enable.
    bool _scriptTimerTarget{false};
    const Kind _kind;
    ccstd::string *_timerTargetKey{nullptr};
    friend class NodeActivator;
    friend class Node;
    bool cleanComponent(bool legacyHook);
    static ccstd::string nextComponentId();
    ccstd::string _componentId;
};

} // namespace cc

// Each queryable C++ class owns a single descriptor in its implementation.
// Keep these declarations in the protected section of the component.
#ifndef SWIG
    #define CC_DECLARE_COMPONENT_CLASS(Cls) \
        friend class cc::Component;         \
        using RegisteredComponent = Cls;    \
        static ComponentClass CLASS;        \
        const ComponentClass &getComponentClass() const override { return CLASS; }
    #define CC_DEFINE_COMPONENT_CLASS(Cls, Base)                                   \
        static_assert(std::is_base_of_v<Base, Cls> && !std::is_same_v<Base, Cls>); \
        cc::Component::ComponentClass Cls::CLASS { &Base::CLASS, std::is_final_v<Cls> }
#endif
