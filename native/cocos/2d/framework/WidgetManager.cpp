/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
****************************************************************************/
#include "2d/framework/WidgetManager.h"
#include <algorithm>
#include "2d/framework/Widget.h"
#include "core/scene-graph/Scene.h"

namespace cc {
WidgetManager& WidgetManager::getInstance() {
    static WidgetManager manager;
    return manager;
}

WidgetManager::~WidgetManager() { shutdown(); }
void WidgetManager::clearActive() {
    auto previous = std::move(_active); _active.clear();
    for (auto* widget : previous) widget->release();
}
void WidgetManager::shutdown() {
    clearActive(); _index = -1; _aligning = _orderDirty = false;
    _x = _y = _width = _height = 0;
}
void WidgetManager::add(Widget*) { _orderDirty = true; }
void WidgetManager::remove(Widget* widget) {
    const auto found = std::find(_active.begin(), _active.end(), widget);
    if (found == _active.end()) return;
    const auto index = std::distance(_active.begin(), found);
    _active.erase(found);
    if (index <= _index) --_index;
    widget->release();
}
void WidgetManager::visit(Node* node) {
    if (auto* widget = node->getComponent<Widget>(); widget && widget->isEnabled() && isObjectValid(widget, true) && isObjectValid(node, true)) {
        widget->addRef(); _active.emplace_back(widget);
    }
    for (const auto& child : node->getChildren()) if (child->isActive()) visit(child);
}
void WidgetManager::refresh(Scene* scene) {
    if (!scene) return;
    _aligning = true;
    if (_orderDirty) { clearActive(); visit(scene); _orderDirty = false; }
    for (_index = 0; _index < static_cast<int64_t>(_active.size()); ++_index) {
        auto* widget = _active[_index];
        if (!widget->getDirty()) continue;
        widget->addRef();
        try { widget->align(); widget->setDirtyValue(false); }
        catch (...) { widget->release(); throw; }
        widget->release();
    }
    _aligning = false;
}
void WidgetManager::updateAlignment(Node* node) {
    if (!node) return;
    // Pin the chain across synchronous user callbacks that may detach/destroy
    // a parent or the requested node. Each entry uses explicit references.
    struct Entry { Node* node; bool retained; };
    std::vector<Entry> chain;
    for (auto* current = node; current; current = current->getParent()) {
        const bool retained = current->getRefCount() != 0;
        if (retained) current->addRef();
        chain.push_back({current, retained});
    }
    try {
        for (auto it = chain.rbegin(); it != chain.rend(); ++it) {
            auto* host = it->node;
            if (auto* widget = host->getComponent<Widget>(); widget && host->getParent()) widget->align();
        }
    } catch (...) { for (const auto& entry : chain) if (entry.retained) entry.node->release(); throw; }
    for (const auto& entry : chain) if (entry.retained) entry.node->release();
}
void WidgetManager::onResized(Node* root) {
    if (!root) return;
    if (auto* widget = root->getComponent<Widget>(); widget && widget->isEnabled()
        && (widget->getAlignMode() == Widget::ON_WINDOW_RESIZE || widget->getAlignMode() == Widget::ALWAYS)) widget->setDirty();
    for (const auto& child : root->getChildren()) onResized(child);
}
void WidgetManager::setVisibleRect(double x, double y, double width, double height) {
    _x = x; _y = y; _width = width; _height = height;
}
} // namespace cc
