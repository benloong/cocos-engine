'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'source-role-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'source-role-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const engineJS = hash(path.join(directory, 'input-invoke-data/src/cocos-js/cc.js'));
const oldEngineJS = hash(path.join(directory, 'input-api-data/src/cocos-js/cc.js'));
const previousPlayer = hash(path.join(directory, 'callback-target-signed-ON/native-2d-m6-gpu.exe'));
const probe = hash('native/tests/2d-poc/component-perf-probe.h');
function checked(name, fixture, binary = players.ON, bundle = engineJS) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    assert.equal(value.fixture, hash('native/tests/2d-poc/' + fixture + '-fixture.js'), name);
    if (value.probe) assert.equal(value.probe, probe, name); return value;
}
const direct = {};
for (const profile of ['mouse', 'touch']) {
    direct[profile] = {};
    for (const mode of ['ON', 'OFF', 'components-only', 'before', 'old']) {
        const native = ['ON', 'old'].includes(mode);
        const value = checked(profile + '-' + mode, 'source-role', mode === 'before' ? previousPlayer : players[mode === 'old' ? 'ON' : mode], mode === 'old' ? oldEngineJS : engineJS);
        assert.equal(value.runner, hash('native/tests/2d-poc/run-source-role.cjs')); direct[profile][mode] = value;
        assert.equal(value.samples.length, native ? 2 : 1);
        for (const sample of value.samples) { assert.equal(sample.touchProfile, profile === 'touch'); assert.deepEqual(sample.cases, direct[profile].ON.samples[0].cases, profile + ':' + mode); }
        if (native) assert.deepEqual(value.samples[0], value.samples[1]);
        assert.equal(value.records.length, Object.keys(value.samples[0].counts).length * value.samples.length);
        for (const record of value.records) {
            if (native) assert.ok(record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'), record.operation);
            if (mode === 'before' && record.operation === 'beforeDefault') assert.ok(record.scripts.some(script => script.url === 'src/cocos-js/cc.js'), 'previous source conversion calibration');
        }
    }
}
const fixtures = {
    'callback-target': 'callback-target', 'input-forward': 'input-forward', 'pointer-source': 'pointer-source', 'touch-source': 'pointer-source',
    'input-dispatch': 'input-dispatch', 'input-api': 'input-api', 'input-invoke': 'input-invoke', 'input-callback': 'input-callback',
    'pointer-cache': 'pointer-cache', 'pointer-callback': 'pointer-callback', 'pointer-ingress': 'pointer-ingress',
    'input-frame': 'input-frame', 'pointer-input': 'pointer-input', 'touch-manager': 'touch-manager', 'frame-maintenance': 'frame-maintenance',
    'native-frame-sample': 'native-frame-sample', 'native-scheduler': 'native-scheduler', 'native-systems': 'native-systems',
    'node-events': 'native-node-events', 'component-timers': 'native-component-timers', widgets: 'native-widget',
};
const regressions = Object.fromEntries(Object.entries(fixtures).map(([name, fixture]) => [name, checked(name, fixture)]));
assert.equal(regressions['callback-target'].runner, hash('native/tests/2d-poc/run-callback-target.cjs'));
for (const name of ['pointer-source', 'touch-source']) for (const record of regressions[name].records.filter(record => record.operation === 'sourceMutation')) {
    for (const script of record.scripts) if (script.url === 'src/cocos-js/cc.js') for (const fn of script.functions) {
        // The existing fixture explicitly calls public event math helpers and
        // the source's TS on wrapper. Keep those separate from conversion.
        assert.ok(!['Event', 'EventMouse', 'EventTouch', '_ccprivate$_getLocation', '_ccprivate$_dispatchEvent', '_simulateEventTouch', '_dispatchEventMouse', '_dispatchEventTouch'].includes(fn.functionName), 'source conversion ran TS');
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
    const file = path.join(directory, 'source-role-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const changed = execFileSync('git', ['diff', '--name-only', '0aac2d4892', '--', 'cocos', 'pal', 'exports'], { encoding: 'utf8' }).trim();
assert.equal(changed, '', 'TS/JSB/Web sources and user declarations must be unchanged');
for (const name of ['jsb_pointer_source.cpp', 'NativeCallbackTarget.cpp']) {
    const file = 'native/cocos/bindings/manual/' + name;
    const registrations = text => text.split(/\r?\n/).filter(line => /defineFunction\(|se::Class::create/.test(line));
    const previous = execFileSync('git', ['show', '0aac2d4892:' + file], { encoding: 'utf8' });
    assert.deepEqual(registrations(fs.readFileSync(file, 'utf8')), registrations(previous), 'binding export delta ' + file);
}
const sourceFiles = [
    ...['NativeCallbackTarget.cpp', 'NativeCallbackTarget.h', 'jsb_pointer_source.cpp'].map(file => 'native/cocos/bindings/manual/' + file),
    'native/cocos/core/input/PointerInput.cpp', 'native/cocos/core/input/PointerInput.h',
    ...['test-pointer-input.cpp', 'component-perf-probe.h', 'source-role-fixture.js', 'run-source-role.cjs', 'verify-source-role.cjs'].map(file => 'native/tests/2d-poc/' + file)];
for (const file of sourceFiles.filter(file => /\.(cpp|h)$/.test(file))) assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /unique_ptr|shared_ptr/);
const report = { date: '2026-11-27', parent: '0aac2d4892', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'Native pointer conversion delivers full source packets before input selection; C++ executes default source callbacks in their live listener positions',
    ordinarySourceConversionGate: true, nativeSourceDefaultCallbackGate: true, sourceListenerMutationGate: true, rawTouchBatchGetterGate: true,
    vmRestartGate: true, oldBundleGate: true, noNewPublicTypesGate: true, noNewBindingEntryPointsGate: true, noJSBAlgorithmAddedGate: true, webUnchangedGate: true,
    allSourceConversionGate: false, sourceEventTargetGate: false, nativeCallbackStorageGate: false, allInternalBindingsHiddenGate: false,
    genericEventTargetGate: false, fullInputGate: false, fullW3Gate: false, wholeFrameGate: false, defaultDirectorEnabled: false,
    diagnosticOnly: true, performanceComparable: false, players, engineJS, publicAPIDelta: [],
    coreBinary: hash('native/tests/2d-poc/native/out-release2/cc2d_pointer_input.exe'), coreBuildLog: hash(path.join(directory, 'source-role-core-build.log')),
    sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])), direct, regressions, cameras, rollback, logs,
    limitations: ['no new script class, binding entry point or JSB algorithm was added; existing source initialization still supplies identities and descriptors',
        'live compatibility callback lists and original engine callback functions remain VM data; the C++ override is scoped to the selected source event and original callback',
        'source roles with a borrowed truthy receiver or changed native state accessors retain the actual original callback path',
        'opaque geometry, changed location methods, capacity diagnostics and explicit PAL/source overrides can still run legacy engine code',
        'the source on wrapper and public event math helpers remain TS when explicitly invoked; these executions remain visible in regression records',
        'touch-profile testing transforms three constructor feature anchors and is not hardware-touch, multiwindow or mobile-platform acceptance',
        'native/builtin API entries are reported separately; there is no CPU, allocation or GC performance improvement claim',
        'generic EventTarget, remaining constructors/prototypes, private storage, other devices, controls and full frame/default promotion gates remain open'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_SOURCE_ROLE_VERIFIED', output);
