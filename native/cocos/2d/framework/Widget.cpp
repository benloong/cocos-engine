/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "2d/framework/Widget.h"
#include <cmath>
#include "core/Director.h"
#include "core/scene-graph/Scene.h"

namespace cc {
namespace {
WidgetManager& manager() { return Director::getInstance()->getWidgets(); }
constexpr uint32_t OFFSET_FLAGS[]{Widget::TOP, Widget::BOTTOM, Widget::LEFT, Widget::RIGHT, Widget::CENTER, Widget::MID};
// The original alignment passes share their position and inverse-transform
// scratch. Keep their observable order when a layout callback reenters align.
double position[3]{};
double inverseTranslate[2]{};
double inverseScale[2]{1, 1};
void inverseFor(Node* node, Node* target, double* translate, double* scale) {
    auto* parent = node->getParent();
    double sx = parent ? parent->getScale().x : 0, sy = parent ? parent->getScale().y : 0;
    double x = 0, y = 0;
    for (auto* current = parent;;) {
        if (!current) { translate[0] = translate[1] = 0; scale[0] = scale[1] = 1; return; }
        x += current->getPosition().x; y += current->getPosition().y;
        current = current->getParent();
        if (current == target) break;
        const auto cx = current ? current->getScale().x : 0, cy = current ? current->getScale().y : 0;
        x *= cx; y *= cy; sx *= cx; sy *= cy;
    }
    translate[0] = -x; translate[1] = -y;
    scale[0] = sx != 0 ? 1 / sx : 1; scale[1] = sy != 0 ? 1 / sy : 1;
}
double dimension(Node* node, bool width) {
    if (dynamic_cast<Scene*>(node)) return width ? manager().getVisibleWidth() : manager().getVisibleHeight();
    auto* layout = node ? node->getComponent<UITransform>() : nullptr;
    return layout ? (width ? layout->getWidth() : layout->getHeight()) : 0;
}
} // namespace

Widget::Widget() : _target(this) {}
Widget::~Widget() { releaseResources(); }
Node* Widget::getTarget() const { return _hasTarget ? _target.getNode() : nullptr; }
void Widget::LayoutWatch::reset(UITransform* next, Widget* owner, bool self) {
    if (value) { value->off(changed); value->off(destroyed); }
    value = next;
    if (!value) return;
    if (self) owner->_ownAnchor = value->getAnchorPoint();
    changed = value->on<UITransform::LayoutChanged>([this, owner, self](UITransform*) {
        if (self && !value->getAnchorPoint().equals(owner->_ownAnchor)) {
            owner->_ownAnchor = value->getAnchorPoint(); owner->setDirty();
        } else owner->dirtyByMode();
    });
    destroyed = value->on<UITransform::LayoutDestroyed>([this](UITransform*) { value = nullptr; });
}
void Widget::TargetLink::onDetach() { owner->stopTargetEvents(); }
void Widget::TargetLink::onUITransformChanged() { owner->bindTargetLayout(); }
void Widget::dirtyByMode() { if (_mode == ALWAYS) setDirty(); }
void Widget::stopTargetEvents() {
    _targetLayout.reset(nullptr, this, false);
    if (_targetEventNode) {
        auto* node = _targetEventNode; _targetEventNode = nullptr;
        node->off(_targetTransform); node->releaseNativeTransformEvents();
    }
    _targetListening = false;
}
void Widget::bindTargetLayout() {
    if (_targetListening) _targetLayout.reset(_target.getNode() ? _target.getNode()->getComponent<UITransform>() : nullptr, this, false);
}
void Widget::bindTarget(bool listen) {
    auto* node = getTarget();
    if (!node && !_hasTarget) node = _node ? _node->getParent() : nullptr;
    stopTargetEvents();
    _target.setNode(node);
    // Original target listeners are installed only if a UITransform exists
    // at registration time; replacing that layout keeps the subscription.
    if (listen && node && node->getComponent<UITransform>()) {
        _targetListening = true; _targetEventNode = node;
        node->retainNativeTransformEvents();
        _targetTransform = node->on<Node::TransformChanged>([this](Node*, TransformBit) { dirtyByMode(); });
        bindTargetLayout();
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
void Widget::parentChanged() { bindTarget(_node && _node->getParent()); dirtyByMode(); }
void Widget::invokeOnLoad() {
    if (_node && !_node->getComponent<UITransform>()) _node->addComponent<UITransform>();
}
void Widget::invokeOnEnable() {
    if (!_node) return;
    const auto& p = _node->getPosition(); _last[0] = p.x; _last[1] = p.y; _last[2] = p.z;
    if (auto* layout = _node->getComponent<UITransform>()) { _last[3] = layout->getWidth(); _last[4] = layout->getHeight(); }
    manager().add(this); _hadAlignOnce = false;
    if (!_ownEventNode) {
        _ownListening = true; _ownEventNode = _node; _node->retainNativeTransformEvents();
        _ownTransform = _node->on<Node::TransformChanged>([this](Node*, TransformBit) { dirtyByMode(); });
        _ownLayout.reset(_node->getComponent<UITransform>(), this, true);
    }
    if (!_parentEventNode) {
        _parentEventNode = _node;
        _parentChanged = _node->on<Node::ParentChanged>([this](Node*, Node*) { parentChanged(); });
    }
    bindTarget(true);
}
void Widget::stopOwnEvents() {
    _ownListening = false; _ownLayout.reset(nullptr, this, true);
    if (_ownEventNode) {
        auto* node = _ownEventNode; _ownEventNode = nullptr;
        node->off(_ownTransform); node->releaseNativeTransformEvents();
    }
}
void Widget::stopParentEvent() {
    if (_parentEventNode) { _parentEventNode->off(_parentChanged); _parentEventNode = nullptr; }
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
void Widget::onUITransformChanged() {
    if (_ownListening) _ownLayout.reset(_node ? _node->getComponent<UITransform>() : nullptr, this, true);
}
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
    const bool scene = dynamic_cast<Scene*>(target) != nullptr;
    const bool root = scene || !targetLayout;
    const bool keepSelf = getRefCount() != 0, keepHost = host->getRefCount() != 0;
    const bool keepLayout = layout->getRefCount() != 0, keepTarget = targetLayout && targetLayout->getRefCount() != 0;
    if (keepSelf) addRef();
    if (keepHost) host->addRef();
    if (keepLayout) layout->addRef();
    if (keepTarget) targetLayout->addRef();
    const auto run = [&] {
        if (explicitTarget) inverseFor(host, target, inverseTranslate, inverseScale);
        const auto& p = host->getPosition(); position[0] = p.x; position[1] = p.y; position[2] = p.z;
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
            double scale = horizontal ? host->getScale().x : host->getScale().y;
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
            _last[3 + axis] = extent;
        }
        host->setPosition(static_cast<float>(x), static_cast<float>(y), static_cast<float>(position[2]));
        _last[0] = x; _last[1] = y; _last[2] = position[2];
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
    const auto& p = host->getPosition(); const auto& s = host->getScale();
    for (const auto flag : {LEFT, RIGHT, TOP, BOTTOM}) {
        if (!(flags & flag)) continue;
        const bool horizontal = flag == LEFT || flag == RIGHT;
        const unsigned axis = horizontal ? 0 : 1;
        const unsigned index = flag == LEFT ? 2 : flag == RIGHT ? 3 : flag == TOP ? 0 : 1;
        const double size = dimension(parent, horizontal);
        const double parentAnchor = parentLayout ? (horizontal ? parentLayout->getAnchorX() : parentLayout->getAnchorY()) : 0;
        const double anchor = horizontal ? layout->getAnchorX() : layout->getAnchorY();
        const double extent = (horizontal ? layout->getWidth() : layout->getHeight()) * std::abs(horizontal ? s.x : s.y);
        const double pos = horizontal ? p.x : p.y;
        const bool low = flag == LEFT || flag == BOTTOM;
        const double edge = ((low ? -parentAnchor : 1 - parentAnchor) * size + translate[axis]) * scale[axis];
        double value = low ? pos - anchor * extent - edge : edge - (pos + (1 - anchor) * extent);
        if (!_absolute[index]) value /= size;
        value /= scale[axis];
        if (std::abs(_offsets[index] - value) > 1e-10) _offsets[index] = value;
        setDirty();
    }
}
} // namespace cc
