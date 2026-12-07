/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
#include "bindings/manual/NativeSceneAssetCompatibility.h"

#if defined(CC_NATIVE_DIRECTOR) && SCRIPT_ENGINE_TYPE == SCRIPT_ENGINE_V8
    #include "bindings/auto/jsb_assets_auto.h"
    #include "bindings/auto/jsb_scene_auto.h"
    #include "bindings/jswrapper/SeApi.h"
    #include "bindings/jswrapper/v8/Utils.h"
    #include "bindings/manual/NativePointerMethods.h"
    #include "core/assets/PrefabCacheClaim.h"

namespace {
using namespace cc::bindings::scene_asset_compat;

v8::Isolate* isolate() { return v8::Isolate::GetCurrent(); }
v8::Local<v8::Context> context() { return isolate()->GetCurrentContext(); }
v8::Local<v8::String> key(const char* name) {
    return v8::String::NewFromUtf8(isolate(), name, v8::NewStringType::kInternalized).ToLocalChecked();
}
Value undefined() { return v8::Undefined(isolate()); }
bool truth(Value value) { return value->BooleanValue(isolate()); }
bool fail(const char* message) {
    isolate()->ThrowException(v8::Exception::TypeError(key(message)));
    return false;
}
bool get(Value owner, Value name, Value& result) { return read(owner, name, result); }
bool get(Value owner, const char* name, Value& result) { return read(owner, key(name), result); }
bool set(Value owner, Value name, Value value) { return write(owner, name, value); }
bool set(Value owner, const char* name, Value value) { return write(owner, key(name), value); }
bool call(Value method, Value receiver, const Arguments& arguments, Value& result) {
    return invoke(method, receiver, arguments, result);
}
bool dynamic(Value receiver, const char* name, const Arguments& arguments, Value& result) {
    Value method;
    return get(receiver, name, method) && call(method, receiver, arguments, result);
}

bool prefabInstalled{false};
Value js(const se::Value& value) { return value.toObject()->_getJSObject(); }

cc::Prefab* nativePrefab(Value receiver) {
    auto* wrapper = receiver->IsObject() && !receiver->IsProxy() ? se::internal::getPrivate(isolate(), receiver) : nullptr;
    return wrapper && wrapper->_getClass() == __jsb_cc_Prefab_class ? static_cast<cc::Prefab*>(wrapper->getPrivateData()) : nullptr;
}
cc::Node* prefabNode(Value value) {
    auto* wrapper = value->IsObject() && !value->IsProxy() ? se::internal::getPrivate(isolate(), value) : nullptr;
    return wrapper && (wrapper->_getClass() == __jsb_cc_Node_class || wrapper->_getClass() == __jsb_cc_Scene_class) ? static_cast<cc::Node*>(wrapper->getPrivateData()) : nullptr;
}
bool captureNativePrefab(Value source, Value& function) {
    return cc::bindings::compileNativePrefabPlan(source, prefabPlanServices(), function);
}
bool prefabRuntimeReady(cc::Node* node) {
    auto* engine = se::ScriptEngine::getInstance();
    return node && engine->isValid() && !engine->isInCleanup() && !engine->isGarbageCollecting() && isolate() &&
           prefabInstalled && cloneRuntimeConfigured() && se::NativePtrToObjectMap::isValid() &&
           se::NativePtrToObjectMap::findFirst(node);
}
bool compileNativePrefab(cc::Prefab* prefab, bool& handled) {
    handled = prefabRuntimeReady(prefab->getData());
    if (!handled) return false;
    v8::HandleScope handles(isolate());
    v8::Context::Scope entered(se::ScriptEngine::getInstance()->_getContext());
    Value function;
    if (!captureNativePrefab(cloneSource(prefab->getData()), function)) return false;
    if (auto* wrapper = se::NativePtrToObjectMap::findFirst(prefab)) {
        if (!set(wrapper->_getJSObject(), "_createFunction", function)) return false;
        // This compilation replaces an explicit native projection too.
        if (!cc::bindings::bindNativePrefabCache(prefab, function)) return false;
        cc::bindings::synchronizeNativePrefabCache(prefab);
        return prefab->getCache() != nullptr;
    }
    // A C++-only Asset has no script property retaining its function. Its
    // cache claim is an external native root until the Asset retires it.
    {
        cc::PrefabCacheClaim claim{cc::bindings::retainNativePrefabPlan(function)};
        prefab->setCache(claim.cache);
    }
    return prefab->getCache() != nullptr;
}
const cc::Prefab::ScriptRuntime nativePrefabRuntime{
    [](cc::Prefab* prefab, cc::NodeCloneContext& graph, cc::Prefab::InstantiateOperation operation) {
        return prefabRuntimeReady(prefab->getData()) ? runCloneOperation(prefab, graph, operation) : operation(prefab, graph);
    },
    compileNativePrefab,
    [](cc::Node* source, cc::NodeCloneContext& graph, bool& handled) {
        handled = prefabRuntimeReady(source);
        return handled ? cloneGraph(source, graph) : nullptr;
    },
    [](cc::Node* node) { return !prefabRuntimeReady(node) || syncCloneFields(node); },
};
v8::Local<v8::Private> prefabDataKey() { return v8::Private::ForApi(isolate(), key("cc.prefab.data")); }
void invalidatePrefabData(cc::Prefab* prefab) {
    auto* engine = se::ScriptEngine::getInstance();
    if (!engine->isValid() || engine->isInCleanup() || engine->isGarbageCollecting() || !v8::Isolate::GetCurrent() || !se::NativePtrToObjectMap::isValid()) return;
    se::AutoHandleScope scope;
    if (auto* wrapper = se::NativePtrToObjectMap::findFirst(prefab)) {
        wrapper->_getJSObject()->DeletePrivate(context(), prefabDataKey()).FromMaybe(false);
        if (auto* node = prefab->getData()) {
            if (auto* value = se::NativePtrToObjectMap::findFirst(node)) wrapper->_getJSObject()->SetPrivate(context(), prefabDataKey(), value->_getJSObject()).FromMaybe(false);
        }
    }
}
bool prefabIndexBefore(Value list, double index, bool& inside) {
    Value length;
    int order;
    bool unordered;
    if (!get(list, "length", length) || !compare_native_pointer_values(v8::Number::New(isolate(), index), length, order, unordered)) return false;
    inside = !unordered && order < 0;
    return true;
}
bool prefabTarget(Value localID, Value targetMap, Value& result) {
    result = v8::Null(isolate());
    if (!truth(localID)) return true;
    result = targetMap;
    for (double index = 0;; ++index) {
        bool inside;
        Value property;
        if (!prefabIndexBefore(localID, index, inside)) return false;
        if (!inside) return true;
        if (!truth(result)) {
            result = v8::Null(isolate());
            return true;
        }
        if (!get(localID, v8::Number::New(isolate(), index), property) || !get(result, property, result)) return false;
    }
}
bool prefabInstance(Value node, Value& result) {
    result = undefined();
    if (node->IsNullOrUndefined()) return true;
    if (!get(node, "prefab", result)) return false;
    return result->IsNullOrUndefined() || get(result, "instance", result);
}
bool prefabTargetOverrides(Value node) {
    Value overrides;
    if (!get(node, "prefab", overrides)) return false;
    if (overrides->IsNullOrUndefined()) return true;
    if (!get(overrides, "targetOverrides", overrides)) return false;
    if (!truth(overrides)) return true;
    for (double index = 0;; ++index) {
        bool inside;
        if (!prefabIndexBefore(overrides, index, inside)) return false;
        if (!inside) return true;
        Value entry, source, sourceInfo, instance, map, localID, targetInfo, target, path, owner, property;
        if (!get(overrides, v8::Number::New(isolate(), index), entry) || !get(entry, "source", source) || !get(entry, "sourceInfo", sourceInfo)) return false;
        if (truth(sourceInfo)) {
            if (!get(entry, "source", instance) || !prefabInstance(instance, instance)) return false;
            if (truth(instance)) {
                if (!get(instance, "targetMap", map)) return false;
                if (truth(map) && (!get(sourceInfo, "localID", localID) || !get(instance, "targetMap", map) || !prefabTarget(localID, map, source))) return false;
            }
        }
        if (!truth(source)) continue;
        if (!get(entry, "targetInfo", targetInfo)) return false;
        if (!truth(targetInfo)) continue;
        if (!get(entry, "target", target) || !prefabInstance(target, instance)) return false;
        if (!truth(instance)) continue;
        if (!get(instance, "targetMap", map)) return false;
        if (!truth(map)) continue;
        if (!get(targetInfo, "localID", localID) || !get(instance, "targetMap", map) || !prefabTarget(localID, map, target)) return false;
        if (!truth(target)) continue;
        if (!get(entry, "propertyPath", path) || !dynamic(path, "slice", {}, path)) return false;
        owner = source;
        if (!prefabIndexBefore(path, 0, inside)) return false;
        if (!inside) continue;
        if (!dynamic(path, "pop", {}, property)) return false;
        if (!truth(property)) return true;
        for (double part = 0;; ++part) {
            Value name;
            if (!prefabIndexBefore(path, part, inside)) return false;
            if (!inside) break;
            if (!get(path, v8::Number::New(isolate(), part), name) || !get(owner, name, owner)) return false;
            if (!truth(owner)) break;
        }
        if (truth(owner)) {
            v8::Local<v8::Name> name;
            if (!native_pointer_property_key(property, name) || !set(owner, name, target)) return false;
        }
    }
}
bool configurePrefabOperations(Value setup, Object state, Value utilities, int script) {
    constexpr const char* TARGET = R"JS(functiongetTarget(localID,targetMap){if(!localID){returnnull;}lettarget=null;lettargetIter=targetMap;for(leti=0;i<localID.length;i++){if(!targetIter){returnnull;}targetIter=targetIter[localID[i]];}target=targetIter;returntarget;})JS";
    constexpr const char* CHILDREN = R"JS(functionapplyMountedChildren(node,mountedChildren,targetMap){if(!mountedChildren){return;}for(leti=0;i<mountedChildren.length;i++){constchildInfo=mountedChildren[i];if(childInfo&&childInfo.targetInfo){consttarget=getTarget(childInfo.targetInfo.localID,targetMap);if(!target){continue;}letcurTargetMap=targetMap;constlocalID=childInfo.targetInfo.localID;if(localID.length>0){for(leti=0;i<localID.length-1;i++){curTargetMap=curTargetMap[localID[i]];}}if(childInfo.nodes){for(leti=0;i<childInfo.nodes.length;i++){constchildNode=childInfo.nodes[i];if(!childNode||target.children.includes(childNode)){continue;}target.children.push(childNode);childNode.modifyParent(target);generateTargetMap(childNode,curTargetMap,false);childNode.siblingIndex=target.children.length-1;expandPrefabInstanceNode(childNode,true);}}}}})JS";
    constexpr const char* COMPONENTS = R"JS(functionapplyMountedComponents(node,mountedComponents,targetMap){if(!mountedComponents){return;}for(leti=0;i<mountedComponents.length;i++){constcomponentsInfo=mountedComponents[i];if(componentsInfo&&componentsInfo.targetInfo){consttarget=getTarget(componentsInfo.targetInfo.localID,targetMap);if(!target){continue;}if(componentsInfo.components){for(leti=0;i<componentsInfo.components.length;i++){constcomp=componentsInfo.components[i];if(!comp){continue;}comp.node=target;target.getWritableComponents().push(comp);}}}}})JS";
    constexpr const char* REMOVED = R"JS(functionapplyRemovedComponents(node,removedComponents,targetMap){if(!removedComponents){return;}for(leti=0;i<removedComponents.length;i++){consttargetInfo=removedComponents[i];if(targetInfo){consttarget=getTarget(targetInfo.localID,targetMap);if(!target||!target.node){continue;}constindex=target.node.components.indexOf(target);if(index>=0){target.node.getWritableComponents().splice(index,1);}}}})JS";
    constexpr const char* PROPERTIES = R"JS(functionapplyPropertyOverrides(node,propertyOverrides,targetMap){if(propertyOverrides.length<=0){return;}lettarget=null;for(leti=0;i<propertyOverrides.length;i++){constpropOverride=propertyOverrides[i];if(propOverride&&propOverride.targetInfo){consttargetInfo=propOverride.targetInfo;target=getTarget(targetInfo.localID,targetMap);if(!target){continue;}lettargetPropOwner=target;constpropertyPath=propOverride.propertyPath.slice();if(propertyPath.length>0){consttargetPropName=propertyPath.pop();if(!targetPropName){continue;}for(leti=0;i<propertyPath.length;i++){constpropName=propertyPath[i];targetPropOwner=targetPropOwner[propName];if(!targetPropOwner){break;}}if(!targetPropOwner){continue;}if(Array.isArray(targetPropOwner)){if(targetPropName==='length'){targetPropOwner[targetPropName]=propOverride.value;}else{constindex=Number.parseInt(targetPropName);if(Number.isInteger(index)&&index<targetPropOwner.length){targetPropOwner[targetPropName]=propOverride.value;}}}elseif(targetPropOwner[targetPropName]instanceofValueType){targetPropOwner[targetPropName].set(propOverride.value);}else{targetPropOwner[targetPropName]=propOverride.value;}}}}})JS";
    if (!prefabValueType().isObject()) return true;
    Value target;
    if (!get(utilities, "getTarget", target)) return false;
    if (!sourceMatches(target, TARGET, true, "src/cocos-js/cc.js", true) || target.As<v8::Function>()->ScriptId() != script) return true;
    Value children;
    if (!get(utilities, "applyMountedChildren", children)) return false;
    if (!sourceMatches(children, CHILDREN, true, "src/cocos-js/cc.js", true) || children.As<v8::Function>()->ScriptId() != script) return true;
    Value components;
    if (!get(utilities, "applyMountedComponents", components)) return false;
    if (!sourceMatches(components, COMPONENTS, true, "src/cocos-js/cc.js", true) || components.As<v8::Function>()->ScriptId() != script) return true;
    Value removed;
    if (!get(utilities, "applyRemovedComponents", removed)) return false;
    if (!sourceMatches(removed, REMOVED, true, "src/cocos-js/cc.js", true) || removed.As<v8::Function>()->ScriptId() != script) return true;
    Value properties;
    if (!get(utilities, "applyPropertyOverrides", properties)) return false;
    if (!sourceMatches(properties, PROPERTIES, true, "src/cocos-js/cc.js", true) || properties.As<v8::Function>()->ScriptId() != script) return true;
    if (!state->CreateDataProperty(context(), key("valueType"), js(prefabValueType())).FromMaybe(false)) return false;
    if (!tagMethod(target, PREFAB_GET_TARGET, {setup})) return false;
    if (!tagMethod(children, PREFAB_MOUNT_CHILDREN, {setup, state})) return false;
    if (!tagMethod(components, PREFAB_MOUNT_COMPONENTS, {setup, state})) return false;
    if (!tagMethod(removed, PREFAB_REMOVE_COMPONENTS, {setup, state})) return false;
    if (!tagMethod(properties, PREFAB_PROPERTY_OVERRIDES, {setup, state})) return false;
    return true;
}
bool configurePrefabCreation(Value setup, Object state, Value utilities, int script) {
    constexpr const char* JIT = R"JS(functioncreateNodeWithPrefab(node){constprefabInfo=node==null?void0:node.prefab;if(!prefabInfo){return;}constprefabInstance=prefabInfo.instance;if(!prefabInstance){return;}if(!prefabInfo.asset){{errorID(3701,node.name);}prefabInfo.instance=undefined;return;}const_objFlags=node._objFlags;const_parent=node.getParent();const_id=node.uuid;node[editorExtrasTag];constgame=cclegacy.game;constwasCloning=game._isCloning;game._isCloning=true;letfailed=false;try{if(SUPPORT_JIT){prefabInfo.asset._doInstantiate(node);}}catch(error){failed=true;throwerror;}finally{if(failed){try{game._isCloning=wasCloning;}catch{}}else{game._isCloning=wasCloning;}}node._objFlags=_objFlags;node.modifyParent(_parent);node.id=_id;if(node.prefab){node.prefab.instance=prefabInfo.instance;}})JS";
    constexpr const char* NO_JIT = R"JS(functioncreateNodeWithPrefab(node){constprefabInfo=node==null?void0:node.prefab;if(!prefabInfo){return;}constprefabInstance=prefabInfo.instance;if(!prefabInstance){return;}if(!prefabInfo.asset){{errorID(3701,node.name);}prefabInfo.instance=undefined;return;}const_objFlags=node._objFlags;const_parent=node.getParent();const_id=node.uuid;node[editorExtrasTag];constgame=cclegacy.game;constwasCloning=game._isCloning;game._isCloning=true;letfailed=false;try{if(SUPPORT_JIT);else{constprefabRoot=prefabInfo.asset.data;prefabRoot._iN$t=node;cclegacy.instantiate._clone(prefabRoot,prefabRoot);}}catch(error){failed=true;throwerror;}finally{if(failed){try{game._isCloning=wasCloning;}catch{}}else{game._isCloning=wasCloning;}}node._objFlags=_objFlags;node.modifyParent(_parent);node.id=_id;if(node.prefab){node.prefab.instance=prefabInfo.instance;}})JS";
    Value method, jit, error, tag;
    if (!get(setup, "jit", jit) || !get(setup, "error", error) || !get(setup, "editorExtrasTag", tag) || !get(utilities, "createNodeWithPrefab", method)) return false;
    if (!jit->IsBoolean() || !error->IsFunction() || (!tag->IsString() && !tag->IsSymbol()) || !sourceMatches(method, truth(jit) ? JIT : NO_JIT, true, "src/cocos-js/cc.js", true) || method.As<v8::Function>()->ScriptId() != script) return true;
    if (!state->CreateDataProperty(context(), key("jit"), jit).FromMaybe(false) || !state->CreateDataProperty(context(), key("error"), error).FromMaybe(false) || !state->CreateDataProperty(context(), key("editorExtrasTag"), tag).FromMaybe(false)) return false;
    return tagMethod(method, PREFAB_CREATE_TEMPLATE, {setup, state});
}
bool configurePrefabExpansion(Value setup) {
    constexpr const char* MAP = R"JS(functiongenerateTargetMap(node,targetMap,isRoot){var_node$prefab;if(!targetMap){return;}if(!node){return;}letcurTargetMap=targetMap;constprefabInstance=(_node$prefab=node.prefab)==null?void0:_node$prefab.instance;if(!isRoot&&prefabInstance){targetMap[prefabInstance.fileId]={};curTargetMap=targetMap[prefabInstance.fileId];}constprefabInfo=node.prefab;if(prefabInfo){curTargetMap[prefabInfo.fileId]=node;}node.components.forEach(comp=>{if(comp.__prefab){curTargetMap[comp.__prefab.fileId]=comp;}});node.children.forEach(childNode=>{generateTargetMap(childNode,curTargetMap,false);});})JS";
    constexpr const char* INSTANCE = R"JS(functionexpandPrefabInstanceNode(node,recursively=false){var_node$prefab3;constprefabInstance=node==null?void0:(_node$prefab3=node.prefab)==null?void0:_node$prefab3.instance;if(prefabInstance&&!prefabInstance.expanded){createNodeWithPrefab(node);if(recursively){if(node&&node.children){node.children.forEach(child=>{expandPrefabInstanceNode(child,true);});}}consttargetMap={};prefabInstance.targetMap=targetMap;generateTargetMap(node,targetMap,true);applyMountedChildren(node,prefabInstance.mountedChildren,targetMap);applyRemovedComponents(node,prefabInstance.removedComponents,targetMap);applyMountedComponents(node,prefabInstance.mountedComponents,targetMap);applyPropertyOverrides(node,prefabInstance.propertyOverrides,targetMap);prefabInstance.expanded=true;}elseif(recursively){if(node&&node.children){node.children.forEach(child=>{expandPrefabInstanceNode(child,true);});}}})JS";
    constexpr const char* NESTED = R"JS(functionexpandNestedPrefabInstanceNode(node){constprefabInfo=node.prefab;if(prefabInfo&&prefabInfo.nestedPrefabInstanceRoots){prefabInfo.nestedPrefabInstanceRoots.forEach(instanceNode=>{expandPrefabInstanceNode(instanceNode);applyTargetOverrides(instanceNode);});}})JS";
    Value utilities, map, instance, nested;
    if (!get(setup, "utils", utilities)) return false;
    if (!utilities->IsObject() || utilities->IsProxy()) return true;
    if (!get(utilities, "generateTargetMap", map) || !get(utilities, "expandPrefabInstanceNode", instance) || !get(utilities, "expandNestedPrefabInstanceNode", nested)) return false;
    if (!sourceMatches(map, MAP, true, "src/cocos-js/cc.js", true) || !sourceMatches(instance, INSTANCE, true, "src/cocos-js/cc.js", true) || !sourceMatches(nested, NESTED, true, "src/cocos-js/cc.js", true)) return true;
    const auto script = map.As<v8::Function>()->ScriptId();
    if (instance.As<v8::Function>()->ScriptId() != script || nested.As<v8::Function>()->ScriptId() != script) return true;
    const auto state = v8::Object::New(isolate());
    for (const auto* name : {"createNodeWithPrefab", "applyMountedChildren", "applyRemovedComponents", "applyMountedComponents", "applyPropertyOverrides", "expandPrefabInstanceNode", "applyTargetOverrides"}) {
        Value method;
        if (!get(utilities, name, method)) return false;
        if (!method->IsFunction() || method->IsProxy() || method.As<v8::Function>()->ScriptId() != script) return true;
        if (!state->CreateDataProperty(context(), key(name), method).FromMaybe(false)) return false;
    }
    if (!configurePrefabOperations(setup, state, utilities, script)) return false;
    if (!configurePrefabCreation(setup, state, utilities, script)) return false;
    return tagMethod(map, PREFAB_GENERATE_MAP, {setup}) && tagMethod(instance, PREFAB_EXPAND_INSTANCE, {setup, state}) && tagMethod(nested, PREFAB_EXPAND_NESTED, {setup, state});
}
bool publishPrefabUtilities(Value setup) {
    Value bindings, utilities;
    if (!get(setup, "utilityBindings", bindings) || !get(setup, "utils", utilities)) return false;
    if (!bindings->IsObject()) return true;
    for (const auto* name : {"createNodeWithPrefab", "generateTargetMap", "getTarget", "applyMountedChildren", "applyMountedComponents", "applyRemovedComponents", "applyPropertyOverrides", "applyTargetOverrides", "expandPrefabInstanceNode", "expandNestedPrefabInstanceNode"}) {
        Value original, data, kind, length, method;
        if (!get(utilities, name, original)) return false;
        if (!original->IsFunction() || !getMethodMetadata(original, data)) return false;
        if (!data->IsArray()) continue;
        const auto captured = data.As<v8::Array>();
        if (!captured->Get(context(), 0).ToLocal(&kind) || !kind->IsInt32() || !get(original, "length", length) || !length->IsInt32()) return false;
        Arguments arguments;
        for (uint32_t index = 1; index < captured->Length(); ++index) {
            Value value;
            if (!captured->Get(context(), index).ToLocal(&value)) return false;
            arguments.push_back(value);
        }
        if (!makeMethod(static_cast<Method>(kind.As<v8::Int32>()->Value()), name, length.As<v8::Int32>()->Value(), arguments, method, true) || !set(bindings, name, method)) return false;
    }
    const auto facade = v8::Object::New(isolate());
    v8::Local<v8::Array> names;
    if (!facade->SetPrototype(context(), utilities.As<v8::Object>()->GetPrototype()).FromMaybe(false) || !utilities.As<v8::Object>()->GetOwnPropertyNames(context()).ToLocal(&names)) return false;
    for (uint32_t index = 0; index < names->Length(); ++index) {
        Value name, descriptor, getter, method, replacement, getterName;
        if (!names->Get(context(), index).ToLocal(&name) || !name->IsName() || !utilities.As<v8::Object>()->GetOwnPropertyDescriptor(context(), name.As<v8::Name>()).ToLocal(&descriptor) || !get(descriptor, "get", getter)) return false;
        if (getter->IsFunction()) {
            if (!get(utilities, name, method) || !get(getter, "name", getterName)) return false;
            v8::String::Utf8Value text(isolate(), getterName);
            if (!makeMethod(PREFAB_CONSTANT_GET, *text, 0, {method}, replacement) || !set(descriptor, "get", replacement)) return false;
        }
        if (!defineProperty(facade, name.As<v8::Name>(), descriptor.As<v8::Object>())) return false;
    }
    if (!facade->SetIntegrityLevel(context(), v8::IntegrityLevel::kFrozen).FromMaybe(false)) return false;
    return set(setup, "utils", facade);
}
bool prefabMapSet(Value map, Value property, Value value) {
    Object object;
    if (!map->ToObject(context()).ToLocal(&object)) return false;
    v8::Local<v8::Name> name;
    return native_pointer_property_key(property, name) && set(map, name, value);
}
bool prefabGenerateMap(Value node, Value map, Value isRoot, Value setup) {
    if (!truth(map) || !truth(node)) return true;
    Value instance, current = map, info, property, list, callback, ignored;
    if (!prefabInstance(node, instance)) return false;
    if (!truth(isRoot) && truth(instance)) {
        if (!get(instance, "fileId", property) || !prefabMapSet(map, property, v8::Object::New(isolate())) || !get(instance, "fileId", property) || !get(map, property, current)) return false;
    }
    if (!get(node, "prefab", info)) return false;
    if (truth(info) && (!get(info, "fileId", property) || !prefabMapSet(current, property, node))) return false;
    if (!get(node, "components", list) || !makeMethod(PREFAB_MAP_COMPONENT, "", 1, {setup, current}, callback) || !dynamic(list, "forEach", {callback}, ignored)) return false;
    return get(node, "children", list) && makeMethod(PREFAB_MAP_CHILD, "", 1, {setup, current}, callback) && dynamic(list, "forEach", {callback}, ignored);
}
bool prefabExpandChildren(Value node, Value setup, Value state) {
    if (!truth(node)) return true;
    Value children, callback, ignored;
    if (!get(node, "children", children)) return false;
    if (!truth(children)) return true;
    return get(node, "children", children) && makeMethod(PREFAB_EXPAND_CHILD, "", 1, {setup, state}, callback) && dynamic(children, "forEach", {callback}, ignored);
}
bool prefabExpandInstance(Value node, Value recursively, Value setup, Value state) {
    Value instance, expanded, method, ignored;
    if (!prefabInstance(node, instance)) return false;
    if (truth(instance)) {
        if (!get(instance, "expanded", expanded)) return false;
        if (!truth(expanded)) {
            if (!get(state, "createNodeWithPrefab", method) || !call(method, undefined(), {node}, ignored)) return false;
            if (truth(recursively) && !prefabExpandChildren(node, setup, state)) return false;
            const auto map = v8::Object::New(isolate());
            if (!set(instance, "targetMap", map) || !prefabGenerateMap(node, map, v8::True(isolate()), setup)) return false;
            for (const auto& entry : {std::pair<const char*, const char*>{"applyMountedChildren", "mountedChildren"}, {"applyRemovedComponents", "removedComponents"}, {"applyMountedComponents", "mountedComponents"}, {"applyPropertyOverrides", "propertyOverrides"}}) {
                Value records;
                if (!get(state, entry.first, method) || !get(instance, entry.second, records) || !call(method, undefined(), {node, records, map}, ignored)) return false;
            }
            return set(instance, "expanded", v8::True(isolate()));
        }
    }
    return !truth(recursively) || prefabExpandChildren(node, setup, state);
}
bool prefabExpansionCall(Method kind, Object data, Value setup, Value node, Value recursively) {
    Value state, value, method, ignored;
    if (!data->Get(context(), 2).ToLocal(&state)) return false;
    if (kind == PREFAB_MAP_COMPONENT) {
        if (!get(node, "__prefab", value)) return false;
        return !truth(value) || (get(node, "__prefab", value) && get(value, "fileId", value) && prefabMapSet(state, value, node));
    }
    if (kind == PREFAB_MAP_CHILD) return prefabGenerateMap(node, state, v8::False(isolate()), setup);
    if (kind == PREFAB_EXPAND_INSTANCE || kind == PREFAB_EXPAND_CHILD) return prefabExpandInstance(node, kind == PREFAB_EXPAND_CHILD ? Value(v8::True(isolate())) : recursively, setup, state);
    if (kind == PREFAB_EXPAND_ENTRY) {
        if (!get(state, "expandPrefabInstanceNode", method) || !call(method, undefined(), {node}, ignored)) return false;
        return get(state, "applyTargetOverrides", method) && call(method, undefined(), {node}, ignored);
    }
    if (!get(node, "prefab", value)) return false;
    if (!truth(value)) return true;
    Value roots;
    if (!get(value, "nestedPrefabInstanceRoots", roots)) return false;
    if (!truth(roots)) return true;
    return get(value, "nestedPrefabInstanceRoots", roots) && makeMethod(PREFAB_EXPAND_ENTRY, "", 1, {setup, state}, method) && dynamic(roots, "forEach", {method}, ignored);
}
bool prefabOverrideAssign(Value owner, Value property, Value entry) {
    Object object;
    v8::Local<v8::Name> name;
    Value value;
    return owner->ToObject(context()).ToLocal(&object) && get(entry, "value", value) && native_pointer_property_key(property, name) && set(owner, name, value);
}
bool prefabPropertyOverrides(Value records, Value map, Value state) {
    Value length;
    int order;
    bool unordered;
    if (!get(records, "length", length) || !compare_native_pointer_values(length, v8::Integer::New(isolate(), 0), order, unordered)) return false;
    if (!unordered && order <= 0) return true;
    for (double index = 0;; ++index) {
        bool inside;
        if (!prefabIndexBefore(records, index, inside)) return false;
        if (!inside) return true;
        Value entry, info, localID, target, path, owner, property, constructor, array, value;
        if (!get(records, v8::Number::New(isolate(), index), entry)) return false;
        if (!truth(entry)) continue;
        if (!get(entry, "targetInfo", info)) return false;
        if (!truth(info)) continue;
        if (!get(entry, "targetInfo", info) || !get(info, "localID", localID) || !prefabTarget(localID, map, target)) return false;
        if (!truth(target)) continue;
        owner = target;
        if (!get(entry, "propertyPath", path) || !dynamic(path, "slice", {}, path) || !prefabIndexBefore(path, 0, inside)) return false;
        if (!inside) continue;
        if (!dynamic(path, "pop", {}, property)) return false;
        if (!truth(property)) continue;
        for (double part = 0;; ++part) {
            Value name;
            if (!prefabIndexBefore(path, part, inside)) return false;
            if (!inside) break;
            if (!get(path, v8::Number::New(isolate(), part), name) || !get(owner, name, owner)) return false;
            if (!truth(owner)) break;
        }
        if (!truth(owner)) continue;
        if (!get(context()->Global(), "Array", constructor) || !dynamic(constructor, "isArray", {owner}, array)) return false;
        if (truth(array)) {
            if (property->StrictEquals(key("length"))) {
                if (!prefabOverrideAssign(owner, property, entry)) return false;
            } else {
                Value parsed, integer;
                if (!get(context()->Global(), "Number", constructor) || !dynamic(constructor, "parseInt", {property}, parsed) || !get(context()->Global(), "Number", constructor) || !dynamic(constructor, "isInteger", {parsed}, integer)) return false;
                if (truth(integer)) {
                    if (!get(owner, "length", length) || !compare_native_pointer_values(parsed, length, order, unordered)) return false;
                    if (!unordered && order < 0 && !prefabOverrideAssign(owner, property, entry)) return false;
                }
            }
        } else {
            Value base;
            bool valueType;
            if (!get(owner, property, value) || !get(state, "valueType", base) || !value->InstanceOf(context(), base.As<v8::Object>()).To(&valueType)) return false;
            if (valueType) {
                Value method, assigned;
                if (!get(owner, property, value) || !get(value, "set", method) || !get(entry, "value", assigned) || !call(method, value, {assigned}, assigned)) return false;
            } else if (!prefabOverrideAssign(owner, property, entry))
                return false;
        }
    }
}
bool prefabMountOperations(Method kind, Value records, Value map, Value setup, Value state) {
    if (kind == PREFAB_PROPERTY_OVERRIDES) return prefabPropertyOverrides(records, map, state);
    if (!truth(records)) return true;
    for (double index = 0;; ++index) {
        bool inside;
        if (!prefabIndexBefore(records, index, inside)) return false;
        if (!inside) return true;
        Value entry, info, localID, target, current = map, list, value, ignored;
        if (!get(records, v8::Number::New(isolate(), index), entry)) return false;
        if (!truth(entry)) continue;
        if (kind == PREFAB_REMOVE_COMPONENTS) {
            if (!get(entry, "localID", localID) || !prefabTarget(localID, map, target)) return false;
            if (!truth(target)) continue;
            Value node, slot;
            if (!get(target, "node", node)) return false;
            if (!truth(node)) continue;
            if (!get(target, "node", node) || !get(node, "components", list) || !dynamic(list, "indexOf", {target}, slot)) return false;
            int order;
            bool unordered;
            if (!compare_native_pointer_values(slot, v8::Integer::New(isolate(), 0), order, unordered)) return false;
            if (!unordered && order >= 0 && (!get(target, "node", node) || !dynamic(node, "getWritableComponents", {}, list) || !dynamic(list, "splice", {slot, v8::Integer::New(isolate(), 1)}, ignored))) return false;
            continue;
        }
        if (!get(entry, "targetInfo", info)) return false;
        if (!truth(info)) continue;
        if (!get(entry, "targetInfo", info) || !get(info, "localID", localID) || !prefabTarget(localID, map, target)) return false;
        if (!truth(target)) continue;
        if (kind == PREFAB_MOUNT_CHILDREN) {
            if (!get(entry, "targetInfo", info) || !get(info, "localID", localID) || !prefabIndexBefore(localID, 0, inside)) return false;
            if (inside) {
                for (double part = 0;; ++part) {
                    Value length, bound, property;
                    int order;
                    bool unordered;
                    if (!get(localID, "length", length) || !subtract_native_pointer_values(length, v8::Integer::New(isolate(), 1), bound) || !compare_native_pointer_values(v8::Number::New(isolate(), part), bound, order, unordered)) return false;
                    if (unordered || order >= 0) break;
                    if (!get(localID, v8::Number::New(isolate(), part), property) || !get(current, property, current)) return false;
                }
            }
        }
        const auto* field = kind == PREFAB_MOUNT_CHILDREN ? "nodes" : "components";
        if (!get(entry, field, list)) return false;
        if (!truth(list)) continue;
        for (double part = 0;; ++part) {
            if (!get(entry, field, list) || !prefabIndexBefore(list, part, inside)) return false;
            if (!inside) break;
            if (!get(entry, field, list) || !get(list, v8::Number::New(isolate(), part), value)) return false;
            if (!truth(value)) continue;
            if (kind == PREFAB_MOUNT_CHILDREN) {
                Value children, included, length, sibling, method;
                if (!get(target, "children", children) || !dynamic(children, "includes", {value}, included)) return false;
                if (truth(included)) continue;
                if (!get(target, "children", children) || !dynamic(children, "push", {value}, ignored) || !dynamic(value, "modifyParent", {target}, ignored) || !prefabGenerateMap(value, current, v8::False(isolate()), setup) || !get(target, "children", children) || !get(children, "length", length) || !subtract_native_pointer_values(length, v8::Integer::New(isolate(), 1), sibling) || !set(value, "siblingIndex", sibling)) return false;
                if (!get(state, "expandPrefabInstanceNode", method) || !call(method, undefined(), {value, v8::True(isolate())}, ignored)) return false;
            } else if (!set(value, "node", target) || !dynamic(target, "getWritableComponents", {}, list) || !dynamic(list, "push", {value}, ignored))
                return false;
        }
    }
}
bool prefabCreateTemplate(Value node, Value setup, Value state) {
    Value info, instance, asset, flags, parent, id, tag, ignored, runtime;
    if (node->IsNullOrUndefined()) return true;
    if (!get(node, "prefab", info)) return false;
    if (!truth(info)) return true;
    if (!get(info, "instance", instance)) return false;
    if (!truth(instance)) return true;
    if (!get(info, "asset", asset)) return false;
    if (!truth(asset)) {
        Value error, name;
        return get(state, "error", error) && get(node, "name", name) && call(error, undefined(), {v8::Integer::New(isolate(), 3701), name}, ignored) && set(info, "instance", undefined());
    }
    if (!get(node, "_objFlags", flags) || !dynamic(node, "getParent", {}, parent) || !get(node, "uuid", id) || !get(state, "editorExtrasTag", tag) || !get(node, tag, ignored) || !get(setup, "legacy", runtime)) return false;
    if (!withCloneState(runtime, [&] {
            Value jit, root, instantiate, method;
            if (!get(state, "jit", jit) || !get(info, "asset", asset)) return false;
            if (truth(jit)) return dynamic(asset, "_doInstantiate", {node}, ignored);
            return get(asset, "data", root) && set(root, "_iN$t", node) && get(runtime, "instantiate", instantiate) && get(instantiate, "_clone", method) && call(method, instantiate, {root, root}, ignored);
        })) return false;
    if (!set(node, "_objFlags", flags) || !dynamic(node, "modifyParent", {parent}, ignored) || !set(node, "id", id) || !get(node, "prefab", instance)) return false;
    return !truth(instance) || (get(node, "prefab", instance) && get(info, "instance", asset) && set(instance, "instance", asset));
}
bool prefabCall(Method kind, Object data, Value receiver, const Arguments& arguments, Value& result) {
    const auto arg = [&](size_t index) { return index < arguments.size() ? arguments[index] : undefined(); };
    Value setup, value, method, node, ignored;
    result = undefined();
    if (!data->Get(context(), 1).ToLocal(&setup)) return false;
    if (kind == PREFAB_CONSTANT_GET) {
        result = setup;
        return true;
    }
    if (kind == PREFAB_TARGET_OVERRIDES) return prefabTargetOverrides(arg(0));
    if (kind == PREFAB_GET_TARGET) return prefabTarget(arg(0), arg(1), result);
    if (kind == PREFAB_GENERATE_MAP) return prefabGenerateMap(arg(0), arg(1), arg(2), setup);
    if (kind >= PREFAB_MAP_COMPONENT && kind <= PREFAB_EXPAND_ENTRY) return prefabExpansionCall(kind, data, setup, arg(0), arg(1));
    if (kind >= PREFAB_MOUNT_CHILDREN && kind <= PREFAB_PROPERTY_OVERRIDES) {
        Value state;
        return data->Get(context(), 2).ToLocal(&state) && prefabMountOperations(kind, arg(1), arg(2), setup, state);
    }
    if (kind == PREFAB_CREATE_TEMPLATE) {
        Value state;
        return data->Get(context(), 2).ToLocal(&state) && prefabCreateTemplate(arg(0), setup, state);
    }
    if (kind == PREFAB_CONSTRUCT) return reflectConstructValue({arg(0), arg(1), arg(2)}, result);
    if (kind == PREFAB_DATA_GET || kind == PREFAB_DATA_SET) {
        auto* prefab = nativePrefab(receiver);
        if (!prefab) return fail("Invalid native Prefab receiver");
        const auto object = receiver.As<v8::Object>();
        if (kind == PREFAB_DATA_SET) {
            prefab->setData(prefabNode(arg(0)));
            return object->SetPrivate(context(), prefabDataKey(), arg(0)).FromMaybe(false);
        }
        if (object->HasPrivate(context(), prefabDataKey()).FromMaybe(false)) {
            if (!object->GetPrivate(context(), prefabDataKey()).ToLocal(&value)) return false;
            if (prefabNode(value) == prefab->getData()) {
                result = value;
                return true;
            }
        }
        result = v8::Null(isolate());
        return (!prefab->getData() || cloneValue(prefab->getData(), result)) && object->SetPrivate(context(), prefabDataKey(), result).FromMaybe(false);
    }
    if (kind == PREFAB_COUNT_GET || kind == PREFAB_COUNT_SET) {
        auto* prefab = nativePrefab(receiver);
        if (kind == PREFAB_COUNT_GET) {
            result = prefab ? Value(v8::Number::New(isolate(), prefab->getInstantiationCount())) : undefined();
            return true;
        }
        if (prefab && arg(0)->IsNumber()) {
            prefab->setInstantiationCount(arg(0).As<v8::Number>()->Value());
            return true;
        }
        return receiver->IsObject() && receiver.As<v8::Object>()->CreateDataProperty(context(), key("_instantiatedTimes"), arg(0)).FromMaybe(false);
    }
    if (kind == PREFAB_CTOR) {
        return get(setup, "asset", value) && get(value, "prototype", value) && get(value, "_ctor", method) && call(method, receiver, arguments, ignored) &&
               set(receiver, "_createFunction", v8::Null(isolate()));
    }
    if (kind == PREFAB_VALIDATE) {
        if (!get(receiver, "data", value)) return false;
        result = v8::Boolean::New(isolate(), truth(value));
        return true;
    }
    if (kind == PREFAB_CREATE_NODE) {
        return get(setup, "legacy", value) && dynamic(value, "instantiate", {receiver}, node) && get(receiver, "name", value) && set(node, "name", value) &&
               call(arg(0), undefined(), {v8::Null(isolate()), node}, ignored);
    }
    if (kind == PREFAB_COMPILE) {
        if (!get(setup, "jit", value)) return false;
        if (!truth(value)) return true;
        if (!get(receiver, "data", value) || !captureNativePrefab(value, value) || !set(receiver, "_createFunction", value)) return false;
        cc::bindings::synchronizeNativePrefabCache(nativePrefab(receiver));
        return true;
    }
    if (kind == PREFAB_DO_INSTANTIATE) {
        if (!get(receiver, "data", node) || !get(node, "_prefab", value)) return false;
        if (!truth(value) && (!get(setup, "warn", method) || !call(method, undefined(), {v8::Integer::New(isolate(), 3700)}, ignored))) return false;
        if (!get(receiver, "_createFunction", value)) return false;
        if (!truth(value) && !dynamic(receiver, "compileCreateFunction", {}, ignored)) return false;
        return get(receiver, "_createFunction", method) && cc::bindings::bindNativePrefabCache(nativePrefab(receiver), method) && call(method, receiver, {arg(0)}, result);
    }
    if (kind == PREFAB_INSTANTIATE) {
        bool compiled = false;
        if (!get(setup, "jit", value)) return false;
        if (truth(value)) {
            if (!get(receiver, "optimizationPolicy", value)) return false;
            if (!value->StrictEquals(v8::Integer::New(isolate(), 1))) {
                if (!get(receiver, "optimizationPolicy", value)) return false;
                compiled = value->StrictEquals(v8::Integer::New(isolate(), 2));
                if (!compiled) {
                    Value count, type, threshold;
                    int order;
                    bool unordered;
                    if (!get(receiver, "_instantiatedTimes", count) || !add_native_pointer_values(count, v8::Integer::New(isolate(), 1), count) || !get(setup, "type", type) || !get(type, "OptimizationPolicyThreshold", threshold) || !compare_native_pointer_values(count, threshold, order, unordered)) return false;
                    compiled = !unordered && order >= 0;
                }
            }
        }
        if (compiled) {
            if (!dynamic(receiver, "_doInstantiate", {}, result) || !get(receiver, "data", node) || !dynamic(node, "_instantiate", {result}, ignored)) return false;
        } else if (!get(receiver, "data", node) || !dynamic(node, "_instantiate", {}, result))
            return false;
        return get(receiver, "_instantiatedTimes", value) && increment_native_pointer_value(value, value) && set(receiver, "_instantiatedTimes", value);
    }
    if (kind == PREFAB_INIT_DEFAULT) {
        Value asset, prototype, original;
        if (!get(setup, "asset", asset) || !get(asset, "prototype", prototype) || !get(prototype, "initDefault", method) || !get(setup, "assetBackend", original) || !get(original, "initDefault", original) || !get(original, "value", original)) return false;
        auto* prefab = nativePrefab(receiver);
        if (prefab && method->StrictEquals(original) && (arg(0)->IsNullOrUndefined() || arg(0)->IsString())) {
            ccstd::optional<ccstd::string> uuid;
            if (arg(0)->IsString()) {
                v8::String::Utf8Value text(isolate(), arg(0));
                uuid = ccstd::string(*text, text.length());
            }
            prefab->cc::Asset::initDefault(uuid);
        } else if (!call(method, receiver, {arg(0)}, ignored))
            return false;
        if (!get(setup, "node", method) || !constructValue(method, {}, method, node) || !set(receiver, "data", node) || !get(receiver, "data", node) || !set(node, "name", key("(Missing Node)"))) return false;
        if (!get(setup, "legacy", value) || !get(value, "_PrefabInfo", method) || !cloneConstruct(method, {}, value) || !set(value, "asset", receiver) || !get(receiver, "data", node) || !set(value, "root", node) || !get(receiver, "data", node)) return false;
        return set(node, "_prefab", value);
    }
    if (kind == PREFAB_SYNC_NODE) return get(arg(0), "components", ignored);
    if (!get(receiver, "data", node) || !get(setup, "utils", value) || !dynamic(value, "expandNestedPrefabInstanceNode", {node}, ignored) || !dynamic(value, "applyTargetOverrides", {node}, ignored) || !cloneUpdateChildren(node)) return false;
    return get(receiver, "data", node) && makeMethod(PREFAB_SYNC_NODE, "", 1, {setup}, method) && dynamic(node, "walk", {method}, ignored);
}
} // namespace

