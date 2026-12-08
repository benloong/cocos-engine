/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "2d/framework/Widget.h"
#include <cmath>
#include "2d/framework/WidgetManager.h"
#include "core/scene-graph/NodeCloneContext.h"
#include "core/scene-graph/NodeEventProcessor.h"
#include "core/scene-graph/NodeScriptTransformState.h"
#include "core/scene-graph/Scene.h"

namespace cc {

CC_DEFINE_COMPONENT_CLASS(Widget, Component);
namespace {
WidgetManager& manager() { return WidgetManager::getInstance(); }
constexpr uint32_t OFFSET_FLAGS[]{Widget::TOP, Widget::BOTTOM, Widget::LEFT, Widget::RIGHT, Widget::CENTER, Widget::MID};
constexpr const char* SIGNALS[]{"transform-changed", "size-changed", "anchor-changed"};
// The original alignment passes share their position and inverse-transform
// scratch. Keep their observable order when a layout callback reenters align.
double position[3]{};
double inverseTranslate[2]{};
double inverseScale[2]{1, 1};
double positionOf(Node* node, unsigned axis) {
    if (const auto* state = node->peekScriptTransformState()) return state->values[axis];
    const auto& p = node->getPosition(); return axis == 0 ? p.x : axis == 1 ? p.y : p.z;
}
double scaleOf(Node* node, unsigned axis) {
    if (!node) return 0;
    if (const auto* state = node->peekScriptTransformState()) return state->values[7 + axis];
    return axis == 0 ? node->getScale().x : node->getScale().y;
}
void inverseFor(Node* node, Node* target, double* translate, double* scale) {
    auto* parent = node->getParent();
    double sx = scaleOf(parent, 0), sy = scaleOf(parent, 1);
    double x = 0, y = 0;
    for (auto* current = parent;;) {
        if (!current) { translate[0] = translate[1] = 0; scale[0] = scale[1] = 1; return; }
        x += positionOf(current, 0); y += positionOf(current, 1);
        current = current->getParent();
        if (current == target) break;
        const auto cx = scaleOf(current, 0), cy = scaleOf(current, 1);
        x *= cx; y *= cy; sx *= cx; sy *= cy;
    }
    translate[0] = -x; translate[1] = -y;
    scale[0] = sx != 0 ? 1 / sx : 1; scale[1] = sy != 0 ? 1 / sy : 1;
}
double dimension(Node* node, bool width) {
    if (node && node->isSceneRoot()) return width ? manager().getVisibleWidth() : manager().getVisibleHeight();
    auto* layout = node ? node->getComponent<UITransform>() : nullptr;
    return layout ? (width ? layout->getWidth() : layout->getHeight()) : 0;
}
} // namespace

Widget::Widget() : _last(new AlignmentState()), _target(this) {}
Widget::~Widget() { releaseResources(); _last->release(); }
Node* Widget::getTarget() const { return _hasTarget ? _target.getNode() : nullptr; }
uint64_t Widget::listen(Node* node, const char* event, unsigned operation) {
    class Listener final : public RuntimeEventTarget::Listener {
    public:
        Widget* owner;
        unsigned operation;
        bool invoke(const RuntimeEventTarget::Event& event) override {
            if (operation == 2) {
                const auto* old = std::get_if<CCObject*>(&event.arguments[0]);
                owner->parentChanged(old ? cc::CCObject::cast<Node>(*old) : nullptr);
            }
            else if (operation == 1) owner->setDirty();
            else owner->dirtyByMode();
            return true;
        }
    };
    auto* listener = new Listener(); listener->addRef();
    listener->owner = this; listener->operation = operation;
    listener->callback = reinterpret_cast<uintptr_t>(listener); listener->target = reinterpret_cast<uintptr_t>(this);
    const auto id = listener->callback;
    node->getRuntimeEventProcessor()->listeners(false).on(event, listener); listener->release();
    return id;
}
void Widget::unlisten(Node* node, const char* event, uint64_t id) {
    if (auto* processor = node->getRuntimeEventProcessor(false)) processor->listeners(false).off(event, id, reinterpret_cast<uintptr_t>(this));
}
void Widget::TargetLink::onNodeDestroyed() { owner->stopTargetEvents(); }
void Widget::dirtyByMode() { if (_mode == ALWAYS) setDirty(); }
void Widget::stopTargetEvents() {
    if (_targetEventNode) {
        auto* node = _targetEventNode; _targetEventNode = nullptr;
        for (unsigned i = 0; i < 3; ++i) unlisten(node, SIGNALS[i], _targetSignals[i]);
        node->releaseNativeTransformEvents();
    }
}
void Widget::bindTarget(bool shouldListen) {
    auto* node = getTarget();
    if (!node && !_hasTarget) node = _node ? _node->getParent() : nullptr;
    if (_targetEventNode != node) stopTargetEvents();
    _target.setNode(node);
    // Original target listeners are installed only if a UITransform exists
    // at registration time; replacing that layout keeps the subscription.
    if (shouldListen && node && node->getComponent<UITransform>()) {
        const bool first = !_targetEventNode;
        _targetEventNode = node;
        if (first) { node->retainNativeTransformEvents(); node->ensureRuntimeTransformSignals(); }
        auto& listeners = node->getRuntimeEventProcessor()->listeners(false);
        for (unsigned i = 0; i < 3; ++i) {
            if (!_targetSignals[i] || !listeners.has(SIGNALS[i], _targetSignals[i], reinterpret_cast<uintptr_t>(this)))
                _targetSignals[i] = listen(node, SIGNALS[i], 0);
        }
    }
}
void Widget::setTarget(Node* target) {
    if (_hasTarget == (target != nullptr) && getTarget() == target) return;
    stopTargetEvents(); _hasTarget = target != nullptr; _target.setNode(target);
    bindTarget(true); setDirty();
}
void Widget::setStoredTarget(Node* target) {
    stopTargetEvents(); _hasTarget = target != nullptr; _target.setNode(target); setDirty();
}
void Widget::parentChanged(Node* oldParent) {
    if (oldParent) stopTargetEvents();
    if (_node && _node->getParent()) bindTarget(true);
    dirtyByMode();
}
void Widget::invokeOnLoad() {
    if (_node && !_node->getComponent<UITransform>()) _node->addComponent<UITransform>();
}
void Widget::invokeOnEnable() {
    if (!_node) return;
    for (unsigned axis = 0; axis < 3; ++axis) _last->values[axis] = positionOf(_node, axis);
    if (auto* layout = _node->getComponent<UITransform>()) { _last->values[3] = layout->getWidth(); _last->values[4] = layout->getHeight(); }
    manager().add(this); _hadAlignOnce = false;
    if (!_ownEventNode) {
        _ownEventNode = _node; _node->retainNativeTransformEvents(); _node->ensureRuntimeTransformSignals();
        for (unsigned i = 0; i < 3; ++i) _ownSignals[i] = listen(_node, SIGNALS[i], i == 2 ? 1 : 0);
    }
    auto* parentProcessor = _parentEventNode ? _parentEventNode->getRuntimeEventProcessor(false) : nullptr;
    if (!parentProcessor || !parentProcessor->listeners(false).has("parent-changed", _parentChanged, reinterpret_cast<uintptr_t>(this))) {
        _parentEventNode = _node;
        _node->ensureRuntimeParentSignals();
        _parentChanged = listen(_node, "parent-changed", 2);
    }
    bindTarget(true);
}
void Widget::stopOwnEvents() {
    if (_ownEventNode) {
        auto* node = _ownEventNode; _ownEventNode = nullptr;
        for (unsigned i = 0; i < 3; ++i) unlisten(node, SIGNALS[i], _ownSignals[i]);
        node->releaseNativeTransformEvents();
    }
}
void Widget::stopParentEvent() {
    if (_parentEventNode) { unlisten(_parentEventNode, "parent-changed", _parentChanged); _parentEventNode = nullptr; }
}
void Widget::invokeOnDisable() {
    manager().remove(this); stopOwnEvents(); stopTargetEvents();
    // Parent changes continue to be observed until destruction, as before.
}
void Widget::invokeOnDestroy() { manager().remove(this); stopParentEvent(); }
void Widget::onDetach() {
    manager().remove(this); stopOwnEvents(); stopParentEvent(); stopTargetEvents();
    if (!_hasTarget) _target.setNode(nullptr);
}
void Widget::releaseResources() { onDetach(); _target.setNode(nullptr); _hasTarget = false; }
void Widget::setAbsolute(uint32_t index, bool value) {
    if (index >= _absolute.size() || _absolute[index] == value) return;
    _absolute[index] = value;
    if (!(_flags & OFFSET_FLAGS[index])) return;
    auto* parent = _node ? _node->getParent() : nullptr;
    auto* layout = parent ? parent->getComponent<UITransform>() : nullptr;
    const double size = index == 0 || index == 1 || index == 5
        ? (layout ? layout->getHeight() : manager().getVisibleHeight())
        : (layout ? layout->getWidth() : manager().getVisibleWidth());
    // Preserve the existing vertical-center conversion (including its
    // asymmetric condition), rather than silently changing saved layouts.
    if (index != 5) _offsets[index] = value ? _offsets[index] * size : _offsets[index] / size;
    else if (value) _offsets[index] /= size;
    setDirty();
}
void Widget::setAligned(uint32_t flag, bool value) {
    const bool retained = getRefCount() != 0;
    if (retained) addRef();
    try {
        if (flag == CENTER || flag == MID) {
            if (value) {
                setAligned(flag == CENTER ? LEFT : TOP, false);
                setAligned(flag == CENTER ? RIGHT : BOTTOM, false);
                _flags |= flag;
            } else _flags &= ~flag;
        } else if (((_flags & flag) != 0) != value) {
            const bool horizontal = (flag & (LEFT | RIGHT)) != 0;
            auto* layout = _node ? _node->getComponent<UITransform>() : nullptr;
            if (value) {
                _flags |= flag; setAligned(horizontal ? CENTER : MID, false);
                if (layout && (horizontal ? getIsStretchWidth() : getIsStretchHeight())) {
                    if (horizontal) _originalWidth = layout->getWidth(); else _originalHeight = layout->getHeight();
                }
            } else {
                if (layout && (horizontal ? getIsStretchWidth() : getIsStretchHeight())) {
                    if (horizontal) layout->setWidth(static_cast<float>(_originalWidth)); else layout->setHeight(static_cast<float>(_originalHeight));
                }
                _flags &= ~flag;
            }
        }
        setDirty();
    } catch (...) { if (retained) release(); throw; }
    if (retained) release();
}
void Widget::updateAlignment() { manager().updateAlignment(_node); }
void Widget::align() {
    if (_hadAlignOnce) return;
    if (_mode == ONCE) _hadAlignOnce = true;
    auto* host = _node;
    auto* layout = host ? host->getComponent<UITransform>() : nullptr;
    auto* target = getTarget();
    const bool explicitTarget = target != nullptr;
    if (!target && host) target = host->getParent();
    if (!host || !layout || !target) return;
    auto* targetLayout = target->getComponent<UITransform>();
    const bool scene = target && target->isSceneRoot();
    const bool root = scene || !targetLayout;
    const bool keepSelf = getRefCount() != 0, keepHost = host->getRefCount() != 0;
    const bool keepLayout = layout->getRefCount() != 0, keepTarget = targetLayout && targetLayout->getRefCount() != 0;
    if (keepSelf) addRef();
    if (keepHost) host->addRef();
    if (keepLayout) layout->addRef();
    if (keepTarget) targetLayout->addRef();
    const auto run = [&] {
        if (explicitTarget) inverseFor(host, target, inverseTranslate, inverseScale);
        for (unsigned axis = 0; axis < 3; ++axis) position[axis] = positionOf(host, axis);
        double x = position[0], y = position[1];
        for (unsigned axis = 0; axis < 2; ++axis) {
            const bool horizontal = axis == 0;
            if (!(_flags & (horizontal ? HORIZONTAL : VERTICAL))) continue;
            const double size = scene ? (horizontal ? manager().getVisibleWidth() : manager().getVisibleHeight())
                : targetLayout ? (horizontal ? targetLayout->getWidth() : targetLayout->getHeight()) : 0;
            const double targetAnchor = root ? 0 : (horizontal ? targetLayout->getAnchorX() : targetLayout->getAnchorY());
            double low = root ? (horizontal ? manager().getVisibleX() : manager().getVisibleY()) : -targetAnchor * size;
            double high = root ? low + (horizontal ? manager().getVisibleWidth() : manager().getVisibleHeight()) : low + size;
            const unsigned before = horizontal ? 2 : 1, after = horizontal ? 3 : 0, center = horizontal ? 4 : 5;
            low += _absolute[before] ? _offsets[before] : _offsets[before] * size;
            high -= _absolute[after] ? _offsets[after] : _offsets[after] * size;
            if (explicitTarget) { low = (low + inverseTranslate[axis]) * inverseScale[axis]; high = (high + inverseTranslate[axis]) * inverseScale[axis]; }
            double anchor = horizontal ? layout->getAnchorX() : layout->getAnchorY();
            double scale = scaleOf(host, axis);
            if (scale < 0) { anchor = 1 - anchor; scale = -scale; }
            double extent, aligned;
            if (horizontal ? getIsStretchWidth() : getIsStretchHeight()) {
                extent = high - low;
                if (scale != 0) {
                    if (horizontal) layout->setWidth(static_cast<float>(extent / scale)); else layout->setHeight(static_cast<float>(extent / scale));
                }
                aligned = low + anchor * extent;
            } else {
                extent = (horizontal ? layout->getWidth() : layout->getHeight()) * scale;
                if (_flags & (horizontal ? CENTER : MID)) {
                    double offset = _absolute[center] ? _offsets[center] : _offsets[center] * size;
                    double midpoint = (0.5 - targetAnchor) * size;
                    if (explicitTarget) { offset *= inverseScale[axis]; midpoint = (midpoint + inverseTranslate[axis]) * inverseScale[axis]; }
                    aligned = midpoint + (anchor - 0.5) * extent + offset;
                } else aligned = (_flags & (horizontal ? LEFT : BOTTOM)) ? low + anchor * extent : high + (anchor - 1) * extent;
                extent = std::abs(scale) <= 0.000001 ? (horizontal ? layout->getWidth() : layout->getHeight()) : extent / scale;
            }
            if (horizontal) x = aligned; else y = aligned;
            _last->values[3 + axis] = extent;
        }
        if (host->peekScriptTransformState()) {
            // Match the old JSB Node.setPosition: publish the double script
            // view before invalidation/events; native storage keeps its float
            // approximation and may deduplicate the write independently.
            auto* state = host->getScriptTransformState();
            state->values[0] = x; state->values[1] = y; state->values[2] = position[2];
            host->setPositionInternal(static_cast<float>(x), static_cast<float>(y), static_cast<float>(position[2]), true);
        } else host->setPosition(static_cast<float>(x), static_cast<float>(y), static_cast<float>(position[2]));
        _last->values[0] = x; _last->values[1] = y; _last->values[2] = position[2];
    };
    try { run(); }
    catch (...) {
        if (keepTarget) targetLayout->release(); if (keepLayout) layout->release(); if (keepHost) host->release(); if (keepSelf) release(); throw;
    }
    if (keepTarget) targetLayout->release();
    if (keepLayout) layout->release();
    if (keepHost) host->release();
    if (keepSelf) release();
}
void Widget::updateOffsetsToStayPut(uint32_t flags) {
    auto* host = _node;
    auto* parent = host ? host->getParent() : nullptr;
    if (!parent || !flags) return;
    double translate[2]{}, scale[2]{1, 1};
    if (getTarget()) { parent = getTarget(); inverseFor(host, parent, translate, scale); }
    auto* layout = host->getComponent<UITransform>();
    auto* parentLayout = parent->getComponent<UITransform>();
    if (!layout) return;
    for (const auto flag : {LEFT, RIGHT, TOP, BOTTOM}) {
        if (!(flags & flag)) continue;
        const bool horizontal = flag == LEFT || flag == RIGHT;
        const unsigned axis = horizontal ? 0 : 1;
        const unsigned index = flag == LEFT ? 2 : flag == RIGHT ? 3 : flag == TOP ? 0 : 1;
        const double size = dimension(parent, horizontal);
        const double parentAnchor = parentLayout ? (horizontal ? parentLayout->getAnchorX() : parentLayout->getAnchorY()) : 0;
        const double anchor = horizontal ? layout->getAnchorX() : layout->getAnchorY();
        const double extent = (horizontal ? layout->getWidth() : layout->getHeight()) * std::abs(scaleOf(host, axis));
        const double pos = positionOf(host, axis);
        const bool low = flag == LEFT || flag == BOTTOM;
        const double edge = ((low ? -parentAnchor : 1 - parentAnchor) * size + translate[axis]) * scale[axis];
        double value = low ? pos - anchor * extent - edge : edge - (pos + (1 - anchor) * extent);
        if (!_absolute[index]) value /= size;
        value /= scale[axis];
        if (std::abs(_offsets[index] - value) > 1e-10) _offsets[index] = value;
        setDirty();
    }
}

bool Widget::copyCloneState(Component& value, NodeCloneContext& context) const {
    if (!Component::copyCloneState(value, context)) return false;
    auto& target = static_cast<Widget&>(value);
    target._flags = _flags;
    target._mode = _mode;
    target._offsets = _offsets;
    target._absolute = _absolute;
    target._originalWidth = _originalWidth;
    target._originalHeight = _originalHeight;
    target.setStoredTarget(_hasTarget ? context.resolve(_target.getNode()) : nullptr);
    return true;
}

Component* Widget::createCloneInstance() const { return Component::create<Widget>(); }
} // namespace cc
