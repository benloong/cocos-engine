/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
 http://www.cocos.com
****************************************************************************/
#include "2d/components/Mask.h"
#include <algorithm>
#include <cmath>
#include "2d/components/Sprite.h"
#include "2d/framework/UITransform.h"
#include "core/assets/Material.h"
#include "core/builtin/BuiltinResMgr.h"
#include "core/scene-graph/NodeCloneContext.h"

namespace cc {

CC_DEFINE_COMPONENT_CLASS(Mask, UIRenderer);
namespace {
Material *getStencilMaterial() {
    auto *resources = BuiltinResMgr::getInstance();
    return resources ? resources->get<Material>("ui-alpha-test-material") : nullptr;
}
} // namespace

Mask::~Mask() {
    releaseGraphicsSource();
    CC_SAFE_RELEASE(_pendingFrame);
    setUITransform(nullptr);
    setNode(nullptr);
}
Sprite *Mask::getStencilSprite() const {
    return _node ? static_cast<Sprite *>(_node->getUIComponent(Sprite::TYPE_ID)) : nullptr;
}
RenderEntity *Mask::getRenderEntity() const {
    if (_type != 3) return _mesh.getEntity();
    auto *sprite = getStencilSprite();
    return sprite ? sprite->getRenderEntity() : nullptr;
}
void Mask::clearSpriteStencil() {
    if (_type != 3) return;
    if (auto *sprite = getStencilSprite()) {
        sprite->getRenderEntity()->setMaskMode(MaskMode::NONE);
        if (auto *stencil = getStencilMaterial(); stencil && sprite->getMaterial() == stencil) {
            sprite->setMaterial(nullptr);
        }
    }
}
void Mask::attach() {
    if (!_attached) return;
    _mesh.getEntity()->setNode(nullptr);
    _mesh.getEntity()->setRenderTransform(nullptr);
    const auto maskMode = _inverted ? MaskMode::MASK_INVERTED : MaskMode::MASK;
    if (_type == 3) {
        if (auto *sprite = getStencilSprite(); sprite && _stencilActive && _enabled) {
            if (!sprite->getMaterial()) {
                if (auto *stencil = getStencilMaterial()) sprite->setMaterial(stencil);
            }
            setAlphaThreshold(_alphaThreshold);
            auto *entity = sprite->getRenderEntity();
            entity->setNode(_node);
            entity->setMaskMode(maskMode);
        }
        return;
    }
    _mesh.getEntity()->setNode(_node);
    _mesh.getEntity()->setRenderTransform(_node);
    auto *entity = _mesh.getEntity();
    entity->setMaskMode(maskMode);
    entity->setPriority(_priority);
    entity->setEnabled(_stencilActive && _enabled);
}
void Mask::setNode(Node *node) {
    if (node && node == _node) {
        // A sibling stencil may have appeared since the previous attachment.
        onAttach();
    } else {
        Component::setNode(node);
    }
}
void Mask::onAttach() {
    _attached = true;
    _shapeDirty = true;
    markRenderDirty();
    if (isObjectValid(_graphicsNode, true)) _graphicsNode->setParent(_node);
    attach();
}
void Mask::onDetach() {
    _attached = false;
    _publicSpriteId.clear();
    clearSpriteStencil();
    if (isObjectValid(_graphicsNode, true)) _graphicsNode->removeFromParent();
    UIRenderer::onDetach();
    _mesh.getEntity()->setNode(nullptr);
    _mesh.getEntity()->setRenderTransform(nullptr);
    setUITransform(nullptr);
    _shapeDirty = true;
    markRenderDirty();
}
void Mask::setUITransform(UITransform *transform) {
    if (_transform == transform) return;
    if (_transform) {
        _transform->off(_layoutChanged);
        _transform->off(_layoutDestroyed);
    }
    _transform = transform;
    if (transform) {
        _layoutChanged = transform->on<UITransform::LayoutChanged>([this](UITransform *) { markRenderDirty(); });
        _layoutDestroyed = transform->on<UITransform::LayoutDestroyed>([this](UITransform *) {
            _transform = nullptr;
            _shapeDirty = true;
            if (_type != 2) clearGeometry();
            markRenderDirty();
        });
    }
    _shapeDirty = true;
    markRenderDirty();
    if (!transform && _type != 2) clearGeometry();
}
void Mask::setType(int32_t type) {
    if (!isObjectValid(this, true)) return;
    if (_type == type) {
        // The Sprite shell can finish loading after the Mask shell.
        if (type == 3) attach();
        return;
    }
    auto *previous = _node && !_publicSpriteId.empty() ? _node->getComponent<Sprite>() : nullptr;
    if (previous && previous->getComponentId() != _publicSpriteId) previous = nullptr;
    _publicSpriteId.clear();
    clearSpriteStencil();
    _type = type;
    _shapeDirty = true;
    markRenderDirty();
    clearGeometry();
    attach();
    if (previous) previous->destroyImmediate();
    if (!!(_objFlags & Flags::IS_ON_LOAD_CALLED)) {
        if (_type == 3)
            ensureStencilSprite();
        else if (_type == 2)
            ensureGraphicsSource();
    }
}
void Mask::invokeOnLoad() {
    _stencilActive = false;
    if (!_node->getComponent<UITransform>()) _node->addComponent<UITransform>();
    if (!_node || !isObjectValid(this, true)) return;
    onAttach();
    if (_type == 3) {
        if (auto *sprite = ensureStencilSprite()) sprite->setEnabled(isEnabled());
    } else if (_type == 2) {
        ensureGraphicsSource();
    }
}
void Mask::invokeOnEnable() {
    _stencilActive = true;
    if (_type == 3) {
        if (auto *sprite = ensureStencilSprite()) sprite->setEnabled(true);
    }
    attach();
    _mesh.getEntity()->setEnabled(true);
    onEnable();
}
void Mask::invokeOnDisable() {
    _stencilActive = false;
    clearSpriteStencil();
    if (_type == 3 && _node && _node->isActiveInHierarchy()) {
        if (auto *sprite = _node->getComponent<Sprite>()) sprite->setEnabled(false);
    }
    _mesh.getEntity()->setEnabled(false);
    onDisable();
}
Sprite *Mask::ensureStencilSprite() {
    if (!_node || _type != 3 || !isObjectValid(this, true)) return nullptr;
    auto *sprite = _node->getComponent<Sprite>();
    if (!sprite) {
        sprite = _node->addComponent<Sprite>();
        if (!sprite) return nullptr;
        sprite->setSizeMode(0);
        sprite->setEnabled(isEnabled());
        attach();
    }
    _publicSpriteId = sprite->getComponentId();
    if (_hasPendingFrame) {
        _hasPendingFrame = false;
        auto *frame = _pendingFrame;
        _pendingFrame = nullptr;
        sprite->setFrame(frame);
        CC_SAFE_RELEASE(frame);
        // Applying a frame can fire a size listener and switch the stencil.
        return _node && _type == 3 ? _node->getComponent<Sprite>() : nullptr;
    }
    return sprite;
}
SpriteFrame *Mask::getStencilFrame() const {
    if (_type == 3 && !_hasPendingFrame) {
        if (auto *sprite = getStencilSprite()) return sprite->getFrame();
    }
    return _pendingFrame;
}
void Mask::setStencilFrame(SpriteFrame *frame) {
    if (!isObjectValid(this, true)) return;
    CC_SAFE_ADD_REF(frame);
    CC_SAFE_RELEASE(_pendingFrame);
    _pendingFrame = frame;
    _hasPendingFrame = true;
    if (_type == 3) ensureStencilSprite();
}
Graphics *Mask::ensureGraphicsSource() {
    if (!_node || !isObjectValid(this, true)) return nullptr;
    if (!isObjectValid(_graphicsNode, true)) {
        releaseGraphicsSource();
        auto *child = new Node("MaskGraphics");
        child->addRef();
        _graphicsNode = child;
        child->setHideFlags(Flags::DONT_SAVE | Flags::HIDE_IN_HIERARCHY);
        child->addComponent<UITransform>();
        auto *source = child->addComponent<Graphics>();
        source->setEnabled(false);
        setGraphics(source);
        child->setParent(_node);
    }
    if (!isObjectValid(_graphicsNode, true)) return nullptr;
    auto *source = _graphicsNode->getComponent<Graphics>();
    if (!source) {
        source = _graphicsNode->addComponent<Graphics>();
        if (source) source->setEnabled(false);
    }
    setGraphics(source);
    return source;
}
void Mask::releaseGraphicsSource() {
    auto *child = _graphicsNode;
    _graphicsNode = nullptr;
    setGraphics(nullptr);
    if (!child) return;
    if (isObjectValid(child, true)) child->destroy();
    child->release();
}
void Mask::releaseResources() {
    releaseGraphicsSource();
    CC_SAFE_RELEASE_NULL(_pendingFrame);
    _hasPendingFrame = false;
    onDetach();
    clearGeometry();
    resizeMaterials(0);
}
void Mask::setGraphics(Graphics *graphics) {
    if (_sourceGraphics == graphics) return;
    if (_sourceGraphics) {
        auto &list = _sourceGraphics->_stencils;
        list.erase(std::remove(list.begin(), list.end(), this), list.end());
    }
    _sourceGraphics = graphics;
    if (graphics) graphics->_stencils.push_back(this);
    _mesh.clear();
    markRenderDirty();
}
void Mask::invalidateStencil() {
    if (_type == 3) {
        if (auto *sprite = getStencilSprite()) sprite->setDirty();
    } else {
        markRenderDirty();
    }
}
void Mask::setSegments(int32_t segments) {
    _segments = static_cast<uint32_t>(std::clamp(segments, 3, 10000));
    _shapeDirty = true;
    markRenderDirty();
}
void Mask::setRadius(float radius) {
    radius = std::max(0.F, radius);
    if (_radius == radius) return;
    _radius = radius;
    _shapeDirty = true;
    markRenderDirty();
}
bool Mask::isHitWorldPointXY(float x, float y) const {
    auto *transform = _node ? static_cast<UITransform *>(_node->getUIComponent(UITransform::TYPE_ID)) : nullptr;
    if (!transform) return false;
    Mat4 inverse = _node->getWorldMatrix();
    if (!inverse.inverse()) return false;
    Vec3 local;
    Vec3::transformMat4(Vec3(x, y, 0.F), inverse, &local);
    const auto size = transform->getContentSize();
    const auto anchor = transform->getAnchorPoint();
    const float px = local.x + anchor.x * size.x, py = local.y + anchor.y * size.y;
    bool hit = false;
    if (_type == 1) {
        const float rx = size.x * .5F, ry = size.y * .5F;
        if (rx > 0 && ry > 0) {
            const float dx = (px - rx) / rx, dy = (py - ry) / ry;
            hit = dx * dx + dy * dy < 1.F;
        }
    } else if (_type == 0 || _type == 2 || _type == 3) {
        // Match Web input semantics: custom/Sprite stencils use UI bounds,
        // rather than sampling path triangles or texture alpha during input.
        hit = px >= 0 && py >= 0 && px <= size.x && py <= size.y;
        const float radius = std::min({_radius, size.x * .5F, size.y * .5F});
        if (hit && _type == 0 && radius > 0) {
            const float dx = px < radius ? px - radius : (px > size.x - radius ? px - (size.x - radius) : 0.F);
            const float dy = py < radius ? py - radius : (py > size.y - radius ? py - (size.y - radius) : 0.F);
            hit = dx * dx + dy * dy <= radius * radius;
        }
    }
    return _inverted ? !hit : hit;
}
void Mask::setAlphaThreshold(float value) {
    _alphaThreshold = value;
    if (_type == 3 && _stencilActive && _enabled) {
        if (auto *sprite = getStencilSprite()) {
            // The shared parent may be used by other masks with different thresholds.
            if (auto *material = sprite->getMaterialInstance()) material->setPropertyFloat32("alphaThreshold", value);
        }
    }
}
void Mask::setInverted(bool value) {
    _inverted = value;
    if (_type == 3 && (!_stencilActive || !_enabled)) return;
    if (auto *entity = getRenderEntity()) entity->setMaskMode(value ? MaskMode::MASK_INVERTED : MaskMode::MASK);
}
void Mask::setEnabled(bool value) {
    if (_type == 3 && _enabled && !value) clearSpriteStencil();
    const bool enableSpriteStencil = _type == 3 && !_enabled && value;
    Component::setEnabled(value);
    if (enableSpriteStencil) attach();
    _mesh.getEntity()->setEnabled(_stencilActive && value);
}
void Mask::setPriority(int32_t value) {
    _priority = value;
    _mesh.getEntity()->setPriority(value);
}
void Mask::updateRenderer() {
    if (!renderDirtyFlags()) return;
    bool geometryChanged = (renderDirtyFlags() & GEOMETRY) != 0;
    clearRenderDirty();
    // Reacquire the non-owning slot before dereferencing, including after a
    // UITransform is replaced/destroyed or added later.
    auto *transform = _node ? static_cast<UITransform *>(_node->getUIComponent(UITransform::TYPE_ID)) : nullptr;
    if (transform != _transform) setUITransform(transform);
    if (_type == 3) return;
    if (_type != 2 && transform) {
        const auto size = transform->getContentSize();
        const auto anchor = transform->getAnchorPoint();
        if (_shapeDirty || size.x != _width || size.y != _height || anchor.x != _anchorX || anchor.y != _anchorY) {
            _width = size.x;
            _height = size.y;
            _anchorX = anchor.x;
            _anchorY = anchor.y;
            clearGeometry();
            const float x = -_width * _anchorX, y = -_height * _anchorY;
            if (_type == 1) {
                for (uint32_t i = 0; i < _segments; ++i) {
                    const double a = i * 6.283185307179586 / _segments;
                    const double px = x + _width * .5 + std::cos(a) * _width * .5, py = y + _height * .5 + std::sin(a) * _height * .5;
                    if (i == 0)
                        _geometry.moveTo(px, py);
                    else
                        _geometry.lineTo(px, py);
                }
                _geometry.close();
            } else {
                const float radius = std::min({_radius, _width * .5F, _height * .5F});
                if (radius > 0)
                    _geometry.roundRect(x, y, _width, _height, radius);
                else
                    _geometry.rect(x, y, _width, _height);
            }
            _geometry.fill();
            _shapeDirty = false;
            geometryChanged = true;
        }
    }
    static const GraphicsGeometry empty;
    if (geometryChanged) _mesh.rebuild(_type == 2 ? (_sourceGraphics ? _sourceGraphics->_geometry : empty) : _geometry);
    auto *resources = BuiltinResMgr::getInstance();
    auto *material = _sourceGraphics ? _sourceGraphics->getRenderMaterial() : (resources ? resources->get<Material>("ui-graphics-material") : nullptr);
    _mesh.submit(material);
}

bool Mask::copyCloneState(Component &value, NodeCloneContext &context) const {
    if (!UIRenderer::copyCloneState(value, context)) return false;
    auto &target = static_cast<Mask &>(value);
    target._type = _type;
    target._priority = _priority;
    target._segments = _segments;
    target._alphaThreshold = _alphaThreshold;
    target._radius = _radius;
    target._inverted = _inverted;
    target.setPriority(_priority);
    target.setStencilFrame(getStencilFrame());
    target.setGraphics(context.resolveComponent(_sourceGraphics));
    if (_graphicsNode) {
        target._graphicsNode = context.resolve(_graphicsNode);
        target._graphicsNode->addRef();
    }
    if (!_publicSpriteId.empty() && _node) {
        for (Component *component : _node->getComponents()) {
            if (component->getComponentId() == _publicSpriteId) target._publicSpriteId = context.resolve(component)->getComponentId();
        }
    }
    return true;
}
bool Mask::collectCloneDependencies(std::vector<const Node *> &nodes) const {
    if (_graphicsNode) nodes.push_back(_graphicsNode);
    return true;
}

Component *Mask::createCloneInstance() const { return Component::create<Mask>(); }
} // namespace cc
