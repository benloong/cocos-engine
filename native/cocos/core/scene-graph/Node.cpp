/****************************************************************************
 Copyright (c) 2021-2023 Xiamen Yaji Software Co., Ltd.

 http://www.cocos.com

 Permission is hereby granted, free of charge, to any person obtaining a copy
 of this software and associated documentation files (the "Software"), to deal
 in the Software without restriction, including without limitation the rights to
 use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies
 of the Software, and to permit persons to whom the Software is furnished to do so,
 subject to the following conditions:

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

#include "core/scene-graph/Node.h"
#include <algorithm>
#include <cmath>
#include <initializer_list>
#include <utility>
#include "2d/framework/Canvas.h"
#include "2d/framework/RenderRoot2D.h"
#include "2d/framework/UIComponentType.h"
#include "2d/framework/UIRenderer.h"
#include "2d/framework/UITransform.h"
#include "base/StringUtil.h"
#include "core/component/Component.h"
#include "core/component/ComponentScheduler.h"
#include "core/component/NodeActivator.h"
#include "core/component/ScriptComponent.h"
#include "core/data/DeferredDestroy.h"
#include "core/data/Object.h"
#include "core/memop/CachedArray.h"
#include "core/platform/Debug.h"
#include "core/scene-graph/NodeCloneContext.h"
#include "core/scene-graph/NodeEnum.h"
#include "core/scene-graph/NodeEventProcessor.h"
#include "core/scene-graph/NodeLifetimeObserver.h"
#include "core/scene-graph/NodeScriptTransformState.h"
#include "core/scene-graph/Scene.h"
#include "core/utils/IDGenerator.h"
#include "math/Utils.h"

namespace cc {

// static variables

uint32_t Node::clearFrame{0};
uint32_t Node::clearRound{1000};
const uint32_t Node::TRANSFORM_ON{1 << 0};
uint32_t Node::globalFlagChangeVersion{0};

namespace {
const ccstd::string EMPTY_NODE_NAME;
IDGenerator idGenerator("Node");
int skewCompCount = 0;
constexpr uint32_t NODE_SHARED_MEMORY_BYTE_LENGTH = 36;
Node::ChildrenViewObserver childrenViewObserver{nullptr};
Node::ComponentAddedCallback componentAdded{nullptr};
} // namespace

CC_DEFINE_OBJECT_CLASS(Node, CCObject);

bool Node::isSceneRoot() const { return _scene == this; }

Node::Node() : Node(EMPTY_NODE_NAME) {
}

Node::Node(const ccstd::string &name) : ExactObjectClass(CLASS) {
    _activeInHierarchy = 0;
    _active = 1;
    _isStatic = 0;
    _colorDirty = 1;

#ifdef __clang__
    #pragma clang diagnostic push
    #pragma clang diagnostic ignored "-Winvalid-offsetof"
#endif
    static_assert(offsetof(Node, _finalOpacity) + sizeof(_finalOpacity) - offsetof(Node, _eventMask) == NODE_SHARED_MEMORY_BYTE_LENGTH, "Wrong shared memory size");
#ifdef __clang__
    #pragma clang diagnostic pop
#endif

    _id = idGenerator.getNewId();
    if (name.empty()) {
        _name.append("New Node");
    } else {
        _name = name;
    }
}

Node::~Node() {
    _lifetimeClosing = true;
    _objFlags |= Flags::DESTROYING;
    clearOwnedComponents();
#if !defined(CC_NATIVE_COMPONENT_API)
    // A detach callback can move or release another component still awaiting notification.
    while (!_uiComponents.empty()) {
        Component *component = _uiComponents.front();
        _uiComponents.erase(_uiComponents.begin());
        component->onNodeDestroyed();
    }
#endif
    // Unlink before invoking the callback. It may delete, retarget, or detach
    // another observer, including its owner; never touch it after returning.
    while (_lifetimeObservers) {
        auto *observer = _lifetimeObservers;
        observer->setNode(nullptr);
        observer->onNodeDestroyed();
    }
    delete _runtimeEventProcessor;
    _runtimeEventProcessor = nullptr;
    if (_scriptTransformState) _scriptTransformState->release();
    if (!_children.empty()) {
        // Reset children's _parent to nullptr to avoid dangerous pointer
        for (const auto &child : _children) {
            child->_parent = nullptr;
            // A child may outlive its parent through JS or a traversal
            // snapshot. Never leave its subtree borrowing a destroyed Scene.
            child->walk([](Node *node) { node->_scene = nullptr; });
        }
    }
}

NodeLifetimeObserver::~NodeLifetimeObserver() {
    setNode(nullptr);
}

void NodeLifetimeObserver::setNode(Node *node) {
    if (_node == node) return;
    if (_node) {
        if (_previous)
            _previous->_next = _next;
        else
            _node->_lifetimeObservers = _next;
        if (_next)
            _next->_previous = _previous;
        else
            _node->_lastLifetimeObserver = _previous;
    }
    _node = nullptr;
    _previous = _next = nullptr;
    // Only the physical destructor closes registration. A retained, logically
    // destroyed Node keeps the same weak-reference behavior as before.
    if (!node || node->_lifetimeClosing) return;
    _node = node;
    _previous = node->_lastLifetimeObserver;
    if (_previous)
        _previous->_next = this;
    else
        node->_lifetimeObservers = this;
    node->_lastLifetimeObserver = this;
}

NodeEventProcessor *Node::getRuntimeEventProcessor(bool create) {
    if (!_runtimeEventProcessor && create) _runtimeEventProcessor = new NodeEventProcessor(this);
    return _runtimeEventProcessor;
}

void Node::ensureRuntimeTransformSignals() {
    if (_runtimeTransformSignals) return;
    _runtimeTransformSignals = true;
    on<TransformChanged>([](Node *node, TransformBit bits) {
        if (auto *processor = node->getRuntimeEventProcessor(false)) {
            RuntimeEventTarget::Event payload;
            payload.arguments[0] = static_cast<double>(static_cast<uint32_t>(bits));
            processor->emit("transform-changed", payload);
        }
    });
}

void Node::ensureRuntimeParentSignals() {
    if (_runtimeParentSignals) return;
    _runtimeParentSignals = true;
    on<ParentChanged>([](Node *node, Node *previous) {
        if (auto *processor = node->getRuntimeEventProcessor(false)) {
            RuntimeEventTarget::Event payload;
            payload.arguments[0] = static_cast<CCObject *>(previous);
            processor->emit("parent-changed", payload);
        }
    });
}

void Node::setChildrenViewObserver(ChildrenViewObserver observer) {
    childrenViewObserver = observer;
}

bool Node::notifyChildChanged(Node *child, bool added) {
    if (added)
        emit<ChildAdded>(child);
    else
        emit<ChildRemoved>(child);
    if (!_runtimeChildSignals) return true;
    // Publish an existing script view before any ordered runtime listener.
    // Pure native nodes have no view and need no script projection.
    if (childrenViewObserver && !childrenViewObserver(this)) return false;
    if (auto *processor = getRuntimeEventProcessor(false)) {
        RuntimeEventTarget::Event payload;
        payload.arguments[0] = static_cast<CCObject *>(child);
        return processor->emit(added ? "child-added" : "child-removed", payload);
    }
    return true;
}

NodeScriptTransformState *Node::getScriptTransformState() {
    if (!_scriptTransformState) {
        _scriptTransformState = new NodeScriptTransformState();
        syncScriptTransformState(TransformBit::TRS);
    }
    return _scriptTransformState;
}

void Node::syncScriptTransformState(TransformBit bits) {
    if (!_scriptTransformState) return;
    auto *values = _scriptTransformState->values;
    if ((bits & TransformBit::POSITION) != TransformBit::NONE) {
        values[0] = _localPosition.x;
        values[1] = _localPosition.y;
        values[2] = _localPosition.z;
    }
    if ((bits & TransformBit::ROTATION) != TransformBit::NONE) {
        values[3] = _localRotation.x;
        values[4] = _localRotation.y;
        values[5] = _localRotation.z;
        values[6] = _localRotation.w;
    }
    if ((bits & TransformBit::SCALE) != TransformBit::NONE) {
        values[7] = _localScale.x;
        values[8] = _localScale.y;
        values[9] = _localScale.z;
    }
}

se::Object *Node::_getSharedArrayBufferObject() {
    // Native-only nodes do not need a VM object. Expose the same memory only
    // when a script wrapper first requests its shared state.
    if (!_sharedMemoryActor.getSharedArrayBufferObject()) _sharedMemoryActor.initialize(&_eventMask, NODE_SHARED_MEMORY_BYTE_LENGTH);
    return _sharedMemoryActor.getSharedArrayBufferObject();
}

Component *Node::getUIComponent(uint32_t typeId) const {
#if defined(CC_NATIVE_COMPONENT_API)
    for (Component *component : _components) {
        if (component->getTypeId() == typeId) return component;
    }
#else
    // Preserve the legacy backend query order in OFF rollback builds.
    if (typeId != 0) {
        for (Component *component : _components) {
            if (component->getTypeId() == typeId) return component;
        }
    }
    for (Component *component : _uiComponents) {
        if (component != nullptr && component->getTypeId() == typeId) {
            return component;
        }
    }
#endif
    return nullptr;
}

void Node::notifyUITransformChanged() {
    // A layout listener can synchronously replace another renderer.
    const auto owned = _components;
#if !defined(CC_NATIVE_COMPONENT_API)
    const auto borrowed = _uiComponents;
#endif
    for (const auto &item : owned) {
        if (item->getNode() == this) item->onUITransformChanged();
    }
#if !defined(CC_NATIVE_COMPONENT_API)
    for (auto *item : borrowed) {
        if (std::find(_uiComponents.begin(), _uiComponents.end(), item) != _uiComponents.end()) item->onUITransformChanged();
    }
#endif
}

void Node::addUIComponent(Component *component) {
#if defined(CC_NATIVE_COMPONENT_API)
    static_cast<void>(component);
#else
    if (component == nullptr || component->isManagedComponent()) {
        return;
    }
    auto it = std::find(_uiComponents.begin(), _uiComponents.end(), component);
    if (it == _uiComponents.end()) {
        _uiComponents.push_back(component);
        if (component->getTypeId() == static_cast<uint32_t>(UIComponentTypeId::UITransform)) {
            notifyUITransformChanged();
        }
    }
#endif
}

void Node::removeUIComponent(Component *component) {
#if defined(CC_NATIVE_COMPONENT_API)
    static_cast<void>(component);
#else
    auto it = std::find(_uiComponents.begin(), _uiComponents.end(), component);
    if (it != _uiComponents.end()) {
        _uiComponents.erase(it);
        if (component->getTypeId() == static_cast<uint32_t>(UIComponentTypeId::UITransform)) {
            notifyUITransformChanged();
        }
    }
#endif
}

void Node::onBatchCreated(bool dontChildPrefab) {
    static_cast<void>(dontChildPrefab);
    struct Frame {
        Node *node;
        size_t next{0};
        bool entered{false};
    };
    std::vector<Frame> pending{{this}};
    while (!pending.empty()) {
        auto &frame = pending.back();
        if (!frame.entered) {
            frame.node->setChangedFlags(static_cast<uint32_t>(TransformBit::TRS));
            frame.node->_transformFlags |= static_cast<uint32_t>(TransformBit::TRS | TransformBit::SKEW);
            frame.entered = true;
        }
        if (frame.next == frame.node->_children.size()) {
            pending.pop_back();
            continue;
        }
        const auto index = frame.next++;
        auto *child = frame.node->_children[index].get();
        child->_siblingIndex = static_cast<index_t>(index);
        pending.push_back({child});
    }
}

Node *Node::instantiate(Node *source, bool isSyncedNode) {
    NodeCloneContext context;
    return context.clone(source, isSyncedNode);
}

Node *Node::createCloneInstance() const {
    if (_exactClass != &CLASS) return nullptr;
#if !defined(CC_NATIVE_COMPONENT_API)
    if (!_uiComponents.empty()) return nullptr;
#endif
    auto *node = new Node();
    node->addRef();
    return node;
}

namespace {
uint32_t cloneTuplePatch(uint32_t first, std::initializer_list<std::pair<float, float>> coordinates) {
    bool same = true;
    for (const auto &part : coordinates) {
        const double a = part.first, b = part.second;
        if (!(std::fabs(a - b) <= 0.000001 * std::max({1.0, std::fabs(a), std::fabs(b)}))) same = false;
    }
    if (same) return 0;
    uint32_t mask = 0;
    for (const auto &part : coordinates) {
        if (part.first != part.second) mask |= first;
        first <<= 1;
    }
    return mask;
}
} // namespace

uint32_t Node::getClonePatch() const {
    using Fields = NodeCloneContext;
    uint32_t mask = (!_name.empty() ? Fields::NAME : 0U) |
                    (_objFlags != Flags::ZERO ? Fields::FLAGS : 0U) |
                    (!_active ? Fields::ACTIVE : 0U) |
                    (_isStatic ? Fields::STATIC : 0U) |
                    (_layer != static_cast<uint32_t>(Layers::LayerList::DEFAULT) ? Fields::LAYER : 0U) |
                    (_mobility != MobilityMode::Static ? Fields::MOBILITY : 0U) |
                    (_skewType != static_cast<uint8_t>(SkewType::NONE) ? Fields::SKEW_TYPE : 0U) |
                    (_skewX != 0.F ? Fields::SKEW_X : 0U) |
                    (_skewY != 0.F ? Fields::SKEW_Y : 0U);
    mask |= cloneTuplePatch(Fields::POSITION_X, {{_localPosition.x, 0.F}, {_localPosition.y, 0.F}, {_localPosition.z, 0.F}});
    mask |= cloneTuplePatch(Fields::ROTATION_X, {{_localRotation.x, 0.F}, {_localRotation.y, 0.F}, {_localRotation.z, 0.F}, {_localRotation.w, 1.F}});
    mask |= cloneTuplePatch(Fields::SCALE_X, {{_localScale.x, 1.F}, {_localScale.y, 1.F}, {_localScale.z, 1.F}});
    mask |= cloneTuplePatch(Fields::EULER_X, {{_euler.x, 0.F}, {_euler.y, 0.F}, {_euler.z, 0.F}});
    return mask;
}

bool Node::copyCloneState(Node &target, NodeCloneContext &context) const {
    using Fields = NodeCloneContext;
    if (!context.appliesPatches()) {
        target._name = _name;
        target._objFlags = _objFlags & Flags::PERSISTENT_MASK;
        target._active = _active;
        target._isStatic = _isStatic;
        target._layer = _layer;
        target._mobility = _mobility;
        target._localPosition = _localPosition;
        target._localRotation = _localRotation;
        target._localScale = _localScale;
        target._euler = _euler;
        target._eulerDirty = _eulerDirty;
        target._skewType = _skewType;
        target._skewX = _skewX;
        target._skewY = _skewY;
        target.syncScriptTransformState(TransformBit::TRS);
        return true;
    }
    const auto mask = context.getCopyPatch(this);
    if ((mask & Fields::NAME) != 0) target._name = _name;
    if ((mask & Fields::FLAGS) != 0) target._objFlags = _objFlags & Flags::PERSISTENT_MASK;
    if ((mask & Fields::ACTIVE) != 0) target._active = _active;
    if ((mask & Fields::STATIC) != 0) target._isStatic = _isStatic;
    if ((mask & Fields::LAYER) != 0) target._layer = _layer;
    if ((mask & Fields::MOBILITY) != 0) target._mobility = _mobility;
    const auto copy = [&](Fields::Field field, float source, float &destination) {
        if ((mask & field) != 0) destination = source;
    };
    copy(Fields::POSITION_X, _localPosition.x, target._localPosition.x);
    copy(Fields::POSITION_Y, _localPosition.y, target._localPosition.y);
    copy(Fields::POSITION_Z, _localPosition.z, target._localPosition.z);
    copy(Fields::ROTATION_X, _localRotation.x, target._localRotation.x);
    copy(Fields::ROTATION_Y, _localRotation.y, target._localRotation.y);
    copy(Fields::ROTATION_Z, _localRotation.z, target._localRotation.z);
    copy(Fields::ROTATION_W, _localRotation.w, target._localRotation.w);
    copy(Fields::SCALE_X, _localScale.x, target._localScale.x);
    copy(Fields::SCALE_Y, _localScale.y, target._localScale.y);
    copy(Fields::SCALE_Z, _localScale.z, target._localScale.z);
    copy(Fields::EULER_X, _euler.x, target._euler.x);
    copy(Fields::EULER_Y, _euler.y, target._euler.y);
    copy(Fields::EULER_Z, _euler.z, target._euler.z);
    if (!context.appliesPatches())
        target._eulerDirty = _eulerDirty;
    else if ((mask & Fields::ROTATION_X) != 0 || (mask & Fields::ROTATION_Y) != 0 || (mask & Fields::ROTATION_Z) != 0 || (mask & Fields::ROTATION_W) != 0)
        target._eulerDirty = true;
    if ((mask & Fields::SKEW_TYPE) != 0) target._skewType = _skewType;
    copy(Fields::SKEW_X, _skewX, target._skewX);
    copy(Fields::SKEW_Y, _skewY, target._skewY);
    if (target._scriptTransformState) {
        const float values[]{target._localPosition.x, target._localPosition.y, target._localPosition.z,
                             target._localRotation.x, target._localRotation.y, target._localRotation.z, target._localRotation.w,
                             target._localScale.x, target._localScale.y, target._localScale.z};
        for (uint32_t index = 0; index < 10; ++index) {
            if (mask & (Fields::POSITION_X << index)) target._scriptTransformState->values[index] = values[index];
        }
    }
    return true;
}

bool Node::onHierarchyChangedBase(Node *oldParent) { // NOLINT(misc-unused-parameters)
    Node *newParent = _parent;
    auto *scene = dynamic_cast<Scene *>(newParent);
    if (isPersistNode() && scene == nullptr) {
        emit<RemovePersistRootNode>();
#if CC_EDITOR
        debug::warnID(1623);
#endif
    }
#if CC_EDITOR
    auto *curScene = getScene();
    const bool inCurrentSceneBefore = oldParent && oldParent->isChildOf(curScene);
    const bool inCurrentSceneNow = newParent && newParent->isChildOf(curScene);
    if (!inCurrentSceneBefore && inCurrentSceneNow) {
        // attached
        this->notifyEditorAttached(true);
    } else if (inCurrentSceneBefore && !inCurrentSceneNow) {
        // detached
        this->notifyEditorAttached(false);
    }
    // conflict detection
    // _Scene.DetectConflict.afterAddChild(this);
#endif

    bool shouldActiveNow = isActive() && !!(newParent && newParent->isActiveInHierarchy());
    if (isActiveInHierarchy() != shouldActiveNow) {
        if (auto *runtime = NodeActivator::getRuntime()) {
            if (!runtime->activateNode(this, shouldActiveNow)) {
                return false;
            }
        }
        return notifyActiveNode(shouldActiveNow);
    }
    return true;
}

void Node::setActive(bool isActive) {
    trySetActive(isActive);
}

bool Node::trySetActive(bool isActive) {
    IntrusivePtr<Node> lifetime;
    if (getRefCount()) lifetime.reset(this);
    uint8_t isActiveU8 = isActive ? 1 : 0;
    if (_active != isActiveU8) {
        _active = isActiveU8;
        Node *parent = _parent;
        if (parent) {
            bool couldActiveInScene = parent->isActiveInHierarchy();
            if (couldActiveInScene) {
                if (auto *runtime = NodeActivator::getRuntime()) {
                    if (!runtime->activateNode(this, isActive)) {
                        return false;
                    }
                }
                return notifyActiveNode(isActive);
            }
        }
    }
    return true;
}

void Node::pauseSystemEvents(bool recursive) {
    getRuntimeEventProcessor()->setEnabled(false, recursive);
}

void Node::resumeSystemEvents(bool recursive) {
    getRuntimeEventProcessor()->setEnabled(true, recursive);
}

bool Node::notifyPostActivated(bool active) {
    if (auto *processor = getRuntimeEventProcessor(false)) {
        RuntimeEventTarget::Event event;
        event.arguments[0] = static_cast<CCObject *>(this);
        event.arguments[1] = active;
        if (!processor->emit("active-changed", event)) return false;
    }
    // Public activation listeners run first, including recursive pause/resume.
    // Always invalidate ordering, even if they already selected this state.
    auto *processor = getRuntimeEventProcessor();
    if (processor->isEnabled() == active) NodeEventProcessor::markInputOrderDirty();
    processor->setEnabled(active);
    if (active) {
        invalidateChildren(TransformBit::TRS);
        for (Component *component : _components) {
            if (auto *renderer = Component::cast<UIRenderer>(component)) renderer->markForUpdateRenderData();
        }
    }
    return true;
}

bool Node::notifyActiveNode(bool active) {
    emit<ActiveNode>(active);
    if (auto *processor = getRuntimeEventProcessor(false)) {
        RuntimeEventTarget::Event event;
        event.arguments[0] = static_cast<CCObject *>(this);
        return processor->emit("active-in-hierarchy-changed", event);
    }
    return true;
}

void Node::setParent(Node *parent, bool isKeepWorld /* = false */) {
    trySetParent(parent, isKeepWorld);
}

