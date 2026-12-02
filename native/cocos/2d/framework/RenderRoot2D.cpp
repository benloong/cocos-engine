/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.

 http://www.cocos.com
****************************************************************************/

#include "2d/framework/RenderRoot2D.h"
#include "core/scene-graph/NodeCloneContext.h"

#include "2d/renderer/Batcher2d.h"
#include "2d/framework/UITransform.h"
#include "core/Root.h"
#include "core/scene-graph/Node.h"

namespace cc {

CC_DEFINE_COMPONENT_CLASS(RenderRoot2D, Component);

RenderRoot2D::~RenderRoot2D() {
    unregisterNode();
}

void RenderRoot2D::onDetach() {
    unregisterNode();
}

void RenderRoot2D::invokeOnLoad() {
    if (!_node->getComponent<UITransform>()) _node->addComponent<UITransform>();
}

void RenderRoot2D::registerNode() {
    if (_node == nullptr) { return; }
    auto *root = Root::getInstance();
    Batcher2d *batcher = root ? root->getBatcher2D() : nullptr;
    if (batcher != nullptr) {
        batcher->addRootNode(_node);
        _registered = true;
    }
}

void RenderRoot2D::unregisterNode() {
    if (!_registered) return;
    _registered = false;
    if (!_node) return;
    for (Component *component : _node->getComponents()) {
        auto *other = Component::cast<RenderRoot2D>(component);
        if (other && other->_registered) return;
    }
    auto *root = Root::getInstance();
    Batcher2d *batcher = root ? root->getBatcher2D() : nullptr;
    if (batcher != nullptr) {
        batcher->removeRootNode(_node);
    }
}

bool RenderRoot2D::copyCloneState(Component &value, NodeCloneContext &context) const {
    if (!Component::copyCloneState(value, context)) return false;
    auto &target = static_cast<RenderRoot2D &>(value);
    target._canvasDependency = _canvasDependency;

    return true;
}

Component *RenderRoot2D::createCloneInstance() const { return Component::create<RenderRoot2D>(_canvasDependency); }
} // namespace cc
