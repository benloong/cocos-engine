'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = 'acab6edf48', predecessorFile = 'docs/acceptance/native-2d-20261127/native-callback-storage.json';
const predecessor = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'event-target-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'event-target-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const engineJS = hash(path.join(directory, 'event-target-data/src/cocos-js/cc.js')), oldEngineJS = hash(path.join(directory, 'source-setup-data/src/cocos-js/cc.js'));
const previousPlayer = hash(path.join(directory, 'callback-storage-signed-ON/native-2d-m6-gpu.exe'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile), previousProbe = predecessor.sourceHashes[probeFile];
assert.equal(previousPlayer, predecessor.players.ON); assert.equal(oldEngineJS, predecessor.engineJS); assert.notEqual(engineJS, oldEngineJS);
function checked(name, fixture, binary = players.ON, bundle = engineJS, compiledProbe = probe) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    assert.equal(value.fixture, hash('native/tests/2d-poc/' + fixture + '-fixture.js'), name);
    if (value.probe) assert.equal(value.probe, compiledProbe, name); return value;
}
const direct = {};
for (const name of ['ON', 'before', 'OFF', 'components-only', 'old', 'touch', 'preexpose']) {
    const native = ['ON', 'touch', 'preexpose'].includes(name), touch = name === 'touch', exposed = name === 'preexpose';
    const value = checked(name, 'event-target', name === 'before' ? previousPlayer : players[['OFF', 'components-only'].includes(name) ? name : 'ON'], name === 'old' ? oldEngineJS : engineJS, name === 'before' ? previousProbe : probe);
    direct[name] = value; assert.equal(value.runner, hash('native/tests/2d-poc/run-event-target.cjs'));
    assert.equal(value.samples.length, native || name === 'old' ? 2 : 1); assert.equal(value.touchProfile, touch); assert.equal(value.preexpose, exposed);
    for (const sample of value.samples) {
        const { collected, ...cases } = sample.cases, { collected: baselineGC, ...baseline } = direct.ON.samples[0].cases;
        assert.deepEqual(cases, baseline, name); if (native) assert.equal(collected, true, name + ':cycle');
        assert.deepEqual(sample.states, { publicConstructor: native, mouse: native && !exposed, touch: native,
            mouseArrays: native && !exposed ? 6 : 0, touchArrays: native && touch ? 4 : 0, fresh: native, array: native });
        assert.equal(sample.observations.length, 43); assert.equal(sample.cases.iterator, 1); assert.equal(sample.cases.proxyDefinitions, 1);
    }
    if (value.samples.length === 2) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, value.samples.length * 43);
    for (const record of value.records) {
        if (native) assert.ok(record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'), name + ':' + record.operation);
        else if (record.operation === 'construct') assert.ok(record.scripts.some(script => script.url === 'src/cocos-js/cc.js'), name + ':constructor calibration');
    }
}
assert.equal(direct.before.samples[0].cases.collected, false, 'previous player cycle calibration');
const fixtures = {
    'callback-storage': 'callback-storage', 'storage-preinit': 'callback-storage', 'callback-target': 'callback-target', 'cache-methods': 'cache-methods',
    'pointer-constructors': 'pointer-constructors', 'pointer-methods': 'pointer-methods', 'source-setup': 'source-setup', 'input-forward': 'input-forward',
    'pointer-cache': 'pointer-cache', 'pointer-source': 'pointer-source', 'touch-source': 'pointer-source', 'mouse-role': 'source-role', 'touch-role': 'source-role',
    'input-dispatch': 'input-dispatch', 'input-api': 'input-api', 'input-invoke': 'input-invoke', 'input-callback': 'input-callback', 'pointer-callback': 'pointer-callback',
    'pointer-ingress': 'pointer-ingress', 'input-frame': 'input-frame', 'pointer-input': 'pointer-input', 'touch-manager': 'touch-manager', 'touch-state': 'touch-state',
    'node-touch': 'node-touch', 'node-touch-state': 'node-touch-state', 'frame-maintenance': 'frame-maintenance', 'native-frame-sample': 'native-frame-sample',
    'native-scheduler': 'native-scheduler', 'native-systems': 'native-systems', 'node-events': 'native-node-events', 'component-timers': 'native-component-timers', widgets: 'native-widget',
};
const regressions = Object.fromEntries(Object.entries(fixtures).map(([name, fixture]) => [name, checked(name, fixture)]));
for (const name of ['callback-storage', 'storage-preinit', 'callback-target', 'cache-methods', 'pointer-constructors', 'pointer-methods', 'source-setup', 'mouse-role', 'touch-role']) {
    const runner = name === 'storage-preinit' ? 'callback-storage' : name.endsWith('-role') ? 'source-role' : name;
    assert.equal(regressions[name].runner, hash('native/tests/2d-poc/run-' + runner + '.cjs'));
    for (const record of regressions[name].records) assert.ok(record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'), name + ':' + record.operation);
}
assert.equal(regressions['storage-preinit'].preinitPush, true);
for (const sample of regressions['callback-storage'].samples) { assert.equal(sample.collected, true); assert.equal(sample.cases.symbolWeakKeys, true); assert.equal(sample.cases.inheritedPush, 1); }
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
function treeHash(directory) {
    const entries = fs.readdirSync(directory, { withFileTypes: true }).map(entry => [entry.name, entry.isDirectory() ? treeHash(path.join(directory, entry.name)) : hash(path.join(directory, entry.name))])
        .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
    return crypto.createHash('sha256').update(JSON.stringify(entries)).digest('hex');
}
assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'event-target-data')));
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(player(name, true)));
    const cache = fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
    assert.match(cache, /^CMAKE_PROJECT_INCLUDE:FILEPATH=.*component-perf-player\.cmake$/m);
}
const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=8'], tsc: ['TSC_OK'],
    jest: ['54 passed'], 'event-tests': ['22 passed'], engine: ['M6_GPU_ENGINE_READY'], web: ['M6_GPU_ENGINE_READY'] })) {
    const file = path.join(directory, 'event-target-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const inheritedCoreChecks = { evidence: hash(predecessorFile), rerun: false, reason: 'No-VM input/runtime core unchanged; new constructor/storage paths require V8 and were tested in real players', logs: {} };
for (const name of ['core', 'node-core']) {
    const file = path.join(directory, 'callback-storage-' + name + '.log'); assert.equal(hash(file), predecessor.logs[name]); inheritedCoreChecks.logs[name] = hash(file);
}
assert.equal(execFileSync('git', ['diff', '--name-only', parent, '--', 'native/cocos/core'], { encoding: 'utf8' }).trim(), '');
const original = 'cocos/core/event/event-target.ts', legacy = 'cocos/core/event/event-target.legacy.ts', shell = 'cocos/core/event/event-target.jsb.ts';
assert.equal(hash(original), hash(legacy)); assert.deepEqual(fs.readFileSync(original), execFileSync('git', ['show', parent + ':' + original]));
assert.doesNotMatch(fs.readFileSync(shell, 'utf8'), /\bfunction\b|\bclass\b|\bfor\s*\(|\bwhile\s*\(/);
const config = JSON.parse(fs.readFileSync('cc.config.json', 'utf8')), previousConfig = JSON.parse(execFileSync('git', ['show', parent + ':cc.config.json'], { encoding: 'utf8' }));
let overrides = 0;
for (const row of config.moduleOverrides) if (Object.hasOwn(row.overrides, original)) { assert.match(row.test, /NATIVE/); assert.equal(row.overrides[original], shell); delete row.overrides[original]; ++overrides; }
assert.equal(overrides, 1); assert.deepEqual(config, previousConfig, 'only the Native EventTarget override may change');
const changes = execFileSync('git', ['diff', '--name-only', parent, '--', 'cocos', 'pal', 'exports'], { encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean);
for (const file of changes) assert.ok([legacy, shell].includes(file), 'Web/public source changed: ' + file);
const cppFiles = ['NativeCallbackStorage.cpp', 'NativeCallbackStorage.h', 'NativeCallbackTarget.cpp', 'NativeCallbackTarget.h', 'jsb_pointer_source.cpp', 'jsb_input_dispatch.cpp', 'jsb_touch.cpp'].map(file => 'native/cocos/bindings/manual/' + file);
const registrations = text => [...text.matchAll(/defineFunction\("([^"]+)"/g)].map(match => match[1]);
for (const file of cppFiles) {
    const text = fs.readFileSync(file, 'utf8'); assert.doesNotMatch(text, /unique_ptr|shared_ptr|evalString|compileScript/);
    if (file.endsWith('.cpp')) assert.deepEqual(registrations(text), registrations(execFileSync('git', ['show', parent + ':' + file], { encoding: 'utf8' })), file);
}
const sourceFiles = [...cppFiles, probeFile, original, legacy, shell, 'cc.config.json', 'native/.clang-format', '.github/workflows/native-clang-format.yml',
    'cocos/core/event/eventify.ts', 'cocos/core/event/callbacks-invoker.ts', 'cocos/core/memop/pool.ts',
    ...['event-target-fixture.js', 'run-event-target.cjs', 'verify-event-target.cjs'].map(file => 'native/tests/2d-poc/' + file)];
const report = { date: '2026-11-27', parent, platform: 'Windows MSVC x64 / V8 / Release',
    status: 'Existing public EventTarget constructor and methods run in C++; default source listeners use private native tables and arrays from creation',
    nativeEventTargetConstructorGate: true, genericEventTargetClassStorageGate: true, sourceEventTargetStorageGate: true, preBootstrapAliasGate: true,
    strictReceiverGate: true, dynamicSuperAndIteratorGate: true, genericCycleCollectionGate: true, vmRestartGate: true, oldBundleGate: true, oldPlayerGate: true,
    noNewPlayerTypesGate: true, noNewInternalEntryPointsGate: true, noJSBAlgorithmAddedGate: true, webUnchangedGate: true, nativeCPPFormatGate: true,
    eventifyGate: false, allNativeCallbackStorageGate: false, allInternalBindingsHiddenGate: false, fullInputGate: false, fullW3Gate: false, wholeFrameGate: false, defaultDirectorEnabled: false,
    diagnosticOnly: true, performanceComparable: false, publicPlayerAPIDelta: [], bindingDelta: ['jsb.EventTarget (existing public cc.EventTarget)'],
    nativeBehaviorCorrections: ['Native callbacks preserve strict raw receivers and primitive accessor receivers', 'for-in over null/undefined callback storage remains empty for borrowed clear/removeAll'],
    cycleObservation: { previousPlayer: direct.before.samples[0].cases.collected, currentPlayer: direct.ON.samples[0].cases.collected,
        legacyPool: 'Pool.alloc returns _freePool[_nextAvail--] without clearing the occupied slot; native free pools root only free entries' },
    players, previousPlayer, engineJS, oldEngineJS, probe, previousProbe, sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])),
    direct, regressions, cameras, rollback, logs, inheritedCoreChecks,
    limitations: ['Only the current Native bundle selects the public C++ EventTarget; old bundles/players and disabled configurations keep their compatibility path',
        'Eventify mixins, CallbacksInvoker and saved legacy constructors still need migration; existing internal script exports are not all hidden',
        'Explicit table access and existing VM aliases keep their actual identities; super-returned Proxies retain VM fields and observable traps',
        'Private VM maps supply reachability for weak C++ object references; this is not a VM-independent callback core',
        'PAL source object constructors/methods, feature services, other devices and controls still need migration; EventDispatcher remains',
        'The touch profile uses existing feature switches; it does not sign off physical Windows touch hardware or complete platform support',
        'No-VM core evidence is inherited and explicitly not rerun; new V8 paths, type checks, 76 Jest tests and HTML5 build were run in this batch',
        'No CPU, allocation or GC performance improvement is claimed; Director remains disabled by default'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_EVENT_TARGET_VERIFIED', output);
