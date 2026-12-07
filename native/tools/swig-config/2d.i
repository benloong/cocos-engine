// Define module
// target_namespace means the name exported to JS, could be same as which in other modules
// native2d at the last means the suffix of binding function name, different modules should use unique name
// Note: doesn't support number prefix
%module(target_namespace="n2d") native2d

// Disable some swig warnings, find warning number reference here ( https://www.swig.org/Doc4.1/Warnings.html )
#pragma SWIG nowarn=503,302,401,317,402

// Insert code at the beginning of generated header file (.h)
%insert(header_file) %{
#pragma once
#include "bindings/jswrapper/SeApi.h"
#include "bindings/manual/jsb_conversions.h"
#include "2d/renderer/RenderDrawInfo.h"
#include "2d/renderer/UIMeshBuffer.h"
#include "2d/renderer/Batcher2d.h"
#include "2d/renderer/RenderEntity.h"
#include "2d/renderer/UIModelProxy.h"
#include "2d/framework/UITransform.h"
#include "2d/framework/UIOpacity.h"
#include "2d/framework/UIRendererManager.h"
#include "2d/framework/UIRenderer.h"
#include "2d/framework/RenderRoot2D.h"
#include "2d/framework/CameraComponent.h"
#include "2d/framework/Canvas.h"
#include "2d/framework/Widget.h"
#include "2d/framework/Button.h"
#include "2d/framework/Toggle.h"
#include "2d/framework/ToggleContainer.h"
#include "core/assets/RenderTexture.h"
#include "2d/assets/SpriteFrame.h"
#include "2d/assets/SpriteAtlas.h"
#include "2d/components/Sprite.h"
#include "2d/components/Label.h"
#include "2d/components/RichText.h"
#include "2d/components/Mask.h"
#include "2d/components/Graphics.h"
%}

// Insert code at the beginning of generated source file (.cpp)
%{
#define SWIGINTERN static
#include "bindings/auto/jsb_2d_auto.h"
#include "bindings/auto/jsb_cocos_auto.h"
#include "bindings/auto/jsb_scene_auto.h"
#include "bindings/auto/jsb_gfx_auto.h"
#include "bindings/auto/jsb_assets_auto.h"
#include <cmath>

template <class T>
static bool constructManagedComponent(se::State &s) {
#if defined(CC_NATIVE_COMPONENT_API)
    auto *component = cc::Component::create<T>();
    s.thisObject()->setPrivateObject(JSB_MAKE_PRIVATE_OBJECT_WITH_INSTANCE(component));
    component->release();
    return true;
#else
    return false;
#endif
}
%}

// ----- Ignore Section ------
// Brief: Classes, methods or attributes need to be ignored
//
// Usage:
//
//  %ignore your_namespace::your_class_name;
//  %ignore your_namespace::your_class_name::your_method_name;
//  %ignore your_namespace::your_class_name::your_attribute_name;
//
// Note: 
//  1. 'Ignore Section' should be placed before attribute definition and %import/%include
//  2. namespace is needed
//

%ignore UserData;
%ignore cc::RefCounted;

%ignore cc::EntityAttrLayout;

%ignore cc::UIMeshBuffer::requireFreeIA;
%ignore cc::UIMeshBuffer::createNewIA;
%ignore cc::UIMeshBuffer::recycleIA;
%ignore cc::UIMeshBuffer::resetIA;
%ignore cc::UIMeshBuffer::parseLayout;
%ignore cc::UIMeshBuffer::getByteOffset;
%ignore cc::UIMeshBuffer::setByteOffset;
%ignore cc::UIMeshBuffer::getVertexOffset;
%ignore cc::UIMeshBuffer::setVertexOffset;
%ignore cc::UIMeshBuffer::getIndexOffset;
%ignore cc::UIMeshBuffer::setIndexOffset;
%ignore cc::UIMeshBuffer::getDirty;
%ignore cc::UIMeshBuffer::setDirty;
%ignore cc::UIMeshBuffer::getAttributes;

%ignore cc::RenderDrawInfo::getBatcher;
%ignore cc::RenderDrawInfo::setBatcher;
%ignore cc::RenderDrawInfo::parseAttrLayout;
%ignore cc::RenderDrawInfo::getRender2dLayout;
%ignore cc::RenderDrawInfo::getEnumDrawInfoType;
%ignore cc::RenderDrawInfo::resetDrawInfo;

