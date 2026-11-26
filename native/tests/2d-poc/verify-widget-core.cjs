'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const [directory, output] = process.argv.slice(2);
assert.ok(directory && output, 'expected results-directory acceptance.json');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const core = read('widget-core-parity.json');
assert.equal(core.numericCases, 1152); assert.equal(core.maximumRelativeError, 0);
for (const field of ['noVM', 'lifecycle', 'mutableIteration', 'typedEventMutation', 'managerHooksAndReentry', 'conversion']) assert.equal(core.nativeUnit[field], true);
assert.equal(core.hashes.nativeLog, hash(path.join(directory, 'widget-core-unit.log')));
assert.equal(core.hashes.widgetCPP, hash('native/cocos/2d/framework/Widget.cpp'));
assert.equal(core.hashes.widgetManagerCPP, hash('native/cocos/2d/framework/WidgetManager.cpp'));
assert.equal(core.hashes.widgetTS, hash('cocos/ui/widget.ts'));
assert.equal(core.hashes.widgetManagerTS, hash('cocos/ui/widget-manager.ts'));
const profiles = [ ['ON', 'ON', 'ON'], ['OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF'] ];
const cameras = Object.fromEntries(profiles.map(([name]) => [name, read('widget-core-gated-camera-' + name + '.json')]));
const engineJS = hash(path.join(directory, 'data/src/cocos-js/cc.js'));
const generatedScene = path.resolve(directory, '../component-lifecycle-player-release/generated/cocos/bindings/auto/jsb_scene_auto.cpp');
const bindingSource = fs.readFileSync(generatedScene, 'utf8');
const hiddenMethods = ['retainNativeTransformEvents', 'releaseNativeTransformEvents', 'getWidgets'];
for (const method of hiddenMethods) assert.ok(!bindingSource.includes('defineFunction("' + method + '"'), 'internal API exported: ' + method);
const fixtureRoot = 'native/tests/2d-poc/';
for (const [name, component, director] of profiles) {
    const camera = cameras[name];
    const snapshot = path.join(directory, 'widget-core-gated-' + name);
    const cache = fs.readFileSync(path.join(snapshot, 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release$/m);
    assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '$', 'm'));
    assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
    assert.equal(camera.player, hash(path.join(snapshot, 'native-2d-m6-gpu.exe')));
    assert.equal(camera.engineJS, engineJS);
    for (const [field, file] of [['uiFixture', 'component-ui-fixture.js'], ['cameraFixture', 'component-camera-canvas-fixture.js'],
        ['rendererFixture', 'component-renderer-fixture.js'], ['compositeFixture', 'component-composite-fixture.js']]) assert.equal(camera[field], hash(fixtureRoot + file));
    assert.equal(camera.ui.length, component === 'ON' ? 2 : 1);
    for (const sample of camera.ui) for (const field of ['full', 'faded', 'sorting']) assert.deepEqual(sample[field], cameras.OFF.ui[0][field]);
    for (const field of ['renderers', 'composite', 'cameraCanvas']) {
        assert.equal(camera[field].length, component === 'ON' ? 2 : 1);
        for (const sample of camera[field]) assert.deepEqual(sample, cameras.OFF[field][0]);
    }
}
const coverage = {};
for (const [name, entries, invocations] of [['ON', 2, 19], ['OFF', 1, 54]]) {
    const sample = read('widget-core-gated-execution-' + name + '.json');
    assert.equal(sample.player, cameras[name].player); assert.equal(sample.engineJS, engineJS);
    assert.equal(sample.fixture, hash(fixtureRoot + 'native-frame-sample-fixture.js'));
    assert.deepEqual(sample.entries, { min: entries, max: entries });
    assert.deepEqual(sample.executionCoverage.functionInvocations, { min: invocations, max: invocations });
    assert.equal(sample.samples.length, 60); assert.equal(sample.after.length, 10);
    for (const frame of [...sample.samples, ...sample.after]) {
        assert.equal(frame.gap.v8Entries, 0); assert.deepEqual(frame.gap.executedFunctions, []);
    }
    coverage[name] = { player: sample.player, entries: sample.entries, coverage: sample.executionCoverage,
        steadyFrames: sample.samples.map(frame => frame.id), afterFrames: sample.after.map(frame => frame.id), gapExecution: 0 };
}
const driver = read('widget-core-gated-driver-ON.json');
assert.equal(driver.player, cameras.ON.player); assert.equal(driver.native, true); assert.equal(driver.javascriptTicks, 0);
const transforms = Object.fromEntries(['ON', 'OFF'].map(name => [name, read('widget-core-gated-transforms-' + name + '.json')]));
for (const [name, sample] of Object.entries(transforms)) {
    assert.equal(sample.player, cameras[name].player); assert.equal(sample.engineJS, engineJS);
    assert.equal(sample.fixture, hash(fixtureRoot + 'native-node-transforms-fixture.js'));
    assert.equal(sample.native, name === 'ON');
    assert.deepEqual(sample.callbackPositions, [[7, 8, 9], [2, 3, 4], [2, 3, 4], [7, 8, 9]]);
}
const rollback = read('widget-core-gated-release-rollback.json');
assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
for (const name of ['ON', 'OFF']) {
    const snapshot = path.join(directory, 'widget-core-gated-release-' + name);
    assert.equal(rollback.players[name], hash(path.join(snapshot, 'native-2d-m6-gpu.exe')));
    const cache = fs.readFileSync(path.join(snapshot, 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
}
const logs = { unit: 'widget-runtime-events.log', smoke: 'widget-native-smoke.log' };
assert.match(fs.readFileSync(path.join(directory, logs.unit), 'utf8'), /NATIVE_RUNTIME_EVENTS_OK/);
assert.match(fs.readFileSync(path.join(directory, logs.smoke), 'utf8'), /native 2D PoC: PASS/);
const sourceFiles = ['native/CMakeLists.txt', 'native/cocos/2d/framework/Widget.h', 'native/cocos/2d/framework/Widget.cpp',
    'native/cocos/2d/framework/WidgetManager.h', 'native/cocos/2d/framework/WidgetManager.cpp', 'native/cocos/2d/framework/UIComponentType.h',
    'native/cocos/core/Director.h', 'native/cocos/core/Director.cpp', 'native/cocos/core/scene-graph/Node.h', 'native/cocos/core/scene-graph/Node.cpp',
    'native/cocos/core/event/EventTarget.h', 'native/tools/swig-config/scene.i', fixtureRoot + 'native/CMakeLists.txt', fixtureRoot + 'test-widget-core.cpp',
    fixtureRoot + 'compare-widget-core.cjs', fixtureRoot + 'verify-widget-core.cjs'];
const report = { date: '2026-11-26', parent: 'b9f4bb6ab6', platform: 'Windows MSVC x64 / V8 / Release',
    scope: 'W1 C++ Widget object model, alignment and manager; frontend still uses TS Widget',
    status: 'C++ core and compatibility regressions verified; JSB, platform resize ownership and native Widget operation coverage pending',
    constraints: { webChanged: false, cppSerialization: false, newSmartPointers: false, directorDefault: 'OFF' },
    sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])), core,
    engineJS, cameras, transforms, driver, coverage, rollback,
    internalBindingSurface: { hiddenMethods, generatedSceneSHA256: hash(generatedScene) },
    regressionLogs: Object.fromEntries(Object.entries(logs).map(([key, file]) => [key, { file, sha256: hash(path.join(directory, file)) }])),
    nextGates: ['native Widget direct binding and serializable JSB shell', 'precision and callback-visible script views',
        'real native Widget operation intervals with zero JS', 'platform resize/Canvas/Camera ordering', 'whole-frame input and remaining module migration'] };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log('WIDGET_CORE_ACCEPTANCE_OK', output);
