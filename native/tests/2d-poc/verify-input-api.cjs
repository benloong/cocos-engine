'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'input-api-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'input-api-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const engineJS = hash(path.join(directory, 'input-api-data/src/cocos-js/cc.js'));
const oldEngineJS = hash(path.join(directory, 'event-bridge-data/src/cocos-js/cc.js'));
const previousPlayer = hash(path.join(directory, 'event-bridge-signed-ON/native-2d-m6-gpu.exe'));
const probe = hash('native/tests/2d-poc/component-perf-probe.h');
const checked = (name, fixture, binary = players.ON, bundle = engineJS) => {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    assert.equal(value.fixture, hash('native/tests/2d-poc/' + fixture + '-fixture.js'), name);
    if (value.probe) assert.equal(value.probe, probe, name); return value;
};
const direct = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, checked(name, 'input-api', players[name])]));
direct.before = checked('before', 'input-api', previousPlayer); direct.old = checked('old-api', 'input-api', players.ON, oldEngineJS);
for (const [name, value] of Object.entries(direct)) {
    assert.equal(value.runner, hash('native/tests/2d-poc/run-input-api.cjs'));
    for (const sample of value.samples) { assert.deepEqual(sample.cases, direct.ON.samples[0].cases, name); assert.equal(sample.native, name === 'ON'); }
    assert.equal(value.records.length, value.samples[0].observations.length * value.samples.length);
    for (const record of value.records) {
        if (name === 'ON' && record.name !== 'originalCallOverride') assert.ok(record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'), record.name);
        if (name !== 'ON' && record.name === 'on') assert.ok(record.scripts.some(script => script.url === 'src/cocos-js/cc.js'), 'old registration calibration');
    }
}
assert.equal(direct.ON.samples.length, 2); assert.deepEqual(direct.ON.samples[0], direct.ON.samples[1]);
assert.ok(direct.ON.samples.every(sample => sample.seeded)); assert.ok(direct.before.samples.every(sample => sample.seeded));
for (const name of ['ON', 'OFF', 'components-only']) for (const sample of direct[name].samples) assert.ok(Object.values(sample.fidelity).every(Boolean));
assert.deepEqual(direct.before.samples[0].fidelity, { symbol: false, bigint: false, contactSymbol: false, contactBigint: false });
assert.deepEqual(direct.old.samples[0].fidelity, { symbol: false, bigint: false, contactSymbol: true, contactBigint: true });
const callbacks = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, checked('callback-' + name, 'input-callback', players[name])]));
callbacks.old = checked('old-callback', 'input-callback', players.ON, oldEngineJS);
for (const value of Object.values(callbacks)) for (const sample of value.samples) {
    assert.deepEqual(sample.cases, callbacks.ON.samples[0].cases); assert.ok(Object.values(sample.fidelity).every(Boolean));
}
for (const record of callbacks.ON.records.filter(record => record.name === 'reentry')) assert.ok(record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'));
assert.ok(callbacks.old.records.some(record => record.name === 'reentry' && record.scripts.some(script => script.url === 'src/cocos-js/cc.js')), 'old bundle registration calibration');
const fixtures = {
    'input-frame': 'input-frame', 'input-forward': 'input-forward', 'input-dispatch': 'input-dispatch',
    'pointer-input': 'pointer-input', 'touch-manager': 'touch-manager', 'pointer-source': 'pointer-source',
    'pointer-callback': 'pointer-callback', 'pointer-cache': 'pointer-cache', 'pointer-ingress': 'pointer-ingress',
    'frame-maintenance': 'frame-maintenance', 'touch-source': 'pointer-source', execution: 'native-frame-sample',
    scheduler: 'native-scheduler', systems: 'native-systems', 'node-events': 'native-node-events', timers: 'native-component-timers', widgets: 'native-widget',
    bridge: 'event-bridge',
};
const regressions = Object.fromEntries(Object.entries(fixtures).map(([name, fixture]) => [name, checked(name, fixture)]));
assert.equal(regressions.execution.entries.max, 0);
for (const frame of regressions.execution.samples) for (const phase of ['end', 'gap']) {
    assert.equal(frame[phase].v8Entries, 0); assert.equal(frame[phase].promiseReactions, 0); assert.deepEqual(frame[phase].executedFunctions, []);
}
assert.equal(regressions['pointer-ingress'].osCounts.length, 2);
for (const count of regressions['pointer-ingress'].osCounts) { assert.equal(count.entries, 0); assert.equal(count.observed, 1); }
for (const scripts of regressions['pointer-ingress'].osRecords) assert.deepEqual(scripts, []);
const cameras = {};
for (const [name, component, director] of [['ON', 'ON', 'ON'], ['OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF']]) {
    cameras[name] = checked('camera-' + name, 'component-destruction', players[name]);
    const cache = fs.readFileSync(path.join(path.dirname(player(name)), 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release$/m);
    assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '$', 'm'));
    assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
}
for (const value of Object.values(cameras)) {
    for (const sample of value.ui) for (const field of ['full', 'faded', 'sorting']) assert.deepEqual(sample[field], cameras.OFF.ui[0][field]);
    for (const field of ['renderers', 'composite', 'cameraCanvas']) for (const sample of value[field]) assert.deepEqual(sample, cameras.OFF[field][0]);
}
const oldExecution = checked('old-execution', 'native-frame-sample', players.ON, oldEngineJS);
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(player(name, true)));
    assert.doesNotMatch(fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8').match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
}
const logs = {};
for (const [name, markers] of Object.entries({ core: ['NATIVE_POINTER_INPUT_OK noVM=true', 'NATIVE_TOUCH_STATE_OK noVM=true', 'NATIVE_TOUCH_CLAIMS_OK noVM=true', 'NATIVE_POINTER_DISPATCHER_OK', 'NATIVE_RUNTIME_EVENTS_OK'],
    'node-core': ['NATIVE_NODE_POINTER_OK noVM=true'], tsc: ['TSC_OK'], jest: ['54 passed'], engine: ['M6_GPU_ENGINE_READY'], web: ['M6_GPU_ENGINE_READY'] })) {
    const file = path.join(directory, 'input-api-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const changed = execFileSync('git', ['diff', '--name-only', 'bf95b14d4f', '--', 'cocos', 'pal', 'exports'], { encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean);
assert.deepEqual(changed, ['cocos/input/input-dispatch.jsb.ts']);
const sourceFiles = [...changed, 'native/cocos/core/event/RuntimeEventTarget.h',
    ...['NativeEventScope.cpp', 'NativeEventScope.h', 'jsb_input_dispatch.cpp', 'jsb_input_dispatch.h'].map(file => 'native/cocos/bindings/manual/' + file),
    ...['component-perf-probe.h', 'input-api-fixture.js', 'run-input-api.cjs', 'verify-input-api.cjs', 'build-graphics-gpu-engine.cjs'].map(file => 'native/tests/2d-poc/' + file)];
const report = { date: '2026-11-27', parent: 'bf95b14d4f', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'C++ owns singleton Input registration and explicit dispatch APIs; raw arguments and compatibility touch values retain identity',
    nativeInputSingletonAPIGate: true, nativeTargetOperationsGate: true, initialListenerMigrationGate: true,
    explicitRawArgumentsGate: true, compatibilityRawTouchGate: true, vmRestartGate: true, listenerGCGate: true,
    noNewPublicTypesGate: true, webUnchangedGate: true, allInternalBindingsHiddenGate: false,
    fullInputClassGate: false, genericEventTargetGate: false, sourceEventTargetGate: false, selectedSystemEventGate: false,
    fullInputGate: false, fullW3Gate: false, wholeFrameGate: false, defaultDirectorEnabled: false,
    diagnosticOnly: true, performanceComparable: false, players, engineJS,
    sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])), publicAPIDelta: [],
    direct, callbacks, regressions, cameras, oldExecution, rollback, logs,
    limitations: ['the singleton public APIs are native functions; arbitrary new Input instances and its constructor/prototype are not fully migrated',
        'normal singleton operations are engine-script-free; explicit generic/borrowed storage, unsupported key types and original.call overrides can retain the requested legacy engine methods',
        'the new raw argument path fixes explicit emit values; old bundles keep the scalar legacy command path and its calibrated Symbol/large BigInt loss',
        'compatibility forwarding directly calls the captured emit with raw touch values, but selected SystemEvent emit/CallbackList work is still TS',
        'source targets, node callback wrappers, other devices, built-in controls and internal bootstrap/controller visibility remain pending',
        'raw API entries remain observable; no CPU, allocation or GC performance gains are established',
        'the real OS diagnostic covers one posted WM_MOUSEMOVE in one Windows window; wider platform and device gates remain open',
        'the one-shot test builder exits after its build promise and marker write finish, preventing completed compiler workers from keeping the CLI alive'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_INPUT_API_VERIFIED', output);
