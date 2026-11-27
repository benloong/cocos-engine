'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'input-invoke-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'input-invoke-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const engineJS = hash(path.join(directory, 'input-invoke-data/src/cocos-js/cc.js'));
const oldEngineJS = hash(path.join(directory, 'input-api-data/src/cocos-js/cc.js'));
const previousPlayer = hash(path.join(directory, 'input-api-signed-ON/native-2d-m6-gpu.exe'));
const probe = hash('native/tests/2d-poc/component-perf-probe.h');
const checked = (name, fixture, binary = players.ON, bundle = engineJS) => {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    assert.equal(value.fixture, hash('native/tests/2d-poc/' + fixture + '-fixture.js'), name);
    if (value.probe) assert.equal(value.probe, probe, name); return value;
};
const direct = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, checked(name, 'input-invoke', players[name])]));
direct.before = checked('before', 'input-invoke', previousPlayer); direct.old = checked('old-invoke', 'input-invoke', players.ON, oldEngineJS);
for (const [name, value] of Object.entries(direct)) {
    assert.equal(value.runner, hash('native/tests/2d-poc/run-input-invoke.cjs'));
    for (const sample of value.samples) { assert.deepEqual(sample.cases, direct.ON.samples[0].cases, name); assert.equal(sample.native, ['ON', 'old'].includes(name)); }
    assert.equal(value.records.length, value.samples[0].observations.length * value.samples.length);
    for (const record of value.records) {
        if (['ON', 'old'].includes(name)) assert.ok(record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'), record.name);
        else if (record.name === 'return0') assert.ok(record.scripts.some(script => script.url === 'src/cocos-js/cc.js'), 'old adapter calibration');
    }
    for (const sample of value.samples) {
        if (name !== 'before') assert.ok(Object.values(sample.fidelity).every(Boolean), name + ' raw result/type fidelity');
        if (['ON', 'old', 'before'].includes(name)) assert.deepEqual(sample.nativeCases, direct.ON.samples[0].nativeCases);
    }
}
assert.equal(direct.ON.samples.length, 2); assert.deepEqual(direct.ON.samples[0], direct.ON.samples[1]);
assert.equal(direct.old.samples.length, 2); assert.deepEqual(direct.old.samples[0], direct.old.samples[1]);
const corrupt = ['return0', 'return1', 'globalSymbol', 'reflectResult0', 'reflectResult1'];
for (const [name, valid] of Object.entries(direct.before.samples[0].fidelity)) assert.equal(valid, !corrupt.includes(name), 'previous scalar calibration ' + name);
for (const value of [direct.ON, direct.old]) {
    for (const record of value.records.filter(record => record.name === 'sourceAfter')) assert.deepEqual(record.scripts, []);
    for (const name of ['frameOverride', 'clearOverride', 'sourceOverride']) {
        assert.ok(value.records.some(record => record.name === name && record.scripts.some(script => script.url === 'main.js')), 'missing actual user invocation ' + name);
    }
}
const apis = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, checked('api-' + name, 'input-api', players[name])]));
apis.old = checked('old-api', 'input-api', players.ON, oldEngineJS);
for (const value of Object.values(apis)) for (const sample of value.samples) { assert.deepEqual(sample.cases, apis.ON.samples[0].cases); assert.ok(Object.values(sample.fidelity).every(Boolean)); }
const callbacks = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, checked('callback-' + name, 'input-callback', players[name])]));
for (const value of Object.values(callbacks)) for (const sample of value.samples) {
    assert.deepEqual(sample.cases, callbacks.ON.samples[0].cases); assert.ok(Object.values(sample.fidelity).every(Boolean));
}
const fixtures = {
    'input-frame': 'input-frame', 'input-forward': 'input-forward', 'input-dispatch': 'input-dispatch',
    'pointer-input': 'pointer-input', 'touch-manager': 'touch-manager', 'pointer-source': 'pointer-source',
    'pointer-callback': 'pointer-callback', 'pointer-cache': 'pointer-cache', 'pointer-ingress': 'pointer-ingress',
    'frame-maintenance': 'frame-maintenance', 'touch-source': 'pointer-source', execution: 'native-frame-sample',
    scheduler: 'native-scheduler', systems: 'native-systems', 'node-events': 'native-node-events', timers: 'native-component-timers', widgets: 'native-widget', bridge: 'event-bridge',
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
    const file = path.join(directory, 'input-invoke-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const changed = execFileSync('git', ['diff', '--name-only', '259ee6111d', '--', 'cocos', 'pal', 'exports'], { encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean);
assert.deepEqual(changed, ['cocos/core/event/native-event-bridge.jsb.ts', 'cocos/game/director.jsb.ts', 'cocos/input/input-dispatch.jsb.ts', 'cocos/input/pointer-source.jsb.ts']);
const sourceFiles = [...changed,
    ...['NativeEventScope.cpp', 'NativeEventScope.h', 'jsb_input_dispatch.cpp', 'jsb_input_frame.cpp', 'jsb_pointer_source.cpp'].map(file => 'native/cocos/bindings/manual/' + file),
    ...['component-perf-probe.h', 'input-invoke-fixture.js', 'run-input-invoke.cjs', 'verify-input-invoke.cjs'].map(file => 'native/tests/2d-poc/' + file)];
const report = { date: '2026-11-27', parent: '259ee6111d', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'C++ invokes selected input dispatch/frame/source methods with raw Reflect.apply results and errors; the TS adapter roots are removed',
    nativeInputInvocationGate: true, nativeFrameOverrideGate: true, nativeSourceOverrideAndPurgeGate: true,
    rawDispatcherTruthinessGate: true, rawGlobalEventTypeGate: true, actualReflectOverridesGate: true, oldBundleInvocationGate: true,
    vmRestartGate: true, noNewPublicTypesGate: true, webUnchangedGate: true, allInternalBindingsHiddenGate: false,
    genericEventTargetGate: false, sourceEventTargetGate: false, selectedSystemEventGate: false,
    fullInputGate: false, fullW3Gate: false, wholeFrameGate: false, defaultDirectorEnabled: false,
    diagnosticOnly: true, performanceComparable: false, players, engineJS,
    sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])), publicAPIDelta: [],
    direct, apis, callbacks, regressions, cameras, oldExecution, rollback, logs,
    limitations: ['Reflect.apply is read and called in native V8; native/builtin API entries are recorded separately and are not claimed to be zero',
        'only selected user methods are engine-script-free; deliberately invoking a legacy engine method still executes that method',
        'the source listener table/emitter, generic EventTarget and selected SystemEvent emitter still have TS paths; no complete source-service acceptance is claimed',
        'old bundles still create compatibility adapters but the new player does not retain or call them; old players keep their original adapter behavior',
        'remaining node callback wrappers, devices, controls, constructor/prototype migration and internal binding visibility remain pending',
        'no CPU, allocation or GC performance improvement is established; wider platform, hardware-touch, multiwindow and background gates remain open'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_INPUT_INVOKE_VERIFIED', output);
