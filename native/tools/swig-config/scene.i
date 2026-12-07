// Define module
// target_namespace means the name exported to JS, could be same as which in other modules
// scene at the last means the suffix of binding function name, different modules should use unique name
// Note: doesn't support number prefix
%module(target_namespace="jsb") scene
// Completion is a Native lifecycle result, not a change to the script API.
%typemap(out) bool frameMove {
    if (!$1) return false;
}
%typemap(out) bool tick {
    if (!$1) return false;
}

// Disable some swig warnings, find warning number reference here ( https://www.swig.org/Doc4.1/Warnings.html )
#pragma SWIG nowarn=503,302,401,317,402

// Insert code at the beginning of generated header file (.h)
%insert(header_file) %{
#pragma once
#include "bindings/jswrapper/SeApi.h"
#include "bindings/manual/jsb_conversions.h"
#include "bindings/auto/jsb_gi_auto.h"
#include "core/Root.h"
#include "core/Director.h"
#include "core/scene-graph/Node.h"
#include "core/scene-graph/Scene.h"
#include "core/scene-graph/SceneGlobals.h"
#include "scene/Light.h"
#include "scene/LODGroup.h"
#include "scene/Fog.h"
#include "scene/Shadow.h"
#include "scene/Skybox.h"
#include "scene/Skin.h"
#include "scene/PostSettings.h"
#include "scene/DirectionalLight.h"
#include "scene/SpotLight.h"
#include "scene/SphereLight.h"
#include "scene/PointLight.h"
#include "scene/RangedDirectionalLight.h"
#include "scene/Model.h"
#include "scene/SubModel.h"
#include "scene/Pass.h"
#include "scene/RenderScene.h"
#include "scene/DrawBatch2D.h"
#include "scene/RenderWindow.h"
#include "scene/Camera.h"
#include "scene/Define.h"
#include "scene/Ambient.h"
#include "renderer/core/PassInstance.h"
#include "renderer/core/MaterialInstance.h"
#include "3d/models/MorphModel.h"
#include "3d/models/SkinningModel.h"
#include "3d/models/BakedSkinningModel.h"
#include "renderer/core/ProgramLib.h"
#include "scene/Octree.h"
#include "scene/ReflectionProbe.h"
%}

// Insert code at the beginning of generated source file (.cpp)
%{
#include "bindings/auto/jsb_scene_auto.h"
#include "bindings/auto/jsb_gfx_auto.h"
#include "bindings/auto/jsb_pipeline_auto.h"
#include "bindings/auto/jsb_geometry_auto.h"
#include "bindings/auto/jsb_assets_auto.h"
#include "bindings/auto/jsb_render_auto.h"
#include "bindings/auto/jsb_cocos_auto.h"
#include "bindings/auto/jsb_2d_auto.h"

using namespace cc;
%}

#ifdef CC_SWIG_COMPONENT_RUNTIME
%{
#include "bindings/manual/jsb_scene_manual.h"
#include "bindings/manual/NativeComponentQuery.h"
#include "bindings/manual/NativeComponentFlags.h"
static bool cc_Node__unmountComponent(cc::Node *node, const se::Value &receiver) {
    return node->removeComponent(cc::bindings::boundComponent(receiver));
}
%}
#endif

#ifdef CC_SWIG_NATIVE_DIRECTOR
%{
#include "bindings/manual/NativeComponentMount.h"
%}
#endif

