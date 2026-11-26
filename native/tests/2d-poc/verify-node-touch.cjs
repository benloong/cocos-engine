'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output, 'expected result-directory acceptance.json');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'touch-handler-' + name + '.json'), 'utf8'));
const engineJS = hash(path.join(directory, 'touch-handler-data/src/cocos-js/cc.js'));
const snapshot = (name, ordinary = false) => path.join(directory, 'touch-handler-' + (ordinary ? 'release-' : 'signed-') + name);
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(path.join(snapshot(name), 'native-2d-m6-gpu.exe'))]));
const checked = (name, player = 'ON', fixture) => {
    const value = read(name); assert.equal(value.player, players[player], name + ' player'); assert.equal(value.engineJS, engineJS, name + ' bundle');
    if (fixture) assert.equal(value.fixture, hash('native/tests/2d-poc/' + fixture + '-fixture.js'), name + ' fixture');
    return value;
};
const functional = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, checked('touch-' + name, name, 'node-touch')]));
const before = read('touch-reference');
assert.equal(before.player, hash(path.join(directory, 'node-touch-signed-OFF/native-2d-m6-gpu.exe')));
assert.equal(before.engineJS, engineJS); assert.equal(before.fixture, hash('native/tests/2d-poc/node-touch-fixture.js'));
for (const value of [...Object.values(functional), before]) assert.deepEqual(value.samples[0].cases, functional.ON.samples[0].cases);
assert.equal(functional.ON.samples.length, 2); assert.deepEqual(functional.ON.samples[0], functional.ON.samples[1]);
const zeroOperations = ['miss', 'nativeOnly', 'cleanupNativeActive', 'cleanupEmpty'];
assert.equal(functional.ON.records.length, Object.keys(functional.ON.samples[0].counts).length * 2);
for (const name of zeroOperations) {
    for (const sample of functional.ON.samples) assert.equal(sample.counts[name], 0);
    const intervals = functional.ON.records.filter(record => record.operation === name); assert.equal(intervals.length, 2);
    for (const record of intervals) assert.deepEqual(record.scripts, []);
}
const mouse = checked('mouse-ON', 'ON', 'node-mouse'); assert.equal(mouse.samples.length, 2);
for (const name of ['miss', 'masked', 'blocked', 'windowEnter', 'cleanup']) for (const sample of mouse.samples) assert.equal(sample.counts[name], 0);
const state = checked('node-state-ON', 'ON', 'node-touch-state');
for (const sample of state.samples) assert.deepEqual(sample.counts, Array(6).fill(0));
for (const record of state.records) assert.deepEqual(record.scripts, []);
const touch = checked('touch-model', 'ON', 'touch-state');
for (const sample of touch.samples) assert.equal(sample.coreEntries, 0);
const registry = Object.fromEntries(['ON', 'OFF'].map(name => [name, checked('registry-' + name, name, 'pointer-registry')]));
assert.equal(registry.ON.samples[0].cases.gc, true); assert.equal(registry.OFF.samples[0].cases.gc, false);
assert.deepEqual({ ...registry.ON.samples[0].cases, gc: undefined }, { ...registry.OFF.samples[0].cases, gc: undefined });
const execution = checked('execution'); assert.equal(execution.samples.length, 60); assert.equal(execution.after.length, 10);
assert.deepEqual(execution.entries, { min: 0, max: 0 }); assert.deepEqual(execution.executionCoverage.functionInvocations, { min: 0, max: 0 });
for (const frame of [...execution.samples, ...execution.after]) for (const phase of ['end', 'gap']) {
    assert.equal(frame[phase].v8Entries, 0); assert.deepEqual(frame[phase].executedFunctions, []);
}
const operations = checked('operations'); assert.equal(operations.zeroJsGate, true); assert.equal(operations.zeroApiEntryGate, true); assert.equal(operations.records.length, 26);
const cameras = {};
for (const [name, component, director] of [['ON', 'ON', 'ON'], ['OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF']]) {
    cameras[name] = checked('camera-' + name, name);
    const cache = fs.readFileSync(path.join(snapshot(name), 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release$/m);
    assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '$', 'm'));
    assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
}
for (const value of Object.values(cameras)) {
    for (const sample of value.ui) for (const field of ['full', 'faded', 'sorting']) assert.deepEqual(sample[field], cameras.OFF.ui[0][field]);
    for (const field of ['renderers', 'composite', 'cameraCanvas']) for (const sample of value[field]) assert.deepEqual(sample, cameras.OFF[field][0]);
}
const regressions = Object.fromEntries(['driver', 'events', 'transforms', 'input-frame'].map(name => [name, checked(name)]));
const previousBundle = read('previous-bundle'); assert.equal(previousBundle.player, players.ON);
assert.equal(previousBundle.engineJS, hash(path.join(directory, 'node-touch-data/src/cocos-js/cc.js')));
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(path.join(snapshot(name, true), 'native-2d-m6-gpu.exe')));
    const cache = fs.readFileSync(path.join(snapshot(name, true), 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
}
const logs = { core: ['novm-core.log', /NATIVE_TOUCH_CLAIMS_OK noVM=true/], pointer: ['novm-pointer.log', /NATIVE_NODE_POINTER_OK noVM=true/],
    tsc: ['tsc.log', /TSC_OK/], jest: ['jest.log', /Tests:\s+54 passed/], web: ['web.log', /M6_GPU_ENGINE_READY/] };
for (const [file, pattern] of Object.values(logs)) assert.match(fs.readFileSync(path.join(directory, 'touch-handler-' + file), 'utf8'), pattern);
const coreLog = fs.readFileSync(path.join(directory, 'touch-handler-novm-core.log'), 'utf8');
for (const marker of ['NATIVE_POINTER_DISPATCHER_OK', 'NATIVE_RUNTIME_EVENTS_OK', 'NATIVE_TOUCH_STATE_OK noVM=true']) assert.ok(coreLog.includes(marker));
const changed = execFileSync('git', ['diff', '--name-only', '11eff7f695', '--', 'cocos'], { encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean);
for (const file of changed) assert.ok(file.endsWith('.jsb.ts'), 'Web implementation changed: ' + file);
const sources = [...changed, ...['core/input/PointerEvent.h', 'core/input/PointerEventDispatcher.cpp', 'core/input/NodePointerProcessor.h',
    'core/input/NodePointerProcessor.cpp', 'core/scene-graph/NodeEventProcessor.h', 'core/scene-graph/NodeEventProcessor.cpp', 'core/scene-graph/Node.cpp',
    'bindings/manual/jsb_node_events.cpp', 'bindings/manual/jsb_node_shell.cpp', 'bindings/manual/jsb_pointer_dispatcher.h',
    'bindings/manual/jsb_pointer_dispatcher.cpp', 'bindings/manual/jsb_touch.h', 'bindings/manual/jsb_touch.cpp'].map(file => 'native/cocos/' + file),
    ...['component-perf-probe.h', 'test-node-pointer.cpp', 'node-touch-fixture.js', 'run-node-touch.cjs', 'verify-node-touch.cjs'].map(file => 'native/tests/2d-poc/' + file)];
const compact = value => ({ ...value, records: value.records?.map(record => ({ ...record, scripts: record.scripts.map(script => ({
    url: script.url, functions: script.functions.map(fn => fn.functionName),
})) })) });
const report = { date: '2026-11-27', parent: '11eff7f695', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'default C++ node touch handlers and cancellation accepted; native-origin input injected by host, platform frontend remains pending',
    defaultTouchHandlersGate: true, nativeTouchCancellationGate: true, touchHandlersWithoutVMGate: true,
    namedZeroJsGate: true, namedZeroApiGate: true, touchWorldScopeGate: true, userOverridesAndErrorOrderGate: true,
    emptySteadyGate: true, nativePointerGCGate: true, legacyOFFPointerGCGate: false,
    fullNativePointerStateGate: false, fullEventTouchBatchPayloadGate: false, platformTouchFrontendGate: false,
    fullInputGate: false, fullW3Gate: false, wholeFrameGate: false, defaultDirectorEnabled: false,
    diagnosticOnly: true, performanceComparable: false, zeroOperations, players, engineJS,
    sourceHashes: Object.fromEntries(sources.map(file => [file, hash(file)])),
    functional: Object.fromEntries(Object.entries(functional).map(([name, value]) => [name, compact(value)])),
    before, mouse: compact(mouse), state: compact(state), touch: compact(touch), registry,
    execution, operations: compact(operations), cameras, regressions, previousBundle: compact(previousBundle), rollback,
    logs: Object.fromEntries(Object.entries(logs).map(([name, [file]]) => [name, { file: 'touch-handler-' + file, sha256: hash(path.join(directory, 'touch-handler-' + file)) }])),
    limitations: ['zero counters apply only to the four named host intervals, not OS messages or a complete frame with input',
        'native-origin regular touch payload is a singleton host probe; platform batching and allTouches are pending',
        'explicit method, payload accessor and cleanup overrides retain script adapters',
        'mouse eligibility and remaining pointer/event state still require migration',
        'full legacy OFF detached Node/UITransform GC remains false; retained-node checks do not prove whole Scene resource teardown'],
    next: 'native platform pointer payloads/window routing, remaining pointer state and built-in controls' };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n'); console.log('NATIVE_NODE_TOUCH_HANDLERS_VERIFIED', output);