%ignore cc::Batcher2d::addVertDirtyRenderer;
%ignore cc::Batcher2d::getMeshBuffer;
%ignore cc::Batcher2d::getDevice;
%ignore cc::Batcher2d::getFirstRenderCamera;
%ignore cc::Batcher2d::setDestroyedCallback;
%ignore cc::Batcher2d::updateDescriptorSet;
%ignore cc::Batcher2d::fillBuffersAndMergeBatches;
%ignore cc::Batcher2d::walk;
%ignore cc::Batcher2d::generateBatch;
%ignore cc::Batcher2d::generateBatchForMiddleware;
%ignore cc::Batcher2d::resetRenderStates;
%ignore cc::Batcher2d::handleDrawInfo;
%ignore cc::Batcher2d::handleComponentDraw;
%ignore cc::Batcher2d::handleModelDraw;
%ignore cc::Batcher2d::handleMiddlewareDraw;
%ignore cc::Batcher2d::handleSubNode;

%ignore cc::RenderEntity::useSpriteVertexOpacity;
%ignore cc::RenderEntity::updateInheritedOpacity;
%ignore cc::UIRenderer::getMaterial;
%ignore cc::UIRenderer::getLifecycleHooks;
%ignore cc::Sprite::getExecutionOrder;
%ignore cc::Sprite::onWorldTransformDirty;
%ignore cc::RenderEntity::getDynamicRenderDrawInfo;
%ignore cc::RenderEntity::getDynamicRenderDrawInfos;
%ignore cc::RenderEntity::getRenderEntityType;
%ignore cc::RenderEntity::getColorDirty;
%ignore cc::RenderEntity::getColor;
%ignore cc::RenderEntity::isEnabled;
%ignore cc::RenderEntity::getEnumStencilStage;
%ignore cc::RenderEntity::setEnumStencilStage;
%ignore cc::RenderEntity::getVBColorDirty;
%ignore cc::RenderEntity::setVBColorDirty;
%ignore cc::RichText::getLayout;
%ignore cc::Sprite::prepare;
%ignore cc::Sprite::setUITransform;
%ignore cc::Sprite::getUITransform;
%ignore cc::Sprite::getFillStart;
%ignore cc::Sprite::getFillRange;
%ignore cc::UIRenderer::getRenderEntity;
%ignore cc::Sprite::getRenderEntity;
%ignore cc::Label::setUITransform;
%ignore cc::Label::getRenderEntity;
%ignore cc::Label::getCacheMode;
%ignore cc::Label::getContentWidth;
%ignore cc::Label::getContentHeight;
%ignore cc::Label::measureUnwrappedText;
%ignore cc::Graphics::getGeometry;
%ignore cc::Graphics::getRenderEntity;
%ignore cc::Graphics::setGeometrySource;
%ignore cc::Graphics::setUseGeometrySource;
%ignore cc::Mask::getRenderEntity;
%ignore cc::Mask::getGraphicsEntity;
%ignore cc::Sprite::getSizeMode;

%ignore cc::UITransform::getBoundingBox;
%ignore cc::UITransform::getBoundingBoxToWorld;
%ignore cc::UITransform::getBoundingBoxTo;
%ignore cc::UITransform::getContentSize;
%ignore cc::UITransform::getAnchorPoint;
%ignore cc::UITransform::setContentSize;
%ignore cc::UITransform::setAnchorPoint;
%ignore cc::UITransform::convertToNodeSpaceAR;
%ignore cc::UITransform::convertToWorldSpaceAR;
%ignore cc::UITransform::containsWorldPoint;
%ignore cc::UITransform::hitTestWorldXY;
%ignore cc::UITransform::getCameraPriority;

// ----- Rename Section ------
// Brief: Classes, methods or attributes needs to be renamed
//
// Usage:
//
//  %rename(rename_to_name) your_namespace::original_class_name;
//  %rename(rename_to_name) your_namespace::original_class_name::method_name;
//  %rename(rename_to_name) your_namespace::original_class_name::attribute_name;
// 
// Note:
//  1. 'Rename Section' should be placed before attribute definition and %import/%include
//  2. namespace is needed


