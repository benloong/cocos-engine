'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output, 'expected result-directory acceptance.json');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'node-touch-' + name + '.json'), 'utf8'));
const engineJS = hash(path.join(directory, 'node-touch-data/src/cocos-js/cc.js'));
const snapshot = (name, ordinary = false) => path.join(directory, 'node-touch-' + (ordinary ? 'release-' : 'signed-') + name);
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(path.join(snapshot(name), 'native-2d-m6-gpu.exe'))]));
const functional = Object.fromEntries(['ON', 'OFF', 'components-only', 'before'].map(name => [name, read('state-' + name)]));
for (const [name, value] of Object.entries(functional)) {
    assert.equal(value.player, name === 'before' ? hash(path.join(directory, 'touch-state-signed-ON/native-2d-m6-gpu.exe')) : players[name]);
    assert.equal(value.engineJS, engineJS); assert.equal(value.fixture, hash('native/tests/2d-poc/node-touch-state-fixture.js'));
    assert.deepEqual(value.samples[0].cases, functional.ON.samples[0].cases);
}
assert.equal(functional.ON.samples.length, 2); assert.deepEqual(functional.ON.samples[0], functional.ON.samples[1]);
for (const sample of functional.ON.samples) {
    assert.equal(sample.native, true); assert.deepEqual(sample.counts, Array(6).fill(0)); assert.equal(sample.gc, true); assert.equal(sample.coldGC, true);
}
assert.equal(functional.ON.records.length, 12); for (const record of functional.ON.records) assert.deepEqual(record.scripts, []);
const registry = Object.fromEntries(['ON', 'OFF'].map(name => [name, read('registry-' + name)]));
for (const [name, value] of Object.entries(registry)) {
    assert.equal(value.player, players[name]); assert.equal(value.engineJS, engineJS);
    assert.equal(value.fixture, hash('native/tests/2d-poc/pointer-registry-fixture.js'));
    assert.deepEqual({ ...value.samples[0].cases, gc: undefined }, { ...registry.ON.samples[0].cases, gc: undefined });
}
assert.equal(registry.ON.samples[0].cases.gc, true); assert.equal(registry.OFF.samples[0].cases.gc, false);
const touch = read('touch-model'); assert.equal(touch.player, players.ON); assert.equal(touch.engineJS, engineJS);
assert.equal(touch.fixture, hash('native/tests/2d-poc/touch-state-fixture.js')); assert.equal(touch.samples.length, 2);
for (const sample of touch.samples) assert.equal(sample.coreEntries, 0);
assert.equal(touch.records.length, 2); for (const record of touch.records) assert.deepEqual(record.scripts, []);
const mouse = read('mouse'); assert.equal(mouse.player, players.ON); assert.equal(mouse.engineJS, engineJS);
assert.equal(mouse.fixture, hash('native/tests/2d-poc/node-mouse-fixture.js')); assert.equal(mouse.samples.length, 2);
for (const name of ['miss', 'masked', 'blocked', 'windowEnter', 'cleanup']) {
    for (const sample of mouse.samples) assert.equal(sample.counts[name], 0);
    const records = mouse.records.filter(record => record.operation === name); assert.equal(records.length, 2);
    for (const record of records) assert.deepEqual(record.scripts, []);
}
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
assert.equal(previousBundle.engineJS, hash(path.join(directory, 'touch-state-data/src/cocos-js/cc.js')));
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(path.join(snapshot(name, true), 'native-2d-m6-gpu.exe')));
    const cache = fs.readFileSync(path.join(snapshot(name, true), 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
}
const parity = read('parity'); assert.equal(parity.numericCases, 1152); assert.equal(parity.maximumRelativeError, 0);
const logs = { claims: ['claims-core.log', /NATIVE_TOUCH_CLAIMS_OK noVM=true/], touch: ['touch-core.log', /NATIVE_TOUCH_STATE_OK noVM=true/],
    mouse: ['node-pointer-core.log', /NATIVE_NODE_POINTER_OK noVM=true/], pointer: ['registry-core.log', /NATIVE_POINTER_DISPATCHER_OK/],
    events: ['unit.log', /NATIVE_RUNTIME_EVENTS_OK/], widget: ['widget-core.log', /WIDGET_CORE_OK/], smoke: ['smoke.log', /native 2D PoC: PASS/],
    tsc: ['tsc.log', /TSC_OK/], jest: ['jest.log', /Tests:\s+54 passed/], web: ['web.log', /M6_GPU_ENGINE_READY/] };
for (const [file, pattern] of Object.values(logs)) assert.match(fs.readFileSync(path.join(directory, 'node-touch-' + file), 'utf8'), pattern);
const changed = execFileSync('git', ['diff', '--name-only', 'e858a7c00e', '--', 'cocos'], { encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean);
for (const file of changed) assert.ok(file.endsWith('.jsb.ts'), 'Web implementation changed: ' + file);
const sources = ['cocos/scene-graph/node.jsb.ts', 'native/CMakeLists.txt', 'native/cocos/core/input/TouchClaims.h', 'native/cocos/core/input/TouchClaims.cpp',
    'native/cocos/core/input/NodePointerProcessor.h', 'native/cocos/core/input/NodePointerProcessor.cpp',
    'native/cocos/core/scene-graph/NodeEventProcessor.h', 'native/cocos/core/scene-graph/NodeEventProcessor.cpp',
    'native/cocos/bindings/manual/jsb_pointer_touch_state.h', 'native/cocos/bindings/manual/jsb_pointer_touch_state.cpp',
    'native/cocos/bindings/manual/jsb_pointer_dispatcher.cpp', 'native/cocos/bindings/utils/BindingUtils.cpp',
    'native/tests/2d-poc/component-perf-probe.h', 'native/tests/2d-poc/native/CMakeLists.txt', 'native/tests/2d-poc/test-touch-claims.cpp',
    'native/tests/2d-poc/node-touch-state-fixture.js', 'native/tests/2d-poc/run-node-touch-state.cjs', 'native/tests/2d-poc/verify-node-touch-state.cjs'];
const report = { date: '2026-11-27', parent: 'e858a7c00e', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'default node claims, active touch and touch eligibility are native; default touch handlers/cancellation and event frontend remain pending',
    nativeDefaultClaimsGate: true, nativeActiveTouchStorageGate: true, claimsWithoutVMGate: true, stateCoreZeroJsGate: true, stateCoreZeroApiGate: true,
    vmTouchStateResetGate: true, retainedNodeSharedBufferVMGate: true, emptySteadyGate: true, nativePointerGCGate: true, legacyOFFPointerGCGate: false,
    fullNativePointerHandlersGate: false, fullNativePointerStateGate: false, fullInputGate: false, fullW3Gate: false, wholeFrameGate: false,
    diagnosticOnly: true, performanceComparable: false, engineJS, sourceHashes: Object.fromEntries(sources.map(file => [file, hash(file)])),
    functional, registry, touch, mouse, execution, operations, cameras, regressions, previousBundle, rollback, parity,
    logs: Object.fromEntries(Object.entries(logs).map(([name, [file]]) => [name, { file: 'node-touch-' + file, sha256: hash(path.join(directory, 'node-touch-' + file)) }])),
    limitations: ['explicit script storage overrides (replacement arrays, descriptors, prototype changes and nonnumeric values) use the existing script adapter',
        'default node touch handlers, touch cancellation, EventTouch construction and the platform frontend still execute TS',
        'mouse eligibility and remaining pointer/event payload state have not all moved to native storage',
        'zero JS/API results apply to the six named native state operations, not complete touch dispatch or real OS messages',
        'retained-node VM test proves state reset, buffer recreation and safe release; it does not prove whole Scene/RenderScene resource teardown',
        'full legacy OFF detached Node/UITransform GC gate remains false; no touch performance timing claim'],
    next: 'C++ default touch handling/cancellation and native EventTouch delivery, then platform payload routing and built-in controls' };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n'); console.log('NATIVE_NODE_TOUCH_STATE_VERIFIED', output);
