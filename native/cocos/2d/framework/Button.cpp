/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "2d/framework/Button.h"
#include <cmath>
#include "2d/components/Sprite.h"
#include "2d/framework/UITransform.h"
#include "core/input/PointerEvent.h"
#include "core/input/PointerEventDispatcher.h"
#include "core/scene-graph/Node.h"
#include "core/scene-graph/NodeCloneContext.h"
#include "core/scene-graph/NodeEventProcessor.h"

namespace cc {

CC_DEFINE_COMPONENT_CLASS(Button, Component);
namespace {
constexpr const char *SIGNALS[]{"touch-start", "touch-move", "touch-end", "touch-cancel", "mouse-enter", "mouse-leave",
                                "xrui-hover-entered", "xrui-hover-exited", "xrui-click", "xrui-unclick"};
uint8_t colorByte(double value) {
    if (!(value > 0)) return 0;
    if (value >= 255) return 255;
    const auto lower = std::floor(value);
    const auto fraction = value - lower;
    return static_cast<uint8_t>(lower + (fraction > 0.5 || (fraction == 0.5 && std::fmod(lower, 2) != 0) ? 1 : 0));
}
Color rendererColor(UIRenderer *renderer) {
    const auto bits = renderer->getColorBits();
    return Color(static_cast<uint8_t>(bits), static_cast<uint8_t>(bits >> 8U), static_cast<uint8_t>(bits >> 16U), static_cast<uint8_t>(bits >> 24U));
}
} // namespace

Button::Button() : ExactObjectClass(CLASS), _target(this) {}
Button::~Button() {
    releaseResources();
    _colors->release();
}
Node *Button::getTarget() const { return _hasTarget ? _target.getNode() : _node; }
void Button::TargetLink::onNodeDestroyed() { owner->stopTargetEvents(); }
void Button::setTarget(Node *target) {
    if (_hasTarget == (target != nullptr) && _target.getNode() == target) return;
    stopTargetEvents();
    _hasTarget = target != nullptr;
    _target.setNode(target);
    applyTarget();
}
void Button::setInteractable(bool value) {
    if (_interactable == value) return;
    _interactable = value;
    updateState();
    if (!value) resetState();
}
void Button::setTransition(Transition value) {
    if (_transition == value) return;
    if (_transition == Transition::COLOR)
        colorTransition(State::NORMAL);
    else if (_transition == Transition::SPRITE)
        spriteTransition(State::NORMAL);
    _transition = value;
    updateState();
}
void Button::setNormalColor(const Color &value) {
    if (&value == &_colors->values[0]) return;
    _colors->values[0] = value;
    updateState();
}
void Button::setDisabledColor(const Color &value) {
    if (&value == &_colors->values[3]) return;
    _colors->values[3] = value;
    updateState();
}
void Button::setSprite(State state, SpriteFrame *value) {
    auto *&frame = _frames[static_cast<size_t>(state)];
    if (frame == value) return;
    if (value) value->addRef();
    auto *previous = frame;
    frame = value;
    if (previous) previous->release();
    updateState();
}
void Button::setNormalSprite(SpriteFrame *value) {
    if (_frames[0] == value) return;
    if (value) value->addRef();
    auto *previous = _frames[0];
    _frames[0] = value;
    if (previous) previous->release();
    if (auto *sprite = _node ? _node->getComponent<Sprite>() : nullptr) sprite->setFrame(value);
    updateState();
}
Button::State Button::getState() const {
    return !_interactable ? State::DISABLED : _pressed ? State::PRESSED
                                          : _hovered   ? State::HOVER
                                                       : State::NORMAL;
}
uint64_t Button::listen(Node *node, const char *type, unsigned operation) {
    class Listener final : public RuntimeEventTarget::Listener {
    public:
        Button *owner;
        unsigned operation;
        bool invoke(const RuntimeEventTarget::Event &event) override {
            auto *button = owner;
            const bool retained = button->getRefCount() != 0;
            if (retained) button->addRef();
            try {
                const bool result = button->handle(operation, event);
                if (retained) button->release();
                return result;
            } catch (...) {
                if (retained) button->release();
                throw;
            }
        }
    };
    auto *listener = new Listener();
    listener->addRef();
    listener->owner = this;
    listener->operation = operation;
    listener->callback = reinterpret_cast<uintptr_t>(listener);
    listener->target = reinterpret_cast<uintptr_t>(this);
    const auto callback = listener->callback;
    node->getRuntimeEventProcessor()->listeners(false).on(type, listener);
    listener->release();
    return callback;
}
void Button::unlisten(Node *node, const char *type, uint64_t callback) {
    if (auto *processor = node->getRuntimeEventProcessor(false)) processor->listeners(false).off(type, callback, reinterpret_cast<uintptr_t>(this));
}
void Button::applyTarget() {
    auto *node = getTarget();
    auto *sprite = node ? node->getComponent<Sprite>() : nullptr;
    if (sprite != _sprite) {
        if (sprite) sprite->addRef();
        auto *previous = _sprite;
        _sprite = sprite;
        if (previous) previous->release();
    }
    if (!node) return;
    _originalScale = node->getScale();
    _hasOriginalScale = true;
    if (_targetEventNode != node) {
        stopTargetEvents();
        _targetEventNode = node;
        node->retainNativeTransformEvents();
        node->ensureRuntimeTransformSignals();
        _targetSignal = listen(node, "transform-changed", 10);
    }
}
void Button::stopTargetEvents() {
    auto *node = _targetEventNode;
    _targetEventNode = nullptr;
    if (node) {
        unlisten(node, "transform-changed", _targetSignal);
        node->releaseNativeTransformEvents();
    }
}
void Button::stopNodeEvents() {
    auto *node = _eventNode;
    _eventNode = nullptr;
    if (node) {
        for (size_t i = 0; i < _signals.size(); ++i) unlisten(node, SIGNALS[i], _signals[i]);
        if (auto *input = node->getRuntimeEventProcessor(false))
            if (auto *service = input->getPointerDispatcher()) service->releaseNativeNode(node);
    }
}
void Button::invokePreload() {
    if (_node && !_node->getComponent<UITransform>()) _node->addComponent<UITransform>();
    applyTarget();
    resetState();
}
void Button::invokeOnEnable() {
    if (!_node || _eventNode) return;
    _eventNode = _node;
    const size_t count = CC_USE_XR ? _signals.size() : 6;
    for (size_t i = 0; i < count; ++i) _signals[i] = listen(_node, SIGNALS[i], static_cast<unsigned>(i));
    auto *service = _node->getRuntimeEventProcessor()->getPointerDispatcher();
    (service ? *service : PointerEventDispatcher::getInstance()).retainNativeNode(_node);
}
void Button::invokeOnDisable() {
    resetState();
    stopNodeEvents();
}
void Button::invokeOnDestroy() { stopTargetEvents(); }
void Button::onDetach() {
    stopNodeEvents();
    stopTargetEvents();
}
void Button::releaseResources() {
    onDetach();
    _target.setNode(nullptr);
    _hasTarget = false;
    auto *sprite = _sprite;
    _sprite = nullptr;
    if (sprite) sprite->release();
    for (auto *&frame : _frames) {
        auto *previous = frame;
        frame = nullptr;
        if (previous) previous->release();
    }
    _clickHandlers.clear();
}
void Button::resetState() {
    _pressed = _hovered = false;
    auto *node = getTarget();
    if (!node) return;
    if (_transition == Transition::COLOR && _interactable) {
        if (auto *renderer = node->getComponent<UIRenderer>()) renderer->setColor(_colors->values[0]);
    } else if (_transition == Transition::SCALE && _hasOriginalScale)
        node->setScale(_originalScale);
    _transitionFinished = true;
}
void Button::updateState() { applyTransition(getState()); }
void Button::applyTransition(State state) {
    if (_transition == Transition::COLOR)
        colorTransition(state);
    else if (_transition == Transition::SPRITE)
        spriteTransition(state);
    else if (_transition == Transition::SCALE)
        scaleTransition(state);
}
void Button::colorTransition(State state) {
    auto *node = getTarget();
    auto *renderer = node ? node->getComponent<UIRenderer>() : nullptr;
    if (!renderer) return;
    const auto &color = _colors->values[static_cast<size_t>(state)];
    if (state == State::DISABLED) {
        renderer->setColor(color);
        _transitionFinished = true;
    } else {
        _fromColor = rendererColor(renderer);
        _toColorState = state;
        _time = 0;
        _transitionFinished = false;
    }
}
void Button::spriteTransition(State state) {
    auto *frame = _frames[static_cast<size_t>(state)];
    if (_sprite && frame) _sprite->setFrame(frame);
}
void Button::scaleTransition(State state) {
    auto *node = getTarget();
    if (!_interactable || !_hasOriginalScale || !node) return;
    _fromScale = state == State::PRESSED ? _originalScale : node->getScale();
    _toScale = _originalScale;
    if (state == State::PRESSED) _toScale *= static_cast<float>(_zoomScale);
    _time = 0;
    _transitionFinished = false;
}
void Button::invokeUpdate(float dt) {
    auto *node = getTarget();
    if (_transitionFinished || !node || (_transition != Transition::COLOR && _transition != Transition::SCALE)) return;
    _time += dt;
    double ratio = _duration > 0 ? _time / _duration : 1;
    if (ratio >= 1) ratio = 1;
    if (_transition == Transition::COLOR) {
        if (auto *renderer = node->getComponent<UIRenderer>()) {
            const auto channel = [ratio](uint8_t from, uint8_t to) { return colorByte(from + (to - from) * ratio); };
            const auto &to = _colors->values[static_cast<size_t>(_toColorState)];
            renderer->setColor(Color(channel(_fromColor.r, to.r), channel(_fromColor.g, to.g), channel(_fromColor.b, to.b), channel(_fromColor.a, to.a)));
        }
    } else {
        auto scale = node->getScale();
        scale.x = static_cast<float>(_fromScale.x + (_toScale.x - _fromScale.x) * ratio);
        scale.y = static_cast<float>(_fromScale.y + (_toScale.y - _fromScale.y) * ratio);
        node->setScale(scale);
    }
    if (ratio == 1) _transitionFinished = true;
}
bool Button::emitClick(NodeEvent *event, bool xr) {
    RuntimeEventTarget::Event handlers;
    if (xr)
        handlers.arguments[0] = static_cast<CCObject *>(this);
    else if (event)
        handlers.arguments[0] = event;
    if (!_clickHandlers.emit("click", handlers)) return false;
    if (!_node) return true;
    RuntimeEventTarget::Event click;
    click.arguments[0] = static_cast<CCObject *>(this);
    if (event) click.arguments[1] = event;
    return _node->getRuntimeEventProcessor()->emit("click", click);
}
bool Button::handle(unsigned operation, const RuntimeEventTarget::Event &payload) {
    if (operation == 10) {
        const auto *bits = std::get_if<double>(&payload.arguments[0]);
        if (bits && (static_cast<uint32_t>(*bits) & static_cast<uint32_t>(TransformBit::SCALE)) && _hasOriginalScale && _transition == Transition::SCALE && _transitionFinished) {
            if (auto *node = getTarget()) _originalScale = node->getScale();
        }
        return true;
    }
    auto *event = payload.nodeEvent;
    if (operation == 5 || operation == 7) {
        if (_hovered) {
            _hovered = false;
            updateState();
        }
        if (operation == 7 && _pressed) {
            _pressed = false;
            updateState();
        }
        return true;
    }
    if (operation == 6) {
        if (_interactable && isEnabledInHierarchy() && !_pressed && !(_transition == Transition::SPRITE && !_frames[1]) && !_hovered) {
            _hovered = true;
            updateState();
        }
        updateState();
        return true;
    }
    if (!_interactable || !isEnabledInHierarchy()) return true;
    if (operation == 4 || operation == 6) {
        if (!_pressed && !(_transition == Transition::SPRITE && !_frames[1]) && !_hovered) {
            _hovered = true;
            updateState();
        }
        if (operation == 6) updateState();
    } else if (operation == 0 || operation == 8) {
        _pressed = true;
        updateState();
        if (event && operation == 0) event->stopPropagation();
    } else if (operation == 1) {
        if (!_pressed || !event || !event->pointer) return true;
        auto *pointer = event->pointer;
        if (pointer->readCurrentTouch && !pointer->readCurrentTouch(*pointer)) return false;
        auto *touch = pointer->getTouch();
        if (!touch) return true;
        auto *layout = _node ? _node->getComponent<UITransform>() : nullptr;
        const bool hit = layout && layout->hitTestXY(static_cast<float>(touch->point()->x), static_cast<float>(touch->point()->y), pointer->windowId);
        auto *target = getTarget();
        if (_transition == Transition::SCALE && target && _hasOriginalScale) {
            if (hit) {
                _fromScale = _originalScale;
                _toScale = _originalScale * static_cast<float>(_zoomScale);
                _transitionFinished = false;
            } else {
                _time = 0;
                _transitionFinished = true;
                target->setScale(_originalScale);
            }
        } else
            applyTransition(hit ? State::PRESSED : State::NORMAL);
        event->stopPropagation();
    } else if (operation == 2 || operation == 9) {
        if (_pressed && !emitClick(operation == 9 ? nullptr : event, operation == 9)) return false;
        _pressed = false;
        updateState();
        if (event && operation == 2) event->stopPropagation();
    } else if (operation == 3) {
        _pressed = false;
        updateState();
    }
    return true;
}

bool Button::copyCloneState(Component &value, NodeCloneContext &context) const {
    if (!Component::copyCloneState(value, context)) return false;
    auto &target = static_cast<Button &>(value);
    target._interactable = _interactable;
    target._transition = _transition;
    target._duration = _duration;
    target._zoomScale = _zoomScale;
    target._colors->values = _colors->values;
    for (uint32_t i = 0; i < _frames.size(); ++i) target.setSprite(static_cast<State>(i), _frames[i]);
    target.setTarget(_hasTarget ? context.resolve(_target.getNode()) : nullptr);
    return true;
}

Component *Button::createCloneInstance() const { return Component::create<Button>(); }
} // namespace cc