// ----- Module Macro Section ------
// Brief: Generated code should be wrapped inside a macro
// Usage:
//  1. Configure for class
//    %module_macro(CC_USE_GEOMETRY_RENDERER) cc::pipeline::GeometryRenderer;
//  2. Configure for member function or attribute
//    %module_macro(CC_USE_GEOMETRY_RENDERER) cc::pipeline::RenderPipeline::geometryRenderer;
// Note: Should be placed before 'Attribute Section'

// Write your code bellow


// ----- Attribute Section ------
// Brief: Define attributes ( JS properties with getter and setter )
// Usage:
//  1. Define an attribute without setter
//    %attribute(your_namespace::your_class_name, cpp_member_variable_type, js_property_name, cpp_getter_name)
//  2. Define an attribute with getter and setter
//    %attribute(your_namespace::your_class_name, cpp_member_variable_type, js_property_name, cpp_getter_name, cpp_setter_name)
//  3. Define an attribute without getter
//    %attribute_writeonly(your_namespace::your_class_name, cpp_member_variable_type, js_property_name, cpp_setter_name)
//
// Note:
//  1. Don't need to add 'const' prefix for cpp_member_variable_type 
//  2. The return type of getter should keep the same as the type of setter's parameter
//  3. If using reference, add '&' suffix for cpp_member_variable_type to avoid generated code using value assignment
//  4. 'Attribute Section' should be placed before 'Import Section' and 'Include Section'
//
%attribute(cc::UIMeshBuffer, float*, vData, getVData, setVData);
%attribute(cc::UIMeshBuffer, uint16_t*, iData, getIData, setIData);

%attribute(cc::RenderDrawInfo, uint16_t, bufferId, getBufferId, setBufferId);
%attribute(cc::RenderDrawInfo, uint16_t, accId, getAccId, setAccId);
%attribute(cc::RenderDrawInfo, uint32_t, vertexOffset, getVertexOffset, setVertexOffset);
%attribute(cc::RenderDrawInfo, uint32_t, indexOffset, getIndexOffset, setIndexOffset);
%attribute(cc::RenderDrawInfo, uint32_t, vbCount, getVbCount, setVbCount);
%attribute(cc::RenderDrawInfo, uint32_t, ibCount, getIbCount, setIbCount);
%attribute(cc::RenderDrawInfo, bool, vertDirty, getVertDirty, setVertDirty);
%attribute(cc::RenderDrawInfo, ccstd::hash_t, dataHash, getDataHash, setDataHash);
%attribute(cc::RenderDrawInfo, bool, isMeshBuffer, getIsMeshBuffer, setIsMeshBuffer);
%attribute(cc::RenderDrawInfo, float*, vbBuffer, getVbBuffer, setVbBuffer);
%attribute(cc::RenderDrawInfo, uint16_t*, ibBuffer, getIbBuffer, setIbBuffer);
%attribute(cc::RenderDrawInfo, float*, vDataBuffer, getVDataBuffer, setVDataBuffer);
%attribute(cc::RenderDrawInfo, uint16_t*, iDataBuffer, getIDataBuffer, setIDataBuffer);
%attribute(cc::RenderDrawInfo, cc::Material*, material, getMaterial, setMaterial);
%attribute(cc::RenderDrawInfo, cc::gfx::Texture*, texture, getTexture, setTexture);
%attribute(cc::RenderDrawInfo, cc::gfx::Sampler*, sampler, getSampler, setSampler);
%attribute(cc::RenderDrawInfo, cc::scene::Model*, model, getModel, setModel);
%attribute(cc::RenderDrawInfo, uint32_t, drawInfoType, getDrawInfoType, setDrawInfoType);
%attribute(cc::RenderDrawInfo, cc::Node*, subNode, getSubNode, setSubNode);
%attribute(cc::RenderDrawInfo, uint8_t, stride, getStride, setStride);

