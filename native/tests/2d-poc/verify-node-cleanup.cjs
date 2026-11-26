'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const [directory, output] = process.argv.slice(2);
assert.ok(directory && output, 'expected result-directory acceptance.json');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'node-cleanup-' + name + '.json'), 'utf8'));
const before = read('before'), after = read('after');
const engineJS = hash(path.join(directory, 'node-cleanup-data/src/cocos-js/cc.js'));
assert.equal(before.engineJS, engineJS); assert.equal(after.engineJS, engineJS);
assert.equal(before.fixture, after.fixture); assert.equal(after.fixture, hash('native/tests/2d-poc/widget-native-operations-fixture.js'));
assert.equal(after.probe, hash('native/tests/2d-poc/widget-native-probe.h'));
assert.equal(before.player, hash(path.join(directory, 'node-shell-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(after.player, hash(path.join(directory, 'node-cleanup-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(after.apiCounter, 'scoped inside native operation');
assert.equal(after.runs.length, 2); assert.equal(after.records.length, 26);
assert.equal(after.zeroJsGate, true); assert.equal(after.zeroApiEntryGate, true);
const original = read('original');
assert.equal(original.player, hash(path.join(directory, 'node-input-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(original.engineJS, engineJS); assert.equal(original.fixture, after.fixture);
assert.deepEqual(after.runs[0].cleanup, before.runs[0].cleanup);
assert.deepEqual(after.runs[0].cleanup, original.runs[0].cleanup);
assert.deepEqual([original.runs[0].sibling, before.runs[0].sibling, after.runs[0].sibling], [1,0,1]);
assert.deepEqual(after.objectOps, Array(2).fill({ plain: '0,0,0,1,0,0', nativeData: '0,0,0,1,0,0', nativeLazy: '0,0,0,1,0,0' }));
const strip = ({ entries, observerWindowEntries, ...value }) => value;
assert.deepEqual(before.runs[0].samples.map(strip), after.runs[0].samples.map(strip));
assert.deepEqual(before.runs[0].activation, after.runs[0].activation, 'activation or ScriptComponent order changed');
assert.deepEqual(before.runs[0].input.deliveries, after.runs[0].input.deliveries, 'input ordering/recursive pause changed');
assert.deepEqual(after.runs[0].input.masks, [[1]], 'native ancestor Mask snapshot missing');
assert.deepEqual(after.runs[0].input, after.runs[1].input, 'input state leaked across VM restart');
const zeroOperations = ['create', 'reparent', 'activate', 'offset', 'size', 'scale-anchor', 'disable', 'enable', 'target', 'resize', 'once', 'destroy-component', 'destroy-tree'];
const remaining = []; const fullFrameRemaining = ['pointer input frontend and live pointer destruction', 'accessed native component shell cleanup', 'real platform window notifications', 'Scene resource lifecycle and ScriptComponent cycles', 'remaining modules/platforms'];
const count = record => record.scripts.flatMap(script => script.functions).reduce((sum, fn) => sum + fn.ranges[0].count, 0);
const inventory = after.runs[0].samples.map((value, index) => {
    for (const vm of [0, 1]) {
        const record = after.records[index + vm * 13];
        assert.equal(record.operation, value.operation);
        if (zeroOperations.includes(value.operation)) {
            assert.equal(after.runs[vm].samples[index].entries, 0);
            assert.deepEqual(record.scripts, [], value.operation + ' executed JS');
        } else {
            assert.ok(remaining.includes(value.operation)); assert.ok(count(record) > 0);
        }
    }
    return { operation: value.operation, apiEntriesBefore: before.runs[0].samples[index].entries, apiEntriesAfter: value.entries,
        actualJSBefore: count(before.records[index]), actualJSAfter: count(after.records[index]), zeroJS: zeroOperations.includes(value.operation) };
});
assert.ok(inventory.find(row => row.operation === 'destroy-tree').actualJSBefore > 0);
for (const name of ['create', 'reparent', 'activate', 'destroy-tree']) assert.equal(inventory.find(row => row.operation === name).actualJSAfter, 0);
assert.deepEqual(before.runs[0].shells, after.runs[0].shells);
assert.deepEqual(after.runs[0].shells, { created: 7, destroyed: 7, scenePeerCollected: true, events: ['child-removed', 'child-added'] });
assert.deepEqual(after.runs[0].shells, after.runs[1].shells);
const cameras = {};
for (const [name, component, director] of [['ON', 'ON', 'ON'], ['OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF']]) {
    const camera = read('camera-' + name); cameras[name] = camera;
    const snapshot = path.join(directory, 'node-cleanup-signed-' + name);
    assert.equal(camera.player, hash(path.join(snapshot, 'native-2d-m6-gpu.exe'))); assert.equal(camera.engineJS, engineJS);
    const cache = fs.readFileSync(path.join(snapshot, 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release$/m);
    assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '$', 'm'));
    assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
}
for (const camera of Object.values(cameras)) {
    for (const sample of camera.ui) for (const field of ['full', 'faded', 'sorting']) assert.deepEqual(sample[field], cameras.OFF.ui[0][field]);
    for (const field of ['renderers', 'composite', 'cameraCanvas']) for (const sample of camera[field]) assert.deepEqual(sample, cameras.OFF[field][0]);
}
const execution = read('execution-ON');
assert.equal(execution.player, after.player); assert.equal(execution.engineJS, engineJS);
assert.deepEqual(execution.entries, { min: 1, max: 1 });
assert.deepEqual(execution.executionCoverage.functionInvocations, { min: 12, max: 12 });
assert.equal(execution.samples.length, 60); assert.equal(execution.after.length, 10);
for (const frame of [...execution.samples, ...execution.after]) { assert.deepEqual(frame.gap.executedFunctions, []); assert.equal(frame.gap.v8Entries, 0); }
const rollback = read('release-rollback');
assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
for (const name of ['ON', 'OFF']) {
    const snapshot = path.join(directory, 'node-cleanup-release-' + name);
    assert.equal(rollback.players[name], hash(path.join(snapshot, 'native-2d-m6-gpu.exe')));
    const cache = fs.readFileSync(path.join(snapshot, 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
}
const logs = { native: ['core.log', /WIDGET_CORE_OK/], events: ['unit.log', /NATIVE_RUNTIME_EVENTS_OK/],
    smoke: ['smoke.log', /native 2D PoC: PASS/], tsc: ['tsc.log', /TSC_OK/], jest: ['jest.log', /Tests:\s+54 passed/],
    web: ['web.log', /M6_GPU_ENGINE_READY/] };
for (const [file, pattern] of Object.values(logs)) assert.match(fs.readFileSync(path.join(directory, 'node-cleanup-' + file), 'utf8'), pattern);
const regressions = {};
for (const name of ['widgets-ON', 'widgets-OFF', 'events-ON', 'driver-ON', 'transforms-ON']) {
    const value = read(name);
    assert.equal(value.engineJS, engineJS); assert.equal(value.player, cameras[name.endsWith('-ON') ? 'ON' : 'OFF'].player);
    regressions[name] = name.startsWith('widgets') ? { ...value, numeric: undefined,
        numericSHA256: crypto.createHash('sha256').update(JSON.stringify(value.numeric)).digest('hex') } : value;
}
const previousBundle = read('previous-bundle');
assert.equal(previousBundle.player, after.player);
assert.equal(previousBundle.engineJS, hash(path.join(directory, 'node-shell-data/src/cocos-js/cc.js')));
const parity = read('parity'); assert.equal(parity.numericCases, 1152); assert.equal(parity.maximumRelativeError, 0);
const sources = ['cocos/scene-graph/node-hover.jsb.ts', 'native/cocos/core/component/Component.h',
    'native/cocos/core/component/Component.cpp', 'native/cocos/core/data/DeferredDestroy.h', 'native/cocos/bindings/manual/jsb_node_shell.h',
    'native/cocos/bindings/manual/jsb_node_shell.cpp', 'native/cocos/bindings/manual/jsb_conversions.h',
    'native/cocos/core/component/NodeActivator.cpp', 'native/tests/2d-poc/component-perf-probe.h',
    'tests/scene-graph/native-node-constructor.test.ts', 'cocos/scene-graph/node.jsb.ts',
    'native/cocos/core/scene-graph/Node.h', 'native/cocos/core/scene-graph/Node.cpp',
    'native/cocos/core/scene-graph/NodeEventProcessor.h', 'native/cocos/core/scene-graph/NodeEventProcessor.cpp',
    'native/cocos/bindings/manual/jsb_scene_manual.cpp', 'native/cocos/bindings/manual/jsb_node_events.cpp',
    'native/tests/2d-poc/widget-native-probe.h', 'native/tests/2d-poc/widget-native-operations-fixture.js',
    'native/tests/2d-poc/run-widget-native-operations.cjs', 'native/tests/2d-poc/test-widget-core.cpp', 'native/tests/2d-poc/test-runtime-events.cpp',
    'native/tests/2d-poc/verify-node-cleanup.cjs'];
const report = { date: '2026-11-27', parent: '20e027b2f7', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'all thirteen native Widget operation intervals pass; full W3 input/window and whole-frame gates remain incomplete',
    measurement: 'scoped native operation API counter plus actual V8 execution coverage, excluding observer/result construction',
    diagnosticOnly: true, performanceComparable: false, zeroJsGate: true, zeroApiEntryGate: true, fullW3Gate: false, wholeFrameGate: false, zeroOperations, remaining, fullFrameRemaining, inventory,
    sourceHashes: Object.fromEntries(sources.map(file => [file, hash(file)])), engineJS, before, after, original, cameras, regressions, parity, previousBundle,
    steady: { entries: execution.entries, actualJS: execution.executionCoverage.functionInvocations, frames: 60, after: 10, gapJS: 0 }, rollback,
    logs: Object.fromEntries(Object.entries(logs).map(([key, [file]]) => [key, { file: 'node-cleanup-' + file,
        sha256: hash(path.join(directory, 'node-cleanup-' + file)) }])),
    limitations: ['pointer input dispatch still TS and counted as engine work', 'maskList is an on-demand compatibility snapshot; native hit tests use the live chain',
        'live pointer/touch state still uses the legacy input cleanup adapter', 'accessed native component peers still have TS preDestroy/release cleanup', 'rootless GC test has no ScriptComponent', 'native Scene probe tests exposure and wrapper collection, not a zero-JS scene loading interval', 'real platform input/window routing and remaining modules/platforms pending'],
    next: 'native pointer registry/dispatch and live touch cancellation; accessed native component peer cleanup; real platform resize, ScriptComponent ownership and full Scene resource disposal' };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log('NATIVE_NODE_CLEANUP_VERIFIED', output);
