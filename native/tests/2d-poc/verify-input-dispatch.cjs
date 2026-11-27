'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output, 'expected result-directory acceptance.json');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'input-dispatch-' + name + '.json'), 'utf8'));
const snapshot = (name, release = false) => path.join(directory, 'input-dispatch-' + (release ? 'release-' : 'signed-') + name);
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(path.join(snapshot(name), 'native-2d-m6-gpu.exe'))]));
const engineJS = hash(path.join(directory, 'input-dispatch-data/src/cocos-js/cc.js'));
const checked = (name, player = 'ON', fixture) => {
    const value = read(name); assert.equal(value.player, players[player], name); assert.equal(value.engineJS, engineJS, name);
    if (fixture) assert.equal(value.fixture, hash('native/tests/2d-poc/' + fixture + '-fixture.js'));
    return value;
};
const functional = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, checked(name, name, 'input-dispatch')]));
const before = read('before'); assert.equal(before.player, hash(path.join(directory, 'touch-manager-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(before.engineJS, engineJS); assert.equal(before.fixture, functional.ON.fixture);
for (const value of [...Object.values(functional), before]) assert.deepEqual(value.samples[0].cases, functional.ON.samples[0].cases);
assert.equal(functional.ON.samples.length, 2); assert.deepEqual(functional.ON.samples[0], functional.ON.samples[1]);
const zeroApi = ['empty', 'miss', 'afterOff', 'invalidTarget'];
for (const sample of functional.ON.samples) {
    for (const name of zeroApi) assert.equal(sample.counts[name], 0);
    assert.equal(sample.counts.defaultAdapters, 30, 'default compatibility forwarding must remain visible');
}
assert.equal(functional.ON.records.length, Object.keys(functional.ON.samples[0].counts).length * 2);
for (const record of functional.ON.records) {
    if (zeroApi.includes(record.operation)) assert.deepEqual(record.scripts, []);
    if (record.operation === 'defaultAdapters') assert.ok(record.scripts.length, 'missing default compatibility execution');
}
const regressions = Object.fromEntries(['frame-ON', 'mouse', 'touch', 'manager'].map(name => [name, checked(name, 'ON', ({ 'frame-ON': 'input-frame', mouse: 'node-mouse', touch: 'node-touch', manager: 'touch-manager' })[name])]));
const execution = checked('execution'); assert.equal(execution.entries.max, 0);
for (const frame of execution.samples) for (const phase of ['end', 'gap']) {
    assert.equal(frame[phase].v8Entries, 0); assert.equal(frame[phase].promiseReactions, 0); assert.deepEqual(frame[phase].executedFunctions, []);
}
const cameras = {};
for (const [name, component, director] of [['ON', 'ON', 'ON'], ['OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF']]) {
    cameras[name] = checked('camera-' + name, name);
    const cache = fs.readFileSync(path.join(snapshot(name), 'CMakeCache.txt'), 'utf8'); assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release$/m);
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
for (const [name, markers] of Object.entries({ core: ['NATIVE_POINTER_INPUT_OK noVM=true', 'NATIVE_TOUCH_STATE_OK noVM=true', 'NATIVE_TOUCH_CLAIMS_OK noVM=true', 'NATIVE_POINTER_DISPATCHER_OK', 'NATIVE_RUNTIME_EVENTS_OK'],
    'node-core': ['NATIVE_NODE_POINTER_OK noVM=true'], tsc: ['TSC_OK'], jest: ['54 passed'], web: ['M6_GPU_ENGINE_READY'] })) {
    const file = path.join(directory, 'input-dispatch-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ': ' + marker); logs[name] = hash(file);
}
const changed = execFileSync('git', ['diff', '--name-only', '629a00b2ec', '--', 'cocos', 'pal'], { encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean);
for (const file of changed) assert.ok(file.endsWith('.jsb.ts'), 'Web/PAL implementation changed: ' + file);
const sources = [...new Set([...changed, 'cocos/input/input-dispatch.jsb.ts', 'native/CMakeLists.txt',
    ...['Director.h', 'Director.cpp'].map(file => 'native/cocos/core/' + file),
    ...['NativeEventScope.h', 'NativeEventScope.cpp', 'jsb_input_dispatch.h', 'jsb_input_dispatch.cpp', 'jsb_input_frame.h', 'jsb_input_frame.cpp',
        'jsb_node_events.h', 'jsb_node_events.cpp', 'jsb_pointer_dispatcher.h', 'jsb_pointer_dispatcher.cpp'].map(file => 'native/cocos/bindings/manual/' + file),
    ...['component-perf-probe.h', 'input-dispatch-fixture.js', 'run-input-dispatch.cjs', 'verify-input-dispatch.cjs'].map(file => 'native/tests/2d-poc/' + file)])];
const compact = value => ({ ...value, records: value.records?.map(record => ({ ...record,
    scripts: record.scripts.map(script => ({ url: script.url, functions: script.functions.map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })) })) })) });
const report = { date: '2026-11-27', parent: '629a00b2ec', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'native Input dispatcher traversal and global listener storage; compatibility/source forwarding and OS ingress pending',
    nativeInputTraversalGate: true, nativeGlobalInputTableGate: true, nativeInputRecoveryOrderGate: true, sharedEventViewGate: true,
    scriptExceptionIdentityGate: true, vmRestartGate: true, isolatedEmptyInputZeroActualJsGate: true, isolatedEmptyInputZeroApiGate: true,
    defaultInputZeroActualJsGate: false, compatibilitySystemEventForwardingGate: false, platformFrontendGate: false,
    fullInputGate: false, fullW3Gate: false, wholeFrameGate: false, defaultDirectorEnabled: false,
    diagnosticOnly: true, performanceComparable: false, engineJS, players, zeroApi,
    sourceHashes: Object.fromEntries(sources.map(file => [file, hash(file)])), functional: Object.fromEntries(Object.entries(functional).map(([name, value]) => [name, compact(value)])),
    before: compact(before), regressions: Object.fromEntries(Object.entries(regressions).map(([name, value]) => [name, compact(value)])),
    execution, cameras, rollback, logs,
    limitations: ['zero API/coverage intervals remove default forwarding registrations for the selected event type; they do not describe the default production Input path',
        'defaultAdapters retains 30 API entries and actual TS execution from eager compatibility SystemEvent forwarding',
        'native origin is a diagnostic host-injected event; source emitters, OS messages, complete controls and batch/platform microtask boundaries remain pending',
        'legacy private callback table replacements retain script adapters; no claim of global zero entry is made for these overrides',
        'full legacy OFF Node/UITransform GC remains outside the accepted scope'] };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n'); console.log('NATIVE_INPUT_DISPATCH_VERIFIED', output);