%attribute(cc::RenderEntity, cc::Node*, node, getNode, setNode);
%attribute(cc::RenderEntity, cc::Node*, renderTransform, getRenderTransform, setRenderTransform);
%attribute(cc::RenderEntity, uint32_t, staticDrawInfoSize, getStaticDrawInfoSize, setStaticDrawInfoSize);
%attribute(cc::RenderEntity, uint32_t, stencilStage, getStencilStage, setStencilStage);
%attribute(cc::UITransform, uint32_t, cameraPriority, getCameraPriority);
%attribute(cc::Sprite, cc::SpriteAtlas*, spriteAtlas, getAtlas, setAtlas);
%attribute(cc::Button, cc::Color, normalColor, getNormalColor, setNormalColor);
%attribute(cc::Button, cc::Color, hoverColor, getHoverColor, setHoverColor);
%attribute(cc::Button, cc::Color, pressedColor, getPressedColor, setPressedColor);
%attribute(cc::Button, cc::Color, disabledColor, getDisabledColor, setDisabledColor);

// ----- Import Section ------
// Brief: Import header files which are depended by 'Include Section'
// Note: 
//   %import "your_header_file.h" will not generate code for that header file
//
%import "base/Macros.h"
%import "base/RefCounted.h"
%import "base/TypeDef.h"
%import "base/Ptr.h"
%import "base/memory/Memory.h"
%import "base/RefCounted.h"

%import "core/event/Event.h"

%import "renderer/gfx-base/GFXObject.h"
%import "renderer/gfx-base/GFXDef-common.h"
%import "renderer/gfx-base/GFXInputAssembler.h"

%import "core/data/Object.h"
%import "core/assets/Asset.h"
%import "math/MathBase.h"
%import "math/Mat4.h"
%import "core/assets/Material.h"
%import "core/assets/TextureBase.h"
%import "core/scene-graph/Node.h"
%import "math/Geometry.h"

%import "2d/renderer/StencilManager.h"
%import "math/Color.h"

