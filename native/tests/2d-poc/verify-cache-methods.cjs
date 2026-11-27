'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = 'f66f33cf77', hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'cache-methods-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'cache-methods-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const engineJS = hash(path.join(directory, 'pointer-constructors-data/src/cocos-js/cc.js'));
const oldEngineJS = hash(path.join(directory, 'input-invoke-data/src/cocos-js/cc.js'));
const previousPlayer = hash(path.join(directory, 'pointer-constructors-signed-ON/native-2d-m6-gpu.exe'));
const probe = hash('native/tests/2d-poc/component-perf-probe.h');
function checked(name, fixture, binary = players.ON, bundle = engineJS) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    assert.equal(value.fixture, hash('native/tests/2d-poc/' + fixture + '-fixture.js'), name);
    if (value.probe) assert.equal(value.probe, probe, name); return value;
}
const direct = {}, corrections = ['ownerBigCount', 'strictClear0', 'strictClear1', 'strictClear2', 'notConstructor', 'primitiveSetter'];
for (const mode of ['ON', 'before', 'OFF', 'components-only', 'old']) {
    const native = ['ON', 'old'].includes(mode);
    const value = checked(mode, 'cache-methods', mode === 'before' ? previousPlayer : players[mode === 'old' ? 'ON' : mode], mode === 'old' ? oldEngineJS : engineJS); direct[mode] = value;
    assert.equal(value.runner, hash('native/tests/2d-poc/run-cache-methods.cjs'));
    assert.equal(value.samples.length, native ? 2 : 1);
    for (const sample of value.samples) {
        assert.deepEqual(sample.cases, direct.ON.samples[0].cases, mode); assert.equal(sample.cases.comparisons.length, 22); assert.equal(sample.cases.increments.length, 10);
        assert.equal(sample.cases.errors, 7); assert.deepEqual(sample.cases.hints, ['number', 'string', 'number']);
        for (const name of corrections) assert.equal(sample.fixes[name], mode !== 'before', mode + ':' + name);
    }
    if (native) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, value.samples[0].observations.length * value.samples.length);
    for (const record of value.records) {
        if (native) assert.ok(record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'), record.operation);
        else if (record.operation === 'borrowedMouse') assert.ok(record.scripts.some(script => script.url === 'src/cocos-js/cc.js'), 'legacy method calibration');
    }
}
const fixtures = {
    'pointer-constructors': 'pointer-constructors', 'pointer-methods': 'pointer-methods', 'input-forward': 'input-forward', 'pointer-source': 'pointer-source', 'touch-source': 'pointer-source',
    'mouse-role': 'source-role', 'touch-role': 'source-role', 'input-dispatch': 'input-dispatch', 'input-api': 'input-api', 'input-invoke': 'input-invoke', 'input-callback': 'input-callback',
    'pointer-cache': 'pointer-cache', 'pointer-callback': 'pointer-callback', 'pointer-ingress': 'pointer-ingress', 'input-frame': 'input-frame', 'pointer-input': 'pointer-input',
    'touch-manager': 'touch-manager', 'touch-state': 'touch-state', 'node-touch': 'node-touch', 'node-touch-state': 'node-touch-state', 'frame-maintenance': 'frame-maintenance',
    'native-frame-sample': 'native-frame-sample', 'native-scheduler': 'native-scheduler', 'native-systems': 'native-systems',
    'node-events': 'native-node-events', 'component-timers': 'native-component-timers', widgets: 'native-widget',
};
const regressions = Object.fromEntries(Object.entries(fixtures).map(([name, fixture]) => [name, checked(name, fixture)]));
for (const name of ['mouse-role', 'touch-role', 'pointer-methods', 'pointer-constructors']) {
    const runner = name.endsWith('-role') ? 'source-role' : name; assert.equal(regressions[name].runner, hash('native/tests/2d-poc/run-' + runner + '.cjs'));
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
for (const [name, markers] of Object.entries({ core: ['NATIVE_POINTER_INPUT_OK noVM=true', 'NATIVE_TOUCH_STATE_OK noVM=true', 'NATIVE_TOUCH_CLAIMS_OK noVM=true', 'NATIVE_POINTER_DISPATCHER_OK', 'NATIVE_RUNTIME_EVENTS_OK'], 'node-core': ['NATIVE_NODE_POINTER_OK noVM=true'] })) {
    const file = path.join(directory, 'cache-methods-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
assert.equal(execFileSync('git', ['diff', '--name-only', parent, '--', 'cocos', 'pal', 'exports', 'cc.config.json'], { encoding: 'utf8' }).trim(), '', 'TS/JSB/Web/declarations/config changed');
const predecessorFile = 'docs/acceptance/native-2d-20261127/native-pointer-constructors.json', predecessor = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
assert.equal(predecessor.engineJS, engineJS); assert.equal(predecessor.players.ON, previousPlayer);
const inheritedWebChecks = { evidence: hash(predecessorFile), rerun: false, reason: 'C++ bindings and tests only; TS/JSB/PAL/exports/config unchanged', logs: {} };
for (const name of ['tsc', 'jest', 'web']) {
    const file = path.join(directory, 'pointer-constructors-' + name + '.log'); assert.equal(hash(file), predecessor.logs[name]); inheritedWebChecks.logs[name] = hash(file);
}
const bindingFile = 'native/cocos/bindings/manual/jsb_pointer_cache.cpp', binding = fs.readFileSync(bindingFile, 'utf8');
const registrations = text => text.split(/\r?\n/).filter(line => /defineFunction\(|se::Class::create/.test(line));
assert.deepEqual(registrations(binding), registrations(execFileSync('git', ['show', parent + ':' + bindingFile], { encoding: 'utf8' })), 'new binding export');
assert.doesNotMatch(binding, /callOriginal|binding\.(push|each|clear)\b|evalString|compileScript/);
const sourceFiles = ['native/CMakeLists.txt', bindingFile, 'native/cocos/bindings/manual/NativePointerMethods.cpp', 'native/cocos/bindings/manual/NativePointerMethods.h',
    ...['component-perf-probe.h', 'cache-methods-fixture.js', 'run-cache-methods.cjs', 'verify-cache-methods.cjs'].map(file => 'native/tests/2d-poc/' + file)];
for (const file of sourceFiles.filter(file => /\.(cpp|h)$/.test(file))) assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /unique_ptr|shared_ptr/);
const report = { date: '2026-11-27', parent, platform: 'Windows MSVC x64 / V8 / Release',
    status: 'Pointer cache generic push/clear/forEach and native element allocation no longer invoke saved TS cache methods or element constructors',
    nativeGenericCacheMethodsGate: true, nativeCacheElementAllocationGate: true, rawRelationAndIncrementGate: true,
    strictReceiverAndNonConstructorGate: true, noSavedTSCacheMethodGate: true, vmRestartGate: true, oldBundleGate: true,
    noNewPublicTypesGate: true, noNewBindingEntryPointsGate: true, noJSBAlgorithmAddedGate: true, webUnchangedGate: true,
    nativeSourceInitializationGate: false, privateCacheElementPrototypeGate: false, nativeCallbackStorageGate: false, allInternalBindingsHiddenGate: false,
    fullInputGate: false, fullW3Gate: false, wholeFrameGate: false, defaultDirectorEnabled: false, diagnosticOnly: true, performanceComparable: false,
    players, previousPlayer, engineJS, oldEngineJS, publicAPIDelta: [], corrections,
    sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])), direct, regressions, cameras, rollback, logs, inheritedWebChecks,
    limitations: ['source/cache initialization still uses existing JSB snapshots and bootstrap element-prototype probes; removing these and hiding legacy element prototypes remains the next dependency',
        'cache compatibility views still preserve observable VM arrays and arbitrary user payloads; no new VM-independent cache core is claimed',
        'only actual user methods and native builtins execute in measured generic cache intervals; native/builtin API entries are not declared zero for every special-value path',
        'previous native wrappers incorrectly boxed raw receivers, allowed construction and rejected exposed BigInt counts; disabled legacy TS and the new implementation agree on the corrected behavior',
        'unchanged no-VM core binaries were rerun; new generic operators and receiver semantics are verified in actual V8 players',
        'Web test/build evidence is inherited from the prior signed batch with unchanged TS/JSB/PAL/config, not presented as a new run',
        'private callback storage, complete source services, other devices/platforms, controls and complete binding hiding remain pending; no CPU, allocation or GC improvement is claimed'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_CACHE_METHODS_VERIFIED', output);