bool cc::bindings::isNativePrefabBindingInstalled() { return prefabInstalled; }

bool cc::bindings::installNativePrefabBinding(v8::Local<v8::Value> setup, v8::Local<v8::Value>& response) {
    using scene_asset_compat::Method;
    using scene_asset_compat::Value;
    using namespace scene_asset_compat;
    initializeCompatibility();
    Value type, asset, parent, snapshot, backend, method, prototype, value;
    if (!get(setup, "type", type) || !type->IsFunction() || !get(type, "prototype", prototype) || !prototype->IsObject() ||
        !get(setup, "asset", asset) || !get(asset, "prototype", parent) || !parent->IsObject() || !get(setup, "descriptors", snapshot) || !snapshot->IsObject() ||
        !get(setup, "backend", backend) || !backend->IsObject()) return false;
    const auto proto = prototype.As<v8::Object>();
    if (!type.As<v8::Object>()->SetPrototype(context(), asset).FromMaybe(false) || !proto->SetPrototype(context(), parent).FromMaybe(false)) return false;
    constexpr const char* TARGET = R"JS(functiongetTarget(localID,targetMap){if(!localID){returnnull;}lettarget=null;lettargetIter=targetMap;for(leti=0;i<localID.length;i++){if(!targetIter){returnnull;}targetIter=targetIter[localID[i]];}target=targetIter;returntarget;})JS";
    constexpr const char* OVERRIDES = R"JS(functionapplyTargetOverrides(node){var_node$prefab2;consttargetOverrides=(_node$prefab2=node.prefab)==null?void0:_node$prefab2.targetOverrides;if(targetOverrides){for(leti=0;i<targetOverrides.length;i++){var_targetAsNode$prefab;consttargetOverride=targetOverrides[i];letsource=targetOverride.source;constsourceInfo=targetOverride.sourceInfo;if(sourceInfo){var_src$prefab;constsrc=targetOverride.source;constsourceInstance=src==null?void0:(_src$prefab=src.prefab)==null?void0:_src$prefab.instance;if(sourceInstance&&sourceInstance.targetMap){source=getTarget(sourceInfo.localID,sourceInstance.targetMap);}}if(!source){continue;}lettarget=null;consttargetInfo=targetOverride.targetInfo;if(!targetInfo){continue;}consttargetAsNode=targetOverride.target;consttargetInstance=targetAsNode==null?void0:(_targetAsNode$prefab=targetAsNode.prefab)==null?void0:_targetAsNode$prefab.instance;if(!targetInstance||!targetInstance.targetMap){continue;}target=getTarget(targetInfo.localID,targetInstance.targetMap);if(!target){continue;}constpropertyPath=targetOverride.propertyPath.slice();lettargetPropOwner=source;if(propertyPath.length>0){consttargetPropName=propertyPath.pop();if(!targetPropName){return;}for(leti=0;i<propertyPath.length;i++){constpropName=propertyPath[i];targetPropOwner=targetPropOwner[propName];if(!targetPropOwner){break;}}if(!targetPropOwner){continue;}targetPropOwner[targetPropName]=target;}}}})JS";
    Value transactionalAssembly;
    if (!get(setup, "transactionalAssembly", transactionalAssembly)) return false;
    if (!transactionalAssembly->IsTrue()) {
        Value utilities, lookup, overrides;
        if (!get(setup, "utils", utilities) || !get(utilities, "getTarget", lookup) || !get(utilities, "applyTargetOverrides", overrides)) return false;
        if (sourceMatches(lookup, TARGET, true, "src/cocos-js/cc.js", true) && sourceMatches(overrides, OVERRIDES, true, "src/cocos-js/cc.js", true) && lookup.As<v8::Function>()->ScriptId() == overrides.As<v8::Function>()->ScriptId() && !tagMethod(overrides, PREFAB_TARGET_OVERRIDES, {setup})) return false;
        if (!configurePrefabExpansion(setup) || !publishPrefabUtilities(setup)) return false;
    }
    const struct {
        const char* name;
        Method kind;
        int length;
    } methods[]{
        {"validate", PREFAB_VALIDATE, 0}, {"createNode", PREFAB_CREATE_NODE, 1}, {"compileCreateFunction", PREFAB_COMPILE, 0}, {"_doInstantiate", PREFAB_DO_INSTANTIATE, 1}, {"_instantiate", PREFAB_INSTANTIATE, 0}, {"initDefault", PREFAB_INIT_DEFAULT, 1}, {"onLoaded", PREFAB_ON_LOADED, 0}};
    for (const auto& entry : methods) {
        if (transactionalAssembly->IsTrue() && entry.kind == PREFAB_ON_LOADED) continue;
        Value descriptor;
        if (!get(snapshot, entry.name, descriptor) || !descriptor->IsObject() || !defineProperty(prototype, key(entry.name), descriptor.As<v8::Object>()) ||
            !installMember(proto, snapshot.As<v8::Object>(), entry.name, entry.kind, entry.length, false, NO_SETTER, {setup}, true, true)) return false;
    }
    if (!installMember(proto, backend.As<v8::Object>(), "data", PREFAB_DATA_GET, 0, true, PREFAB_DATA_SET, {setup}, false, true) ||
        !makeMethod(PREFAB_CTOR, "_ctor", 0, {setup}, method) || !proto->DefineOwnProperty(context(), key("_ctor"), method, v8::None).FromMaybe(false)) return false;
    const auto properties = v8::Object::New(isolate());
    if (!describeAccessor(properties, "_instantiatedTimes", PREFAB_COUNT_GET, PREFAB_COUNT_SET, {setup}, true) || !defineProperties(prototype, properties)) return false;
    Value declaration;
    if (!get(setup, "declaration", declaration)) return false;
    for (const char* name : {"OptimizationPolicy", "OptimizationPolicyThreshold", "_utils"}) {
        if (!(std::string(name) == "_utils" ? get(setup, "utils", value) : get(declaration, name, value)) || !type.As<v8::Object>()->DefineOwnProperty(context(), key(name), value, std::string(name) == "_utils" ? v8::DontEnum : v8::None).FromMaybe(false)) return false;
    }
    if (!prefabInstalled) {
        se::ScriptEngine::getInstance()->addBeforeCleanupHook([] {
            cc::Prefab::setDataChangedCallback(nullptr);
            cc::Prefab::setScriptRuntime(nullptr);
            prefabInstalled = false;
        });
    }
    prefabInstalled = true;
    if (!rememberPrefabCloneDefaults(setup)) return false;
    cc::Prefab::setDataChangedCallback(invalidatePrefabData);
    cc::Prefab::setScriptRuntime(&nativePrefabRuntime);
    const auto handler = v8::Object::New(isolate());
    Value apply, construct, binding;
    v8::Local<v8::Proxy> proxy;
    if (!makePrefabApply(apply) || !makeMethod(PREFAB_CONSTRUCT, "construct", 3, {setup}, construct) ||
        !handler->CreateDataProperty(context(), key("apply"), apply).FromMaybe(false) || !handler->CreateDataProperty(context(), key("construct"), construct).FromMaybe(false) ||
        !v8::Proxy::New(context(), type.As<v8::Object>(), handler).ToLocal(&proxy) || !get(context()->Global(), "jsb", binding) || !set(binding, "Prefab", proxy) ||
        !proto->DefineOwnProperty(context(), key("constructor"), proxy, v8::DontEnum).FromMaybe(false)) return false;
    response = proxy;
    return true;
}

bool cc::bindings::scene_asset_compat::dispatchPrefab(Method kind, Object data, Value receiver,
                                                      const Arguments& arguments, Value& result) {
    return prefabCall(kind, data, receiver, arguments, result);
}
#endif
