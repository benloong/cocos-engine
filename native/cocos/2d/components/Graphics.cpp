/****************************************************************************
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
 http://www.cocos.com
****************************************************************************/
#include "2d/components/Graphics.h"
#include <algorithm>
#include "2d/components/Mask.h"
#include "core/assets/Material.h"
#include "core/builtin/BuiltinResMgr.h"
#include "core/scene-graph/NodeCloneContext.h"

namespace cc {

CC_DEFINE_COMPONENT_CLASS(Graphics, UIRenderer);
Graphics::Graphics() {
    markRenderDirty();
    getRenderEntity()->setUseLocal(true);
    getRenderEntity()->setFillColorType(FillColorType::VERTEX);
}
Graphics::~Graphics() {
    while (!_stencils.empty()) _stencils.back()->setGraphics(nullptr);
    setGeometrySource(nullptr);
    while (!_consumers.empty()) _consumers.back()->setGeometrySource(nullptr);
    setNode(nullptr);
    getRenderEntity()->clearDynamicRenderDrawInfos();
}
void Graphics::onDetach() {
    getRenderEntity()->setNode(nullptr);
    getRenderEntity()->setRenderTransform(nullptr);
    UIRenderer::onDetach();
}
void Graphics::onAttach() {
    getRenderEntity()->setNode(_node);
    getRenderEntity()->setRenderTransform(_node);
    getRenderEntity()->setEnabled(false);
}
void Graphics::onEnable() {
    getRenderEntity()->setEnabled(true);
    UIRenderer::onEnable();
}
void Graphics::onDisable() {
    getRenderEntity()->setEnabled(false);
    UIRenderer::onDisable();
}
void Graphics::releaseResources() {
    onDetach();
    while (!_stencils.empty()) _stencils.back()->setGraphics(nullptr);
    setGeometrySource(nullptr);
    while (!_consumers.empty()) _consumers.back()->setGeometrySource(nullptr);
    clear();
    resizeMaterials(0);
}
void Graphics::setPriority(int32_t priority) {
    UIRenderer::setPriority(priority);
    getRenderEntity()->setPriority(priority);
}
void Graphics::setEnabled(bool enabled) {
    Component::setEnabled(enabled);
    if (!_node) getRenderEntity()->setEnabled(enabled);
}
void Graphics::setColor(const Color &color) {
    UIRenderer::setColor(color);
    getRenderEntity()->setColor(color);
}
void Graphics::setColorRGBA(float r, float g, float b, float a) {
    UIRenderer::setColorRGBA(r, g, b, a);
    getRenderEntity()->setColor(_color);
}
Material *Graphics::getBuiltinMaterial() const {
    auto *resources = BuiltinResMgr::getInstance();
    return resources ? resources->get<Material>(ccstd::string("ui-graphics-material")) : nullptr;
}
Color Graphics::getFillColor() const {
    const auto &color = _geometry.fillColor;
    return Color(color[0] * 255.F, color[1] * 255.F, color[2] * 255.F, color[3] * 255.F);
}
Color Graphics::getStrokeColor() const {
    const auto &color = _geometry.strokeColor;
    return Color(color[0] * 255.F, color[1] * 255.F, color[2] * 255.F, color[3] * 255.F);
}
void Graphics::setFillColor(const Color &color) { _geometry.fillColor = {color.r / 255.F, color.g / 255.F, color.b / 255.F, color.a / 255.F}; }
void Graphics::setStrokeColor(const Color &color) { _geometry.strokeColor = {color.r / 255.F, color.g / 255.F, color.b / 255.F, color.a / 255.F}; }
void Graphics::geometryChanged() {
    if (!_useSource) markRenderDirty();
    for (auto *stencil : _stencils) stencil->sourceGeometryChanged();
    for (auto *consumer : _consumers) {
        if (consumer->_useSource) consumer->markRenderDirty();
    }
}
void Graphics::onMaterialChanged() {
    markRenderDirty(COLOR);
    for (auto *stencil : _stencils) stencil->sourceMaterialChanged();
    for (auto *consumer : _consumers) {
        consumer->getRenderEntity()->clearDynamicRenderDrawInfos();
        consumer->markRenderDirty(COLOR);
    }
}
void Graphics::clear() {
    _geometry.clear();
    geometryChanged();
    getRenderEntity()->clearDynamicRenderDrawInfos();
    _mesh.clear();
    markRenderDirty();
}
void Graphics::setGeometrySource(Graphics *source) {
    if (source == this || source == _source) return;
    if (_source) {
        auto &list = _source->_consumers;
        list.erase(std::remove(list.begin(), list.end(), this), list.end());
    }
    _source = source;
    if (_source) _source->_consumers.push_back(this);
    markRenderDirty();
    getRenderEntity()->clearDynamicRenderDrawInfos();
}
void Graphics::setUseGeometrySource(bool value) {
    _useSource = value;
    markRenderDirty();
}
const GraphicsGeometry &Graphics::getGeometry() const {
    static const GraphicsGeometry empty;
    return _useSource ? (_source ? _source->_geometry : empty) : _geometry;
}
void Graphics::updateRenderer() {
    if (!renderDirtyFlags()) return;
    // A material refresh reuses the retained mesh chunks and only replaces their draw state.
    if (renderDirtyFlags() & GEOMETRY) _mesh.rebuild(getGeometry());
    clearRenderDirty();
    auto *material = _source ? _source->getRenderMaterial() : getRenderMaterial();
    _mesh.submit(material);
}

bool Graphics::copyCloneState(Component &value, NodeCloneContext &context) const {
    if (!UIRenderer::copyCloneState(value, context)) return false;
    auto &target = static_cast<Graphics &>(value);

    // Commands and generated buffers are transient, like the script clone path.
    target._geometry.lineWidth = _geometry.lineWidth;
    target._geometry.miterLimit = _geometry.miterLimit;
    target._geometry.tessTol = _geometry.tessTol;
    target._geometry.lineCap = _geometry.lineCap;
    target._geometry.lineJoin = _geometry.lineJoin;
    target._geometry.fillColor = _geometry.fillColor;
    target._geometry.strokeColor = _geometry.strokeColor;
    target.setGeometrySource(context.resolveComponent(_source));
    target.setUseGeometrySource(_useSource);
    target.setColor(_color);
    target.setPriority(_priority);
    return true;
}

Component *Graphics::createCloneInstance() const { return Component::create<Graphics>(); }
} // namespace cc
