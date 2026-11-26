'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const [directory, output] = process.argv.slice(2);
assert.ok(directory && output, 'expected results-directory acceptance.json');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const digest = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const previous = JSON.parse(fs.readFileSync('docs/acceptance/native-2d-20261126/native-widget-core.json', 'utf8'));
assert.equal(hash('cocos/ui/widget.ts'), previous.core.hashes.widgetTS);
assert.equal(hash('cocos/ui/widget-manager.ts'), previous.core.hashes.widgetManagerTS);
const core = read('widget-binding-final-core-parity.json');
assert.equal(core.numericCases, 1152); assert.equal(core.maximumRelativeError, 0);
assert.equal(core.hashes.widgetCPP, hash('native/cocos/2d/framework/Widget.cpp'));
assert.equal(core.hashes.widgetManagerCPP, hash('native/cocos/2d/framework/WidgetManager.cpp'));
assert.equal(core.hashes.nativeLog, hash(path.join(directory, 'widget-binding-final-core.log')));
const engineJS = hash(path.join(directory, 'widget-binding-data/src/cocos-js/cc.js'));
const profiles = [ ['ON', 'widget-binding-signed-ON', 'ON', 'ON', 'old-reference'],
    ['OFF', 'widget-binding-signed-OFF', 'OFF', 'OFF', 'old-OFF'],
    ['components-only', 'widget-binding-signed-components-only', 'ON', 'OFF', 'old-components-only'] ];
