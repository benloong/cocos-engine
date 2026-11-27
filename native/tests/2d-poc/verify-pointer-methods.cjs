'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'pointer-methods-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'pointer-methods-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const engineJS = hash(path.join(directory, 'input-invoke-data/src/cocos-js/cc.js'));
const oldEngineJS = hash(path.join(directory, 'input-api-data/src/cocos-js/cc.js'));
const previousPlayer = hash(path.join(directory, 'source-role-signed-ON/native-2d-m6-gpu.exe'));
const probe = hash('native/tests/2d-poc/component-perf-probe.h');
function checked(name, fixture, binary = players.ON, bundle = engineJS) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    assert.equal(value.fixture, hash('native/tests/2d-poc/' + fixture + '-fixture.js'), name);
    if (value.probe) assert.equal(value.probe, probe, name); return value;
}
const direct = {};
for (const mode of ['ON', 'OFF', 'components-only', 'before', 'old']) {
    const native = ['ON', 'old'].includes(mode);
    const value = checked(mode, 'pointer-methods', mode === 'before' ? previousPlayer : players[mode === 'old' ? 'ON' : mode], mode === 'old' ? oldEngineJS : engineJS);
    assert.equal(value.runner, hash('native/tests/2d-poc/run-pointer-methods.cjs')); direct[mode] = value;
    assert.equal(value.samples.length, native ? 2 : 1);
    for (const sample of value.samples) {
        assert.deepEqual(sample.cases, direct.ON.samples[0].cases, mode); assert.equal(sample.cases.bigNumeric, 96);
        assert.equal(sample.cases.numeric, 8); assert.equal(sample.cases.errors, 7); assert.equal(sample.cases.modified, true); assert.equal(sample.cases.inputError, true); assert.equal(sample.cases.inputAccessors, true);
    }
    if (native) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, value.samples[0].observations.length * value.samples.length);
    for (const record of value.records) {
        if (native) assert.ok(record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'), record.operation);
        if (!native && record.operation === 'getLocation') assert.ok(record.scripts.some(script => script.url === 'src/cocos-js/cc.js'), 'old method calibration');
    }
}
const fixtures = {
    'input-forward': 'input-forward', 'pointer-source': 'pointer-source', 'touch-source': 'pointer-source',
    'mouse-role': 'source-role', 'touch-role': 'source-role', 'input-dispatch': 'input-dispatch', 'input-api': 'input-api', 'input-invoke': 'input-invoke', 'input-callback': 'input-callback',
    'pointer-cache': 'pointer-cache', 'pointer-callback': 'pointer-callback', 'pointer-ingress': 'pointer-ingress',
    'input-frame': 'input-frame', 'pointer-input': 'pointer-input', 'touch-manager': 'touch-manager', 'touch-state': 'touch-state', 'node-touch': 'node-touch', 'node-touch-state': 'node-touch-state',
    'frame-maintenance': 'frame-maintenance', 'native-frame-sample': 'native-frame-sample', 'native-scheduler': 'native-scheduler', 'native-systems': 'native-systems',
    'node-events': 'native-node-events', 'component-timers': 'native-component-timers', widgets: 'native-widget',
};
const regressions = Object.fromEntries(Object.entries(fixtures).map(([name, fixture]) => [name, checked(name, fixture)]));
for (const name of ['mouse-role', 'touch-role']) {
    assert.equal(regressions[name].runner, hash('native/tests/2d-poc/run-source-role.cjs'));
    for (const record of regressions[name].records) assert.ok(record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'), name + ':' + record.operation);
}
for (const record of regressions['input-dispatch'].records.filter(record => ['empty', 'miss', 'afterOff', 'invalidTarget'].includes(record.operation))) assert.deepEqual(record.scripts, []);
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
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release$/m); assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '$', 'm'));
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
    const file = path.join(directory, 'pointer-methods-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
assert.equal(execFileSync('git', ['diff', '--name-only', '5304a1a219', '--', 'cocos', 'pal', 'exports'], { encoding: 'utf8' }).trim(), '', 'TS/JSB/Web/declarations changed');
const implementation = fs.readFileSync('native/cocos/bindings/manual/NativePointerMethods.cpp', 'utf8');
assert.doesNotMatch(implementation, /se::Class::create|defineFunction\(|evalString|compileScript|unique_ptr|shared_ptr/);
for (const name of ['jsb_pointer_source.cpp', 'jsb_pointer_dispatcher.cpp', 'jsb_touch.cpp', 'jsb_node_events.cpp']) {
    const file = 'native/cocos/bindings/manual/' + name;
    const registrations = text => text.split(/\r?\n/).filter(line => /defineFunction\(|se::Class::create/.test(line));
    assert.deepEqual(registrations(fs.readFileSync(file, 'utf8')), registrations(execFileSync('git', ['show', '5304a1a219:' + file], { encoding: 'utf8' })), 'binding exports ' + file);
}
const sourceFiles = ['native/CMakeLists.txt',
    ...['NativePointerMethods.cpp', 'NativePointerMethods.h', 'jsb_pointer_dispatcher.cpp', 'jsb_pointer_dispatcher.h', 'jsb_pointer_source.cpp', 'jsb_touch.cpp', 'jsb_node_events.cpp'].map(file => 'native/cocos/bindings/manual/' + file),
    ...['component-perf-probe.h', 'pointer-methods-fixture.js', 'run-pointer-methods.cjs', 'verify-pointer-methods.cjs'].map(file => 'native/tests/2d-poc/' + file)];
const report = { date: '2026-11-27', parent: '5304a1a219', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'Existing public Event/Mouse/Touch methods, vector creation and math, and singleton Input pointer dispatch run in C++',
    publicPointerMethodGate: true, nativeVectorAndCoordinateGate: true, rawNumericSemanticsGate: true, nativeTouchCloneGate: true,
    singletonPointerDispatchMethodGate: true, pointerLocationMetadataGate: true, vmRestartGate: true, oldBundleGate: true,
    noNewPublicTypesGate: true, noNewBindingEntryPointsGate: true, noJSBAlgorithmAddedGate: true, webUnchangedGate: true,
    nativePublicConstructorGate: false, fullViewServiceGate: false, allInputInstancesGate: false, allInternalBindingsHiddenGate: false,
    nativeCallbackStorageGate: false, sourceEventTargetGate: false, genericEventTargetGate: false,
    fullInputGate: false, fullW3Gate: false, wholeFrameGate: false, defaultDirectorEnabled: false,
    diagnosticOnly: true, performanceComparable: false, players, engineJS, publicAPIDelta: [],
    sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])), direct, regressions, cameras, rollback, logs,
    limitations: ['constructors and legacy prototype ancestry remain in TS/JSB; only existing method bodies and clone construction are accepted here',
        'public event data and vector results remain compatible VM views; native private callback storage and complete binding hiding remain pending',
        'default View coordinate helpers are executed in C++ inside pointer methods; this is not acceptance of the full View service or direct View API',
        'Input pointer methods are installed on the singleton; borrowed receivers keep dynamic emit behavior but other Input constructors and state are not fully migrated',
        'explicit user delegation to a saved legacy method, deprecated/compatibility wrappers, source on and remaining node listener wrappers can still execute engine TS',
        'BigInt subtraction/division stays native and is compared with JS operators; native/builtin API entries are not declared zero and no CPU/allocation/GC improvement is claimed',
        'unchanged no-VM core binaries were rerun; new public VM-method semantics are covered in the actual V8 player, not claimed as a new VM-independent event object model',
        'physical touch, other devices/platforms, controls, constructor migration and whole-frame/default promotion gates remain open'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_POINTER_METHODS_VERIFIED', output);
