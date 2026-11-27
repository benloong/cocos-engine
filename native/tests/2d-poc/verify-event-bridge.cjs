'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'event-bridge-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'event-bridge-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const engine = name => hash(path.join(directory, name + '-data/src/cocos-js/cc.js'));
const engineJS = engine('event-bridge'), oldStage15 = engine('input-callback'), oldStage14 = engine('pointer-callback');
const previousPlayer = hash(path.join(directory, 'input-callback-signed-ON/native-2d-m6-gpu.exe'));
const probe = hash('native/tests/2d-poc/component-perf-probe.h');
const checked = (name, fixture, binary = players.ON, bundle = engineJS) => {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    assert.equal(value.fixture, hash('native/tests/2d-poc/' + fixture + '-fixture.js'), name);
    if (value.probe) assert.equal(value.probe, probe, name); return value;
};
const direct = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, checked(name, 'event-bridge', players[name])]));
direct.before = checked('before', 'event-bridge', previousPlayer);
direct.old = checked('old-bridge', 'event-bridge', players.ON, oldStage15);
for (const [name, value] of Object.entries(direct)) {
    assert.equal(value.runner, hash('native/tests/2d-poc/run-event-bridge.cjs'));
    for (const sample of value.samples) {
        assert.deepEqual(sample.cases, direct.ON.samples[0].cases, name);
        assert.equal(sample.native, ['ON', 'old'].includes(name));
    }
    assert.equal(value.records.length, value.samples[0].observations.length * value.samples.length);
    for (const record of value.records) {
        if (['ON', 'old'].includes(name)) {
            if (record.name.startsWith('identity')) assert.deepEqual(record.scripts, []);
            else assert.ok(record.scripts.length && record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'));
        } else assert.ok(record.scripts.length, 'script reference calibration');
    }
}
assert.equal(direct.ON.samples.length, 2); assert.deepEqual(direct.ON.samples[0], direct.ON.samples[1]);
const input = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, checked('input-' + name, 'input-callback', players[name])]));
input.before = checked('before-input', 'input-callback', previousPlayer);
input.old = checked('old-input', 'input-callback', players.ON, oldStage14);
for (const value of Object.values(input)) for (const sample of value.samples) {
    assert.deepEqual(sample.cases, input.ON.samples[0].cases);
    assert.ok(Object.values(sample.fidelity).every(value => value === true));
}
const helpers = ['eventIdentity', 'invokeScriptEvent', 'callNativeEvent'];
const engineFunctions = record => record.scripts.filter(script => script.url === 'src/cocos-js/cc.js').flatMap(script => script.functions.map(fn => fn.functionName));
for (const record of input.ON.records) assert.ok(!engineFunctions(record).some(name => helpers.includes(name)), record.name);
for (const helper of helpers) assert.ok(input.before.records.some(record => engineFunctions(record).includes(helper)), 'previous helper execution ' + helper);
assert.ok(input.ON.records.some(record => record.name === 'reentry' && engineFunctions(record).includes('on')), 'pending registration work must remain visible');
assert.ok(input.ON.records.some(record => record.name === 'nodeError' && engineFunctions(record).includes('dispatch')), 'pending node wrapper must remain visible');
assert.ok(input.old.records.some(record => record.name === 'selected' && engineFunctions(record).includes('invokeScriptEvent')), 'old bundle uses old helper');
for (const name of ['empty', 'afterOff', 'afterOnce', 'afterErrors', 'afterDrain']) {
    for (const sample of input.ON.samples) assert.equal(sample.counts[name], 0);
    for (const record of input.ON.records.filter(record => record.name === name)) assert.deepEqual(record.scripts, []);
}
const fixtures = {
    'input-frame': 'input-frame', 'input-forward': 'input-forward', 'input-dispatch': 'input-dispatch',
    'pointer-input': 'pointer-input', 'touch-manager': 'touch-manager', 'pointer-source': 'pointer-source',
    'pointer-callback': 'pointer-callback', 'pointer-cache': 'pointer-cache', 'pointer-ingress': 'pointer-ingress',
    'frame-maintenance': 'frame-maintenance', 'touch-source': 'pointer-source', execution: 'native-frame-sample',
    scheduler: 'native-scheduler', systems: 'native-systems', 'node-events': 'native-node-events', timers: 'native-component-timers', widgets: 'native-widget',
};
const regressions = Object.fromEntries(Object.entries(fixtures).map(([name, fixture]) => [name, checked(name, fixture)]));
const previous = Object.fromEntries(['scheduler', 'systems', 'node-events', 'timers'].map(name => [name, checked('before-' + name, fixtures[name], previousPlayer)]));
assert.deepEqual(regressions.scheduler.entries, { initialized: 1, waiting: 1, due: 3, paused: 1, removed: 1 });
assert.deepEqual(previous.scheduler.entries, { initialized: 0, waiting: 0, due: 1, paused: 0, removed: 0 });
for (const name of ['trace', 'corpus', 'collisionTrace']) assert.deepEqual(regressions.scheduler[name], previous.scheduler[name]);
assert.deepEqual(regressions['node-events'].signalEntries, { empty: 0, subscribed: 10, removed: 0, once: 12, complete: 0 });
assert.deepEqual(previous['node-events'].signalEntries, { empty: 0, subscribed: 5, removed: 0, once: 4, complete: 0 });
assert.deepEqual(regressions['node-events'].signalOrder, previous['node-events'].signalOrder);
assert.equal(regressions.timers.counters.userHooks, 4); assert.equal(previous.timers.counters.userHooks, 2);
assert.deepEqual(regressions.timers.trace, previous.timers.trace);
assert.equal(regressions.systems.entries.subscribed, 12); assert.equal(previous.systems.entries.subscribed, 6);
assert.deepEqual(regressions.systems.order, previous.systems.order);
const beforeMaintenance = checked('before-maintenance', 'frame-maintenance', previousPlayer);
for (const sample of regressions['frame-maintenance'].samples) {
    assert.equal(sample.counts.updateOverride, 3); assert.equal(sample.counts.shrinkOverride, 3);
    assert.deepEqual(sample.cases, beforeMaintenance.samples[0].cases);
}
for (const sample of beforeMaintenance.samples) { assert.equal(sample.counts.updateOverride, 1); assert.equal(sample.counts.shrinkOverride, 1); }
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
const oldExecution = checked('old-execution', 'native-frame-sample', players.ON, oldStage15);
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
for (const launch of rollback.launches.filter(value => value.option === 'ON')) assert.deepEqual(launch.layoutSignals.counters, { empty: 0, once: 6, after: 0, invalid: 0 });
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(player(name, true)));
    assert.doesNotMatch(fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8').match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
}
const logs = {};
for (const [name, markers] of Object.entries({ core: ['NATIVE_POINTER_INPUT_OK noVM=true', 'NATIVE_TOUCH_STATE_OK noVM=true', 'NATIVE_TOUCH_CLAIMS_OK noVM=true', 'NATIVE_POINTER_DISPATCHER_OK', 'NATIVE_RUNTIME_EVENTS_OK'],
    'node-core': ['NATIVE_NODE_POINTER_OK noVM=true'], tsc: ['TSC_OK'], jest: ['54 passed'], web: ['M6_GPU_ENGINE_READY'] })) {
    const file = path.join(directory, 'event-bridge-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const changed = execFileSync('git', ['diff', '--name-only', '4ececdc669', '--', 'cocos', 'pal', 'exports'], { encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean);
assert.deepEqual(changed, ['cocos/core/event/native-event-bridge.jsb.ts']);
const sourceFiles = [...changed, 'native/cocos/bindings/manual/NativeEventScope.cpp', 'native/cocos/bindings/manual/NativeEventScope.h',
    'native/tests/2d-poc/component-perf-probe.h', ...['event-bridge-fixture.js', 'run-event-bridge.cjs', 'verify-event-bridge.cjs', 'frame-maintenance-fixture.js', 'run-frame-maintenance.cjs',
        'native-node-events-fixture.js', 'native-scheduler-fixture.js', 'native-component-timers-fixture.js', 'native-systems-fixture.js', 'component-ui-fixture.js', 'run-component-release-rollback.cjs'].map(file => 'native/tests/2d-poc/' + file)];
const report = { date: '2026-11-27', parent: '4ececdc669', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'internal event identities and invocation/error scopes run in C++; JSB selects bindings and retains the old-player fallback',
    nativeIdentityGate: true, nativeInvocationScopeGate: true, rawErrorAndNestedScopeGate: true, identityGCGate: true,
    noNewPublicTypesGate: true, allInternalBindingsHiddenGate: false, webUnchangedGate: true, vmRestartGate: true,
    inputRegistrationGate: false, sourceEventTargetGate: false, selectedSystemEventGate: false,
    fullInputGate: false, fullW3Gate: false, wholeFrameGate: false, defaultDirectorEnabled: false,
    diagnosticOnly: true, performanceComparable: false, players, engineJS,
    sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])), publicAPIDelta: [],
    direct, input, regressions, previous, beforeMaintenance, cameras, oldExecution, rollback, logs,
    limitations: ['identity and scope helpers are internal native function bindings, not new user API or classes',
        'existing internal bootstrap members on jsb and internal controller bindings have not all been removed; an underscore is not an isolation boundary',
        'the direct OFF/previous-player helper fixture is an explicit JS reference; the actual fallback is separately exercised by new-bundle/old-player Input and component regressions',
        'an old bundle ignores the returned native functions and keeps its TS helper implementation, as calibrated by selected Input callbacks',
        'Input registration, node wrappers, source targets and selected compatibility forwarding still execute script; no full source or event service acceptance is claimed',
        'raw V8/native-function API entries are distinct from script execution and remain observable; no timing/allocation/GC performance improvement is claimed',
        'real OS evidence covers a posted WM_MOUSEMOVE in one Windows window; hardware touch, other devices, background, multiwindow and cross-platform gates remain open'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_EVENT_BRIDGE_VERIFIED', output);
