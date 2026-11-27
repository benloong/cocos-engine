'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = '264229ee3b', formatCommit = '8aff271bf2';
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'callback-storage-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'callback-storage-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const engineJS = hash(path.join(directory, 'source-setup-data/src/cocos-js/cc.js')), oldEngineJS = hash(path.join(directory, 'pointer-constructors-data/src/cocos-js/cc.js'));
const previousPlayer = hash(path.join(directory, 'source-setup-signed-ON/native-2d-m6-gpu.exe'));
const predecessorFile = 'docs/acceptance/native-2d-20261127/native-source-setup.json', predecessor = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile), previousProbe = predecessor.sourceHashes[probeFile];
assert.equal(predecessor.engineJS, engineJS); assert.equal(predecessor.players.ON, previousPlayer);
function checked(name, fixture, binary = players.ON, bundle = engineJS, compiledProbe = probe) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    assert.equal(value.fixture, hash('native/tests/2d-poc/' + fixture + '-fixture.js'), name);
    if (value.probe) assert.equal(value.probe, compiledProbe, name); return value;
}
const direct = {};
for (const mode of ['ON', 'before', 'OFF', 'components-only', 'old']) {
    const native = ['ON', 'old'].includes(mode);
    const value = checked(mode, 'callback-storage', mode === 'before' ? previousPlayer : players[mode === 'old' ? 'ON' : mode], mode === 'old' ? oldEngineJS : engineJS, mode === 'before' ? previousProbe : probe); direct[mode] = value;
    assert.equal(value.runner, hash('native/tests/2d-poc/run-callback-storage.cjs')); assert.equal(value.samples.length, native ? 2 : 1);
    for (const sample of value.samples) {
        assert.deepEqual(sample.cases, direct.ON.samples[0].cases, mode); assert.deepEqual(sample.cases.keyHints, ['string', 'string', 'string']);
        assert.deepEqual(sample.cases.projectionHints, ['string', 'string', 'string']); assert.deepEqual(sample.cases.alias, ['clear', 'new-1']);
        assert.equal(sample.cases.symbolWeakKeys, true, 'V8 supports Symbol WeakMap keys; key/target/projected cycles were exercised');
        assert.equal(sample.cases.inheritedPush, 1, 'actual array push invokes an inherited index setter with projected callback info');
        for (const flag of Object.values(sample.storage)) assert.equal(flag, native, mode + ':storage');
        if (native) assert.equal(sample.collected, true);
    }
    if (native) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, value.samples.length * value.samples[0].observations.length);
    for (const record of value.records) {
        if (native || mode === 'before') assert.ok(record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'), mode + ':' + record.operation);
        if (!native && mode !== 'before' && record.operation === 'on') assert.ok(record.scripts.some(script => script.url === 'src/cocos-js/cc.js'), 'legacy calibration');
    }
}
const preinit = checked('preinit', 'callback-storage');
assert.equal(preinit.runner, hash('native/tests/2d-poc/run-callback-storage.cjs')); assert.equal(preinit.preinitPush, true); assert.equal(preinit.samples.length, 2);
assert.deepEqual(preinit.samples[0], preinit.samples[1]);
for (const sample of preinit.samples) { assert.equal(sample.bootstrapPushCalls, 1); assert.deepEqual(sample.cases, direct.ON.samples[0].cases); assert.equal(sample.collected, true); }
assert.equal(preinit.records.length, preinit.samples.length * preinit.samples[0].observations.length);
for (const record of preinit.records) assert.ok(record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'), 'bootstrap push executed engine TS');
const fixtures = {
    'callback-target': 'callback-target', 'cache-methods': 'cache-methods', 'pointer-constructors': 'pointer-constructors', 'pointer-methods': 'pointer-methods', 'source-setup': 'source-setup',
    'input-forward': 'input-forward', 'pointer-cache': 'pointer-cache', 'pointer-source': 'pointer-source', 'touch-source': 'pointer-source', 'mouse-role': 'source-role', 'touch-role': 'source-role',
    'input-dispatch': 'input-dispatch', 'input-api': 'input-api', 'input-invoke': 'input-invoke', 'input-callback': 'input-callback', 'pointer-callback': 'pointer-callback',
    'pointer-ingress': 'pointer-ingress', 'input-frame': 'input-frame', 'pointer-input': 'pointer-input', 'touch-manager': 'touch-manager', 'touch-state': 'touch-state',
    'node-touch': 'node-touch', 'node-touch-state': 'node-touch-state', 'frame-maintenance': 'frame-maintenance', 'native-frame-sample': 'native-frame-sample',
    'native-scheduler': 'native-scheduler', 'native-systems': 'native-systems', 'node-events': 'native-node-events', 'component-timers': 'native-component-timers', widgets: 'native-widget',
};
const regressions = Object.fromEntries(Object.entries(fixtures).map(([name, fixture]) => [name, checked(name, fixture)]));
for (const name of ['callback-target', 'cache-methods', 'pointer-constructors', 'pointer-methods', 'source-setup', 'mouse-role', 'touch-role']) {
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
function treeHash(directory) {
    const entries = fs.readdirSync(directory, { withFileTypes: true }).map(entry => [entry.name, entry.isDirectory() ? treeHash(path.join(directory, entry.name)) : hash(path.join(directory, entry.name))])
        .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
    return crypto.createHash('sha256').update(JSON.stringify(entries)).digest('hex');
}
assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'source-setup-data')));
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(player(name, true)));
    const cache = fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
    assert.match(cache, /^CMAKE_PROJECT_INCLUDE:FILEPATH=.*component-perf-player\.cmake$/m, 'rollback host must include fixture helpers');
}
const logs = {};
for (const [name, markers] of Object.entries({ core: ['NATIVE_POINTER_INPUT_OK noVM=true', 'NATIVE_TOUCH_STATE_OK noVM=true', 'NATIVE_TOUCH_CLAIMS_OK noVM=true', 'NATIVE_POINTER_DISPATCHER_OK', 'NATIVE_RUNTIME_EVENTS_OK'],
    'node-core': ['NATIVE_NODE_POINTER_OK noVM=true'], format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=8', 'PURE_FORMAT_OK files=2'] })) {
    const file = path.join(directory, 'callback-storage-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
assert.equal(execFileSync('git', ['diff', '--name-only', parent, '--', 'cocos', 'pal', 'exports', 'cc.config.json'], { encoding: 'utf8' }).trim(), '', 'TS/JSB/Web/declarations/config changed');
const inheritedWebChecks = { evidence: hash(predecessorFile), rerun: false, logs: {}, reason: 'Only C++ binding/storage and diagnostic tests changed; TS/JSB/PAL/exports/config unchanged' };
for (const name of ['tsc', 'jest', 'web']) {
    const file = path.join(directory, 'source-setup-' + name + '.log'); assert.equal(hash(file), predecessor.logs[name]); inheritedWebChecks.logs[name] = hash(file);
}
const cppFiles = ['NativeCallbackStorage.cpp', 'NativeCallbackStorage.h', 'NativeCallbackTarget.cpp', 'NativeCallbackTarget.h', 'NativePointerMethods.cpp', 'NativePointerMethods.h', 'jsb_input_dispatch.cpp'].map(file => 'native/cocos/bindings/manual/' + file);
const registrations = text => [...text.matchAll(/defineFunction\("([^"]+)"/g)].map(match => match[1]);
for (const file of cppFiles.filter(file => file.endsWith('.cpp') && !file.endsWith('NativeCallbackStorage.cpp'))) assert.deepEqual(registrations(fs.readFileSync(file, 'utf8')), registrations(execFileSync('git', ['show', parent + ':' + file], { encoding: 'utf8' })), file);
for (const file of cppFiles) assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /unique_ptr|shared_ptr|evalString|compileScript|se::Class::create/);
const sourceFiles = [...cppFiles, 'native/CMakeLists.txt', 'native/.clang-format', '.github/workflows/native-clang-format.yml', probeFile,
    ...['callback-storage-fixture.js', 'run-callback-storage.cjs', 'verify-callback-storage.cjs', 'input-forward-fixture.js'].map(file => 'native/tests/2d-poc/' + file)];
const report = { date: '2026-11-27', parent, formatCommit, platform: 'Windows MSVC x64 / V8 / Release',
    status: 'Unexposed SystemEvent callback tables, entries, array slots and flags use binding-private C++ storage; explicit access creates compatible VM views',
    systemEventPrivateStorageGate: true, lazyProjectionGate: true, activeProjectionAndPoolIdentityGate: true, weakCycleAndRetentionGate: true,
    propertyKeyCoercionGate: true, inheritedArraySetterGate: true, bootstrapPushOverrideGate: true, symbolWeakMapCycleGate: true, restoredAccessorAndEmptyForwardGate: true, vmRestartGate: true, oldBundleGate: true, oldPlayerGate: true,
    noNewPublicTypesGate: true, noNewEngineBindingEntryPointsGate: true, noJSBAlgorithmAddedGate: true, nativeCPPFormatGate: true, webUnchangedGate: true,
    allNativeCallbackStorageGate: false, sourceEventTargetStorageGate: false, genericEventTargetStorageGate: false, allInternalBindingsHiddenGate: false,
    fullInputGate: false, fullW3Gate: false, wholeFrameGate: false, defaultDirectorEnabled: false, diagnosticOnly: true, performanceComparable: false,
    players, previousPlayer, engineJS, oldEngineJS, probe, previousProbe, publicAPIDelta: [],
    diagnosticOnlyBindingDelta: ['inspectNativeCallbacks (benchmark application only)'],
    validationSetupCorrection: 'First rollback attempt omitted the existing benchmark-host helpers and failed at runNativeBatcher; rebuilt both Release hosts with helpers and without RECORD_JSB_INVOKING, then reran ON/OFF/ON',
    sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])), direct, preinit, regressions, cameras, rollback, logs, inheritedWebChecks,
    limitations: ['Only SystemEvent instances use the new private storage in this batch; pointer sources and generic EventTarget still require migration',
        'Native canonical slots and flags hold weak VM references; private VM Maps supply reachability edges for GC rather than public mutable canonical tables',
        'Symbols are boxed in the private VM graph and weakly referenced from C++; Map roots avoid fast-property transitions retaining Symbol keys through pooled object maps',
        'Explicit table access, unknown getters/user methods and already exposed pooled objects retain VM compatibility storage; no fully VM-independent callback core is claimed',
        'The private _callbackTable field now has a native accessor descriptor; tests return the actual saved table rather than relying on a data descriptor value',
        'Existing public callback algorithms already ran in C++ in the previous player; its calibration is VM data storage and absence of the new probe/facade, not extra TS execution',
        'The previous player uses its actual archived diagnostic header fingerprint; current players use the newly formatted header and added test-only inspector',
        'Unchanged no-VM binaries were rerun; new weak handles, projection and owner/VM lifetimes are verified in real V8 players',
        'Web checks are inherited from the signed unchanged-source predecessor and are not presented as new runs; no CPU, allocation or GC performance improvement is claimed'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_CALLBACK_STORAGE_VERIFIED', output);
