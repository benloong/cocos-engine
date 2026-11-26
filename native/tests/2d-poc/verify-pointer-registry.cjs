'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output, 'expected result-directory acceptance.json');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'pointer-registry-' + name + '.json'), 'utf8'));
const engineJS = hash(path.join(directory, 'pointer-registry-data/src/cocos-js/cc.js'));
const snapshot = (name, ordinary = false) => path.join(directory, 'pointer-registry-' + (ordinary ? 'release-' : 'signed-') + name);
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(path.join(snapshot(name), 'native-2d-m6-gpu.exe'))]));
const functional = Object.fromEntries(['ON', 'OFF', 'before', 'legacy-before'].map(name => [name, read('functional-' + name)]));
for (const [name, value] of Object.entries(functional)) {
    assert.equal(value.player, name === 'before' || name === 'legacy-before'
        ? hash(path.join(directory, 'input-pump-signed-' + (name === 'before' ? 'ON' : 'OFF') + '/native-2d-m6-gpu.exe')) : players[name]);
    assert.equal(value.fixture, hash('native/tests/2d-poc/pointer-registry-fixture.js')); assert.equal(value.engineJS, engineJS);
    assert.deepEqual({ ...value.samples[0].cases, gc: undefined }, { ...functional.ON.samples[0].cases, gc: undefined });
}
assert.equal(functional.before.samples[0].cases.gc, true);
assert.equal(functional.OFF.samples[0].cases.gc, false); assert.equal(functional['legacy-before'].samples[0].cases.gc, false);
assert.equal(functional.ON.samples.length, 2); assert.deepEqual(functional.ON.samples[0], functional.ON.samples[1]);
assert.equal(functional.ON.samples[0].cases.gc, true); assert.equal(functional.ON.samples[0].cases.mutableID, true);
assert.deepEqual(functional.ON.samples[0].cases.inactive, ['inactive0', 'inactive1', 'inactive2']);
const execution = read('execution'); assert.equal(execution.player, players.ON); assert.equal(execution.engineJS, engineJS);
assert.deepEqual(execution.entries, { min: 0, max: 0 }); assert.deepEqual(execution.executionCoverage.functionInvocations, { min: 0, max: 0 });
assert.equal(execution.samples.length, 60); assert.equal(execution.after.length, 10);
for (const frame of [...execution.samples, ...execution.after]) for (const field of ['end', 'gap']) {
    assert.equal(frame[field].v8Entries, 0); assert.deepEqual(frame[field].executedFunctions, []);
}
const operations = read('operations'); assert.equal(operations.player, players.ON); assert.equal(operations.engineJS, engineJS);
assert.equal(operations.zeroJsGate, true); assert.equal(operations.zeroApiEntryGate, true); assert.equal(operations.records.length, 26);
for (const record of operations.records) assert.deepEqual(record.scripts, []);
const cameras = {};
for (const [name, component, director] of [['ON', 'ON', 'ON'], ['OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF']]) {
    const value = read('camera-' + name); cameras[name] = value;
    assert.equal(value.player, players[name]); assert.equal(value.engineJS, engineJS);
    const cache = fs.readFileSync(path.join(snapshot(name), 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release$/m);
    assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '$', 'm'));
    assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
}
for (const value of Object.values(cameras)) {
    for (const sample of value.ui) for (const field of ['full', 'faded', 'sorting']) assert.deepEqual(sample[field], cameras.OFF.ui[0][field]);
    for (const field of ['renderers', 'composite', 'cameraCanvas']) for (const sample of value[field]) assert.deepEqual(sample, cameras.OFF[field][0]);
}
const regressions = {};
for (const name of ['widgets-ON', 'driver', 'events', 'transforms', 'input-frame']) {
    const value = read(name); assert.equal(value.player, players.ON); assert.equal(value.engineJS, engineJS);
    regressions[name] = name.startsWith('widgets') ? { ...value, numeric: undefined,
        numericSHA256: crypto.createHash('sha256').update(JSON.stringify(value.numeric)).digest('hex') } : value;
}
const previousBundle = read('previous-bundle'); assert.equal(previousBundle.player, players.ON);
assert.equal(previousBundle.engineJS, hash(path.join(directory, 'input-pump-data/src/cocos-js/cc.js')));
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(path.join(snapshot(name, true), 'native-2d-m6-gpu.exe')));
    const cache = fs.readFileSync(path.join(snapshot(name, true), 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
}
const parity = read('parity'); assert.equal(parity.numericCases, 1152); assert.equal(parity.maximumRelativeError, 0);
const logs = { pointer: ['core.log', /NATIVE_POINTER_DISPATCHER_OK/], events: ['unit.log', /NATIVE_RUNTIME_EVENTS_OK/],
    widget: ['widget-core.log', /WIDGET_CORE_OK/], smoke: ['smoke.log', /native 2D PoC: PASS/], tsc: ['tsc.log', /TSC_OK/],
    jest: ['jest.log', /Tests:\s+54 passed/], web: ['web.log', /M6_GPU_ENGINE_READY/] };
for (const [file, pattern] of Object.values(logs)) assert.match(fs.readFileSync(path.join(directory, 'pointer-registry-' + file), 'utf8'), pattern);
const sources = ['cocos/2d/event/index.jsb.ts', 'native/CMakeLists.txt', 'native/cocos/core/Director.h', 'native/cocos/core/Director.cpp',
    'native/cocos/core/input/PointerEventDispatcher.h', 'native/cocos/core/input/PointerEventDispatcher.cpp', 'native/cocos/core/scene-graph/Node.cpp',
    'native/cocos/core/scene-graph/NodeEventProcessor.h', 'native/cocos/core/scene-graph/NodeEventProcessor.cpp',
    'native/cocos/bindings/manual/jsb_scene_manual.cpp', 'native/cocos/bindings/manual/jsb_pointer_dispatcher.h', 'native/cocos/bindings/manual/jsb_pointer_dispatcher.cpp',
    'native/tests/2d-poc/native/CMakeLists.txt', 'native/tests/2d-poc/test-pointer-dispatcher.cpp', 'native/tests/2d-poc/pointer-registry-fixture.js',
    'native/tests/2d-poc/run-pointer-registry.cjs', 'native/tests/2d-poc/verify-pointer-registry.cjs'];
const report = { date: '2026-11-27', parent: 'ff8783a9d0', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'native registry and dispatch decisions verified; production node handlers and pointer payload state still use TS adapters',
    registryGate: true, nativeNodeUnregisterGate: true, emptySteadyGate: true, nativePointerGCGate: true, legacyOFFPointerGCGate: false, fullNativePointerHandlersGate: false,
    fullNativePointerStateGate: false, fullInputGate: false, fullW3Gate: false, wholeFrameGate: false,
    diagnosticOnly: true, performanceComparable: false, engineJS, sourceHashes: Object.fromEntries(sources.map(file => [file, hash(file)])),
    functional, execution, operations, cameras, regressions, previousBundle, rollback, parity,
    logs: Object.fromEntries(Object.entries(logs).map(([name, [file]]) => [name, { file: 'pointer-registry-' + file, sha256: hash(path.join(directory, 'pointer-registry-' + file)) }])),
    limitations: ['script adapter still invokes TS node mouse/touch handlers, camera priority query, cancellation and Touch.getID',
        'full legacy OFF retains detached Node/UITransform after listener removal in both previous and current players; its GC gate is not passed',
        'script eligibility flags, dispatching Touch and claimedTouchIdList remain in existing JS processor storage',
        'registry fixture substitutes the hit-test hook; it does not prove the default hit-test path is native',
        'native comparator defines separate valid root ordering and normalizes adapter NaN priority to zero; legacy cross-root comparator could fail to terminate',
        'no pointer performance timing claim', 'platform input frontend, internal controls, window routing and remaining lifecycle/resource/platform gates pending'],
    next: 'native default node pointer handler, native touch/hover/claim state with JSB views and user overrides, then native platform payloads and built-in controls' };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n'); console.log('NATIVE_POINTER_REGISTRY_VERIFIED', output);