%typemap(out, func_only=1) cc::MaterialProperty %{
	ccstd::visit(
        [&](auto &param) {
            using ParamType = std::remove_reference_t<decltype(param)>;
            if constexpr (std::is_same_v<ParamType, int32_t> || std::is_same_v<ParamType, float>) {
                ok = nativevalue_to_se(param, s.rval());
            } else {
                auto *temp = ccnew ParamType(param);
                ok = nativevalue_to_se(temp, s.rval());
                if (ok) {
                    s.rval().toObject()->getPrivateObject()->tryAllowDestroyInGC();
                } else {
                    s.rval().setUndefined();
                    delete temp;
                }
            }
        },
        result);

    SE_PRECONDITION2(ok, false, "Error processing arguments");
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
%ignore cc::RefCounted;

%ignore cc::scene::Pass::getBlocks;
%ignore cc::scene::Pass::initPassFromTarget;

%ignore cc::Root::getEventProcessor;
%ignore cc::Node::getEventProcessor;

%ignore cc::scene::IMacroPatch::IMacroPatch(const std::pair<const std::string, cc::MacroValue>&);

%ignore cc::Node::setRTSInternal;
%ignore cc::Node::setRTS;
//FIXME: These methods binding code will generate SwigValueWrapper type which is not supported now.
%ignore cc::scene::SubModel::getInstancedAttributeBlock;
%ignore cc::scene::SubModel::getInstancedWorldMatrixIndex;
%ignore cc::scene::SubModel::setInstancedWorldMatrixIndex;
%ignore cc::scene::SubModel::getInstancedSHIndex;
%ignore cc::scene::SubModel::setInstancedSHIndex;
%ignore cc::scene::SubModel::getInstancedAttributeIndex;
%ignore cc::scene::SubModel::setInstancedAttributeIndex;
%ignore cc::scene::SubModel::updateInstancedAttributes;
%ignore cc::scene::SubModel::updateInstancedWorldMatrix;
%ignore cc::scene::SubModel::updateInstancedSH;

%ignore cc::scene::Model::getLocalData;
%ignore cc::scene::Model::getEventProcessor;
%ignore cc::scene::Model::getOctreeNode;
%ignore cc::scene::Model::setOctreeNode;
%ignore cc::scene::Model::updateOctree;

%ignore cc::scene::SkinningModel::uploadJointData;

%ignore cc::scene::RenderScene::updateBatches;
%ignore cc::scene::RenderScene::addBatch;
%ignore cc::scene::RenderScene::removeBatch;
%ignore cc::scene::RenderScene::removeBatches;
%ignore cc::scene::RenderScene::getBatches;
%ignore cc::scene::RenderScene::getLODGroups;
%ignore cc::scene::RenderScene::removeLODGroups;

%ignore cc::scene::BakedSkinningModel::updateInstancedJointTextureInfo;
%ignore cc::scene::BakedSkinningModel::updateModelBounds;

%ignore cc::Node::setLayerPtr;
%ignore cc::Node::setUIPropsTransformDirtyCallback;
%ignore cc::Node::rotate;
%ignore cc::Node::setUserData;
%ignore cc::Node::getUserData;
%ignore cc::Node::addUIComponent;
%ignore cc::Node::removeUIComponent;
%ignore cc::Node::getUIComponent;
%ignore cc::Node::setComponentUnmountedCallback;
%ignore cc::Node::attachComponent;
%ignore cc::Node::removeComponent;
%ignore cc::Node::addComponent;
%ignore cc::Node::getComponent;
%ignore cc::Node::getComponents;
%ignore cc::Node::getComponentVersion;
%ignore cc::Node::isSceneRoot;
%ignore cc::Node::addScriptComponent;
%ignore cc::Node::getScriptComponent;
%ignore cc::Node::getChildren;
%ignore cc::Node::sortChildren;
%ignore cc::Node::getRuntimeEventProcessor;
%ignore cc::Node::getScriptTransformState;
%ignore cc::Node::peekScriptTransformState;
%ignore cc::Node::ensureRuntimeTransformSignals;
%ignore cc::Node::ensureRuntimeParentSignals;
%ignore cc::Node::ensureRuntimeChildSignals;
%ignore cc::Node::ChildrenViewObserver;
%ignore cc::Node::setChildrenViewObserver;
%ignore cc::Node::notifyPostActivated;
%ignore cc::Node::retainNativeTransformEvents;
%ignore cc::Node::releaseNativeTransformEvents;
%ignore cc::Node::_runtimeEventProcessor;
%ignore cc::Node::rotateForJS;
%ignore cc::Node::setScale;
%ignore cc::Node::setRotation;
%ignore cc::Node::setRotationFromEuler;
%ignore cc::Node::setPosition;
%ignore cc::Node::isActiveInHierarchy;
%ignore cc::Node::setActiveInHierarchy;
%ignore cc::Node::setActiveInHierarchyPtr;
%ignore cc::Node::getUIProps;
%ignore cc::Node::getPosition;
%ignore cc::Node::getRotation;
%ignore cc::Node::getScale;
%ignore cc::Node::getEulerAngles;
%ignore cc::Node::getForward;
%ignore cc::Node::getUp;
%ignore cc::Node::getRight;
%ignore cc::Node::getWorldPosition;
%ignore cc::Node::getWorldRotation;
%ignore cc::Node::getWorldScale;
%ignore cc::Node::getWorldMatrix;
%ignore cc::Node::getWorldRS;
%ignore cc::Node::getWorldRT;
%ignore cc::Node::isTransformDirty;
%ignore cc::Node::_getSharedArrayBufferObject;

%ignore cc::scene::Camera::screenPointToRay;
%ignore cc::scene::Camera::screenToWorld;
%ignore cc::scene::Camera::worldToScreen;
%ignore cc::scene::Camera::worldMatrixToScreen;
%ignore cc::scene::Camera::getMatView;
%ignore cc::scene::Camera::getMatProj;
%ignore cc::scene::Camera::getMatProjInv;
%ignore cc::scene::Camera::getMatViewProj;
%ignore cc::scene::Camera::getMatViewProjInv;
%ignore cc::scene::Camera::hasScriptPipelineSettings;
%ignore cc::scene::Camera::setHasScriptPipelineSettings;

%ignore cc::scene::RenderWindow::onNativeWindowDestroy;
%ignore cc::scene::RenderWindow::onNativeWindowResume;

%ignore cc::JointTexturePool::getDefaultPoseTexture;
//
%ignore cc::Layers::addLayer;
%ignore cc::Layers::deleteLayer;
%ignore cc::Layers::nameToLayer;
%ignore cc::Layers::layerToName;

%ignore cc::JointInfo;
%ignore cc::BakedJointInfo;
%ignore cc::ITemplateInfo;

%ignore cc::Root::frameSync;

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

%rename(IInstancedAttributeBlock) cc::scene::InstancedAttributeBlock;

%rename(_initialize) cc::Root::initialize;
%rename(resetHasChangedFlags) cc::Node::resetChangedFlags;
%rename(_parentInternal) cc::Node::_parent;
%rename(_updateSiblingIndex) cc::Node::updateSiblingIndex;
%rename(_onPreDestroyBase) cc::Node::onPreDestroyBase;
%rename(_onPreDestroy) cc::Node::onPreDestroy;

%rename(_enabled) cc::scene::FogInfo::_isEnabled;
%rename(cpp_keyword_register) cc::ProgramLib::registerEffect;

%rename(_initLocalDescriptors) cc::scene::Model::initLocalDescriptors;
%rename(_updateLocalDescriptors) cc::scene::Model::updateLocalDescriptors;
%rename(_initLocalSHDescriptors) cc::scene::Model::initLocalSHDescriptors;
%rename(_updateLocalSHDescriptors) cc::scene::Model::updateLocalSHDescriptors;
%rename(_updateInstancedAttributes) cc::scene::Model::updateInstancedAttributes;
%rename(_updateWorldBoundDescriptors) cc::scene::Model::updateWorldBoundDescriptors;

%rename(_finishAssembly) cc::Scene::load;
%rename(_activate) cc::Scene::activate;

%rename(_updatePassHash) cc::scene::Pass::updatePassHash;
%rename(_getUniform) cc::scene::Pass::getUniform;

// ----- Module Macro Section ------
// Brief: Generated code should be wrapped inside a macro
// Usage:
//  1. Configure for class
//    %module_macro(CC_USE_GEOMETRY_RENDERER) cc::pipeline::GeometryRenderer;
//  2. Configure for member function or attribute
//    %module_macro(CC_USE_GEOMETRY_RENDERER) cc::pipeline::RenderPipeline::geometryRenderer;
// Note: Should be placed before 'Attribute Section'
%module_macro(CC_USE_GEOMETRY_RENDERER) cc::scene::Camera::geometryRenderer;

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
//TODO: %attribute code needs to be generated from ts file automatically.
%attribute(cc::Root, cc::gfx::Device*, device, getDevice, setDevice);
%attribute(cc::Root, cc::gfx::Device*, _device, getDevice, setDevice);
%attribute(cc::Root, cc::scene::RenderWindow*, mainWindow, getMainWindow);
%attribute(cc::Root, cc::scene::RenderWindow*, curWindow, getCurWindow, setCurWindow);
%attribute(cc::Root, cc::scene::RenderWindow*, tempWindow, getTempWindow, setTempWindow);
%attribute(cc::Root, %arg(ccstd::vector<IntrusivePtr<cc::scene::RenderWindow>> &), windows, getWindows);
%attribute(cc::Root, %arg(ccstd::vector<IntrusivePtr<cc::scene::RenderScene>> &), scenes, getScenes);
%attribute(cc::Root, float, cumulativeTime, getCumulativeTime);
%attribute(cc::Root, float, frameTime, getFrameTime);
%attribute(cc::Root, uint32_t, frameCount, getFrameCount);
%attribute(cc::Root, uint32_t, fps, getFps);
%attribute(cc::Root, uint32_t, fixedFPS, getFixedFPS, setFixedFPS);
%attribute(cc::Root, bool, useDeferredPipeline, isUsingDeferredPipeline);
%attribute(cc::Root, bool, usesCustomPipeline, usesCustomPipeline);
%attribute(cc::Root, cc::render::PipelineRuntime *, pipeline, getPipeline);
%attribute(cc::Root, cc::render::Pipeline*, customPipeline, getCustomPipeline);
%attribute(cc::Root, %arg(ccstd::vector<cc::scene::Camera*> &), cameraList, getCameraList);
%attribute(cc::Root, cc::pipeline::DebugView*, debugView, getDebugView);

%attribute(cc::scene::RenderWindow, uint32_t, width, getWidth);
%attribute(cc::scene::RenderWindow, uint32_t, height, getHeight);
%attribute(cc::scene::RenderWindow, cc::gfx::Framebuffer*, framebuffer, getFramebuffer);
%attribute(cc::scene::RenderWindow, %arg(ccstd::vector<IntrusivePtr<Camera>> &), cameras, getCameras);
%attribute(cc::scene::RenderWindow, cc::gfx::Swapchain*, swapchain, getSwapchain);
%attribute(cc::scene::RenderWindow, uint32_t, renderWindowId, getRenderWindowId);
%attribute(cc::scene::RenderWindow, ccstd::string &, colorName, getColorName);
%attribute(cc::scene::RenderWindow, ccstd::string &, depthStencilName, getDepthStencilName);

%attribute(cc::scene::Pass, cc::Root*, root, getRoot);
%attribute(cc::scene::Pass, cc::gfx::Device*, device, getDevice);
%attribute(cc::scene::Pass, cc::IProgramInfo*, shaderInfo, getShaderInfo);
%attribute(cc::scene::Pass, cc::gfx::DescriptorSetLayout*, localSetLayout, getLocalSetLayout);
%attribute(cc::scene::Pass, ccstd::string&, program, getProgram);
%attribute(cc::scene::Pass, cc::PassPropertyInfoMap& , properties, getProperties);
%attribute(cc::scene::Pass, cc::MacroRecord&, defines, getDefines);
%attribute(cc::scene::Pass, index_t, passIndex, getPassIndex);
%attribute(cc::scene::Pass, index_t, propertyIndex, getPropertyIndex);
%attribute(cc::scene::Pass, cc::scene::IPassDynamics &, dynamics, getDynamics);
%attribute(cc::scene::Pass, bool, rootBufferDirty, isRootBufferDirty);
%attribute(cc::scene::Pass, cc::pipeline::RenderPriority, priority, getPriority);
%attribute(cc::scene::Pass, cc::gfx::PrimitiveMode, primitive, getPrimitive);
%attribute(cc::scene::Pass, cc::pipeline::RenderPassStage, stage, getStage);
%attribute(cc::scene::Pass, uint32_t, phase, getPhase);
%attribute(cc::scene::Pass, uint32_t, phaseID, getPhaseID);
%attribute(cc::scene::Pass, cc::gfx::RasterizerState *, rasterizerState, getRasterizerState);
%attribute(cc::scene::Pass, cc::gfx::DepthStencilState *, depthStencilState, getDepthStencilState);
%attribute(cc::scene::Pass, cc::gfx::BlendState *, blendState, getBlendState);
%attribute(cc::scene::Pass, cc::gfx::DynamicStateFlagBit, dynamicStates, getDynamicStates);
%attribute(cc::scene::Pass, cc::scene::BatchingSchemes, batchingScheme, getBatchingScheme);
%attribute(cc::scene::Pass, cc::gfx::DescriptorSet *, descriptorSet, getDescriptorSet);
%attribute(cc::scene::Pass, ccstd::hash_t, hash, getHash);
%attribute(cc::scene::Pass, cc::gfx::PipelineLayout*, pipelineLayout, getPipelineLayout);

%attribute(cc::PassInstance, cc::scene::Pass*, parent, getParent);

%attribute(cc::Node, ccstd::string &, uuid, getUuid);
%attribute(cc::Node, bool, activeInHierarchy, isActiveInHierarchy, setActiveInHierarchy);
%attribute(cc::Node, float, angle, getAngle, setAngle);
%attribute_writeonly(cc::Node, Mat4&, matrix, setMatrix);
%attribute(cc::Node, uint32_t, hasChangedFlags, getChangedFlags, setChangedFlags);
%attribute(cc::Node, uint32_t, flagChangedVersion, getFlagChangedVersion);
%attribute(cc::Node, bool, _persistNode, isPersistNode, setPersistNode);
%attribute(cc::Node, cc::MobilityMode, mobility, getMobility, setMobility);
%attribute(cc::Node, bool, isSkipTransformUpdate, getIsSkipTransformUpdate, setIsSkipTransformUpdate);

%attribute(cc::scene::Ambient, cc::Vec4&, skyColor, getSkyColor, setSkyColor);
%attribute(cc::scene::Ambient, float, skyIllum, getSkyIllum, setSkyIllum);
%attribute(cc::scene::Ambient, Vec4&, groundAlbedo, getGroundAlbedo, setGroundAlbedo);
%attribute(cc::scene::Ambient, bool, enabled, isEnabled, setEnabled);
%attribute(cc::scene::Ambient, uint8_t, mipmapCount, getMipmapCount, setMipmapCount);

%attribute(cc::scene::Light, bool, baked, isBaked, setBaked);
%attribute(cc::scene::Light, cc::Vec3&, color, getColor, setColor);
%attribute(cc::scene::Light, bool, useColorTemperature, isUseColorTemperature, setUseColorTemperature);
%attribute(cc::scene::Light, float, colorTemperature, getColorTemperature, setColorTemperature);
%attribute(cc::scene::Light, cc::Node*, node, getNode, setNode);
%attribute(cc::scene::Light, cc::scene::LightType, type, getType, setType);
%attribute(cc::scene::Light, ccstd::string&, name, getName, setName);
%attribute(cc::scene::Light, cc::scene::RenderScene*, scene, getScene);
%attribute(cc::scene::Light, uint32_t, visibility, getVisibility, setVisibility);
%attribute(cc::scene::Light, cc::Vec3&, colorTemperatureRGB, getColorTemperatureRGB, setColorTemperatureRGB);

%attribute(cc::scene::LODData, float, screenUsagePercentage, getScreenUsagePercentage, setScreenUsagePercentage);
%attribute(cc::scene::LODData, ccstd::vector<cc::IntrusivePtr<cc::scene::Model>>&, models, getModels);
%attribute(cc::scene::LODGroup, uint8_t, lodCount, getLodCount);
%attribute(cc::scene::LODGroup, bool, enabled, isEnabled, setEnabled);
%attribute(cc::scene::LODGroup, cc::Vec3&, localBoundaryCenter, getLocalBoundaryCenter, setLocalBoundaryCenter);
%attribute(cc::scene::LODGroup, float, objectSize, getObjectSize, setObjectSize);
%attribute(cc::scene::LODGroup, cc::Node*, node, getNode, setNode);
%attribute(cc::scene::LODGroup, ccstd::vector<cc::IntrusivePtr<cc::scene::LODData>>&, lodDataArray, getLodDataArray);
%attribute(cc::scene::LODGroup, cc::scene::RenderScene*, scene, getScene);


%attribute(cc::scene::DirectionalLight, cc::Vec3&, direction, getDirection, setDirection);
%attribute(cc::scene::DirectionalLight, float, illuminance, getIlluminance, setIlluminance);
%attribute(cc::scene::DirectionalLight, float, illuminanceHDR, getIlluminanceHDR, setIlluminanceHDR);
%attribute(cc::scene::DirectionalLight, float, illuminanceLDR, getIlluminanceLDR, setIlluminanceLDR);
%attribute(cc::scene::DirectionalLight, bool, shadowEnabled, isShadowEnabled, setShadowEnabled);
%attribute(cc::scene::DirectionalLight, cc::scene::PCFType, shadowPcf, getShadowPcf, setShadowPcf);
%attribute(cc::scene::DirectionalLight, float, shadowBias, getShadowBias, setShadowBias);
%attribute(cc::scene::DirectionalLight, float, shadowNormalBias, getShadowNormalBias, setShadowNormalBias);
%attribute(cc::scene::DirectionalLight, float, shadowSaturation, getShadowSaturation, setShadowSaturation);
%attribute(cc::scene::DirectionalLight, float, shadowDistance, getShadowDistance, setShadowDistance);
%attribute(cc::scene::DirectionalLight, float, shadowInvisibleOcclusionRange, getShadowInvisibleOcclusionRange, setShadowInvisibleOcclusionRange);
%attribute(cc::scene::DirectionalLight, bool, shadowFixedArea, isShadowFixedArea, setShadowFixedArea);
%attribute(cc::scene::DirectionalLight, float, shadowNear, getShadowNear, setShadowNear);
%attribute(cc::scene::DirectionalLight, float, shadowFar, getShadowFar, setShadowFar);
%attribute(cc::scene::DirectionalLight, float, shadowOrthoSize, getShadowOrthoSize, setShadowOrthoSize);
%attribute(cc::scene::DirectionalLight, cc::scene::CSMLevel, csmLevel, getCSMLevel, setCSMLevel);
%attribute(cc::scene::DirectionalLight, bool, csmNeedUpdate, isCSMNeedUpdate, setCSMNeedUpdate);
%attribute(cc::scene::DirectionalLight, float, csmLayerLambda, getCSMLayerLambda, setCSMLayerLambda);
%attribute(cc::scene::DirectionalLight, cc::scene::CSMOptimizationMode, csmOptimizationMode, getCSMOptimizationMode, setCSMOptimizationMode);
%attribute(cc::scene::DirectionalLight, bool, csmLayersTransition, getCSMLayersTransition, setCSMLayersTransition);
%attribute(cc::scene::DirectionalLight, float, csmTransitionRange, getCSMTransitionRange, setCSMTransitionRange);

%attribute(cc::scene::SpotLight, cc::Vec3&, position, getPosition);
%attribute(cc::scene::SpotLight, float, range, getRange, setRange);
%attribute(cc::scene::SpotLight, float, luminance, getLuminance, setLuminance);
%attribute(cc::scene::SpotLight, float, luminanceHDR, getLuminanceHDR, setLuminanceHDR);
%attribute(cc::scene::SpotLight, float, luminanceLDR, getLuminanceLDR, setLuminanceLDR);
%attribute(cc::scene::SpotLight, cc::Vec3&, direction, getDirection);
%attribute(cc::scene::SpotLight, float, spotAngle, getSpotAngle, setSpotAngle);
%attribute(cc::scene::SpotLight, float, angle, getAngle);
%attribute(cc::scene::SpotLight, cc::geometry::AABB&, aabb, getAABB);
%attribute(cc::scene::SpotLight, cc::geometry::Frustum &, frustum, getFrustum, setFrustum);
%attribute(cc::scene::SpotLight, bool, shadowEnabled, isShadowEnabled, setShadowEnabled);
%attribute(cc::scene::SpotLight, float, shadowPcf, getShadowPcf, setShadowPcf);
%attribute(cc::scene::SpotLight, float, shadowBias, getShadowBias, setShadowBias);
%attribute(cc::scene::SpotLight, float, shadowNormalBias, getShadowNormalBias, setShadowNormalBias);
%attribute(cc::scene::SpotLight, float, size, getSize, setSize);
%attribute(cc::scene::SpotLight, float, angleAttenuationStrength, getAngleAttenuationStrength, setAngleAttenuationStrength);

%attribute(cc::scene::SphereLight, cc::Vec3&, position, getPosition, setPosition);
%attribute(cc::scene::SphereLight, float, size, getSize, setSize);
%attribute(cc::scene::SphereLight, float, range, getRange, setRange);
%attribute(cc::scene::SphereLight, float, luminance, getLuminance, setLuminance);
%attribute(cc::scene::SphereLight, float, luminanceHDR, getLuminanceHDR, setLuminanceHDR);
%attribute(cc::scene::SphereLight, float, luminanceLDR, getLuminanceLDR, setLuminanceLDR);
%attribute(cc::scene::SphereLight, cc::geometry::AABB&, aabb, getAABB);

%attribute(cc::scene::PointLight, cc::Vec3&, position, getPosition, setPosition);
%attribute(cc::scene::PointLight, float, range, getRange, setRange);
%attribute(cc::scene::PointLight, float, luminance, getLuminance, setLuminance);
%attribute(cc::scene::PointLight, float, luminanceHDR, getLuminanceHDR, setLuminanceHDR);
%attribute(cc::scene::PointLight, float, luminanceLDR, getLuminanceLDR, setLuminanceLDR);
%attribute(cc::scene::PointLight, cc::geometry::AABB&, aabb, getAABB);

%attribute(cc::scene::RangedDirectionalLight, float, illuminance, getIlluminance, setIlluminance);
%attribute(cc::scene::RangedDirectionalLight, float, illuminanceHDR, getIlluminanceHDR, setIlluminanceHDR);
%attribute(cc::scene::RangedDirectionalLight, float, illuminanceLDR, getIlluminanceLDR, setIlluminanceLDR);

%attribute(cc::scene::Camera, cc::scene::CameraISO, iso, getIso, setIso);
%attribute(cc::scene::Camera, float, isoValue, getIsoValue);
%attribute(cc::scene::Camera, float, ec, getEc, setEc);
%attribute(cc::scene::Camera, float, exposure, getExposure);
%attribute(cc::scene::Camera, cc::scene::CameraShutter, shutter, getShutter, setShutter);
%attribute(cc::scene::Camera, float, shutterValue, getShutterValue);
%attribute(cc::scene::Camera, float, apertureValue, getApertureValue);
%attribute(cc::scene::Camera, uint32_t, width, getWidth);
%attribute(cc::scene::Camera, uint32_t, height, getHeight);
%attribute(cc::scene::Camera, float, aspect, getAspect);
%attribute(cc::scene::Camera, cc::scene::RenderScene*, scene, getScene);
%attribute(cc::scene::Camera, ccstd::string&, name, getName);
%attribute(cc::scene::Camera, cc::scene::RenderWindow*, window, getWindow, setWindow);
%attribute(cc::scene::Camera, cc::Vec3&, forward, getForward, setForward);
%attribute(cc::scene::Camera, cc::scene::CameraAperture, aperture, getAperture, setAperture);
%attribute(cc::scene::Camera, cc::Vec3&, position, getPosition, setPosition);
%attribute(cc::scene::Camera, cc::scene::CameraProjection, projectionType, getProjectionType, setProjectionType);
%attribute(cc::scene::Camera, cc::scene::CameraFOVAxis, fovAxis, getFovAxis, setFovAxis);
%attribute(cc::scene::Camera, float, fov, getFov, setFov);
%attribute(cc::scene::Camera, float, nearClip, getNearClip, setNearClip);
%attribute(cc::scene::Camera, float, farClip, getFarClip, setFarClip);
%attribute(cc::scene::Camera, cc::Rect&, viewport, getViewport, setViewport);
%attribute(cc::scene::Camera, float, orthoHeight, getOrthoHeight, setOrthoHeight);
%attribute(cc::scene::Camera, cc::gfx::Color&, clearColor, getClearColor, setClearColor);
%attribute(cc::scene::Camera, float, clearDepth, getClearDepth, setClearDepth);
%attribute(cc::scene::Camera, cc::gfx::ClearFlagBit, clearFlag, getClearFlag, setClearFlag);
%attribute(cc::scene::Camera, float, clearStencil, getClearStencil, setClearStencil);
%attribute(cc::scene::Camera, bool, enabled, isEnabled, setEnabled);
%attribute(cc::scene::Camera, float, exposure, getExposure);
%attribute(cc::scene::Camera, cc::geometry::Frustum&, frustum, getFrustum, setFrustum);
%attribute(cc::scene::Camera, bool, isWindowSize, isWindowSize, setWindowSize);
%attribute(cc::scene::Camera, uint32_t, priority, getPriority, setPriority);
%attribute(cc::scene::Camera, float, screenScale, getScreenScale, setScreenScale);
%attribute(cc::scene::Camera, uint32_t, visibility, getVisibility, setVisibility);
%attribute(cc::scene::Camera, cc::Node*, node, getNode, setNode);
%attribute(cc::scene::Camera, cc::gfx::SurfaceTransform, surfaceTransform, getSurfaceTransform);
%attribute(cc::scene::Camera, cc::pipeline::GeometryRenderer *, geometryRenderer, getGeometryRenderer);
%attribute(cc::scene::Camera, uint32_t, systemWindowId, getSystemWindowId);
%attribute(cc::scene::Camera, cc::scene::CameraUsage, cameraUsage, getCameraUsage, setCameraUsage);
%attribute(cc::scene::Camera, cc::scene::TrackingType, trackingType, getTrackingType, setTrackingType);
%attribute(cc::scene::Camera, cc::scene::CameraType, cameraType, getCameraType, setCameraType);
%attribute(cc::scene::Camera, uint32_t, cameraId, getCameraId);
#ifdef CC_SWIG_NATIVE_DIRECTOR
%exception cc::scene::Camera::pipelineSettings {
    return cc::bindings::scriptCameraPipelineSettings(s);
}
%extend cc::scene::Camera {
    se::Value pipelineSettings;
}
#endif

%attribute(cc::scene::RenderScene, ccstd::string&, name, getName);
%attribute(cc::scene::RenderScene, ccstd::vector<cc::IntrusivePtr<cc::scene::Camera>>&, cameras, getCameras);
%attribute(cc::scene::RenderScene, ccstd::vector<cc::IntrusivePtr<cc::scene::SphereLight>>&, sphereLights, getSphereLights);
%attribute(cc::scene::RenderScene, ccstd::vector<cc::IntrusivePtr<cc::scene::SpotLight>>&, spotLights, getSpotLights);
%attribute(cc::scene::RenderScene, ccstd::vector<cc::IntrusivePtr<cc::scene::PointLight>>&, pointLights, getPointLights);
%attribute(cc::scene::RenderScene, ccstd::vector<cc::IntrusivePtr<cc::scene::RangedDirectionalLight>>&, rangedDirLights, getRangedDirLights);
%attribute(cc::scene::RenderScene, ccstd::vector<cc::IntrusivePtr<cc::scene::Model>>&, models, getModels);
%attribute(cc::scene::RenderScene, ccstd::vector<cc::IntrusivePtr<cc::scene::LODGroup>>&, lodGroups, getLODGroups);


%attribute(cc::scene::Skybox, cc::scene::Model*, model, getModel);
%attribute(cc::scene::Skybox, bool, enabled, isEnabled, setEnabled);
%attribute(cc::scene::Skybox, bool, useHDR, isUseHDR, setUseHDR);
%attribute(cc::scene::Skybox, bool, useIBL, isUseIBL, setUseIBL);
%attribute(cc::scene::Skybox, bool, useDiffuseMap, isUseDiffuseMap, setUseDiffuseMap);
%attribute(cc::scene::Skybox, bool, isRGBE, isRGBE);
%attribute(cc::scene::Skybox, cc::TextureCube*, envmap, getEnvmap, setEnvmap);
%attribute(cc::scene::Skybox, cc::TextureCube*, diffuseMap, getDiffuseMap, setDiffuseMap);

%attribute(cc::scene::Fog, bool, enabled, isEnabled, setEnabled);
%attribute(cc::scene::Fog, bool, accurate, isAccurate, setAccurate);
%attribute(cc::scene::Fog, cc::Color&, fogColor, getFogColor, setFogColor);
%attribute(cc::scene::Fog, cc::scene::FogType, type, getType, setType);
%attribute(cc::scene::Fog, float, fogDensity, getFogDensity, setFogDensity);
%attribute(cc::scene::Fog, float, fogStart, getFogStart, setFogStart);
%attribute(cc::scene::Fog, float, fogEnd, getFogEnd, setFogEnd);
%attribute(cc::scene::Fog, float, fogAtten, getFogAtten, setFogAtten);
%attribute(cc::scene::Fog, float, fogTop, getFogTop, setFogTop);
%attribute(cc::scene::Fog, float, fogRange, getFogRange, setFogRange);
%attribute(cc::scene::Fog, cc::Vec4&, colorArray, getColorArray);

%attribute(cc::scene::Skin, bool, enabled, isEnabled, setEnabled);
%attribute(cc::scene::Skin, float, blurRadius, getBlurRadius, setBlurRadius);
%attribute(cc::scene::Skin, float, sssIntensity, getSSSIntensity, setSSSIntensity);

%attribute(cc::scene::PostSettings, cc::scene::ToneMappingType, toneMappingType, getToneMappingType, setToneMappingType);

%attribute(cc::scene::Model, cc::scene::RenderScene*, scene, getScene, setScene);
%attribute(cc::scene::Model, ccstd::vector<cc::IntrusivePtr<cc::scene::SubModel>> &, _subModels, getSubModels);
%attribute(cc::scene::Model, ccstd::vector<cc::IntrusivePtr<cc::scene::SubModel>> &, subModels, getSubModels);
%attribute(cc::scene::Model, bool, inited, isInited);
%attribute(cc::scene::Model, bool, _localDataUpdated, isLocalDataUpdated, setLocalDataUpdated);
%attribute(cc::scene::Model, cc::geometry::AABB *, _worldBounds, getWorldBounds, setWorldBounds);
%attribute(cc::scene::Model, cc::geometry::AABB *, worldBounds, getWorldBounds, setWorldBounds);
%attribute(cc::scene::Model, cc::geometry::AABB *, _modelBounds, getModelBounds, setModelBounds);
%attribute(cc::scene::Model, cc::geometry::AABB *, modelBounds, getModelBounds, setModelBounds);
%attribute(cc::scene::Model, cc::gfx::Buffer *, worldBoundBuffer, getWorldBoundBuffer, setWorldBoundBuffer);
%attribute(cc::scene::Model, cc::gfx::Buffer *, localBuffer, getLocalBuffer, setLocalBuffer);
%attribute(cc::scene::Model, uint32_t, updateStamp, getUpdateStamp);
%attribute(cc::scene::Model, bool, receiveShadow, isReceiveShadow, setReceiveShadow);
%attribute(cc::scene::Model, bool, castShadow, isCastShadow, setCastShadow);
%attribute(cc::scene::Model, float, shadowBias, getShadowBias, setShadowBias);
%attribute(cc::scene::Model, float, shadowNormalBias, getShadowNormalBias, setShadowNormalBias);
%attribute(cc::scene::Model, cc::Node*, node, getNode, setNode);
%attribute(cc::scene::Model, cc::Node*, transform, getTransform, setTransform);
%attribute(cc::scene::Model, cc::Layers::Enum, visFlags, getVisFlags, setVisFlags);
%attribute(cc::scene::Model, bool, enabled, isEnabled, setEnabled);
%attribute(cc::scene::Model, cc::scene::Model::Type, type, getType, setType);
%attribute(cc::scene::Model, bool, isDynamicBatching, isDynamicBatching, setDynamicBatching);
%attribute(cc::scene::Model, uint32_t, priority, getPriority, setPriority);
%attribute(cc::scene::Model, int32_t, tetrahedronIndex, getTetrahedronIndex, setTetrahedronIndex);
%attribute(cc::scene::Model, bool, useLightProbe, getUseLightProbe, setUseLightProbe);
%attribute(cc::scene::Model, bool, bakeToReflectionProbe, getBakeToReflectionProbe, setBakeToReflectionProbe);
%attribute(cc::scene::Model, cc::scene::UseReflectionProbeType, reflectionProbeType, getReflectionProbeType, setReflectionProbeType);
%attribute(cc::scene::Model, bool, receiveDirLight, isReceiveDirLight, setReceiveDirLight);
%attribute(cc::scene::Model, int32_t, reflectionProbeId, getReflectionProbeId, setReflectionProbeId);
%attribute(cc::scene::Model, int32_t, reflectionProbeBlendId, getReflectionProbeBlendId, setReflectionProbeBlendId);
%attribute(cc::scene::Model, float, reflectionProbeBlendWeight, getReflectionProbeBlendWeight, setReflectionProbeBlendWeight);

%attribute(cc::scene::SubModel, cc::scene::SharedPassArray &, passes, getPasses, setPasses);
%attribute(cc::scene::SubModel, ccstd::vector<cc::IntrusivePtr<cc::gfx::Shader>> &, shaders, getShaders, setShaders);
%attribute(cc::scene::SubModel, cc::RenderingSubMesh*, subMesh, getSubMesh, setSubMesh);
%attribute(cc::scene::SubModel, cc::pipeline::RenderPriority, priority, getPriority, setPriority);
%attribute(cc::scene::SubModel, cc::gfx::InputAssembler *, inputAssembler, getInputAssembler, setInputAssembler);
%attribute(cc::scene::SubModel, cc::gfx::DescriptorSet *, descriptorSet, getDescriptorSet, setDescriptorSet);
%attribute(cc::scene::SubModel, ccstd::vector<cc::scene::IMacroPatch> &, patches, getPatches);

%attribute(cc::scene::ShadowsInfo, bool, enabled, isEnabled, setEnabled);
%attribute(cc::scene::ShadowsInfo, cc::scene::ShadowType, type, getType, setType);
%attribute(cc::scene::ShadowsInfo, cc::Color&, shadowColor, getShadowColor, setShadowColor);
%attribute(cc::scene::ShadowsInfo, cc::Vec3&, planeDirection, getPlaneDirection, setPlaneDirection);
%attribute(cc::scene::ShadowsInfo, float, planeHeight, getPlaneHeight, setPlaneHeight);
%attribute(cc::scene::ShadowsInfo, float, planeBias, getPlaneBias, setPlaneBias);
%attribute(cc::scene::ShadowsInfo, uint32_t, maxReceived, getMaxReceived, setMaxReceived);
%attribute(cc::scene::ShadowsInfo, float, shadowMapSize, getShadowMapSize, setShadowMapSize);

%attribute(cc::scene::Shadows, bool, enabled, isEnabled, setEnabled);
%attribute(cc::scene::Shadows, cc::scene::ShadowType, type, getType, setType);
%attribute(cc::scene::Shadows, cc::Vec3&, normal, getNormal, setNormal);
%attribute(cc::scene::Shadows, float, distance, getDistance, setDistance);
%attribute(cc::scene::Shadows, float, planeBias, getPlaneBias, setPlaneBias);
%attribute(cc::scene::Shadows, cc::Color&, shadowColor, getShadowColor, setShadowColor);
%attribute(cc::scene::Shadows, uint32_t, maxReceived, getMaxReceived, setMaxReceived);
%attribute(cc::scene::Shadows, cc::Vec2&, size, getSize, setSize);
%attribute(cc::scene::Shadows, bool, shadowMapDirty, isShadowMapDirty, setShadowMapDirty);
%attribute(cc::scene::Shadows, cc::Mat4&, matLight, getMatLight);
%attribute(cc::scene::Shadows, cc::Material*, material, getMaterial);
%attribute(cc::scene::Shadows, cc::Material*, instancingMaterial, getInstancingMaterial);

%attribute_writeonly(cc::scene::AmbientInfo, cc::Vec4&, skyColor, setSkyColor);
%attribute(cc::scene::AmbientInfo, float, skyIllum, getSkyIllum, setSkyIllum);
%attribute_writeonly(cc::scene::AmbientInfo, cc::Vec4&, groundAlbedo, setGroundAlbedo);
%attribute(cc::scene::AmbientInfo, cc::Vec4&, _skyColor, getSkyColorHDR, setSkyColorHDR);
%attribute(cc::scene::AmbientInfo, float, _skyIllum, getSkyIllumHDR, setSkyIllumHDR);
%attribute(cc::scene::AmbientInfo, cc::Vec4&, _groundAlbedo, getGroundAlbedoHDR, setGroundAlbedoHDR);
%attribute(cc::scene::AmbientInfo, cc::Vec4&, skyColorLDR, getSkyColorLDR);
%attribute(cc::scene::AmbientInfo, cc::Vec4&, groundAlbedoLDR, getGroundAlbedoLDR);
%attribute(cc::scene::AmbientInfo, float, skyIllumLDR, getSkyIllumLDR);
%attribute(cc::scene::AmbientInfo, cc::Color&, skyLightingColor, getSkyLightingColor, setSkyLightingColor);
%attribute(cc::scene::AmbientInfo, cc::Color&, groundLightingColor, getGroundLightingColor, setGroundLightingColor);

%attribute(cc::scene::FogInfo, cc::scene::FogType, type, getType, setType);
%attribute(cc::scene::FogInfo, cc::Color&, fogColor, getFogColor, setFogColor);
%attribute(cc::scene::FogInfo, bool, enabled, isEnabled, setEnabled);
%attribute(cc::scene::FogInfo, bool, accurate, isAccurate, setAccurate);
%attribute(cc::scene::FogInfo, float, fogDensity, getFogDensity, setFogDensity);
%attribute(cc::scene::FogInfo, float, fogStart, getFogStart, setFogStart);
%attribute(cc::scene::FogInfo, float, fogEnd, getFogEnd, setFogEnd);
%attribute(cc::scene::FogInfo, float, fogAtten, getFogAtten, setFogAtten);
%attribute(cc::scene::FogInfo, float, fogTop, getFogTop, setFogTop);
%attribute(cc::scene::FogInfo, float, fogRange, getFogRange, setFogRange);

%attribute(cc::scene::SkyboxInfo, cc::TextureCube*, _envmap, getEnvmapForJS, setEnvmapForJS);
%attribute(cc::scene::SkyboxInfo, bool, applyDiffuseMap, isApplyDiffuseMap, setApplyDiffuseMap);
%attribute(cc::scene::SkyboxInfo, bool, enabled, isEnabled, setEnabled);
%attribute(cc::scene::SkyboxInfo, bool, useIBL, isUseIBL, setUseIBL);
%attribute(cc::scene::SkyboxInfo, bool, useHDR, isUseHDR, setUseHDR);
%attribute(cc::scene::SkyboxInfo, cc::TextureCube*, envmap, getEnvmap, setEnvmap);
%attribute(cc::scene::SkyboxInfo, cc::TextureCube*, diffuseMap, getDiffuseMap, setDiffuseMap);
%attribute(cc::scene::SkyboxInfo, cc::TextureCube*, reflectionMap, getReflectionMap, setReflectionMap);
%attribute(cc::scene::SkyboxInfo, cc::Material*, skyboxMaterial, getSkyboxMaterial, setSkyboxMaterial);
%attribute(cc::scene::SkyboxInfo, float, rotationAngle, getRotationAngle, setRotationAngle);
%attribute(cc::scene::SkyboxInfo, cc::scene::EnvironmentLightingType, envLightingType, getEnvLightingType, setEnvLightingType);

%attribute(cc::scene::OctreeInfo, bool, enabled, isEnabled, setEnabled);
%attribute(cc::scene::OctreeInfo, cc::Vec3&, minPos, getMinPos, setMinPos);
%attribute(cc::scene::OctreeInfo, cc::Vec3&, maxPos, getMaxPos, setMaxPos);
%attribute(cc::scene::OctreeInfo, uint32_t, depth, getDepth, setDepth);

%attribute(cc::scene::PostSettingsInfo, cc::scene::ToneMappingType, toneMappingType, getToneMappingType, setToneMappingType);

%attribute(cc::Scene, bool, autoReleaseAssets, isAutoReleaseAssets, setAutoReleaseAssets);

%attribute(cc::scene::ReflectionProbe, cc::scene::ReflectionProbe::ProbeType, probeType, getProbeType, setProbeType);
%attribute(cc::scene::ReflectionProbe, uint32_t, resolution, getResolution, setResolution);
%attribute(cc::scene::ReflectionProbe, cc::gfx::ClearFlagBit, clearFlag, getClearFlag, setClearFlag);
%attribute(cc::scene::ReflectionProbe, cc::gfx::Color&, backgroundColor, getBackgroundColor, setBackgroundColor);
%attribute(cc::scene::ReflectionProbe, uint32_t, visibility, getVisibility, setVisibility);
%attribute(cc::scene::ReflectionProbe, cc::Vec3&, size, getBoudingSize, setBoudingSize);
%attribute(cc::scene::ReflectionProbe, cc::geometry::AABB *, boundingBox, getBoundingBox);
%attribute(cc::scene::ReflectionProbe, cc::Node*, previewSphere, getPreviewSphere, setPreviewSphere);
%attribute(cc::scene::ReflectionProbe, cc::Node*, previewPlane, getPreviewPlane, setPreviewPlane);
%attribute(cc::scene::ReflectionProbe, ccstd::vector<cc::IntrusivePtr<cc::RenderTexture>> &, bakedCubeTextures, getBakedCubeTextures);
%attribute(cc::scene::ReflectionProbe, cc::TextureCube*, cubemap, getCubeMap, setCubeMap);
%attribute(cc::scene::ReflectionProbe, cc::Node*, node, getNode);
%attribute(cc::scene::ReflectionProbe, cc::RenderTexture*, realtimePlanarTexture, getRealtimePlanarTexture);
%attribute(cc::scene::ReflectionProbe, cc::scene::Camera*, camera, getCamera);

%attribute(cc::SceneGlobals, bool, bakedWithStationaryMainLight, getBakedWithStationaryMainLight, setBakedWithStationaryMainLight);
%attribute(cc::SceneGlobals, bool, bakedWithHighpLightmap, getBakedWithHighpLightmap, setBakedWithHighpLightmap);
%attribute(cc::SceneGlobals, cc::scene::AmbientInfo*, ambient, getAmbientInfo, setAmbientInfo);
%attribute(cc::SceneGlobals, cc::scene::ShadowsInfo*, shadows, getShadowsInfo, setShadowsInfo);
%attribute(cc::SceneGlobals, cc::scene::SkyboxInfo*, skybox, getSkyboxInfo, setSkyboxInfo);
%attribute(cc::SceneGlobals, cc::scene::FogInfo*, fog, getFogInfo, setFogInfo);
%attribute(cc::SceneGlobals, cc::scene::OctreeInfo*, octree, getOctreeInfo, setOctreeInfo);
%attribute(cc::SceneGlobals, cc::gi::LightProbeInfo*, lightProbeInfo, getLightProbeInfo, setLightProbeInfo);
%attribute(cc::SceneGlobals, cc::scene::SkinInfo*, skin, getSkinInfo, setSkinInfo);
%attribute(cc::SceneGlobals, cc::scene::PostSettingsInfo*, postSettings, getPostSettingsInfo, setPostSettingsInfo);


// ----- Import Section ------
// Brief: Import header files which are depended by 'Include Section'
// Note:
//   %import "your_header_file.h" will not generate code for that header file
//
%import "base/Macros.h"
%import "base/RefCounted.h"
%import "base/TypeDef.h"
%import "base/memory/Memory.h"
%import "base/Ptr.h"

%import "core/ArrayBuffer.h"
%import "core/data/Object.h"
%import "core/TypedArray.h"

%import "math/MathBase.h"
%import "math/Vec2.h"
%import "math/Vec3.h"
%import "math/Vec4.h"
%import "math/Color.h"
%import "math/Mat3.h"
%import "math/Mat4.h"
%import "math/Quaternion.h"

%import "core/event/Event.h"

// %import "renderer/gfx-base/GFXDef-common.h"
%import "core/data/Object.h"
%import "renderer/pipeline/RenderPipeline.h"
%import "renderer/core/PassUtils.h"

%import "core/assets/Asset.h"
%import "core/assets/TextureBase.h"
%import "core/assets/SimpleTexture.h"
%import "core/assets/Texture2D.h"
%import "core/assets/TextureCube.h"
%import "core/assets/RenderTexture.h"
%import "core/assets/BufferAsset.h"
%import "core/assets/EffectAsset.h"
%import "core/assets/ImageAsset.h"
%import "core/assets/SceneAsset.h"
%import "core/assets/Prefab.h"
%import "core/assets/TextAsset.h"
%import "core/assets/Material.h"
%import "core/assets/RenderingSubMesh.h"

%import "core/geometry/Enums.h"
%import "core/geometry/AABB.h"
%import "core/geometry/Capsule.h"
// %import "core/geometry/Curve.h"
%import "core/geometry/Distance.h"
%import "core/geometry/Frustum.h"
// %import "core/geometry/Intersect.h"
%import "core/geometry/Line.h"
%import "core/geometry/Obb.h"
%import "core/geometry/Plane.h"
%import "core/geometry/Ray.h"
%import "core/geometry/Spec.h"
%import "core/geometry/Sphere.h"
%import "core/geometry/Spline.h"
%import "core/geometry/Triangle.h"
%import "3d/assets/Skeleton.h"

// ----- Include Section ------
// Brief: Include header files in which classes and methods will be bound
%include "core/scene-graph/NodeEnum.h"
%include "core/scene-graph/Layers.h"
#ifdef CC_SWIG_COMPONENT_RUNTIME
// The JS constructor supplies user class identity and order. Return the ordinary
// Component wrapper so the shell can install the user's prototype on that object.
%typemap(in) const ccstd::string &scriptClassId (ccstd::string id) {
    if (!$input.isString()) return false;
    id = $input.toString();
    $1 = &id;
}
%typemap(in) int32_t scriptOrder {
    if (!$input.isNumber()) return false;
    $1 = $input.toInt32();
}
%typemap(in) int32_t mountHooks {
    if (!$input.isNumber()) return false;
    $1 = $input.toInt32() < 0 ? -1 : $input.toUint8();
}
%exception cc::Node::_mountComponent {
    bool attached = false;
    if (!cc::bindings::mountComponent(arg1, *arg2, arg3, attached)) return false;
    s.rval().setBoolean(attached);
}
%exception cc::Node::_componentBindingInfo {
    return cc::bindings::getComponentBindingInfo(s.args()[0], s.rval());
}
%exception cc::Node::_componentFlags {
    return cc::bindings::componentFlags(s);
}
%exception cc::Node::_installComponentActivation {
    return cc::bindings::dispatchComponentActivationInstall(s);
}
%exception cc::Node::_componentActivation {
    return cc::bindings::componentActivation(s);
}
%exception cc::Node::_installComponentFrames {
    return cc::bindings::dispatchComponentFrameInstall(s);
}
%exception cc::Node::_componentFramePhase {
    return cc::bindings::dispatchComponentFramePhase(s);
}
%exception cc::Node::_trackComponentTimers {
    return cc::bindings::trackComponentTimers(s);
}
%exception cc::Node::_installDestruction {
    return cc::bindings::installDestruction(s);
}
%exception cc::Node::_createUIComponent {
    return cc::bindings::createUIComponent(s);
}
%exception cc::Node::_createSpriteComponent {
    return cc::bindings::dispatchSpriteFactory(s);
}
%exception cc::Node::_requestDestruction {
    // This overload has already matched. A cleanup failure can leave a
    // script exception pending and must not be retried as an arity mismatch.
    cc::bindings::requestNodeDestruction(s);
    return true;
}
%exception cc::Node::_destroyNode {
    return cc::bindings::destroyNode(s);
}
%exception cc::Node::_createScriptComponent {
    // Older JSB bundles also use this entry to detect the native component array.
    SE_REPORT_ERROR("User-defined components are not supported on this native runtime");
    return false;
}
%define CC_NODE_QUERY(Method, Implementation)
%exception cc::Node::Method {
    const auto &query = s.args();
    se::Value first;
    if (query.size() == 3 && query[0].isObject()) query[0].toObject()->getProperty("first", &first);
    const auto &output = query.size() == 4 ? query[3] : se::Value::Undefined;
    return cc::bindings::Implementation(query[0], query[1], query[2],
                                        first.isBoolean() && first.toBoolean() ? nullptr : &output, s.rval());
}
%enddef
CC_NODE_QUERY(_findComponents, findComponentsInView)
CC_NODE_QUERY(_findChildComponents, findComponentsInChildren)
%exception cc::Node::_dispatchGeneratedChildQuery {
    return cc::bindings::dispatchGeneratedChildQuery(s.args()[0], s.args()[1], s.args()[2], s.args()[3], s.rval());
}
%exception cc::Node::_findChildComponent {
    return cc::bindings::findComponentsInChildren(s.args()[0], s.args()[1], s.args()[2], nullptr, s.rval());
}
%exception cc::Node::_findComponent {
    return cc::bindings::findComponentsInView(s.args()[0], s.args()[1], s.args()[2], nullptr, s.rval());
}
%exception cc::Node::_findComponent(const se::Value &setup, const se::Value &target, const se::Value &receiver, const se::Value &arguments) {
    return cc::bindings::prepareFirstComponentResult(s.args()[0], s.args()[2], s.args()[3], s.rval());
}
%define CC_PUBLIC_COMPONENT_QUERY(Method, First)
%exception cc::Node::Method(const se::Value &intrinsics, bool descendants, const se::Value &target, const se::Value &receiver, const se::Value &arguments) {
    return cc::bindings::queryNodeComponents(s.args()[0], First, arg2, s.args()[3], s.args()[4], s.rval());
}
%enddef
CC_PUBLIC_COMPONENT_QUERY(_findComponent, true)
CC_PUBLIC_COMPONENT_QUERY(_findComponents, false)
#ifdef CC_SWIG_NATIVE_DIRECTOR
%exception cc::Node::_dispatchComponentAddition {
    return cc::bindings::dispatchNodeComponentAddition(s.args()[0], s.args()[3], s.rval());
}
%exception cc::Node::_dispatchActiveSetter {
    return cc::bindings::dispatchNodeActiveSetter(s.args()[0], s.args()[3]);
}
%extend cc::Node {
    static void _dispatchComponentAddition(const se::Value &setup, const se::Value &target, const se::Value &receiver, const se::Value &invocation);
    static void _dispatchActiveSetter(const se::Value &operations, const se::Value &target, const se::Value &receiver, const se::Value &invocation);
}
#endif
// Keep Node ownership alive while conversion runs wrapper constructors. A
// constructor may reenter the same Node and replace its component array.
%exception cc::Node::_readComponents {
    const auto version = static_cast<double>(arg1->getComponentVersion());
    if (s.args().size() == 1 && s.args()[0].isNumber() && s.args()[0].toDouble() == version) return true;
    const auto owned = arg1->getComponents();
    se::HandleObject components(se::Object::createArrayObject(owned.size()));
    if (!components) return false;
    for (uint32_t index = 0; index < owned.size(); ++index) {
        se::Value wrapper;
        if (!native_ptr_to_seval(owned[index].get(), &wrapper) || !components->setArrayElement(index, wrapper)) return false;
    }
    s.rval().setObject(components);
    return components->setProperty("version", se::Value(version)) && cc::bindings::rememberComponentView(s.rval());
}
%extend cc::Node {
    static void _createScriptComponent(const ccstd::string &scriptClassId, int32_t scriptOrder);
    static void _createScriptComponent(const se::Value &setup, const se::Value &classes, const se::Value &install, const se::Value &target, const se::Value &arguments, const se::Value &newTarget);
    static void _componentBindingInfo(const se::Value &receiver);
    static void _componentFlags(const se::Value &receiver, const se::Value &value = se::Value::Undefined);
    static void _installComponentActivation(const se::Value &dispatcher = se::Value::Undefined, const se::Value &protocol = se::Value::Undefined, const se::Value &tracksTimers = se::Value::Undefined);
    static void _componentActivation(const se::Value &receiver = se::Value::Undefined, const se::Value &enabled = se::Value::Undefined, const se::Value &changeLocal = se::Value::Undefined);
    static void _installComponentFrames(const se::Value &dispatcher = se::Value::Undefined, const se::Value &batch = se::Value::Undefined, const se::Value &reserved = se::Value::Undefined);
    static void _componentFramePhase(const se::Value &phase = se::Value::Undefined, const se::Value &dt = se::Value::Undefined, const se::Value &reserved = se::Value::Undefined);
    static void _trackComponentTimers(const se::Value &receiver = se::Value::Undefined, const se::Value &key = se::Value::Undefined);
    static void _installDestruction(const se::Value &dispatcher = se::Value::Undefined, const se::Value &preDestroy = se::Value::Undefined);
    static void _createUIComponent(const se::Value &type);
    static void _createSpriteComponent(const se::Value &target = se::Value::Undefined, const se::Value &receiver = se::Value::Undefined, const se::Value &arguments = se::Value::Undefined);
    static void _findComponents(const se::Value &intrinsics, const se::Value &node, const se::Value &type, const se::Value &output = se::Value::Undefined);
    static void _findComponents(const se::Value &intrinsics, bool descendants, const se::Value &target, const se::Value &receiver, const se::Value &arguments);
    static void _findComponent(const se::Value &intrinsics, const se::Value &node, const se::Value &type);
    static void _findComponent(const se::Value &setup, const se::Value &target, const se::Value &receiver, const se::Value &arguments);
    static void _findComponent(const se::Value &intrinsics, bool descendants, const se::Value &target, const se::Value &receiver, const se::Value &arguments);
    static void _findChildComponents(const se::Value &intrinsics, const se::Value &children, const se::Value &type, const se::Value &output = se::Value::Undefined);
    static void _findChildComponent(const se::Value &intrinsics, const se::Value &children, const se::Value &type);
    static void _dispatchGeneratedChildQuery(const se::Value &first, const se::Value &target, const se::Value &receiver, const se::Value &arguments);
    void _readComponents(const se::Value &cachedVersion = se::Value::Undefined);
    void _mountComponent(const se::Value &receiver, int32_t mountHooks);
    bool _unmountComponent(const se::Value &receiver);
    void _destroyNode(const se::Value &immediate);
    static void _requestDestruction();
    static void _requestDestruction(const se::Value &receiver, const se::Value &immediate);
}
#endif
#if defined(CC_SWIG_NATIVE_DIRECTOR) || defined(CC_SWIG_ROLLBACK_QUERY)
%{
#include "bindings/manual/NativeComponentQuery.h"
%}
%exception cc::Node::_dispatchLegacyComponentQuery {
    return cc::bindings::dispatchLegacyComponentQuery(s.args()[0], s.args()[1], s.rval());
}
%extend cc::Node {
    static void _dispatchLegacyComponentQuery(const se::Value &config, const se::Value &invocation);
}
#endif
#ifdef CC_SWIG_ROLLBACK_QUERY
%exception cc::Node::_installNativeShell {
    return cc::bindings::installLegacyRollbackQueries(s);
}
%extend cc::Node {
    static void _installNativeShell(const se::Value &reserved = se::Value::Undefined, const se::Value &metadata = se::Value::Undefined);
}
#endif
%include "core/scene-graph/Node.h"
%include "core/scene-graph/Scene.h"
%include "core/scene-graph/SceneGlobals.h"
#ifdef CC_SWIG_NATIVE_DIRECTOR
%exception cc::Root::_borrowBatcher2D {
    return cc::bindings::borrowRootBatcher(s);
}
%exception cc::Root::_getNativeBatcher2D {
    return cc::bindings::borrowLegacyRootBatcher(s);
}
%exception cc::Root::getBatcher2D {
    return cc::bindings::borrowLegacyRootBatcher(s);
}
%exception cc::Root::_registerListeners {
    return cc::bindings::registerRootListeners(s);
}
%exception cc::Root::_registerPoolBridge {
    return cc::bindings::registerRootPoolBridge(s);
}
%exception cc::Root::_registerDefaultModel {
    return cc::bindings::registerRootDefaultModel(s);
}
%exception cc::Root::_configurePools {
    return cc::bindings::configureRootPools(s);
}
%exception cc::Root::_checkoutModel {
    return cc::bindings::checkoutRootModel(s);
}
%exception cc::Root::_checkoutLight {
    return cc::bindings::checkoutRootLight(s);
}
%exception cc::Root::_returnModel {
    return cc::bindings::returnRootModel(s);
}
%exception cc::Root::_returnLight {
    return cc::bindings::returnRootLight(s);
}
%extend cc::Root {
    se::Value _borrowBatcher2D();
    se::Value _getNativeBatcher2D();
    void _registerListeners();
    static void _registerPoolBridge(const se::Value &construct, const se::Value &shrink);
    static void _registerDefaultModel(const se::Value &ctor);
    void _configurePools();
    se::Value _checkoutModel(const se::Value &type, uint64_t key, const se::Value &device, const se::Value &ctor);
    se::Value _checkoutLight(const se::Value &type, uint64_t key, bool stock);
    bool _returnModel(const se::Value &model, const se::Value &type, uint64_t key);
    bool _returnLight(const se::Value &light, const se::Value &type, uint64_t key);
}
%{
#include "bindings/manual/jsb_native_batcher.h"
#include "bindings/manual/jsb_scene_manual.h"
%}
#endif
%include "core/Root.h"
%nodefaultctor cc::Director;
%nodefaultdtor cc::Director;
namespace cc {
class Director {
public:
    static Director *getInstance();
    Scene *getScene() const;
    void setScene(Scene *scene);
    int addPersistRootNode(Node *node);
    bool removePersistRootNode(Node *node);
    std::vector<Node *> getPersistRootNodes() const;
    const std::string &getOriginalSceneId(Node *node) const;
    uint64_t getTotalFrames() const;
    void setTotalFrames(uint64_t frames);
    bool isPaused() const;
    void pause();
    void resume();
    bool isStopped() const;
    void startAnimation();
    void stopAnimation();
    bool purgeDirector();
    bool reset();
    void end();
    bool tick(double dt);
    bool isEngineDriven() const;
    void setEngineDriven(bool driven);
    bool adoptFrameDriver(uint64_t handle);
    double getFrameStartTime() const;
    void setFrameStartTime(double time);
    double getDeltaTime() const;
    void setDeltaTime(double dt);
    double getFrameInterval() const;
    void setFrameInterval(double dt);
    double getDeltaThreshold() const;
    void setDeltaThreshold(double threshold);
    bool isFixedDeltaTime() const;
    void setFixedDeltaTime(bool fixed);
};
}
#ifdef CC_SWIG_NATIVE_DIRECTOR
%insert(header_file) %{
#include "core/Scheduler.h"
%}
%{
#include "bindings/manual/jsb_scene_manual.h"
#include "bindings/manual/jsb_scheduler.h"
#include "bindings/manual/jsb_systems.h"
#include "renderer/pipeline/custom/NativePipelineFrame.h"
static void cc_Director__selectBuiltinPipeline(bool selected) {
    cc::render::setBuiltinFrameSelected(selected);
}
static bool cc_core_Scheduler__step(cc::core::Scheduler *scheduler, double dt) {
    return scheduler->tick(dt);
}
%}
%exception cc::Director::_commitPreparedScene {
    return cc::bindings::commitPreparedDirectorScene(s);
}
%exception cc::Director::_registerSystems {
    return cc::bindings::registerDirectorSystems(s);
}
%exception cc::Director::_addSystem {
    return cc::bindings::addDirectorSystem(s);
}
%exception cc::Director::_unregisterSystem {
    return cc::bindings::removeDirectorSystem(s);
}
%exception cc::Director::_getSystems {
    return cc::bindings::readDirectorSystems(s);
}
%exception cc::Director::_registerScheduler {
    return cc::bindings::registerDirectorScheduler(s);
}
%exception cc::Director::_bindScheduler {
    return cc::bindings::bindDirectorScheduler(s);
}
%exception cc::Director::_registerRenderPipeline {
    return cc::bindings::registerDirectorRenderPipeline(s);
}
%exception cc::Director::_getRenderRoot {
    return cc::bindings::getDirectorRenderRoot(s);
}
%exception cc::Director::_trySetRenderRoot {
    return cc::bindings::setDirectorRenderRoot(s);
}
%exception cc::Director::_enableNativeUIQueue {
    return cc::bindings::enableNativeUIQueue(s);
}
%exception cc::Director::_installNativeUIQueue {
    return cc::bindings::enableNativeUIQueue(s);
}
%exception cc::Director::_addUIRenderer {
    return cc::bindings::addNativeUIRenderer(s);
}
%exception cc::Director::_removeUIRenderer {
    return cc::bindings::removeNativeUIRenderer(s);
}
%exception cc::Director::_markUIRendererDirty {
    return cc::bindings::markNativeUIRendererDirty(s);
}
%exception cc::Director::_flushUIRenderers {
    return cc::bindings::flushNativeUIRenderers(s);
}
%exception cc::Director::_uiRendererQueue {
    return cc::bindings::dispatchLegacyUIRendererQueue(s);
}
%extend cc::Director {
    void _commitPreparedScene(const se::Value &scene, const se::Value &before, const se::Value &launched);
    static void _registerSystems(const se::Value &update, const se::Value &postUpdate);
    void _addSystem(const se::Value &identity, const se::Value &name, const se::Value &priority,
                    const se::Value &system, const se::Value &scheduler);
    void _unregisterSystem(const se::Value &identity);
    void _getSystems();
    static void _registerScheduler(const se::Value &update);
    void _bindScheduler(const se::Value &controller);
    static void _registerRenderPipeline(const se::Value &build);
    static void _selectBuiltinPipeline(bool selected);
    static se::Value _getRenderRoot();
    static bool _trySetRenderRoot(const se::Value &root);
    static void _enableNativeUIQueue();
    static void _installNativeUIQueue();
    static bool _addUIRenderer(const se::Value &renderer);
    static bool _removeUIRenderer(const se::Value &renderer);
    static bool _markUIRendererDirty(const se::Value &renderer);
    static void _flushUIRenderers();
    static se::Value _uiRendererQueue(const se::Value &operation, const se::Value &renderer = se::Value::Undefined);
}

%rename(_Scheduler) cc::core::Scheduler;
namespace cc {
namespace core {
class Scheduler {
public:
    Scheduler();
    void unschedule(const std::string &key, uint64_t callback);
    void unscheduleUpdate(const std::string &key);
    void unscheduleAllForTarget(std::string key);
    void unscheduleAllWithMinPriority(double priority);
    void setPaused(const std::string &key, bool paused);
    bool isTargetPaused(const std::string &key) const;
    bool isScheduled(const std::string &key, uint64_t callback) const;
    void setTimeScale(double value);
    double getTimeScale() const;
};
}
}
%exception cc::core::Scheduler::_scheduleTimer {
    return cc::bindings::scheduleScriptTimer(s);
}
%exception cc::core::Scheduler::_scheduleUpdate {
    return cc::bindings::scheduleScriptUpdate(s);
}
%exception cc::core::Scheduler::_pauseAllTargetsWithMinPriority {
    return cc::bindings::pauseScriptTargets(s);
}
%exception cc::core::Scheduler::_dispatch {
    return cc::bindings::dispatchLegacyScheduler(s);
}
%extend cc::core::Scheduler {
    void _scheduleTimer(const se::Value &key, const se::Value &target, const se::Value &identity,
                        const se::Value &callback, double interval, double repeat, double delay, bool paused);
    void _scheduleUpdate(const se::Value &key, const se::Value &target, double priority, bool paused);
    void _pauseAllTargetsWithMinPriority(double priority);
    bool _step(double dt);
    void _dispatch(const se::Value &operation, const se::Value &arg1 = se::Value::Undefined,
                   const se::Value &arg2 = se::Value::Undefined, const se::Value &arg3 = se::Value::Undefined,
                   const se::Value &arg4 = se::Value::Undefined, const se::Value &arg5 = se::Value::Undefined,
                   const se::Value &arg6 = se::Value::Undefined, const se::Value &arg7 = se::Value::Undefined,
                   const se::Value &arg8 = se::Value::Undefined);
}
#endif
// %include "core/animation/SkeletalAnimationUtils.h"
// %include "3d/skeletal-animation/SkeletalAnimationUtils.h"

%include "scene/Define.h"
%include "scene/Light.h"
%include "scene/LODGroup.h"
%include "scene/Fog.h"
%include "scene/Shadow.h"
%include "scene/Skybox.h"
%include "scene/Skin.h"
%include "scene/PostSettings.h"
%include "scene/DirectionalLight.h"
%include "scene/SpotLight.h"
%include "scene/SphereLight.h"
%include "scene/PointLight.h"
%include "scene/RangedDirectionalLight.h"
%include "scene/Model.h"
%include "scene/SubModel.h"
%include "scene/Pass.h"
%include "scene/RenderScene.h"
%include "scene/RenderWindow.h"
%include "scene/Camera.h"
%include "scene/Ambient.h"
%include "scene/ReflectionProbe.h"
%include "renderer/core/PassInstance.h"
%include "renderer/core/MaterialInstance.h"

%import "3d/assets/Morph.h"
%import "3d/assets/MorphRendering.h"

%include "3d/models/MorphModel.h"
%include "3d/models/SkinningModel.h"
%include "3d/models/BakedSkinningModel.h"

%include "renderer/core/ProgramLib.h"
%include "scene/Octree.h"

