'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output, 'expected result-directory acceptance.json');
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
const hash = file => digest(fs.readFileSync(file));
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'touch-manager-' + name + '.json'), 'utf8'));
const snapshot = (name, ordinary = false) => path.join(directory, 'touch-manager-' + (ordinary ? 'release-' : 'signed-') + name);
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(path.join(snapshot(name), 'native-2d-m6-gpu.exe'))]));
const bundle = fs.readFileSync(path.join(directory, 'touch-manager-data/src/cocos-js/cc.js'), 'utf8'), engineJS = digest(bundle);
const anchor = 'const touchManager = new TouchManager();'; assert.equal(bundle.split(anchor).length, 2);
const testBundle = digest(bundle.replace(anchor, anchor + '\n globalThis.__touchManager = touchManager;'));
const checked = (name, player = 'ON', fixture) => {
    const value = read(name); assert.equal(value.player, players[player], name); assert.equal(value.engineJS, engineJS, name);
    if (fixture) assert.equal(value.fixture, hash('native/tests/2d-poc/' + fixture + '-fixture.js'));
    return value;
};
const functional = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, checked('public-' + name, name, 'touch-manager')]));
const before = read('public-before'); assert.equal(before.player, hash(path.join(directory, 'pointer-input-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(before.engineJS, engineJS); assert.equal(before.fixture, hash('native/tests/2d-poc/touch-manager-fixture.js'));
for (const value of [...Object.values(functional), before]) {
    assert.equal(value.testBundle, testBundle); assert.equal(value.testBundleTransform, 'expose existing TouchManager singleton once');
    assert.deepEqual(value.samples[0].cases, functional.ON.samples[0].cases);
}
assert.equal(functional.ON.samples.length, 2); assert.deepEqual(functional.ON.samples[0], functional.ON.samples[1]);
const zeroApi = ['coldStart', 'heldMove', 'heldEnd', 'viewStart', 'viewSecondStart', 'mixedStart', 'restartActive'];
const nativeMapDelete = ['viewEnd', 'mixedEnd'];
for (const sample of functional.ON.samples) {
    for (const field of ['queries', 'retired', 'map', 'overrides', 'descriptors', 'methods', 'iteration', 'settings', 'mapMethods', 'borrowed', 'gc', 'activeTeardown']) assert.equal(sample.cases[field], true);
    for (const name of zeroApi) assert.equal(sample.counts[name], 0, name);
    for (const name of nativeMapDelete) assert.equal(sample.counts[name], 1, name);
}
assert.equal(functional.ON.records.length, Object.keys(functional.ON.samples[0].counts).length * 2);
for (const name of [...zeroApi, ...nativeMapDelete]) {
    const records = functional.ON.records.filter(record => record.operation === name); assert.equal(records.length, 2, name);
    for (const record of records) assert.deepEqual(record.scripts, [], name + ' executed JS');
}
const regressions = {};
for (const [name, fixture] of [['packets-ON', 'pointer-input'], ['legacy-PAL-ON', 'pointer-input'], ['touch-ON', 'node-touch'],
    ['mouse-ON', 'node-mouse'], ['state-ON', 'node-touch-state'], ['model-ON', 'touch-state'], ['registry-ON', 'pointer-registry'], ['input-frame-ON', 'input-frame']]) {
    regressions[name] = checked(name, 'ON', fixture);
}
assert.equal(regressions['registry-ON'].samples[0].cases.gc, true);
for (const name of ['driver', 'events', 'transforms']) regressions[name] = checked(name);
const execution = checked('execution'); assert.equal(execution.samples.length, 60); assert.equal(execution.after.length, 10);
assert.deepEqual(execution.entries, { min: 0, max: 0 }); assert.deepEqual(execution.executionCoverage.functionInvocations, { min: 0, max: 0 });
for (const frame of [...execution.samples, ...execution.after]) for (const phase of ['end', 'gap']) { assert.equal(frame[phase].v8Entries, 0); assert.deepEqual(frame[phase].executedFunctions, []); }
const operations = checked('operations'); assert.equal(operations.zeroJsGate, true); assert.equal(operations.zeroApiEntryGate, true);
const cameras = {};
for (const [name, component, director] of [['ON', 'ON', 'ON'], ['OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF']]) {
    cameras[name] = checked('camera-' + name, name);
    const cache = fs.readFileSync(path.join(snapshot(name), 'CMakeCache.txt'), 'utf8'); assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release$/m);
    assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '$', 'm')); assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
}
for (const value of Object.values(cameras)) {
    for (const sample of value.ui) for (const field of ['full', 'faded', 'sorting']) assert.deepEqual(sample[field], cameras.OFF.ui[0][field]);
    for (const field of ['renderers', 'composite', 'cameraCanvas']) for (const sample of value[field]) assert.deepEqual(sample, cameras.OFF[field][0]);
}
const previousBundle = read('previous-bundle'); assert.equal(previousBundle.player, players.ON); assert.equal(previousBundle.engineJS, hash(path.join(directory, 'touch-handler-data/src/cocos-js/cc.js')));
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(path.join(snapshot(name, true), 'native-2d-m6-gpu.exe')));
    assert.doesNotMatch(fs.readFileSync(path.join(snapshot(name, true), 'CMakeCache.txt'), 'utf8').match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
}
const logChecks = { core: ['NATIVE_POINTER_INPUT_OK noVM=true', 'NATIVE_TOUCH_STATE_OK noVM=true', 'NATIVE_TOUCH_CLAIMS_OK noVM=true', 'NATIVE_POINTER_DISPATCHER_OK', 'NATIVE_RUNTIME_EVENTS_OK'],
    'node-core': ['NATIVE_NODE_POINTER_OK noVM=true'], tsc: ['TSC_OK'], jest: ['54 passed'], web: ['M6_GPU_ENGINE_READY'] };