bool Node::trySetParent(Node *parent, bool isKeepWorld) {
    IntrusivePtr<Node> destructionParent;
    if (isKeepWorld) {
        updateWorldTransform();
    }

    if (_parent == parent) {
        return true;
    }
    NodeEventProcessor::markInputOrderDirty();

    Node *oldParent = _parent;
    Node *newParent = parent;
    // Container removal may release the last owner before insertion. Keep
    // this node and both parents alive across synchronous hierarchy callbacks.
    IntrusivePtr<Node> lifetime(getRefCount() ? this : nullptr);
    IntrusivePtr<Node> oldParentLifetime(oldParent && oldParent->getRefCount() ? oldParent : nullptr);
    IntrusivePtr<Node> newParentLifetime(newParent && newParent->getRefCount() ? newParent : nullptr);
#if CC_DEBUG > 0
    if (oldParent && (oldParent->_objFlags & Flags::DEACTIVATING) == Flags::DEACTIVATING) {
        debug::errorID(3821);
    }
#endif
    destructionParent = std::move(_destructionParent);
    _parent = newParent;
    _siblingIndex = 0;
    onSetParent(oldParent, isKeepWorld);
    emit<ParentChanged>(oldParent);
    if (oldParent) {
        if (!(oldParent->_objFlags & Flags::DESTROYING)) {
            index_t removeAt = getIdxOfChild(oldParent->_children, this);
            // TODO(): DEV
            /*if (DEV && removeAt < 0) {
                errorID(1633);
                return;
            }*/
            if (removeAt < 0) {
                return true;
            }
            oldParent->_children.erase(oldParent->_children.begin() + removeAt);
            oldParent->updateSiblingIndex();
            if (!oldParent->notifyChildChanged(this, false)) {
                return false;
            }
        }
    }
    if (newParent) {
#if CC_DEBUG > 0
        if ((newParent->_objFlags & Flags::DEACTIVATING) == Flags::DEACTIVATING) {
            debug::errorID(3821);
        }
#endif
        newParent->_children.emplace_back(this);
        _siblingIndex = static_cast<index_t>(newParent->_children.size() - 1);
        if (!newParent->notifyChildChanged(this, true)) {
            return false;
        }
    }
    return onHierarchyChanged(oldParent);
}

