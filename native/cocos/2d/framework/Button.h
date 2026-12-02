/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once

#include <array>
#include <atomic>
#include "2d/framework/UIComponentType.h"
#include "core/component/Component.h"
#include "core/event/RuntimeEventTarget.h"
#include "core/scene-graph/NodeLifetimeObserver.h"
#include "math/Color.h"
#include "math/Vec3.h"

namespace cc {
class Sprite;
class SpriteFrame;
struct NodeEvent;

class Button : public Component {
#ifndef SWIG
protected:
    CC_DECLARE_COMPONENT_CLASS(Button)
#endif

public:
    static constexpr uint32_t TYPE_ID = static_cast<uint32_t>(UIComponentTypeId::Button);
    enum class Transition : int32_t { NONE,
                                      COLOR,
                                      SPRITE,
                                      SCALE };
    enum class State : uint8_t { NORMAL,
                                 HOVER,
                                 PRESSED,
                                 DISABLED };

    Button();
    ~Button() override;
    class ColorState final {
    public:
        ColorState() = default;
        std::array<Color, 4> values{{Color(255, 255, 255, 255), Color(211, 211, 211, 255), Color(255, 255, 255, 255), Color(124, 124, 124, 255)}};
        void addRef() { _references.fetch_add(1, std::memory_order_relaxed); }
        void release() {
            if (_references.fetch_sub(1, std::memory_order_acq_rel) == 1) delete this;
        }

    private:
        ~ColorState() = default;
        std::atomic<unsigned> _references{1};
    };
    ColorState *getColorState() const { return _colors; }
    uint32_t getTypeId() const override { return TYPE_ID; }
    int32_t getExecutionOrder() const override { return 110; }
    uint8_t getLifecycleHooks() const override { return PRELOAD | ENABLE | UPDATE | DISABLE | DESTROY; }
    Node *getTarget() const;
    void setTarget(Node *target);
    bool getInteractable() const { return _interactable; }
    void setInteractable(bool value);
    Transition getTransition() const { return _transition; }
    void setTransition(Transition value);
    const Color &getNormalColor() const { return _colors->values[0]; }
    const Color &getHoverColor() const { return _colors->values[1]; }
    const Color &getPressedColor() const { return _colors->values[2]; }
    const Color &getDisabledColor() const { return _colors->values[3]; }
    void setNormalColor(const Color &value);
    void setHoverColor(const Color &value) { _colors->values[1] = value; }
    void setPressedColor(const Color &value) { _colors->values[2] = value; }
    void setDisabledColor(const Color &value);
    SpriteFrame *getNormalSprite() const { return _frames[0]; }
    SpriteFrame *getHoverSprite() const { return _frames[1]; }
    SpriteFrame *getPressedSprite() const { return _frames[2]; }
    SpriteFrame *getDisabledSprite() const { return _frames[3]; }
    void setNormalSprite(SpriteFrame *value);
    void setHoverSprite(SpriteFrame *value) { setSprite(State::HOVER, value); }
    void setPressedSprite(SpriteFrame *value) { setSprite(State::PRESSED, value); }
    void setDisabledSprite(SpriteFrame *value) { setSprite(State::DISABLED, value); }
    double getDuration() const { return _duration; }
    void setDuration(double value) { _duration = value; }
    double getZoomScale() const { return _zoomScale; }
    void setZoomScale(double value) { _zoomScale = value; }
    State getState() const;
    bool isTransitionFinished() const { return _transitionFinished; }
    // Native click handlers run before the owner's click listeners. Binding
    // adapters attach only actual serialized user handlers to this registry.
    RuntimeEventTarget &getClickHandlers() { return _clickHandlers; }
    void onDetach() override;

protected:
    Component *createCloneInstance() const override;
    bool copyCloneState(Component &target, NodeCloneContext &context) const override;

private:
    struct TargetLink final : NodeLifetimeObserver {
        explicit TargetLink(Button *value) : owner(value) {}
        void onNodeDestroyed() override;
        Button *owner;
    };

protected:
    void invokePreload() override;
    void invokeOnEnable() override;
    void invokeOnDisable() override;
    void invokeOnDestroy() override;
    void invokeUpdate(float dt) override;
    void releaseResources() override;

private:
    void applyTarget();
    void stopTargetEvents();
    void stopNodeEvents();
    uint64_t listen(Node *node, const char *type, unsigned operation);
    void unlisten(Node *node, const char *type, uint64_t callback);
    bool handle(unsigned operation, const RuntimeEventTarget::Event &payload);
    bool emitClick(NodeEvent *event, bool xr);
    void resetState();
    void updateState();
    void applyTransition(State state);
    void colorTransition(State state);
    void spriteTransition(State state);
    void scaleTransition(State state);
    void setSprite(State state, SpriteFrame *frame);
    bool _interactable{true};
    bool _pressed{false};
    bool _hovered{false};
    bool _hasTarget{false};
    bool _hasOriginalScale{false};
    bool _transitionFinished{true};
    Transition _transition{Transition::NONE};
    ColorState *_colors{new ColorState()};
    std::array<SpriteFrame *, 4> _frames{};
    double _duration{0.1};
    double _zoomScale{1.2};
    double _time{0};
    Color _fromColor;
    State _toColorState{State::NORMAL};
    Vec3 _originalScale;
    Vec3 _fromScale;
    Vec3 _toScale;
    Sprite *_sprite{nullptr};
    TargetLink _target;
    Node *_targetEventNode{nullptr};
    uint64_t _targetSignal{0};
    Node *_eventNode{nullptr};
    std::array<uint64_t, 10> _signals{};
    RuntimeEventTarget _clickHandlers;
};
} // namespace cc