const widgets = {}, cameras = {};
for (const [name, snapshot, components, director, referenceName] of profiles) {
    const current = read('widget-binding-final-widgets-' + name + '.json');
    const old = read('widget-binding-' + referenceName + '.json');
    const camera = read('widget-binding-final-camera-' + name + '.json');
    const player = hash(path.join(directory, snapshot, 'native-2d-m6-gpu.exe'));
    const cache = fs.readFileSync(path.join(directory, snapshot, 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release$/m);
    assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + components + '$', 'm'));
    assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
    assert.equal(current.player, player); assert.equal(camera.player, player);
    assert.equal(current.engineJS, engineJS); assert.equal(camera.engineJS, engineJS);
    assert.equal(current.fixture, hash('native/tests/2d-poc/native-widget-fixture.js'));
    assert.equal(current.fixture, old.fixture);
    assert.equal(current.native, director === 'ON');
    assert.equal(current.vmRuns, director === 'ON' ? 2 : 1);
    assert.equal(current.numericCases, 1152);
    assert.equal(current.retainedView, director === 'ON');
    assert.equal(old.player, previous.cameras[name].player);
    assert.equal(old.engineJS, previous.engineJS);
    const excluded = new Set(['native', 'retainedView', 'player', 'engineJS', 'restarted', 'numericFile', 'vmRuns']);
    for (const field of Object.keys(old)) if (!excluded.has(field)) assert.deepEqual(current[field], old[field], name + ': ' + field);
    const compact = ({ numeric, ...value }) => ({ ...value, numericSHA256: digest(numeric) });
    widgets[name] = { current: compact(current), reference: compact(old), exactNumericParity: true };
    cameras[name] = camera;
}
for (const [name, components] of [['ON', true], ['OFF', false], ['components-only', true]]) {
    const camera = cameras[name];
    assert.equal(camera.ui.length, components ? 2 : 1);
    for (const sample of camera.ui) for (const field of ['full', 'faded', 'sorting']) assert.deepEqual(sample[field], cameras.OFF.ui[0][field]);
    for (const field of ['renderers', 'composite', 'cameraCanvas']) {
        assert.equal(camera[field].length, components ? 2 : 1);
        for (const sample of camera[field]) assert.deepEqual(sample, cameras.OFF[field][0]);
    }
}
const coverage = {};
for (const [name, entries, invocations] of [['ON', 1, 12], ['OFF', 1, 54]]) {
    const sample = read('widget-binding-final-execution-' + name + '.json');
    assert.equal(sample.player, cameras[name].player); assert.equal(sample.engineJS, engineJS);
    assert.deepEqual(sample.entries, { min: entries, max: entries });
    assert.deepEqual(sample.executionCoverage.functionInvocations, { min: invocations, max: invocations });
    assert.equal(sample.samples.length, 60); assert.equal(sample.after.length, 10);
    for (const frame of [...sample.samples, ...sample.after]) {
        assert.equal(frame.gap.v8Entries, 0); assert.deepEqual(frame.gap.executedFunctions, []);
    }
    if (name === 'ON') assert.ok(!sample.executionCoverage.distinctFunctions.some(value => /refreshScene|widget/i.test(value)));
    coverage[name] = { player: sample.player, entries: sample.entries, execution: sample.executionCoverage,
        steady: sample.samples.map(frame => frame.id), after: sample.after.map(frame => frame.id), gapExecution: 0 };
}
const regressions = {};
for (const [name, profile] of [['events-ON', 'ON'], ['transforms-ON', 'ON'], ['transforms-OFF', 'OFF'], ['driver-ON', 'ON']]) {
    const value = read('widget-binding-final-' + name + '.json');
    assert.equal(value.player, cameras[profile].player); assert.equal(value.engineJS, engineJS);
    regressions[name] = value;
}
const rollback = read('widget-binding-release-rollback.json');
assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
for (const name of ['ON', 'OFF']) {
    const snapshot = path.join(directory, 'widget-binding-signed-release-' + name);
    assert.equal(rollback.players[name], hash(path.join(snapshot, 'native-2d-m6-gpu.exe')));
    const cache = fs.readFileSync(path.join(snapshot, 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
}
const logs = { unit: ['widget-binding-unit.log', /NATIVE_RUNTIME_EVENTS_OK/], smoke: ['widget-binding-smoke.log', /native 2D PoC: PASS/],
    tsc: ['widget-binding-final-tsc.log', /TSC_OK/], jest: ['widget-binding-jest.log', /Test Suites: 11 passed/],
    web: ['widget-binding-web.log', /M6_GPU_ENGINE_READY/] };
for (const [file, pattern] of Object.values(logs)) assert.match(fs.readFileSync(path.join(directory, file), 'utf8'), pattern);
assert.match(fs.readFileSync(path.join(directory, logs.jest[0]), 'utf8'), /Tests:\s+54 passed/);
assert.equal(fs.readFileSync('cocos/ui/index.jsb.ts', 'utf8').replace('./widget-manager.jsb', './widget-manager'), fs.readFileSync('cocos/ui/index.ts', 'utf8'));
const sceneBinding = path.resolve(directory, '../component-lifecycle-player-release/generated/cocos/bindings/auto/jsb_scene_auto.cpp');
const bindingSource = fs.readFileSync(sceneBinding, 'utf8');
for (const method of ['retainNativeTransformEvents', 'releaseNativeTransformEvents', 'peekScriptTransformState', 'ensureRuntimeParentSignals', 'ensureRuntimeTransformSignals', 'getWidgets'])
    assert.ok(!bindingSource.includes('defineFunction("' + method + '"'), 'internal Node API exported');
const sources = ['cc.config.json', 'cocos/core/utils/component-class.jsb.ts', 'cocos/scene-graph/node.jsb.ts', 'cocos/scene-graph/node-event-processor.jsb.ts',
    'cocos/ui/index.jsb.ts', 'cocos/ui/widget.jsb.ts', 'cocos/ui/widget-manager.jsb.ts', 'native/tools/swig-config/2d.i', 'native/tools/swig-config/scene.i',
    'native/cocos/core/scene-graph/Node.cpp', 'native/cocos/core/scene-graph/Node.h', 'native/cocos/2d/framework/Widget.h', 'native/cocos/2d/framework/Widget.cpp',
    'native/cocos/2d/framework/UITransform.cpp', 'native/cocos/bindings/jswrapper/v8/HelperMacros.cpp', 'native/cocos/bindings/manual/jsb_scene_manual.cpp',
    'native/cocos/bindings/manual/jsb_node_events.cpp', 'native/tests/2d-poc/native-widget-fixture.js', 'native/tests/2d-poc/run-frame-baseline.cjs',
    'native/tests/2d-poc/test-widget-core.cpp', 'native/tests/2d-poc/compare-widget-core.cjs', 'native/tests/2d-poc/verify-widget-binding.cjs'];
const report = { date: '2026-11-27', parent: 'e89c5dd3f7', platform: 'Windows MSVC x64 / V8 / Release',
    scope: 'W2 native Widget direct binding and manager; W3 native operation intervals and platform resize ownership pending',
    architecture: { class: 'Widget final : Component, one Node-owned component instance, script inheritance rejected',
        shell: 'original declaration metadata adapted by widget.jsb.ts; serialization/deserialization stay in JSB',
        storage: 'explicit references to independent atomic-counted lastPos/lastSize storage; retained views do not root Component',
        precision: 'existing double Node script views are read/published by native alignment; normal Node setter timing unchanged',
        events: 'native and script Widget observers share RuntimeEventTarget ordering/cancellation; targetOff includes native subscriptions',
        manager: 'Cpp AFTER_UPDATE/AFTER_SCENE_LAUNCH listeners installed at original INIT position; JSB adapts view resize notifications',
        fallback: 'component ON/Director OFF and OFF/OFF retain TS Widget; Web implementation unchanged; no new smart pointers or Cpp serialization',
        default: 'CC_NATIVE_DIRECTOR remains OFF' }, sourceHashes: Object.fromEntries(sources.map(file => [file, hash(file)])),
    engineJS, core, widgets, cameras, coverage, regressions, rollback,
    logs: Object.fromEntries(Object.entries(logs).map(([key, [file]]) => [key, { file, sha256: hash(path.join(directory, file)) }])),
    nextGates: ['C++-origin Widget operation intervals with zero actual JS execution', 'real platform window/Canvas/Camera ordering',
        'native input, remaining built-in controls and modules', 'whole-frame platform acceptance'] };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log('WIDGET_BINDING_ACCEPTANCE_OK', output);