void Node::walk(const WalkCallback &preFunc) {
    walk(preFunc, nullptr);
}

void Node::walk(const WalkCallback &preFunc, const WalkCallback &postFunc) { // NOLINT(misc-no-recursion)
    if (preFunc) {
        preFunc(this);
    }

    for (const auto &child : _children) {
        if (child) {
            child->walk(preFunc, postFunc);
        }
    }

    if (postFunc) {
        postFunc(this);
    }
}

bool Node::canAttachComponent() const {
    return !(_objFlags & (Flags::DESTROYING | Flags::DESTROYED | Flags::TO_DESTROY));
}

bool Node::addComponent(Component *component) {
    if (!component || component->_node || component->getKind() != Component::Kind::Native) return false;
    // The generated constructor owns the first reference. Move the instance
    // into the same owning array used by native factories.
    const bool needsId = component->_componentId.empty();
    if (needsId) component->_componentId = Component::nextComponentId();
    const bool wasBound = component->_attachedThroughBinding;
    component->_attachedThroughBinding = true;
    if (!attachComponent(component)) {
        if (!component->_node) {
            if (needsId) component->_componentId.clear();
            component->_attachedThroughBinding = wasBound;
        }
        return false;
    }
    if (auto *canvas = Component::cast<Canvas>(component)) canvas->ensureRenderRoot();
    return component->getNode() == this;
}

