'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output, 'expected result-directory acceptance.json');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'node-pointer-' + name + '.json'), 'utf8'));
const engineJS = hash(path.join(directory, 'node-pointer-data/src/cocos-js/cc.js'));
const snapshot = (name, ordinary = false) => path.join(directory, 'node-pointer-' + (ordinary ? 'release-' : 'signed-') + name);
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(path.join(snapshot(name), 'native-2d-m6-gpu.exe'))]));
const mouse = Object.fromEntries(['mouse', 'mouse-OFF', 'mouse-components-only', 'mouse-before'].map(name => [name, read(name)]));
for (const [name, value] of Object.entries(mouse)) {
    const player = name === 'mouse' ? players.ON : name === 'mouse-before'
        ? hash(path.join(directory, 'pointer-registry-signed-ON/native-2d-m6-gpu.exe')) : players[name.slice('mouse-'.length)];
    assert.equal(value.player, player); assert.equal(value.engineJS, engineJS);
    assert.equal(value.fixture, hash('native/tests/2d-poc/node-mouse-fixture.js'));
    assert.deepEqual(value.samples[0].cases, mouse.mouse.samples[0].cases);
}
assert.equal(mouse.mouse.samples.length, 2); assert.deepEqual(mouse.mouse.samples[0], mouse.mouse.samples[1]);
for (const [name, value] of Object.entries(mouse)) assert.equal(value.samples[0].cleanupMouseFlag, name === 'mouse-OFF' || name === 'mouse-components-only');
const zeroOperations = ['miss', 'masked', 'blocked', 'windowEnter', 'cleanup'];
for (const sample of mouse.mouse.samples) for (const name of zeroOperations) assert.equal(sample.counts[name], 0);
assert.equal(mouse.mouse.records.length, Object.keys(mouse.mouse.samples[0].counts).length * 2);
for (const name of zeroOperations) {
    const records = mouse.mouse.records.filter(record => record.operation === name); assert.equal(records.length, 2);
    for (const record of records) assert.deepEqual(record.scripts, []);
}
const registry = Object.fromEntries(['ON', 'OFF'].map(name => [name, read('registry-' + name)]));
for (const [name, value] of Object.entries(registry)) {
    assert.equal(value.player, players[name]); assert.equal(value.engineJS, engineJS);
    assert.equal(value.fixture, hash('native/tests/2d-poc/pointer-registry-fixture.js'));
    assert.deepEqual({ ...value.samples[0].cases, gc: undefined }, { ...registry.ON.samples[0].cases, gc: undefined });
}
assert.equal(registry.ON.samples[0].cases.gc, true); assert.equal(registry.OFF.samples[0].cases.gc, false);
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
assert.equal(previousBundle.engineJS, hash(path.join(directory, 'pointer-registry-data/src/cocos-js/cc.js')));
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(path.join(snapshot(name, true), 'native-2d-m6-gpu.exe')));
    const cache = fs.readFileSync(path.join(snapshot(name, true), 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
}
const parity = read('parity'); assert.equal(parity.numericCases, 1152); assert.equal(parity.maximumRelativeError, 0);
const logs = { mouse: ['core.log', /NATIVE_NODE_POINTER_OK noVM=true/], pointer: ['registry-core.log', /NATIVE_POINTER_DISPATCHER_OK/],
    events: ['unit.log', /NATIVE_RUNTIME_EVENTS_OK/], widget: ['widget-core.log', /WIDGET_CORE_OK/], smoke: ['smoke.log', /native 2D PoC: PASS/],
    tsc: ['tsc.log', /TSC_OK/], jest: ['jest.log', /Tests:\s+54 passed/], web: ['web.log', /M6_GPU_ENGINE_READY/] };
for (const [file, pattern] of Object.values(logs)) assert.match(fs.readFileSync(path.join(directory, 'node-pointer-' + file), 'utf8'), pattern);
const changed = execFileSync('git', ['diff', '--name-only', 'eaedc51985', '--', 'cocos'], { encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean);
assert.ok(changed.length > 0); for (const file of changed) assert.ok(file.endsWith('.jsb.ts'), 'Web implementation changed: ' + file);
const sources = [...changed, 'native/CMakeLists.txt', 'native/cocos/core/input/PointerEvent.h', 'native/cocos/core/input/NodePointerProcessor.h',
    'native/cocos/core/input/NodePointerProcessor.cpp', 'native/cocos/core/input/PointerEventDispatcher.h', 'native/cocos/core/input/PointerEventDispatcher.cpp',
    'native/cocos/core/scene-graph/NodeEventProcessor.h', 'native/cocos/bindings/manual/jsb_node_shell.cpp',
    'native/cocos/bindings/manual/jsb_node_events.h', 'native/cocos/bindings/manual/jsb_node_events.cpp',
    'native/cocos/bindings/manual/jsb_pointer_dispatcher.h', 'native/cocos/bindings/manual/jsb_pointer_dispatcher.cpp',
    'native/tests/2d-poc/component-perf-probe.h', 'native/tests/2d-poc/native/CMakeLists.txt', 'native/tests/2d-poc/test-node-pointer.cpp',
    'native/tests/2d-poc/node-mouse-fixture.js', 'native/tests/2d-poc/run-node-mouse.cjs', 'native/tests/2d-poc/verify-node-mouse.cjs'];
const report = { date: '2026-11-27', parent: 'eaedc51985', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'default node mouse hit/hover handling verified; Touch state/handlers and platform payload routing remain pending',
    defaultNativeMouseGate: true, mouseWithoutVMGate: true, emptySteadyGate: true, nativePointerGCGate: true, legacyOFFPointerGCGate: false,
    fullNativePointerHandlersGate: false, fullNativePointerStateGate: false, fullInputGate: false, fullW3Gate: false, wholeFrameGate: false,
    diagnosticOnly: true, performanceComparable: false, engineJS, sourceHashes: Object.fromEntries(sources.map(file => [file, hash(file)])),
    mouse, registry, execution, operations, cameras, regressions, previousBundle, rollback, parity,
    logs: Object.fromEntries(Object.entries(logs).map(([name, [file]]) => [name, { file: 'node-pointer-' + file, sha256: hash(path.join(directory, 'node-pointer-' + file)) }])),
    limitations: ['native-origin Windows mouse payloads are injected by the test host, not real OS window messages',
        'registered processors without a matching native UITransform still use the legacy adapter',
        'mouse facade is created lazily for selected JS callbacks or user overrides; callback wrappers still execute JS around user code',
        'eligibility flags, dispatching Touch, claims, touch handlers/cancellation and platform input frontend remain in existing adapters',
        'full legacy OFF retains detached Node/UITransform after listener removal, as recorded in the preceding milestone',
        'legacy OFF cleanup leaves its mouse eligibility flag set after clearing listeners; native path matches preceding Director ON cleanup',
        'zero-JS/API mouse intervals cover only the five named operations; positive native C++ hit/propagation is verified without a JS VM',
        'no pointer performance timing claim; real window routing, built-in controls and remaining lifecycle/resource/platform gates pending'],
    next: 'native Touch state, claims, default touch handling/cancellation with JSB views, then native platform payloads and built-in controls' };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n'); console.log('NATIVE_NODE_MOUSE_VERIFIED', output);
