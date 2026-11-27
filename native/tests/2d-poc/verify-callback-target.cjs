'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'callback-target-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'callback-target-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
// This batch changes only C++ bindings. Use the exact previous release bundle.
const engineJS = hash(path.join(directory, 'input-invoke-data/src/cocos-js/cc.js'));
const oldEngineJS = hash(path.join(directory, 'input-api-data/src/cocos-js/cc.js'));
const probe = hash('native/tests/2d-poc/component-perf-probe.h');
function checked(name, fixture, binary = players.ON, bundle = engineJS) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    assert.equal(value.fixture, hash('native/tests/2d-poc/' + fixture + '-fixture.js'), name);
    if (value.probe) assert.equal(value.probe, probe, name); return value;
}
const direct = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, checked(name, 'callback-target', players[name])]));
direct.before = checked('before', 'callback-target', hash(path.join(directory, 'input-invoke-signed-ON/native-2d-m6-gpu.exe')));
direct.old = checked('old', 'callback-target', players.ON, oldEngineJS);
for (const [name, value] of Object.entries(direct)) {
    const native = ['ON', 'old'].includes(name);
    assert.equal(value.runner, hash('native/tests/2d-poc/run-callback-target.cjs'));
    assert.equal(value.samples.length, native ? 2 : 1);
    for (const sample of value.samples) {
        assert.equal(sample.native, native); assert.deepEqual(sample.cases, direct.ON.samples[0].cases, name);
        if (native) assert.equal(sample.collected, true);
    }
    if (native) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, value.samples[0].observations.length * value.samples.length);
    for (const record of value.records) {
        if (native) assert.ok(record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'), name + ':' + record.name);
        else if (record.name === 'emit') assert.ok(record.scripts.some(script => script.url === 'src/cocos-js/cc.js'), 'legacy loop calibration');
    }
}
const fixtures = {
    'input-forward': 'input-forward', 'pointer-source': 'pointer-source', 'touch-source': 'pointer-source',
    'input-dispatch': 'input-dispatch', 'input-api': 'input-api', 'input-invoke': 'input-invoke', 'input-callback': 'input-callback',
    'pointer-cache': 'pointer-cache', 'pointer-callback': 'pointer-callback', 'pointer-ingress': 'pointer-ingress',
    'input-frame': 'input-frame', 'pointer-input': 'pointer-input', 'touch-manager': 'touch-manager', 'frame-maintenance': 'frame-maintenance',
    'native-frame-sample': 'native-frame-sample', 'native-scheduler': 'native-scheduler', 'native-systems': 'native-systems',
    'node-events': 'native-node-events', 'component-timers': 'native-component-timers', widgets: 'native-widget',
};
const regressions = Object.fromEntries(Object.entries(fixtures).map(([name, fixture]) => [name, checked(name, fixture)]));
for (const record of regressions['input-forward'].records) {
    for (const script of record.scripts) if (script.url === 'src/cocos-js/cc.js') {
        // This fixture's once callback explicitly constructs a legacy EventMouse
        // for nested input. Keep that execution visible, outside the kernel gate.
        assert.equal(record.operation, 'once', 'forward emitter ran TS: ' + record.operation);
        assert.ok(script.functions.every(fn => ['Event', 'EventMouse'].includes(fn.functionName)), 'forward callback algorithm ran TS');
    }
}
for (const record of regressions['pointer-source'].records) for (const script of record.scripts) {
    if (script.url === 'src/cocos-js/cc.js') for (const fn of script.functions) {
        assert.ok(!['emit', 'cancel', 'cancelAll', 'purgeCanceled', 'removeByCallback', 'removeByTarget', 'check', 'reset'].includes(fn.functionName), 'source callback kernel ran TS');
    }
}
const execution = regressions['native-frame-sample']; assert.equal(execution.entries.max, 0);
for (const frame of execution.samples) for (const phase of ['end', 'gap']) {
    assert.equal(frame[phase].v8Entries, 0); assert.equal(frame[phase].promiseReactions, 0); assert.deepEqual(frame[phase].executedFunctions, []);
}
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
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(player(name, true)));
    assert.doesNotMatch(fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8').match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
}
const logs = {};
for (const [name, markers] of Object.entries({ core: ['NATIVE_POINTER_INPUT_OK noVM=true', 'NATIVE_TOUCH_STATE_OK noVM=true', 'NATIVE_TOUCH_CLAIMS_OK noVM=true', 'NATIVE_POINTER_DISPATCHER_OK', 'NATIVE_RUNTIME_EVENTS_OK'],
    'node-core': ['NATIVE_NODE_POINTER_OK noVM=true'], tsc: ['TSC_OK'], jest: ['54 passed'], web: ['M6_GPU_ENGINE_READY'] })) {
    const file = path.join(directory, 'callback-target-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const changed = execFileSync('git', ['diff', '--name-only', 'bc4148f15e', '--', 'cocos', 'pal', 'exports'], { encoding: 'utf8' }).trim();
assert.equal(changed, '', 'no TS/JSB/Web source or public declaration changes');
const implementation = fs.readFileSync('native/cocos/bindings/manual/NativeCallbackTarget.cpp', 'utf8');
assert.doesNotMatch(implementation, /se::Class::create|defineFunction\(|defineProperty\(|unique_ptr|shared_ptr/);
const sourceFiles = ['native/CMakeLists.txt',
    ...['NativeCallbackTarget.cpp', 'NativeCallbackTarget.h', 'jsb_input_dispatch.cpp', 'jsb_pointer_source.cpp'].map(file => 'native/cocos/bindings/manual/' + file),
    ...['component-perf-probe.h', 'callback-target-fixture.js', 'run-callback-target.cjs', 'verify-callback-target.cjs'].map(file => 'native/tests/2d-poc/' + file)];
const report = { date: '2026-11-27', parent: 'bc4148f15e', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'C++ callback kernel handles SystemEvent and installed pointer-source target methods, preserving live VM list behavior',
    callbackKernelGate: true, selectedSystemEventEmitterGate: true, installedPointerTargetEmitterGate: true,
    noNewPublicTypesGate: true, noJSBAlgorithmAddedGate: true, webUnchangedGate: true, vmRestartGate: true,
    nativeCallbackStorageGate: false, allInternalBindingsHiddenGate: false, genericEventTargetGate: false,
    fullSystemEventGate: false, sourceEventTargetGate: false, fullInputGate: false, fullW3Gate: false, wholeFrameGate: false, defaultDirectorEnabled: false,
    diagnosticOnly: true, performanceComparable: false, players, engineJS, publicAPIDelta: [],
    sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])), direct, regressions, cameras, rollback, logs,
    limitations: ['the canonical compatibility callback table/list/info data still live in VM objects; this is an algorithm migration, not final private native storage',
        'internal prototypes have no exported class or constructor but remain reachable through existing private fields; complete binding hiding is pending',
        'free reset entries use a C++ LIFO cache; no allocation, shrink, GC-time or CPU performance improvement is established',
        'legacy source rows are converted at installation; their original TS pool ownership is not removed by this batch',
        'source conversion and default registered source callbacks with extra listeners still execute TS; only the callback emitter is accepted',
        'the forwarding regression once callback explicitly constructs legacy EventMouse/Event objects; that engine execution remains recorded',
        'SystemEvent constructor/registration initialization remains in the existing shell; generic EventTarget and other Input constructors are not migrated',
        'private storage accessors and user overrides remain observable; deliberately delegating to legacy engine methods still executes those methods',
        'unchanged no-VM core binaries were rerun; no new VM-independent callback storage is claimed',
        'native/builtin API entries are recorded separately from actual JS; no performance comparison or wider platform/input-device acceptance is claimed'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_CALLBACK_TARGET_VERIFIED', output);