void Node::setActiveInHierarchyFromScript(bool active) {
    setActiveInHierarchy(active);
    const auto components = _components;
    auto &activator = NodeActivator::getComponentRuntime();
    for (const auto &component : components) {
        if (!component->_attachedThroughBinding || component->getNode() != this) continue;
        const bool completed = active ? activator.activateComponent(component.get())
                                      : activator.setEffectiveEnabled(component.get(), false);
        if (!completed || isActiveInHierarchy() != active) return;
    }
}

bool Node::attachComponent(Component *component) {
    if (!canAttachComponent() || !component || !component->getRefCount() ||
        component->_node || deferred::isCommitting(component) || !isObjectValid(component, true) || !!(component->_objFlags & Flags::DESTROYING)) {
        return false;
    }
#if !defined(CC_NATIVE_COMPONENT_API)
    if (!component->isManagedComponent()) return false;
    if (component->getKind() == Component::Kind::Script && static_cast<ScriptComponent *>(component)->getScriptClassId().empty()) return false;
#else
    if (component->getKind() == Component::Kind::Script) return false;
#endif
    auto *root = Component::cast<RenderRoot2D>(component);
    if (Component::cast<Canvas>(component) && getComponent<Canvas>()) return false;
    auto *implicitRoot = root ? getComponent<RenderRoot2D>() : nullptr;
    IntrusivePtr<Component> lifetime(component);
    _components.emplace_back(lifetime);
    component->_node = this;
    ++_componentVersion;
    NodeEventProcessor::markInputOrderDirty();
    if (implicitRoot && implicitRoot->isCanvasDependency() && !root->isCanvasDependency() && !implicitRoot->destroyImmediate()) {
        // The removal listener can mutate the list before failing. Undo
        // this insertion before it publishes wrapper ownership or activates.
        const auto inserted = std::find(_components.begin(), _components.end(), component);
        if (inserted != _components.end()) {
            component->_node = nullptr;
            _components.erase(inserted);
            ++_componentVersion;
            NodeEventProcessor::markInputOrderDirty();
        }
        return false;
    }
    if (component->_node != this) return false;
    // Loaded components keep their one-shot load state across a list replacement.
    if (!!(component->_objFlags & Flags::IS_ON_LOAD_CALLED)) component->onAttach();
    if (component->getTypeId() == static_cast<uint32_t>(UIComponentTypeId::UITransform)) notifyUITransformChanged();
    return component->_node == this;
}

bool Node::attachCreatedComponent(Component *created, bool notify) {
    IntrusivePtr<Component> component;
    component.swap(&created); // Take the reference returned by Component::create.
    auto *canvas = Component::cast<Canvas>(component.get());
    if (notify && (canvas || Component::cast<RenderRoot2D>(component.get())) &&
        !getComponent<UITransform>() && !addComponent<UITransform>()) return false;
    if (!attachComponent(component.get())) return false;
    if (canvas) {
        canvas->ensureRenderRoot();
        if (component->getNode() != this) return false;
    }
    if (notify) {
        auto *processor = getRuntimeEventProcessor(false);
        if (processor && processor->listeners(false).has("component-added")) {
            RuntimeEventTarget::Event event;
            event.arguments[0] = static_cast<CCObject *>(component.get());
            if (!processor->emit("component-added", event) || component->getNode() != this) return false;
        }
        if (componentAdded && (!componentAdded(this, component.get()) || component->getNode() != this)) return false;
    }
    if (isActiveInHierarchy()) {
        auto *runtime = NodeActivator::getRuntime();
        if (runtime && !runtime->activateComponent(component.get())) return false;
    }
    return component->getNode() == this;
}

void Node::setComponentAddedCallback(ComponentAddedCallback callback) {
    componentAdded = callback;
}

bool Node::removeComponent(Component *component) {
    auto it = std::find(_components.begin(), _components.end(), component);
    if (it == _components.end()) return false;
    IntrusivePtr<Component> lifetime(*it);
    if (auto *runtime = component->getActivator()) {
        // onDisable can mutate the array, including removing this very entry.
        if (!runtime->componentWillUnmount(component)) return false;
        it = std::find(_components.begin(), _components.end(), component);
        if (it == _components.end()) return true;
    }
    _components.erase(it);
    if (!!(component->_objFlags & Flags::IS_ON_LOAD_CALLED) || component->getTypeId() == Canvas::TYPE_ID) component->onDetach();
    component->_node = nullptr;
    ++_componentVersion;
    NodeEventProcessor::markInputOrderDirty();
    if (component->getTypeId() == static_cast<uint32_t>(UIComponentTypeId::UITransform)) notifyUITransformChanged();
    return true;
}

bool Node::removeComponent(Component *component, bool immediate) {
    if (!immediate) return removeComponent(component);
    return component && component->getNode() == this && component->destroyImmediate();
}

#if defined(CC_NATIVE_COMPONENT_API)
ScriptComponent *Node::addScriptComponent(const ccstd::string & /*classId*/, uint8_t /*hooks*/, int32_t /*order*/) {
    return nullptr;
}
#else
ScriptComponent *Node::addScriptComponent(const ccstd::string &classId, uint8_t hooks, int32_t order) {
    return classId.empty() ? nullptr : addComponent<ScriptComponent>(classId, hooks, order);
}
#endif

ScriptComponent *Node::getScriptComponent(const ccstd::string &classId) const {
    for (Component *component : _components) {
        if (component->getKind() != Component::Kind::Script) continue;
        auto *script = static_cast<ScriptComponent *>(component);
        if (script->getScriptClassId() == classId) return script;
    }
    return nullptr;
}

void Node::clearOwnedComponents() {
    if (_components.empty()) return;
    ccstd::vector<IntrusivePtr<Component>> components;
    components.swap(_components);
    ++_componentVersion;
    NodeEventProcessor::markInputOrderDirty();
    auto *runtime = NodeActivator::getRuntime();
    for (Component *component : components) {
        if (runtime && runtime->getFrameScheduler()) runtime->getFrameScheduler()->remove(component);
        component->_node = nullptr;
        if (!!(component->_objFlags & Flags::IS_ON_LOAD_CALLED)) component->onDetach();
    }
    // Physical destruction may run during GC or VM shutdown.
    for (Component *component : components) {
        component->releaseResources();
        component->_objFlags |= Flags::DESTROYED;
    }
}

bool Node::onPreDestroyBase() {
    Flags destroyingFlag = Flags::DESTROYING;
    _objFlags |= destroyingFlag;
    bool destroyByParent = (!!_parent) && (!!(_parent->_objFlags & destroyingFlag));
#if CC_EDITOR
    if (!destroyByParent) {
        this->notifyEditorAttached(false);
    }
#endif
    if (isPersistNode()) {
        emit<RemovePersistRootNode>();
    }
    if (!destroyByParent) {
        if (_parent) {
            emit<ParentChanged>(this);
            index_t childIdx = getIdxOfChild(_parent->_children, this);
            if (childIdx != -1) {
                // The child no longer keeps its parent reachable through the
                // owning tree. A failed callback still exposes _parent.
                if (_parent->getRefCount()) _destructionParent.reset(_parent);
                _parent->_children.erase(_parent->_children.begin() + childIdx);
            }
            _siblingIndex = 0;
            _parent->updateSiblingIndex();
            _parent->notifyChildChanged(this, false);
        }
    }

    // NOTE: The following code is not needed now since we override Node._onPreDestroy in node.jsb.ts
    //  and the logic will be done in TS.
    //     emit(NodeEventType::NODE_DESTROYED, this);
    //     for (const auto &child : _children) {
    //         child->destroyImmediate();
    //     }
    //
    //     emit(EventTypesToJS::NODE_DESTROY_COMPONENTS);

    offAll();
    return destroyByParent;
}

Node *Node::getChildByName(const ccstd::string &name) const {
    if (name.empty()) {
        CC_LOG_INFO("Invalid name");
        return nullptr;
    }
    for (const auto &child : _children) {
        if (child->_name == name) {
            return child;
        }
    }
    return nullptr;
}

