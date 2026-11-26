'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const [directory, output] = process.argv.slice(2);
assert.ok(directory && output, 'expected result-directory acceptance.json');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'));
const before = read('widget-activation-before.json'), after = read('widget-activation-after.json');
const engineJS = hash(path.join(directory, 'widget-activation-data/src/cocos-js/cc.js'));
assert.equal(before.engineJS, engineJS); assert.equal(after.engineJS, engineJS);
assert.equal(before.fixture, after.fixture); assert.equal(after.fixture, hash('native/tests/2d-poc/widget-native-operations-fixture.js'));
assert.equal(after.probe, hash('native/tests/2d-poc/widget-native-probe.h'));
assert.equal(before.player, hash(path.join(directory, 'widget-operations-inventory2-ON/native-2d-m6-gpu.exe')));
assert.equal(after.player, hash(path.join(directory, 'widget-activation-first-ON/native-2d-m6-gpu.exe')));
assert.equal(after.runs.length, 2); assert.equal(after.records.length, 26);
assert.equal(after.zeroJsGate, false, 'do not sign the incomplete W3 gate');
const strip = ({ entries, observerWindowEntries, ...value }) => value;
assert.deepEqual(before.runs[0].samples.map(strip), after.runs[0].samples.map(strip));
assert.deepEqual(before.runs[0].activation, after.runs[0].activation, 'public callbacks or ScriptComponent lifecycle order changed');
const zeroOperations = ['offset', 'size', 'scale-anchor', 'disable', 'enable', 'target', 'resize', 'once', 'destroy-component'];
const remaining = ['create', 'activate', 'reparent', 'destroy-tree'];
const count = record => record.scripts.flatMap(script => script.functions).reduce((total, fn) => total + fn.ranges[0].count, 0);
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
    return { operation: value.operation, apiEntries: value.entries,
        actualJSBefore: count(before.records[index]), actualJSAfter: count(after.records[index]),
        zeroJS: zeroOperations.includes(value.operation) };
});
assert.equal(inventory.find(row => row.operation === 'activate').actualJSBefore, 66);
assert.equal(inventory.find(row => row.operation === 'activate').actualJSAfter, 56);
const profiles = [['ON', 'widget-activation-first-ON', 'ON', 'ON'], ['OFF', 'widget-activation-OFF', 'OFF', 'OFF'],
    ['components-only', 'widget-activation-components-only', 'ON', 'OFF']];
const cameras = {};
for (const [name, snapshot, component, director] of profiles) {
    const camera = read('widget-activation-camera-' + name + '.json'); cameras[name] = camera;
    assert.equal(camera.player, hash(path.join(directory, snapshot, 'native-2d-m6-gpu.exe'))); assert.equal(camera.engineJS, engineJS);
    const cache = fs.readFileSync(path.join(directory, snapshot, 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release$/m);
    assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '$', 'm'));
    assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
}
for (const [name] of profiles) {
    const camera = cameras[name];
    for (const sample of camera.ui) for (const field of ['full', 'faded', 'sorting']) assert.deepEqual(sample[field], cameras.OFF.ui[0][field]);
    for (const field of ['renderers', 'composite', 'cameraCanvas']) for (const sample of camera[field]) assert.deepEqual(sample, cameras.OFF[field][0]);
}
const execution = read('widget-activation-execution-ON.json');
assert.equal(execution.player, after.player); assert.equal(execution.engineJS, engineJS);
assert.deepEqual(execution.entries, { min: 1, max: 1 });
assert.deepEqual(execution.executionCoverage.functionInvocations, { min: 12, max: 12 });
assert.equal(execution.samples.length, 60); assert.equal(execution.after.length, 10);
for (const frame of [...execution.samples, ...execution.after]) { assert.deepEqual(frame.gap.executedFunctions, []); assert.equal(frame.gap.v8Entries, 0); }
const rollback = read('widget-activation-release-rollback.json');
assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
for (const name of ['ON', 'OFF']) {
    const snapshot = path.join(directory, 'widget-activation-release-' + name);
    assert.equal(rollback.players[name], hash(path.join(snapshot, 'native-2d-m6-gpu.exe')));
    const cache = fs.readFileSync(path.join(snapshot, 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
}
const logs = { native: ['widget-activation-core.log', /WIDGET_CORE_OK/], events: ['widget-activation-unit.log', /NATIVE_RUNTIME_EVENTS_OK/],
    smoke: ['widget-activation-smoke.log', /native 2D PoC: PASS/],
    tsc: ['widget-activation-tsc.log', /TSC_OK/], jest: ['widget-activation-jest.log', /Tests:\s+54 passed/],
    web: ['widget-activation-web.log', /M6_GPU_ENGINE_READY/] };
for (const [file, pattern] of Object.values(logs)) assert.match(fs.readFileSync(path.join(directory, file), 'utf8'), pattern);
const regressions = {};
for (const name of ['widgets-ON', 'widgets-OFF', 'events-ON', 'driver-ON']) {
    const value = read('widget-activation-' + name + '.json');
    assert.equal(value.engineJS, engineJS); assert.equal(value.player, cameras[name.endsWith('-ON') ? 'ON' : 'OFF'].player);
    regressions[name] = name.startsWith('widgets') ? { ...value, numeric: undefined, numericSHA256: crypto.createHash('sha256').update(JSON.stringify(value.numeric)).digest('hex') } : value;
}
const sources = ['cocos/scene-graph/node.jsb.ts', 'native/cocos/core/scene-graph/Node.h', 'native/cocos/core/scene-graph/Node.cpp',
    'native/cocos/core/component/NodeActivator.cpp', 'native/cocos/core/scene-graph/NodeEventProcessor.cpp',
    'native/cocos/bindings/manual/jsb_scene_manual.cpp', 'native/tools/swig-config/scene.i',
    'native/tests/2d-poc/component-perf-player.cmake', 'native/tests/2d-poc/component-perf-probe.h',
    'native/tests/2d-poc/widget-native-probe.h', 'native/tests/2d-poc/widget-native-operations-fixture.js',
    'native/tests/2d-poc/run-widget-native-operations.cjs', 'native/tests/2d-poc/test-widget-core.cpp',
    'native/tests/2d-poc/verify-widget-operations-inventory.cjs'];
const report = { date: '2026-11-27', parent: '9d56a5cca7', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'W3 remains incomplete; native operation inventory and C++ activation public signals delivered',
    measurement: 'API entry callback installed after the before checkpoint and removed before the after checkpoint; Inspector and result construction excluded',
    diagnosticOnly: true, performanceComparable: false, zeroJsGate: false, zeroOperations, remaining, inventory,
    sourceHashes: Object.fromEntries(sources.map(file => [file, hash(file)])), engineJS, before, after, cameras, regressions,
    steady: { entries: execution.entries, actualJS: execution.executionCoverage.functionInvocations, frames: 60, after: 10, gapJS: 0 }, rollback,
    logs: Object.fromEntries(Object.entries(logs).map(([key, [file]]) => [key, { file, sha256: hash(path.join(directory, file)) }])),
    next: 'move Node wrapper/children/scene ownership synchronization and pointer-input state/mask caches to native; verify full create/activate/reparent/destroy intervals and real platform resize' };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log('WIDGET_OPERATIONS_INVENTORY_VERIFIED', output);
