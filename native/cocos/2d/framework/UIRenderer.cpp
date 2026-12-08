/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.

 http://www.cocos.com

 Permission is hereby granted, free of charge, to any person obtaining a copy
 of this software and associated documentation files (the "Software"), to deal
 in the Software without restriction, including without limitation the rights
 to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 copies of the Software, and to permit persons to whom the Software is
 furnished to do so, subject to the following conditions:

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

#include "2d/framework/UIRenderer.h"
#include "core/scene-graph/NodeCloneContext.h"

#include "core/assets/Material.h"
#include "core/builtin/BuiltinResMgr.h"
#include "renderer/core/MaterialInstance.h"
#include "2d/renderer/RenderEntity.h"
#include "2d/framework/UITransform.h"

namespace cc {

CC_DEFINE_COMPONENT_CLASS(UIRenderer, Component);

UIRenderer::UIRenderer() : ExactObjectClass(CLASS) {}

UIRenderer::~UIRenderer() {
    UIRendererManager::getInstance().removeRenderer(this);
    if (_baseEntity) { _baseEntity->setNode(nullptr); _baseEntity->release(); }
}

RenderEntity *UIRenderer::getRenderEntity() const {
    if (!_baseEntity) {
        _baseEntity = new RenderEntity(RenderEntityType::STATIC);
        _baseEntity->addRef();
        _baseEntity->setColor(_color);
        _baseEntity->setPriority(static_cast<uint32_t>(_priority));
    }
    return _baseEntity;
}

void UIRenderer::onAttach() {
    if (!_node) return;
    if (!_node->getComponent<UITransform>()) _node->addComponent<UITransform>();
    getRenderEntity()->setNode(_node);
    markRenderDirty();
}

void UIRenderer::releaseResources() {
    onDetach();
    resizeMaterials(0);
}

void UIRenderer::updateRenderer() {
    if (_baseEntity) _baseEntity->setEnabled(isEnabledInHierarchy() && _color.a != 0 && getRenderMaterial(0));
    clearRenderDirty();
}

void UIRenderer::onEnable() {
    applyBlendFactors();
    if (_baseEntity) _baseEntity->setEnabled(true);
    auto &manager = UIRendererManager::getInstance();
    manager.addRenderer(this);
    if (_pendingFlags) manager.markDirtyRenderer(this);
}

void UIRenderer::onDisable() {
    if (_baseEntity) _baseEntity->setEnabled(false);
    UIRendererManager::getInstance().removeRenderer(this);
}
void UIRenderer::onDetach() {
    if (_baseEntity) _baseEntity->setNode(nullptr);
    UIRendererManager::getInstance().removeRenderer(this);
}


void UIRenderer::setColor(const Color &color) {
    _color = color;
    if (_baseEntity) { _baseEntity->setColor(color); markRenderDirty(COLOR); }
}

void UIRenderer::setColorRGBA(float red, float green, float blue, float alpha) {
    const auto toByte = [](float value) -> uint8_t {
        return static_cast<uint8_t>(value < 0.F ? 0.F : (value > 255.F ? 255.F : value));
    };
    setColor(Color(toByte(red), toByte(green), toByte(blue), toByte(alpha)));
}

void UIRenderer::setMaterial(Material *material) {
    setSharedMaterial(material, 0);
    _useBuiltinMaterial = !material;
    if (isEnabledInHierarchy()) applyBlendFactors();
    onMaterialChanged();
}

void UIRenderer::setSharedMaterial(Material *material, uint32_t index, bool forceUpdate) {
    if (_materials.size() <= index) {
        _materials.resize(index + 1, nullptr);
    }
    const bool wasBuiltin = index == 0 && _useBuiltinMaterial;
    if (index == 0) _useBuiltinMaterial = false;
    if (!forceUpdate && !wasBuiltin && _materials[index] == material) return;
    IntrusivePtr<Material> retained(material);
    if (auto *instance = getMaterialInstanceSlot(index)) {
        instance->destroy();
    }
    if (index == 0) _materialInstance = nullptr;
    else if (index < _extraMaterialInstances.size()) _extraMaterialInstances[index] = nullptr;
    _materials[index] = retained;
    if (index == 0) {
        _material = retained;
        if (isEnabledInHierarchy()) applyBlendFactors();
    }
    onMaterialChanged();
}

void UIRenderer::setSrcBlendFactor(uint32_t factor) {
    if (_srcBlendFactor == factor) return;
    _srcBlendFactor = factor;
    if (isEnabledInHierarchy()) applyBlendFactors();
}

void UIRenderer::setDstBlendFactor(uint32_t factor) {
    if (_dstBlendFactor == factor) return;
    _dstBlendFactor = factor;
    if (isEnabledInHierarchy()) applyBlendFactors();
}

void UIRenderer::applyBlendFactors() {
    auto *material = getRenderMaterial();
    if (!material || material->getPasses()->empty()) return;
    const auto *blendState = material->getPasses()->front()->getBlendState();
    if (blendState->targets.empty()) return;
    const auto src = static_cast<gfx::BlendFactor>(_srcBlendFactor);
    const auto dst = static_cast<gfx::BlendFactor>(_dstBlendFactor);
    const auto &target = blendState->targets.front();
    if (target.blendSrc == src && target.blendDst == dst) return;

    auto *instance = getMaterialInstance();
    if (!instance) return;
    BlendStateInfo state;
    state.fromGFXBlendState(*blendState);
    auto &overrideTarget = state.targets->front();
    overrideTarget.blend = true;
    overrideTarget.blendSrc = src;
    overrideTarget.blendDst = dst;
    overrideTarget.blendDstAlpha = gfx::BlendFactor::ONE_MINUS_SRC_ALPHA;
    PassOverrides overrides;
    overrides.blendState = state;
    instance->overridePipelineStates(overrides, 0);
}

Material *UIRenderer::getSharedMaterial(uint32_t index) const {
    if (index == 0 && _useBuiltinMaterial) return getBuiltinMaterial();
    return index < _materials.size() ? _materials[index].get() : nullptr;
}

void UIRenderer::resizeMaterials(uint32_t size) {
    _materials.resize(size);
    _extraMaterialInstances.resize(size);
    if (size == 0) {
        _materialInstance = nullptr;
        _material = nullptr;
        _useBuiltinMaterial = false;
    }
    onMaterialChanged();
}

void UIRenderer::setPriority(int32_t priority) {
    _priority = priority;
    if (_baseEntity) _baseEntity->setPriority(static_cast<uint32_t>(priority));
}

Material *UIRenderer::getMaterialInstanceSlot(uint32_t index) const {
    if (index == 0) return _materialInstance.get();
    return index < _extraMaterialInstances.size() ? _extraMaterialInstances[index].get() : nullptr;
}

void UIRenderer::writeMaterialSlot(bool shared, uint32_t index, Material *material) {
    auto &slots = shared ? _materials : _extraMaterialInstances;
    if (slots.size() <= index) slots.resize(static_cast<size_t>(index) + 1);
    if (shared || index != 0) slots[index] = material;
    if (index == 0) {
        if (shared) {
            _useBuiltinMaterial = false;
            _material = material;
        } else {
            _materialInstance = material;
        }
        onMaterialChanged();
        markRenderDirty();
    }
}

void UIRenderer::resizeMaterialArray(bool shared, uint32_t size) {
    auto &slots = shared ? _materials : _extraMaterialInstances;
    slots.resize(size);
    if (size == 0) {
        if (shared) {
            _useBuiltinMaterial = false;
            _material = nullptr;
        } else {
            _materialInstance = nullptr;
        }
        onMaterialChanged();
        markRenderDirty();
    }
}

Material *UIRenderer::getMaterialInstance(uint32_t index) const {
    auto *parent = getSharedMaterial(index);
    if (!parent) return nullptr;
    if (auto *instance = getMaterialInstanceSlot(index)) return instance;
    if (index >= _extraMaterialInstances.size()) _extraMaterialInstances.resize(index + 1);
    auto &instance = index == 0 ? _materialInstance : _extraMaterialInstances[index];
    IMaterialInstanceInfo info; info.parent = parent; info.subModelIdx = index;
    instance = new MaterialInstance(info);
    const_cast<UIRenderer *>(this)->onMaterialChanged();
    return instance.get();
}
void UIRenderer::setMaterialInstance(Material *material, uint32_t index) {
    if (index >= _extraMaterialInstances.size()) _extraMaterialInstances.resize(index + 1);
    auto &instance = index == 0 ? _materialInstance : _extraMaterialInstances[index];
    if (material && material->getParent()) {
        if (_materials.size() <= index) _materials.resize(index + 1);
        instance = material;
    } else {
        setSharedMaterial(material, index);
    }
    onMaterialChanged();
}

Material *UIRenderer::getBuiltinMaterial() const {
    auto *resources = BuiltinResMgr::getInstance();
    return resources ? resources->get<Material>("ui-sprite-material") : nullptr;
}

Material *UIRenderer::getRenderMaterial(uint32_t index) const {
    if (auto *instance = getMaterialInstanceSlot(index)) return instance;
    return getSharedMaterial(index);
}

bool UIRenderer::copyCloneState(Component &value, NodeCloneContext &context) const {
    if (!Component::copyCloneState(value, context)) return false;
    auto &target = static_cast<UIRenderer &>(value);
    target._color = _color;
    target._priority = _priority;
    target._srcBlendFactor = _srcBlendFactor;
    target._dstBlendFactor = _dstBlendFactor;
    target.resizeMaterials(static_cast<uint32_t>(_materials.size()));
    for (uint32_t i = 0; i < _materials.size(); ++i) target.writeMaterialSlot(true, i, _materials[i].get());
    target._material = _material;
    target._useBuiltinMaterial = _useBuiltinMaterial;
    return true;
}

Component *UIRenderer::createCloneInstance() const { return Component::create<UIRenderer>(); }
} // namespace cc