void Node::setScene(Node *node) {
    node->updateScene();
}

void Node::updateScene() {
    _scene = _parent ? _parent->_scene : nullptr;
    emit<SceneUpdated>(_scene);
}

/* static */
index_t Node::getIdxOfChild(const ccstd::vector<IntrusivePtr<Node>> &child, Node *target) {
    auto iteChild = std::find(child.begin(), child.end(), target);
    if (iteChild != child.end()) {
        return static_cast<index_t>(iteChild - child.begin());
    }
    return CC_INVALID_INDEX;
}

Node *Node::getChildByUuid(const ccstd::string &uuid) const {
    if (uuid.empty()) {
        CC_LOG_INFO("Invalid uuid");
        return nullptr;
    }
    for (const auto &child : _children) {
        if (child->_id == uuid) {
            return child;
        }
    }
    return nullptr;
}

bool Node::isChildOf(Node *parent) const {
    const Node *child = this;
    do {
        if (child == parent) {
            return true;
        }
        child = child->_parent;
    } while (child);
    return false;
}

void Node::removeAllChildren() {
    for (auto i = static_cast<index_t>(_children.size() - 1); i >= 0; --i) {
        if (_children[i]) {
            _children[i]->setParent(nullptr);
        }
    }
    _children.clear();
}

void Node::setSiblingIndex(index_t index) {
    if (!_parent) {
        return;
    }
    if (!!(_parent->_objFlags & Flags::DEACTIVATING)) {
        debug::errorID(3821);
        return;
    }
    ccstd::vector<IntrusivePtr<Node>> &siblings = _parent->_children;
    index = index >= 0 ? index : static_cast<index_t>(siblings.size()) + index;
    index = index >= 0 ? index : 0;
    index_t oldIdx = getIdxOfChild(siblings, this);
    if (index != oldIdx) {
        // Erasing the parent-owned entry must not delete this node before
        // insertion. Public order callbacks can also detach the parent.
        IntrusivePtr<Node> lifetime(getRefCount() ? this : nullptr);
        IntrusivePtr<Node> parentLifetime(_parent->getRefCount() ? _parent : nullptr);
        NodeEventProcessor::markInputOrderDirty();
        if (oldIdx != CC_INVALID_INDEX) {
            siblings.erase(siblings.begin() + oldIdx);
        }
        if (index < siblings.size()) {
            siblings.insert(siblings.begin() + index, this);
        } else {
            siblings.emplace_back(this);
        }
        _parent->updateSiblingIndex();
        emit<SiblingIndexChanged>(index);
    }
}

Node *Node::getChildByPath(const ccstd::string &path) const {
    size_t end = 0;
    ccstd::vector<ccstd::string> segments = StringUtil::split(path, "/");
    auto *lastNode = const_cast<Node *>(this);
    for (const ccstd::string &segment : segments) {
        if (segment.empty()) {
            continue;
        }
        Node *next{nullptr};
        if (lastNode) {
            for (const auto &child : lastNode->_children) {
                if (child->_name == segment) {
                    next = child;
                    break;
                }
            }
            lastNode = next;
        } else {
            break;
        }
    }
    return lastNode;
}

//
void Node::setPositionInternal(float x, float y, float z, bool calledFromJS) {
    if (_localPosition.approxEquals({x, y, z})) {
        return;
    }

    _localPosition.set(x, y, z);
    invalidateChildren(TransformBit::POSITION);

    if ((_eventMask & TRANSFORM_ON) || _nativeTransformUsers) {
        emit<TransformChanged>(TransformBit::POSITION);
    }

    if (!calledFromJS) {
        notifyLocalPositionUpdated();
    }
}

void Node::setRotationInternal(float x, float y, float z, float w, bool calledFromJS) {
    if (_localRotation.approxEquals({x, y, z, w})) {
        return;
    }

    _localRotation.set(x, y, z, w);
    _eulerDirty = true;

    invalidateChildren(TransformBit::ROTATION);

    if ((_eventMask & TRANSFORM_ON) || _nativeTransformUsers) {
        emit<TransformChanged>(TransformBit::ROTATION);
    }

    if (!calledFromJS) {
        notifyLocalRotationUpdated();
    }
}

void Node::setRotationFromEuler(float x, float y, float z) {
    _euler.set(x, y, z);
    Quaternion::fromEuler(x, y, z, &_localRotation);
    _eulerDirty = false;
    invalidateChildren(TransformBit::ROTATION);
    if ((_eventMask & TRANSFORM_ON) || _nativeTransformUsers) {
        emit<TransformChanged>(TransformBit::ROTATION);
    }

    notifyLocalRotationUpdated();
}

void Node::setScaleInternal(float x, float y, float z, bool calledFromJS) {
    if (_localScale.approxEquals({x, y, z})) {
        return;
    }

    _localScale.set(x, y, z);

    invalidateChildren(TransformBit::SCALE);
    if ((_eventMask & TRANSFORM_ON) || _nativeTransformUsers) {
        emit<TransformChanged>(TransformBit::SCALE);
    }

    if (!calledFromJS) {
        notifyLocalScaleUpdated();
    }
}
void Node::updateWorldTransform() { // NOLINT(misc-no-recursion)
    uint32_t dirtyBits = 0;
    updateWorldTransformRecursive(dirtyBits);
}

void Node::updateLocalMatrixBySkew(Mat4 *outLocalMatrix) const {
    if (_skewX == 0 && _skewY == 0) {
        return;
    }

    float *m = outLocalMatrix->m;

    if (_skewType == static_cast<uint8_t>(SkewType::ROTATIONAL)) {
        const float radiansX = -mathutils::toRadian(_skewX);
        const float radiansY = mathutils::toRadian(_skewY);
        const float cx = cosf(radiansX);
        const float sx = sinf(radiansX);
        const float cy = cosf(radiansY);
        const float sy = sinf(radiansY);

        const float m00 = m[0];
        const float m01 = m[1];
        const float m04 = m[4];
        const float m05 = m[5];

        m[0] = cy * m00 - sx * m01;
        m[1] = sy * m00 + cx * m01;
        m[4] = cy * m04 - sx * m05;
        m[5] = sy * m04 + cx * m05;
    } else {
        const float skewX = tanf(mathutils::toRadian(_skewX));
        const float skewY = tanf(mathutils::toRadian(_skewY));
        const float a = m[0];
        const float b = m[1];
        const float c = m[4];
        const float d = m[5];
        m[0] = a + c * skewY;
        m[1] = b + d * skewY;
        m[4] = c + a * skewX;
        m[5] = d + b * skewX;
    }
}

