/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#pragma once
#include <cstddef>
#include <cstdint>
#include <vector>

namespace cc {
class Node;
class Scene;
class Widget;
class RuntimeEventTarget;

// Owned by Director. Entries own one component reference, never a Node ref.
class WidgetManager final {
public:
    WidgetManager() = default;
    ~WidgetManager();
    WidgetManager(const WidgetManager&) = delete;
    WidgetManager& operator=(const WidgetManager&) = delete;
    void install(RuntimeEventTarget& events);
    void shutdown();
    void add(Widget* widget);
    void remove(Widget* widget);
    void refresh(Scene* scene);
    void updateAlignment(Node* node);
    void onResized(Node* root);
    void setVisibleRect(double x, double y, double width, double height);
    double getVisibleX() const { return _x; }
    double getVisibleY() const { return _y; }
    double getVisibleWidth() const { return _width; }
    double getVisibleHeight() const { return _height; }
    bool isAligning() const { return _aligning; }
    void setAligning(bool value) { _aligning = value; }
    bool isOrderDirty() const { return _orderDirty; }
    void setOrderDirty(bool value) { _orderDirty = value; }
    size_t getActiveCount() const { return _active.size(); }
private:
    void visit(Node* node);
    void clearActive();
    std::vector<Widget*> _active;
    int64_t _index{-1}; // Shared cursor, including synchronous refresh reentry.
    bool _aligning{false};
    bool _orderDirty{false};
    RuntimeEventTarget* _events{nullptr};
    uint64_t _afterUpdate{0};
    uint64_t _afterScene{0};
    double _x{0}, _y{0}, _width{0}, _height{0};
};
} // namespace cc
