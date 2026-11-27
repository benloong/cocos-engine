'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = 'd55c0783b8', formatCommit = '5bedd46808', additionalFormatCommit = 'a7298d6fc0';
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'source-setup-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'source-setup-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const engineJS = hash(path.join(directory, 'source-setup-data/src/cocos-js/cc.js'));
const oldEngineJS = hash(path.join(directory, 'pointer-constructors-data/src/cocos-js/cc.js'));
const previousPlayer = hash(path.join(directory, 'cache-methods-signed-ON/native-2d-m6-gpu.exe'));
const probe = hash('native/tests/2d-poc/component-perf-probe.h');
function checked(name, fixture, binary = players.ON, bundle = engineJS) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    assert.equal(value.fixture, hash('native/tests/2d-poc/' + fixture + '-fixture.js'), name);
    if (value.probe) assert.equal(value.probe, probe, name); return value;
}
const direct = {};
for (const mode of ['ON', 'before', 'OFF', 'components-only', 'old']) {
    const value = checked(mode, 'source-setup', mode === 'before' ? previousPlayer : players[mode === 'old' ? 'ON' : mode], mode === 'old' ? oldEngineJS : engineJS); direct[mode] = value;
    assert.equal(value.runner, hash('native/tests/2d-poc/run-source-setup.cjs'));
    const native = !['OFF', 'components-only'].includes(mode), migrated = mode === 'ON', restart = ['ON', 'old'].includes(mode);
    assert.equal(value.samples.length, restart ? 2 : 1);
    for (const sample of value.samples) {
        assert.deepEqual(sample.cases.calls, direct.ON.samples[0].cases.calls); assert.equal(sample.cases.publicSurface, true);
        assert.equal(sample.migration.calls, Number(native)); assert.equal(sample.migration.arity, migrated ? 3 : native ? 2 : 0);
        assert.equal(sample.migration.hidden, migrated || !native); assert.deepEqual(sample.migration.probes, native && !migrated ? [1, 1] : [0, 0]);
        if (native) { assert.equal(sample.migration.privateConstructors, migrated); assert.equal(sample.cases.seedIdentity, true); assert.equal(sample.cases.customPrototype, true); }
    }
    if (restart) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, value.samples.length * Number(native));
    for (const record of value.records) assert.ok(record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'), mode + ':' + record.operation);
}
const fixtures = {
    'cache-methods': 'cache-methods', 'pointer-constructors': 'pointer-constructors', 'pointer-methods': 'pointer-methods', 'input-forward': 'input-forward',
    'pointer-cache': 'pointer-cache', 'pointer-source': 'pointer-source', 'touch-source': 'pointer-source', 'mouse-role': 'source-role', 'touch-role': 'source-role',
    'input-dispatch': 'input-dispatch', 'input-api': 'input-api', 'input-invoke': 'input-invoke', 'input-callback': 'input-callback', 'pointer-callback': 'pointer-callback',
    'pointer-ingress': 'pointer-ingress', 'input-frame': 'input-frame', 'pointer-input': 'pointer-input', 'touch-manager': 'touch-manager', 'touch-state': 'touch-state',
    'node-touch': 'node-touch', 'node-touch-state': 'node-touch-state', 'frame-maintenance': 'frame-maintenance', 'native-frame-sample': 'native-frame-sample',
    'native-scheduler': 'native-scheduler', 'native-systems': 'native-systems', 'node-events': 'native-node-events', 'component-timers': 'native-component-timers', widgets: 'native-widget',
};
const regressions = Object.fromEntries(Object.entries(fixtures).map(([name, fixture]) => [name, checked(name, fixture)]));
for (const name of ['cache-methods', 'mouse-role', 'touch-role', 'pointer-constructors', 'pointer-methods']) {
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
    assert.doesNotMatch(fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8').match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
}
const logs = {};
for (const [name, markers] of Object.entries({ core: ['NATIVE_POINTER_INPUT_OK noVM=true', 'NATIVE_TOUCH_STATE_OK noVM=true', 'NATIVE_TOUCH_CLAIMS_OK noVM=true', 'NATIVE_POINTER_DISPATCHER_OK', 'NATIVE_RUNTIME_EVENTS_OK'],
    'node-core': ['NATIVE_NODE_POINTER_OK noVM=true'], tsc: ['TSC_OK'], jest: ['54 passed'], web: ['M6_GPU_ENGINE_READY'], engine: ['M6_GPU_ENGINE_READY'], format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=12', 'PURE_FORMAT_OK files=9', 'PURE_FORMAT_OK stagedFiles=3 workingImplementationPreserved=true'] })) {
    const file = path.join(directory, 'source-setup-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const legacyFile = 'cocos/input/pointer-source.legacy.ts', shellFile = 'cocos/input/pointer-source.jsb.ts';
const normalize = text => text.replaceAll('\r\n', '\n');
assert.equal(normalize(fs.readFileSync(legacyFile, 'utf8')), normalize(execFileSync('git', ['show', parent + ':' + shellFile], { encoding: 'utf8' })), 'legacy bootstrap changed');
const shell = fs.readFileSync(shellFile, 'utf8');
assert.doesNotMatch(shell, /\b(?:for|while|new)\b|\.map\(|\.forEach\(|Object\.(?:assign|fromEntries|getPrototypeOf|getOwnPropertyDescriptor)|cacheModel|snapshot|probe/);
const changed = execFileSync('git', ['diff', '--name-only', parent, '--', 'cocos', 'pal', 'exports', 'cc.config.json'], { encoding: 'utf8' }).trim();
for (const file of changed.split(/\r?\n/).filter(Boolean)) assert.ok([legacyFile, shellFile].includes(file), 'Web/declaration/config changed ' + file);
const cppFiles = ['NativePointerMethods.cpp', 'NativePointerMethods.h', 'NativePointerConstructors.cpp', 'NativePointerConstructors.h', 'NativeCallbackTarget.cpp', 'NativeCallbackTarget.h',
    'jsb_touch.cpp', 'jsb_touch.h', 'jsb_pointer_source.cpp', 'jsb_pointer_source.h', 'jsb_pointer_cache.cpp', 'jsb_pointer_cache.h'].map(file => 'native/cocos/bindings/manual/' + file);
const registrationNames = text => [...text.matchAll(/defineFunction\("([^"]+)"/g)].map(match => match[1]);
for (const file of cppFiles.filter(file => file.endsWith('.cpp'))) {
    assert.deepEqual(registrationNames(fs.readFileSync(file, 'utf8')), registrationNames(execFileSync('git', ['show', parent + ':' + file], { encoding: 'utf8' })), 'new binding entry point ' + file);
}
for (const file of cppFiles) assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /unique_ptr|shared_ptr|evalString|compileScript/);
const sourceFiles = [...cppFiles, shellFile, legacyFile, 'native/.clang-format', '.github/workflows/native-clang-format.yml', 'native/CMakeLists.txt',
    ...['component-perf-probe.h', 'source-setup-fixture.js', 'run-source-setup.cjs', 'verify-source-setup.cjs', 'pointer-cache-fixture.js', 'pointer-source-fixture.js', 'run-pointer-source.cjs', 'run-source-role.cjs'].map(file => 'native/tests/2d-poc/' + file)];
const report = { date: '2026-11-27', parent, formatCommit, additionalFormatCommit, platform: 'Windows MSVC x64 / V8 / Release',
    status: 'C++ builds pointer-source snapshots, configures caches without script probes, and hides default cache/element constructors and bootstrap entry points',
    nativeSourceBootstrapGate: true, nativeSourceSnapshotGate: true, nativeCacheBootstrapGate: true, noScriptCacheProbeGate: true,
    privateDefaultCacheConstructorsGate: true, bootstrapEntryPointsRemovedGate: true, pointerSourceShellGate: true, nativeCPPFormatGate: true,
    vmRestartGate: true, oldPlayerGate: true, oldBundleGate: true, noNewPublicTypesGate: true, noNewBindingEntryPointsGate: true, noNewJSBAlgorithmGate: true, webUnchangedGate: true,
    palSourceConstructionGate: false, nativeCallbackStorageGate: false, allInternalBindingsHiddenGate: false,
    fullInputGate: false, fullW3Gate: false, wholeFrameGate: false, defaultDirectorEnabled: false, diagnosticOnly: true, performanceComparable: false,
    players, previousPlayer, engineJS, oldEngineJS, publicAPIDelta: [], removedInternalBindings: ['jsb.Director._installPointerSources (new bundle)', 'jsb.Director._installPointerCaches (new bundle)'],
    format: { version: '12.0.1', files: cppFiles, configuration: hash('native/.clang-format'), workflow: hash('.github/workflows/native-clang-format.yml'),
        binary: hash('native/tests/2d-poc/build/clang-format-12/clang_format/data/bin/clang-format.exe'), log: logs.format, pureFormatCommits: [formatCommit, additionalFormatCommit] },
    sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])), direct, regressions, cameras, rollback, logs,
    limitations: ['PAL source and initial cache objects are still constructed by existing scripts before the metadata handoff; this batch accepts initialization registration, not full source object construction or services',
        'the thin shell queries the existing public sys.hasFeature API for feature metadata; native SystemInfo/feature services remain pending',
        'legacy bundles/players retain their previous bootstrap and constructor ancestry; the new path removes the two bootstrap entry points after a successful handoff',
        'private callback tables, explicit user overrides, remaining source methods, special conversion, other devices and controls still require migration; compatibility arrays remain VM views',
        'only engine-named default element/cache prototypes are replaced; explicitly supplied custom prototypes and payload/entry identity remain observable and preserved',
        'capability checks now inspect installed native methods/state instead of relying on the intentionally removed initialization entry points; zero-entry assertions are unchanged',
        'the touch profile also sets the new feature metadata field in the staged test bundle; it does not claim physical touch hardware or complete OS frontend acceptance',
        'no-VM core binaries were unchanged and rerun; new bootstrap/VM lifecycle behavior is tested in actual V8 players; no CPU, allocation or GC improvement is claimed'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_SOURCE_SETUP_VERIFIED', output);