void Node::updateWorldTransformRecursive(uint32_t &dirtyBits) { // NOLINT(misc-no-recursion)
    const uint32_t currDirtyBits = _transformFlags;
    if (!currDirtyBits) {
        return;
    }

    Node *parent = getParent();
    if (parent && parent->_transformFlags) {
        parent->updateWorldTransformRecursive(dirtyBits);
    }
    dirtyBits |= currDirtyBits;
    bool positionDirty = dirtyBits & static_cast<uint32_t>(TransformBit::POSITION);
    bool rotationScaleSkewDirty = dirtyBits & static_cast<uint32_t>(TransformBit::RSS);
    bool foundSkewInAncestor = false;
    if (parent) {
        if (positionDirty && !rotationScaleSkewDirty) {
            _worldPosition.transformMat4(_localPosition, parent->_worldMatrix);
            _worldMatrix.m[12] = _worldPosition.x;
            _worldMatrix.m[13] = _worldPosition.y;
            _worldMatrix.m[14] = _worldPosition.z;
        }
        if (rotationScaleSkewDirty) {
            static Mat4 tempMat4;
            static Mat4 localMatrix;
            Mat4 *originalWorldMatrix = &_worldMatrix;
            Mat4::fromRTS(_localRotation, _localPosition, _localScale, &localMatrix);
            if (skewCompCount > 0) {
                foundSkewInAncestor = findSkewAndGetOriginalWorldMatrix(_parent, &tempMat4);
                if ((_skewType != static_cast<uint8_t>(SkewType::NONE)) || foundSkewInAncestor) {
                    // Save the original world matrix without skew side effect.
                    Mat4::multiply(tempMat4, localMatrix, &tempMat4);
                    originalWorldMatrix = &tempMat4;

                    if (_skewType != static_cast<uint8_t>(SkewType::NONE)) {
                        updateLocalMatrixBySkew(&localMatrix);
                    }
                }
            }
            Mat4::multiply(parent->_worldMatrix, localMatrix, &_worldMatrix);
            const bool rotChanged = dirtyBits & static_cast<uint32_t>(TransformBit::ROTATION);
            Quaternion *rotTmp = rotChanged ? &_worldRotation : nullptr;
            Mat4::toRTS(*originalWorldMatrix, rotTmp, &_worldPosition, &_worldScale);
            if (skewCompCount > 0 && foundSkewInAncestor) {
                // NOTE: world position from Mat4.toSRT(originalWorldMatrix, ...) will not consider the skew factor.
                // So we need to update the world position manually here.
                Vec3::transformMat4(_localPosition, parent->_worldMatrix, &_worldPosition);
            }
        }
    } else {
        if (dirtyBits & static_cast<uint32_t>(TransformBit::POSITION)) {
            _worldPosition.set(_localPosition);
            _worldMatrix.m[12] = _worldPosition.x;
            _worldMatrix.m[13] = _worldPosition.y;
            _worldMatrix.m[14] = _worldPosition.z;
        }
        if (dirtyBits & static_cast<uint32_t>(TransformBit::RSS)) {
            if (dirtyBits & static_cast<uint32_t>(TransformBit::ROTATION)) {
                _worldRotation.set(_localRotation);
            }
            if (dirtyBits & static_cast<uint32_t>(TransformBit::SCALE)) {
                _worldScale.set(_localScale);
            }
            Mat4::fromRTS(_worldRotation, _worldPosition, _worldScale, &_worldMatrix);
            if (_skewType != static_cast<uint8_t>(SkewType::NONE)) {
                updateLocalMatrixBySkew(&_worldMatrix);
            }
        }
    }

    _transformFlags = (static_cast<uint32_t>(TransformBit::NONE));
}

const Mat4 &Node::getWorldMatrix() const { // NOLINT(misc-no-recursion)
    const_cast<Node *>(this)->updateWorldTransform();
    return _worldMatrix;
}

Mat4 Node::getWorldRS() {
    updateWorldTransform();
    Mat4 target{_worldMatrix};
    target.m[12] = target.m[13] = target.m[14] = 0;
    return target;
}

Mat4 Node::getWorldRT() {
    updateWorldTransform();
    Mat4 target;
    Mat4::fromRT(_worldRotation, _worldPosition, &target);
    return target;
}

void Node::invalidateChildren(TransformBit dirtyBit) { // NOLINT(misc-no-recursion)
    auto curDirtyBit{static_cast<uint32_t>(dirtyBit)};
    const uint32_t hasChangedFlags = getChangedFlags();
    const uint32_t transformFlags = _transformFlags;
    if (isValid() && !getIsSkipTransformUpdate() && (transformFlags & hasChangedFlags & curDirtyBit) != curDirtyBit) {
        _transformFlags = (transformFlags | curDirtyBit);
        setChangedFlags(hasChangedFlags | curDirtyBit);
        // Owned renderers must receive the same invalidation as legacy backends.
        // A callback can detach/destroy components; keep the snapshot alive.
        IntrusivePtr<Node> lifetime(getRefCount() ? this : nullptr);
        const auto owned = _components;
        for (const auto &component : owned) {
            if (component->getNode() == this) component->onWorldTransformDirty();
        }
#if !defined(CC_NATIVE_COMPONENT_API)
        for (auto *component : _uiComponents) component->onWorldTransformDirty();
#endif

        for (Node *child : getChildren()) {
            child->invalidateChildren(dirtyBit | TransformBit::POSITION);
        }
    }
}

void Node::setWorldPosition(float x, float y, float z) {
    bool forceUpdate = _parent != nullptr && (_transformFlags & static_cast<uint32_t>(TransformBit::POSITION)) != static_cast<uint32_t>(TransformBit::NONE);

    if (!forceUpdate && _worldPosition.approxEquals({x, y, z})) {
        return;
    }

    _worldPosition.set(x, y, z);
    if (_parent) {
        _parent->updateWorldTransform();
        Mat4 invertWMat{_parent->_worldMatrix};
        invertWMat.inverse();
        _localPosition.transformMat4(_worldPosition, invertWMat);
    } else {
        _localPosition.set(_worldPosition);
    }
    notifyLocalPositionUpdated();

    invalidateChildren(TransformBit::POSITION);

    if ((_eventMask & TRANSFORM_ON) || _nativeTransformUsers) {
        emit<TransformChanged>(TransformBit::POSITION);
    }
}

const Vec3 &Node::getWorldPosition() const {
    const_cast<Node *>(this)->updateWorldTransform();
    return _worldPosition;
}

void Node::setWorldRotation(float x, float y, float z, float w) {
    bool forceUpdate = _parent != nullptr && (_transformFlags & static_cast<uint32_t>(TransformBit::ROTATION)) != static_cast<uint32_t>(TransformBit::NONE);

    if (!forceUpdate && _worldRotation.approxEquals({x, y, z, w})) {
        return;
    }

    _worldRotation.set(x, y, z, w);
    if (_parent) {
        _parent->updateWorldTransform();
        _localRotation.set(_parent->_worldRotation.getConjugated());
        _localRotation.multiply(_worldRotation);
    } else {
        _localRotation.set(_worldRotation);
    }

    _eulerDirty = true;

    notifyLocalRotationUpdated();

    invalidateChildren(TransformBit::ROTATION);

    if ((_eventMask & TRANSFORM_ON) || _nativeTransformUsers) {
        emit<TransformChanged>(TransformBit::ROTATION);
    }
}

const Quaternion &Node::getWorldRotation() const { // NOLINT(misc-no-recursion)
    const_cast<Node *>(this)->updateWorldTransform();
    return _worldRotation;
}

void Node::setWorldScale(float x, float y, float z) {
    bool forceUpdate = _parent != nullptr && (_transformFlags & static_cast<uint32_t>(TransformBit::SCALE)) != static_cast<uint32_t>(TransformBit::NONE);

    if (!forceUpdate && _worldScale.approxEquals({x, y, z})) {
        return;
    }

    TransformBit rotationFlag = TransformBit::NONE;
    if (_parent != nullptr) {
        updateWorldTransform(); // ensure reentryability

        if (_skewType != static_cast<uint8_t>(SkewType::NONE)) {
            Mat4::fromRTS(_localRotation, _localPosition, _localScale, &_worldMatrix);
            Mat4::multiply(_parent->_worldMatrix, _worldMatrix, &_worldMatrix);
        }

        float *m = _worldMatrix.m;
        Vec3 oldWorldScale(Vec3(m[0], m[1], m[2]).length(),
                           Vec3(m[4], m[5], m[6]).length(),
                           Vec3(m[8], m[9], m[10]).length());

        _worldScale.set(x, y, z);
        Mat3 localRS;
        Mat3 localRotInv;
        Mat4 worldMatrixTmp = _worldMatrix;
        Vec3 rescaleFactor;

        if (oldWorldScale.x == 0) {
            oldWorldScale.x = 1;
            worldMatrixTmp.m[0] = 1.F;
            rotationFlag = TransformBit::ROTATION;
        }

        if (oldWorldScale.y == 0) {
            oldWorldScale.y = 1;
            worldMatrixTmp.m[5] = 1.F;
            rotationFlag = TransformBit::ROTATION;
        }

        if (oldWorldScale.z == 0) {
            oldWorldScale.z = 1;
            worldMatrixTmp.m[10] = 1.F;
            rotationFlag = TransformBit::ROTATION;
        }

        rescaleFactor = _worldScale / oldWorldScale;

        // apply new world scale to temp world matrix
        worldMatrixTmp.scale(rescaleFactor); // need opt
        // get temp local matrix
        Mat4 tmpLocalTransform = _parent->getWorldMatrix().getInversed() * worldMatrixTmp;
        // convert to Matrix 3 x 3
        Mat3::fromMat4(tmpLocalTransform, &localRS);
        Mat3::fromQuat(_localRotation.getConjugated(), &localRotInv);
        // remove rotation part of the local matrix
        Mat3::multiply(localRotInv, localRS, &localRS);

        // extract scaling part from local matrix
        _localScale.x = Vec3{localRS.m[0], localRS.m[1], localRS.m[2]}.length();
        _localScale.y = Vec3{localRS.m[3], localRS.m[4], localRS.m[5]}.length();
        _localScale.z = Vec3{localRS.m[6], localRS.m[7], localRS.m[8]}.length();

        if (_localScale.x == 0 || _localScale.y == 0 || _localScale.z == 0) {
            rotationFlag = TransformBit::ROTATION;
        }
    } else {
        _worldScale.set(x, y, z);
        _localScale = _worldScale;
    }

    notifyLocalScaleUpdated();

    invalidateChildren(TransformBit::SCALE | rotationFlag);
    if ((_eventMask & TRANSFORM_ON) || _nativeTransformUsers) {
        emit<TransformChanged>(TransformBit::SCALE | rotationFlag);
    }
}

