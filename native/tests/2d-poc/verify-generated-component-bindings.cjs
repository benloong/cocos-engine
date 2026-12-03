'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const [build, nativeResults, webResults, previousSurface, currentSurface] = process.argv.slice(2);
assert.ok(build && nativeResults && webResults, 'Expected a player build directory, Native results.json and Web results.json');
const auto = path.join(build, 'generated/cocos/bindings/auto');
const generated = fs.readFileSync(path.join(auto, 'jsb_2d_auto.cpp'), 'utf8');
const scene = fs.readFileSync(path.join(auto, 'jsb_scene_auto.cpp'), 'utf8');
const sha256 = data => createHash('sha256').update(data).digest('hex');
// The normal se entry points and JSB conversions select their backend internally.
const backendAccess = /\b(?:v8::|SCRIPT_ENGINE_(?:TYPE|V8|JSVM|NAPI|SM)|_getJSObject\s*\(|napi_\w+|OH_JSVM_\w+)|bindings\/jswrapper\/(?:v8|jsvm(?:-v8-backend)?|napi|sm)\//;
for (const unit of ['2d', 'scene']) {
    const prefix = path.join(auto, 'jsb_' + unit + '_auto');
    assert.doesNotMatch(fs.readFileSync(prefix + '.h', 'utf8'), backendAccess, prefix + '.h');
    assert.doesNotMatch(unit === '2d' ? generated : scene, backendAccess, prefix + '.cpp');
    const rules = path.join(__dirname, '../../tools/swig-config', unit + '.i');
    assert.doesNotMatch(fs.readFileSync(rules, 'utf8'), backendAccess, rules);
}
for (const unit of ['NativeComponentQuery.h', 'NativeComponentQuery.cpp', 'NativeScriptComponentConstructor.h',
    'NativeScriptComponentConstructor.cpp', 'NativeSpriteConstructor.h', 'NativeSpriteConstructor.cpp',
    'NativeComponentFlags.h', 'NativeComponentFlags.cpp', 'NativeComponentMount.h', 'NativeComponentMount.cpp',
    'NativeComponentCleanup.h', 'NativeComponentCleanup.cpp', 'ScriptValueSlots.h']) {
    const source = path.join(__dirname, '../../cocos/bindings/manual', unit);
    assert.doesNotMatch(fs.readFileSync(source, 'utf8'), backendAccess, source);
}

function registration(type) {
    const start = generated.indexOf('bool js_register_cc_' + type + '(se::Object* obj) {');
    assert.notEqual(start, -1, type);
    const end = generated.indexOf('\n}', start);
    assert.ok(end > start, type);
    return generated.slice(start, end);
}

const component = registration('Component');
for (const [name, parent] of [['Component', 'CCObject'], ['UIRenderer', 'Component'], ['Sprite', 'UIRenderer']]) {
    assert.ok(registration(name).includes(`se::Class::create("${name}", obj, __jsb_cc_${parent}_proto,`), name);
}
const methods = [...component.matchAll(/cls->define(?:Static)?(?:Function|Property)\("([^"]+)"/g)]
    .map(match => match[1]).sort();
const manualScene = fs.readFileSync(path.join(__dirname, '../../cocos/bindings/manual/jsb_scene_manual.cpp'), 'utf8');
for (const name of ['getNode', 'isEnabled', 'setEnabled']) {
    assert.ok(component.includes('_SE(js_cc_Component_' + name + ')'), name);
    assert.doesNotMatch(manualScene, new RegExp('register_native_node_runtime_method\\([^,]+,\\s*"' + name + '"'));
}
assert.deepEqual(methods, ['__isJSB', '_onPreDestroy', 'getNode', 'getTypeId', 'isEnabled',
    'onAttach', 'onDetach', 'onDisable', 'onEnable', 'onNodeDestroyed', 'setEnabled', 'setNode'].sort());
assert.match(generated, /new cc::Sprite\(\)/);
assert.ok(!generated.includes('constructManagedComponent<cc::Sprite>'));
assert.ok(!generated.includes('js_register_cc_ScriptComponent('));
assert.ok(!scene.includes('js_cc_Node_attachComponent('));
assert.ok(!scene.includes('js_cc_Node_setComponentAddedCallback('));
assert.match(scene, /cls->defineStaticFunction\("_createScriptComponent",/);
assert.match(scene, /return cc::bindings::constructScriptComponent\(/);
assert.match(scene, /cls->defineStaticFunction\("_componentBindingInfo",/);
assert.match(scene, /cls->defineStaticFunction\("_componentFlags",/);
assert.match(scene, /return cc::bindings::componentFlags\(s\);/);
assert.match(scene, /return cc::bindings::getComponentBindingInfo\(s.args\(\)\[0\], s.rval\(\)\);/);
assert.match(scene, /cls->defineStaticFunction\("_findComponents",/);
assert.match(scene, /return cc::bindings::findComponentsInView\(/);
assert.match(scene, /cls->defineStaticFunction\("_findChildComponents",/);
assert.match(scene, /return cc::bindings::findComponentsInChildren\(/);
for (const first of ['true', 'false']) {
    assert.ok(scene.includes('return cc::bindings::queryNodeComponents(s.args()[0], ' + first + ', arg2,'));
}
assert.match(scene, /cls->defineFunction\("_readComponents",/);
assert.match(scene, /cls->defineFunction\("_mountComponent",/);
assert.match(scene, /cls->defineFunction\("_unmountComponent",/);
assert.match(scene, /cc::Component::create<cc::ScriptComponent>\(classId, 0, order\)/);
assert.match(scene, /native_ptr_to_seval\(result, __jsb_cc_Component_class, &s\.rval\(\)\);\s+result->release\(\);\s+if \(!wrapped\) return false;/);
assert.ok(!scene.includes('js_register_cc_ScriptComponent('));

const native = JSON.parse(fs.readFileSync(nativeResults));
const web = JSON.parse(fs.readFileSync(webResults));
assert.ok(native.completed && web.completed && !native.executionFailed && !web.executionFailed);
assert.equal(native.fixture.sha256, web.fixture.sha256);
const observed = (report, name) => {
    const row = report.cases.find(item => item.case === name);
    assert.equal(row?.status, 'observed', name);
    return row;
};
const mixed = observed(native, 'generated-component-lifecycle');
const reference = observed(web, mixed.case);
assert.equal(mixed.process.exitCode, 0);
assert.deepEqual(mixed.trace, reference.trace);
assert.deepEqual(mixed.states, reference.states);
assert.deepEqual(mixed.states, { sprite: true, user: true, owner: true, slots: ['sprite', 'user'], retired: true });
const construction = observed(native, 'generated-native-construction');
assert.equal(construction.process.exitCode, 0);
assert.deepEqual(construction.states, { detached: true, unique: true, same: true,
    directSubclassRejected: true, mountSubclassRejected: true });
const scriptConstruction = observed(native, 'generated-script-construction');
assert.deepEqual(scriptConstruction.trace, [
    ['construct', true, 0], ['constructor', true, 0],
    ['construct', true, 0], ['constructor', true, 0],
]);
assert.deepEqual(scriptConstruction.states, { original: true, afterFailure: 0, owner: true, same: true });
const instanceCheck = observed(native, 'generated-component-instance-check');
assert.equal(instanceCheck.process.exitCode, 0);
for (const [type, count] of [['sprite', 1], ['user', 0]]) {
    assert.deepEqual(instanceCheck.states[type], { thrown: true, rejected: true, afterThrow: count, afterReject: count, mounted: true });
    assert.deepEqual(instanceCheck.trace.filter(entry => entry[0] === type), [
        [type, 'get'], [type, 'throw', true, 1, true],
        [type, 'get'], [type, 'reject', true, 1, true],
        [type, 'get'], [type, 'retry', true, 1, true],
    ]);
}
let surface;
if (previousSurface || currentSurface) {
    const readSurface = file => {
        const report = JSON.parse(fs.readFileSync(file));
        assert.ok(report.completed && !report.executionFailed);
        const sample = observed(report, 'node-query-surface');
        const log = fs.readFileSync(sample.process.log, 'utf8');
        const keys = [...log.matchAll(/R3_NODE_PROPERTY (\[[^\r\n]*\])/g)].map(match => JSON.parse(match[1]));
        assert.ok(keys.some(([scope, key]) => scope === 'prototype' && key === 'getComponent'));
        return { keys, states: sample.states };
    };
    const before = readSurface(previousSurface);
    const after = readSurface(currentSurface);
    assert.deepEqual(after, before);
    surface = { properties: after.keys.length, keysSHA256: sha256(JSON.stringify(after.keys)), states: after.states };
}
console.log(JSON.stringify({
    source: native.sourceCommit, player: native.player.sha256, nativeSdk: native.engine.sha256, webSdk: web.engine.sha256,
    fixture: native.fixture.sha256, generated2d: sha256(generated), generatedScene: sha256(scene),
    methods, trace: mixed.trace, mixed: mixed.states, construction: construction.states,
    scriptConstruction: scriptConstruction.states, instanceCheck: instanceCheck.states, surface,
}, null, 2));