// ----- Include Section ------
// Brief: Include header files in which classes and methods will be bound
%include "2d/renderer/UIMeshBuffer.h"
%include "2d/renderer/RenderDrawInfo.h"
%include "2d/renderer/RenderEntity.h"
%include "2d/renderer/UIModelProxy.h"
%include "2d/renderer/Batcher2d.h"
// Read the native hierarchy, but expose only the existing shell entry points.
%ignore cc::Component::Kind;
%ignore cc::Component::Hook;
%ignore cc::Component::create;
%ignore cc::Component::getComponentId;
%ignore cc::Component::isManagedComponent;
%ignore cc::Component::isEnabledInHierarchy;
%ignore cc::Component::markScriptTimerTarget;
%ignore cc::Component::isScriptTimerTarget;
%ignore cc::Component::getTimerTargetKey;
%ignore cc::Component::getKind;
%ignore cc::Component::getLifecycleHooks;
%ignore cc::Component::getExecutionOrder;
%ignore cc::Component::destroy;
%ignore cc::Component::destroyImmediate;
%ignore cc::Component::onUITransformChanged;
%ignore cc::Component::onWorldTransformDirty;
%rename(_onPreDestroy) cc::Component::preDestroyBase;
%typemap(out) bool preDestroyBase {
    if (!$1) return false;
}
%include "core/component/Component.h"
%include "2d/framework/UIComponentType.h"
// Keep the JS callback alive exactly as long as the native mutation hook.
%typemap(in) const std::function<void(float, float)> & (std::function<void(float, float)> callback) {
    se::Value rooted = $input;
    if (rooted.isObject()) rooted.setObject(rooted.toObject(), true);
    ok &= sevalue_to_native(rooted, &callback, s.thisObject());
    SE_PRECONDITION2(ok, false, "Invalid size callback");
    $1 = &callback$argnum;
}
// The shell copies coordinates into the caller's Vec3, so return a value
// object instead of allocating a second native Vec3 with GC ownership.
%typemap(out) cc::Vec3 {
    se::HandleObject point(se::Object::createPlainObject());
    point->setProperty("x", se::Value($1.x));
    point->setProperty("y", se::Value($1.y));
    point->setProperty("z", se::Value($1.z));
    s.rval().setObject(point);
}
%typemap(out) cc::Rect getSelfBoundingBoxToWorld {
    se::HandleObject rect(se::Object::createPlainObject());
    rect->setProperty("x", se::Value($1.x));
    rect->setProperty("y", se::Value($1.y));
    rect->setProperty("width", se::Value($1.width));
    rect->setProperty("height", se::Value($1.height));
    s.rval().setObject(rect);
}
%ignore cc::UITransform::Change;
%ignore cc::UITransform::setChangeListener;
%ignore cc::UITransform::setNativeLayoutSignals;
%ignore cc::UITransform::SiblingOrderBridge;
%ignore cc::UITransform::SiblingOrderOwnership;
%ignore cc::UITransform::installSiblingOrder;
%ignore cc::UITransform::shutdownSiblingOrder;
%ignore cc::UITransform::queueSiblingOrder;
%ignore cc::UITransform::clearSiblingOrder;
%ignore cc::UITransform::applySiblingOrder;
%exception cc::UITransform::UITransform() {
    if (constructManagedComponent<cc::UITransform>(s)) return true;
    $action
}
%exception cc::UITransform::hitTest {
    auto *transform = SE_THIS_OBJECT<cc::UITransform>(s);
    const auto &args = s.args();
    if (!transform || args.empty() || !args[0].isObject()) return false;
    cc::Vec2 screen;
    se::Value value;
    uint32_t windowId = 0;
    if (!args[0].toObject()->getProperty("x", &value) || !sevalue_to_native(value, &screen.x, s.thisObject()) ||
        !args[0].toObject()->getProperty("y", &value) || !sevalue_to_native(value, &screen.y, s.thisObject()) ||
        (args.size() > 1 && !args[1].isUndefined() && !sevalue_to_native(args[1], &windowId, s.thisObject()))) return false;
    if (args.size() < 3 || !args[2].toBoolean()) {
        s.rval().setBoolean(transform->hitTestXY(screen.x, screen.y, windowId));
        return true;
    }
    const auto world = transform->getHitTestWorldPointXY(screen.x, screen.y, windowId);
    if (!std::isfinite(world.x) || !std::isfinite(world.y)) {
        s.rval().setBoolean(false);
        return true;
    }
    if (!args[2].isObject()) return false;
    auto *out = args[2].toObject();
    se::Value set;
    se::Value point;
    auto *position = ccnew cc::Vec2(world);
    if (!nativevalue_to_se(position, point, s.thisObject())) {
        delete position;
        return false;
    }
    point.toObject()->getPrivateObject()->tryAllowDestroyInGC();
    if (!out->getProperty("set", &set) || !set.isObject() || !set.toObject()->call({point}, out)) return false;
    s.rval().setBoolean(true);
    return true;
}
%extend cc::UITransform {
    bool hitTest(const se::Value &screenPoint, const se::Value &windowId = se::Value::Undefined, const se::Value &worldPoint = se::Value::Undefined);
}
%exception cc::UIOpacity::UIOpacity() {
    if (constructManagedComponent<cc::UIOpacity>(s)) return true;
    $action
}
%include "2d/framework/UITransform.h"
%clear cc::Rect getSelfBoundingBoxToWorld;
%clear cc::Vec3;
%clear const std::function<void(float, float)> &;
%include "2d/framework/UIOpacity.h"
// Registration and dirty slots are internal to native components.
namespace cc {
class UIRendererManager : public RefCounted {
public:
    void updateAllDirtyRenderers();
};
}
%extend cc::UIRendererManager {
    UIRendererManager() { return &cc::UIRendererManager::getInstance(); }
}
%exception cc::UIRenderer::UIRenderer() {
    if (constructManagedComponent<cc::UIRenderer>(s)) return true;
    $action
}
%include "2d/framework/UIRenderer.h"
%import "scene/Camera.h"
%import "core/assets/RenderTexture.h"
%ignore cc::Canvas::setViewBridge;
%ignore cc::CameraComponent::setEventListener;
%ignore cc::CameraComponent::Event;
%ignore cc::RenderRoot2D::RenderRoot2D(bool);
%ignore cc::RenderRoot2D::getLifecycleHooks;
%ignore cc::RenderRoot2D::getExecutionOrder;
%ignore cc::RenderRoot2D::invokeOnLoad;
%exception cc::RenderRoot2D::RenderRoot2D() {
    if (constructManagedComponent<cc::RenderRoot2D>(s)) return true;
    $action
}
%exception cc::CameraComponent::CameraComponent() {
    if (constructManagedComponent<cc::CameraComponent>(s)) return true;
    $action
}
%exception cc::Canvas::Canvas() {
    if (constructManagedComponent<cc::Canvas>(s)) return true;
    $action
}
%include "2d/framework/RenderRoot2D.h"
%include "2d/framework/CameraComponent.h"
%include "2d/framework/Canvas.h"
%ignore cc::Widget::AlignmentState;
%ignore cc::Widget::getAlignmentState;
%ignore cc::Widget::getLifecycleHooks;
%ignore cc::Widget::getExecutionOrder;
%ignore cc::Widget::onUITransformChanged;
%ignore cc::Widget::onDetach;
%exception cc::Widget::Widget() {
    if (constructManagedComponent<cc::Widget>(s)) return true;
    $action
}
%include "2d/framework/Widget.h"
%ignore cc::Button::ColorState;
%ignore cc::Button::getColorState;
%ignore cc::Button::State;
%ignore cc::Button::getNormalColor;
%ignore cc::Button::getHoverColor;
%ignore cc::Button::getPressedColor;
%ignore cc::Button::getDisabledColor;
%ignore cc::Button::setNormalColor;
%ignore cc::Button::setHoverColor;
%ignore cc::Button::setPressedColor;
%ignore cc::Button::setDisabledColor;
%ignore cc::Button::getTypeId;
%ignore cc::Button::getLifecycleHooks;
%ignore cc::Button::getExecutionOrder;
%ignore cc::Button::getState;
%ignore cc::Button::isTransitionFinished;
%ignore cc::Button::getClickHandlers;
%ignore cc::Button::onDetach;
%ignore cc::Toggle::getTypeId;
%ignore cc::Toggle::getContainer;
%ignore cc::Toggle::getCheckHandlers;
%ignore cc::Toggle::onDetach;
%ignore cc::ToggleContainer::getTypeId;
%ignore cc::ToggleContainer::getLifecycleHooks;
%ignore cc::ToggleContainer::getExecutionOrder;
%ignore cc::ToggleContainer::getCheckHandlers;
%ignore cc::ToggleContainer::ensureValidState;
%ignore cc::ToggleContainer::onDetach;
%exception cc::Button::Button() {
    if (constructManagedComponent<cc::Button>(s)) return true;
    $action
}
%exception cc::Toggle::Toggle() {
    if (constructManagedComponent<cc::Toggle>(s)) return true;
    $action
}
%exception cc::ToggleContainer::ToggleContainer() {
    if (constructManagedComponent<cc::ToggleContainer>(s)) return true;
    $action
}
%include "2d/framework/Button.h"
%include "2d/framework/Toggle.h"
%include "2d/framework/ToggleContainer.h"
%import "2d/assets/SpriteFrame.h"
%import "2d/assets/SpriteAtlas.h"
%import "2d/assets/Font.h"
%import "2d/assets/TTFFont.h"
%import "2d/assets/BitmapFont.h"
#ifdef CC_SWIG_COMPONENT_RUNTIME
%{
#include "bindings/manual/NativeSpriteConstructor.h"
%}
%exception cc::Sprite::_dispatchSpriteConstruction {
    const auto &args = s.args();
    return cc::bindings::dispatchSpriteConstruction(args[0], args[1], args[2], args[3], s.rval());
}
%extend cc::Sprite {
    static void _dispatchSpriteConstruction(const se::Value &handler, const se::Value &target, const se::Value &arguments, const se::Value &newTarget);
}
#endif
%include "2d/components/Sprite.h"
%exception cc::Label::Label() {
    if (constructManagedComponent<cc::Label>(s)) return true;
    $action
}
%include "2d/components/Label.h"
%exception cc::RichText::RichText() {
    if (constructManagedComponent<cc::RichText>(s)) return true;
    $action
}
%include "2d/components/RichText.h"
%exception cc::Graphics::Graphics() {
    if (constructManagedComponent<cc::Graphics>(s)) return true;
    $action
}
%include "2d/components/Graphics.h"
%exception cc::Mask::Mask() {
    if (constructManagedComponent<cc::Mask>(s)) return true;
    $action
}
%include "2d/components/Mask.h"