const Vec3 &Node::getWorldScale() const {
    const_cast<Node *>(this)->updateWorldTransform();
    return _worldScale;
}

void Node::setForward(const Vec3 &dir) {
    const float len = dir.length();
    Vec3 v3Temp = dir * (-1.F / len);
    Quaternion qTemp{Quaternion::identity()};
    Quaternion::fromViewUp(v3Temp, &qTemp);
    setWorldRotation(qTemp);
}

void Node::setAngle(float val) {
    if (_euler.approxEquals({0, 0, val})) {
        return;
    }

    _euler.set(0, 0, val);
    Quaternion::createFromAngleZ(val, &_localRotation);
    _eulerDirty = false;
    invalidateChildren(TransformBit::ROTATION);
    if ((_eventMask & TRANSFORM_ON) || _nativeTransformUsers) {
        emit<TransformChanged>(TransformBit::ROTATION);
    }

    notifyLocalRotationUpdated();
}

/* static */
bool Node::findSkewAndGetOriginalWorldMatrix(Node *node, Mat4 *out) {
    if (!node) {
        return false;
    }
    static ccstd::vector<Node *> tempNodes;
    tempNodes.resize(0);
    auto &ancestors = tempNodes;
    Node *startNode = nullptr;
    for (auto *cur = node; cur; cur = cur->_parent) {
        ancestors.emplace_back(cur);
        if (cur->_skewType != static_cast<uint8_t>(SkewType::NONE)) {
            startNode = cur;
        }
    }

    bool ret = false;
    Mat4 curMat4;
    if (startNode) {
        out->set(startNode->_parent->_worldMatrix); // Set the first no-skew node's world matrix to out.
        auto iter = std::find(ancestors.begin(), ancestors.end(), startNode);
        int64_t start = static_cast<int64_t>(iter - ancestors.begin());
        for (int64_t i = start; i >= 0; --i) {
            const auto *cur = ancestors[i];
            Mat4::fromRTS(cur->_localRotation, cur->_localPosition, cur->_localScale, &curMat4);
            Mat4::multiply(*out, curMat4, out);
        }
        ret = true;
    } else {
        out->set(node->_worldMatrix);
    }

    tempNodes.resize(0);
    return ret;
}

void Node::onSetParent(Node *oldParent, bool keepWorldTransform) {
    auto *newScene = _parent ? _parent->_scene : nullptr;
    if (_scene != newScene) walk(setScene);

    if (keepWorldTransform) {
        if (_parent) {
            _parent->updateWorldTransform();
            if (mathutils::approx<float>(_parent->_worldMatrix.determinant(), 0.F, mathutils::EPSILON)) {
                CC_LOG_WARNING("14300");
                _transformFlags |= static_cast<uint32_t>(TransformBit::TRS);
                updateWorldTransform();
            } else {
                const bool hasSkew = skewCompCount > 0;
                const auto *newParentMatrix = &_parent->_worldMatrix;
                Mat4 localMatrix;
                Mat4 tempMatrix;

                if (hasSkew) {
                    if (oldParent) {
                        // Calculate old parent's world matrix without skew side effect.
                        const bool foundSkewInOldParent = Node::findSkewAndGetOriginalWorldMatrix(oldParent, &tempMatrix);
                        Mat4::fromRTS(_localRotation, _localPosition, _localScale, &localMatrix);
                        const Mat4 &oldParentMatrix = foundSkewInOldParent ? tempMatrix : oldParent->_worldMatrix;
                        // Calculate current node's world matrix without skew side effect.
                        Mat4::multiply(oldParentMatrix, localMatrix, &_worldMatrix);
                    }

                    // Calculate new parent's world matrix without skew side effect.
                    const bool foundSkewInNewParent = Node::findSkewAndGetOriginalWorldMatrix(_parent, &tempMatrix);
                    if (foundSkewInNewParent) {
                        newParentMatrix = &tempMatrix;
                    }
                }

                // Calculate current node's new local transform
                localMatrix = newParentMatrix->getInversed() * _worldMatrix;
                Mat4::toRTS(localMatrix, &_localRotation, &_localPosition, &_localScale);
            }
        } else {
            _localPosition.set(_worldPosition);
            _localRotation.set(_worldRotation);
            _localScale.set(_worldScale);
        }

        notifyLocalPositionRotationScaleUpdated();
        _eulerDirty = true;
    }
    invalidateChildren(TransformBit::TRS);
}

void Node::rotate(const Quaternion &rot, NodeSpace ns /* = NodeSpace::LOCAL*/, bool calledFromJS /* = false*/) {
    Quaternion qTempA{rot};
    qTempA.normalize();
    if (ns == NodeSpace::LOCAL) {
        _localRotation *= qTempA;
    } else if (ns == NodeSpace::WORLD) {
        Quaternion qTempB{Quaternion::identity()};
        qTempB = qTempA * getWorldRotation();
        qTempA = _worldRotation;
        qTempA.inverse();
        qTempB = qTempA * qTempB;
        _localRotation = _localRotation * qTempB;
    }
    _eulerDirty = true;
    invalidateChildren(TransformBit::ROTATION);
    if ((_eventMask & TRANSFORM_ON) || _nativeTransformUsers) {
        emit<TransformChanged>(TransformBit::ROTATION);
    }

    if (!calledFromJS) {
        notifyLocalRotationUpdated();
    }
}

void Node::lookAt(const Vec3 &pos, const Vec3 &up) {
    Vec3 vTemp = getWorldPosition();
    Quaternion qTemp{Quaternion::identity()};
    vTemp -= pos;
    vTemp.normalize();
    Quaternion::fromViewUp(vTemp, up, &qTemp);
    setWorldRotation(qTemp);
}

Vec3 Node::inverseTransformPoint(const Vec3 &p) { // NOLINT(misc-no-recursion)
    Vec3 out(p);
    inverseTransformPointRecursive(out);
    return out;
}

void Node::inverseTransformPointRecursive(Vec3 &out) const { // NOLINT(misc-no-recursion)
    auto *parent = getParent();
    if (!parent) {
        return;
    }
    parent->inverseTransformPointRecursive(out);
    Vec3::transformInverseRTS(out, getRotation(), getPosition(), getScale(), &out);
}

void Node::setMatrix(const Mat4 &val) {
    val.decompose(&_localScale, &_localRotation, &_localPosition);
    notifyLocalPositionRotationScaleUpdated();

    invalidateChildren(TransformBit::TRS);
    _eulerDirty = true;
    if ((_eventMask & TRANSFORM_ON) || _nativeTransformUsers) {
        emit<TransformChanged>(TransformBit::TRS);
    }
}

void Node::setWorldRotationFromEuler(float x, float y, float z) {
    Quaternion tmpRotation;
    Quaternion::fromEuler(x, y, z, &tmpRotation);
    setWorldRotation(tmpRotation);
}

