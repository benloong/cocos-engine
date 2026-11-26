'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output, 'expected result-directory acceptance.json');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'pointer-input-' + name + '.json'), 'utf8'));
const snapshot = (name, ordinary = false) => path.join(directory, 'pointer-input-' + (ordinary ? 'release-' : 'signed-') + name);
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(path.join(snapshot(name), 'native-2d-m6-gpu.exe'))]));
const engineJS = hash(path.join(directory, 'touch-handler-data/src/cocos-js/cc.js'));
const checked = (name, player = 'ON', fixture) => {
    const value = read(name); assert.equal(value.player, players[player], name); assert.equal(value.engineJS, engineJS);
    if (fixture) assert.equal(value.fixture, hash('native/tests/2d-poc/' + fixture + '-fixture.js'));
    return value;
};
const packets = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, checked('packets-' + name, name, 'pointer-input')]));
const legacyPAL = checked('legacy-PAL-ON', 'ON', 'pointer-input');
assert.equal(packets.ON.samples.length, 2); assert.deepEqual(packets.ON.samples[0], packets.ON.samples[1]);
for (const value of [...Object.values(packets), legacyPAL]) assert.deepEqual(value.samples[0].cases, packets.ON.samples[0].cases);
for (const sample of packets.ON.samples) for (const name of ['silentStart', 'silentEnd']) assert.equal(sample.counts[name], 0);
assert.equal(packets.ON.records.length, Object.keys(packets.ON.samples[0].counts).length * 2);
for (const name of ['silentStart', 'silentEnd']) {
    const records = packets.ON.records.filter(record => record.operation === name); assert.equal(records.length, 2);
    for (const record of records) assert.deepEqual(record.scripts, []);
}
const regression = Object.fromEntries([['touch-ON', 'node-touch'], ['mouse-ON', 'node-mouse'], ['state-ON', 'node-touch-state'], ['registry-ON', 'pointer-registry']]
    .map(([name, fixture]) => [name, checked(name, 'ON', fixture)]));
const execution = checked('execution'); assert.equal(execution.samples.length, 60); assert.equal(execution.after.length, 10);
assert.deepEqual(execution.entries, { min: 0, max: 0 }); assert.deepEqual(execution.executionCoverage.functionInvocations, { min: 0, max: 0 });
for (const frame of [...execution.samples, ...execution.after]) for (const phase of ['end', 'gap']) {
    assert.equal(frame[phase].v8Entries, 0); assert.deepEqual(frame[phase].executedFunctions, []);
}
const operations = checked('operations'); assert.equal(operations.zeroJsGate, true); assert.equal(operations.zeroApiEntryGate, true);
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
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(path.join(snapshot(name, true), 'native-2d-m6-gpu.exe')));
    assert.doesNotMatch(fs.readFileSync(path.join(snapshot(name, true), 'CMakeCache.txt'), 'utf8').match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
}
const logs = {};
for (const [name, markers] of [['core', ['NATIVE_POINTER_INPUT_OK noVM=true', 'NATIVE_POINTER_DISPATCHER_OK', 'NATIVE_TOUCH_STATE_OK noVM=true', 'NATIVE_RUNTIME_EVENTS_OK']],
    ['node-core', ['NATIVE_NODE_POINTER_OK noVM=true']], ['native-before', ['POINTER_INPUT_FAILED TypeError: Native pointer dispatch failed']]]) {
    const file = path.join(directory, 'pointer-input-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ': ' + marker);
    logs[name] = { sha256: hash(file) };
}
const web = execFileSync('git', ['diff', '--name-only', '2c638fa888', '--', 'cocos', 'pal'], { encoding: 'utf8' }).trim(); assert.equal(web, '', 'Web/PAL implementation changed');
const sources = ['native/CMakeLists.txt', 'native/cocos/core/Director.h', 'native/cocos/core/Director.cpp', 'native/cocos/core/input/PointerEvent.h',
    'native/cocos/core/input/PointerInput.h', 'native/cocos/core/input/PointerInput.cpp', 'native/cocos/bindings/manual/jsb_node_events.h',
    'native/cocos/bindings/manual/jsb_node_events.cpp', 'native/cocos/bindings/manual/jsb_pointer_dispatcher.cpp',
    ...['native/CMakeLists.txt', 'component-perf-probe.h', 'test-pointer-input.cpp', 'pointer-input-fixture.js', 'run-pointer-input.cjs', 'verify-pointer-input.cjs']
        .map(file => 'native/tests/2d-poc/' + file)];
const compact = value => ({ ...value, records: value.records?.map(record => ({ ...record, scripts: record.scripts.map(script => ({
    url: script.url, functions: script.functions.map(fn => fn.functionName),
})) })) });
const report = { date: '2026-11-27', parent: '2c638fa888', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'native packet/state model and host-driven batch event views accepted; production OS frontend remains on existing input pump',
    packetModelWithoutVMGate: true, hostBatchViewGate: true, namedZeroJsGate: true, namedZeroApiGate: true,
    palOptionalWorldPointRegressionGate: true, emptySteadyGate: true, eventScopedTouchIdentityGate: true,
    platformFrontendGate: false, publicInputSingleTouchMapGate: false, mapOwnedScriptTouchLifetimeGate: false,
    fullInputGate: false, fullW3Gate: false, wholeFrameGate: false, defaultDirectorEnabled: false,
    diagnosticOnly: true, performanceComparable: false, players, engineJS,
    sourceHashes: Object.fromEntries(sources.map(file => [file, hash(file)])),
    packets: Object.fromEntries(Object.entries(packets).map(([name, value]) => [name, compact(value)])), legacyPAL,
    nativePALBefore: { expectedFailure: true, player: hash(path.join(directory, 'touch-handler-signed-ON/native-2d-m6-gpu.exe')),
        cause: 'optional _hitTestWorldPoint absent on a TS-created EventTouch was treated as a property-read failure', log: logs['native-before'] },
    regression: Object.fromEntries(Object.entries(regression).map(([name, value]) => [name, compact(value)])),
    execution, operations: compact(operations), cameras, rollback, logs,
    limitations: ['packets are injected by a native host; EventDispatcher/PAL platform ownership has not switched',
        'Windows PAL reference explicitly connects touch delivery when physical-touch capability is absent; no OS touch-device claim',
        'public Input touch queries and map-owned script-peer lifetime must share native state before frontend enablement',
        'legacy raw payload state, source/cache/dispatcher overrides and mixed-injection ordering need integration gates',
        'zero counters apply to named host intervals, not a whole input frame or OS message'] };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n'); console.log('NATIVE_POINTER_INPUT_VERIFIED', output);
