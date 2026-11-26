'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const [directory, output] = process.argv.slice(2);
assert.ok(directory && output, 'expected result-directory acceptance.json');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'input-pump-' + name + '.json'), 'utf8'));
const engineJS = hash(path.join(directory, 'input-pump-data/src/cocos-js/cc.js'));
const snapshot = (profile, ordinary = false) => path.join(directory, 'input-pump-' + (ordinary ? 'release-' : 'signed-') + profile);
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(path.join(snapshot(name), 'native-2d-m6-gpu.exe'))]));
const previousPlayer = hash(path.join(directory, 'node-cleanup-signed-ON/native-2d-m6-gpu.exe'));
const functional = Object.fromEntries(['ON', 'OFF', 'before'].map(name => [name, read('functional-' + name)]));
for (const [name, value] of Object.entries(functional)) {
    assert.equal(value.player, name === 'before' ? previousPlayer : players[name]); assert.equal(value.engineJS, engineJS);
    assert.equal(value.fixture, hash('native/tests/2d-poc/input-frame-fixture.js'));
    assert.deepEqual(value.samples[0].cases, functional.ON.samples[0].cases);
}
assert.equal(functional.ON.probe, hash('native/tests/2d-poc/component-perf-probe.h'));
assert.equal(functional.ON.samples.length, 2); assert.deepEqual(functional.ON.samples[0], functional.ON.samples[1]);
const names = Object.keys(functional.ON.samples[0].counts);
assert.equal(functional.ON.records.length, names.length * 2);
for (const name of ['empty', 'afterDrain']) {
    const rows = functional.ON.records.filter(record => record.operation === name);
    assert.equal(rows.length, 2); assert.ok(rows.every(record => record.scripts.length === 0));
    assert.equal(functional.ON.samples[0].counts[name], 0);
}
assert.ok(functional.ON.samples[0].counts.realPAL > 0, 'pending PAL work was skipped');
const execution = read('execution-ON'), before = read('execution-before');
for (const [value, player] of [[execution, players.ON], [before, previousPlayer]]) {
    assert.equal(value.player, player); assert.equal(value.engineJS, engineJS);
    assert.equal(value.fixture, hash('native/tests/2d-poc/native-frame-sample-fixture.js'));
    assert.equal(value.samples.length, 60); assert.equal(value.after.length, 10);
    assert.deepEqual(value.probes, ['getter', ['getter-api-entries', 0], 'proxy', ['proxy-api-entries', 0]]);
    assert.deepEqual(value.callbacks, [['listener', 0], ['promise', 1]]);
    for (const frame of [...value.samples, ...value.after]) { assert.equal(frame.gap.v8Entries, 0); assert.deepEqual(frame.gap.executedFunctions, []); }
}
assert.deepEqual(before.entries, { min: 1, max: 1 }); assert.deepEqual(before.executionCoverage.functionInvocations, { min: 12, max: 12 });
assert.deepEqual(execution.entries, { min: 0, max: 0 }); assert.deepEqual(execution.executionCoverage.functionInvocations, { min: 0, max: 0 });
for (const frame of [...execution.samples, ...execution.after]) { assert.equal(frame.end.v8Entries, 0); assert.deepEqual(frame.end.executedFunctions, []); }
const cameras = {};
for (const [name, component, director] of [['ON', 'ON', 'ON'], ['OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF']]) {
    const value = read('camera-' + name); cameras[name] = value;
    assert.equal(value.engineJS, engineJS); assert.equal(value.player, players[name]);
    const cache = fs.readFileSync(path.join(snapshot(name), 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release$/m);
    assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '$', 'm'));
    assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
}
for (const camera of Object.values(cameras)) {
    for (const sample of camera.ui) for (const field of ['full', 'faded', 'sorting']) assert.deepEqual(sample[field], cameras.OFF.ui[0][field]);
    for (const field of ['renderers', 'composite', 'cameraCanvas']) for (const sample of camera[field]) assert.deepEqual(sample, cameras.OFF[field][0]);
}
const operations = read('widget-operations');
assert.equal(operations.player, players.ON); assert.equal(operations.engineJS, engineJS);
assert.equal(operations.zeroJsGate, true); assert.equal(operations.zeroApiEntryGate, true); assert.equal(operations.records.length, 26);
for (const record of operations.records) assert.deepEqual(record.scripts, []);
const regressions = {};
for (const name of ['widgets-ON', 'events-ON', 'driver-ON', 'transforms-ON']) {
    const value = read(name); assert.equal(value.player, players.ON); assert.equal(value.engineJS, engineJS);
    regressions[name] = name.startsWith('widgets') ? { ...value, numeric: undefined,
        numericSHA256: crypto.createHash('sha256').update(JSON.stringify(value.numeric)).digest('hex') } : value;
}
const previousBundle = read('previous-bundle');
assert.equal(previousBundle.player, players.ON); assert.equal(previousBundle.engineJS, hash(path.join(directory, 'node-cleanup-data/src/cocos-js/cc.js')));
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(path.join(snapshot(name, true), 'native-2d-m6-gpu.exe')));
    const cache = fs.readFileSync(path.join(snapshot(name, true), 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
}
const parity = read('parity'); assert.equal(parity.numericCases, 1152); assert.equal(parity.maximumRelativeError, 0);
const logs = { native: ['unit.log', /NATIVE_RUNTIME_EVENTS_OK/], widget: ['core.log', /WIDGET_CORE_OK/],
    smoke: ['smoke.log', /native 2D PoC: PASS/], tsc: ['tsc.log', /TSC_OK/], jest: ['jest.log', /Tests:\s+54 passed/], web: ['web.log', /M6_GPU_ENGINE_READY/] };
for (const [file, pattern] of Object.values(logs)) assert.match(fs.readFileSync(path.join(directory, 'input-pump-' + file), 'utf8'), pattern);
const sources = ['cocos/game/director.jsb.ts', 'native/CMakeLists.txt', 'native/cocos/core/Director.h', 'native/cocos/core/Director.cpp',
    'native/cocos/bindings/manual/jsb_scene_manual.cpp', 'native/cocos/bindings/manual/jsb_input_frame.cpp', 'native/cocos/bindings/manual/jsb_input_frame.h',
    'native/tests/2d-poc/test-runtime-events.cpp', 'native/tests/2d-poc/component-perf-probe.h', 'native/tests/2d-poc/input-frame-fixture.js',
    'native/tests/2d-poc/run-input-frame.cjs', 'native/tests/2d-poc/verify-input-frame.cjs'];
const report = { date: '2026-11-27', parent: 'a03c411f2c', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'empty scene reaches zero JS; input queue processing migrated; live input and whole-frame feature gates incomplete',
    emptySteadyGate: true, inputQueueGate: true, fullInputGate: false, fullW3Gate: false, wholeFrameGate: false,
    diagnosticOnly: true, performanceComparable: false, engineJS, sourceHashes: Object.fromEntries(sources.map(file => [file, hash(file)])),
    functional, execution, before, cameras, operations, regressions, previousBundle, rollback, parity,
    logs: Object.fromEntries(Object.entries(logs).map(([name, [file]]) => [name, { file: 'input-pump-' + file, sha256: hash(path.join(directory, 'input-pump-' + file)) }])),
    limitations: ['pending events still execute TS PAL conversion and input dispatch', 'queue payloads remain in existing V8 objects',
        'PAL fixture injects JSB callbacks, not OS window messages; touch forwarding is temporarily enabled in this Windows fixture',
        'no input performance timing claim', 'native pointer registry, ordering, hit tests, touch state, cancellation and controls pending',
        'accessed native component shell cleanup, Scene resources, ScriptComponent cycles, other modules/platforms pending'],
    next: 'native input payloads and pointer service, platform routing and input/window gates; complete remaining lifecycle/resource gates' };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n'); console.log('NATIVE_INPUT_FRAME_VERIFIED', output);