void Node::setRTSInternal(Quaternion *rot, Vec3 *pos, Vec3 *scale, bool calledFromJS) {
    uint32_t dirtyBit = 0;
    if (rot) {
        dirtyBit |= static_cast<uint32_t>(TransformBit::ROTATION);
        _localRotation = *rot;
        _eulerDirty = true;
    }
    if (pos) {
        _localPosition = *pos;
        dirtyBit |= static_cast<uint32_t>(TransformBit::POSITION);
    }
    if (scale) {
        _localScale = *scale;
        dirtyBit |= static_cast<uint32_t>(TransformBit::SCALE);
    }

    if (!calledFromJS) {
        notifyLocalPositionRotationScaleUpdated();
    }

    if (dirtyBit) {
        invalidateChildren(static_cast<TransformBit>(dirtyBit));
        if ((_eventMask & TRANSFORM_ON) || _nativeTransformUsers) {
            emit<TransformChanged>(static_cast<TransformBit>(dirtyBit));
        }
    }
}

void Node::resetChangedFlags() {
    globalFlagChangeVersion++;
}

void Node::clearNodeArray() {
    if (clearFrame < clearRound) {
        clearFrame++;
    } else {
        clearFrame = 0;
    }
}

ccstd::string Node::getPathInHierarchy() const {
    ccstd::string result = getName();
    Node *curNode = getParent();
    while (curNode && curNode->getParent()) {
        result.insert(0, "/").insert(0, curNode->getName());
        curNode = curNode->getParent();
    }
    return result;
}

void Node::translate(const Vec3 &trans, NodeSpace ns) {
    Vec3 v3Temp{trans};
    if (ns == NodeSpace::LOCAL) {
        v3Temp.transformQuat(_localRotation);
        _localPosition.x += v3Temp.x;
        _localPosition.y += v3Temp.y;
        _localPosition.z += v3Temp.z;
    } else if (ns == NodeSpace::WORLD) {
        if (_parent) {
            Quaternion qTemp = _parent->getWorldRotation();
            qTemp.inverse();
            v3Temp.transformQuat(qTemp);
            Vec3 scale{_worldScale};
            _localPosition.x += v3Temp.x / scale.x;
            _localPosition.y += v3Temp.y / scale.y;
            _localPosition.z += v3Temp.z / scale.z;
        } else {
            _localPosition.x += trans.x;
            _localPosition.y += trans.y;
            _localPosition.z += trans.z;
        }
    }

    notifyLocalPositionUpdated();

    invalidateChildren(TransformBit::POSITION);
    if ((_eventMask & TRANSFORM_ON) || _nativeTransformUsers) {
        emit<TransformChanged>(TransformBit::POSITION);
    }
}

bool Node::destroyImmediate() {
    if (deferred::isCommitting(this) || !!(_objFlags & Flags::DESTROYED)) return true;
    // Removing the parent-owned entry can release the last reference. Keep
    // the object alive until the base commits its final destruction flag.
    IntrusivePtr<Node> lifetime;
    if (getRefCount()) lifetime.reset(this);
    return CCObject::destroyImmediate();
}

bool Node::onPreDestroy() {
    // The script cascade emits node-destroyed and destroys children before
    // removing components. Its call to this hook only prepares the Node.
    if (!deferred::runtime() && (_scriptListenerMask & 1U)) return onPreDestroyBase();
    const bool destroyByParent = _parent && !!(_parent->_objFlags & Flags::DESTROYING);
    return onPreDestroyResult() && destroyByParent;
}

bool Node::onPreDestroyResult() {
    if (deferred::isCommitting(this)) return false;
    deferred::CommitScope committing(this);
    onPreDestroyBase();
    const auto *runtime = deferred::runtime();
    // Bit 0 is the JSB base-listener registration. Without a native destroy
    // runtime its peer still runs the legacy TS cascade after this base call.
    if (!runtime && (_scriptListenerMask & 1U)) {
        // The legacy TS cascade only sees its own script array. Native-created
        // child nodes can still own real components that must retire here.
        return destroyOwnedComponents();
    }
    if (!runtime || !runtime->nativeNodeEvents || runtime->nativeNodeEvents()) {
        if (auto *processor = getRuntimeEventProcessor(false)) {
            RuntimeEventTarget::Event event;
            event.arguments[0] = static_cast<CCObject *>(this);
            if (!processor->emit("node-destroyed", event)) return false;
        }
    }
    if (runtime && runtime->nodeEvent && !runtime->nodeEvent(this)) return false;
    if (!runtime) {
        if (auto *processor = getRuntimeEventProcessor(false)) {
            if (!processor->destroyInput()) return false;
        }
    }
    if (auto *processor = getRuntimeEventProcessor(false)) processor->destroyPointerProcessors();
    // Like Web, follow the live child list. Detaching from a destroying
    // parent can clear the back pointer while leaving the child in its list.
    for (size_t i = 0; i < _children.size(); ++i) {
        const auto child = _children[i];
        if (isObjectValid(child) && !deferred::isCommitting(child)) {
            if (!child->destroyImmediate()) return false;
        }
    }
    if (!destroyOwnedComponents()) return false;
    if (runtime && runtime->releaseNode) {
        if (!runtime->releaseNode(this)) return false;
    } else {
        destruct();
    }
    // A script can finish destruction without calling Component's base hook.
    // Its slot belongs to this Node until the Node itself finishes cleanup.
    const auto retired = std::stable_partition(_components.begin(), _components.end(), [](const auto &component) {
        return component->isValid() || component->getNode() != nullptr;
    });
    if (retired != _components.end()) {
        ccstd::vector<IntrusivePtr<Component>> released(retired, _components.end());
        _components.erase(retired, _components.end());
        ++_componentVersion;
    }
    _destructionParent.reset();
    return true;
}

bool Node::destroyOwnedComponents() {
    const auto components = _components;
    for (const auto &component : components) {
        if (component->getNode() == this && !component->destroyImmediate()) return false;
    }
    return true;
}

bool Node::onHierarchyChanged(Node *oldParent) {
    emit<Reattach>();
    return onHierarchyChangedBase(oldParent);
}

/* static */
// Node *Node::find(const ccstd::string &path, Node *referenceNode /* = nullptr*/) {
//     return cc::find(path, referenceNode);
// }

// For deserialization
// void Node::_setChild(index_t i, Node *child) {
//    if (i < _children.size()) {
//        _children[i] = child;
//    } else {
//        CC_LOG_ERROR("Invalid index (%d) for Node children (size: %u)", i, static_cast<uint32_t>(_children.size()));
//    }
//}
//
// Node *Node::_getChild(index_t i) {
//    if (i < _children.size()) {
//        return _children[i];
//    }
//    CC_LOG_ERROR("Invalid index (%d) for Node children (size: %u)", i, static_cast<uint32_t>(_children.size()));
//    return nullptr;
//}
//
// void Node::_setChildrenSize(uint32_t size) {
//    _children.resize(size);
//}
//
// uint32_t Node::_getChildrenSize() {
//    return _children.size();
//}
//
void Node::_setChildren(ccstd::vector<IntrusivePtr<Node>> &&children) {
    _children = std::move(children);
    // Deserialization publishes each parent before its descendants.
    // Refresh the runtime Scene link for the children of this parent.
    const auto snapshot = _children;
    for (const auto &child : snapshot) {
        if (!child) continue;
        auto *scene = child->_parent ? child->_parent->_scene : nullptr;
        if (child->_scene != scene) child->updateScene();
    }
}

void Node::_setChildren(Node *const *children, size_t count) {
    _children.reserve(count);
    // Keep borrowed inputs alive while replacing the existing owning array.
    for (size_t i = 0; i < count; ++i) children[i]->addRef();
    _children.clear();
    for (size_t i = 0; i < count; ++i) {
        _children.emplace_back(children[i]);
        children[i]->release();
    }
}

bool Node::sortChildren(const std::function<bool(Node *, Node *)> &compare) {
    std::stable_sort(_children.begin(), _children.end(), [&](const auto &a, const auto &b) { return compare(a.get(), b.get()); });
    for (index_t i = 0; i < _children.size(); ++i) {
        if (_children[i]->getSiblingIndex() != i) return true;
    }
    return false;
}

void Node::destruct() {
    CCObject::destruct();
    if (_runtimeEventProcessor) _runtimeEventProcessor->preserveDispatchAncestry();
    for (const auto &child : _children)
        if (child->_parent == this) child->_parent = nullptr;
    _children.clear();
    _parent = nullptr;
    _scene = nullptr;
    _userData = nullptr;
    _destructionParent.reset();
}

//
void Node::_incSkewCompCount() {
    ++skewCompCount;
}

void Node::_decSkewCompCount() {
    --skewCompCount;
}

} // namespace cc
