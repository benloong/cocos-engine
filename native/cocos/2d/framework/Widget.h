/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once
#include <array>
#include <atomic>
#include "2d/framework/UITransform.h"
#include "core/scene-graph/NodeLifetimeObserver.h"

namespace cc {
class Widget final : public Component {
#ifndef SWIG
protected:
    CC_DECLARE_COMPONENT_CLASS(Widget)
#endif

public:
    static constexpr uint32_t TYPE_ID = static_cast<uint32_t>(UIComponentTypeId::Widget);
    enum AlignFlag : uint32_t { TOP = 1, MID = 2, BOTTOM = 4, LEFT = 8, CENTER = 16, RIGHT = 32,
        HORIZONTAL = LEFT | CENTER | RIGHT, VERTICAL = TOP | MID | BOTTOM };
    enum AlignMode : int32_t { ONCE = 0, ALWAYS = 1, ON_WINDOW_RESIZE = 2 };
    Widget();
    ~Widget() override;
    // The script may retain lastPos/lastSize after the component is collected.
    // Only the external backing-store reference is released on a VM worker.
    class AlignmentState final {
    public:
        double values[5]{};
        void addRef() { _references.fetch_add(1, std::memory_order_relaxed); }
        void release() { if (_references.fetch_sub(1, std::memory_order_acq_rel) == 1) delete this; }
    private:
        ~AlignmentState() = default;
        std::atomic<unsigned> _references{1};
    };
    AlignmentState* getAlignmentState() const { return _last; }
    uint32_t getTypeId() const override { return TYPE_ID; }
    int32_t getExecutionOrder() const override { return 110; }
    uint8_t getLifecycleHooks() const override { return LOAD | ENABLE | DISABLE | DESTROY; }
    Node* getTarget() const;
    void setTarget(Node* target);
    void setStoredTarget(Node* target);
    uint32_t getAlignFlags() const { return _flags; }
    void setAlignFlags(uint32_t value) { if (_flags != value) { _flags = value; setDirty(); } }
    int32_t getAlignMode() const { return _mode; }
    void setAlignMode(int32_t value) { _mode = value; setDirty(); }
    bool getIsAlignTop() const { return (_flags & TOP) != 0; }
    bool getIsAlignBottom() const { return (_flags & BOTTOM) != 0; }
    bool getIsAlignLeft() const { return (_flags & LEFT) != 0; }
    bool getIsAlignRight() const { return (_flags & RIGHT) != 0; }
    bool getIsAlignHorizontalCenter() const { return (_flags & CENTER) != 0; }
    bool getIsAlignVerticalCenter() const { return (_flags & MID) != 0; }
    void setIsAlignTop(bool value) { setAligned(TOP, value); }
    void setIsAlignBottom(bool value) { setAligned(BOTTOM, value); }
    void setIsAlignLeft(bool value) { setAligned(LEFT, value); }
    void setIsAlignRight(bool value) { setAligned(RIGHT, value); }
    void setIsAlignHorizontalCenter(bool value) { setAligned(CENTER, value); }
    void setIsAlignVerticalCenter(bool value) { setAligned(MID, value); }
    bool getIsStretchWidth() const { return (_flags & (LEFT | RIGHT)) == (LEFT | RIGHT); }
    bool getIsStretchHeight() const { return (_flags & (TOP | BOTTOM)) == (TOP | BOTTOM); }
    double getTop() const { return _offsets[0]; }
    double getBottom() const { return _offsets[1]; }
    double getLeft() const { return _offsets[2]; }
    double getRight() const { return _offsets[3]; }
    double getHorizontalCenter() const { return _offsets[4]; }
    double getVerticalCenter() const { return _offsets[5]; }
    void setTop(double value) { _offsets[0] = value; setDirty(); }
    void setBottom(double value) { _offsets[1] = value; setDirty(); }
    void setLeft(double value) { _offsets[2] = value; setDirty(); }
    void setRight(double value) { _offsets[3] = value; setDirty(); }
    void setHorizontalCenter(double value) { _offsets[4] = value; setDirty(); }
    void setVerticalCenter(double value) { _offsets[5] = value; setDirty(); }
    bool getIsAbsoluteTop() const { return _absolute[0]; }
    bool getIsAbsoluteBottom() const { return _absolute[1]; }
    bool getIsAbsoluteLeft() const { return _absolute[2]; }
    bool getIsAbsoluteRight() const { return _absolute[3]; }
    bool getIsAbsoluteHorizontalCenter() const { return _absolute[4]; }
    bool getIsAbsoluteVerticalCenter() const { return _absolute[5]; }
    void setIsAbsoluteTop(bool value) { setAbsolute(0, value); }
    void setIsAbsoluteBottom(bool value) { setAbsolute(1, value); }
    void setIsAbsoluteLeft(bool value) { setAbsolute(2, value); }
    void setIsAbsoluteRight(bool value) { setAbsolute(3, value); }
    void setIsAbsoluteHorizontalCenter(bool value) { setAbsolute(4, value); }
    void setIsAbsoluteVerticalCenter(bool value) { setAbsolute(5, value); }
    void setStoredAbsolute(uint32_t index, bool value) { if (index < _absolute.size()) _absolute[index] = value; }
    double getOriginalWidth() const { return _originalWidth; }
    double getOriginalHeight() const { return _originalHeight; }
    void setOriginalWidth(double value) { _originalWidth = value; }
    void setOriginalHeight(double value) { _originalHeight = value; }
    double getLastX() const { return _last->values[0]; }
    double getLastY() const { return _last->values[1]; }
    double getLastZ() const { return _last->values[2]; }
    double getLastWidth() const { return _last->values[3]; }
    double getLastHeight() const { return _last->values[4]; }
    bool getDirty() const { return _dirty; }
    void setDirty() { _dirty = true; }
    void setDirtyValue(bool value) { _dirty = value; }
    bool getHadAlignOnce() const { return _hadAlignOnce; }
    void setHadAlignOnce(bool value) { _hadAlignOnce = value; }
    void updateAlignment();
    void updateOffsetsToStayPut(uint32_t flags);
    void onDetach() override;

protected:
    Component* createCloneInstance() const override;
    bool copyCloneState(Component& target, NodeCloneContext& context) const override;

private:
    friend class WidgetManager;
    struct TargetLink final : NodeLifetimeObserver {
        explicit TargetLink(Widget* value) : owner(value) {}
        Widget* owner;
        void onNodeDestroyed() override;
    };
    void invokeOnLoad() override;
    void invokeOnEnable() override;
    void invokeOnDisable() override;
    void invokeOnDestroy() override;
    void releaseResources() override;
    void stopOwnEvents();
    void stopParentEvent();
    void stopTargetEvents();
    void bindTarget(bool listen);
    uint64_t listen(Node* node, const char* event, unsigned operation);
    void unlisten(Node* node, const char* event, uint64_t id);
    void parentChanged(Node* oldParent);
    void dirtyByMode();
    void setAligned(uint32_t flag, bool value);
    void setAbsolute(uint32_t index, bool value);
    void align();
    uint32_t _flags{0};
    int32_t _mode{ON_WINDOW_RESIZE};
    std::array<double, 6> _offsets{};
    std::array<bool, 6> _absolute{{true, true, true, true, true, true}};
    AlignmentState* _last;
    double _originalWidth{0};
    double _originalHeight{0};
    bool _dirty{true};
    bool _hadAlignOnce{false};
    bool _hasTarget{false};
    TargetLink _target;
    Node* _ownEventNode{nullptr};
    Node* _parentEventNode{nullptr};
    Node* _targetEventNode{nullptr};
    std::array<uint64_t, 3> _ownSignals{};
    std::array<uint64_t, 3> _targetSignals{};
    uint64_t _parentChanged{0};
};
} // namespace cc