const logs = {};
for (const [name, markers] of Object.entries(logChecks)) {
    const file = path.join(directory, 'touch-manager-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ': ' + marker); logs[name] = hash(file);
}
const changed = execFileSync('git', ['diff', '--name-only', '95b6f902de', '--', 'cocos', 'pal'], { encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean);
for (const file of changed) assert.ok(file.endsWith('.jsb.ts'), 'Web/PAL implementation changed: ' + file);
const sources = [...changed, 'native/CMakeLists.txt', 'native/cocos/core/input/PointerInput.h', 'native/cocos/core/input/PointerInput.cpp',
    ...['jsb_touch_manager.h', 'jsb_touch_manager.cpp', 'jsb_touch.h', 'jsb_touch.cpp', 'jsb_pointer_dispatcher.cpp'].map(file => 'native/cocos/bindings/manual/' + file),
    ...['native/CMakeLists.txt', 'component-perf-probe.h', 'test-pointer-input.cpp', 'touch-manager-fixture.js', 'run-touch-manager.cjs', 'verify-touch-manager.cjs'].map(file => 'native/tests/2d-poc/' + file)];
const compact = value => ({ ...value, records: value.records?.map(record => ({ ...record, scripts: record.scripts.map(script => ({ url: script.url, functions: script.functions.map(fn => fn.functionName) })) })) });
const report = { date: '2026-11-27', parent: '95b6f902de', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'default PAL manager, public Input queries and native packets share native touch storage; active/deferred peers retained and released; OS frontend pending',
    defaultNativeTouchTableGate: true, publicInputQueryGate: true, nativePALMixedOriginGate: true, activeTouchPeerLifetimeGate: true,
    retiredTouchPeerGate: true, peerCycleGCGate: true, activePeerVMTeardownGate: true, realMapViewGate: true,
    namedZeroActualJsGate: true, coldAndNamedZeroApiGate: true, allNamedApiZeroGate: false,
    nativeMapDeleteMaintenance: { intervals: nativeMapDelete, apiEntries: 1, actualJsFunctions: 0 },
    fullNativeTouchAdmissionDiagnosticsGate: false, platformFrontendGate: false, fullInputGate: false, fullW3Gate: false, wholeFrameGate: false,
    defaultDirectorEnabled: false, diagnosticOnly: true, performanceComparable: false, engineJS, testBundle, players, zeroApi,
    sourceHashes: Object.fromEntries(sources.map(file => [file, hash(file)])), functional: Object.fromEntries(Object.entries(functional).map(([name, value]) => [name, compact(value)])),
    before, regressions: Object.fromEntries(Object.entries(regressions).map(([name, value]) => [name, compact(value)])),
    execution, operations: compact(operations), cameras, previousBundle: compact(previousBundle), rollback, logs,
    limitations: ['V8 native Map::Delete maintenance counts once after Map materialization; raw API counts are not suppressed or described as zero',
        'capacity/timeout diagnostics and explicit script method/storage/configuration overrides retain existing adapters',
        'host packets and explicit PAL injection prove shared state, not OS message routing or complete input frames',
        'global/source dispatchers, queues, platform ingress, built-in controls and whole Scene resources still need migration gates',
        'full legacy OFF Node/UITransform GC remains outside the accepted scope'] };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n'); console.log('NATIVE_TOUCH_MANAGER_VERIFIED', output);
